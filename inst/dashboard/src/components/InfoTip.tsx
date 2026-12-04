import { useEffect, useRef, useState } from "react";
import { DEFINITIONS, type MeasureKey } from "../data/measures";
import { Abbr } from "./Abbr";
import { SourceNote } from "./SourceNote";

/**
 * An (i) toggletip with a measure's definition. It opens on click, tap or
 * Enter (not hover, which phones and keyboards can't do), writes its text into
 * a live region so screen readers announce it, and closes on Escape or a click
 * outside.
 */
export function InfoTip({ measure, name }: { measure: MeasureKey; name: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(false);
  const [flip, setFlip] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const def = DEFINITIONS[measure];

  useEffect(() => {
    if (!open) return;
    // Fill the live region just after it exists, so the change is announced.
    const t = window.setTimeout(() => setText(true), 50);
    const onClick = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("click", onClick);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("click", onClick);
    };
  }, [open]);

  return (
    // Catches Escape from the button inside, to close the tip (WCAG 1.4.13); the
    // button is the control.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <span
      className="tt"
      ref={root}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          setOpen(false);
          btn.current?.focus();
        }
      }}
    >
      <button
        ref={btn}
        type="button"
        className="info"
        aria-label={`About ${name}`}
        aria-expanded={open}
        onClick={() => {
          setFlip((btn.current?.getBoundingClientRect().left ?? 0) > window.innerWidth / 2);
          // Opening starts with an empty live region; the effect fills it.
          if (!open) setText(false);
          setOpen(!open);
        }}
      >
        {/* The "i" is drawn in CSS, so it isn't read as the button's visible label. */}
        <span className="i-dot" aria-hidden="true" />
      </button>
      <span role="status">
        {open && text && (
          <span className={`tt-bubble${flip ? " flip" : ""}`}>
            <span className="tt-t">
              <Abbr text={def.text} />
            </span>
            <SourceNote def={def} />
          </span>
        )}
      </span>
    </span>
  );
}
