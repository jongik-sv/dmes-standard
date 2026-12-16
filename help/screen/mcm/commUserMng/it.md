---
이름: 사용자 관리 처리 흐름·계정 상태
설명: 계정 저장·상태·퇴직·인계·인사 연동 규칙과 장애 대응을 설명합니다
찾는 말: [계정 상태 계산, AccountState, 퇴직 처리 로직, 담당 데이터 인계, ERP 인사 연동, TB_MCM_SEC_HR_EVT, 임시 비밀번호, SELF_LOCKOUT, LAST_SYSADMIN, SYSADMIN_ONLY, HR_RETIRED, 0건 저장]
---

# 사용자 관리 IT 담당자 안내

사용자 관리 화면의 저장 규칙, 계정 상태 계산, 퇴직·인계, ERP 인사 연동을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 사용자 관리 · `mcm:csa/commUserMng` · 메뉴 시스템관리(csa) |
| OASIS 서비스 | `/api/mcm/oasis/commUserMng/{action}` |
| 저장 동작 | `save` · `reRegCmUser` · `saveUserRoleGrp` · `saveUserRoleGrpCopy` · `pwdinit` |
| 상태 동작 | `unlock` · `suspend` · `resume` · `retire` · `handover` |
| 인사 동작 | `searchHrEvt` · `retryHrEvt` · `regHrEvtUser` |
| 조회 동작 | `search` · `searchUserRoleGrp` · `searchRoleGrp` · `searchDeptLov` · `searchOwned` · `searchRetirePreview` · `searchActiveUserLov` |
| 옛 동작 | `regCmUser` · `deleteCmUser` · `commonUserDept`. BPMN 에 남아 있으나 화면에서 호출하지 않습니다 |
| BPMN | `src/backend/mcm/api/src/main/resources/services/csa/commUserMng/commUserMng.bpmn` |
| 서비스 빈 | `commUserMngService` → `CommUserMngService.java`(퍼사드). 본문은 같은 패키지의 Query·Save·Password·Sso·Lifecycle·Hr 서비스 |
| 주 테이블 | `MCMAPUSER.TB_MCM_SEC_USER`(저장) · `TB_MCM_SEC_USER_PWD` · `TB_MCM_SEC_USER_MAPPING` · `TB_MCM_SEC_HR_EVT` |
| 이력 테이블 | `TB_MCM_SEC_USER_HIS` · `TB_MCM_SEC_USER_ROLL_HIS` · `TB_MCM_SEC_USER_PWD_HIS` · 권한 이력 `TB_MCM_SEC_PERM_HIS`·`TB_MCM_SEC_PERM_HIS_DTL` |
| 트랜잭션 | BPMN 한 번 = 트랜잭션 한 번(OASIS `SpringTransactionHandler`). 예외: 인사 정보 한 건은 `REQUIRES_NEW` 로 별도 트랜잭션입니다 |
| 다른 앱 호출 | MDM 담당 데이터(조회·인계·ERD 점유 해제). MCM 트랜잭션에 포함되지 않습니다 |
| 줄 번호 기준 | `d0f569e59` |

- 서비스 경로는 `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commUserMng/service/` 입니다. 아래에서는 파일 이름만 적습니다.
- 화면 경로는 `src/frontend/m-mcm/page-components/csa/commUserMng/` 입니다.

## 업무 목적

- DMES 로그인 계정을 생성·수정합니다. 계정이 없으면 포털에 로그인할 수 없습니다.
- 계정의 잠금·비활성·퇴직 상태를 변경합니다. 저장한 계정은 삭제하지 않고 퇴직 처리로 종료합니다.
- 사람에게 역할그룹을 상시로 부여합니다. 기간이 있는 소속은 권한 작업대가 담당합니다.
- 부서별 팀 기본 권한은 팀 표준 화면이 담당합니다. 이 화면은 부서를 변경할 때 팀 소속 줄만 수정합니다.
- 퇴직자가 MDM 에서 담당하던 데이터를 다른 사람에게 인계합니다.
- ERP 인사 정보(입사·휴직·복직·퇴직·부서 이동·연락처)를 계정에 반영하고, 실패 건을 다시 처리합니다.

### 누가 언제 쓰나

| 상황 | 처리 내용 | 다음 화면 |
|---|---|---|
| 신규 입사 | 계정 저장. 인사 입사 건이면 「계정 생성 대기」에서 생성 | 팀 표준, 권한 작업대 |
| 비밀번호 분실 | 비밀번호 초기화, 임시 비밀번호 전달 | - |
| 비밀번호 실패 잠금 | 잠금 해제 | - |
| 일시적으로 로그인을 차단할 때 | 비활성화, 복귀 시 다시 사용 | - |
| 퇴사 | 퇴직 처리, 담당 데이터 인계 | - |
| 인사 연동 실패 | 원인 확인, 다시 처리 | - |

## 핵심 규칙

### 계정 상태 계산

`AccountState.of` 한 곳에서 계산합니다. 위에서부터 처음 일치하는 조건이 상태가 됩니다.

```text
HR_ST = RETIRED                              → 퇴직(RETIRED)
USE_TP = N 이고 유효기한일 ≤ 오늘              → 퇴직(RETIRED)
USE_TP = N 또는 HR_ST = LEAVE                 → 비활성(SUSPENDED)
유효기한일 < 오늘 또는 유효개시일 > 오늘        → 기한 밖(EXPIRED)
LOCK_YN = Y                                  → 잠금(LOCKED)
그 밖                                         → 활성(ACTIVE)
```

- 관리자 비활성은 `USE_TP`, 인사 휴직은 `HR_ST` 입니다. 서로 다른 칸이므로 설정한 쪽만 해제합니다.
- 관리 구분: `IN_OUT_EMP_TP = O` 이면 수동 관리(MANUAL), 그 밖은 인사 관리(HR)입니다.
- 비밀번호 미변경: `TB_MCM_SEC_USER_PWD.LAST_PWD_CHNG_DATE` 가 비어 있으면 임시 비밀번호 상태입니다.
- 소스: `security/account/AccountState.java`

### 저장 규칙

