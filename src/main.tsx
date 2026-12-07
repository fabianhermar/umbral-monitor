/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/main.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { PublicStatusPage } from "./components/status/PublicStatusPage";
import "./styles/index.css";

function isPublicStatusRoute(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname.toLowerCase();
  const path = window.location.pathname.toLowerCase();
  return (
    host.startsWith("status.") ||
    path === "/status" ||
    path.startsWith("/status/")
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isPublicStatusRoute() ? <PublicStatusPage /> : <App />}
  </StrictMode>
);
