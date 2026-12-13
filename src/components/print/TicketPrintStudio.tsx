"use client";

import { CheckCircle2, Download, Eye, FileText, Printer, RefreshCw, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/adminApi";
import { bitmapWidthPx, computeLayout, DEFAULT_CONFIG, PAPERS, perPageCount, sanitize, type PrintConfig } from "@/lib/print/config";
import { CATEGORY_LABEL, sortTickets, type ExcludedTicket, type PassengerCategory, type PrintListRow, type PrintTicket } from "@/lib/print/model";
import { buildPdf } from "@/lib/print/pdf";
import { BitmapCache, prepareFonts, type Bitmap } from "@/lib/print/render";
import { PrintRoot, type PrintJob } from "./PrintRoot";
import { INTENT_LABEL, PreviewScreen, type Busy, type Intent } from "./PreviewScreen";
import { Card, DesignSettings, LayoutSettings, PaperSettings, SortSettings, type SetCfg } from "./SettingsPanel";

type Note = (t: string, ok?: boolean) => void;
type Scope = "all" | "selected";
type NoticeKind = "info" | "ok" | "warn" | "error";
interface NoticeState {
  kind: NoticeKind;
  text: string;
}
interface Doc {
  tickets: PrintTicket[];
  excluded: ExcludedTicket[];
  refs: string[];
  scope: Scope;
}

type FetchRes = { ok: false; error: string } | { ok: true; tickets: PrintTicket[]; excluded: ExcludedTicket[] };

const CFG_KEY = "kt-print-studio-config-v1";

function loadCfg(): PrintConfig {
  try {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem(CFG_KEY) : null;
    if (raw) {
      const p = { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<PrintConfig>) };
      const okPaper = p.paper === "CUSTOM" || p.paper in PAPERS;
      if (okPaper && (p.design === "luxury" || p.design === "compact") && [1, 2, 4, 6, 8, "custom"].includes(p.perPage as never)) return sanitize(p);
    }
  } catch {
    /* ignore corrupt saved settings */
  }
  return DEFAULT_CONFIG;
}

const statusClass = (s: string) => (s === "CONFIRMED" ? "bg-[#14805F] text-white" : "border border-red-400/60 text-red-300");

function NoticeBox({ n, onClose, onRetry }: { n: NoticeState; onClose: () => void; onRetry?: (() => void) | null }) {
  const tone = n.kind === "error" ? "border-red-400/40 bg-red-950/50 text-red-100" : n.kind === "ok" ? "border-emerald/40 bg-emerald-950/60 text-emerald-100" : n.kind === "warn" ? "border-amber-400/40 bg-amber-400/10 text-amber-100" : "border-white/15 bg-white/5 text-slate-200";
  return (
    <div role={n.kind === "error" ? "alert" : "status"} className={`mt-4 flex flex-wrap items-start gap-3 rounded-xl border px-4 py-3 text-sm ${tone}`}>
      <p className="min-w-0 flex-1">{n.text}</p>
      {n.kind === "error" && onRetry && (
        <button className="btn btn-ghost btn-sm" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Retry
        </button>
      )}
      <button className="btn btn-ghost btn-sm" onClick={onClose}>
        Dismiss
      </button>
    </div>
  );
}