- 저장한 계정은 삭제하지 않습니다. 화면 [행삭제]는 저장 전 새 행만 제거합니다.
- 새 계정은 `USE_TP = Y`, 잠금 없음, 임시 비밀번호(7일 뒤 23:59:59 까지), 역할그룹 없음으로 생성합니다.
- 이미 있는 사용자ID 로 새 행을 저장하면 오류 없이 건너뜁니다. 응답 건수만 줄어듭니다.
- 부서코드를 변경해 저장하면 팀 소속 줄을 오늘 날짜로 이동합니다.
- 부서코드는 MDM 마스터코드 `DEPT` 에 있어야 합니다. 새 행과 부서코드를 바꾼 행만 확인합니다(`requireDeptInMaster` :154). 부서코드를 그대로 두면 `DEPT` 에 없는 옛 코드(예: 인사 연동이 넣은 코드)도 다른 칸을 수정할 수 있습니다. 빈 부서코드는 확인하지 않습니다.
- 인사 연동은 `DEPT` 에 없는 부서코드도 받습니다. 화면은 이름 대신 코드를 표시합니다.
- 내부 외부 구분은 MDM 마스터코드 `IN_OUT_EMP_TP`(mdm V18, I 내부 · O 외부)에 있어야 합니다. 새 행과 값을 바꾼 행만 확인합니다(`requireInOutInMaster` :141). 빈 값은 확인하지 않습니다. MDM 을 조회할 수 없으면 저장하지 않습니다(`MasterCodeCheck`). 인사 연동·계정 재생성은 확인하지 않습니다.
- 화면의 내부 외부 구분 선택지도 `IN_OUT_EMP_TP` 에서 조회합니다. 조회에 실패하면 내부·외부 기본 이름을 표시합니다(`CommUserDetailForm.tsx` `useMasterCode`).
- 본인 계정은 퇴직·비활성으로 변경하거나 유효 기간 밖으로 수정할 수 없습니다(`SELF_LOCKOUT`).
- 시스템관리자가 0명이 되는 저장은 거절합니다(`LAST_SYSADMIN`).
- 한 행이라도 거절되면 같은 요청의 모든 저장을 롤백합니다.

### 시스템관리자 보호

- 민감한 그룹 = SYSADMIN 역할이나 SYSADMIN 전용 화면 퍼미션이 포함된 역할그룹입니다(`SysadminGuard.sensitiveGroups`).
- 민감한 그룹에 속한 계정의 수정·비밀번호 초기화·비활성·다시 사용·퇴직·재생성은 SYSADMIN 만 할 수 있습니다. 거절 문구는 `SYSADMIN_ONLY: …` 입니다.
- 민감한 그룹의 부여·회수·복사도 SYSADMIN 만 할 수 있습니다.
- 잠금 해제·담당 데이터 인계·인사 처리에는 이 검사를 적용하지 않습니다.
- 소스: `CommUserMngService.java` `requireSysadminForHolders` :322 · `CommUserMngSaveService.java` `requireSysadminForGroups` :702 · `csa/commPerm/SysadminGuard.java`

## 처리 흐름

### 저장

action `save` → `saveCmUser` 의 흐름입니다.

```mermaid
flowchart TD
  A["저장 요청<br/>변경 행만"] --> P1["P-01 보유자·본인 잠금 검사<br/>SYSADMIN_ONLY · SELF_LOCKOUT"]
  P1 --> S{"rowStatus"}
  S -->|inserted| P2["P-02 새 계정<br/>USER · PWD · 팀 소속 · 이력"]
  S -->|updated| P3["P-03 수정<br/>부서 바뀌면 팀 이동"]
  S -->|deleted| P4["P-04 퇴직 처리로 대신함"]
  P2 --> P5["P-05 마지막 SYSADMIN 검사<br/>cnt_save 응답"]
  P3 --> P5
  P4 --> P5
  P1 -. 거절 .-> X["BusinessException<br/>트랜잭션 전체 롤백"]
  P5 -. 거절 .-> X
```

### 퇴직

action `retire` → `UserLifecycleCore.retire` 의 흐름입니다. MDM 호출은 MCM 저장과 검사가 끝난 뒤에 합니다.

```mermaid
flowchart TD
  A["퇴직 요청<br/>사유 · 받을 사람"] --> P14["P-14 검사 · 상태 변경<br/>역할그룹 회수 · 배정 해제 · 팀 소속 종료"]
  P14 --> R{"받을 사람"}
  R -->|있음| H["P-15 MDM 인계<br/>DONE 또는 FAILED"]
  R -->|없음| Q["ERD 점유만 해제<br/>PENDING(인계 대기)"]
  H --> L["퇴직 이력<br/>인계 결과를 문구에 씀"]
  Q --> L
  P14 -. 거절 .-> X["트랜잭션 전체 롤백"]
```

## 로직 상세

- 줄 번호는 `d0f569e59` 기준입니다.
- 「소스」 줄의 메서드는 같은 줄에서 앞에 적은 파일에 있습니다. 앞에 파일이 없으면 소제목 아래 「파일:」 줄의 첫 파일에 있습니다.

### 계정 저장 P-01-P-03

파일: `CommUserMngSaveService.java`

<details open>
<summary>**P-01** 보유자·본인 잠금 검사</summary>

- **입력**: `master` 의 변경 행(`rowStatus` = inserted·updated·deleted, 옛 값 C·U·D 도 허용)
- **처리**:
  1. 수정·삭제 행의 USER_ID 중 민감한 그룹에 속한 사람이 있으면, 퍼사드가 요청자가 SYSADMIN 인지 확인합니다
  2. 로그인한 본인 행이 삭제이거나, 수정으로 유효 기간이 오늘을 벗어나면 거절합니다
  3. 수정·삭제 행이 있으면 `SysadminGuard.begin` 으로 SYSADMIN 행을 잠그고 저장 전 보유자를 조회합니다
- **출력**: 없음(통과)
- **예외**: `SYSADMIN_ONLY: 시스템관리자 권한(…)이 있는 계정의 …`, `SELF_LOCKOUT: 본인 계정은 삭제하거나 끌 수 없습니다`, 잠금 대기 초과 → `PERM_BUSY`
- **소스**: `CommUserMngService.java` `saveCmUser` :122 · `CommUserMngSaveService.java` `requireNotSelfLockout` :186 · 화면에도 같은 검사 `userSave.ts` `userSaveError`
</details>

<details>
<summary>**P-02** 새 계정</summary>

- **입력**: inserted 행
- **처리**:
  1. 같은 USER_ID 가 있으면 경고 로그만 남기고 건너뜁니다
  2. `TB_MCM_SEC_USER` 에 추가합니다. `USE_TP = Y`, `LOCK_YN = N`, 실패 횟수 0. 유효개시일이 비어 있으면 현재 시각, 기한일이 비어 있으면 9999-12-31 00:00 입니다
  3. 임시 비밀번호를 저장합니다(P-09 의 `resetToInitial`, 신규 기한)
  4. 부서가 있으면 주 팀 소속 줄을 오늘부터 추가합니다
  5. 사용자 이력 C·M 을 기록합니다
  6. 모든 행을 저장한 뒤 입력한 사번의 중복을 확인합니다(P-05)
