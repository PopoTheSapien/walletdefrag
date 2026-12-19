import { defineConfig } from "@playwright/test";

/** End-to-end runs use their own API (port 8788, database walletdefrag_e2e, emptied at start) and their own
 *  web server (port 5174), so they never touch the budgets in day-to-day development. */
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  use: { baseURL: "http://localhost:5174", viewport: { width: 1440, height: 900 } },
  webServer: [
    {
      command: "node src/server.ts",
      cwd: "../api",
      url: "http://localhost:8788/health",
      reuseExistingServer: false,
      timeout: 60_000,
      env: { PORT: "8788", DATABASE_URL: "postgres://localhost/walletdefrag_e2e", WEB_ORIGINS: "http://localhost:5174", RESET_DB: "1" },
    },
    {
      command: "pnpm exec vite --port 5174",
      url: "http://localhost:5174",
      reuseExistingServer: false,
      timeout: 60_000,
      env: { VITE_API_URL: "http://localhost:8788" },
    },
  ],
  reporter: [["list"]],
});
