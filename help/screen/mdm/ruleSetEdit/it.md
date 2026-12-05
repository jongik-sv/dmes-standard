---
이름: 룰 세트 편집 처리 흐름·저장 규칙
설명: 세트 흐름 저장 규칙, 버전 조작, 디버그 실행, 장애 대응과 소스 위치를 설명합니다
찾는 말: [세트 흐름 저장 규칙, FLOW_JSON, CALL_SET_IDS, 세트 저장 검사, MDM024, MDM001, MDM002, MDM003, MDM004, MDM006, MDM009, MDM013, MDM021, MDM025, MDM026, 세트 폐기 거부, CALLER_BROKEN, 자동 저장, 디버그 실행, RuleSetEditService]
---

# 룰 세트 편집 IT 담당자 안내

룰 세트 편집 화면의 저장 규칙, 버전 조작, 디버그 실행, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 세트 흐름은 세트 버전 행(`TB_MDM_RULE_SET_VER`)에 버전마다 저장합니다. 세트명·설명은 부모 행(`TB_MDM_RULE_SET`)에 있습니다.
- 저장은 내가 선점한 DRAFT 에만 할 수 있습니다. RELEASED 는 저장으로 변경되지 않습니다.
- 화면도 흐름 검사를 직접 실행합니다(`set-model.ts` `flowChecks`). 서버는 화면 결과를 사용하지 않고 다시 계산합니다.

