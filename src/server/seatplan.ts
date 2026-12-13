/**
 * Seat Plan Management: database layer.
 *
 * Reads the live bookings + bus configuration (read-only: no booking, ticket ID or booking status is ever changed here),
 * builds the plan with the shared engine in lib/seatplan/model.ts, and stores versions in `seat_plan_versions`.
 *
 * Versioning rules (all enforced here, inside transactions guarded by an advisory lock):
 *  - at most one DRAFT; generating again rewrites the draft in place
 *  - finalizing validates the draft against the live bookings, stores it as FINALIZED and marks the previous FINALIZED
 *    version SUPERSEDED. FINALIZED / SUPERSEDED rows are never updated except for that single status flip.
 */
import { and, asc, desc, eq, max, sql } from "drizzle-orm";
import { db } from "@/db";
import { bookings, seatPlanSettings, seatPlanVersions } from "@/db/schema";
import {
  buildPlan,
  planFingerprint,
  sanitizePdfOptions,
  sanitizeSettings,
  validatePlan,
  type BookingInput,
  type BuildResult,
  type Issue,
  type PlanSnapshot,
  type SeatPlanSettings,
  type VersionFull,
  type VersionStatus,
  type VersionSummary,
} from "@/lib/seatplan/model";
import type { BusConfig } from "@/lib/layout";
import type { AdminUser } from "./auth";
import { getConfig } from "./store";
import { ApiError } from "./http";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = typeof db | Tx;
type VersionRow = typeof seatPlanVersions.$inferSelect;

const LOCK_KEY = 740201;

/* -------------------------------- settings -------------------------------- */

export async function loadSettings(x: Exec = db): Promise<SeatPlanSettings> {
  const rows = await x.select().from(seatPlanSettings).where(eq(seatPlanSettings.id, 1)).limit(1);
  if (rows[0]) return sanitizeSettings(rows[0].settings);
  const d = sanitizeSettings({});
  await x.insert(seatPlanSettings).values({ id: 1, settings: d as unknown as Record<string, unknown> }).onConflictDoNothing();
  return d;
}

export async function saveSettings(input: unknown, admin: AdminUser): Promise<SeatPlanSettings> {
  const next = sanitizeSettings(input);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`);
    await tx
      .insert(seatPlanSettings)
      .values({ id: 1, settings: next as unknown as Record<string, unknown>, updatedBy: admin.id })
      .onConflictDoUpdate({
        target: seatPlanSettings.id,
        set: { settings: next as unknown as Record<string, unknown>, updatedAt: new Date(), updatedBy: admin.id },
      });
    // a DRAFT follows the current document options; finalized versions are never touched
    await tx
      .update(seatPlanVersions)
      .set({ pdfOptions: next.pdf as unknown as Record<string, unknown> })
      .where(eq(seatPlanVersions.status, "DRAFT"));
    return next;
  });
}

/* --------------------------------- live data -------------------------------- */

/** The CONFIRMED bookings only (cancelled bookings are never part of the seat plan). */
export async function liveBookings(x: Exec = db): Promise<BookingInput[]> {
  const rows = await x
    .select({
      id: bookings.id,
      reference: bookings.reference,
      name: bookings.passengerName,
      gender: bookings.gender,
      passengerType: bookings.passengerType,
      bookedSeat: bookings.seatLabel,
    })
    .from(bookings)
    .where(eq(bookings.bookingStatus, "CONFIRMED"))
    .orderBy(asc(bookings.id));
  return rows;
}

export interface Live extends BuildResult {
  config: BusConfig;
  settings: SeatPlanSettings;
  bookings: BookingInput[];
  issues: Issue[];
  fingerprint: string;
}

export async function computeLive(x: Exec = db): Promise<Live> {
  const [config, settings, live] = await Promise.all([getConfig(x), loadSettings(x), liveBookings(x)]);
  const built = buildPlan({ config, bookings: live, settings, generatedAt: new Date().toISOString() });
  return {
    ...built,
    config,
    settings,
    bookings: live,
    issues: validatePlan(built.plan, { unassigned: built.unassigned, live }),
    fingerprint: planFingerprint(built.plan),
  };
}

/* --------------------------------- versions --------------------------------- */

const summary = (r: VersionRow): VersionSummary => ({
  id: r.id,
  version: r.version,
  status: r.status as VersionStatus,
  createdAt: r.createdAt.toISOString(),
  createdByName: r.createdByName,
  finalizedAt: r.finalizedAt?.toISOString() ?? null,
  finalizedByName: r.finalizedByName ?? null,
  totalPassengers: r.totalPassengers,
  teacherCount: r.teacherCount,
  femaleCount: r.femaleCount,
  maleCount: r.maleCount,
  capacity: r.capacity,
  fingerprint: r.fingerprint,
});

const full = (r: VersionRow): VersionFull => ({
  ...summary(r),
  snapshot: r.snapshot as unknown as PlanSnapshot,
  pdfOptions: sanitizePdfOptions(r.pdfOptions),
});

export async function listVersions(x: Exec = db): Promise<VersionSummary[]> {
  const rows = await x.select().from(seatPlanVersions).orderBy(desc(seatPlanVersions.version));
  return rows.map(summary);
}

export async function getVersion(id: number): Promise<VersionFull> {
  const rows = await db.select().from(seatPlanVersions).where(eq(seatPlanVersions.id, id)).limit(1);
  if (!rows[0]) throw new ApiError(404, "not_found", "That seat plan version does not exist.");
  return full(rows[0]);
}

export async function getDraftFull(x: Exec = db): Promise<VersionFull | null> {
  const rows = await x.select().from(seatPlanVersions).where(eq(seatPlanVersions.status, "DRAFT")).limit(1);
  return rows[0] ? full(rows[0]) : null;
}

export async function getCurrentFull(x: Exec = db): Promise<VersionFull | null> {
  const rows = await x.select().from(seatPlanVersions).where(eq(seatPlanVersions.status, "FINALIZED")).limit(1);
  return rows[0] ? full(rows[0]) : null;
}

/** Everything the Seat Plan Management screen needs in one round trip. */
export async function overview() {
  const [live, versions, draft, current] = await Promise.all([computeLive(), listVersions(), getDraftFull(), getCurrentFull()]);
  return {
    settings: live.settings,
    live: {
      plan: live.plan,
      issues: live.issues,
      unassigned: live.unassigned,
      ignoredPins: live.ignoredPins,
      fingerprint: live.fingerprint,
      /** inputs the admin screen needs to recompute the plan instantly while editing (same pure engine as the server) */
      config: live.config,
      bookings: live.bookings,
    },
    versions,
    draft: draft ? { id: draft.id, version: draft.version, fingerprint: draft.fingerprint, stale: draft.fingerprint !== live.fingerprint } : null,
    current: current ? { id: current.id, version: current.version, fingerprint: current.fingerprint, upToDate: current.fingerprint === live.fingerprint } : null,
  };
}

/* ---------------------------- generate (draft) ---------------------------- */

/** Creates the draft from the live data, or rewrites the existing draft in place (same version number). */
export async function generateDraft(admin: AdminUser): Promise<VersionSummary> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`);
    const live = await computeLive(tx);
    const c = live.plan.counts;
    const values = {
      status: "DRAFT",
      snapshot: live.plan as unknown as Record<string, unknown>,
      pdfOptions: live.settings.pdf as unknown as Record<string, unknown>,
      fingerprint: live.fingerprint,
      totalPassengers: c.total,
      teacherCount: c.teacher,
      femaleCount: c.femaleStudent,
      maleCount: c.maleStudent,
      capacity: c.capacity,
      createdBy: admin.id,
      createdByName: admin.username,
      createdAt: new Date(),
    };
    const existing = await tx.select({ id: seatPlanVersions.id }).from(seatPlanVersions).where(eq(seatPlanVersions.status, "DRAFT")).limit(1);
    let row: VersionRow;
    if (existing[0]) {
      [row] = await tx
        .update(seatPlanVersions)
        .set(values)
        .where(and(eq(seatPlanVersions.id, existing[0].id), eq(seatPlanVersions.status, "DRAFT")))
        .returning();
    } else {
      const [{ m }] = await tx.select({ m: max(seatPlanVersions.version) }).from(seatPlanVersions);
      [row] = await tx
        .insert(seatPlanVersions)
        .values({ ...values, version: (m ?? 0) + 1 })
        .returning();
    }
    return summary(row);
  });
}

