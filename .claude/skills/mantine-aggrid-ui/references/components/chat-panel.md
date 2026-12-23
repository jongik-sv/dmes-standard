# ChatPanel

도우미 채팅창이다(`ChatPanel`). 대화 목록, 진행 한 줄과 [멈춤], 확인 카드, 바꾼 값 되돌리기, 입력 칸(그림·생각·자동 선택, 음성 입력)과 답 아래 추천 질문·근거 단추·AI 작은 화면을 그린다. 대화와 실행 상태는 호출부가 갖는다.

- import: `import { ChatPanel, type ChatPanelItem, type ChatPanelProps, type ChatPanelChange, type ChatPanelConfirm, type ChatPanelImage, type ChatPanelImages, type ChatPanelThinking, type ChatPanelLink, ChatText, A2uiSurfaceView, parseA2uiSurface, summarizeSurface, type A2uiSurface, type A2uiAction, parseChatText, type ChatBlock, type ChatInline, clampChatPanelWidth, CHAT_PANEL_DEFAULT_WIDTH, CHAT_PANEL_MIN_WIDTH, CHAT_PANEL_MAX_WIDTH } from "@dk-oasis/shared/chat-panel";` (CSS import 없음 — 컴포넌트가 자기 `<style>` 을 넣는다)
- 소스: `src/frontend/shared/src/components/chat-panel/ChatPanel.tsx`, `ChatText.tsx`, `chat-text.ts`, `a2ui/`(작은 화면 — [A2uiSurfaceView](a2ui-surface-view.md))
- Part B 허용 목록(§1): `chat-panel` OPTIONAL (Part B §18 로 등록).

## 언제 쓰나

- 쓴다: 업무 화면 옆(포털 `PortalShell` 의 `sidePanel`)에서 질문하고, 화면을 조작한 결과와 되돌리기를 함께 보이는 도우미. 예: 포털 「AI 도우미」(`m-mcm/lib/ai-panel`).
- 쓰지 않는다:
  - 홈·도구 창 위젯의 챗봇 → 위젯 유형 `chat`.
  - 짧은 알림·확인 → `message-provider`.
- 제어형이다. `items`·`busyText`·`confirm`·`width` 를 부모가 쥔다. 입력 중인 글만 안에 둔다.
- 답(`kind: "assistant"`)은 `ChatText` 로 그린다. 굵게·목록·표·코드만 알고, HTML·링크·그림은 글자로 보인다. 믿지 않는 글에도 쓸 수 있다.
- `busyText` 가 있으면 보내기를 막고 [멈춤] 을 보인다. 쓰던 글은 남는다. 대화 끝에 움직이는 점 세 개와 `busyText`, 아래 줄에 도는 표시를 보이고, 3초가 지나면 지난 시간(「12초」「1분 5초」)을 붙인다. 확인 카드가 떠 있으면 대화 끝 줄은 보이지 않는다. 움직임은 prefers-reduced-motion 이면 멈춘다.
- Enter 는 보내기, Shift+Enter 는 줄바꿈이다. 한글 조합 중 Enter 는 무시한다.
- 왼쪽 끝을 끌거나 방향 키로 폭을 320~640px 안에서 바꾼다.
- 대화 상자(Modal)가 열려 있어도 쓴다. AI 가 창을 연 채 사람에게 물으면 사람은 여기서 답한다.
  - 포털 `sidePanel` 에 두면 창이 열린 동안 덮개 위에 올라온다(`portal-shell.css`). 창은 옆 칸 폭만큼 비켜 놓인다.
  - 채팅창 안의 Tab·휠은 채팅창에서 멈춘다. 창의 Tab 가둠과 스크롤 잠금이 입력 칸·대화 목록을 막지 않는다.
  - 채팅창을 눌러도 창은 닫히지 않는다. Esc 는 맨 위 창을 닫는다(창 쪽 규칙).
