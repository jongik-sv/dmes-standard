---
이름: 사용자 권한 일괄 등록 처리 구조
설명: 역할 그룹 복사의 서비스, 규칙, 테이블, 오류 원인을 설명합니다
찾는 말: [역할 그룹 복사, RoleGroup 복사, commUserRoleCopyService, SaveRoleGroupCopy, MembershipGrants, TB_MCM_SEC_USER_ROLL_HIS, RESP_GBN, SYSADMIN_ONLY, RoleChangedEvent, cnt_save, 메뉴 사용 안 함, V36]
---

# 사용자 권한 일괄 등록 처리 구조

## 시스템 개요

| 항목 | 값 |
|---|---|
| 화면 | 사용자 권한 일괄 등록 (`mcm:csa/commUserRoleCopy`, OBJECT_ID `commUserRoleCopy`) |
| OASIS 서비스 | `/api/mcm/oasis/commUserRoleCopy/{action}` |
| 동작 | `searchUserList`, `search`, `save` |
| BPMN | `services/csa/commUserRoleCopy/commUserRoleCopy.bpmn` (process `commUserRoleCopy`) |
| 서비스 빈 | `commUserRoleCopyService` (`CommUserRoleCopyService`) |
| 주 테이블 | `TB_MCM_SEC_USER_MAPPING`(저장), `TB_MCM_SEC_USER_ROLL_HIS`(저장), `TB_MCM_SEC_USER`·`TB_MCM_SEC_ROLEGROUP`(조회), 부서 이름은 MDM 마스터코드 `DEPT` |
| 트랜잭션 | 서비스에 `@Transactional` 없음. OASIS 실행기가 BPMN 호출 하나를 트랜잭션 하나로 처리합니다. `save` 한 번에서 대상자 전원을 한 트랜잭션으로 처리합니다 |
| base commit | `44f10f213` (아래 줄 번호의 기준) |

- 화면 소스는 `src/frontend/m-mcm/page-components/csa/commUserRoleCopy/` 입니다.
- 서비스 클래스는 `mcm-core` 의 `com.dongkuk.dmes.mcm.csa.commUserRoleCopy.service` 패키지에 있습니다.

## 업무 목적

- 한 사용자(source)의 역할 그룹 소속을 여러 사용자(target)에게 한 번에 복사합니다.
- As-Is `CommUserRoleCopy` 화면과 `SaveRoleGroupCopy` 처리를 옮긴 화면입니다.
- 2026-12-02 결정으로 팀 기본 권한(`commTeamStdMng`)이 이 화면을 대신합니다.
- V36 이 메뉴를 사용 안 함으로 바꿨습니다. 화면·서비스·BPMN·오브젝트·퍼미션 행은 유지합니다.

## 핵심 규칙

- 복사는 추가만 합니다. target 의 기존 소속은 삭제하지 않습니다.
- 복사 대상은 source 의 **현재 유효한** 소속뿐입니다(`ActiveMemberships.of`, 판정 `UserGroupPeriod.active`). 종료가 자정이면 그날 끝까지 유효합니다.
- target 이 같은 그룹을 현재 유효하게 갖고 있거나 시작 전(예정)으로 갖고 있으면 건너뜁니다. 끝난 줄이면 기간·사유를 덮어씁니다.
- 새 소속의 시작일·종료일·사유는 source 소속의 값입니다. 시스템관리자 그룹(`isSysadminGroup`)은 기간·사유 없이 상시로 추가합니다.
- target 이 source 와 같으면 건너뜁니다(`USER_ID` 문자열 비교).
- 다음 두 조건을 모두 충족하면 SYSADMIN 만 저장할 수 있습니다.
  - 로그인 사용자가 있음
  - 복사로 추가될 그룹에 민감한 역할(SYSADMIN 또는 SYSADMIN 전용 오브젝트 퍼미션)이 있음
