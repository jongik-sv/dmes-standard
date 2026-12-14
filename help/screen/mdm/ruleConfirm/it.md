---
이름: 룰 버전 확정 처리 흐름·검사 규칙
설명: 룰 DRAFT 확정 검사 5행, 확정 트랜잭션, 거절 대응과 소스 위치를 설명합니다
찾는 말: [룰 확정 검사, 확정 거부, MDM008, MDM010, MDM014, CONTRACT_CHANGED, RESULT_VAR_RELEASED, 적용 순서, 직전 RELEASED, VersionStateService confirm, RuleConfirmChecks]
---

# 룰 버전 확정 IT 담당자 안내

룰 버전 확정 화면의 검사 규칙, 확정 트랜잭션, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 룰의 작성 중 버전(DRAFT)을 검사하고, 적용 시작 일시를 지정해 확정(RELEASED)합니다.
- 확정은 공통 버전 상태 서비스에서만 처리합니다. 이 화면 서비스는 버전 테이블을 직접 수정하지 않습니다.
- 마스터 코드 확정(`codeConfirm`)과 구조가 같고, 검사 항목만 다릅니다.

| 항목 | 내용 |
|---|---|
| 화면 | 버전 확정 · `mdm:dme/ruleConfirm` |
| OASIS 서비스 | `/api/mdm/oasis/ruleConfirm/{action}` |
| 동작 | `search` · `view` · `validate` · `confirm` |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dme/ruleConfirm.bpmn` |
| 서비스 빈 | `ruleConfirmService` → `dme/ruleConfirm/service/RuleConfirmService.java` |
| 검사 | `common/rule/confirm/RuleConfirmChecks.java`(검사 본문) · `RuleConfirmCheck.java`(확정 검사 SPI) · `RuleConfirmReport.java`(판정) |
| 확정 | `common/version/DefaultVersionStateService.java` `confirm` |
| 주 테이블 | `TB_MDM_RULE_VER`(저장: 상태·적용 구간) · `TB_MDM_RULE`(저장: 상태 INUSE 승격) |
| 함께 조회하는 테이블 | `TB_MDM_RULE_VAR` · `TB_MDM_RULE_ROW` · `TB_MDM_RULE_TEST_CASE` |
| 트랜잭션 | `@Transactional` 없음. 확정은 공통 서비스의 `TransactionTemplate` 한 번 |
| 줄 번호 기준 | `d0f569e59` |

- 자바 경로 앞부분은 `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/` 입니다.

## 업무 목적

- 룰 편집 화면에서 수정한 DRAFT 는 확정 전에는 판정에 사용되지 않습니다.
- 이 화면은 확정 전 검사를 한 곳에서 수행합니다. 검사 대상은 저장 검사, 빈 표, 값 테스트, 앞 룰 확정 여부, 적용 순서입니다.
- 직전 확정 버전과 비교해 입력 계약 변경과 바뀐 행(row_id)을 표시합니다. 호출하는 쪽에 미치는 영향을 확정 전에 확인할 수 있습니다.
- 버전 생성·선점·확정 취소는 룰 관리 화면(`ruleMng`)이 담당합니다. 이 화면은 확정만 담당합니다.

### 버전 수명 주기(룰·코드 공통)

```text
새 버전(DRAFT, 만든 사람이 소유자) → 편집(소유자만) → 확정(RELEASED, APPLY_FROM 부터 적용)
                                     ↘ 삭제(소유자)        ↘ 확정 취소(APPLY_FROM 전, 소유자) → DRAFT
