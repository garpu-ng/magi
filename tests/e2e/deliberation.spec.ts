import { test, expect, linkMock, ask } from "./fixtures";

test("demo mode resolves 2–1 with a minority report and saves to the archive", async ({ page, errors }) => {
  await page.addInitScript(() => localStorage.setItem("magi.calm", "true"));
  await ask(page, "Should we adopt the four-day week?");
  await expect(page.locator(".stagebar")).toBeVisible();
  await expect(page.locator(".vword")).toHaveText("APPROVED", { timeout: 20_000 });
  await page.getByRole("button", { name: /FULL RESOLUTION/ }).click();
  await expect(page.getByText(/INTERNAL CONFLICT/)).toBeVisible();
  await expect(page.locator(".mrow")).toContainText("CASPER·3");
  await page.locator(".acts").getByRole("button", { name: /ARCHIVE/ }).click();
  await expect(page.locator(".row").first()).toContainText("four-day week");
  void errors;
});

test("live debate: answer, critique, revise, vote, synthesis; tokens and cost shown", async ({ page, errors }) => {
  await linkMock(page, "ok", { protocol: "debate" });
  await ask(page, "Should we ship the release this week?");
  await expect(page.locator(".stagebar")).toBeVisible();
  await expect(page.locator(".segs li")).toHaveCount(5);
  await expect(page.locator(".vword")).toHaveText("MAJORITY", { timeout: 30_000 });
  // only the lead sentence shows until the operator opens the full resolution
  await expect(page.locator(".lead")).toHaveText("Ship on Tuesday after the load test passes.");
  await expect(page.locator(".vbody")).not.toContainText("Dana owns the rollback");
  await page.getByRole("button", { name: /FULL RESOLUTION/ }).click();
  await expect(page.locator(".vbody")).toContainText("Dana owns the rollback");
  await expect(page.locator(".vbody table")).toBeVisible();
  await expect(page.locator(".vmeta")).toContainText("TOK");
  await expect(page.locator(".vmeta")).toContainText("$");
  // unit detail shows every round
  await page.locator(".votes .vote, svg g[role=button]").first().click({ force: true }).catch(() => {});
  await page.getByText("BALTHASAR·2").first().click({ force: true });
  const panel = page.getByRole("dialog");
  await expect(panel).toContainText("CRITIQUE");
  await expect(panel).toContainText("REVISE");
  await expect(panel).toContainText("Added the rollback owner");
  await expect(panel).toContainText("VOTE");
  void errors;
});

test("two failing units → DEADLOCK takeover, reasons kept after acknowledging", async ({ page, errors }) => {
  await linkMock(page, "dead", { protocol: "quick" });
  await page.addInitScript(() => localStorage.setItem("magi.retries", "0"));
  await ask(page, "Anything");
  const take = page.getByRole("alertdialog");
  await expect(take).toBeVisible({ timeout: 30_000 });
  await expect(take).toContainText("DEADLOCK");
  await take.getByRole("button", { name: /ACKNOWLEDGE/ }).click();
  await expect(page.locator(".why")).toContainText("mock overload");
  void errors;
});

test("a veto blocks the decision and shows who vetoed", async ({ page, errors }) => {
  await linkMock(page, "veto", { protocol: "quick", veto: true });
  await ask(page, "Ship before the freeze?");
  const take = page.getByRole("alertdialog");
  await expect(take).toBeVisible({ timeout: 30_000 });
  await expect(take).toContainText("REFUSED");
  await expect(take).toContainText("CASPER·3");
  void errors;
});

test("rate limits are retried and the council still resolves", async ({ page, errors }) => {
  await linkMock(page, "flaky", { protocol: "quick" });
  await ask(page, "Retry me");
  await expect(page.locator(".vword")).toHaveText(/MAJORITY|UNANIMOUS/, { timeout: 40_000 });
  void errors;
});

test("split votes deadlock", async ({ page, errors }) => {
  await linkMock(page, "split", { protocol: "quick" });
  await ask(page, "Pick one");
  await expect(page.getByRole("alertdialog")).toContainText("VOTES SPLIT", { timeout: 30_000 });
  void errors;
});

test("cancel stops a running deliberation", async ({ page, errors }) => {
  await linkMock(page, "ok", { protocol: "deep" });
  await ask(page, "Long one");
  await expect(page.locator(".stagebar")).toBeVisible();
  await page.getByRole("button", { name: /CANCEL/ }).click();
  await expect(page.locator(".vword")).toHaveText("CANCELLED");
  void errors;
});

test("follow-up continues the session as turn 2", async ({ page, errors }) => {
  await linkMock(page, "ok", { protocol: "quick" });
  await ask(page, "First question");
  await expect(page.locator(".vword")).toHaveText(/MAJORITY|UNANIMOUS/, { timeout: 30_000 });
  await page.fill("textarea[aria-label='Follow-up question']", "And then?");
  await page.keyboard.press("Enter");
  await expect(page.getByText("TURN 2")).toBeVisible();
  await expect(page.locator(".vword")).toHaveText(/MAJORITY|UNANIMOUS/, { timeout: 30_000 });
  await page.locator(".acts").getByRole("button", { name: /ARCHIVE/ }).click();
  await expect(page.locator(".row").first()).toContainText("2 TURNS");
  void errors;
});

test("attachments: text and PDF files reach every unit", async ({ page, errors }) => {
  await linkMock(page, "ok", { protocol: "quick" });
  await page.goto("/#/deliberation");
  await page.locator("input[type=file]").setInputFiles(["tests/fixtures/budget.csv", "tests/fixtures/report.pdf"]);
  await expect(page.locator(".chips li")).toHaveCount(2);
  await expect(page.locator(".chips")).toContainText("1 PAGES");
  await page.fill("#proposal", "What do these files say?");
  await page.keyboard.press("Enter");
  await expect(page.locator(".vword")).toHaveText(/MAJORITY|UNANIMOUS/, { timeout: 30_000 });
  await expect(page.locator(".vbody .q").nth(1)).toContainText("budget.csv · report.pdf");
  await page.getByText("MELCHIOR·1").first().click({ force: true });
  await expect(page.getByRole("dialog")).toContainText("I read budget.csv, report.pdf. Revenue: 7 million.");
  void errors;
});
