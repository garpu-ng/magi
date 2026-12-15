import { test, expect } from "./fixtures";

test("councils: duplicate a preset, edit, save and use it", async ({ page, errors }) => {
  await page.goto("/#/councils");
  await page.getByRole("button", { name: /CODE REVIEW/ }).click();
  await page.getByRole("button", { name: "DUPLICATE TO EDIT" }).click();
  await page.getByLabel("Council name").fill("SECURITY AUDIT");
  await page.getByText("QUICK", { exact: true }).click();
  await page.getByRole("button", { name: /SAVE/ }).click();
  await page.getByRole("button", { name: /USE/ }).click();
  await page.goto("/#/deliberation");
  await expect(page.locator(".chip")).toContainText("SECURITY AUDIT");
  void errors;
});

test("archive search filters sessions", async ({ page, errors }) => {
  await page.addInitScript(() => localStorage.setItem("magi.calm", "true"));
  await page.goto("/#/deliberation");
  for (const q of ["Alpha plan", "Beta plan"]) {
    await page.fill("#proposal", q);
    await page.keyboard.press("Enter");
    await expect(page.locator(".vword")).toHaveText("APPROVED", { timeout: 20_000 });
    await page.getByRole("button", { name: /NEW/ }).click();
  }
  await page.goto("/#/archive");
  await expect(page.locator(".row")).toHaveCount(2);
  await page.getByLabel("Search the archive").fill("beta");
  await expect(page.locator(".row")).toHaveCount(1);
  await expect(page.locator(".row")).toContainText("Beta plan");
  void errors;
});

test("settings panel opens and toggles readable mode", async ({ page, errors }) => {
  await page.goto("/#/deliberation");
  await page.getByRole("button", { name: /SETTINGS/ }).click();
  await page.getByText("READABLE MODE").click();
  await expect(page.locator("html")).toHaveClass(/readable/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  void errors;
});

test("phone layout: every screen fits the width", async ({ page, errors }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const s of ["deliberation", "archive", "councils", "connections", "status"]) {
    await page.goto(`/#/${s}`);
    await page.waitForTimeout(200);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over, `${s} overflows`).toBeLessThanOrEqual(1);
  }
  void errors;
});
