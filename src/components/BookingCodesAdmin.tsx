"use client";

import { useCallback, useEffect, useState } from "react";
import { api, saveTextFile } from "@/lib/adminApi";

type Status = "UNUSED" | "USED" | "REVOKED";
interface CodeRow {
  id: number;
  code: string; // masked
  status: Status;
  createdAt: string;
  usedAt: string | null;
  revokedAt: string | null;
  seat: string | null;
  seatReleased: boolean;
  reference: string | null;
}
interface CodesData {
  summary: Record<Status, number>;
  codes: CodeRow[];
}

const BADGE: Record<Status, string> = {
  UNUSED: "bg-emerald-500/15 text-[#5fd99a] border-emerald-400/30",
  USED: "bg-sky-500/15 text-sky-300 border-sky-400/30",
  REVOKED: "bg-red-500/15 text-red-300 border-red-400/30",
};

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";

export function CodesTab({ note }: { note: (t: string, ok?: boolean) => void }) {
  const [filter, setFilter] = useState<Status | "ALL">("ALL");
  const [data, setData] = useState<CodesData | null>(null);
  const [count, setCount] = useState("10");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // Plaintext codes exist ONLY here, in memory, right after generation. The database keeps hashes.
  const [fresh, setFresh] = useState<{ codes: string[]; at: string } | null>(null);

  const load = useCallback(async () => {
    const r = await api(`/api/admin/codes${filter === "ALL" ? "" : `?status=${filter}`}`);
    if (r.ok) setData(r.json as unknown as CodesData);
    else if (r.status === 401) window.location.reload();
  }, [filter]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const generate = async (n: number) => {
    setBusy(true);
    setErr("");
    const r = await api("/api/admin/codes", "POST", { count: n });
    setBusy(false);
    if (!r.ok) {
      setErr((r.json.error as string) ?? "Could not generate codes.");
      return;
    }
    setFresh({ codes: r.json.codes as string[], at: r.json.generatedAt as string });
    note(`${n} booking code${n === 1 ? "" : "s"} generated.`);
    setFilter("ALL");
    load();
  };

  const copy = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      note(msg);
    } catch {
      note("Copy failed — use Download instead.", false);
    }
  };

  const revoke = async (c: CodeRow) => {
    if (!window.confirm(`Revoke code ${c.code}? It will no longer be usable for booking.`)) return;
    const r = await api(`/api/admin/codes/${c.id}/revoke`, "POST");
    if (r.ok) note("Code revoked.");
    else note((r.json.error as string) ?? "Could not revoke.", false);
    load();
  };

  const s = data?.summary;
  const total = s ? s.UNUSED + s.USED + s.REVOKED : 0;
  const stamp = fresh ? fresh.at.slice(0, 16).replace(/[:T]/g, "-") : "";

  return (
    <div className="space-y-6">
      <section className="glass rounded-2xl p-5">
        <h2 className="font-display text-xl text-white">Booking Code Management</h2>
        <p className="mt-1 text-sm text-slate-400">
          Each passenger needs a one-time code to book a seat. One code = one booking. Codes are stored as hashes, so the full code is shown
          only once, right after generation.
        </p>
        <form
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(count);
            if (!Number.isInteger(n) || n < 1 || n > 500) return setErr("Enter a whole number between 1 and 500.");
            generate(n);
          }}
        >
          <div>
            <label className="label" htmlFor="gen-count">
              How many codes?
            </label>
            <input id="gen-count" className="field w-32" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))} />
          </div>
          <button className="btn btn-gold" disabled={busy}>
            {busy ? "Generating…" : "Generate codes"}
          </button>
          <div className="flex gap-2">
            {[1, 10, 50].map((n) => (
              <button key={n} type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setCount(String(n))}>
                {n}
              </button>
            ))}
          </div>
        </form>
        {err && <p className="mt-3 text-sm text-red-300">{err}</p>}
      </section>

      {fresh && (
        <section className="rounded-2xl border border-gold/40 bg-gold/10 p-5" aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-lg text-white">
                {fresh.codes.length} new code{fresh.codes.length === 1 ? "" : "s"}
              </h3>
              <p className="text-sm text-gold-soft">Copy or download them now. For security they cannot be shown in full again.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-gold btn-sm" onClick={() => copy(fresh.codes.join("\n"), "Codes copied to clipboard.")}>
                Copy all
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => saveTextFile(`booking-codes-${stamp}.txt`, fresh.codes.join("\r\n") + "\r\n")}>
                Download .txt
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  saveTextFile(`booking-codes-${stamp}.csv`, "Booking Code\r\n" + fresh.codes.map((c) => `"${c}"`).join("\r\n") + "\r\n", "text/csv;charset=utf-8")
                }
              >
                Download .csv
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  if (window.confirm("Hide these codes? You will not be able to view them in full again.")) setFresh(null);
                }}
              >
                Hide
              </button>
            </div>
          </div>
          <ul className="mt-4 grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
            {fresh.codes.map((c) => (
              <li key={c}>
                <button
                  type="button"
                  onClick={() => copy(c, `${c} copied.`)}
                  className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-left font-mono text-sm tracking-wider text-white transition hover:border-gold/60"
                  title="Click to copy"
                >
                  {c}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["ALL", "All", total],
              ["UNUSED", "Unused", s?.UNUSED ?? 0],
              ["USED", "Used", s?.USED ?? 0],
              ["REVOKED", "Revoked", s?.REVOKED ?? 0],
            ] as [Status | "ALL", string, number][]
          ).map(([id, l, n]) => (
            <button key={id} className="chip" data-active={filter === id} onClick={() => setFilter(id)}>
              {l} <span className="ml-1 opacity-70">{n}</span>
            </button>
          ))}
        </div>

        <div className="glass mt-3 overflow-x-auto rounded-2xl">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-[11px] uppercase tracking-wider text-slate-400">
              <tr className="border-b border-white/10">
                {["Booking code", "Status", "Created", "Used", "Seat", ""].map((h) => (
                  <th key={h} className="px-4 py-3 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!data && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    Loading…
                  </td>
                </tr>
              )}
              {data && data.codes.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    No codes here yet.
                  </td>
                </tr>
              )}
              {data?.codes.map((c) => (
                <tr key={c.id} className="border-b border-white/5 last:border-0 hover:bg-white/[0.03]">
                  <td className="px-4 py-3 font-mono text-xs tracking-wider text-white">{c.code}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold tracking-wider ${BADGE[c.status]}`}>{c.status}</span>
                  </td>
                  <td className="px-4 py-3 text-slate-400">{fmt(c.createdAt)}</td>
                  <td className="px-4 py-3 text-slate-400">{c.status === "REVOKED" ? `Revoked ${fmt(c.revokedAt)}` : fmt(c.usedAt)}</td>
                  <td className="px-4 py-3 font-display text-lg text-gold">
                    {c.seat ?? "—"}
                    {c.seat && c.seatReleased && <span className="ml-2 font-sans text-[10px] font-semibold text-slate-500">(cancelled)</span>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {c.status === "UNUSED" && (
                      <button className="btn btn-danger btn-sm" onClick={() => revoke(c)}>
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && data.codes.length >= 2000 && <p className="mt-2 text-xs text-slate-500">Showing the newest 2,000 codes.</p>}
      </section>
    </div>
  );
}
