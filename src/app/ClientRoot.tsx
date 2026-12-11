"use client";

import dynamic from "next/dynamic";

const Root = dynamic(() => import("./Root"), { ssr: false });

export function ClientRoot() {
  return <Root />;
}
