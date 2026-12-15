---
이름: 역할 관리 처리 흐름·비슷함 검사·정리
설명: 역할·퍼미션 저장 규칙, 비슷한 역할 판정·정리, 장애 대응을 설명합니다
찾는 말: [역할 저장 규칙, 퍼미션 저장 규칙, 비슷한 역할 판정, 역할 정리 상태, 권한 지문, PERM_SIM_SAME, PERM_SIM_REASON, ROLE_IN_USE, ROLE_DUP, PERM_NOT_IN_OBJ, PERM_EMPTY_BTN, PERM_CLEAN_NOT_TODO, applyRoleClean, RoleSimilarity, TB_MCM_SEC_ROLE_CLEAN]
---

# 역할 관리 IT 담당자 안내

역할 관리 화면의 저장 규칙, 비슷한 역할 판정과 정리, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭을 참고하세요.

## 시스템 개요

- 역할은 오브젝트별 퍼미션(버튼 권한·팝업 권한)의 묶음입니다. 역할은 역할 그룹을 거쳐 사용자에게 부여됩니다.
- 이 화면은 역할 행과 그 역할의 퍼미션을 저장합니다. 그룹 연결은 합치기·나누기 때만 수정합니다.
- 비슷한 역할 점검과 정리(합치기·나누기·사용 안 함·그대로 둠)는 권한 작업대와 같은 계산(`RoleSimilarity`)을 사용합니다.

| 항목 | 내용 |
|---|---|
| 화면 | 역할 관리 · `mcm:csa/commRoleMng` |
| OASIS 서비스 | `/api/mcm/oasis/commRoleMng/{action}` |
| 동작(역할·퍼미션) | `search` · `save` · `searchCmRoleMap` · `saveCmRoleMap` · `searchRoleGroups` · `searchFolderObj` · `lov` · `cancel`(화면 버튼 키) |
| 동작(점검·정리) | `searchRoleCheck` · `searchRoleRank` · `searchRoleMap` · `checkRolePerms` · `saveCleanState` · `applyRoleClean` |
| 동작(작업대 별칭) | `searchRoleCompare` · `searchMergePlan` · `searchSplitPlan` · `searchRolePerm` |
| BPMN | `src/backend/mcm/api/src/main/resources/services/csa/commRoleMng/commRoleMng.bpmn` |
| 서비스 빈 | `commRoleMngService` → `CommRoleMngService.java` · `commRoleMngCleanService` → `CommRoleMngCleanService.java`. 별칭은 작업대 빈 3개 |
| 사용 테이블 | `TB_MCM_SEC_ROLE` · `TB_MCM_SEC_ROLE_PERM` · `TB_MCM_SEC_ROLE_CLEAN` · 이력 `TB_MCM_SEC_PERM_HIS`·`TB_MCM_SEC_PERM_HIS_DTL` · 합치기·나누기 때 `TB_MCM_SEC_ROLEGROUP_MAPPING` |
| 트랜잭션 | action 한 번 = 트랜잭션 한 번(OASIS process 단위). 서비스에 `@Transactional` 없음 |
| 줄 번호 기준 | `f33407534` |

- 서비스 파일 위치: `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commRoleMng/service/`
- 화면 파일 위치: `src/frontend/m-mcm/page-components/csa/commRoleMng/`

## 업무 목적

- 역할을 만들고, 역할마다 사용할 화면(오브젝트)과 버튼·팝업을 정합니다.
- 버튼은 오브젝트 허용 값 안에서만 부여합니다. 허용 값은 [OBJECT 관리](../commObjMng/it.md)에서 정합니다.
- 역할만 저장하면 아무에게도 부여되지 않습니다.
  - 그룹에 추가하는 일은 역할 그룹 관리가 담당합니다.
  - 사용자에게 부여하는 일은 사용자 관리·팀 기본 권한이 담당합니다.
- 비슷한 역할이 늘지 않도록 저장 전에 거절하거나 사유를 받습니다. 이미 생긴 비슷한 역할은 「점검」에서 찾아 정리합니다.

### 누가 언제 쓰나

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 새 업무에 맞는 권한 묶음이 필요 | 역할 추가, 퍼미션 추가 | 역할 그룹 관리 |
| 화면이 늘거나 버튼이 바뀜 | 역할에 오브젝트 추가, 버튼 부여·회수 | - |
| 분기 권한 정리 | 「정리할 것」 띠의 할 일 처리 | - |
| 비슷한 역할 둘 | 합치기 | 권한 작업대(결과 확인) |
| 폴더가 여러 곳인 큰 역할 | 나누기 | 역할 그룹 관리 |

## 핵심 규칙

### 역할 행 저장 규칙

`CommRoleMngService.saveCmRole` 이 검사합니다.

