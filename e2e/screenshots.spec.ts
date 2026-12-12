import { expect, test, type Page } from "@playwright/test";
import { finishSetup, grade, tile } from "./flows";

async function capture(page: Page, screen: string, width: number) {
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  if (process.env.CAPTURE_SCREENS === "1") {
    await expect(page.locator(".toast")).toBeHidden({ timeout: 8000 });
    await page.screenshot({ path: `test-results/screens/${screen}-${width}.png`, fullPage: true, animations: "disabled" });
  }
}

test("renders the complete screen inventory without viewport overflow", async ({ page, viewport }) => {
  test.setTimeout(60_000);
  const width = viewport!.width;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.clock.setFixedTime(new Date("2026-12-14T09:00:00+01:00"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Подесите бележник" })).toBeVisible();
  await capture(page, "S01", width);
  await finishSetup(page, () => capture(page, "setup-roster", width));
  await capture(page, "S02", width);

  const lessonLink = tile(page).getByRole("link", { name: "Додај час" });
  await lessonLink.click();
  const topic = page.getByLabel("Наставна јединица");
  await topic.fill("Разломци на бројевној правој");
  await page.getByRole("checkbox", { name: "Ива Антић" }).click();
  await page.getByRole("checkbox", { name: "Мина Костић" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Одсутно: 2 од 6" })).toBeVisible();
  await capture(page, "S03", width);
  await page.getByLabel("Редни број часа", { exact: true }).fill("12");
  await page.getByRole("checkbox", { name: "Блок час" }).check();
  await page.getByRole("button", { name: "Сачувај час" }).click();
  await expect(page.getByText(/Блок час не може да почне/)).toBeVisible();
  await capture(page, "lesson-block-error", width);
  await page.getByLabel("Редни број часа", { exact: true }).fill("1");
  await page.getByRole("checkbox", { name: "Блок час" }).uncheck();
  await page.getByRole("button", { name: "Сачувај час" }).click();
  await expect(page.getByRole("heading", { name: "Разломци на бројевној правој" })).toBeVisible();
  await capture(page, "S04", width);

  await grade(page);
  await page.getByRole("button", { name: /Оцена 4/ }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Исправи оцену" }).click();
  await page.getByRole("radio", { name: "5" }).click();
  await capture(page, "S07-correction", width);
  await page.getByRole("button", { name: "Сачувај оцену" }).click();
  await expect(page.getByText("4,50", { exact: true })).toBeVisible();
  await capture(page, "S06", width);
  await page.getByRole("button", { name: "Додај оцену" }).click();
  await page.getByRole("radio", { name: "4" }).click();
  await page.getByRole("radio", { name: "Писмено" }).click();
  await capture(page, "S07", width);
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: "Назад на именик" }).click();
  await expect(page.getByText("4,50", { exact: true })).toBeVisible();
  await capture(page, "S05", width);
  await page.getByRole("button", { name: "Групни унос оцена" }).click();
  await page.getByLabel("Оцена за Лука Јовић").fill("3");
  await capture(page, "bulk", width);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Извоз", exact: true }).click();
  await expect(page.getByRole("button", { name: "Штампај / PDF" })).toBeVisible();
  await capture(page, "export", width);

  await page.getByRole("link", { name: "Подешавања" }).click();
  await page.getByLabel("Тема").selectOption("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByLabel("Нова ознака одељења")).toBeVisible();
  await capture(page, "settings", width);
  await page.getByRole("button", { name: "Обриши све локалне податке" }).click();
  await expect(page.getByLabel("Укуцајте ОБРИШИ")).toBeFocused();
  await capture(page, "clear-confirm", width);
  await page.getByLabel("Укуцајте ОБРИШИ").fill("ОБРИШИ");
  await page.getByRole("button", { name: "Обриши податке" }).click();
  await expect(page.getByText(/Копија за враћање од/)).toBeVisible();
  await capture(page, "restore-copy", width);
  await page.getByRole("button", { name: "Трајно обриши и копију за враћање" }).click();
  await expect(page.getByLabel("Укуцајте ОБРИШИ")).toBeFocused();
  await capture(page, "permanent-delete", width);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Замени текуће стање копијом" }).click();
  await expect(page.getByLabel("Укуцајте ОБРИШИ")).toBeFocused();
  await capture(page, "restore-confirm", width);
  await page.getByLabel("Укуцајте ОБРИШИ").fill("ОБРИШИ");
  await page.getByRole("button", { name: "Замени стања" }).click();
  await expect(page.getByLabel("Нова ознака одељења")).toBeVisible();
  await page.getByLabel("Тема").selectOption("light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  await page.goto("/t/log/");
  await expect(page.getByRole("heading", { name: "Изаберите одељење и предмет" })).toBeVisible();
  await capture(page, "assignment-choice", width);
  await page.getByRole("link", { name: "IV-3 · Математика" }).click();
  await page.clock.setFixedTime(new Date("2026-12-14T09:31:00+01:00"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByRole("link", { name: "Допуни час" }).click();
  await page.getByLabel("Напомена у допуни").fill("Проверен списак ученика");
  await page.getByRole("checkbox", { name: "Ива Антић" }).click();
  await capture(page, "lesson-addendum", width);
  await page.getByRole("link", { name: "Именик", exact: true }).click();
  await page.getByRole("link", { name: "Ива Антић" }).click();
  await page.getByRole("button", { name: /Оцена 5/ }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Поништи оцену" }).click();
  await page.getByLabel("Разлог поништења").fill("Оцена је уписана погрешном ученику.");
  await capture(page, "grade-void", width);
  await page.getByRole("button", { name: "Потврди поништење" }).click();
  await expect(page.getByText("Још нема оцена за овај предмет.")).toBeVisible();
  await page.getByRole("link", { name: "Извоз", exact: true }).click();
  await expect(page.getByText(/Поништена: .*Оцена је уписана погрешном ученику/).filter({ visible: true }).first()).toBeVisible();
  // The whole voided chain (original and correction) carries the void label and reason.
  await expect(page.getByText(/Поништена: .*Оцена је уписана погрешном ученику/).filter({ visible: true })).toHaveCount(2);
  await capture(page, "export-void", width);
  expect(errors).toEqual([]);
});

test("renders the unsupported browser and recovery notices without overflow", async ({ browser, baseURL, page, viewport }) => {
  const alternate = await browser.newContext({
    baseURL, viewport: viewport!, userAgent: "Mozilla/5.0 AppleWebKit/537.36 Chrome/110.0.0.0 Safari/537.36",
  });
  try {
    const unsupported = await alternate.newPage();
    await unsupported.goto("/");
    await expect(unsupported.getByRole("heading", { name: "Овај прегледач није подржан" })).toBeVisible();
    await capture(unsupported, "unsupported-browser", viewport!.width);
  } finally { await alternate.close(); }

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Подесите бележник" })).toBeVisible();
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("otvoreni-dnevnik");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const write = db.transaction("snapshots", "readwrite");
      write.objectStore("snapshots").put({ key: "local", version: 2, preferences: null });
      write.oncomplete = () => { db.close(); resolve(); };
      write.onerror = () => { db.close(); reject(write.error); };
    };
  }));
  await page.reload();
  await expect(page.getByRole("button", { name: "Преузми резервну копију" })).toBeVisible();
  await capture(page, "backup-recovery", viewport!.width);
});
