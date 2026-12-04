# 화면 조작 등록소 (screen-ops · useScreenLimited · useFormScreenOps · createScreenSession)

업무 화면의 조회 조건과 그리드를 밖에서 읽고 조작하는 통로다. `SearchArea` 와 `AgDataGrid` 가 포털 탭 안에서 스스로 올라오므로 화면이 할 일이 거의 없다.

- import: `import { useScreenLimited, screenOpsStore, createScreenSession, type ScreenSession, type ScreenCellChange, type ScreenDescription } from "@dk-oasis/shared/screen-ops";`
- 소스: `src/frontend/shared/src/screen-ops/store.ts`(등록소), `session.ts`(조작), `layout/use-search-screen-ops.ts`·`components/grid/useGridScreenOps.ts`(등록)
- Part B 허용 목록(§1): `screen-ops` OPTIONAL. 화면은 `useScreenLimited`·`useFormScreenOps` 만 쓴다. 나머지는 포털 「AI 도우미」가 쓴다.

## 언제 쓰나

- 화면이 첫 조회 상한으로 잘렸는데 `GridLimitNotice` 를 쓰지 않고 안내를 직접 그린다 → `useScreenLimited(잘렸는가)`. `GridLimitNotice` 는 스스로 알린다.
- 도우미가 그리드에 값을 넣게 하려면 `AgDataGrid` 에 `acceptScreenApply` 를 켠다(도구 창 위젯의 「화면에 넣기」와 같은 prop, 기본 끔). **칸을 고치자마자 서버에 저장하는 화면에는 켜지 않는다.**
- 상세 입력 폼을 도우미가 새로 열고 채우게 하려면 화면에서 `useFormScreenOps` 를 부른다. 저장은 사람이 누른다. **입력하자마자 저장하는 폼에는 쓰지 않는다.**
- 선택 행을 위젯에 넘기는 통로는 [screen-context](screen-context.md) 다.

## 등록되는 것

| 부품 | 올리는 것 | 올리지 않는 것 |
|---|---|---|
| `SearchArea` | `name`·`defaultKey` 가 있는 `SearchField` 의 이름·형식·선택지·값, `onSearch` | 키 없는 칸, 대화 상자 안, 포털 탭 밖 |
| `useFormScreenOps` | 폼 칸의 이름·형식·선택지·값, 새로 쓰기(`onNew`) | `readOnly` 칸에 값 넣기, 포털 탭 밖 |
| `AgDataGrid` | 제목, `rowKey`, 보이는 열, 지금 보이는 행, `loading`, 고친 칸 | 숨긴 열, 필터로 숨은 행, 합계(고정) 행, 대화 상자 안 |

- 화면이 `children` 으로 직접 그린 칸(찾기 팝업 등)과 막은 칸은 읽기만 된다.
- 값 넣기는 보이는 행·보이는 열·편집 가능한 칸·선택지에 있는 값일 때만 되고, 사용자가 고친 것과 같은 `onCellValueChanged` 경로를 탄다.
- 등록은 구독이 없어 화면을 다시 그리지 않는다.

## 표준 사용

```tsx
import { useScreenLimited } from "@dk-oasis/shared/screen-ops";

export function LimitText({ shown, total }: { shown: number; total: number }) {
  const limited = shown < total;
  useScreenLimited(limited);
  return limited ? <span>{`${total}건 중 ${shown}건만 조회했습니다.`}</span> : null;
}
```

상세 폼:

```tsx
import { canDoButton, useUserButtonRbac } from "@dk-oasis/shared/layout";
import { useFormScreenOps, type FormScreenField } from "@dk-oasis/shared/screen-ops";

const FIELDS: FormScreenField[] = [
  { key: "TITLE", label: "제목", maxLength: 200 },
  { key: "START_DT", label: "시작일", type: "date" },
];

// 화면 루트에서
const rbac = useUserButtonRbac(true);
useFormScreenOps({
  formId: "notice", title: "공지 입력", fields: FIELDS,
  values: form, recordKey: form?.NOTICE_ID || "신규", dirty: isDirty, disabled: isBusy,
  onChange: (key, value) => setField(key, value),
  onNew: canDoButton(rbac, SCREEN_ID, "save") ? handleNew : undefined,
});
```

- `onChange` 는 사람이 칸을 고친 것과 같은 함수를 준다. `onNew` 는 [신규] 단추와 같은 함수를 주고, 권한이 없으면 주지 않는다.
- `recordKey` 는 지금 폼이 담은 건을 가린다. 다른 건으로 바뀌면 예약한 값과 되돌리기를 넣지 않는다.

## 포털 쪽 API

| API | 하는 일 |
|---|---|
| `screenOpsStore.get(key)` | 탭(키 = `tabId`, 없으면 `pageId`)에 올라온 것. 없으면 `null` |
| `createScreenSession(getEntry, { blocked? })` | `describe`·`setCond`·`search`·`rows`(조회가 끝난 뒤의 행을 주는 Promise)·`newForm`(폼에서 새로 쓰기)·`fillCell`(예약)·`commit`·`discard`·`undo`(되돌리지 못한 것을 `left` 로 준다)·`editedCount`. `blocked` 가 이유를 주면(대화 상자 열림 등) 조건·조회·값 넣기·되돌리기를 하지 않는다. 조회 중인 그리드에는 값을 넣지 않는다. 그리드에 `loading` 을 주지 않은 화면은 조회가 끝난 때를 행 변화로만 짐작한다 |
| `screenOpsKey(tabId, pageId)` | 등록소 키 |
| `createScreenOpsStore()`·`sameCellValue(a, b)`·`SCREEN_FILL_MAX`·`SCREEN_ROWS_MAX` | 시험·내부용 |

타입: `ScreenOpsStore`·`ScreenSessionDeps`·`ScreenCommitResult`·`ScreenSearchResult`·`ScreenSearchState`·`ScreenCellCheck`·`ScreenColumn`·`ScreenEntry`·`ScreenField`·`ScreenFormDescription`·`ScreenFormOps`·`FormScreenField`·`UseFormScreenOpsOptions`·`ScreenGridDescription`·`ScreenGridHandle`·`ScreenOption`·`ScreenSearchHandle`.

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| 도우미가 쓰는 조건 칸에 `name`·`defaultKey` 가 없음 | 칸마다 키를 준다([search-area](search-area.md)) |
| 칸 편집이 곧 저장인 그리드에 `acceptScreenApply` 를 켬 | 켜지 않는다. 저장은 사용자가 누른다 |
