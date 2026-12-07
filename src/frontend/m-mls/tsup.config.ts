import { defineConfig, type Options } from "tsup";

const external = [
  "react",
  "react-dom",
  "next",
  "next/navigation",
  "next-auth",
  "next-auth/react",
  "@dk-oasis/shared",
  /^@dk-oasis\/shared\/.*/,
];

const common: Options = {
  format: ["esm"],
  target: "es2022",
  charset: "utf8",
  // TSUP_DTS=0 이면 .d.ts 를 만들지 않는다(scripts/lib-dev.mjs watch 의 JS 전용 빌드).
  dts: process.env.TSUP_DTS !== "0",
  sourcemap: true,
  // clean: false 유지 — 호스트(m-mcm) dev 서버가 dist/ 를 watch 하므로
  // 빌드 시작 순간 dist 가 비면 번들러 캐시가 깨진다.
  clean: false,
  splitting: true,
  outDir: "dist",
  external,
};

export default defineConfig([
  {
    ...common,
    entry: {
      index: "src/index.ts",
    },
  },
  {
    ...common,
    entry: {
      // 화면 엔트리는 업무 영역이 늘어날 때마다 여기에 1줄씩 추가한다.
      //   "pages/{area}/{screenId}": "pages/{area}/{screenId}.tsx"
      // package.json 의 exports "./pages/*" 가 dist/pages/* 를 그대로 노출하므로
      // 별도 exports 수정 없이 서브패스 import 가 가능하다.
      "pages/sample": "pages/sample/index.tsx",
      // 새 화면은 호스트 codegen 이 `{pkg}/pages/{group}/{leaf}/page` 로 import 하므로 entry key 도 `page` 로 끝나야 한다.
      // (공지사항 관리 lsh/noticeMgmt 는 2026-10-07 m-mcm page-components 로 옮겼다 — DEC-001.)
      // 부재료관리(lsi) 샘플 — 표본 데이터만 쓴다(pages/lsi/_data). tests/page-entries.test.ts 가 빠진 진입점을 잡는다.
      "pages/lsi/subMatDispatchInq/page":
        "pages/lsi/subMatDispatchInq/page.tsx",
      "pages/lsi/subMatInspTargetInq/page":
        "pages/lsi/subMatInspTargetInq/page.tsx",
      "pages/lsi/subMatConsumeInq/page": "pages/lsi/subMatConsumeInq/page.tsx",
      "pages/lsi/subMatStockGrpInq/page":
        "pages/lsi/subMatStockGrpInq/page.tsx",
      "pages/lsi/subMatConsumeRpt/page": "pages/lsi/subMatConsumeRpt/page.tsx",
      "pages/lsi/subMatDispatchReg/page": "pages/lsi/subMatDispatchReg/page.tsx",
      "pages/lsi/subMatPoWhs/page": "pages/lsi/subMatPoWhs/page.tsx",
      "pages/lsi/subMatLoadRslt/page": "pages/lsi/subMatLoadRslt/page.tsx",
      "pages/lsi/subMatConsumeCnl/page": "pages/lsi/subMatConsumeCnl/page.tsx",
    },
  },
]);