- **출력**: 계정 1행, 비밀번호 1행, 팀 소속 0-1행, 이력 1행
- **예외**: 중복 USER_ID 는 예외가 아닙니다. 화면에는 `0건 저장 되었습니다.` 만 표시됩니다
- **소스**: `applyInsert` :315 · `UserTeamSync.ensureMain`
</details>

<details>
<summary>**P-03** 계정 수정</summary>

- **입력**: updated 행
- **처리**:
  1. 사번·이름·유효 기간·부서·이메일·내부 외부 구분은 항상 저장합니다. 사번을 바꾼 행만 중복을 확인합니다(P-05)
  2. SSO ID·사용자분류·전화·모바일·그룹 1-3·비밀번호 사용 기간 제외는 행에 칸이 있을 때만 저장합니다. 목록 행에는 이 칸이 없습니다
  3. 퇴직 상태가 아니면 팀 소속을 동기화합니다. 부서가 바뀌면 `teamSync.move`(발령과 같은 규칙, 오늘), 같으면 주 팀 줄이 없을 때만 추가합니다
- **출력**: 계정 1행 수정. 사용자 이력은 기록하지 않습니다
- **예외**: 없는 USER_ID 는 건너뜁니다
- **소스**: `applyUpdate` :361 · `ensureMainTeam` :414
</details>

### 계정 저장 P-04-P-05

파일: `CommUserMngSaveService.java`

<details>
<summary>**P-04** 삭제 행 = 퇴직</summary>

- **입력**: deleted 행. 현재 화면은 이 행을 생성하지 않습니다(`page.tsx` `handleDataChange` :591)
- **처리**: 이미 퇴직이면 건너뜁니다. 그렇지 않으면 사유 「계정 삭제」, 받을 사람 없이 P-14 를 호출합니다
- **출력**: P-14 와 같음. 담당 데이터는 인계 대기 상태로 남습니다
- **소스**: `applyDelete` :440
</details>

<details>
<summary>**P-05** 사번 중복·마지막 시스템관리자 검사·응답</summary>

- **입력**: P-01 에서 조회한 저장 전 보유자, SYSADMIN 보유자 행에 입력한 미래 유효기한일
- **처리**:
  1. 이번에 새로 입력하거나 바꾼 사번을 사용하는 계정이 둘 이상이면 거절합니다. 퇴직 계정도 포함하고, 앞뒤 공백과 대소문자는 구분하지 않습니다. 빈 사번은 확인하지 않습니다
  2. 저장 후 보유자를 다시 조회해 0명이 되거나 본인 SYSADMIN 이 빠지면 거절합니다
  3. 보유자에게 미래 기한일을 입력했으면 그 다음 날에도 보유자가 남는지 확인합니다(`verifyFutureEnd`)
- **출력**: `cnt_save` = 처리한 행 수(건너뛴 행 제외)
- **예외**: `사번이 중복되었습니다: 사번 (사용자ID …)`, `LAST_SYSADMIN: 마지막 시스템관리자는 삭제하거나 끄거나 시스템관리자 권한을 뺄 수 없습니다`
- **화면**: 성공하면 `permChange.notify()` 후 다시 조회합니다(`page.tsx` `handleSave` :722)
- **소스**: `saveCmUser` :242 · `requireEmpNoUnique` :288 · `verifySysadmin` :162
</details>

### 계정 재생성 P-06

파일: `CommUserMngSaveService.java`

<details>
<summary>**P-06** 퇴직 계정 다시 만들기</summary>

- **입력**: `master` 의 첫 행(USER_ID·USER_EMP_NO·USER_NM)
- **처리**:
  1. `HR_ST = RETIRED` 면 거절합니다. 재입사는 인사 입사 정보로 처리합니다
  2. 유효개시일 = 오늘 0시, 기한일 = 9999-12-31, `USE_TP = Y` 로 변경합니다
  3. 남은 역할그룹을 모두 회수하고(ROLL_HIS D), 잠금을 해제합니다
  4. 임시 비밀번호(신규 기한)를 저장하고, 인사 상태가 비어 있거나 재직이면 주 팀 소속을 추가합니다
  5. 사용자 이력 C·M 을 기록합니다
- **출력**: `cnt_save` 0 또는 1
- **예외**: `HR_RETIRED: ERP 인사에서 퇴직한 사람입니다. …`. 수정 행이 0건이면 오류 로그만 남기고 `cnt_save = 0` 입니다
- **화면**: 사번·사용자명·내부 외부 구분·이메일이 비어 있으면 먼저 거절합니다(`page.tsx` `handleStateAction` :758)
- **소스**: `reRegCmUser` :475 · `UserLifecycleCore.revokeRoleGroups` :319
</details>

### 역할그룹 P-07-P-08

파일: `CommUserMngSaveService.java`

<details>
<summary>**P-07** 역할그룹 붙이기·떼기</summary>

- **입력**: 보유 역할그룹 그리드의 변경 행(USER_ID·ROLE_GROUP_ID·rowStatus)
- **처리**:
  1. 행의 그룹 중 민감한 그룹이 있으면 SYSADMIN 만 통과합니다. 회수 행이 있으면 SYSADMIN 행을 잠급니다
  2. inserted: `MembershipGrants.grant` 로 상시 소속을 부여합니다. 종료된 줄은 덮어쓰고(이력 U), 시작 전(예정) 줄이 있으면 건너뜁니다
  3. deleted: `TB_MCM_SEC_USER_MAPPING` 행을 삭제합니다(이력 D)
  4. 마지막 시스템관리자 검사 후 실제로 바뀐 소속만 권한 이력 한 건으로 기록합니다(메모 `[사용자 관리] 역할 그룹 저장`)
  5. 바뀐 그룹의 역할로 `RoleChangedEvent` 를 발행합니다
- **출력**: `cnt_save`. 건너뛴 행이 있으면 `cnt_skip` · `skip_msg`(`시작 전(예정) 소속이 있어 바꾸지 않았습니다: …`)
- **예외**: `SYSADMIN_ONLY: …`, `LAST_SYSADMIN: …`
- **소스**: `saveUserRoleGrp` :536 · `publishRoleChanged` :215 · `csa/commPerm/MembershipGrants.java`
</details>

<details>
<summary>**P-08** 다른 사용자의 역할그룹 복사</summary>

- **입력**: `USER_ID`(받는 사람) · `USER_ID_COPY`(원본)
- **처리**:
  1. 원본의 현재 유효한 소속 중 받는 사람에게 없거나 종료된 소속만 선택합니다
  2. 민감한 그룹이 있으면 SYSADMIN 만 통과합니다
  3. 원본의 기간·사유를 그대로 복사합니다. 시스템관리자 그룹은 기간 없이 상시입니다
  4. 그룹마다 ROLL_HIS(A 또는 U)를 기록하고, 권한 이력 한 건(메모 `[사용자 관리] 역할 그룹 복사 — 원본 …`)을 기록한 뒤 `RoleChangedEvent` 를 발행합니다
