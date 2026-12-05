---
이름: 팀 기본 권한 처리 흐름·받는 그룹 계산
설명: 팀 표준 저장 규칙, 받는 그룹 계산, 인사 반영과 장애 대응을 설명합니다
찾는 말: [팀 표준 저장, 받는 그룹 계산, 팀 소속, 이전 팀, 인사 제외, DEPT_GRP, TB_MCM_SEC_DEPT_ROLEGROUP, TB_MCM_SEC_USER_TEAM, PERM_TEAM_STD_SENSITIVE, PERM_NEED_CONFIRM, PERM_BUSY, VALIDATION_ERROR, NOMASTER, NOBASE]
---

# 팀 기본 권한 IT 담당자 안내

팀 기본 권한 화면의 저장 규칙, 받는 그룹 계산, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 팀 표준 = 팀(부서 코드)마다 정한 역할 그룹입니다. 그 팀 소속 모두가 자동으로 받습니다.
- 이 화면은 팀 표준 표만 씁니다. 사람-팀 소속 표는 읽기만 합니다(D47).
- 저장은 권한 작업대의 적용 엔진(`PermApplyService`)에 `DEPT_GRP` 변경으로 맡깁니다. 검사·잠금·이력·이벤트는 엔진이 합니다.

| 항목 | 내용 |
|---|---|
| 화면 | 팀 기본 권한 · `mcm:csa/commTeamStdMng` · 메뉴 시스템관리(csa) |
| OASIS 서비스 | `/api/mcm/oasis/commTeamStdMng/{action}` |
| 동작 | `searchTeams` · `searchTeamStd` · `searchTeamMembers` · `searchHrApplyHist` · `saveTeamStd` |
| BPMN | `src/backend/mcm/api/src/main/resources/services/csa/commTeamStdMng/commTeamStdMng.bpmn` |
| 서비스 빈 | `commTeamStdMngService` → `CommTeamStdMngService.java` |
| 쓰는 테이블 | `TB_MCM_SEC_DEPT_ROLEGROUP` · 이력 `TB_MCM_SEC_PERM_HIS`·`TB_MCM_SEC_PERM_HIS_DTL` |
| 읽는 테이블 | `TB_MCM_SEC_USER_TEAM` · `TB_MCM_SEC_USER` · `TB_MCM_DEPT_INFO` · `TB_MCM_SEC_ROLEGROUP` · `TB_MCM_SEC_ROLEGROUP_MAPPING` · `TB_MCM_SEC_ROLE_PERM` · `TB_MCM_SEC_USER_MAPPING` · `TB_MCM_SEC_HR_EVT` |
| 트랜잭션 | process 에 `tx=txBiz`. action 한 번 = 트랜잭션 한 번. 서비스에 `@Transactional` 없음 |
| 줄 번호 기준 | `jongik-sv/help-doc-skill` `d0f569e59` |

- 서비스 위치: `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commTeamStdMng/`
- 화면 위치: `src/frontend/m-mcm/page-components/csa/commTeamStdMng/`

## 업무 목적

- 팀에 새로 오는 사람이 따로 신청하지 않아도 팀 업무 권한을 받게 합니다.
- 사람마다 같은 그룹을 개인 소속으로 주던 것을 팀 표준 하나로 바꿉니다.
- 인사 발령이 사람-팀 소속에 반영되면 권한도 따라 바뀝니다. 이 화면은 그 결과(반영 내역)를 보여 줍니다.
- 한 사람에게만 주는 그룹은 사용자 관리·권한 작업대가 맡습니다.

### 누가 언제 쓰나

| 상황 | 하는 일 | 다음 화면 |
|---|---|---|
| 새 팀이 생김, 팀 표준 없음 | 그룹 넣기(후보로 채우기) | - |
| 팀 업무가 바뀜 | 그룹 넣기·빼기, 영향 보고 저장 | - |
| 개인 소속이 팀 표준과 겹침 | 겹치는 개인 소속 정리 | 권한 작업대(초안 적용) |
| 발령 뒤 권한 문의 | 인사 발령 반영 내역 확인 | 사용자 관리 |

## 핵심 규칙

### 받는 그룹 계산

