/**
 * V9 browser test: ticket retrieval on the home page, ticket downloads, booking confirmation animation.
 *   PW_DIR=/path/with/playwright BASE=http://localhost:3100 TICKET=KT26-XXXXXX CODES=KUAKATA-AAAAAA,KUAKATA-BBBBBB node tests/e2e/v9-ticket-flow.mjs
 * TICKET must be an existing booking; CODES are two unused booking codes (one for the success run, one spare).
 */
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire((process.env.PW_DIR ?? process.cwd()) + "/");
const { chromium } = require("playwright");
const BASE = process.env.BASE ?? "http://localhost:3000";
const TICKET = process.env.TICKET;
const CODES = (process.env.CODES ?? "").split(",").filter(Boolean);
const OUT = process.env.OUT ?? "/tmp/pw/out";
fs.mkdirSync(OUT, { recursive: true });
const ok = [];
const fail = [];
const check = (name, cond, extra = "") => (cond ? ok : fail).push(name + (extra ? ` (${extra})` : ""));

// NOGL=1 disables WebGL: the 2D seat map is used and the main thread is free, which gives accurate animation timing.
// Without it the software-rendered 3D scene (swiftshader) can make every timer / network callback very slow.
const NOGL = process.env.NOGL === "1";
const browser = await chromium.launch({ args: NOGL ? ["--disable-3d-apis", "--disable-gpu"] : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

async function home(name, vp) {
  const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true, hasTouch: vp.width < 600 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE + "/");
  const input = page.getByPlaceholder("Ticket ID");
  await input.waitFor({ timeout: 60000 });
  const txt = (await page.locator("body").innerText()).toLowerCase();
  check(`${name}: no banner heading / marketing copy`, (await page.locator("h1, h2").count()) === 0 && !txt.includes("retrieve your ticket"));
  check(`${name}: Booking button`, await page.getByRole("link", { name: "Booking" }).isVisible());
  check(`${name}: search icon button`, await page.getByRole("button", { name: "Search ticket" }).isVisible());
  check(`${name}: no trip search controls`, (await page.locator("select, input[type=date]").count()) === 0 && !/search tickets|available trips|travel date\b.*select/.test(txt));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/${name}-home.png`, timeout: 120000 });

  // empty + malformed + unknown
  await page.getByRole("button", { name: "Search ticket" }).click();
  check(`${name}: empty input message`, await page.getByRole("alert").filter({ hasText: /enter your ticket id/i }).isVisible());
  await input.fill("12345");
  await page.getByRole("button", { name: "Search ticket" }).click();
  check(`${name}: malformed id message`, await page.getByRole("alert").filter({ hasText: /valid ticket id/i }).isVisible());
  await input.fill("KT26-ZZZZZZ");
  await page.getByRole("button", { name: "Search ticket" }).click();
  await page.getByRole("alert").filter({ hasText: /could not find a ticket/i }).waitFor({ timeout: 10000 });
  check(`${name}: unknown id message`, true);
  await page.screenshot({ path: `${OUT}/${name}-home-error.png`, timeout: 120000 });

  // real ticket (typed in lower case without prefix to exercise normalisation)
  await input.fill(TICKET.slice(5).toLowerCase());
  await page.getByRole("button", { name: "Search ticket" }).click();
  const card = page.locator(".ticket-card");
  await card.waitFor({ timeout: 10000 });
  const t = await card.innerText();
  check(`${name}: ticket shows id`, t.includes(TICKET));
  check(`${name}: ticket shows from/to`, t.includes("Satkhira") && t.includes("Kuakata"));
  check(`${name}: ticket shows passenger+seat+status`, /confirmed/i.test(t) && /passenger/i.test(t));
  check(`${name}: ticket shows Mobile + Gender, no Seat position / Luxury Coach`, /mobile/i.test(t) && /gender/i.test(t) && !/seat position/i.test(t) && !/luxury coach/i.test(t));
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/${name}-ticket.png`, timeout: 120000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(`${name}: no horizontal overflow`, !overflow);

  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /download ticket \(pdf\)/i }).click()]);
  const pdfPath = `${OUT}/${name}-${pdf.suggestedFilename()}`;
  await pdf.saveAs(pdfPath);
  const head = fs.readFileSync(pdfPath).subarray(0, 8).toString();
  check(`${name}: PDF downloaded`, head.startsWith("%PDF-1.4") && fs.statSync(pdfPath).size > 20000, `${fs.statSync(pdfPath).size} bytes`);
  const [png] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /download image/i }).click()]);
  const pngPath = `${OUT}/${name}-${png.suggestedFilename()}`;
  await png.saveAs(pngPath);
  const sig = fs.readFileSync(pngPath).subarray(1, 4).toString();
  check(`${name}: PNG downloaded`, sig === "PNG", `${fs.statSync(pngPath).size} bytes`);
  check(`${name}: no page errors`, errors.length === 0, errors.join("; "));
  await ctx.close();
}

