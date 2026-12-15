---
이름: 마스터 코드 버전 확정 처리 흐름·검사 규칙
설명: 마스터 코드 DRAFT 확정 검사 11행, 확정 트랜잭션, 거절 대응을 설명합니다
찾는 말: [코드 확정 검사, 확정 거부, MDM008, MDM010, MDM014, HAS_CHANGES, 바뀐 행이 없습니다, 카테고리 해석, 보류, 공통 검사, MasterCodeConfirmChecks]
---

# 마스터 코드 버전 확정 IT 담당자 안내

마스터 코드 버전 확정 화면의 검사 규칙, 확정 트랜잭션, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 마스터 코드의 작성 중 버전(DRAFT)을 검사하고 적용 시작 일시를 지정해 확정(RELEASED)합니다.
- 확정은 공통 버전 상태 서비스에서만 처리합니다. 이 화면 서비스는 버전 테이블을 직접 수정하지 않습니다.
- 룰 버전 확정(`ruleConfirm`)과 같은 구조입니다. 검사 항목과 비교 화면만 다릅니다.

| 항목 | 내용 |
|---|---|
| 화면 | 버전 확정 · `mdm:dmc/codeConfirm` |
| OASIS 서비스 | `/api/mdm/oasis/codeConfirm/{action}` |
| 동작 | `search` · `view` · `validate` · `confirm` |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dmc/codeConfirm.bpmn` |
| 서비스 빈 | `codeConfirmService` → `dmc/codeConfirm/service/CodeConfirmService.java` |
| 검사 | `common/mastercode/MasterCodeConfirmCheck.java`(확정 검사 SPI) · `MasterCodeConfirmChecks.java`(11행 판정) · `MasterCodeConfirmReport.java`(화면 보고) |
| 확정 | `common/version/DefaultVersionStateService.java` `confirm` |
| 주 테이블 | `TB_MDM_CODE_VER`(저장: 상태·적용 구간) · `TB_MDM_CODE`(저장: 상태 INUSE 승격) |
| 함께 조회하는 테이블 | `TB_MDM_CODE_ITEM` · `TB_MDM_CODE_CATE` · `TB_MDM_CODE_CATE_ITEM` |
| 트랜잭션 | `@Transactional` 없음. 확정은 공통 서비스의 `TransactionTemplate` 한 번으로 처리 |
| 줄 번호 기준 | `d0f569e59` |

- 자바 경로 앞부분은 `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/` 입니다.

## 업무 목적

- 코드 편집 화면에서 수정한 DRAFT 는 확정하기 전까지 업무 화면의 콤보·검증에 사용되지 않습니다.
- 이 화면은 확정 전 검사 11행을 한 곳에 표시합니다. 직전 확정 버전과 비교한 코드 행·카테고리 변경도 표시합니다.
- 버전 만들기·선점·확정 취소는 마스터 코드 화면(`codeMng`)에서 처리합니다. 이 화면은 확정만 담당합니다.

### 버전 수명 주기(룰·코드 공통)

```text
새 버전(DRAFT, 만든 사람이 소유자) → 편집(소유자만) → 확정(RELEASED, APPLY_FROM 부터 적용)
                                     ↘ 삭제(소유자)        ↘ 확정 취소(APPLY_FROM 전, 소유자) → DRAFT
