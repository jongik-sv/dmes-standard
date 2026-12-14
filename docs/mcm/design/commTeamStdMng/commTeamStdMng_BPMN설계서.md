---
screenId: commTeamStdMng
asIsId: 해당 없음 (To-Be only 신규 화면)
moduleId: mcm
moduleGroup: csa
작성일: 2026-12-01
작성자: Agent
---

# mcm 팀 기본 권한 BPMN설계서

> **BackEnd / BPMN 측 확정 값**:
> - 프로세스 ID: `commTeamStdMng` (= serviceId), 프로세스 이름 「팀 기본 권한」
> - BPMN 파일: `src/backend/mcm/api/src/main/resources/services/csa/commTeamStdMng/commTeamStdMng.bpmn`
> - OASIS 객체: `commTeamStdMng`, Bean명: `commTeamStdMngService`
> - 진입 클래스: `com.dongkuk.dmes.mcm.csa.commTeamStdMng.service.CommTeamStdMngService` (`mcm-core`). 5개 action 메서드를 둔다.
> - UI→BFF: `POST /api/mcm/oasis/commTeamStdMng/{action}`
> - BFF→BE: `POST /oasis/commTeamStdMng/{action}`
> - 정본 계약: `docs/perm-bench/role-copy-dedup/phase4-contract.md §3.6`. 이 문서의 action, 요청 키, 응답 키는 그 표와 같다. 계약이 이름만 준 칸은 분석리포트 §4.3 이 정한다(Q-003).
> - 메뉴: `csa/commTeamStdMng`, SYSADMIN 매핑 (`McmMenuSeeder`, V35 SQL)
>
> **명명 룰**: MES 단일 룰. serviceId = screenId = pageId = pageName = `commTeamStdMng`.
>
> **Frontend 연계 값** (기능설계서 §1.2 와 같다): mesModule `m-mcm` / pageId `commTeamStdMng` / 페이지 유형 D.

## §0. 환경 제약

분석리포트 §0 과 같다. 이 화면은 As-Is BPMN 이 없는 신규 화면이므로 「As-Is BPMN ↔ To-Be 매핑」은 해당 없음이고, §1.3 에 To-Be BPMN 구조를 직접 정의한다. 구현은 4단계 항목 T4 가 맡는다.

---

## 1. 프로세스 개요

> **표기 컨벤션**: DB 컬럼명과 테이블명은 SNAKE_CASE, 요청 키와 응답 컬럼은 계약대로 SNAKE_CASE 다(Q-005).

### 1.1 API 엔드포인트 총괄

| API-ID | Method | URL (WAS 경로) | 설명 | action (7 enum) | 트리거 |
|---|---|---|---|---|---|
| API-001 | POST | `/oasis/commTeamStdMng/searchTeams` | 팀 목록과 「할 일」 요약 | search | 화면 진입, B-001, B-002, B-004, 저장 성공 뒤 |
| API-002 | POST | `/oasis/commTeamStdMng/searchTeamStd` | 고른 팀의 팀 표준 그룹과 고를 수 있는 그룹 | search | 팀 행 선택, 저장 성공 뒤 |
| API-003 | POST | `/oasis/commTeamStdMng/searchTeamMembers` | 고른 팀의 소속 | search | 팀 행 선택, 저장 성공 뒤 |
| API-004 | POST | `/oasis/commTeamStdMng/searchHrApplyHist` | 인사 발령 반영 내역 (읽기 전용) | search | B-005, 탭 전환, S-006 변경 |
| API-005 | POST | `/oasis/commTeamStdMng/saveTeamStd` | 팀 표준 저장(바로 적용). `PREVIEW_YN` = Y 이면 영향만 돌려준다 | save | B-003, B-010 |

- FE 호출 경로는 `POST /api/mcm/oasis/commTeamStdMng/{action}` 이다.
- 이 화면이 부르는 다른 화면의 action: 작업대 `commPermBench/loadDraft`, `commPermBench/saveDraft`(B-009). 이 BPMN 에는 넣지 않는다.

### 1.2 API 패턴 자동 판정 결과 (분석리포트 §11 인용)

| 항목 | 값 |
|---|---|
| C1-C6 충족 개수 (분석 §11.1 인용) | 0 |
| 채택 패턴 (3 enum) | OASIS 단일 BPMN |
| API 라우팅 enum (T3-D 결과) | `POST /oasis/{serviceId}/{action}` |
| Q-NNN 등재 여부 | Y (분석 §13) |

### 1.3 BPMN 구조 (To-Be 직접 정의)

