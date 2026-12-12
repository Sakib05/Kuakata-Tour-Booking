import { lazy, Suspense, useEffect } from "react";
import { LandingClient } from "@/components/LandingClient";
import { usePath, useScrollTopOnRoute } from "@/lib/nav";
import { Loader } from "@/components/Loader";

// Route-level code splitting: the landing page no longer downloads the booking UI, ticket view or admin panel.
const BookingExperience = lazy(() => import("@/components/BookingExperience").then((m) => ({ default: m.BookingExperience })));
const TicketView = lazy(() => import("@/components/TicketView").then((m) => ({ default: m.TicketView })));
const AdminClient = lazy(() => import("@/components/AdminClient").then((m) => ({ default: m.AdminClient })));

const TITLES: Record<string, string> = {
  home: "KUAKATA TOUR 2026 — Accounting Department Bus Seat Booking",
  book: "Explore the bus & book a seat — KUAKATA TOUR 2026",
  ticket: "Your ticket — KUAKATA TOUR 2026",
  admin: "Admin — KUAKATA TOUR 2026",
};

// Shown only if a route chunk is genuinely not loaded yet; the delay keeps already-cached routes from flashing it.
function RouteFallback({ label }: { label?: string }) {
  return (
    <div className="relative h-dvh w-full bg-ink">
      <Loader label={label} delay={200} />
    </div>
  );
}

export default function App() {
  const path = usePath();
  useScrollTopOnRoute(path);
  const parts = path.split("/").filter(Boolean);

  let page: React.ReactNode;
  let key = "home";
  if (parts[0] === "book") {
    key = "book";
    page = (
      <Suspense fallback={<RouteFallback label="Loading" />}>
        <BookingExperience />
      </Suspense>
    );
  } else if (parts[0] === "ticket" && parts[1]) {
    key = "ticket";
    page = (
      <main className="min-h-dvh bg-gradient-to-b from-ink-2 to-ink px-4 py-10 sm:py-16">
        <Suspense fallback={<RouteFallback label="Loading your ticket" />}>
          <TicketView reference={decodeURIComponent(parts[1]).toUpperCase()} />
        </Suspense>
      </main>
    );
  } else if (parts[0] === "admin") {
    key = "admin";
    page = (
      <main className="min-h-dvh bg-gradient-to-b from-ink-2 to-ink">
        <Suspense fallback={<RouteFallback label="Loading" />}>
          <AdminClient />
        </Suspense>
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
