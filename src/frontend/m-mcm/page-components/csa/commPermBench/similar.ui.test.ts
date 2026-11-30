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
  roles: [], groups: [],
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
    expect(document.body.textContent).toContain("추가 역할 없음. 줘도 권한이 늘지 않는 기존 추가 역할이 없습니다.");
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

  it("newAddon·groupSame·roleWarn 을 보인다. 그룹이 없으면 안내", async () => {
    await render(block({
      ...impactOf([row({ ALT_ROLE_IDS: "" })]),
      newAddon: [{ ROLE_ID: "R_NEW", BASE_ROLE_ID: "R_BASE", ADDED_OBJECT_IDS: "O1", SUGGEST_ROLE_ID: "R_BASE_ADD", SUGGEST_ROLE_NM: "품목 추가", GROUP_IDS: "" }],
      groupSame: [{ ROLE_GROUP_ID: "G9", SAME_GROUP_ID: "G1" }],
      roleWarn: [{ ROLE_ID: "R_NEW", WARN_CD: "NAME_WORD", DETAIL: "복사" }, { ROLE_ID: "R_NEW", WARN_CD: "FOLDER_MULTI", DETAIL: "기준 › 품목 · 생산 › 계획" }],
    }));
    const text = document.body.textContent ?? "";
    expect(text).toContain("새 추가 역할 제안: 「품목 추가」 R_BASE_ADD · 화면 O1 · 이 역할을 받는 그룹이 없습니다.");
    expect(text).toContain("권한이 동일한 그룹이 이미 있습니다: 「생산」");
    expect(text).toContain("이름에 쓰지 않는 말이 있습니다: 복사");
    expect(text).toContain("메뉴 폴더 2곳 이상입니다: 기준 › 품목 · 생산 › 계획");
  });

  it("「새 추가 역할 만들기」는 제안값을 채운 「역할 추가」 창을 열고, 확인하면 줄과 제안을 넘긴 뒤 닫는다", async () => {
    const onNewAddon = vi.fn(async () => true);
    const addon = { ROLE_ID: "R_NEW", BASE_ROLE_ID: "R_BASE", ADDED_OBJECT_IDS: "O1", SUGGEST_ROLE_ID: "R_BASE_ADD", SUGGEST_ROLE_NM: "품목 추가", GROUP_IDS: "G1" };
    await render(createElement(ImpactBlock, {
      changes: setLink(EMPTY_DRAFT, "USER_GRP", "u1", "G1", true, false), impact: { ...impactOf([row({ ALT_ROLE_IDS: "" })]), newAddon: [addon] },
      impactLoading: false, pending: false, canEdit: true, basePerms: new Map(), userId: null, onRevert: () => {}, onSelectUser: () => {}, onNewAddon,
    }));
    await act(async () => button("새 추가 역할 만들기")!.click());
    const field = (label: string) => document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[aria-label="${label}"]`)!;
    expect([field("역할 ID").value, field("역할 이름").value]).toEqual(["R_BASE_ADD", "품목 추가"]);
    await act(async () => {
      const el = field("역할 목적");
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, "품목 화면만 더하는 추가 역할");
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(document.body.textContent).toContain("더한 화면의 퍼미션은 함께 담깁니다");
    await act(async () => button("초안에 담기")!.click());
    expect(onNewAddon).toHaveBeenCalledWith([expect.objectContaining({ TP: "ROLE", KEY1: "R_BASE_ADD", OP: "ADD", ROLE_KIND_TP: "A" })], addon);
    expect(button("초안에 담기")).toBeUndefined();
  });

  it("새 추가 역할을 담는 중에는 「취소」해도 창이 닫히지 않는다", async () => {
    let done: (ok: boolean) => void = () => {};
    const onNewAddon = vi.fn(() => new Promise<boolean>((r) => (done = r)));
    const addon = { ROLE_ID: "R_NEW", BASE_ROLE_ID: "R_BASE", ADDED_OBJECT_IDS: "O1", SUGGEST_ROLE_ID: "R_BASE_ADD", SUGGEST_ROLE_NM: "품목 추가", GROUP_IDS: "" };
    await render(createElement(ImpactBlock, {
      changes: setLink(EMPTY_DRAFT, "USER_GRP", "u1", "G1", true, false), impact: { ...impactOf([row({ ALT_ROLE_IDS: "" })]), newAddon: [addon] },
      impactLoading: false, pending: false, canEdit: true, basePerms: new Map(), userId: null, onRevert: () => {}, onSelectUser: () => {}, onNewAddon,
    }));
    await act(async () => button("새 추가 역할 만들기")!.click());
    await act(async () => {
      const el = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="역할 목적"]')!;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, "품목 화면만 더하는 추가 역할");
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => button("초안에 담기")!.click());
    await act(async () => button("취소")!.click());
    expect(button("초안에 담기")).toBeDefined();
    await act(async () => done(false));
    await act(async () => button("취소")!.click());
    expect(button("초안에 담기")).toBeUndefined();
  });

  it("retire 줄: 없애는 역할·실패 이유를 보이고, 종류가 있는 실패면 적용 창을 잠근다", async () => {
    const retire = [{ ROLE_ID: "R_NEW", RETIRE_TP: "SPLIT" as const, INTO_ROLE_IDS: "R_BASE", GROUP_CNT: 2, GAIN_USER_CNT: 0, LOSE_USER_CNT: 1, FAIL_CD: "LOSS" as const }];
    const impact = { ...impactOf([]), retire, impacts: [{ USER_ID: "u1", USER_NM: "홍길동", OBJECT_ID: "O1", OBJECT_NM: "품목", GAINED: "", LOST: "save" }] } as ImpactResult;
    await render(block(impact));
    expect(document.querySelector('[data-testid="pb-retire"]')!.textContent).toContain("새 담당 → 담당 로 나눔 · 그룹 2 · 얻는 사람 0 · 잃는 사람 1 적용 불가");
    expect(document.body.textContent).toContain("나누면 잃는 사람이 있어 적용할 수 없습니다");
    await act(async () => root!.render(createElement(MantineProvider, null, createElement(BenchContext.Provider, { value: ctx },
      createElement(ApplyModal, { count: 1, impact, impactLoading: false, onClose: () => {}, onApply: vi.fn() })))));
    expect(button("적용")!.disabled).toBe(true);
    expect(document.body.textContent).toContain("잃는 권한: 홍길동 품목 −save");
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
    await type("적용 사유", "네글자임");
    expect(button("적용")!.disabled).toBe(true);
    await type("적용 사유", "업무가 다름");
    await act(async () => button("적용")!.click());
    expect(onApply).toHaveBeenCalledWith("", "N", "업무가 다름");
  });

  it("폴더 여러 곳·같은 권한 그룹만 있어도 사유 5자를 요구한다. 이름 경고만이면 요구하지 않는다", async () => {
    const onApply = vi.fn(async () => ({ kind: "done" as const }));
    const el = (extra: Partial<ImpactResult>) =>
      createElement(ApplyModal, { count: 1, impact: { ...impactOf([]), ...extra }, impactLoading: false, onClose: () => {}, onApply });
    await render(el({ roleWarn: [{ ROLE_ID: "R_NEW", WARN_CD: "FOLDER_MULTI", DETAIL: "A · B" }], groupSame: [{ ROLE_GROUP_ID: "G9", SAME_GROUP_ID: "G1" }] }));
    expect(document.body.textContent).toContain("「새 담당」 — 메뉴 폴더 2곳 이상: A · B");
    expect(document.body.textContent).toContain("권한이 동일한 그룹 「생산」");
    expect(button("적용")!.disabled).toBe(true);
    await type("적용 사유", "업무가 다름");
    expect(button("적용")!.disabled).toBe(false);
    await act(async () => root!.render(createElement(MantineProvider, null, el({ roleWarn: [{ ROLE_ID: "R_NEW", WARN_CD: "NAME_WORD", DETAIL: "복사" }] }))));
    expect(document.querySelector('textarea[aria-label="적용 사유"]')).toBeNull();
  });
});