As-Is BPMN 이 없어 To-Be 구조를 정의한다. `sequenceFlow` 의 `name` 이 action 이름과 같다. `conditionExpression` 은 쓰지 않는다(oasis-contract-check 6-C-3).

| action (flow name) | flow id | serviceTask id | method | dto / grids | output | 응답 키 (data.result 안) |
|---|---|---|---|---|---|---|
| searchTeams | flow_searchTeams | searchTeamsTask | searchTeams | dto `CommTeamStdMngSearchTeamsRequest` | result | teams, summary |
| searchTeamStd | flow_searchTeamStd | searchTeamStdTask | searchTeamStd | dto `CommTeamStdMngSearchTeamStdRequest` | stdGroups | stdGroups |
| searchTeamMembers | flow_searchTeamMembers | searchTeamMembersTask | searchTeamMembers | dto `CommTeamStdMngSearchTeamMembersRequest` | members | members |
| searchHrApplyHist | flow_searchHrApplyHist | searchHrApplyHistTask | searchHrApplyHist | dto `CommTeamStdMngSearchHrApplyHistRequest` | hrHist | hrHist |
| saveTeamStd | flow_saveTeamStd | saveTeamStdTask | saveTeamStd | dto `CommTeamStdMngSaveTeamStdRequest` + `grids.add.rows` → 파라미터 `add`, `grids.del.rows` → 파라미터 `del` (`grid` 속성 쓰지 않음) | result | result, impact |

공통 규칙:

- `camunda:class` 는 모든 serviceTask 가 `commTeamStdMngService` 이다.
- 모든 serviceTask 에 `output` 을 명시한다(6-C-2). 그리드가 하나인 action 은 서비스 메서드가 `List` 를 돌려주고 `output="<그리드 키>"` 로 `grids.<키>.rows` 에 담는다(6-D-1). 그리드가 둘 이상인 searchTeams, saveTeamStd 는 `Map<String,Object>` 를 돌려주고 `output="result"` 로 `data.result` 에 담으며, FE `unwrapPayload` 가 키를 펼친다(6-D-2).
- 서비스 클래스에 `@Transactional` 을 쓰지 않는다(6-B-1). 트랜잭션은 process 속성 `<camunda:property name="tx" value="txBiz"/>` 로 둔다.
- `serviceTask` 에 `grid` 속성을 쓰지 않는다(6-C-1). 저장 action `saveTeamStd` 는 `grids.add.rows`, `grids.del.rows` 가 메서드 파라미터 `add`, `del` 에 자동 연결된다(6-E-3, 이름이 글자 단위로 같아야 한다). `params` 에 배열을 두지 않는다(6-E-2).
- 요청의 `meta.userId` 를 믿지 않는다. 적용자는 인증된 사용자다.
- 이 서비스는 소속 표(`TB_MCM_SEC_USER_TEAM`)에 쓰지 않는다(D47).
- 계산(받는 그룹, 화면 수, 영향)은 `EffectiveMemberships` 와 `PermGraph`(phase4-contract §3.2)를 쓴다. 이 서비스가 계산을 따로 만들지 않는다.

서비스 분담 (`BE` = `mcm-core/.../mcm/csa/commTeamStdMng`):

| 클래스 | 맡는 action | 구현 항목 |
|---|---|---|
| `service/CommTeamStdMngService` | 5개 진입점. 조회 4개는 아래 저장소로 처리하고, saveTeamStd 는 적용 엔진에 위임한다 | T4 |
| `repository/CommTeamStdMngQueryRepository` | searchTeams, searchTeamStd, searchTeamMembers, searchHrApplyHist 의 목록 조회 | T4 |
| `dto/*` | 요청 DTO 5종 | T4 |
| (공용) `PermApplyService`, `PermChangeValidator` | `DEPT_GRP` ADD/DEL 의 검증, 잠금, 쓰기, 이력, 이벤트 | E4 |

BPMN 뼈대 (T4 가 만든다):

