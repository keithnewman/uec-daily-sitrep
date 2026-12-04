/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { DEFAULT_VIEW, VIEWS } from "./src/state/views.ts";

// Each view has its own path, such as <base>beds/. GitHub Pages serves only
// files that exist, so the build writes a copy of index.html into a folder per
// view. Its script and data URLs start from the base, so they work there too.
function viewPages(): Plugin {
  return {
    name: "view-pages",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const index = bundle["index.html"];
      if (index?.type !== "asset") throw new Error("view-pages: no index.html in the build");
      for (const view of VIEWS) {
        if (view !== DEFAULT_VIEW) this.emitFile({ type: "asset", fileName: `${view}/index.html`, source: index.source });
      }
    },
  };
}

// VITE_BASE is the path the site is served from: "/" locally, and
// "/uec-daily-sitrep/" on GitHub Pages (set by the deploy job in pipeline.yaml).
export default defineConfig({
  base: process.env.VITE_BASE ?? "/",
  plugins: [react(), viewPages()],
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    // The app tests render five seasons of real data.
    testTimeout: 30000,
  },
});
