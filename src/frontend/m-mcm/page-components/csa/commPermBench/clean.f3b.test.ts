/** @vitest-environment happy-dom */
/** role-dedup 3단계 F3b — 창 보조 계산(남길 쪽·초안 겹침·부분 검사)과 합치기·나누기 창 동작. JSX 없이 createElement 로 쓴다. */
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MantineProvider } from "@mantine/core";
import { checkSplitParts, overlapText, pickKeep, splitPartsOk, type SplitPartInput } from "./clean";
import { EMPTY_DRAFT, draftRows, putChange, roleAddRow } from "./draft";
import { MergeModal } from "./MergeModal";
import { SplitModal } from "./SplitModal";
import type { MergePlanResult, SplitPlanResult } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const part = (p: Partial<SplitPartInput>): SplitPartInput => ({ roleId: "X_1", reuse: false, roleNm: "조업 담당", roleDesc: "열 글자 넘는 목적 설명", roleKindTp: "B", perms: [], ...p });

describe("창 보조 계산", () => {
  it("남길 쪽 = 받는 사람이 많은 쪽(같으면 A), 초안이 그 역할을 고쳤으면 창을 열지 않는다", () => {
    expect(pickKeep("A", "B", 5, 9)).toEqual({ keep: "B", retire: "A" });
    expect(pickKeep("A", "B", 9, 9)).toEqual({ keep: "A", retire: "B" });
    expect(overlapText(EMPTY_DRAFT, ["A"])).toBeNull();
    expect(overlapText(putChange(EMPTY_DRAFT, roleAddRow("A", { roleNm: "a", roleDesc: "열 글자 넘는 목적 글" })), ["A"])).toContain("초안");
  });
  it("나누기 부분 검사: 새 부분만, 이미 있는 ID·같은 계획 안 중복·짧은 목적은 막고 금지어 이름은 경고만", () => {
    const checks = checkSplitParts([part({}), part({ roleId: "x_1", roleNm: "조업 복사" }), part({ roleId: "R_OLD", reuse: true }), part({ roleId: "X_3", roleDesc: "짧음" })], ["R_EXIST"]);
    expect(checks[0]).toEqual({});
    expect(checks[1].roleId).toContain("이미 있는");
    expect(checks[1].nameWarn).toContain("복사");
    expect(checks[2]).toEqual({});
    expect(checks[3].roleDesc).toContain("10자");
    expect(splitPartsOk([checks[0], checks[2]])).toBe(true);
    expect(splitPartsOk(checks)).toBe(false);
    expect(checkSplitParts([part({ roleId: "R_EXIST" })], ["r_exist"])[0].roleId).toBeTruthy();
  });
});

const mergePlan: MergePlanResult = {
  summary: [{ KEEP_ROLE_ID: "A", RETIRE_ROLE_ID: "B", GROUP_CNT: 1, GROUP_HAVE_KEEP_CNT: 0, KEEP_ONLY_GAIN_USER_CNT: 2, DATA_PERM_YN: "N" }],
  groups: [{ ROLE_GROUP_ID: "G1", HAS_KEEP_YN: "N" }],
  onlyRetire: [{ OBJECT_ID: "o1", OBJECT_NM: "화면1", FOLDER_PATH: "냉연 › 조업", BTN_PERM: "search,save", POPUP_PERM: "", REGISTER_YN: "Y", ADD_GAIN_USER_CNT: 4, DROP_LOSE_USER_CNT: 3 }],
};
const splitPlan = (block: SplitPlanResult["summary"][number]["BLOCK_CD"]): SplitPlanResult => ({
  summary: [{ ROLE_ID: "X", SPLIT_TP: "FOLDER", GROUP_CNT: 1, USER_CNT: 3, BLOCK_CD: block, DATA_PERM_YN: "N", LOST_TOKENS: block === "LOSS" ? "o9:save" : null }],
  parts: block === "ONE_PART" ? [] : [
    { PART_NO: 1, SUGGEST_ID: "X_1", SUGGEST_NM: "조업 담당", ROLE_KIND_TP: "B", FOLDER_ID: "f1", FOLDER_PATH: "냉연 › 조업", REUSE_ROLE_ID: null, STANDARD_ROLE_ID: null },
    { PART_NO: 2, SUGGEST_ID: "X_2", SUGGEST_NM: "품질 담당", ROLE_KIND_TP: "B", FOLDER_ID: "f2", FOLDER_PATH: "냉연 › 품질", REUSE_ROLE_ID: null, STANDARD_ROLE_ID: null },
  ],
  partPerms: [{ PART_NO: 1, OBJECT_ID: "o1", OBJECT_NM: "화면1", BTN_PERM: "search", POPUP_PERM: "" }, { PART_NO: 2, OBJECT_ID: "o2", OBJECT_NM: "화면2", BTN_PERM: "search", POPUP_PERM: "" }],
  screens: [],
  groups: [{ ROLE_GROUP_ID: "G1" }],
});