```xml
<bpmn:process id="commTeamStdMng" name="팀 기본 권한" isExecutable="true">
  <bpmn:extensionElements>
    <camunda:properties><camunda:property name="tx" value="txBiz"/></camunda:properties>
  </bpmn:extensionElements>
  <bpmn:startEvent id="start"/>
  <bpmn:sequenceFlow id="flow_to_gw" sourceRef="start" targetRef="actionGateway"/>
  <bpmn:exclusiveGateway id="actionGateway">
    <bpmn:extensionElements><camunda:properties>
      <camunda:property name="input" value="action"/>
    </camunda:properties></bpmn:extensionElements>
  </bpmn:exclusiveGateway>
  <!-- action 5개마다 아래 3개 한 벌 -->
  <bpmn:sequenceFlow id="flow_saveTeamStd" name="saveTeamStd" sourceRef="actionGateway" targetRef="saveTeamStdTask"/>
  <bpmn:serviceTask id="saveTeamStdTask" name="팀 표준 저장" camunda:class="commTeamStdMngService">
    <bpmn:extensionElements><camunda:properties>
      <camunda:property name="method" value="saveTeamStd"/>
      <camunda:property name="output" value="result"/>
      <camunda:property name="dto" value="com.dongkuk.dmes.mcm.csa.commTeamStdMng.dto.CommTeamStdMngSaveTeamStdRequest"/>
    </camunda:properties></bpmn:extensionElements>
  </bpmn:serviceTask>
  <bpmn:endEvent id="endSaveTeamStd"/>
</bpmn:process>
```

### 1.4 요청과 응답 body 계약

| action | 요청 `params` | 요청 `grids` | 응답 (그리드: 컬럼) |
|---|---|---|---|
| searchTeams | `KEYWORD`(선택, 화면은 보내지 않음), `ST` (all, todo, nobase, dup, nomaster) | 없음 | teams: DEPT_CD, DEPT_NM, MAIN_CNT, SUB_CNT, PREV_CNT, STD_GRP_CNT, STD_GRP_NMS, SCREEN_CNT, LEAVE_CNT, DUP_CNT, ST_CD / summary: NOBASE_TEAM_CNT, NOBASE_MEMBER_CNT, DUP_CNT, PREV_SOON_CNT, NOMASTER_CNT, RECENT_HR_CNT |
| searchTeamStd | `DEPT_CD` | 없음 | stdGroups: ROLE_GROUP_ID, ROLE_GROUP_NM, SELECTED_YN, DISABLED_RSN, ROLE_NMS, SCREEN_CNT, NEW_SCREEN_CNT, OTHER_TEAM_NMS |
| searchTeamMembers | `DEPT_CD` | 없음 | members: USER_ID, USER_NM, TEAM_TP, START_ACTIVE_DATE, END_ACTIVE_DATE, HR_ST, STD_GRP_NMS, PERSONAL_GRPS_JSON, DUP_CNT, SCREEN_CNT, ST_CD |
| searchHrApplyHist | `DEPT_CD`(선택, 비면 전체), `FROM_DT`, `TO_DT` (`yyyyMMdd`) | 없음 | hrHist: EVT_DT, EVT_TP, ORDER_NO, USER_ID, USER_NM, FROM_DEPT_CD, TO_DEPT_CD, APPLY_DESC, ALERT_CD |
| saveTeamStd | `DEPT_CD`, `APPLY_MEMO`(저장 때 필수), `CONFIRM_LOSS` (Y/N), `PREVIEW_YN` (Y/N, 기본 N) | `add.rows`, `del.rows` (컬럼 ROLE_GROUP_ID) | result: APPLY_ID, CHANGE_CNT / impact (`PREVIEW_YN` = Y 일 때만): GAIN_USER_CNT, LOSE_USER_CNT, SCREEN_CNT |

- 컬럼 이름과 순서는 분석리포트 §4.3 과 같다(G1-G7, 50 컬럼).
- `PERSONAL_GRPS_JSON` 의 원소는 camelCase `{groupId, groupNm, endDate, overlapYn}` 이다. FE 타입 파일이 이 모양을 다룬다.
- `PREVIEW_YN` = Y 이면 `result` 는 비어 있고 `impact` 만 온다. `PREVIEW_YN` ≠ Y 이면 `impact` 는 오지 않는다(Q-002).
- `ST` = todo 는 NOMASTER 또는 NOBASE 인 팀이다.

---

## 2. 프로세스별 BPMN 상세

### 2.1 화면 초기화 프로세스

```
[화면 진입]
    ▼
POST /oasis/commTeamStdMng/searchTeams (API-001)  { ST: all }
    ▼
응답: teams, summary → 팀 목록과 「할 일」 줄을 그린다
    ▼
첫 팀을 고른다 → 팀 선택 프로세스(§2.2)
```

### 2.2 팀 선택 프로세스

```
[팀 행 클릭]
    ▼
병렬로 두 호출
    ├─→ searchTeamStd (API-002)      { DEPT_CD } → 팀 표준 칸
    └─→ searchTeamMembers (API-003)  { DEPT_CD } → 소속 탭, 탭 이름의 n
    ▼
인사 탭이 열려 있고 S-006 = 이 팀 관련 → searchHrApplyHist (API-004) { DEPT_CD, FROM_DT, TO_DT }
```

서버 규칙 (조회 4개 공통):