```text
받는 그룹 = 개인 소속(살아 있는 USER_MAPPING)
          ∪ 살아 있는 팀 소속(MAIN·SUB·PREV) 각 팀의 팀 표준
            -- 단, 인사 상태 LEAVE·RETIRED 면 팀 경로 전체를 뺌
살아 있음 = 시작 ≤ 지금(KST) AND (종료 없음 OR 지금 ≤ 종료)   -- 종료가 자정이면 그날 끝까지
```

- 권한 계산의 `PermGraph` 가 같은 합집합을 씁니다(`security/perm/PermGraph.java` :72).
- 팀 표준 행에는 기간이 없습니다. 빼면 바로 빠집니다.
- 받는 화면 수 = 그룹들의 사용 중 역할 퍼미션 오브젝트 수입니다. 버튼 값은 보지 않습니다.
- 소속 줄은 인사 사건·사용자 저장이 씁니다(`commUserMng/service/UserTeamSync.java`). 이 화면은 쓰지 않습니다.

### 팀 상태와 할 일

| 팀 상태 `ST_CD` | 조건 |
|---|---|
| `NOMASTER` | 부서 코드가 `TB_MCM_DEPT_INFO` 에 없음 |
| `NOBASE` | 팀 표준 그룹 0개 |
| `DUP` | 소속의 개인 소속 중 팀 표준과 같은 그룹이 있음(인사 제외 사람 빼고) |
| `OK` | 그 밖 |

- 「할 일」 요약은 거르기와 상관없이 모든 팀으로 셉니다. 이전 팀 종료 7일 안, 최근 7일 인사 반영 수도 셉니다.
- 사람 상태: `LEAVE`(인사 제외) → `NOMASTER` → `NOBASE`(주 팀만) → `SOON`(이전 팀 종료 7일 안) → `PREV` → `OK` 순으로 정합니다.

### 저장 규칙

- 넣을 그룹은 사용 중이어야 합니다(`PERM_BAD_VALUE`).
- SYSADMIN 역할이 든 그룹, SYSADMIN 전용 오브젝트(`dbViewer`) 퍼미션 역할이 든 그룹은 넣을 수 없습니다(`PERM_TEAM_STD_SENSITIVE`). 화면은 이 그룹을 「팀 표준 불가」로 흐리게 둡니다(`DISABLED_RSN`).
- 같은 그룹이 넣기·빼기에 두 번 오면 `PERM_BAD_VALUE` 입니다.
- 사유는 5자 이상(코드 포인트)입니다. 미리보기는 사유를 받지 않습니다.
- 권한을 잃는 사람이 있으면 `CONFIRM_LOSS` = Y 여야 저장합니다(`PERM_NEED_CONFIRM`).
- 저장은 팀마다 한 번씩 부릅니다. 앞 팀이 저장된 뒤 뒤 팀이 실패할 수 있습니다(Q-007).

## 저장 흐름

화면 [저장] → `useTeamStd.ts` `openSave` :210 → 「팀 표준 저장」 창 → `executeSave` :233 의 흐름입니다.

```mermaid
flowchart TD
  A["저장 단추"] --> P1["P-01 팀별 미리보기 PREVIEW_YN=Y"]
  P1 --> W["저장 창: 영향, 사유, 잃는 사람 확인"]
  W --> P2["P-02 팀 하나 저장 saveTeamStd"]
  P2 --> E["적용 엔진 검사, 잠금, 쓰기, 이력"]
  E -->|성공| N{"남은 팀"}
  N -->|있음| P2
  N -->|없음| P3["P-03 알림, 다시 조회"]
  E -. 실패 .-> F["멈춤, 실패 팀과 남은 팀은 창에 남김"]
  F --> P3
```

## 로직 상세

- 줄 번호는 `d0f569e59` 기준입니다.
- 「소스」 줄의 파일 이름 없는 줄 번호는 `CommTeamStdMngService.java` 의 줄입니다.

### 저장 P-01-P-03

<details open>
<summary>**P-01** 팀별 영향 미리보기</summary>

- **입력**: 저장 안 한 변경(팀 → 넣을 그룹·뺄 그룹), 팀 코드 순
- **처리**: 팀마다 `saveTeamStd` 를 `PREVIEW_YN` = Y 로 부릅니다. 서버는 `DEPT_GRP` ADD·DEL 변경을 만들고 `PermApplyService.previewChanges` 로 영향만 셉니다
- **출력**: 팀마다 `impact`(GAIN_USER_CNT · LOSE_USER_CNT · SCREEN_CNT). 저장 창이 팀별 영향과 경고를 보입니다
- **예외**: 바뀐 것 없음 → 화면 「바뀐 것이 없습니다.」. 팀 하나라도 실패하면 창을 열지 않고 오류를 보입니다
- **소스**: `openSave` :210 · 서버 `saveTeamStd` :451 · `collect` :481 · :462-470
</details>

