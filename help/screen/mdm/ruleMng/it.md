---
이름: 룰 관리 처리 흐름·버전 규칙
설명: 룰 등록, 헤더 저장, 버전 수명 주기와 선점 규칙, 거절 대응을 설명합니다
찾는 말: [룰 등록 규칙, 새 버전 규칙, 선점, 해제, 확정 취소, 룰 폐기, MDM003, MDM004, MDM006, MDM013, MDM025, auditVer, RuleVersionService, RuleHeaderService]
---

# 룰 관리 IT 담당자 안내

룰 관리 화면의 등록·헤더 저장·버전 관리 규칙과 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 룰의 헤더(이름·설명·활용처)와 버전 목록을 관리합니다. 의사결정표 내용은 룰 편집 화면(`ruleEdit`)이 담당합니다.
- 버전 상태 변경(새 버전·삭제·확정 취소·선점·해제)은 모두 공통 버전 서비스가 처리합니다. 이 화면 서비스는 `OWNER_ID`·`ROW_VERSION`·버전 `STATUS` 를 직접 저장하지 않습니다.

| 항목 | 내용 |
|---|---|
| 화면 | 룰 · `mdm:dme/ruleMng` |
| OASIS 서비스 | `/api/mdm/oasis/ruleMng/{action}` |
| 동작 | `search` · `reg` · `view` · `save`(target HEADER) · `copy`(새 버전) · `delete`(target VERSION·RULE·CONFIRM) · `lock` · `unlock` · `handover` |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dme/ruleMng.bpmn` |
| 서비스 빈 | `ruleMngService` → `dme/ruleMng/service/RuleMngService.java` |
| 하위 서비스 | `RuleHeaderService.java`(헤더·폐기) · `RuleVersionService.java`(버전) |
| 버전 공통 | `common/version/DefaultVersionStateService.java` · `DefaultDraftOwnershipService.java` · `VersionPreconditions.java` |
| 주 테이블 | `TB_MDM_RULE`(쓰기) · `TB_MDM_RULE_VER`(쓰기) |
| 관련 테이블 | `TB_MDM_RULE_VAR` · `TB_MDM_RULE_ROW`(새 버전 복사, DRAFT 삭제 때 FK CASCADE) |
| 트랜잭션 | `@Transactional` 없음. 쓰기는 `TransactionTemplate`(등록·헤더·폐기) 또는 공통 서비스 안에서 처리 |
| 줄 번호 기준 | `d0f569e59` |

- 자바 경로 앞부분은 `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/` 입니다.

## 업무 목적

- 판정·산출 룰을 MDM 원천으로 등록합니다. 외부 원천(EXTERNAL) 룰은 수신 경로로만 들어오며, 이 화면에서는 조회만 합니다.
- 룰마다 미적용 버전을 하나만 두고, 그 버전의 소유자만 수정할 수 있게 합니다. 이 방식으로 동시 편집 충돌을 방지합니다.
- 확정은 버전 확정 화면(`ruleConfirm`)이 처리합니다. 이 화면의 [확정]은 그 화면을 열기만 합니다.

### 버전 수명 주기(룰·코드 공통)

```text
새 버전(DRAFT, 만든 사람이 소유자) → 편집(소유자만) → 확정(RELEASED, APPLY_FROM 부터 적용)
                                     ↘ 삭제(소유자)        ↘ 확정 취소(APPLY_FROM 전, 소유자) → DRAFT
