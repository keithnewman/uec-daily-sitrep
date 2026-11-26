// @vitest-environment node
// jsdom doesn't apply stylesheets or media queries, so this reads the CSS itself:
// anything that moves (smooth scrolling, transitions, animations) must stop when
// the viewer asks for reduced motion (WCAG 2.3.3).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = ["app.css", "tokens.css"].map((f) => readFileSync(resolve(__dirname, f), "utf8")).join("\n");

/** The body of each `@media (prefers-reduced-motion: reduce)` block. */
function reducedMotionBlocks(text: string): string[] {
  const out: string[] = [];
  const re = /@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)\s*\{/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    let depth = 1, i = re.lastIndex;
    for (; i < text.length && depth > 0; i++) depth += text[i] === "{" ? 1 : text[i] === "}" ? -1 : 0;
    out.push(text.slice(re.lastIndex, i - 1));
  }
  return out;
}

describe("reduced motion", () => {
  it("is honoured by a rule on every element, so new motion is covered too", () => {
    const blocks = reducedMotionBlocks(css);
    expect(blocks.length).toBeGreaterThan(0);
    const all = blocks.join("\n");
    expect(all).toMatch(/(^|\s|,)\*\s*\{[^}]*scroll-behavior:\s*auto\s*!important/);
    expect(all).toMatch(/(^|\s|,)\*\s*\{[^}]*transition:\s*none\s*!important/);
    expect(all).toMatch(/(^|\s|,)\*\s*\{[^}]*animation:\s*none\s*!important/);
  });

  it("still applies to the About page's smooth scrolling", () => {
    // The rule the reduced-motion block has to win against.
    expect(css).toMatch(/html:has\(\.about-layout\)\s*\{\s*scroll-behavior:\s*smooth;/);
  });
});
