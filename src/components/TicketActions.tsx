"use client";

import { AlertCircle, Download, Loader2, Printer } from "lucide-react";
import { useState } from "react";
import { downloadTicketPng } from "@/lib/ticketImage";
import type { TicketData } from "@/lib/types";

export function TicketActions({ ticket, children }: { ticket: TicketData; children?: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const download = async () => {
    setErr(null);
    setBusy(true);
    try {
      await downloadTicketPng(ticket);
    } catch {
      setErr("The ticket image could not be created in this browser. Use Print / Save as PDF instead.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="no-print">
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={download} disabled={busy} className="btn btn-gold">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
          {busy ? "Preparing image" : "Download ticket"}
        </button>
        <button type="button" onClick={() => window.print()} className="btn btn-ghost">
          <Printer className="h-4 w-4" aria-hidden /> Print / Save as PDF
        </button>
        {children}
      </div>
      {err && (
        <p role="alert" className="mx-auto mt-4 flex max-w-md items-start gap-2 rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2.5 text-sm text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {err}
        </p>
      )}
    </div>
  );
}
