#!/usr/bin/env node
/**
 * 권한 작업대 「업무 규칙」 도움말 번들 생성 — Next 설정에 .md 로더가 없어, 정본(rules.md)을 화면 번들용 TS 모듈로 옮긴다.
 *   page-components/csa/commPermBench/rules.md → rules-content.ts (파일 머리 HTML 주석은 사본에서 뺀다)
 * rules.md 를 고치면 m-mcm 폴더에서 `node scripts/gen-perm-rules.mjs` 로 다시 만든다(어긋나면 rules-help.test.ts 가 실패한다).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const folder = resolve(here, "../page-components/csa/commPermBench");

export const RULES_SOURCE = resolve(folder, "rules.md");
export const RULES_TARGET = resolve(folder, "rules-content.ts");

/** 원문 → 사본 모듈 글. 줄끝은 \n 으로 맞춘다(Windows autocrlf 체크아웃). */
export function renderRulesModule(markdown) {
  const body = markdown.replace(/\r\n?/g, "\n").replace(/^<!--[\s\S]*?-->\n+/, "");
  return [
    "/**",
    " * 자동 생성 파일 — 직접 고치지 않는다. 정본: ./rules.md",
    " * 다시 만들기: m-mcm 폴더에서 node scripts/gen-perm-rules.mjs",
    " */",
    `export const PERM_RULES_MARKDOWN: string = ${JSON.stringify(body)};`,
    "",
  ].join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(RULES_TARGET, renderRulesModule(readFileSync(RULES_SOURCE, "utf8")));
  console.log(`생성: ${RULES_TARGET}`);
}
