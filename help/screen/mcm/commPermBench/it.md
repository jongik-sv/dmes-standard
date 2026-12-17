---
이름: 권한 작업대 처리 흐름·적용 검사
설명: 초안 저장·적용 검사, 영향·비슷함 계산, 장애 대응을 설명합니다
찾는 말: [초안 적용 순서, 기준 지문, PERM_CONFLICT, PERM_NEED_CONFIRM, PERM_SIM_SAME, PERM_SIM_REASON, PERM_SPLIT_LOSS, PERM_BUSY, PERM_DRAFT_CORRUPT, PERM_FORBIDDEN, RoleSimilarity, PermApplyService, 만료 소속 정리, AI_PERM, PermAiRules]
---

# 권한 작업대 IT 담당자 안내

권한 작업대의 초안·적용 규칙, 영향·비슷함 계산, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법과 업무 규칙(규칙 1-16)은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 화면은 사람·역할 그룹·역할·메뉴를 한 번에 표시합니다. 변경 내용은 관리자별 초안 1건에 모읍니다.
- 초안은 「적용」 때 한 트랜잭션으로 실제 표에 저장합니다. 적용 전에는 권한이 바뀌지 않습니다.
- 보임·버튼 판정은 이 화면에서 하지 않습니다. 런타임과 같은 `PermResolver`·`PermExplainService` 에 초안 변경 목록을 반영해 계산합니다.

### 서비스·동작

| 항목 | 내용 |
|---|---|
| 화면 | 권한 작업대 · `mcm:csa/commPermBench` · 메뉴 공통관리 › 권한관리(cmc) |
| OASIS 서비스 | `/api/mcm/oasis/commPermBench/{action}` |
| 초안·적용 | `loadDraft` · `saveDraft` · `discardDraft` · `apply` |
| 영향·설명 | `impact` · `explain` · `searchMenuTree` · `searchRolePerm` |
| 비교·정리 | `searchRoleSimilar` · `searchRoleCompare` · `searchObjRoles` · `searchMergePlan` · `searchSplitPlan` |
| 조회 | `searchBench` · `searchHistory` · `searchHistoryDtl` · `searchUserTeams` |
| BPMN | `src/backend/mcm/api/src/main/resources/services/csa/commPermBench/commPermBench.bpmn` |
| 트랜잭션 | BPMN process 속성 `tx=txBiz`. 서비스에 `@Transactional` 없음 |
| 줄 번호 기준 | `f33407534` |

### 서비스 빈

| 빈 | 클래스 | 동작 |
|---|---|---|
| `commPermBenchService` | `CommPermBenchService` | 초안·적용·영향·설명·기본 조회·이력 |
| `commPermBenchSimService` | `PermSimBenchService` | `searchRoleSimilar` · `searchRoleCompare` |
| `commPermBenchCleanService` | `PermCleanBenchService` | `searchMergePlan` · `searchSplitPlan` |
| `commPermBenchObjRolesService` | `PermObjRolesService` | `searchObjRoles` |
| `commPermBenchTeamService` | `PermBenchTeamService` | `searchUserTeams` |

- `CommPermBenchService` 는 처리를 `PermDraftService`·`PermImpactService`·`PermApplyService`·`PermHistoryService` 에 위임합니다.
- 클래스 위치: `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commPermBench/`(`service/`·`similar/`·`repository/`).
- 팀 목록(`searchTeams`·`searchTeamStd`)은 팀 기본 권한 화면(`commTeamStdMng`) 서비스를 호출합니다.

## 업무 목적

- 사람에게 권한을 부여하는 설정(소속·그룹 구성·역할 퍼미션)을 한 화면에서 변경하고, 적용 전에 영향을 확인합니다.
- 동작 상한(오브젝트 허용 값)은 OBJECT 관리에서 정합니다. 이 화면은 그 상한 안에서만 퍼미션을 부여합니다.
- 역할 합치기·나누기·사용 안 함은 역할 관리(`commRoleMng`)에서 합니다. 이 화면은 비슷한 역할 보고서와 비교만 표시합니다.
- 사용자: 권한 담당자. 시스템관리자 권한과 관련된 변경은 SYSADMIN 사용자만 할 수 있습니다.

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 권한 요청 | 소속·그룹·퍼미션을 초안에 담고 적용 | - |
| 비슷한 역할 때문에 적용이 거절됨 | 비교 창으로 기존 역할 확인 | 역할 관리 |
| 분기 정리 | 정리 대상 보고서 확인 | 역할 관리 「점검」 탭 |
| 팀 이동 | 팀 소속·기간 소속을 초안에 담음 | 팀 기본 권한 |

## 핵심 규칙

### 초안

