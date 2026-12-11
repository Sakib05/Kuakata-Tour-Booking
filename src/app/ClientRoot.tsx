"use client";

import dynamic from "next/dynamic";
import { Loader } from "@/components/Loader";

// ssr:false keeps three.js / the hash router out of the server render, but the `loading` splash IS part of the
// prerendered HTML — so the very first paint is the branded screen instead of a blank page while JS downloads.
const Root = dynamic(() => import("./Root"), {
  ssr: false,
  loading: () => (
    <div className="relative h-dvh w-full bg-ink">
      <Loader label="Starting up…" />
    </div>
  ),
});

export function ClientRoot() {
  return <Root />;
}