<details>
<summary>**P-02** 팀 하나 저장</summary>

- **입력**: `DEPT_CD` · `APPLY_MEMO` · `CONFIRM_LOSS` · `grids.add.rows`·`grids.del.rows`(ROLE_GROUP_ID)
- **처리**:
  1. DEPT_CD 빔 → `VALIDATION_ERROR: DEPT_CD 가 비었습니다.`
  2. ROLE_GROUP_ID 빔·같은 그룹 두 번 → `PERM_BAD_VALUE`
  3. 변경 0건 → `VALIDATION_ERROR: 바뀐 것이 없습니다.`, 사유 5자 미만 → `VALIDATION_ERROR: 사유를 5자 이상 입력하세요.`
  4. `PermApplyService.applyChanges(changes, memo, confirmLoss)`: 잠금 → 팀 표준 검사 → 영향 다시 계산 → 잃는 사람 확인 → `TB_MCM_SEC_DEPT_ROLEGROUP` 쓰기 → 이력 → 커밋 뒤 `RoleChangedEvent`
- **출력**: `result`(APPLY_ID · CHANGE_CNT)
- **예외**: 엔진 코드 그대로(`PERM_TEAM_STD_SENSITIVE` · `PERM_NEED_CONFIRM` · `PERM_BUSY` · `NOT_FOUND`). 이 팀만 롤백
- **소스**: `saveTeamStd` :451 · :472-476 · 팀 표준 검사 `PermChangeValidator.checkTeamStd`
</details>

<details>
<summary>**P-03** 결과 알림·다시 조회</summary>

- **입력**: 팀별 성공·실패
- **처리**: 성공한 팀은 저장 안 한 변경에서 지웁니다. 실패하면 거기서 멈추고 실패 사유를 창의 「저장 실패 사유」 칸에 둡니다. `PERM_NEED_CONFIRM` 이면 잃는 사람 확인 칸을 다시 보입니다
- **출력**: 모두 성공 → 「n건 저장」. 하나라도 저장했으면 `permChange.notify()`. 끝나면 목록을 다시 조회합니다
- **소스**: `executeSave` :233-277 · `model.ts` `errorText` :382
</details>

### 겹치는 개인 소속 정리 P-04

<details>
<summary>**P-04** 작업대 초안에 개인 소속 빼기 담기</summary>

- **입력**: 고른 팀 소속 중 개인 소속이 팀 표준과 겹치는 줄(`overlapYn` = Y)
- **처리**: 바로 지우지 않습니다. 권한 작업대 초안을 `loadDraft` 로 읽고 `USER_GRP` DEL 줄을 더해 `saveDraft` 합니다. 같은 대상 줄이 이미 있으면 건너뜁니다
- **출력**: 담은 줄 수. 확인 창에서 권한 작업대를 엽니다. 적용은 작업대에서 합니다
- **예외**: 단추는 `saveTeamStd` 권한과 작업대 `loadDraft`·`saveDraft` 권한이 모두 있어야 켜집니다
- **비고**: 팀 표준으로 계속 받으므로 적용해도 권한은 그대로입니다
- **소스**: `useTeamStd.ts` `cleanup` :279 · `cleanup.ts` `addCleanupToDraft` :25 · `model.ts` `overlaps` :314 · `page.tsx` :40
</details>

## 조회 동작

| action | 메서드 | 하는 일 |
|---|---|---|
| `searchTeams` | `searchTeams` :90 | 살아 있는 소속이 있거나 팀 표준이 있는 팀. 구분별 소속 수, 팀 표준 그룹·화면 수, 인사 제외 수, 겹침 수, 팀 상태. `summary` 한 줄 |
| `searchTeamStd` | `searchTeamStd` :208 | 이 팀 표준 그룹(사용 안 함이어도 보임) + 고를 수 있는 사용 중 그룹. 새로 받는 화면 수, 다른 팀 사용, 불가 사유 |
| `searchTeamMembers` | `searchTeamMembers` :265 | 살아 있는 소속. MAIN·SUB·PREV, USER_ID 순. 개인 소속(JSON), 겹침, 받는 화면 수(다른 팀 표준 포함), 사람 상태 |
| `searchHrApplyHist` | `searchHrApplyHist` :355 | 처리 끝난(`PROC_ST` = DONE, INFO 제외) 인사 사건 + 반영 글 + 알림. 기간 기본 오늘-30일 ~ 오늘 |