미적용 버전 = DRAFT·REQUESTED·APPROVED 또는 APPLY_FROM > 지금인 RELEASED. 코드마다 한 개만 둡니다.
```

- 코드 행·카테고리는 버전 구간(`FROM_VER`-`TO_VER`) 선분으로 저장합니다. 확정은 버전 행의 상태만 변경하고 선분은 변경하지 않습니다.

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 코드 수정 완료 | 적용 일시 입력 후 [검사] → [확정] | - |
| 검사 거부 | 「상세」 확인 후 수정 | 코드 편집(`codeItemEdit`) |
| 이름만 변경하려 함 | 4항 거부. 경미 수정 사용 | 코드 편집 경미 수정 |
| 미래 일시로 확정 후 취소 | [확정 취소] | 마스터 코드(`codeMng`) |

## 핵심 규칙

### 확정 조건

`DefaultVersionStateService.confirm` :81 이 한 트랜잭션 안에서 아래 조건을 검사합니다. 룰 확정과 같습니다.

- 담당자 역할(`MDM_STEWARD`) 필수(`MDM013`). 이 화면 서비스도 입력값을 검사하기 전에 한 번 더 확인합니다.
- 요청한 사람이 그 DRAFT 의 소유자여야 합니다(`MDM003`).
- 화면이 조회한 `ROW_VERSION` 과 같아야 합니다(`MDM001`). 요청에 값이 없어도 `MDM001` 입니다.
- 같은 코드에 다른 미적용 버전이 있으면 `MDM007`.
- 적용 시작 일시 > 직전 RELEASED 적용 시작 일시. 최초 버전은 면제(`MDM008`).
- 검사 SPI 에 ERROR 가 있으면 `MDM010`. WARNING 이 있는데 확인 표시가 없으면 `MDM014`.
- 하나라도 걸리면 전체를 롤백합니다.

### 검사 11행

행 상태는 아래 순서로 결정합니다(`MasterCodeConfirmChecks.status` :165).

```text
범위 밖 → DEFERRED(보류) → 최초 버전 면제 항목 → EXEMPT
→ 공통 검사 항목 → DELEGATED(적용 순서는 화면 보고가 결과로 덮음)
→ 이슈 있음 → 항목 심각도가 REJECT 면 REJECTED, 아니면 WARNED → 없음 → PASSED
```

| 번호 | 항목 | 심각도 | 검사 내용 |
|---|---|---|---|
| 1 | `CODE_VALUE_CHARS` | 거부 | 코드값 콤마·공백, 50자·4000바이트 초과 |
| 2 | `CATEGORY_RESOLVE` | 거부 | REGEX 카테고리 해석 |
| 2-1 | `CATE_ITEM_CODE_MISSING` | 경고 | TABLE 카테고리 소속 코드가 이 버전에 없음 |
| 2-2 | `CATEGORY_EMPTY` | 경고 | 해석 결과가 빈 카테고리 |
| 3 | `APPLY_FROM_ORDER` | 거부 | 적용 순서. 최초 버전 면제 |
| 4 | `HAS_CHANGES` | 거부 | 직전 RELEASED 대비 바뀐 행이 있음. 최초 버전 면제 |
| 5 | `DEPLOY_TARGET_EXISTS` | 경고 | 보류(검사하지 않음) |
| 6 | `LVL_HIERARCHY` | 거부 | 계층 칸 중간 빈 칸·앞 칸 불일치 |
| 7 | `ATTR_WITHOUT_LABEL` | 거부 | 라벨 없는 추가 컬럼에 값 |
| 8 | `LVL_BEYOND_CNT` | 거부 | 계층 칸 수 뒤 칸에 값 |
| 9 | `FIXED_CODES_KEPT` | 거부 | 고정 값(`TB_MDM_CODE_FIXED`, V16)이 모두 이 버전에 있음. 최초 버전도 검사 |

- 항목 정의: `contract/mastercode/MasterCodeConfirmCheckItem.java`. 1·6·7·8항은 코드 편집 저장 검사(`MasterCodeItemChecks`)를 재사용합니다.
- 4항 문구: `직전 RELEASED 대비 바뀐 행이 없습니다. 이름·설명만 고치려면 경미 수정을 쓰세요`.
- 9항은 코드 편집 저장 검사(`FIXED_CODE_REMOVED`)가 먼저 거절합니다. V16 전에 만든 DRAFT 처럼 저장 검사를 거치지 않은 행을 위한 안전망입니다. 문구: `고정 값이라 뺄 수 없습니다(이름은 바꿀 수 있습니다)`. 고정 값은 `MasterCodeConfirmCheck.check` 가 `ledger.fixedCodes` 로 조회합니다.

## 확정 흐름

action `confirm` → `CodeConfirmService.confirm` :165 의 흐름입니다.

```mermaid
flowchart TD
  A["확정 요청<br/>ver·rowVersion·applyFrom·경고 확인"] --> P1["P-01 담당자·입력 검사"]
  P1 --> P2["P-02 사전 조건<br/>소유자·row_version·DRAFT·미적용 1개"]
  P2 --> P3["P-03 적용 순서<br/>MDM008"]
  P3 --> P4["P-04 확정 검사 SPI<br/>MDM010·MDM014"]
  P4 --> P5["P-05 DRAFT→RELEASED<br/>직전 버전 닫기·INUSE 승격"]
  P5 --> P6["P-06 캐시 기록·응답"]
  P1 -. 거절 .-> X["트랜잭션 전체 롤백"]
  P2 -. 거절 .-> X
  P3 -. 거절 .-> X
  P4 -. 거절 .-> X