- **출력**: `cnt_save` = 복사한 그룹 수. 바로 저장됩니다
- **예외**: 둘 중 하나라도 비어 있으면 처리하지 않고 `cnt_save = 0`
- **소스**: `saveUserRoleGrpCopy` :615 · 화면 `page.tsx` `handleRoleCopy` :990
</details>

### 비밀번호·SSO P-09-P-10

파일: `CommUserMngPasswordService.java` · `CommUserMngSsoService.java` · `CommUserMngPwdWriter.java`

<details>
<summary>**P-09** 비밀번호 초기화(한 사람)</summary>

- **입력**: `USER_ID` · `USER_EMP_NO`, `SSO_RESET_FLAG ≠ Y`
- **처리**:
  1. 대상이 민감한 그룹 보유자이면, 퍼사드가 요청자가 SYSADMIN 인지 확인합니다
  2. `resetToInitial`: 설정 `mcm.password.initial` 값의 bcrypt 해시와 SSO 해시를 저장하고, 마지막 변경일을 비우고, 임시 만료일을 오늘 23:59:59 로 저장합니다
  3. 비밀번호 이력(INIT)과 사용자 이력(P·M)을 기록합니다
- **출력**: `cnt_save` · `INIT_PWD`(평문 임시 비밀번호) · `INIT_PWD_USER_ID`. 평문은 응답으로만 반환하고 로그에 기록하지 않습니다
- **화면**: 이메일이 없거나 라디오가 Yes 가 아니면 허용하지 않습니다. 응답 평문을 창에 표시하고 복사할 수 있게 합니다
- **소스**: `CommUserMngPasswordService.java` `initPwd` :47 · `CommUserMngPwdWriter.java` `resetToInitial` :72 · `CommUserMngService.java` `pwdinit` :209 · 화면 `page.tsx` `handlePwdReset` :904
</details>

<details>
<summary>**P-10** SSO 비밀번호 일괄 초기화</summary>

- **입력**: `SSO_RESET_FLAG = Y` 와 `master` = 화면 목록에 조회된 모든 행
- **처리**:
  1. 퍼사드가 목록 전체에 대해 민감한 그룹 보유자 검사를 합니다
  2. 행마다 SSO 해시만 다시 저장합니다. 비밀번호 행이 없으면 새로 생성합니다
- **출력**: `cnt_save` 만. 평문은 반환하지 않습니다
- **예외**: 목록에 민감한 그룹 보유자가 한 명이라도 있으면, SYSADMIN 이 아닌 사람의 요청은 전체가 거절됩니다
- **주의**: 사용자 이력을 기록하지 않습니다. 대상은 서버 전체가 아니라 요청에 포함된 행입니다
- **소스**: `CommUserMngSsoService.java` `resetSsoPwd` :43 · `CommUserMngPwdWriter.java` `upsertUserPwd` :97
</details>

### 잠금·비활성·다시 사용 P-11-P-13

파일: `UserLifecycleCore.java`(본문) · `CommUserMngLifecycleService.java`(사유 검사·응답)

<details>
<summary>**P-11** 잠금 해제</summary>

- **입력**: `USER_ID`
- **처리**: `LOCK_YN = N`, `LOCK_AT` 비움, `LOCK_CNT`·`PWD_FAIL_COUNT` 0. 비밀번호는 변경하지 않습니다. 이력 L·M, 계정 상태 캐시 비움
- **출력**: `cnt_save = 1`
- **예외**: `NOT_LOCKED: 잠긴 계정이 아닙니다`, `USER_NOT_FOUND: 사용자를 찾을 수 없습니다`
- **소스**: `unlock` :123
</details>

<details>
<summary>**P-12** 관리자 비활성</summary>

- **입력**: `USER_ID` · `REASON`(필수). 화면은 MDM 마스터코드 `SUSPEND_RSN` 에서 사유를 선택하고 이름 글자를 보냅니다. 「기타」(`ETC`)는 입력한 글자를 보냅니다
- **처리**:
  1. 본인이면 거절합니다. 퇴직이거나 이미 `USE_TP = N` 이면 거절합니다
  2. SYSADMIN 행을 잠그고 `USE_TP = N` 으로 변경한 뒤 마지막 시스템관리자를 검사합니다
  3. 이력 S·M(「비활성: 사유」), 계정 상태 캐시 비움, MDM 의 ERD 점유 해제(실패해도 진행)
- **출력**: `cnt_save = 1`. 역할그룹과 담당 데이터는 유지합니다
- **예외**: `비활성 사유를 고르세요`, `SELF_LOCKOUT: 본인 계정은 비활성화하거나 퇴직 처리할 수 없습니다`, `ALREADY_RETIRED: …`, `ALREADY_SUSPENDED: …`, `LAST_SYSADMIN: …`
- **소스**: `suspend` :143 · `CommUserMngLifecycleService.java` `suspend` :42
</details>

<details>
<summary>**P-13** 다시 사용</summary>

- **입력**: `USER_ID`
- **처리**: `USE_TP = N` 일 때만 `Y` 로 변경합니다. 인사 휴직(`HR_ST = LEAVE`)은 유지합니다. 이력 A·M, 캐시 비움
- **출력**: `cnt_save = 1` · `HR_LEAVE_REMAINS`(Y 면 인사 휴직이 남아 로그인 불가)
- **예외**: `ALREADY_RETIRED: 퇴직한 계정은 「계정 재생성」으로 되돌립니다`, `HR_LEAVE: 인사 휴직은 인사 복직 정보가 오면 풀립니다`, `NOT_SUSPENDED: 비활성 계정이 아닙니다`
- **소스**: `resume` :168
</details>

### 퇴직 P-14-P-15

파일: `UserLifecycleCore.java`

<details>
<summary>**P-14** 퇴직 검사·상태 변경·회수</summary>

- **입력**: `USER_ID` · `REASON`(필수, MDM 마스터코드 `RETIRE_RSN` 의 이름 글자 + 메모. 「기타」(`ETC`)는 메모만) · `TO_USER_ID`(받을 사람, 비우면 인계 대기)
- **처리**:
  1. 관리자 처리이면 본인 계정은 거절합니다. 이미 퇴직이면 거절합니다. 단, ERP 인사 퇴직이면서 `HR_ST` 가 아직 RETIRED 가 아니면 진행합니다
  2. 받을 사람이 있으면 본인이 아닌지, 상태가 활성·잠금인지 확인합니다
  3. SYSADMIN 행을 잠그고 유효기한일 = 오늘 0시, `USE_TP = N` 으로 저장합니다. 인사 퇴직이면 `HR_ST = RETIRED` 도 저장합니다
  4. 역할그룹을 모두 삭제하고 ROLL_HIS D 를 기록한 뒤 `RoleChangedEvent` 를 발행합니다
  5. 사용자 쿼리 배정(`TB_MCM_USRQ_ASSIGN`)을 삭제하고, 팀 소속 줄을 그날 끝으로 종료합니다. 회수한 역할그룹과 종료한 팀 소속(팀 표준이 있는 팀)은 권한 이력 한 건으로 기록합니다
  6. 마지막 시스템관리자를 검사하고 계정 상태 캐시를 비웁니다
