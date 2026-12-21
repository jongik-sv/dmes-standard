---
이름: 역할 그룹 관리 처리 흐름·저장 규칙
설명: 역할 그룹 저장·삭제 규칙, 역할 추가·제외, 장애 대응을 설명합니다
찾는 말: [역할 그룹 저장 규칙, 역할 그룹 삭제 안 됨, 0건 저장, PERM_DUP_ID, PERM_FORBIDDEN, PERM_TEAM_STD_SENSITIVE, LAST_SYSADMIN, SYSADMIN_ONLY, PERM_BUSY, RoleChangedEvent, SysadminGuard, cnt_skip]
---

# 역할 그룹 관리 IT 담당자 안내

역할 그룹 관리 화면의 저장 규칙, 역할 추가·제외 처리, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 역할 그룹 관리 · `mcm:csa/commRoleGrpMng` · 공통관리 > 권한관리 |
| OASIS 서비스 | `/api/mcm/oasis/commRoleGrpMng/{action}` |
| 동작 | `search` · `save` · `searchCmRoleGrpMap` · `saveCmRoleGrpMap` · `searchCmRole` · `searchCmRoleGrpMenu`(화면에서 호출하지 않음) · `cancel`(화면 버튼 키, 서버 호출 없음) |
| BPMN | `src/backend/mcm/api/src/main/resources/services/csa/commRoleGrpMng/commRoleGrpMng.bpmn` |
| 서비스 빈 | `commRoleGrpMngService` → `CommRoleGrpMngService.java` (action `search` → `searchCmRoleGrp`, `save` → `saveCmRoleGrp`, 나머지는 이름 같음) |
| 주 테이블(저장) | `MCMAPUSER.TB_MCM_SEC_ROLEGROUP` · `TB_MCM_SEC_ROLEGROUP_MAPPING` · 이력 `TB_MCM_SEC_PERM_HIS` · `TB_MCM_SEC_PERM_HIS_DTL` |
| 함께 조회하는 테이블 | `TB_MCM_SEC_ROLE` · `TB_MCM_SEC_USER_MAPPING` · `TB_MCM_SEC_DEPT_ROLEGROUP` · `TB_MCM_SEC_USER_TEAM` · `TB_MCM_SEC_ROLE_PERM` |
| 트랜잭션 | BPMN 한 번 = 트랜잭션 한 번(OASIS `SpringTransactionHandler`). 서비스에 `@Transactional` 없음 |
| 줄 번호 기준 | `f33407534` |

## 업무 목적

- 역할(화면별 퍼미션 묶음)을 다시 묶어 역할 그룹을 만듭니다. 사람·팀에는 역할이 아니라 역할 그룹을 부여합니다.
- 권한 연결 구조는 사람 → 역할 그룹 → 역할 → 퍼미션입니다. 이 화면은 가운데 두 단계(그룹 행, 그룹-역할 연결)를 담당합니다.
- 그룹을 비활성화하거나 역할을 제외하면, 그 그룹을 부여받은 모든 사람의 권한이 저장 즉시 줄어듭니다.

| 상황 | 처리 내용 | 다음 화면 |
|---|---|---|
| 새 직무 권한 묶음 | 그룹 생성 → 역할 추가 | 사용자 관리, 팀 기본 권한 |
| 직무 권한 변경 | 그룹에 역할 추가·제외 | - |
| 그룹 폐기 | 사용 안 함, 또는 역할·부여받은 사람을 모두 제외한 뒤 삭제 | 사용자 관리, 팀 기본 권한 |
| 기간 지정 부여, 영향 미리 보기 | 이 화면이 아닌 권한 작업대 | 권한 작업대 |

## 핵심 규칙

### 저장 규칙

`saveCmRoleGrp` :250 가 아래 규칙을 검사합니다.

- 같은 ID 의 새 행은 오류 없이 건너뜁니다(`cnt_merge` 0). 대소문자만 다른 ID 는 `PERM_DUP_ID` 로 거절합니다.
- 새 ID 는 30자까지입니다(DB 컬럼 길이, 글자 수 기준). 넘으면 `ROLE_GROUP_ID_TOO_LONG` 으로 거절합니다. 화면 입력도 30자입니다.
- 삭제는 세 가지를 확인합니다.
  - 팀 표준(`TB_MCM_SEC_DEPT_ROLEGROUP`)에 사용 중이면 거절합니다.
  - 개인 소속(`TB_MCM_SEC_USER_MAPPING`)이나 역할 연결이 1건이라도 있으면 오류 없이 건너뜁니다.
  - 둘 다 0건일 때만 삭제합니다.
