"use client";

import { useCallback, useEffect, useState } from "react";
import type { SeatsPayload } from "./types";

/** Loads live seat availability and keeps it fresh (polling + tab focus). */
export function useSeats(initial: SeatsPayload | null = null, intervalMs = 6000) {
  const [data, setData] = useState<SeatsPayload | null>(initial);
  const [error, setError] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/seats", { cache: "no-store" });
      if (!r.ok) throw new Error("bad");
      const next = (await r.json()) as SeatsPayload;
      setData((prev) => {
        if (!prev) return next;
        // Keep object identity stable when nothing changed (avoids rebuilding the 3D bus).
        const sameConfig = JSON.stringify(prev.config) === JSON.stringify(next.config);
        const sameBooked =
          prev.bookedSeats.join(",") === next.bookedSeats.join(",") &&
          JSON.stringify(prev.genders) === JSON.stringify(next.genders);
        if (sameConfig && sameBooked) return prev;
        return { ...next, config: sameConfig ? prev.config : next.config };
      });
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
    const id = setInterval(() => {
      if (!document.hidden) refresh();
    }, intervalMs);
    const onVis = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh, intervalMs]);

  return { data, error, refresh };
}
