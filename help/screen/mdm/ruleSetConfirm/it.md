---
이름: 룰 세트 확정 처리 흐름·검사 규칙
설명: 세트 버전 확정 검사 5항목, 확정 트랜잭션, 오류 대응과 소스 위치를 설명합니다
찾는 말: [세트 확정 검사, FLOW_STRUCTURE, RULES_RELEASED, TEST_CASES, APPLY_FROM, MDM008, MDM010, MDM014, MDM007, 직전 RELEASED 닫기, 확정 경고 확인, 흐름 diff, RuleSetConfirmChecks]
---

# 룰 세트 확정 IT 담당자 안내

룰 세트 확정 화면의 검사 규칙, 확정 트랜잭션, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 룰 세트 버전은 DRAFT 로 생성합니다. 이 화면에서 적용 시작 일시를 지정해 RELEASED 로 변경합니다.
- 확정은 공통 버전 엔진(`VersionStateService.confirm`)에서만 처리합니다. 룰·마스터 코드 확정과 엔진·응답 형식이 같습니다.
- 검사는 [검사] 때 한 번 실행하고, [확정] 때 서버가 다시 한 번 실행합니다. 서버는 화면의 검사 결과를 신뢰하지 않습니다.

| 항목 | 내용 |
|---|---|
| 화면 | 룰 세트 확정 · `mdm:dme/ruleSetConfirm` · 메뉴 업무기준(dme) |
| OASIS 서비스 | `/api/mdm/oasis/ruleSetConfirm/{action}` |
| 동작 | `search` · `view` · `validate` · `confirm` |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dme/ruleSetConfirm.bpmn` |
| 서비스 빈 | `ruleSetConfirmService` → `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dme/ruleSetConfirm/service/RuleSetConfirmService.java` |
| 확정 엔진 | `…/mdm/common/version/DefaultVersionStateService.java` |
| 검사 | `…/mdm/common/rule/confirm/RuleSetConfirmChecks.java`(원장 조회) · `RuleSetConfirmReport.java`(항목 분류) · `RuleSetConfirmCheck.java`(확정 SPI) |
| 주 테이블 | `TB_MDM_RULE_SET_VER`(저장: 대상 DRAFT, 직전 RELEASED 의 APPLY_TO) · `TB_MDM_RULE_SET`(저장: 적용 시각이 지났으면 CREATED → INUSE) |
| 함께 조회하는 테이블 | `TB_MDM_RULE_SET_TEST_CASE` · 멤버 룰 버전 · 호출하는·호출되는 세트 버전 |
| 트랜잭션 | 서비스에 `@Transactional` 없음. 확정은 `DefaultVersionStateService` 의 `TransactionTemplate` 한 번으로 처리(호출자 트랜잭션에 합류하거나 새로 시작). 실패하면 DRAFT 가 그대로 유지됩니다 |
| 줄 번호 기준 | `d0f569e59` |

## 업무 목적

- 세트 흐름은 확정해야 판정에 사용됩니다. DRAFT 저장만으로는 판정이 바뀌지 않습니다.
- 확정 시 적용 시작 일시를 입력받습니다. 그 시각부터 새 버전이 적용되고, 직전 버전은 그 시각에 종료됩니다.
- 세트 흐름 편집·확정 취소는 [룰 세트 편집](../ruleSetEdit/it.md), 룰 하나의 확정은 버전 확정(ruleConfirm)이 담당합니다.

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 세트 편집에서 [확정] | 해당 버전이 선택된 상태로 열림(`useMdmPageParams`) | - |
| 참조 룰 RELEASED 거부 | 룰을 먼저 확정 | 버전 확정(ruleConfirm) |
| 순서·흐름 구조 거부 | 흐름 수정 | 룰 세트 편집 |
| 미래 일시로 확정 뒤 취소 | 확정취소 | 룰 세트 편집 |

## 핵심 규칙

### 검사 5항목

| 항목 코드 | 판정 | 거부(ERROR)가 되는 것 |
|---|---|---|
| `FLOW_STRUCTURE` | 흐름 검사 중 ORDER 묶음이 아닌 코드 | REJECT 검사, 하위 세트 호출 4코드(`CALL_MISSING`·`CALL_CYCLE`·`CALL_DEPTH`·`CALLER_BROKEN`), 저장 흐름 손상 `STORED_FLOW_CORRUPT` |
| `RULES_RELEASED` | 흐름의 룰마다 적용 시작 일시에 적용될 RELEASED | 그 시각 RELEASED 가 없음 `SET_RULE_NOT_RELEASED` |
| `ORDER` | `ORDER`·`CYCLE`·`IF_SIBLING`·`PAR_SIBLING`·`DUP_RESULT` | 그 가운데 REJECT |
| `TEST_CASES` | 저장한 케이스를 확정할 흐름으로 실행 | 기대값 있는 케이스 실패 `CASE_FAILED`, 일괄 실행 실패 `CASE_RUN_FAILED` |
| `APPLY_FROM` | 적용 시작 일시 > 직전 RELEASED 의 적용 시작 | 뒤가 아님(MDM008). 첫 버전은 `EXEMPT` |

- 흐름 검사는 적용 시작 일시 기준 RELEASED 룰 버전의 입출력으로 실행합니다(`readAt`).
- 적용 시작 일시 **뒤**에 적용될 룰 RELEASED 가 있으면 그 시각마다 다시 실행하고, 새 이슈를 경고로 추가합니다. 문구 머리 `yyyy-MM-dd HH:mm:ss 부터 R_X v2.000 적용 시:`
- 기대값 없는 케이스의 실행 오류는 거절하지 않고 경고(`CASE_RUN_ERROR`)로 처리합니다.
- 케이스가 실패하면 작성자가 흐름 룰의 DRAFT 를 보유했는지 확인합니다. 보유했으면 「그 DRAFT 를 먼저 확정한다」는 안내를 문구 뒤에 추가합니다.

### 확정 조건

```text
확정 가능 = 담당자 역할 ∧ DRAFT 소유자 = 나 ∧ row_version 일치 ∧ STATUS = DRAFT
          ∧ 다른 미적용 버전 없음 ∧ 적용 순서 통과 ∧ 검사 ERROR 0
          ∧ (경고 0 ∨ warningsAcknowledged)
