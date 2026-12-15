import { defineConfig } from "@playwright/test";

// One fake model server per behaviour, so tests can run in parallel.
const MOCKS = { ok: 8787, dead: 8788, veto: 8789, flaky: 8790, split: 8791 };

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: true,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:4173",
    viewport: { width: 1280, height: 960 },
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: [
    { command: "npx vite preview --port 4173 --strictPort", port: 4173, reuseExistingServer: !process.env.CI },
    ...Object.entries(MOCKS).map(([mode, port]) => ({
      command: `node tests/mock-llm.mjs ${mode} ${port}`,
      port,
      reuseExistingServer: !process.env.CI,
    })),
  ],
});
