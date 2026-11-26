// One polite live region for the whole page, so screen readers hear what
// changed (WCAG 4.1.3) without focus moving.
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

const LiveContext = createContext<(message: string) => void>(() => {});

/**
 * React note: a context passes a value (here, the `announce` function) to every
 * component below the provider without threading it through props. Components
 * read it with `useAnnounce()`.
 */
export function LiveRegionProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const announce = useCallback((text: string) => {
    // Clear first, so the same message twice in a row is still read out.
    setMessage("");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(text), 50);
  }, []);
  return (
    <LiveContext.Provider value={announce}>
      {children}
      <div className="vh" aria-live="polite" role="status">
        {message}
      </div>
    </LiveContext.Provider>
  );
}

export const useAnnounce = () => useContext(LiveContext);
