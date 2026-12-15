---
이름: 항목 편집 — IT 담당자 안내
설명: 항목 선분 저장 규칙, 카테고리·CSV·이력 처리와 장애 대응을 설명합니다
찾는 말: [선분 저장, row_version, ROW_VERSION_CONFLICT, 닫힌 키, CHK3, CHK5-1, 계층 대조, CSV 20열, dryRun, BASE 카테고리, RESERVED_CATEGORY, REGEX 카테고리, TABLE 소속, truncated, DataItemSaveCore, dataCateEdit, dataHistory, dataCsvUploadPop]
---

# 항목 편집 IT 담당자 안내

항목 편집 화면의 저장 규칙, 카테고리·CSV 업로드·이력 처리, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 이 화면은 OASIS 서비스 4개를 호출합니다. 항목(dataItemMng), 카테고리(dataCateEdit), 이력(dataHistory), CSV 팝업(dataCsvUploadPop)입니다.
- 카테고리·이력은 D-104 에 따라 옛 화면을 이 화면에 통합했습니다. 서비스·OBJECT·권한은 그대로 유지했습니다.

| 항목 | 내용 |
|---|---|
| 화면 | 항목 편집 · `mdm:dmd/dataItemMng` · 메뉴 마루 MDM > dmd |
| OASIS 서비스 | `/api/mdm/oasis/{dataItemMng·dataCateEdit·dataHistory·dataCsvUploadPop}/{action}` |
| 동작(dataItemMng) | `view` · `search` · `reg`→`register` · `save`→`modify` · `delete`→`close` · `restore`→`reopen` |
| 동작(dataCateEdit) | `search` · `view` · `compare` · `reg` · `save` · `delete`(닫기) · `restore` |
| 동작(나머지) | dataHistory `view`·`search`, dataCsvUploadPop `validate`·`save` |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dmd/` 의 같은 이름 `.bpmn` 4개 |
| 서비스 빈 | `dataItemMngService` · `dataCateEditService` · `dataHistoryService` · `dataCsvUploadPopService` (`mdm/lib/…/mdm/dmd/<서비스>/service/`) |
| 저장 코어 | `common/segment/DataItemSaveCore.java`(항목) · `DataCategorySegmentCore.java`(카테고리·소속) |
| 주 테이블 | `TB_MDM_DATA_ITEM`·`TB_MDM_DATA_CATE`·`TB_MDM_DATA_CATE_ITEM`(쓰기), `TB_MDM_DATA`(잠금·머리 조회) |
| 트랜잭션 | BPMN 1회 호출 = 트랜잭션 1개. 서비스·코어는 `@Transactional` 없이 `TransactionTemplate` 으로 참여 |
| 줄 번호 기준 | `d0f569e59` |

## 업무 목적

- 마스터 데이터(기준정보 묶음) 하나의 항목을 추가·수정·닫기·다시 열기합니다. 항목은 삭제하지 않고 기간(선분)으로 유지합니다.
- 마스터 데이터 자체(키 패턴·계층 칸 수·추가 컬럼 라벨·폐기)는 마스터 데이터 화면(dataMng)에서 정합니다. 이 화면은 그 값을 조회만 합니다.
- 원천이 MDM 이고 상태가 INUSE 인 마스터 데이터만 수정할 수 있습니다. EXTERNAL 원천은 외부 시스템이 API 경로로 등록합니다.
- 카테고리로 항목을 묶습니다. REGEX 는 정규식으로, TABLE 은 소속을 직접 선택해 묶습니다. BASE(전체)는 마스터 데이터를 등록할 때 생성됩니다.

### 누가 언제 쓰나

| 상황 | 처리 | 다음 화면 |
|---|---|---|
| 새 마스터 데이터 등록 직후 | 항목 입력(한 건씩 또는 CSV) | - |
| 값 변경 | 행에서 수정하고 행 [저장]. 옛 값은 이력에 남음 | - |
| 더 이상 사용하지 않는 항목 | [닫기]. 다시 사용하려면 [다시 열기] | - |
| 키 패턴·라벨 변경 필요 | 이 화면에서는 할 수 없음 | 마스터 데이터 |

## 핵심 규칙

### 선분 저장 규칙

항목·카테고리·소속은 모두 같은 선분 형태로 저장합니다.

```text
열린 행   = VALID_TO = 9999-12-31 00:00:00 (OPEN_END)
수정      = 열린 행 VALID_TO = at, 같은 at 으로 새 열린 행. ROW_VERSION = 옛 행 + 1
값이 같음 = 쓰지 않음(NONE)
닫기      = 열린 행 VALID_TO = at, 새 행 없음, 물리 삭제 없음
다시 열기 = 마지막 행 값을 복사한 새 열린 행(VALID_FROM = at)
at        = 초 단위 지금. 그 키의 최대 경계 이상이면 최대 경계 + 1초
```

- 마스터 데이터 한 건에 대한 쓰기는 `TB_MDM_DATA` 행 잠금으로 순서대로 처리합니다. 잠금 문은 `LAST_CHG_SEQ = LAST_CHG_SEQ` 자기 대입 UPDATE 입니다(`DataSegmentLock` :27).
- 잠근 뒤 머리(상태·원천·키 패턴·계층 칸 수·라벨)를 다시 조회하고, 그 값으로 검사합니다.
- 수정·닫기·다시 열기는 화면이 보낸 `expectedRowVersion` 이 그 키 마지막 행의 `ROW_VERSION` 과 같아야 합니다. 다르면 `다른 사용자가 수정했습니다. 다시 불러오세요`(MDM001).
- 경계 계산: `SegmentBoundary.next` :17 · 쓰기: `DataItemSegmentStore.modifyOpen` :53

### 저장 검사 순서

`DataItemChecks` 가 경로(SCREEN·CSV·API)별로 실행합니다. 1·2 는 즉시 거절하고, 3 이후는 모아서 한 번에 거절합니다.

| 번호 | 검사 | 문구(접두) |
|---|---|---|
| 1 | 상태가 DEPRECATED 면 모든 쓰기 거절 | `폐기된 마스터 데이터입니다` |
| 2 | SCREEN·CSV 는 원천 MDM 만 허용 | `원천이 맞지 않아 저장할 수 없습니다` |
| 3 | 새 키는 키 패턴(`CODE_PATTERN`)에 맞아야 함 | `키를 입력하세요` · `키가 키 패턴에 맞지 않습니다(패턴): 키` |
| 4 | 이름 필수 | `이름을 입력하세요` |
| 5 | 라벨 없는 추가 컬럼에 값 금지 | `라벨이 없는 추가 컬럼에는 값을 넣을 수 없습니다` |
| 5-1 | 계층 중간 칸 비움·콤마/공백, 같은 계층 값이 다른 상위 아래에 있음 | `계층 중간 칸이 비어 있습니다` · `계층 값에 콤마·공백을 쓸 수 없습니다` · `같은 계층 값이 다른 상위 아래에 있습니다` |
| 5-2 | 계층 칸 수(`LVL_CNT`)보다 뒤 칸에 값 금지 | `계층 칸 수보다 뒤 칸에 값이 있습니다` |
| 6 | 새 키가 이미 있음 | `이미 있는 키입니다` · `닫힌 키입니다. 새로 등록할 수 없으니 다시 여세요` |
| LEN | 키·계층 50자, 글 칸 4000바이트 | `…은 50자를 넘을 수 없습니다` · `…은 4000바이트(한글 약 1,333자)를 넘을 수 없습니다` |

- 이름·약칭·설명·추가 컬럼은 앞뒤 공백을 제거하고, 비어 있으면 NULL 로 저장합니다(`DataItemValue.clean` :78).
- 소스: `requireActive` :46 · `requireSourcePath` :54 · `rowIssues` :81 · `lengthIssues` :127 · `hierarchyIssues` :148

### 카테고리 규칙

- BASE 는 예약 카테고리입니다. 마스터 데이터를 등록할 때 REGEX `.*`·대상 KEY·이름 「전체」로 생성합니다(`DataMngService.java` :125-128). 수정하거나 닫으면 `예약 카테고리 BASE 는 편집·삭제할 수 없습니다`(MDM012).
- REGEX 는 식과 대상이 모두 있어야 하고, 대상은 KEY·LVL1-5·ATTR01-10 중 하나입니다. TABLE 은 식·대상이 없어야 합니다(`cateDefIssues` :173, DB 제약 `CK_TB_MDM_DATA_CATE_DEF`).
- REGEX 소속 = 열린 항목 중 대상 칸 값이 정규식 전체와 일치하는 항목. 대상 칸이 NULL 이면 일치하지 않습니다(`DataCategoryResolver.matches` :84).
- TABLE 소속은 열린 항목 × 열린 TABLE 카테고리 조합만 등록할 수 있습니다(검사 7, `membershipIssues` :157).
- 카테고리를 닫아도 소속 행은 그대로 유지됩니다. 닫힌 카테고리의 건수는 0 입니다.
- 카테고리 쓰기는 검사 1(DEPRECATED)만 실행하고 검사 2(원천)는 실행하지 않습니다(`DataCategorySegmentCore` 클래스 설명 :23).

## 처리 흐름

항목 행 [저장]의 흐름입니다. action `save` → `modify` 입니다. 등록·닫기·다시 열기도 P-01·P-02·P-04 를 같은 순서로 거칩니다.

```mermaid
flowchart TD
  A["행 저장 요청<br/>값 + expectedRowVersion"] --> P1["P-01 마스터 데이터 행 잠금<br/>머리 다시 읽기"]
  P1 --> P2["P-02 검사 1·2<br/>DEPRECATED·원천"]
  P2 --> P3["P-03 내용 검사 3-5-2·LEN<br/>열린 행 확인"]
  P3 --> P4["P-04 row_version 비교<br/>경계 at 계산·선분 쓰기"]
  P4 --> P7["P-07 화면 후처리<br/>목록·이력·트리 다시 읽기"]
  P2 -. 거절 .-> X["BusinessException<br/>트랜잭션 롤백"]
  P3 -. 거절 .-> X
  P4 -. MDM001 .-> R["화면이 목록 다시 조회"]
