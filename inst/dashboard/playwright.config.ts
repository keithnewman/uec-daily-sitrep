// Browser checks of the built site (`npm run test:e2e`): axe-core in a real browser,
// where it can measure colour contrast, and reflow at 320 px. The site is built with
// the synthetic gold fixture (scripts/build-e2e.mjs) and served by `vite preview`.
// The first run needs a browser: `npx playwright install chromium`.
import { defineConfig, devices } from "@playwright/test";

const PORT = 4174;
const BASE = "/uec-daily-sitrep/";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { baseURL: `http://localhost:${PORT}${BASE}` },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `node scripts/build-e2e.mjs && vite preview --outDir dist-e2e --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}${BASE}`,
    env: { VITE_BASE: BASE },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