export function TicketPrintStudio({ onSessionExpired }: { note?: Note; onSessionExpired: () => void }) {
  const [cfg, setCfg] = useState<PrintConfig>(DEFAULT_CONFIG);
  const [cfgReady, setCfgReady] = useState(false);
  const set: SetCfg = useCallback((k, v) => setCfg((c) => ({ ...c, [k]: v })), []);

  // saved settings are read after mount (the admin panel is client-only, this just avoids a hydration mismatch)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCfg(loadCfg());
    setCfgReady(true);
  }, []);
  useEffect(() => {
    if (!cfgReady) return;
    try {
      window.localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
    } catch {
      /* private mode */
    }
  }, [cfg, cfgReady]);

  /* ----------------------------- ticket list ----------------------------- */
  const [rows, setRows] = useState<PrintListRow[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [fCat, setFCat] = useState<"all" | PassengerCategory>("all");
  const [fStatus, setFStatus] = useState<"all" | "CONFIRMED" | "CANCELLED">("all");
  const firstLoad = useRef(true);

  const loadList = useCallback(async () => {
    setLoadErr(null);
    const r = await api("/api/admin/tickets");
    if (r.status === 401) return onSessionExpired();
    if (!r.ok) {
      setLoadErr((r.json.error as string) ?? "The ticket list could not be loaded.");
      return;
    }
    const list = r.json.rows as PrintListRow[];
    setRows(list);
    const valid = new Set(list.filter((x) => x.status === "CONFIRMED").map((x) => x.reference));
    // default selection = every confirmed ticket (never cancelled ones); a manual refresh keeps the admin's choice
    const isFirst = firstLoad.current;
    firstLoad.current = false;
    setSelected((prev) => (isFirst ? valid : new Set([...prev].filter((x) => valid.has(x)))));
  }, [onSessionExpired]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadList();
  }, [loadList]);

  const valid = useMemo(() => (rows ?? []).filter((r) => r.status === "CONFIRMED"), [rows]);
  const cancelledCount = (rows?.length ?? 0) - valid.length;
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = (rows ?? []).filter(
      (r) =>
        (fCat === "all" || r.category === fCat) &&
        (fStatus === "all" || r.status === fStatus) &&
        (!t || [r.passengerName, r.reference, r.seatLabel].some((x) => x.toLowerCase().includes(t))),
    );
    return sortTickets(list, cfg.sort);
  }, [rows, q, fCat, fStatus, cfg.sort]);
  const shownValid = shown.filter((r) => r.status === "CONFIRMED");
  const selectedCount = selected.size;
  const hiddenSelected = [...selected].filter((x) => !shown.some((r) => r.reference === x)).length;

  const toggle = (ref: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(ref)) n.delete(ref);
      else n.add(ref);
      return n;
    });

  /* ------------------------------ export state ------------------------------ */
  const [view, setView] = useState<"settings" | "preview">("settings");
  const [doc, setDoc] = useState<Doc | null>(null);
  const [intent, setIntent] = useState<Intent>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);
  const cancelRef = useRef(false);
  const lastAction = useRef<"pdf" | "print">("pdf");
  const lastPreview = useRef<{ scope: Scope; why: Intent }>({ scope: "selected", why: null });
  const actions = useRef<{ pdf: () => void; print: () => void; preview: () => void }>({ pdf: () => {}, print: () => {}, preview: () => {} });
  const retryLast = () => actions.current[lastAction.current]();
  const [cache] = useState(() => new BitmapCache());
  useEffect(() => () => cache.dispose(), [cache]);

  const ordered = useMemo(() => (doc ? sortTickets(doc.tickets, cfg.sort) : []), [doc, cfg.sort]);
  const layout = useMemo(() => computeLayout(cfg, view === "preview" ? ordered.length : selectedCount), [cfg, ordered.length, selectedCount, view]);

  const fail = (text: string, again: () => void) => {
    setNotice({ kind: "error", text });
    setRetry(() => again);
    setBusy(null);
  };

  /** Server round trip: validates the Ticket IDs again and returns fresh ticket data. Read-only. */
  const fetchDoc = useCallback(
    async (refs: string[]): Promise<FetchRes> => {
      const r = await api("/api/admin/tickets/print-data", "POST", { references: refs });
      if (r.status === 401) {
        onSessionExpired();
        return { ok: false, error: "Your admin session has expired. Please sign in again." };
      }
      if (!r.ok) return { ok: false, error: (r.json.error as string) ?? "The tickets could not be loaded." };
      return { ok: true, tickets: r.json.tickets as PrintTicket[], excluded: r.json.excluded as ExcludedTicket[] };
    },
    [onSessionExpired],
  );

  const openPreview = useCallback(
    async (scope: Scope, why: Intent) => {
      setNotice(null);
      setRetry(null);
      lastPreview.current = { scope, why };
      const refs = scope === "all" ? valid.map((r) => r.reference) : [...selected];
      if (!refs.length) {
        setNotice({ kind: "error", text: scope === "all" ? "There are no valid (confirmed) tickets to print." : "No tickets selected. Tick at least one ticket first." });
        return;
      }
      setBusy({ label: "Checking the tickets against the database…", done: 0, total: 0 });
      const res = await fetchDoc(refs);
      if (!res.ok) return fail(res.error, () => actions.current.preview());
      if (res.excluded.length) void loadList();
      if (!res.tickets.length) {
        const why1 = res.excluded[0]?.message ?? "";
        return fail(`None of the selected tickets can be printed. ${why1}`, () => actions.current.preview());
      }
      setDoc({ tickets: res.tickets, excluded: res.excluded, refs, scope });
      setIntent(why);
      setView("preview");
      setBusy(null);
      window.scrollTo({ top: 0 });
      if (res.excluded.length) setNotice({ kind: "warn", text: `${res.excluded.length} selected ticket${res.excluded.length > 1 ? "s were" : " was"} excluded (see the list below the summary).` });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [valid, selected, fetchDoc, loadList],
  );

  /** Shared by PDF + print: re-validate on the server, then render every ticket (with progress). */
  const prepareExport = useCallback(async (): Promise<Bitmap[] | null> => {
    if (!doc) return null;
    if (layout.errors.length || !layout.pages.length) {
      setNotice({ kind: "error", text: layout.errors[0] ?? "There is nothing to export." });
      return null;
    }
    cancelRef.current = false;
    setNotice(null);
    setRetry(null);
    setBusy({ label: "Re-checking tickets before generating…", done: 0, total: 0 });
    const res = await fetchDoc(doc.refs);
    if (!res.ok) {
      fail(res.error, retryLast);
      return null;
    }
    const sig = (l: PrintTicket[]) => JSON.stringify([...l].sort((a, b) => a.reference.localeCompare(b.reference)));
    if (sig(res.tickets) !== sig(doc.tickets)) {
      setDoc({ ...doc, tickets: res.tickets, excluded: res.excluded });
      void loadList();
      setBusy(null);
      setNotice({
        kind: "warn",
        text: `The booking data changed since you opened the preview (${res.tickets.length} valid ticket${res.tickets.length === 1 ? "" : "s"} now, ${res.excluded.length} excluded). The preview was refreshed - please review it and press the button again.`,
      });
      return null;
    }
    try {
      const list = sortTickets(res.tickets, cfg.sort);
      await prepareFonts(list);
      const px = bitmapWidthPx(layout.ticketW, cfg.design);
      const bitmaps = await cache.loadAll(
        list.map((ticket) => ({ ticket, design: cfg.design, colour: cfg.colour, px })),
        (done, total) => setBusy({ label: "Rendering tickets", done, total }),
        () => cancelRef.current,
      );
      return bitmaps;
    } catch (e) {
      if (cancelRef.current || (e instanceof Error && e.message === "cancelled")) {
        setBusy(null);
        setNotice({ kind: "info", text: "Cancelled. Nothing was generated or printed." });
        return null;
      }
      fail("A ticket could not be rendered (for example its QR code). Nothing was generated. Please try again.", retryLast);
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, layout, cfg.sort, cfg.design, cfg.colour, cache, fetchDoc, loadList]);

  const downloadPdf = useCallback(async () => {
    lastAction.current = "pdf";
    const bitmaps = await prepareExport();
    if (!bitmaps || !doc) return;
    try {
      setBusy({ label: "Building the PDF…", done: 0, total: 0 });
      await new Promise((r) => setTimeout(r, 30));
      const blob = buildPdf({ title: `Kuakata Tour 2026 Tickets (${bitmaps.length})`, layout, images: bitmaps, border: cfg.border });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Kuakata-Tour-2026-Tickets-${bitmaps.length}-tickets-${layout.perPage}-per-page.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setBusy(null);
      setNotice({
        kind: "ok",
        text: `PDF created: ${bitmaps.length} ticket${bitmaps.length === 1 ? "" : "s"} on ${layout.totalPages} page${layout.totalPages === 1 ? "" : "s"} (${(blob.size / 1048576).toFixed(1)} MB). If the download did not start, press Download PDF again.`,
      });
    } catch {
      fail("The PDF could not be created. Nothing was changed. Please try again.", retryLast);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prepareExport, doc, layout, cfg.border]);

  const printNow = useCallback(async () => {
    lastAction.current = "print";
    const bitmaps = await prepareExport();
    if (!bitmaps) return;
    setBusy(null);
    setPrintJob({ layout, border: cfg.border, urls: bitmaps.map((b) => b.url), labels: ordered.map((t) => `${t.seatLabel} ${t.passengerName}`), id: Date.now() });
    setNotice({ kind: "info", text: "Opening your browser's print dialog… Choose your printer there, and keep 'Margins: None' and 'Headers and footers: off' if offered." });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prepareExport, layout, cfg.border, ordered]);

  useEffect(() => {
    actions.current = {
      pdf: () => void downloadPdf(),
      print: () => void printNow(),
      preview: () => void openPreview(lastPreview.current.scope, lastPreview.current.why),
    };
  });

  const runIntent = (kind: "pdf" | "print", scope: Scope) => void openPreview(scope, `${kind}-${scope}` as Intent);

  /* -------------------------------- render -------------------------------- */
  if (rows === null && !loadErr) return <p className="pulse-soft p-10 text-center text-sm text-slate-400">Loading tickets…</p>;
  if (loadErr)
    return (
      <div className="glass rounded-2xl p-6 text-center">
        <p className="text-sm text-red-200">{loadErr}</p>
        <button className="btn btn-gold mt-4" onClick={() => void loadList()}>
          <RefreshCw className="h-4 w-4" aria-hidden /> Retry
        </button>
      </div>
    );

  const printNode = printJob && (
    <PrintRoot
      job={printJob}
      onDone={() => {
        setPrintJob(null);
        setNotice({ kind: "info", text: "The print dialog was closed. This app cannot tell whether pages were actually printed - please check your printer. If nothing came out, download the PDF and print it from a PDF viewer." });
      }}
      onUnsupported={(m) => {
        setPrintJob(null);
        setNotice({ kind: "error", text: m });
      }}
    />
  );

  if (view === "preview" && doc) {
    return (
      <>
        <PreviewScreen
          cfg={cfg}
          set={set}
          layout={layout}
          tickets={ordered}
          excluded={doc.excluded}
          cache={cache}
          intent={intent}
          scopeLabel={`${doc.scope === "all" ? "All valid tickets" : "Selected tickets"} · ${ordered.length} ticket${ordered.length === 1 ? "" : "s"}`}
          busy={busy}
          notice={notice}
          canRetry={retry !== null}
          onRetry={() => retry?.()}
          onDismissNotice={() => setNotice(null)}
          onBack={() => {
            setView("settings");
            setNotice(null);
            setIntent(null);
          }}
          onDownload={() => void downloadPdf()}
          onPrint={() => void printNow()}
          onCancel={() => {
            cancelRef.current = true;
          }}
        />
        {printNode}
      </>
    );
  }

  const perPage = perPageCount(cfg);
  const paperLabel = cfg.paper === "CUSTOM" ? `Custom ${cfg.customW}×${cfg.customH} mm` : cfg.paper === "LETTER" ? "Letter" : cfg.paper;
  const none = selectedCount === 0;
  const stat = (label: string, value: React.ReactNode, warn = false) => (
    <div key={label} className={`rounded-xl border px-3 py-2.5 ${warn ? "border-amber-400/40 bg-amber-400/10" : "border-white/10 bg-white/[0.04]"}`}>
      <p className="font-display text-xl leading-tight text-white">{value}</p>
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">{label}</p>
    </div>
  );

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-gold">Ticket Management</p>
          <h2 className="font-display text-2xl text-white">Advanced Ticket Printing</h2>
          <p className="mt-0.5 max-w-2xl text-xs text-slate-400">Select tickets, choose how many go on each page, preview the real pages, then download a PDF or print. Printing is read-only: bookings, Ticket IDs, seats and QR codes are never changed.</p>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => void loadList()}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Refresh list
        </button>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        {stat("Valid tickets", valid.length)}
        {stat("Selected", selectedCount)}
        {stat("Excluded", cancelledCount, cancelledCount > 0)}
        {stat("Per page", perPage)}
        {stat("Total pages", layout.totalPages)}
        {stat("Paper", paperLabel)}
        {stat("Orientation", <span className="capitalize">{cfg.orientation}</span>)}
        {stat("Last page", layout.totalPages ? `${layout.lastPageCount} ticket${layout.lastPageCount === 1 ? "" : "s"}` : "-")}
      </div>

      {notice && <NoticeBox n={notice} onClose={() => setNotice(null)} onRetry={retry} />}
      {busy && (
        <div className="mt-4 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm text-slate-200" role="status">
          {busy.label}
          {busy.total > 0 && ` (${busy.done}/${busy.total})`}
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-gold transition-all" style={{ width: `${busy.total ? (busy.done / busy.total) * 100 : 35}%` }} />
          </div>
        </div>
      )}

      {/* ---------------------------- A. selection ---------------------------- */}
      <Card className="mt-5" title="1 · Select tickets" hint="Cancelled and unconfirmed bookings are never selected by default and cannot be printed.">
        <div className="grid gap-2 md:grid-cols-[1.4fr_1fr_1fr]">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input className="field !pl-9" placeholder="Search name, Ticket ID or seat…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search tickets" />
          </label>
          <select className="field" aria-label="Filter by category" value={fCat} onChange={(e) => setFCat(e.target.value as typeof fCat)}>
            <option value="all">All categories</option>
            <option value="TEACHER">Teachers</option>
            <option value="FEMALE_STUDENT">Female Students</option>
            <option value="MALE_STUDENT">Male Students</option>
          </select>
          <select className="field" aria-label="Filter by booking status" value={fStatus} onChange={(e) => setFStatus(e.target.value as typeof fStatus)}>
            <option value="all">All booking statuses</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button className="btn btn-ghost btn-sm" onClick={() => setSelected((s) => new Set([...s, ...shownValid.map((r) => r.reference)]))} disabled={shownValid.length === 0}>
            <CheckCircle2 className="h-4 w-4" aria-hidden /> Select All{shown.length !== (rows?.length ?? 0) ? ` shown (${shownValid.length})` : ""}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set())} disabled={selectedCount === 0}>
            Deselect All
          </button>
          <p className="ml-auto text-xs text-slate-300" aria-live="polite">
            <b className="text-white">{selectedCount}</b> selected of {valid.length} valid · {shown.length} shown of {rows?.length ?? 0} total
            {hiddenSelected > 0 && ` · ${hiddenSelected} selected ticket${hiddenSelected > 1 ? "s" : ""} hidden by filters`}
          </p>
        </div>

        <div className="mt-3 max-h-[26rem] overflow-auto rounded-xl border border-white/10" role="list" aria-label="Tickets">
          <div className="sticky top-0 z-10 hidden grid-cols-[3rem_1.5fr_1.1fr_4.5rem_1.2fr_5rem_1.1fr_6.5rem] gap-2 border-b border-white/10 bg-ink-2 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400 md:grid">
            <span /> <span>Passenger</span> <span>Ticket ID</span> <span>Seat</span> <span>Category</span> <span>Gender</span> <span>Mobile</span> <span>Status</span>
          </div>
          {shown.length === 0 && <p className="px-4 py-10 text-center text-sm text-slate-400">{rows?.length ? "No tickets match your search or filters." : "There are no bookings yet, so there are no valid tickets to print."}</p>}
          {shown.map((r) => {
            const ok = r.status === "CONFIRMED";
            const on = selected.has(r.reference);
            return (
              <label
                key={r.reference}
                role="listitem"
                title={ok ? undefined : "Cancelled bookings cannot be printed"}
                className={`grid min-h-[52px] cursor-pointer grid-cols-[2.75rem_1fr_auto] items-center gap-x-2 gap-y-0.5 border-b border-white/5 px-3 py-2 last:border-0 md:grid-cols-[3rem_1.5fr_1.1fr_4.5rem_1.2fr_5rem_1.1fr_6.5rem] ${ok ? "hover:bg-white/[0.04]" : "cursor-not-allowed opacity-55"} ${on ? "bg-gold/[0.07]" : ""}`}
              >
                <span className="row-span-2 grid h-11 w-11 place-items-center md:row-span-1">
                  <input type="checkbox" className="h-5 w-5 accent-[#e3b95a]" checked={on} disabled={!ok} onChange={() => toggle(r.reference)} aria-label={`Select ${r.passengerName}, seat ${r.seatLabel}`} />
                </span>
                <span className="min-w-0 truncate text-sm font-semibold text-white">{r.passengerName}</span>
                <span className="col-start-3 row-start-1 justify-self-end md:col-start-auto md:row-start-auto md:justify-self-start">
                  <span className="font-mono text-xs text-slate-300">{r.reference}</span>
                </span>
                <span className="col-start-2 row-start-2 flex flex-wrap items-center gap-x-3 text-xs text-slate-400 md:contents">
                  <span className="font-display text-base text-gold md:text-lg">
                    <span className="mr-1 text-[10px] uppercase text-slate-500 md:hidden">Seat</span>
                    {r.seatLabel}
                  </span>
                  <span>{CATEGORY_LABEL[r.category]}</span>
                  <span className="capitalize">{r.gender}</span>
                  <span>{r.passengerPhone ?? "—"}</span>
                </span>
                <span className="col-start-3 row-start-2 justify-self-end md:col-start-auto md:row-start-auto md:justify-self-start">
                  <span className={`inline-block rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${statusClass(r.status)}`}>{r.status === "CONFIRMED" ? "Confirmed" : "Cancelled"}</span>
                </span>
              </label>
            );
          })}
        </div>
      </Card>

      {/* ------------------------- B/C/D. settings ------------------------- */}
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card title="2 · Tickets per page" hint="The page count is calculated automatically; the last page holds only the remaining tickets.">
          <LayoutSettings cfg={cfg} set={set} />
        </Card>
        <Card title="3 · Ticket design & order">
          <DesignSettings cfg={cfg} set={set} />
          <div className="mt-4">
            <SortSettings cfg={cfg} set={set} />
          </div>
        </Card>
      </div>
      <Card className="mt-5" title="4 · Paper & spacing" hint="All values in millimetres.">
        <PaperSettings cfg={cfg} set={set} />
      </Card>

      {/* ------------------------------ actions ------------------------------ */}
      <Card className="mt-5" title="5 · Preview, download or print">
        <p className="text-sm text-slate-200" aria-live="polite">
          {none ? (
            <span className="text-amber-200">No tickets selected. Select at least one ticket above.</span>
          ) : layout.errors.length ? (
            <span className="text-red-200">{layout.errors[0]}</span>
          ) : (
            <>
              <b className="text-white">{selectedCount}</b> ticket{selectedCount === 1 ? "" : "s"} · {layout.rows} × {layout.cols} per page ({layout.perPage}) → <b className="text-white">{layout.totalPages}</b> page{layout.totalPages === 1 ? "" : "s"}
              {layout.totalPages > 0 && layout.lastPageCount < layout.perPage && <> (last page: {layout.lastPageCount} ticket{layout.lastPageCount === 1 ? "" : "s"})</>} · ticket width ≈ {layout.ticketW.toFixed(0)} mm, QR ≈ {layout.qrMm.toFixed(0)} mm
            </>
          )}
        </p>
        {layout.warnings.map((w) => (
          <p key={w} className="mt-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-100">
            {w}
          </p>
        ))}
        <button className="btn btn-gold mt-4 w-full !min-h-[54px] text-base sm:w-auto sm:px-10" disabled={none || busy !== null || layout.errors.length > 0} onClick={() => void openPreview("selected", null)}>
          <Eye className="h-5 w-5" aria-hidden /> Preview Tickets
        </button>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <button className="btn btn-ghost" disabled={valid.length === 0 || busy !== null} onClick={() => runIntent("pdf", "all")}>
            <FileText className="h-4 w-4" aria-hidden /> {INTENT_LABEL["pdf-all"]}
          </button>
          <button className="btn btn-ghost" disabled={none || busy !== null} onClick={() => runIntent("pdf", "selected")}>
            <Download className="h-4 w-4" aria-hidden /> {INTENT_LABEL["pdf-selected"]}
          </button>
          <button className="btn btn-ghost" disabled={valid.length === 0 || busy !== null} onClick={() => runIntent("print", "all")}>
            <Printer className="h-4 w-4" aria-hidden /> {INTENT_LABEL["print-all"]}
          </button>
          <button className="btn btn-ghost" disabled={none || busy !== null} onClick={() => runIntent("print", "selected")}>
            <Printer className="h-4 w-4" aria-hidden /> {INTENT_LABEL["print-selected"]}
          </button>
        </div>
        <p className="mt-3 text-xs text-slate-400">For safety, every download or print opens the preview first; the file is only generated (or the print dialog opened) after you confirm there. “All” means every confirmed ticket; “Selected” means only the ticked ones.</p>
      </Card>
      {printNode}
    </div>
  );
}
