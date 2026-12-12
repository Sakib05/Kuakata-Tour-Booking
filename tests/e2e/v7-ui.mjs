/**
 * V7 browser checks (headless Chromium, software WebGL): layouts on mobile / tablet / desktop, no emojis in the rendered pages,
 * no horn control, live bus speed (open road vs congestion), automatic horn activity, seat selection + booking dialog, admin login.
 *
 *   PW_DIR=/path/with/playwright BASE=http://localhost:3000 ADMIN_USER=... ADMIN_PASS=... OUT=/tmp/shots node tests/e2e/v7-ui.mjs
 */
import { createRequire } from "node:module";
import fs from "node:fs";
const req = createRequire((process.env.PW_DIR ?? process.cwd()) + "/");
const { chromium } = req("playwright");
const BASE = process.env.BASE ?? "http://localhost:3000";
const OUT = process.env.OUT ?? "/tmp/shots";
fs.mkdirSync(OUT, { recursive: true });
const EMOJI = /\p{Extended_Pictographic}|\uFE0F/u;
const log = (...a) => console.log(...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: "tablet", width: 820, height: 1180, isMobile: true, hasTouch: true },
  { name: "desktop", width: 1366, height: 768 },
];
const errors = [];

async function coverage(page) {
  // share of the viewport covered by interactive HUD panels (union of their bounding boxes, rasterised)
  return page.evaluate(() => {
    const W = innerWidth, H = innerHeight;
    const cell = 6, cols = Math.ceil(W / cell), rows = Math.ceil(H / cell);
    const g = new Uint8Array(cols * rows);
    for (const el of document.querySelectorAll(".pointer-events-auto, [class*='glass']")) {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      for (let y = Math.max(0, Math.floor(r.top / cell)); y < Math.min(rows, Math.ceil(r.bottom / cell)); y++)
        for (let x = Math.max(0, Math.floor(r.left / cell)); x < Math.min(cols, Math.ceil(r.right / cell)); x++) g[y * cols + x] = 1;
    }
    let n = 0; for (const v of g) n += v;
    return Math.round((n / g.length) * 1000) / 10;
  });
}

for (const vp of VIEWPORTS.filter((v) => !process.env.ONLY || process.env.ONLY.split(",").includes(v.name))) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor ?? 1 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${vp.name}: ${e.message}`));
  await page.addInitScript(() => {
    window.__KT_DEBUG = {};
    window.__horns = 0;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      const o = AC.prototype.createWaveShaper; // only the horn voices use a wave shaper
      AC.prototype.createWaveShaper = function () { window.__horns++; return o.call(this); };
    }
  });
  log(`\n=== ${vp.name} ${vp.width}x${vp.height}`);

  // ---------- landing ----------
  await page.goto(BASE + "/#/", { waitUntil: "load" });
  await sleep(4000);
  let text = await page.evaluate(() => document.body.innerText);
  log("landing: emoji in text =", EMOJI.test(text), "| overflow-x =", await page.evaluate(() => document.documentElement.scrollWidth > innerWidth));
  await page.screenshot({ path: `${OUT}/${vp.name}-landing.png`, timeout: 120000 });

  // ---------- booking / explore ----------
  await page.goto(BASE + "/#/book", { waitUntil: "load" });
  await page.waitForSelector('[data-testid="speed"]', { timeout: 120000 });
  await sleep(1500);
  text = await page.evaluate(() => document.body.innerText);
  const html = await page.content();
  log("book: emoji =", EMOJI.test(text) || EMOJI.test(html.replace(/<script[\s\S]*?<\/script>/g, "")), "| horn control present =", /horn/i.test(text) || (await page.$$('[aria-label*="horn" i]')).length > 0);
  log("book: UI overlay covers", await coverage(page), "% of the viewport (rest is the 3D scene)");
  await page.screenshot({ path: `${OUT}/${vp.name}-book-overview.png`, timeout: 120000 });

  if (vp.name === "desktop") {
    // key H must not do anything any more
    await page.keyboard.press("h");
    // speed: open road, then congestion, then open again
    const sample = async (label, jump, secs) => {
      await page.evaluate((j) => (window.__KT_JUMP = j), jump);
      const vs = [];
      const t0 = Date.now();
      while (Date.now() - t0 < secs * 1000) {
        await sleep(1000);
        const st = await page.evaluate(() => window.__KT_DEBUG.state);
        if (st) vs.push([Math.round(st.u), +(st.v * 3.6).toFixed(0), +st.jam.toFixed(2), Math.round(st.gap)]);
      }
      log(label, "samples [offset m, km/h, jam, gap m]:", JSON.stringify(vs.slice(-12)));
      return vs;
    };
    await page.mouse.click(600, 400); // user gesture so the audio engine starts
    await sample("open road (600 m)", 600, 40);
    await page.screenshot({ path: `${OUT}/desktop-open-road.png`, timeout: 120000 });
    const h0 = await page.evaluate(() => window.__horns);
    await sample("Khulna congestion (3000 m)", 3000, 60);
    await page.screenshot({ path: `${OUT}/desktop-congestion.png`, timeout: 120000 });
    log("horn voices started automatically in congestion test:", (await page.evaluate(() => window.__horns)) - h0, "(0 if the audio context could not start in this headless browser)");
    await sample("clear road again (3900 m)", 3900, 40);
  }

  // ---------- seat selection via the 2D map, then the in-seat view + booking dialog ----------
  await page.getByRole("button", { name: "Seat map" }).click();
  await sleep(500);
  await page.screenshot({ path: `${OUT}/${vp.name}-map.png`, timeout: 120000 });
  const seatBtn = page.getByRole("button", { name: /^Seat C2, available/ });
  await seatBtn.click();
  await sleep(500);
  await page.screenshot({ path: `${OUT}/${vp.name}-seat-selected.png`, timeout: 120000 });
  await page.getByRole("button", { name: /Preview/ }).click();
  await sleep(6000);
  log("in-seat: UI overlay covers", await coverage(page), "%");
  await page.screenshot({ path: `${OUT}/${vp.name}-in-seat.png`, timeout: 120000 });
  await page.getByRole("button", { name: /^Book$/ }).click();
  await sleep(800);
  await page.screenshot({ path: `${OUT}/${vp.name}-booking-modal.png`, timeout: 120000 });
  text = await page.evaluate(() => document.body.innerText);
  log("booking modal: emoji =", EMOJI.test(text));
  await ctx.close();
}

// ---------- admin ----------
if (process.env.ADMIN_USER) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`admin: ${e.message}`));
  await page.goto(BASE + "/#/admin", { waitUntil: "load" });
  await sleep(1500);
  await page.screenshot({ path: `${OUT}/admin-login.png`, timeout: 120000 });
  await page.locator("input").first().fill(process.env.ADMIN_USER);
  await page.locator('input[type="password"]').fill(process.env.ADMIN_PASS);
  await page.locator("form button.btn-gold").click();
  await sleep(3000);
  const text = await page.evaluate(() => document.body.innerText);
  log("\nadmin dashboard: emoji =", EMOJI.test(text), "| shows bookings table =", /Passenger|Seat/i.test(text));
  await page.screenshot({ path: `${OUT}/admin-dashboard.png`, fullPage: true, timeout: 120000 });
  await ctx.close();
}
await browser.close();
log("\npage errors:", errors.length ? errors : "none");
