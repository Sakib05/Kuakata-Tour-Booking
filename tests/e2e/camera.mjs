import { chromium } from "playwright";
import crypto from "node:crypto";
const B = "http://localhost:3100";
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const results = [];
const ok = (name, cond, extra = "") => { results.push([cond ? "PASS" : "FAIL", name, extra]); console.log(cond ? "PASS" : "FAIL", name, extra); };
const f = (n) => (typeof n === "number" ? n.toFixed(3) : n);

async function setup(mobile) {
  const ctx = await browser.newContext(mobile
    ? { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }
    : { viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  await page.addInitScript(() => { window.__KT_CAM_PROBE = {}; });
  await page.goto(B + "/#/book", { waitUntil: "load" });
  await page.waitForFunction(() => window.__KT_CAM_PROBE.frames > 5, null, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(2500);
  return { ctx, page };
}
const probe = (page) => page.evaluate(() => ({ ...window.__KT_CAM_PROBE }));
async function enterSeat(page, label) {
  await page.getByRole("button", { name: "Map", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(`^Seat ${label},`) }).click();
  await page.getByRole("button", { name: /Experience This Seat/ }).click();
  await page.waitForFunction(() => window.__KT_CAM_PROBE.follow === 1, null, { timeout: 20000 });
  await page.waitForTimeout(600);
}
async function cdpTouchDrag(page, from, to, steps = 12, hold = true) {
  const cdp = await page.context().newCDPSession(page);
  const pt = (x, y) => [{ x, y, id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(...from) });
  for (let i = 1; i <= steps; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps) });
    await page.waitForTimeout(16);
  }
  if (hold) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  return cdp;
}
async function settle(page) {
  let last = null, same = 0;
  for (let i = 0; i < 60 && same < 4; i++) {
    const p = await probe(page);
    const k = [p.x, p.y, p.z, p.yaw, p.pitch].map((v) => v.toFixed(4)).join();
    same = k === last ? same + 1 : 0; last = k;
    await page.waitForTimeout(250);
  }
}
const hashShot = async (page) => crypto.createHash("md5").update(await page.screenshot()).digest("hex");

// ------------------------------ MOBILE (touch) ------------------------------
{
  const { ctx, page } = await setup(true);
  await enterSeat(page, "C3");
  await page.screenshot({ path: "/tmp/pw/shots/mobile-seat-front.png" });
  const p0 = await probe(page);
  console.log("start", JSON.stringify(Object.fromEntries(Object.entries(p0).map(([k, v]) => [k, f(v)]))));
  ok("camera at eye level inside bus (y=FLOOR+EYE=2.4)", Math.abs(p0.y - 2.4) < 0.05, `y=${f(p0.y)}`);
  const y0 = p0.yaw;
  await cdpTouchDrag(page, [260, 300], [100, 300]); // drag LEFT
  await page.waitForTimeout(500);
  const p1 = await probe(page);
  ok("touch drag LEFT -> looks left (yaw increases)", p1.yaw - y0 > 0.3, `Δyaw=${f(p1.yaw - y0)}`);
  ok("position unchanged while looking", Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z) < 1e-3, `Δpos=${f(Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z))}`);
  await page.screenshot({ path: "/tmp/pw/shots/mobile-look-left.png" });
  // released: must stay put
  await page.waitForTimeout(1200);
  const p1b = await probe(page);
  ok("after release camera stays at its direction (no recentering/drift)", Math.abs(p1b.yaw - p1.yaw) < 0.005 && Math.abs(p1b.pitch - p1.pitch) < 0.005, `Δyaw=${f(p1b.yaw - p1.yaw)}`);
  await cdpTouchDrag(page, [100, 300], [300, 300]); // drag RIGHT
  await page.waitForTimeout(500);
  const p2 = await probe(page);
  ok("touch drag RIGHT -> looks right (yaw decreases)", p2.yaw < p1b.yaw - 0.3, `Δyaw=${f(p2.yaw - p1b.yaw)}`);
  const pit0 = p2.pitch;
  await cdpTouchDrag(page, [200, 330], [200, 200]); // drag UP
  await page.waitForTimeout(500);
  const p3 = await probe(page);
  ok("touch drag UP -> looks up (pitch increases)", p3.pitch - pit0 > 0.2, `Δpitch=${f(p3.pitch - pit0)}`);
  await page.screenshot({ path: "/tmp/pw/shots/mobile-look-up.png" });
  await cdpTouchDrag(page, [200, 200], [200, 380]); // drag DOWN
  await page.waitForTimeout(500);
  const p4 = await probe(page);
  ok("touch drag DOWN -> looks down (pitch decreases)", p4.pitch < p3.pitch - 0.2, `Δpitch=${f(p4.pitch - p3.pitch)}`);
  // bus keeps moving: scenery differs between two still-camera frames
  const s1 = await hashShot(page); await page.waitForTimeout(700); const s2 = await hashShot(page);
  ok("bus/scenery animation continues while camera is still (looking at the window)", s1 !== s2);
  const fr = (await probe(page)).frames; await page.waitForTimeout(500);
  ok("single render loop keeps running", (await probe(page)).frames > fr);
  // limits
  for (let i = 0; i < 8; i++) { await cdpTouchDrag(page, [330, 300], [20, 300], 6); }
  await page.waitForTimeout(500);
  const pl = await probe(page);
  ok("horizontal limit enforced (|yaw| ≤ 2.6)", Math.abs(pl.yaw) <= 2.61, `yaw=${f(pl.yaw)}`);
  for (let i = 0; i < 8; i++) { await cdpTouchDrag(page, [200, 450], [200, 130], 6); }
  await page.waitForTimeout(500);
  const pu = await probe(page);
  ok("vertical limit enforced (pitch ≤ 1.05)", pu.pitch <= 1.06, `pitch=${f(pu.pitch)}`);
  ok("camera never left the seat after extreme drags", Math.hypot(pu.x - p0.x, pu.y - p0.y, pu.z - p0.z) < 1e-3);
  // page scroll not triggered: window.scrollY stays 0
  ok("page did not scroll during drag", (await page.evaluate(() => window.scrollY)) === 0);
  // seat switching keeps camera at new seat position
  const before = await probe(page);
  await page.getByRole("button", { name: "Next seat" }).click();
  await page.waitForTimeout(800);
  await settle(page);
  const after = await probe(page);
  ok("seat switch moves camera to the next seat's eye position", Math.hypot(after.x - before.x, after.z - before.z) > 0.3 && Math.abs(after.y - 2.4) < 0.05, `Δ=(${f(after.x - before.x)},${f(after.z - before.z)}) y=${f(after.y)}`);
  ok("seat switch keeps current look direction", Math.abs(after.yaw - before.yaw) < 0.02);
  // Camera View dropdown still works
  await page.getByRole("button", { name: /Camera View|Front|Look/ }).first().click().catch(() => {});
  await page.screenshot({ path: "/tmp/pw/shots/mobile-menu.png" });
  await ctx.close();
}

