# A2uiSurfaceView

AI 가 만든 작은 화면(A2UI 1.0)을 채팅창 답 아래에 그린다(`A2uiSurfaceView`). 고르기·빠진 값 입력·결과 표를 공통 입력 부품으로 그린다. 단추는 고른 값을 AI 에 돌려줄 뿐이다. 보라 점선 테두리와 「AI 작성」 표시로 시스템 화면과 나눈다.

- import: `import { A2uiSurfaceView, parseA2uiSurface, summarizeSurface, A2UI_CATALOG_ID, A2UI_COMPONENTS, normalizeSurface, type A2uiSurface, type A2uiAction, type A2uiComponent, type A2uiParseResult, type A2uiSurfaceViewProps } from "@dk-oasis/shared/chat-panel";`
- 소스: `src/frontend/shared/src/components/chat-panel/a2ui/A2uiSurfaceView.tsx`, `surface.ts`
- Part B 허용 목록(§1): `chat-panel` 에 함께 든다.

## 언제 쓰나

- 쓴다: AI 가 도구(`show_ui`)로 보낸 화면을 그릴 때. 보통 직접 쓰지 않고 `ChatPanelItem.ui` 로 넘긴다([ChatPanel](chat-panel.md)).
- 쓰지 않는다:
  - 저장·삭제 확인 → `ChatPanel` 의 `confirm` 카드. 카드 전체를 이 부품으로 그린다 — `confirmSurface({ text, surface?, note? })` 가 글 줄(또는 `confirm.surface` 내용)·안내 줄·[아니요]·[계속] 단추를 한 화면으로 만들고 `tone="ask"` 로 실선 테두리와 「확인 필요」 표시를 단다. 코드가 만든 화면을 테두리 없이 끼워 넣을 때는 `plain` 으로 「AI 작성」 테두리·표시를 뺀다.
  - 사람이 짠 업무 화면 → 일반 `form`·`grid` 부품.
- 받는 것: A2UI 1.0 메시지 `createSurface`(하나)·`updateComponents`·`updateDataModel`. 「DMES 채팅 카탈로그」(`dmes-chat/v1`) 부품만 그린다.
  - 큰 부품(DMES, 먼저 쓴다): 모델은 값만 채우고 배치·단추·검사·합계는 화면이 한다.
    - `PickList {label, options:[{value,title,sub}], multiple, actionLabel, action}`: 세로 카드 후보. 돌려주는 값은 `context.value`(여럿이면 배열).
    - `FormCard {title, fields:[{key,label,type,options,required,placeholder,value}], actionLabel, action}`: `type` = text·longText·number·date·time·checkbox·select. 돌려주는 값은 `context` 의 `key` 마다(number 는 숫자). 추천 값은 `value` 로 미리 채운다. 빈 글 칸의 `placeholder` 가 「예: 값」 꼴이면 칸 아래 「「값」 넣기」 단추가, 그런 칸이 둘 이상이면 「예시 모두 넣기」 단추가 나온다.
    - `ResultTable {title, columns:[{key,label,unit,sum,align,decimals,format}], rows, note}`: 숫자 열은 오른쪽·쉼표, `unit` 은 머리글 「수량(kg)」, `sum:true` 열은 합계 줄, 10행 넘으면 「모두 보기」. `format:"text"` 열은 숫자 꼴이어도 글자 그대로 보인다(사번·코드·전화 번호). key·label 에 전화·번호·사번·내선·코드·아이디·우편·id·phone·tel·code·zip 이 들어간 열도 format 없이 글자 그대로 보인다.
    - 큰 부품의 `action` 은 빠지면 `surfaceId`, 이름 글·`{name}` 도 받는다.
  - 기본 부품: `Text`(굵게·목록 등 `ChatText`), `Row`·`Column`·`List`(목록 틀 포함), `Card`, `Divider`, `Button`, `TextField`, `DateTimeInput`, `ChoicePicker`, `CheckBox`, `Table`(읽기 전용 표, `footer` 합계 줄).
  - 검사 함수 `required`·`numeric`·`length`, 글 함수 `formatNumber`.
  - 단추의 `functionCall`(링크 열기 등)은 받지 않는다.
- 그리기 전에 `parseA2uiSurface(input)` 로 검사한다. 배열·`{messages}`·JSON 글을 받고, JSON 글의 빠진 닫는 괄호는 맞춰 읽는다. 틀리면 AI 가 고칠 수 있는 오류 글(최대 8개)을 준다.
  - 글 안의 `$/경로`·`${이름}`·`{{이름}}` 은 오류다(사용자에게 그대로 보인다).
  - 입력 칸 `value` 는 `{"@path":"/경로"}` 여야 한다.
- 데이터 모델은 이 부품 안에 있다. 검사 글은 칸을 건드린 뒤에, 또는 단추를 눌렀을 때 보인다. 검사가 틀리면 단추를 눌러도 `onAction` 이 오지 않는다.
- 입력 칸은 shared `Input`·`Textarea`·`DatePicker`·`Radio`·`Checkbox` 로 그린다.
- 그리는 쪽이 다듬는 것:
  - root `Column` 의 첫 `Text` 는 제목(굵게). `answerText` 와 같으면 숨긴다.
  - `Column` 끝에 모인 `Button` 은 오른쪽 한 줄.
  - 고르기 칸은 세로.