| 항목 | 내용 |
|---|---|
| 화면 | 룰 세트 편집 · `mdm:dme/ruleSetEdit` · 메뉴 업무기준(dme) |
| OASIS 서비스 | `/api/mdm/oasis/ruleSetEdit/{action}` |
| 동작 | `search` · `view` · `save` · `delete` · `restore` · `validate` · `execute` · `copy` · `lock` · `unlock` · `handover` · `confirm`(화면 버튼 키, 서버 호출 없음) |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dme/ruleSetEdit.bpmn` |
| 서비스 빈 | `ruleSetEditService` → `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dme/ruleSetEdit/service/RuleSetEditService.java` |
| 함께 사용하는 서비스 | 같은 폴더 `RuleSetVersionService`(버전 조작) · `RuleSetTestCaseService`(케이스) · `RuleSetWrites`(네이티브 UPDATE) |
| 공통 | `…/mdm/common/version/DefaultVersionStateService.java`(삭제·확정 취소·새 버전) · `…/mdm/common/rule/RuleSetAnalyzer.java`(검사) · `RuleSetRunner.java`(실행) |
| 주 테이블 | `TB_MDM_RULE_SET_VER`(저장) · `TB_MDM_RULE_SET`(저장: 세트명·설명·상태) · `TB_MDM_RULE_SET_TEST_CASE`(저장) |
| 함께 조회하는 것 | 멤버 룰 버전·입출력, 호출하는·호출되는 세트 버전 |
| 트랜잭션 | 서비스에 `@Transactional` 없음(OASIS 파라미터 바인딩이 깨짐). 저장 작업마다 `TransactionTemplate` 한 번 |
| 줄 번호 기준 | `d0f569e59` |

## 업무 목적

- 룰을 연결해 판정 흐름(순서, IF 분기, 병렬 분기, 하위 세트, 예외 받기)을 만드는 유일한 화면입니다.
- 세트 버전의 생애(새 버전, 선점·해제, DRAFT 삭제, 확정취소)와 세트 폐기·되살리기도 이 화면에서 처리합니다.
- 저장만 한 흐름은 판정에 사용되지 않습니다. [룰 세트 확정](../ruleSetConfirm/it.md) 에서 확정해야 판정에 사용됩니다.
- 세트 등록은 [룰 세트](../ruleSetMng/it.md) 화면이 담당합니다.

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 새로 등록한 세트 | 1.000 DRAFT 에 룰을 배치해 흐름 저장 | 룰 세트 확정 |
| 적용 중인 세트를 수정 | 새 버전 → 흐름 수정 → 디버그 → 저장 | 룰 세트 확정 |
| 미래 시각 확정을 취소 | 확정취소(DRAFT 로) | - |
| 세트를 더 사용하지 않음 | 폐기(행은 유지) | - |

## 핵심 규칙

### 편집 가능 조건

```text
editable = 담당자 역할 ∧ 고른 버전이 내 DRAFT(STATUS DRAFT ∧ OWNER_ID = 나) ∧ 세트 ≠ DEPRECATED   (서버 view :324)
편집 모드 = editable ∧ 동작 권한 save                                                     (화면 RuleSetEditor.tsx :167)
```

- view 가 버전을 선택하는 순서: 요청 버전 → 내 DRAFT → 현재 적용 중인 RELEASED → VER 최대(`select` :333).
- 테스트 케이스 저장은 버전과 무관합니다: 담당자 ∧ 폐기 아님 ∧ `save` 권한(`flags` :385).

### 검사 수준이 쓰임마다 다릅니다

| 용도 | REJECT 검사 | 하위 세트 4코드 `CALL_MISSING`·`CALL_CYCLE`·`CALL_DEPTH`·`CALLER_BROKEN` |
|---|---|---|
| DRAFT 저장 | 거절하지 않음. 응답 `checks` 에 포함 | 경고 사본으로 바꿔 포함 |
| 되살리기 | 거절(MDM024) | 수준과 상관없이 거절 |
| 확정(확정 화면) | 거절(MDM010) | 수준과 상관없이 거절 |

- 거부가 있어도 저장을 허용하는 것은 2026-10-06 사용자 결정입니다(`save` :460 주석).
- 주요 REJECT: `EMPTY` · `RULE_NOT_FOUND` · `RULE_DEPRECATED` · `ORDER` · `CYCLE` · `UNKNOWN_INPUT` · `FLOW_COND` · `FLOW_CATCH` · `IF_SIBLING` · `PAR_SIBLING`. 주요 WARN: `NO_RELEASED` · `DUP_RESULT` · `EMPTY_TASK` · `FLOW_PARTIAL` · `COND_UNTYPED` · `CATCH_NEVER` · `CALL_MISSING`. 수준은 `RuleSetAnalyzer.java` 가 결정합니다.
- 흐름 상한: 노드 200개(`RuleSetFlowJson.MAX_NODES`), 세트 호출 깊이 5단계(`SetShape.MAX_CALL_DEPTH`).

### 버전 규칙

- 미적용 버전(DRAFT·결재 중·적용 전 RELEASED)은 세트마다 하나만 둘 수 있습니다. 미적용 버전이 있으면 새 버전 생성·폐기를 할 수 없습니다(MDM006).
- 새 버전 = 버전 최대값에서 MAJOR(정수 +1) 또는 MINOR(+0.001). 원천은 VER 가 가장 큰 RELEASED 이고 RULE_IDS·FLOW_JSON·CALL_SET_IDS 를 복사합니다.
- 확정취소는 적용 시각 전이고, 내가 확정한 RELEASED 이며, 미적용 버전이 그 버전 하나일 때만 가능합니다(`versionRows` :361, 서버 재판정 MDM025).

## 저장 흐름

action `save`(part 없음·`SET`) → `save` :418 의 흐름입니다. `part=CASE` 이면 테스트 케이스 저장(P-05)으로 분기합니다.

```mermaid
flowchart TD
  A["저장 요청<br/>setId·ver·rowVersion·setName·description·flowJson"] --> S{"part"}
  S -->|CASE| C["P-05 테스트 케이스 저장"]
  S -->|SET| P1["P-01 입력 검사<br/>세트명·설명·흐름 형식·룰 ID"]
  P1 --> P2["P-02 담당자 역할·서버 재검사<br/>REJECT 도 저장 허용"]
  P2 --> P3["P-03 하위 세트 호출 검사<br/>4코드는 경고로"]
  P3 --> P4["P-04 부모 상태 → DRAFT 쓰기 가드<br/>→ 버전 행·부모 행 UPDATE"]
  P4 --> R["응답 rowVersion·checks<br/>화면이 view 를 다시 읽음"]
  P1 -. 거절 .-> X["BusinessException<br/>아무 행도 안 씀"]
  P4 -. 거절 .-> X
