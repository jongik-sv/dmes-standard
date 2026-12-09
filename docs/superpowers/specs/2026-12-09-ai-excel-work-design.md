# AI 채팅창 — 엑셀 작업 지시서(피벗·필터·수식) 설계

- 날짜: 2026-12-09
- 상태: 승인(12-09 「알아서 작업해」 — 코드/이름·shared 변경 포함 작성 측 판단으로 진행)
- 브랜치: `jongik-sv/ai-excel-work`
- 관련: [AI 채팅창 설계](2026-12-03-ai-chat-panel-design.md), [A2UI 설계](2026-12-08-a2ui-chat-design.md)

## 1. 하려는 일과 까닭

사용자가 채팅창에 「거래처별 소모량 피벗으로 받아줘」「KG 만 걸러서 금액 열 붙여 줘」처럼 말하면, AI 가 지금 목록을 엑셀로 내려받으면서 피벗·필터·수식 작업까지 해 둔 파일을 준다. 사용자가 받은 파일에서 같은 작업을 다시 하지 않게 하는 것이 목적이다.

- 기준 프로그램은 **엑셀**이다(사용자 결정, 12-09). 대부분의 PC 에 엑셀이 있다. 맥의 GridCraft·LibreOffice 는 보조로 본다.
- 쓰는 사람(제안, 고칠 수 있음): 목록을 받아 보고·분석에 바로 쓰는 현업·관리 담당자. 받은 파일을 엑셀에서 더 돌려 보는 경우도 있으므로 피벗은 **엑셀이 아는 진짜 피벗 표**(필드를 끌어 바꿀 수 있는 것)로 만든다.

## 2. 목표 · 목표 아님 · 실패로 보는 것

목표
- AI 가 짧은 **작업 지시서**(JSON)만 쓰고, 파일은 shared 공통 부품이 만든다. 모든 그리드의 엑셀 출력에 저절로 붙는다(화면별 코드 없음).
- 1차 지원 작업: 피벗 표, 필터(조건에 맞지 않는 행 숨김), 계산 열(수식), 정렬, 합계 행.
- 엑셀·GridCraft·LibreOffice 에서 파일을 열자마자 결과가 보인다.

목표 아님(1차)
- 차트, 색·조건부 서식, 매크로, 시트 보호.
- 사용자가 가진 엑셀 파일을 올려 고치기.
- 여러 그리드를 한 파일에 담기.
- 피벗의 날짜 묶기(월·분기), 피벗 보고서 필터 영역, 계산 필드.
- 서버에서 파일 만들기(GridCraft·엑셀 엔진 서버 설치).

실패로 보는 것(돌아가도 안 되는 것)
- 파일 속 수식이 밖으로 데이터를 보낸다(`WEBSERVICE`·`HYPERLINK`·DDE `cmd|` 등). 데이터 칸의 글이 수식으로 실행된다(`=` 로 시작하는 값).
- 지시서 없는 기존 [엑셀] 버튼·메뉴 동작이 바뀌거나 느려진다.
- 사용자가 엑셀을 말하지 않았는데 내려받는다(기존 규칙 유지, AiPanelPrompt 34행).
- 쪽으로 나눠 받은 목록·일부만 조회된 목록을 전체 집계처럼 말한다.

## 3. 확인한 사실(12-09 실측)

| 확인 | 결과 |
|---|---|
| 지금 엑셀 출력 | 브라우저에서 SheetJS 무료판 `xlsx` 0.18.5 로 만든다(`shared/src/utils/libExcel.ts`). 피벗·필터 조건·서식은 쓸 수 없다 |
| ExcelJS 4.4.0 | 배포본에 피벗 쓰기 코드 없음(`addPivotTable` 없음) |
| 압축 부품 | `jszip`·`fflate` 등 설치 안 됨. shared 가 호스트에 없는 부품을 불러 「Module not found」 난 전례(file-saver)가 libExcel.ts 주석에 있다 |
| 피벗 설계도만 넣은 파일 + `refreshOnLoad="1"` | win144 엑셀 16: 열 때 피벗을 채움(금액 총합 27,979,800 일치). LibreOffice: 채움. **GridCraft: 비어 보임** |
| 피벗 결과까지 미리 넣은 파일 | GridCraft: 정상 표시. 엑셀은 열 때 다시 계산해 덮어쓴다 |
| 수식 칸 `<f>` 만(캐시값 없음) | 엑셀은 계산, 미리보기·일부 뷰어는 빈칸 → 캐시값 `<v>` 를 함께 넣어야 함 |
| 제한된 보기(인터넷에서 받은 파일) | SSH 세션에서는 시험 못 함(`0x800A03EC`). 결과를 미리 넣어 두면 영향 없음 |
| 회사 PC | 엑셀이 저장한 파일은 문서 보안(DOCUMENT SAFER)이 암호화한다. 우리가 내려주는 파일 생성과는 무관 |
| AI 경로 | `screen.gridMenu(gridId, "excel", 인자)` 가 이미 셋째 인자를 넘기지만 `grid-screen-menu.ts` 의 `runs.excel` 이 무시하고 `exportExcel()` 은 인자가 없다 |