- 그림은 `images` 를 줄 때만 받는다. 붙여넣기는 그림 파일만, 끌어 놓기는 모든 파일을 `onAdd` 로 넘긴다. 줄이기·수 제한·오류 문구는 호출부가 맡는다. 글이 함께 있는 붙여넣기(엑셀·워드)는 글로 붙는다.
- 그림만으로는 보내지 않는다. 글이 있어야 한다. `onSend(text)` 뒤 그림 목록을 비우는 것도 호출부다.
- 그림 `url` 은 `data:image/…`·`blob:` 만 그린다. 바깥 주소는 그리지 않는다.
- 진행 중(`busyText`)에는 그림 넣기·빼기와 「생각」 단추를 막는다. 「자동」 단추는 진행 중에도 바꿀 수 있다(떠 있는 확인 카드는 그대로다).
- 「자동」 은 켠 동안 경고 색이다. 확인 카드를 건너뛰는 일은 호출부가 한다 — 채팅창은 값만 넘긴다.
- 답 아래 작은 화면(`ui`)은 [A2uiSurfaceView](a2ui-surface-view.md) 로 그린다. 단추를 누르면 `onUiAction(itemId, action)` 이 온다. 값을 다음 질문으로 보내고 그 항목에 `uiLocked: true`·`uiNote` 를 주는 것은 호출부다. `onUiAction` 이 없거나 진행 중이면 단추가 막힌다.
- `onUiCancel` 을 주면 열린 작은 화면의 끝 단추 줄(없으면 화면 맨 아래)에 [취소] 가 붙는다. 누르면 값을 검사하지 않고 AI 에 보내지 않은 채 `onUiCancel(itemId)` 만 온다. 화면을 잠그는(`uiLocked`·`uiNote: "취소함"`) 것은 호출부다.
- 말·글로 답하기: 보내는 글(Enter·[보내기]·음성 자동 보내기)은 `onSend` 전에 아래 순서로 먼저 본다.
  - 확인 카드(`confirm`)가 떠 있으면 「계속·네·예·응·그래·진행·확인·좋아·ok」 는 `onYes`, 「아니요·아니·취소·그만·멈춰·no」 는 `onNo` 를 부른다. 진행 중이어도 된다([보내기]도 열린다). 「?」 가 붙은 말(「네?」)과 다른 글은 칸에 두고 「확인 카드는 「계속」 또는 「아니요」로 답합니다」 를 보인다.
  - 작은 화면이 열려 있고 `onUiCancel` 이 있으면 「취소」·「그만」·「닫기」 같은 말은 화면에 맞추기 전에 `onUiCancel` 로 간다(「아니요」 는 화면 안 답일 수 있어 넣지 않는다).
  - 마지막 대화가 답이고 그 답의 작은 화면이 열려 있으면(`uiLocked` 아님, `onUiAction` 있음) [A2uiSurfaceView](a2ui-surface-view.md) 의 `applySpoken` 에 먼저 맞춘다. 맞으면 칸을 비우고 `onSend` 를 부르지 않는다. 단추가 눌리면 `onUiAction` 이 클릭과 똑같이 온다.
  - 맞지 않으면 평소처럼 `onSend(text)`.
- 만족도: 답 항목에 `feedback` 을 주고 `onFeedback` 을 주면 답 아래 흐린 「의견」 단추가 생긴다. 누르면 「이 답 어땠나요?」 1~5 점 줄이 펼쳐진다(5 가 가장 좋음).
  - `feedback.asked: true` 면 처음부터 펼쳐 둔다(가끔 묻기). × 로 닫으면 `onFeedback(itemId, null)` 이 온다.
  - 4~5 점은 고르면 바로 `onFeedback(itemId, { score })`. 1~3 점은 「무엇이 아쉬웠나요?」 한 줄(500자, 비워도 됨)과 [보내기]가 나오고 `{ score, comment }` 가 온다.
  - 보내는 일과 상태(`status`: `sending`·`sent`·`failed`, `conversationSaved`, `error`)는 호출부가 갖는다. `sent` 면 「의견 보냄 · 고맙습니다」(대화를 남겼으면 「대화를 저장했습니다」 를 붙임)로 바뀌고 다시 고를 수 없다. `failed` 면 다시 고를 수 있다.
