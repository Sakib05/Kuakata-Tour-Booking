# Fix: remove the PREVIEW / DRAFT / SUPERSEDED watermark from the Seat Plan PDF and print

Root cause: `watermark()` in `src/lib/seatplan/render.ts` was called at the end of `drawPage()`, the single routine that paints
the preview, the downloaded PDF and the print view. It painted big rotated text for every status except FINALIZED.

Changed files (only these 3):
* src/lib/seatplan/render.ts            - `watermark()` and its call removed; pages are always clean.
* src/components/seatplan/PlanPreview.tsx - screen-only DOM badge ("PREVIEW · screen only") on the preview; never part of the bitmaps/PDF/print.
* src/components/seatplan/SeatPlanManager.tsx - one help sentence no longer says "watermarked".
