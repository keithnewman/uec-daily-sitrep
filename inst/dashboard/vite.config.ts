/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// VITE_BASE is the path the site is served from: "/" locally, and
// "/uec-daily-sitrep/" on GitHub Pages (set by the deploy job in pipeline.yaml).
export default defineConfig({
  base: process.env.VITE_BASE ?? "/",
  plugins: [react()],
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    // The app tests render five seasons of real data.
    testTimeout: 30000,
  },
});
