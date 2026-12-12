import { chromium } from "playwright";
const BASE = "http://localhost:3000";
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bad = [];
async function run(name, vp) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: vp.width < 600 });
  const page = await ctx.newPage();
  page.on("response", (r) => { if (r.status() >= 400) bad.push(r.status() + " " + r.url()); });
  await page.goto(BASE + "/");
  await page.waitForSelector("form[aria-label='Search for tickets'] select:not([disabled])", { timeout: 60000 });
  await sleep(2500);
  await page.screenshot({ path: `/tmp/pw/shots/${name}-home.png` });
  const txt = (await page.locator("body").innerText()).toLowerCase();
  console.log(name, "has 'explore & book':", txt.includes("explore"), " has 'book your seat':", txt.includes("book your seat"), " has 'book a seat':", txt.includes("book a seat"));
  const links = await page.locator("a[href^='#/book']").count();
  console.log(name, "links to /book on home before search:", links);
  const sel = page.locator("form[aria-label='Search for tickets'] select");
  const date = page.locator("form[aria-label='Search for tickets'] input[type=date]");
  const btn = page.getByRole("button", { name: /search tickets/i });
  // 1 invalid: no departure
  await sel.nth(0).selectOption("");
  await btn.click(); await sleep(300);
  console.log(name, "invalid ->", (await page.locator("[role=alert]").allInnerTexts()).join(" | "));
  await page.screenshot({ path: `/tmp/pw/shots/${name}-invalid.png` });
  // 2 same stop
  await sel.nth(0).selectOption("khulna"); await sel.nth(1).selectOption("khulna");
  await btn.click(); await sleep(300);
  console.log(name, "same ->", (await page.locator("[role=alert]").allInnerTexts()).join(" | "));
  // 3 empty date
  await sel.nth(1).selectOption("barishal"); await date.fill(""); await btn.click(); await sleep(300);
  console.log(name, "no date ->", (await page.locator("[role=alert]").allInnerTexts()).join(" | "));
  // 4 wrong date (scheduled is 2030-06-15)
  await date.fill("2030-01-01"); await btn.click(); await sleep(1200);
  console.log(name, "other date ->", (await page.locator("[aria-live=polite]").innerText()).replace(/\n/g, " / "));
  await page.screenshot({ path: `/tmp/pw/shots/${name}-nodate.png` });
  // 5 valid
  await date.fill("2030-06-15"); await btn.click(); await sleep(1200);
  console.log(name, "valid ->", (await page.locator("[aria-live=polite]").innerText()).replace(/\n/g, " / "));
  await page.screenshot({ path: `/tmp/pw/shots/${name}-results.png` });
  // 6 wrong direction
  await sel.nth(0).selectOption("barishal"); await sel.nth(1).selectOption("khulna"); await btn.click(); await sleep(1200);
  console.log(name, "direction ->", (await page.locator("[aria-live=polite]").innerText()).replace(/\n/g, " / "));
  // 7 continue to booking
  await sel.nth(0).selectOption("khulna"); await sel.nth(1).selectOption("barishal"); await btn.click(); await sleep(1200);
  await page.getByRole("link", { name: /select seats/i }).click();
  await sleep(3000);
  console.log(name, "after continue hash:", await page.evaluate(() => location.hash));
  await page.screenshot({ path: `/tmp/pw/shots/${name}-book.png` });
  await ctx.close();
}
await run("desktop", { width: 1280, height: 800 });
await run("mobile", { width: 390, height: 844 });
console.log("bad responses:", [...new Set(bad)]);
await browser.close();