- 추천 질문(`suggestions`)은 마지막 답에만 3개까지 보인다. 진행 중이거나 그 답 뒤에 새 질문이 있으면 감춘다.
- 입력 칸 아래 [보내기] 왼쪽에 음성 입력 단추([VoiceInputButton](voice-input-button.md))가 있다. 브라우저 음성 인식이 없으면 보이지 않는다. `voiceInput={false}` 면 끈다.
  - 말하는 중 글은 듣기 시작 때 쓴 글 뒤에 붙는다(빈칸 한 칸). 쓴 글을 바꾸지 않는다.
  - 확정 글은 입력 칸에 남는다. 보내지 않는다. 사람이 보고 Enter 나 [보내기]로 보낸다.
  - 듣는 중에 사람이 글을 치거나(글자·지우기 키, 한글 조합 시작) 보내면 듣기를 멈추고 그 뒤에 온 글은 버린다. 사람이 쓴 글을 덮지 않는다.
  - 오류(마이크 권한 등)는 입력 칸 위 한 줄로 보이고, 다시 듣거나 보내면 지운다.
  - AI 도우미 단추 목록에 오르지 않는다. 마이크는 사람만 켠다.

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
| `confirm` | `ChatPanelConfirm \| null` = `{ text; surface?; note?; onYes; onNo }` | — | 진행 중 묻는 확인 카드. 카드 전체를 작은 화면(A2UI, `confirmSurface`)으로 만들어 `A2uiSurfaceView tone="ask"` 로 그린다 — 실선 테두리와 「확인 필요」 표시, 첫 줄은 제목, 「AI 설명:」 줄과 `note` 는 흐린 글, 끝에 [아니요]·[계속](`CONFIRM_NO`·`CONFIRM_YES` action → `onNo`·`onYes`). `surface`(A2uiSurface) 가 있으면 글 대신 그 내용을 카드 안에 싣는다(AI 출력이 아니라 코드가 만든 화면을 준다). `note` 는 흐린 안내 한 줄(예: 같은 작업은 다시 묻지 않음, testid `chat-confirm-note`) |
| `width` / `onWidthChange` | `number` / `(w) => void` | — | 폭(px). 저장값은 `clampChatPanelWidth` 로 맞춘다 |
| `onSend` / `onStop` / `onNew` / `onClose` | 함수 | — | 보내기(앞뒤 빈칸 없는 글)·멈춤·새 대화·닫기 |
| `onUndo` | `(id) => void` | — | 바꾼 값 되돌리기. 끝나면 그 항목에 `undone: true`(와 `note`)를 준다 |
| `onRetry` | `() => void` | — | 마지막 항목이 오류일 때 [다시] |
| `images` | `ChatPanelImages` = `{ max; items; onAdd(files); onRemove(id); error? }` | — | 질문에 붙일 그림(제어형). `items` 는 `ChatPanelImage` = `{ id; url; name }`. `max` 는 안내용이다. 넘는 파일도 `onAdd` 로 온다 |
| `screenTasks` | `ChatPanelScreenTasks` = `{ label; title?; disabled?; onClick() }` | — | 입력 칸 아래 맨 왼쪽(「생각」 앞) 단추. 진행 중에는 늘 막힌다. 무엇을 보낼지는 호출부가 정한다(AI 도우미는 「이 화면 할 일」) |
| `thinking` | `ChatPanelThinking` = `{ value; onChange(v) }` | — | 입력 칸 아래 왼쪽 「생각」 단추 |
| `autoRun` | `ChatPanelThinking` = `{ value; onChange(v) }` | — | 「생각」 옆 「자동」 단추. 켜면 호출부가 확인 카드 없이 처리한다 |
| `onSuggest` | `(text) => void` | — | 추천 질문을 눌렀을 때. 호출부가 바로 보낸다. 없으면 추천 질문을 그리지 않는다 |
| `onLink` | `(itemId, linkId) => void` | — | 답 아래 「근거」 단추를 눌렀을 때. 없으면 그리지 않는다 |
| `onUiAction` | `(itemId, action: A2uiAction) => void` | — | 답 아래 작은 화면의 단추를 눌렀을 때. 없으면 작은 화면은 잠긴 채 보인다 |
| `onUiCancel` | `(itemId) => void` | — | 열린 작은 화면의 [취소](또는 입력 칸 「취소」). AI 에 보내지 않는다. 없으면 [취소] 를 그리지 않는다 |
| `onFeedback` | `(itemId, rating: ChatPanelRating \| null) => void` | — | 답의 만족도를 골랐을 때(`{ score; comment? }`) 또는 펼친 줄을 닫았을 때(`null`). 없으면 그리지 않는다 |
| `onDownload` | `() => void` | — | 머리의 [내려받기]. 없으면 그리지 않는다. 파일은 호출부가 만든다. 진행 중이거나 대화가 없으면 막는다 |
| `voiceInput` | `boolean` | `true` | 음성 입력 단추. 음성 인식이 없는 브라우저에서는 `true` 여도 보이지 않는다 |
| `voiceAutoSendMs` | `number` | 없음 | 말을 멈추고 이만큼 조용하면 듣기를 끝내고 들은 글을 보낸다. 쉬는 동안은 이어 듣는다. 사람이 마이크로 멈추거나 입력 칸에 쓰면 보내지 않는다. 듣는 동안 입력 칸 아래에 「듣는 중 · N초 쉬면 보냅니다」 |
| `voiceToggleSignal` | `number` | `0` | 값이 바뀔 때마다(0 제외) 마이크 단추를 누른 것처럼 켜고 끈다. 단축키를 부모가 듣고 넘긴다. 칸을 닫을 때 0 으로 되돌려야 다시 열 때 저절로 켜지지 않는다 |
| `voiceShortcutLabel` | `string` | 없음 | 마이크 말풍선에 붙일 단축키 글(예: `Ctrl+Shift+Space`) |
| `maxLength` | `number` | `2000` | 질문 글자 수. 들은 글도 여기서 자른다 |