```

- 적용 시작 일시는 초 단위로 절사하며, `9999-12-31 00:00:00` 보다 앞이어야 합니다.
- 적용 시작 일시가 현재 이후면 부모 STATUS 를 변경하지 않습니다(저장값이 CREATED 면 CREATED 유지). 조회 시에는 계산 상태(`RuleVersions.effectiveStatus`)로 그 시각부터 INUSE 를 표시합니다.

## 확정 흐름

action `confirm` → `RuleSetConfirmService.confirm` :193 → `DefaultVersionStateService.confirm` :81 의 흐름입니다.

```mermaid
flowchart TD
  A["확정 요청<br/>setId·ver·rowVersion·applyFrom·warningsAcknowledged"] --> P1["P-01 입력·담당자 검사"]
  P1 --> P2["P-02 사전 조건<br/>소유자·row_version·DRAFT·미적용 하나"]
  P2 --> P3["P-03 적용 순서<br/>MDM008"]
  P3 --> P4["P-04 확정 검사 5항목 재실행<br/>ERROR → MDM010, 경고 미확인 → MDM014"]
  P4 --> P5["P-05 DRAFT → RELEASED<br/>직전 APPLY_TO 닫기·부모 INUSE"]
  P5 --> P6["P-06 메타 캐시 기록·다시 조회"]
  P1 -. 거절 .-> X["BusinessException<br/>전체 롤백, DRAFT 그대로"]
  P2 -. 거절 .-> X
  P3 -. 거절 .-> X
  P4 -. 거절 .-> X
