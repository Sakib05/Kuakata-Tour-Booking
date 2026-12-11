import { useEffect } from "react";
import { AdminClient } from "@/components/AdminClient";
import { BookingExperience } from "@/components/BookingExperience";
import { LandingClient } from "@/components/LandingClient";
import { TicketView } from "@/components/TicketView";
import { usePath, useScrollTopOnRoute } from "@/lib/nav";

const TITLES: Record<string, string> = {
  home: "KUAKATA TOUR 2026 — Accounting Department Bus Seat Booking",
  book: "Explore the bus & book a seat — KUAKATA TOUR 2026",
  ticket: "Your ticket — KUAKATA TOUR 2026",
  admin: "Admin — KUAKATA TOUR 2026",
};

export default function App() {
  const path = usePath();
  useScrollTopOnRoute(path);
  const parts = path.split("/").filter(Boolean);

  let page: React.ReactNode;
  let key = "home";
  if (parts[0] === "book") {
    key = "book";
    page = <BookingExperience />;
  } else if (parts[0] === "ticket" && parts[1]) {
    key = "ticket";
    page = (
      <main className="min-h-dvh bg-gradient-to-b from-ink-2 to-ink px-4 py-10 sm:py-16">
        <TicketView reference={decodeURIComponent(parts[1]).toUpperCase()} />
      </main>
    );
  } else if (parts[0] === "admin") {
    key = "admin";
    page = (
      <main className="min-h-dvh bg-gradient-to-b from-ink-2 to-ink">
        <AdminClient />
      </main>
    );
  } else {
    page = <LandingClient initial={null} />;
  }

  useEffect(() => {
    document.title = TITLES[key];
  }, [key]);

  return (
    <div key={path} className="page-in">
      {page}
    </div>
  );
}
