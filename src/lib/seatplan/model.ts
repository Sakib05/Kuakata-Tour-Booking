/**
 * Seat Plan Management: shared (server + browser) model.
 *
 * Pure functions only. Nothing here touches the database or the DOM, so the exact same allocation, validation and
 * ordering code produces (a) the live data shown in the admin panel, (b) the snapshot stored when a plan is saved and
 * (c) the data the preview / PDF / print renderer draws.
 *
 * Source of truth for the physical bus: `buildLayout(BusConfig)` from `lib/layout.ts` (the same engine that draws the
 * 3D bus and the 2D booking seat map). Seat identifiers (A1, B3, K5 …) are preserved exactly; seat ORDER is derived from
 * the geometry (row position, then left-to-right), never from the alphabetical label.
 */
import { buildLayout, CAB, driverX, PITCH, SEAT_W, type BusConfig, type SeatSide } from "../layout";
import { CATEGORY_LABEL, CATEGORY_RANK, categoryOf, type PassengerCategory } from "../print/model";

export type { PassengerCategory };
export { CATEGORY_LABEL, CATEGORY_RANK };

/* --------------------------------- settings --------------------------------- */

export type AllocationMode = "college" | "booked";
export type PaperId = "A4" | "A5" | "LETTER";
export type Orientation = "portrait" | "landscape";
export type ContentMode = "both" | "layout" | "list";

export interface PdfOptions {
  paper: PaperId;
  orientation: Orientation;
  content: ContentMode;
  showCategory: boolean;
  showGender: boolean;
  showDate: boolean;
  showVersion: boolean;
  showSignatures: boolean;
  showUnallocated: boolean;
  /** extra list column: the seat printed on the passenger's own ticket (off by default) */
  showTicketSeat: boolean;
}

export interface Headings {
  college: string;
  department: string;
  title: string;
  listTitle: string;
}

export interface SeatPlanSettings {
  /** "college": Teachers → Female students → Male students fill the physical seats in order. "booked": every passenger keeps the seat they booked. */
  mode: AllocationMode;
  /** Manual overrides: Ticket ID -> seat label. Pinned passengers are placed first; everyone else flows around them. */
  pins: Record<string, string>;
  pdf: PdfOptions;
  headings: Headings;
}

export const PAPER_MM: Record<PaperId, { label: string; w: number; h: number }> = {
  A4: { label: "A4 (210 × 297 mm)", w: 210, h: 297 },
  A5: { label: "A5 (148 × 210 mm)", w: 148, h: 210 },
  LETTER: { label: "Letter (8.5 × 11 in)", w: 215.9, h: 279.4 },
};

export function pageSize(o: Pick<PdfOptions, "paper" | "orientation">): { w: number; h: number } {
  const p = PAPER_MM[o.paper] ?? PAPER_MM.A4;
  return o.orientation === "landscape" ? { w: p.h, h: p.w } : { w: p.w, h: p.h };
}

export const DEFAULT_PDF_OPTIONS: PdfOptions = {
  paper: "A4",
  orientation: "portrait",
  content: "both",
  showCategory: true,
  showGender: true,
  showDate: true,
  showVersion: true,
  showSignatures: true,
  showUnallocated: true,
  showTicketSeat: false,
};

export const DEFAULT_HEADINGS: Headings = {
  college: "Satkhira Government College",
  department: "Department of Accounting",
  title: "KUAKATA EDUCATIONAL TOUR 2026 — OFFICIAL BUS SEAT PLAN",
  listTitle: "PASSENGER SEAT ALLOCATION LIST",
};

export const DEFAULT_SETTINGS: SeatPlanSettings = {
  mode: "college",
  pins: {},
  pdf: DEFAULT_PDF_OPTIONS,
  headings: DEFAULT_HEADINGS,
};

const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : d);
const str = (v: unknown, d: string, max: number) => {
  if (typeof v !== "string") return d;
  const t = v.replace(/\s+/g, " ").trim().slice(0, max);
  return t || d;
};

