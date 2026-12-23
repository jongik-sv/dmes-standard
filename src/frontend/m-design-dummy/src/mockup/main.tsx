/// <reference types="vite/client" />
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@mantine/core/styles.css";
import "@mantine/dates/styles.css";
import "@mantine/notifications/styles.css";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import "@dk-oasis/shared/variables.css";
import "@dk-oasis/shared/portal-shell.css";
import "@dk-oasis/shared/layout.css";
import "@dk-oasis/shared/form.css";
import "@dk-oasis/shared/grid.css";
import "@dk-oasis/shared/modal.css";
import "./mockup.css";
import { App } from "./App";

// 캡처 화면은 전체 페이지로 찍히도록 높이 제한과 overflow 를 푼다(mockup.css).
if (new URLSearchParams(window.location.search).get("view") === "shot") {
  document.documentElement.classList.add("mk-shot-page");
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DmesUiProvider>
      <App />
    </DmesUiProvider>
  </StrictMode>,
);
