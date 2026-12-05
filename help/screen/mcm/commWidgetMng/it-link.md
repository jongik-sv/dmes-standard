---
이름: 업무 화면과 위젯 값 연결 안내
설명: 값 채우기 설정과 화면·위젯의 값 연결 개발 방법을 설명합니다
---

## 2. 관리자 편

위젯 관리(공통관리 > 시스템관리 > 위젯 관리)에서 설정합니다. 유형 「룰 계산기」 의 일반 설명은 [위젯 만드는 여러 가지 방법](./it.md) 에 있습니다.

### 2.1 화면 값 채우기 방식(fillMode)

유형 설정의 「화면 값 채우기」 에서 선택합니다. 정의 설정 JSON 의 `fillMode` 에 저장됩니다.

| 선택지 | 값 | 동작 | 기본 |
|---|---|---|---|
| 자동으로 채움 | `auto` | 행을 선택하면 이름이 같은 입력 칸을 자동으로 채웁니다 | 기본 |
| 버튼을 눌러 채움 | `button` | [화면 값 넣기] 를 눌렀을 때만 채웁니다. 이미 수정한 칸도 덮어씁니다 | |
| 채우지 않음 | `off` | 업무 화면 값을 사용하지 않습니다 | |

`fillMode` 가 비어 있거나 알 수 없는 값이면 `auto` 로 처리합니다. 이 설정은 값을 **받아 채우는 쪽**에만 적용됩니다. 결과를 화면에 다시 입력하는 [화면에 넣기] 는 이 설정과 관계없이, 활성 업무 화면이 값 받기를 켰을 때 나타납니다.

### 2.2 배치(PLACE_TP)

공통 칸 「배치」 는 위젯을 사용할 화면을 정합니다.

| 선택지 | 값 | 위젯 화면(보드) 서랍 | 「도구」 메뉴 |
|---|---|---|---|
| 유형 기본 | 비움 | 항상 보임 | 유형의 `floatable` 이 켜진 위젯만 |
| 위젯 화면 | `W` | 보임 | 안 보임 |
| 업무 화면 | `B` | 안 보임 | 보임 |
| 둘 다 | `A` | 보임 | 보임 |

`A` 와 `B` 는 유형의 `floatable` 과 관계없이 도구 창으로 열립니다. 값 연결은 도구 창에서만 동작합니다. 따라서 도구 창으로 열리지 않는 배치에서는 사용할 수 없습니다. `W`, 또는 `floatable` 이 꺼진 유형의 「유형 기본」 이 여기에 해당합니다. 룰 계산기 유형은 `floatable` 이 켜져 있습니다.

### 2.3 룰·룰 세트 정하기

1. 유형 「룰 계산기」 로 새 위젯을 등록하고 「대상」 에서 종류(룰 또는 룰 세트)와 ID 를 입력합니다. 예: 룰 `M47C0001`, 룰 세트 `M47_COAT_WT`.
2. ID 를 모르면 「찾기」 의 입력 칸에 이름 또는 ID 일부를 입력하고 [찾기] 를 누릅니다. 목록에서 항목을 선택하면 종류와 ID 가 채워집니다. 결과가 한도를 넘으면 안내가 나오므로 검색어를 좁힙니다.
3. [입력 칸 확인] 으로 입력 칸 모양을 미리 확인합니다. 내가 작성 중인 DRAFT 버전이 있으면 DRAFT 기준으로 표시합니다. 위젯 실행에는 확정 버전만 사용합니다.
4. 룰 세트는 「중간값」 의 「단계별 중간값 보이기」 로 앞 룰 결과의 표시 여부를 정합니다. 룰 세트에서 앞 룰 결과로 채워지는 변수는 입력 칸에서 빠집니다.
5. 입력 칸 이름이 업무 화면 그리드의 칸 이름과 같으면 값이 채워집니다. 이름을 같게 맞추기 어려운 화면은 룰의 변수 이름을 그리드 칸 이름에 맞춥니다(대소문자·밑줄 차이는 무시).

## 3. 개발자 편

화면 문맥의 공통 통로는 `@dk-oasis/shared/screen-context` 가 제공합니다. 부품별 규격은 `.claude/skills/mantine-aggrid-ui/references/components/screen-context.md` 가 정본입니다.

### 3.1 화면이 값을 내놓는 법

| 방법 | 설명 |
|---|---|
| `AgDataGrid` 자동 게시 | 코드를 수정하지 않아도 기본으로 켜져 있습니다. 선택 행의 colDef `field` 값을 게시합니다. 선택 행이 여러 개이면 마지막으로 선택한 행, 없으면 포커스 행을 사용합니다 |
| 끄기 | `publishScreenContext={false}` 를 지정합니다. 이미 게시한 문맥은 해제합니다 |
| `usePublishScreenContext(values, { source?, enabled? })` | 폼 화면이 직접 게시합니다. `values` 를 렌더마다 새로 만들어도 내용이 같으면 다시 렌더링하지 않습니다. 언마운트하면 게시를 해제합니다 |
| `useScreenContextPublisher()` | 이벤트마다 명령형으로 게시합니다(`publish`, `owned`, `clear`, `owner`) |

```tsx
// 폼 화면이 입력값을 도구 창에 알립니다.
usePublishScreenContext({ THK: form.thk, COIL_WIDTH: form.width }, { source: "form" });
```

그리드 자동 게시는 값을 다음과 같이 변환합니다.

