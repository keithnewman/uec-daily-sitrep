import { useId } from "react";
import type { Warning } from "../data/issues";
import { Abbr } from "./Abbr";

function Item({ w }: { w: Warning }) {
  return (
    <li>
      <Abbr text={w.text} /> <span className="affects">Used in: <Abbr text={w.affects.join(", ")} />.</span>
    </li>
  );
}

/**
 * A warning box for figures on the page that failed a data-quality check.
 * `warnings` is null when the list of failures couldn't be loaded.
 */
export function DataWarnings({ warnings }: { warnings: Warning[] | null }) {
  const id = useId();
  const n = warnings?.length ?? 0;
  return (
    <>
      {/* Always present, so a box appearing after a filter change is announced. */}
      <p className="vh" role="status">
        {n ? `Data quality warning: ${n} ${n === 1 ? "figure" : "figures"} shown on this page failed a check.` : ""}
      </p>
      {warnings === null && <p className="note">The data-quality warnings couldn't be loaded.</p>}
      {warnings && n > 0 && (
        <aside className="warning" aria-labelledby={id}>
          {/* Closed by default; the summary says what is inside, so it needs no opening. */}
          <details>
            <summary>
              <h3 id={id}>
                <span aria-hidden="true">⚠ </span>Data quality warning: {n} {n === 1 ? "figure" : "figures"} failed a
                check
              </h3>
            </summary>
            <p>
              {n === 1 ? "A figure" : `${n} figures`} shown on this page failed a validation check. Figures are left
              as published, so treat {n === 1 ? "it" : "them"} with caution.
            </p>
            <ul>
              {warnings.map((w) => (
                <Item key={w.key} w={w} />
              ))}
            </ul>
          </details>
        </aside>
      )}
    </>
  );
}