- 역할이 포함된 그룹도 이름·설명·사용 여부·기간은 수정할 수 있습니다(삭제만 거절).
- 시스템관리자 권한이 포함된 그룹의 수정·삭제는 시스템관리자만 할 수 있습니다(`SYSADMIN_ONLY`).
- 저장 결과 활성 시스템관리자가 0명이 되거나 본인의 시스템관리자 권한이 없어지면 거절합니다.
- 거절(`BusinessException`)하면 트랜잭션 전체를 롤백합니다. 건너뛴 행은 거절로 보지 않습니다.

### 변경 이력

- 그룹 저장과 역할 추가·제외는 실제로 바뀐 것만 이력에 기록합니다. 권한 작업대 [이력]에서 조회합니다.
- 메모는 `[역할 그룹 관리] 그룹 저장`·`[역할 그룹 관리] 그룹의 역할 저장` 입니다. 사람 수는 계산하지 않습니다(`-1`, 화면에는 `-`).
- 저장과 같은 트랜잭션입니다. 저장이 취소되면 이력도 남지 않습니다.
- 소스: `csa/commPerm/PermHistoryWriter.java`

### 역할 추가·제외 규칙

`saveCmRoleGrpMap` :407 이 아래 규칙을 검사합니다.

- 이미 있는 연결 추가, 없는 연결 제외, 빈 키 행은 건너뛰고 `cnt_skip` 에 집계합니다.
- 시스템관리자 역할(`SYSADMIN`, `ROLE_SYSADMIN`)은 기한 있는 소속이 남은 그룹에 추가할 수 없습니다.
- 팀 표준에 사용하는 그룹에는 민감 역할을 추가할 수 없습니다.
  - 민감 역할 = 시스템관리자 역할, 또는 시스템관리자 전용 OBJECT(`dbViewer`) 퍼미션이 있는 역할입니다.
- 민감 역할의 추가·제외와 민감 그룹의 구성 변경은 시스템관리자만 할 수 있습니다.

### 활성 판정

```text
그룹 활성 = USE_TP = 'Y' 이고 시작일 ≤ 오늘 ≤ 기한일   -- 기한일 당일 포함
끄기 확인 = 조회 때 활성 ∧ 저장 값으로 비활성 ∧ USER_CNT > 0 ∧ ROLE_CNT > 0
```

- 화면 `lossTargets`(`rolegrp-edit.ts` :44)와 서버 `SysadminGuard` 는 같은 기준을 사용합니다. 날짜는 KST 기준입니다.

## 처리 흐름

action `save` 의 흐름입니다. 역할 추가·제외(`saveCmRoleGrpMap`)는 P-07-P-10 입니다.

```mermaid
flowchart TD
  A["[저장]"] --> P1["P-01 화면 검사<br/>변경 없음·ID 필수·끄기 확인"]
  P1 --> P2["P-02 시스템관리자 전용 검사<br/>SYSADMIN 역할 행 잠금"]
  P2 --> S{"행 상태<br/>rowStatus"}
  S -->|deleted| P3["P-03 삭제<br/>팀 표준이면 거절, 연결 있으면 건너뜀"]
  S -->|inserted| P4["P-04 추가<br/>같은 ID 건너뜀, 대소문자 변형 거절"]
  S -->|updated| P5["P-05 수정<br/>사용 여부·기간 바뀜 기록"]
  P3 --> P6["P-06 시스템관리자 검증<br/>RoleChangedEvent·응답"]
  P4 --> P6
  P5 --> P6
  P6 --> R["화면이 지금 조건으로 다시 조회"]
  P2 -. 거절 .-> X["BusinessException<br/>트랜잭션 전체 롤백"]
  P3 -. 팀 표준 .-> X
  P4 -. PERM_DUP_ID .-> X
  P6 -. LAST_SYSADMIN·SELF_LOCKOUT .-> X
```

## 로직 상세

