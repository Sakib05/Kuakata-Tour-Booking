/**
 * End-to-end test of Ticket Management -> Advanced Ticket Printing (Playwright).
 *   PW_DIR=/path/with/playwright-core+jsqr+jpeg-js BASE=http://localhost:3000 ADMIN_USER=.. ADMIN_PASS=.. node tests/e2e/print-studio.mjs
 * Needs a database with confirmed bookings (the brief's example: 45). Read-only apart from logging in.
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import assert from "node:assert/strict";

const req = createRequire((process.env.PW_DIR ?? process.cwd()) + "/");
const { chromium } = req("playwright-core");
const jsQR = req("jsqr");
const jpeg = req("jpeg-js");
const BASE = process.env.BASE ?? "http://localhost:3000";
const USER = process.env.ADMIN_USER ?? "testadmin";
const PASS = process.env.ADMIN_PASS ?? "test-password-12345";
const OUT = process.env.OUT ?? "/tmp/print-e2e";
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => {
  window.__prints = 0;
  window.print = () => void window.__prints++;
});
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

let n = 0;
const ok = (m) => console.log(`  ok  ${++n}. ${m}`);

/* ---------- login + open studio ---------- */
await page.goto(`${BASE}/#/admin`);
await page.fill("#un", USER);
await page.fill("#pw", PASS);
await page.click("text=Sign in");
await page.click("text=Ticket Management · Advanced Printing");
await page.waitForSelector("text=Advanced Ticket Printing");
await page.waitForSelector("[role=listitem]");
const rows = await page.locator("[role=listitem]").count();
const validText = await page.locator("text=selected of").first().innerText();
console.log("   list:", rows, "rows;", validText.replace(/\s+/g, " "));
const VALID = Number(/of (\d+) valid/.exec(validText)[1]);
assert.equal(Number(/(\d+) selected/.exec(validText)[1]), VALID, "default selection = every confirmed ticket");
const cancelledBox = page.locator("[role=listitem]", { hasText: "Cancelled Person" }).locator("input[type=checkbox]");
assert.ok(await cancelledBox.isDisabled(), "cancelled ticket cannot be selected");
ok(`ticket list shows ${rows} bookings; ${VALID} valid selected by default; cancelled row disabled`);
await page.screenshot({ path: `${OUT}/01-settings-desktop.png`, fullPage: true });

const chipText = (label) => page.locator(".chip", { hasText: label });
const selectedCountText = async () => (await page.locator("text=selected of").first().innerText()).replace(/\s+/g, " ");

async function previewWith(perPageLabel, opts = {}) {
  await chipText(perPageLabel).first().click();
  if (opts.design) await page.locator("button", { hasText: opts.design }).first().click();
  await page.click("button:has-text('Preview Tickets')");
  await page.waitForSelector("text=Live print preview");
}
const stat = async (label) => (await page.locator(`p:text-is("${label}")`).first().locator("xpath=preceding-sibling::p").innerText()).trim();

/* ---------- Test A: 45 tickets, 6 per page -> 8 pages, last page 3 ---------- */
await previewWith("6 tickets per page");
assert.equal(await stat("Tickets"), String(VALID));
assert.equal(await stat("Total pages"), "8");
assert.equal(await stat("Last page"), "3 tickets");
await page.waitForSelector("text=Page 1 of 8");
ok("Test A: 45 tickets, 6/page -> 8 pages, last page 3 tickets");
await page.waitForFunction(() => document.querySelectorAll("img[alt]").length >= 6 && [...document.querySelectorAll("img[alt]")].every((i) => i.complete && i.naturalWidth > 0));
await page.screenshot({ path: `${OUT}/02-preview-6up.png`, fullPage: false });
await page.click("button[role=tab]:has-text('8')");
await page.waitForSelector("text=3 tickets on this page");
await page.waitForFunction(() => document.querySelectorAll("img[alt]").length === 3 && [...document.querySelectorAll("img[alt]")].every((i) => i.complete && i.naturalWidth > 0));
ok("last page shows exactly 3 real ticket images (no empty slots)");
await page.screenshot({ path: `${OUT}/03-preview-last-page.png` });
// zoom controls
const z0 = await page.locator("text=/\\d+%/").first().innerText();
await page.click("button[aria-label='Zoom in']");
const z1 = await page.locator("text=/\\d+%/").first().innerText();
assert.notEqual(z0, z1);
await page.click("button:has-text('Fit to Screen')");
ok(`zoom in/out/fit works (${z0} -> ${z1} -> fit)`);

