/**
 * role-dedup 3단계 F3b — 창 보조 계산(남길 쪽·초안 겹침·부분 검사). clean.ts 순수 함수는 역할 관리(commRoleMng)가 쓴다.
 * 작업대 합치기·나누기 창(MergeModal · SplitModal)은 5단계 W5 에서 지웠다 — 역할 관리에서 정리한다.
 */
import { describe, expect, it } from "vitest";
import { checkSplitParts, overlapText, pickKeep, splitPartsOk, type SplitPartInput } from "./clean";
import { EMPTY_DRAFT, putChange, roleAddRow } from "./draft";

const part = (p: Partial<SplitPartInput>): SplitPartInput => ({ roleId: "X_1", reuse: false, roleNm: "조업 담당", roleDesc: "열 글자 넘는 목적 설명", perms: [], ...p });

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
