// AI 도우미 버튼 권한(D48) — 사람 버튼 권한과 따로, myButtonEndpoints 행의 aiYn 으로 정한다.
import { describe, expect, it } from "vitest";
import { canDoAiButton, canDoButton, type ButtonRbacRow, type ButtonRbacState } from "../../src/portal-shell/use-user-button-rbac";

const row = (objId: string, action: string, aiYn?: "Y" | "N"): ButtonRbacRow => ({ objId, action, endpoint: "/x", httpMethod: "POST", ...(aiYn ? { aiYn } : {}) });
const state = (rows: ButtonRbacRow[], over: Partial<ButtonRbacState> = {}): ButtonRbacState => ({
  rows,
  isLoading: false,
  isSysadmin: false,
  errorMessage: null,
  userId: "u1",
  ...over,
});

describe("canDoAiButton", () => {
  const s = state([row("notice", "search", "Y"), row("notice", "save", "N"), row("notice", "delete")]);

  it("ai_no_objid: 권한 코드 없는 단추(objId 없음)는 지금처럼 허용한다", () => {
    expect(canDoAiButton(s, undefined, "save")).toBe(true);
    expect(canDoAiButton(s, "", undefined)).toBe(true);
  });

  it("ai_no_action: objId 가 있는데 action 이 없으면 canDoButton 과 같이 막는다", () => {
    expect(canDoAiButton(s, "notice", undefined)).toBe(false);
  });

  it("ai_yes_no: 그 (objId, action) 행이 있고 aiYn 이 N 이 아니면 허용, N 이면 막는다 — 사람 권한은 그대로", () => {
    expect(canDoAiButton(s, "notice", "search")).toBe(true);
    expect(canDoAiButton(s, "notice", "save")).toBe(false);
    expect(canDoButton(s, "notice", "save")).toBe(true);
  });

  it("ai_missing_yn_is_yes: aiYn 이 없는 행(옛 서버)은 Y 로 본다", () => {
    expect(canDoAiButton(s, "notice", "delete")).toBe(true);
  });

  it("ai_no_row: 행이 없으면(사람 권한도 없음) 막는다. 다른 objId 의 행은 쓰지 않는다", () => {
    expect(canDoAiButton(s, "notice", "excel")).toBe(false);
    expect(canDoAiButton(s, "board", "search")).toBe(false);
  });

  it("ai_action_case: 액션 코드는 대소문자를 가리지 않는다", () => {
    expect(canDoAiButton(s, "notice", "SEARCH")).toBe(true);
    expect(canDoAiButton(state([row("notice", "SAVE", "N")]), "notice", "save")).toBe(false);
  });

  it("ai_sysadmin: SYSADMIN 은 AI 도 전부 누른다", () => {
    expect(canDoAiButton(state([row("*", "*", "Y")], { isSysadmin: true }), "notice", "save")).toBe(true);
    expect(canDoAiButton(state([], { isSysadmin: true }), "notice", "save")).toBe(true);
  });

  it("ai_wildcard_action: 같은 objId 의 action `*` 행(break-glass)은 canDoButton 과 같이 통과 — 그 행의 aiYn 을 따른다", () => {
    expect(canDoAiButton(state([row("notice", "*", "Y")]), "notice", "save")).toBe(true);
    expect(canDoAiButton(state([row("notice", "*")]), "notice", "save")).toBe(true);
    expect(canDoAiButton(state([row("notice", "*", "N")]), "notice", "save")).toBe(false);
    expect(canDoAiButton(state([row("board", "*", "Y")]), "notice", "save")).toBe(false);
  });

  it("ai_loading: 불러오는 중이면 막는다", () => {
    expect(canDoAiButton(state([row("notice", "search", "Y")], { isLoading: true }), "notice", "search")).toBe(false);
  });
});
