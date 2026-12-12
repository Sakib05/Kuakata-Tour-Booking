// Journey QA (headless Chromium, software WebGL):  npm run build && node tests/e2e/journey.mjs
// Opens dist/index.html with the API mocked, enters seat A1, jumps along the real route and records traffic / road / sign state.
import { chromium } from "playwright";
import path from "node:path";
const FILE = "file://" + path.resolve("dist/index.html") + "#/book";
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ viewport: { width: 760, height: 460 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push("console: " + m.text()));
await page.addInitScript(() => { window.__KT_DEBUG = {}; localStorage.setItem("kuakata.graphics", "low"); });
await page.route("**/api/seats", (r) => r.fulfill({ json: { config: { busName: "Kuakata Express", busNumber: "TBA", busType: "AC", departure: "TBA", rows: 10, leftSeats: 2, rightSeats: 2, backRowSeats: 5, allowMultiple: false, blockedSeats: [] }, bookedSeats: ["A2", "B1", "C3"], genders: { A2: "female", B1: "male", C3: "male" }, stats: { total: 45, booked: 3, available: 42, blocked: 0 } } }));
await page.goto(FILE, { waitUntil: "load" });
await page.waitForTimeout(9000);
const st = () => page.evaluate(() => window.__KT_DEBUG.state);
const shot = (n) => page.screenshot({ path: `/tmp/shots/${n}.png`, timeout: 170000 });
console.log("initial", JSON.stringify(await st()));
await shot("00-overview");
await page.getByRole("button", { name: "Map", exact: true }).click().catch(() => {});
await page.getByRole("button", { name: /^Seat A1,/ }).click().catch((e) => console.log("seat click", e.message));
await page.getByRole("button", { name: /Experience This Seat/ }).click().catch((e) => console.log("experience", e.message));
await page.waitForTimeout(2500);
await shot("01-seat");
const stops = JSON.parse(process.env.STOPS ?? "[120,1300,3150,3960,4660,9580,11700]");
for (const u of stops) {
  await page.evaluate((u) => (window.__KT_JUMP = u), u);
  await page.waitForTimeout(7000);
  console.log("u=" + u, JSON.stringify(await st()));
  await shot("u" + u);
}
console.log("ERRORS", JSON.stringify(errors.slice(0, 8)));
await browser.close();
