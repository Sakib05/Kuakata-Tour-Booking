// Playwright end-to-end test: Ticket ID retrieval on the homepage, ticket download, booking + ~1 s issuing animation.
//   BASE=http://localhost:3100 REF=KT26-XXXXXX NAME="Ayesha Rahman" CODE=KUAKATA-XXXXXX SEAT=B2 node tests/e2e/v10-tickets.mjs
// REF/NAME: an existing booking.  CODE: an unused booking code (optional, enables the booking-flow part).  Needs `playwright` installed.
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = process.env.BASE ?? "http://localhost:3100";
const OUT = process.env.OUT ?? "/tmp/pw/shots";
fs.mkdirSync(OUT, { recursive: true });
const { CODE, SEAT = "B2", REF, NAME } = process.env;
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
  await page.getByRole("heading", { name: /retrieve your ticket/i }).waitFor({ timeout: 60000 });
  const body = (await page.locator("body").innerText()).toLowerCase();
  check(`${label}: homepage heading, Find Ticket button and placeholder`, (await page.getByRole("button", { name: "Find Ticket" }).count()) === 1 && (await page.getByPlaceholder("Enter your Ticket ID").count()) === 1);
  check(`${label}: no trip search (no select / date / from / to controls)`, (await page.locator("select, input[type=date]").count()) === 0 && !/departure location|destination|available trips/.test(body));
  check(`${label}: only one search input`, (await page.locator("main input:visible").count()) === 1);
  await page.screenshot({ path: `${OUT}/${label}-home.png` });
  const input = page.getByPlaceholder("Enter your Ticket ID");

  await page.getByRole("button", { name: "Find Ticket" }).click();
  check(`${label}: empty input is rejected`, await page.getByText("Enter your Ticket ID", { exact: true }).last().isVisible());
  await input.fill("12345");
  await page.getByRole("button", { name: "Find Ticket" }).click();
  check(`${label}: malformed ID is rejected`, await page.getByText(/not valid/i).first().isVisible());
  await input.fill("KT26-ZZZZZZ");
  await page.getByRole("button", { name: "Find Ticket" }).click();
  await page.getByText(/no ticket was found/i).waitFor();
  await page.screenshot({ path: `${OUT}/${label}-notfound.png` });
  check(`${label}: unknown ID shows a clear error`, true);

  if (REF) {
    await input.fill(REF.toLowerCase());
    await page.getByRole("button", { name: "Find Ticket" }).click();
    await page.getByRole("dialog").waitFor();
    const txt = await page.getByRole("dialog").innerText();
    check(`${label}: ticket shows the stored booking`, txt.includes(NAME) && txt.includes(REF) && /confirmed/i.test(txt) && /satkhira/i.test(txt) && /kuakata/i.test(txt));
    check(`${label}: full phone number is not shown`, !/01712345678/.test(txt));
    await sleep(1000);
    await page.screenshot({ path: `${OUT}/${label}-ticket.png` });
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /download ticket/i }).click()]);
    const file = `${OUT}/${label}-downloaded.png`;
    await dl.saveAs(file);
    check(`${label}: PNG download works`, fs.statSync(file).size > 20000, `(${fs.statSync(file).size} bytes, ${dl.suggestedFilename()})`);
    await page.keyboard.press("Escape");
  }
  check(`${label}: no page errors`, errs.length === 0, errs.join("|"));
  await ctx.close();
}

if (CODE) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  await page.goto(BASE + "/#/book");
  const seat = page.getByRole("button", { name: new RegExp(`^Seat ${SEAT},`) }).first();
  await seat.waitFor({ timeout: 60000 });
  await seat.click();
  await page.getByRole("button", { name: /book seat/i }).first().click();
  await page.getByRole("textbox", { name: "Passenger name" }).fill("Nusrat Jahan");
  await page.getByRole("radio", { name: /female/i }).click();
  await page.getByRole("textbox", { name: "Booking code" }).fill("KUAKATA-AAAAAA");
  let sawIssuing = false;
  const watcher = (async () => { for (let i = 0; i < 40; i++) { if (await page.getByText("Issuing your ticket").isVisible().catch(() => false)) sawIssuing = true; await sleep(50); } })();
  await page.getByRole("button", { name: /reserve seat/i }).click();
  await page.getByText(/booking code is not valid/i).first().waitFor();
  await watcher;
  check("booking: failed booking shows an error and NO loading animation / ticket", !sawIssuing && (await page.getByRole("dialog").count()) === 0);
  await page.getByRole("textbox", { name: "Booking code" }).fill(CODE);
  await page.getByRole("textbox", { name: /phone number/i }).fill("01898765432");
  let posts = 0;
  page.on("request", (r) => { if (r.url().endsWith("/api/bookings") && r.method() === "POST") posts++; });
  const respP = page.waitForResponse((r) => r.url().endsWith("/api/bookings") && r.request().method() === "POST");
  await page.getByRole("button", { name: /reserve seat/i }).dblclick();
  const resp = await respP;
  const tResp = Date.now();
  await page.getByText("Issuing your ticket").waitFor({ timeout: 5000 });
  const tAnim = Date.now();
  await page.screenshot({ path: `${OUT}/booking-issuing.png` });
  await page.getByRole("dialog", { name: /your ticket is ready/i }).waitFor({ timeout: 5000 });
  const tTicket = Date.now();
  check("booking: POST returned 201 and a double click sent one request only", resp.status() === 201 && posts === 1, `(posts=${posts})`);
  check("booking: animation lasted about 1 s, then the ticket appeared", tTicket - tAnim > 800 && tTicket - tAnim < 1500, `(animation ${tTicket - tAnim} ms; response to ticket ${tTicket - tResp} ms)`);
  const txt = await page.getByRole("dialog").innerText();
  check("booking: ticket shows the saved booking", txt.includes("Nusrat Jahan") && txt.includes(SEAT) && /KT26-[A-Z0-9]{6}/.test(txt));
  await sleep(900);
  await page.screenshot({ path: `${OUT}/booking-ticket.png` });
  await ctx.close();
}
await browser.close();
console.log(results.every(Boolean) ? "\nALL PASSED" : "\nSOME FAILED");
process.exit(results.every(Boolean) ? 0 : 1);
