// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Browser entry point: loads the USWDS and app stylesheets and mounts the App component.
 * @module main
 * @see docs/DESIGN_TOKENS.md
 * @remarks
 * Data handled: none
 * Access: none - bootstrap only.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@uswds/uswds/css/uswds.min.css";
import "./index.css";
import App from "./App.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
