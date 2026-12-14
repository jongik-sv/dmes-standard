# useMasterCode

마스터 코드(MDM 「마루 코드」)의 항목을 받아 선택 칸 선택지와 코드 → 이름 표시에 쓸 때 쓴다. 조회는 한 번만 돌고 같은 코드를 쓰는 칸들이 결과를 함께 쓴다.

- import: `import { useMasterCode, fetchMasterCode, masterCodeLabels, resetMasterCodeCache, MASTER_CODE_TIMEOUT_MS, type MasterCodeOption, type MasterCodeFallback } from "@dk-oasis/shared/master-code";`
- 소스: `src/frontend/shared/src/master-code/use-master-code.ts`
- 조회: `apiLovMaster(module, code, group?)` → `GET /api/{module}/lov/master/{code}[/{group}]`, 응답 `{ data: [{ value, displayValue }] }`
- Part B 허용 목록(§1): `master-code` SHOULD (2026-12-14 추가).

## 언제 쓰나

- 쓴다: 조회 칸·입력 칸의 `Select`(`options`)·`ComboBox`(`data`) 선택지를 마스터 코드에서 채울 때.
- 쓴다: 그리드 열·상세 칸에 코드 대신 이름을 보일 때(`labelOf(code)`, `labels[code]`).
- 쓰지 않는다: 선택지가 화면 고정 상수일 때. 상수 배열을 `Select options` 에 바로 준다.
- 쓰지 않는다: 업무 표 조회 결과로 선택지를 만들 때(품목·설비 같은 업무 데이터). 화면 api 로 조회한다. 행이 많아 찾아 골라야 하면 `lookup`.
- `ComboBox`·`Select` 는 선택지를 스스로 조회하지 않는다. 이 훅이 만든 `options` 를 넘긴다. 선택지가 많아 검색이 필요하면 `ComboBox`, 적으면 `Select`.
- 같은 일을 하는 화면 폴더 사본(조회 약속 보관·시간 상한)을 새로 만들지 않는다. m-mcm `useCodeOptions`·`useWidgetCategories` 도 안에서 이 훅을 쓴다.

## 표준 사용

```tsx
import { useMasterCode } from "@dk-oasis/shared/master-code";
import { Select } from "@dk-oasis/shared/form";

// 조회가 실패하거나 비었을 때 보일 이름 — 모듈 상수로 둔다.
const CATEGORY_FALLBACK = { TOOL: "도구", INFO: "외부 정보" };

export function CategoryField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { options } = useMasterCode("mcm", "WIDGET_CTG", { fallback: CATEGORY_FALLBACK });
  return <Select value={value} onChange={onChange} options={options} placeholder="선택" />;
}
```

그리드 열에서 이름을 보일 때:

```tsx
const { labelOf } = useMasterCode("mdm", "DEPT");
const columns = useMemo<GridColumn[]>(() => [
  { key: "DEPT_CD", header: "부서", render: (v) => labelOf(v as string) },
], [labelOf]);
```

훅 밖(저장 전 검사·여러 코드 한꺼번에)에서는 `fetchMasterCode`:

```ts
const [depts, grades] = await Promise.all([fetchMasterCode("mdm", "DEPT"), fetchMasterCode("mdm", "GRADE")]);
```

## API

`useMasterCode(module, code, opts?)` → `MasterCodeState`

| 인자 | 타입 | 설명 |
|---|---|---|
| module | `string` | BE 모듈(`mcm`, `mdm` …). URL 의 `/api/{module}` |
| code | `string \| null \| undefined` | 마스터 코드. 비면 조회하지 않는다 |
| opts.group | `string` | 코드 묶음. 주면 `/lov/master/{code}/{group}`. 없음과 `""` 는 같다 |
| opts.fallback | `MasterCodeFallback` | 조회 중·실패·빈 결과일 때 쓸 이름. `{ 코드: 이름 }` 또는 `{ value, label }[]` |

| 반환 | 타입 | 설명 |
|---|---|---|
| options | `MasterCodeOption[]` | 조회 결과. 비어 있으면 fallback, 그것도 없으면 빈 배열. 같은 결과면 같은 참조 |
| labels | `Record<string, string>` | `{ 코드: 이름 }`. fallback 위에 조회 결과를 덮는다 |
| labelOf | `(value) => string` | 코드 → 이름. 모르는 코드는 코드 그대로, 빈 값은 `""`. `labels` 가 바뀔 때만 새 함수 |
| loading | `boolean` | 조회가 끝나지 않았다(code 가 비면 `false`) |
| fromFallback | `boolean` | 조회 결과가 비어 fallback 을 보이는 중 |

훅 밖 함수·상수:

- `fetchMasterCode(module, code, group?)`: `Promise<MasterCodeOption[]>`. 던지지 않는다. 실패·시간 초과는 `[]`.
- `masterCodeLabels(options)`: 선택지 → `{ 코드: 이름 }`.
- `resetMasterCodeCache()`: 보관한 조회를 모두 비운다. 시험용.
- `MASTER_CODE_TIMEOUT_MS`: 시간 상한 8000ms.

`MasterCodeOption`: `value: string`, `label: string`(표시 이름이 비면 코드).

## 보관 규칙

- 보관 키는 (module, code, group) 이다. 같은 키를 동시에 부르면 요청 하나를 함께 기다린다.
- 성공한 비지 않은 결과만 페이지가 살아 있는 동안 보관한다. 실패·8초 시간 초과·빈 결과는 보관하지 않아 다음 마운트에서 다시 조회한다.
- 실패해도 오류 창을 띄우지 않는다. 코드 이름은 부가 정보다. 꼭 이름이 보여야 하면 `fallback` 을 준다.

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| `fallback` 을 렌더 안에서 바뀌는 값으로 만든다(`{ [code]: name }` 계산 등) | 모듈 상수로 둔다. 렌더마다 새 객체여도 내용이 같으면 참조는 지키지만, 내용이 바뀌면 선택지·이름 표가 다시 만들어진다 |
| 화면 폴더에 `apiLovMaster` + 보관 Map + 타이머를 다시 만든다 | 이 훅을 쓴다 |
| 선택지가 나올 때까지 칸을 그리지 않는다(`options.length === 0 ? null : …`) | 칸은 늘 그린다. 선택지는 조회가 끝나면 채워진다 |
| 그룹을 `code` 자리에 넣는다(`useMasterCode("mcm", "DEPT/A")`) | `useMasterCode("mcm", "DEPT", { group: "A" })` |
| 시험에서 `@dk-oasis/shared/http` 를 `vi.mock` 한다(화면 패키지는 shared dist 를 써서 가로채지 못함) | 전역 `fetch` 를 `vi.stubGlobal` 로 바꾼다 — m-mcm `use-widget-categories.test.ts` |
| 루트 `@dk-oasis/shared` 에서 import 하려 한다 | 서브패스 `@dk-oasis/shared/master-code` 만 쓴다(루트에서 다시 내보내지 않는다 — 보관소가 둘로 갈린다) |

## 실제 사용 예

- `src/frontend/m-mcm/widget-types/_query/use-code-options.ts`: `useCodeOptions`·`fetchCodeOptions` 가 `useMasterCode("mcm", 그룹)`·`fetchMasterCode` 를 감싼다(조회 칸 `select`·`multi` 의 `codeGroup`).
- `src/frontend/m-mcm/page-components/csa/commWidgetMng/use-widget-categories.ts`: 위젯 분류(WIDGET_CTG) 선택지·이름 표.
