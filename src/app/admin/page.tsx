import type { Metadata } from "next";
import { AdminClient } from "@/components/AdminClient";

export const metadata: Metadata = {
  title: "Admin — KUAKATA TOUR 2026",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return (
    <main className="min-h-dvh bg-gradient-to-b from-ink-2 to-ink">
      <AdminClient />
    </main>
  );
}
