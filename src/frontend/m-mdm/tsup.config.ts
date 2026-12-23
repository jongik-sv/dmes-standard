import { defineConfig, type Options } from "tsup";

import { inlineWorkerEsbuild } from "./scripts/inline-worker";

const external = [
  "react",
  "react-dom",
  "next",
  "next/navigation",
  "next-auth",
  "next-auth/react",
  "@dk-oasis/shared",
  /^@dk-oasis\/shared\/.*/,
  "@tabler/icons-react",
];

const common: Options = {
  format: ["esm"],
  target: "es2022",
  charset: "utf8",
  // .d.ts 는 tsup 이 만들지 않는다. scripts/lib-dev.mjs 가 tsup 뒤에 `tsc -p tsconfig.build.json` 으로 dist/types/ 에
  // 파일별로 만든다(package.json exports 의 types, shared 와 같은 방식). tsup 의 dts(rollup-plugin-dts)는 화면 진입점마다
  // 타입을 따로 묶느라 30초 넘게 걸렸다(2026-10-04). TSUP_DTS=0 은 이제 lib-dev 의 tsc 단계를 끈다
  // (소비 패키지의 tsc(lint)를 돌리지 않는 단위 테스트 게이트용 — next dev·vitest 는 .d.ts 를 쓰지 않는다. perf-audit (B) 표).
  dts: false,
  sourcemap: true,
  // clean: false 유지 — 호스트(m-mcm) dev 서버가 dist/ 를 watch 하므로
  // 빌드 시작 순간 dist 가 비면 번들러 캐시가 깨진다(m-mls/m-mqc 와 동일 이유).
  clean: false,
  // splitting 을 켜면 공유 청크가 내용 해시 이름(chunk-XXXX.js)으로 나오는데, clean: false 라 재빌드마다 새 해시 청크가 쌓이고
  // 옛 청크가 dist 에 남는다(2026-10-06 측정: 청크 85개 중 65개가 고아). shared 와 같이 끈다.
  splitting: false,
  outDir: "dist",
  external,
  // `inline-worker:` — Worker 소스를 문자열로 넣는다(의사결정표 즉시 검사).
  esbuildPlugins: [inlineWorkerEsbuild()],
};

export default defineConfig([
  { ...common, entry: { index: "src/index.ts", "evalex/index": "src/evalex/index.ts" } },
  {
    ...common,
    entry: {
      // 화면 엔트리는 업무 영역이 늘어날 때마다 여기에 1줄씩 추가하고, package.json exports 에도 같은 이름으로 1개씩 적는다
      // (tests/package-exports.test.ts 가 맞는지 검사한다).
      "pages/dma/mdmSample/page": "pages/dma/mdmSample/page.tsx",
      "pages/dma/unitMng/page": "pages/dma/unitMng/page.tsx",
      "pages/dma/termMng/page": "pages/dma/termMng/page.tsx",
      "pages/dma/domainMng/page": "pages/dma/domainMng/page.tsx",
      "pages/dma/columnMng/page": "pages/dma/columnMng/page.tsx",
      "pages/dma/lgcColMng/page": "pages/dma/lgcColMng/page.tsx",
      "pages/dma/erdEdit/page": "pages/dma/erdEdit/page.tsx",
      "pages/dmb/headerMng/page": "pages/dmb/headerMng/page.tsx",
      "pages/dmb/layoutMng/page": "pages/dmb/layoutMng/page.tsx",
      "pages/dmb/layoutConfirm/page": "pages/dmb/layoutConfirm/page.tsx",
      "pages/dmc/codeItemEdit/page": "pages/dmc/codeItemEdit/page.tsx",
      "pages/dmc/codeMng/page": "pages/dmc/codeMng/page.tsx",
      "pages/dmc/codeConfirm/page": "pages/dmc/codeConfirm/page.tsx",
      "pages/dmd/dataMng/page": "pages/dmd/dataMng/page.tsx",
      "pages/dmd/dataItemMng/page": "pages/dmd/dataItemMng/page.tsx",
      "pages/dme/ruleMng/page": "pages/dme/ruleMng/page.tsx",
      "pages/dme/ruleEdit/page": "pages/dme/ruleEdit/page.tsx",
      "pages/dme/ruleConfirm/page": "pages/dme/ruleConfirm/page.tsx",
      "pages/dme/ruleSetMng/page": "pages/dme/ruleSetMng/page.tsx",
      "pages/dme/ruleSetEdit/page": "pages/dme/ruleSetEdit/page.tsx",
      "pages/dme/ruleSetConfirm/page": "pages/dme/ruleSetConfirm/page.tsx",
    },
  },
]);
