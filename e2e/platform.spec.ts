import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { setup } from "./flows";

test("requests persistent storage and offers a dated backup when storage is best-effort", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperties(navigator.storage, {
      persisted: { value: async () => false },
      persist: { value: async () => { document.documentElement.dataset.persistenceRequested = "yes"; return false; } },
    });
  });
  await setup(page);
  await expect(page.locator("html")).toHaveAttribute("data-persistence-requested", "yes");
  await expect(page.getByText(/Прегледач може да уклони локалне податке/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Додај на почетни екран" })).toBeVisible();
  await expect(page.getByText("Још нема преузете резервне копије.")).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Направи копију сада" }).click();
  await downloaded;
  await expect(page.getByText(/Последња резервна копија: \d{2}\.\d{2}\.\d{4}\./)).toBeVisible();
});

test("serves a Serbian 404 for retired routes online and offline", async ({ context, page, request }) => {
  for (const path of ["/p/", "/admin/", "/t/tests/"]) expect((await request.get(path)).status()).toBe(404);
  expect((await page.goto("/p/"))?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Страница није пронађена" })).toBeVisible();
  await page.getByRole("link", { name: "На почетну" }).click();
  await expect(page.getByRole("heading", { name: "Подесите бележник" })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  expect((await page.goto("/admin/"))?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Страница није пронађена" })).toBeVisible();
});

test("renders a Serbian notice without JavaScript and ships a self-only content policy", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const page = await context.newPage();
    const response = await page.goto("/");
    expect(response?.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
    await expect(page.locator("noscript p")).toContainText("Укључите JavaScript у прегледачу");
    const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("'sha256-");
    expect(policy).not.toContain("unsafe-inline");
    expect(policy).not.toContain("unsafe-eval");
  } finally { await context.close(); }
});

test("reloads after a database upgrade and downloads the raw snapshot from the error screen", async ({ page }) => {
  await setup(page);
  const otherTab = await page.context().newPage();
  try {
    await otherTab.goto("/icon.svg");
    await otherTab.evaluate(() => new Promise<void>((resolve, reject) => {
      const upgrade = indexedDB.open("otvoreni-dnevnik", 30);
      upgrade.onerror = () => reject(upgrade.error);
      upgrade.onupgradeneeded = () => {
        const table = upgrade.transaction!.objectStore("snapshots");
        const read = table.get("local");
        read.onsuccess = () => table.put({ ...read.result, version: 3, recoveryMarker: "raw" });
      };
      upgrade.onsuccess = () => { upgrade.result.close(); resolve(); };
    }));
  } finally { await otherTab.close(); }
  await expect(page.getByRole("heading", { name: "Бележник се није учитао" })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Преузми резервну копију" }).click();
  expect(JSON.parse(await readFile(await (await download).path(), "utf8"))).toMatchObject({ version: 3, recoveryMarker: "raw" });
});

const unsupportedBrowsers = [
  ["Chrome 110", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/110.0.0.0 Safari/537.36"],
  ["Safari 16.3", "Mozilla/5.0 (Macintosh; Intel Mac OS X 13_2) AppleWebKit/605.1.15 Version/16.3 Safari/605.1.15"],
  ["Chrome on iOS 16.3", "Mozilla/5.0 (iPhone; CPU iPhone OS 16_3 like Mac OS X) AppleWebKit/605.1.15 CriOS/120.0.0.0 Mobile/15E148 Safari/604.1"],
];

for (const [name, userAgent] of unsupportedBrowsers) {
  test(`shows a Serbian notice before the app starts in ${name}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ userAgent, baseURL });
    try {
      const page = await context.newPage();
      await page.goto("/");
      await expect(page.getByRole("heading", { name: "Овај прегледач није подржан" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Подесите бележник" })).toBeHidden();
      expect(await page.locator("script[src]").count()).toBe(0);
      expect(await page.evaluate(async () => (await indexedDB.databases()).map((db) => db.name))).toEqual([]);
    } finally { await context.close(); }
  });
}