- `parseA2uiSurface` 가 그 자리에서 고치는 것(`normalizeSurface`):
  - 「선택 후 알려 주세요」류 단추 글 → 「적용」.
  - label 끝 `*` → 지우고 필수 검사.

## 표준 사용

```tsx
import { A2uiSurfaceView, parseA2uiSurface } from "@dk-oasis/shared/chat-panel";

export function UiPreview({ payload, onPick }: { payload: unknown; onPick: (text: string) => void }) {
  const r = parseA2uiSurface(payload);
  if (!r.ok) return <pre>{r.errors.join("\n")}</pre>;
  return <A2uiSurfaceView surface={r.surface} onAction={(a) => onPick(`${a.userMessage} ${JSON.stringify(a.context)}`)} />;
}
```

## Props

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `surface` | `A2uiSurface` | — | `parseA2uiSurface` 가 돌려준 화면 |
| `locked` | `boolean` | `false` | 보냈거나 지난 화면. 흐리게 하고 입력·단추를 막는다 |
| `lockedNote` | `string` | — | 잠긴 화면 아래 한 줄(예: 보냄: HONG01) |
| `answerText` | `string` | — | 같은 답 글. 화면 첫 글이 이것과 같으면 숨긴다 |
| `busy` | `boolean` | `false` | 진행 중. 단추만 막는다 |
| `onAction` | `(action: A2uiAction) => void` | — | 단추를 눌렀을 때. `A2uiAction` = `{ surfaceId; name; context; userMessage }`. `context` 는 지금 데이터로 푼 값이다 |
| `onCancel` | `() => void` | — | 있으면 잠기지 않은 화면의 끝 단추 줄(뿌리가 Column 이 아니면 맨 아래)에 [취소] 를 둔다. 값을 검사하지 않는다 |
| `plain` | `boolean` | `false` | 코드가 만든 화면 — 「AI 작성」 테두리·표시 없이 그린다 |
| `tone` | `"ask"` | — | 확인 카드 모양 — 실선 테두리와 「확인 필요」 표시. `ChatPanel` 확인 카드가 쓴다 |
| `ref` | `Ref<A2uiSurfaceHandle>` | — | `{ applySpoken(text): boolean }`. 말·글을 화면에 맞춘다(아래 「말·글 답 맞추기」). 맞는 것이 없거나 잠겼으면 `false` |

## 말·글 답 맞추기 (`applySpoken`)

순수 함수 `matchSpoken(surface, model, text)`(`a2ui/spoken.ts`)가 맞추고, 화면은 값을 넣은 뒤 단추를 클릭과 같은 검사로 누른다. 바꾼 칸·누른 단추는 1.2초 보라 테두리로 밝힌다(prefers-reduced-motion 이면 움직이지 않는 테두리).

| 말 | 하는 일 |
|---|---|
| 단추 글(「지우기」「그대로 두기로 해줘」) | 그 단추를 누른다 |
| 선택지 글·자리(「고장이요」「두 번째」「2번」「마지막」), 겹치는 글 하나(「자재」→「자재 부족」) | ChoicePicker·PickList·FormCard select 에서 고른다. 고르는 것 하나로 끝나는 화면(단일 고르기 + 단추 하나, 단일 PickList)은 검사를 통과하면 바로 누른다 |
| 「칸 이름 값」(「수량은 5개 사유는 설비 고장」) | 칸마다 넣는다. 조사 은·는·이·가·을·를·: 를 받는다. 숫자(「5개」「삼십오」), 날짜(「오늘」「내일」「12월 9일」), 시각(「오후 2시 반」)은 꼴을 바꿔 넣는다 |
| 칸 이름 없는 값 | 칸이 하나뿐이거나 빈 필수 칸이 하나뿐이면 그 칸에 넣는다 |
| 끝에 보내기 말(보내기·등록·확인·완료·적용·이걸로) | 값을 넣고 검사를 통과하면 그 부품 단추를 누른다. 칸 하나짜리 화면은 보내기 말 없이도 누른다. 「저장」 은 보내기 말이 아니다 |
| 묻는 말(「?」 로 끝남, 뭐야·왜·어떻게·알려줘·설명) · 아니라는 말(말고·아니·하지 마·빼고·안 해·싫어, 단추 글 그대로는 제외) · 맞는 것 없음 | `false` — 채팅창이 AI 에 보낸다 |

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| 단추로 저장을 부름 | 단추는 값만 AI 에 돌려준다. 저장은 화면 단추·확인 카드·AI 권한을 거친다 |
| 검사 없이 모델 JSON 을 그림 | `parseA2uiSurface` 의 `ok` 일 때만 그린다 |
| 고르기·입력 화면을 기본 부품으로 조립함 | `PickList`·`FormCard`·`ResultTable` 을 쓴다. 작은 모델이 덜 틀리고 모양이 고르다 |
| 지난 질문에 화면 JSON 을 다시 보냄 | `summarizeSurface` 한 줄로 바꿔 보낸다. JSON 은 몇 KB 다 |