/* ---------- Test G: PDF download, QR + ticket IDs ---------- */
function parsePdf(buf) {
  const s = buf.toString("latin1");
  const pages = (s.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
  const imgs = [];
  const re = /\/Subtype \/Image \/Width (\d+) \/Height (\d+)[^>]*\/Length (\d+) >>\nstream\n/g;
  let m;
  while ((m = re.exec(s))) {
    const start = m.index + m[0].length;
    imgs.push({ w: +m[1], h: +m[2], data: buf.subarray(start, start + +m[3]) });
  }
  return { pages, imgs, media: [...s.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((x) => [+x[1], +x[2]]), s };
}
function decodeQrs(imgs) {
  const out = [];
  for (const im of imgs) {
    const raw = jpeg.decode(im.data, { useTArray: true });
    // the QR sits on the stub; scan the whole ticket, scaled up if needed
    const q = jsQR(new Uint8ClampedArray(raw.data), raw.width, raw.height, { inversionAttempts: "dontInvert" });
    out.push(q?.data ?? null);
  }
  return out;
}
async function downloadPdf(name) {
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.click("button:has-text('Download PDF')")]);
  const p = `${OUT}/${name}.pdf`;
  await dl.saveAs(p);
  return fs.readFileSync(p);
}
let pdf = parsePdf(await downloadPdf("45-tickets-6up"));
assert.equal(pdf.pages, 8);
assert.equal(pdf.imgs.length, VALID);
assert.deepEqual(pdf.media[0].map(Math.round), [595, 842], "A4 portrait");
const qrs = decodeQrs(pdf.imgs);
const bad = qrs.filter((x) => !x || !/\/#\/ticket\/KT26-[A-HJ-NP-Z2-9]{6}$/.test(x));
assert.equal(bad.length, 0, `${bad.length} QR codes could not be decoded`);
const dbRefs = JSON.parse(fs.readFileSync("/tmp/refs.json", "utf8"));
assert.deepEqual(new Set(qrs.map((x) => x.split("/").pop())), new Set(dbRefs), "QR codes in the PDF = the real Ticket IDs");
ok(`Test G: PDF has 8 A4 pages, ${pdf.imgs.length} ticket images, all ${qrs.length} QR codes decode to the real Ticket IDs`);
fs.writeFileSync(`${OUT}/ticket-sample-compact.jpg`, pdf.imgs[0].data);
fs.writeFileSync(`${OUT}/ticket-sample-compact-bangla.jpg`, pdf.imgs[30].data);
await page.waitForSelector("text=PDF created");

/* ---------- print path: print root has the same 8 pages ---------- */
await page.click("button:has-text('Print Now')");
await page.waitForFunction(() => window.__prints === 1, null, { timeout: 120000 });
const printInfo = await page.evaluate(() => {
  const root = document.querySelector(".bulk-print-root");
  return {
    pages: root.querySelectorAll(".bulk-print-page").length,
    imgs: root.querySelectorAll("img").length,
    atPage: document.getElementById("kt-bulk-page-style")?.textContent,
    bodyClass: document.body.classList.contains("kt-bulk-printing"),
  };
});
assert.equal(printInfo.pages, 8);
assert.equal(printInfo.imgs, VALID);
assert.match(printInfo.atPage, /size: 210mm 297mm; margin: 0/);
const printed = parsePdf(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
assert.equal(printed.pages, 8, "browser print layout has 8 pages (no blank trailing page)");
assert.deepEqual(printed.media[0].map(Math.round), [595, 842]);
ok("print view: 8 pages, 45 images, @page A4 margin 0; Chromium print engine produced exactly 8 pages");
await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
await page.waitForFunction(() => !document.querySelector(".bulk-print-root") && !document.getElementById("kt-bulk-page-style"));
ok("print view and @page rule removed after printing");

/* ---------- Test B: 8 per page ---------- */
await page.selectOption("select[aria-label='Tickets per page']", "8");
await page.waitForSelector("text=/Page \\d of 6/");
assert.equal(await stat("Last page"), "5 tickets");
ok("Test B: 45 tickets, 8/page -> 6 pages, last page 5");

/* ---------- luxury design + landscape + Letter ---------- */
await page.selectOption("select[aria-label='Ticket design']", "luxury");
await page.selectOption("select[aria-label='Tickets per page']", "2");
await page.selectOption("select[aria-label='Orientation']", "landscape");
await page.selectOption("select[aria-label='Paper size']", "LETTER");
await page.waitForSelector("text=/Page \\d+ of 23/");
await page.waitForFunction(() => document.querySelectorAll("img[alt]").length === 2 && [...document.querySelectorAll("img[alt]")].every((i) => i.complete && i.naturalWidth > 0));
await page.screenshot({ path: `${OUT}/04-preview-luxury-letter-landscape.png` });
pdf = parsePdf(await downloadPdf("45-luxury-2up-letter-landscape"));
assert.equal(pdf.pages, 23);
assert.equal(pdf.imgs.length, VALID);
assert.deepEqual(pdf.media[0].map(Math.round), [792, 612]);
fs.writeFileSync(`${OUT}/ticket-sample-luxury.jpg`, pdf.imgs[0].data);
const qrL = decodeQrs(pdf.imgs).filter(Boolean).length;
assert.equal(qrL, VALID, "luxury QR codes decode");
ok(`luxury / Letter landscape / 2 per page -> 23 pages, ${qrL} QR codes decode`);
await page.click("button:has-text('Back to Settings')");

/* ---------- Test C / D: 10 selected, 4 per page; 1 selected 1 per page ---------- */
await page.click("button:has-text('Deselect All')");
const boxes = page.locator("[role=listitem] input[type=checkbox]:not([disabled])");
for (let i = 0; i < 10; i++) await boxes.nth(i).check();
assert.match(await selectedCountText(), /^10 selected/);
await previewWith("4 tickets per page");
assert.equal(await stat("Total pages"), "3");
assert.equal(await stat("Last page"), "2 tickets");
ok("Test C: 10 tickets, 4/page -> 3 pages, last page 2");
await page.click("button:has-text('Back to Settings')");
await page.click("button:has-text('Deselect All')");
await boxes.nth(5).check();
await previewWith("1 ticket per page");
assert.equal(await stat("Total pages"), "1");
ok("Test D: 1 ticket, 1/page -> 1 page");
await page.click("button:has-text('Back to Settings')");

/* ---------- Test E: 12 specific tickets ---------- */
await page.click("button:has-text('Deselect All')");
const pick = [0, 3, 4, 9, 12, 15, 20, 23, 27, 31, 38, 44];
for (const i of pick) await boxes.nth(i).check();
const wanted = await Promise.all(pick.map(async (i) => (await boxes.nth(i).locator("xpath=ancestor::label").locator("span.font-mono").innerText()).trim()));
await previewWith("6 tickets per page", { design: "Compact Print Design" });
assert.equal(await stat("Tickets"), "12");
pdf = parsePdf(await downloadPdf("12-selected"));
assert.equal(pdf.imgs.length, 12);
assert.equal(pdf.pages, 2);
const got = decodeQrs(pdf.imgs).map((x) => x?.split("/").pop());
assert.deepEqual(new Set(got), new Set(wanted));
ok("Test E: PDF contains exactly the 12 chosen tickets (QR codes match the chosen Ticket IDs)");
await page.click("button:has-text('Back to Settings')");

/* ---------- Test F: filter teachers, select only teachers ---------- */
await page.click("button:has-text('Deselect All')");
await page.selectOption("select[aria-label='Filter by category']", "TEACHER");
await page.click("button:has-text('Select All')");
assert.match(await selectedCountText(), /^3 selected/);
await previewWith("6 tickets per page");
await page.click("summary:has-text('Page 1 of 1')");
const listText = await page.locator("ol li").allInnerTexts();
assert.equal(listText.length, 3);
assert.ok(listText.every((t) => t.includes("Teacher")), "only teachers: " + listText.join(" | "));
ok("Test F: only the 3 teachers are in the document; no Female/Male Student tickets");
await page.click("button:has-text('Back to Settings')");

/* ---------- search + status filters ---------- */
await page.selectOption("select[aria-label='Filter by category']", "all");
await page.fill("input[aria-label='Search tickets']", "A1");
assert.ok((await page.locator("[role=listitem]").count()) >= 1);
await page.fill("input[aria-label='Search tickets']", "");
await page.selectOption("select[aria-label='Filter by booking status']", "CANCELLED");
assert.equal(await page.locator("[role=listitem]").count(), 1);
await page.selectOption("select[aria-label='Filter by booking status']", "all");
ok("search by name/ID/seat and status filter work");

/* ---------- no selection ---------- */
await page.click("button:has-text('Deselect All')");
assert.ok(await page.locator("button:has-text('Preview Tickets')").isDisabled());
await page.waitForSelector("text=No tickets selected");
ok("no tickets selected -> clear message, Preview disabled");

/* ---------- intent flow: print/download only after previewing ---------- */
await page.click("button:has-text('Select All')");
await page.click("button:has-text('Download All Tickets (PDF)')");
await page.waitForSelector("text=Nothing is generated or printed until you do");
ok("'Download All Tickets (PDF)' opens the preview first and asks for confirmation");
await page.click("button:has-text('Back to Settings')");

/* ---------- mobile ---------- */
const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, acceptDownloads: true });
const mp = await mctx.newPage();
await mp.goto(`${BASE}/#/admin`);
await mp.fill("#un", USER);
await mp.fill("#pw", PASS);
await mp.click("text=Sign in");
await mp.click("text=Ticket Management · Advanced Printing");
await mp.waitForSelector("[role=listitem]");
await mp.screenshot({ path: `${OUT}/05-mobile-settings.png`, fullPage: true });
const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
assert.ok(overflow <= 1, `no horizontal page overflow on mobile (${overflow}px)`);
await mp.click("button:has-text('Preview Tickets')");
await mp.waitForSelector("text=Live print preview");
await mp.waitForFunction(() => document.querySelectorAll("img[alt]").length > 0 && [...document.querySelectorAll("img[alt]")].every((i) => i.complete && i.naturalWidth > 0));
await mp.screenshot({ path: `${OUT}/06-mobile-preview.png`, fullPage: false });
const [mdl] = await Promise.all([mp.waitForEvent("download", { timeout: 120000 }), mp.click("button:has-text('Download PDF')")]);
await mdl.saveAs(`${OUT}/mobile.pdf`);
assert.equal(parsePdf(fs.readFileSync(`${OUT}/mobile.pdf`)).pages, 8);
ok("mobile (390px): no overflow, preview renders, PDF download works");

assert.deepEqual(errors.filter((e) => !/favicon|WebGL|GPU|three|status of 401/i.test(e)), [], "no console/page errors");
ok("no unexpected console errors");
await browser.close();
console.log(`\nALL ${n} E2E CHECKS PASSED  (screenshots + PDFs in ${OUT})`);