export async function discardDraft(): Promise<void> {
  await db.delete(seatPlanVersions).where(eq(seatPlanVersions.status, "DRAFT"));
}

/* -------------------------------- finalize -------------------------------- */

export class FinalizeError extends ApiError {
  issues: Issue[];
  constructor(status: number, code: string, message: string, issues: Issue[] = []) {
    super(status, code, message);
    this.issues = issues;
  }
}

/**
 * Locks a draft as the official version.
 * Re-reads the bookings inside the transaction, refuses when anything changed since the draft was generated, runs the
 * full validation (duplicates, capacity, categories, valid bookings, diagram = list) and only then flips the status.
 */
export async function finalizeDraft(id: number, admin: AdminUser): Promise<VersionSummary> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`);
    const rows = await tx.select().from(seatPlanVersions).where(eq(seatPlanVersions.id, id)).limit(1).for("update");
    const row = rows[0];
    if (!row) throw new ApiError(404, "not_found", "That seat plan version does not exist.");
    if (row.status !== "DRAFT") throw new ApiError(409, "not_draft", `Version ${row.version} is already ${row.status.toLowerCase()} and cannot be finalized again.`);

    const live = await computeLive(tx);
    if (live.fingerprint !== row.fingerprint)
      throw new FinalizeError(
        409,
        "stale_draft",
        "Bookings or the allocation changed after this draft was generated. Regenerate the seat plan, review the preview and finalize again.",
      );
    const snapshot = row.snapshot as unknown as PlanSnapshot;
    const issues = validatePlan(snapshot, { unassigned: live.unassigned, live: live.bookings });
    const errors = issues.filter((i) => i.level === "error");
    if (errors.length)
      throw new FinalizeError(422, "validation_failed", `The seat plan failed ${errors.length} validation check(s) and cannot be finalized.`, issues);

    const now = new Date();
    await tx
      .update(seatPlanVersions)
      .set({ status: "SUPERSEDED", supersededAt: now })
      .where(eq(seatPlanVersions.status, "FINALIZED"));
    const [done] = await tx
      .update(seatPlanVersions)
      .set({ status: "FINALIZED", finalizedAt: now, finalizedBy: admin.id, finalizedByName: admin.username })
      .where(and(eq(seatPlanVersions.id, id), eq(seatPlanVersions.status, "DRAFT")))
      .returning();
    if (!done) throw new ApiError(409, "conflict", "The draft changed while finalizing. Please try again.");
    return summary(done);
  });
}