/** Coerces anything (database JSON, request body) into a valid settings object. Unknown / invalid values fall back to the defaults. */
export function sanitizeSettings(input: unknown): SeatPlanSettings {
  const s = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const p = (s.pdf && typeof s.pdf === "object" ? s.pdf : {}) as Record<string, unknown>;
  const h = (s.headings && typeof s.headings === "object" ? s.headings : {}) as Record<string, unknown>;
  const pins: Record<string, string> = {};
  if (s.pins && typeof s.pins === "object") {
    for (const [k, v] of Object.entries(s.pins as Record<string, unknown>)) {
      if (typeof v === "string" && /^[A-Z0-9-]{3,40}$/.test(k) && /^[A-Z][0-9]{1,2}$/.test(v)) pins[k] = v;
      if (Object.keys(pins).length >= 200) break;
    }
  }
  const d = DEFAULT_PDF_OPTIONS;
  return {
    mode: oneOf(s.mode, ["college", "booked"] as const, "college"),
    pins,
    pdf: {
      paper: oneOf(p.paper, ["A4", "A5", "LETTER"] as const, d.paper),
      orientation: oneOf(p.orientation, ["portrait", "landscape"] as const, d.orientation),
      content: oneOf(p.content, ["both", "layout", "list"] as const, d.content),
      showCategory: bool(p.showCategory, d.showCategory),
      showGender: bool(p.showGender, d.showGender),
      showDate: bool(p.showDate, d.showDate),
      showVersion: bool(p.showVersion, d.showVersion),
      showSignatures: bool(p.showSignatures, d.showSignatures),
      showUnallocated: bool(p.showUnallocated, d.showUnallocated),
      showTicketSeat: bool(p.showTicketSeat, d.showTicketSeat),
    },
    headings: {
      college: str(h.college, DEFAULT_HEADINGS.college, 120),
      department: str(h.department, DEFAULT_HEADINGS.department, 120),
      title: str(h.title, DEFAULT_HEADINGS.title, 160),
      listTitle: str(h.listTitle, DEFAULT_HEADINGS.listTitle, 160),
    },
  };
}

/** Coerces stored / posted PDF options on their own. */
export const sanitizePdfOptions = (input: unknown): PdfOptions => sanitizeSettings({ pdf: input }).pdf;

/* ---------------------------------- snapshot ---------------------------------- */

export interface PlanSeat {
  label: string;
  row: number;
  col: number;
  side: SeatSide;
  /** metres, bus coordinates (x: left(-) to right(+) of the passengers, z: front(-) to back(+)) */
  x: number;
  z: number;
  blocked: boolean;
}

export interface PlanPassenger {
  /** public Ticket ID (KT26-XXXXXX). Kept for integrity checks; not printed. */
  reference: string;
  name: string;
  gender: "male" | "female";
  category: PassengerCategory;
  /** seat in the seat plan */
  seat: string;
  /** seat printed on the passenger's own ticket */
  bookedSeat: string;
  /** true when an administrator pinned this passenger to `seat` */
  pinned: boolean;
}

export interface PlanGeometry {
  seatW: number;
  pitch: number;
  cab: number;
  driverX: number;
  length: number;
  width: number;
  leftEdge: number;
  rightEdge: number;
  aisleW: number;
  aisleX: number;
  totalRows: number;
  leftSeats: number;
  rightSeats: number;
  backRowSeats: number;
}

export interface PlanCounts {
  teacher: number;
  femaleStudent: number;
  maleStudent: number;
  total: number;
  capacity: number;
  blocked: number;
  unallocated: number;
}

export interface PlanSnapshot {
  schema: 1;
  mode: AllocationMode;
  bus: { name: string; number: string; type: string; departureDate: string | null; departure: string };
  geometry: PlanGeometry;
  /** every physical seat, in physical order (front to back, left to right) */
  seats: PlanSeat[];
  /** sorted Teachers → Female → Male, then by physical seat order; index + 1 is the serial number */
  passengers: PlanPassenger[];
  counts: PlanCounts;
  headings: Headings;
  generatedAt: string;
}

export interface BookingInput {
  id: number;
  reference: string;
  name: string;
  gender: string;
  passengerType: string | null;
  bookedSeat: string;
}

export interface Unassigned {
  reference: string;
  name: string;
  reason: string;
}

export interface BuildResult {
  plan: PlanSnapshot;
  unassigned: Unassigned[];
  /** pins that could not be applied (seat missing / blocked / duplicated / booking gone) */
  ignoredPins: { reference: string; seat: string; reason: string }[];
}