async function booking(vp) {
  const ctx = await browser.newContext({ viewport: vp });
  const page = await ctx.newPage();
  await page.goto(BASE + "/#/book");
  if (!NOGL) {
    await page.getByRole("button", { name: "Seat map" }).waitFor({ timeout: 90000 });
    await page.getByRole("button", { name: "Seat map" }).click();
  }
  const seatBtn = page.getByRole("button", { name: /^Seat C2, available/ });
  await seatBtn.waitFor({ timeout: 20000 });
  await seatBtn.click();
  if (NOGL) await page.getByRole("button", { name: /Book seat/ }).click();
  else {
    await page.getByRole("button", { name: /Preview/ }).click();
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: /^Book$/ }).click();
  }
  await page.locator("#bn").fill("Playwright Passenger");
  await page.getByRole("radio", { name: "Male", exact: true }).click();

  // unsuccessful attempt: invalid code -> error, no animation, no ticket
  await page.locator("#bc").fill("KUAKATA-ZZZZZZ");
  await page.locator("form button.btn-gold").click();
  await page.getByText(/not valid/i).first().waitFor({ timeout: 10000 });
  check("booking: invalid code shows error", true);
  check("booking: no animation on failure", (await page.locator(".confirm-ring").count()) === 0);
  check("booking: still on booking page", page.url().includes("#/book"));

  // successful attempt with a double click
  await page.locator("#bc").fill(CODES[0]);
  let posts = 0;
  page.on("request", (r) => r.method() === "POST" && r.url().endsWith("/api/bookings") && posts++);
  const responded = page.waitForResponse((r) => r.url().endsWith("/api/bookings") && r.request().method() === "POST");
  const btn = page.locator("form button.btn-gold");
  await btn.dblclick().catch(() => {});
  await btn.click({ timeout: 300 }).catch(() => {});
  const resp = await responded;
  const tResp = Date.now();
  check("booking: API returned 201", resp.status() === 201, String(resp.status()));
  await page.locator(".confirm-ring").waitFor({ timeout: 3000 });
  check("booking: animation shown after confirmation", true);
  check("booking: ticket not shown during animation", (await page.locator(".ticket-card").count()) === 0);
  // poll with interval timers (the software-rendered WebGL scene can starve requestAnimationFrame in CI)
  let seen = null;
  for (let i = 0; i < 400 && !seen; i++) {
    const st = await page.evaluate(() => ({ card: !!document.querySelector(".ticket-card"), ring: !!document.querySelector(".confirm-ring"), hash: location.hash })).catch(() => null);
    if (st?.card) seen = st;
    else await page.waitForTimeout(100);
  }
  if (!seen) throw new Error("ticket card never appeared");
  const dt = Date.now() - tResp;
  check("booking: ticket appears after the ~1 s animation", dt >= 900 && (NOGL ? dt < 2500 : true), `${dt} ms`);
  check("booking: only one booking request", posts === 1, `posts=${posts}`);
  check("booking: navigated to ticket page", page.url().includes("#/ticket/KT26-"), page.url());
  const t = await page.locator(".ticket-card").innerText();
  check("booking: ticket has passenger and seat", t.includes("Playwright Passenger") && t.includes("C2"));
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/booking-ticket-${vp.width}.png`, fullPage: true, timeout: 120000 });
  await ctx.close();
}

if (!TICKET) throw new Error("TICKET env var required");
await home("desktop", { width: 1366, height: 800 });
await home("mobile", { width: 390, height: 844 });
if (CODES[0]) await booking({ width: 1280, height: 800 });
await browser.close();
console.log("PASS", ok.length);
ok.forEach((x) => console.log("  ok  ", x));
console.log("FAIL", fail.length);
fail.forEach((x) => console.log("  FAIL", x));
process.exit(fail.length ? 1 : 0);