```

## 로직 상세

- 줄 번호는 `d0f569e59` 기준입니다.
- 코어 경로는 `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/common/segment/` 입니다.

### 항목 쓰기 P-01-P-02

<details open>
<summary>**P-01** 마스터 데이터 잠금·머리 다시 조회</summary>

- **입력**: `maruDataId`, `code`, 값(이름·약칭·순서·설명·계층 5칸·추가 컬럼 10칸)
- **처리**:
  1. 저장 시각 `now` 를 먼저 가져옵니다
  2. `DataSegmentLock.lock` 이 자기 대입 UPDATE 로 `TB_MDM_DATA` 행을 잠급니다
  3. 같은 행을 다시 조회해 상태·원천·키 패턴·계층 칸 수·라벨을 가져옵니다
  4. 그 키의 모든 선분 행을 조회합니다
- **출력**: `LockedMaruData`, 그 키의 행 목록
- **예외**: 잠금 0행 → `없는 마스터 데이터입니다: <ID>`
- **소스**: `DataSegmentLock.lock` :36 · `DataItemSaveCore.register` :53 · `modify` :77
</details>

<details>
<summary>**P-02** 검사 1·2(즉시 거절)</summary>

- **입력**: P-01 의 머리
- **처리**: 상태가 DEPRECATED 면 거절합니다. 화면 경로는 원천이 MDM 이어야 합니다
- **출력**: 없음(통과)
- **예외**: `폐기된 마스터 데이터입니다: <ID>` · `원천이 맞지 않아 저장할 수 없습니다: <ID> 원천 EXTERNAL(<시스템>), 경로 SCREEN`
- **참고**: 머리의 `editable`(MDM·INUSE) 이 false 면 화면이 편집 칸·버튼을 미리 비활성화하고 안내 문구를 표시합니다(`readonlyNotice`, `messages.ts` :19)
- **소스**: `DataItemChecks.requireActive` :46 · `requireSourcePath` :54 · `DataItemListQuery.header` :91
</details>

### 항목 쓰기 P-03-P-04

<details>
<summary>**P-03** 내용 검사·열린 행 확인</summary>

- **입력**: 값, 새 키 여부, 마스터 데이터의 키별 마지막 행으로 만든 계층 색인
- **처리**:
  1. 검사 3-5-2 와 LEN 을 모두 실행해 이슈를 모읍니다
  2. 등록: 그 키의 행이 하나라도 있으면 검사 6(열린 행이면 `이미 있는 키입니다`, 닫힌 행이면 `닫힌 키입니다…`)
  3. 수정·닫기: 열린 행이 없으면 `열린 행이 없습니다(닫힌 항목)`, 행이 없으면 `없는 키입니다: <키>`
- **출력**: 이슈 목록. 비어 있으면 통과
- **예외**: 이슈가 있으면 문구를 `; ` 로 이어 한 번에 거절합니다(`DataItemChecks.rejected` :212)
- **소스**: `contentIssues` :70 · `requireOpen` :234
</details>

<details>
<summary>**P-04** row_version 비교·경계·선분 쓰기</summary>

- **입력**: 화면이 보낸 `expectedRowVersion`(등록은 없음)
- **처리**:
  1. 그 키 마지막 행의 `ROW_VERSION` 과 비교합니다
  2. `SegmentBoundary.next` 로 at 을 정합니다
  3. 등록 = 새 열린 행(ROW_VERSION 0). 수정 = 값이 같으면 NONE, 다르면 열린 행을 at 에 닫고 새 행 추가. 닫기 = 열린 행 VALID_TO = at, ROW_VERSION + 1
- **출력**: `action`(INSERT·UPDATE·NONE·CLOSE·REOPEN), 그 키의 마지막 행, `at`
- **예외**: 버전이 다르거나 닫는 UPDATE 가 0행이면 `다른 사용자가 수정했습니다. 다시 불러오세요`(MDM001). 감사 칸은 `MdmNativeAuditSupport` 가 채웁니다
- **소스**: `requireRowVersion` :247 · `DataItemSegmentStore.modifyOpen` :53 · `close` :74
</details>

### 닫기·다시 열기·후처리 P-05-P-07

<details>
<summary>**P-05** 닫기</summary>

- **입력**: `code`, `expectedRowVersion`
- **처리**: P-01·P-02 → 열린 행 확인 → 버전 비교 → 열린 행 VALID_TO = at
- **출력**: `CLOSE`. 행을 삭제하지 않습니다. 화면은 확인 창 없이 바로 호출합니다
- **예외**: 열린 행 없음 → `열린 행이 없습니다(닫힌 항목)`
- **소스**: `DataItemSaveCore.close` :98 · 화면 `rowAction` :388
</details>

<details>
<summary>**P-06** 다시 열기</summary>

- **입력**: `code`, `expectedRowVersion`
- **처리**: 행이 없거나 열린 행이 있으면 거절합니다. 마지막 행 값으로 계층 대조(5-1)를 다시 실행한 뒤, 그 값을 복사한 새 열린 행을 만듭니다
- **출력**: `REOPEN`. 닫혀 있던 기간은 이력에 빈 구간으로 남습니다
- **예외**: `없는 키입니다: <키>` · `이미 열려 있습니다` · `같은 계층 값이 다른 상위 아래에 있습니다: …`(닫혀 있는 동안 다른 항목이 같은 계층 값을 사용한 경우)
- **소스**: `DataItemSaveCore.reopen` :114
</details>

<details>
<summary>**P-07** 화면 후처리</summary>

- **입력**: 쓰기 응답 또는 오류 문구
- **처리**:
  1. 성공: 알림(`저장했습니다`·`닫았습니다`·`다시 열었습니다`·`등록했습니다`) → 카테고리 캐시 무효화 → 현재 조건으로 목록 다시 조회
  2. 이력 칸에 같은 키가 표시되어 있으면 이력을, 트리 탭이면 트리를 다시 조회합니다. 그 사이 마스터 데이터를 바꿨으면 건너뜁니다
  3. 실패: 오류 창. 문구가 `다른 사용자가 수정했습니다` 로 시작하면 목록을 다시 조회합니다
- **출력**: 목록을 다시 조회하므로 다른 행에서 저장하지 않은 수정(drafts)은 사라집니다
- **소스**: `afterWrite` :287 · `handleWriteError` :271 · `isRowVersionConflict`(`columns.tsx` :99)
</details>

### CSV 업로드 P-08-P-10

<details>
<summary>**P-08** 파일 읽기·파싱</summary>

- **입력**: 화면이 `FileReader.readAsText(file, "UTF-8")` 로 읽은 원문 `csvText`. 화면은 파싱하지 않습니다
- **처리**: `Rfc4180Csv.parse` 가 첫 글자 BOM 을 건너뛰고 레코드를 나눕니다. 머리 줄은 `code,name,alter_name,seq,description,lvl1-lvl5,attr01-attr10` 20열과 같아야 합니다. `seq` 는 정수로 변환합니다
- **출력**: 줄 번호(머리 = 1)가 붙은 행. 파서 오류 행은 action `-`
- **예외**: `닫히지 않은 큰따옴표가 있습니다` · `빈 CSV 입니다 — 헤더가 없습니다` · `헤더가 … 20열 고정 순서와 다릅니다: …` · `열 수(n)가 20(고정 컬럼 수)과 다릅니다` · `seq 는 정수여야 합니다: <값>`
- **소스**: `Rfc4180Csv.parse` :43 · `DataCsvUploadPopService.toUpsertRows` :118
</details>

<details>
<summary>**P-09** 검증(validate, dryRun)</summary>

- **입력**: P-08 의 행
- **처리**: `DataItemSaveCore.upsert(…, CSV, dryRun=true)` 가 P-01-P-03 과 같은 검사를 행마다 실행합니다. 없는 키는 INSERT, 값이 다르면 UPDATE, 같으면 NONE 입니다. 닫힌 키와 파일 안의 중복 키는 오류입니다
- **출력**: 줄별 action·오류, 신규·수정·변경없음·오류 건수. 아무것도 저장하지 않습니다
- **예외**: 없음(오류는 결과 행에 포함). [저장]은 오류가 0건일 때만 활성화됩니다(`dataCsvUploadPop.tsx` :133)
- **소스**: `validate` :49 · `DataItemSaveCore.upsert` :154
</details>

<details>
<summary>**P-10** 저장(save)</summary>

- **입력**: 같은 `csvText`. 화면의 검증 결과를 신뢰하지 않고 다시 파싱·검사합니다
- **처리**: 파서 오류가 있으면 코어를 호출하지 않고 거절합니다. 없으면 `upsert(dryRun=false)` 로 한 트랜잭션·같은 at 으로 저장합니다
- **출력**: 신규·수정·변경없음 건수, `at`. 화면은 `저장했습니다` 알림 후 팝업을 닫고 목록·트리를 다시 조회합니다
- **예외**: 하나라도 오류가 있으면 어떤 행도 저장하지 않습니다. 파서 오류 문구는 `<n>번째 줄: …` 입니다. CSV 로는 닫기·다시 열기를 하지 않고, 파일에 없는 항목은 그대로 둡니다
- **소스**: `save` :84 · `parserIssues` :145 · 화면 `handleSave` :117
</details>

### 카테고리 쓰기 P-11-P-12

<details>
<summary>**P-11** 카테고리 등록·정의 수정·닫기·다시 열기</summary>

- **입력**: `maruDataId`, `cateId`, 이름·종류·식·대상·설명
- **처리**:
  1. 등록(`reg`): 잠금 → 검사 1 → 정의 형식 검사 → 같은 ID 가 있으면 검사 6. 화면은 REGEX 를 식 `^.*$`·대상 KEY 로 생성합니다(`useDataCategories.add` :237)
  2. 수정(`save`, REGEX): 현재 행이 TABLE 이 아니면 정의 수정으로 처리합니다. BASE 거절 → 열린 행 확인 → 정의 형식 검사
  3. 닫기(`delete`)·다시 열기(`restore`): 항목과 같은 선분 규칙. 닫기는 BASE 거절
- **출력**: 카테고리 한 건의 현재 상태(`buildView`). TABLE 이면 열린 항목 목록과 소속 키
- **예외**: `카테고리 정의가 올바르지 않습니다: REGEX 는 식과 대상이 필요합니다`·`…: 정규식 문법 …`·`…: 대상 …` · MDM012
- **소스**: `DataCateEditService.register` :131 · `save` :154 · `close` :203 · `reopen` :215 · `DataCategorySegmentCore.registerCate` :49 · `modifyCate` :70
</details>

<details>
<summary>**P-12** TABLE 소속 일괄 적용</summary>

- **입력**: 화면이 원래 소속과 수정한 소속을 비교한 `addCodes`·`removeCodes`. params 가 아닌 grids 로 전송합니다(OASIS 가 params 배열을 받지 못함)
- **처리**:
  1. 두 목록이 모두 비어 있으면 아무것도 하지 않습니다
  2. 한 번 잠그고, 대상 키의 소속·항목·카테고리 행을 한 번에 조회합니다
  3. 추가: 검사 7 → 이미 열린 소속이면 거절 → 처음이면 새 행, 닫힌 적이 있으면 다시 열기
  4. 해제: 열린 소속이 없으면 거절 → 그 행 VALID_TO = at
  5. 모든 검사를 마친 뒤 한꺼번에 저장합니다
- **출력**: 카테고리 상태. 화면 알림 `적용했습니다`
- **예외**: `소속을 등록할 수 없습니다: 열린 항목이 아닙니다` 등 · `이미 열려 있습니다` · `열린 행이 없습니다(닫힌 항목)`. 하나라도 거절되면 전부 롤백합니다
- **소스**: `DataCategorySegmentCore.applyMembers` :169 · `cate/transfer.ts` `diffMembers` :42 · `cate/api.ts` `saveMembers` :66
</details>

## 조회 동작

### 항목·트리

| action | 메서드 | 조회 대상 | 처리 내용 |
|---|---|---|---|
| dataItemMng `view` | `view` :71 | TB_MDM_DATA, 열린 카테고리 | 마스터 데이터 선택 목록(전체) + 선택한 데이터의 머리(계층 칸 수, 라벨 있는 추가 컬럼, 카테고리, editable) |
| dataItemMng `search` | `search` :79 | TB_MDM_DATA_ITEM(+CATE_ITEM) | 키별 마지막 행. 닫힌 항목은 「보기」일 때만 포함. 정렬은 SEQ(NULL 은 뒤) → CODE |
| 같은 `search` + `withTree` | `treeRows` :152 | TB_MDM_DATA_ITEM | 트리 탭용 열린 행만, 최대 2,000건 |

- 키·이름은 대문자로 변환한 뒤 부분 일치(LIKE)로 찾습니다. `%`·`_`·`\` 는 이스케이프합니다(`escapeLike` :194).
- 트리의 [이 노드로 보기]는 `nodeFilter` 로 전달합니다. 키 또는 LVL1-LVL5 중 하나가 그 값과 같은 행을 찾습니다(`page` :114-117).
- 카테고리 조건: BASE·빈 값 = 전체, TABLE = 열린 소속 행이 있는 열린 항목, REGEX = 후보를 모두 조회한 뒤 Java 정규식으로 필터링. 닫힌 항목에는 카테고리 조건을 적용하지 않습니다(`page` :118-140).
- 화면은 페이지를 나누지 않고 `size` = 20,000 으로 한 번에 받습니다(`types.ts` :145 = 서버 `ITEMS_MAX` :54). 초과하면 `truncated` 에 따라 「조건에 맞는 항목이 n건이어서 m건만 표시합니다」를 표시합니다.
- 트리는 받은 행이 정확히 2,000건이면 잘린 것으로 판단합니다(`search` :111).

### 카테고리·이력

| action | 메서드 | 조회 대상 | 처리 내용 |
|---|---|---|---|
| dataCateEdit `search` | `search` :77 | CATE, ITEM, CATE_ITEM | 카테고리별 마지막 행(닫힌 것 포함)과 건수(열린 것만) |
| dataCateEdit `view` | `view` :100 | 같음 | 한 건 + TABLE 이면 열린 항목·소속 키 |
| dataCateEdit `compare` | `compare` :109 | ITEM | REGEX 미리보기. 화면은 입력이 300ms 멈춘 뒤 호출합니다(`previewCandidate` :273) |
| dataHistory `search` | `search` :66 | ITEM·CATE·CATE_ITEM 중 하나 | 그 키의 모든 선분을 VALID_FROM 순으로 |
| dataHistory `view` | `view` :58 | TB_MDM_DATA | 선택 목록·머리(이 화면은 호출하지 않음) |

- 이력 사건은 서버가 판정합니다. 첫 행 = 생성, 앞 행 VALID_TO = 이 행 VALID_FROM 이면 변경, 앞 행 VALID_TO 가 더 이르면 다시 열기와 그 사이 빈 구간입니다(`build` :98).
- 행 [이력]은 `target=ITEM` 으로, 카테고리 목록 아래 이력 칸은 `target=CATE` 로 호출합니다(`CategoryHistoryPanel.tsx`). `CATE_ITEM` 대상은 서버에만 있고 이 화면은 사용하지 않습니다.
- 마스터 데이터가 편집 불가이고 「닫힌 항목」이 숨김이면 카테고리 목록에 열린 카테고리만 표시됩니다(`visibleCateRows`, `CategoryTab.tsx` :64).

## 데이터

### TB_MDM_DATA_ITEM 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 용도 |
|---|---|---|---|
| `MARU_DATA_ID`·`CODE`·`VALID_FROM` PK | -·키·시작 일시 | 50 CHAR · 50 CHAR · timestamp | 키는 등록 후 변경 불가. 키 패턴 검사(계산) |
| `VALID_TO` | 상태(열림·닫힘) | timestamp, 기본 9999-12-31 | 열린 행 판정(계산) |
| `NAME` | 이름 | 4000 BYTE, NOT NULL | 필수 |
| `ALTER_NAME` · `DESCRIPTION` | 약칭 · 설명 | 4000 BYTE | 설명은 목록 칸 없음(등록 폼·CSV 만) |
| `SEQ` | 순서 | NUMBER(10) | 정렬. 정수가 아니면 화면이 `순서는 정수여야 합니다.` 표시 |
| `LVL1`-`LVL5` | 1차-5차 | 50 CHAR | 계층 대조(계산). `LVL_CNT` 칸까지만 |
| `ATTR01`-`ATTR10` | 마스터 데이터 라벨 | 4000 BYTE | 라벨 있는 칸만. REGEX 대상 가능 |
| `ROW_VERSION` | - | NUMBER(10) | 충돌 검사(계산) |
| `CHG_SEQ`·`VER`·감사 8칸 | - | - | 감사 칸은 서버가 채움 |

- 길이 근거: `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle/V1__baseline.sql`(TB_MDM_DATA_ITEM :338), `entity/MdmDataItem.java`.

### 함께 보는 테이블

- `TB_MDM_DATA`: 마스터 데이터 머리. `STATUS`(INUSE·DEPRECATED), `SOURCE_KIND`(MDM·EXTERNAL), `CODE_PATTERN`(기본 `^[0-9A-Z]{1,20}$`), `LVL_CNT`(0-5), `ATTR01_NAME`-`ATTR10_NAME`. 쓰기 때 잠금 대상입니다(V1 :255)
- `TB_MDM_DATA_CATE`: 카테고리 선분. `DEF_KIND`(REGEX·TABLE), `DEF_EXPR` 4000 BYTE, `DEF_TARGET`(KEY·LVL1-5·ATTR01-10), `CATE_ID` 50 CHAR(V1 :293)
- `TB_MDM_DATA_CATE_ITEM`: TABLE 소속 선분. PK = 마스터 데이터·카테고리·키·VALID_FROM(V1 :319)
- `V10__column_order.sql` 은 컬럼 순서만 바꿉니다. 타입·제약은 그대로입니다.

## 런타임

1. 화면이 `/api/mdm/oasis/<서비스>/<action>` 을 호출합니다. BFF 가 `MDM_WAS_URL` 로 전달합니다(`api.ts` 맨 위 주석).
2. 요청 값에서 null·빈 문자열은 제외합니다. OASIS 가 null 값의 타입을 정하지 못해 요청 전체가 실패하기 때문입니다(`omitNullish` :23).
3. BPMN 안의 업무 오류는 `meta.message` 로만 전달됩니다. 화면은 문구의 앞부분으로 충돌·닫힌 키를 구분합니다. 서버 `DataItemMessages`·`MdmErrorCode` 문구를 바꾸면 `dataItemMng/messages.ts`·`cate/messages.ts` 도 바꿔야 합니다.
4. 버튼 권한은 OBJECT 별로 확인합니다(`page.tsx` :424-430).
   - 항목 버튼: `dataItemMng` 의 reg·save·delete·restore
   - [CSV 업로드]: `dataCsvUploadPop` 의 save. 팝업 안 [검증]은 validate, [저장]은 save
   - 카테고리 쓰기: `dataCateEdit` 의 save(추가·편집·닫기·다시 열기를 모두 이 권한 하나로 활성화)
   - 이력 [이력]은 화면 버튼 권한을 확인하지 않습니다. 서버 필터는 `dataHistory/search` 키를 확인합니다
- CSV [검증]도 `upsert` 안에서 마스터 데이터 행 잠금(자기 대입 UPDATE)을 획득합니다. 값은 바꾸지 않지만 같은 마스터 데이터의 다른 저장과 순서를 기다립니다(`DataItemSaveCore.upsert` :158).
- REGEX 카테고리로 조회하면 그 마스터 데이터의 후보를 모두 메모리로 조회합니다. 항목이 많으면 느릴 수 있습니다.

## 처음 값과 배포

- OBJECT 와 메뉴는 기동 시더 `src/backend/mcm/api/src/main/java/com/dongkuk/dmes/mcm/init/seed/MdmMenuSeeder.java` 가 없을 때만 등록합니다.
  - `dataItemMng`(SCREEN, 메뉴 「항목 편집」 MENU_SEQ 004) · `dataHistory`(SUB) :219-232
  - `dataCateEdit`(SUB) :194 · `dataCsvUploadPop`(POPUP) :265
  - 통합된 옛 메뉴 dataCateEdit·dataHistory 의 메뉴 행과 즐겨찾기는 `removeMergedMdmDataMenus` 가 삭제합니다. OBJECT·권한은 유지합니다
- 허용 값의 처음 값은 `scripts/perm/obj-perm.generated.json`(BPMN 분기 이름)입니다. BPMN 에 action 을 추가하면 생성기를 다시 실행하고 OBJECT 관리에서 허용 값을 추가하세요.
- 테이블은 MDM Flyway `V1__baseline.sql` 이 생성합니다. BASE 카테고리는 마스터 데이터 화면의 등록(`DataMngService`)이 같은 트랜잭션에서 생성합니다. SQL 로 마스터 데이터를 직접 추가하면 BASE 행도 함께 추가해야 카테고리 목록에 「전체」가 생깁니다.

## 장애 대응

### 볼 순서

1. 버튼이 비활성화되어 있으면 머리 안내 문구(외부 원천·사용 중 아님)와 OBJECT 권한(위 런타임 4)을 확인하세요.
2. 저장이 거절되면 오류 창 문구를 아래 표에서 찾으세요. 여러 검사에 걸리면 `; ` 로 이어져 나옵니다.
3. 목록에 없는 항목은 「닫힌 항목」을 「보기」로, 카테고리 조건을 「전체」로 두고 다시 조회하세요.
4. 20,000건 안내가 표시되면 키·이름 조건으로 범위를 좁히세요.

### 거절 문구

| 문구 | 원인 | 조치 |
|---|---|---|
| `다른 사용자가 수정했습니다. 다시 불러오세요` | ROW_VERSION 다름 | 화면이 다시 조회함. 값 확인 후 다시 수정 |
| `닫힌 키입니다. 새로 등록할 수 없으니 다시 여세요` | 닫힌 키로 등록·CSV | 닫힌 항목 보기 → [다시 열기] |
| `키가 키 패턴에 맞지 않습니다(…)` | `CODE_PATTERN` 불일치 | 키 수정. 패턴은 마스터 데이터 화면에서 확인 |
| `원천이 맞지 않아 저장할 수 없습니다` | EXTERNAL 원천 | 원천 시스템에서 수정 |
| `폐기된 마스터 데이터입니다` | DEPRECATED | 사용 중인 마스터 데이터 선택 |
| `같은 계층 값이 다른 상위 아래에 있습니다: …` | 같은 계층 값의 앞 칸이 다름(닫힌 키 포함) | 문구에 나온 키와 앞 칸을 일치시킴 |
| `라벨이 없는 추가 컬럼에는 값을 넣을 수 없습니다` | CSV 에 라벨 없는 attr 값 | 값을 비우거나 라벨 추가 |
| `헤더가 … 20열 고정 순서와 다릅니다` | CSV 머리 줄 | 창에 표시된 20열 순서로 수정 |
| `예약 카테고리 BASE 는 편집·삭제할 수 없습니다` | BASE 수정·닫기 | 새 카테고리 사용 |
| `카테고리 정의가 올바르지 않습니다: 정규식 문법 …` | Java 정규식 문법 오류 | 식 수정. 미리보기로 확인 |

- 거절되면 그 요청 전체를 롤백합니다. CSV·소속 적용도 일부만 저장되지 않습니다.

## 확인 필요

소스를 확인하면서 발견한 불일치입니다. 수정하지 않고 기록만 해 둡니다.

- **카테고리 쓰기와 원천**: 서버 코어는 카테고리·소속 쓰기에 원천 검사(검사 2)를 실행하지 않습니다(`DataCategorySegmentCore.java:23`). 화면은 EXTERNAL·DEPRECATED 면 카테고리 편집을 허용하지 않습니다(`page.tsx:12`, `CategoryTab.tsx:70` `canEdit = editable && canSave`). API 로 직접 호출하면 EXTERNAL 마스터 데이터의 카테고리를 수정할 수 있습니다. 의도한 동작인지 확인이 필요합니다.
- **LIKE 이스케이프 설명**: 클래스 설명에는 `[` 도 이스케이프한다고 적혀 있지만(`DataItemListQuery.java:31`), `escapeLike` 는 `\`·`%`·`_` 만 이스케이프합니다(`DataItemListQuery.java:194-196`, 메서드 주석에는 Oracle 때문에 `[` 를 뺐다고 적혀 있음).
- **화면 주석의 탭 이름**: `page.tsx:7` 은 왼쪽 탭을 「항목·트리·카테고리」로 적었지만, 실제 왼쪽 탭은 항목·트리(:684-685)이고 카테고리는 오른쪽 「카테고리 편집」 탭(:777)입니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dmd/dataItemMng/page.tsx` | 조회조건·탭·행 동작·후처리 |
| 화면 | `…/dataItemMng/columns.tsx` · `ItemActionCell.tsx` · `ItemRegForm.tsx` · `ItemTreePanel.tsx` | 동적 열·저장 값, 행 버튼, 등록 폼, 트리 |
| 화면 | `…/dataItemMng/api.ts` · `messages.ts` · `types.ts` | 호출, 서버와 맞춘 문구, 상한 20,000 |
| 화면 | `…/dataItemMng/cate/` (`CategoryTab.tsx`·`useDataCategories.ts`·`api.ts`·`transfer.ts`·`defTargetOptions.ts`·`components/`) | 카테고리 탭, 소속 비교, REGEX 대상 후보 |
| 화면 | `…/dataItemMng/history/` (`DataHistoryTimeline.tsx`·`CategoryHistoryPanel.tsx`·`api.ts`) | 항목·카테고리 이력 |
| 팝업 | `src/frontend/m-mdm/pages/dmd/dataCsvUploadPop/dataCsvUploadPop.tsx` · `api.ts` | CSV 검증·저장, 20열 목록 |
| 서비스 | `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dmd/dataItemMng/service/` | `DataItemMngService` · `DataItemListQuery` · `DataItemRows` |
| 서비스 | `…/mdm/dmd/dataCateEdit/service/DataCateEditService.java` · `dataHistory/service/DataHistoryService.java` · `dataCsvUploadPop/service/`(`DataCsvUploadPopService`·`Rfc4180Csv`) | 카테고리, 이력, CSV |
| 코어 | `…/mdm/common/segment/` (`DataItemSaveCore`·`DataCategorySegmentCore`·`DataItemChecks`·`DataItemMessages`·`DataSegmentLock`·`SegmentBoundary`·`DataCategoryResolver`) | 선분 저장·검사·잠금 |
| 모델 | `…/mdm/entity/MdmDataItem.java` · `MdmDataCate.java` · `MdmDataCateItem.java` · Flyway `V1__baseline.sql` | 테이블 |
| 권한 | `src/backend/mcm/api/…/init/seed/MdmMenuSeeder.java` · `scripts/perm/obj-perm.generated.json` | OBJECT·메뉴·허용 값 |
| 시험 | `src/backend/mdm/api/src/test/java/com/dongkuk/dmes/mdm/dmd/` (`dataItemMng`·`dataCateEdit`·`dataHistory`·`dataCsvUploadPop`) · `…/mdm/common/segment/*SqliteTest.java` · `src/frontend/m-mdm/tests/dmd/dataItemMng/` | 서비스·코어·화면 규칙 |
