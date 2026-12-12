import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { setup, lesson, grade, tile } from "./flows";

const appErrors = new WeakMap<Page, string[]>();

test.beforeEach(({ page, baseURL }) => {
  const errors: string[] = [];
  appErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(`${message.text()} ${message.location().url}`); });
  page.on("request", (request) => { if (!/^https?:/.test(request.url())) return;
    const url = new URL(request.url());
    if (url.origin !== baseURL || ["a", "s", "d", "edit"].some((key) => url.searchParams.has(key))) errors.push(url.href); });
});

test.afterEach(({ page }) => expect(appErrors.get(page)).toEqual([]));

test("F01 records lesson and attendance using only the keyboard after setup", async ({ page }) => {
  await setup(page);
  await lesson(page, true);
  await page.reload();
  await expect(page.getByText("Разломци на бројевној правој").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Ива Антић", { exact: true })).toBeVisible();
});

test("F02 opens student card and saves a grade using only the keyboard after setup", async ({ page }) => {
  await setup(page);
  await grade(page, true);
  await expect(page.getByText("4,00", { exact: true }).filter({ visible: true })).toBeVisible();
});

test("exports lesson and grade CSV files and a printable register", async ({ page }) => {
  await setup(page);
  await lesson(page);
  await grade(page);
  await page.getByRole("link", { name: "Извоз", exact: true }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { name: "Извоз евиденције" })).toBeVisible();
  for (const [label, expected] of [["Часови CSV", ["Разломци на бројевној правој", "Ива Антић", "ОШ Јавор", "IV-3", "Математика", "Невена Поповић", "Смена", "Редари"]], ["Оцене CSV", ["Самосталан рад", "Ива Антић", "Редни број", "Невена Поповић"]]] as const) {
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: label }).click()]);
    const file = await readFile(await download.path(), "utf8");
    for (const value of expected) expect(file).toContain(value);
  }
  const [whole] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Извези све" }).click()]);
  const workbook = await readFile(await whole.path(), "utf8");
  for (const value of ["Српски језик", "Математика", "Ученик", "Разломци на бројевној правој", "Самосталан рад"]) expect(workbook).toContain(value);
  await page.emulateMedia({ media: "print", colorScheme: "dark" });
  await expect(page.getByRole("button", { name: "Штампај / PDF" })).toBeHidden();
  await expect(page.getByText("Разломци на бројевној правој").filter({ visible: true })).toBeVisible();
});

test("loads a previously unopened route and saves a lesson offline after first visit", async ({ context, page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator.storage, "persisted", { value: async () => true }); });
  await setup(page);
  await expect(page.getByRole("button", { name: "Сакриј подсетник" })).toBeHidden();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBeTruthy();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("button", { name: "Сакриј подсетник" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Моја одељења" })).toBeVisible();
  await lesson(page);
});

