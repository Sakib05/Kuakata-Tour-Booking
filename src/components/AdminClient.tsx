"use client";

import { Download, Mars, Venus, X } from "lucide-react";

import { useCallback, useEffect, useMemo, useState } from "react";
import { buildLayout, DEFAULT_CONFIG, type BusConfig, type Gender } from "@/lib/layout";
import { api, downloadBookingsCsv } from "@/lib/adminApi";
import { CodesTab } from "./BookingCodesAdmin";
import { TicketPrintStudio } from "./print/TicketPrintStudio";
import { SeatPlanManager } from "./seatplan/SeatPlanManager";
import { GenderPicker } from "./GenderPicker";
import { Legend, SeatMap2D } from "./SeatMap2D";

interface AdminBooking {
  id: number;
  reference: string;
  seatLabel: string;
  passengerName: string;
  gender: Gender;
  phone: string | null;
  passengerType: "TEACHER" | "STUDENT" | null;
  createdAt: string;
  /** masked booking code used for this booking (null for manual reservations) */
  code: string | null;
}
type StudentForm = { passengerName: string; gender: Gender | ""; phone: string; passengerType: "TEACHER" | "STUDENT" };
interface AdminData {
  admin?: string;
  config: BusConfig;
  /** server-derived status of every seat */
  seatStatuses: Record<string, "AVAILABLE" | "BOOKED" | "UNAVAILABLE">;
  stats: { total: number; booked: number; available: number; blocked: number; cancelled: number };
  bookings: AdminBooking[];
}

type Tab = "bookings" | "codes" | "tickets" | "seatplan" | "map" | "layout";

export function AdminClient() {
  const [auth, setAuth] = useState<"loading" | "out" | "in">("loading");
  const [data, setData] = useState<AdminData | null>(null);
  const [tab, setTab] = useState<Tab>("bookings");
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const note = useCallback((text: string, ok = true) => {
    setMsg({ text, ok });
    setTimeout(() => setMsg(null), 4200);
  }, []);

  const load = useCallback(async () => {
    const r = await api("/api/admin/data");
    if (r.status === 401) {
      setAuth("out");
      return;
    }
    if (r.ok) {
      setData(r.json as unknown as AdminData);
      setAuth("in");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  if (auth === "loading") return <p className="pulse-soft p-10 text-center text-sm text-slate-400">Loading…</p>;
  if (auth === "out") return <Login onDone={load} />;
  if (!data) return null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-gold">Admin panel</p>
          <h1 className="font-display text-2xl text-white sm:text-3xl">Kuakata Tour 2026 · Bookings</h1>
          {data.admin && <p className="mt-0.5 text-xs text-slate-400">Signed in as {data.admin}</p>}
        </div>
        <button
          className="btn btn-ghost btn-sm"
          onClick={async () => {
            await api("/api/admin/logout", "POST");
            setAuth("out");
            setData(null);
          }}
        >
          Log out
        </button>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Total bookings", data.stats.booked, "text-white"],
          ["Remaining seats", data.stats.available, "text-[#5fd99a]"],
          ["Bookable seats", data.stats.total, "text-white"],
          ["Cancelled (history)", data.stats.cancelled, "text-slate-400"],
        ].map(([l, v, c]) => (
          <div key={String(l)} className="glass rounded-2xl px-4 py-3.5">
            <p className={`font-display text-3xl leading-none ${c}`}>{v}</p>
            <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">{l as string}</p>
          </div>
        ))}
      </div>

      <nav className="mt-6 flex gap-2 overflow-x-auto no-scrollbar">
        {(
          [
            ["bookings", "Bookings"],
            ["codes", "Booking Codes"],
            ["tickets", "Ticket Management · Advanced Printing"],
            ["seatplan", "Seat Plan Management"],
            ["map", "Seat map"],
            ["layout", "Bus layout"],
          ] as [Tab, string][]
        ).map(([id, l]) => (
          <button key={id} className="chip" data-active={tab === id} onClick={() => setTab(id)}>
            {l}
          </button>
        ))}
      </nav>

      {msg && (
        <div role="status" className={`sheet-in fixed left-1/2 top-4 z-[60] w-[min(92vw,28rem)] -translate-x-1/2 rounded-2xl border px-4 py-3 text-center text-sm font-medium shadow-2xl ${msg.ok ? "border-emerald/50 bg-emerald-950/90 text-emerald-100" : "border-red-400/50 bg-red-950/90 text-red-100"}`}>
          {msg.text}
        </div>
      )}

      <div className="mt-5">
        {tab === "bookings" && <BookingsTab data={data} reload={load} note={note} />}
        {tab === "codes" && <CodesTab note={note} />}
        {tab === "tickets" && <TicketPrintStudio note={note} onSessionExpired={() => setAuth("out")} />}
        {tab === "seatplan" && <SeatPlanManager note={note} onSessionExpired={() => setAuth("out")} />}
        {tab === "map" && <MapTab data={data} reload={load} note={note} />}
        {tab === "layout" && <LayoutTab data={data} reload={load} note={note} />}
      </div>
    </div>
  );
}

