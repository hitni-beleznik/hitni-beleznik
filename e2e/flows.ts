import { expect, type Locator, type Page } from "@playwright/test";

export async function setup(page: Page) {
  await page.goto("/");
  await finishSetup(page);
}

export async function finishSetup(page: Page, beforeSave?: () => Promise<void>) {
  await page.getByLabel("Назив школе").fill("ОШ Јавор");
  await page.getByLabel("Име наставника").fill("Невена Поповић");
  await page.getByRole("button", { name: "Даље" }).press("Enter");
  await page.getByLabel("Ознака одељења").fill("IV-3");
  await page.getByLabel("Предмети").fill("Математика\nСрпски језик");
  await page.getByLabel("Списак ученика").fill("Ива Антић\nЛука Јовић\nМина Костић\nВук Николић\nАна Павловић\nМаша Петровић");
  await beforeSave?.();
  await page.getByRole("button", { name: "Сачувај поставке" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Моја одељења" })).toBeVisible();
}

export function tile(page: Page) {
  return page.getByRole("region", { name: "IV-3 · Математика" });
}

async function reach(page: Page, target: Locator) {
  for (let steps = 0; steps < 100; steps++) {
    if (await target.evaluate((node) => node === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error("Keyboard could not reach control");
}

export async function lesson(page: Page, keyboardOnly = false) {
  const link = tile(page).getByRole("link", { name: "Додај час" });
  if (keyboardOnly) await reach(page, link);
  await link.press("Enter");
  const topic = page.getByLabel("Наставна јединица");
  await expect(topic).toBeVisible();
  if (keyboardOnly) await reach(page, topic);
  else await topic.focus();
  await page.keyboard.insertText("Разломци на бројевној правој");
  const absent = page.getByRole("checkbox", { name: /Ива Антић/ });
  if (keyboardOnly) await reach(page, absent);
  else await absent.focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("status").filter({ hasText: "Одсутно: 1 од 6" })).toBeVisible();
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("heading", { name: "Дневник часова" })).toBeVisible();
  await expect(page.locator("#content")).toBeFocused();
  await expect(page.getByRole("heading", { name: "Разломци на бројевној правој" })).toBeVisible();
}

export async function grade(page: Page, keyboardOnly = false) {
  const home = page.getByRole("link", { name: "Хитни бележник", exact: true });
  if (keyboardOnly) await reach(page, home);
  await home.press("Enter");
  const roster = tile(page).getByRole("link", { name: "Именик" });
  await expect(roster).toBeVisible();
  if (keyboardOnly) await reach(page, roster);
  await roster.press("Enter");
  const student = page.getByRole("link", { name: "Ива Антић" });
  await expect(student).toBeVisible();
  if (keyboardOnly) await reach(page, student);
  await student.press("Enter");
  const add = page.getByRole("button", { name: "Додај оцену" });
  await expect(add).toBeVisible();
  if (keyboardOnly) await reach(page, add);
  await add.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("radio", { name: "1", exact: true })).toBeFocused();
  await page.keyboard.press("4");
  await expect(dialog.getByRole("radio", { name: "4" })).toBeChecked();
  const note = dialog.getByLabel("Напомена");
  await reach(page, note);
  await page.keyboard.insertText("Самосталан рад");
  const save = dialog.getByRole("button", { name: "Сачувај оцену" });
  await reach(page, save);
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: /Оцена 4/ }).filter({ visible: true })).toBeVisible();
}

