# 메시지 (useMessage · useConfirm · useGfnMessage · MessageProvider · useApiCall · ErrorModal)

저장·삭제 결과 토스트, 입력 검증 경고, 삭제 확인, 오류 모달 같은 사용자 메시지를 모든 화면에서 같은 방식으로 띄울 때 쓴다.

- import: `import { useMessage, useConfirm, useGfnMessage, MessageProvider } from "@dk-oasis/shared/message-provider";` / `import { useApiCall, type ApiCallOptions } from "@dk-oasis/shared/use-api-call";` / `import { ErrorModal } from "@dk-oasis/shared/layout";`
- 소스: `src/frontend/shared/src/components/message-provider.tsx`, `src/frontend/shared/src/hooks/use-api-call.ts`, `src/frontend/shared/src/layout/ErrorModal.tsx`
- 내부 구현: 모달은 shared `MessageModal`, 토스트는 Mantine `notifications`. `MessageProvider` 는 호스트의 `DmesUiProvider`(`src/frontend/shared/src/ui-provider/index.tsx:26`)가 이미 감싸므로 화면은 직접 감싸지 않는다

## 언제 쓰나

- 쓴다: 모든 사용자 메시지. 화면은 `const { showMessage } = useMessage();` 를 쓴다. 객체 인자라 위치 인자인 `useGfnMessage` 보다 명확하다.
- 쓴다: 오류 자동 표시가 필요한 API 호출에 한해 `useApiCall`.
- 쓰지 않는다: `alert`·`window.confirm`(→ `useConfirm`)·`console.error`·자작 토스트. `ErrorModal` 은 기존 화면 유지용이며 새 화면은 `showMessage` 를 쓴다.
- 팝업 창 자체는 [modal](modal.md).

## 표준 사용

```tsx
import { useMessage } from "@dk-oasis/shared/message-provider";

export function useUnitMessages() {
  const { showMessage } = useMessage();
  return {
    saved: () => showMessage({ message: "저장되었습니다.", alertType: "success", toast: true }),
    failed: (e: unknown) =>
      showMessage({ title: "오류", message: e instanceof Error ? e.message : String(e), alertType: "error" }),
    confirmDelete: (doDelete: () => Promise<void>) =>
      showMessage({
        title: "확인",
        message: "선택한 행을 삭제하시겠습니까?",
        alertType: "confirm",
        onConfirm: () => void doDelete(),
      }),
  };
}
```

## 변형

### useConfirm (답을 기다리는 확인)

확인 창의 답을 `Promise<boolean>` 으로 받는다. [확인] 이면 `true`, [취소]·닫기면 `false` 다. 「저장하지 않은 변경을 버릴까요?」 처럼 다음 줄이 답에 따라 갈리는 흐름에서 `window.confirm` 대신 쓴다. 안에서는 `showMessage({ alertType: "confirm" })` 를 부르므로 모습과 AI 자동 답 규칙(아래)이 같다.

```tsx
const confirm = useConfirm();
const onSave = async () => {
  if (!(await confirm("저장하시겠습니까?"))) return;
  await save();
};
```

- 제목은 `confirm(문구, { title })` 로 준다. 기본 「확인」.
- 같은 훅으로 앞 질문에 답하기 전에 다시 물으면 앞 질문은 `false` 로 끝난다(창은 하나뿐이다).
- 동기로 `boolean` 을 돌려줘야 하는 자리(`return window.confirm(...)`)는 부르는 쪽을 `async` 로 바꿔서 쓴다.

### useGfnMessage (위치 인자)

기존 화면 호환용이다. `gfn_message(문구, {0} 치환값, 기본문구, 유형, 제목, 확인 콜백, 취소 콜백)` 순서다. 유형에 `"toast"` 를 주면 토스트(info)로 뜬다. 문구의 `{0}` 은 첫 번째 한 곳만 바뀌고 `/n` 은 줄바꿈이 된다. 새 화면은 `showMessage` 를 쓴다.

### useApiCall

`apiCall(() => 호출, 옵션)` 이 오류를 모달(error)로 자동 표시하고 `undefined` 를 돌려준다. 오류 자동 표시가 필요할 때만 쓰고, `successMessage` 는 쓰지 않는다(아래 함정).

```tsx
const apiCall = useApiCall();
const rows = await apiCall(() => searchUnits(), { errorPrefix: "조회 실패: " });
if (rows) setRows(rows);
```

### ErrorModal (기존 화면 유지용)

`message` 가 문자열이면 "오류" 모달이 열리고 `null` 이면 닫힌다. 확인 버튼과 복사 버튼이 있다.
메시지의 줄바꿈(`\n`)은 줄을 나눠 보인다(`white-space: pre-line`). `MessageModal` 과 같다.

