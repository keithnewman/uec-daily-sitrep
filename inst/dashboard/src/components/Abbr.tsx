import { Fragment } from "react";
import { ABBREVIATIONS } from "../data/measures";

const pattern = new RegExp(
  `(${Object.keys(ABBREVIATIONS).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`,
);

/**
 * Text with each known abbreviation wrapped in <abbr title="...">. Use it for
 * visible text only: attributes and <option> labels can't hold markup.
 *
 * React note: this is a component, a function that returns markup (JSX).
 * `text` is its prop. Splitting on a regex with a capture group keeps the
 * matches, at the odd indexes.
 */
export function Abbr({ text }: { text: string }) {
  const parts = text.split(pattern);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <abbr key={i} title={ABBREVIATIONS[part]}>
            {part}
          </abbr>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}
