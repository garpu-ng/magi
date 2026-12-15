import { test as base, expect, type Page } from "@playwright/test";

export const PORT = { ok: 8787, dead: 8788, veto: 8789, flaky: 8790, split: 8791 } as const;

/** Link all three units to a fake model server before the app loads, and pick a council protocol. */
export async function linkMock(page: Page, mode: keyof typeof PORT, opts: { protocol?: "quick" | "debate" | "deep"; veto?: boolean } = {}) {
  await page.addInitScript(
    ({ port, protocol, veto }) => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem(
        "magi.connections",
        JSON.stringify([{ id: "mock", name: "MOCK", provider: "custom", api: "openai", baseUrl: `http://localhost:${port}/v1`, auth: "none", headers: {}, hasKey: false, keyStore: "" }]),
      );
      const u = { connectionId: "mock", model: "mock-large", persona: "", priceIn: 1, priceOut: 5 };
      localStorage.setItem("magi.units", JSON.stringify({ melchior: u, balthasar: u, casper: u }));
      localStorage.setItem("magi.calm", "true");
      if (protocol || veto !== undefined) {
        const c = {
          id: "e2e",
          name: "E2E COUNCIL",
          jp: "試験",
          blurb: "",
          rules: { protocol: protocol ?? "debate", rule: "majority", veto: veto ?? true, synthesis: true, budgetUsd: null },
          personas: { melchior: "You are MELCHIOR-1.", balthasar: "You are BALTHASAR-2.", casper: "You are CASPER-3." },
        };
        localStorage.setItem("magi.store.councils", JSON.stringify([c]));
        localStorage.setItem("magi.council", "e2e");
      }
    },
    { port: PORT[mode], protocol: opts.protocol, veto: opts.veto },
  );
}

export async function ask(page: Page, text: string) {
  await page.goto("/#/deliberation");
  await page.fill("#proposal", text);
  await page.keyboard.press("Enter");
}

export const test = base.extend<{ errors: string[] }>({
  errors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
    await use(errors);
    expect(errors, "no page errors").toEqual([]);
  },
});

export { expect };
