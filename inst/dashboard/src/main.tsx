import "./dev-fixes"; // must stay first: it has to run before React loads
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { LiveRegionProvider } from "./state/live";
import "./styles/tokens.css";
import "./styles/app.css";

// React note: createRoot takes over the #root element; everything inside it is
// drawn by React from now on. StrictMode runs extra checks in development only.
createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <LiveRegionProvider>
      <App />
    </LiveRegionProvider>
  </StrictMode>,
);