const toGender = (g: string): "male" | "female" => (g === "female" ? "female" : "male");

/**
 * Builds the seat plan. Deterministic: the same bookings + layout + settings always give the same plan.
 *
 * college mode:
 *   1. physical seat order = geometry (row position front→back, then left→right); blocked seats are skipped
 *   2. passengers sorted Teachers → Female Students → Male Students; inside a group by where they booked (physical
 *      order of their ticket seat), then booking id, so the order is stable and nobody jumps around needlessly
 *   3. pinned passengers take their pinned seat first; the rest fill the remaining free seats in order
 *   4. anything left over (more passengers than seats) is reported as unassigned — never seated twice
 * booked mode: every passenger keeps the seat on their ticket.
 */
export function buildPlan(args: {
  config: BusConfig;
  bookings: readonly BookingInput[];
  settings: Pick<SeatPlanSettings, "mode" | "pins" | "headings">;
  generatedAt: string;
}): BuildResult {
  const { config, bookings, settings } = args;
  const layout = buildLayout(config);
  const blockedSet = new Set(config.blockedSeats);
  const physical = [...layout.seats].sort((a, b) => a.z - b.z || a.x - b.x || a.label.localeCompare(b.label));
  const order = new Map(physical.map((s, i) => [s.label, i]));
  const usable = physical.filter((s) => !blockedSet.has(s.label));
  const usableSet = new Set(usable.map((s) => s.label));

  const people = bookings.map((b) => ({
    b,
    category: categoryOf(b.gender, b.passengerType),
    bookedIdx: order.get(b.bookedSeat) ?? 9999,
  }));
  people.sort(
    (a, b) =>
      CATEGORY_RANK[a.category] - CATEGORY_RANK[b.category] || a.bookedIdx - b.bookedIdx || a.b.id - b.b.id,
  );

  const seatOf = new Map<string, { seat: string; pinned: boolean }>();
  const taken = new Set<string>();
  const unassigned: Unassigned[] = [];
  const ignoredPins: BuildResult["ignoredPins"] = [];

  if (settings.mode === "booked") {
    for (const p of people) {
      const s = p.b.bookedSeat;
      if (!usableSet.has(s)) unassigned.push({ reference: p.b.reference, name: p.b.name, reason: `Seat ${s} is not available on this bus layout.` });
      else if (taken.has(s)) unassigned.push({ reference: p.b.reference, name: p.b.name, reason: `Seat ${s} is already used by another passenger.` });
      else {
        taken.add(s);
        seatOf.set(p.b.reference, { seat: s, pinned: false });
      }
    }
  } else {
    const live = new Set(people.map((p) => p.b.reference));
    // 1. pins
    for (const [ref, seat] of Object.entries(settings.pins)) {
      if (!live.has(ref)) ignoredPins.push({ reference: ref, seat, reason: "No confirmed booking with this Ticket ID." });
      else if (!usableSet.has(seat)) ignoredPins.push({ reference: ref, seat, reason: `Seat ${seat} does not exist or is blocked.` });
      else if (taken.has(seat)) ignoredPins.push({ reference: ref, seat, reason: `Seat ${seat} is pinned to another passenger.` });
      else {
        taken.add(seat);
        seatOf.set(ref, { seat, pinned: true });
      }
    }
    // 2. everyone else, in college order, into the free seats in physical order
    const free = usable.filter((s) => !taken.has(s.label));
    let k = 0;
    for (const p of people) {
      if (seatOf.has(p.b.reference)) continue;
      const s = free[k++];
      if (!s) unassigned.push({ reference: p.b.reference, name: p.b.name, reason: "No free seat left: the bus is full." });
      else seatOf.set(p.b.reference, { seat: s.label, pinned: false });
    }
  }

  const passengers: PlanPassenger[] = people
    .filter((p) => seatOf.has(p.b.reference))
    .map((p) => {
      const a = seatOf.get(p.b.reference)!;
      return {
        reference: p.b.reference,
        name: p.b.name,
        gender: toGender(p.b.gender),
        category: p.category,
        seat: a.seat,
        bookedSeat: p.b.bookedSeat,
        pinned: a.pinned,
      };
    })
    .sort(
      (a, b) =>
        CATEGORY_RANK[a.category] - CATEGORY_RANK[b.category] ||
        (order.get(a.seat) ?? 9999) - (order.get(b.seat) ?? 9999) ||
        a.reference.localeCompare(b.reference),
    );

  const d = layout.dims;
  const plan: PlanSnapshot = {
    schema: 1,
    mode: settings.mode,
    bus: {
      name: config.busName,
      number: config.busNumber,
      type: config.busType,
      departureDate: config.departureDate ?? null,
      departure: config.departure,
    },
    geometry: {
      seatW: SEAT_W,
      pitch: PITCH,
      cab: CAB,
      driverX: driverX(d),
      length: d.length,
      width: d.width,
      leftEdge: d.leftEdge,
      rightEdge: d.rightEdge,
      aisleW: d.aisleW,
      aisleX: d.aisleX,
      totalRows: d.totalRows,
      leftSeats: config.leftSeats,
      rightSeats: config.rightSeats,
      backRowSeats: config.backRowSeats,
    },
    seats: physical.map((s) => ({
      label: s.label,
      row: s.row,
      col: s.col,
      side: s.side,
      x: s.x,
      z: s.z,
      blocked: blockedSet.has(s.label),
    })),
    passengers,
    counts: countsOf(passengers, physical.length, blockedSet.size),
    headings: settings.headings,
    generatedAt: args.generatedAt,
  };
  return { plan, unassigned, ignoredPins };
}