`ChatPanelItem` 의 선택 칸: `images`(user, 작은 그림), `suggestions`(assistant, 추천 질문), `links`(assistant, `ChatPanelLink` = `{ id; label }`), `ui`·`uiLocked`·`uiNote`(assistant, 작은 화면과 잠금·「보냄」 한 줄), `feedback`(assistant, `ChatPanelFeedback` = `{ asked?; status?; conversationSaved?; error? }`), `changes`·`undone`·`note`(changes).
`ChatPanelChange` = `{ label; before; after; fixed? }`. `fixed: true` 는 되돌릴 수 없는 일(AI 가 누른 단추 등)이다. 「label · 되돌릴 수 없음」 한 줄로 보이고 칸 수와 [되돌리기]에 들지 않는다. 그런 줄만 있는 항목에는 [되돌리기] 단추가 없다.

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| 답을 `MarkdownView` 로 그림 | `ChatText`(`kind: "assistant"`)를 쓴다. 링크·그림이 바깥 주소를 부르지 않는다 |
| 확인을 `showMessage` 로 띄움 | `confirm` 을 준다. 대화 흐름 안에서 묻고 업무 화면을 가리지 않는다 |
| `onSuggest` 에서 글을 입력 칸에만 넣음 | 바로 보낸다. 입력 중인 글은 `ChatPanel` 안에 있어 밖에서 바꿀 수 없다 |
| 모델이 준 화면 JSON 을 그대로 `ui` 에 넣음 | `parseA2uiSurface` 로 검사한 `surface` 만 넣는다. 틀리면 `errors` 를 AI 에 돌려 고쳐 쓰게 한다 |
| 새 질문을 보내도 지난 작은 화면을 그대로 둠 | 질문이 시작될 때 모든 `ui` 항목에 `uiLocked: true` 를 준다. 나중에 눌러 맥락 없는 값이 가지 않게 한다 |
| 만족도를 모든 답에서 펼쳐 둠(`asked: true`) | 묻기는 가끔만 한다. 늘 있는 것은 접힌 「의견」(`feedback: {}`)이다 |
| 받은 파일을 그대로 `items` 에 넣음 | 호출부가 종류·크기·수를 확인하고 줄인 뒤 넣는다. 거른 까닭은 `error` 로 보인다 |
