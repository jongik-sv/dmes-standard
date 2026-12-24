# SearchFold (조회조건 접기)

조회 영역을 접었다 펴서 그리드 자리를 넓힐 때 쓴다. 단추 `SearchFoldButton` 과 접는 영역 `SearchFold` 한 쌍이고, 펼침 상태는 화면이 가진다.

- import: `import { SearchFold, SearchFoldButton, type SearchFoldCondition } from "@dk-oasis/shared/layout";`
- 소스: `src/frontend/shared/src/layout/SearchFold.tsx`
- 내부 구현: shared [Button](button.md)(`size="sm"`, `aria-expanded`·`aria-controls`) + 높이 0·`inert` 로 접는 `div`

## 언제 쓰나

- 쓴다: 그리드·상세가 여러 판이라 세로 자리가 모자라고, 조회조건을 자주 바꾸지 않는 화면(예: 기존 컬럼 관리 `lgcColMng`).
- 쓰지 않는다: 조건을 넣어야 조회되는 화면(필수 조회조건), 조회조건이 한 줄이고 세로 자리가 넉넉한 화면. [SearchArea](search-area.md) 만 둔다.
- 쓰지 않는다: 편집 화면의 카드 묶음 접기 → `CardGroup`([card](card.md)).

## 표준 사용

```tsx
import { useId, useState } from "react";
import { SearchArea, SearchField, SearchFold, SearchFoldButton } from "@dk-oasis/shared/layout";

export function FoldedSearch() {
  const [open, setOpen] = useState(false); // 접힌 채 연다
  const [itemCd, setItemCd] = useState("");
  const foldId = useId();
  const conditions = itemCd.trim() ? [{ label: "품번", value: itemCd.trim() }] : [];
  return (
    <>
      <div style={{ display: "flex", justifyContent: "flex-end", padding: "0 10px" }}>
        <SearchFoldButton foldId={foldId} open={open} onToggle={setOpen} conditions={conditions} />
      </div>
      <SearchFold id={foldId} open={open}>
        <SearchArea onSearch={() => {}} autoSearch>
          <SearchField label="품번" name="itemCd" value={itemCd} onChange={setItemCd} />
        </SearchArea>
      </SearchFold>
    </>
  );
}
```

- 단추는 이미 있는 줄(탭 줄 오른쪽 등)에 둔다. 단추만의 줄을 새로 만들면 접어서 얻는 자리가 줄어든다.
- `conditions` 에는 값이 있는 조건만 넣는다. 사용자 기본값으로 들어간 조건도 접힌 동안 보이지 않으므로, 요약이 없으면 목록이 왜 적은지 알 수 없다.
- 단추가 화면 루트에 있고 조건 state 가 하위 컴포넌트에 있으면, 접힌 동안에만 요약을 올려 보낸다(펼친 동안 글자마다 루트를 다시 그리지 않게).

## 동작

- 접어도 `SearchArea` 를 내리지 않는다. 넣은 조건, 조회 기본값, `autoSearch`, 상단 [조회] 단추가 그대로 동작한다.
- 접힌 동안 AI 도우미의 조건 넣기(`setCond`)와 조회(`search`)도 동작한다. `display: none` 으로 숨기면 도우미가 「조회 영역이 보이지 않습니다」 로 거절하므로 쓰지 않는다.
- 접힌 동안은 `inert` 라 탭 키와 화면 읽기에서 빠진다.
- 도움말 따라 하기는 접힌 칸 대신 펼치기 단추를 강조한다(`m-mcm/lib/help-guide/guide-targets.ts`).

## Props

SearchFoldButtonProps

| Prop | 타입 | 기본값 | 설명 |
|---|---|---|---|
| foldId | `string` | 필수 | 접는 영역의 id. `useId()` 로 만든다. |
| open | `boolean` | 필수 | 펼쳤는지. |
| onToggle | `(open: boolean) => void` | 필수 | 누르면 바뀔 상태로 호출한다. |
| conditions | `readonly SearchFoldCondition[]` | 필수 | 접힌 동안 보일 조건(`{ label, value }`). 비면 「조건 없음」. |
| summaryMaxWidth | `number` | `320` | 요약 글 최대 폭(px). 넘으면 말줄임, 툴팁에 전체. |

SearchFoldProps

| Prop | 타입 | 기본값 | 설명 |
|---|---|---|---|
| id | `string` | 필수 | `SearchFoldButton` 의 `foldId` 와 같은 값. |
| open | `boolean` | 필수 | 펼쳤는지. |
| children | `ReactNode` | 필수 | `SearchArea`. |

`searchFoldSummary(conditions)` 는 요약 글을 만드는 순수 함수다.

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| `{open ? <SearchArea …/> : null}` 로 접는다 | 조회 영역이 내려가 넣은 값·자동 조회가 사라진다. `SearchFold` 로 감싼다. |
| 요약 없이 접는다(`conditions={[]}` 고정) | 걸린 조건이 숨는다. 값이 있는 조건을 넘긴다. |
| id 를 고정 글자로 준다 | 같은 화면이 두 탭에 열리면 id 가 겹친다. `useId()` 를 쓴다. |
