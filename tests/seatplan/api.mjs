/**
 * Seat Plan API tests (needs a running server and a seeded database):
 *   BASE=http://localhost:3100 ADMIN_USER=organiser ADMIN_PASS=... node tests/seatplan/api.mjs [flow|counts]
 * "flow": authorization, generate, finalize, immutability of finalized versions, stale drafts, version history.
 * "counts": prints the live allocation (use after seeding other passenger counts).
 */
import assert from "node:assert/strict";
const BASE = process.env.BASE ?? "http://localhost:3000";
const mode = process.argv[2] ?? "flow";
let cookie = "";
const call = async (path, method = "GET", body, headers = {}) => {
  const r = await fetch(BASE + path, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { cookie } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  let json = {};
  try { json = await r.json(); } catch {}
  return { status: r.status, json, setCookie: r.headers.get("set-cookie") };
};
const login = async () => {
  const r = await call("/api/admin/login", "POST", { username: process.env.ADMIN_USER, password: process.env.ADMIN_PASS });
  assert.equal(r.status, 200, "admin login");
  cookie = r.setCookie.split(";")[0];
};

if (mode === "flow") {
  // ---- Test J: authorization (no cookie)
  for (const [m, p, b] of [
    ["GET", "/api/admin/seat-plan"],
    ["PUT", "/api/admin/seat-plan/settings", { mode: "college" }],
    ["POST", "/api/admin/seat-plan/generate"],
    ["POST", "/api/admin/seat-plan/finalize", { id: 1 }],
    ["DELETE", "/api/admin/seat-plan/draft"],
    ["GET", "/api/admin/seat-plan/versions/1"],
  ]) {
    const r = await call(p, m, b);
    assert.equal(r.status, 401, `${m} ${p} must be 401 without a session, got ${r.status}`);
  }
  // a garbage / forged cookie is rejected as well
  cookie = "kt_admin=" + "a".repeat(43);
  assert.equal((await call("/api/admin/seat-plan")).status, 401);
  cookie = "";
  console.log("J ok: all seat-plan endpoints answer 401 without a valid admin session");

  await login();
  // cross-site request with a valid cookie is refused
  assert.equal((await call("/api/admin/seat-plan/generate", "POST", undefined, { Origin: "https://evil.example" })).status, 403);
  console.log("J ok: cross-origin POST refused (403)");

  // ---- Test A through the API
  let ov = (await call("/api/admin/seat-plan")).json;
  const c = ov.live.plan.counts;
  assert.deepEqual([c.teacher, c.femaleStudent, c.maleStudent, c.total, c.capacity, c.unallocated], [8, 10, 27, 45, 45, 0]);
  const seats = ov.live.plan.seats.map((s) => s.label);
  const bySeat = (cat) => ov.live.plan.passengers.filter((p) => p.category === cat).map((p) => p.seat);
  assert.deepEqual(bySeat("TEACHER"), seats.slice(0, 8));
  assert.deepEqual(bySeat("FEMALE_STUDENT"), seats.slice(8, 18));
  assert.deepEqual(bySeat("MALE_STUDENT"), seats.slice(18));
  assert.equal(ov.live.issues.filter((i) => i.level === "error").length, 0);
  console.log("A ok (API): 8 teachers", bySeat("TEACHER").join(" "), "| female", bySeat("FEMALE_STUDENT").join(" "));

  // ---- Test C: names and seats match the database
  const data = (await call("/api/admin/data")).json;
  const dbRefs = new Map(data.bookings.map((b) => [b.reference, b]));
  assert.equal(ov.live.plan.passengers.length, data.bookings.length);
  for (const p of ov.live.plan.passengers) assert.equal(dbRefs.get(p.reference).passengerName, p.name);
  assert.equal(new Set(ov.live.plan.passengers.map((p) => p.seat)).size, 45);
  console.log("C/D/E ok: 45 passengers, all names match the database, no seat or passenger twice");

  // ---- nothing to finalize before a draft exists
  assert.equal((await call("/api/admin/seat-plan/finalize", "POST", { id: 999999 })).status, 404);

  // ---- generate -> finalize (Test F)
  const g1 = await call("/api/admin/seat-plan/generate", "POST");
  assert.equal(g1.status, 200);
  const v1 = g1.json.version;
  assert.equal(v1.status, "DRAFT");
  assert.equal(v1.totalPassengers, 45);
  const again = await call("/api/admin/seat-plan/generate", "POST");
  assert.equal(again.json.version.id, v1.id, "regenerating rewrites the draft in place");
  assert.equal(again.json.version.version, v1.version);
  const fin = await call("/api/admin/seat-plan/finalize", "POST", { id: v1.id });
  assert.equal(fin.status, 200, JSON.stringify(fin.json));
  assert.equal(fin.json.version.status, "FINALIZED");
  assert.equal(fin.json.version.finalizedByName, "organiser");
  assert.equal((await call("/api/admin/seat-plan/finalize", "POST", { id: v1.id })).status, 409, "finalized versions cannot be finalized again");
  const snap1 = (await call(`/api/admin/seat-plan/versions/${v1.id}`)).json.version;
  assert.equal(snap1.snapshot.passengers.length, 45);
  console.log(`F ok: version ${v1.version} finalized by ${fin.json.version.finalizedByName}`);

  // ---- Test G: live data changes, old version must not change
  const victim = data.bookings.find((b) => b.passengerType == null && b.gender === "male");
  assert.equal((await call(`/api/admin/bookings/${victim.id}`, "DELETE")).status, 200);
  ov = (await call("/api/admin/seat-plan")).json;
  assert.equal(ov.current.upToDate, false, "live bookings no longer match the finalized version");
  assert.equal(ov.live.plan.counts.total, 44);
  assert.equal(ov.live.plan.counts.unallocated, 1);
  const stillV1 = (await call(`/api/admin/seat-plan/versions/${v1.id}`)).json.version;
  assert.deepEqual(stillV1.snapshot, snap1.snapshot, "finalized snapshot is unchanged after a cancellation");
  assert.equal(stillV1.status, "FINALIZED");

  const g2 = (await call("/api/admin/seat-plan/generate", "POST")).json.version;
  assert.equal(g2.version, v1.version + 1);
  assert.equal(g2.totalPassengers, 44);
  // a draft that goes stale cannot be finalized
  const victim2 = data.bookings.find((b) => b.passengerType == null && b.gender === "female");
  assert.equal((await call(`/api/admin/bookings/${victim2.id}`, "DELETE")).status, 200);
  const stale = await call("/api/admin/seat-plan/finalize", "POST", { id: g2.id });
  assert.equal(stale.status, 409);
  assert.equal(stale.json.code, "stale_draft");
  const g3 = (await call("/api/admin/seat-plan/generate", "POST")).json.version;
  assert.equal(g3.version, g2.version, "draft is rewritten, version number kept");
  assert.equal(g3.totalPassengers, 43);
  assert.equal((await call("/api/admin/seat-plan/finalize", "POST", { id: g3.id })).status, 200);

  ov = (await call("/api/admin/seat-plan")).json;
  const statuses = Object.fromEntries(ov.versions.map((v) => [v.version, v.status]));
  assert.deepEqual(statuses, { [v1.version]: "SUPERSEDED", [g3.version]: "FINALIZED" });
  assert.equal(ov.current.version, g3.version);
  const v1After = (await call(`/api/admin/seat-plan/versions/${v1.id}`)).json.version;
  assert.deepEqual(v1After.snapshot, snap1.snapshot, "superseded version still has its original snapshot");
  assert.equal(v1After.status, "SUPERSEDED");
  assert.equal(v1After.totalPassengers, 45);
  console.log(`G ok: v${v1.version} SUPERSEDED but unchanged (45 passengers), v${g3.version} FINALIZED (43 passengers)`);

  // settings: sanitized, and a cancelled booking never reappears
  const s = await call("/api/admin/seat-plan/settings", "PUT", { mode: "nonsense", pdf: { paper: "A3", orientation: "landscape" }, pins: { "KT26-TST001": "K5", bad: "x" } });
  assert.equal(s.status, 200);
  assert.equal(s.json.settings.mode, "college");
  assert.equal(s.json.settings.pdf.paper, "A4");
  assert.equal(s.json.settings.pdf.orientation, "landscape");
  assert.deepEqual(s.json.settings.pins, { "KT26-TST001": "K5" });
  ov = (await call("/api/admin/seat-plan")).json;
  assert.equal(ov.live.plan.passengers.find((p) => p.reference === "KT26-TST001").seat, "K5");
  await call("/api/admin/seat-plan/settings", "PUT", {});
  console.log("settings ok");
  console.log("ALL SEAT PLAN API TESTS PASSED");
} else {
  await login();
  const ov = (await call("/api/admin/seat-plan")).json;
  const p = ov.live.plan;
  console.log("counts", JSON.stringify(p.counts));
  console.log("seats in order:", p.passengers.map((x) => `${x.seat}:${x.category[0]}`).join(" "));
  const used = new Set(p.passengers.map((x) => x.seat));
  console.log("unallocated:", p.seats.filter((s) => !s.blocked && !used.has(s.label)).map((s) => s.label).join(" "));
}
