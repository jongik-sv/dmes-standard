/** @vitest-environment happy-dom */
/** 「권한 이력」 창 — 다른 프로그램(사용자 관리·인사 연동)이 남긴 줄도 이름으로 보인다. JSX 없이 createElement 로 쓴다. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MantineProvider } from "@mantine/core";
import { HistoryModal } from "./DraftModals";
import type { BenchIndex } from "./model";
import type { PermBenchApi } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Col = { key: string; header: string; render?: (v: unknown, r: Record<string, unknown>) => unknown };
type GridProps = { ariaLabel: string; columns: Col[]; data: Record<string, unknown>[]; onRowClick?: (r: Record<string, unknown>) => void };

// 그리드는 칸 글만 표로 그린다
vi.mock("@dk-oasis/shared/grid", () => ({
  AgDataGrid: ({ ariaLabel, columns, data, onRowClick }: GridProps) =>
    createElement("table", { "aria-label": ariaLabel }, createElement("tbody", null, data.map((r, i) =>
      createElement("tr", { key: i, onClick: () => onRowClick?.(r) }, columns.map((c) =>
        createElement("td", { key: c.key }, String((c.render ? c.render(r[c.key], r) : r[c.key]) ?? ""))))))),
}));

const base = {
  userById: new Map([["u1", { USER_NM: "사용자1" }]]), groupById: new Map([["G1", { ROLE_GROUP_NM: "생산" }]]), roleById: new Map(),
  teams: { deptNames: new Map([["A", "팀A"]]), rowById: new Map([["UT1", { USER_ID: "u1", DEPT_CD: "A", DEPT_NM: "팀A" }]]) },
} as unknown as BenchIndex;

const line = (SEQ_NO: number, TARGET_TP: string, KEY1: string, KEY2: string | null, OP_TP: string, BEFORE_VAL: string | null, AFTER_VAL: string | null) =>
  ({ APPLY_ID: "H1", SEQ_NO, TARGET_TP, KEY1, KEY2, OP_TP, BEFORE_VAL, AFTER_VAL });

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
});
const cells = (label: string) =>
  [...document.querySelectorAll(`table[aria-label="${label}"] tr`)].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent));

describe("권한 이력 창", () => {
  it("사용자 관리가 남긴 역할 그룹·팀 소속 줄과 작업대가 남긴 팀 소속 줄을 이름으로 보인다", async () => {
    const api = {
      searchHistory: async () => ({ his: [{ APPLY_ID: "H1", APPLY_USER_ID: "boss", APPLY_AT: "2026-12-16 10:00:00", APPLY_MEMO: "[사용자 관리] 퇴직 처리", CHANGE_CNT: 4, GAIN_USER_CNT: -1, LOSE_USER_CNT: -1 }] }),
      searchHistoryDtl: async () => ({ dtl: [
        line(1, "USER_GRP", "u1", "G1", "DEL", "Y", "N"),
        line(2, "USER_TEAM", "u1", "A", "UPD", "TP=MAIN|START=2026-01-01|END=|RSN=", "TP=MAIN|START=2026-01-01|END=2026-12-16|RSN="),
        line(3, "USER_TEAM", "u1", "Z9", "ADD", null, "TP=MAIN|START=2026-12-16|END=|RSN="),
        line(4, "USER_TEAM", "UT1", null, "UPD", "END=|RSN=", "END=2026-12-16|RSN=보안"),
      ] }),
    } as unknown as PermBenchApi;
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(createElement(MantineProvider, null, createElement(HistoryModal, { api, base, onClose: () => {} })));
    });
    expect(document.body.textContent).toContain("권한 이력");
    expect(document.body.textContent).not.toContain("적용 이력");

    const his = cells("권한 이력");
    expect(his).toHaveLength(1);
    expect(his[0]).toContain("[사용자 관리] 퇴직 처리");
    expect(his[0].filter((x) => x === "-")).toHaveLength(2); // 얻는 사람 · 잃는 사람은 세지 않았다

    await act(async () => {
      document.querySelector<HTMLElement>('table[aria-label="권한 이력"] tr')!.click();
    });
    const rows = cells("권한 이력 줄").map((r) => r.slice(-6));
    expect(rows[0].slice(0, 4)).toEqual(["사람 ↔ 그룹", "뺌", "사용자1 (u1)", "생산 (G1)"]);
    expect(rows[1]).toEqual(["팀 소속", "바꿈", "사용자1 (u1)", "팀A (A)", "주 팀 · 시작일 2026-01-01 · 상시", "주 팀 · 시작일 2026-01-01 · 종료일 2026-12-16"]);
    expect(rows[2].slice(2)).toEqual(["사용자1 (u1)", "Z9", "", "주 팀 · 시작일 2026-12-16 · 상시"]); // 이름을 모르는 부서는 코드
    expect(rows[3].slice(2)).toEqual(["사용자1 · 팀A", "", "상시", "종료일 2026-12-16 · 사유 보안"]);
  });
});