test("keeps the previous grade in the average, allows bulk entry and restores a backup", async ({ page }) => {
  await setup(page);
  await grade(page);
  await page.getByRole("button", { name: /Оцена 4/ }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Исправи оцену" }).click();
  await page.getByRole("radio", { name: "5" }).click();
  await page.getByRole("button", { name: "Сачувај оцену" }).click();
  await expect(page.getByRole("button", { name: /Оцена 4.*исправљена/ }).filter({ visible: true })).toBeVisible();
  await expect(page.getByText("4,50", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Назад на именик" }).click();
  await page.getByRole("button", { name: "Групни унос оцена" }).click();
  await page.getByLabel("Оцена за Лука Јовић").fill("3");
  await page.getByRole("button", { name: "Сачувај оцене" }).click();
  await expect(page.getByText("3,00", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Подешавања" }).click();
  const [backup] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Преузми резервну копију" }).click(),
  ]);
  const backupPath = await backup.path();
  expect(JSON.parse(await readFile(backupPath, "utf8")).grades).toHaveLength(3);
  await page.getByLabel("Увези резервну копију").setInputFiles({
    name: "broken.json", mimeType: "application/json", buffer: Buffer.from('{"version":'),
  });
  const invalid = page.getByRole("dialog");
  await invalid.getByRole("button", { name: "Замени податке" }).click();
  await expect(invalid.getByRole("alert")).toContainText("Датотека није исправна резервна копија");
  await invalid.getByRole("button", { name: "Откажи" }).click();
  await expect(page.getByRole("heading", { name: "Уређивање одељења" })).toBeVisible();

  const clear = async () => {
    await page.getByRole("button", { name: "Обриши све локалне податке" }).click();
    const dialog = page.getByRole("dialog");
    const phrase = dialog.getByLabel("Укуцајте ОБРИШИ");
    const confirm = dialog.getByRole("button", { name: "Обриши податке" });
    await expect(phrase).toBeFocused();
    await expect(confirm).toBeDisabled();
    await phrase.fill("ОБРИШИ");
    await confirm.click();
    await expect(dialog).toBeHidden();
  };
  await clear();
  await page.reload();
  await expect(page.getByText("Одељења: 1 · Ученици: 6 · Часови: 0 · Оцене: 3")).toBeVisible();
  await page.getByRole("button", { name: "Замени текуће стање копијом" }).click();
  const swap = page.getByRole("dialog");
  await expect(swap.getByRole("button", { name: "Замени стања" })).toBeDisabled();
  await swap.getByLabel("Укуцајте ОБРИШИ").fill("ОБРИШИ");
  await swap.getByRole("button", { name: "Замени стања" }).click();
  await expect(page.getByRole("heading", { name: "Уређивање одељења" })).toBeVisible();
  await clear();
  await expect(page.getByRole("heading", { name: "Уређивање одељења" })).toBeHidden();
  await page.getByRole("button", { name: "Трајно обриши и копију за враћање" }).click();
  const permanent = page.getByRole("dialog");
  await expect(permanent.getByRole("button", { name: "Трајно обриши податке" })).toBeDisabled();
  await permanent.getByLabel("Укуцајте ОБРИШИ").fill("ОБРИШИ");
  await permanent.getByRole("button", { name: "Трајно обриши податке" }).click();
  await expect(permanent).toBeHidden();
  await expect(page.getByRole("button", { name: "Замени текуће стање копијом" })).toBeHidden();

  await page.getByLabel("Увези резервну копију").setInputFiles({
    name: "backup.json", mimeType: "application/json", buffer: await readFile(backupPath),
  });
  await page.getByRole("button", { name: "Замени податке" }).click();
  await expect(page.getByRole("heading", { name: "Уређивање одељења" })).toBeVisible();
  await page.getByRole("link", { name: "Хитни бележник" }).click();
  await expect(tile(page)).toBeVisible();
  await tile(page).getByRole("link", { name: "Именик" }).click();
  await expect(page.getByText("4,50", { exact: true })).toBeVisible();
});

test("uses Latin script and dark theme across routes and reloads", async ({ page }) => {
  await setup(page);
  await page.getByRole("button", { name: "Пређи на латиницу" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "sr-Latn");
  await expect(page.getByRole("heading", { name: "Moja odeljenja" })).toBeVisible();
  await page.getByRole("link", { name: "Podešavanja" }).click();
  await page.getByRole("combobox", { name: "Tema", exact: true }).selectOption("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Podešavanja" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("imports a UTF-8 roster CSV with named columns", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Даље" }).click();
  await page.getByLabel("Ознака одељења").fill("V-2");
  await page.getByLabel("Предмети").fill("Географија");
  await page.getByLabel("Увези ученике из CSV").setInputFiles({
    name: "ucenici.csv",
    mimeType: "text/csv",
    buffer: Buffer.from('презиме;име\n"Антић";"Ива"\n"Јовић";"Лука"\n'),
  });
  await expect(page.getByLabel("Списак ученика")).toHaveValue("Антић Ива\nЈовић Лука");
  await page.getByRole("button", { name: "Сачувај поставке" }).click();
  await page.getByRole("link", { name: "Именик" }).click();
  await expect(page.getByRole("link", { name: "Јовић Лука" })).toBeVisible();
});

test("chooses an assignment explicitly when a contextual link has no assignment", async ({ page }) => {
  await setup(page);
  await page.goto("/t/lesson/new/");
  await expect(page.getByRole("heading", { name: "Изаберите одељење и предмет" })).toBeVisible();
  await expect(page.getByLabel("Наставна јединица")).toBeHidden();
  await page.getByRole("link", { name: "IV-3 · Српски језик" }).click();
  await expect(page.getByLabel("Наставна јединица")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Одељење и предмет" }).locator("option:checked")).toHaveText("IV-3 · Српски језик");
});

test("edits an existing class, subject list and roster through settings", async ({ page }) => {
  await setup(page);
  await page.getByRole("link", { name: "Уреди одељења" }).click();
  await page.getByLabel("Нова ознака одељења").fill("IV-4");
  await page.getByRole("button", { name: "Преименуј одељење" }).click();
  await page.getByLabel("Назив новог предмета").fill("Природа и друштво");
  await page.getByRole("button", { name: "Додај предмет" }).click();
  await page.getByLabel("Пуно име новог ученика").fill("Перић Алекса");
  await page.getByRole("button", { name: "Додај ученика" }).click();
  await page.getByLabel("Ученик за преименовање").selectOption({ label: "1. Ива Антић" });
  await page.getByLabel("Ново пуно име ученика").fill("Антић Ива");
  await page.getByRole("button", { name: "Преименуј ученика" }).click();
  await expect(page.getByLabel("Ученик за преименовање").locator("option:checked")).toHaveText("1. Антић Ива");
  await page.getByRole("link", { name: "Хитни бележник" }).click();
  const added = page.getByRole("region", { name: "IV-4 · Природа и друштво" });
  await added.getByRole("link", { name: "Именик" }).click();
  await expect(page.getByRole("link", { name: "Перић Алекса" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Антић Ива" })).toBeVisible();
});

test("exports a voided correction chain and a lesson addendum with original absences", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-14T09:00:00+01:00") });
  await setup(page);
  await lesson(page);
  await grade(page);
  await page.clock.fastForward(31 * 60_000);
  await page.getByRole("button", { name: /Оцена 4/ }).filter({ visible: true }).click();
  await expect(page.getByRole("button", { name: "Обриши оцену" })).toBeHidden();
  await page.getByRole("button", { name: "Исправи оцену" }).click();
  await expect(page.getByRole("radiogroup", { name: "Оцена" })).toHaveAttribute("aria-required", "true");
  await page.getByRole("radio", { name: "5", exact: true }).click();
  await page.getByRole("button", { name: "Сачувај оцену" }).click();
  await expect(page.getByText("4,50", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Оцена 5/ }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Исправи оцену" }).click();
  await page.getByRole("radio", { name: "3", exact: true }).click();
  await page.getByRole("button", { name: "Сачувај оцену" }).click();
  const finalGrade = page.getByRole("button", { name: /Оцена 3/ }).filter({ visible: true });
  await expect(finalGrade).toBeVisible();
  await page.clock.fastForward(31 * 60_000);
  await finalGrade.click();
  await page.getByRole("button", { name: "Поништи оцену" }).click();
  await expect(page.getByRole("button", { name: "Потврди поништење" })).toBeDisabled();
  await page.getByLabel("Разлог поништења").fill("Погрешан ученик");
  await page.getByRole("button", { name: "Потврди поништење" }).click();
  await expect(page.getByText("Још нема оцена за овај предмет.")).toBeVisible();
  await page.getByRole("link", { name: "Дневник", exact: true }).click();
  await page.getByRole("link", { name: "Допуни час" }).click();
  const group = page.getByRole("group", { name: "Изостанци" });
  await group.getByRole("checkbox", { name: "Ива Антић" }).click();
  await group.getByRole("checkbox", { name: "Мина Костић" }).click();
  await group.getByRole("checkbox", { name: "Лука Јовић" }).click();
  await page.getByLabel("Напомена у допуни").fill("Проверен списак");
  await page.getByRole("button", { name: "Сачувај допуну" }).click();
  await expect(page.getByText(/Проверен списак.*Додати изостанци.*Уклоњени изостанци/)).toBeVisible();
  await page.getByRole("link", { name: "Извоз", exact: true }).click();
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Часови CSV" }).click()]);
  const lessons = await readFile(await csv.path(), "utf8");
  expect(lessons).toContain('"Упис"');
  expect(lessons).toContain("Првобитни изостанци: 1. Ива Антић");
  expect(lessons).toContain("2. Лука Јовић, 3. Мина Костић");
  const [grades] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Оцене CSV" }).click()]);
  const history = await readFile(await grades.path(), "utf8");
  expect(history).toContain("(запис 1)");
  expect(history).toContain("(запис 2)");
  expect(history).toMatch(/Поништена: .+ · Погрешан ученик/);
});

test("keeps a blank period while typing and advances an untouched date at midnight", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-14T23:59:30+01:00") });
  await setup(page);
  await tile(page).getByRole("link", { name: "Додај час" }).click();
  const date = page.getByLabel("Датум", { exact: true });
  const period = page.getByLabel("Редни број часа", { exact: true });
  await expect(date).toHaveValue("2026-12-14");
  await period.fill("");
  await expect(period).toHaveValue("");
  await period.fill("12");
  await page.getByRole("checkbox", { name: "Блок час" }).check();
  await page.getByLabel("Наставна јединица").fill("Разломци");
  await page.getByRole("button", { name: "Сачувај час" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Блок час не може да почне у 12. термину" })).toBeVisible();
  await page.clock.fastForward(31_000);
  await expect(date).toHaveValue("2026-12-15");
  await date.fill("2026-11-01");
  await expect(page.getByText(/удаљен више од седам дана/)).toBeVisible();
  await page.clock.fastForward(24 * 60 * 60_000);
  await expect(date).toHaveValue("2026-11-01");
});

test("returns keyboard focus to the add lesson action after deleting a lesson", async ({ page }) => {
  await setup(page);
  await lesson(page);
  await page.getByRole("button", { name: "Обриши час 1" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Откажи" })).toBeFocused();
  await dialog.getByRole("button", { name: "Обриши час" }).click();
  await expect(page.getByRole("link", { name: "Додај час" })).toBeFocused();
  await expect(page.getByText("Разломци на бројевној правој")).toBeHidden();
});