- 오늘 = KST(`Asia/Seoul`) 하나다(A7). 소속이 살아 있다는 판정은 `UserTeamPeriod.live` 와 같다.
- 인사 상태가 LEAVE, RETIRED 인 사람은 「계산 제외」 이다(`UserTeamPeriod.hrExcluded`, A6). 팀 표준으로 받는 그룹, 받는 화면, 겹침 수에서 뺀다.

### 2.3 조회 프로세스 (searchTeams, searchTeamStd, searchTeamMembers)

```
searchTeams
  1. 팀 집합 = MDM 마스터코드 DEPT 항목 ∪ (살아 있는 TB_MCM_SEC_USER_TEAM 의 DEPT_CD) (2026-12-14, 옛 TB_MCM_DEPT_INFO 대체. MDM 을 조회할 수 없으면 오류)
  2. 팀마다 센다
       MAIN_CNT, SUB_CNT, PREV_CNT = 살아 있는 소속 행 수 (휴직 포함)
       LEAVE_CNT = 그중 HR_ST = LEAVE
       STD_GRP_CNT, STD_GRP_NMS = TB_MCM_SEC_DEPT_ROLEGROUP 의 사용 중 그룹
       SCREEN_CNT = 팀 표준 그룹이 여는 화면 수 (PermGraph 계산)
       DUP_CNT = 계산 제외가 아닌 사람 중 팀 표준 그룹을 개인 소속(USER_MAPPING)으로도 가진 (사람, 그룹) 수
       ST_CD = NOMASTER → NOBASE → DUP → OK 순서로 처음 맞는 값
  3. ST 로 거른다. DEPT_CD 오름차순
  4. summary 는 거르기 전 모든 팀을 센다 (한 행)
       NOBASE_TEAM_CNT = 부서 기준 정보에 있고 팀 표준이 없는 팀 수
       NOBASE_MEMBER_CNT = 그 팀들의 소속 행 수
       PREV_SOON_CNT = 종료일까지 7일 이하인 PREV 행의 사람 수
       RECENT_HR_CNT = 최근 7일 처리된 인사 이벤트 수

searchTeamStd
  1. 팀 표준 그룹(SELECTED_YN = Y)과 고를 수 있는 사용 중 그룹(SELECTED_YN = N)을 한 목록으로 준다
  2. DISABLED_RSN: SYSADMIN 역할을 가진 그룹 = SYSADMIN, dbViewer 권한 역할을 가진 그룹 = SENSITIVE
  3. NEW_SCREEN_CNT = 저장된 팀 표준에 이 그룹을 더하면 늘어나는 화면 수
  4. OTHER_TEAM_NMS = 이 그룹을 팀 표준으로 쓰는 다른 팀 이름

searchTeamMembers
  1. 이 팀의 살아 있는 소속 행(MAIN, SUB, PREV)을 사람과 함께 준다
  2. STD_GRP_NMS = 팀 표준 그룹 이름 (계산 제외면 비움)
  3. PERSONAL_GRPS_JSON = 그 사람의 살아 있는 개인 소속, overlapYn = 팀 표준과 같은 그룹이면 Y
  4. ST_CD = LEAVE → NOMASTER → NOBASE(MAIN 만) → SOON(PREV, 7일 이하) → PREV → OK 순서로 처음 맞는 값
```

- 셋 다 읽기만 한다. 쓰지 않는다.
- 같은 사람이 같은 팀에 PREV 와 MAIN 으로 겹쳐 있어도 행은 소속 행마다 하나다.

### 2.4 인사 발령 반영 내역 프로세스 (searchHrApplyHist)

```
POST /oasis/commTeamStdMng/searchHrApplyHist (API-004)  { DEPT_CD?, FROM_DT, TO_DT }
    ▼
서버
    1. TB_MCM_SEC_HR_EVT 중 처리가 끝난 이벤트, EVT_DT 가 FROM_DT-TO_DT 안인 것
    2. DEPT_CD 가 있으면 이 팀이 옛 팀 또는 새 팀인 것, 또는 이 팀에 소속 행이 있는 사람의 것
    3. 이벤트가 만든 소속 행(EVT_ID 로 연결)을 APPLY_DESC 글로 만든다
    4. ALERT_CD
         새 팀 코드가 부서 기준 정보에 없음 → NOMASTER
         새 팀에 팀 표준이 없음(휴직, 퇴직 제외) → NOBASE
         그 밖 → NONE
    5. EVT_DT 내림차순
    ▼
응답: hrHist
```

