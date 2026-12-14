"use client";

/**
 * 툴바 아이콘 단추 — 흐름 툴바(`FlowToolbar`)·디버그 툴바(`DebugToolbar`)·찾기 위젯(`FindWidget`)이 함께 쓴다.
 * shared `react-flow` 의 `ToolButton` 을 룰 세트 편집기 클래스 접두 `rsf` 로 쓴다(화면 리팩토링 2026-12 R2 — 예전 사본을 걷어 냄).
 * 클래스(`rsf-tip`·`rsf-tool-btn`)와 크기·툴팁 규칙은 예전과 같다. 규칙은 shared `toolCss("rsf")` 가 넣는다.
 */
import {
  ToolButton as SharedToolButton,
  type ToolButtonProps as SharedToolButtonProps,
} from "@dk-oasis/shared/react-flow";

export type ToolButtonProps = Omit<SharedToolButtonProps, "classPrefix">;

export function ToolButton(props: ToolButtonProps) {
  return <SharedToolButton classPrefix="rsf" {...props} />;
}
