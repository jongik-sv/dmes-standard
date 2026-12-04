#!/usr/bin/env node
/**
 * 룰 화면 도움말 문서 번들 생성 — 저장소 문서(docs/guide/FrontEnd/Rule-Edit-*.md)를 화면 번들용 TS 모듈로 옮긴다.
 * 포털이 모듈 패키지의 정적 파일을 서빙하지 않고 .md 로더도 없으므로 원문(.md)이 정본이고 아래 .ts 는 사본이다
 * (예약 작업 관리 gen-job-sched-guide.mjs 와 같은 방식).
 *   - Rule-Edit-User-Guide.md → RULE_EDIT_USER_GUIDE_MARKDOWN (「사용 방법」 탭)
 *   - Rule-Edit-Operator-Guide.md → RULE_EDIT_OPERATOR_GUIDE_MARKDOWN (「연산자와 검사」 탭)
 * 문서를 고치면 `pnpm --filter @dk-oasis/m-mdm gen:rule-edit-guide` 로 다시 만든다(어긋나면 rule-edit-guide.test.ts 가 실패한다).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** 원문 줄끝을 \n 으로 맞춘다 — Windows(autocrlf) 체크아웃에서 만들어도 사본이 LF 로 같게 나온다. */
const readLf = (file) => readFileSync(file, "utf8").replace(/\r\n?/g, "\n");

const here = dirname(fileURLToPath(import.meta.url));
const docs = resolve(here, "../../../../docs/guide/FrontEnd");
const target = resolve(here, "../pages/dme/ruleEdit/help/rule-edit-guide-content.ts");

const user = readLf(resolve(docs, "Rule-Edit-User-Guide.md"));
const operator = readLf(resolve(docs, "Rule-Edit-Operator-Guide.md"));
writeFileSync(
  target,
  [
    "/**",
    " * 자동 생성 파일 — 직접 고치지 않는다. 원문: docs/guide/FrontEnd/Rule-Edit-User-Guide.md, Rule-Edit-Operator-Guide.md",
    " * 다시 만들기: pnpm --filter @dk-oasis/m-mdm gen:rule-edit-guide (scripts/gen-rule-edit-guide.mjs)",
    " */",
    `export const RULE_EDIT_USER_GUIDE_MARKDOWN: string = ${JSON.stringify(user)};`,
    `export const RULE_EDIT_OPERATOR_GUIDE_MARKDOWN: string = ${JSON.stringify(operator)};`,
    "",
  ].join("\n"),
);
console.log(`생성: ${target} (사용 방법 ${user.length}자, 연산자와 검사 ${operator.length}자)`);
