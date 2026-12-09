import { chromium } from "playwright";
const browser = await chromium.launch();
const errors = [];
async function shots(w, h, dpr, prefix, steps) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("http://localhost:5173/lab", { waitUntil: "load", timeout: 60000 });
  await page.waitForSelector(".tile", { timeout: 60000 });
  for (const [name, fn] of steps) {
    await fn(page);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `.qa/lab/${prefix}-${name}.png` });
  }
  await page.close();
}
const click = (t) => (p) => p.getByRole("button", { name: t, exact: true }).first().click();
await shots(390, 844, 2, "phone", [["mid", async () => {}]]);
await shots(1440, 900, 1, "desk", [
  [
    "5p-regions",
    async (p) => {
      await click("5P")(p);
      await p.getByLabel("Natural regions").check();
      await click("Inspect")(p);
    },
  ],
  [
    "2p",
    async (p) => {
      await p.getByLabel("Natural regions").uncheck();
      await click("2P")(p);
    },
  ],
  [
    "3p-siege",
    async (p) => {
      await click("3P")(p);
      await click("CORE held")(p);
      await click("Attack")(p);
    },
  ],
  [
    "4p-opening-conquer",
    async (p) => {
      await click("4P")(p);
      await click("Opening")(p);
      await click("Conquer")(p);
    },
  ],
]);
if (errors.length) console.log("ERRORS:\n" + [...new Set(errors)].join("\n"));
await browser.close();
console.log("ok");