- 읽기 전용이다. 대기 · 확인 · 보류 상태를 만들지 않고 알림은 반영을 막지 않는다(D47).
- 겸직(SUB) 발령 종류는 만들지 않는다(계약 §0.2). 있으면 SUB 행 이벤트도 같은 방식으로 글을 만든다.

### 2.5 저장 미리보기 프로세스 (saveTeamStd, `PREVIEW_YN` = Y)

```
[B-003 저장] (선행: 고친 팀 ≥ 1)
    ▼
고친 팀마다 POST /oasis/commTeamStdMng/saveTeamStd (API-005)  { DEPT_CD, PREVIEW_YN: Y } + grids.add, grids.del
    ▼
서버 (process 수준 tx=txBiz, 쓰기 없음)
    1. V-003 변경 있음 → V-004 중복 → V-005 팀 코드 → V-006 그룹 → V-007 민감
    2. 영향 = 적용 전 그래프와 적용 후 그래프(DEPT_GRP ADD/DEL 반영)의 차이
       대상 사람 = 이 팀의 살아 있는 소속 사람. 계산 제외 사람은 받는 그룹이 없어 영향 수에 들지 않는다
    ▼
응답: impact (GAIN_USER_CNT, LOSE_USER_CNT, SCREEN_CNT)  → P-001
```

- 검사에서 막히면 그 팀 줄에 사유를 붉게 보이고 P-001 은 열되 「저장 실행」 은 켜지지 않는다(Q-007).
- 미리보기는 잠금도 이력도 만들지 않는다.

### 2.6 저장 프로세스 (saveTeamStd)

```
[B-010 저장 실행] (선행: D-001 5자 이상, 줄어드는 사람이 있으면 D-002 체크)
    ▼
고친 팀마다 순서대로
POST /oasis/commTeamStdMng/saveTeamStd (API-005)  { DEPT_CD, APPLY_MEMO, CONFIRM_LOSS } + grids.add, grids.del
    ▼
서버 (process 수준 tx=txBiz 한 트랜잭션, 팀 하나)
    1. 입력 검사: V-003, V-001, V-002, V-004, V-005, V-006, V-007 (VALIDATION_ERROR 와 NOT_FOUND 는 잠금 전에 돌려준다)
    2. 잠금: TB_MCM_SEC_TEAM_LOCK 의 DEPT_CD 행 FOR UPDATE WAIT 5 (`dept:{DEPT_CD}`). 행이 없으면 같은 트랜잭션에서 먼저 추가한다. 첫 추가가 겹치면(ORA-00001), 시간 초과나 교착이면 PERM_BUSY
    3. 잠근 뒤 다시 읽는다. 이미 팀 표준인 그룹 ADD 와 팀 표준이 아닌 그룹 DEL 은 아무 일도 하지 않는다
    4. 영향을 §2.5 와 같은 규칙으로 계산한다
    5. 확인: LOSE_USER_CNT ≥ 1 이고 CONFIRM_LOSS ≠ Y 이면 PERM_NEED_CONFIRM
    6. 쓴다: TB_MCM_SEC_DEPT_ROLEGROUP insert / delete
    7. 이력: TB_MCM_SEC_PERM_HIS 한 줄(CHANGE_CNT, GAIN_USER_CNT, LOSE_USER_CNT, APPLY_MEMO),
            TB_MCM_SEC_PERM_HIS_DTL 실제로 쓴 줄 수만큼 (TARGET_TP = DEPT_GRP, KEY1 = DEPT_CD, KEY2 = ROLE_GROUP_ID)
    8. 커밋 뒤(AFTER_COMMIT)에 RoleChangedEvent 를 발행한다. roleIds = 넣은 그룹과 뺀 그룹이 가진 역할의 합집합. 비면 발행하지 않는다
    ▼
응답:
    ├─→ 200: result(APPLY_ID, CHANGE_CNT) → 알림, 성공한 팀을 변경에서 지움
    ├─→ PERM_NEED_CONFIRM: P-001 의 D-002 강조 (LOSE_USER_CNT 는 미리보기로 이미 알고 있다)
    ├─→ PERM_BUSY: 토스트. 변경은 그대로 둔다
    ├─→ PERM_TEAM_STD_SENSITIVE, NOT_FOUND, PERM_BAD_VALUE: 토스트. 팀 표준 칸을 다시 읽는다
    └─→ 그 밖의 `BusinessException`: 토스트. 그 팀은 전체 롤백
```

