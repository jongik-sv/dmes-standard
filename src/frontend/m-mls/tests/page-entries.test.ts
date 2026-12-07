import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import tsupConfigs from "../tsup.config";

/**
 * pages/**\/page.tsx 실물 파일과 tsup.config.ts 의 entry 키가 1:1 대응하는지 확인한다(m-mdm tests/tsup-entries.smoke.test.ts 와 같은 틀).
 *
 * 포털(m-mcm) codegen 은 디스크의 page.tsx 를 보고 `import("@dk-oasis/m-mls/pages/{group}/{leaf}/page")` 를 등재한다.
 * tsup entry 를 빠뜨리면 dist/pages/…/page.js 가 없어 포털에서 화면이 뜨지 않는다. 그 실패를 여기서 막는다.
 */
const PKG_DIR = path.resolve(__dirname, "..");
const PAGES_ROOT = path.join(PKG_DIR, "pages");

/** depth 1({leaf}/page.tsx) + depth 2({group}/{leaf}/page.tsx) 만 스캔 — codegen 스캔 범위와 같다. `_` 접두 폴더는 건너뛴다. */
function collectPageKeys(rootDir: string): string[] {
  const keys: string[] = [];
  for (const top of readdirSync(rootDir, { withFileTypes: true })) {
    if (!top.isDirectory() || top.name.startsWith("_")) continue;
    const topDir = path.join(rootDir, top.name);
    if (readdirSync(topDir).includes("page.tsx")) keys.push(top.name);
    for (const sub of readdirSync(topDir, { withFileTypes: true })) {
      if (!sub.isDirectory() || sub.name.startsWith("_")) continue;
      if (readdirSync(path.join(topDir, sub.name)).includes("page.tsx")) {
        keys.push(`${top.name}/${sub.name}`);
      }
    }
  }
  return keys.sort();
}

/** tsup.config.ts 의 "pages/…/page" entry 키를 page key 로 바꾼다. */
function collectTsupPageEntryKeys(): string[] {
  const configs = Array.isArray(tsupConfigs) ? tsupConfigs : [tsupConfigs];
  const keys: string[] = [];
  for (const config of configs) {
    const entry = (config as { entry?: unknown }).entry;
    if (!entry || Array.isArray(entry) || typeof entry !== "object") continue;
    for (const entryKey of Object.keys(entry)) {
      if (entryKey.startsWith("pages/") && entryKey.endsWith("/page")) {
        keys.push(entryKey.slice("pages/".length, -"/page".length));
      }
    }
  }
  return keys.sort();
}

describe("tsup entries ↔ pages/**/page.tsx 정합", () => {
  it("디스크의 page.tsx 목록과 tsup entry 키가 1:1 대응한다", () => {
    const diskKeys = collectPageKeys(PAGES_ROOT);
    expect(diskKeys.length).toBeGreaterThan(0);
    expect(collectTsupPageEntryKeys()).toEqual(diskKeys);
  });

  it("package.json exports 의 ./pages/* 가 dist JS 와 선언을 가리킨다", () => {
    const pkg = JSON.parse(
      readFileSync(path.join(PKG_DIR, "package.json"), "utf8"),
    ) as {
      exports: Record<string, unknown>;
    };
    expect(pkg.exports["./pages/*"]).toEqual({
      types: "./dist/pages/*.d.ts",
      import: "./dist/pages/*.js",
    });
  });

  it("부재료관리(lsi) 샘플 화면이 page.tsx 로 있다", () => {
    expect(collectPageKeys(PAGES_ROOT)).toEqual(
      expect.arrayContaining([
        "lsi/subMatDispatchInq",
        "lsi/subMatInspTargetInq",
        "lsi/subMatConsumeInq",
        "lsi/subMatStockGrpInq",
        "lsi/subMatConsumeRpt",
        "lsi/subMatDispatchReg",
        "lsi/subMatPoWhs",
        "lsi/subMatLoadRslt",
        "lsi/subMatConsumeCnl",
      ]),
    );
  });

  it("lsi 화면은 모두 샘플 표식(SampleNotice)을 조회조건 위에 둔다", () => {
    const lsiPages = collectPageKeys(PAGES_ROOT).filter((k) =>
      k.startsWith("lsi/"),
    );
    expect(lsiPages.length).toBeGreaterThan(0);
    for (const key of lsiPages) {
      const src = readFileSync(path.join(PAGES_ROOT, key, "page.tsx"), "utf8");
      expect(src, key).toMatch(/<SampleNotice \/>\s*<SearchArea/);
      expect(src, key).not.toContain("저장되었습니다");
    }
  });
});