미적용 버전 = DRAFT·REQUESTED·APPROVED 또는 APPLY_FROM > 지금인 RELEASED. 룰마다 한 개만 허용합니다.
```

| 상황 | 처리 내용 | 다음 화면 |
|---|---|---|
| 표 수정 완료 | 적용 일시 입력 후 [검사] → [확정] | - |
| 검사 거부 | 「상세」를 확인하고 수정 | 룰 편집(`ruleEdit`) |
| 미래 일시로 확정 후 취소 | 「적용 대기」 버전 [확정취소] | 룰 관리(`ruleMng`) |

## 핵심 규칙

### 확정 조건

`DefaultVersionStateService.confirm` :81 이 한 트랜잭션 안에서 아래 조건을 검사합니다.

- 담당자 역할(`MDM_STEWARD`)이 있어야 합니다. 없으면 `MDM013`.
- 요청한 사람이 그 DRAFT 의 소유자여야 합니다. 없거나 다르면 `MDM003`.
- 화면이 조회한 `ROW_VERSION` 과 같아야 합니다. 다르면 `MDM001`.
- 그 룰에 다른 미적용 버전이 있으면 `MDM007`.
- 적용 시작 일시 > 직전 RELEASED 적용 시작 일시. 최초 버전은 검사하지 않습니다. 위반하면 `MDM008`.
- 검사 SPI 에 ERROR 가 있으면 `MDM010`. WARNING 이 있는데 확인 표시가 없으면 `MDM014`.
- 하나라도 위반하면 전체를 롤백합니다. DRAFT 는 그대로 유지됩니다.

### 검사 항목

```text
항목 상태 = ERROR 1건 이상 → REJECTED, WARNING 만 → WARNED, 없음 → PASSED
적용 순서 = 최초 버전이면 EXEMPT, 아니면 applyFrom > previous.applyFrom 일 때 PASSED
```

| 항목 | 검사 내용 | 담당 |
|---|---|---|
| `SAVE_CHECKS` | 룰 편집 저장 검사 전부(적용 지점 STORED). 입력 계약 변경은 WARNING(`CONTRACT_CHANGED`) | `RuleSaveValidator` |
| `NOT_EMPTY` | 변수·행이 1건 이상 | `RuleConfirmReport` |
| `TEST_CASES` | 기대값 있는 케이스가 모두 통과 | `RuleCaseJudge.runCase` |
| `RESULT_VAR_RELEASED` | 조건 변수를 생성하는 다른 룰에 RELEASED 가 있음 | `RuleConfirmChecks.resultVarIssues` |
| 적용 순서 | 위 수식 | `DefaultApplyFromOrderCheck` |

- 네 항목은 서로 독립적으로 모두 실행합니다. 값 테스트나 결과 변수 검사 중 발생한 예외는 그 항목의 ERROR 이슈로 변환합니다.

## 확정 흐름

action `confirm` → `RuleConfirmService.confirm` :229 의 흐름입니다.

```mermaid
flowchart TD
  A["확정 요청<br/>ver·rowVersion·applyFrom·경고 확인"] --> P1["P-01 담당자·원천 검사"]
  P1 --> P2["P-02 사전 조건<br/>소유자·row_version·DRAFT·미적용 1개"]
  P2 --> P3["P-03 적용 순서<br/>MDM008"]
  P3 --> P4["P-04 확정 검사 4항목<br/>MDM010·MDM014"]
  P4 --> P5["P-05 DRAFT→RELEASED<br/>직전 버전 닫기·INUSE 승격"]
  P5 --> P6["P-06 캐시 기록·다시 읽어 응답"]
  P1 -. 거절 .-> X["트랜잭션 전체 롤백"]
  P2 -. 거절 .-> X
  P3 -. 거절 .-> X
  P4 -. 거절 .-> X