let root: Root | null = null;
const render = async (el: ReactElement) => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(createElement(MantineProvider, null, el));
  });
};
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined;
const names = (id: string) => `[${id}]`;

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
});

describe("합치기 창", () => {
  it("B 에만 있는 화면을 고르기 전엔 잠기고, 고르면 초안 줄을 만드는 함수를 넘긴다", async () => {
    const api = { searchMergePlan: vi.fn(async () => mergePlan), searchRolePerms: vi.fn(async () => ({ perms: [] })) };
    const onConfirm = vi.fn();
    await render(createElement(MergeModal, { api, keepRoleId: "A", retireRoleId: "B", roleName: names, onConfirm, onClose: () => {} }));
    expect(document.body.textContent).toContain("A 에만 있는 권한 때문에");
    expect(button("합치기 초안 만들기")?.disabled).toBe(true);
    const radio = [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find((r) => r.value === "ADD")!;
    await act(async () => {
      radio.click();
    });
    expect(button("합치기 초안 만들기")?.disabled).toBe(false);
    expect(document.body.textContent).toContain("+4명");
    await act(async () => {
      button("합치기 초안 만들기")!.click();
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    const apply = onConfirm.mock.calls[0][0] as (d: typeof EMPTY_DRAFT) => typeof EMPTY_DRAFT;
    expect(draftRows(apply(EMPTY_DRAFT)).map((c) => `${c.TP}|${c.KEY1}|${c.KEY2}|${c.OP}`)).toEqual([
      "GRP_ROLE|G1|B|DEL", "GRP_ROLE|G1|A|ADD", "ROLE_OBJ|A|o1|ADD", "ROLE|B||UPD",
    ]);
  });
});

describe("나누기 창", () => {
  it("계획대로 부분을 보이고 확인하면 나누기 초안 함수를 넘기며, 막힘이면 이유를 보이고 잠근다", async () => {
    const onConfirm = vi.fn();
    await render(createElement(SplitModal, { api: { searchSplitPlan: vi.fn(async () => splitPlan(null)) }, roleId: "X", initialTp: "FOLDER", roleName: names, existingRoleIds: ["R1"], onConfirm, onClose: () => {} }));
    expect(document.body.textContent).toContain("부분 1");
    expect(document.body.textContent).toContain("부분 2");
    expect(button("나누기 초안 만들기")?.disabled).toBe(false);
    await act(async () => {
      button("나누기 초안 만들기")!.click();
    });
    const apply = onConfirm.mock.calls[0][0] as (d: typeof EMPTY_DRAFT) => typeof EMPTY_DRAFT;
    expect(draftRows(apply(EMPTY_DRAFT)).some((c) => c.TP === "ROLE" && c.KEY1 === "X" && c.RETIRE_TP === "SPLIT")).toBe(true);
    act(() => root?.unmount());
    document.body.innerHTML = "";
    await render(createElement(SplitModal, { api: { searchSplitPlan: vi.fn(async () => splitPlan("LOSS")) }, roleId: "X", initialTp: "SCREEN", roleName: names, existingRoleIds: [], onConfirm, onClose: () => {} }));
    expect(document.body.textContent).toContain("o9:save");
    expect(button("나누기 초안 만들기")?.disabled).toBe(true);
  });
});
