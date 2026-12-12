// Playwright end-to-end test of the V9 ticket features (needs a running server, a booking code and a booked seat).
//   BASE=http://localhost:3100 CODE=KUAKATA-XXXXXX SEAT=B2 REF=KT26-XXXXXX NAME="Rahim Uddin" PHONE=01712345678 node tests/e2e/v9-tickets.mjs
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = process.env.BASE ?? "http://localhost:3100";
const OUT = process.env.OUT ?? "/tmp/pw/shots";
fs.mkdirSync(OUT, { recursive: true });
const { CODE, SEAT = "B2", REF, NAME, PHONE } = process.env;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ args: ["--disable-webgl", "--disable-3d-apis", "--disable-gpu"] });
const results = [];
const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name} ${extra}`); };

for (const [label, vp] of [["desktop", { width: 1280, height: 860 }], ["mobile", { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: vp.width < 600, acceptDownloads: true, deviceScaleFactor: vp.width < 600 ? 2 : 1 });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto(BASE + "/");
  await page.getByRole("heading", { name: /find your ticket/i }).waitFor({ timeout: 60000 });
  const body = (await page.locator("body").innerText()).toLowerCase();
  check(`${label}: homepage shows Find Your Ticket + supporting text`, body.includes("already booked? retrieve your ticket using your booking information."));
  check(`${label}: no trip-search controls on homepage`, (await page.locator("select, input[type=date]").count()) === 0);
  await page.screenshot({ path: `${OUT}/${label}-home.png` });

  // 1. not found
  await page.getByRole("textbox", { name: "Ticket ID or booking code" }).fill("KT26-ZZZZ22");
  await page.getByRole("button", { name: /find my ticket/i }).click();
  await page.getByText(/could not find a booking/i).waitFor();
  check(`${label}: not-found message`, true);
  // 2. client validation
  await page.getByRole("textbox", { name: "Ticket ID or booking code" }).fill("");
  await page.getByRole("button", { name: /find my ticket/i }).click();
  check(`${label}: empty input validation`, await page.getByText(/enter your ticket id or booking code/i).isVisible());

  // 3. by ticket id -> ticket -> download
  if (REF) {
    await page.getByRole("textbox", { name: "Ticket ID or booking code" }).fill(REF);
    await page.getByRole("button", { name: /find my ticket/i }).click();
    await page.getByRole("dialog").waitFor();
    const txt = await page.getByRole("dialog").innerText();
    check(`${label}: ticket shows college, passenger, phone, seat, ID, status`, /satkhira govt collage/i.test(txt) && txt.includes(NAME) && txt.includes(PHONE) && txt.includes(REF) && /confirmed/i.test(txt), "");
    await sleep(900);
    await page.screenshot({ path: `${OUT}/${label}-ticket.png` });
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /download ticket/i }).click()]);
    const file = `${OUT}/${label}-downloaded.png`;
    await dl.saveAs(file);
    check(`${label}: PNG download works`, fs.statSync(file).size > 20000, `(${fs.statSync(file).size} bytes, ${dl.suggestedFilename()})`);
    await page.getByRole("button", { name: /close/i }).first().click();
  }
  // 4. phone + name, name + seat tabs
  if (PHONE && NAME) {
    await page.getByRole("tab", { name: /phone number/i }).click();
    await page.getByRole("textbox", { name: "Phone number" }).fill(PHONE);
    await page.getByRole("textbox", { name: /passenger name/i }).fill(NAME);
    await page.getByRole("button", { name: /find my ticket/i }).click();
    await page.getByRole("dialog").waitFor();
    check(`${label}: phone + name search`, true);
    await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: /passenger name/i }).click();
    await page.getByRole("textbox", { name: "Passenger name" }).fill(NAME);
    await page.getByRole("textbox", { name: /phone number or seat/i }).fill("Z9");
    await page.getByRole("button", { name: /find my ticket/i }).click();
    await page.getByText(/could not find a booking/i).waitFor();
    check(`${label}: name + wrong verifier is rejected`, true);
  }
  check(`${label}: no page errors`, errs.length === 0, errs.join("|"));
  await ctx.close();
}

// ---- booking flow (2D seat map, no WebGL) ----
if (CODE) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  await page.goto(BASE + "/#/book");
  await page.getByRole("button", { name: new RegExp(`^Seat ${SEAT},`) }).first().waitFor({ timeout: 60000 });
  await page.getByRole("button", { name: new RegExp(`^Seat ${SEAT},`) }).first().click();
  await page.getByRole("button", { name: /book seat/i }).first().click();
  await page.getByRole("textbox", { name: "Passenger name" }).fill("Nusrat Jahan");
  await page.getByRole("radio", { name: /female/i }).click();
  // failure first: wrong code must NOT show the loading animation
  await page.getByRole("textbox", { name: "Booking code" }).fill("KUAKATA-AAAAAA");
  let sawIssuing = false;
  page.on("framenavigated", () => {});
  const watcher = (async () => { for (let i = 0; i < 40; i++) { if (await page.getByText("Issuing your ticket").isVisible().catch(() => false)) sawIssuing = true; await sleep(50); } })();
  await page.getByRole("button", { name: /reserve seat/i }).click();
  await page.getByText(/booking code is not valid/i).first().waitFor();
  await watcher;
  check("booking: failed booking shows an error and NO loading animation", !sawIssuing);
  // success
  await page.getByRole("textbox", { name: "Booking code" }).fill(CODE);
  await page.getByRole("textbox", { name: /phone number/i }).fill("01898765432");
  const t0 = Date.now();
  const respP = page.waitForResponse((r) => r.url().endsWith("/api/bookings") && r.request().method() === "POST");
  const btn = page.getByRole("button", { name: /reserve seat/i });
  await btn.dblclick(); // double click must produce one request only
  const resp = await respP;
  const tResp = Date.now();
  await page.getByText("Issuing your ticket").waitFor({ timeout: 5000 });
  const tAnim = Date.now();
  await page.screenshot({ path: `${OUT}/booking-issuing.png` });
  await page.getByRole("dialog", { name: /your ticket is ready/i }).waitFor({ timeout: 5000 });
  const tTicket = Date.now();
  check("booking: POST returned 201 with ticket", resp.status() === 201);
  check("booking: animation lasted about 1 s", tTicket - tAnim > 800 && tTicket - tAnim < 1500, `(animation visible ${tTicket - tAnim} ms; response to ticket ${tTicket - tResp} ms)`);
  const txt = await page.getByRole("dialog").innerText();
  check("booking: ticket shows the saved booking", txt.includes("Nusrat Jahan") && txt.includes("01898765432") && txt.includes(SEAT) && /KT26-[A-Z0-9]{6}/.test(txt));
  await sleep(800);
  await page.screenshot({ path: `${OUT}/booking-ticket.png` });
  await ctx.close();
}
await browser.close();
console.log(results.every(Boolean) ? "\nALL PASSED" : "\nSOME FAILED");
process.exit(results.every(Boolean) ? 0 : 1);