## 4. 방법 비교

| 방법 | 내용 | 장단점 |
|---|---|---|
| **A. 작업 지시서(선택)** | AI 는 지시서만 쓰고 shared 부품이 파일을 만든다 | 서버 변경 없음, 사내 모델도 짧은 JSON 은 잘 씀, 모든 그리드에 자동. 지시서에 정한 작업만 됨 |
| B. AI 가 파일 코드 직접 작성 | 격리 실행 안에서 엑셀 부품을 직접 다룸 | 자유롭지만 피벗 XML 이 까다로워 자주 틀림 |
| C. 서버에서 완성본 | GridCraft 등 엔진을 서버에 둠 | 설치·운영 부담. 엑셀이 기본이면 필요 없음 |

사용자가 A 를 골랐다(12-09).

## 5. 설계

### 5-1. 호출

```js
await screen.gridMenu("main", "excel", {
  formulas: [{ key: "amt", label: "금액", expr: "{csmQty} * {unitPrice}" }],
  filters:  [{ column: "csmUnt", values: ["KG"] }],
  sort:     [{ column: "csmQty", order: "desc" }],
  totalRow: true,
  pivots:   [{ sheet: "품목별", rows: ["smtlKndTp"], columns: ["csmUnt"],
               values: [{ column: "csmQty", func: "sum" }, { column: "amt", func: "sum" }] }],
});
```

- 인자가 없으면 **지금과 똑같은** 길(SheetJS)로 내려받는다. 인자가 있을 때만 새 작성기를 쓴다.
- 열은 늘 그리드 열 **key** 로 적는다(AI 가 rows() 로 보는 이름). 계산 열은 자기 `key` 로 다른 작업에서 부를 수 있다.
- 돌려주는 값: 지금의 `{shown, hidden, filters, rowCount}` 에 `work: {pivots, filtered, formulas, rows}` 요약을 더한다. 지시서가 틀리면 파일을 만들지 않고 `{ok:false, reason}` 으로 무엇이 틀렸는지 알린다.

### 5-2. 작업 지시서 형식(`ExcelWorkOrder`)

| 항목 | 형식 | 규칙 |
|---|---|---|
| `sheetName?` | 글 | 데이터 시트 이름. 기본은 화면이 정한 시트 이름, 없으면 목록 제목(「Sheet1」 대신). *(구현 중 작성 측 판단)* |
| `formulas?` | `{key, label, expr}[]` | 최대 5개. `expr` 은 `{열key}`·숫자·`"글"`·연산자 `+ - * / ^ & = <> < > <= >= ( ) , %`·허용 함수만. 셀 주소(A1)·시트 참조·`!`·`|`·`[`·`$` 는 거부 |
| `filters?` | `{column, values?} \| {column, op, value}` 배열 | 최대 5개. `values` = 이 값들만 보임, `op` 는 `= <> > >= < <=`. 조건끼리는 모두 만족(AND) |
| `sort?` | `{column, order: "asc"\|"desc"}[]` | 최대 3개. 행을 그 순서로 쓴다 |
| `totalRow?` | `true` 또는 열 배열 | 데이터 아래 합계 행 — `SUBTOTAL(109, …)`(걸러진 행 제외 합계). `true` 면 모든 숫자 열, 배열이면 그 열만(단가처럼 더해도 뜻 없는 열을 빼려고). 데이터와 한 줄 띄운다 — 바로 붙이면 엑셀이 열 때 필터 범위를 합계 행까지 늘린다(win144 실측). *(구현 중 작성 측 판단)* |
| `pivots?` | 배열 | 최대 3개. 아래 |