미적용 버전 = DRAFT·REQUESTED·APPROVED 또는 APPLY_FROM > 지금인 RELEASED. 룰마다 한 개만 둡니다.
```

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 새 룰 | [룰 등록] → v1.000 DRAFT 자동 선점 | 룰 편집 |
| 확정한 룰 수정 | [새 버전(major/minor)] | 룰 편집 |
| 다른 사람이 선점한 DRAFT | 소유자가 [해제] → 내가 [선점] | 룰 편집 |
| 미래 확정 되돌리기 | [확정취소] | 버전 확정 |

## 핵심 규칙

### 누가 무엇을 하나

| 일 | 역할 | 소유자 | 추가 조건 | 담당 |
|---|---|---|---|---|
| 등록 `reg` | 담당자 | - | 같은 ID 없음 | `RuleMngService.register` |
| 헤더 저장 | 미적용 버전 소유자가 있으면 그 소유자, 없으면 담당자 | - | auditVer 같음 | `RuleHeaderService.saveHeader` |
| 새 버전 `copy` | 담당자 | - | MDM 원천, 폐기 아님, 미적용 0개 | `RuleVersionService.newVersion` |
| DRAFT 삭제 | 확인 안 함 | 소유자 | DRAFT, row_version | `VersionStateService.deleteDraft` |
| 확정 취소 | 담당자 | 소유자 | RELEASED, APPLY_FROM > 지금 | `VersionStateService.cancelConfirm` |
| 선점 `lock` | 담당자 | 비어 있어야 함 | DRAFT | `DraftOwnershipService.acquire` |
| 해제 `unlock` | 확인 안 함 | 소유자 | DRAFT | `DraftOwnershipService.release` |
| 넘기기 `handover` | 확인 안 함 | 소유자 | 받는 사람이 담당자 | `DraftOwnershipService.handover` |
| 폐기 | 담당자 | - | 계산 상태 INUSE, 미적용 0개 | `RuleHeaderService.deprecate` |

- 담당자 = `MDM_STEWARD` 역할입니다. 판정은 `RuleStewardCheck` 한 곳에서 합니다.
- 해제는 역할을 확인하지 않습니다. 역할을 잃은 소유자도 해제할 수 있어야 DRAFT 가 묶이지 않습니다.
- 확정 취소는 그 버전의 `OWNER_ID` 로 판정합니다. 확정한 뒤에도 소유자 값은 유지됩니다.

### 버전 번호

```text
major = floor(max) + 1   (예: 1.002 → 2.000)
minor = max + 0.001      (예: 1.001 → 1.002, 소수부 999 이면 불가)
max   = 상태와 무관하게 그 룰의 모든 버전 최대값. 버전이 없으면 major 1.000 만
```

- 새 버전은 RELEASED 중 ver 가 가장 큰 버전의 변수·행을 복사합니다. 칼럼 전부를 복사하고 var_id·row_id·seq 도 그대로 둡니다. 적중 정책도 복사합니다.
- 버전은 있지만 RELEASED 가 하나도 없으면 거절합니다.

### 상태 계산

- `TB_MDM_RULE.STATUS` 저장값은 CREATED·INUSE·DEPRECATED 입니다.
- 화면 상태 = 저장값이 CREATED 이고 `APPLY_FROM <= 지금` 인 RELEASED 가 있으면 INUSE, 아니면 저장값(`RuleVersions.effectiveStatus`).
- 헤더 저장·폐기·새 버전 트랜잭션에서 계산 상태가 INUSE 이면 저장값도 INUSE 로 올립니다.

## 처리 흐름

버전 동작의 공통 흐름입니다. 동작마다 검사 순서만 다릅니다.

```mermaid
flowchart TD
  A["버전 요청<br/>ruleId·ver·rowVersion"] --> P1["P-01 룰 읽기·원천 MDM"]
  P1 --> S{"action"}
  S -->|copy| P2["P-02 새 버전<br/>미적용 가드·번호·복사"]
  S -->|delete VERSION| P3["P-03 DRAFT 삭제"]
  S -->|delete CONFIRM| P4["P-04 확정 취소<br/>직전 구간 다시 열기"]
  S -->|lock·unlock·handover| P5["P-05 소유자 바꾸기"]
  S -->|delete RULE| P7["P-07 폐기"]
  P2 --> R["화면이 view 다시 읽음"]
  P3 --> R
  P4 --> R
  P5 --> R
  P7 --> R
  P1 -. 거절 .-> X["BusinessException<br/>트랜잭션 롤백"]
