/**
 * Browser-side replacement for the original Next.js + PostgreSQL API.
 *
 * The component code still talks to `/api/...` with fetch(); this module intercepts
 * those calls and answers them from a localStorage "database" with the same rules the
 * server enforced (one active booking per seat, one seat per roll number, cancelled
 * rows kept for audit, layout re-mapping by physical seat position, …).
 *
 * Gender is stored on every booking and exposed (seat -> gender only) to the public
 * seat feed so the 3D bus can seat the right passenger model.
 */
import { ZodError } from "zod";
import {
  buildLayout,
  DEFAULT_CONFIG,
  type BusConfig,
  type Gender,
} from "./layout";
import type { SeatsPayload } from "./types";
import { bookingInputSchema, configSchema, type BookingInput } from "./validation";

interface BookingRow {
  id: number;
  reference: string;
  seatLabel: string;
  studentName: string;
  rollNumber: string;
  academicYear: string;
  gender: Gender;
  phone: string | null;
  status: "confirmed" | "cancelled";
  createdAt: string;
  cancelledAt: string | null;
}

interface Db {
  v: number;
  config: BusConfig;
  bookings: BookingRow[];
  nextId: number;
}

const KEY = "kt26:db:v2";
const ADMIN_KEY = "kt26:admin";
const ADMIN_PASSWORD = "Kuakata@2026";
const SESSION_MS = 8 * 60 * 60 * 1000;

class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/* ------------------------------ persistence ------------------------------ */

let memory: Db | null = null;

function seed(): Db {
  // A handful of demo bookings (explicit genders) so the coach is not empty on first launch.
  const demo: [string, string, string, Gender][] = [
    ["A3", "Rahim Uddin", "2301003", "male"],
    ["A4", "Nusrat Jahan", "2301004", "female"],
    ["B3", "Tanvir Ahmed", "2301007", "male"],
    ["B4", "Sumaiya Akter", "2301008", "female"],
    ["D1", "Arif Hossain", "2301013", "male"],
    ["D2", "Mim Chowdhury", "2301014", "female"],
    ["F2", "Imran Khan", "2301022", "male"],
    ["G1", "Farzana Islam", "2301025", "female"],
    ["G2", "Sabbir Rahman", "2301026", "male"],
    ["I2", "Tasnia Haque", "2301034", "female"],
    ["K2", "Mehedi Hasan", "2301042", "male"],
    ["K4", "Rubaiya Sultana", "2301044", "female"],
  ];
  const years = ["1st Year", "2nd Year", "3rd Year", "4th Year"];
  const bookings: BookingRow[] = demo.map(([seatLabel, studentName, rollNumber, gender], i) => ({
    id: i + 1,
    reference: `KT26-DEMO${String(i + 1).padStart(2, "0")}`,
    seatLabel,
    studentName,
    rollNumber,
    academicYear: years[i % years.length],
    gender,
    phone: null,
    status: "confirmed",
    createdAt: new Date(Date.now() - (demo.length - i) * 3_600_000).toISOString(),
    cancelledAt: null,
  }));
  return { v: 3, config: { ...DEFAULT_CONFIG }, bookings, nextId: bookings.length + 1 };
}

/**
 * v2 databases (saved by earlier versions of the app) used numeric seat labels ("1", "2", … or "1A", "1B", …).
 * Re-label them by physical seat position so every booking stays in the very same seat.
 */
function migrateV2(d: Db & { config: BusConfig & { numbering?: string } }): Db {
  const { numbering, ...config } = d.config;
  const seats = buildLayout(config as BusConfig).seats;
  const legacy = new Map<string, string>();
  seats.forEach((s, i) => {
    const old = numbering === "row-letter" ? `${s.row}${String.fromCharCode(65 + s.col)}` : String(i + 1);
    legacy.set(old, s.label);
  });
  const remap = (l: string) => legacy.get(l) ?? l;
  for (const b of d.bookings) b.seatLabel = remap(b.seatLabel);
  return {
    v: 3,
    nextId: d.nextId,
    bookings: d.bookings,
    config: { ...(config as BusConfig), blockedSeats: (config.blockedSeats ?? []).map(remap) },
  };
}