```tsx
<ErrorModal message={errorMessage} onClose={() => setErrorMessage(null)} />
```

### AI 확인 창 자동 답

`showMessage` 와 `ErrorModal` 은 띄운 글을 화면 메시지 버스(`screenMessages`, `src/frontend/shared/src/screen-ops/message-bus.ts`)에 남긴다. 토스트도 남긴다. AI 채팅창은 단추를 누른 뒤 이 글을 읽어 결과를 안다.
사람이 채팅의 확인 카드에서 [확인] 한 누름이면 버스가 첫 확인 창(`alertType: "confirm"`) 하나에만 대신 답한다. 이때 창은 뜨지 않고, 사람이 누를 때처럼 화면 처리 함수가 끝난 다음 차례에 `onConfirm` 이 불린다. 답하는 조건은 넷이다: 누른 뒤 10초 안, 누른 탭이 보이는 동안(`stillValid`), 그 탭 화면이 띄운 창, 한 번만. 탭 안 화면의 `useMessage` 가 자기 탭 id(`useTabPage().tabId`)를 글에 붙인다. 다른 탭 화면이 띄운 창에는 답하지 않는다. 탭을 모르는 창(탭 밖 화면, 브라우저 기본 창)은 앞 조건만 본다. 그 밖의 확인 창은 평소처럼 떠서 사람이 누른다.
AI 가 단추를 누르고 결과를 듣는 동안(`screenMessages.pressing()`) 온 `info`·`success`·`warning`·`error` 모달은 알림(토스트)으로 뜬다. `info`·`success` 는 6초, `warning` 은 8초 뒤 닫힌다(`toastDuration` 을 주면 그 값). `error` 는 사람이 닫을 때까지 남는다. 모달이 화면을 덮어 AI 의 다음 단계를 막지 않게 한다. 글은 사람에게 그대로 보이고 AI 는 버스로 받아 그대로 알린다. `callback` 은 모달을 닫은 것처럼 다음 차례에 불린다. `confirm` 은 그대로 모달이다(확인받은 첫 창만 대신 답하고, 버리는 경고는 사람이 답한다).

`ErrorModal` 도 같다. 누르는 중 새 글이 오면 모달을 열지 않고 닫을 때까지 남는 오류 알림을 띄운 뒤 사람이 [확인] 을 누른 것처럼 `onClose` 를 부른다. 그래서 화면의 오류 상태가 비워져 누르기가 끝난 뒤 모달이 다시 뜨지 않는다.
그래서 AI 가 누르고 결과를 듣는 동안에는 `ErrorModal` 의 `onClose` 와 `showMessage` 의 `callback` 이 사람의 클릭 없이 불릴 수 있다. 이 안에서 저장·삭제처럼 되돌릴 수 없는 일을 하지 않는다. 그런 일은 `alertType: "confirm"` 의 `onConfirm` 에 둔다.
누르는 중이 아닐 때(AI 가 칸에 값을 넣다가 등) 뜬 `ErrorModal` 은 모달 그대로다. 그 [확인] 은 AI 단추 목록에 「바로」 로 올라, AI 가 창 글을 읽고 눌러 닫은 뒤 다음 일을 한다. 그래서 `onClose` 는 이때도 사람의 클릭 없이 불릴 수 있다.
화면 코드는 바꿀 것이 없다. 확인은 `showMessage({ alertType: "confirm", onConfirm })` 로 띄운다. 자작 확인 창은 버스를 거치지 않아 AI 가 답하지 못한다.
브라우저 기본 창은 `DmesUiProvider` 가 한 번 잇는다(`installNativeDialogBridge`). `window.confirm` 은 위 조건이 맞으면 창 없이 바로 `true` 를 돌려주고, 아니면 원래 창이 뜬다. `alert` 는 글을 버스에 남기고 원래 창도 늘 띄운다. "버리", "사라집", "잃" 같은 버리는 경고(`DISCARD_WARNING_PATTERN`)는 `showMessage` 확인 창이든 `window.confirm` 이든 AI 가 답하지 않고 사람이 정한다. 화면 코드는 바꾸지 않는다.

## 메시지 문구

| 상황 | 호출 |
|---|---|
| 조회 결과 | 토스트 없음. 0건이면 그리드의 안내 문구가 알려 준다 |
| 저장 성공 | `showMessage({ message: "저장되었습니다.", alertType: "success", toast: true })` |
| 삭제 성공 | `showMessage({ message: "삭제되었습니다.", alertType: "success", toast: true })` |
| 오류 | `showMessage({ title: "오류", message: e instanceof Error ? e.message : String(e), alertType: "error" })` (모달) |
| 입력 검증 실패 | `showMessage({ message: "<항목>을(를) 입력하세요.", alertType: "warning" })` |
| 삭제 확인 | `showMessage({ title: "확인", message: "선택한 행을 삭제하시겠습니까?", alertType: "confirm", onConfirm: () => void doDelete() })` |
| 변경 중 조회 확인 | `"저장하지 않은 변경이 있습니다. 조회하시겠습니까?"` 를 같은 confirm 형태로 |