- 어느 단계에서 실패해도 그 팀은 전체를 롤백한다. 앞서 성공한 팀은 되돌리지 않는다(Q-007).
- 쓰기는 `PermApplyService` 가 맡는다. 이 서비스는 변경 목록(`PermChange` tp = DEPT_GRP, op = ADD 또는 DEL, key1 = DEPT_CD, key2 = ROLE_GROUP_ID)을 만들어 넘긴다. 초안 없이 변경 목록을 바로 적용하는 입구는 E4 가 연다(Q-002).
- 모두 아무 일도 하지 않은 저장은 이력 머리를 CHANGE_CNT 0 으로 남기지 않고 「바뀐 것이 없습니다」 로 끝낸다. 이벤트도 발행하지 않는다.

### 2.7 겹치는 개인 소속 정리 (B-009, 이 BPMN 밖)

```
[B-009] (선행: 겹침 N ≥ 1)
    ▼
POST /oasis/commPermBench/loadDraft            → 내 초안 변경 목록
    ▼
FE: 겹치는 줄마다 USER_GRP DEL (KEY1 = USER_ID, KEY2 = ROLE_GROUP_ID) 을 더한다. 이미 있으면 더하지 않는다
    ▼
POST /oasis/commPermBench/saveDraft            → 전체 교체 (grids.changes.rows)
    ▼
알림 + 「작업대 열기」 (P-003). 실제 삭제는 작업대 「초안 적용」 때 한다
```

- 이 화면은 개인 소속(`USER_MAPPING`)에 쓰지 않는다(A1).
- 작업대 `saveDraft` 가 `PERM_FORBIDDEN`, `PERM_BAD_VALUE` 를 돌려주면 토스트로 보인다.

---

## 3. 에러 처리 매트릭스

OASIS 실행기는 비즈니스 거부(mcm 공통 `BusinessException`)를 HTTP 200 + `meta.success=false` + `meta.message` 로 돌려준다. 코드는 `meta.message` 맨 앞에 `CODE: 상세` 로 둔다.

| 의미상 HTTP | 에러 코드 | 실제 전달 | 화면 처리 | 사용자 메시지 |
|---|---|---|---|---|
| 400 | VALIDATION_ERROR (V-002 사유 1,000자 초과) | 200 + success=false | 토스트(error) | 기능설계서 §6 문구 |
| 401 | UNAUTHORIZED | 포털 처리 | 로그인 페이지 리다이렉트 | - |
| 403 | FORBIDDEN (토큰 없음) | 포털 게이트 | 토스트(error) | 「권한이 없습니다」 |
| 404 | NOT_FOUND (V-005, V-006) | 200 + success=false | 토스트(warning) + 다시 읽기 | 기능설계서 §6 문구 |
| 400 | **PERM_BAD_VALUE** (V-004) | `PERM_BAD_VALUE: {ROLE_GROUP_ID}` | 토스트, 팀 표준 칸 다시 읽기 | 「같은 그룹이 두 번 들어 있습니다: {ROLE_GROUP_ID}」 |
| 422 | **PERM_TEAM_STD_SENSITIVE** (V-007) | `PERM_TEAM_STD_SENSITIVE: {ROLE_GROUP_ID}` | 토스트, 팀 표준 칸 다시 읽기 | 「시스템관리자 그룹과 민감 그룹은 팀 표준에 넣을 수 없습니다: {ROLE_GROUP_ID}」 |
| 422 | **PERM_NEED_CONFIRM** (XV-001) | `PERM_NEED_CONFIRM: {LOSE_USER_CNT}` | P-001 확인 체크 강조 | 「줄어드는 사람이 {n}명 있습니다. 확인한 뒤 저장하세요.」 |
| 409 | **PERM_BUSY** (XV-002) | `PERM_BUSY: {상세}` | 토스트, 변경 유지 | 「다른 변경이 진행 중입니다. 잠시 뒤 다시 저장하세요.」 |
| 500 | INTERNAL_ERROR | 200 + success=false 또는 5xx | 토스트(error) | 「서버 오류가 발생했습니다」 |
| timeout | - | - | 로딩 해제 + 토스트 | 「요청 시간이 초과되었습니다」 |
| network | - | - | 로딩 해제 + 토스트 | 「네트워크 연결을 확인해주세요」 |

- 오류는 mcm 공통 `BusinessException` 으로 던지고 문구는 `CODE: 상세` 이다. mcm-core 는 oasis 에 의존하지 않는다(ArchUnit).
- 코드와 상세의 구분자는 첫 번째 `: ` 이다. FE 는 앞부분이 위 코드 중 하나일 때만 코드별 처리를 하고, 아니면 전체 문구를 토스트로 보인다.
- 저장의 모든 에러는 그 팀 롤백을 뜻한다.
- `PERM_CONFLICT` 는 이 화면에 없다. 초안과 지문이 없기 때문이다. 작업대 초안과의 겹침은 작업대 적용 때 `dept:` 지문이 잡는다.

