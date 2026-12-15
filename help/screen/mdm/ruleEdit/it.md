---
이름: 룰 편집 처리 흐름·저장 검사
설명: 의사결정표·열 설정·테스트 케이스 저장 규칙과 값 테스트를 설명합니다
찾는 말: [의사결정표 저장 거부, 열 설정 저장, 적중 정책, 기본 행, 테스트 케이스, 값 테스트, MDM021, MDM001, part TABLE, part COLUMNS, part CASE, RuleTableService, RuleColumnsService]
---

# 룰 편집 IT 담당자 안내

룰 편집 화면의 저장 부분(표·열 설정·케이스), 검사 규칙, 값 테스트를 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 룰 한 버전의 의사결정표(조건·결과 열과 행)를 수정합니다. 헤더·버전 관리는 룰 관리 화면(`ruleMng`)이 담당합니다.
- 저장은 action `save` 하나를 `part` 로 나눕니다. TABLE(행·적중 정책), COLUMNS(열 설정), CASE(테스트 케이스)입니다.
- 값 테스트·식 파싱은 원장에 저장하지 않습니다.

| 항목 | 내용 |
|---|---|
| 화면 | 룰 · `mdm:dme/ruleEdit` |
| OASIS 서비스 | `/api/mdm/oasis/ruleEdit/{action}` |
| 동작 | `search`(target RULE·DOMAIN) · `view` · `save`(part TABLE·COLUMNS·CASE) · `validate`(→`parseExpr`) · `execute`(→`runTest`) |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dme/ruleEdit.bpmn` |
| 서비스 빈 | `ruleEditService` → `dme/ruleEdit/service/RuleEditService.java` |
| 부분 서비스 | `RuleTableService.java`(TABLE) · `RuleColumnsService.java`(COLUMNS) · `RuleTestCaseService.java`(CASE) · `RuleViewService.java` · `RuleValueTestService.java` |
| 검사 | `common/rule/check/RuleSaveValidator`(셀·식 검사) · `RuleLimits.java`(상한) · `RuleSaveRejections.java`(MDM021) |
| 주 테이블 | `TB_MDM_RULE_ROW` · `TB_MDM_RULE_VAR` · `TB_MDM_RULE_TEST_CASE`(쓰기) · `TB_MDM_RULE_VER`(ROW_VERSION·HIT_POLICY) |
| 트랜잭션 | `@Transactional` 없음. 부분 서비스마다 `TransactionTemplate` 한 번 |
| 줄 번호 기준 | `d0f569e59` |

- 자바 경로 앞부분은 `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/` 입니다.

## 업무 목적

- 판정 룰(DECISION)의 조건·결과 표와 산출 룰(DERIVE)의 결과 식을 버전 단위로 수정합니다.
- 저장 전에 같은 엔진 경로로 값을 입력해 판정 결과를 확인할 수 있습니다(값 테스트). 케이스로 저장해 반복 시험합니다.
- 확정은 버전 확정 화면(`ruleConfirm`)이 처리합니다.

### 버전 수명 주기(룰·코드 공통)

```text
새 버전(DRAFT, 만든 사람이 소유자) → 편집(소유자만) → 확정(RELEASED, APPLY_FROM 부터 적용)
                                     ↘ 삭제(소유자)        ↘ 확정 취소(APPLY_FROM 전, 소유자) → DRAFT
