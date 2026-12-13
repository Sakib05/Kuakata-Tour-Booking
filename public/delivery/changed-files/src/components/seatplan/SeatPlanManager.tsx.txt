"use client";

import { AlertTriangle, CheckCircle2, Download, Eye, FileText, Lock, Printer, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { BusConfig } from "@/lib/layout";
import { api } from "@/lib/adminApi";
import { downloadSeatPlanPdf, printSeatPlan } from "@/lib/seatplan/export";
import {
  buildPlan,
  CATEGORY_LABEL,
  formatPlanDate,
  validatePlan,
  type BookingInput,
  type Issue,
  type PdfOptions,
  type PlanSnapshot,
  type SeatPlanSettings,
  type Unassigned,
  type VersionFull,
  type VersionSummary,
} from "@/lib/seatplan/model";
import type { DocMeta, StatusLabel } from "@/lib/seatplan/render";
import { OptionsForm } from "./OptionsForm";
import { PlanPreview } from "./PlanPreview";

type Note = (t: string, ok?: boolean) => void;

interface Overview {
  settings: SeatPlanSettings;
  live: {
    plan: PlanSnapshot;
    issues: Issue[];
    unassigned: Unassigned[];
    ignoredPins: { reference: string; seat: string; reason: string }[];
    fingerprint: string;
    config: BusConfig;
    bookings: BookingInput[];
  };
  versions: VersionSummary[];
  draft: { id: number; version: number; fingerprint: string; stale: boolean } | null;
  current: { id: number; version: number; fingerprint: string; upToDate: boolean } | null;
}

interface Source {
  plan: PlanSnapshot;
  options: PdfOptions;
  meta: DocMeta;
  heading: string;
}

const STATUS_STYLE: Record<string, string> = {
  FINALIZED: "border-emerald-400/40 bg-emerald-500/10 text-emerald-200",
  DRAFT: "border-amber-400/40 bg-amber-500/10 text-amber-200",
  SUPERSEDED: "border-slate-400/30 bg-slate-500/10 text-slate-300",
};

function Section({ title, hint, children, right }: { title: string; hint?: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="glass rounded-2xl p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-lg text-white">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return createPortal(
    <div className="fixed inset-0 z-[55] grid place-items-end bg-black/70 backdrop-blur-sm sm:place-items-center" onClick={onClose}>
      <div className="sheet-in max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-ink-2 p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <h2 className="mb-3 font-display text-xl text-white">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function SeatPlanManager({ note, onSessionExpired }: { note: Note; onSessionExpired: () => void }) {
  const [ov, setOv] = useState<Overview | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [local, setLocal] = useState<SeatPlanSettings | null>(null);
  const [busy, setBusy] = useState("");
  const [preview, setPreview] = useState<(Source & { refresh?: () => Promise<void> }) | null>(null);
  const [confirmFinal, setConfirmFinal] = useState(false);
  const [finalIssues, setFinalIssues] = useState<Issue[] | null>(null);
  const [finalErr, setFinalErr] = useState<string | null>(null);

  const load = useCallback(
    async (resetLocal = false) => {
      const r = await api("/api/admin/seat-plan");
      if (r.status === 401) return onSessionExpired();
      if (!r.ok) {
        setLoadErr((r.json.error as string) ?? "The seat plan data could not be loaded.");
        return null;
      }
      setLoadErr(null);
      const next = r.json as unknown as Overview;
      setOv(next);
      setLocal((cur) => (resetLocal || !cur ? next.settings : cur));
      return next;
    },
    [onSessionExpired],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(true);
  }, [load]);

  const dirty = !!ov && !!local && !sameJson(local, ov.settings);

  /* instant recomputation of the plan for the (possibly unsaved) allocation settings: same pure engine as the server */
  const localBuild = useMemo(() => {
    if (!ov || !local) return null;
    return buildPlan({ config: ov.live.config, bookings: ov.live.bookings, settings: local, generatedAt: ov.live.plan.generatedAt });
  }, [ov, local]);
  const localIssues = useMemo(
    () => (localBuild && ov ? validatePlan(localBuild.plan, { unassigned: localBuild.unassigned, live: ov.live.bookings }) : []),
    [localBuild, ov],
  );

  const usableSeats = useMemo(() => (localBuild ? localBuild.plan.seats.filter((s) => !s.blocked).map((s) => s.label) : []), [localBuild]);

  if (loadErr) return <p className="glass rounded-2xl p-5 text-sm text-red-200">{loadErr}</p>;
  if (!ov || !local || !localBuild) return <p className="pulse-soft p-10 text-center text-sm text-slate-400">Loading seat plan…</p>;

  const errors = localIssues.filter((i) => i.level === "error");
  const warnings = localIssues.filter((i) => i.level === "warning");
  const c = localBuild.plan.counts;

  /* ------------------------------ source selection ------------------------------ */

  const metaFor = (v: VersionSummary | VersionFull): DocMeta => ({
    status: v.status as StatusLabel,
    version: v.version,
    generatedAt: v.createdAt,
    finalizedAt: v.finalizedAt,
  });

  const fetchVersion = async (id: number): Promise<VersionFull | null> => {
    const r = await api(`/api/admin/seat-plan/versions/${id}`);
    if (r.status === 401) {
      onSessionExpired();
      return null;
    }
    if (!r.ok) {
      note((r.json.error as string) ?? "Could not load that version.", false);
      return null;
    }
    return r.json.version as VersionFull;
  };

  const versionSource = (v: VersionFull): Source => ({
    plan: v.snapshot,
    options: v.pdfOptions,
    meta: metaFor(v),
    heading: `Version ${v.version} · ${v.status.charAt(0) + v.status.slice(1).toLowerCase()}`,
  });

  const liveSource = (): Source => ({
    plan: { ...localBuild.plan, generatedAt: new Date().toISOString() },
    options: local.pdf,
    meta: { status: "LIVE PREVIEW", version: null, generatedAt: new Date().toISOString() },
    heading: "Live preview from current bookings (not saved)",
  });

  /** What "Preview / Download / Print" use: unsaved edits → live data; else the up-to-date official version; else the draft; else live. */
  const resolveSource = async (): Promise<Source | null> => {
    if (!dirty) {
      if (ov.current?.upToDate) {
        const v = await fetchVersion(ov.current.id);
        return v ? versionSource(v) : null;
      }
      if (ov.draft && !ov.draft.stale) {
        const v = await fetchVersion(ov.draft.id);
        return v ? versionSource(v) : null;
      }
    }
    return liveSource();
  };

  const sourceNote = dirty
    ? "Unsaved allocation changes: previews show a live preview (not saved)."
    : ov.current?.upToDate
      ? `Previews, downloads and prints use finalized Version ${ov.current.version}.`
      : ov.draft && !ov.draft.stale
        ? `Previews, downloads and prints use Draft Version ${ov.draft.version}.`
        : "No saved version matches the current bookings: previews show a live preview (not saved). Downloads and prints are always clean, without a watermark.";

  /* --------------------------------- actions --------------------------------- */

  const guard = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    try {
      await fn();
    } catch (e) {
      note(e instanceof Error ? e.message : "That did not work. Please try again.", false);
    } finally {
      setBusy("");
    }
  };

  const saveSettings = async (): Promise<boolean> => {
    const r = await api("/api/admin/seat-plan/settings", "PUT", local);
    if (r.status === 401) {
      onSessionExpired();
      return false;
    }
    if (!r.ok) {
      note((r.json.error as string) ?? "Settings could not be saved.", false);
      return false;
    }
    await load(true);
    return true;
  };

  const makeRefresh = (): (() => Promise<void>) => async () => {
    const next = await load();
    if (!next) return;
    const again = await resolveSourceFrom(next);
    if (again) setPreview({ ...again, refresh: makeRefresh() });
  };

  const openPreview = () =>
    guard("preview", async () => {
      const s = await resolveSource();
      if (!s) return;
      setPreview({ ...s, refresh: makeRefresh() });
    });

  // used by the preview's Refresh button (state may not have re-rendered yet, so work from the fresh overview)
  const resolveSourceFrom = async (next: Overview): Promise<Source | null> => {
    if (next.current?.upToDate) {
      const v = await fetchVersion(next.current.id);
      return v ? versionSource(v) : null;
    }
    if (next.draft && !next.draft.stale) {
      const v = await fetchVersion(next.draft.id);
      return v ? versionSource(v) : null;
    }
    const b = buildPlan({ config: next.live.config, bookings: next.live.bookings, settings: next.settings, generatedAt: new Date().toISOString() });
    return {
      plan: b.plan,
      options: next.settings.pdf,
      meta: { status: "LIVE PREVIEW", version: null, generatedAt: b.plan.generatedAt },
      heading: "Live preview from current bookings (not saved)",
    };
  };

  const generate = () =>
    guard("generate", async () => {
      if (dirty && !(await saveSettings())) return;
      const r = await api("/api/admin/seat-plan/generate", "POST");
      if (r.status === 401) return onSessionExpired();
      if (!r.ok) return note((r.json.error as string) ?? "The seat plan could not be generated.", false);
      const v = r.json.version as VersionSummary;
      await load(true);
      note(`Seat plan Version ${v.version} generated as a draft (${v.totalPassengers} passengers). Review the preview, then finalize.`);
      const full = await fetchVersion(v.id);
      if (full) setPreview({ ...versionSource(full), refresh: undefined });
    });

  const exportSource = (kind: "pdf" | "print") =>
    guard(kind, async () => {
      const s = await resolveSource();
      if (!s) return;
      if (kind === "pdf") await downloadSeatPlanPdf(s.plan, s.options, s.meta);
      else await printSeatPlan(s.plan, s.options, s.meta);
    });

  const exportVersion = (id: number, kind: "pdf" | "print" | "preview") =>
    guard(`v${id}${kind}`, async () => {
      const v = await fetchVersion(id);
      if (!v) return;
      const s = versionSource(v);
      if (kind === "pdf") await downloadSeatPlanPdf(s.plan, s.options, s.meta);
      else if (kind === "print") await printSeatPlan(s.plan, s.options, s.meta);
      else setPreview({ ...s, refresh: undefined });
    });

  const finalize = () =>
    guard("finalize", async () => {
      if (!ov.draft) return;
      setFinalErr(null);
      setFinalIssues(null);
      const r = await api("/api/admin/seat-plan/finalize", "POST", { id: ov.draft.id });
      if (r.status === 401) return onSessionExpired();
      if (!r.ok) {
        setFinalErr((r.json.error as string) ?? "The seat plan could not be finalized.");
        setFinalIssues((r.json.issues as Issue[] | undefined) ?? null);
        await load();
        return;
      }
      const v = r.json.version as VersionSummary;
      setConfirmFinal(false);
      await load(true);
      note(`Version ${v.version} is finalized and locked. The previous version is kept as Superseded.`);
    });

  const discard = () =>
    guard("discard", async () => {
      const r = await api("/api/admin/seat-plan/draft", "DELETE");
      if (!r.ok) return note((r.json.error as string) ?? "Could not discard the draft.", false);
      await load();
      note("Draft discarded. Finalized versions are untouched.");
    });

  const canFinalize = !!ov.draft && !ov.draft.stale && !dirty && errors.length === 0;
  const finalizeWhy = !ov.draft
    ? "Generate a seat plan first."
    : dirty
      ? "Save or generate with your allocation changes first."
      : ov.draft.stale
        ? "Bookings or allocation changed after the draft was generated. Regenerate first."
        : errors.length
          ? "Fix the validation errors first."
          : "";

  const setPin = (ref: string, seat: string) =>
    setLocal((s) => {
      if (!s) return s;
      const pins = { ...s.pins };
      if (seat) pins[ref] = seat;
      else delete pins[ref];
      return { ...s, pins };
    });

  const pinCount = Object.keys(local.pins).length;

  return (
    <div className="space-y-5">
      {/* ----------------------------- status ----------------------------- */}
      <Section title="Seat Plan Management" hint="Official bus seat plan for Satkhira Government College, Department of Accounting. Built from confirmed bookings and the physical bus layout.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {[
            ["Passengers", c.total],
            ["Seat capacity", c.capacity],
            ["Unallocated", c.unallocated],
            ["Teachers", c.teacher],
            ["Female students", c.femaleStudent],
            ["Male students", c.maleStudent],
          ].map(([l, v]) => (
            <div key={String(l)} className="rounded-xl border border-white/10 bg-black/20 px-3 py-2.5">
              <p className="font-display text-2xl leading-none text-white">{v}</p>
              <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">{l}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 space-y-2">
          {ov.current ? (
            ov.current.upToDate && !dirty ? (
              <Banner tone="ok" icon={<Lock className="h-4 w-4" aria-hidden />}>
                Version {ov.current.version} is finalized and matches the live bookings. It is locked and cannot be changed.
              </Banner>
            ) : (
              <Banner tone="warn" icon={<AlertTriangle className="h-4 w-4" aria-hidden />}>
                The live bookings or allocation no longer match finalized Version {ov.current.version}. That document is unchanged and remains the current official version. Generate and finalize a new version to update it.
              </Banner>
            )
          ) : (
            <Banner tone="info" icon={<FileText className="h-4 w-4" aria-hidden />}>
              No version has been finalized yet.
            </Banner>
          )}
          {ov.draft && (
            <Banner tone={ov.draft.stale ? "warn" : "info"} icon={<FileText className="h-4 w-4" aria-hidden />}>
              Draft Version {ov.draft.version} exists{ov.draft.stale ? " but is out of date (bookings or allocation changed). Regenerate it." : " and matches the live bookings."}
            </Banner>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn btn-gold" disabled={busy !== ""} onClick={generate}>
            <RefreshCw className={`h-4 w-4 ${busy === "generate" ? "animate-spin" : ""}`} aria-hidden /> {ov.draft ? "Regenerate Seat Plan" : "Generate Seat Plan"}
          </button>
          <button className="btn btn-blue" disabled={busy !== ""} onClick={openPreview}>
            <Eye className="h-4 w-4" aria-hidden /> Preview Seat Plan
          </button>
          <button className="btn btn-ghost" disabled={busy !== ""} onClick={() => exportSource("pdf")}>
            <Download className="h-4 w-4" aria-hidden /> {busy === "pdf" ? "Preparing…" : "Download Seat Plan PDF"}
          </button>
          <button className="btn btn-ghost" disabled={busy !== ""} onClick={() => exportSource("print")}>
            <Printer className="h-4 w-4" aria-hidden /> {busy === "print" ? "Preparing…" : "Print Seat Plan"}
          </button>
          <button className="btn btn-ghost" disabled={busy !== "" || !canFinalize} onClick={() => setConfirmFinal(true)} title={finalizeWhy}>
            <Lock className="h-4 w-4" aria-hidden /> Finalize Seat Plan
          </button>
          {ov.draft && (
            <button className="btn btn-danger" disabled={busy !== ""} onClick={discard}>
              <Trash2 className="h-4 w-4" aria-hidden /> Discard draft
            </button>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-400">{sourceNote}</p>
        {!canFinalize && finalizeWhy && <p className="mt-1 text-xs text-slate-500">Finalize: {finalizeWhy}</p>}
      </Section>

      {/* ---------------------------- validation ---------------------------- */}
      <Section title="Validation" hint="The same checks run again on the server before a plan can be finalized.">
        {errors.length === 0 && (
          <p className="flex items-center gap-2 text-sm text-emerald-200">
            <CheckCircle2 className="h-4 w-4" aria-hidden /> No duplicate passengers or seats, within bus capacity, categories and bookings valid, diagram and list identical.
          </p>
        )}
        <ul className="mt-2 space-y-1.5">
          {[...errors, ...warnings].map((i, k) => (
            <li key={k} className={`flex gap-2 rounded-xl border px-3 py-2 text-sm ${i.level === "error" ? "border-red-400/40 bg-red-950/40 text-red-100" : "border-amber-400/30 bg-amber-950/30 text-amber-100"}`}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>{i.message}</span>
            </li>
          ))}
        </ul>
        {localBuild.ignoredPins.length > 0 && (
          <ul className="mt-2 space-y-1.5">
            {localBuild.ignoredPins.map((p) => (
              <li key={p.reference} className="rounded-xl border border-amber-400/30 bg-amber-950/30 px-3 py-2 text-sm text-amber-100">
                Manual seat {p.seat} for {p.reference} is ignored: {p.reason}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {/* --------------------------- configuration --------------------------- */}
      <Section
        title="Edit / Reconfigure Seat Allocation"
        hint="Teachers sit in the front seats, then female students, then male students, following the physical rows of the bus. Passenger counts come from confirmed bookings: change a passenger's type or gender under Bookings → Edit."
        right={
          <div className="flex gap-2">
            <button className="btn btn-ghost btn-sm" disabled={!dirty || busy !== ""} onClick={() => setLocal(ov.settings)}>
              <RotateCcw className="h-4 w-4" aria-hidden /> Undo changes
            </button>
            <button
              className="btn btn-gold btn-sm"
              disabled={!dirty || busy !== ""}
              onClick={() =>
                guard("save", async () => {
                  if (await saveSettings()) note("Allocation and document settings saved. Regenerate the seat plan to create a new version.");
                })
              }
            >
              Save changes
            </button>
          </div>
        }
      >
        {dirty && <p className="mb-3 rounded-xl border border-amber-400/30 bg-amber-950/30 px-3 py-2 text-xs text-amber-100">You have unsaved changes. The numbers, validation and preview above already reflect them.</p>}

        <fieldset className="mb-4">
          <legend className="label">Seating rule</legend>
          <div className="mt-1 grid gap-2 sm:grid-cols-2">
            {(
              [
                ["college", "College order", "Teachers first, then Female Students, then Male Students, filling the physical seats front to back, left to right."],
                ["booked", "As booked", "Everyone keeps the seat printed on their ticket. Categories are shown but not reordered."],
              ] as const
            ).map(([id, t, d]) => (
              <label key={id} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${local.mode === id ? "border-gold/60 bg-gold/10" : "border-white/10 bg-black/20"}`}>
                <input type="radio" name="sp-mode" className="mt-1 h-4 w-4 accent-[#e3b95a]" checked={local.mode === id} onChange={() => setLocal({ ...local, mode: id })} />
                <span>
                  <span className="block text-sm font-semibold text-white">{t}</span>
                  <span className="block text-xs text-slate-400">{d}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <details className="mb-4 rounded-xl border border-white/10 bg-black/20 p-3" open>
          <summary className="cursor-pointer text-sm font-semibold text-white">Document settings (paper, content, optional fields)</summary>
          <div className="mt-3">
            <OptionsForm value={local.pdf} onChange={(pdf) => setLocal({ ...local, pdf })} />
          </div>
        </details>

        <details className="mb-4 rounded-xl border border-white/10 bg-black/20 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-white">Document headings</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(
              [
                ["college", "College"],
                ["department", "Department"],
                ["title", "Seat plan title"],
                ["listTitle", "Passenger list title"],
              ] as const
            ).map(([k, l]) => (
              <div key={k}>
                <label className="label" htmlFor={`sp-h-${k}`}>
                  {l}
                </label>
                <input id={`sp-h-${k}`} className="field" maxLength={160} value={local.headings[k]} onChange={(e) => setLocal({ ...local, headings: { ...local.headings, [k]: e.target.value } })} />
              </div>
            ))}
          </div>
        </details>

        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">Seat assignment ({localBuild.plan.passengers.length} passengers)</h3>
          {pinCount > 0 && (
            <button className="btn btn-ghost btn-sm" onClick={() => setLocal({ ...local, pins: {} })}>
              Clear {pinCount} manual seat{pinCount === 1 ? "" : "s"}
            </button>
          )}
        </div>
        {localBuild.unassigned.length > 0 && (
          <p className="mb-2 rounded-xl border border-red-400/40 bg-red-950/40 px-3 py-2 text-sm text-red-100">
            {localBuild.unassigned.length} passenger(s) have no seat: {localBuild.unassigned.map((u) => u.name).join(", ")}.
          </p>
        )}
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="bg-white/5 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-2">SL</th>
                <th className="px-3 py-2">Passenger</th>
                <th className="px-3 py-2">Category</th>
                <th className="px-3 py-2">Ticket seat</th>
                <th className="px-3 py-2">Plan seat</th>
              </tr>
            </thead>
            <tbody>
              {localBuild.plan.passengers.map((p, i) => (
                <tr key={p.reference} className="border-t border-white/5">
                  <td className="px-3 py-1.5 text-slate-400">{i + 1}</td>
                  <td className="px-3 py-1.5 text-white">{p.name}</td>
                  <td className="px-3 py-1.5 text-slate-300">{CATEGORY_LABEL[p.category]}</td>
                  <td className="px-3 py-1.5 text-slate-300">{p.bookedSeat}</td>
                  <td className="px-3 py-1.5">
                    <select
                      aria-label={`Plan seat for ${p.name}`}
                      className="field !min-h-0 !w-28 !py-1.5"
                      disabled={local.mode === "booked"}
                      value={local.pins[p.reference] ?? ""}
                      onChange={(e) => setPin(p.reference, e.target.value)}
                    >
                      <option value="">{p.seat} (auto)</option>
                      {usableSeats.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    {p.pinned && <span className="ml-2 text-[11px] text-gold">manual</span>}
                  </td>
                </tr>
              ))}
              {!localBuild.plan.passengers.length && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                    No confirmed bookings yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-400">The seat plan never changes tickets: each ticket keeps the seat it was booked with. Choose a seat to place a passenger manually; everyone else flows around the manual seats.</p>
      </Section>

      {/* ------------------------------ history ------------------------------ */}
      <Section title="Seat Plan Version History" hint="Finalized versions are stored as snapshots and never overwritten. Download any version at any time for the records.">
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="bg-white/5 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-2">Version</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Created</th>
                <th className="px-3 py-2">By</th>
                <th className="px-3 py-2 text-center">Total</th>
                <th className="px-3 py-2 text-center">T</th>
                <th className="px-3 py-2 text-center">F</th>
                <th className="px-3 py-2 text-center">M</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {ov.versions.map((v) => {
                const isCurrent = ov.current?.id === v.id;
                return (
                  <tr key={v.id} className="border-t border-white/5 align-top">
                    <td className="px-3 py-2 font-semibold text-white">
                      v{v.version}
                      {isCurrent && <span className="ml-2 rounded-full bg-gold/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-gold">Current</span>}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[v.status]}`}>{v.status.charAt(0) + v.status.slice(1).toLowerCase()}</span>
                    </td>
                    <td className="px-3 py-2 text-slate-300">
                      {formatPlanDate(v.createdAt)}
                      {v.finalizedAt && <span className="block text-[11px] text-slate-500">Finalized {formatPlanDate(v.finalizedAt)}</span>}
                    </td>
                    <td className="px-3 py-2 text-slate-300">
                      {v.createdByName}
                      {v.finalizedByName && v.finalizedByName !== v.createdByName && <span className="block text-[11px] text-slate-500">Finalized by {v.finalizedByName}</span>}
                    </td>
                    <td className="px-3 py-2 text-center text-white">{v.totalPassengers}</td>
                    <td className="px-3 py-2 text-center text-slate-300">{v.teacherCount}</td>
                    <td className="px-3 py-2 text-center text-slate-300">{v.femaleCount}</td>
                    <td className="px-3 py-2 text-center text-slate-300">{v.maleCount}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1.5">
                        <button className="btn btn-ghost btn-sm" disabled={busy !== ""} onClick={() => exportVersion(v.id, "preview")}>
                          <Eye className="h-3.5 w-3.5" aria-hidden /> Preview
                        </button>
                        <button className="btn btn-ghost btn-sm" disabled={busy !== ""} onClick={() => exportVersion(v.id, "pdf")}>
                          <Download className="h-3.5 w-3.5" aria-hidden /> PDF
                        </button>
                        <button className="btn btn-ghost btn-sm" disabled={busy !== ""} onClick={() => exportVersion(v.id, "print")}>
                          <Printer className="h-3.5 w-3.5" aria-hidden /> Print
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!ov.versions.length && (
                <tr>
                  <td colSpan={9} className="px-3 py-6 text-center text-slate-400">
                    No versions yet. Use “Generate Seat Plan”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Section>

      {/* ------------------------------ dialogs ------------------------------ */}
      {confirmFinal && ov.draft && (
        <Modal title={`Finalize Version ${ov.draft.version}?`} onClose={() => (busy ? undefined : setConfirmFinal(false))}>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-300">
            <li>
              The seat plan ({c.total} passengers, {c.capacity} seats) is validated again against the live bookings.
            </li>
            <li>It is saved as an immutable snapshot and becomes the current official version.</li>
            <li>The previous finalized version is kept as Superseded.</li>
            <li>Later changes to bookings or seats never alter it; you will need to generate a new version.</li>
          </ul>
          {finalErr && <p className="mt-3 rounded-xl border border-red-400/40 bg-red-950/40 px-3 py-2 text-sm text-red-100">{finalErr}</p>}
          {finalIssues && (
            <ul className="mt-2 space-y-1 text-sm text-red-100">
              {finalIssues
                .filter((i) => i.level === "error")
                .map((i, k) => (
                  <li key={k}>• {i.message}</li>
                ))}
            </ul>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <button className="btn btn-ghost" disabled={busy !== ""} onClick={() => setConfirmFinal(false)}>
              Cancel
            </button>
            <button className="btn btn-gold" disabled={busy !== ""} onClick={finalize}>
              <Lock className="h-4 w-4" aria-hidden /> {busy === "finalize" ? "Finalizing…" : "Finalize and lock"}
            </button>
          </div>
        </Modal>
      )}

      {preview && (
        <PlanPreview
          plan={preview.plan}
          initialOptions={preview.options}
          meta={preview.meta}
          heading={preview.heading}
          note={note}
          onClose={() => setPreview(null)}
          onRefresh={preview.refresh}
        />
      )}
    </div>
  );
}

function Banner({ tone, icon, children }: { tone: "ok" | "warn" | "info"; icon: React.ReactNode; children: React.ReactNode }) {
  const cls =
    tone === "ok"
      ? "border-emerald-400/40 bg-emerald-950/40 text-emerald-100"
      : tone === "warn"
        ? "border-amber-400/40 bg-amber-950/40 text-amber-100"
        : "border-white/15 bg-white/5 text-slate-200";
  return (
    <p className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-sm ${cls}`} role="status">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span>{children}</span>
    </p>
  );
}
