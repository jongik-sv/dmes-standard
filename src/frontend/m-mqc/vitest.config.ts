import path from "node:path";
import { defineConfig } from "vitest/config";

// 기본 환경은 node 이고 화면을 그리는 시험만 머리 주석으로 happy-dom 을 쓴다(m-mdm 과 같다).
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  esbuild: { jsx: "automatic" },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    maxWorkers: Number(process.env.VITEST_MAX_WORKERS ?? 2),
  },
});