- `ST` 거르기: `todo` = NOMASTER·NOBASE, `nobase`·`dup`·`nomaster`, 그 밖 = 전체(`matches` :185).
- 팀 코드·팀명 거르기는 화면이 합니다(Q-004). 서버 `KEYWORD` 는 받지만 화면이 보내지 않습니다.
- 반영 글의 이전 팀 = 부서 이동 때 그 사람의 PREV 줄 중 종료가 발령일 ~ 발령일 + 1개월인 다른 팀입니다.
- 알림: 입사·부서 이동의 새 팀이 기준 정보에 없으면 `NOMASTER`, 팀 표준이 없으면 `NOBASE`.
- SQL: `repository/CommTeamStdMngQueryRepository.java`(`liveTeams` :68, `deptGroups` :122, `groups` :147, `groupScreens` :166, `personalOf` :180, `doneHrEvents` :212).

## 데이터

### TB_MCM_SEC_DEPT_ROLEGROUP

| 컬럼 | 길이 | 쓰는 곳 |
|---|---|---|
| `DEPT_CD` PK | 10 | 팀(부서 코드). FK 없음 |
| `ROLE_GROUP_ID` PK | 30 | 팀 표준 그룹(계산). FK 없음 |

- 기간 칸 없음. 행을 넣지 않은 빈 표 = 팀 표준 없음.
- 근거: `V34__perm_team_std.sql`(:49).

### TB_MCM_SEC_USER_TEAM(읽기만)

| 컬럼 | 길이 | 뜻 |
|---|---|---|
| `USER_TEAM_ID` PK | 40 | 소속 ID |
| `USER_ID` · `DEPT_CD` | 30 · 10 | 사람 · 팀 |
| `TEAM_TP` | 10 | `MAIN` 주 팀 · `SUB` 보조 팀 · `PREV` 이전 팀(CHECK) |
| `START_ACTIVE_DATE` · `END_ACTIVE_DATE` | timestamp(6) | 소속 기간. MAIN 은 비면 상시 |
| `RSN` · `EVT_ID` | 300 · 40 | 사유, 만든 인사 사건 |

- 쓰는 코드가 지키는 규칙: 같은 사람·팀 기간 겹침 금지, MAIN 1개·SUB 3개까지(V34 :12).

### 함께 보는 테이블

- `TB_MCM_SEC_USER.HR_ST`: `LEAVE`·`RETIRED` 면 팀 경로를 뺍니다. 빈 값·`ACTIVE` 는 포함합니다
- `TB_MCM_DEPT_INFO`: 팀 이름. 없으면 NOMASTER
- `TB_MCM_SEC_USER_MAPPING`: 개인 소속(겹침 판정)
- `TB_MCM_SEC_HR_EVT`: 인사 사건(`V24__user_lifecycle.sql`)

## 런타임

1. 저장이 커밋되면 엔진이 `RoleChangedEvent` 를 내고 권한 캐시를 비웁니다. 캐시 수명은 [OBJECT 관리 IT 문서](../commObjMng/it.md)의 「런타임」을 보세요.
2. 「살아 있음」은 요청 시각(KST)으로 판정합니다. 소속 종료일이 지나면 저장 없이도 다음 계산부터 빠집니다.
3. 화면은 `usePermChangeRefresh("commTeamStdMng", …, { refreshOnEveryReturn: true })` 로 탭에 돌아올 때마다 목록을 다시 읽습니다.
4. 「소속」은 화면이 지금 시각으로 한 번 더 거릅니다(`liveMembers` :290).

## 처음 값과 배포

