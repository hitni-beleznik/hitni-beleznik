import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4173";
export default defineConfig({
  testDir: "./e2e",
  use: { baseURL, locale: "sr-RS", timezoneId: "Europe/Belgrade", colorScheme: "light" },
  projects: [
    { name: "mobile", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: "desktop", use: { viewport: { width: 1440, height: 960 } } },
  ],
  webServer: { command: "node scripts/serve-export.mjs", url: baseURL, reuseExistingServer: false },
});
