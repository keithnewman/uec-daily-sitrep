// Builds the site into dist-e2e/ with the synthetic gold fixture as its data, for the
// browser checks in e2e/ (`npm run test:e2e`). It is served from the same sub-path as
// GitHub Pages, so links and data URLs are tested as deployed. public/ is left out, so
// any real data copied there for development doesn't leak in.
import { cpSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const E2E_BASE = "/uec-daily-sitrep/";
const root = fileURLToPath(new URL("..", import.meta.url));
const outDir = fileURLToPath(new URL("../dist-e2e/", import.meta.url));

await build({ root, base: E2E_BASE, publicDir: false, logLevel: "warn", build: { outDir, emptyOutDir: true } });
rmSync(`${outDir}data`, { recursive: true, force: true });
cpSync(fileURLToPath(new URL("../test-fixtures/gold/", import.meta.url)), `${outDir}data`, { recursive: true });
console.log(`Built ${outDir} with the test fixture's data.`);
