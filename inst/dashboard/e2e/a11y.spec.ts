// Accessibility checks of the built site in a real browser. They fail the build on any
// WCAG 2.0-2.2 A or AA violation axe-core can find, including colour contrast, which the
// jsdom tests in src/ can't measure, and on a page that scrolls sideways at 320 px
// (WCAG 1.4.10). Automated checks find only some problems; the manual checks listed in
// ROADMAP.md (keyboard, screen reader) are still needed.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Each view, and the states of it most likely to show something new. Paths are below the site's base. */
const PAGES: [string, string][] = [
  ["Overview, England", ""],
  ["Overview, a trust with every season", "?place=RH5&seasons=2025-26,2024-25,2023-24"],
  ["Overview, a region by weekday", "?place=R%3ALondon&align=1"],
  ["A&E", "ae/"],
  ["Beds", "beds/"],
  ["Beds, with a data-quality warning", "beds/?seasons=2025-26,2023-24"],
  ["Beds, critical care", "beds/?beds=cc"],
  ["Beds, a trust with no paediatric intensive care", "beds/?beds=picu&place=RH5"],
  ["Illness", "illness/"],
  ["Staff", "staff/"],
  ["Regions", "regions/"],
  ["Trusts in a region", "regions/?compare=R%3ALondon"],
  ["Data files and dictionary", "dictionary/"],
  ["About", "about/"],
];

/** Waits until the view has drawn: its heading is there and nothing is still loading. */
async function ready(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("main h2").first()).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  // Charts draw after their data arrives.
  await page.waitForLoadState("networkidle");
}

/** Opens every table alternative and disclosure, so their contents are checked too. */
async function expandAll(page: Page) {
  // Each button becomes "Hide table" once clicked, so keep clicking the first one left.
  const show = page.getByRole("button", { name: "Show as table" });
  for (let n = await show.count(); n > 0; n--) await show.first().click();
  await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
}

const describeViolations = (violations: { id: string; nodes: { target: unknown[] }[] }[]) =>
  violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);

for (const scheme of ["light", "dark"] as const) {
  test.describe(`axe, ${scheme} theme`, () => {
    test.use({ colorScheme: scheme });
    for (const [name, path] of PAGES) {
      test(name, async ({ page }) => {
        await ready(page, path);
        await expandAll(page);
        const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
        expect(describeViolations(results.violations)).toEqual([]);
      });
    }
  });
}

test.describe("reflow at 320 px", () => {
  test.use({ viewport: { width: 320, height: 640 } });
  for (const [name, path] of PAGES) {
    test(name, async ({ page }) => {
      await ready(page, path);
      // The page itself never scrolls sideways; wide tables scroll inside their own box.
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width).toBeLessThanOrEqual(320);
    });
  }
});