- 새 행의 ROLE_ID = 입력한 ID(앞뒤 공백 제거)입니다. 2026-11-28 전의 `role_<메뉴ID>_` 접두는 없앴습니다. 기존 ID 는 그대로입니다.
- 새 ID 가 이미 있으면 `ROLE_DUP`, 대소문자만 다르면 `PERM_DUP_ID` 로 거절합니다. 덮어쓰지 않습니다.
- 새 ID 는 30자까지입니다(DB 컬럼 길이, 글자 수 기준). 넘으면 `ROLE_ID_TOO_LONG` 으로 거절합니다. 화면 입력도 30자입니다.
- 역할명은 필수입니다(`ROLE_NM_REQUIRED`).
- 그룹 연결이나 퍼미션이 1건이라도 있으면 삭제를 거절합니다(`ROLE_IN_USE`). SYSADMIN 역할은 삭제할 수 없습니다.
- SYSADMIN 역할(별칭 `ROLE_SYSADMIN`, 대소문자 무시)의 추가·수정·삭제는 SYSADMIN 만 할 수 있습니다.
- 시스템관리자 전용 OBJECT(`dbViewer`) 퍼미션이 있는 역할의 수정도 SYSADMIN 만 할 수 있습니다(`SysadminGuard.sensitiveRoles`). 사용 안 함이던 역할을 다시 켜거나 기간을 늘리면 그 권한이 되살아나기 때문입니다.
- SYSADMIN 역할을 사용 안 함으로 바꾸거나 기간을 줄이는 저장은 다음 때 거절합니다.
  - 시스템관리자가 0명이 되는 경우
  - 본인이 시스템관리자 권한을 잃는 경우
- 새 행 기본값: 유효 개시일 = 지금, 유효 기한일 = 9999-12-31. `PARENT_ROLE_ID` 는 수정하지 않습니다.
- 저장 전에 모든 행을 검사합니다. 한 행이라도 실패하면 아무 행도 저장하지 않습니다.

### 퍼미션 저장 규칙

`CommRoleMngService.saveCmRoleMap` 이 검사합니다.

```text
MERGE 조건 = BTN ≠ 빈 값  AND  BTN ⊆ 오브젝트.BTN  AND  POPUP ⊆ 오브젝트.POPUP  AND  각 값 ≤ 1000자
```

