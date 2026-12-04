/** help/ 로 옮긴 화면 도움말의 내용 — 장·제목과 물결표 규칙. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** 줄끝을 \n 으로 맞추고(Windows autocrlf) 머리 정보를 뺀 본문. */
const body = (path: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../../../help/${path}`, import.meta.url)), "utf8")
    .replace(/\r\n?/g, "\n")
    .replace(/^---\n[\s\S]*?\n---\n+/, "");

/** 코드 블록(``` 울타리)과 백틱 구간을 지운 글 — 경로·정규식의 물결표는 검사하지 않는다. */
const stripCode = (markdown: string): string => markdown.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
const chapters = (path: string): string[] => body(path).split("\n").filter((l) => /^## /.test(l));

const JOB = "screen/mcm/jobSchedMng";
const WIDGET = "screen/mcm/commWidgetMng";

describe("옮긴 도움말 문서", () => {
  it("목차가 될 장(##)이 충분하다", () => {
    expect(chapters(`${JOB}/user.md`).length).toBeGreaterThanOrEqual(10);
    expect(chapters(`${JOB}/it.md`).length).toBeGreaterThanOrEqual(8);
    expect(chapters(`${WIDGET}/it.md`).length).toBeGreaterThanOrEqual(8);
  });

  it("예약 작업 사용 방법에 「실행기별 설명」 장과 실행기 네 개의 설명이 있다", () => {
    expect(chapters(`${JOB}/user.md`)).toContain("## 실행기별 설명");
    for (const heading of ["### 코드 실행", "### 서비스 실행(BPMN)", "### 쿼리 실행", "### 수집"]) {
      expect(body(`${JOB}/user.md`).split("\n")).toContain(heading);
    }
  });

  it("값 연결 안내는 사용자 편과 관리자·개발자 편으로 나뉜다", () => {
    expect(chapters("widget/rule-calc/user.md")).toEqual(["## 한눈에 보기", "## 1. 사용자 편"]);
    expect(chapters(`${WIDGET}/it-link.md`)).toEqual(["## 2. 관리자 편", "## 3. 개발자 편"]);
  });

  it("업무 규칙의 머리 주석은 옮기지 않았다", () => {
    expect(body("screen/mcm/commPermBench/user.md").startsWith("# 권한 담당자 업무 규칙 — 시나리오별\n")).toBe(true);
  });

  it.each([`${JOB}/user.md`, `${JOB}/it.md`, `${WIDGET}/it.md`, `${WIDGET}/it-link.md`, "widget/rule-calc/user.md"])(
    "%s 에 이스케이프 안 된 물결표 하나(~)가 없다 — 범위는 하이픈, 인용 문구는 \\~(GFM 이 취소선으로 그린다)",
    (path) => {
      const text = stripCode(body(path)).replace(/~~/g, "").replace(/\\~/g, "");
      expect(text.split("\n").filter((l) => l.includes("~"))).toEqual([]);
    }
  );
});