## Props

`showMessage(params: ShowMessageParams)`

| 필드 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| message | `string` | 필수 | 본문(문자열만) |
| title | `string` | 모달은 "알림", confirm 은 "확인" | 제목. 토스트에서는 제목 줄이 된다 |
| alertType | `"info" \| "warning" \| "error" \| "success" \| "confirm"` | `"info"` | 유형 |
| toast | `boolean` | - | 참이면 확인이 필요 없는 토스트. confirm 은 무시되고 모달이 뜬다 |
| toastDuration | `number` | `3000` | 토스트 자동 닫힘(ms) |
| onConfirm | `() => void` | - | confirm 의 확인 |
| onCancel | `() => void` | - | confirm 의 취소·닫기 |
| callback | `() => void` | - | confirm 이 아닌 모달을 닫을 때(토스트는 닫힐 때, AI 가 누르는 중 알림으로 바뀐 글은 바로 다음 차례) 호출 |

`useApiCall()` 이 돌려주는 함수는 `<T>(fn: () => Promise<T>, opts?: ApiCallOptions) => Promise<T | undefined>` 다.

| 옵션 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| successMessage | `string` | - | 성공 시 표시. 토스트가 아니라 info 모달로 뜬다 |
| errorPrefix | `string` | - | 오류 문구 앞에 붙일 접두어 |
| suppressError | `boolean` | - | 참이면 오류를 표시하지 않는다 |
| rethrow | `boolean` | - | 참이면 오류를 다시 던진다 |

`ErrorModal` props: `message: string | null`(필수), `onClose: () => void`(필수).

## 표준값: 모든 화면 동일

- 위 "메시지 문구" 표의 문구·유형을 그대로 쓴다. 성공 토스트는 `alertType: "success"` + `toast: true`, 오류는 모달이다.
- 삭제 확인의 title 은 "확인", 오류의 title 은 "오류".
- `useApiCall` 의 `successMessage` 는 쓰지 않는다.

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| `useApiCall` 의 `successMessage` 로 성공 토스트를 기대한다 | JSDoc 은 "토스트"라 하지만 내부가 `gfn_message(문구)` 를 유형 없이 불러 info 모달이 뜬다. 확인을 눌러야 닫힌다. 성공 토스트는 `showMessage({ …, toast: true })` 로 직접 띄운다 |
| 오류에 `toast: true` 를 준다 | 오류는 모달이다. 사용자가 읽고 확인해야 한다 |
| confirm 에 `toast: true` 를 준다 | 무시된다(선택이 필요하므로 모달) |
| 모달을 연 직후 다른 `showMessage` 를 또 부른다 | 모달은 한 번에 하나만 있어 뒤 호출이 앞 모달을 덮는다. 앞 모달의 콜백도 사라진다. 토스트는 영향이 없다 |
| `message` 에 JSX 를 넘긴다 | `showMessage` 는 문자열만 받는다 |
| `alert`·`window.confirm`·`console.error` 를 쓴다 | `showMessage` 로 바꾼다. 답을 기다려야 하면 `useConfirm` |
| 새 화면에 `ErrorModal` 과 `errorMessage` 상태를 만든다 | `showMessage({ alertType: "error" })` 로 바꾼다 |
| 새 화면에서 `useGfnMessage` 위치 인자로 메시지를 띄운다 | `showMessage` 객체 인자를 쓴다(Part B §9). `useGfnMessage` 는 기존 화면 호환용이다 |

## 실제 사용 예

- `src/frontend/m-mdm/pages/dmb/headerMng/page.tsx:157-161`: confirm 의 `onConfirm` 형태(`title: "확인"`). 표준과 같다.
- `src/frontend/m-mdm/pages/dmb/headerMng/page.tsx:138-142`, `src/frontend/m-mdm/pages/dme/ruleConfirm/page.tsx:275`: 성공 토스트. 단, `alertType: "info"` 이고 문구가 "저장했습니다."·"확정했습니다"라 표준("저장되었습니다.", `success`)과 다름.
- `src/frontend/m-mcm/page-components/lsh/noticeMgmt/page.tsx:58`, `:89`: `ErrorModal` 용 `errorMessage` 상태를 쓴다. 단, 새 화면 표준(`showMessage`)과 다름.
- `src/frontend/m-analog/src/anl/log-viewer/analog-log-viewer.tsx:105`: `useGfnMessage` 사용(기존 화면).
- `useApiCall`·`MessageModal` 직접 사용은 아직 사용처 없음.
