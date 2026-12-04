// Lint rules for the dashboard (`npm run lint`), run in CI by dashboard-test.yaml.
// - typescript-eslint's recommended rules, with type information, so it catches
//   promises that are never awaited or handled;
// - React Hooks: hooks called in the same order on every render, and effects that
//   list what they depend on;
// - jsx-a11y: accessibility mistakes that can be seen in the markup, such as an image
//   with no text alternative or a click handler on something that isn't a control.
//   It complements the axe-core checks, which test the rendered page.
import js from "@eslint/js";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/", "dist-e2e/", "test-results/", "playwright-report/", "node_modules/", "public/", "test-fixtures/", "src/data/schema.gen.ts"] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  reactHooks.configs.flat.recommended,
  jsxA11y.flatConfigs.strict,
  {
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // `_`-prefixed names mark arguments that are deliberately unused.
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    // Tests mock async APIs with async functions that don't await, reject with
    // non-Errors on purpose, and capture hook results in module variables.
    files: ["src/**/*.test.{ts,tsx}", "src/test/**"],
    rules: {
      "@typescript-eslint/require-await": "off",
      "@typescript-eslint/prefer-promise-reject-errors": "off",
      "react-hooks/globals": "off",
    },
  },
  {
    // Node scripts and config files.
    files: ["scripts/**", "*.config.{js,ts}"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["scripts/**/*.mjs", "eslint.config.js"],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