- 줄 번호는 `f33407534` 기준입니다.
- 「소스」 줄에 줄 번호만 적은 것은 `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commRoleGrpMng/service/CommRoleGrpMngService.java` 의 줄입니다.
- 화면 파일은 `src/frontend/m-mcm/page-components/csa/commRoleGrpMng/` 아래에 있습니다.

### 저장 P-01-P-02

<details open>
<summary>**P-01** 화면 검사·끄기 확인</summary>

- **입력**: 「역할그룹 목록」의 변경 행(`nativeeditor_status` 있는 행)
- **처리**:
  1. 변경 행이 없으면 중단합니다
  2. 삭제 행이 아닌데 `ROLE_GROUP_ID` 가 비어 있으면 중단합니다
  3. `lossTargets` 가 비활성화 대상을 찾으면 「그룹 끄기 확인」 창을, 없으면 `저장하시겠습니까?` 창을 표시합니다
  4. 변경 행에만 `rowStatus` 를 붙여 `master` 그리드로 전송합니다
- **출력**: `save` 요청
- **예외**: `저장할 데이터가 없습니다.` · `ROLE_GROUP_ID 는 필수 입력 항목 입니다.`
- **소스**: `page.tsx` `handleSave` :699 · `doSave` :668 · `rolegrp-edit.ts` `lossTargets` :44 · `lossMessage` :59
</details>

<details>
<summary>**P-02** 시스템관리자 전용 검사·잠금</summary>

- **입력**: 요청 행의 `ROLE_GROUP_ID` 목록
- **처리**:
  1. 민감 그룹이 하나라도 있으면 로그인 사용자가 활성 시스템관리자인지 확인합니다
  2. 추가·수정·삭제 행이 있으면 `TB_MCM_SEC_ROLE` 의 시스템관리자 역할 행을 `FOR UPDATE WAIT 10` 으로 잠그고, 저장 전 보유자를 조회합니다
- **출력**: 저장 전 보유자(P-06 에서 사용)
- **예외**: `SYSADMIN_ONLY: 시스템관리자만 시스템관리자 권한을 바꿀 수 있습니다` · 잠금 대기 초과 `PERM_BUSY: 다른 권한 저장이 진행 중입니다. 잠시 뒤 다시 저장하세요`
- **소스**: `requireSysadminFor` :563 · `beginSysadminCheck` :117 · `csa/commPerm/SysadminGuard.java` `begin` :257
</details>

### 저장 P-03-P-06

<details>
<summary>**P-03** 삭제</summary>

- **입력**: 상태 `deleted`·`D` 행
- **처리**:
  1. 팀 표준 수 = `TB_MCM_SEC_DEPT_ROLEGROUP` 행. 1 이상이면 거절
  2. 개인 소속 수(기간 무관)와 역할 연결 수를 집계합니다. 하나라도 있으면 경고 로그만 남기고 건너뜁니다
  3. 그룹 행이 있으면 삭제합니다
- **출력**: `TB_MCM_SEC_ROLEGROUP` 1행 삭제
- **예외**: `팀 표준 n곳에서 쓰는 그룹이라 삭제할 수 없습니다 (<ID>)`
- **화면 선검사**: [행삭제] 때 `deleteBlockReason`(`rolegrp-edit.ts` :72)이 부여받은 사람(`USER_ID`)·연결 역할 수(`ROLE_CNT`)로 먼저 거절합니다
- **소스**: 분기 :272-290 · `SecRoleGroupRepository` `countDeptRoleGroupByRoleGroupId` :112
</details>

<details>
<summary>**P-04** 추가</summary>

- **입력**: 상태 `inserted`·`C` 행
- **처리**:
  1. 같은 ID 가 있으면 경고 로그만 남기고 건너뜁니다
  2. ID 가 30자를 넘으면 거절합니다
  3. 대소문자만 다른 ID 가 있으면 거절합니다(V33 유니크 인덱스 위반 전에 검사)
  4. 시작일 빈 값 = 지금, 기한일 빈 값 = 9999-12-31 00:00
- **출력**: `TB_MCM_SEC_ROLEGROUP` 1행. 감사 9칸은 `McmAuditListener` 가 입력합니다
- **예외**: `ROLE_GROUP_ID_TOO_LONG: …` · `PERM_DUP_ID: group:<ID>`
- **소스**: 분기 :291-312 · `requireNoCaseVariant` :164 · `END_OF_TIME` :85
</details>

<details>
<summary>**P-05** 수정</summary>

