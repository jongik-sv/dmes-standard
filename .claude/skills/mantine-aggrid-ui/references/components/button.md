# Button

팝업 footer, 상세 폼 안, 패널 머리처럼 PageLayout 상단 버튼이 아닌 자리에서 동작을 실행하는 버튼이 필요할 때 쓴다.

- import: `import { Button, type ButtonProps, type ButtonVariant } from "@dk-oasis/shared/form";`
- 소스: `src/frontend/shared/src/components/form/Button.tsx`
- 내부 구현: Mantine `Button` (variant 는 `default`→`default`, `primary`→`filled`+dmes, `danger`→`filled`+danger)

## 언제 쓰나

- 쓴다: `Modal` 의 `footer` 버튼(취소·저장·적용·선택·닫기).
- 쓴다: 상세 폼 값 칸 옆의 "검색" 같은 보조 버튼, 상세 패널 안의 실행 버튼.
- 쓰지 않는다: 화면 상단의 조회·신규·저장·삭제·엑셀 → 대신 [PageLayout](page-layout.md)의 `buttons` 배열.
- 쓰지 않는다: 그리드 머리의 행추가·행삭제·행복사 → `GridPanel` 의 `showAddButton`·`buttons`(행삭제 확인창 버튼)·`showCopyButton`.

## 표준 사용

```tsx
import { Button } from "@dk-oasis/shared/form";

// 팝업 footer: 취소(왼쪽, 기본) → 실행(오른쪽, primary)
footer={
  <>
    <Button onClick={onClose}>취소</Button>
    <Button variant="primary" onClick={() => void handleSubmit()} disabled={isBusy}>저장</Button>
  </>
}
```

닫기만 있는 팝업은 `<Button onClick={onClose}>닫기</Button>` 하나만 둔다.

## 변형

### variant

| variant | 쓰는 곳 |
|---|---|
| `default`(생략) | 취소·닫기·보조 동작 |
| `primary` | 팝업의 실행 버튼 한 개, 화면 안의 핵심 동작 한 개 |
| `danger` | 되돌리기 어려운 동작(폐기·중단 등). 한 영역에 하나 |

```tsx
<Button variant="danger" disabled={!canDeprecate} onClick={() => void handleDeprecate()}>폐기</Button>
```

### 폼 안의 submit

기본 `type` 은 `"button"` 이라 form 안에서 눌러도 제출되지 않는다. 제출 버튼만 `type="submit"` 을 준다.

### 복사 버튼 — CopyTextButton

식별자·오류 문구를 클립보드에 복사하는 작은 버튼은 `CopyTextButton` 을 쓴다(`form` 서브패스, 2026-10-02 공개 — props·동작은 `ErrorModal`·`MessageModal` 이 쓰던 그대로다). 누르면 1.5초 동안 "복사됨"/"복사 실패" 로 바뀐다. `text` 가 함수면 누를 때 계산한다. 보안 컨텍스트(https·localhost)가 아니면 숨긴 textarea + `execCommand("copy")` 로 대신한다. 같은 동작을 버튼 없이 쓰려면 `copyText(text): Promise<boolean>`.

```tsx
import { CopyTextButton } from "@dk-oasis/shared/form";

<CopyTextButton text={column.physName} />            // 기본 문구 "복사", data-testid="copy-text-button"
<CopyTextButton text={() => `오류\n${message}`} label="오류 복사" />
```

| Prop | 타입 | 기본값 | 설명 |
|---|---|---|---|
| text | `string \| (() => string)` | — | 복사할 문자열 |
| label | `string` | `"복사"` | 평소 문구 |
| className | `string` | `"cm-btn cm-btn-outline"` | 클래스 |
| style | `React.CSSProperties` | 없음 | 배치용(색 금지) |

## Props

`ButtonProps` 는 `button` 요소의 HTML 속성(`type` 제외)을 모두 받는다. 아래는 이 래퍼가 직접 다루는 것이다.

| Prop | 타입 | 기본값 | 설명 |
|---|---|---|---|
| children | `ReactNode` | 없음 | 버튼 문구. |
| variant | `"default" \| "primary" \| "danger"` | `"default"` | 모양. |
| onClick | `React.MouseEventHandler<HTMLButtonElement>` | 없음 | 클릭 핸들러. |
| disabled | `boolean` | `false` | 비활성. |
| type | `"button" \| "submit" \| "reset"` | `"button"` | HTML 버튼 종류. |
| size | `"default" \| "sm" \| "mini"` | `"default"` | 화면에서 지정하지 않는다(아래 참고). |
| className | `string` | `""` | 추가 클래스. |
| style | `React.CSSProperties` | 없음 | 폭 같은 배치에만 쓴다(색·글꼴 금지). |
| ariaLabel | `string` | 없음 | `aria-label`. 아이콘만 있는 버튼에 쓴다. 글이 기호뿐(◀·▶)인 버튼은 꼭 준다 — AI 도우미와 확인 카드가 이 이름을 쓴다. |
| aiPress | `"direct" \| "confirm" \| "never"` | 이름으로 판정 | AI 도우미가 누르는 방식. `direct` 바로 누름, `confirm` 채팅창 확인 뒤 누름, `never` AI 목록에서 뺌. 아래 §AI 도우미 등록. |

나머지 HTML 속성(`data-testid`, `title` 등)은 그대로 `button` 에 전달된다. `ButtonSize` 타입은 `form` 서브패스로 내보내지 않는다.

## AI 도우미 등록

포털 탭 안의 `Button` 은 스스로 [화면 조작 등록소](screen-ops.md)에 오른다. 화면은 아무것도 적지 않는다.