- 이 검사는 저장 전에 하므로, 거절되면 아무것도 저장하지 않습니다.
- 바뀐 그룹마다 `TB_MCM_SEC_USER_ROLL_HIS` 에 이력을 한 줄 기록합니다. 새로 추가하면 `RESP_GBN='A'`, 끝난 줄을 덮어쓰면 `'U'` 입니다. `WORKS_CODE` 는 항상 `'P'` 입니다.
- 실제로 바뀐 소속은 권한 이력(`TB_MCM_SEC_PERM_HIS`·`TB_MCM_SEC_PERM_HIS_DTL`)에도 저장 한 번에 한 건 기록합니다. 메모는 `[사용자 권한 일괄 등록] 역할 그룹 복사 — 원본 …` 입니다. 권한 작업대 [이력]에서 조회합니다.
- 바뀐 그룹이 하나라도 있으면 `RoleChangedEvent` 로 권한 캐시를 바로 비웁니다.
- 응답 `cnt_save` 는 처리한 target 수입니다. 새 그룹이 0개인 target 도 집계합니다.

## 흐름

[저장]을 누른 시점부터 화면을 다시 표시할 때까지의 흐름입니다.

```mermaid
flowchart TD
  A["저장 단추 handleSave"] --> B{"source 와 target 이 있나"}
  B -- 없음 --> E1["오류 창, 서버 호출 없음"]
  B -- 있음 --> C["window.confirm 권한을 복사 하시겠습니까"]
  C -- 취소 --> X["끝"]
  C -- 확인 --> D["POST commUserRoleCopy/save"]
  D --> G{"민감한 그룹이 있고 SYSADMIN 이 아닌가"}
  G -- 예 --> E2["SYSADMIN_ONLY 거절, 쓰기 없음"]
  G -- 아니오 --> L["target 마다 복사할 소속 고르기"]
  L --> M["소속 넣기 또는 덮어쓰기"]
  M --> H["ROLL_HIS, 권한 이력 저장"]
  H --> F["flush, RoleChangedEvent"]
  F --> R["cnt_save 응답"]
  R --> U["화면 비우기, searchUserList 다시 부름"]
```

## 로직 상세

단계 번호(P-nn)는 이 문서 안에서만 사용합니다.

### 조회 단계

<details>
<summary>**P-01** 사용자 목록 조회 (searchUserList)</summary>

- **입력**: `pUserIdCopy`. 화면을 열 때와 저장 뒤에는 빈 문자열, 조회 뒤에는 찾은 source 의 `USER_ID`
- **처리**: `TB_MCM_SEC_USER` 를 조회하고 부서 이름은 MDM 마스터코드 `DEPT` 로 채웁니다(`DEPT` 에 없거나 MDM 을 조회할 수 없으면 부서코드 그대로). 정렬은 이름을 채운 뒤 Java 에서 합니다. `END_ACTIVE_DATE > CURRENT_TIMESTAMP`, `USE_TP='Y'`, `HR_ST` 가 `RETIRED` 가 아닌 사람만 조회합니다. `pUserIdCopy` 가 있으면 `USER_ID`·`USER_EMP_NO` 가 그 값인 사람을 제외합니다. 정렬은 `DEPT_NM, USER_NM`
- **출력**: `ds_userFrom` (`USER_ID`, `USER_EMP_NO`, `USER_NM`, `DEPT_NM`)
- **예외**: 없음. 빈 값을 `null` 로 전송하면 OASIS 요청 변환에서 거절됩니다. 그래서 화면은 빈 문자열을 전송합니다
- **소스**: `searchUserList` :158 · `CommUserRoleCopyService.java`, `loadUserList` :170 · `page.tsx`
</details>

<details>
<summary>**P-02** source 와 보유 그룹 조회 (search)</summary>

- **입력**: `pUserIdCopy` (조회조건 칸의 값, 앞뒤 공백 제거)
- **처리**: `USER_ID = :p OR USER_EMP_NO = :p` 로 source 를 조회합니다. `TB_MCM_SEC_USER_MAPPING` 에서 그 사람의 소속을 모두 조회하고 그룹명을 붙입니다. 기간·사용 여부는 확인하지 않습니다
- **출력**: `ds_copyUser`, `ds_copyRolegrp`. 1건 이상이면 화면이 `ds_copyUser[0].USER_ID` 로 P-01 을 다시 호출합니다
- **예외**: 칸이 비어 있으면 화면이 서버를 호출하지 않고 오류 창을 엽니다
- **소스**: `search` :219 · `CommUserRoleCopyService.java`, `handleSearch` :204 · `page.tsx`
</details>

### 저장 단계 — 검사