- **입력**: 상태 `updated`·`U` 행
- **처리**: 이름·설명·사용 여부·기간을 행 값으로 수정합니다. 사용 여부나 기간이 바뀐 그룹 ID 를 수집합니다
- **출력**: `TB_MCM_SEC_ROLEGROUP` update
- **예외**: DB 에 없는 ID 는 경고 로그만 남기고 건너뜁니다
- **소스**: 분기 :313-334
</details>

<details>
<summary>**P-06** 시스템관리자 검증·이벤트·응답</summary>

- **입력**: P-02 의 저장 전 보유자, P-05 가 수집한 그룹
- **처리**:
  1. flush 뒤 보유자를 다시 조회해 비교합니다. 이후 날짜에 0명이 되는 날이 있는지도 확인합니다
  2. P-05 그룹에 포함된 역할이 있으면 `RoleChangedEvent` 1건을 발행합니다. 추가·삭제·이름만 수정한 경우는 이벤트를 발행하지 않습니다
  3. `findAll` 로 전체 그룹을 다시 조회해 `USER_CNT`·`ROLE_CNT` 를 붙입니다
- **출력**: `cnt_merge` · `ds_main`. 화면은 `ds_main` 을 사용하지 않고, 현재 조건으로 다시 조회한 뒤 선택했던 그룹을 다시 선택합니다
- **예외**: `SELF_LOCKOUT: 본인 계정의 시스템관리자 권한은 뺄 수 없습니다` · `LAST_SYSADMIN: 마지막 시스템관리자는 …`
- **소스**: `verifySysadmin` :121 · 이벤트 :342-347 · 응답 :349-358 · `SysadminGuard` `verify` :351
</details>

### 역할 추가·제외 P-07-P-10

<details>
<summary>**P-07** 화면 처리(◀ 넣기, ▶ 빼기)</summary>

- **입력**: ◀ = 「전체 역할」 체크 행, ▶ = 「현재 역할」 체크 행
- **처리**: 선택한 그룹 ID 와 역할 ID 에 `rowStatus` `inserted`(◀)·`deleted`(▶)를 붙여 `saveCmRoleGrpMap` 을 바로 호출합니다. 확인 창은 없습니다
- **출력**: 응답 후 아래 두 그리드를 다시 조회하고, 그룹 행의 저장하지 않은 변경을 다시 반영합니다(`keepDirtyRows`)
- **예외**: `선택된 Role 그룹 ID가 없습니다.` · `추가할 역할을 선택하세요.` · `제외할 역할을 선택하세요.`
- **소스**: `page.tsx` `handleShuttleAdd` :771 · `handleShuttleRemove` :735 · `saveResultMessage` :267
</details>

<details>
<summary>**P-08** 시스템관리자 전용 검사·잠금</summary>

- **입력**: 요청 행의 그룹 ID·역할 ID
- **처리**: 민감 역할이나 민감 그룹이 있으면 시스템관리자만 통과합니다. 제외 행이 있거나 시스템관리자 역할을 추가하면 P-02 와 같이 잠급니다
- **예외**: `SYSADMIN_ONLY: …` · `PERM_BUSY: …`
- **소스**: :416-418 · `addsSysadminRole` :129
</details>

<details>
<summary>**P-09** 행마다 넣기·빼기</summary>

- **입력**: 행별 `ROLE_GROUP_ID`·`ROLE_ID`·`rowStatus`
- **처리**:
  1. 키가 비어 있으면 건너뜀(`cnt_skip`)
  2. 제외: 연결이 있으면 삭제하고, 없으면 건너뜀
  3. 추가: 연결이 있으면 건너뜀. 없으면 `requireNoDatedMember` → `requireNotSensitiveForTeamStd` 검사 후 추가합니다
  4. 그 밖의 상태는 건너뜀
- **출력**: `TB_MCM_SEC_ROLEGROUP_MAPPING` insert·delete
- **예외**: `PERM_FORBIDDEN: group:<ID> 기한 있는 소속이 있는 그룹에는 시스템관리자 역할을 줄 수 없습니다` · `PERM_TEAM_STD_SENSITIVE: 팀 표준에 쓰는 그룹에는 시스템관리자 · 민감 권한 역할을 더할 수 없습니다 (<ID>)`
- **소스**: 루프 :419-470 · `requireNoDatedMember` :145 · `requireNotSensitiveForTeamStd` :156
</details>