미적용 버전 = DRAFT·REQUESTED·APPROVED 또는 APPLY_FROM > 지금인 RELEASED. 룰마다 한 개만 둡니다.
```

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 표 수정 | 내 DRAFT 에서 행·적중 정책 수정 → 저장 | 버전 확정 |
| 열 추가·변경 | 열 설정 저장(표와 별도) | - |
| 판정 확인 | 값 테스트·케이스 실행 | - |

## 핵심 규칙

### 편집 가능 판정

```text
editable = 원천 MDM && 선택 버전 DRAFT && OWNER_ID = 나   (view 가 계산)
기본 선택 버전 = 미적용 버전 → 지금 적용 중인 RELEASED → ver 최대
```

- TABLE·COLUMNS 저장은 공통 `beginDraftWrite` 에서 소유자 → row_version → DRAFT → 미적용 1개를 다시 확인하고 `ROW_VERSION` 을 1 올립니다.
- CASE 저장은 버전과 관계없습니다. 룰 단위 케이스이고 담당자 역할만 확인합니다. EXTERNAL 룰에도 저장할 수 있습니다.

### 부분별 규칙

| part | 버전 검사 | 역할 | 주요 거절 |
|---|---|---|---|
| TABLE | beginDraftWrite | 확인 안 함 | 행 종류, 기본 행, 상한, 셀·식 검사, 정책-열 충돌 |
| COLUMNS | beginDraftWrite | 확인 안 함 | 열 구분·타입·도메인·마스터 코드·허용 값·그룹·식 참조 |
| CASE | 없음 | 담당자 | 폐기 룰, 이름 필수·100자, 룰마다 100건 |

- 적중 정책은 TABLE 에서만 받습니다. 다른 part 로 들어오면 `적중 정책은 표 저장(part TABLE)에서만 받습니다: part …` 로 거절합니다.

### 상한(RuleLimits)

| 항목 | 상한 |
|---|---|
| 한 번 저장 행 수 · 행 셀 JSON · 전체 셀 JSON | 5,000행 · 16,384자 · 8,388,608자 |
| 목록 원소 · 패턴 · 텍스트 · 정규식 · 식 | 100개 · 100자 · 100자 · 300자 · 2,000자 |
| 룰당 케이스 · 케이스 이름 · 케이스 JSON | 100건 · 100자 · 16,384자 |
| 값 테스트 입력 JSON · 입력 키 | 16,384자 · 200개 |

## 표 저장 흐름

action `save` part TABLE → `RuleTableService.save` :114 의 흐름입니다.

```mermaid
flowchart TD
  A["표 저장 요청<br/>rows·hitPolicy·rowVersion"] --> P1["P-01 룰·원천·입력"]
  P1 --> P2["P-02 beginDraftWrite<br/>ROW_VERSION +1"]
  P2 --> P3["P-03 정책 충돌·행 검사·상한"]
  P3 --> P4["P-04 셀·식 검사<br/>MDM021"]
  P4 --> P5["P-05 행 전체 교체·정책 저장"]
  P5 --> P6["P-06 분석 이슈 붙여 응답"]
  P2 -. 거절 .-> X["트랜잭션 롤백"]
  P3 -. 거절 .-> X
  P4 -. 거절 .-> X