- 줄마다 `OP_TP` 가 `MERGE`(PK upsert) 또는 `DEL`(있으면 삭제)입니다.
- 모든 줄을 먼저 검사합니다. 한 줄이라도 실패하면 아무것도 저장하지 않습니다.
- SYSADMIN 역할은 퍼미션 행 없이 모든 권한을 가집니다(D13). 퍼미션 저장을 거절합니다.
- SYSADMIN 전용 오브젝트(`dbViewer`) 퍼미션은 SYSADMIN 만 부여·회수합니다. 팀 표준 그룹에 포함된 역할에는 부여할 수 없습니다.
- 옛 `TB_MCM_SEC_ROLE_MAPPING` 에는 저장하지 않습니다(D10).
- AI 권한(`AI_PERM`, D48): 이 화면은 AI 칸을 보내지 않습니다. 서버는 새 줄 = BTN ∪ POPUP, 있던 줄 = 이전 AI 중 남은 값 + 새로 켠 값으로 저장합니다(`PermAiRules.follow`). 권한 작업대·PERMISSION 관리에서 좁힌 AI 를 되살리지 않습니다. 규칙은 [PERMISSION 관리 AI 권한](../commPermMng/it.md#ai-권한)을 참고하세요.

### 비슷함 판정

`RoleSimilarity.checkPerms` 가 저장 뒤의 퍼미션을 다른 역할과 비교합니다. `checkRolePerms` 와 `saveCmRoleMap` 이 같은 함수를 사용합니다.

```text
낱개   = 오브젝트마다 "OBJ|-|" + "OBJ|B|버튼" + "OBJ|P|팝업"   -- DATA_PERM 제외
일치율 = 공통 낱개 ÷ (두 역할 낱개 합집합)
포함률 = 공통 낱개 ÷ 이 역할 낱개
```

| 순서 | 조건 | 판정 | 사유 |
|---|---|---|---|
| 1 | 낱개 0 | OK `EMPTY` | - |
| 2 | 차이 0 인 역할이 있음 | BLOCK `SAME` | 저장 불가 |
| 3 | 다른 역할이 이 낱개를 모두 가짐 | WARN `SUBSET` | 필요 |
| 4 | 가장 비슷한 역할 일치율 ≥ 90% | WARN `NEAR` | 필요 |
| 5 | 차이 낱개 ≤ 2 | WARN `DIFF_SMALL` | 필요 |
| 6 | 기존 역할(95% 이상 포함) + 화면 3개 이하 | WARN `PLUS` | 안 받음 |
| 7 | 그 밖 | OK `NONE` | - |

- 비교 대상 = 사용 중이고 유효 기간 안인 역할, SYSADMIN 제외. 기준값과는 반올림 전 값으로 비교합니다.
- 사유는 5자 이상(코드 포인트)입니다.
- 사유를 받은 저장의 이력 메모 = `[유사] R≈S 92.0% · 사유: …`, SUBSET 은 `[포함] R⊂S · 사유: …` 이고 1,000자 이하입니다.
- 기준값: `RoleSimilarity.java` :42-43.

### 점검 칩과 정리 상태

`CommRoleMngCleanService.searchRoleCheck` 가 역할마다 칩과 정리 상태를 계산합니다. SYSADMIN 은 목록에서 빠집니다.

| 칩 | 조건 |
|---|---|
| `SAME` | 차이 0 인 역할이 있음 |
| `NEAR` | SAME 이 아니고 가장 비슷한 역할 일치율 ≥ 90% |
| `PLUS` | SAME 이 아니고 기존 역할 + 화면 3개 이하 |
| `INC` | 위 셋이 없고 낱개 90% 이상이 더 큰 역할에 포함됨(조회 ⊂ 편집 쌍 제외) |
| `NOUSE` | 받은 사람 0명이고 만든 지 30일 지남 |
| `FOLD` | 화면이 폴더 2곳 이상. 할 일로 집계하지 않음 |

- `CLEAN_ST`: `TODO` = FOLD 말고 칩이 있음, `KEEP` = 그대로 둠 행이 있고 권한 지문이 같음, `DONE` = 정리로 사용 안 함이 된 역할(비교 대상이 아닐 때), `NONE` = 그 밖.
- 그대로 둔 뒤 퍼미션이 바뀌면 지문이 달라집니다. 이때 다시 `TODO` 가 되고 `STALE_YN` = Y 입니다.
- 권한 지문 = 낱개 목록의 SHA-256(64자). 이름·설명·그룹·DATA_PERM 은 지문에 포함하지 않습니다(`RoleCleanRules.permFp` :28).
- 진행률 = 이번 분기(KST 달력) 끝냄 ÷ (할 일 + 끝냄). 둘 다 0이면 100입니다(`progressPct` :58).

## 저장 흐름

화면 [저장] → `page.tsx` `handleSave` :1334 의 흐름입니다.

- 역할 행(`save`)과 퍼미션(`saveCmRoleMap`)은 따로 호출합니다. 트랜잭션도 두 개입니다.
- 역할은 저장되고 퍼미션은 거절될 수 있습니다. 이때 화면은 「역할은 저장했지만 퍼미션은 저장하지 못했습니다.」를 표시하고 퍼미션 초안을 유지합니다.

```mermaid
flowchart TD
  A["저장 단추"] --> P1["P-01 화면 검사"]
  P1 --> P2{"P-02 비슷함 관문 checkRolePerms"}
  P2 -->|BLOCK| X1["막음, 점검 탭"]
  P2 -->|사유 필요| R["사유 창"]
  R --> P3
  P2 -->|그 밖| P3["P-03 역할 행 검사"]
  P3 --> P4["P-04 역할 행 쓰기"]
  P4 --> P5["P-05 SYSADMIN 확인, 이벤트"]
  P5 --> P6["P-06 퍼미션 줄 검사"]
  P6 --> P7["P-07 비슷함 재검사"]
  P7 --> P8["P-08 퍼미션 쓰기, 이력"]
  P8 --> Z["다시 조회"]
  P3 -. 거절 .-> X2["역할 저장 롤백"]
  P6 -. 거절 .-> X3["퍼미션 롤백, 역할은 저장됨"]
  P7 -. 거절 .-> X3
```

- 역할 행이 바뀌지 않았으면 P-03-P-05 를 건너뜁니다. 퍼미션이 바뀌지 않았으면 P-06-P-08 을 건너뜁니다.

## 로직 상세

- 줄 번호는 `f33407534` 기준입니다.
- 「소스」 줄에 파일 이름 없이 줄 번호만 있으면 다음 파일의 줄입니다.
  - P-01·P-02: `page.tsx`
  - P-03-P-08: `CommRoleMngService.java`
  - P-09-P-12: `CommRoleMngCleanService.java`

### 화면 검사 P-01-P-02

<details open>
<summary>**P-01** 화면 저장 전 검사</summary>

- **입력**: 목록 행 변경, 상세 초안(아직 반영 안 된 입력 포함), 퍼미션 초안
- **처리**:
  1. 바뀐 것 없음 → 「저장할 데이터가 없습니다.」
  2. 새 행 ID 빔 → 「ID 는 필수 입력입니다.」, 같은 요청 안 ID 중복 → 「이미 있는 역할 ID 입니다.」
  3. 역할명 빔 → 「역할명은 필수 입력입니다.」
  4. 버튼이 빈 퍼미션 → 「버튼 권한이 빈 퍼미션이 있습니다(…)」
- **출력**: 역할 행(`rowStatus` 포함)과 퍼미션 줄. MERGE 줄은 오브젝트 허용 값 안의 값만 전송합니다
- **예외**: SYSADMIN·삭제 표시 행·퍼미션 조회 실패면 퍼미션 줄을 만들지 않습니다
- **소스**: `handleSave` :1334 · `role-perm.ts` `saveRows` :408 · `emptyBtnObjects` :439 · `firstMissingRoleNm` :591
</details>

<details>
<summary>**P-02** 비슷함 관문(저장 전 확인)</summary>

- **입력**: 퍼미션 초안 전부, 기존 역할이면 roleId
- **처리**: `checkRolePerms` 를 호출하고 `saveGate` 로 분기합니다.
  - BLOCK = 아무것도 전송하지 않음
  - SUBSET·NEAR·DIFF_SMALL = 「비슷한 역할이 있습니다」 창에서 사유를 받음
  - 그 밖 = 그대로 저장
- **출력**: 사유(`simReason`). 최대 길이 = 1,000자 − 메모 앞말 길이
- **예외**: 확인 호출이 실패해도 저장을 거절하지 않습니다. 서버 P-07 이 같은 규칙으로 다시 검사합니다
- **비고**: 「점검」 탭의 저장 전 확인도 같은 action 을 호출합니다. 퍼미션을 바꿀 때마다 300ms 늦춰 호출합니다(:1452)
- **소스**: :1391-1416 · `check.ts` `saveGate` :389 · `simReasonMax` :317 · 서버 `checkRolePerms` :409
</details>

### 역할 행 저장 P-03-P-05

<details>
<summary>**P-03** 역할 행 검사</summary>

- **입력**: `grids.master.rows`(변경 행, `rowStatus` = inserted·updated·deleted 또는 C·U·D)
- **처리**:
  1. 추가·수정 행 역할명 빔 → `ROLE_NM_REQUIRED`
  2. 새 행 ID 가 DB·같은 요청에 있음 → `ROLE_DUP`, 30자 초과 → `ROLE_ID_TOO_LONG`, 대소문자만 다름 → `PERM_DUP_ID: role:<ID>`
  3. 삭제 행: SYSADMIN 이거나 그룹 연결·퍼미션 있음 → `ROLE_IN_USE`
  4. SYSADMIN 역할이나 `dbViewer` 퍼미션이 있는 역할 행이 있으면 로그인한 사용자가 SYSADMIN 인지 확인합니다(`SYSADMIN_ONLY`)
- **출력**: 없음(통과)
- **예외**: 한 행이라도 실패하면 아무 행도 저장하지 않습니다
- **소스**: `saveCmRole` :233 · `requireRoleNames` :1011 · `requireNewRoleIdsFree` :966 · `requireDeletableRoles` :922 · `requireSysadminForSensitive` :995
</details>

<details>
<summary>**P-04** 역할 행 쓰기</summary>

- **입력**: 검사를 지난 행
- **처리**: 삭제 = 연결 수를 다시 집계한 뒤 `deleteById`. 추가·수정 = `findById` 후 upsert. 기존 행의 USE_TP·유효 기간이 바뀌었는지 확인합니다
- **이력**: 실제로 바뀐 역할만 이력 줄(`ROLE`)로 모읍니다. 값은 이름·목적·사용 여부·시작일·종료일입니다
- **출력**: `TB_MCM_SEC_ROLE` 저장. 감사 9칸은 `McmAuditListener` 가 채웁니다
- **예외**: ROLE_ID 가 빈 행·알 수 없는 상태는 로그만 남기고 건너뜁니다
- **소스**: :245-303 · `entity/SecRole.java`
</details>

<details>
<summary>**P-05** SYSADMIN 확인·이벤트·응답</summary>

- **입력**: 바뀐 역할 ID(USE_TP·유효 기간 변경, 삭제)
- **처리**: SYSADMIN 역할을 수정했으면 저장 전에 잡은 잠금으로 0명·본인 해제 여부를 확인합니다. 이력을 기록한 뒤, 바뀐 역할이 있으면 `RoleChangedEvent` 를 발행합니다
- **출력**: `cnt_merge` · `ds_main`(조건 없이 전체 역할)
- **예외**: 마지막 시스템관리자 → `마지막 시스템관리자는 …`, 본인 → `본인 계정의 시스템관리자 권한은 …`. 트랜잭션 전체 롤백
- **비고**: 이름·설명만 바꾸면 이벤트를 발행하지 않습니다
- **소스**: `touchesSysadminRole` :948 · :243 · :304-317
</details>

### 퍼미션 저장 P-06-P-08

<details>
<summary>**P-06** 퍼미션 줄 검사</summary>

- **입력**: params `roleId`·`simReason`, `grids.perms.rows`
- **처리**:
  1. roleId 빔·OBJECT_ID 빔·OP_TP 모름·같은 PK 두 줄 → `PERM_BAD_ROW`, 줄 ROLE_ID ≠ roleId → `PERM_ROLE_MISMATCH`
  2. SYSADMIN → `PERM_SYSADMIN`, 없는 역할 → `PERM_NO_ROLE`
  3. MERGE: 없는 오브젝트 `PERM_NO_OBJ`, 빈 BTN `PERM_EMPTY_BTN`, 허용 값 밖 `PERM_NOT_IN_OBJ`, 1000자 초과 `PERM_TOO_LONG`
  4. `dbViewer` 줄: SYSADMIN 확인, 팀 표준 그룹의 역할이면 `PERM_TEAM_STD_SENSITIVE`
- **출력**: PK → 저장할 값(DEL 은 빈 값). 값은 `PermTokens` 로 정규화합니다
- **소스**: `saveCmRoleMap` :395 · :416-470 · `requireNotTeamStdRole` :864 · `checkLength` :880
</details>

<details>
<summary>**P-07** 비슷함 재검사</summary>

- **입력**: 지금 DB 퍼미션 + P-06 결과
- **처리**: 저장 전·후 낱개가 같으면(DATA_PERM 만 수정한 경우 포함) 건너뜁니다. 다르면 `PermGraphLoader.loadAll` 로 전체 그래프를 조회해 판정합니다
- **출력**: 판정, 사유가 조건을 충족하면 이력 메모
- **예외**: BLOCK → `PERM_SIM_SAME: R=S`. 사유 필요한데 5자 미만 → `PERM_SIM_REASON: R`. 메모 1,000자 초과 → `PERM_SIM_REASON: 사유가 깁니다`. 아무것도 저장하지 않습니다
- **소스**: `simCheck` :556 · :473-488 · `simMemo` :615
</details>

<details>
<summary>**P-08** 퍼미션 쓰기·이력·이벤트</summary>

- **입력**: P-06 결과, P-07 메모
- **처리**: DEL = 있으면 삭제. MERGE = 없으면 추가하고 있으면 BTN·POPUP·DATA 를 수정합니다. 실제로 바뀐 줄만 이력 줄로 모읍니다
- **출력**: `TB_MCM_SEC_ROLE_PERM`. 바뀐 줄이 있으면 `TB_MCM_SEC_PERM_HIS`(APPLY_ID `PA…`)·`TB_MCM_SEC_PERM_HIS_DTL`(ROLE_OBJ) 에 기록합니다. 데이터 권한만 바꿔도 기록합니다(`|DATA=…`). 메모는 사유를 받았으면 P-07 메모, 아니면 `[역할 관리] 퍼미션 저장` 입니다
- **응답**: `cnt_merge` · `cnt_delete` · `SIM_VERDICT` · `SIM_REASON_CD` · `SIM_ROLE_ID` · `SIM_PCT` · `APPLY_ID`
- **비고**: 로그인 사용자를 알 수 없는 호출은 적용자를 `SYSTEM` 으로 기록합니다
- **소스**: :490-547 · `csa/commPerm/PermHistoryWriter.java` `write`
</details>

### 그대로 둠 P-09

<details>
<summary>**P-09** 그대로 둠·되돌리기 저장</summary>

- **입력**: `roleId` · `state`(KEEP·UNDO) · `reason`
- **처리**:
  1. KEEP: 사유가 5-1,000자가 아니면 `PERM_CLEAN_REASON`. 현재 `TODO` 가 아니면 `PERM_CLEAN_NOT_TODO`. 현재 지문·처리자·KST 시각으로 행을 추가하거나 덮어씁니다
  2. UNDO: KEEP 행이 아니면 `PERM_CLEAN_BAD_ST`. 있으면 삭제합니다
- **출력**: `TB_MCM_SEC_ROLE_CLEAN`. 응답 = 그 역할 점검 한 줄 + 요약
- **예외**: roleId 빔·알 수 없는 state `PERM_BAD_ROW`, SYSADMIN `PERM_SYSADMIN`, 없는 역할 `PERM_NO_ROLE`
- **화면**: 「그대로 둠」 창 → `handleKeepSubmit`(`page.tsx` :1633), 되돌리기 → `handleUndo`(:1647)
- **소스**: `saveCleanState` :599 · :617-646 · `RoleCleanRules.reasonOk` :49
</details>

### 합치기·나누기·사용 안 함 P-10-P-11

<details>
<summary>**P-10** 창 열기·계획 조회</summary>

- **입력**: 선택한 역할의 점검 줄, 사용자 권한
- **처리**:
  1. `applyRoleClean` 권한이 없으면 「이 작업 권한이 없습니다.」, 저장 안 한 변경이 있으면 「저장한 뒤 할 수 있습니다.」
  2. 합치기: 받은 사람이 많은 역할을 유지합니다(`pickKeep`). `searchMergePlan` 으로 계획을 조회합니다
  3. 나누기: 폴더별·선택한 화면·기존 역할 + 나머지 중 하나를 선택하고 `searchSplitPlan` 을 조회합니다
- **출력**: 변경 줄(`PermChangeRow`). 줄을 만드는 방식은 작업대 `commPermBench/clean.ts` 와 같습니다
- **예외**: 합치기는 데이터 권한이 있으면 「데이터 권한이 있어 합칠 수 없습니다」
- **소스**: `page.tsx` `handleAction` :1601 · `check.ts` `cleanBlockReason` :410 · `merge-flow.ts` · `split-flow.ts` `loadSplitPlan` :89 · `clean-change.ts`
</details>

<details>
<summary>**P-11** 미리보기·잃는 사람 확인</summary>

- **입력**: kind · targetRoleId · reason · changes, `previewYn` = Y
- **처리**: 서버가 P-12 의 1-3 검사와 `PermApplyService.checkChanges` 를 실행한 뒤 영향(`impact.preview`, 영향 줄 200개까지)을 반환합니다. 저장하지 않습니다
- **출력**: summary(얻는·잃는 사람, 화면 수) · impacts · similar · retire
- **화면**: retire 에 `FAIL_CD` 가 있으면 거절. 잃는 사람이 있으면 「…명의 권한이 줄어듭니다.」 확인 뒤 `confirmLoss` = Y 로 저장
- **소스**: :690-696 · `clean-flow.ts` `runCleanSave` :38 · `split-flow.ts` `runSplitSave` :223
</details>

### 정리 적용 P-12

<details>
<summary>**P-12** 적용·DONE 기록</summary>

- **입력**: P-11 과 같은 값, `previewYn` = N
- **처리**:
  1. kind 가 MERGE·SPLIT·OFF 가 아니거나 targetRoleId 빔 → `PERM_BAD_VALUE`, 대상이 SYSADMIN → `PERM_SYSADMIN`, 사유 5-1,000자 아님 → `PERM_CLEAN_REASON`
  2. `checkKinds`: ROLE UPD, ROLE ADD(SPLIT 만), ROLE_OBJ ADD·UPD, GRP_ROLE ADD·DEL 만 허용합니다
  3. `checkShape`: 대상 ROLE UPD 한 줄이 MERGE = 사용 안 함 + `retireTp` MERGE + 대신 역할 1개, SPLIT = `retireTp` SPLIT + 대신 역할 2개 이상, OFF = 그 한 줄만
  4. AI 값이 없는 ROLE_OBJ 줄에 AI 권한을 채웁니다(`CommRoleMngCleanService.withAi`). 합치기 = A ∪ B 의 AI, 나누기 = 원래 역할의 AI 중 그 조각 안 값입니다
  5. 적용 엔진 `PermApplyService.applyChanges`(사유 = 메모 = 비슷함 사유)
  6. 사용 안 함으로 바꾼 역할마다 `TB_MCM_SEC_ROLE_CLEAN` DONE 행(적용 뒤 지문, APPLY_ID)
- **출력**: `result`(APPLY_ID · CHANGE_CNT)
- **예외**: 엔진 코드 그대로(`PERM_NEED_CONFIRM` · `PERM_SIM_SAME` · `PERM_SPLIT_LOSS` · `PERM_CONFLICT` · `PERM_BUSY` 등). 전체 롤백
- **소스**: `applyRoleClean` :662 · `checkKinds` :752 · `checkShape` :771 · `markDone` :805
</details>

## 조회 동작

### 역할·퍼미션

| action | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| `search` | `searchCmRole` :193 | SEC_ROLE | ID·이름 대소문자 무시 부분 일치, 사용 여부. 개시일 순. 그룹 수·받은 사람 수·퍼미션 수(SYSADMIN = -1) |
| `searchCmRoleMap` | `searchCmRoleMap` :351 | SEC_ROLE_PERM, SEC_OBJ, 메뉴 | 퍼미션 + 오브젝트 허용 값 + 대표 메뉴 경로·메뉴 수. 메뉴 트리 순 |
| `searchRoleGroups` | `searchRoleGroups` :330 | 그룹 연결, 소속 | 포함된 그룹, 겹침을 뺀 받은 사람 수 |
| `searchFolderObj` | `searchFolderObj` :682 | SEC_MENU_FLD(재귀 `LV < 32`), SEC_MENU, SEC_OBJ | 폴더와 하위 폴더 화면 메뉴의 오브젝트(WEB 먼저). `HAS_PERM` = 이미 있음 |
| `lov` | `lov` :760 | SEC_MENU_FLD | 메뉴 폴더 목록 |

- SQL: `query/CommRoleMngQuery.java`(`rolePerms`, `folderObjects`), 공용 `repository/CommPermQueryRepository.java`.

### 점검·비교

| action | 메서드 | 작업 |
|---|---|---|
| `searchRoleCheck` | `searchRoleCheck` :125 | 역할마다 칩·가장 비슷한 역할·정리 상태 + 띠 요약. 목록을 조회할 때마다 함께 호출합니다 |
| `searchRoleRank` | `searchRoleRank` :310 | 한 역할 대 전체 순위. limit 기본 20(1-200), 화면은 20 |
| `searchRoleMap` | `searchRoleMap` :344 | 중복 지도. limit 기본 40(2-80). 넘으면 가장 비슷한 상대 일치율 큰 순으로 자름 |
| `checkRolePerms` | `checkRolePerms` :409 | 저장 전 판정 + 앞 5줄. 줄 200개까지 |
| `searchRoleCompare` 등 4개 | 작업대 빈 | 비교·합치기 계획·나누기 계획·역할 퍼미션. 권한은 이 화면 기준 |

- 점검 계산은 호출마다 `PermGraphLoader.loadAll` 로 권한 그래프 전체를 조회합니다.
- 작업대 별칭: `clean-api.ts` `roleMngFetch` :44 가 작업대 URL `/oasis/commPermBench/` 를 `/oasis/commRoleMng/` 로 바꾸고 `meta.menuId` 도 바꿉니다. 작업대 권한이 없는 운영자도 사용할 수 있습니다.

## 데이터

### TB_MCM_SEC_ROLE

| 컬럼 | 화면 칸 | DB 길이 | 사용처 |
|---|---|---|---|
| `ROLE_ID` PK | 역할 ID·ID | 30 | 대소문자 무시 유일(V33 함수 인덱스) |
| `ROLE_NM` | 역할명 | 100 | 필수 |
| `ROLE_DESC` | 역할 설명 | 300 | 화면 입력은 100자 |
| `USE_TP` | 사용 여부 | 1 | N 이면 계산·비교에서 뺌(계산). 화면 이름은 MDM 마스터코드 `USE_YN`(기본 사용·미사용) |
| `START_ACTIVE_DATE` · `END_ACTIVE_DATE` | 유효 개시일·기한일 | timestamp(6) | 기간 밖이면 계산에서 뺌(계산) |
| `PARENT_ROLE_ID` | - | 30 | 이 화면은 사용 안 함 |
| `ROLE_KIND_TP` · `EXCEPT_RSN` | - | 1 · 300 | V31. 작업대가 사용 |

- 근거: `V1__baseline.sql`(:304), `V27__drop_role_menu_id.sql`(MENU_ID 삭제), `V31`, `entity/SecRole.java`.

### TB_MCM_SEC_ROLE_PERM

| 컬럼 | 화면 칸 | DB 길이 | 사용처 |
|---|---|---|---|
| `ROLE_ID` · `OBJECT_ID` PK | - | 30 · 50 | FK 역할·오브젝트 |
| `BTN_PERM` | 버튼 칩 | 1000, NOT NULL | 효과 = 퍼미션 ∩ 오브젝트 허용 값(계산), 비슷함 낱개 |
| `POPUP_PERM` | 팝업 칩 | 1000 | 위와 같음(계산) |
| `DATA_PERM` | - | 1000 | 비슷함·지문에 사용 안 함. 있으면 합치기를 거절 |

- 근거: `V20__perm_model.sql`(:20).

### TB_MCM_SEC_ROLE_CLEAN

| 컬럼 | 길이 | 뜻 |
|---|---|---|
| `TARGET_TP` · `TARGET_ID` PK | 10 · 30 | `ROLE` · ROLE_ID(논리 FK) |
| `CLEAN_ST` | 10 | `KEEP` · `DONE` 만 저장. TODO·NONE 은 계산 |
| `PERM_FP` | 64 | 그때 권한 지문 |
| `CLEAN_RSN` | 1000 | 사유 |
| `APPLY_ID` | 22 | DONE 때 적용 이력 ID |
| `PROC_USER_ID` · `PROC_AT` | 30 · timestamp | 처리자·시각(KST) |

- 근거: `V37__role_clean_state.sql`(:28).

### 함께 보는 테이블

- `TB_MCM_SEC_OBJ`: 오브젝트 허용 값. 퍼미션 검사의 상한입니다
- `TB_MCM_SEC_ROLEGROUP_MAPPING`: 그룹-역할 연결. 삭제 검사·그룹 수에 사용하고, 합치기·나누기가 수정합니다
- `TB_MCM_SEC_MENU` · `TB_MCM_SEC_MENU_FLD`: 대표 메뉴 경로, 폴더 오브젝트, 「폴더 여러 곳」 판정
- `TB_MCM_SEC_PERM_HIS` · `TB_MCM_SEC_PERM_HIS_DTL`: 역할 저장·퍼미션 저장·정리 적용의 이력. 권한 작업대 [이력]에서 조회합니다

## 런타임

1. 저장으로 역할 행·퍼미션이 바뀌면 `RoleChangedEvent` 를 발행합니다. 권한 캐시가 비워집니다. 캐시 수명·필터는 [OBJECT 관리 IT 문서](../commObjMng/it.md)의 「런타임」을 참고하세요.
2. 화면은 저장 뒤 `permChange.notify()` 를 호출합니다. 권한 작업대·역할 그룹·사용자 관리 탭은 다음에 표시될 때 다시 조회합니다.
3. 버튼 숨김은 다음 권한 키로 판단합니다(`page.tsx` :1419-1420, :1508).
   - 「점검」 순위·지도 = `searchRoleCheck`
   - 「그대로 둠」 = `saveCleanState`
   - 합치기·나누기·사용 안 함 = `applyRoleClean`
4. 점검·비슷함 계산은 그래프 전체를 조회합니다. 역할·퍼미션 수가 늘면 이 action 들이 먼저 느려집니다.

## 처음 값과 배포

위치: `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser`

| 파일 | 내용 |
|---|---|
| `V20__perm_model.sql` | `TB_MCM_SEC_ROLE_PERM` 생성(퍼미션 모델 v2) |
| `V27__drop_role_menu_id.sql` | 역할 MENU_ID 삭제. 새 ROLE_ID = 입력값 |
| `V31__perm_role_kind_user_period.sql` | 역할 종류·예외 사유 칸 |
| `V33__role_id_upper_unique.sql` | ROLE_ID 대소문자 무시 유일 인덱스 |
| `V37__role_clean_state.sql` | `TB_MCM_SEC_ROLE_CLEAN` 생성, 점검·정리 action 10개 허용 값 |

- V37 은 역할 퍼미션도 채웁니다. BTN 에 `search` 가 있는 줄 → 조회 8개, `save` 가 있는 줄 → 저장 2개(`saveCleanState`·`applyRoleClean`).
- 허용 값 처음 값은 BPMN 분기 이름 ∪ `scripts/perm/rest-supplement.json`(`cancel` 등)으로 생성합니다. 순서는 OBJECT 관리 IT 문서의 「처음 값과 배포」와 같습니다.

## 장애 대응

### 볼 순서

1. 화면 오류 줄의 코드(`ROLE_…`·`PERM_…`)를 아래 표에서 찾으세요.
2. 「역할은 저장했지만 퍼미션은 …」이면 역할 행은 이미 저장되었습니다. 퍼미션만 수정해 다시 저장하세요.
3. 점검 칸·순위·중복 지도가 비어 있으면 `searchRoleCheck`·`searchRoleRank`·`searchRoleMap` 권한 키와 `PERM_NOT_READY`(그래프 로더 미등록)를 확인하세요.
4. 정리 뒤 결과가 이상하면 이력(`TB_MCM_SEC_PERM_HIS`, APPLY_ID)을 권한 작업대 이력에서 확인하세요.

### 역할·퍼미션 저장 거절

| 코드 | 원인 | 조치 |
|---|---|---|
| `ROLE_DUP` · `PERM_DUP_ID` | 새 ID 가 있음, 또는 대소문자만 다름 | 다른 ID |
| `ROLE_ID_TOO_LONG` | 새 ID 가 30자 초과 | 30자 이하로 입력 |
| `ROLE_NM_REQUIRED` | 역할명 빔 | 이름 입력 |
| `ROLE_IN_USE` | 퍼미션·그룹 연결이 남음, 또는 SYSADMIN | 퍼미션 빼기, 역할 그룹 관리에서 연결 빼기 |
| `PERM_NOT_IN_OBJ` | 오브젝트 허용 값 밖 버튼·팝업 | OBJECT 관리에서 허용 값 확인 |
| `PERM_EMPTY_BTN` | 버튼 0개 퍼미션 | 버튼 부여 또는 퍼미션 삭제 |
| `PERM_TOO_LONG` | 값 1000자 초과 | 코드 정리 |
| `PERM_SIM_SAME` | 같은 권한의 역할이 있음 | 그 역할을 사용 |
| `PERM_SIM_REASON` | 비슷한 역할이 있는데 사유 없음·김 | 사유 5자 이상, 1,000자 안 |
| `PERM_TEAM_STD_SENSITIVE` | 팀 표준 그룹의 역할에 `dbViewer` | 다른 역할에 부여 |
| `SYSADMIN_ONLY` · 마지막 시스템관리자 | SYSADMIN 아닌 사람이 SYSADMIN 역할·`dbViewer` 권한이 있는 역할을 바꿈, 0명이 됨 | SYSADMIN 이 처리 |

- 거절하면 그 action 의 트랜잭션 전체를 롤백합니다.

### 점검·정리 거절

| 코드 | 원인 | 조치 |
|---|---|---|
| `PERM_CLEAN_REASON` | 사유 5-1,000자 아님 | 사유 수정 |
| `PERM_CLEAN_NOT_TODO` | 그새 할 일이 아님 | 다시 조회 |
| `PERM_CLEAN_BAD_ST` | 되돌릴 그대로 둠 없음 | 다시 조회 |
| `PERM_BAD_VALUE` | kind·변경 줄 모양이 틀림 | 화면 소스·작업대 `clean.ts` 확인 |
| `PERM_NEED_CONFIRM` | 잃는 사람 있음 | 확인 뒤 저장 |
| `PERM_SPLIT_LOSS` | 나누기로 권한을 잃는 사람 | 조각 다시 나눔 |
| `PERM_CONFLICT` · `PERM_BUSY` | 다른 적용과 겹침 | 다시 조회 뒤 재시도 |

- 화면 문구 수정 위치: `check.ts` `checkErrorText` :343, `clean-api.ts` `cleanErrorText`.

## 확인 필요

소스를 확인하며 찾은 불일치입니다. 수정하지 않고 기록해 둡니다.

- **역할 설명 길이**: 화면은 100자(`RoleDetailFields.tsx:36`), DB 는 300자(`V1__baseline.sql:307`)입니다. 화면이 더 좁아 오류는 없지만 작업대(300자)와 다릅니다.
- **삭제 조용히 건너뛰기**: `CommRoleMngService.java:224-227` 주석과 :260-269 분기는 연결이 있으면 「조용히 건너뜀」이라고 적혀 있습니다. 실제로는 앞의 `requireDeletableRoles`(:236, :922)가 `ROLE_IN_USE` 로 먼저 거절해 이 분기에 닿지 않습니다.
- **쓰지 않는 동작**: BPMN 분기 `searchCmPerm`(`commRoleMng.bpmn:160`)·`searchObjectLov`(:195)는 화면이 호출하지 않습니다(`types.ts:14`, :96). `searchCmPerm` 은 옛 `TB_MCM_SEC_PERM`·`TB_MCM_SEC_ROLE_MAPPING` 을 조회합니다(`SecRoleMappingNativeRepository.java:127-132`). 허용 값 목록에는 아직 있습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `…/commRoleMng/page.tsx` | 조회·저장·점검·정리 창 열기 |
| 화면 | `…/commRoleMng/role-perm.ts` · `RolePermPanel.tsx` · `RoleAddObjPanel.tsx` | 퍼미션 초안, 저장 줄, 오브젝트 추가 |
| 화면 | `…/commRoleMng/check.ts` · `check-api.ts` · `RoleCheckPanel.tsx` · `RoleMapView.tsx` | 칩·판정 글·저장 관문, 점검 탭, 중복 지도 |
| 화면 | `…/commRoleMng/clean-api.ts` · `clean-flow.ts` · `clean-change.ts` · `merge-flow.ts` · `split-flow.ts` | 정리 호출·흐름·변경 줄 |
| 화면 | `…/commRoleMng/Role*Modal.tsx` · `SimReasonModal.tsx` | 합치기·나누기·사용 안 함·그대로 둠·사유 창 |
| 공용 화면 | `src/frontend/m-mcm/page-components/_common/use-yn.ts` · `code-labels.ts` | 「사용 여부」 이름(`useUseYnOptions`), 버튼 권한 이름(`BTN_PERM_LABEL`). 퍼미션 관리·권한 작업대와 같은 표 |
| 서비스 | `…/services/csa/commRoleMng/commRoleMng.bpmn` | action 분기 |
| 서비스 | `…/csa/commRoleMng/service/CommRoleMngService.java` | 역할·퍼미션 조회·저장 |
| 서비스 | `…/csa/commRoleMng/service/CommRoleMngCleanService.java` · `RoleCleanRules.java` | 점검·그대로 둠·정리 적용 |
| 서비스 | `…/csa/commRoleMng/query/CommRoleMngQuery.java` | 퍼미션·폴더 오브젝트 SQL |
| 공용 | `…/csa/commPermBench/similar/RoleSimilarity.java` · `service/PermApplyService.java` | 비슷함 계산, 적용 엔진 |
| 권한 | `…/csa/commPerm/SysadminGuard.java` | SYSADMIN·민감 오브젝트 보호 |
| 시험 | `mcm-core/src/test/…/commRoleMng/service/CommRoleMngServiceTest.java` · `RoleCleanRulesTest.java` · `mcm/api/src/test/…/CommRoleMngOasisServiceTest.java` | 저장 규칙·정리 규칙·BPMN 연결 |
| 시험 | `…/commRoleMng/*.test.ts` | 화면 규칙(퍼미션 초안·관문·합치기·나누기) |