<details>
<summary>**P-10** 검증·이벤트·응답</summary>

- **처리**: P-06 과 같은 시스템관리자 검증. 추가하거나 제외한 역할이 있으면 `RoleChangedEvent` 1건을 발행합니다
- **출력**: `cnt_merge` · `cnt_skip` · `ds_roleGrpMap`(마지막 행 그룹의 연결)
- **화면 문구**: `n건 저장되었습니다.` 건너뛴 행이 있으면 `(n건은 이미 연결됐거나 대상이 없어 처리되지 않았습니다)` 가 붙습니다
- **소스**: :471-485
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 처리 내용 |
|---|---|---|---|
| `search` | `searchCmRoleGrp` :205 | SEC_ROLEGROUP, USER_MAPPING, DEPT_ROLEGROUP·USER_TEAM, ROLEGROUP_MAPPING | ID·이름 대소문자 무시 부분 일치, 사용 여부 일치. 시작일 순. 행마다 `USER_ID`(삭제 거절 판단용 한 명)·`USER_CNT`·`ROLE_CNT` 를 붙입니다 |
| `searchCmRoleGrpMap` | `searchCmRoleGrpMap` :372 | ROLEGROUP_MAPPING ⋈ SEC_ROLE | 그룹에 포함된 역할. 역할 ID 순 |
| `searchCmRole` | `searchCmRole` :501 | SEC_ROLE | `USE_TP = 'Y'` 이고 그룹에 아직 없는 역할 |
| `searchCmRoleGrpMenu` | `searchCmRoleGrpMenu` :522 | SEC_ROLE_PERM, 메뉴·폴더 | 그룹 역할의 메뉴 트리. 화면에서는 호출하지 않습니다 |

- 그룹 행을 선택하면 화면이 `searchCmRoleGrpMap`·`searchCmRole` 을 함께 호출합니다(`page.tsx` `loadSubGrids` :430). 새 행에서는 호출하지 않습니다.
- 「전체 역할」 위 「Role」 칸은 서버를 호출하지 않고 화면에서 역할 ID 로만 필터링합니다(`filteredRoleRows` :423).
- 부여받은 사람 수: `GroupUsageQuery.byGroup` :33 = 개인 소속(기간 안) ∪ 팀 표준, 인사 제외, 서로 다른 사람.
- 삭제 거절 판단용 `USER_ID`: `SecRoleGroupRepository.findOneUserIdByRoleGroupId` :85 = 개인 소속(기간 무관) 한 명, 없으면 팀 표준으로 부여받은 한 명.
- SQL: `SecRoleGroupRepository.searchByFilter` :60 · `SecRoleGroupMappingNativeRepository` `searchCmRoleGrpMap` :70 · `searchCmRole` :113.

## 데이터

### TB_MCM_SEC_ROLEGROUP 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 화면 입력 제한 | 사용처 |
|---|---|---|---|---|
| `ROLE_GROUP_ID` PK | 역할 그룹 ID | 30 | 30 | 소속·연결의 키. `UPPER` 유니크 인덱스(V33) |
| `ROLE_GROUP_NM` | 역할 그룹명 | 100 | 100 | 화면 이름 |
| `ROLE_GROUP_DESC` | 역할 그룹 설명 | 300 | 100 | 설명 |
| `USE_TP` | 사용 여부 | 1 | Y·N | N 이면 권한 계산에서 제외(계산). 화면 이름은 MDM 마스터코드 `USE_YN`(기본 사용·미사용) |
| `START_ACTIVE_DATE` · `END_ACTIVE_DATE` | 유효 개시일·기한일 | timestamp(6) | 날짜 | 기간 밖이면 권한 계산에서 제외(계산). 날짜는 0시로 저장 |

- 길이 근거: `V1__baseline.sql` :341-358 · `entity/SecRoleGroup.java` :50-79 · 화면 `RoleGrpDetailFields.tsx` :25-28.

### TB_MCM_SEC_ROLEGROUP_MAPPING

- 키 = `ROLE_GROUP_ID`(30) + `ROLE_ID`(30). 다른 업무 칸은 없습니다.
- 수정은 없고, 추가·삭제만 합니다.

### 함께 보는 테이블

