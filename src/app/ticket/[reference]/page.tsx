import type { Metadata } from "next";
import { TicketView } from "@/components/TicketView";

export const metadata: Metadata = { title: "Your ticket — KUAKATA TOUR 2026", robots: { index: false } };

export default async function TicketPage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  return (
    <main className="min-h-dvh bg-gradient-to-b from-ink-2 to-ink px-4 py-10 sm:py-16">
      <TicketView reference={decodeURIComponent(reference).toUpperCase()} />
    </main>
  );
}