```

## 로직 상세

- 줄 번호는 `d0f569e59` 기준입니다.
- 「소스」에 줄 번호만 있으면 P-01-P-05 는 `RuleVersionService.java`, P-06-P-07 은 `RuleHeaderService.java` 의 줄입니다.

### 등록 P-00

<details open>
<summary>**P-00** 룰 등록(action reg)</summary>

- **입력**: 룰 ID·룰명·종류·설명·활용처 메모
- **처리**:
  1. 룰 ID = 표준 물리명 규칙(영문 대문자로 시작, 대문자·숫자를 밑줄로 연결), 50자 이하
  2. 룰명 필수·100자 이하. 종류는 DECISION·DERIVE. 원천은 비우거나 MDM
  3. 담당자 역할 확인 → 같은 ID 존재 여부 확인
  4. 한 트랜잭션: `TB_MDM_RULE`(CREATED, MDM) + `TB_MDM_RULE_VER`(1.000 MAJOR DRAFT, 소유자 = 등록자, 적중 정책 DECISION 이면 FIRST)
- **출력**: 룰 ID·`1.000`. 화면은 바로 룰 편집을 엽니다
- **예외**: `룰 ID 는 컬럼 물리명 규칙(…)을 따라야 합니다` · `룰명은 100자 이하여야 합니다.` · `같은 룰 ID 가 이미 있습니다: <ID>` · MDM013
- **소스**: `RuleMngService.register` :135 · `common/rule/RuleIdRules.validateRuleId` :18 · 화면 `components/RuleRegisterForm.tsx` · `types.ts` `RULE_ID_PATTERN` :156
</details>

### 버전 P-01-P-03

<details>
<summary>**P-01** 룰 조회·원천 검사(모든 버전 동작 공통)</summary>

- **입력**: `maruRuleId`·`ver`(문자열 `"1.001"`)·`rowVersion`
- **처리**: 룰을 조회하고 원천이 MDM 인지 확인합니다. 버전은 소수 셋째 자리까지이고, row_version 은 필수입니다
- **예외**: `룰을 찾을 수 없습니다: <ID>` · `외부 원천(EXTERNAL) 룰은 조회만 할 수 있습니다: <ID>` · `row_version 은 필수입니다.`
- **소스**: `common/rule/RuleScreenSupport.java` `loadRule` :45 · `requireMdm` :54 · `requireVer` :79 · `requireRowVersion` :93
</details>

<details>
<summary>**P-02** 새 버전(action copy)</summary>

- **입력**: 룰 ID, `verKind`(MAJOR·MINOR, 비면 MAJOR)
- **처리**:
  1. 사전 검사: 폐기 아님 → 담당자 → 결재 중(REQUESTED·APPROVED) 버전 없음
  2. 공통 훅(한 트랜잭션): 미적용 버전 가드 → 원천(가장 큰 RELEASED) 선택 → 번호 → DRAFT 저장(BASE_VER·적중 정책) → 변수·행 복사 → 적용된 RELEASED 가 있으면 룰 INUSE 승격
- **출력**: 새 ver, row_version 0
- **예외**: `폐기한 룰은 새 버전을 만들 수 없습니다`(MDM009) · `미적용 버전이 있어 새 버전을 만들 수 없습니다`(MDM006) · `복사할 RELEASED 버전이 없어 …` · `minor 를 더 올릴 수 없습니다. major 를 올리십시오`
- **소스**: `newVersion` :87 · `pickSource` :104 · `writeDraft` :120 · `copyDefinition` :136 · `DefaultVersionStateService.newVersion` :188 · `VersionRules.nextNumber` :102
</details>

<details>
<summary>**P-03** DRAFT 삭제(action delete, target VERSION)</summary>

- **입력**: 룰 ID·ver·rowVersion
- **처리**: 소유자 → row_version → DRAFT 순으로 확인합니다. 삭제 훅을 호출한 뒤 `STATUS='DRAFT' AND ROW_VERSION=기대값` 조건으로 DELETE 합니다. 변수·행은 FK CASCADE 로 함께 삭제됩니다
- **예외**: `DRAFT 소유자만 할 수 있습니다`(MDM003) · `DRAFT 상태에서만 할 수 있습니다`(MDM002) · MDM001
- **비고**: 역할은 확인하지 않습니다. 룰 자체를 삭제하는 동작은 없습니다
- **소스**: `deleteDraft` :166 · `DefaultVersionStateService.deleteDraft` :132 · `common/rule/RuleDraftDeletionHook.java`
</details>

### 버전 P-04-P-05

<details>
<summary>**P-04** 확정 취소(action delete, target CONFIRM)</summary>

- **입력**: 룰 ID·ver(RELEASED)·rowVersion
- **처리**:
  1. 담당자 → 소유자 → row_version → 상태 RELEASED → `APPLY_FROM > 지금`
  2. `STATUS='RELEASED'` 조건 UPDATE 로 DRAFT 로 되돌립니다
  3. 직전 RELEASED 의 `APPLY_TO` 가 이 버전 `APPLY_FROM` 과 같을 때만 열린 끝(9999-12-31)으로 다시 엽니다. 다르면 MDM001
  4. 룰 저장 상태는 되돌리지 않습니다. 메타 캐시를 기록합니다
- **예외**: `이미 적용된 버전은 확정 취소할 수 없습니다`(MDM025) · `확정(RELEASED)된 미래 적용 버전만 확정 취소할 수 있습니다`(MDM002)
- **비고**: 경계값 `APPLY_FROM = 지금` 은 이미 적용된 것으로 판정합니다. 룰 대상 취소 검사 SPI 는 등록돼 있지 않습니다
- **소스**: `cancelConfirm` :178 · `DefaultVersionStateService.cancelConfirm` :147 · 버튼 판정 `RuleMngService.cancelConfirmable` :241
</details>

<details>
<summary>**P-05** 선점·해제·넘기기(action lock·unlock·handover)</summary>

- **입력**: 룰 ID·ver·rowVersion, 넘기기는 `newOwnerId`
- **처리**:
  1. 선점: 담당자 → row_version → DRAFT → 소유자가 비어 있음(자기 자신이어도 거절)
  2. 해제: 소유자 → row_version → DRAFT. 소유자를 비웁니다
  3. 넘기기: 소유자 → row_version → DRAFT → 받는 사람이 비어 있지 않고, 나와 다르고, 담당자
  4. 모두 `ROW_VERSION` 조건 UPDATE 로 소유자를 바꾸고 row_version 을 1 올립니다
- **출력**: 새 row_version
- **예외**: `다른 사용자가 선점한 DRAFT 입니다`(MDM004) · MDM003 · `넘겨받는 사람은 담당자 역할이 있어야 합니다`(MDM005) · MDM001
- **소스**: `lock` :187 · `unlock` :196 · `handover` :205 · `DefaultDraftOwnershipService.java` `acquire` :45 · `release` :60 · `handover` :71
</details>

### 헤더 P-06-P-07

<details>
<summary>**P-06** 헤더 저장(action save, target HEADER)</summary>

- **입력**: 룰명·설명·활용처 메모, `auditVer`(화면이 조회한 `TB_MDM_RULE.VER`)
- **처리**:
  1. 저장 가능한 사람: 미적용 버전에 소유자가 있으면 그 소유자만, 없으면 담당자
  2. 룰명 필수·100자 이하
  3. 트랜잭션 안에서 저장된 `VER`(없으면 0)와 `auditVer` 비교 → 엔티티로 저장 → INUSE 승격 → 메타 캐시 기록
- **예외**: MDM003 · MDM013 · `다른 사용자가 수정했습니다. 다시 불러오세요`(MDM001) · target 이 `VERSION` 이면 `적중 정책은 룰 편집 화면(ruleEdit)의 의사결정표에서 …`
- **화면**: MDM001 이면 `다른 창에서 바뀌었습니다. 다시 불러오세요` 와 [다시 불러오기]를 표시합니다
- **소스**: `saveHeader` :85 · `requireAuditVer` :120 · `requireHeaderWriter` :137 · `RuleMngService.save` :288
</details>

<details>
<summary>**P-07** 폐기(action delete, target RULE)</summary>

- **입력**: 룰 ID
- **처리**: 원천 MDM → 담당자 → 계산 상태 INUSE → 미적용 버전 없음 → 결재 중 없음 순으로 확인합니다. 트랜잭션에서 INUSE 승격 뒤 `STATUS='INUSE'` 조건 네이티브 UPDATE 로 DEPRECATED 로 바꿉니다. 1행이 바뀌면 메타 캐시를 기록합니다
- **예외**: `사용 중(INUSE)인 룰만 폐기할 수 있습니다`(MDM009) · MDM006
- **비고**: 버전·변수·행은 삭제하지 않습니다. 폐기한 룰은 새 버전을 만들 수 없습니다
- **소스**: `deprecate` :152 · `promoteIfApplied` :178 · `common/rule/RuleNativeWrites.deprecate` :31
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| `search` | `RuleMngService.search` :91 | RULE·RULE_VER | 서버 페이징(기본 20건, 최대 100). 행마다 계산 상태, 현재 적용 버전·적중 정책, 미적용 버전·상태·소유자 |
| `view` | `RuleMngService.view` :189 | RULE·RULE_VER | 헤더 + 버전 목록(ver 내림차순) + 버튼 판정 `flags`. 변수·행은 조회하지 않습니다 |

- `flags` 계산: `toFlags` :251. `headerEditable`·`canNewVersion`(MDM 원천·폐기 아님·미적용 0개)·`canNewMajor`·`canNewMinor`·`nextMajor`·`nextMinor`·`canDeprecate`.
- 화면은 `flags` 와 `canDoButton(rbac,"ruleMng",action)` 으로 버튼을 비활성화합니다(`RuleDetailPanel.tsx` :236-256). 실제 거절 여부는 서버가 다시 판정합니다.

## 데이터

### TB_MDM_RULE 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 사용처 |
|---|---|---|---|
| `MARU_RULE_ID` PK | 룰 ID | 50 | 등록 때만 저장. 표준 물리명 규칙 |
| `MARU_RULE_NAME` | 룰명 | 4000바이트 | 서버·화면 100자 제한 |
| `RULE_KIND` | 종류 | 20 | DECISION·DERIVE. 등록 뒤 변경 불가 |
| `STATUS` | 상태 | 20 | CREATED·INUSE·DEPRECATED(계산) |
| `SOURCE_KIND`·`SOURCE_SYSTEM` | 원천 | 20 · 20 | MDM 이면 시스템 NULL(CHECK) |
| `DESCRIPTION`·`USAGE_NOTE` | 설명·활용처 메모 | CLOB | 헤더 저장 |
| `VER` | - | NUMBER(19) | 감사 카운터 = 헤더 낙관적 잠금 |
| `LAST_VAR_ID`·`LAST_ROW_ID`·`LAST_CASE_ID` | - | NUMBER(10) | 변수·행·케이스 번호 발급 |

- `TB_MDM_RULE_VER` 주요 컬럼: `VER`(NUMBER(7,3))·`VER_KIND`·`STATUS`·`BASE_VER`·`OWNER_ID`(50)·`HIT_POLICY`·`APPLY_FROM`·`APPLY_TO`·`ROW_VERSION`.
- 근거: `V1__baseline.sql`(TB_MDM_RULE, TB_MDM_RULE_VER), `entity/MdmRule.java`, `entity/MdmRuleVer.java`. Flyway 위치는 `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle`.

## 런타임

- 헤더 저장·폐기·확정 취소는 메타 캐시 무효화를 기록합니다(`MetaRevisionRecorder.rule`). DRAFT 삭제·새 버전은 RELEASED 를 바꾸지 않으므로 기록하지 않습니다.
- 화면은 쓰기가 성공할 때마다 view 를 다시 조회해 row_version·auditVer 를 맞춥니다(`RuleDetailPanel.tsx` `runWrite` :280).

## 장애 대응

| 문구 | 원인 | 조치 |
|---|---|---|
| `DRAFT 소유자만 할 수 있습니다` | 소유자가 아님 | 소유자가 [해제] 후 [선점] |
| `다른 사용자가 선점한 DRAFT 입니다` | 이미 소유자 있음(본인 포함) | 소유자 확인 |
| `담당자 역할이 있어야 할 수 있습니다` | `MDM_STEWARD` 없음 | 역할 부여 |
| `미적용 버전이 있어 새 버전을 만들 수 없습니다` | 미적용 버전 있음 | 이어서 수정하거나 확정·삭제 |
| `다른 사용자가 수정했습니다. 다시 불러오세요` | row_version·auditVer 불일치 | 다시 불러오기 |
| `이미 적용된 버전은 확정 취소할 수 없습니다` | `APPLY_FROM <= 지금` | 새 버전으로 수정 |
| `사용 중(INUSE)인 룰만 폐기할 수 있습니다` | CREATED 또는 이미 폐기 | 상태 확인 |

- 「선점 가능」인데 [선점]을 누를 수 없으면 `ruleMng` 의 `lock` 권한과 담당자 역할을 모두 확인하세요.

## 확인 필요

- **넘기기 동작**: 서버·BPMN·허용 값에는 `handover` 가 있지만, 화면은 `HANDOVER_AVAILABLE = false` 로 항상 비활성화합니다(`src/frontend/m-mdm/src/shell/handover.ts:9`, `RuleDetailPanel.tsx:253`). 현재 사용하지 않는 동작입니다.
- **결재 중 검사 중복**: 새 버전 사전 검사의 결재 중 검사(`RuleVersionService.java:97`)와 공통 훅의 미적용 가드가 같은 MDM006 을 발생시킵니다. 코드 주석에 「남겨 둔다」로 결정돼 있습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dme/ruleMng/page.tsx` | 조회조건·목록·페이징 |
| 화면 | `…/ruleMng/RuleDetailPanel.tsx` | ① 헤더·② 버전, 버튼 판정, 쓰기 |
| 화면 | `…/ruleMng/components/RuleRegisterForm.tsx` · `types.ts` · `api.ts` | 등록 폼, ID 규칙, 호출 |
| 화면 공통 | `src/frontend/m-mdm/src/shell/VersionActionBar.tsx` · `handover.ts` | 버전 버튼 줄 |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dme/ruleMng.bpmn` | action 분기 |
| 서비스 | `…/mdm/dme/ruleMng/service/RuleMngService.java` · `RuleHeaderService.java` · `RuleVersionService.java` | 진입, 헤더·폐기, 버전 |
| 버전 공통 | `…/mdm/common/version/DefaultVersionStateService.java` · `DefaultDraftOwnershipService.java` · `VersionPreconditions.java` · `VersionRules.java` | 상태 전이, 소유권, 사전 조건, 번호 |
| 모델 | `…/mdm/entity/MdmRule.java` · `MdmRuleVer.java` | 테이블 매핑 |
| 시험 | `src/backend/mdm/api/src/test/java/…/dme/ruleMng/RuleMngServiceTest.java` | 등록·버전 규칙 |