- `TB_MCM_SEC_USER_MAPPING`: 사람 ↔ 그룹 소속. 사용자 관리·권한 작업대에서 사용합니다
- `TB_MCM_SEC_DEPT_ROLEGROUP` · `TB_MCM_SEC_USER_TEAM`: 팀 표준과 팀 소속. 팀 기본 권한에서 사용합니다
- `TB_MCM_SEC_ROLE`: 역할. 역할 관리에서 사용합니다. 시스템관리자 역할 행은 저장 잠금에 사용합니다
- `TB_MCM_SEC_ROLE_PERM`: 민감 역할 판정(`dbViewer` 퍼미션)과 메뉴 트리 조회에 사용합니다

## 런타임

1. 저장 시 `RoleChangedEvent` 가 발행되면 `UserPermCache` 를 발행 즉시 한 번, 트랜잭션이 끝난 뒤 한 번 더 비웁니다. `MenuCatalog` 도 비웁니다.
2. 이벤트가 없는 변경(SQL 직접 수정)은 캐시 수명 10분이 지나야 반영됩니다.
3. 캐시는 인스턴스마다 별도입니다. 다른 인스턴스에는 반영까지 최대 10분 걸립니다.
4. 화면은 저장 후 `permChange.notify()` 로 같은 브라우저의 다른 권한 화면에 알립니다. 알림을 받은 화면은 다시 표시될 때 한 번 다시 조회합니다(`m-mcm/lib/perm-change-signal.ts`).
5. 이 화면도 다른 화면의 알림을 받습니다. 저장하지 않은 그룹 변경이 있으면 다시 조회하지 않고 보류합니다(`page.tsx` :516).
6. 권한 작업대에서 「열기」로 진입하면 해당 그룹을 선택하거나 새 행을 엽니다(`useOpenWith`).

## 처음 값과 배포

- 허용 값(`obj-perm.generated.json`)은 `cancel` · `save` · `saveCmRoleGrpMap` · `search` · `searchCmRole` · `searchCmRoleGrpMap` · `searchCmRoleGrpMenu` 입니다.
- `cancel` 은 BPMN 에 없는 화면 버튼 키입니다. `scripts/perm/rest-supplement.json` 에 정의되어 있습니다. 이 화면에서는 [초기화] 버튼(`page.tsx` :833)이 사용합니다.
- [행추가]·[행복사]·[행삭제]·[행취소]는 서버를 호출하지 않습니다.

### 관련 Flyway

위치: `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser`

| 파일 | 내용 |
|---|---|
| `V1__baseline.sql` | TB_MCM_SEC_ROLEGROUP · ROLEGROUP_MAPPING 생성 |
| `V12__column_comments.sql` | 컬럼 설명 |
| `V16__column_order.sql` | 컬럼 순서 |
| `V33__role_id_upper_unique.sql` | `UX_TB_MCM_SEC_ROLEGROUP_UP_ID` — 대소문자만 다른 그룹 ID 금지 |

## 장애 대응

### 볼 순서

1. `0건 저장되었습니다.` 가 나오면 서버가 해당 행을 건너뛴 경우입니다. 서버 로그에서 `[commRoleGrpMng.saveCmRoleGrp]` 경고(`insert blocked`, `delete blocked`, `update skip`)를 찾으세요.
2. 역할을 추가했는데 403 이 계속되면 다른 인스턴스의 캐시를 의심하세요. 반영까지 최대 10분 걸립니다.
3. 그 밖의 403 은 [OBJECT 관리 IT 안내](../commObjMng/it.md)의 403 볼 순서를 따르세요.

### 거절 문구