피벗 하나: `{ sheet?, rows: [열], columns?: [열], values: [{column, func?, label?}] }`
- `rows`+`columns` 합쳐 최대 4개, `values` 최대 4개. `func`: `sum`(기본)·`count`·`average`·`max`·`min`.
- `count` 외 집계는 숫자 열만. 숫자 열 = 그리드 열 `type: "number"` 이거나, 내보낼 행에서 빈칸이 아닌 값이 **모두 JS 숫자**인 열, 또는 계산 열. 숫자 모양 글(`"0012"`)은 글로 본다(코드를 더하지 않게). *(작성 측 판단 — 빌더 점검 1)* 행·열 항목의 서로 다른 값은 1,000개까지(넘으면 거부하고 까닭을 알림).
- 피벗은 엑셀 동작과 같이 **필터와 무관하게 전체 행**을 집계한다. 「KG 만 피벗」은 AI 가 먼저 그리드 `columnFilter` 로 거른 뒤 내려받는다(안내문에 적음).

허용 함수(1차): `SUM AVERAGE MIN MAX ROUND ROUNDUP ROUNDDOWN INT MOD ABS IF IFERROR AND OR NOT LEN LEFT RIGHT MID TRIM UPPER LOWER VALUE`. 글 잇기는 `&` 연산자로 한다 — 엑셀 2016 에서 `#NAME?` 이 나는 `CONCAT` 은 뺀다. 피벗 버전 속성도 엑셀 2010 이상이 읽는 값(`createdVersion="3"` 이상 최소)으로 쓴다. *(작성 측 판단 — 빌더 점검 5)* 작성기는 이 함수들을 직접 계산해 캐시값을 넣으므로, 계산기가 아는 함수만 허용한다.

### 5-3. 파일 작성기(shared 새 모듈)

위치(제안): `shared/src/utils/excel-work/` — `types.ts`(지시서 형식), `validate.ts`(검사·함수 허용 목록), `formula.ts`(수식 해석·행별 A1 수식 변환·계산), `pivot.ts`(집계·배치), `writer.ts`(xlsx 부품 XML), `zip.ts`(압축).

- **새 npm 부품을 넣지 않는다.** 압축은 직접 쓴다(무압축 저장 또는 브라우저 `CompressionStream("deflate-raw")`, 빌더 선택). 새 부품이 꼭 필요하면 shared 만이 아니라 호스트 m-mcm 에도 설치해야 한다(file-saver 전례).
- 데이터 시트: 머리글 = 그리드 열 제목. 제목이 겹치면 「일자」「일자 (2)」로 바꿔 유일하게 한다(피벗 필드 이름은 머리글과 같아야 함). 코드 열(그리드 열에 `options` 가 있는 열)은 **화면에 보이는 이름**으로 쓴다 — 피벗 행·열 제목도 이름이 된다. 지시서 없는 내려받기는 지금처럼 원래 값이다. 필터 `values` 는 코드로 적어도 이름으로 적어도 맞춘다. *(작성 측 판단 — 빌더 점검 3, 보고용 목적)* 글 값은 늘 글 칸(인라인/공유 문자열)으로 쓴다 — `=` 로 시작해도 수식이 되지 않는다. 숫자 열 값이 숫자 모양 글이면 숫자로 쓴다. 날짜는 지금처럼 원래 값 그대로.
- 계산 열: 행마다 `{key}` 를 그 행의 셀 주소로 바꾼 `<f>` 와 계산한 `<v>` 를 함께 쓴다. AI 가 A1 주소를 직접 쓰지 않게 한다(GridCraft `range.fill` 이 주소를 엉뚱하게 옮긴 실측 사례).
- 필터: `<autoFilter>` 에 열별 조건(`filterColumn`)을 쓰고, **조건에 안 맞는 행에 `hidden="1"`** 을 단다(엑셀은 열 때 필터를 다시 적용하지 않는다). `_xlnm._FilterDatabase` 이름도 쓴다.
- 피벗: 피벗 시트마다 ① `pivotCacheDefinition`(`refreshOnLoad="1"`, `saveData="0"`, 행·열 필드의 `sharedItems`, 숫자 필드의 min/max) ② `pivotTableDefinition`(행·열·값 필드, `location`) ③ **집계 결과를 시트 칸에 미리 써 둔다**(엑셀 「압축 형식」 배치와 같은 모양: 「행 레이블」「열 레이블」「총합계」). 엑셀은 열 때 다시 계산해 덮어쓰고, 다시 계산하지 않는 뷰어도 결과가 보인다. 레코드(`pivotCacheRecords`)는 넣지 않는다.
- 행 수: 지시서가 있으면 **30,000행까지**만 만든다. 넘으면 파일을 만들지 않고 「조건을 좁혀 다시 조회」하라고 알린다(브라우저 메인 스레드에서 메모리로 짓는 방식의 한계). 지시서 없는 내려받기는 지금처럼 제한 없음. *(작성 측 판단 — 빌더 점검 4)*
- 숨긴 열·열 순서·정렬·그리드 필터는 지금 엑셀 출력과 같은 규칙(useGridExcelExport)으로 행·열을 얻은 뒤 지시서를 적용한다.

