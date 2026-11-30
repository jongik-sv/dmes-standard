/** @vitest-environment happy-dom */
/** 초안 영향 ②④ 표시와 적용 창 잠금·사유(role-dedup F23). JSX 없이 createElement 로 쓴다. */
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MantineProvider } from "@mantine/core";
import { ImpactBlock } from "./DraftParts";
import { ApplyModal } from "./DraftModals";
import { BenchContext, type BenchCtx } from "./parts";
import { setLink, setPerm, EMPTY_DRAFT } from "./draft";
import type { BenchIndex } from "./model";
import type { SimCheckRow } from "./types";
import type { ImpactResult } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// 그리드는 이 시험의 대상이 아니다
vi.mock("@dk-oasis/shared/grid", () => ({ AgDataGrid: () => null }));

const row = (p: Partial<SimCheckRow>): SimCheckRow => ({
  ROLE_ID: "R_NEW", VERDICT: "WARN", REASON_CD: "PLUS", SIM_ROLE_ID: "R_BASE", SAME_PCT: 84, SCREEN_PCT: 80, CONTAIN_PCT: 100, DIFF_CNT: 2,
  PLUS_BASE_ROLE_ID: "R_BASE", PLUS_OBJECT_IDS: "O1,O2", ALT_ROLE_IDS: "R_ADD", ...p,
});

const idx = {
  userById: new Map(), groupById: new Map([["G1", { ROLE_GROUP_NM: "생산" }]]),
  roleById: new Map([["R_NEW", { ROLE_NM: "새 담당" }], ["R_BASE", { ROLE_NM: "담당" }]]),
  userGroups: new Map(), groupRoles: new Map([["G1", ["R_NEW"]]]), roleGroups: new Map([["R_NEW", ["G1"]]]),
} as unknown as BenchIndex;
const ctx: BenchCtx = { bench: idx, base: idx, canLink: true, isSysadmin: false };

const impactOf = (similar?: SimCheckRow[]) =>
  ({ summary: [{ GAIN_USER_CNT: 0, LOSE_USER_CNT: 0, SCREEN_CNT: 0 }], impacts: [], ...(similar ? { similar } : {}) }) as ImpactResult;

let root: Root | null = null;
const render = async (el: ReactElement) => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(createElement(MantineProvider, null, createElement(BenchContext.Provider, { value: ctx }, el)));
  });
};
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
});

describe("초안 영향 ②④", () => {
  const block = (impact: ImpactResult, onRecommend?: (r: SimCheckRow) => void) =>
    createElement(ImpactBlock, {
      changes: setLink(EMPTY_DRAFT, "USER_GRP", "u1", "G1", true, false), impact, impactLoading: false, pending: false, canEdit: true,
      basePerms: new Map(), userId: null, onRevert: () => {}, onSelectUser: () => {}, onRecommend,
    });

  it("similar 의 ②④ 줄을 보이고 「권장안으로 변경」은 그 줄을 넘긴다. 추가 역할이 없으면 안내만", async () => {
    const onRecommend = vi.fn();
    const near = row({ ROLE_ID: "R_X", REASON_CD: "NEAR", SAME_PCT: 92, PLUS_BASE_ROLE_ID: null });
    const noAlt = row({ ROLE_ID: "R_Y", ALT_ROLE_IDS: "" });
    await render(block(impactOf([near, row({}), noAlt]), onRecommend));
    expect(document.body.textContent).toContain("권한 일치율 92.0%");
    expect(document.body.textContent).toContain("「새 담당」 = 기존 역할 「담당」 + 화면 2개");
    expect(document.body.textContent).toContain("추가 역할 없음 — 2단계");
    await act(async () => button("권장안으로 변경")!.click());
    expect(onRecommend).toHaveBeenCalledWith(row({}));
  });

  it("되돌릴 초안 퍼미션 줄이 있으면 줄 수를 보이고 확인한 뒤에 넘긴다", async () => {
    const onRecommend = vi.fn();
    const changes = setPerm(EMPTY_DRAFT, "R_NEW", "O1", ["search"], [], { has: false, btn: [], popup: [], allowedBtn: ["search"], allowedPopup: [], readBtn: [] });
    await render(createElement(ImpactBlock, {
      changes, impact: impactOf([row({})]), impactLoading: false, pending: false, canEdit: true,
      basePerms: new Map(), userId: null, onRevert: () => {}, onSelectUser: () => {}, onRecommend,
    }));
    await act(async () => button("권장안으로 변경")!.click());
    expect(document.body.textContent).toContain("역할 「새 담당」의 초안 변경 1줄을 되돌립니다");
    expect(onRecommend).not.toHaveBeenCalled();
    await act(async () => button("되돌리고 변경")!.click());
    expect(onRecommend).toHaveBeenCalledWith(row({}));
  });

  it("similar 가 없는 서버면 아무것도 보이지 않는다", async () => {
    await render(block(impactOf()));
    expect(document.body.textContent).not.toContain("비슷한 역할");
    expect(document.body.textContent).not.toContain("기존 역할");
  });
});

describe("적용 창 유사 역할 점검", () => {
  const modal = (similar: SimCheckRow[], onApply = vi.fn(async () => ({ kind: "done" as const }))) =>
    createElement(ApplyModal, { count: 1, impact: impactOf(similar), impactLoading: false, onClose: () => {}, onApply });
  const type = async (label: string, value: string) => {
    const el = document.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${label}"]`)!;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      set.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  it("BLOCK 이면 적용을 잠그고 이유를 보인다", async () => {
    await render(modal([row({ VERDICT: "BLOCK", REASON_CD: "SAME", SAME_PCT: 100 })]));
    expect(button("적용")!.disabled).toBe(true);
    expect(document.body.textContent).toContain("권한이 같은 역할이 있어 적용할 수 없습니다");
  });

  it("WARN 이면 사유 5자부터 적용하고 사유를 넘긴다", async () => {
    const onApply = vi.fn(async () => ({ kind: "done" as const }));
    await render(modal([row({})], onApply));
    await type("유사 역할 사유", "네글자임");
    expect(button("적용")!.disabled).toBe(true);
    await type("유사 역할 사유", "업무가 다름");
    await act(async () => button("적용")!.click());
    expect(onApply).toHaveBeenCalledWith("", "N", "업무가 다름");
  });
});
