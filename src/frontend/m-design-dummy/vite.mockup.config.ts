import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { mockupServer } from "./mockup-server";

/** 회의 시안 전용 로컬 서버. 기존 vite.config.ts(0.0.0.0:5175)와 따로 둔다(spec-format §7). */
export default defineConfig({
  appType: "mpa",
  plugins: [react(), mockupServer()],
  define: { "process.env": {} },
  cacheDir: "node_modules/.vite-mockup",
  optimizeDeps: { entries: ["mockup.html"] },
  server: { host: "127.0.0.1", port: Number(process.env.DMES_MOCKUP_PORT || 5185), strictPort: true },
});
