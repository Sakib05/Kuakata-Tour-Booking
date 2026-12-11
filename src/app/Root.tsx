"use client";

import App from "@/App";

// All /api/... calls now go to the real Next.js + PostgreSQL backend (src/app/api, src/server).
export default function Root() {
  return <App />;
}