function load(): Db {
  if (memory) return memory;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw) as Db;
      if (d && (d.v === 2 || d.v === 3) && Array.isArray(d.bookings) && d.config) {
        memory = d.v === 2 ? migrateV2(d) : d;
        if (d.v === 2) save();
        return memory;
      }
    }
  } catch {
    /* ignore */
  }
  memory = seed();
  save();
  return memory;
}

function save() {
  try {
    if (memory) localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    /* storage unavailable: keep in memory */
  }
}

// Cross-tab freshness: drop the cache when another tab writes.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) memory = null;
  });
}

const active = (db: Db) => db.bookings.filter((b) => b.status === "confirmed");

/* -------------------------------- queries -------------------------------- */

function publicSeats(): SeatsPayload {
  const db = load();
  const config = db.config;
  const { seats } = buildLayout(config);
  const valid = new Set(seats.map((s) => s.label));
  const blocked = new Set(config.blockedSeats.filter((l) => valid.has(l)));
  const live = active(db).filter((b) => valid.has(b.seatLabel));
  const genders: Record<string, Gender> = {};
  for (const b of live) genders[b.seatLabel] = b.gender;
  const total = seats.length - blocked.size;
  return {
    config,
    bookedSeats: live.map((b) => b.seatLabel),
    genders,
    stats: { total, booked: live.length, available: Math.max(0, total - live.length), blocked: blocked.size },
  };
}

