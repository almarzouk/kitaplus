import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3640";
// Optional: a locally installed Chromium-based browser instead of the Playwright download.
const executablePath = process.env.E2E_CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  timeout: 60_000,
  use: { baseURL, trace: "off", locale: "de-DE", timezoneId: "Europe/Berlin", launchOptions: { executablePath } },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "desktop", use: { ...devices["Desktop Chrome"], launchOptions: { executablePath } }, dependencies: ["setup"], testIgnore: /screenshots\.spec\.ts/ },
    { name: "screenshots", use: { launchOptions: { executablePath } }, dependencies: ["setup"], testMatch: /screenshots\.spec\.ts/ },
  ],
});