```

## 로직 상세

- 줄 번호는 `d0f569e59` 기준입니다.
- 「소스」에 줄 번호만 있으면 P-01-P-06 은 `RuleTableService.java`, P-07 은 `RuleColumnsService.java`, P-08 은 `RuleTestCaseService.java`, P-09 는 `RuleValueTestService.java` 의 줄입니다.

### 표 저장 P-01-P-03

<details open>
<summary>**P-01** 룰·원천·입력 확인</summary>

- **입력**: `maruRuleId`·`ver`·`rowVersion`·`rows`·`hitPolicy`(비면 저장된 값)
- **처리**: 룰 조회 → 원천 MDM 확인 → 버전 문자열·row_version 필수 확인 → 적중 정책이 있으면 룰 종류에 맞게 정규화합니다. DERIVE 에 정책이 들어오면 거절합니다
- **예외**: `외부 원천(EXTERNAL) 룰은 조회만 할 수 있습니다: <ID>` · `row_version 은 필수입니다.`
- **소스**: `save` :114-124 · `RuleHitPolicies.java`
</details>

<details>
<summary>**P-02** DRAFT 쓰기 시작</summary>

- **입력**: 버전 참조·rowVersion·요청 사용자
- **처리**: 소유자 → row_version → DRAFT → 다른 미적용 버전 없음 → `ROW_VERSION` 조건 UPDATE 로 +1
- **출력**: 새 rowVersion
- **예외**: `DRAFT 소유자만 할 수 있습니다`(MDM003) · MDM001 · MDM002 · MDM007
- **화면**: MDM001 이면 `다른 창에서 바뀌었습니다` 와 [다시 불러오기]를 표시합니다(`state/useRuleEdit.ts`)
- **소스**: `save` :127 · `common/version/DefaultVersionWriteGuard.java`
</details>

<details>
<summary>**P-03** 정책 충돌·행 모양·상한</summary>

- **입력**: 요청 행, 저장된 변수
- **처리**:
  1. 정책이 바뀌면 열 설정과 충돌하는지 확인합니다. 집계는 COLLECT, 순위는 PRIORITY, 결과 열 그룹은 FIRST·UNIQUE 에서만 허용합니다
  2. 행 모양: 종류 NORMAL·DEFAULT, 산출 룰은 기본 행 불가, 기본 행 하나, row_id 중복 불가·이 DRAFT 의 행이어야 함(새 행은 음수), 비고 4000바이트
  3. 행 수·셀 JSON 길이 상한
- **예외**: `집계는 COLLECT 적중 정책의 결과 열에만 둡니다: …` · `기본 행은 하나만 둘 수 있습니다` · `산출 룰에는 기본 행을 둘 수 없습니다` · `행이 <n>개다. 한 번에 5000개까지 저장한다`
- **소스**: `policyConflicts` :266 · `checkRows` :309 · `limits` :203
</details>

### 표 저장 P-04-P-06

<details>
<summary>**P-04** 셀·식 검사</summary>

- **입력**: 변수(타입 해석 포함)·적중 정책·행
- **처리**: 저장 검사기를 적용 지점 TABLE 로 실행합니다. 셀 값 형식, 식 파싱, 상한을 확인합니다. 정규화한 행을 반환합니다
- **예외**: 오류 1건 이상 → `입력값이 올바르지 않습니다`(MDM021, 이슈 목록 포함)
- **소스**: `save` :141-146 · `common/rule/check/RuleSaveRejections.reject` :25
</details>

<details>
<summary>**P-05** 행 전체 교체·정책 저장</summary>

- **입력**: 검사를 통과한 행
- **처리**:
  1. 음수 임시 row_id 수만큼 ROW 번호를 발급합니다(`LAST_ROW_ID`)
  2. 그 버전의 행을 모두 삭제하고 정규화한 행을 다시 추가합니다
  3. 정책이 바뀌었으면 `HIT_POLICY` 를 저장합니다. COLLECT 가 아니면 결과 열 집계를 기본값으로 비웁니다
- **출력**: `rowIdMap`(임시 → 실제 row_id)·저장한 행
- **소스**: `save` :148-187 · `common/rule/RuleNativeWrites.java` `updateHitPolicy` :38 · `clearDefaultCollectAgg` :51
</details>

<details>
<summary>**P-06** 분석 이슈 응답</summary>

- **입력**: 커밋된 행
- **처리**: 트랜잭션 밖에서 저장된 표를 `RuleAnalyzer` 로 분석합니다(겹침·빈틈 등). 결과는 거절이 아니라 이슈로 응답에 포함합니다
- **출력**: `part`·`rowVersion`·`rowIdMap`·`issues`·`rows`
- **소스**: `save` :193-199
</details>

### 열 설정·케이스·값 테스트 P-07-P-09

<details>
<summary>**P-07** 열 설정 저장(part COLUMNS)</summary>

- **입력**: 열 목록(구분 COND·RESULT, 표시 방식, 변수명, 도메인·기본 타입, 마스터 코드, 허용 값, 집계, 순위, 그룹, 계산식)
- **처리**:
  1. `beginDraftWrite` 를 실행합니다. 적중 정책은 요청 값이 아니라 저장된 값으로 검사합니다
  2. 열 검사: 산출 룰은 조건 열 불가·결과는 식, 값 타입 선언, 마스터 코드와 도메인 동시 지정 불가, 허용 값 규칙, 결과 변수명 중복, 그룹 규칙, 식의 참조 변수
  3. 변수를 모두 삭제하고 다시 추가합니다(새 열은 VAR 번호 발급). 삭제한 열의 셀은 행에서 비웁니다
  4. 저장 결과를 적용 지점 COLUMNS 로 다시 검사합니다
- **예외**: 열 검사는 문구 하나로 거절합니다(`산출 룰에는 조건 열을 둘 수 없습니다: …` 등). 4단계 오류는 MDM021
- **소스**: `save` :150 · `check` :205 · `saveChecks` :627 · `apply` :641
</details>

<details>
<summary>**P-08** 테스트 케이스 저장·삭제(part CASE)</summary>

- **입력**: 케이스 ID(없으면 추가)·이름·입력 JSON·기대 JSON·설명·rowVersion, 삭제는 `deleted`
- **처리**: 다음 순서로 처리합니다
  1. 폐기 룰 거절 → 담당자 확인
  2. 이름 필수·100자, 설명 4000바이트, 입력 JSON 필수
  3. 추가는 룰당 100건을 확인한 뒤 CASE 번호를 발급합니다. 수정·삭제는 `ROW_VERSION` 조건 네이티브 쓰기로 처리합니다
- **예외**: `폐기한 룰에는 테스트 케이스를 쓸 수 없습니다`(MDM009) · MDM013 · 0행이면 MDM001
- **비고**: 버전·소유자를 확인하지 않습니다. 원천 EXTERNAL 룰에도 케이스를 둘 수 있습니다
- **소스**: `save` :62 · `insert` :113 · `delete` :127 · `RuleTestCaseWrites.java`
</details>

<details>
<summary>**P-09** 값 테스트(action execute)</summary>

- **입력**: target `VERSION`(저장된 버전) 또는 `BODY`(편집 중인 행·정책 + 저장된 변수), `inputJson`, `runCases`
- **처리**: BODY 는 표 저장과 같은 행 검사·검사기(적용 지점 TEST_BODY)를 거칩니다. 깨진 행은 제외하고 판정합니다. 운영과 같은 엔진으로 판정합니다
- **출력**: 판정 결과, `cellErrors`·`skippedRows`, 케이스 결과
- **비고**: 원장에 저장하지 않습니다. DRAFT 를 포함해 누구나 실행할 수 있습니다
- **소스**: `run` :102 · 대상 검사 :192 · 입력 상한 :220-230
</details>

## 조회 동작

| action | 메서드 | 작업 |
|---|---|---|
| `search` target RULE | `RuleEditService.searchRules` :90 | 룰 ID 앞부분 일치 20건 |
| `search` target DOMAIN | `searchDomains` :127 | 값 타입 도메인 8건 |
| `view` | `RuleViewService.view` :85 | 룰·버전 목록·선택 버전의 변수·행·케이스·분석 이슈·`editable`·활용처 |
| `validate` | `parseExpr` :122 | 식 입력 칸 파싱(서버 EvalEx). 저장하지 않습니다 |

- 화면 버튼은 `editable` 과 `canDoButton(rbac,"ruleEdit",action)` 으로 비활성화합니다(`page.tsx` :59). 열 정보 팝오버는 `columnMng` `view` 를 호출합니다(`src/frontend/m-mdm/src/column-info/api.ts:65`).

## 데이터

### 쓰는 테이블

| 테이블 | 키 | 주요 컬럼 | 규칙 |
|---|---|---|---|
| `TB_MDM_RULE_ROW` | 룰·VER·ROW_ID | `SEQ`·`ROW_KIND`·`CELLS`(CLOB JSON)·`NOTE`(4000바이트) | ROW_KIND NORMAL·DEFAULT, CELLS JSON(CHECK) |
| `TB_MDM_RULE_VAR` | 룰·VER·VAR_ID | `VAR_KIND`·`DISP_TYPE`·`VAR_NAME`·`DOMAIN_ID`·`DATA_TYPE`·`COLLECT_AGG`·`PRIO_LIST`·`RES_GRP`·`SEQ` | VAR_KIND COND·RESULT, 결과 열은 이름 필수(CHECK) |
| `TB_MDM_RULE_TEST_CASE` | 룰·CASE_ID | `CASE_NAME`·`INPUT_JSON`·`EXPECTED_JSON`·`ROW_VERSION` | 버전 무관 |
| `TB_MDM_RULE_VER` | 룰·VER | `HIT_POLICY`·`ROW_VERSION` | 정책은 표 저장에서만 저장 |

- 허용 값(V13)·마스터 코드 연결(V14)은 `TB_MDM_RULE_VAR` 에 나중에 추가한 컬럼입니다.
- 근거: `V1__baseline.sql`, `V13__rule_var_allow_list.sql`, `V14__master_code_as_enum.sql`. Flyway 위치는 `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle`.

## 장애 대응

### 저장이 안 될 때

1. 화면이 읽기 전용이면 `editable` 이 거짓입니다. 원천 MDM·DRAFT·소유자 = 나 조건을 확인하세요.
2. 열 설정 초안이 남아 있으면 표를 먼저 저장할 수 없습니다. 열 설정을 저장하거나 취소하세요.
3. 거절 응답의 이슈 목록(행·열·메시지)을 확인하세요.

### 거절 문구

| 문구 | 원인 | 조치 |
|---|---|---|
| `입력값이 올바르지 않습니다` | 셀·식 검사 오류(MDM021) | 이슈에 표시된 셀 수정 |
| `DRAFT 소유자만 할 수 있습니다` | 소유자 아님 | 룰 관리에서 선점 |
| `다른 사용자가 수정했습니다. 다시 불러오세요` | row_version 불일치 | 다시 불러오기 |
| `… 는 이 DRAFT 버전의 행이 아닙니다(새 행은 음수 임시 ID)` | 다른 버전 행 ID | 다시 불러오기 |
| `결과 열 그룹은 FIRST·UNIQUE 적중 정책에서만 …` | 정책-열 충돌 | 정책이나 열 그룹 변경 |
| `룰의 케이스가 이미 100건이다 …` | 케이스 상한 | 사용하지 않는 케이스 삭제 |

## 확인 필요

- **케이스 버튼과 역할**: 서버는 케이스 저장 때 담당자 역할을 확인합니다(`RuleTestCaseService.java:68`). 화면은 `save` 권한과 진행 중 여부만 확인합니다(`cards/TestCaseCard.tsx:370`). 그래서 역할이 없는 사용자는 버튼을 누른 뒤 MDM013 을 받습니다.
- **열 검사 오류 코드**: 열 설정 검사 거절은 MDM021 이 아니라 일반 `INVALID_VALUE` 로 발생합니다(`RuleColumnsService.java:822`). 표 저장 거절(MDM021, 이슈 목록)과 화면 처리 방식이 다른지는 확인하지 않았습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dme/ruleEdit/page.tsx` · `RulePicker.tsx` · `state/useRuleEdit.ts` | 화면 틀, 룰 선택, 쓰기·충돌 처리 |
| 화면 | `…/ruleEdit/decision-table/DecisionTableCard.tsx` · `sections/columns` | 의사결정표, 열 설정 |
| 화면 | `…/ruleEdit/cards/TestCaseCard.tsx` · `ValueTestCard.tsx` · `value-test/` | 케이스, 값 테스트 |
| 화면 | `…/ruleEdit/api.ts` | 호출(`saveTable` :52 · `saveColumnDraft` :181 · `saveTestCase` :159 · `runValueTest` :102) |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dme/ruleEdit.bpmn` | action 분기 |
| 서비스 | `…/mdm/dme/ruleEdit/service/RuleEditService.java` | 진입, part 분기 |
| 서비스 | `…/ruleEdit/service/RuleTableService.java` · `RuleColumnsService.java` · `RuleTestCaseService.java` · `RuleValueTestService.java` · `RuleViewService.java` | 표, 열, 케이스, 값 테스트, 조회 |
| 검사 | `…/mdm/common/rule/check/RuleLimits.java` · `RuleSaveRejections.java` | 상한, 거절 |
| 시험 | `src/backend/mdm/api/src/test/java/…/dme/ruleEdit/RuleTableServiceTest.java` · `RuleColumnsServiceTest.java` · `RuleEditViewTest.java` | 표·열·조회 규칙 |