```

## 로직 상세

- 줄 번호는 `d0f569e59` 기준입니다. 「소스」에 줄 번호만 있는 항목은 `CodeConfirmService.java` 의 줄 번호입니다.
- P-02-P-05 는 룰 확정과 같은 공통 코드입니다(`DefaultVersionStateService.java`).

### 확정 앞 검사 P-01-P-03

<details open>
<summary>**P-01** 담당자 역할·입력 검사</summary>

- **입력**: `maruCodeId`·`ver`·`rowVersion`·`applyFrom`·`warningsAcknowledged`
- **처리**: 입력값을 검사하기 전에 담당자 역할을 확인합니다. 버전 문자열과 적용 일시(`yyyy-MM-dd HH:mm:ss`)를 해석합니다
- **출력**: 확정 명령(`ConfirmCommand`)
- **예외**: `담당자 역할이 있어야 할 수 있습니다`(MDM013) · `마스터 코드를 고르세요` · rowVersion 없음 → MDM001 · `적용 시작 일시를 입력하세요`
- **비고**: 원천 EXTERNAL 코드는 목록(search)에서 제외됩니다. confirm 자체는 원천을 따로 확인하지 않습니다
- **소스**: `confirm` :165-176 · `VersionRules.parseApplyFrom` :39
</details>

<details>
<summary>**P-02** 사전 조건(소유자·row_version·DRAFT·미적용 1개)</summary>

- **입력**: 확정 명령
- **처리**:
  1. 적용 일시의 초 단위 미만을 버립니다. 9999-12-31 00:00:00 이상이면 거절합니다
  2. 버전 행을 조회하고 소유자 → row_version → 상태 DRAFT → 같은 코드의 다른 미적용 버전 순으로 확인합니다
- **출력**: 확정할 버전 행
- **예외**: `MDM001` · `MDM003` · `MDM002` · `MDM007`
- **소스**: `DefaultVersionStateService.validApplyFrom` :225 · `VersionPreconditions.java` :30-92
</details>

<details>
<summary>**P-03** 적용 순서 검사</summary>

- **입력**: 직전 RELEASED(ver 가 더 작은 RELEASED 중 가장 큰 것)의 `APPLY_FROM`
- **처리**: 직전 버전이 없으면 검사하지 않습니다. 있으면 새 일시가 직전 일시보다 뒤여야 합니다(같은 시각 불가)
- **예외**: `적용 시작 일시는 직전 확정 버전의 적용 시작 일시보다 뒤여야 합니다`(MDM008)
- **소스**: `DefaultVersionStateService.previousReleased` :212 · `DefaultApplyFromOrderCheck.check` :18
</details>

### 검사와 쓰기 P-04-P-06

<details>
<summary>**P-04** 확정 검사 SPI(11행)</summary>

- **입력**: DRAFT 참조, 직전 적용 일시(없으면 최초 버전)
- **처리**: `MasterCodeConfirmCheck` 가 원장과 버전 V 시점의 데이터(`viewAt`)를 조회해 `MasterCodeConfirmChecks.report` 에 전달합니다. REJECTED 행 이슈는 ERROR, WARNED 행 이슈는 WARNING 이 됩니다
- **출력**: ERROR 목록·WARNING 목록
- **예외**: ERROR 있음 → `확정 검사를 통과하지 못했습니다`(MDM010). WARNING 있는데 확인 없음 → `확정 검사 경고를 확인한 뒤 다시 확정하세요`(MDM014)
- **비고**: 검사 단계에서는 데이터를 저장하지 않습니다. 화면에서 [검사]한 뒤 원장이 바뀌었으면 이 단계에서 다시 거절됩니다
- **소스**: `MasterCodeConfirmCheck.check` :60 · `MasterCodeConfirmChecks.report` :53 · `flatten` :124
</details>

<details>
<summary>**P-05** DRAFT→RELEASED·직전 버전 닫기·INUSE 승격</summary>

- **입력**: 검사를 통과한 DRAFT
- **처리**:
  1. `STATUS='DRAFT' AND ROW_VERSION=기대값` 조건 UPDATE 로 RELEASED·APPLY_FROM·확정자·확정 시각을 저장합니다. 갱신 건수가 0행이면 MDM001
  2. 직전 RELEASED 의 `APPLY_TO` 를 새 적용 일시로 닫습니다
  3. 적용 일시가 지금 이전이면 `TB_MDM_CODE.STATUS` 를 INUSE 로 변경합니다
- **출력**: 새 row_version, 닫은 직전 버전
- **소스**: `DefaultVersionStateService.confirm` :113-124 · `VersionRowStore.casConfirm` :85 · `closeApplyTo` :103 · `markParentInUse` :183
</details>

<details>
<summary>**P-06** 캐시 기록·응답</summary>

- **입력**: 확정 결과
- **처리**: 메타 캐시 무효화를 기록합니다(`recorder.code`). 확정한 버전을 다시 조회해 view 와 같은 형태로 응답을 만듭니다
- **출력**: view 형태 + `confirmed`(ver·rowVersion) · `closedPreviousVer` · `warnings`
- **화면**: 확정 후 상세와 목록을 다시 조회합니다
- **소스**: `DefaultVersionStateService.record` :255 · `confirm` :178-189 · 화면 `page.tsx` `handleConfirm` :266
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 처리 내용 |
|---|---|---|---|
| `search` | `search` :98 | CODE·CODE_VER | 원천 MDM 코드의 DRAFT 마다 한 행. 검색어는 ID·이름 부분 일치. 상한 없음 |
| `view` | `view` :129 · `buildView` :221 | CODE·CODE_VER·선분 표 | 헤더, 대상 버전, 직전 RELEASED, 코드 행 비교(`diff`), 카테고리 변경(`categoryChanges`·`unchangedCategories`). ver 가 비어 있으면 가장 작은 DRAFT |
| `validate` | `validate` :138 | 위와 같음 | 11행 보고(`rows`)·`rejectedCount`·`warnedCount`·`futureApplyFrom`. 저장하지 않습니다 |

- 화면 [확정] 활성 = DRAFT && 소유자 = 나 && `confirm` 권한 && 검사 결과 있음 && REJECTED 0건 && 검사한 일시 = 지금 입력 일시(`checks.ts` `canConfirm` :58). 서버가 다시 검사합니다.

## 데이터

### TB_MDM_CODE_VER 주요 컬럼

| 컬럼 | 화면 칸 | DB | 사용처 |
|---|---|---|---|
| `MARU_CODE_ID`·`VER` PK | 코드 ID·버전 | 50 · NUMBER(7,3) | 버전 문자열 `"1.001"` |
| `STATUS` | 상태 | 20 | DRAFT·REQUESTED·APPROVED·RELEASED·CANCELLED |
| `OWNER_ID` | 소유자 | 50 | 확정 가능한 사람(계산) |
| `APPLY_FROM`·`APPLY_TO` | 적용 구간 | TIMESTAMP(6) | 적용 판정(계산) |
| `ROW_VERSION` | - | NUMBER(19) | 낙관적 잠금 |
| `REQUESTED_BY`·`RELEASED_AT` | 확정자·확정 일시 | 50 · TIMESTAMP(6) | 확정 때 저장(`VersionRowStore.casConfirm` :85). 확정 취소는 상태·적용 구간만 비우므로 `RELEASED_AT` 은 유지됩니다(`casCancelConfirm` :156) |

- 근거: `V1__baseline.sql`(TB_MDM_CODE_VER), `entity/MdmCodeVer.java`. Flyway 위치는 `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle`.

## 장애 대응

### 확정이 안 될 때 볼 순서

1. 버전 상태가 DRAFT 이고 `OWNER_ID` 가 확정하려는 사용자인지 확인하세요.
2. 그 사람에게 `MDM_STEWARD` 역할과 `codeConfirm` 의 `confirm` 권한이 모두 있는지 확인하세요.
3. 같은 코드에 미적용 버전이 둘 이상인지 확인하세요.
4. [검사]를 다시 눌러 「거부」 행의 상세를 확인하세요.

### 거절 문구

| 문구 | 원인 | 조치 |
|---|---|---|
| `직전 RELEASED 대비 바뀐 행이 없습니다 …` | 4항. 이름·설명만 수정한 DRAFT | DRAFT 를 삭제하고 RELEASED 행을 경미 수정 |
| `확정 검사를 통과하지 못했습니다` | P-04 ERROR | 코드 편집에서 수정 |
| `확정 검사 경고를 확인한 뒤 다시 확정하세요` | 경고 확인 없이 요청 | 다시 검사 후 확인란 체크 |
| `적용 시작 일시는 직전 확정 버전의 …` | P-03 | 더 늦은 일시로 다시 확정 |
| `다른 사용자가 수정했습니다. 다시 불러오세요` | row_version 어긋남 | 행을 다시 선택해 처음부터 진행 |
| `미적용 버전이 2개입니다. 하나를 삭제하세요` | 미적용 버전 둘 | 마스터 코드 화면에서 하나 삭제 |

## 확인 필요

- **원천 검사 위치**: 룰 확정은 confirm 에서 원천 MDM 을 다시 확인합니다(`RuleConfirmService.java:232`). 코드 확정 confirm 은 원천을 확인하지 않고 목록 필터(`CodeConfirmService.java:102`)에만 의존합니다. EXTERNAL 코드에 DRAFT 가 생길 수 있는지는 확인하지 않았습니다.
- **조회 상한 차이**: 룰 확정은 검색어 없는 조회를 1,000건으로 제한합니다(`ruleConfirm/page.tsx:175`). 이 화면은 상한 없이 모두 조회합니다(`codeConfirm/page.tsx:166`).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dmc/codeConfirm/page.tsx` | 목록·확정 폼·검사 표·비교 표 |
| 화면 | `…/codeConfirm/checks.ts` · `ConfirmModal.tsx` · `api.ts` | 버튼 판정, 경고 확인 창, API 호출 |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dmc/codeConfirm.bpmn` | action 분기 |
| 서비스 | `…/mdm/dmc/codeConfirm/service/CodeConfirmService.java` | 조회·검사·확정 진입 |
| 검사 | `…/mdm/common/mastercode/MasterCodeConfirmCheck.java` · `MasterCodeConfirmChecks.java` · `MasterCodeConfirmReport.java` | SPI, 11행 판정, 화면 보고 |
| 버전 공통 | `…/mdm/common/version/DefaultVersionStateService.java` · `VersionPreconditions.java` · `VersionRowStore.java` | 확정 트랜잭션, 사전 조건, 조건 UPDATE |
| 모델 | `…/mdm/entity/MdmCodeVer.java` · `MdmCode.java` | 테이블 매핑 |
| 시험 | `src/backend/mdm/lib/src/test/java/…/common/mastercode/MasterCodeConfirmChecksTest.java` · `src/frontend/m-mdm/tests/dmc/codeConfirm/checks.test.ts` | 11행 판정, 버튼 판정 |
