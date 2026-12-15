import { test, expect, linkMock, ask } from "./fixtures";
import type { Page } from "@playwright/test";

async function withPolicy(page: Page, policy: object | string) {
  await page.route("**/policy.json", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: typeof policy === "string" ? policy : JSON.stringify(policy) }),
  );
}

test("a policy blocks a disallowed provider, adjusts rules and locks councils", async ({ page, errors }) => {
  await withPolicy(page, { name: "Acme Corp", notice: "No customer data.", providers: ["anthropic"], protocols: ["deep"], customCouncils: false });
  await linkMock(page, "ok", { protocol: "quick" }); // the mock is a "custom" provider
  await page.addInitScript(() => localStorage.setItem("magi.retries", "0"));
  await page.goto("/#/deliberation");
  await expect(page.getByRole("button", { name: /ACME CORP/ })).toBeVisible();
  await expect(page.getByRole("note")).toContainText(/Acme Corp: No customer data\./i);
  await expect(page.getByText(/PROTOCOL : DEEP/)).toContainText("POLICY");

  await ask(page, "Anything");
  const take = page.getByRole("alertdialog");
  await expect(take).toBeVisible({ timeout: 30_000 });
  await take.getByRole("button", { name: /ACKNOWLEDGE/ }).click();
  await expect(page.locator(".why").first()).toContainText(/NOT ALLOWED BY ACME CORP/i);

  await page.goto("/#/connections");
  await expect(page.getByText("BLOCKED BY POLICY")).toBeVisible();
  await page.goto("/#/councils");
  await expect(page.getByRole("button", { name: /IMPORT COUNCIL FILE/ })).toHaveCount(0);
  await expect(page.getByText(/CUSTOM COUNCILS ARE TURNED OFF/)).toBeVisible();
  void errors;
});

test("a broken policy file blocks live runs and says why", async ({ page, errors }) => {
  await withPolicy(page, { providers: "anthropic" });
  await linkMock(page, "ok", { protocol: "quick" });
  await page.goto("/#/deliberation");
  await expect(page.getByRole("button", { name: /POLICY ERROR/ })).toBeVisible();
  await expect(page.getByRole("note")).toContainText(/POLICY FILE BROKEN/i);
  void errors;
});
