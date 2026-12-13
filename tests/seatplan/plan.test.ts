/**
 * Seat Plan engine tests (pure logic, no database):  npx tsx tests/seatplan/plan.test.ts
 * Covers: standard allocation, changed counts, physical (not alphabetical) order, duplicates, capacity, pins,
 * booked mode, validation, fingerprinting and pagination.
 */
import assert from "node:assert/strict";
import { buildLayout, DEFAULT_CONFIG } from "../../src/lib/layout";
import { buildPlan, DEFAULT_PDF_OPTIONS, DEFAULT_HEADINGS, planFingerprint, validatePlan, type BookingInput, type PlanSnapshot } from "../../src/lib/seatplan/model";
import { planDocument } from "../../src/lib/seatplan/render";

const layout = buildLayout(DEFAULT_CONFIG);
const physical = [...layout.seats].sort((a, b) => a.z - b.z || a.x - b.x).map((s) => s.label);
assert.equal(physical.length, 45, "default bus has 45 seats");
assert.deepEqual(physical.slice(0, 5), ["A1", "A2", "A3", "A4", "B1"]);
assert.deepEqual(physical.slice(-5), ["K1", "K2", "K3", "K4", "K5"]);

/** deliberately scrambled ticket seats so the plan can't just copy them */
function mk(t: number, f: number, m: number): BookingInput[] {
  const out: BookingInput[] = [];
  const seats = [...physical].reverse();
  let id = 1;
  const add = (n: number, gender: string, type: string | null, tag: string) => {
    for (let i = 0; i < n; i++, id++) out.push({ id, reference: `KT26-${tag}${String(i).padStart(2, "0")}Z`.slice(0, 11), name: `${tag} ${i + 1}`, gender, passengerType: type, bookedSeat: seats[id - 1] });
  };
  add(t, "male", "TEACHER", "TCH");
  add(f, "female", null, "FEM");
  add(m, "male", null, "MAL");
  return out;
}
const settings = { mode: "college" as const, pins: {}, headings: DEFAULT_HEADINGS };
const gen = new Date().toISOString();
const run = (b: BookingInput[], s: Parameters<typeof buildPlan>[0]["settings"] = settings) => buildPlan({ config: DEFAULT_CONFIG, bookings: b, settings: s, generatedAt: gen });

// ---- Test A: 8 / 10 / 27
{
  const { plan, unassigned } = run(mk(8, 10, 27));
  assert.equal(unassigned.length, 0);
  assert.equal(plan.passengers.length, 45);
  assert.equal(plan.counts.unallocated, 0);
  const seatsOf = (c: string) => plan.passengers.filter((p) => p.category === c).map((p) => p.seat);
  assert.deepEqual(seatsOf("TEACHER"), physical.slice(0, 8));
  assert.deepEqual(seatsOf("FEMALE_STUDENT"), physical.slice(8, 18));
  assert.deepEqual(seatsOf("MALE_STUDENT"), physical.slice(18, 45));
  assert.deepEqual(validatePlan(plan).filter((i) => i.level === "error"), []);
  console.log("A ok: teachers", seatsOf("TEACHER").join(","), "| female", seatsOf("FEMALE_STUDENT").join(","));
}

// ---- Test B: 6 / 12 / 20 = 38, 7 unallocated at the back
{
  const { plan } = run(mk(6, 12, 20));
  assert.equal(plan.passengers.length, 38);
  assert.equal(plan.counts.unallocated, 7);
  assert.deepEqual(plan.passengers.map((p) => p.seat), physical.slice(0, 38));
  const used = new Set(plan.passengers.map((p) => p.seat));
  assert.deepEqual(physical.filter((s) => !used.has(s)), physical.slice(38));
  assert.equal(plan.passengers.filter((p) => p.category === "TEACHER").length, 6);
  console.log("B ok: unallocated", physical.slice(38).join(","));
}

// ---- Test D/E: each passenger once, each seat once; capacity is never exceeded
{
  const { plan, unassigned } = run(mk(8, 10, 28)); // 46 passengers on a 45-seat bus
  assert.equal(plan.passengers.length, 45);
  assert.equal(unassigned.length, 1);
  assert.equal(new Set(plan.passengers.map((p) => p.seat)).size, 45);
  assert.equal(new Set(plan.passengers.map((p) => p.reference)).size, 45);
  const errs = validatePlan(plan, { unassigned }).filter((i) => i.level === "error");
  assert.ok(errs.some((e) => e.code === "over_capacity"), "over capacity blocks finalization");
  console.log("D/E ok: 46 passengers -> 45 seated, 1 reported unassigned");
}