### 5-4. 바뀌는 기존 코드

| 파일 | 바뀜 |
|---|---|
| `shared/src/components/grid/grid-panel-context.ts` | `exportExcel?(order?: ExcelWorkOrder): Promise<ExcelWorkSummary \| void>` — 인자와 돌려주는 값 추가 **(기존 shared 동작 변경 — 승인 필요)** |
| `shared/src/components/grid/AgDataGridExcel.tsx` | `useGridExcelExport` 가 지시서를 받으면 새 작성기, 없으면 기존 `exportToExcel` **(승인 필요)** |
| `shared/src/components/grid/AgDataGrid.tsx` | GridPanel 에 올리는 `exportExcel` 이 인자를 넘김 |
| `shared/src/components/grid/grid-screen-menu.ts` | `runs.excel` 이 인자를 검사해 넘기고, 틀리면 `fail(까닭)` |
| `shared/src/screen-ops/types.ts` | `ScreenGridMenu.run` 결과에 `work` 요약 칸 추가 **(승인 필요)** |
| `shared/src/screen-ops/session.ts` | `gridMenu` 가 `work` 요약을 그대로 돌려줌 **(승인 필요)**. 지시서 오류는 지금처럼 던져서(`{ok:false}` → 예외) AI 가 까닭을 받는다 |
| `m-mcm/lib/ai-panel/code-runner.ts` | 결과 줄 「엑셀 출력(피벗 1·필터 1·수식 1)」 |
| `mcm-core/.../AiPanelPrompt.java` 86·87·102행 | `excel` 인자 설명, 「KG 만 피벗」은 columnFilter 먼저, thisPageOnly·limited 면 일부 집계라고 말하기 |

확인 카드: 엑셀 출력은 내려받기만 하므로 지금처럼 확인 없이 바로 한다. 대신 결과 줄과 답에 지시서 요약을 보인다.

### 5-5. 시험

- 단위: 지시서 검사(거부 규칙·허용 함수), 수식 변환·계산, 피벗 집계·배치, 필터 숨김 행, 머리글 중복 처리, 작성 결과를 SheetJS 로 다시 읽어 칸 값 확인, 피벗 부품 XML 존재·필드 이름 일치.
- `code-runner.test.ts`: `gridMenu("main","excel",order)` 전달·결과 줄. `AiPanelServiceTest`: 안내문 문구.
- 사람 확인: 같은 파일을 win144 엑셀(COM 으로 피벗 범위 읽기)·LibreOffice·GridCraft 로 열어 결과 일치. 실제 화면(소모실적 조회 샘플)에서 채팅으로 「품목별·단위별 소모량 피벗, 금액 열 추가」.

## 6. 빌더에게 맡기는 것

- 압축 방식(무압축 저장 / `CompressionStream`).
- 피벗 미리 채움 배치의 세부 모양(엑셀 압축 형식과 똑같이 맞출 필요는 없음 — 열면 엑셀이 덮어씀).
- 모듈 안 파일 나눔.

## 7. 승인 받을 것

1. 위 방식(A, 결과 미리 채움 + 열 때 새로 계산).
2. 기존 shared 동작 변경(5-4 표의 「승인 필요」 네 곳: `exportExcel` 인자·결과, `useGridExcelExport` 분기, `ScreenGridMenu` 결과 형식, `session.gridMenu` 전달). 인자가 없을 때 동작은 그대로다.
3. 1차 범위(피벗·필터·계산 열·정렬·합계 행)와 목표 아님 목록.

## 구현 중 더한 판단(12-09)

- 지시서는 평범한 객체만 받는다. `exportExcel` 을 단추 `onClick` 에 바로 이어도 클릭 이벤트를 지시서로 보지 않게 한다.
- 피벗 항목 순서는 엑셀과 같게 대소문자 무시·영문이 한글보다 앞이다.
- 확인: win144 엑셀 16(피벗 다시 계산·필터 조건 2개·숨긴 행 12개·합계 1000/113,280 일치·피벗 시트에 남는 칸 없음), LibreOffice, GridCraft(미리 채운 결과가 보임), 포털 채팅 두 번(피벗+계산 열, 필터+정렬+합계 행).