- **출력**: `ROLE_GROUP_CNT` · `ASSIGN_CNT`
- **예외**: `퇴직 사유를 고르세요`, `SELF_LOCKOUT: …`, `ALREADY_RETIRED: 이미 퇴직한 계정입니다`, `퇴직자 본인에게는 넘길 수 없습니다`, `받을 사람이 활성 계정이 아닙니다`, `LAST_SYSADMIN: 마지막 시스템관리자는 비활성화하거나 퇴직 처리할 수 없습니다. …`
- **소스**: `retire` :231 · `revokeRoleGroups` :319 · `UserTeamSync.retire`
</details>

<details>
<summary>**P-15** MDM 인계·퇴직 이력</summary>

- **입력**: P-14 를 통과한 계정, 받을 사람
- **처리**:
  1. 받을 사람이 있으면 MDM 에 인계를 요청합니다. 성공 `DONE`, 실패 `FAILED`, 연결 빈이 없으면 `PENDING`
  2. 받을 사람이 없으면 ERD 점유만 해제하고 `PENDING` 입니다
  3. 인계 결과에 따라 퇴직 이력 R 을 기록합니다(「· 인계: 받을 사람」, 「· 인계 실패(…) · 인계 대기」, 「· 인계 대기」)
- **출력**: `HANDOVER_ST` · `HANDOVER_MSG` · `HANDOVER_ITEMS`(KIND·KIND_NM·CNT·SKIPPED)
- **예외**: MDM 실패가 있어도 퇴직은 진행합니다. 퇴직 이력 저장이 실패하면 퇴직은 롤백되지만, MDM 쪽 인계는 이미 완료된 상태로 남습니다
- **소스**: `handoverToMdm` :347 · `releaseOnly` :369 · `handoverNote` :277
</details>

### 인계 P-16

<details>
<summary>**P-16** 나중에 인계</summary>

- **입력**: `USER_ID`(넘기는 사람) · `TO_USER_ID`(필수)
- **처리**: 같은 사람이거나 받을 사람이 활성·잠금 상태가 아니면 거절합니다. MDM 인계를 호출하고 `DONE` 일 때만 이력 H·M 을 기록합니다. MCM 칸은 변경하지 않습니다
- **출력**: `cnt_save = 1` · `HANDOVER_ST` · `HANDOVER_MSG` · `HANDOVER_ITEMS`
- **예외**: `받을 사람을 고르세요`, `같은 사람에게는 넘길 수 없습니다`, `받을 사람이 활성 계정이 아닙니다`
- **소스**: `UserLifecycleCore.java` `handover` :300 · `CommUserMngLifecycleService.java` `handover` :74
</details>

### ERP 인사 연동 P-17-P-18

파일: `HrEventProcessor.java` · `CommUserMngHrService.java`

<details>
<summary>**P-17** 인사 정보 한 건 처리</summary>

- **입력**: `TB_MCM_SEC_HR_EVT` 한 행. 한 건 = 트랜잭션 한 건(`REQUIRES_NEW`)
- **처리**:
  1. 발령일이 오늘 이후이면 WAIT 로 둡니다
  2. 사번으로 계정을 찾습니다. 둘 이상이면 FAIL, 없으면 입사는 HOLD(계정 생성 대기), 나머지는 FAIL 입니다
  3. 외부 계정(`IN_OUT_EMP_TP = O`)은 SKIP 입니다
  4. 구분별: 입사 = `HR_ST = ACTIVE` 로 연결, 휴직 = `HR_ST = LEAVE`, 복직 = `ACTIVE`, 퇴직 = P-14(받을 사람 없음, 팀 소속은 발령일 끝), 부서 이동 = 부서·팀 소속 변경(역할그룹은 그대로), 정보 = 이름·이메일·전화 변경
  5. 이미 같은 상태면 SKIP 입니다. 같은 이벤트를 두 번 수신해도 결과가 같습니다
- **출력**: `PROC_ST`(DONE·SKIP·FAIL·HOLD·WAIT) · `PROC_MSG`(500자에서 자름) · `TRY_CNT + 1`
- **예외**: 처리 중 예외가 발생하면 그 건의 저장을 모두 롤백하고, `markFailed` 가 새 트랜잭션으로 FAIL 을 기록합니다
- **주의**: 퇴직 대상이 마지막 시스템관리자이면 `HR_ST = RETIRED`(로그인만 차단)로 두고 FAIL(`LAST_SYSADMIN: …`)로 기록합니다
- **소스**: `HrEventProcessor.java` `processOne` :77 · `handle` :104 · `retire` :164 · `move` :188 · `markFailed` :91
</details>

<details>
<summary>**P-18** 자동 처리·다시 처리·계정 만들기</summary>

- **자동 처리**: 예약 작업 `mcm.hrEventProcess`(`HrEventJob.java`)가 WAIT·FAIL 건을 처리합니다. FAIL 은 시도 5회(`MAX_AUTO_TRY` :46) 미만만 자동으로 재처리합니다
- **다시 처리**(`retryHrEvt`): 쉼표로 구분한 `EVT_ID` 를 한 건씩 P-17 로 처리하고 `ds_hrResult`(EVT_ID·PROC_ST·PROC_MSG)를 반환합니다. 시도 횟수 제한이 없습니다
- **계정 만들기**(`regHrEvtUser`): HOLD·입사 건만 가능합니다. 관리자가 지정한 사용자ID 로 계정을 생성합니다. 이름·부서·연락처는 인사 값, 내부(I), `HR_ST = ACTIVE`, 임시 비밀번호(신규 기한), 역할그룹 없음, 팀 소속은 발령일부터입니다. 응답에 `INIT_PWD` 가 포함됩니다
- **예외**: `HR_EVT_NOT_FOUND: …`, `NOT_HOLD: 계정 생성 대기 건이 아닙니다`, `사용자 아이디를 입력하세요`, `이미 있는 사용자 아이디입니다`, `이 사번을 쓰는 계정이 이미 있습니다`
- **소스**: `CommUserMngHrService.java` `processPending` :109 · `retry` :120 · `createAccount` :180 · 화면 `HrEvtModal.tsx`
</details>

## 조회 동작