export function countsOf(passengers: readonly PlanPassenger[], seatTotal: number, blocked: number): PlanCounts {
  const n = (c: PassengerCategory) => passengers.filter((p) => p.category === c).length;
  const capacity = seatTotal - blocked;
  return {
    teacher: n("TEACHER"),
    femaleStudent: n("FEMALE_STUDENT"),
    maleStudent: n("MALE_STUDENT"),
    total: passengers.length,
    capacity,
    blocked,
    unallocated: Math.max(0, capacity - passengers.length),
  };
}

/* ------------------------------- validation -------------------------------- */

export interface Issue {
  level: "error" | "warning";
  code: string;
  message: string;
}

/**
 * Every check the spec asks for before a plan may be finalized. `live` (the current CONFIRMED bookings) enables the
 * cross-checks against the booking system; without it only the internal consistency of the snapshot is verified.
 */
export function validatePlan(plan: PlanSnapshot, ctx: { unassigned?: readonly Unassigned[]; live?: readonly BookingInput[] } = {}): Issue[] {
  const out: Issue[] = [];
  const err = (code: string, message: string) => out.push({ level: "error", code, message });
  const warn = (code: string, message: string) => out.push({ level: "warning", code, message });

  const seatByLabel = new Map(plan.seats.map((s) => [s.label, s]));
  if (seatByLabel.size !== plan.seats.length) err("layout_duplicate_seat", "The seat layout contains a duplicate seat identifier.");
  const capacity = plan.seats.filter((s) => !s.blocked).length;

  if (!plan.passengers.length) err("empty", "There are no confirmed passengers to put on the seat plan.");
  if (ctx.unassigned?.length)
    err(
      "over_capacity",
      `${ctx.unassigned.length} passenger(s) cannot be seated (capacity ${capacity}): ${ctx.unassigned
        .slice(0, 5)
        .map((u) => u.name)
        .join(", ")}${ctx.unassigned.length > 5 ? "…" : ""}.`,
    );
  if (plan.passengers.length > capacity) err("over_capacity", `${plan.passengers.length} passengers exceed the bus capacity of ${capacity}.`);

  // duplicates
  const refs = new Set<string>();
  const seats = new Map<string, string>();
  for (const p of plan.passengers) {
    if (refs.has(p.reference)) err("duplicate_passenger", `Passenger ${p.name} (${p.reference}) appears more than once.`);
    refs.add(p.reference);
    const prev = seats.get(p.seat);
    if (prev) err("duplicate_seat", `Seat ${p.seat} is assigned to both ${prev} and ${p.name}.`);
    seats.set(p.seat, p.name);
    const s = seatByLabel.get(p.seat);
    if (!s) err("unknown_seat", `${p.name} is on seat ${p.seat}, which is not part of the bus layout.`);
    else if (s.blocked) err("blocked_seat", `${p.name} is on seat ${p.seat}, which is blocked.`);
    if (!p.name.trim()) err("blank_name", `Ticket ${p.reference} has no passenger name.`);
  }

  // diagram vs list: both are drawn from `passengers` + `seats`, so verify the mapping is one-to-one
  const occupied = plan.seats.filter((s) => seats.has(s.label)).length;
  if (occupied !== plan.passengers.length) err("diagram_mismatch", "The seat diagram and the passenger list do not match.");

  // counts
  const c = countsOf(plan.passengers, plan.seats.length, plan.seats.length - capacity);
  for (const k of Object.keys(c) as (keyof PlanCounts)[])
    if (c[k] !== plan.counts[k]) err("count_mismatch", `Stored ${k} count (${plan.counts[k]}) differs from the passenger list (${c[k]}).`);

  // order of the college seating: among non-pinned passengers categories must never go backwards along the bus
  if (plan.mode === "college") {
    const idx = new Map(plan.seats.map((s, i) => [s.label, i]));
    const flow = plan.passengers.filter((p) => !p.pinned).sort((a, b) => (idx.get(a.seat) ?? 0) - (idx.get(b.seat) ?? 0));
    for (let i = 1; i < flow.length; i++)
      if (CATEGORY_RANK[flow[i].category] < CATEGORY_RANK[flow[i - 1].category]) {
        err("order_violation", `${flow[i].name} (${CATEGORY_LABEL[flow[i].category]}) sits behind ${flow[i - 1].name} (${CATEGORY_LABEL[flow[i - 1].category]}), against the Teachers → Female → Male order.`);
        break;
      }
  }

  // cross-check with the live booking system
  if (ctx.live) {
    const live = new Map(ctx.live.map((b) => [b.reference, b]));
    for (const p of plan.passengers) {
      const b = live.get(p.reference);
      if (!b) {
        err("booking_invalid", `${p.name} (${p.reference}) no longer has a confirmed booking.`);
        continue;
      }
      if (categoryOf(b.gender, b.passengerType) !== p.category)
        err("category_mismatch", `${p.name}: category on the plan (${CATEGORY_LABEL[p.category]}) differs from the booking record.`);
      if (b.name !== p.name) err("name_mismatch", `${p.name}: the passenger name changed in the booking record.`);
    }
    for (const b of ctx.live)
      if (!refs.has(b.reference) && !ctx.unassigned?.some((u) => u.reference === b.reference))
        err("missing_passenger", `Confirmed passenger ${b.name} (${b.reference}) is not on the plan.`);
  }

  const moved = plan.passengers.filter((p) => p.seat !== p.bookedSeat).length;
  if (moved)
    warn(
      "ticket_seat_differs",
      `${moved} passenger(s) sit in a different seat on this plan than the seat printed on their ticket. Tickets are not changed by the seat plan.`,
    );
  const pinned = plan.passengers.filter((p) => p.pinned).length;
  if (pinned) warn("pinned", `${pinned} passenger(s) were placed manually (pinned seats).`);
  return out;
}

