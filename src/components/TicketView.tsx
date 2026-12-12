"use client";

import { Check, Download, Printer } from "lucide-react";

import { Link } from "@/lib/nav";
import { useEffect, useState } from "react";
import type { TicketData } from "@/lib/types";

function bars(ref: string): { x: number; w: number }[] {
  let seed = 0;
  for (const ch of ref) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const out: { x: number; w: number }[] = [];
  let x = 0;
  for (let i = 0; i < 46; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const w = 1 + (seed % 3);
    out.push({ x, w });
    x += w + 1 + ((seed >>> 8) % 2);
  }
  return out;
}

function fmt(d: string) {
  try {
    return new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return d;
  }
}

function drawTicket(canvas: HTMLCanvasElement, t: TicketData) {
  const W = 1400;
  const H = 600;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  const serif = "Georgia, 'Times New Roman', serif";
  const sans = "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";

  g.fillStyle = "#fbf7ec";
  g.beginPath();
  g.roundRect(0, 0, W, H, 36);
  g.fill();
  // header band
  g.save();
  g.beginPath();
  g.roundRect(0, 0, W, H, 36);
  g.clip();
  const grad = g.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, "#0a1630");
  grad.addColorStop(1, "#12315a");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, 138);
  g.fillStyle = "#e3b95a";
  g.fillRect(0, 138, W, 5);
  // stub
  g.fillStyle = "#f2ead3";
  g.fillRect(1030, 143, W - 1030, H);
  g.restore();

  g.fillStyle = "#e3b95a";
  g.font = `600 26px ${sans}`;
  g.fillText("BOARDING PASS", 56, 52);
  g.fillStyle = "#ffffff";
  g.font = `700 52px ${serif}`;
  g.fillText("KUAKATA TOUR 2026", 56, 108);
  g.textAlign = "right";
  g.fillStyle = "#cdd7ea";
  g.font = `600 24px ${sans}`;
  g.fillText("ACCOUNTING DEPARTMENT", W - 56, 108);
  g.textAlign = "left";

  const label = (txt: string, x: number, y: number) => {
    g.fillStyle = "#8a7d58";
    g.font = `700 18px ${sans}`;
    g.fillText(txt.toUpperCase(), x, y);
  };
  const value = (txt: string, x: number, y: number, size = 34, color = "#0a1630", maxW = 440) => {
    g.fillStyle = color;
    g.font = `700 ${size}px ${serif}`;
    let s = txt;
    while (g.measureText(s).width > maxW && s.length > 3) s = s.slice(0, -2);
    g.fillText(s === txt ? s : s + "…", x, y);
  };

  label("Passenger", 56, 205);
  value(t.passengerName, 56, 252, 44, "#0a1630", 600);
  label("Gender", 56, 318);
  value(t.gender === "female" ? "Female" : "Male", 56, 360);
  label("Seat", 330, 318);
  value(t.seatLabel, 330, 360, 34, "#0a1630", 260);
  label("Bus", 56, 438);
  value(`${t.busName} · ${t.busType}`, 56, 480, 28, "#0a1630", 600);
  label("Bus number", 700, 438);
  value(t.busNumber, 700, 480, 28, "#0a1630", 300);
  label("Departure", 56, 538);
  value(t.departure, 56, 574, 24, "#0a1630", 900);
  label("Destination", 640, 205);
  value("Kuakata, Patuakhali", 640, 252, 34, "#0a1630", 360);

  // perforation
  g.strokeStyle = "#cdbf94";
  g.lineWidth = 3;
  g.setLineDash([10, 10]);
  g.beginPath();
  g.moveTo(1030, 160);
  g.lineTo(1030, H - 20);
  g.stroke();
  g.setLineDash([]);

  // stub
  g.textAlign = "center";
  label("Seat", 1215, 205);
  g.textAlign = "center";
  g.fillStyle = "#0a1630";
  g.font = `700 150px ${serif}`;
  g.fillText(t.seatLabel, 1215, 340);
  g.font = `600 20px ${sans}`;
  g.fillStyle = "#6b5f3f";
  g.fillText(t.status, 1215, 385);
  g.fillStyle = t.status === "CONFIRMED" ? "#1f9d78" : "#d64545";
  g.beginPath();
  g.roundRect(1135, 400, 160, 42, 21);
  g.fill();
  g.fillStyle = "#fff";
  g.font = `800 18px ${sans}`;
  g.fillText(t.status === "CONFIRMED" ? "CONFIRMED" : "CANCELLED", 1215, 428);
  g.fillStyle = "#0a1630";
  const b = bars(t.reference);
  const bw = b[b.length - 1].x + b[b.length - 1].w;
  const sc = 220 / bw;
  b.forEach((bar) => g.fillRect(1105 + bar.x * sc, 462, Math.max(1.5, bar.w * sc), 56));
  g.font = `700 22px 'Courier New', monospace`;
  g.fillText(t.reference, 1215, 552);
  g.textAlign = "left";
}

