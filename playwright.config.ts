import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:4173",
    headless: true,
    browserName: (process.env.TEST_BROWSER || "chromium") as
      "chromium" | "firefox" | "webkit",
    launchOptions:
      (!process.env.TEST_BROWSER || process.env.TEST_BROWSER === "chromium") &&
      process.env.CHROMIUM_PATH
        ? { executablePath: process.env.CHROMIUM_PATH }
        : undefined,
  },
  webServer: {
    command: "node tests/e2e/static-server.mjs",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
  },
});