| 파일 | 내용 |
|---|---|
| `V24__user_lifecycle.sql` | 인사 사건 표 `TB_MCM_SEC_HR_EVT` |
| `V34__perm_team_std.sql` | 소속 표·팀 표준 표 생성, 이력 대상에 `DEPT_GRP`·`USER_TEAM`, 처음 MAIN 소속 행 |
| `V35__team_std_screen.sql` | 오브젝트 `commTeamStdMng`(action 5개)·메뉴(시스템관리 아래)·SYSADMIN 옛 매핑 |

- 위치: `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser`
- 새 DB 는 기동 시더(`McmMenuSeeder.seedTeamStdMenu`)가 같은 값을 넣습니다.
- 팀 표준 행은 처음에 넣지 않습니다. 빈 표면 지금과 같은 권한입니다.

## 장애 대응

### 팀 표준을 넣었는데 권한이 없을 때

1. 「소속」에서 그 사람이 살아 있는 소속인지 보세요(시작·종료일).
2. 인사 상태가 휴직·퇴직이면 「계산 제외」입니다.
3. 그룹이 사용 중인지, 그룹 안 역할·퍼미션이 맞는지 역할 그룹 관리·역할 관리에서 보세요.
4. 권한 작업대에서 그 사람을 골라 받는 그룹과 버튼을 확인하세요.
5. 방금 저장했다면 캐시를 의심하세요. 다른 인스턴스는 캐시 수명이 지나야 반영됩니다.

### 저장 거절 문구

| 코드·문구 | 원인 | 할 일 |
|---|---|---|
| `VALIDATION_ERROR: 바뀐 것이 없습니다.` | 변경 0건 | 넣기·빼기 먼저 |
| `VALIDATION_ERROR: 사유를 5자 이상 입력하세요.` | 사유 짧음 | 사유 5자 이상 |
| `PERM_TEAM_STD_SENSITIVE` | SYSADMIN·민감 그룹 | 그 그룹 빼고 저장 |
| `PERM_BAD_VALUE` | 사용 안 함 그룹, 같은 그룹 두 번 | 다시 조회 뒤 고름 |
| `PERM_NEED_CONFIRM` | 잃는 사람 있음(미리보기 뒤 생김 포함) | 확인 칸 체크 뒤 저장 |
| `PERM_BUSY` | 다른 적용과 잠금 겹침 | 잠시 뒤 다시 |

- 화면 문구 바꾸기: `model.ts` `errorText` :382.

## 확인 필요

소스를 확인하며 찾은 어긋남입니다. 고치지 않고 적어 둡니다.

- **사유 길이 세는 법**: 화면은 UTF-16 길이로 셉니다(`model.ts:235` `t.length`). 서버는 코드 포인트로 셉니다(`CommTeamStdMngService.java:473`). 이모지 같은 글자가 섞이면 화면은 통과시키고 서버가 거절할 수 있습니다. 1,000자 상한도 화면은 앞뒤 공백을 포함한 길이(`model.ts:236`)로 봅니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `…/commTeamStdMng/page.tsx` | 조회조건·단추·권한 |
| 화면 | `…/commTeamStdMng/useTeamStd.ts` | 서버 호출, 저장 안 한 변경, 저장 창 상태 |
| 화면 | `…/commTeamStdMng/model.ts` | 칩·거르기·후보·저장 조건·오류 글 |
| 화면 | `…/commTeamStdMng/StdPanel.tsx` · `MemberTab.tsx` · `HrTab.tsx` · `SaveModal.tsx` · `cleanup.ts` | 팀 표준, 소속, 인사 내역, 저장 창, 겹침 정리 |
| 서비스 | `…/services/csa/commTeamStdMng/commTeamStdMng.bpmn` | action 분기 |
| 서비스 | `…/csa/commTeamStdMng/service/CommTeamStdMngService.java` | 조회 집계, 저장 위임 |
| 서비스 | `…/csa/commTeamStdMng/repository/CommTeamStdMngQueryRepository.java` | 소속·팀 표준·그룹·인사 SQL |
| 공용 | `…/csa/commPermBench/service/PermApplyService.java` · `PermChangeValidator.java` | 적용 엔진, 팀 표준 검사 |
| 계산 | `…/security/perm/PermGraph.java` · `security/service/UserTeamPeriod.java` | 받는 그룹 합집합, 살아 있음·인사 제외 |
| 시험 | `mcm/api/src/test/…/CommTeamStdMngOasisServiceTest.java` · `…/commTeamStdMng/*.test.ts` | BPMN 연결, 화면 규칙 |
