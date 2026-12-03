# ChatPanel

도우미 채팅창이다(`ChatPanel`). 대화 목록, 진행 한 줄과 [멈춤], 확인 카드, 바꾼 값 되돌리기, 입력 칸을 그린다. 대화와 실행 상태는 호출부가 갖는다.

- import: `import { ChatPanel, type ChatPanelItem, type ChatPanelProps, type ChatPanelChange, type ChatPanelConfirm, ChatText, parseChatText, type ChatBlock, type ChatInline, clampChatPanelWidth, CHAT_PANEL_DEFAULT_WIDTH, CHAT_PANEL_MIN_WIDTH, CHAT_PANEL_MAX_WIDTH } from "@dk-oasis/shared/chat-panel";` (CSS import 없음 — 컴포넌트가 자기 `<style>` 을 넣는다)
- 소스: `src/frontend/shared/src/components/chat-panel/ChatPanel.tsx`, `ChatText.tsx`, `chat-text.ts`
- Part B 허용 목록(§1): `chat-panel` OPTIONAL (Part B §18 로 등록).

## 언제 쓰나

- 쓴다: 업무 화면 옆(포털 `PortalShell` 의 `sidePanel`)에서 질문하고, 화면을 조작한 결과와 되돌리기를 함께 보이는 도우미. 예: 포털 「AI 도우미」(`m-mcm/lib/ai-panel`).
- 쓰지 않는다:
  - 홈·도구 창 위젯의 챗봇 → 위젯 유형 `chat`.
  - 짧은 알림·확인 → `message-provider`.
- 제어형이다. `items`·`busyText`·`confirm`·`width` 를 부모가 쥔다. 입력 중인 글만 안에 둔다.
- 답(`kind: "assistant"`)은 `ChatText` 로 그린다. 굵게·목록·표·코드만 알고, HTML·링크·그림은 글자로 보인다. 믿지 않는 글에도 쓸 수 있다.
- `busyText` 가 있으면 보내기를 막고 [멈춤] 을 보인다. 쓰던 글은 남는다.
- Enter 는 보내기, Shift+Enter 는 줄바꿈이다. 한글 조합 중 Enter 는 무시한다.
- 왼쪽 끝을 끌거나 방향 키로 폭을 320~640px 안에서 바꾼다.

## 표준 사용

```tsx
import { useState } from "react";
import { ChatPanel, CHAT_PANEL_DEFAULT_WIDTH, type ChatPanelItem } from "@dk-oasis/shared/chat-panel";

export function Helper({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<ChatPanelItem[]>([]);
  const [width, setWidth] = useState(CHAT_PANEL_DEFAULT_WIDTH);
  return (
    <ChatPanel
      title="AI 도우미"
      items={items}
      emptyText="질문을 입력하세요."
      width={width}
      onWidthChange={setWidth}
      onSend={(text) => setItems((p) => [...p, { id: String(p.length), kind: "user", text }])}
      onStop={() => {}}
      onNew={() => setItems([])}
      onClose={onClose}
      onUndo={() => {}}
    />
  );
}
```

## Props

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `title` / `subtitle` | `string` | — | 머리 제목, 아래 한 줄(대상 화면 등) |
| `items` | `readonly ChatPanelItem[]` | — | 대화. `kind`: `user`·`assistant`·`status`(한 일 한 줄)·`error`·`changes`(바꾼 값)·`code`(접은 코드) |
| `emptyText` | `string` | — | 대화가 없을 때 안내 |
| `busyText` | `string \| null` | — | 진행 중 한 줄. 있으면 보내기를 막는다 |
| `confirm` | `ChatPanelConfirm \| null` = `{ text; onYes; onNo }` | — | 진행 중 묻는 확인 카드 |
| `width` / `onWidthChange` | `number` / `(w) => void` | — | 폭(px). 저장값은 `clampChatPanelWidth` 로 맞춘다 |
| `onSend` / `onStop` / `onNew` / `onClose` | 함수 | — | 보내기(앞뒤 빈칸 없는 글)·멈춤·새 대화·닫기 |
| `onUndo` | `(id) => void` | — | 바꾼 값 되돌리기. 끝나면 그 항목에 `undone: true`(와 `note`)를 준다 |
| `onRetry` | `() => void` | — | 마지막 항목이 오류일 때 [다시] |
| `maxLength` | `number` | `2000` | 질문 글자 수 |

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| 답을 `MarkdownView` 로 그림 | `ChatText`(`kind: "assistant"`)를 쓴다. 링크·그림이 바깥 주소를 부르지 않는다 |
| 확인을 `showMessage` 로 띄움 | `confirm` 을 준다. 대화 흐름 안에서 묻고 업무 화면을 가리지 않는다 |