<details>
<summary>**P-03** 화면 검사와 확인 창</summary>

- **입력**: `copyUser`, `userTo`
- **처리**: source 나 target 이 없으면 중단합니다. 둘 다 있으면 `window.confirm` 으로 확인을 받습니다. 전송 값은 다음과 같습니다
  - `pUserIdCopy` = `copyUser[0].USER_ID`
  - `pInfReqNo`·`pDescription` = 빈 문자열
  - target = `grids.master.rows`
- **출력**: `save` 호출
- **예외**: `복사 대상 사용자가 조회되지 않았습니다.`, `권한 복사 받을 대상자가 없습니다.`
- **소스**: `handleSave` :385, `performSave` :342 · `page.tsx`, `savePayload` · `shuttle.ts`
</details>

<details>
<summary>**P-04** 서버 입력 검사</summary>

- **입력**: `CommUserRoleCopySaveRequest`, `master`
- **처리**: `pUserIdCopy` 나 `master` 가 비어 있으면 WARN 로그를 남기고 `cnt_save=0` 으로 끝냅니다. 빈 `pInfReqNo`·`pDescription` 은 `null` 로 바꿉니다
- **출력**: 다음 단계로 진행
- **예외**: 없음(오류 대신 0건)
- **소스**: `save` :302, 검사 :310, :316 · `CommUserRoleCopyService.java`
</details>

<details>
<summary>**P-05** 민감한 그룹 검사</summary>

- **입력**: `master` 의 `USER_ID` 목록, 로그인 사용자
- **처리**: 로그인 사용자가 있을 때만 검사합니다. target 마다 복사할 소속(P-06 과 같은 규칙)을 모아 `sensitiveGroups` 로 검사합니다. 하나라도 있으면 `requireSysadmin` 을 호출합니다
- **출력**: 통과하면 P-06
- **예외**: `SYSADMIN_ONLY: 시스템관리자만 시스템관리자 권한을 바꿀 수 있습니다`. 화면은 코드를 빼고 문구만 표시합니다
- **소스**: 검사 :333 · `CommUserRoleCopyService.java`, `requireSysadmin()` :441(문구를 받는 본체 :435), `sensitiveGroups` :547 · `SysadminGuard.java`
</details>

### 저장 단계 — 쓰기

<details>
<summary>**P-06** target 마다 소속 복사</summary>

- **입력**: `master` 의 행 하나, `pUserIdCopy`, 현재 시각
- **처리**: `USER_ID` 가 비었거나 source 와 같으면 건너뜁니다. `activeMappingsToCopy` 로 source 의 유효 소속 중 target 에 없거나 끝난 그룹을 선택합니다. 그룹마다 `grant` 를 호출합니다. 줄이 없으면 추가하고(ADDED), 끝난 줄이면 덮어씁니다(REPLACED)
- **출력**: `TB_MCM_SEC_USER_MAPPING` 행. target 하나를 처리할 때마다 건수에 1을 더합니다
- **예외**: DB 오류가 나면 저장 전체가 롤백됩니다
- **소스**: 바깥 반복 :347, 고르기 :364, `grant` :380 · `CommUserRoleCopyService.java`, `activeMappingsToCopy` :45, `grant` :62 · `MembershipGrants.java`
</details>

<details>
<summary>**P-07** 이력 저장</summary>

- **입력**: P-06 의 그룹과 결과
- **처리**: `OP_SUMUP_DT`(오늘 yyyyMMdd), `WORKS_CODE='P'`, `RESP_GBN`(REPLACED 면 `U`, 아니면 `A`), 그룹명, `INF_REQ_NO`·`DESCRIPTION`(현재는 `null`)으로 저장합니다. 그룹명은 `TB_MCM_SEC_ROLEGROUP` 에서 조회하고, 조회하지 못하면 `null` 입니다
- **권한 이력**: target 을 모두 처리한 뒤 `PermHistoryWriter.write` 로 한 건을 기록합니다. 바뀐 소속이 없으면 기록하지 않습니다
- **출력**: `TB_MCM_SEC_USER_ROLL_HIS` 행. PK 가 같으면(같은 날 같은 사람·그룹·구분) 덮어씁니다. 엔티티에 `@Version` 이 없고 `@IdClass` 키가 차 있어 `save` 가 merge 로 동작합니다
- **예외**: DB 오류는 롤백
- **소스**: `secUserRollHisRepository.save` :397, `lookupRoleGroupNm` :434 · `CommUserRoleCopyService.java`
</details>

