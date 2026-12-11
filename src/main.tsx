import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { installMockApi } from "./lib/mockServer";
import App from "./App";

// Answers the app's /api/* calls from the browser (see lib/mockServer.ts).
installMockApi();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