- 이름: 목록을 부를 때 단추에 보이는 글(`{PLACEHOLDER} 용어 등록` → 「*** 용어 등록」). 글이 없으면 `ariaLabel`. 둘 다 없으면 오르지 않는다.
- 글이 기호뿐(◀·▶·←·+·× 등, 한글·영문·숫자 없음)이면 `ariaLabel` → `title` → 툴팁 글(`aria-describedby`) 순서로 이름을 쓴다. 사람이 확인 카드에서 단추를 알아보게 하려는 것이다. 모두 없으면 오르지 않고 개발 모드에서 경고를 한 번 낸다. 이름은 실제 동작대로 짓는다(예: 「선택 역할 넣기」). 「… 추가」·「… 등록」으로 끝내면 머리 단추에서 새로 쓰기 단추로 보므로 피한다.
- 자리: 놓인 대화 상자·`GridPanel`·`ContentPanel` 의 제목. 없으면 빈 글.
- 그리드 행 안 단추는 그 행의 키(ag-row 의 `row-id`)를 함께 올린다.
- 막힌 단추(`disabled`)는 「막힘」으로 오르고 AI 가 누르지 못한다. 숨은 단추는 오르지 않는다.
- 오르지 않는 곳: `ScreenFillOff` 안, 포털 탭 밖, `PageLayout`·`GridPanel` 머리 단추 묶음 안(`data-screen-actions` — 그 묶음이 따로 올린다).
- AI 가 누르면 단추를 클릭한 것과 같다. `onClick` 은 진짜 클릭 이벤트를 받는다.
- 종류는 이름으로 정한다. 읽기만 하는 이름(조회·찾기·검색·새로고침·펼치기·접기·미리보기·닫기·취소)만 바로 누른다. 그 밖의 이름은 확인 뒤 누른다.
- 적용·분해·추가·신규·「… 등록」 도 확인 뒤 누른다. 화면에 따라 저장일 수 있기 때문이다(예: 대화 상자의 [추가]). 머리 단추(`PageLayout`·`GridPanel`)는 따로 정한다([screen-ops](screen-ops.md)). 공통 `Button` 은 [신규] 단추(`newButtons`)로도 치지 않는다.
- 저장하지 않는 것이 확실하면 `aiPress="direct"` 를 준다(예: 컬럼 사전 [분해]·[상세에 적용]).
- 창·목록을 닫거나 숨기는 이름(「… 닫기」「… 숨기기」, 뒤 「(N건)」 포함 — 예: 「서비스 목록 닫기 (29건)」)은 AI 목록에서 뺀다(`never`). 사람이 보던 창을 도우미가 치우지 않게 하려는 것이다(2026-12-09). 한 낱말 [닫기]와 모달 대화 상자 안 단추는 이름대로 다룬다. 여는 쪽(「… 보기」)은 확인 뒤 누른다.
- AI 가 누를 때 단추를 다시 찾는다. 사라졌거나 숨었거나 막혔거나 이름이 바뀌었으면 누르지 않고 오류를 낸다.
- 이름과 실제 동작이 다르면 `aiPress` 로 덮어쓴다.

```tsx
// 폼 칸만 바꾸고 저장하지 않는다 → 바로
<Button size="mini" aiPress="direct" onClick={...}>동의어로 확정</Button>
<Button aiPress="direct" onClick={handleApply}>상세에 적용</Button>
// 사람만 누를 단추 → AI 목록에서 뺀다
<Button aiPress="never" onClick={...}>비밀번호 초기화</Button>
```

## 표준값: 모든 화면 동일

- 화면에서 `size` 를 지정하지 않는다. 좁은 트리 툴바·드로워용 `sm`·`mini` 는 shared 내부 전용이다.
- 팝업 footer 의 순서는 취소(왼쪽) → 실행(오른쪽, `variant="primary"`)이다.
- 실행 문구는 동작 그대로 쓴다("저장"·"적용"·"선택"). 업무명을 덧붙이지 않는다.
- 처리 중에는 `disabled={isBusy}` 를 준다.
- 색·`radius` prop 이나 16진수 색을 주지 않는다. 위험 동작은 `variant="danger"` 로 표현한다.

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| 상단 조회·저장을 `<Button>` 으로 직접 그린다 | `PageLayout` 의 `buttons` 배열에 `PageButton` 으로 넣는다. 권한과 F8 이 거기서 처리된다. |
| `size="sm"` 으로 작게 만든다 | 지정하지 않는다. 기본 높이가 표준이다. |
| 폭을 맞추려고 `style={{ width: 110, background: ... }}` 를 준다 | 폭만 준다. 색은 `variant` 로 정한다. |
| `onClick={async () => {...}}` 로 Promise 를 버린다 | `onClick={() => void handleX()}` 로 쓴다. |
| 취소를 `primary` 로 둔다 | 취소는 기본 variant 이고 실행이 `primary` 다. |

## 실제 사용 예

- `src/frontend/m-mcm/page-components/csa/commUserMng/page.tsx:1158` 값 칸 옆 보조 버튼(`style={{ width: "100%" }}`). 폭 지정만 있어 표준에 맞는다.
- `src/frontend/m-mdm/pages/dme/ruleMng/RuleDetailPanel.tsx:240` `variant="danger"`.
- `src/frontend/m-mdm/pages/dme/ruleConfirm/page.tsx:324` 옆의 "검사"·"확정"(`variant="primary"`) 버튼. m-mdm 화면이다.
- `src/frontend/m-mdm/pages/dmc/codeMng/NewVersionModal.tsx:55` 팝업 footer 의 취소 → 실행 쌍(m-mdm 화면).
- 표준 예제: `.claude/skills/mantine-aggrid-ui/references/examples/master-detail/RegisterModal.tsx`.