<details>
<summary>**P-08** 반영과 캐시 비우기, 화면 정리</summary>

- **입력**: 바뀐 그룹 ID 모음
- **처리**: `flush` 한 뒤 그룹의 역할 ID 로 `RoleChangedEvent` 를 발행합니다. 화면은 알림을 표시하고 `notifyPermChanged("commUserRoleCopy")` 를 호출합니다. 그 뒤 목록·칸을 비우고 P-01 을 다시 호출합니다
- **출력**: `cnt_save`, 알림 `N건 조회 되었습니다.`
- **예외**: 바뀐 그룹이 없으면 이벤트를 발행하지 않습니다
- **소스**: `flush` :408, `publishEvent` :416 · `CommUserRoleCopyService.java`, `performSave` :342 · `page.tsx`
</details>

## 조회 동작

| 동작 | 호출 시점 | 입력 | 출력 |
|---|---|---|---|
| `searchUserList` | 화면을 열 때, [조회]로 source 를 찾은 뒤, 저장 뒤 | `pUserIdCopy`(빈 문자열 허용) | `ds_userFrom` |
| `search` | [조회], 조회 기본값이 들어온 첫 자동 조회 | `pUserIdCopy` | `ds_copyUser`, `ds_copyRolegrp` |

- 「권한 복사 받을 대상 List」의 「ID/사번/이름」, 「부서」 필터는 화면 안에서만 처리합니다. 서버를 호출하지 않습니다.
- 첫 자동 조회는 `runEntrySearch` 가 결정합니다. 칸이 비면 `searchUserList` 를 호출합니다. 값이 있으면 `search` 를 호출하고, 0건이면 `searchUserList` 로 대체합니다.
- 새 창으로 분리할 때 목록과 칸은 `useCarryState` 로 이어받습니다.

## 데이터

| 테이블.컬럼 | 사용처 | DB 길이 |
|---|---|---|
| `TB_MCM_SEC_USER.USER_ID` | 조회, 저장 키 | VARCHAR2(30 CHAR) |
| `TB_MCM_SEC_USER.USER_EMP_NO` | 조회 | VARCHAR2(10 CHAR) |
| `TB_MCM_SEC_USER.USER_NM` | 조회 | VARCHAR2(30 CHAR) |
| `TB_MCM_SEC_USER.DEPT_CD`, `USE_TP`, `END_ACTIVE_DATE`, `HR_ST` | 목록 조건 | 10, 1 CHAR, TIMESTAMP(6), 10 CHAR |
| MDM `DEPT` 항목 이름 | 목록 표시(`DEPT_NM`) | MDM 항목 이름 |
| `TB_MCM_SEC_ROLEGROUP.ROLE_GROUP_NM` | 조회, 이력 | VARCHAR2(100 CHAR) |
| `TB_MCM_SEC_USER_MAPPING.USER_ID` | 저장(PK) | VARCHAR2(100 CHAR) |
| `TB_MCM_SEC_USER_MAPPING.ROLE_GROUP_ID` | 저장(PK) | VARCHAR2(30 CHAR) |
| `TB_MCM_SEC_USER_MAPPING.START_ACTIVE_DATE`, `END_ACTIVE_DATE` | 저장 | TIMESTAMP(6) (V31) |
| `TB_MCM_SEC_USER_MAPPING.PERIOD_RSN` | 저장 | VARCHAR2(300 CHAR) (V31) |
| `TB_MCM_SEC_USER_ROLL_HIS` PK `RESP_GBN`, `WORKS_CODE`, `OP_SUMUP_DT`, `ROLE_GROUP_ID`, `USER_ID` | 저장 | 1, 1, 8, 30, 30 CHAR |
| `TB_MCM_SEC_USER_ROLL_HIS.ROLE_GROUP_NM`, `INF_REQ_NO`, `DESCRIPTION` | 저장 | 100, 100, 300 CHAR |

