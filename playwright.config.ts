import { defineConfig, devices } from "@playwright/test";

const isCI = !!process.env.CI;
const e2eMode = process.env.E2E_MODE ?? "preview";

if (e2eMode !== "dev" && e2eMode !== "preview") {
  throw new Error("E2E_MODE must be either 'dev' or 'preview'.");
}

const defaultHost = process.env.PLAYWRIGHT_BASE_HOST ?? "127.0.0.1";
const port = Number(process.env.PLAYWRIGHT_PORT ?? (e2eMode === "dev" ? 5173 : 4173));
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://${defaultHost}:${port}`;

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  fullyParallel: false,
  workers: 1,
  use: { headless: true, serviceWorkers: "block" },
  retries: isCI ? 1 : 0,
  reporter: isCI ? [["github"], ["line"]] : "list",
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        baseURL,
        trace: "retain-on-failure",
      },
    },
  ],
});