- 숫자와 문자열은 그대로 게시합니다.
- null 과 NaN 은 null 로 게시합니다.
- 불리언은 `"true"`, `"false"`, 날짜는 ISO 문자열로 게시합니다.
- 객체와 배열은 게시에서 제외합니다.

폼 게시 훅(`usePublishScreenContext`, `publish`)은 값을 변환하지 않습니다. 따라서 문자열, 숫자, null 로 전달해야 합니다.

### 3.2 화면이 값을 받는 법

그리드는 `acceptScreenApply` 를 켭니다. 데이터를 변경하는 기능이므로 **기본은 끔**입니다.

```tsx
<AgDataGrid columns={columns} data={rows} selectable acceptScreenApply onCellValueChanged={handleCellValueChanged} />
```

폼 화면은 처리기를 등록합니다. 처리기는 입력한 키와 입력하지 못한 키를 반환합니다.

```tsx
useScreenApplyHandler(async (values) => {
  return { applied: [...], skipped: [...] }; // 키 비교는 normalizeScreenKey 로 합니다
});
```

그리드가 값을 입력하는 규칙은 다음과 같습니다.

- 대상은 선택 행(없으면 포커스 행)입니다. field 가 일치하는 **보이는 편집 가능한 열**에만 입력합니다.
- 편집 불가 열, 숨긴 열, 없는 키, 같은 칸을 참조하는 두 번째 키는 skipped 입니다.
- 값은 칸의 `cellDataType` 에 맞춰 변환합니다(숫자 문자열은 숫자로, 숫자는 글자로, `"true"`, `"false"` 는 불리언으로). 변환할 수 없거나 ag-grid 가 거부한 값은 skipped 입니다.
- `setDataValue` 로 입력하므로 사용자가 직접 수정한 것과 같은 경로(행 수정 표시, `onCellValueChanged`)로 처리됩니다.
- 처리기에서 예외가 발생하면 저장소가 예외를 처리하고 모든 키를 skipped 로 반환합니다.
- 활성 탭에 처리기가 없으면 `screenApply.available` 이 false 이고, `apply` 는 모든 키를 skipped 로 반환합니다.

### 3.3 위젯이 쓰는 법

위젯 본체 props 로 `screenContext`(활성 탭의 문맥) 와 `screenApply`(역방향 통로) 가 전달됩니다. 이 두 값은 도구 창(도크)에서만 채워집니다. 보드에서는 null 이거나 전달되지 않습니다.

```tsx
const ctx = props.screenContext;
const thk = findScreenContextValue(ctx?.values, "thk"); // THK, thk, Thk 모두 찾음
// 없으면 undefined, 있고 비었으면 null, 0 과 빈 문자열은 비어 있음이 아닙니다.

if (props.screenApply?.available) {
  const { applied, skipped } = await props.screenApply.apply({ weight: "12.3" }, { label: "원판 중량" });
}
```

룰 계산기의 구현은 `src/frontend/m-mcm/widget-types/rule-calc/`(`use-rule-calc.ts` 의 채움 키 판정, `screen-apply.ts` 의 `readScreenApply`)를 참고합니다.

### 3.4 키 정규화 규칙

`normalizeScreenKey` 는 공백, 밑줄, 하이픈을 제거하고 소문자로 변환합니다.

| 원래 이름 | 정규형 |
|---|---|
| `THK`, `thk`, `Thk` | `thk` |
| `COIL_WIDTH`, `coilWidth`, `coil-width`, `Coil Width` | `coilwidth` |

`findScreenContextValue` 는 표기가 정확히 같은 키를 먼저 찾고, 없으면 정규형이 같은 첫 키를 사용합니다. 정규형이 같은 키가 여러 개이면 먼저 나온 키를 사용합니다.

### 3.5 주의

| 항목 | 내용 |
|---|---|
| 마지막 게시자 우선 | 한 화면에 그리드가 여러 개이면 마지막으로 행을 선택한 그리드가 우선합니다. 마지막 게시자가 아닌 그리드는 데이터 갱신이나 칸 값 변경만으로 문맥을 가져가지 못합니다. 다만 `selectedRows` 로 선택을 제어하는 그리드는 데이터가 바뀌어 선택이 다시 맞춰질 때 사용자 조작으로 처리될 수 있습니다 |
| 대화 상자 제외 | `role="dialog"` 안의 그리드는 게시와 받기를 모두 하지 않습니다 |
| 받기는 한 곳에만 | 모든 그리드에 `acceptScreenApply` 를 켜지 않습니다. 입력을 받을 그리드 한 곳에만 켭니다. 받기를 켠 곳이 여러 개이면, 마지막으로 행을 선택한 그리드가 받기를 켠 경우 그 그리드가 받습니다. 그렇지 않으면 마지막으로 처리기를 등록한 곳이 받습니다 |
| 편집 가능한 열만 | 받기는 편집 가능하고 보이는 열에만 입력합니다. 게시는 숨긴 열 값도 포함합니다 |
| 직접 읽지 않기 | `ctx.values.COIL_WIDTH` 처럼 직접 읽지 말고 `findScreenContextValue` 를 사용합니다 |
| 보드에서는 null | 보드에서는 `screenContext`, `screenApply` 가 null 이므로 빈 값의 입력 칸도 그려야 합니다 |
| available 확인 | `screenApply.available` 을 확인하지 않고 [화면에 넣기] 를 표시하지 않습니다 |
| 전역 단일 저장소 | `screenContextStore`, `screenApplyStore` 는 `globalThis` 단일 인스턴스입니다. 직접 import 해 복제하지 말고 훅으로 게시하고 구독합니다 |