```

## 로직 상세

- 「소스」 줄에 클래스 이름 없이 메서드와 줄만 있으면 `DefaultVersionStateService.java` 의 줄입니다. 다른 클래스는 이름을 함께 적었습니다.

### 사전 검사 P-01-P-03

<details open>
<summary>**P-01** 입력·담당자 검사</summary>

- **입력**: `setId` · `ver`("1.001" 글자) · `rowVersion` · `applyFrom`(`yyyy-MM-dd HH:mm:ss`) · `warningsAcknowledged`
- **처리**: 담당자 역할을 입력보다 먼저 확인합니다. 세트를 조회하고 ver·rowVersion 필수 여부를 확인합니다. `VersionRules.parseApplyFrom` 으로 형식·상한을 검사합니다
- **출력**: `VersionRef(RULE_SET, setId, ver)`
- **예외**: MDM013 · `룰 세트 ID 는 필수입니다.` · `룰 세트를 찾을 수 없습니다: <ID>` · `row_version 은 필수입니다.` · `적용 시작 일시를 입력하세요` · `적용 시작 일시는 yyyy-MM-dd HH:mm:ss 형식이어야 합니다`
- **소스**: `RuleSetConfirmService.confirm` :193-204 · `common/version/VersionRules.java` `parseApplyFrom` :39
</details>

<details>
<summary>**P-02** 버전 사전 조건</summary>

- **입력**: P-01 의 버전 참조, 기대 row_version
- **처리**: 담당자 역할 → 행 조회 → 소유자 → row_version → DRAFT → 이 버전 외 미적용 버전 유무를 차례로 확인합니다
- **출력**: 대상 DRAFT 행
- **예외**: MDM003 `DRAFT 소유자만 할 수 있습니다` · MDM001 `다른 사용자가 수정했습니다. 다시 불러오세요` · MDM002 `DRAFT 상태에서만 할 수 있습니다` · MDM007 `미적용 버전이 2개입니다. 하나를 삭제하세요`
- **소스**: `confirm` :88-93 · `common/version/VersionPreconditions.java` `requireSingleUnapplied` :86
</details>

<details>
<summary>**P-03** 적용 순서 검사</summary>

- **입력**: 적용 시작 일시, 직전 RELEASED(대상보다 VER 가 작은 RELEASED 중 가장 큰 것)
- **처리**: 직전이 있으면 `ApplyFromOrderCheck.check` 로 새 일시가 직전 적용 시작보다 뒤인지 확인합니다. 첫 버전은 건너뜁니다
- **출력**: 통과
- **예외**: MDM008 `적용 시작 일시는 직전 확정 버전의 적용 시작 일시보다 뒤여야 합니다`
- **소스**: `confirm` :95-99 · `previousReleased` :212 · `common/version/DefaultApplyFromOrderCheck.java`
</details>

### 확정 검사 P-04

<details>
<summary>**P-04** 확정 검사 5항목 다시 실행</summary>

- **입력**: 대상 버전, 적용 시작 일시
- **처리**:
  1. SPI `RuleSetConfirmCheck.check` → `RuleSetConfirmChecks.report` 가 저장 흐름(FLOW_JSON, 없으면 RULE_IDS 한 줄 흐름)을 조회합니다
  2. 흐름 검사·호출 그래프·연쇄 재검사(호출하는 세트의 외형이 바뀔 때만)·미래 경계 시각 검사·케이스 실행을 수행합니다
  3. `RuleSetConfirmReport.flatten` 이 ERROR 와 WARNING 을 분류합니다
- **출력**: errors · warnings
- **예외**: ERROR 1건 이상 → MDM010 `확정 검사를 통과하지 못했습니다`(이슈 목록 동봉). 경고가 있고 `warningsAcknowledged` 가 거짓 → MDM014 `확정 검사 경고를 확인한 뒤 다시 확정하세요`
- **소스**: `confirm` :101-110 · `RuleSetConfirmChecks.report` :89 · `RuleSetConfirmChecks.callChecks` :195 · `RuleSetConfirmChecks.boundaries` :225 · `RuleSetConfirmChecks.cases` :238
</details>

### 쓰기 P-05-P-06

<details>
<summary>**P-05** DRAFT 확정·직전 닫기·부모 승격</summary>

- **입력**: 대상 DRAFT, 직전 RELEASED, 감사 도장(`MdmNativeAuditSupport.currentStamp`)
- **처리**:
  1. `casConfirm` — row_version 조건부 UPDATE 로 STATUS RELEASED, APPLY_FROM, APPLY_TO `9999-12-31 00:00:00`, REQUESTED_BY = 확정자, REQUESTED_AT·RELEASED_AT = 현재 시각을 저장합니다
  2. 직전 RELEASED 가 있으면 `closeApplyTo` 로 직전 버전의 APPLY_TO 를 새 적용 시작 일시로 닫습니다
  3. 적용 시작이 현재 이전이면 `markParentInUse` 로 부모 CREATED → INUSE
- **출력**: 응답 `confirmed.ver`·`confirmed.rowVersion`(기대값 + 1), `closedPreviousVer`, `warnings`
- **예외**: 0행 → MDM001. 1행이 아니면 `IllegalStateException`(전체 롤백)
- **소스**: `confirm` :112-124 · `common/version/VersionRowStore`
</details>

<details>
<summary>**P-06** 메타 캐시 기록·다시 조회</summary>

- **입력**: 확정한 버전 참조
- **처리**: `record` 가 `MetaRevisionRecorder.ruleSet(setId)` 로 메타 캐시 무효화를 기록합니다. 서비스는 `entityManager.clear()` 후 view 를 다시 생성합니다
- **출력**: view 형식 + `confirmed`·`closedPreviousVer`·`warnings`
- **화면**: `룰 세트를 확정했습니다` 알림을 표시하고, 검사 결과를 지운 뒤 그 버전과 목록을 다시 조회합니다
- **소스**: `record` :255 · `RuleSetConfirmService.confirm` :205-215 · 화면 `page.tsx` `handleConfirm` :252
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| `search` | `search` :93 | `TB_MDM_RULE_SET` 전체, 버전 | 모든 세트의 DRAFT 를 세트 ID·VER 순으로. keyword 는 ID 대문자 포함 또는 세트명 포함. `limit` 을 전달하고 keyword 가 없을 때만 앞 limit 건과 `totalCount`·`truncated` |
| `view` | `view` :133 · `buildView` :239 | 세트·버전·직전 RELEASED | ver 가 비어 있으면 그 세트의 가장 작은 DRAFT. 버전 칸, 직전 RELEASED, 흐름 diff(`ADDED`·`REMOVED`·`CHANGED`·`SAME` 수) |
| `validate` | `validate` :139 | P-04 와 같음 | 저장 없음. 4항목 + 적용 순서(`applyFromCheck`), `caseSummary`, `rejectedCount`·`warnedCount`, `futureApplyFrom` |

- 화면 첫 조회 상한은 1,000건입니다(`FIRST_SEARCH_LIMIT`, `src/frontend/m-mdm/src/oasis-screen.ts:20`). [전체 보기]는 상한 없이 호출합니다.
- 저장 흐름이 손상되면 view 의 diff 를 비우고 `diffError` 에 사유를 담습니다. 손상 내용을 검사 항목에서 확인할 수 있도록 view 자체는 실패시키지 않습니다(:276-286).
- validate 는 DRAFT 가 아니면 MDM002 를 반환합니다(:141). 담당자 역할은 확인하지 않고 동작 권한 `validate` 만 확인합니다.

### 화면의 [확정] 켜짐 조건

`ruleConfirm/checks.ts` `canConfirm` :59 을 함께 사용합니다.

- 버전이 DRAFT, 소유자 = 나, `confirm` 동작 권한이 있습니다.
- [검사]를 실행했고 REJECTED 항목·적용 순서 거부가 없습니다.
- 현재 입력한 일시 = 검사한 일시입니다. 일시를 바꾸면 다시 [검사]해야 합니다.

## 데이터

### TB_MDM_RULE_SET_VER 의 확정 칸

| 컬럼 | DB 형식 | 확정 시 |
|---|---|---|
| `STATUS` | 20, CHECK DRAFT·REQUESTED·APPROVED·RELEASED·CANCELLED | DRAFT → RELEASED |
| `APPLY_FROM` · `APPLY_TO` | timestamp(6) | 새 버전 적용 구간. 직전 버전의 APPLY_TO 를 닫음 |
| `REQUESTED_BY` · `RELEASED_AT` | 50 CHAR · timestamp(6) | 확정자·확정 시각 |
| `ROW_VERSION` | NUMBER(19) | 조건부 UPDATE 로 +1 |

- CHECK `STATUS = 'DRAFT' OR (APPLY_FROM IS NOT NULL AND APPLY_TO IS NOT NULL)` 이 확정 행의 구간을 강제합니다.
- 버전 칸은 엔티티에서 `updatable = false` 입니다. 공통 엔진의 네이티브 SQL 로만 변경됩니다.
- 길이 근거: `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle/V1__baseline.sql` :779 · `entity/MdmRuleSetVer.java`

## 장애 대응

| 문구 | 원인 | 조치 |
|---|---|---|
| MDM010 `확정 검사를 통과하지 못했습니다` | 검사 ERROR(검사 뒤 룰이 바뀌었을 수 있음) | [검사]를 다시 실행해 항목 확인 |
| MDM014 `확정 검사 경고를 확인한 뒤 다시 확정하세요` | 경고 확인란 없이 확정 | 확인 창에서 확인란 체크 |
| MDM008 `적용 시작 일시는 직전 …보다 뒤여야 합니다` | 직전 RELEASED 와 같거나 앞 | 일시를 뒤로 |
| MDM007 `미적용 버전이 2개입니다` | 미래 RELEASED 와 DRAFT 가 함께 있음 | 하나를 확정취소·삭제 |
| MDM003 `DRAFT 소유자만 할 수 있습니다` | 선점자가 아님 | 선점자가 확정, 또는 세트 편집에서 해제 뒤 선점 |
| MDM001 `다른 사용자가 수정했습니다` | 검사 뒤 다른 곳에서 저장 | 목록에서 다시 선택해 검사 |
| `SET_RULE_NOT_RELEASED` | 흐름의 룰에 그 시각 RELEASED 없음 | 룰을 먼저 확정하거나 일시를 뒤로 |
| `STORED_FLOW_CORRUPT` · diffError | FLOW_JSON 을 읽지 못함 | 세트 편집에서 다시 저장 |

- 확정했는데 판정이 바뀌지 않으면 적용 시작 일시가 미래인지 확인하세요. 새 버전은 그 시각부터 적용됩니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dme/ruleSetConfirm/page.tsx` | 목록·확정 폼·검사표·diff 표·확인 창 |
| 화면 | `…/ruleSetConfirm/api.ts` · `checks.ts` · `types.ts` | 호출, 항목 제목, 응답 형식 |
| 화면(공용) | `…/pages/dme/ruleConfirm/checks.ts` | `canConfirm`·`splitWarnings`·`toServerDateTime` |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dme/ruleSetConfirm.bpmn` | action 분기 |
| 서비스 | `…/mdm/dme/ruleSetConfirm/service/RuleSetConfirmService.java` | 목록·view·검사·확정 진입 |
| 공통 | `…/mdm/common/version/DefaultVersionStateService.java` · `VersionPreconditions.java` | 확정 트랜잭션, 사전 조건 |
| 공통 | `…/mdm/common/rule/confirm/RuleSetConfirmChecks.java` · `RuleSetConfirmReport.java` · `RuleSetConfirmCheck.java` | 5항목 계산 |
| 오류 코드 | `…/mdm/contract/common/MdmErrorCode.java` | MDM001-MDM014 문구 |
| 시험 | `src/backend/mdm/api/src/test/…/dme/ruleSetConfirm/*` · `src/frontend/m-mdm/tests/dme/ruleSetConfirm/` | 검사·확정·BPMN 분기, 화면 |