---

## 4. 데이터 연동 및 부수 효과

### 4.1 상태 변경 시 부수 효과

| 상태 전이 | 부수 효과 | 대상 모듈 | 설명 |
|---|---|---|---|
| 팀 표준 저장 성공 | DEPT_ROLEGROUP insert/delete | mcm | 그룹마다 한 줄 |
| 팀 표준 저장 성공 | PERM_HIS, PERM_HIS_DTL 추가 | mcm | 누가, 언제, 무엇을, 몇 명에게. TARGET_TP `DEPT_GRP` |
| 팀 표준 저장 성공 | `RoleChangedEvent` 를 `TransactionSynchronization` 의 afterCommit 에서 발행한다. 롤백이면 발행하지 않는다. 모두 no-op 이거나 그룹에 역할이 없으면 발행하지 않는다 | mcm | `UserPermCache` 가 전체 무효화. 소속 전원의 권한이 다음 요청부터 바뀐다. 공지 게시판 JWT `ROLE_` 클레임은 다음 로그인 · 토큰 갱신 때 반영된다(계약 §0.2) |
| 미리보기 | 없음 | mcm | 쓰지도 잠그지도 않는다 |

### 4.2 참조 무결성

| 관계 | 제약 | 위반 시 |
|---|---|---|
| DEPT_ROLEGROUP.DEPT_CD → MDM 마스터코드 DEPT | DB 외래 키 없음(스키마가 다름). 저장 때 V-005 로 확인 | 「부서 기준 정보에 없는 팀은 …」 |
| DEPT_ROLEGROUP.ROLE_GROUP_ID → TB_MCM_SEC_ROLEGROUP | DB 외래 키 없음. 저장 때 V-006 으로 확인 | 「사용 중인 역할 그룹만 …」 |
| 역할 그룹 삭제 | 팀 표준에 쓰인 그룹은 삭제를 막는다(Q4). 이 화면과 별개로 역할 그룹 화면이 검사한다 | 「팀 표준 n곳에서 쓰는 그룹」 |
| PERM_HIS_DTL.APPLY_ID → PERM_HIS | FK | 이력 머리 없이 줄을 넣을 수 없다 |

### 4.3 동시 수정 방지

```
이 화면은 초안이 없어 범위 지문을 쓰지 않는다.
saveTeamStd:  TB_MCM_SEC_TEAM_LOCK 의 DEPT_CD 행을 FOR UPDATE WAIT 5 로 잠근다(`dept:{DEPT_CD}`, 행이 없으면 먼저 추가).
              잠근 뒤 팀 표준을 다시 읽고 ADD 가 이미 있거나 DEL 이 없으면 아무 일도 하지 않는다.
              두 관리자가 같은 팀을 동시에 저장하면 잠금으로 직렬화되고, 늦은 쪽은 앞선 결과 위에 자기 변경을 더한다.
              대기 5초를 넘으면 PERM_BUSY 다.
작업대 팀 칸의 초안과의 겹침:
              작업대 apply 가 `dept:` 지문으로 잡는다(PERM_CONFLICT). 이 화면은 관여하지 않는다.
알려진 한계:
  1. 영향 수는 미리보기와 저장 사이에 다른 변경이 끼면 달라질 수 있다. 저장이 잠금 안에서 다시 계산하고, 줄어드는 사람이 생기면 PERM_NEED_CONFIRM 이 막는다.
  2. 인사 이벤트(`UserTeamSync`)가 같은 시간에 소속 행을 바꾸면 영향 수가 어긋날 수 있다. 소속 행은 이 화면이 잠그지 않는다.
```

### 4.4 트랜잭션 경계

| 액션 | 트랜잭션 범위 | 비고 |
|---|---|---|
| searchTeams, searchTeamStd, searchTeamMembers, searchHrApplyHist | process 기본 트랜잭션, 읽기만 | 같은 계산(`EffectiveMemberships`, `PermGraph`)을 쓴다 |
| saveTeamStd (`PREVIEW_YN` = Y) | 읽기만 | 쓰지 않는다 |
| saveTeamStd | 한 트랜잭션 (팀 하나): 잠금 → 검증 → 영향 → 쓰기 → 이력 | 실패하면 그 팀 전체 롤백. 이벤트는 커밋 뒤 |

### 4.5 이력 값 형식

commPermBench BPMN설계서 §4.5 와 같은 형식이다. 다른 점만 적는다.

