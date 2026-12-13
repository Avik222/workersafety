import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "../index.css";
import { WorkerApp } from "./WorkerApp";

if (
  typeof window !== "undefined" &&
  window.isSecureContext &&
  "serviceWorker" in navigator
) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/worker-sw.js").catch(() => {});
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WorkerApp />
  </StrictMode>
);
