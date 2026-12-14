"use client";

/**
 * 노드 찾기 위젯(2026-10-01, VS Code·Monaco 찾기 위젯 방식) — 캔버스 감싸개(`rsf-canvas-host`) 안 오른쪽 위에 떠 있는 작은 상자.
 * shared `react-flow` 의 `FindWidget` 을 룰 세트 편집기 문구·클래스 접두 `rsf` 로 쓴다(화면 리팩토링 2026-12 R2 — 예전 사본을 걷어 냄).
 * 동작·문구·data-testid(`flow-find`·`flow-find-widget`·`-case`·`-word`·`-regex`·`-count`·`-prev`·`-next`·`-close`)는 예전과 같다.
 *
 * - 열기: page 가 Ctrl/Cmd+F(캔버스 감싸개의 단축키 디스패처)·툴바 [노드 찾기](`flow-find-open`)로 열고 `focusSeq` 를 올린다 — 올라갈 때마다(처음 열 때 포함)
 *   입력 칸에 초점을 두고 글을 전체 선택한다. 위젯 안에서 누른 Ctrl/Cmd+F 도 위젯이 받아 입력 칸을 다시 선택한다(브라우저 찾기는 막는다).
 * - Enter = 다음, Shift+Enter = 이전. 한글 조합 중(isComposing)이면 무시한다.
 * - Esc: 위젯 안에 초점이 있을 때만 위젯이 받아 닫는다(page 가 초점을 캔버스로 먼저 돌린 뒤 닫는다).
 * - 위젯 안의 키는 캔버스 디스패처로 올려 보내지 않는다(초점이 위젯 단추에 있을 때 Delete 가 노드를 지우지 않게).
 * - 닫아도 글자·옵션은 `useFind`(page)에 남아 다시 열면 그대로 보인다.
 * 규칙(`rsf-find-*`)은 shared `findCss("rsf")` 가 넣는다. 위젯이 열려 있을 때 미니맵을 내리는 규칙만 styles/menu.ts 에 있다.
 */
import type { RefObject } from "react";

import { FindWidget as SharedFindWidget } from "@dk-oasis/shared/react-flow";

import type { FindState } from "../state/useFind";

export interface FindWidgetProps {
  find: FindState;
  inputRef: RefObject<HTMLInputElement | null>;
  /** 올라갈 때마다 입력 칸에 초점을 두고 전체 선택한다(처음 그릴 때 포함). */
  focusSeq: number;
  /** Esc·[닫기] — page 가 초점을 캔버스로 돌리고 위젯을 닫는다. */
  onClose(): void;
  /** Mac 이면 Cmd+F, 아니면 Ctrl+F(디스패처와 같은 판정). */
  mac: boolean;
}

export function FindWidget(props: FindWidgetProps) {
  return (
    <SharedFindWidget
      {...props}
      testId="flow-find"
      label="노드 찾기"
      inputLabel="노드 찾기 — 룰 ID·이름·라벨"
      placeholder="찾기"
      classPrefix="rsf"
    />
  );
}