- 길이는 Flyway `V1__baseline.sql`, `V24__user_lifecycle.sql`, `V31__perm_role_kind_user_period.sql` 와 엔티티 `SecUserMapping`, `SecUserRollHis` 에서 확인했습니다.
- 화면에서 사용자가 입력해 저장하는 칸은 없습니다. 저장 값은 모두 조회 결과에서 가져옵니다.

## 런타임과 권한

- 메뉴: V36 이 `TB_MCM_SEC_MENU` 의 `MENU_ID='commUserRoleCopy'` 줄을 `USE_TP='N'` 으로 바꿨습니다. 권한 판정은 메뉴 줄이 `USE_TP='Y'` 일 때만 화면을 표시합니다(V36 주석, `DefaultPermResolver`).
- `McmMenuSeeder` 는 메뉴 줄이 없을 때만 추가하고, 그때만 `N` 으로 맞춥니다. 관리자가 메뉴 관리에서 사용으로 바꾼 값은 기동할 때 되돌리지 않습니다.
- 메뉴 위치는 권한관리 폴더(`cmc`, V38)이고, FORM_URL 은 `csa/commUserRoleCopy` 로 고정합니다.
- 오브젝트 버튼 권한(BTN_PERM)은 `save,search,searchUserList` 입니다(V26, `ObjPermCatalog`). [조회]는 `search`, [저장]은 `save` 동작으로 버튼 권한을 판정합니다.
- 서버 SYSADMIN 검사는 P-05 를 참고하세요. 로그인 사용자가 없는 시스템 호출은 이 검사를 건너뜁니다.
- 저장 뒤 화면은 `notifyPermChanged` 를 호출합니다. 사용자 관리·권한 작업대는 다음에 표시될 때 다시 조회합니다.

## 장애 대응

| 메시지나 증상 | 원인 | 조치 |
|---|---|---|
| `Copy 대상 사용자 ID/사번 입력 후 조회해주세요.` | 조회조건이 빈 채로 [조회] | 사용자ID나 사번을 입력하도록 안내 |
| `0건 조회 되었습니다.` (조회 뒤) | `USER_ID`·`USER_EMP_NO` 가 정확히 같은 사람이 없음. 부분 일치는 찾지 않음 | 값 전체와 대소문자를 확인 |
| `복사 대상 사용자가 조회되지 않았습니다.` | source 없이 [저장] | 먼저 [조회] |
| `권한 복사 받을 대상자가 없습니다.` | target 없이 [저장] | [◀]로 target 추가 |
| `시스템관리자만 시스템관리자 권한을 바꿀 수 있습니다` | 민감한 그룹을 SYSADMIN 이 아닌 사람이 복사 | SYSADMIN 이 저장. 아무것도 저장되지 않았음 |
| 저장했는데 새 소속이 없음, `cnt_save` 는 1 이상 | source 소속이 끝났거나 예정 상태, 또는 target 이 이미 보유 | `TB_MCM_SEC_USER_MAPPING` 의 두 사람 기간을 비교 |
| 목록에 있어야 할 사용자가 없음 | `END_ACTIVE_DATE` 가 지났거나 비었음, `USE_TP<>'Y'`, `HR_ST='RETIRED'` | 사용자 관리에서 상태와 기간 확인 |
| 복사 뒤에도 403 | 캐시 비우기 이벤트가 발행되지 않았거나 역할·퍼미션이 없음 | 업무 로그의 `[commUserRoleCopy.save]` 줄과 그룹의 역할 매핑 확인 |

- 서버 로그는 `[commUserRoleCopy.save]` 로 시작합니다. 시작, target 마다 새 그룹 건수, 소속 저장 결과(ADDED, REPLACED), 끝 건수를 기록합니다.

## 확인 필요

### 조회와 저장의 어긋남

