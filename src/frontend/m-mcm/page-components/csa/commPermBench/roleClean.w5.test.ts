/** @vitest-environment happy-dom */
/** 5단계 W5 — 작업대 합치기·나누기 창 대신 「역할 관리에서 정리」 바로 가기(역할 칸 · 정리 대상 보고서). JSX 없이 createElement 로 쓴다. */
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { createMockPermBenchApi, MOCK_ROLE_SIMILAR } from "./bench.fixture";
import { pickKeep } from "./clean";
import { indexBench, type BenchIndex } from "./model";
import { BenchContext } from "./parts";
import { RoleAllCol } from "./RoleCol";
import { SimilarReportModal } from "./SimilarReportModal";
import { PERM_SYSADMIN_ROLE_ID } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const openRoleClean = vi.fn();
vi.mock("./nav", async (orig) => ({ ...(await orig<object>()), openRoleClean: (id: string) => openRoleClean(id) }));
// 보고서 표는 「정리」 칸만 그 줄 값으로 그린다(그리드 자체는 이 시험의 대상이 아니다)
vi.mock("@dk-oasis/shared/grid", () => ({
  AgDataGrid: ({ ariaLabel, columns, data }: { ariaLabel: string; columns: { key: string; render?: (v: unknown, r: Record<string, unknown>) => ReactNode }[]; data: Record<string, unknown>[] }) =>
    createElement(
      "div",
      { "aria-label": ariaLabel },
      ...data.map((r, i) => createElement("div", { key: i }, ...columns.filter((c) => c.key === "_act").map((c) => c.render?.(undefined, r)))),
    ),
}));

let root: Root | null = null;
let host: HTMLDivElement;
beforeEach(() => {
  openRoleClean.mockClear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host.remove();
});

const render = async (el: ReactNode, bench?: BenchIndex, canLink = true) => {
  const inner = bench ? createElement(BenchContext.Provider, { value: { bench, base: bench, canLink, isSysadmin: true } }, el) : el;
  await act(async () => root!.render(createElement(DmesUiProvider, null, inner)));
  await act(async () => undefined); // 지연 자료 반영
};
const buttons = (text: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].filter((b) => b.textContent?.trim() === text);

describe("역할 관리에서 정리 바로 가기(W5)", () => {
  it("역할 칸: 고른 역할로 역할 관리를 열고, 3단계 전(링크 없음)이면 흐리게 + 이유", async () => {
    const bench = indexBench(await createMockPermBenchApi().searchBench({}));
    const role = bench.roles.find((r) => r.ROLE_ID !== PERM_SYSADMIN_ROLE_ID)!;
    const col = createElement(RoleAllCol, { roleId: role.ROLE_ID, canEdit: false, onSelect: () => undefined });
    await render(col, bench);
    const [btn] = buttons("역할 관리에서 정리");
    // 링크라 편집 권한(canEdit)과 상관없이 쓸 수 있다
    expect(btn.disabled).toBe(false);
    await act(async () => btn.click());
    expect(openRoleClean).toHaveBeenCalledWith(role.ROLE_ID);

    await render(col, bench, false);
    const [off] = buttons("역할 관리에서 정리");
    expect(off.disabled).toBe(true);
    expect(off.closest(".pb-why")?.getAttribute("title")).toContain("3단계");
  });

  it("보고서: 비슷한 역할 줄은 받은 사람 적은 쪽(없앨 쪽)을, 대부분 포함 줄은 작은 역할을 넘긴다. 합치기·나누기 창은 띄우지 않는다", async () => {
    const onClean = vi.fn();
    const api = { searchRoleSimilar: vi.fn(async () => structuredClone(MOCK_ROLE_SIMILAR)), compareRoles: vi.fn() };
    await render(createElement(SimilarReportModal, { api, opened: true, onClose: () => {}, onCompare: () => {}, onClean }));
    expect(document.body.textContent).not.toContain("나누기 초안");
    // 절마다 줄 버튼을 모두 눌러 넘긴 역할 모음을 본다(보고서는 줄을 정렬한다)
    const clicked = async (section: string) => {
      onClean.mockClear();
      for (const b of document.querySelectorAll<HTMLButtonElement>(`[data-testid="report-${section}"] button`)) {
        if (b.textContent?.trim() === "역할 관리에서 정리") await act(async () => b.click());
      }
      return new Set(onClean.mock.calls.map((c) => c[0] as string));
    };
    const D = MOCK_ROLE_SIMILAR;
    expect(await clicked("pairs")).toEqual(new Set(D.pairs.map((p) => pickKeep(p.ROLE_A, p.ROLE_B, p.USER_CNT_A, p.USER_CNT_B).retire)));
    expect(await clicked("contains")).toEqual(new Set(D.contains.map((c) => c.SMALL_ROLE_ID)));
    expect(await clicked("noUser")).toEqual(new Set(D.noUser.map((r) => r.ROLE_ID)));
  });
});
