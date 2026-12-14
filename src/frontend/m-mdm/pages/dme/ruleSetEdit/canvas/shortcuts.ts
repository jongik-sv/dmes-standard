/**
 * 캔버스 단축키 디스패처(3단계 계획 P3) — 캔버스에 초점이 있을 때 page 가 onKeyDown 에서 한 번 부른다. 입력 칸이면 무시하고,
 * 그 모드에 손잡이가 있는 키만 preventDefault·stopPropagation 한다(나머지는 브라우저·포털 동작 그대로, 스펙 §2).
 * Ctrl/Cmd+F(`find`)는 찾기 위젯을 연다. 위젯 안의 Enter·Shift+Enter·Esc·Ctrl/Cmd+F 는 위젯(`FindWidget`)이 받고 여기로 오지 않는다(도움말 표에만 있다).
 * 판정은 shared `react-flow` 의 표 방식 `shortcutOf`·`dispatchShortcut` 이 한다(화면 리팩토링 2026-12 R2 — 예전 사본을 걷어 냄).
 * 이 파일은 키 표(공통 `CANVAS_SHORTCUTS` + 디버그·정렬·이동 키)와 도움말 표만 둔다. 키 동작은 예전과 같다.
 */
import {
  CANVAS_SHORTCUTS,
  dispatchShortcut as sharedDispatch,
  shortcutOf as sharedShortcutOf,
  type CanvasShortcutId,
  type KeyLike,
  type ShortcutBinding,
  type ShortcutHandlers as SharedShortcutHandlers,
} from "@dk-oasis/shared/react-flow";

import type { FlowMode } from "../state/useRuleSetEdit";

// UNHANDLED 는 shared 디스패처가 같은 Symbol 로 비교하므로 반드시 shared 것을 다시 내보낸다.
export { UNHANDLED, isMacPlatform, isShown, isTypingTarget } from "@dk-oasis/shared/react-flow";
export type { KeyLike } from "@dk-oasis/shared/react-flow";

export type ShortcutId =
  | CanvasShortcutId
  | "continue" | "stop" | "step" | "stepBack" | "breakpoint"
  | "alignLeft" | "alignHCenter" | "alignRight" | "alignTop" | "alignVCenter" | "alignBottom" | "distributeH" | "distributeV"
  | "nudgeLeft" | "nudgeRight" | "nudgeUp" | "nudgeDown" | "nudgeLeftBig" | "nudgeRightBig" | "nudgeUpBig" | "nudgeDownBig";
export type ShortcutHandlers = SharedShortcutHandlers<ShortcutId>;

/**
 * 룰 세트 편집기 키 표 — 공통 키(되돌리기·복사·찾기·화면 맞춤·삭제·Esc …) 뒤에 디버그·정렬·이동 키를 잇는다.
 * Alt(⌥)+물리 키 → 정렬·간격(Figma 와 같다, Mac Option+글자는 e.key 가 바뀌므로 code 로 본다). 화살표 → 1px, Shift+화살표 → 10px.
 */
export const RULE_SET_SHORTCUTS: readonly ShortcutBinding<ShortcutId>[] = [
  ...CANVAS_SHORTCUTS,
  { id: "alignLeft", code: "KeyA", alt: true },
  { id: "alignRight", code: "KeyD", alt: true },
  { id: "alignTop", code: "KeyW", alt: true },
  { id: "alignBottom", code: "KeyS", alt: true },
  { id: "alignHCenter", code: "KeyH", alt: true },
  { id: "alignVCenter", code: "KeyV", alt: true },
  { id: "distributeH", code: "KeyH", alt: true, shift: true },
  { id: "distributeV", code: "KeyV", alt: true, shift: true },
  { id: "nudgeLeft", key: "ArrowLeft" },
  { id: "nudgeLeftBig", key: "ArrowLeft", shift: true },
  { id: "nudgeRight", key: "ArrowRight" },
  { id: "nudgeRightBig", key: "ArrowRight", shift: true },
  { id: "nudgeUp", key: "ArrowUp" },
  { id: "nudgeUpBig", key: "ArrowUp", shift: true },
  { id: "nudgeDown", key: "ArrowDown" },
  { id: "nudgeDownBig", key: "ArrowDown", shift: true },
  { id: "continue", key: "F5" },
  { id: "stop", key: "F5", shift: true },
  { id: "step", key: "F10" },
  { id: "stepBack", key: "F10", shift: true },
  { id: "breakpoint", key: "F9" },
];

export function shortcutOf(e: KeyLike, mac: boolean): ShortcutId | null {
  return sharedShortcutOf(e, mac, RULE_SET_SHORTCUTS);
}

export function dispatchShortcut(
  e: KeyLike & { preventDefault(): void; stopPropagation(): void },
  handlers: ShortcutHandlers,
  mac: boolean,
): boolean {
  return sharedDispatch(e, handlers, mac, RULE_SET_SHORTCUTS);
}

/**
 * 도움말 표에만 있는 포인터 조작(S1) — 키 디스패처가 받지 않는다. 영역 선택·화면 이동·확대는 React Flow 내장 처리(props)이고,
 * Alt+끌기 공간 넓히기와 노드 Alt+끌기 스냅 끄기(G1)는 캔버스가 포인터 이벤트의 altKey 로 본다(새 keydown 처리 없음).
 */
export type GestureId = "boxSelect" | "spaceDrag" | "snapOff" | "pan" | "zoom" | "handDrag";
/** 찾기 위젯 안의 키(2026-10-01) — 디스패처가 아니라 위젯(`FindWidget`)이 받는다. 도움말 표에만 있다. */
export type FindKeyId = "findNext" | "findClose";