| action | 메서드(`CommUserMngQueryService.java`) | 조회 대상 | 처리 내용 |
|---|---|---|---|
| `search` | `searchCmUser` :84 | SEC_USER, MDM `DEPT`, USER_PWD, 로그인 이력, USER_HIS | 검색어(사용자ID·사번·이름 앞부분 일치)로 조회한 뒤 상태·관리 구분·비밀번호 미변경·퇴직자 담당 데이터로 필터링합니다. 목록 칸만 반환합니다 |
| `search`(`detailUSERID`) | `searchCmUserDetail` :148 | 같음 | 한 사람의 모든 칸. 행을 선택할 때 상세 폼이 호출합니다 |
| `searchUserRoleGrp` | `searchUserRoleGrp` :385 | USER_MAPPING, ROLEGROUP | 직접 부여받은 역할그룹. 기간으로 필터링하지 않습니다. 팀 표준 소속은 조회되지 않습니다 |
| `searchRoleGrp` | `searchRoleGrp` :424 | ROLEGROUP, USER_MAPPING | 사용 중이고 기간 안이며 아직 소속이 없는 역할그룹 |
| `searchDeptLov` | `searchDeptLov` :486 | MDM `DEPT` | 부서 찾기 창. 코드 앞부분·이름 포함 일치, 마스터코드 순서. MDM 을 조회할 수 없으면 오류 |
| `searchActiveUserLov` | `searchActiveUserLov` :519 | SEC_USER | 받을 사람 찾기. 활성·잠금만, 앞부분 일치, 200건 넘으면 `LOV_TRUNCATED = Y` |
| `searchOwned` | `CommUserMngLifecycleService.searchOwned` :88 | MDM | 한 사람의 담당 데이터 건수(`ds_owned`) |
| `searchRetirePreview` | `CommUserMngLifecycleService.retirePreview` :103 | USER_MAPPING, USRQ_ASSIGN, MDM | 퇴직 창의 회수·해제 건수. 데이터를 변경하지 않습니다 |
| `searchHrEvt` | `CommUserMngHrService.search` :149 | HR_EVT | 처리 상태로 필터링. 비어 있으면 FAIL·HOLD·WAIT |

- 목록 행에는 상태 칸(`USER_ST`·`USER_ST_NM`·`ST_RSN`·`MANAGE_TP`·`PWD_TEMP_YN`·`LAST_LOGIN_AT`)이 붙습니다. 비활성·퇴직 사유는 가장 최근 S·R 이력에서 조회합니다.
- 「퇴직자가 담당인 데이터만」은 퇴직 상태이면서 MDM 담당 건수가 1 이상인 사람만 표시합니다. MDM 을 조회하지 못하면 필터링하지 않고 `OWNED_ERROR` 를 붙입니다.

## 데이터

### TB_MCM_SEC_USER 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 사용처 |
|---|---|---|---|
| `USER_ID` PK | 사용자ID | 30 | 로그인 ID. 새 행에서만 입력 |
| `USER_EMP_NO` | 사번 | 10 | 인사 연동 맞춤 키(계산) |
| `USER_NM` · `SSO_ID` | 사용자명 · SSO ID | 30 · 30 | - |
| `START_ACTIVE_DATE` · `END_ACTIVE_DATE` | 유효개시일 · 유효기한일 | timestamp(6) | 상태 계산(계산) |
| `USE_TP` | (상태로 보임) | 1 | N = 관리자 비활성·퇴직(계산) |
| `HR_ST` | (상태로 보임) | 10 | ACTIVE·LEAVE·RETIRED(계산) |
| `LOCK_YN` · `LOCK_AT` · `LOCK_CNT` · `PWD_FAIL_COUNT` | (상태로 보임) | 1 · ts · 수 · 수 | 비밀번호 실패 잠금(계산) |
| `DEPT_CD` | 부서코드 | 10 | 팀 소속·팀 표준 권한 |
| `IN_OUT_EMP_TP` | 내부 외부 구분 | 1 | MDM 마스터코드 `IN_OUT_EMP_TP`. O = 수동 관리, 인사 연동 제외 |
| `EMAIL` | 이메일 | 30 | 비밀번호 초기화 전제(화면 검사) |
| `TEL_NO` · `MOBILE_TEL_NO` | 전화 번호 · 모바일번호 | 15 · 15 | - |
| `USER_CATEGORY_CD` | 사용자분류코드 | 10 | - |
| `GROUP_ID1-3` | (화면 칸 없음) | 50 | 옛 칸. 전달받은 값만 저장 |
| `PWD_EXPIRY_EXEMPT_YN` | 비밀번호 사용 기간 제외 | 1 | 비밀번호 만료 제외 |

- 길이 근거: `V1__baseline.sql`(:375 TB_MCM_SEC_USER, char 단위), `V24__user_lifecycle.sql`(상태 칸), `entity/SecUser.java`.

### 함께 쓰는 테이블

- `TB_MCM_SEC_USER_PWD`: 비밀번호·SSO 해시, `LAST_PWD_CHNG_DATE`(비면 임시), `TEMP_PWD_EXPIRATION_DATE`
- `TB_MCM_SEC_USER_MAPPING`: 사람 × 역할그룹 소속(기간·사유)
- `TB_MCM_SEC_USER_TEAM`: 사람 × 팀 소속 줄(MAIN·이전 팀, 기간, 발령 EVT_ID). `UserTeamSync` 가 저장합니다
- `TB_MCM_SEC_HR_EVT`: 수신한 인사 정보와 처리 결과(EVT_ID 40, EMP_NO 10, PROC_MSG 500)
- `TB_MCM_SEC_USER_HIS`: 사용자 이력. PROC_TYPE = C 생성 · U 수정 · L 잠금 해제 · S 비활성 · A 다시 사용 · R 퇴직 · H 인계 · P 비밀번호 초기화, PROC_CASE = M 관리자 · H 인사
- `TB_MCM_SEC_USER_ROLL_HIS`: 역할그룹 이력. RESP_GBN = A 추가 · U 덮어씀 · D 회수. 조회하는 화면은 없습니다
- `TB_MCM_SEC_PERM_HIS` · `TB_MCM_SEC_PERM_HIS_DTL`: 권한 이력. 역할그룹 변경·복사·회수와 팀 소속 변경(팀 표준이 있는 팀)을 기록합니다. 권한 작업대 [이력]에서 조회합니다
- `TB_MCM_SEC_USER_PWD_HIS`: 비밀번호 이력(INIT)
- `TB_MCM_USRQ_ASSIGN`: 사용자 쿼리 배정. 퇴직 시 삭제합니다
- 내부 외부 구분·퇴직 사유·비활성 사유: MDM 마스터코드 `IN_OUT_EMP_TP`·`RETIRE_RSN`·`SUSPEND_RSN`(mdm V18, 보호 코드). 고정 값은 I·O 와 두 사유의 `ETC`(기타)입니다
- 부서 이름·찾기: MDM 마스터코드 `DEPT`(mdm V17, 상위 부서 = ATTR01). 옛 `TB_MCM_DEPT_INFO` 는 mcmapuser V48 에서 삭제했습니다. `DEPT` 에 없는 부서코드는 이름 대신 코드를 표시합니다