- `search` 의 보유 그룹 목록은 기간·사용 여부를 확인하지 않습니다. `save` 는 현재 유효한 소속만 복사합니다. 그래서 화면에 표시된 그룹이 복사되지 않을 수 있습니다. 목록에도 같은 기준을 적용할지 결정해야 합니다.
- `search` 의 source 조회는 `USE_TP`, `END_ACTIVE_DATE`, `HR_ST` 를 확인하지 않습니다. 퇴직하거나 사용이 끝난 사람도 source 가 됩니다.
- `USER_ID = :p OR USER_EMP_NO = :p` 는 두 사람을 찾을 수 있습니다. 화면은 `ds_copyUser[0]` 만 사용합니다.
- 보유 그룹 조회의 `(SELECT U.USER_ID … WHERE U.USER_EMP_NO = :p)` 는 단일 행 부질의입니다. `USER_EMP_NO` 에는 유일 제약이 없고 일반 색인(`IX_TB_MCM_SEC_USER_UP_EMPNO`)만 있습니다. 같은 사번이 둘이면 조회가 실패할 수 있습니다.
- 사용자 목록 조건 `END_ACTIVE_DATE > CURRENT_TIMESTAMP` 는 종료일이 비어 있는 사람을 제외합니다. 의도인지 확인해야 합니다.

### 화면 문구와 길이

- 저장 알림이 `N건 조회 되었습니다.` 입니다(As-Is 그대로). 저장 문구로 바꿀지 결정해야 합니다.
- 빈 조회조건 오류 문구는 `Copy 대상 …` 인데, 칸 이름은 「권한 부여 source 사용자 ID/사번」입니다.
- 조회조건 칸에 `maxLength` 가 없습니다. 저장하지 않는 칸이라 영향은 조회뿐입니다.
- `TB_MCM_SEC_USER_MAPPING.USER_ID` 는 100자, `TB_MCM_SEC_USER.USER_ID` 와 `TB_MCM_SEC_USER_ROLL_HIS.USER_ID` 는 30자입니다. 현재는 사용자 표에서 가져온 값만 사용하므로 넘치지 않습니다.

### 런타임과 주석

- 메뉴를 사용 안 함으로 바꾼 뒤 다른 경로(탭 주소, AI 도우미의 화면 열기)로 이 화면을 열 수 있는지 확인하지 못했습니다.
- AI 도우미가 [저장] 뒤의 `window.confirm` 창에 답하는지 이 화면에서는 시험하지 않았습니다.
- `api.ts` 의 요청 머리에 `meta.userId` 가 고정 값으로 포함됩니다. 서버가 이 값을 사용하는지 확인하지 못했습니다.
- BPMN 머리 주석에는 `searchUserList` 가 무파라미터이고 grid 가 `ds_userTo` 라고 적혀 있습니다. 실제로는 DTO 가 있고 화면은 `grids.master` 로 전송합니다. 주석만 오래된 내용입니다.
- `INF_REQ_NO`, `DESCRIPTION` 은 화면 입력이 없어져 항상 `null` 입니다. DTO 칸은 호환용으로 유지합니다.

## 소스 위치

| 무엇 | 파일 | 위치 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/csa/commUserRoleCopy/page.tsx` | `loadUserList` :170, `handleSearch` :204, `handleShuttleLeft` :267, `handleShuttleRight` :294, `performSave` :342, `handleSave` :385 |
| 진입 조회 | `…/commUserRoleCopy/entry.ts` | `runEntrySearch` :8 |
| 대상자 행·저장 값 | `…/commUserRoleCopy/shuttle.ts` | `targetRows` :23, `savePayload` :38, `targetTitle` :43 |
| API 호출 | `…/commUserRoleCopy/api.ts` | `searchUserList` :105, `search` :112, `save` :124 |
| BPMN | `src/backend/mcm/api/src/main/resources/services/csa/commUserRoleCopy/commUserRoleCopy.bpmn` | `actionGateway` :50 |
| 서비스 | `src/backend/mcm-core/…/csa/commUserRoleCopy/service/CommUserRoleCopyService.java` | `searchUserList` :158, `search` :219, `save` :302 |
| 소속 규칙 | `src/backend/mcm-core/…/csa/commPerm/MembershipGrants.java` | `activeMappingsToCopy` :45, `grant` :62 |
| 유효 소속 | `src/backend/mcm-core/…/security/service/ActiveMemberships.java` | `of` :28 |
| 기간 판정 | `src/backend/mcm-core/…/security/perm/UserGroupPeriod.java` | `active` :16 |
| SYSADMIN 검사 | `src/backend/mcm-core/…/csa/commPerm/SysadminGuard.java` | `requireSysadmin` :435·:441, `isSysadminGroup` :533, `sensitiveGroups` :547 |
| 메뉴 끄기 | `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser/V36__user_role_copy_menu_off.sql` | - |