```

## 로직 상세

- 줄 번호는 `d0f569e59` 기준입니다. 「소스」의 줄 번호만 적은 것은 `RuleConfirmService.java` 의 줄입니다.
- P-02-P-06 은 `DefaultVersionStateService.java` 에서 처리합니다.

### 확정 앞 검사 P-01-P-03

<details open>
<summary>**P-01** 담당자 역할·원천 검사</summary>

- **입력**: `maruRuleId`·`ver`·`rowVersion`·`applyFrom`·`warningsAcknowledged`
- **처리**: 입력값 검사 전에 담당자 역할을 확인합니다. 룰을 조회해 원천이 MDM 인지 확인합니다. 버전 문자열은 소수 셋째 자리까지 허용합니다
- **출력**: 확정 명령(`ConfirmCommand`)
- **예외**: `담당자 역할이 있어야 할 수 있습니다`(MDM013) · `외부 원천(EXTERNAL) 룰은 조회만 할 수 있습니다: <룰 ID>` · `row_version 은 필수입니다.` · 적용 일시 형식 오류 `적용 시작 일시는 yyyy-MM-dd HH:mm:ss 형식이어야 합니다`
- **소스**: `confirm` :229 · `requireMdm` :425 · `RuleStewardCheck.requireSteward` · `VersionRules.parseApplyFrom` :39
</details>

<details>
<summary>**P-02** 사전 조건(소유자·row_version·DRAFT·미적용 1개)</summary>

- **입력**: 확정 명령
- **처리**:
  1. 적용 일시를 초 단위로 자릅니다. 9999-12-31 00:00:00 이상이면 거절합니다
  2. 담당자 역할을 다시 확인합니다
  3. 버전 행을 조회합니다. 없으면 다른 사용자가 삭제한 것으로 판단해 충돌로 처리합니다
  4. 소유자 → row_version → 상태 DRAFT → 같은 룰의 다른 미적용 버전 순으로 확인합니다
- **출력**: 확정할 버전 행
- **예외**: `MDM001` 다른 사용자가 수정했습니다 · `MDM003` DRAFT 소유자만 · `MDM002` DRAFT 상태에서만 · `MDM007` 미적용 버전이 2개입니다
- **소스**: `validApplyFrom` :225 · `VersionPreconditions.java` :30-92
</details>

<details>
<summary>**P-03** 적용 순서 검사</summary>

- **입력**: 직전 RELEASED(같은 룰에서 ver 가 더 작은 RELEASED 중 가장 큰 것)의 `APPLY_FROM`
- **처리**: 직전 버전이 없으면 건너뜁니다. 있으면 새 적용 일시가 직전 적용 일시보다 반드시 뒤여야 합니다
- **출력**: 없음(통과)
- **예외**: `적용 시작 일시는 직전 확정 버전의 적용 시작 일시보다 뒤여야 합니다`(MDM008)
- **소스**: `previousReleased` :212 · `DefaultApplyFromOrderCheck.check` :18
</details>

### 검사와 쓰기 P-04-P-06

<details>
<summary>**P-04** 확정 검사 4항목(SPI)</summary>

- **입력**: DRAFT 참조와 적용 일시
- **처리**: `RuleConfirmCheck` 가 `RuleConfirmChecks.report` 를 호출합니다. 저장 검사는 그 적용 일시 이후 유효한 룰 세트 버전 기준으로 세트 순서를 검사합니다. 값 테스트는 이 룰의 케이스를 저장된 정의로 엔진에서 실행합니다
- **출력**: ERROR 목록·WARNING 목록
- **예외**: ERROR 있음 → `확정 검사를 통과하지 못했습니다`(MDM010, 이슈 목록 동봉). WARNING 있는데 확인 없음 → `확정 검사 경고를 확인한 뒤 다시 확정하세요`(MDM014)
- **비고**: 검사 단계는 DB 에 저장하지 않습니다. validate 와 같은 코드를 사용하므로, 화면 검사 뒤 원장이 바뀌었으면 여기서 다시 거절됩니다
- **소스**: `RuleConfirmChecks.report` :89 · `cases` :142 · `resultVarIssues` :154 · `RuleConfirmCheck.check`
</details>

<details>
<summary>**P-05** DRAFT→RELEASED·직전 버전 닫기·INUSE 승격</summary>

- **입력**: 검사를 통과한 DRAFT
- **처리**:
  1. `STATUS='DRAFT' AND ROW_VERSION=기대값` 조건 UPDATE 로 RELEASED·APPLY_FROM·확정자·확정 시각을 저장합니다. 0행이면 MDM001
  2. 직전 RELEASED 의 `APPLY_TO` 를 새 적용 일시로 닫습니다
  3. 적용 일시가 현재 이전이면 `TB_MDM_RULE.STATUS` 를 INUSE 로 승격합니다. 미래이면 조회 시 계산 상태로 표시합니다
- **출력**: 새 row_version, 닫은 직전 버전
- **예외**: 갱신 행 수가 1이 아니면 `IllegalStateException`(롤백)
- **소스**: `DefaultVersionStateService.confirm` :113-124 · `VersionRowStore.casConfirm` :85 · `closeApplyTo` :103 · `markParentInUse` :183
</details>

<details>
<summary>**P-06** 캐시 기록·다시 읽어 응답</summary>

- **입력**: 확정 결과
- **처리**: 메타 캐시 무효화를 기록합니다(`recorder.rule`). 서비스는 `entityManager.clear()` 뒤 원장을 다시 조회해 화면 모델을 생성합니다
- **출력**: view 와 같은 구조 + `confirmed`(ver·rowVersion) · `closedPreviousVer` · `warnings`
- **화면**: `확정했습니다` 안내 후 상세와 목록을 다시 조회합니다. 직전 버전을 닫았으면 그 번호를 표시합니다
- **소스**: `record` :255 · `confirm` :241-255 · 화면 `page.tsx` `handleConfirm` :269
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 처리 내용 |
|---|---|---|---|
| `search` | `search` :115 | RULE·RULE_VER | 원천 MDM 룰의 DRAFT 마다 한 행. 검색어가 없으면 화면이 상한 1,000건을 전달합니다(`FIRST_SEARCH_LIMIT`). 이때만 `totalCount`·`truncated` 를 응답에 포함합니다 |
| `view` | `view` :152 · `buildView` :282 | RULE·RULE_VER·RULE_ROW·RULE_VAR | 룰 헤더(계산 상태), 대상 버전, 직전 RELEASED, row_id 비교, 변수 라벨. ver 가 비어 있으면 가장 작은 DRAFT |
| `validate` | `validate` :161 | 위 + RULE_TEST_CASE | 4항목 + 적용 순서. `contractWarnings`·`caseSummary`·`futureApplyFrom`(서버 시각 기준) 포함. DB 에 저장하지 않습니다 |

- 바뀐 칸(`changedVarIds`)은 셀 JSON 을 칸(var_id)마다 정규화해 비교합니다(`changedVarIds` :378).

## 화면 판정

- [확정] 활성 = DRAFT && 소유자 = 나 && `confirm` 권한 && 검사 결과 있음 && REJECTED 0건 && 검사한 일시 = 지금 입력 일시(`checks.ts` `canConfirm` :59).
- 화면 판정은 안내용입니다. 서버가 P-01-P-04 를 다시 검사합니다.
- 경고는 입력 계약 변경(`CONTRACT_CHANGED`)과 나머지로 나눠 확인란 두 개로 확인받습니다(`splitWarnings` :100, `ConfirmModal.tsx`).
- 저장 검사가 REJECTED 면 계약 변경 비교를 실행하지 않으므로 「변경 없음」 대신 `BLOCKED` 로 표시합니다(`contractState` :126).

## 데이터

### TB_MDM_RULE_VER 주요 컬럼

| 컬럼 | 화면 칸 | DB | 사용처 |
|---|---|---|---|
| `MARU_RULE_ID`·`VER` PK | 룰 ID·버전 | 50 · NUMBER(7,3) | 버전 문자열 `"1.001"` |
| `STATUS` | 상태 배지 | 20 | DRAFT·REQUESTED·APPROVED·RELEASED·CANCELLED |
| `OWNER_ID` | 소유자 | 50 | 확정 가능한 사람(계산) |
| `APPLY_FROM`·`APPLY_TO` | 적용 구간 | TIMESTAMP(6) | 적용 판정 `APPLY_FROM <= 지금 < APPLY_TO`(계산) |
| `ROW_VERSION` | - | NUMBER(19) | 낙관적 잠금 |
| `REQUESTED_BY`·`RELEASED_AT` | 확정자·확정 일시 | 50 · TIMESTAMP(6) | 확정 때 저장 |
| `HIT_POLICY`·`BASE_VER` | - | 20 · NUMBER(7,3) | 화면 표시 |

- 근거: `V1__baseline.sql`(TB_MDM_RULE_VER), `entity/MdmRuleVer.java`. Flyway 위치는 `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle`.
- `TB_MDM_RULE.STATUS`(CREATED·INUSE·DEPRECATED)는 확정 때 승격됩니다. 미래 적용이면 조회 시 `RuleVersions.effectiveStatus` 로 계산합니다.

## 장애 대응

### 확정이 안 될 때 볼 순서

1. 버전 상태가 DRAFT 인지 확인하세요(`TB_MDM_RULE_VER.STATUS`).
2. `OWNER_ID` 가 확정하려는 사람인지 확인하세요. 선점은 룰 관리 화면에서 합니다.
3. 그 사람에게 `MDM_STEWARD` 역할과 `ruleConfirm` 의 `confirm` 권한이 모두 있는지 확인하세요.
4. 같은 룰에 미적용 버전이 둘 이상인지 확인하세요.
5. [검사]를 다시 눌러 REJECTED 항목의 이슈를 확인하세요.

### 거절 문구

| 문구 | 원인 | 조치 |
|---|---|---|
| `확정 검사를 통과하지 못했습니다` | P-04 ERROR | 이슈를 확인하고 룰 편집 화면에서 수정 |
| `확정 검사 경고를 확인한 뒤 다시 확정하세요` | 경고 확인 없이 요청 | 다시 검사 후 확인란 체크 |
| `적용 시작 일시는 직전 확정 버전의 …` | P-03 | 더 늦은 일시로 변경 |
| `다른 사용자가 수정했습니다. 다시 불러오세요` | row_version 불일치, 버전 삭제 | 행을 다시 선택해 처음부터 진행 |
| `미적용 버전이 2개입니다. 하나를 삭제하세요` | 미적용 버전 2개 | 룰 관리에서 하나 삭제 |
| `값 테스트를 끝내지 못했다: …` | 케이스 실행 중 예외 | 룰 편집 「테스트 케이스」에서 실행해 원인 확인 |
| `결과 변수 참조 검사를 끝내지 못했다: …` | 앞 룰 조회 중 예외 | 서버 로그 확인 |

## 확인 필요

- **넘기기**: `ruleMng` 에 `handover` 동작이 있지만 화면은 `HANDOVER_AVAILABLE = false` 로 비활성화합니다(`src/frontend/m-mdm/src/shell/handover.ts:9`). 이 화면 user.md 의 「선점한 사람이 확정하거나 해제한 뒤 선점」 안내가 유일한 경로입니다.
- **조회 상한 차이**: 이 화면은 검색어 없는 조회를 1,000건으로 제한합니다(`page.tsx:175`). 마스터 코드 확정(`codeConfirm/page.tsx:166`)은 상한을 전달하지 않습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dme/ruleConfirm/page.tsx` | 목록·확정 폼·검사 표·비교 표 |
| 화면 | `…/ruleConfirm/checks.ts` · `ConfirmModal.tsx` · `api.ts` | 버튼 판정, 경고 확인 창, 호출 |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dme/ruleConfirm.bpmn` | action 분기 |
| 서비스 | `…/mdm/dme/ruleConfirm/service/RuleConfirmService.java` | 조회·검사·확정 진입 |
| 검사 | `…/mdm/common/rule/confirm/RuleConfirmChecks.java` · `RuleConfirmReport.java` · `RuleVersionDiffs.java` | 4항목, 판정, row_id 비교 |
| 버전 공통 | `…/mdm/common/version/DefaultVersionStateService.java` · `VersionPreconditions.java` · `VersionRowStore.java` | 확정 트랜잭션, 사전 조건, 조건 UPDATE |
| 모델 | `…/mdm/entity/MdmRuleVer.java` · `MdmRule.java` | 테이블 매핑 |
| 시험 | `src/backend/mdm/api/src/test/java/…/dme/ruleConfirm/RuleConfirmServiceTest.java` · `src/frontend/m-mdm/tests/dme/ruleConfirm/checks.test.ts` | 확정 규칙, 버튼 판정 |