## 런타임

1. 상태를 변경하는 저장(잠금 해제·비활성·다시 사용·퇴직·인사 처리)은 `AccountStatusCache.invalidate` 를 호출합니다. 같은 서버의 다음 요청부터 세션이 차단되거나 해제됩니다.
2. 역할그룹이 바뀌면 `RoleChangedEvent` 로 `UserPermCache` 를 비웁니다. 팀 소속이 바뀌면 `UserTeamSync` 가 커밋 후 같은 이벤트를 발행합니다.
3. 두 캐시 모두 수명 10분이며, 인스턴스마다 별도입니다. 다른 인스턴스는 최대 10분 늦게 반영됩니다.
4. MDM 호출은 `DefaultUserOwnershipClient` 가 `cactus.mdm.base-url` 의 `/internal/mdm/userOwnership/{summary|handover|releaseClaims}` 로 요청합니다. 호출 키의 설정 이름은 `cactus.mdm.client-key` 입니다.
5. `cactus.mdm.base-url` 이 비어 있으면 MDM 호출은 처리 없이 빈 결과를 반환합니다. 담당 데이터가 0건으로 표시되고 인계는 `DONE` 이 됩니다.
6. ERD 점유는 해제에 실패해도 만료 시각이 되면 자동으로 해제됩니다.

## 처음 값과 배포

- 임시 비밀번호 값은 설정 `mcm.password.initial` 하나입니다. 신규·재생성 기한 일수는 `mcm.password.new-user-temp-days` 입니다(`McmPasswordProperties`). 값은 문서에 기록하지 않습니다.
- 예약 작업 `mcm.hrEventProcess` 는 최초 등록 시에만 기본 일정을 입력합니다. 일정·사용 여부는 예약 작업 관리 화면에서 변경합니다.
- ERP 인사 정보 수신 메서드(`CommUserMngHrService.receive` :77)는 아직 호출하는 곳이 없습니다. 연동 방식이 정해지면 수신부가 이 메서드를 호출합니다. 그 전에는 인사 목록이 비어 있습니다.
- 허용 값 처음 값은 `scripts/perm/obj-perm.generated.json` 의 `commUserMng` 입니다.

### 관련 Flyway

위치: `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser`

| 파일 | 내용 |
|---|---|
| `V1__baseline.sql` | TB_MCM_SEC_USER 등 생성 |
| `V24__user_lifecycle.sql` | 잠금·인사 상태·비밀번호 사용 기간 제외 칸, 임시 비밀번호·비밀번호 이력, 인사 정보 표 |
| `V25__user_retire_preview_perm.sql` | 퇴직 미리 보기·받을 사람 찾기 허용 값 |
| `V34__perm_team_std.sql` | 팀 표준·팀 소속 |
| `V36__user_role_copy_menu_off.sql` | 옛 「사용자 권한 일괄 등록」 메뉴를 사용 안 함으로 변경 |

## 장애 대응

### 로그인이 안 될 때 볼 순서

1. 이 화면에서 그 사람의 「상태」와 사유를 확인하세요.
2. 잠금이면 [잠금 해제]를, 비활성이면 사유를 확인하고 [다시 사용]을 사용하세요.
3. 비활성인데 [다시 사용]이 없으면 인사 휴직(`HR_ST = LEAVE`)입니다. 인사 복직 정보를 기다리거나 인사 연동 목록을 확인하세요.
4. 기한 밖이면 유효기한일을 수정해 저장하세요.
5. 비밀번호 미변경이면 임시 만료일(`TEMP_PWD_EXPIRATION_DATE`)이 지났는지 확인하세요. 지났으면 다시 초기화합니다.
6. 방금 해제했는데 로그인이 안 되면 다른 인스턴스의 계정 상태 캐시(최대 10분)를 의심하세요.

### 권한이 바로 바뀌지 않을 때

- 역할그룹을 저장했는지 확인하세요. 상단 [저장]은 역할그룹을 저장하지 않습니다.
- `skip_msg` 가 표시되면 그 그룹에 시작 전(예정) 소속이 있습니다. 권한 작업대에서 수정하세요.
- 팀 표준으로 부여받은 권한은 이 화면에 표시되지 않습니다. 팀 표준 화면을 확인하세요.

### 거절 문구

| 문구 | 원인 | 조치 |
|---|---|---|
| `0건 저장 되었습니다.` | 새 행의 사용자ID 가 이미 있음 | 그 ID 를 조회해 확인. 다른 ID 사용 |
| `SYSADMIN_ONLY: …` | 민감한 그룹 보유자·그룹을 변경하려 함 | 시스템관리자에게 요청 |
| `SELF_LOCKOUT: …` | 본인 계정을 비활성화하거나 기간 밖으로 수정 | 다른 관리자에게 요청 |
| `부서 기준 정보(MDM 마스터코드 DEPT)에 없는 부서입니다: …` | 새 부서코드가 `DEPT` 에 없음 | MDM 마스터코드 화면에서 `DEPT` 에 부서를 추가 |
| `부서 기준 정보(MDM 마스터코드 DEPT)를 읽을 수 없습니다. 잠시 뒤 다시 하세요.` | MDM 연결 장애·캐시 꺼짐 | MDM 상태를 확인하고 다시 저장 |
| `사번이 중복되었습니다: …` | 입력한 사번을 다른 계정이 사용 중(퇴직 계정 포함). 저장한 행 모두 취소됨 | 메시지의 사용자ID를 조회해 사번을 정리하고 다시 저장 |
| `LAST_SYSADMIN: …` | 마지막 시스템관리자를 제거 | 다른 시스템관리자를 먼저 지정 |
| `PERM_BUSY` | 다른 권한 저장과 겹쳐 잠금 대기 초과 | 잠시 후 다시 저장 |
| `HR_RETIRED: …` | 인사 퇴직자를 재생성하려 함 | 인사 입사 정보로 처리 |
| `받을 사람이 활성 계정이 아닙니다` | 받을 사람이 비활성·퇴직·기한 밖 | 활성 사용자로 다시 선택 |
| `HANDOVER_ST = FAILED` | MDM 호출 실패 | MDM 상태 확인 후 [담당 데이터 인계] |
| `OWNED_ERROR` · 배지 `담당 데이터 확인 못 함` | MDM 을 조회하지 못함 | `cactus.mdm.*` 설정·MDM 기동 확인 |

