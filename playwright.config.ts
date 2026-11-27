import { defineConfig, devices } from "@playwright/test";

// E2E runs the real stack (Express API + Next.js) against the test database,
// on separate ports so it never touches your dev servers or data.
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://oloodi:oloodi@localhost:5433/oloodi_test";
const API_PORT = 4100; // keep in sync with tests/e2e/seed.ts
const WEB_PORT = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "npm run dev -w @oloodi/api",
      url: `http://localhost:${API_PORT}/health`,
      env: {
        DATABASE_URL: TEST_DATABASE_URL,
        PORT: String(API_PORT),
        CORS_ORIGIN: `http://localhost:${WEB_PORT}`,
        LOG_LEVEL: "warn",
        ENABLE_TEST_ROUTES: "true",
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npm exec -w @oloodi/web -- next dev --port ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}`,
      env: {
        API_URL: `http://localhost:${API_PORT}`,
        NEXT_PUBLIC_API_URL: `http://localhost:${API_PORT}`,
      },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