| 문구 | 원인 | 조치 |
|---|---|---|
| `0건 저장되었습니다.` | 같은 ID 새 행, 또는 소속·연결이 남은 그룹 삭제 | 조회로 확인. 소속은 사용자 관리에서, 연결은 ▶ 로 먼저 제외 |
| `ROLE_GROUP_ID_TOO_LONG: …` | 새 ID 가 30자 초과 | 30자 이하로 입력 |
| `PERM_DUP_ID: group:<ID>` | 대소문자만 다른 ID 가 있음 | 기존 그룹을 사용 |
| `팀 표준 n곳에서 쓰는 그룹이라 삭제할 수 없습니다` | 팀 표준에 사용 중 | 팀 기본 권한에서 제외 |
| `PERM_FORBIDDEN: … 기한 있는 소속이 있는 그룹에는 …` | 기한 있는 소속이 남은 그룹에 시스템관리자 역할 추가 | 기한 없는 소속만 있는 그룹을 사용 |
| `PERM_TEAM_STD_SENSITIVE: …` | 팀 표준 그룹에 민감 역할 추가 | 팀 표준에 사용하지 않는 그룹에 추가 |
| `SYSADMIN_ONLY: …` | 시스템관리자가 아닌 사람이 민감 그룹·역할을 변경 | 시스템관리자에게 요청 |
| `LAST_SYSADMIN: …` · `SELF_LOCKOUT: …` | 저장 뒤 시스템관리자 0명, 또는 본인 해제 | 다른 사람에게 먼저 시스템관리자 부여 |
| `PERM_BUSY: …` | 다른 권한 저장이 잠금 중(10초) | 잠시 후 다시 저장 |

- 거절되면 저장 전체를 롤백합니다. 함께 전송한 다른 행도 저장되지 않습니다.

## 확인 필요

소스 확인 중 발견한 불일치입니다. 수정하지 않고 기록만 합니다.

- **역할 그룹 설명 길이**: 화면은 100자(`RoleGrpDetailFields.tsx:28`), DB·entity 는 300자(`V1__baseline.sql:344`, `SecRoleGroup.java:58`)입니다.
- **`cancel` 키 설명**: `rest-supplement.json:25` 에는 「행 취소 버튼」 으로 기록되어 있습니다. 화면에서는 [초기화]가 `cancel` 을 사용합니다(`page.tsx:833`). [행취소] 버튼(`page.tsx:902`)에는 action 키가 없습니다.
- **사용하지 않는 action**: `searchCmRoleGrpMenu` 는 BPMN·서비스(:522)·`api.ts:177`·허용 값에 있지만 화면에서 호출하지 않습니다(`page.tsx:33` 주석).
- **새 행 유효 개시일**: `emptyRow`(`page.tsx:281`)는 UTC 날짜(`toISOString`)를 사용합니다. 한국 시각 0-9시에 행을 추가하면 전날 날짜가 입력됩니다. 비활성화 판정은 KST(`rolegrp-edit.ts:108`) 기준입니다.
- **삭제 거절 방식이 두 가지**: 팀 표준은 오류로 알리지만(:275-278) 개인 소속·역할 연결은 오류 없이 건너뜁니다(:282-286). 화면 선검사(`deleteBlockReason`)에서 거절하지 못한 경우 `0건 저장되었습니다.` 만 표시됩니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/csa/commRoleGrpMng/page.tsx` | 조회·저장·◀▶·행 편집 |
| 화면 | `…/commRoleGrpMng/rolegrp-edit.ts` | 비활성화 확인, 삭제 선검사, 변경 행 보존 |
| 화면 | `…/commRoleGrpMng/RoleGrpDetailFields.tsx` | 상세 칸·글자 수(권한 작업대와 공유) |
| 공용 화면 | `src/frontend/m-mcm/page-components/_common/use-yn.ts` · `code-labels.ts` | 「사용 여부」 이름(`useUseYnOptions`, `USE_YN_HEADER`). 조회조건·세 목록·상세 칸이 함께 사용 |
| 화면 | `…/commRoleGrpMng/api.ts` · `types.ts` | 호출, 행 모델 |
| 서비스 | `src/backend/mcm/api/src/main/resources/services/csa/commRoleGrpMng/commRoleGrpMng.bpmn` | action 분기 |
| 서비스 | `src/backend/mcm-core/…/csa/commRoleGrpMng/service/CommRoleGrpMngService.java` | 조회·저장·검사 |
| 서비스 | `…/mcm/repository/SecRoleGroupRepository.java` · `SecRoleGroupMappingNativeRepository.java` | 그룹·연결 SQL |
| 권한 | `…/csa/commPerm/SysadminGuard.java` · `GroupUsageQuery.java` | 시스템관리자 검사, 부여받은 사람 수 |
| 모델 | `…/mcm/entity/SecRoleGroup.java` · `SecRoleGroupMapping.java` | 테이블 매핑 |
| 시험 | `mcm-core/src/test/…/csa/commRoleGrpMng/service/*Test.java` · 화면 `rolegrp-edit.test.ts` | 저장 거절, 팀 표준, 시스템관리자 전용 |