```

## 로직 상세

- 「소스」에 줄 번호만 있는 항목은 `RuleSetEditService.java` 의 줄 번호입니다.

### 세트 저장 P-01-P-02

<details open>
<summary>**P-01** 입력 검사</summary>

- **입력**: `setId` · `ver` · `rowVersion` · `setName` · `description` · `flowJson`(흐름 세트) 또는 `rules`(이전 목록 방식 저장)
- **처리**:
  1. 세트 ID·ver·rowVersion 필수, 세트명 필수·100자 이하(`validName` :866), 설명 4,000바이트 이하
  2. 흐름이면 `RuleSetFlowJson.parse` 로 형식을 검사하고, 흐름의 룰 ID 를 펼쳐 룰 ID 규칙을 검사합니다
  3. 목록이면 같은 룰의 중복을 거절합니다. 그 버전에 FLOW_JSON 이 이미 있으면 목록 저장을 거절합니다
- **출력**: 룰 ID 목록, 저장할 정규 흐름 JSON(`RuleSetFlowJson.canonical`)
- **예외**: MDM021 `흐름 형식이 올바르지 않습니다: …` · MDM021 `같은 룰을 세트에 두 번 담을 수 없습니다` · MDM024 `FLOW_READONLY`(`흐름도로 저장한 세트는 룰 목록으로 저장할 수 없다…`)
- **소스**: `save` :428-458 · `requestRuleIds` :878 · `rejectListSaveOverFlow` :1012
</details>

<details>
<summary>**P-02** 담당자 역할·서버 재검사</summary>

- **입력**: P-01 의 흐름과 룰 ID
- **처리**: 담당자 역할(MDM013)을 확인한 뒤 `RuleSetAnalyzer.checks` 를 실행합니다. 입력은 멤버 룰의 현재 입출력, IF 조건식 입출력(`condIo`), SET 노드의 겉모양(`SetCallIoReader`, 기준 시각 현재)입니다
- **출력**: 검사 목록. REJECT 가 있어도 다음 단계로 진행합니다
- **예외**: MDM013 `담당자 역할이 있어야 할 수 있습니다`
- **소스**: :445 · :453 · `common/rule/RuleSetAnalyzer.java` · `SetCallIoReader.java`
</details>

### 세트 저장 P-03-P-04

<details>
<summary>**P-03** 하위 세트 호출 검사(경고)</summary>

- **입력**: 저장할 흐름의 SET 목록, 이 세트를 호출하는 RELEASED 행
- **처리**:
  1. 호출하지도 호출되지도 않으면 이 검사를 생략합니다(`mayBeCalled`)
  2. 호출 그래프에서 이 세트 위치를 새 SET 목록으로 대체해 순환·깊이를 검사합니다
  3. 아래 조건을 모두 충족하면 부모 세트를 다시 검사합니다: 앞 검사에 4코드가 없음, 호출하는 세트가 있음, 겉모양(입출력·조기 종료)이 바뀜
- **출력**: `CALL_CYCLE`·`CALL_DEPTH`·`CALLER_BROKEN` 은 WARN 사본, 부모에 새 경고가 생기면 `CALLER_WARN` 한 건(`부르는 세트에 경고가 생겼다: P1, P2`)
- **소스**: `callWarnings` :935 · 호출 :461 · `common/rule/SetCallerRecheck.java` · `RuleSetCallGraph.java`
</details>

<details>
<summary>**P-04** DRAFT 쓰기</summary>

- **입력**: 검사 결과, 요청 사용자, 기대 row_version
- **처리**: 한 `TransactionTemplate` 안에서
  1. 부모 상태를 조회해 없거나 폐기 상태면 먼저 거부합니다
  2. `VersionWriteGuard.beginDraftWrite` 가 소유자·row_version·DRAFT·다른 미적용 버전을 확인하고 ROW_VERSION 을 증가시킵니다
  3. `RuleSetWrites.updateDraft` — RULE_IDS·FLOW_JSON·CALL_SET_IDS(흐름의 SET, 깊이 우선·중복 없음)를 `STATUS='DRAFT'` 조건으로 저장합니다
  4. `updateHeader` — 세트명·설명을 폐기되지 않은 부모 행에 저장합니다
- **출력**: 새 row_version, `checks`. 메타 캐시 무효화는 기록하지 않습니다(DRAFT 는 판정에 사용되지 않음)
- **예외**: `룰 세트를 찾을 수 없습니다` · MDM009 `폐기한 룰 세트는 고칠 수 없고 되살리기만 합니다` · MDM003 · MDM001 · MDM002 · MDM007
- **소스**: :463-481 · `RuleSetWrites.java` `updateDraft` :36 · `updateHeader` :46
</details>

### 테스트 케이스 P-05

<details>
<summary>**P-05** 테스트 케이스 저장·삭제(save part=CASE)</summary>

- **입력**: `setId` · `caseId`(없으면 새 케이스) · `rowVersion` · `caseName` · `description` · `inputJson` · `evalTs` · `expectedJson` · `caseDeleted`
- **처리**:
  1. 세트가 폐기 상태면 거부하고 담당자 역할을 확인합니다. 세트 버전·row_version 과는 무관합니다
  2. 이름 필수·100자, 설명 4,000바이트, 입력·기대 JSON 은 객체, 판정 시각은 형식만 검사하고 받은 문자열 그대로 저장합니다
  3. 새 케이스는 세트당 50건 상한을 확인한 뒤 번호를 세트 안 최대 + 1 로 채번합니다. 수정·삭제는 row_version 조건부로 처리합니다
- **출력**: `caseId`, 새 row_version(삭제는 null)
- **예외**: MDM009 `폐기한 룰 세트에는 테스트 케이스를 쓸 수 없습니다` · MDM021 `테스트 케이스 상한 — …` · 동시 INSERT 의 PK 충돌 → MDM001 `같은 세트에 케이스가 동시에 저장됐습니다…` · 수정·삭제 0행 → MDM001
- **소스**: `RuleSetTestCaseService.java` `save` :60 · `insert` :113 · `delete` :142 · `MAX_CASES_PER_SET` :38
</details>

### 폐기·되살리기 P-06-P-07

<details>
<summary>**P-06** 폐기(delete target=SET)</summary>

- **입력**: `setId`
- **처리**: 담당자 역할 → 계산 상태가 INUSE 인지 → 미적용 버전 없음(MDM006) → 이 세트를 호출하는 다른 세트에 현재 이후 유효한 RELEASED 가 없는지 → 저장 상태가 CREATED 면 INUSE 로 변경한 뒤 `STATUS='INUSE'` 조건으로 DEPRECATED. 흐름 검사는 실행하지 않습니다. 행 버전도 확인하지 않습니다
- **출력**: 부모 STATUS DEPRECATED, 메타 캐시 기록(`recorder.ruleSet`)
- **예외**: MDM009 `사용 중(INUSE)인 룰 세트만 폐기할 수 있습니다` · MDM006 · MDM024 `CALLER_BROKEN` `사용 중인 세트 … 가 이 세트를 불러 폐기할 수 없다…`
- **소스**: `deprecate` :513 · `rejectIfCalled` :538
</details>

<details>
<summary>**P-07** 되살리기(restore)</summary>

- **입력**: `setId`
- **처리**: 담당자 역할 → 저장 상태 DEPRECATED 확인 → 표시 버전의 흐름으로 검사와 호출 그래프 검사 → `blocking` 이 REJECT 와 4코드를 거부로 수집 → 없으면 `STATUS='DEPRECATED'` 조건으로 INUSE
- **출력**: 부모 STATUS INUSE, 경고 목록, 메타 캐시 기록
- **예외**: MDM009 `폐기하지 않은 룰 세트는 되살릴 수 없습니다` · MDM024 `룰 세트 저장 검사를 통과하지 못했습니다: <룰>[<변수>] <코드> <문구>; …`
- **소스**: `restore` :585 · `blocking` :965 · `RuleSetRejections.saveRejected`
</details>

### 버전 조작 P-08-P-10

<details>
<summary>**P-08** 새 버전(copy)</summary>

- **입력**: `setId` · `verKind`(비어 있으면 MAJOR)
- **처리**: 세트가 폐기 상태면 거부 → 담당자 역할 → 결재 중 버전이 있으면 거부 → 공통 `newVersion` 이 미적용 버전 가드, 원천 선택, 채번, 저장, 부모 승격을 한 트랜잭션에서 처리합니다. 버전이 하나도 없으면 빈 1.000 을 생성합니다
- **출력**: 새 DRAFT(소유자 = 만든 사람, BASE_VER = 원천), 응답 `ver`·`verKind`·`rowVersion 0`
- **예외**: MDM009 `폐기한 룰 세트는 새 버전을 만들 수 없습니다` · MDM006 · `복사할 RELEASED 버전이 없어 새 버전을 만들 수 없습니다: <ID>` · `minor 를 더 올릴 수 없습니다…`(`VersionRules`)
- **소스**: `RuleSetVersionService.java` `newVersion` :77 · `pickSource` :96 · `writeDraft` :109 · `DefaultVersionStateService.newVersion` :188
</details>

<details>
<summary>**P-09** DRAFT 삭제·확정취소(delete target=VERSION·CONFIRM)</summary>

- **입력**: `setId` · `ver` · `rowVersion`
- **처리(VERSION)**: 소유자·row_version·DRAFT 를 확인하고 삭제 훅(`RuleSetDraftDeletionHook`, 자식 테이블 없음)을 실행한 뒤 조건부 DELETE. 테스트 케이스는 세트 단위라 유지됩니다
- **처리(CONFIRM)**: 담당자 → 소유자 → row_version → RELEASED → 적용 전 확인 → DRAFT 로 되돌리고 APPLY_FROM·APPLY_TO 를 비움 → 직전 RELEASED 의 APPLY_TO 를 다시 엽니다(닫힌 값이 이 버전의 APPLY_FROM 과 같을 때만). 부모 상태는 되돌리지 않습니다
- **출력**: 메타 캐시 기록(확정취소만)
- **예외**: MDM003 · MDM001 · MDM002 · MDM025 `이미 적용된 버전은 확정 취소할 수 없습니다`
- **소스**: `RuleSetVersionService` `deleteDraft` :121 · `cancelConfirm` :131 · `DefaultVersionStateService` `deleteDraft` :132 · `cancelConfirm` :147
</details>

<details>
<summary>**P-10** 선점·해제·넘기기(lock·unlock·handover)</summary>

- **입력**: `setId` · `ver` · `rowVersion` · `newOwnerId`(넘기기)
- **처리**: 공통 `DraftOwnershipService` 의 `acquire`(담당자 ∧ 소유자 없음)·`release`(소유자만)·`handover`(소유자만, 넘겨받는 사람은 담당자)
- **출력**: 새 row_version. OWNER_ID 는 이 서비스가 직접 저장하지 않습니다
- **예외**: MDM004 `다른 사용자가 선점한 DRAFT 입니다` · MDM003 · MDM001 · MDM005 `넘겨받는 사람은 담당자 역할이 있어야 합니다`
- **화면**: [넘기기]는 `HANDOVER_AVAILABLE=false` 라 항상 비활성화되어 있습니다(「확인 필요」 참고)
- **소스**: `RuleSetVersionService` `lock` :138 · `unlock` :145 · `handover` :152
</details>

### 실행 P-11-P-12

<details>
<summary>**P-11** 디버그 실행(execute)</summary>

- **입력**: 저장 전 `flowJson` · `recordJson`(객체) · `evalTs`(비어 있으면 현재 시각) · `editsJson`(수정한 값) · `ruleVersions`(`RELEASED` 기본, `MY_DRAFT` 는 내 DRAFT 룰·세트 우선)
- **처리**: 원장에 저장하지 않고 담당자 검사도 하지 않습니다(권한 `execute` 만 확인). `RuleSetRunner.Session.trace` 가 흐름을 한 번 끝까지 실행해 기록을 만듭니다. 화면은 그 기록을 따라 단계를 이동합니다
- **출력**: 실행 기록(`RunTraceJson`), 경고(폐기 룰 → IF 조건 NULL → 룰 경고 순), 호출한 하위 세트 흐름(`calledFlows`), 사용한 DRAFT 버전
- **예외**: 흐름·판정 오류는 예외를 발생시키지 않고 기록에 포함합니다(`FLOW_INVALID`). 레코드가 객체가 아님·수정한 값 형식 오류·예약 이름 → `INVALID_VALUE`. 저장된 룰 정의 손상 → MDM026
- **소스**: `simulate` :673 · `edits` :704 · `simulateWarnings` :812 · `common/rule/RuleSetRunner.java`
</details>

<details>
<summary>**P-12** 테스트 케이스 모두 실행(execute runCases=true)</summary>

- **입력**: `setId` · 화면의 현재 `flowJson` · `caseIds`(비어 있으면 전체) · `ruleVersions`
- **처리**: 저장된 케이스를 선택하고, 50건을 넘으면 하나도 실행하지 않습니다. 케이스마다 판정 시각(없으면 현재 시각)으로 실행하고 기대값과 비교합니다. 입력이 객체가 아닌 케이스는 그 케이스만 `INVALID_INPUT_JSON` 오류입니다
- **출력**: 케이스별 `outcome`·`pass`·`mismatches`. 저장하지 않습니다
- **예외**: MDM021 `테스트 케이스 상한 — 한 번에 N건을 돌리려 한다…` · MDM026
- **소스**: `runCases` :761 · `invalidInputCase` :792 · `common/rule/RuleSetCaseJudge.java`
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 처리 내용 |
|---|---|---|---|
| `search` target `SET`(기본) | `searchSets` :236 | 세트·버전 | ID 대문자 포함 또는 세트명 포함, 세트 ID 순 20건, 계산 상태 |
| `search` target `RULE` | `searchRules` :264 | 룰·입출력 | 룰 ID·룰명 앞부분 20건과 입출력 |
| `search` target `GUIDE` | `guide` :270 | 사용 중 룰 결과 변수 | 결과 변수에서 역추적한 제안 순서(저장 안 함) |
| `search` target `CALL_IO` | `callIo` :205 | 세트 버전 | SET 노드용 하위 세트 겉모양. 현재 적용 중인 RELEASED 가 없으면 `exists=false` |
| `search` target `CALLERS` | `callers` :218 | 세트 버전 | 이 세트를 호출하는 폐기되지 않은 세트 |
| `view` | `view` :289 | 세트·버전·룰 입출력·케이스 | 버전 선택, 흐름·검사·`editable`·버전 목록·새 버전 플래그(`flags` :373)·케이스 |
| `validate` | `condIo` :621 | 룰·컬럼 사전 | `exprText` 면 식 파싱, 아니면 흐름의 IF 조건식 입출력. 담당자 검사 없음 |

- 다른 target 은 `search target 은 SET·RULE·GUIDE·CALL_IO·CALLERS 중 하나여야 합니다` 입니다.

## 데이터

### TB_MDM_RULE_SET_VER 컬럼

| 컬럼 | DB 형식 | 사용처 |
|---|---|---|
| `MARU_RULE_SET_ID` · `VER` PK | 50 CHAR · NUMBER(7,3) | 버전 번호 1.000, 1.001 … |
| `VER_KIND` · `BASE_VER` | MAJOR·MINOR · NUMBER(7,3) | 새 버전 종류, 복사 원천 |
| `STATUS` · `OWNER_ID` | CHECK DRAFT·REQUESTED·APPROVED·RELEASED·CANCELLED · 50 CHAR | 편집 가능 판정(계산) |
| `APPLY_FROM` · `APPLY_TO` | timestamp(6) | 적용 구간. DRAFT 가 아니면 둘 다 필수(CHECK) |
| `RULE_IDS` | CLOB JSON 배열 | 흐름에서 서버가 펼친 룰 ID |
| `FLOW_JSON` | CLOB JSON, NULL 이면 RULE_IDS 한 줄 흐름 | 흐름 정본 |
| `CALL_SET_IDS` | CLOB JSON, 기본 `[]` | 호출하는 세트 ID. 폐기 거부·연쇄 재검사에서 사용 |
| `ROW_VERSION` | NUMBER(19) | 동시 저장 방지. `AUD_VER` 는 감사 카운터 |

- 버전 칸은 엔티티에서 `updatable = false` 입니다. 네이티브 UPDATE(`RuleSetWrites`, 공통 `VersionRowStore`)로만 변경됩니다.
- 근거: `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle/V1__baseline.sql` :779 · `entity/MdmRuleSetVer.java`

### TB_MDM_RULE_SET_TEST_CASE 컬럼

| 컬럼 | DB 형식 | 앱 제한 |
|---|---|---|
| `MARU_RULE_SET_ID` · `CASE_ID` PK | 50 CHAR · NUMBER(10) | 번호 = 세트 안 최대 + 1(삭제한 번호 재사용) |
| `CASE_NAME` | 4000 BYTE | 필수·100자 |
| `INPUT_JSON` · `EXPECTED_JSON` | CLOB JSON | 객체. 기대값 없으면 실행만 |
| `EVAL_TS` | 19 CHAR | `yyyy-MM-dd HH:mm:ss` 글자 그대로 |
| `DESCRIPTION` | 4000 BYTE | 4,000바이트 |
| `ROW_VERSION` | NUMBER(19) | 조건부 UPDATE 로만 증가 |

- 세트명(4000 BYTE)·케이스 이름(4000 BYTE)은 앱이 100자로 제한하므로 컬럼 길이를 넘을 위험이 없습니다(`V1__baseline.sql` :740 · :759).

## 런타임

1. 화면에서 흐름을 수정하면 화면 검사(`flowChecks`)를 바로 다시 실행합니다. IF 조건식 목록이 바뀌면 400ms 뒤 `validate` 를 호출하고, 그동안 [세트 저장]을 비활성화합니다(`COND_IO_DEBOUNCE_MS`).
2. [자동 저장]이 켜져 있으면 마지막 변경 2초 뒤 별도 알림 없이 저장합니다(`AUTO_SAVE_DELAY_MS`). 기본값은 꺼짐이며 개인 설정(localStorage)에 저장합니다.
3. 저장·폐기·되살리기·버전 조작이 끝나면 view 를 다시 조회하고 다른 세트 탭에 `notifyWritten` 으로 알립니다. 그 세트를 호출하는 탭은 겉모양을 다시 조회합니다.
4. 세트 탭은 8개까지입니다(`tabs-model.ts` `MAX_SET_TABS` :9).
5. 확정·확정취소·폐기·되살리기는 `MetaRevisionRecorder.ruleSet` 로 메타 캐시 무효화를 기록합니다. DRAFT 저장·새 버전·선점은 기록하지 않습니다.

- 중단점·조사식·최근 입력(10개)·최근 식(5개)은 브라우저 localStorage 에만 저장합니다. 서버에는 저장하지 않습니다.
- 소스: `state/useRuleSetEdit.ts` · `state/useAutoSave.ts` · `RuleSetTabs.tsx` · `debugger/local-store.ts`

## 처음 값과 배포

- 메뉴·OBJECT 등록: `src/backend/mcm/api/src/main/java/com/dongkuk/dmes/mcm/init/seed/MdmMenuSeeder.java`(dme 폴더 「룰 세트 편집」).
- 허용 동작: BPMN 분기 11개 ∪ `scripts/perm/rest-supplement.json` 의 `confirm`. `confirm` 은 버전 줄 [확정] 버튼의 권한 키이고, 누르면 확정 화면만 엽니다(`SetVersionRow.tsx` :138).
- BPMN 에 action 을 추가하면 `node scripts/perm/gen-obj-perm.mjs --write` 로 허용 값을 다시 만듭니다.

## 장애 대응

### 저장이 안 될 때 볼 순서

1. 버전 줄 배지가 「편집 중(나)」인지 확인하세요. 아니면 서버 `editable` 이 거짓입니다.
2. 사용자에게 룰 담당자 역할과 `save` 동작 권한이 있는지 확인하세요.
3. 세트가 DEPRECATED 가 아닌지 확인하세요.
4. 조건식 확인 중(400ms)이 아닌지, 다른 저장·자동 저장이 진행 중이 아닌지 확인하세요.
5. 응답 문구를 아래 표에서 찾으세요.

### 거절 문구

| 문구 | 원인 | 조치 |
|---|---|---|
| `다른 창에서 바뀌었습니다. 다시 불러오세요`(MDM001) | 다른 탭·사람이 먼저 저장. 자동 저장은 꺼짐 | [다시 불러오기] 후 다시 수정 |
| `이 버전은 더 이상 내 DRAFT 가 아니다. 읽기 전용으로 다시 불러왔다` | MDM002·MDM003, 다른 곳에서 확정·삭제·넘기기 | 새 버전을 만들거나 선점 |
| MDM006 `미적용 버전이 있어 새 버전을 만들 수 없습니다` | DRAFT 나 적용 전 RELEASED 가 있음 | 그 버전을 수정하거나 삭제·확정취소 |
| MDM024 `룰 세트 저장 검사를 통과하지 못했습니다` | 되살리기·목록 저장 거부. 문구 뒤에 `<룰>[<변수>] <코드> <문구>` | 코드별로 흐름 수정 |
| MDM024 `CALLER_BROKEN` | 폐기하려는 세트를 사용 중인 다른 세트가 호출함 | 호출하는 세트를 먼저 수정하거나 폐기 |
| MDM026 `… 저장된 흐름을 읽을 수 없습니다` | FLOW_JSON·룰 정의 손상 | 원장 값 확인, 새 버전에서 다시 저장 |
| MDM021 `흐름 형식이 올바르지 않습니다` | 화면이 전송한 흐름이 코덱을 통과하지 못함 | 화면 버전·브라우저 콘솔 확인 |

## 확인 필요

소스를 확인하면서 발견한 불일치입니다. 수정하지 않고 기록만 합니다.

- **[넘기기]가 항상 비활성화**: BPMN·허용 동작에는 `handover` 가 있습니다. 화면은 `HANDOVER_AVAILABLE=false`(`src/frontend/m-mdm/src/shell/handover.ts:9`)라 넘겨받는 사람 칸·버튼이 항상 비활성화됩니다(`panels/SetVersionRow.tsx:155`). 주석에는 서버가 넘겨받는 사람의 역할을 확인할 수단이 없어 MDM005 로 거부한다고 되어 있습니다. 그 주석(`handover.ts:5-7`)에는 codeEdit·ruleEdit 두 화면만 언급되어 있습니다.
- **세트명 필수 표시만 있음**: 속성 칸 「세트명」에 필수 표시가 있습니다(`panels/SetPanel.tsx:53`). 확인한 범위에서 화면은 빈 값·100자 초과를 검사하지 않습니다(`SetPanel.tsx:56`, [세트 저장] 조건 `canvas/FlowToolbar.tsx:157`). 서버에서만 거절합니다(`RuleSetEditService.java:866`). 자동 저장이 켜져 있으면 저장 실패 문구로만 확인할 수 있습니다.
- **설명 바이트 검사**: 「설명」도 화면 검사가 없고(`SetPanel.tsx:64`) 서버에서만 4,000바이트 초과를 거절합니다(`requireDescriptionFits`, `RuleSetEditService.java:407`).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dme/ruleSetEdit/RuleSetTabs.tsx` · `tabs-model.ts` | 세트 탭 틀, 탭 상한·연동 |
| 화면 | `…/ruleSetEdit/RuleSetEditor.tsx` | 탭 하나의 편집기, 권한·모드 판정 |
| 화면 | `…/ruleSetEdit/state/useRuleSetEdit.ts` · `useAutoSave.ts` | 불러오기·저장·충돌 처리, 자동 저장 |
| 화면 | `…/ruleSetEdit/flow-edit.ts` · `flow-model.ts` · `set-model.ts` | 흐름 편집 연산, 화면 검사 |
| 화면 | `…/ruleSetEdit/panels/SetVersionRow.tsx` | 버전 버튼 |
| 화면 | `…/ruleSetEdit/debugger/useSimulation.ts` · `useTestCases.ts` | 디버그 실행, 케이스 |
| 화면 | `…/ruleSetEdit/api.ts` | 동작별 API 호출 |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dme/ruleSetEdit.bpmn` | action 분기 11개 |
| 서비스 | `…/mdm/dme/ruleSetEdit/service/*` | 편집·버전·케이스·저장·거부 문구 |
| 공통 | `…/mdm/common/rule/RuleSetAnalyzer.java` · `RuleSetCheck.java` · `RuleSetRunner.java` · `SetCallIoReader.java` | 검사, 코드, 실행, 하위 세트 겉모양 |
| 공통 | `…/mdm/common/version/DefaultVersionStateService.java` · `VersionRowStore.java` | 버전 엔진 |
| 모델 | `…/mdm/entity/MdmRuleSet.java` · `MdmRuleSetVer.java` · `MdmRuleSetTestCase.java` | 테이블 매핑 |
| 시험 | `src/backend/mdm/api/src/test/…/dme/ruleSetEdit/*` · `src/frontend/m-mdm/tests/dme/ruleSetEdit/` | 저장·버전·실행·하위 세트, 화면 |