- 초안은 관리자마다 1건입니다. 키 = 로그인 사용자(`TB_MCM_SEC_PERM_DRAFT.OWNER_USER_ID`). 요청의 `meta.userId` 는 신뢰하지 않습니다.
- 저장은 전체 교체입니다. 변경 0건을 저장하면 초안 행을 삭제합니다.
- 변경 한 줄 = `TP`·`KEY1`·`KEY2`·`OP` + 값. 종류는 7개입니다.
- `ROLE_OBJ` ADD·UPD 줄은 `BTN_PERM`·`POPUP_PERM` 옆에 `AI_PERM`(AI 권한, D48)을 싣습니다. 칸이 없으면(이전 초안) 처음 값 BTN ∪ POPUP 입니다. AI 값 규칙은 [PERMISSION 관리 AI 권한](../commPermMng/it.md#ai-권한)과 같습니다.

| TP | KEY1 · KEY2 | OP | 저장 표 |
|---|---|---|---|
| `USER_GRP` | 사람 · 그룹 | ADD·DEL·UPD | `TB_MCM_SEC_USER_MAPPING` |
| `GRP_ROLE` | 그룹 · 역할 | ADD·DEL | `TB_MCM_SEC_ROLEGROUP_MAPPING` |
| `ROLE_OBJ` | 역할 · 오브젝트 | ADD·DEL·UPD | `TB_MCM_SEC_ROLE_PERM` |
| `ROLE` | 역할 · (빈 값) | ADD·UPD | `TB_MCM_SEC_ROLE` |
| `ROLEGROUP` | 그룹 · (빈 값) | ADD·UPD | `TB_MCM_SEC_ROLEGROUP` |
| `DEPT_GRP` | 팀 · 그룹 | ADD·DEL | `TB_MCM_SEC_DEPT_ROLEGROUP` |
| `USER_TEAM` | 소속 줄 · (빈 값) | UPD | `TB_MCM_SEC_USER_TEAM` |

### 기준 지문(충돌 검사)

```text
범위 키   USER_GRP → user:사람 · GRP_ROLE → group:그룹 · ROLE_OBJ·ROLE → role:역할
          ROLEGROUP → group:그룹 · DEPT_GRP → dept:팀 · USER_TEAM → 범위 없음(잠금만)
지문      SHA-256(범위의 지금 행을 정렬해 이은 글)
저장 때   처음 건드린 범위만 지금 값으로 찍고, 다음 저장부터는 그대로 둔다
적용 때   기준 지문 ≠ 지금 지문 → PERM_CONFLICT: user:u1,role:R2
```

- 행이 없는 범위도 지문이 있습니다. 「없던 행이 생김」도 충돌입니다.
- DB 글자 그대로 비교합니다. `save,find` 와 `find,save` 도 충돌로 판정합니다(알려진 오탐, 의도적으로 유지).
- 소스: `PermDraftFingerprint.java` `scopeKeys` :63 · `extend` :113 · `differing` :129

### 비슷한 역할 판정

검사 대상 = 초안의 `ROLE_OBJ` KEY1 역할. 비교 대상 = 사용 중·기간 안·SYSADMIN 아닌 역할.

```text
낱개      = 오브젝트|B|버튼 · 오브젝트|P|팝업 · 오브젝트|-| (DATA_PERM·AI_PERM 제외)
일치율    = 겹친 낱개 ÷ 합집합
BLOCK    SAME        차이 0 (일치율 100%)
WARN     NEAR        일치율 ≥ 90%
WARN     DIFF_SMALL  차이(한쪽에만 있는 낱개) ≤ 2
WARN     PLUS        기존 역할 낱개 95% 이상 포함 + 더한 화면 1-3개
OK       NONE        그 밖
```

- 판정은 초안을 반영한 그래프로 합니다. 기준값은 모두 가정값입니다(`BLOCK_PCT` 등 :42).
- 소스: `similar/RoleSimilarity.java` `checkDraft` :311 · `plusOf` :215

## 적용 흐름

action `apply` → `PermApplyService.apply` :247 → `run` :334 의 흐름입니다.

- 어느 단계에서 실패해도 txBiz 가 전체를 롤백합니다. 초안은 유지됩니다.
- `apply` 는 초안을 저장하지 않습니다. 화면이 남은 저장을 먼저 완료한 뒤 요청합니다.
- 잃는 사람 확인(P-08)은 거절될 적용을 먼저 걸러 낸 뒤에 요청합니다.

```mermaid
flowchart TD
  S["화면 「적용」"] --> F["남은 자동 저장 flush<br/>P-01 saveDraft"]
  F --> A["apply 요청<br/>memo · simReason · confirmLoss"]
  A --> P3["P-03 초안 잠금·읽기<br/>0건 · 메모 · 지문 범위"]
  P3 --> P4["P-04 SYSADMIN 잠금·범위 잠금<br/>WAIT 5"]
  P4 --> P5["P-05 변경 검사 APPLY<br/>PermChangeValidator"]
  P5 --> P6["P-06 지문 비교<br/>PERM_CONFLICT"]
  P6 --> P7["P-07 영향 다시 계산·비슷함<br/>SIM_SAME · SPLIT_LOSS · SIM_REASON"]
  P7 --> P8{"P-08 잃는 사람 있음<br/>confirmLoss=Y?"}
  P8 -->|아니오| C["PERM_NEED_CONFIRM: n<br/>화면이 확인 후 다시 보냄"]
  P8 -->|예 또는 0명| P9["P-09 쓰기<br/>종류 순서 → flush"]
  P9 --> P10["P-10 SYSADMIN 0명·본인 해제 검사"]
  P10 --> P11["P-11 이력 머리·줄 → 초안 삭제"]
  P11 --> P12["P-12 커밋 뒤 RoleChangedEvent"]
```

## 로직 상세

- 줄 번호는 `f33407534` 기준입니다.
- 「소스」 줄의 파일은 `csa/commPermBench/service/` 아래에 있습니다. 다른 위치는 경로를 함께 적었습니다.

### 초안·적용

#### 초안 저장·버리기 P-01-P-02

<details open>
<summary>**P-01** 초안 저장(saveDraft)</summary>

- **입력**: `grids.changes.rows`(변경 줄 전부). 화면은 마지막 편집 후 600ms 뒤에 자동으로 전송합니다
- **처리**:
  1. `PermChangeValidator.validate` = 구조 정리(`parse`) + 검사(SAVE 모드). 검사 내용은 P-05 와 같고, 대상 존재 여부는 오브젝트만 확인합니다
  2. 0건이면 초안 행을 삭제하고 빈 초안을 반환합니다
  3. 초안 행 잠금(`PermDraftRowLock`) 후 기준 지문 범위를 확장합니다(처음 변경한 범위만 현재 값으로 기록)
  4. `DRAFT_JSON`·`BASE_FP_JSON`·`CHANGE_CNT` 저장 → flush
- **출력**: `draft` 한 줄(`CHANGES_JSON`·`CHANGE_CNT`·`U_AT`). 화면은 저장이 끝나면 `impact` 를 호출합니다
- **예외**: 같은 관리자의 다른 탭과 동시 저장 → `PERM_DRAFT_BUSY: 초안을 동시에 저장했습니다. 다시 시도하세요`. 로그인 없음 → `PERM_NO_USER`
- **소스**: `PermDraftService.saveDraft` :81 · `validate` `PermChangeValidator.java` :97 · 화면 `useBenchDraft.ts` `SAVE_DELAY_MS` :23
</details>

<details>
<summary>**P-02** 초안 읽기·버리기</summary>

- **입력**: 없음(로그인 사용자)
- **처리**: `loadDraft` 는 내 초안을 조회합니다. 없으면 `CHANGES_JSON="[]"`·0건 한 줄을 반환합니다. `discardDraft` 는 행을 삭제합니다. 행이 없어도 성공입니다
- **출력**: `draft` 한 줄 · 없음
- **예외**: `DRAFT_JSON` 을 읽지 못함 → `PERM_DRAFT_CORRUPT: 초안(DRAFT_JSON)을 읽을 수 없습니다`. 화면은 편집을 허용하지 않고 「초안 버리기」를 안내합니다
- **소스**: `PermDraftService.loadDraft` :73 · `discardDraft` :103 · `parseChanges` :132
</details>

#### 초안 잠금·범위 잠금 P-03-P-04

<details>
<summary>**P-03** 초안 잠금·읽기·메모</summary>

- **입력**: `memo`·`simReason`·`confirmLoss`. 화면은 남은 자동 저장을 먼저 완료합니다(`flush`)
- **처리**: 초안 행을 `FOR UPDATE WAIT 5` 로 잠그고 조회합니다. 메모 길이를 확인합니다. 변경의 범위 키가 모두 기준 지문에 있는지 확인합니다
- **출력**: 변경 목록 · 기준 지문
- **예외**: 0건 → `VALIDATION_ERROR: 적용할 초안이 없습니다.` · 메모 1000자 초과 → `VALIDATION_ERROR: 메모는 1,000자 이하로 입력하세요.` · 지문에 없는 범위 → `PERM_DRAFT_CORRUPT: 기준 지문에 없는 범위가 있습니다 (…). 초안을 다시 저장하세요`
- **소스**: `PermApplyService.apply` :247-275 · `checkMemo` :327 · 화면 `useBenchDraft.ts` `apply` :342
</details>

<details>
<summary>**P-04** SYSADMIN 잠금·범위 잠금</summary>

- **입력**: 변경 목록 · 기준 지문
- **처리**:
  1. SYSADMIN 보유자를 줄일 수 있는 변경이나 SYSADMIN 역할 행을 잠그는 변경이면 SYSADMIN 잠금을 먼저 획득합니다(교착 방지 순서)
  2. 잠금 키 = 지문 범위 ∪ 잠금 전용 키(`group:KEY2`·`role:KEY2`·`object:KEY2`, 팀 소속 줄의 `user:`)
  3. 키 하나의 정렬 집합으로 `SELECT … FOR UPDATE WAIT 5`(500개씩)
- **출력**: 잠근 상태. 이후 검사에서 조회하는 행을 다른 적용이 변경할 수 없습니다
- **예외**: 5초 초과·교착(ORA-30006·ORA-00060·ORA-00054) → `PERM_BUSY`
- **소스**: `run` :342-350 · `lockOnlyKeys` :602 · `repository/PermApplyRepository.java` `LOCK_WAIT_SEC` :77
</details>

#### 변경 검사·지문 비교 P-05-P-06

<details>
<summary>**P-05** 변경 검사(APPLY 모드)</summary>

- **입력**: 잠근 뒤의 변경 목록
- **처리**(순서대로, 첫 오류에서 중단):
  1. 같은 `TP|KEY1|KEY2` 두 번 → `PERM_BAD_VALUE`
  2. 대상 없음 → `NOT_FOUND: 변경 대상이 없습니다: {키}`. 같은 요청의 ROLE·ROLEGROUP ADD 는 존재하는 것으로 판정합니다
  3. SYSADMIN·민감한 역할(SYSADMIN 전용 오브젝트 퍼미션을 가진 역할)과 관련된 변경 → `PERM_FORBIDDEN`
  4. 팀 표준 민감 그룹 → `PERM_TEAM_STD_SENSITIVE` · 새 ID 중복 → `PERM_DUP_ID`
  5. 역할·그룹 값(ID 30자, 이름 1-100자, 목적 10-300자) → `PERM_BAD_VALUE: role:R roleDesc`
  6. 소속 기간(종료일은 오늘부터 3개월 뒤까지, 종료일이 있거나 UPD 면 사유 필수) → `PERM_PERIOD`
  7. 빈 BTN → `PERM_EMPTY_BTN` · 허용 값 밖 → `PERM_NOT_IN_OBJ: R/OBJ/코드`
  8. BTN·POPUP 1000자 초과 → `PERM_BAD_VALUE`
  9. `AI_PERM`: 그 줄 BTN ∪ POPUP 밖 값은 오류 없이 제외합니다(`parse` 단계). 1000자 초과 → `PERM_BAD_VALUE: AI 값은 1,000자 이하여야 합니다`
- **소스**: `PermChangeValidator.check` :235 · `checkSysadmin` :681 · `checkMasterValues` :472 · `checkPeriods` :553 · `checkRoleObjValues` :794 · `aiAttrs` :214 · `PermApplyService.checkLengths` :883 · `PermAiRules.java`
</details>

<details>
<summary>**P-06** 기준 지문 비교</summary>

- **입력**: 기준 지문 키
- **처리**: 같은 키로 현재 지문을 다시 계산하고, 값이 다른 키만 모읍니다
- **출력**: 없음(통과)
- **예외**: `PERM_CONFLICT: user:u1,role:R2`. 화면은 범위를 이름으로 바꿔 표시하고 「현재 값 다시 읽기」를 안내합니다
- **비고**: 초안 없이 바로 적용하는 경로(`applyChanges`, 팀 기본 권한·역할 관리)는 지문이 없어 이 단계를 건너뜁니다
- **소스**: `run` :356-361 · 화면 `api.ts` `scopesOfDetail` :76
</details>

#### 비슷함·잃는 사람 판정 P-07-P-08

<details>
<summary>**P-07** 영향 다시 계산·비슷함·없앤 역할</summary>

- **입력**: 전체 그래프(`loadAll`) · 변경 목록
- **처리**:
  1. 영향 다시 계산(건수만, 줄은 생성하지 않음 `limit 0`)
  2. 비슷함 BLOCK 이 있으면 거절
  3. 합치기·나누기로 없앤 역할(`retireTp` 가 있는 ROLE UPD) 검사
  4. WARN·예외(권한이 기존 그룹과 같은 새 그룹)가 있으면 사유를 요구하고 메모 앞에 추가합니다
- **출력**: 메모 = `[유사] R≈S 92.0% · [예외] G=H · 사유: …` + 원래 메모
- **예외**: `PERM_SIM_SAME: R1=S1` · `PERM_SPLIT_LOSS: role:R`(confirmLoss 로도 통과 불가) · `PERM_BAD_VALUE: role:R group|into|dataPerm` · 사유 5자 미만 → `PERM_SIM_REASON: R1,…` · 합친 메모 1000자 초과 → `VALIDATION_ERROR`
- **소스**: `run` :363-375 · `rejectSame` :461 · `rejectRetire` :477 · `simMemo` :500 · `exceptions` :452
</details>

<details>
<summary>**P-08** 잃는 사람 확인</summary>

- **입력**: P-07 의 잃는 사람 수 · `confirmLoss`
- **처리**: 잃는 사람이 1명 이상이고 `confirmLoss ≠ Y` 이면 중단합니다
- **출력**: 없음(통과)
- **예외**: `PERM_NEED_CONFIRM: {잃는 사람 수}`. 화면은 「잃는 사람이 있어도 적용」 버튼을 표시하고 `confirmLoss=Y` 로 다시 요청합니다
- **소스**: `run` :376-378 · 화면 `DraftModals.tsx` `ApplyModal` :28
</details>

#### 저장·보유자 검사 P-09-P-10

<details>
<summary>**P-09** 쓰기</summary>

- **입력**: 변경 목록
- **처리**: 종류 순서 ROLEGROUP → ROLE → DEPT_GRP → USER_TEAM → USER_GRP → GRP_ROLE → ROLE_OBJ 순서로 저장합니다. 같은 종류는 초안 순서를 따릅니다. 새 그룹·역할은 추가 직후 flush 합니다
- **저장 규칙**:
  - 실제 변화가 없는 변경(이미 있는 ADD, 없는 DEL, 같은 값)은 이력 줄도 없습니다
  - ROLE_OBJ ADD·UPD 는 upsert 입니다. DATA_PERM 은 유지하고, 이력 OP 에는 실제 수행한 작업을 기록합니다
  - ROLE_OBJ 의 `AI_PERM` = 변경의 AI 값(없으면 BTN ∪ POPUP), 그 줄 밖 값 제외, 빈 목록은 NULL 입니다. AI 만 바뀌어도 UPD 입니다
  - USER_GRP ADD 인데 행이 있으면 기간이 다를 때만 덮어씁니다(이력 UPD)
  - 이전 `TB_MCM_SEC_PERM`·`TB_MCM_SEC_ROLE_MAPPING` 은 mcmapuser V52 에서 삭제했습니다
- **예외**: 제약 위반(잠금을 사용하지 않는 이전 화면과 충돌, 같은 새 ID) → `PERM_CONFLICT: {범위}` · 없는 UPD 대상 → `NOT_FOUND`
- **소스**: `write` :647 · `writeRoleObj` :799 · `writeUserGroup` :712 · `conflictOnWrite` :638 · `PermAiRules.resolve`
</details>

<details>
<summary>**P-10** SYSADMIN 보유자 검사</summary>

- **입력**: P-04 에서 준비한 SYSADMIN 검사(있을 때만)
- **처리**: 저장 후 활성 SYSADMIN 보유자 수와 본인 보유 여부를 확인합니다. SYSADMIN 그룹 소속에 종료일을 지정한 경우 그 다음 날 기준으로도 확인합니다
- **예외**: `PERM_LAST_SYSADMIN` `적용하면 사용 중인 시스템관리자가 0명이 됩니다. 초안은 그대로 남습니다` · `PERM_SELF_LOCKOUT` `본인 계정의 시스템관리자 권한은 뺄 수 없습니다. 초안은 그대로 남습니다`
- **소스**: `run` :391-396 · `csa/commPerm/SysadminGuard.java`
</details>

#### 이력·이벤트 P-11-P-12

<details>
<summary>**P-11** 이력·초안 삭제</summary>

- **입력**: 실제로 저장한 변경(`Applied`)
- **처리**: 머리 1줄 + 저장한 변경마다 줄 1개를 기록합니다. 저장한 줄이 0건이어도 머리는 기록하고 초안을 삭제합니다
- **출력**: `APPLY_ID` = `PA` + KST `yyyyMMddHHmmssSSS` + 일련 3자리. 값 형식 예 `BTN=find,save|POPUP=|AI=find`(D48 전 이력에는 `|AI=` 가 없음), `NM=…|DESC=…|USE=Y`. 2000자를 넘으면 1999자 + `…`
- **예외**: 머리 PK 중복(여러 노드가 같은 밀리초·같은 일련) → `PERM_BUSY: 다른 적용과 겹쳤습니다. 다시 시도해 주세요`
- **소스**: `run` :398-438 · `nextApplyId` :971 · `permVal` :862
</details>

<details>
<summary>**P-12** 커밋 뒤 이벤트</summary>

- **입력**: 저장한 변경 · 적용 전·후 그래프
- **처리**: 저장한 줄이 있으면 커밋 후(`afterCommit`) `RoleChangedEvent(roleIds)` 1건을 발행합니다. 롤백이면 발행하지 않습니다. 팀 변경만 있고 관련 역할이 없으면 발행하지 않습니다
- **출력**: `UserPermCache` 전체 무효화, BFF 역할 캐시 무효화(`RoleChangedEventListener`)
- **응답**: `result` 한 줄(`APPLY_ID`·`CHANGE_CNT`). 화면은 초안을 비우고 `초안 N건을 적용했습니다.` 를 표시합니다
- **소스**: `run` :440-448 · `roleIdsOf` :906 · `publishAfterCommit` :942
</details>

### 영향·설명

<details>
<summary>**P-13** 영향(impact)</summary>

- **입력**: 저장된 내 초안
- **처리**: 전체 그래프를 한 번 조회하고, 후보 사용자(적용 전 ∪ 적용 후에 영향받는 사람)만 남겨 전·후를 비교합니다. 버튼 증감은 `ImpactCalculator.diff`, 화면 보임 변화는 `PermResolver.visibleObjects` 로 계산합니다
- **출력**: `summary`(얻는 사람·잃는 사람·바뀌는 화면 수) · `impacts`(앞 500줄) · `similar` · `newAddon`(추가한 화면만 포함한 역할 제안) · `groupSame` · `roleWarn`(이름 금지어 `NAME_WORD`) · `retire`
- **비고**: 같은 유효 역할 집합인 사람은 대표 한 명만 계산합니다. 건수는 전체 기준입니다
- **소스**: `PermImpactService.impact` :80 · `bundle` :111 · `PermImpactCalculator.compute` :79 · `affectedUsers` :177
</details>

<details>
<summary>**P-14** 설명·메뉴 트리 미리보기(explain · searchMenuTree)</summary>

- **입력**: `userId` 또는 `roleId`, `objectId`, `source`(CUR·DRAFT), 눈 아이콘 값(`offGroupIds`·`offRoleIds`·`onGroupIds`·`onRoleIds`), `menuTp`
- **처리**:
  1. source=DRAFT 면 저장된 초안 변경을 반영합니다
  2. 눈 아이콘 값은 계산용 변경으로 초안 뒤에 반영합니다(끈 = useTp N, 켠 역할 = 가상 그룹 `(시뮬레이션)`). 초안·DB 는 변경하지 않습니다
  3. 사용 안 함 사용자면 계산하지 않고 모두 잠김·`NO_ROLE` 입니다
- **출력**: `explain` = `buttons`(ALLOWED·GRANTED·REASON) · `paths`(그룹 → 역할). `searchMenuTree` = `menus`(VISIBLE·REASON)
- **예외**: 없는 사람·역할·오브젝트 → `PERM_BAD_VALUE` · userId·roleId 둘 다 → `PERM_BAD_VALUE` · 둘 다 없음 → `PERM_REQUIRED` · source 값 → `PERM_BAD_SOURCE`
- **소스**: `CommPermBenchService.explain` :365 · `searchMenuTree` :228 · `withSim` :300 · `security/perm/PermExplainService.java` :78
</details>

### 비교·병합·분할

- 이 묶음은 모두 조회 전용입니다. 그래프 = 현재 DB 값(초안 없음). SYSADMIN 은 어느 목록에도 없습니다.
- 합치기·나누기 실행은 역할 관리 `applyRoleClean` 이 `PermApplyService.applyChanges` :291 로 처리합니다. P-04-P-12 와 같은 `run` 을 사용하고 지문 비교만 건너뜁니다.

#### 비슷한 역할 보고서·비교 P-15

<details>
<summary>**P-15** 비슷한 역할 보고서·비교</summary>

- **입력**: `searchRoleSimilar` 는 없음. `searchRoleCompare` 는 `roleA`, 선택 `roleB`(비어 있으면 가장 비슷한 역할)
- **처리**: 낱개 역색인으로 후보 쌍만 계산합니다(전체 쌍 계산 없음)
- **출력(보고서)**: `roles`(칩) · `pairs`(일치율 90% 이상) · `contains`(포함률 90% 이상, 조회 ⊂ 편집 쌍 제외) · `plus` · `noUser`(부여받은 사람 0, 생성 30일 미만 제외) · `multiFolder`(최하위 폴더 2곳 이상) · `groupPlus`
- **출력(비교)**: `summary`(일치율·포함률·사람 수·그룹 수) · `rows`(낱개마다 SIDE = BOTH·A·B)
- **예외**: SYSADMIN → `PERM_BAD_VALUE: 시스템관리자 역할은 비교하지 않습니다` · 없는 역할 → `PERM_BAD_VALUE`
- **소스**: `PermSimBenchService.searchRoleSimilar` :96 · `searchRoleCompare` :289 · `NO_USER_MIN_AGE_DAYS` :51
</details>

#### 합치기·나누기 계획 P-16

<details>
<summary>**P-16** 합치기·나누기 계획</summary>

- **입력**: 합치기 `keepRoleId`·`retireRoleId`. 나누기 `roleId`·`splitTp`(FOLDER·SCREEN·READEDIT·PLUS)·`screenParts`(`OBJ:0|1|2,…`)
- **처리**: `RoleCleanPlan` 이 계산합니다. 대상은 사용 중인 역할이어야 합니다. AI 권한은 합치기 = A ∪ B(`onlyRetire` 에 B 의 `AI_PERM`), 나누기 = 조각의 BTN ∪ POPUP 안 값만 유지합니다
- **출력(합치기)**: `summary` · `groups`(없앨 역할을 가진 그룹) · `onlyRetire`(없앨 역할에만 있는 화면, 추가·제외 시 얻는·잃는 사람 수)
- **출력(나누기)**: `summary`(`BLOCK_CD` = SPLIT_TOO_MANY·ONE_PART·DATA_PERM·LOSS) · `parts` · `partPerms` · `screens` · `groups`. 거절 사유는 오류가 아니라 summary 로 반환합니다
- **예외**: SYSADMIN·민감한 역할 → `PERM_FORBIDDEN: role:R` · keep = retire, 사용 안 함 → `PERM_BAD_VALUE: role:R` · 값 형식 → `PERM_BAD_VALUE: role:R splitTp|screenParts`
- **소스**: `PermCleanBenchService.searchMergePlan` :93 · `searchSplitPlan` :140 · `similar/RoleCleanPlan.java` `merge` :82 · `split` :157 · `checkRetire` :287
</details>

#### 이 화면을 가진 역할 P-17

<details>
<summary>**P-17** 이 화면을 가진 역할(searchObjRoles)</summary>

- **입력**: `objectId`
- **처리**: 해당 오브젝트의 역할 퍼미션 줄(`CommObjMngQuery.rolePermsOfObject`)을 조회합니다. SYSADMIN 은 퍼미션 행 없이 허용 값 전부를 가지므로 맨 위에 별도 한 줄로 표시합니다
- **출력**: `roles`(ROLE_ID·ROLE_NM·ROLE_USE_TP·BTN_PERM·POPUP_PERM·SYSADMIN_YN)
- **예외**: 빈 값 → `PERM_BAD_VALUE: objectId 가 비었습니다` · 없는 오브젝트 → `PERM_BAD_VALUE: 없는 오브젝트입니다: …`
- **소스**: `PermObjRolesService.searchObjRoles` :52
</details>

### 조회

| action | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| `searchBench` | `CommPermBenchService.searchBench` :178 | SEC_USER·USER_MAPPING·ROLEGROUP·ROLE·ROLEGROUP_MAPPING | 사람(앞 200명, USER_ID 순)·그룹·역할·연결, 로그인 사용자 `ME_SYSADMIN`. 현재 DB 값만 반환, 초안은 화면이 겹쳐 표시 |
| `searchMenuTree` | `searchMenuTree` :228 | 메뉴 캐시 + 그래프 | 사람·역할 기준 보임(P-14) |
| `searchRolePerm` | `searchRolePerm` :440 | 그래프 + 메뉴 캐시 | 역할(쉼표로 여럿) × 오브젝트 퍼미션. `menuFolderId` 가 있으면 폴더 아래 화면 전부(퍼미션 없는 줄 포함) |
| `searchHistory` | `PermHistoryService.searchHistory` :76 | SEC_PERM_HIS | 기본 최근 30일, 최대 366일, 앞 500건 |
| `searchHistoryDtl` | `searchHistoryDtl` :105 | SEC_PERM_HIS_DTL | 적용 1건의 줄(전·후 값) |
| `searchUserTeams` | `PermBenchTeamService.searchUserTeams` :50 | SEC_USER_TEAM·MDM `DEPT`·SEC_DEPT_ROLEGROUP·SEC_USER | 사람의 팀 소속·팀 표준 그룹·인사 상태(`HR_ST`). 1000명까지 |

- 사람 SQL 은 `repository/CommPermBenchQueryRepository.java` `searchUsers` :141 에 있습니다. 찾기 글은 대문자 LIKE(이스케이프 `\`)입니다.
- 사람이 200명이면 화면에 `앞 200명만 보입니다. 찾기로 좁히세요` 가 표시됩니다(`model.ts` :248).

### 화면 표시 이름

코드 값은 그대로 저장하고 화면 글자만 공통 이름을 사용합니다. 역할 관리·퍼미션 관리·메뉴 관리와 같은 표입니다(`_common/code-labels.ts`).

- 버튼 이름: `btnLabel`(`model.ts` :54) = `BTN_PERM_LABEL`. 예 `export` = 엑셀, `import` = 가져오기, `print` = 출력. 표에 없는 코드는 코드 그대로입니다.
- 메뉴 칸 「메뉴 셋」: 「웹 (WEB)」·「모바일 (MOBIL)」·「전체」(`MenuCol.tsx` :44). 값은 WEB·MOBIL·ALL 이고 ALL 은 빈 `menuTp` 로 보냅니다. 메뉴 줄의 셋 표시는 코드 그대로이고, 마우스를 올리면 이름을 표시합니다(:178).
- 이력 값: `historyValText`(`draft.ts`)가 ROLE·ROLEGROUP 의 `NM=…|DESC=…|USE=N` 을 「이름 … · 목적 … · 미사용」으로 표시합니다. 그룹은 「목적」 대신 「설명」입니다. `USE` 는 칸 이름 없이 `사용`·`미사용`(`USE_YN_FALLBACK`)만 표시합니다. `START`·`END` 는 「시작일」·「종료일」입니다.
- 다른 화면의 저장: 권한을 변경하는 저장은 모두 같은 이력 표에 기록되어 [이력]의 「권한 이력」 창에 함께 표시됩니다. 작업대 적용 엔진(`PermApplyService`)을 거치지 않는 저장은 `csa/commPerm/PermHistoryWriter.java` 로 기록합니다. 사람 수는 계산하지 않고 `-1` 로 저장하며 화면에는 `-` 로 표시합니다(`historyUserCnt`).
  - 메모 앞말: `[역할 관리]`·`[역할 그룹 관리]`·`[퍼미션 관리]`·`[사용자 관리]`(역할 그룹 저장·복사·퇴직·계정 재생성)·`[사용자 권한 일괄 등록]`·`[팀 소속]`(부서 변경·인사 발령)
  - `[팀 소속]`은 변경된 팀 중 팀 표준이 있는 팀이 있을 때만 기록합니다(`UserTeamSync.writeHistory`). 로그인 사용자가 없는 예약 작업이면 적용자는 `SYSTEM` 입니다
  - 새 프로그램이 권한 표를 변경하면 `PermApplyService.applyChanges` 또는 `PermHistoryWriter.write` 로 이력을 기록해야 합니다

## 데이터

### 작업대 전용 표

| 표 | 컬럼(길이) | 사용처 |
|---|---|---|
| `TB_MCM_SEC_PERM_DRAFT` | `OWNER_USER_ID`(100, PK) · `DRAFT_JSON`(clob) · `BASE_FP_JSON`(clob) · `CHANGE_CNT` | P-01·P-03. 적용·버리기 때 삭제 |
| `TB_MCM_SEC_PERM_HIS` | `APPLY_ID`(40, PK) · `APPLY_USER_ID`(100) · `APPLY_AT` · `CHANGE_CNT` · `GAIN_USER_CNT` · `LOSE_USER_CNT` · `APPLY_MEMO`(1000) | P-11, 이력 조회 |
| `TB_MCM_SEC_PERM_HIS_DTL` | `APPLY_ID`·`SEQ_NO` · `TARGET_TP`(10, 7종 검사 제약) · `KEY1`·`KEY2`(100) · `OP_TP`(3) · `BEFORE_VAL`·`AFTER_VAL`(2000) | P-11 |

- 이력 두 표(권한 이력·권한 이력 상세)는 작업대 전용이 아닙니다. 권한을 변경하는 다른 화면과 인사 연동도 기록합니다.
- `USER_TEAM` 줄의 키: 작업대 「바로 끝내기」는 `KEY1` = `USER_TEAM_ID`, `KEY2` 빈 값입니다. 사용자 관리·인사 연동은 `KEY1` = 사용자, `KEY2` = 부서입니다.

- 길이 근거: `V20__perm_model.sql`(세 표 생성), `V34__perm_team_std.sql`(TARGET_TP 7종).

### 쓰는 권한 표

- `TB_MCM_SEC_USER_MAPPING`: 사람 ↔ 그룹 소속. 시작·종료일·사유(기간 소속, 최장 3개월)
- `TB_MCM_SEC_ROLEGROUP_MAPPING`: 그룹 ↔ 역할
- `TB_MCM_SEC_ROLE_PERM`: 역할 × 오브젝트 퍼미션(BTN·POPUP·AI·DATA). `AI_PERM` 은 `V45__role_perm_ai_perm.sql` 에서 추가
- `TB_MCM_SEC_ROLE` · `TB_MCM_SEC_ROLEGROUP`: 역할·그룹 정보. 이름 100자, 설명 300자, ID 30자(검사 기준)
- `TB_MCM_SEC_DEPT_ROLEGROUP` · `TB_MCM_SEC_USER_TEAM`: 팀 표준 그룹, 사람의 팀 소속(사유 300자)

### 읽기만 하는 표

- `TB_MCM_SEC_OBJ`: 허용 값(`PERM_NOT_IN_OBJ` 판정), 이름·사용 여부
- `TB_MCM_SEC_MENU` · `TB_MCM_SEC_MENU_FLD`: 메뉴 트리·폴더 경로
- `TB_MCM_SEC_USER`: 사람 상태·인사 상태(`HR_ST`)
- MDM 마스터코드 `DEPT`: 팀 이름(없으면 코드). 옛 `TB_MCM_DEPT_INFO` 대체
- `TB_MCM_SEC_TEAM_LOCK`: 팀 표준(`DEPT_GRP`) 적용 때 잠그는 팀 행. 없으면 적용이 추가합니다

## 런타임

1. 화면은 편집 내용을 모아 600ms 뒤 `saveDraft` 를 요청합니다. 저장은 한 번에 하나씩 순차로 실행합니다.
2. 저장이 끝나면 `impact` 를 호출합니다. `apply` 는 남은 저장을 먼저 완료한 뒤 호출합니다.
3. `apply` 는 초안 행 → (SYSADMIN) → 범위 행 순서로 `FOR UPDATE WAIT 5` 잠금을 겁니다.
4. 커밋 후 `RoleChangedEvent` 가 `UserPermCache` 를 비웁니다. 그 이후 요청부터 새 권한이 적용됩니다.

- `PermBenchMenuCache`(메뉴·오브젝트 이름·사용 여부)는 5분 동안 유지합니다. `MenuChangedEvent` 를 받으면 비웁니다.
- 캐시는 인스턴스별로 따로 관리합니다. 다른 인스턴스는 캐시 수명이 지나야 갱신됩니다.
- 예약 작업 `mcm.permMembershipPurge`(「만료 소속 정리」, 기본 cron `35 0 * * *`): 종료일 + 7일이 지난 소속 줄을 삭제하고 이력(`APPLY_ID` `PJ…`)을 기록합니다.

### 알려진 한계

- 이전 화면의 저장은 범위 행을 잠그지 않습니다. 지문 비교 후 커밋 전에 같은 행을 저장하면 나중 저장이 반영됩니다. 같은 키를 동시에 추가할 때만 `PERM_CONFLICT` 로 검출됩니다.
- 범위가 겹치지 않는 두 적용은 순서를 보장하지 않습니다. 효과가 겹치면 이력의 얻는·잃는 사람 수가 두 적용이 모두 끝난 상태와 다를 수 있습니다.
- 여러 노드가 같은 밀리초에 같은 일련번호를 선택하면 `PERM_BUSY` 가 발생합니다. 다시 적용하면 됩니다.
- 소스: `PermApplyService.java` 머리 주석 :106-112 · `PermMembershipPurger.java`

## 처음 값과 배포

- 화면 OBJECT 와 허용 값의 초기값은 `ObjPermCatalog.java`(생성 파일)와 기동 시더에서 등록합니다.
- BPMN 에 action 을 추가하면 `node scripts/perm/gen-obj-perm.mjs --write` 로 다시 생성합니다. 기존 DB 는 Flyway 로 허용 값을 추가합니다.

위치: `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser`

| 파일 | 내용 |
|---|---|
| `V20__perm_model.sql` | 퍼미션 표, 초안·이력 표 |
| `V30__perm_bench_dedup_actions.sql` | 역할 중복 방지 action 3개 허용 값 |
| `V31__perm_role_kind_user_period.sql` | 역할 종류·예외 사유, 소속 기간·사유, 이력 대상 확장 |
| `V32__perm_bench_clean_actions.sql` | 합치기·나누기 계획 action 2개 허용 값 |
| `V34__perm_team_std.sql` | 팀 소속·팀 표준, 이력 대상 7종 |
| `V38__perm_menu_folder.sql` | 메뉴를 권한관리(cmc) 폴더로 이동 |
| `V45__role_perm_ai_perm.sql` | 역할 퍼미션 `AI_PERM` 추가, 기존 행은 BTN + POPUP 으로 채움 |
| `V51__perm_history_name.sql` | 이력 두 표의 이름을 「권한 이력」·「권한 이력 상세」로 변경(주석만) |

## 장애 대응

### 적용이 안 될 때 볼 순서

1. 화면 메시지의 코드(`PERM_…`)를 아래 표에서 확인합니다.
2. 초안 줄의 「마지막 저장」 시각으로 초안 저장 여부를 확인합니다. 저장에 실패했으면 적용하지 않습니다.
3. `TB_MCM_SEC_PERM_DRAFT` 에서 해당 관리자의 `DRAFT_JSON` 을 조회합니다.
4. 적용됐다면 `TB_MCM_SEC_PERM_HIS`·`_DTL` 에서 실제로 저장한 줄을 조회합니다. 실제 변화가 없는 변경은 줄이 없습니다.
5. 적용 후에도 권한이 그대로면 캐시(다른 인스턴스)와 오브젝트 허용 값을 확인합니다. OBJECT 관리 도움말의 403 순서를 따릅니다.

### 적용·저장 거절 코드 1

| 코드 | 원인 | 조치 |
|---|---|---|
| `PERM_CONFLICT` | 초안 저장 후 다른 관리자·이전 화면이 같은 범위를 변경 | 현재 값 다시 읽기 → 초안 확인 → 다시 저장·적용 |
| `PERM_NEED_CONFIRM` | 잃는 사람 있음 | 명단 확인 후 확인하고 적용 |
| `PERM_SIM_SAME` | 기존 역할과 낱개가 같음 | 기존 역할을 사용 |
| `PERM_SIM_REASON` | 비슷함 WARN·예외인데 사유 5자 미만 | 사유를 입력하고 다시 적용 |
| `PERM_SPLIT_LOSS` | 나눈 부분 어디에도 배정되지 않은 권한 | 역할 관리에서 부분을 다시 선택 |
| `PERM_FORBIDDEN` | SYSADMIN·민감한 역할·SYSADMIN 그룹과 관련된 변경 | SYSADMIN 사용자가 적용하거나 변경을 제외 |
| `PERM_LAST_SYSADMIN` · `PERM_SELF_LOCKOUT` | 보유자 0명 · 본인 해제 | 변경을 제외 |
| `PERM_TEAM_STD_SENSITIVE` | 민감한 그룹을 팀 표준에 추가 | 팀 표준에서 제외 |

### 적용·저장 거절 코드 2

| 코드 | 원인 | 조치 |
|---|---|---|
| `PERM_BUSY` | 잠금 5초 초과·교착·이력 ID 중복 | 잠시 뒤 다시 적용 |
| `PERM_DRAFT_BUSY` | 같은 관리자의 다른 탭이 동시에 저장 | 다시 저장 |
| `PERM_DRAFT_CORRUPT` | 초안 JSON 깨짐·지문에 없는 범위 | 초안 버리기 후 다시 추가 |
| `NOT_FOUND` | 적용 시 대상(사람·그룹·역할·오브젝트) 없음 | 다시 조회하고 그 줄을 제외 |
| `PERM_DUP_ID` | 새 역할·그룹 ID 가 이미 있음 | 기존 역할·그룹을 사용하거나 다른 ID 사용 |
| `PERM_EMPTY_BTN` · `PERM_NOT_IN_OBJ` | 버튼 값 없음 · 허용 값 밖 코드 | 값을 선택하거나 OBJECT 관리에서 허용 값 확인 |
| `PERM_PERIOD` | 종료일이 오늘부터 3개월 뒤까지가 아님, 기간 소속인데 사유 없음 | 기간·사유 수정 |
| `PERM_BAD_VALUE` · `PERM_REQUIRED` · `VALIDATION_ERROR` | 값 형식·길이·필수 | 문구의 대상(`role:R roleDesc` 등)을 수정 |
| `PERM_NOT_READY` · `PERM_DRAFT_NOT_READY` · `PERM_NO_USER` | 빈 등록 안 됨 · 로그인 없음 | 서버 기동 로그·로그인 확인 |

- 모든 거절은 적용 전체를 롤백합니다. 초안은 유지됩니다.

## 확인 필요

소스 확인 중 발견한 불일치입니다. 수정하지 않고 기록만 합니다.

- **그룹 설명 길이**: 화면은 100자입니다(`groupForm.ts:10` `GROUP_DESC_MAX`, 옛 화면 상한을 따른다는 주석). 서버 검사와 DB 는 300자입니다(`PermChangeValidator.java:498` `DESC_MAX`, `V1__baseline.sql:344`, `SecRoleGroup.java:58`). 101-300자 설명은 다른 화면에서만 입력할 수 있습니다.
- **작업대에서 호출하지 않는 action**: `searchMergePlan`·`searchSplitPlan`(`commPermBench.bpmn:317-347`)은 작업대 화면이 호출하지 않습니다. 역할 관리가 자체 별칭 action(`commRoleMng.bpmn:339-352`)으로 호출합니다(`commRoleMng/clean-api.ts:48` 에서 URL 변경). 작업대 `clean.ts` 의 `mergeDraft`·`splitDraft` 도 `commRoleMng/clean-change.ts` 에서만 사용합니다.
- **AI 권한만 다른 역할**: 비슷함 낱개(`RoleSimilarity.tokens` :55)는 AI_PERM 을 포함하지 않습니다. AI 권한만 다른 두 역할은 낱개가 같아 `SAME`(BLOCK)으로 판정됩니다. 「AI 만 좁힌 역할」을 따로 만드는 운영이 필요한지 설계 확인이 필요합니다.
- **오래된 주석**: `CommPermBenchService.java:4`·`:62` 에는 「11 action」으로 적혀 있지만 BPMN 분기는 17개입니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/csa/commPermBench/page.tsx` | 네 칸(사람·그룹·역할·메뉴)·미리보기 배치 |
| 화면 | `…/commPermBench/api.ts` · `types.ts` | 호출, 오류 코드 해석 |
| 화면 | `…/commPermBench/useBenchDraft.ts` · `draft.ts` | 자동 저장·적용·초안 줄 생성. AI 연동 `setPerm`·`linkAi` |
| 화면 | `…/commPermBench/PermCol.tsx` | 퍼미션 칸(버튼·팝업·AI 권한 칩) |
| 공용 화면 | `src/frontend/m-mcm/page-components/_common/code-labels.ts` | 버튼 이름(`BTN_PERM_LABEL`)·메뉴 셋 이름(`MENU_SET_OPTIONS`)·사용 여부 이름(`USE_YN_FALLBACK`) |
| 화면 | `…/commPermBench/useBenchData.ts` · `useBenchState.ts` · `model.ts` | 조회·선택 상태·현재 값 색인 |
| 화면 | `…/commPermBench/DraftModals.tsx` · `DraftParts.tsx` · `similar.ts` | 적용 창·영향·사유·이력 |
| 화면 | `…/commPermBench/SimilarReportModal.tsx` · `CompareModal.tsx` · `ObjRolesPanel.tsx` | 보고서·비교·이 화면을 가진 역할 |
| 서비스 | `src/backend/mcm/api/src/main/resources/services/csa/commPermBench/commPermBench.bpmn` | action 분기 17개 |
| 서비스 | `src/backend/mcm-core/…/csa/commPermBench/service/` | 위 빈 5개와 초안·영향·적용·검사·이력 |
| 계산 | `…/csa/commPermBench/similar/RoleSimilarity.java` · `RoleCleanPlan.java` · `GroupSimilarity.java` | 비슷함·합치기·나누기·같은 그룹 |
| 저장소 | `…/csa/commPermBench/repository/` | 조회 SQL, 잠금·저장(`PermApplyRepository`) |
| 권한 | `…/mcm/security/perm/` · `…/csa/commPerm/SysadminGuard.java` | 그래프·계산·설명, SYSADMIN 보호 |
| 시험 | `mcm-core/src/test/…/csa/commPermBench/service/PermApplyServiceTest.java` · `PermChangeValidatorTest.java` · `PermImpactServiceTest.java` | 적용 순서·검사·영향 |
| 시험 | `mcm-core/src/test/…/csa/commPermBench/CommPermBenchOasisServiceTest.java` · 화면 `*.test.ts` | BPMN 연결·화면 계산 |