export function TicketView({ reference }: { reference: string }) {
  const [t, setT] = useState<TicketData | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/bookings/${encodeURIComponent(reference)}`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!alive) return;
        if (r.ok) setT(j.ticket);
        else setErr(j.error ?? "Ticket not found.");
      })
      .catch(() => alive && setErr("Could not load the ticket. Check your connection."));
    return () => {
      alive = false;
    };
  }, [reference]);

  const download = () => {
    if (!t) return;
    const c = document.createElement("canvas");
    drawTicket(c, t);
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = `KuakataTour2026-${t.reference}.png`;
    a.click();
  };

  if (err)
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-white/10 bg-white/5 p-8 text-center">
        <p className="font-display text-2xl text-white">Ticket not found</p>
        <p className="mt-2 text-sm text-slate-400">{err}</p>
        <Link href="/" className="btn btn-gold mt-6">
          Back to home
        </Link>
      </div>
    );
  if (!t) return <p className="pulse-soft text-center text-sm text-slate-400">Loading your ticket…</p>;

  const ok = t.status === "CONFIRMED";
  const b = bars(t.reference);
  const bw = b[b.length - 1].x + b[b.length - 1].w;

  return (
    <div className="mx-auto w-full max-w-4xl">
      {ok && (
        <div className="no-print rise mb-8 text-center">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald/20 text-[#5fd99a]"><Check className="h-7 w-7" aria-hidden /></div>
          <h1 className="font-display text-3xl text-white sm:text-4xl">Seat {t.seatLabel} is yours, {t.passengerName.split(" ")[0]}.</h1>
          <p className="mt-2 text-sm text-slate-400">Your booking is confirmed. Save or print your ticket and keep the reference handy.</p>
        </div>
      )}

      <div className="print-area rise overflow-hidden rounded-[28px] bg-[#fbf7ec] text-[#0a1630] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)]">
        <div className="flex items-end justify-between gap-4 bg-gradient-to-r from-[#0a1630] to-[#12315a] px-6 pb-5 pt-6 sm:px-10">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-gold">Boarding pass</p>
            <p className="mt-1 font-display text-2xl font-bold tracking-wide text-white sm:text-4xl">KUAKATA TOUR 2026</p>
          </div>
          <p className="text-right text-[10px] font-bold uppercase tracking-[0.2em] text-slate-300 sm:text-sm">Accounting
            <br className="sm:hidden" /> Department</p>
        </div>
        <div className="h-1.5 bg-gold" />

        <div className="grid sm:grid-cols-[1fr_260px]">
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 p-6 sm:grid-cols-3 sm:p-10">
            <Field className="col-span-2 sm:col-span-3" label="Passenger" big>
              {t.passengerName}
            </Field>
            <Field label="Seat">{t.seatLabel}</Field>
            <Field label="Gender">{t.gender === "female" ? "Female" : "Male"}</Field>
            <Field label="Destination">Kuakata, Patuakhali</Field>
            <Field className="col-span-2" label="Bus">
              {t.busName} · {t.busType}
            </Field>
            <Field label="Bus number">{t.busNumber}</Field>
            <Field className="col-span-2 sm:col-span-3" label="Departure">
              {t.departure}
            </Field>
            <Field className="col-span-2 sm:col-span-3" label="Seat location" small>
              {t.seatDescription || "—"}
            </Field>
            <p className="col-span-2 text-[11px] text-[#8a7d58] sm:col-span-3">Booked on {fmt(t.bookedAt)}</p>
          </div>

          <div className="relative border-t-2 border-dashed border-[#cdbf94] bg-[#f2ead3] p-6 text-center sm:border-l-2 sm:border-t-0">
            <span className="absolute -top-3 left-1/2 hidden h-6 w-6 -translate-x-1/2 rounded-full bg-ink sm:block" style={{ left: 0, top: -12, transform: "translateX(-50%)" }} />
            <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-[#8a7d58]">Seat</p>
            <p className="font-display text-7xl font-bold leading-none sm:text-8xl">{t.seatLabel}</p>
            <span className={`mt-4 inline-block rounded-full px-4 py-1.5 text-xs font-extrabold tracking-wider text-white ${ok ? "bg-emerald" : "bg-seat-booked"}`}>
              {ok && <Check className="mr-1 inline h-3.5 w-3.5 -translate-y-px" aria-hidden />}{ok ? "CONFIRMED" : "CANCELLED"}
            </span>
            <svg viewBox={`0 0 ${bw} 40`} preserveAspectRatio="none" className="mx-auto mt-5 h-14 w-full max-w-[220px]" aria-hidden>
              {b.map((bar, i) => (
                <rect key={i} x={bar.x} y={0} width={bar.w} height={40} fill="#0a1630" />
              ))}
            </svg>
            <p className="mt-2 font-mono text-lg font-bold tracking-widest">{t.reference}</p>
            <p className="text-[10px] uppercase tracking-[0.2em] text-[#8a7d58]">Booking reference</p>
          </div>
        </div>
      </div>

      <div className="no-print mt-8 flex flex-wrap justify-center gap-3">
        <button onClick={download} className="btn btn-gold">
          <Download className="h-4 w-4" aria-hidden /> Download ticket (PNG)
        </button>
        <button onClick={() => window.print()} className="btn btn-ghost">
          <Printer className="h-4 w-4" aria-hidden /> Print / Save as PDF
        </button>
        <Link href="/" className="btn btn-ghost">
          Home
        </Link>
      </div>
    </div>
  );
}

function Field({ label, children, className = "", big, small }: { label: string; children: React.ReactNode; className?: string; big?: boolean; small?: boolean }) {
  return (
    <div className={className}>
      <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#8a7d58]">{label}</p>
      <p className={`mt-1 font-display font-bold leading-tight ${big ? "text-2xl sm:text-4xl" : small ? "text-sm font-medium" : "text-lg sm:text-xl"}`}>{children}</p>
    </div>
  );
}