/** 도움말 표(툴바 [?], Task 8 이 그린다). */
export const SHORTCUT_HELP: readonly { id: ShortcutId | GestureId | FindKeyId; win: string; mac: string; label: string; modes: readonly FlowMode[] }[] = [
  { id: "undo", win: "Ctrl+Z", mac: "⌘Z", label: "되돌리기", modes: ["edit"] },
  { id: "redo", win: "Ctrl+Shift+Z · Ctrl+Y", mac: "⌘⇧Z · ⌘Y", label: "다시 하기", modes: ["edit"] },
  { id: "delete", win: "Delete · Backspace", mac: "⌫ · Delete", label: "선택 삭제(여럿 고르면 고른 노드·메모·그룹·선 모두 · 고른 꺾는 점이 있으면 그 점)", modes: ["edit"] },
  { id: "copy", win: "Ctrl+C", mac: "⌘C", label: "복사", modes: ["edit"] },
  { id: "paste", win: "Ctrl+V", mac: "⌘V", label: "고른 선에 붙여넣기", modes: ["edit"] },
  { id: "duplicate", win: "Ctrl+D", mac: "⌘D", label: "복제", modes: ["edit"] },
  { id: "find", win: "Ctrl+F", mac: "⌘F", label: "노드 찾기 — 캔버스 오른쪽 위 찾기 위젯을 연다(열려 있으면 찾을 글을 전체 선택)", modes: ["view", "edit", "debug"] },
  { id: "findNext", win: "Enter · Shift+Enter", mac: "Enter · ⇧Enter", label: "찾기 위젯에서 다음 · 이전 결과", modes: ["view", "edit", "debug"] },
  { id: "findClose", win: "Esc(찾기 위젯)", mac: "Esc(찾기 위젯)", label: "찾기 위젯 닫기 — 캔버스로 돌아간다(찾을 글·옵션은 남는다)", modes: ["view", "edit", "debug"] },
  { id: "fitView", win: "Shift+1", mac: "⇧1", label: "화면 맞춤 — 흐름도 전체를 화면에 맞춘다", modes: ["view", "edit", "debug"] },
  { id: "fitSelection", win: "Shift+2", mac: "⇧2", label: "고른 것으로 이동 — 고른 노드·메모·그룹(선이면 양 끝 노드)을 화면 가운데에 크게 보인다", modes: ["view", "edit", "debug"] },
  { id: "escape", win: "Esc", mac: "Esc", label: "선택 해제·메뉴 닫기(다른 도구를 골랐으면 먼저 기본 도구로 돌아간다)", modes: ["view", "edit", "debug"] },
  { id: "continue", win: "F5", mac: "fn+F5", label: "계속(다음 중단점까지)", modes: ["debug"] },
  { id: "stop", win: "Shift+F5", mac: "fn+⇧F5", label: "중지(디버그를 끝내고 실행 전으로)", modes: ["debug"] },
  { id: "step", win: "F10", mac: "fn+F10", label: "한 단계", modes: ["debug"] },
  { id: "stepBack", win: "Shift+F10", mac: "fn+⇧F10", label: "이전 단계", modes: ["debug"] },
  { id: "breakpoint", win: "F9", mac: "fn+F9", label: "고른 노드 중단점", modes: ["debug"] },
  { id: "alignLeft", win: "Alt+A · Alt+D", mac: "⌥A · ⌥D", label: "왼쪽·오른쪽 맞춤(고른 것 2개 이상)", modes: ["edit"] },
  { id: "alignTop", win: "Alt+W · Alt+S", mac: "⌥W · ⌥S", label: "위·아래 맞춤(고른 것 2개 이상)", modes: ["edit"] },
  { id: "alignHCenter", win: "Alt+H · Alt+V", mac: "⌥H · ⌥V", label: "가로·세로 가운데 맞춤(고른 것 2개 이상)", modes: ["edit"] },
  { id: "distributeH", win: "Alt+Shift+H · Alt+Shift+V", mac: "⌥⇧H · ⌥⇧V", label: "가로·세로 간격 고르게(고른 것 3개 이상)", modes: ["edit"] },
  { id: "nudgeLeft", win: "←↑→↓ · Shift+←↑→↓", mac: "←↑→↓ · ⇧←↑→↓", label: "고른 것을 1px · 10px 옮기기", modes: ["edit"] },
  { id: "boxSelect", win: "끌기(빈 곳)", mac: "끌기(빈 곳)", label: "영역 선택(상자에 걸친 노드·메모) — 도구 상자 [영역 선택] 일 때", modes: ["edit"] },
  { id: "spaceDrag", win: "Alt+끌기(빈 곳)", mac: "⌥+끌기(빈 곳)", label: "공간 넓히기·줄이기(도구 상자 [공간] 과 같다)", modes: ["edit"] },
  { id: "handDrag", win: "끌기(빈 곳, [손])", mac: "끌기(빈 곳, [손])", label: "화면 이동 — 도구 상자 [손] 일 때(보기·디버그 기본)", modes: ["view", "edit", "debug"] },
  { id: "snapOff", win: "Alt+끌기(노드·메모)", mac: "⌥+끌기(노드·메모)", label: "끌 때 맞춤 안내선·스냅 끄기", modes: ["edit"] },
  { id: "pan", win: "스페이스+끌기", mac: "스페이스+끌기", label: "화면 이동(가운데 버튼 끌기·두 손가락 스크롤도 된다)", modes: ["edit"] },
  { id: "zoom", win: "Ctrl+휠 · 핀치", mac: "⌘+휠 · 핀치", label: "확대·축소", modes: ["edit"] },
];