/* ------------------------------- Login ------------------------------- */

function Login({ onDone }: { onDone: () => void }) {
  const [user, setUser] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <form
        className="glass rise w-full max-w-sm rounded-3xl p-7"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr("");
          const r = await api("/api/admin/login", "POST", { username: user, password: pw });
          setBusy(false);
          if (r.ok) onDone();
          else setErr((r.json.error as string) ?? "Login failed");
        }}
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-gold">Organisers only</p>
        <h1 className="mt-1 font-display text-3xl text-white">Admin login</h1>
        <label className="label mt-6" htmlFor="un">
          Username
        </label>
        <input id="un" className="field" value={user} onChange={(e) => setUser(e.target.value)} autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false} />
        <label className="label mt-4" htmlFor="pw">
          Password
        </label>
        <input id="pw" type="password" className="field" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
        {err && <p className="mt-3 text-sm text-red-300">{err}</p>}
        <button className="btn btn-gold mt-5 w-full" disabled={busy || !pw || !user}>
          {busy ? "Checking…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}

/* ------------------------------ Shared bits ------------------------------ */

type Note = (t: string, ok?: boolean) => void;

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/65 backdrop-blur-sm sm:place-items-center" onClick={onClose}>
      <div className="sheet-in max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-ink-2 p-6 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl text-white">{title}</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function StudentFields({
  v,
  set,
}: {
  v: StudentForm;
  set: (k: "passengerName" | "gender" | "phone" | "passengerType", val: string) => void;
}) {
  return (
    <div className="space-y-3">
      <div>
        <label className="label">Passenger name</label>
        <input className="field" value={v.passengerName} onChange={(e) => set("passengerName", e.target.value)} maxLength={80} />
      </div>
      <GenderPicker value={v.gender} onChange={(g) => set("gender", g)} id="adm-gender" />
      <div>
        <label className="label" htmlFor="adm-ptype">Passenger type</label>
        <select id="adm-ptype" className="field" value={v.passengerType} onChange={(e) => set("passengerType", e.target.value)}>
          <option value="STUDENT">Student (Female / Male Student by gender)</option>
          <option value="TEACHER">Teacher</option>
        </select>
      </div>
      <div>
        <label className="label">Phone (optional)</label>
        <input className="field" value={v.phone} onChange={(e) => set("phone", e.target.value)} maxLength={18} inputMode="tel" />
      </div>
    </div>
  );
}

function useAvailable(data: AdminData) {
  return useMemo(() => {
    const layout = buildLayout(data.config);
    const booked = new Set(data.bookings.map((b) => b.seatLabel));
    const blocked = new Set(data.config.blockedSeats);
    return layout.seats.filter((s) => !booked.has(s.label) && !blocked.has(s.label));
  }, [data]);
}

function ManualReserve({ data, seat, onClose, reload, note }: { data: AdminData; seat?: string; onClose: () => void; reload: () => void; note: Note }) {
  const available = useAvailable(data);
  const [seatLabel, setSeatLabel] = useState(seat ?? available[0]?.label ?? "");
  const [f, setF] = useState<StudentForm>({ passengerName: "", gender: "", phone: "", passengerType: "STUDENT" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Modal title="Manual reservation" onClose={onClose}>
      <label className="label">Seat</label>
      <select className="field mb-3" value={seatLabel} onChange={(e) => setSeatLabel(e.target.value)}>
        {available.length === 0 && <option value="">No seats available</option>}
        {available.map((s) => (
          <option key={s.key} value={s.label}>
            {s.label} — {s.short}
          </option>
        ))}
      </select>
      <StudentFields v={f} set={(k, val) => setF((p) => ({ ...p, [k]: val }))} />
      {err && <p className="mt-3 text-sm text-red-300">{err}</p>}
      <button
        className="btn btn-gold mt-5 w-full"
        disabled={busy || !seatLabel}
        onClick={async () => {
          setBusy(true);
          setErr("");
          const r = await api("/api/admin/bookings", "POST", { seatLabel, ...f });
          setBusy(false);
          if (r.ok) {
            note(`Seat ${seatLabel} reserved for ${f.passengerName}.`);
            reload();
            onClose();
          } else setErr((r.json.error as string) ?? "Failed");
        }}
      >
        {busy ? "Reserving…" : "Reserve seat"}
      </button>
    </Modal>
  );
}

function ChangeSeat({ data, booking, onClose, reload, note }: { data: AdminData; booking: AdminBooking; onClose: () => void; reload: () => void; note: Note }) {
  const available = useAvailable(data);
  const [seat, setSeat] = useState(available[0]?.label ?? "");
  const [err, setErr] = useState("");
  return (
    <Modal title={`Change seat — ${booking.passengerName}`} onClose={onClose}>
      <p className="mb-3 text-sm text-slate-400">
        Currently in seat <b className="text-white">{booking.seatLabel}</b>. Move to:
      </p>
      <select className="field" value={seat} onChange={(e) => setSeat(e.target.value)}>
        {available.length === 0 && <option value="">No free seats</option>}
        {available.map((s) => (
          <option key={s.key} value={s.label}>
            {s.label} — {s.short}
          </option>
        ))}
      </select>
      {err && <p className="mt-3 text-sm text-red-300">{err}</p>}
      <button
        className="btn btn-gold mt-5 w-full"
        disabled={!seat}
        onClick={async () => {
          const r = await api(`/api/admin/bookings/${booking.id}`, "PATCH", { seatLabel: seat });
          if (r.ok) {
            note(`${booking.passengerName} moved to seat ${seat}.`);
            reload();
            onClose();
          } else setErr((r.json.error as string) ?? "Failed");
        }}
      >
        Move to seat {seat}
      </button>
    </Modal>
  );
}

function EditBooking({ booking, onClose, reload, note }: { booking: AdminBooking; onClose: () => void; reload: () => void; note: Note }) {
  const [f, setF] = useState<StudentForm>({ passengerName: booking.passengerName, gender: booking.gender, phone: booking.phone ?? "", passengerType: booking.passengerType ?? "STUDENT" });
  const [err, setErr] = useState("");
  return (
    <Modal title={`Edit details — seat ${booking.seatLabel}`} onClose={onClose}>
      <StudentFields v={f} set={(k, val) => setF((p) => ({ ...p, [k]: val }))} />
      {err && <p className="mt-3 text-sm text-red-300">{err}</p>}
      <button
        className="btn btn-gold mt-5 w-full"
        onClick={async () => {
          const r = await api(`/api/admin/bookings/${booking.id}`, "PATCH", { details: f });
          if (r.ok) {
            note("Booking updated.");
            reload();
            onClose();
          } else setErr((r.json.error as string) ?? "Failed");
        }}
      >
        Save changes
      </button>
    </Modal>
  );
}

async function cancelBooking(b: AdminBooking, reload: () => void, note: Note) {
  if (!window.confirm(`Cancel the reservation of ${b.passengerName} for seat ${b.seatLabel}? The seat becomes available again.`)) return;
  const r = await api(`/api/admin/bookings/${b.id}`, "DELETE");
  if (r.ok) {
    note(`Reservation for seat ${b.seatLabel} cancelled.`);
    reload();
  } else note((r.json.error as string) ?? "Failed", false);
}

/* ------------------------------ Bookings tab ------------------------------ */

function BookingsTab({ data, reload, note }: { data: AdminData; reload: () => void; note: Note }) {
  const [q, setQ] = useState("");
  const [modal, setModal] = useState<null | { type: "manual" } | { type: "move" | "edit"; b: AdminBooking }>(null);

  const order = useMemo(() => new Map(buildLayout(data.config).seats.map((s, i) => [s.label, i])), [data.config]);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return data.bookings
      .filter((b) => (!t || [b.passengerName, b.seatLabel, b.reference, b.phone ?? ""].some((x) => x.toLowerCase().includes(t))))
      .sort((a, b) => (order.get(a.seatLabel) ?? 999) - (order.get(b.seatLabel) ?? 999));
  }, [data.bookings, q, order]);

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input className="field sm:max-w-xs" placeholder="Search name, seat, reference…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex flex-1 gap-2 sm:justify-end">
          <button className="btn btn-gold" onClick={() => setModal({ type: "manual" })}>
            + Manual reserve
          </button>
          <button className="btn btn-ghost" onClick={() => downloadBookingsCsv().catch(() => note("Export failed.", false))}>
            <Download className="h-4 w-4" aria-hidden /> Export CSV
          </button>
        </div>
      </div>

      <p className="mt-4 text-xs text-slate-400">
        Showing {rows.length} of {data.bookings.length} bookings
      </p>

      <div className="glass mt-2 overflow-x-auto rounded-2xl">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="text-[11px] uppercase tracking-wider text-slate-400">
            <tr className="border-b border-white/10">
              {["Seat", "Passenger", "Gender", "Phone", "Booking code", "Reference", ""].map((h) => (
                <th key={h} className="px-4 py-3 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                  No bookings match.
                </td>
              </tr>
            )}
            {rows.map((b) => (
              <tr key={b.id} className="border-b border-white/5 last:border-0 hover:bg-white/[0.03]">
                <td className="px-4 py-3 font-display text-lg text-gold">{b.seatLabel}</td>
                <td className="px-4 py-3 font-medium text-white">{b.passengerName}</td>
                <td className="px-4 py-3"><span className="inline-flex items-center gap-1.5">{b.gender === "female" ? <Venus className="h-4 w-4 text-pink-300" aria-hidden /> : <Mars className="h-4 w-4 text-sky-300" aria-hidden />}{b.gender === "female" ? "Female" : "Male"}</span></td>
                <td className="px-4 py-3 text-slate-400">{b.phone ?? "—"}</td>
                <td className="px-4 py-3 font-mono text-xs text-slate-400">{b.code ?? "Manual"}</td>
                <td className="px-4 py-3 font-mono text-xs text-slate-400">{b.reference}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1.5">
                    <button className="btn btn-ghost btn-sm" onClick={() => setModal({ type: "move", b })}>
                      Change seat
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setModal({ type: "edit", b })}>
                      Edit
                    </button>
                    <button className="btn btn-danger btn-sm" onClick={() => cancelBooking(b, reload, note)}>
                      Cancel
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal?.type === "manual" && <ManualReserve data={data} onClose={() => setModal(null)} reload={reload} note={note} />}
      {modal?.type === "move" && <ChangeSeat data={data} booking={modal.b} onClose={() => setModal(null)} reload={reload} note={note} />}
      {modal?.type === "edit" && <EditBooking booking={modal.b} onClose={() => setModal(null)} reload={reload} note={note} />}
    </div>
  );
}

/* -------------------------------- Map tab -------------------------------- */

function MapTab({ data, reload, note }: { data: AdminData; reload: () => void; note: Note }) {
  const [pick, setPick] = useState<string | null>(null);
  const [modal, setModal] = useState<null | "manual" | "move" | "edit">(null);
  const [confirm, setConfirm] = useState<null | { seat: string; to: "AVAILABLE" | "UNAVAILABLE" }>(null);
  const [busy, setBusy] = useState(false);
  const titles = useMemo(() => Object.fromEntries(data.bookings.map((b) => [b.seatLabel, `${b.seatLabel}: ${b.passengerName}`])), [data.bookings]);
  const booking = data.bookings.find((b) => b.seatLabel === pick);
  const statusOf = (l: string) => data.seatStatuses?.[l] ?? "AVAILABLE";
  const counts = useMemo(() => {
    const c = { AVAILABLE: 0, BOOKED: 0, UNAVAILABLE: 0 };
    for (const v of Object.values(data.seatStatuses ?? {})) c[v]++;
    return c;
  }, [data.seatStatuses]);
  const unavailable = useMemo(() => Object.entries(data.seatStatuses ?? {}).filter(([, v]) => v === "UNAVAILABLE").map(([l]) => l), [data.seatStatuses]);
  const status = pick ? statusOf(pick) : null;

  async function applyChange() {
    if (!confirm) return;
    setBusy(true);
    const r = await api("/api/admin/seats/availability", "PUT", { seatLabel: confirm.seat, status: confirm.to });
    setBusy(false);
    if (r.ok) {
      note(confirm.to === "UNAVAILABLE" ? `Seat ${confirm.seat} is now unavailable. Passengers can no longer book it.` : `Seat ${confirm.seat} is available again.`);
    } else {
      note((r.json.error as string) ?? "Could not change the seat status.", false);
    }
    setConfirm(null);
    reload(); // always refresh so the map reflects the server's truth, also after an error
  }

  const badge = (st: "AVAILABLE" | "BOOKED" | "UNAVAILABLE") =>
    st === "AVAILABLE"
      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
      : st === "BOOKED"
        ? "border-red-400/40 bg-red-500/15 text-red-200"
        : "border-slate-400/40 bg-slate-500/20 text-slate-200";
  const label = { AVAILABLE: "Available", BOOKED: "Booked", UNAVAILABLE: "Unavailable" } as const;

  return (
    <div className="grid gap-6 md:grid-cols-[auto_1fr]">
      <div className="min-w-0">
        <SeatMap2D config={data.config} booked={data.bookings.map((b) => b.seatLabel)} genders={Object.fromEntries(data.bookings.map((b) => [b.seatLabel, b.gender]))} selected={pick} onPick={setPick} titles={titles} />
        <Legend className="mt-4 justify-center" />
      </div>
      <div className="min-w-0 space-y-4">
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {(["AVAILABLE", "BOOKED", "UNAVAILABLE"] as const).map((st) => (
            <div key={st} className={`rounded-2xl border px-3 py-3 text-center ${badge(st)}`}>
              <p className="font-display text-2xl leading-none">{counts[st]}</p>
              <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em]">{label[st]}</p>
            </div>
          ))}
        </div>

        <div className="glass h-fit rounded-3xl p-5 sm:p-6">
          {!pick && <p className="text-sm text-slate-400">Select a seat on the map to see its status, reserve it manually, or mark it unavailable / available.</p>}
          {pick && status && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <p className="font-display text-2xl text-white">Seat {pick}</p>
              <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] ${badge(status)}`}>{label[status]}</span>
            </div>
          )}
          {pick && booking && (
            <>
              <p className="mt-1 font-display text-2xl text-white">{booking.passengerName}</p>
              <p className="text-sm text-slate-300">
                {booking.gender === "female" ? "Female" : "Male"} · {booking.code ?? "Manual reservation"}
              </p>
              <p className="mt-1 font-mono text-xs text-slate-500">{booking.reference}</p>
              <p className="mt-3 text-xs text-slate-400">A booked seat cannot be marked unavailable. Cancel or move the booking first.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="btn btn-ghost btn-sm" onClick={() => setModal("move")}>
                  Change seat
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => setModal("edit")}>
                  Edit
                </button>
                <button className="btn btn-danger btn-sm" onClick={() => cancelBooking(booking, reload, note)}>
                  Cancel reservation
                </button>
              </div>
            </>
          )}
          {pick && !booking && status === "AVAILABLE" && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <button className="btn btn-gold" onClick={() => setModal("manual")}>
                Reserve manually
              </button>
              <button className="btn btn-ghost" onClick={() => setConfirm({ seat: pick, to: "UNAVAILABLE" })}>
                Mark unavailable
              </button>
            </div>
          )}
          {pick && !booking && status === "UNAVAILABLE" && (
            <>
              <p className="mb-3 text-sm text-slate-400">Passengers cannot select or book this seat.</p>
              <button className="btn btn-gold" onClick={() => setConfirm({ seat: pick, to: "AVAILABLE" })}>
                Make available
              </button>
            </>
          )}
        </div>

        <div className="glass rounded-3xl p-5 sm:p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">Unavailable seats ({unavailable.length})</p>
          {unavailable.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No seats are blocked.</p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {unavailable.map((l) => (
                <button key={l} className="chip" data-active={pick === l} onClick={() => setPick(l)} aria-label={`Select unavailable seat ${l}`}>
                  {l}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {confirm && (
        <Modal title={confirm.to === "UNAVAILABLE" ? `Mark seat ${confirm.seat} unavailable?` : `Make seat ${confirm.seat} available?`} onClose={() => !busy && setConfirm(null)}>
          <p className="text-sm text-slate-300">
            {confirm.to === "UNAVAILABLE"
              ? "Passengers will no longer be able to select or book this seat. You can restore it at any time."
              : "Passengers will be able to select and book this seat again."}
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button className="btn btn-ghost" disabled={busy} onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button className="btn btn-gold" disabled={busy} onClick={applyChange}>
              {busy ? "Saving…" : confirm.to === "UNAVAILABLE" ? "Mark unavailable" : "Make available"}
            </button>
          </div>
        </Modal>
      )}
      {modal === "manual" && pick && <ManualReserve data={data} seat={pick} onClose={() => setModal(null)} reload={reload} note={note} />}
      {modal === "move" && booking && <ChangeSeat data={data} booking={booking} onClose={() => setModal(null)} reload={reload} note={note} />}
      {modal === "edit" && booking && <EditBooking booking={booking} onClose={() => setModal(null)} reload={reload} note={note} />}
    </div>
  );
}

/* ------------------------------- Layout tab ------------------------------- */

function NumField({ label, value, min, max, onChange, hint }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; hint?: string }) {
  return (
    <div>
      <label className="label">{label}</label>
      <div className="flex items-center gap-2">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(Math.max(min, value - 1))} aria-label={`Decrease ${label}`}>
          −
        </button>
        <span className="w-8 text-center font-display text-xl text-white">{value}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(Math.min(max, value + 1))} aria-label={`Increase ${label}`}>
          +
        </button>
      </div>
      {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}

function LayoutTab({ data, reload, note }: { data: AdminData; reload: () => void; note: Note }) {
  const [d, setD] = useState<BusConfig>(data.config ?? DEFAULT_CONFIG);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const layout = useMemo(() => buildLayout(d), [d]);
  const bookedKeys = useMemo(() => {
    const old = buildLayout(data.config);
    const keyOf = new Map(old.seats.map((s) => [s.label, s.key]));
    return new Set(data.bookings.map((b) => keyOf.get(b.seatLabel)).filter(Boolean) as string[]);
  }, [data]);
  const bookedNew = useMemo(() => layout.seats.filter((s) => bookedKeys.has(s.key)).map((s) => s.label), [layout, bookedKeys]);

  const upd = (p: Partial<BusConfig>) => {
    setD((c) => {
      const n = { ...c, ...p };
      if (n.backRowSeats > n.leftSeats + n.rightSeats + 1) n.backRowSeats = n.leftSeats + n.rightSeats + 1;
      return n;
    });
  };

  const valid = new Set(layout.seats.map((s) => s.label));
  const blocked = d.blockedSeats.filter((l) => valid.has(l));
  const dirty = JSON.stringify({ ...d, blockedSeats: blocked }) !== JSON.stringify(data.config);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
      <div className="glass space-y-6 rounded-3xl p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ["busName", "Bus name"],
              ["busNumber", "Bus number / plate"],
              ["busType", "Bus type"],
              ["departure", "Departure details"],
            ] as const
          ).map(([k, l]) => (
            <div key={k}>
              <label className="label">{l}</label>
              <input className="field" value={d[k]} onChange={(e) => upd({ [k]: e.target.value })} maxLength={120} />
            </div>
          ))}
          <div>
            <label className="label" htmlFor="cfg-departure-date">Travel date</label>
            <input
              id="cfg-departure-date"
              type="date"
              className="field"
              value={d.departureDate ?? ""}
              onChange={(e) => upd({ departureDate: e.target.value || undefined })}
            />
            <p className="mt-1 text-[11px] text-slate-500">Used by the homepage ticket search. Leave empty while the date is not announced.</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
          <NumField label="Rows" value={d.rows} min={1} max={20} onChange={(n) => upd({ rows: n })} />
          <NumField label="Left seats / row" value={d.leftSeats} min={0} max={3} onChange={(n) => upd({ leftSeats: n })} hint="Left of the aisle" />
          <NumField label="Right seats / row" value={d.rightSeats} min={0} max={3} onChange={(n) => upd({ rightSeats: n })} hint="Right of the aisle" />
          <NumField label="Back row seats" value={d.backRowSeats} min={0} max={Math.min(7, d.leftSeats + d.rightSeats + 1)} onChange={(n) => upd({ backRowSeats: n })} hint="0 = none" />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Seat numbering</label>
            <p className="field flex items-center text-sm text-slate-300">Row letter + seat (A1, A2 … B1, B2 …)</p>
          </div>
          <p className="self-end rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-300">
            Every passenger booking needs a one-time <b>booking code</b> (one code = one seat). Manage codes in the <b>Booking Codes</b> tab.
          </p>
        </div>

        {err && <p className="rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-200">{err}</p>}

        <div className="flex flex-wrap items-center gap-3">
          <button
            className="btn btn-gold"
            disabled={busy || !dirty}
            onClick={async () => {
              setBusy(true);
              setErr("");
              const r = await api("/api/admin/config", "PUT", { ...d, blockedSeats: blocked });
              setBusy(false);
              if (r.ok) {
                note(`Layout saved (${layout.seats.length - blocked.length} bookable seats).`);
                reload();
              } else setErr((r.json.error as string) ?? "Failed to save");
            }}
          >
            {busy ? "Saving…" : "Save layout"}
          </button>
          <button className="btn btn-ghost" disabled={!dirty} onClick={() => setD(data.config)}>
            Discard changes
          </button>
          <span className="text-xs text-slate-500">The coach must always have exactly 45 passenger seats (driver not included). Existing bookings stay in the same physical seat when the layout changes.</span>
        </div>
      </div>

      <div>
        <p className="mb-2 text-center text-xs text-slate-400">
          Preview · <b className="text-white">{layout.seats.length - blocked.length}</b> bookable seats. Tap a seat to mark it unavailable (grey).
        </p>
        <SeatMap2D
          config={d}
          booked={bookedNew}
          blocked={blocked}
          compact
          onPick={(l) => {
            if (bookedNew.includes(l)) return note(`Seat ${l} is booked — move or cancel the booking before blocking it.`, false);
            upd({ blockedSeats: blocked.includes(l) ? blocked.filter((x) => x !== l) : [...blocked, l] });
          }}
        />
        <Legend className="mt-3 justify-center" />
      </div>
    </div>
  );
}