// ------------------------------ DESKTOP (mouse) ------------------------------
{
  const { ctx, page } = await setup(false);
  await enterSeat(page, "G2");
  const p0 = await probe(page);
  await page.mouse.move(700, 300); await page.mouse.down(); await page.mouse.move(500, 300, { steps: 12 }); await page.mouse.up();
  await page.waitForTimeout(500);
  const p1 = await probe(page);
  ok("mouse drag LEFT -> looks left", p1.yaw - p0.yaw > 0.2, `Δyaw=${f(p1.yaw - p0.yaw)}`);
  await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(800, 300, { steps: 12 }); await page.mouse.up();
  await page.waitForTimeout(500);
  const p2 = await probe(page);
  ok("mouse drag RIGHT -> looks right", p2.yaw < p1.yaw - 0.2, `Δyaw=${f(p2.yaw - p1.yaw)}`);
  await page.mouse.move(600, 400); await page.mouse.down(); await page.mouse.move(600, 250, { steps: 12 }); await page.mouse.up();
  await page.waitForTimeout(500);
  const p3 = await probe(page);
  ok("mouse drag UP -> looks up", p3.pitch > p2.pitch + 0.1, `Δpitch=${f(p3.pitch - p2.pitch)}`);
  await page.mouse.move(600, 250); await page.mouse.down(); await page.mouse.move(600, 420, { steps: 12 }); await page.mouse.up();
  await page.waitForTimeout(500);
  const p4 = await probe(page);
  ok("mouse drag DOWN -> looks down", p4.pitch < p3.pitch - 0.1, `Δpitch=${f(p4.pitch - p3.pitch)}`);
  ok("desktop: camera position fixed at the seat", Math.hypot(p4.x - p0.x, p4.y - p0.y, p4.z - p0.z) < 1e-3);
  await page.screenshot({ path: "/tmp/pw/shots/desktop-seat.png" });
  // pick "Look back" view from the dropdown
  await page.keyboard.press("ArrowLeft"); await page.keyboard.press("ArrowLeft"); await settle(page);
  const pk = await probe(page);
  ok("arrow keys also look around", pk.yaw > p4.yaw, `Δyaw=${f(pk.yaw - p4.yaw)}`);
  // back to overview and re-enter: still works
  await page.getByRole("button", { name: /Back to full bus/ }).click();
  await page.waitForTimeout(2200);
  await page.screenshot({ path: "/tmp/pw/shots/desktop-overview.png" });
  await page.getByRole("button", { name: /Experience This Seat/ }).click();
  await page.waitForFunction(() => window.__KT_CAM_PROBE.follow === 1, null, { timeout: 20000 });
  await page.waitForTimeout(600);
  const pr = await probe(page);
  await page.mouse.move(700, 300); await page.mouse.down(); await page.mouse.move(520, 300, { steps: 10 }); await page.mouse.up();
  await page.waitForTimeout(500);
  ok("exit seat mode & re-enter: look-around works again", (await probe(page)).yaw - pr.yaw > 0.2);
  await ctx.close();
}
await browser.close();
const bad = results.filter((r) => r[0] === "FAIL");
console.log(`\n${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