| 항목 | 형식 |
|---|---|
| TARGET_TP | `DEPT_GRP` |
| KEY1, KEY2 | DEPT_CD, ROLE_GROUP_ID |
| OP_TP | ADD, DEL |
| BEFORE_VAL, AFTER_VAL | ADD: `N` → `Y`, DEL: `Y` → `N` (팀 표준 연결 있음 여부) |
| PERM_HIS 메모 | APPLY_MEMO |
| 아무 일도 하지 않은 저장 | 이력을 남기지 않는다 |

---

## 5. 화면 생명주기

| 단계 | 이벤트 | 동작 | 호출 액션 |
|---|---|---|---|
| onMount | 화면 진입 | 팀 목록을 읽고 첫 팀을 고른다(§2.1) | searchTeams, searchTeamStd, searchTeamMembers |
| onFocus | 사용자 관리나 작업대에서 돌아옴 | 팀 목록과 고른 팀의 팀 표준, 소속을 다시 읽는다. 저장 안 한 변경은 남긴다 | searchTeams, searchTeamStd, searchTeamMembers |
| onUnmount | 화면 이탈 | 저장 안 한 변경이 있으면 브라우저 이탈 확인을 한 번 보인다. 변경은 화면 안에만 있어 이탈하면 사라진다 | - |
| onBeforeUnload | 새로고침, 닫기 | 저장 안 한 변경이 있으면 브라우저 기본 확인 | - |

---

## 6. 특이사항 / 설계 결정

### 6.1 [확인필요] 인용 (분석리포트 §13 의 BPMN 관련만)

| 분석리포트 §13 ID | 항목 | 분류 | 영향도 | 결정 | 근거 | 상태 |
|---|---|---|---|---|---|---|
| Q-002 | 저장 전 영향 미리보기와 초안 없는 적용 입구 | API | 중간 | `saveTeamStd` 에 `PREVIEW_YN` 을 더하고, 초안 없이 변경 목록을 바로 적용하는 입구를 E4 가 연다 | T4, E4 가 확인 | open |
| Q-003 | 계약에 없는 입력 · 출력 칸 | API | 중간 | 분석 §4.3 의 칸을 설계 기준으로 한다 | T4 가 확인 | open |
| Q-005 | 요청 키 표기 | API | 낮음 | 계약 표기(SNAKE_CASE). 배열은 `grids` | 가이드 정리는 별도 | open |
| Q-007 | 여러 팀 한 번에 저장 | API | 낮음 | 팀마다 호출한다 | 없음 | open |
| Q-009 | A1 옮기는 날 복사된 팀 표준 행 | 데이터 | 중간 | 지우지 않는다. 작업대 초안으로 정리한다 | 사용자 결정 | 확정(2026-12-01) |
| Q-010 | A2 팀 표준에서 그룹을 뺄 때 유예 | 데이터 | 중간 | 유예 없이 바로 뺀다 | 사용자 결정 | 확정(2026-12-01) |
| Q-013 | A6 인사 상태 | 데이터 | 낮음 | HR_ST 가 비면 활성 | 사용자 결정 | 확정(2026-12-01) |
| Q-014 | A7 시계 | 데이터 | 낮음 | KST 하나 | 사용자 결정 | 확정(2026-12-01) |
| Q-015 | 겹침 정리와 작업대 초안 | 연동 | 중간 | `loadDraft` 뒤 합쳐 `saveDraft` | 없음 | resolved (전체 교체 규칙을 따라 합쳐 보낸다) |

### 6.2 검토한 대안

| 대안 | 장점 | 단점 | 채택 | 사유 |
|---|---|---|---|---|
| 저장을 이 서비스가 표에 직접 쓴다 | 적용 엔진 변경이 없다 | 검증, 잠금, 이력, 이벤트를 따로 만든다. 작업대 팀 칸과 규칙이 갈린다 | × | D40: 엔진 하나(`DEPT_GRP`) |
| 팀 여러 곳을 한 요청으로 저장한다 | 호출이 한 번이다 | 한 트랜잭션이 길고 한 팀 실패가 전체를 되돌린다 | × | 팀마다 호출한다(Q-007) |
| 미리보기를 별도 action 으로 둔다 | 저장 action 이 단순하다 | action 이 6개가 되어 계약과 다르다 | × | 같은 검증을 쓰는 `PREVIEW_YN` 으로 한다(Q-002) |
| 소속 행을 고치는 action 을 둔다 | 인사 오류를 바로 고친다 | 인사 결과를 MES 가 바꾼다 | × | D47 |
| 커밋 전에 RoleChangedEvent 를 발행한다 | 구현이 단순하다 | 다른 요청이 옛 값을 캐시에 다시 올릴 수 있다 | × | 커밋 뒤 발행 |
