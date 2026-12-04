import { useEffect, useId, useRef, useState, type ReactNode } from "react";

interface PopoverProps {
  /** Contents of the button that opens the panel. */
  button: ReactNode;
  buttonClassName?: string;
  /** Accessible name for an icon-only button. */
  label?: string;
  /** Visible tooltip on hover and focus, for an icon-only button. */
  tip?: string;
  panelClassName?: string;
  children: ReactNode;
}

/**
 * A disclosure: a button with aria-expanded that shows a panel. Escape or a
 * click outside closes it, and Escape returns focus to the button.
 */
export function Popover({ button, buttonClassName = "btn", label, tip, panelClassName = "", children }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const [tipOff, setTipOff] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [open]);

  return (
    // Catches Escape from the controls inside, to close the panel and tooltip
    // (WCAG 1.4.13); the button and the panel's own controls are the controls.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className="pop"
      ref={root}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        setTipOff(true); // Escape also dismisses the hover tooltip (WCAG 1.4.13).
        if (open) {
          setOpen(false);
          btn.current?.focus();
        }
      }}
    >
      <button
        ref={btn}
        type="button"
        className={`${buttonClassName}${tipOff ? " tip-off" : ""}`}
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        data-tip={tip}
        onClick={() => setOpen(!open)}
        onPointerLeave={() => setTipOff(false)}
        onBlur={() => setTipOff(false)}
      >
        {button}
      </button>
      <div id={id} className={`panel ${panelClassName}`} hidden={!open}>
        {children}
      </div>
    </div>
  );
}