// ---- tampered snapshot is caught
{
  const { plan } = run(mk(8, 10, 27));
  const bad: PlanSnapshot = JSON.parse(JSON.stringify(plan));
  bad.passengers[1].seat = bad.passengers[0].seat;
  assert.ok(validatePlan(bad).some((i) => i.code === "duplicate_seat"));
  const dup: PlanSnapshot = JSON.parse(JSON.stringify(plan));
  dup.passengers.push({ ...dup.passengers[0] });
  assert.ok(validatePlan(dup).some((i) => i.code === "duplicate_passenger"));
  const wrong: PlanSnapshot = JSON.parse(JSON.stringify(plan));
  const live = mk(8, 10, 27);
  live[0].passengerType = null; // teacher became a student in the booking record
  assert.ok(validatePlan(wrong, { live }).some((i) => i.code === "category_mismatch"));
  const missing = validatePlan(wrong, { live: [...mk(8, 10, 27), { id: 999, reference: "KT26-NEWONE", name: "New", gender: "male", passengerType: null, bookedSeat: "A1" }] });
  assert.ok(missing.some((i) => i.code === "missing_passenger"));
  console.log("validation ok");
}

// ---- pins + blocked seats + booked mode
{
  const b = mk(2, 2, 2);
  const pinRef = b[5].reference;
  const { plan, ignoredPins } = run(b, { ...settings, pins: { [pinRef]: "K5", "KT26-GONE": "A1", [b[0].reference]: "K5" } });
  assert.equal(plan.passengers.find((p) => p.reference === pinRef)!.seat, "K5");
  assert.equal(ignoredPins.length, 2, "ghost booking pin + duplicate pin seat are ignored");
  assert.equal(new Set(plan.passengers.map((p) => p.seat)).size, 6);
  const blocked = buildPlan({ config: { ...DEFAULT_CONFIG, blockedSeats: ["A1"] }, bookings: mk(2, 2, 2), settings, generatedAt: gen });
  assert.ok(!blocked.plan.passengers.some((p) => p.seat === "A1"));
  assert.equal(blocked.plan.counts.capacity, 44);
  const booked = run(mk(2, 2, 2), { ...settings, mode: "booked" });
  assert.ok(booked.plan.passengers.every((p) => p.seat === p.bookedSeat));
  console.log("pins / blocked / booked ok");
}

// ---- fingerprint tracks the allocation, not the timestamp
{
  const a = run(mk(8, 10, 27)).plan;
  const a2 = buildPlan({ config: DEFAULT_CONFIG, bookings: mk(8, 10, 27), settings, generatedAt: "2030-01-01T00:00:00Z" }).plan;
  assert.equal(planFingerprint(a), planFingerprint(a2));
  assert.notEqual(planFingerprint(a), planFingerprint(run(mk(6, 12, 20)).plan));
  console.log("fingerprint ok");
}

// ---- pagination: nothing is shrunk, extra pages are added
{
  const full = run(mk(8, 10, 27)).plan;
  const d = planDocument(full, DEFAULT_PDF_OPTIONS);
  assert.equal(d.pages[0].kind, "layout");
  assert.ok(d.pages.length >= 3 && d.pages.length <= 4, `A4 portrait pages: ${d.pages.length}`);
  const listed = d.pages.filter((p) => p.kind === "list").reduce((n, p) => n + (p.kind === "list" ? p.to - p.from : 0), 0);
  assert.equal(listed, 45, "every passenger appears on exactly one list page");
  assert.equal(d.pages.filter((p) => p.kind === "list" && p.last).length, 1);
  assert.equal(planDocument(full, { ...DEFAULT_PDF_OPTIONS, content: "layout" }).pages.length, 1);
  assert.deepEqual(planDocument(full, { ...DEFAULT_PDF_OPTIONS, paper: "A5", orientation: "landscape" }).paper, { w: 210, h: 148 });
  const one = run(mk(1, 1, 1)).plan;
  assert.equal(planDocument(one, DEFAULT_PDF_OPTIONS).pages.length, 2);
  console.log("pagination ok:", d.pages.length, "pages (A4 portrait, 45 passengers)");
}
console.log("ALL SEAT PLAN TESTS PASSED");
