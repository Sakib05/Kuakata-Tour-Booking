"use client";

import App from "@/App";
import { installMockApi } from "@/lib/mockServer";

// Answers the app's /api/seats, /api/bookings, … calls from the browser (see lib/mockServer.ts).
// This module is only ever loaded client-side (ssr: false in ClientRoot), before <App/> renders.
installMockApi();

export default function Root() {
  return <App />;
}
