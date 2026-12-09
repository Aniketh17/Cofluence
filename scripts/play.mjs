// Visual QA: drives N browser players through a real match against the local dev server and
// screenshots every phase. Usage: node scripts/play.mjs <outDir> [players=3] [base=http://localhost:5173]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const [outDir, nArg = "3", base = "http://localhost:5173"] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const N = Number(nArg);
const browser = await chromium.launch();
const errors = [];
const pages = [];
for (let i = 0; i < N; i++) {
  const mobile = i === 1;
  const ctx = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  await ctx.addInitScript(() => localStorage.setItem("confluence.onboarded.v1", "1"));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`[p${i}] ${e}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`[p${i}] ${m.text()}`));
  pages.push(page);
}
process.on("unhandledRejection", async (e) => {
  console.log("FAILED:", String(e).split("\n")[0]);
  for (let i = 0; i < pages.length; i++) await pages[i].screenshot({ path: `${outDir}/zz-fail-p${i}.png` }).catch(() => {});
  console.log(errors.join("\n"));
  process.exit(1);
});
const shot = async (i, name) => {
  await pages[i].screenshot({ path: `${outDir}/${name}.png` });
  console.log("shot", name);
};
const names = ["Ava", "Basil", "Cyra", "Dax", "Eko", "Faye", "Gus", "Hana"];

// host creates
const host = pages[0];
await host.goto(base + "/create");
await host.fill("#id-name", names[0]);
await host.getByRole("button", { name: /Create Room/ }).click();
await host.waitForURL(/\/r\/[A-Z0-9]{6}/);
const url = host.url();
await host.waitForSelector(".lobby");
for (let i = 1; i < N; i++) {
  const p = pages[i];
  await p.goto(url);
  await p.fill("#id-name", names[i]);
  await p.getByRole("button", { name: /Join Room/ }).click();
  await p.waitForSelector(".lobby");
  await p.getByRole("button", { name: /I'm Ready/ }).click();
}
await host.waitForTimeout(800);
await shot(0, "01-lobby-host");
await shot(1, "01-lobby-mobile");
await host.getByRole("button", { name: /Start Match/ }).click();

// objectives
for (const p of pages) await p.waitForSelector(".objective-card");
await host.waitForTimeout(900);
await shot(0, "02-objectives");
await shot(1, "02-objectives-mobile");
for (const p of pages) await p.locator(".objective-card").first().click();
await host.waitForSelector(".mission", { timeout: 10000 });
await host.waitForTimeout(700);
await shot(0, "03-briefing");
for (const p of pages)
  await p
    .locator(".mission .btn")
    .last()
    .click()
    .catch(() => {});
await host.waitForTimeout(500);
await shot(0, "04-board");
await shot(1, "04-board-mobile");

const rounds = Number(process.env.ROUNDS ?? 2);
for (let r = 1; r <= rounds; r++) {
  await host.waitForSelector(".event-card-big", { timeout: 40000 });
  await host.waitForTimeout(900);
  if (r === 1) await shot(0, "05-event");
  await host.waitForSelector(".diplomacy", { timeout: 15000 });
  await host.waitForTimeout(1600);
  // host offers a pact to player 1
  if (r === 1) {
    await host.locator(".partner").first().click();
    await host.locator(".game-board .hit").nth(4).dispatchEvent("click");
    await host.waitForTimeout(300);
    await shot(0, "06-negotiation");
    await host
      .getByRole("button", { name: /Send PACT offer/ })
      .first()
      .click()
      .catch(() => {});
    await pages[1].waitForTimeout(900);
    await shot(1, "06-negotiation-mobile");
  }
  await host.waitForSelector(".action-grid", { timeout: 30000 });
  await host.waitForTimeout(1500);
  for (let i = 0; i < N; i++) {
    const p = pages[i];
    const cards = p.locator(".action-card:not(:disabled)");
    const k = await cards.count();
    if (!k) continue;
    await cards.nth(i % k).click();
    const hl = p.locator(".game-board .hit.hl, .game-board [data-hl='1']");
    if ((await hl.count()) > 0) await hl.first().click();
    else {
      // fall back: click every node until a draft completes
      const nodes = p.locator(".game-board .hit");
      for (let n = 0; n < (await nodes.count()); n++) {
        await nodes
          .nth(n)
          .dispatchEvent("click")
          .catch(() => {});
        if (
          await p
            .getByRole("button", { name: /Lock in/i })
            .isEnabled()
            .catch(() => false)
        )
          break;
      }
    }
    if (i === 0 && r === 1) await shot(0, "07-action-draft");
    if (i === 1 && r === 1) await shot(1, "07-action-draft-mobile");
    await p
      .getByRole("button", { name: /Lock in/i })
      .click()
      .catch(() => {});
  }
  await host.waitForSelector(".feed", { timeout: 30000 });
  await host.waitForTimeout(2600);
  if (r === 1) await shot(0, "08-reveal");
  await host.waitForSelector(".scoring", { timeout: 30000 });
  await host.waitForTimeout(1200);
  if (r === 1) await shot(0, "09-scoring");
  if (r === 1) await shot(1, "09-scoring-mobile");
}
if (process.env.LEAVE) {
  // everyone but host leaves → match ends with "players"
  for (let i = 1; i < N; i++) {
    await pages[i].locator("button[aria-label='Leave match']").click();
    await pages[i]
      .getByRole("button", { name: /Leave match/ })
      .last()
      .click();
  }
  await host.waitForSelector(".results", { timeout: 20000 });
  await host.waitForTimeout(2500);
  await shot(0, "10-results");
}
console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no page errors");
await browser.close();