### 인사 연동 실패

| `PROC_MSG` | 원인 | 조치 |
|---|---|---|
| `같은 사번을 쓰는 계정이 n개입니다` | 사번 중복 | 계정 사번을 정리하고 [다시 처리] |
| `사번에 맞는 계정이 없습니다` | 입사가 아닌데 계정 없음 | 계정을 생성하거나 사번을 수정 |
| `계정 생성 대기 …` | 입사인데 계정 없음(HOLD) | 「새 사용자 ID」를 입력하고 [계정 만들기] |
| `부서 코드가 비어 있습니다` | 부서 이동 건에 부서 없음 | ERP 값을 확인 |
| `LAST_SYSADMIN: 마지막 시스템관리자라 로그인만 막았습니다. …` | 퇴직자가 유일한 시스템관리자 | 다른 시스템관리자 지정 후 [다시 처리] |

- FAIL 은 5회까지 자동으로 재처리합니다. 그 뒤에는 [다시 처리]로만 처리할 수 있습니다.

## 확인 필요

소스 확인 중 발견한 불일치입니다. 수정하지 않고 기록만 합니다.

- **입력 길이**: 화면 입력 제한이 DB(char 단위)보다 깁니다. 사용자ID 90 ↔ 30(`CommUserDetailForm.tsx:387`, `V1__baseline.sql:376`), SSO ID 90 ↔ 30(:412, :378), 사용자명 90 ↔ 30(:425, :379), 이메일 300 ↔ 30(:505, :385), 전화·모바일 90 ↔ 15(:517·:529, :386-387). 초과하면 저장 시 DB 오류가 발생할 수 있습니다. 실측하지 않았습니다.
- **부서코드 필수**: 상세 폼은 필수 표시입니다(`CommUserDetailForm.tsx:455`, `user.md` 「부서코드는 반드시 입력합니다」). 저장 전 검사(`userSave.ts` `USER_REQUIRED`)는 부서를 검사하지 않습니다. 서버는 값이 있을 때 `DEPT` 에 있는지만 확인하고(`requireDeptInMaster` :154) 빈 부서는 허용합니다(`CommUserMngSaveService.java:331`).
- **중복 사용자ID**: 서버는 오류 없이 건너뜁니다(`CommUserMngSaveService.java:318-321`). 화면에는 `0건 저장 되었습니다.` 만 표시되어 원인을 알기 어렵습니다.
- **중복 사번 데이터**: 저장할 때 중복을 거절하지만(`requireEmpNoUnique`), 2026-12-15 전에 이미 중복된 계정은 그대로 남아 있습니다. `USER_EMP_NO` 에 유일 제약이 없어 두 사람이 같은 순간에 같은 사번을 저장하면 둘 다 저장될 수 있습니다. 중복이 있으면 인사 연동이 그 사번 건을 FAIL 로 기록합니다(`HrEventProcessor.java:110`). `ds_mainAll`(중복 검증용, `CommUserMngQueryService.java:129-135`)은 화면에서 사용하지 않습니다.
- **재생성 상태 검사**: 화면은 퇴직 상태에서만 [계정 재생성]을 표시합니다(`userState.ts:113-117`). 서버 `reRegCmUser`(`CommUserMngSaveService.java:475`)는 인사 퇴직만 거절하고 다른 상태는 거절하지 않습니다. 활성 계정에 직접 호출하면 역할그룹이 모두 회수됩니다.
- **재생성 실패를 알리지 않음**: 수정 행이 0건이면 오류 로그만 남기고 `cnt_save = 0` 입니다(`CommUserMngSaveService.java:492-494`). 주석의 「사용자 정보 업데이트에 실패했습니다」는 화면에 표시되지 않습니다.
- **계정 상태 캐시**: `AccountStatusCache` 주석에는 재생성도 캐시를 비운다고 기록되어 있습니다(`security/account/AccountStatusCache.java` 클래스 주석). `CommUserMngSaveService` 는 이 캐시를 사용하지 않으므로, 재생성·유효 기간 수정 후 같은 서버에서도 최대 10분간 이전 상태가 남을 수 있습니다.
- **SSO 확인 문구**: `전체 사용자의 SSO 비밀번호를 …`(`page.tsx:925`)로 확인을 받지만, 실제 대상은 목록에 조회된 행입니다(`page.tsx:935`).
- **옛 코드**: 화면 `api.ts` 의 `regCmUser`(:191)는 호출하는 곳이 없습니다. BPMN 의 `regCmUser`·`deleteCmUser`·`commonUserDept` 분기는 화면에서 호출하지 않지만 허용 값에 남아 있습니다(`obj-perm.generated.json:186-`).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `…/commUserMng/page.tsx` | 조회조건·목록·저장·역할그룹·비밀번호 |
| 화면 | `…/commUserMng/CommUserDetailForm.tsx` | 상세 폼, 상태 버튼, 초기화 라디오 |
| 화면 | `…/commUserMng/UserStateModals.tsx` · `userState.ts` | 상태 창, 상태별 버튼 |
| 화면 | `…/commUserMng/HrEvtModal.tsx` | ERP 인사 연동 창 |
| 화면 | `…/commUserMng/userSave.ts` · `detailUtils.ts` · `api.ts` | 저장 검사·호출 |
| 서비스 | `…/services/csa/commUserMng/commUserMng.bpmn` | action 분기 |
| 서비스 | `CommUserMngService.java` | 퍼사드, SYSADMIN 보유자 검사 |
| 서비스 | `CommUserMngQueryService.java` · `CommUserMngSaveService.java` | 조회, 저장·역할그룹 |
| 서비스 | `CommUserMngPasswordService.java` · `CommUserMngSsoService.java` · `CommUserMngPwdWriter.java` | 비밀번호·SSO |
| 서비스 | `UserLifecycleCore.java` · `CommUserMngLifecycleService.java` | 계정 상태·퇴직·인계 |
| 서비스 | `CommUserMngHrService.java` · `HrEventProcessor.java` · `HrEventJob.java` | 인사 연동 |
| 서비스 | `UserTeamSync.java` · `CommUserMngHisWriter.java` | 팀 소속 줄, 이력 |
| 모델 | `…/mcm/entity/SecUser.java` · `SecHrEvt.java` · `security/account/AccountState.java` | 테이블 매핑, 상태 계산 |
| 권한 | `…/csa/commPerm/SysadminGuard.java` · `MembershipGrants.java` | 시스템관리자 보호, 소속 부여 |
| 시험 | `mcm-core/src/test/…/csa/commUserMng/service/*Test.java` · 화면 `*.test.ts` | 저장·상태·SSO·팀 소속·SYSADMIN 보호 |
