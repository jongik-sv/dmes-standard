// 룰 화면 도움말 — 사본이 원문과 같은지, 표에 적은 패턴·정규식 예가 엔진(화면 평가기)과 맞는지 본다.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { evaluateCell, type CellVariable } from "@/evalex";

import { RULE_EDIT_OPERATOR_GUIDE_MARKDOWN, RULE_EDIT_USER_GUIDE_MARKDOWN } from "../../../pages/dme/ruleEdit/help/rule-edit-guide-content";
import { OP_LABELS, RANGE_OPS } from "../../../pages/dme/ruleEdit/decision-table/ops";

const read = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../../../../../../docs/guide/FrontEnd/${name}`, import.meta.url)), "utf8").replace(/\r\n?/g, "\n");
const USER = read("Rule-Edit-User-Guide.md");
const OP = read("Rule-Edit-Operator-Guide.md");

/** 제목 아래 첫 표의 본문 줄을 칸으로 나눈다(`\|` 는 글자). */
function table(md: string, heading: string): string[][] {
  const lines = md.split("\n");
  let i = lines.indexOf(heading);
  expect(i).toBeGreaterThanOrEqual(0);
  while (!lines[i].startsWith("|")) i++;
  const rows: string[][] = [];
  for (i += 2; lines[i]?.startsWith("|"); i++) {
    rows.push(lines[i].slice(1, -1).split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|")));
  }
  return rows;
}

const codes = (cell: string): string[] => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
const V = { name: "V", dataType: "STRING" } as CellVariable;
/** 정규식형 패턴(`_` 가 든 값 등)은 화면이 서버 정규식을 받아 판정한다 — 시험은 도움말 표의 뜻(`%` = `.*`, `_` = `.`)으로 만든다. */
const likeRegex = (p: string) => `(?s)${p.replace(/%/g, ".*").replace(/_/g, ".")}`;
const hit = (op: string, left: string, value: string) =>
  evaluateCell(V, { op, left } as never, value, { patternRegex: likeRegex(left) });

describe("룰 화면 도움말", () => {
  // 어긋나면: pnpm --filter @dk-oasis/m-mdm gen:rule-edit-guide
  it("저장소 원문과 화면 번들 사본이 같다", () => {
    expect(RULE_EDIT_USER_GUIDE_MARKDOWN).toBe(USER);
    expect(RULE_EDIT_OPERATOR_GUIDE_MARKDOWN).toBe(OP);
  });

  it("이스케이프 안 된 물결표가 없다(GFM 이 취소선으로 그린다)", () => {
    for (const md of [USER, OP]) {
      expect(md.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "").split("\n").filter((l) => l.includes("~"))).toEqual([]);
    }
  });

  it("연산자 표에 화면 OP 가 모두 있다", () => {
    const listed = table(OP, "## 연산자 한눈에 보기").flatMap((r) => codes(r[0]));
    for (const label of Object.values(OP_LABELS)) {
      if (!(RANGE_OPS as readonly string[]).includes(label)) expect(listed).toContain(label);
    }
    expect(table(OP, "### 구간 연산자").flatMap((r) => codes(r[0]))).toEqual([...RANGE_OPS]);
  });

  it("패턴 표의 예가 = 와 <> 판정과 같다", () => {
    const rows = table(OP, "## = 과 <> 의 패턴");
    expect(rows.map((r) => codes(r[0])[0])).toEqual(["%", "_"]);
    const at = OP.indexOf("| 값 | 맞는 값 |");
    const examples = table(`# x\n${OP.slice(at)}`, "# x");
    expect(examples.length).toBeGreaterThanOrEqual(8);
    for (const [p, yes, no] of examples) {
      const pattern = codes(p)[0];
      for (const v of codes(yes)) {
        expect([pattern, v, hit("EQ", pattern, v)]).toEqual([pattern, v, { kind: "value", value: true }]);
        expect([pattern, v, hit("NE", pattern, v)]).toEqual([pattern, v, { kind: "value", value: false }]);
      }
      for (const v of codes(no)) {
        expect([pattern, v, hit("EQ", pattern, v)]).toEqual([pattern, v, { kind: "value", value: false }]);
        expect([pattern, v, hit("NE", pattern, v)]).toEqual([pattern, v, { kind: "value", value: true }]);
      }
    }
  });

  it("정규식 표의 예가 REGEXP 판정과 같다", () => {
    const rows = table(OP, "### 자주 쓰는 예");
    expect(rows.length).toBeGreaterThanOrEqual(8);
    for (const [, re, yes] of rows) {
      for (const v of codes(yes)) {
        expect([re, v, hit("REGEXP", codes(re)[0], v)]).toEqual([re, v, { kind: "value", value: true }]);
        expect([re, v, hit("NOT_REGEXP", codes(re)[0], v)]).toEqual([re, v, { kind: "value", value: false }]);
      }
    }
  });
});