function newReference(db: Db): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let n = 0; n < 20; n++) {
    let s = "";
    for (let i = 0; i < 6; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
    const ref = `KT26-${s}`;
    if (!db.bookings.some((b) => b.reference === ref)) return ref;
  }
  return `KT26-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

function assertBookable(db: Db, label: string, ignoreId?: number) {
  const seat = buildLayout(db.config).seats.find((s) => s.label === label);
  if (!seat) throw new ApiError(400, "invalid_seat", "That seat does not exist on this bus.");
  if (db.config.blockedSeats.includes(label))
    throw new ApiError(409, "seat_blocked", `Seat ${label} is not available for booking.`);
  if (active(db).some((b) => b.seatLabel === label && b.id !== ignoreId))
    throw new ApiError(409, "seat_taken", `Seat ${label} has just been reserved by someone else.`);
}

function reserve(input: BookingInput): BookingRow {
  const db = load();
  assertBookable(db, input.seatLabel);
  if (!db.config.allowMultiple) {
    const mine = active(db).find((b) => b.rollNumber === input.rollNumber);
    if (mine)
      throw new ApiError(
        409,
        "duplicate_student",
        `Roll ${input.rollNumber} already holds seat ${mine.seatLabel}. Only one seat per student is allowed.`,
      );
  }
  const row: BookingRow = {
    id: db.nextId++,
    reference: newReference(db),
    seatLabel: input.seatLabel,
    studentName: input.studentName,
    rollNumber: input.rollNumber,
    academicYear: input.academicYear,
    gender: input.gender,
    phone: input.phone,
    status: "confirmed",
    createdAt: new Date().toISOString(),
    cancelledAt: null,
  };
  db.bookings.push(row);
  save();
  return row;
}

function saveConfig(next: BusConfig) {
  const db = load();
  const oldLayout = buildLayout(db.config);
  const newLayout = buildLayout(next);
  const validNew = new Set(newLayout.seats.map((s) => s.label));
  const blocked = next.blockedSeats.filter((l) => validNew.has(l));
  const blockedSet = new Set(blocked);
  const labelToKey = new Map(oldLayout.seats.map((s) => [s.label, s.key]));
  const keyToLabel = new Map(newLayout.seats.map((s) => [s.key, s.label]));
  const changes: { b: BookingRow; to: string }[] = [];
  const conflicts: string[] = [];
  for (const b of active(db)) {
    const key = labelToKey.get(b.seatLabel);
    const target = key ? keyToLabel.get(key) : undefined;
    if (!target || blockedSet.has(target)) conflicts.push(`${b.studentName} (seat ${b.seatLabel})`);
    else if (target !== b.seatLabel) changes.push({ b, to: target });
  }
  if (conflicts.length)
    throw new ApiError(
      409,
      "layout_conflict",
      `This layout would remove or block seats that are already booked: ${conflicts.slice(0, 6).join(", ")}${conflicts.length > 6 ? "…" : ""}. Move or cancel those bookings first.`,
    );
  for (const c of changes) c.b.seatLabel = c.to;
  db.config = { ...next, blockedSeats: blocked };
  save();
  return { remapped: changes.length };
}

/* --------------------------------- admin --------------------------------- */

function isAdmin(): boolean {
  try {
    const exp = Number(sessionStorage.getItem(ADMIN_KEY));
    return Number.isFinite(exp) && exp > Date.now();
  } catch {
    return false;
  }
}

function adminBooking(b: BookingRow) {
  return {
    id: b.id,
    reference: b.reference,
    seatLabel: b.seatLabel,
    studentName: b.studentName,
    rollNumber: b.rollNumber,
    academicYear: b.academicYear,
    gender: b.gender,
    phone: b.phone,
    createdAt: b.createdAt,
  };
}

function csvCell(v: string | null | undefined): string {
  let s = v ?? "";
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function buildExportCsv(): string {
  const db = load();
  const order = new Map(buildLayout(db.config).seats.map((s, i) => [s.label, i]));
  const rows = active(db).sort((a, b) => (order.get(a.seatLabel) ?? 999) - (order.get(b.seatLabel) ?? 999));
  const lines = [
    ["Seat", "Student Name", "Roll Number", "Academic Year", "Gender", "Phone", "Booking Reference", "Status", "Booked At"]
      .map(csvCell)
      .join(","),
    ...rows.map((b) =>
      [b.seatLabel, b.studentName, b.rollNumber, b.academicYear, b.gender, b.phone, b.reference, b.status, b.createdAt]
        .map(csvCell)
        .join(","),
    ),
  ];
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

export function downloadExport() {
  const blob = new Blob([buildExportCsv()], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "kuakata-tour-2026-bookings.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* --------------------------------- router -------------------------------- */

type Json = Record<string, unknown>;
const ok = (body: Json, status = 200) => ({ status, body });

function zodFields(e: ZodError) {
  const fields: Record<string, string> = {};
  for (const issue of e.issues) {
    const k = String(issue.path[0] ?? "form");
    if (!fields[k]) fields[k] = issue.message;
  }
  return fields;
}

function handle(method: string, path: string, body: unknown): { status: number; body: Json } {
  const seg = path.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const db = load();
  const b = (body ?? {}) as Json;

  if (method === "GET" && seg[0] === "seats") return ok({ ...publicSeats() });
  if (method === "GET" && seg[0] === "health") return ok({ ok: true });

  if (seg[0] === "bookings") {
    if (method === "POST" && seg.length === 1) {
      const input = bookingInputSchema.parse(body);
      const r = reserve(input);
      return ok(
        {
          booking: {
            reference: r.reference,
            seatLabel: r.seatLabel,
            studentName: r.studentName,
            rollNumber: r.rollNumber,
            academicYear: r.academicYear,
            gender: r.gender,
            status: r.status,
          },
        },
        201,
      );
    }
    if (method === "GET" && seg.length === 2) {
      const ref = decodeURIComponent(seg[1]).toUpperCase();
      if (!/^KT26-[A-Z0-9]{6}$/.test(ref)) throw new ApiError(404, "not_found", "Ticket not found.");
      const t = db.bookings.find((x) => x.reference === ref);
      if (!t) throw new ApiError(404, "not_found", "Ticket not found.");
      const seat = buildLayout(db.config).seats.find((s) => s.label === t.seatLabel);
      return ok({
        ticket: {
          reference: t.reference,
          seatLabel: t.seatLabel,
          seatDescription: seat?.description ?? "",
          studentName: t.studentName,
          rollNumber: t.rollNumber,
          academicYear: t.academicYear,
          gender: t.gender,
          status: t.status === "confirmed" ? "CONFIRMED" : "CANCELLED",
          bookedAt: t.createdAt,
          busName: db.config.busName,
          busNumber: db.config.busNumber,
          busType: db.config.busType,
          departure: db.config.departure,
        },
      });
    }
  }

  if (seg[0] === "admin") {
    if (seg[1] === "login" && method === "POST") {
      if (typeof b.password !== "string" || b.password !== ADMIN_PASSWORD)
        throw new ApiError(401, "unauthorized", "Incorrect password.");
      try {
        sessionStorage.setItem(ADMIN_KEY, String(Date.now() + SESSION_MS));
      } catch {
        /* ignore */
      }
      return ok({ ok: true });
    }
    if (seg[1] === "logout" && method === "POST") {
      try {
        sessionStorage.removeItem(ADMIN_KEY);
      } catch {
        /* ignore */
      }
      return ok({ ok: true });
    }
    if (!isAdmin()) throw new ApiError(401, "unauthorized", "Unauthorized");

    if (seg[1] === "data" && method === "GET") {
      const pub = publicSeats();
      return ok({
        config: pub.config,
        stats: { ...pub.stats, cancelled: db.bookings.filter((x) => x.status === "cancelled").length },
        bookings: active(db).map(adminBooking),
      });
    }
    if (seg[1] === "bookings" && method === "POST" && seg.length === 2) {
      const r = reserve(bookingInputSchema.parse(body));
      return ok({ booking: { id: r.id, reference: r.reference, seatLabel: r.seatLabel } }, 201);
    }
    if (seg[1] === "bookings" && seg.length === 3) {
      const id = Number(seg[2]);
      const row = db.bookings.find((x) => x.id === id && x.status === "confirmed");
      if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, "bad_id", "Invalid booking id.");
      if (!row) throw new ApiError(404, "not_found", "Booking not found.");
      if (method === "DELETE") {
        row.status = "cancelled";
        row.cancelledAt = new Date().toISOString();
        save();
        return ok({ ok: true });
      }
      if (method === "PATCH") {
        if (b.details) {
          const d = bookingInputSchema.omit({ seatLabel: true }).parse(b.details);
          if (!db.config.allowMultiple && active(db).some((x) => x.id !== id && x.rollNumber === d.rollNumber))
            throw new ApiError(409, "duplicate_student", "Another booking already uses this roll number.");
          Object.assign(row, d);
        }
        if (typeof b.seatLabel === "string" && b.seatLabel !== row.seatLabel) {
          assertBookable(db, b.seatLabel, id);
          row.seatLabel = b.seatLabel;
        }
        save();
        return ok({ ok: true });
      }
    }
    if (seg[1] === "config" && method === "PUT") {
      const cfg = configSchema.parse(body) as BusConfig;
      return ok({ ok: true, ...saveConfig(cfg) });
    }
  }
  throw new ApiError(404, "not_found", "Not found.");
}

/* ------------------------------ fetch bridge ------------------------------ */

let installed = false;

export function installMockApi() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    let path = raw;
    try {
      path = new URL(raw, window.location.href).pathname;
      if (!raw.startsWith("/api/") && !path.includes("/api/")) return realFetch(input, init);
      path = path.slice(path.indexOf("/api/"));
    } catch {
      return realFetch(input, init);
    }
    const method = (init?.method ?? (typeof input !== "string" && !(input instanceof URL) ? input.method : "GET")).toUpperCase();
    let body: unknown = undefined;
    if (init?.body && typeof init.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = undefined;
      }
    }
    let res: { status: number; body: Json };
    try {
      res = handle(method, path, body);
    } catch (e) {
      if (e instanceof ApiError) res = { status: e.status, body: { error: e.message, code: e.code } };
      else if (e instanceof ZodError) {
        const fields = zodFields(e);
        res = { status: 400, body: { error: Object.values(fields)[0] ?? "Invalid input", code: "validation", fields } };
      } else {
        console.error(e);
        res = { status: 500, body: { error: "Something went wrong. Please try again.", code: "server" } };
      }
    }
    return new Response(JSON.stringify(res.body), {
      status: res.status,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  };
}