/* ------------------------------- fingerprint -------------------------------- */

/** cyrb53: small, stable, non-cryptographic hash (change detection only, not security). */
function cyrb53(str: string, seed = 0) {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

/** Identifies the allocation (who sits where, in which layout). Document options and timestamps are deliberately excluded. */
export function planFingerprint(plan: PlanSnapshot): string {
  return cyrb53(
    JSON.stringify([
      plan.mode,
      plan.seats.map((s) => [s.label, s.blocked ? 1 : 0]),
      plan.passengers.map((p) => [p.reference, p.name, p.category, p.gender, p.seat]),
    ]),
  );
}

/* --------------------------------- display --------------------------------- */

export function formatPlanDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

export function formatPlanDay(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "2-digit", month: "long", year: "numeric" }).format(d);
}

export type VersionStatus = "DRAFT" | "FINALIZED" | "SUPERSEDED";

export interface VersionSummary {
  id: number;
  version: number;
  status: VersionStatus;
  createdAt: string;
  createdByName: string;
  finalizedAt: string | null;
  finalizedByName: string | null;
  totalPassengers: number;
  teacherCount: number;
  femaleCount: number;
  maleCount: number;
  capacity: number;
  fingerprint: string;
}

export interface VersionFull extends VersionSummary {
  snapshot: PlanSnapshot;
  pdfOptions: PdfOptions;
}
