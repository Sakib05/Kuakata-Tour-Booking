import { chromium } from "playwright";
const BASE = "http://localhost:3000";
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 800, height: 520 } });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text()); });
const st = () => page.evaluate(() => { const s = window.__KT_SIM; return s ? { off: s.motion.offset, v: s.motion.v, lat: s.motion.lat, own: s.motion.own, nveh: s.traffic.veh.length, t: s.traffic.time, hour: s.world.hour } : null; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const go = async (hash) => { await page.evaluate((h) => (location.hash = h), hash); await sleep(1500); };

await page.goto(BASE + "/");
await page.waitForFunction(() => window.__KT_SIM && window.__KT_SIM.motion.offset > 0, null, { timeout: 90000 });
console.log("webgl hero running", await st());
// teleport near Chuknagar then wait until above 80 km/h (22.2 m/s)
await page.evaluate(() => { window.__KT_JUMP = 1700; });
await sleep(2500);
await page.evaluate(() => { window.__KT_SIM.motion.v = 24.5; });
await page.waitForFunction(() => window.__KT_SIM.motion.v > 22.5 && window.__KT_SIM.motion.offset > 1700, null, { timeout: 120000 });
let before = await st();
console.log("at speed:", before, "kmh", (before.v * 3.6).toFixed(1));
const results = [];
for (const hash of ["/book", "/", "/admin", "/book", "/ticket/KT26-ABCDEF", "/", "/book", "/"]) {
  const a = await st();
  await go(hash);
  const b = await st();
  console.log(hash.padEnd(22), "offset", a.off.toFixed(1), "->", b.off.toFixed(1), " v", a.v.toFixed(2), "->", b.v.toFixed(2), " veh", a.nveh, "->", b.nveh);
  results.push({ hash, a, b });
  if (b.off < a.off - 0.01 || a.off - b.off > 1) throw new Error("RESET DETECTED at " + hash);
  if (b.off < 1500) throw new Error("bus returned near start at " + hash);
}
await page.screenshot({ path: "/tmp/pw/shots/home-after.png" });
// refresh (sessionStorage restore)
const pre = await st();
await sleep(1200);
await page.reload();
await page.waitForFunction(() => window.__KT_SIM, null, { timeout: 60000 });
const post = await st();
console.log("refresh:", pre.off.toFixed(1), "->", post.off.toFixed(1), "v", pre.v.toFixed(2), "->", post.v.toFixed(2));
if (post.off < 1500) throw new Error("refresh reset the bus");
console.log("errors:", errs.slice(0, 5));
await browser.close();
console.log("NAV TEST PASSED");
