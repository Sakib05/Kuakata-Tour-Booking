/** Run: npx tsx tests/print/layout.test.ts  - page maths, ordering and PDF structure (no browser, no database). */
import assert from "node:assert/strict";
import { computeLayout, DEFAULT_CONFIG, type PerPage, type PrintConfig } from "../../src/lib/print/config";
import { buildPdf } from "../../src/lib/print/pdf";
import { categoryOf, sortTickets, type PassengerCategory } from "../../src/lib/print/model";
import { buildLayout, DEFAULT_CONFIG as BUS } from "../../src/lib/layout";

const cfg = (over: Partial<PrintConfig>): PrintConfig => ({ ...DEFAULT_CONFIG, ...over });
const pagesFor = (n: number, perPage: PerPage, over: Partial<PrintConfig> = {}) => computeLayout(cfg({ perPage, ...over }), n);

let ok = 0;
const t = (name: string, fn: () => void) => {
  fn();
  ok++;
  console.log("  ok  ", name);
};

// Test A-D + the table from the brief
for (const [n, per, pages, last] of [
  [45, 1, 45, 1],
  [45, 2, 23, 1],
  [45, 4, 12, 1],
  [45, 6, 8, 3], // Test A
  [45, 8, 6, 5], // Test B
  [10, 4, 3, 2], // Test C
  [1, 1, 1, 1], // Test D
  [12, 6, 2, 6],
] as [number, PerPage, number, number][]) {
  t(`${n} tickets, ${per}/page -> ${pages} pages, last page ${last}`, () => {
    for (const design of ["luxury", "compact"] as const)
      for (const orientation of ["portrait", "landscape"] as const)
        for (const paper of ["A4", "A5", "LETTER"] as const) {
          const l = pagesFor(n, per, { design, orientation, paper, margin: 8, gapX: 3, gapY: 3 });
          assert.equal(l.errors.length, 0, `errors ${l.errors} (${design} ${orientation} ${paper})`);
          assert.equal(l.totalPages, pages);
          assert.equal(l.pages.length, pages);
          assert.equal(l.lastPageCount, last);
          assert.equal(l.pages.reduce((a, p) => a + p.cells.length, 0), n, "every ticket placed exactly once");
          const seen = new Set(l.pages.flatMap((p) => p.cells.map((c) => c.ticket)));
          assert.equal(seen.size, n);
          for (const p of l.pages) {
            assert.ok(p.cells.length > 0, "no blank pages");
            for (const c of p.cells) {
              assert.ok(c.box.x >= -1e-6 && c.box.y >= -1e-6 && c.box.x + c.box.w <= l.paper.w + 1e-6 && c.box.y + c.box.h <= l.paper.h + 1e-6, "inside the paper");
              const asp = design === "luxury" ? 1800 / 800 : 1400 / 900;
              assert.ok(Math.abs(c.box.w / c.box.h - asp) < 1e-6, "proportional, never stretched");
            }
          }
        }
  });
}

t("custom rows x columns", () => {
  const l = computeLayout(cfg({ perPage: "custom", customRows: 3, customCols: 3 }), 20);
  assert.equal(l.perPage, 9);
  assert.equal(l.totalPages, 3);
  assert.equal(l.lastPageCount, 2);
  const l2 = computeLayout(cfg({ perPage: "custom", customRows: 5, customCols: 2 }), 45);
  assert.equal(l2.totalPages, 5);
});

t("no empty slots: cut lines only around existing tickets", () => {
  const l = pagesFor(45, 8, { margin: 10, gapX: 4, gapY: 4 });
  const last = l.pages[l.pages.length - 1];
  assert.equal(last.cells.length, 5);
  const maxY = Math.max(...last.cut.flatMap((s) => [s.y1, s.y2]));
  const full = l.pages[0];
  const maxYFull = Math.max(...full.cut.flatMap((s) => [s.y1, s.y2]));
  assert.ok(maxY < maxYFull, "partial last page has no cut lines for the missing row");
  assert.equal(pagesFor(45, 8, { cutLines: false }).pages[0].cut.length, 0);
});

t("impossible layout is reported, not rendered", () => {
  const l = pagesFor(10, 8, { paper: "A5", margin: 50, gapX: 40, gapY: 40 });
  assert.ok(l.errors.length > 0);
});

t("zero tickets -> zero pages", () => assert.equal(pagesFor(0, 6).totalPages, 0));

// ordering: real seat layout, not the alphabet
const seats = buildLayout(BUS).seats;
const order = new Map(seats.map((s, i) => [s.label, i]));
const mk = (label: string, g: string, type: string | null, name = label, at = 0) => ({
  reference: `KT26-${label}`,
  passengerName: name,
  seatOrder: order.get(label) ?? 9999,
  category: categoryOf(g, type) as PassengerCategory,
  bookedAt: new Date(at).toISOString(),
});
const sample = [mk("K1", "male", null), mk("B2", "female", null), mk("A4", "male", "TEACHER"), mk("A1", "female", null), mk("J4", "male", null), mk("A2", "male", null)];

t("45 passenger seats in the layout", () => assert.equal(seats.length, 45));
t("default order: Teachers, Female Students, Male Students, then physical seat order", () => {
  const out = sortTickets(sample, "college").map((x) => x.reference.slice(5));
  assert.deepEqual(out, ["A4", "A1", "B2", "A2", "J4", "K1"]);
});
t("seat order follows the layout (front to back, left to right)", () => {
  assert.deepEqual(sortTickets(sample, "seat").map((x) => x.reference.slice(5)), ["A1", "A2", "A4", "B2", "J4", "K1"]);
});
t("name and date orders", () => {
  const named = [mk("A1", "male", null, "Zed", 3), mk("A2", "male", null, "amy", 1), mk("A3", "male", null, "Bob", 2)];
  assert.deepEqual(sortTickets(named, "name").map((x) => x.passengerName), ["amy", "Bob", "Zed"]);
  assert.deepEqual(sortTickets(named, "date_asc").map((x) => x.passengerName), ["amy", "Bob", "Zed"]);
  assert.deepEqual(sortTickets(named, "date_desc").map((x) => x.passengerName), ["Zed", "Bob", "amy"]);
});

t("PDF: one page per layout page, correct size, only used images", () => {
  const l = pagesFor(10, 4, { paper: "A5", orientation: "landscape" });
  const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])]);
  const pdf = buildPdf({ title: "x", layout: l, images: Array.from({ length: 10 }, () => ({ blob: jpeg, w: 4, h: 2 })), border: true });
  return pdf.arrayBuffer().then((b) => {
    const s = Buffer.from(b).toString("latin1");
    assert.equal((s.match(/\/Type \/Page /g) ?? []).length, 3);
    assert.ok(s.includes("/MediaBox [0 0 595.276 419.528]"), "A5 landscape");
    assert.equal((s.match(/\/Subtype \/Image/g) ?? []).length, 10);
    assert.equal((s.match(/ Do Q/g) ?? []).length, 10);
    assert.ok(s.startsWith("%PDF-1.4") && s.trimEnd().endsWith("%%EOF"));
    const xr = Number(/startxref\n(\d+)/.exec(s)![1]);
    assert.ok(s.slice(xr).startsWith("xref"), "xref offset correct");
    console.log("  ok   PDF structure");
  });
}) as unknown as void;

console.log(`\n${ok} checks passed`);
