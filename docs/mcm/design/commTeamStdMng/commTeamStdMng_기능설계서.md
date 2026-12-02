---
screenId: commTeamStdMng
asIsId: 해당 없음 (To-Be only 신규 화면)
moduleId: mcm
moduleGroup: csa
작성일: 2026-12-01
작성자: Agent
---

# mcm 팀 기본 권한 기능설계서

> 이 문서의 모든 표는 `commTeamStdMng_분석리포트.md` 를 그대로 인용한다. 분석리포트에 없는 행을 더하지 않는다. 컬럼 이름은 `docs/perm-bench/role-copy-dedup/phase4-contract.md §3.6` 과 분석리포트 §4.3 을 따른다.

## §0. 환경 제약

분석리포트 §0 과 같다. R-13, R-14 는 적용 대상이 없어 N/A 이고, 시안 `docs/perm-bench/role-copy-dedup/perm-mng-screen.html` 의 `#scrTeam` 이 As-Is 자료를 대신한다.

## 1. 화면 개요

### 1.1 업무/설계 측면

| 항목 | 내용 |
|---|---|
| **화면명** | 팀 기본 권한 |
| **화면 식별자** | commTeamStdMng |
| **모듈** | mcm (공통관리) / moduleGroup csa (시스템관리) |
| **화면 목적** | 팀마다 팀 표준 역할 그룹을 고르고 저장한다. 저장하면 그 팀 소속(주 · 보조 · 이전) 전원의 권한이 바로 바뀐다. 소속 사람과 ERP 인사 발령 반영 내역은 읽기 전용으로 본다 |
| **주요 사용자** | 시스템 관리자, 권한 운영 담당자 |
| **접근 경로** | 포털 → 공통관리 → 권한관리 → 팀 기본 권한 (2026-12-03 시스템관리에서 이동, 화면 코드 경로는 csa 그대로) |

### 1.2 Frontend 개발 연계 값

| 항목 | 값 | 근거 / 룰 |
|---|---|---|
| moduleId | mcm | 01 A.1 |
| moduleGroup | csa | 01 A.2 |
| mesModule | m-mcm | 01 A.4.5 |
| 적용 명명 룰 | MES 단일 룰 | moduleId 가 mpn 이 아니다 |
| 화면식별자 (screenId) | commTeamStdMng | 01 A.4.1 |
| pageName | commTeamStdMng | MES: screenId 와 같다 |
| pageId | commTeamStdMng | MES: screenId 와 같다 |
| serviceId | commTeamStdMng | MES/APS 공통 |
| 페이지 유형 | D (다중 그리드) | 응답 그리드 7개, 화면에 보이는 목록 3개 (분석 §4.3) |
| 주요 API path (UI→BFF) | `POST /api/mcm/oasis/commTeamStdMng/{action}` | 04 A.2-3 |
| 주요 API path (BFF→BE) | `POST /oasis/commTeamStdMng/{action}` | 04 A.2-3 |
| Frontend 파일명 | `commTeamStdMng.tsx` (엔트리), 구현 `m-mcm/page-components/csa/commTeamStdMng/{page.tsx, api.ts, types.ts}` | 01 A.4, 형제 화면 `commPermBench` |
| tsup entry key | `pages/csa/commTeamStdMng` | 01 A.4.6 |
| page-registry 키 | `csa/commTeamStdMng` | 형제 화면 `lib/generated/page-registry.ts` |
| 요청 body | `{ meta, params, grids }`. 목록 입력(넣을 그룹, 뺄 그룹)은 `grids.add.rows`, `grids.del.rows` | `commRoleMng/api.ts`, Q-005 |
| 응답 | 그리드 하나인 action 은 `grids.<키>.rows`, 둘 이상인 action(searchTeams, saveTeamStd)은 `data.result` 안의 키를 FE 가 펼친다. 실패는 HTTP 200 + `meta.success=false` | 같음 |

---

## 2. 화면 영역 정의

| 영역ID | 영역명 | 설명 |
|---|---|---|
| A-BTN | 버튼 영역 | 조회, 초기화, 저장(B-001-B-003)과 「저장 안 한 변경: 팀 N곳」 안내 |
| A-FILTER | 조회 조건과 할 일 줄 | S-001-S-003, 할 일 요약(G2), B-004, B-005 |
| A-GRID | 팀 목록 | G1 (8열) |
| A-DETAIL | 팀 표준 역할 그룹 칸 | G3, S-004, B-006-B-008, GB-001, GB-002, 저장 영향 안내 |
| A-GRID-EXT | 아래 탭 영역 | 「소속」(G4, B-009), 「인사 발령 반영 내역」(G5, S-006) |

---

## 3. 조회조건 정의 (영역: A-FILTER)

**인용 검증 미니 표**:

| 검증 항목 | 측정 방법 | 결과 |
|---|---|---|
| 행 수 일치 | 본 §3 행 == 분석 §4.2 행 (8) | ✓ |
| 화면 표시명 일치 | 분석 §4.2 와 글자 단위 동일 | ✓ |
| 입력 방식 enum | TextBox, ComboBox, CheckBox, DatePicker, Lookup | ✓ |

| 필드ID | DB 컬럼명 | 화면 표시명 | 입력 방식 | 필수 | 기본값 | 설명 |
|---|---|---|---|---|---|---|
| S-001 | DEPT_CD | 팀 코드 | TextBox | N | (빈 값) | 화면 안에서 거른다(대소문자 무시, 부분 일치). 서버 `KEYWORD` 는 보내지 않는다(Q-004). Enter 로 조회 |
| S-002 | DEPT_NM | 팀명 | TextBox | N | (빈 값) | 화면 안에서 거른다(부분 일치). S-001 과 AND |
| S-003 | ST_CD | 상태 | ComboBox | N | 전체 | 요청 키 `ST`. 값: 전체(all), 할 일 있음(todo), 팀 표준 없음(nobase), 겹치는 개인 소속 있음(dup), 부서 기준 정보에 없음(nomaster). 「할 일 있음」 = 부서 기준 정보에 없음 또는 팀 표준 없음 |
| S-004 | ROLE_GROUP_ID | 팀 표준 그룹 고르기 | ComboBox | N | (빈 값) 「그룹 고르기」 | 선택 후보 = G3 에서 SELECTED_YN = N 인 그룹. DISABLED_RSN 이 있으면 비활성이고 이름 뒤에 「— 팀 표준 불가」 를 붙인다. 고르면 「넣기」(B-006)가 켜진다 |
| S-005 | - | 아래 탭 | ComboBox (탭) | Y | 소속 | 「소속 (n)」, 「인사 발령 반영 내역」. n 은 G4 건수 |
| S-006 | DEPT_CD | 인사 반영 범위 | ComboBox (구분 버튼) | Y | 전체 | 「전체」, 「이 팀 관련」. 이 팀 관련이면 요청 키 `DEPT_CD` 에 고른 팀을 싣는다 |
| S-007 | EVT_DT | 발령 기간 시작 | (화면에 없음) | N | 오늘 − 30일 | 요청 키 `FROM_DT`. 서버 계약만 있다. FE 가 값을 채운다(Q-003) |
| S-008 | EVT_DT | 발령 기간 끝 | (화면에 없음) | N | 오늘 | 요청 키 `TO_DT`. 같음 |

### 3.2 조회 결과 (그리드 컬럼)

**인용 검증 미니 표**:

| 검증 항목 | 측정 방법 | 결과 |
|---|---|---|
| 그리드 수 | 본 §3.2 == 분석 §4.3 (7) | ✓ |
| 컬럼 수 | 본 §3.2 합 == 분석 §4.3 (50) | ✓ |
| DB 컬럼명 | 분석 §4.3 과 글자 단위 동일 | ✓ |
| 표시 형식 enum | `자료형(길이)` | ✓ |

**G1 팀 목록 (searchTeams, teams)**

| 컬럼ID | DB 컬럼명 | 화면 표시명 | 데이터 설명 | 정렬 | 표시 형식 |
|---|---|---|---|---|---|
| G1-001 | DEPT_CD | 팀 코드 | 행 선택 시 `DEPT_CD` 로 쓴다. 고정폭 글씨 | Left | varchar(10) |
| G1-002 | DEPT_NM | 팀 | 없으면 「-」. 저장 안 한 변경이 있으면 이름 뒤에 「고침」 칩 | Left | varchar(100) |
| G1-003 | MAIN_CNT | 주 팀 | 살아 있는 주 팀 사람 수 | Right | int(10) |
| G1-004 | SUB_CNT | 보조 · 이전 | `SUB · PREV` 로 붙여 보인다. 둘 다 0 이면 흐린 「0」 | Right | int(10) |
| G1-005 | PREV_CNT | (G1-004 에 합쳐 보임) | 표시하지 않음 | Right | int(10) |
| G1-006 | STD_GRP_CNT | 팀 표준 그룹 수 | 표시하지 않음. 상태 판정과 「없음」 표시에 쓴다 | Right | int(10) |
| G1-007 | STD_GRP_NMS | 팀 표준 그룹 | 쉼표로 이은 이름. 없으면 흐린 「없음」 [Q-003] | Left | varchar(1000) |
| G1-008 | SCREEN_CNT | 받는 화면 | 팀 표준 그룹이 없으면 「-」 [Q-003] | Right | int(10) |
| G1-009 | LEAVE_CNT | 휴직 수 | 표시하지 않음. 행 툴팁 「휴직 n명」 | Right | int(10) |
| G1-010 | DUP_CNT | 겹치는 개인 소속 | 0 이면 흐린 「0」 | Right | int(10) |
| G1-011 | ST_CD | 상태 | 상태 칩. 값은 LV-001 | Center | varchar(10) |

**G2 할 일 요약 (searchTeams, summary)**

| 컬럼ID | DB 컬럼명 | 화면 표시명 | 데이터 설명 | 정렬 | 표시 형식 |
|---|---|---|---|---|---|
| G2-001 | NOBASE_TEAM_CNT | 팀 표준 없는 팀 | 「팀 표준 없는 팀 N곳」 [Q-003] | Right | int(10) |
| G2-002 | NOBASE_MEMBER_CNT | 팀 표준 없는 팀의 소속 수 | 「(소속 N명)」 [Q-003] | Right | int(10) |
| G2-003 | DUP_CNT | 겹치는 개인 소속 | 「팀 표준과 겹치는 개인 소속 N건」 [Q-003] | Right | int(10) |
| G2-004 | PREV_SOON_CNT | 이전 팀 7일 안에 끝남 | 「N명」 [Q-003] | Right | int(10) |
| G2-005 | NOMASTER_CNT | 부서 기준 정보에 없는 코드 | 「N곳(ERP 확인)」 [Q-003] | Right | int(10) |
| G2-006 | RECENT_HR_CNT | 최근 7일 인사 발령 | 「N건 반영함」 [Q-003] | Right | int(10) |

- G2 는 S-001-S-003 과 상관없이 모든 팀을 센다.

**G3 팀 표준 역할 그룹 (searchTeamStd, stdGroups)**

| 컬럼ID | DB 컬럼명 | 화면 표시명 | 데이터 설명 | 정렬 | 표시 형식 |
|---|---|---|---|---|---|
| G3-001 | ROLE_GROUP_ID | 역할 그룹 ID | 작은 고정폭 글씨 | Left | varchar(30) |
| G3-002 | ROLE_GROUP_NM | 역할 그룹 | 줄 첫 글자 | Left | varchar(100) |
| G3-003 | SELECTED_YN | 팀 표준 여부 | Y 이면 팀 표준 줄로 보이고, N 이면 S-004 후보다 | Center | varchar(1) |
| G3-004 | DISABLED_RSN | 고를 수 없는 이유 | 값이 있으면 S-004 에서 비활성. 값은 LV-007 | Left | varchar(20) |
| G3-005 | ROLE_NMS | 포함 역할 | 줄 아래 역할 칩. 쉼표로 이은 이름 | Left | varchar(1000) |
| G3-006 | SCREEN_CNT | 화면 수 | 「화면 N개」 | Right | int(10) |
| G3-007 | NEW_SCREEN_CNT | 늘어나는 화면 | S-004 에서 고른 그룹의 힌트 「화면 +N」. 0 이면 「늘어나는 화면 없음 — 이미 다른 팀 표준 그룹에 들어 있음」 [Q-003] | Right | int(10) |
| G3-008 | OTHER_TEAM_NMS | 같이 쓰는 팀 | 줄 끝 「· ○○도 씀」 | Left | varchar(1000) |

**G4 소속 (searchTeamMembers, members)**

| 컬럼ID | DB 컬럼명 | 화면 표시명 | 데이터 설명 | 정렬 | 표시 형식 |
|---|---|---|---|---|---|
| G4-001 | USER_ID | 사용자 ID | 고정폭 글씨 | Left | varchar(30) |
| G4-002 | USER_NM | 이름 | | Left | varchar(30) |
| G4-003 | TEAM_TP | 구분 | 칩. 값은 LV-003. 정렬은 MAIN, SUB, PREV 순 | Center | varchar(10) |
| G4-004 | START_ACTIVE_DATE | 기간 | `MM/dd ~ MM/dd` 로 시작과 끝을 붙여 보인다 | Left | date |
| G4-005 | END_ACTIVE_DATE | (G4-004 에 합쳐 보임) | 끝이 있으면 「(n일)」 남은 일수를 뒤에 붙인다 | Left | date |
| G4-006 | HR_ST | 인사 상태 | 표시하지 않음. 계산 제외 판정에 쓴다(LV-004) | Center | varchar(10) |
| G4-007 | STD_GRP_NMS | 팀 표준으로 받음 | 계산 제외면 「계산 제외」, 팀 표준이 없으면 「없음」 | Left | varchar(1000) |
| G4-008 | PERSONAL_GRPS_JSON | 개인 추가 | 원소마다 칩. 팀 표준과 겹치면 「팀 표준과 겹침」 경고 칩, 끝이 있으면 `~MM/dd` | Left | varchar(4000) |
| G4-009 | DUP_CNT | 겹침 수 | 표시하지 않음. B-009 의 건수에 쓴다 | Right | int(10) |
| G4-010 | SCREEN_CNT | 받는 화면 | | Right | int(10) |
| G4-011 | ST_CD | 상태 | 상태 칩. 값은 LV-002 | Center | varchar(10) |

**G5 인사 발령 반영 내역 (searchHrApplyHist, hrHist)**

| 컬럼ID | DB 컬럼명 | 화면 표시명 | 데이터 설명 | 정렬 | 표시 형식 |
|---|---|---|---|---|---|
| G5-001 | EVT_DT | 발령일 | `MM/dd`. 발령일 내림차순 | Left | varchar(8) |
| G5-002 | EVT_TP | 종류 | 칩. 값은 LV-005 | Center | varchar(10) |
| G5-003 | ORDER_NO | 발령 번호 | 작은 고정폭 글씨 | Left | varchar(50) |
| G5-004 | USER_ID | 사용자 ID | 이름 뒤 흐린 고정폭 글씨 | Left | varchar(30) |
| G5-005 | USER_NM | 이름 | | Left | varchar(30) |
| G5-006 | FROM_DEPT_CD | 옛 팀 코드 | 표시하지 않음 | Left | varchar(10) |
| G5-007 | TO_DEPT_CD | 새 팀 코드 | 표시하지 않음. 알림 글에 코드를 넣는다 | Left | varchar(10) |
| G5-008 | APPLY_DESC | 사용자-팀 소속 반영 | 예: 「주 팀 ○○ · 이전 팀 ○○ ~MM/dd」, 「휴직 → 계산 제외」 | Left | varchar(300) |
| G5-009 | ALERT_CD | 알림 | 칩. 값은 LV-006. NONE 이면 「-」 | Left | varchar(10) |

**G6 저장 결과 (saveTeamStd, result)**

| 컬럼ID | DB 컬럼명 | 화면 표시명 | 데이터 설명 | 정렬 | 표시 형식 |
|---|---|---|---|---|---|
| G6-001 | APPLY_ID | 적용 ID | 표시하지 않음. 이력 연결 키 | Left | varchar(40) |
| G6-002 | CHANGE_CNT | 바꾼 건수 | 알림 문구 「n건 저장」. 0 이면 「바뀐 것이 없습니다」 | Right | int(10) |

**G7 저장 전 영향 (saveTeamStd, impact)**

| 컬럼ID | DB 컬럼명 | 화면 표시명 | 데이터 설명 | 정렬 | 표시 형식 |
|---|---|---|---|---|---|
| G7-001 | GAIN_USER_CNT | 늘어나는 사람 | `PREVIEW_YN` = Y 일 때만 온다 [Q-002] | Right | int(10) |
| G7-002 | LOSE_USER_CNT | 줄어드는 사람 | 1 이상이면 붉은 강조 [Q-002] | Right | int(10) |
| G7-003 | SCREEN_CNT | 화면 수 | 바뀌는 화면 수 [Q-002] | Right | int(10) |

### 3.3 코드값 표시 변환

| 컬럼 | 코드 | 표시 |
|---|---|---|
| ST_CD (G1) | NOMASTER | 빨간 칩 「부서 기준 정보에 없음」 |
| ST_CD (G1) | NOBASE | 주황 칩 「팀 표준 없음 · N명」 (N = 소속 수 = G1-003 + G1-004 합) |
| ST_CD (G1) | DUP | 윤곽 칩 「겹치는 개인 소속 N」 |
| ST_CD (G1) | OK | 초록 칩 「맞음」 |
| ST_CD (G4) | LEAVE | 윤곽 칩 「휴직 · 계산 제외」 |
| ST_CD (G4) | NOMASTER | 빨간 칩 「부서 코드 ERP 확인」 |
| ST_CD (G4) | NOBASE | 주황 칩 「팀 표준 없음」 (MAIN 만) |
| ST_CD (G4) | SOON | 주황 칩 「곧 끝남」 |
| ST_CD (G4) | PREV | 윤곽 칩 「인수인계」 |
| ST_CD (G4) | OK | 초록 칩 「맞음」 |
| TEAM_TP | MAIN, SUB, PREV | 초록 「주 팀」, 강조 「보조 팀」, 주황 「이전 팀」 |
| EVT_TP | HIRE, MOVE, LEAVE, RETURN, RETIRE | 윤곽 칩 「입사」, 「부서 이동」, 「휴직」, 「복직」, 「퇴직」 |
| ALERT_CD | NOMASTER | 빨간 칩 「부서 코드 {TO_DEPT_CD} 가 기준 정보에 없음 — ERP 확인」 |
| ALERT_CD | NOBASE | 주황 칩 「팀 표준 미등록 — 등록하면 바로 받음」 |
| DISABLED_RSN | SYSADMIN, SENSITIVE | 후보 이름 뒤 「— 팀 표준 불가」 |

---

## 4. 상세 영역 필드 정의 (영역: A-DETAIL)

### 4.1 상세 필드 (P-001 안)

| 필드ID | DB 컬럼명 | 화면 표시명 | 입력 방식 | 필수 | 기본값 | 설명 |
|---|---|---|---|---|---|---|
| D-001 | APPLY_MEMO | 사유 | Textarea | Y | (빈 값) | 요청 키 `APPLY_MEMO`. 5자 이상 1,000자 이하. 입력 글자 수 「n자 / 5자 이상」 을 보이고 5자 미만이면 「저장 실행」 이 꺼진다. 고친 팀 모두에 같은 사유를 쓴다 |
| D-002 | - | 줄어드는 사람 확인 | CheckBox | N | 해제 | 요청 키 `CONFIRM_LOSS` (Y/N). 줄어드는 사람이 1명 이상인 팀이 있을 때만 보인다. 체크해야 「저장 실행」 이 켜진다 |

### 4.2 라인 필드 (서브 그리드)

해당 없음.

---

## 5. 버튼 및 기능 동작 정의

### 5.1 버튼 목록

To-Be action 은 7 enum(search, save, delete, changeStatus, popup, link, export)이다. 서버를 부르지 않는 화면 안 조작은 `-` 로 적는다.

| 버튼ID | 버튼명 | 위치 | To-Be action | 게이트 토큰 | 설명 |
|---|---|---|---|---|---|
| B-001 | 조회 | A-BTN (PageLayout.buttons) | search | searchTeams | S-003 과 입력 칸 값으로 팀 목록과 요약을 다시 읽는다 |
| B-002 | 초기화 | A-BTN (PageLayout.buttons) | search | searchTeams | S-001-S-003 을 비우고 다시 읽는다. 저장 안 한 변경은 남긴다 |
| B-003 | 저장 | A-BTN (PageLayout.buttons) | save | saveTeamStd | 고친 팀마다 영향 미리보기(`PREVIEW_YN` = Y)를 받고 P-001 을 연다. 고친 팀이 없으면 열지 않고 「바뀐 것이 없습니다」 를 알린다 |
| B-004 | 할 일 있는 팀만 | A-FILTER 할 일 줄 | search | searchTeams | S-003 을 「할 일 있음」 으로 바꾸고 다시 읽는다 |
| B-005 | 인사 발령 반영 내역 | A-FILTER 할 일 줄 | search | searchHrApplyHist | S-005 를 「인사 발령 반영 내역」 으로 바꾸고 S-006 을 「전체」 로 둔다 |
| B-006 | 넣기 | A-DETAIL | - | - | S-004 에서 고른 그룹을 이 팀의 팀 표준 변경(넣음)에 담는다. 고른 그룹이 없으면 꺼진다 |
| B-007 | 후보로 채우기 | A-DETAIL | - | - | 팀 표준이 없을 때만 보인다. 후보 그룹 전체를 변경(넣음)에 담는다. 후보가 없으면 보이지 않는다 |
| B-008 | 사용자 관리에서 보기 | A-DETAIL | link | 대상 화면의 토큰 | 부서 기준 정보에 없는 팀에서만 보인다. `commUserMng` 를 이 부서 코드 조건으로 연다 |
| B-009 | 겹치는 개인 소속 정리 (N건) | A-GRID-EXT 소속 탭 | save | (작업대) loadDraft, saveDraft | 겹치는 개인 소속을 작업대 초안에 `USER_GRP DEL` 로 담는다. N = 0 이면 꺼진다 |
| B-010 | 저장 실행 | P-001 안 | save | saveTeamStd | 고친 팀마다 한 번씩 `saveTeamStd` 를 부른다 |

### 5.1-1 그리드셀 인라인 버튼 (GB-NNN)

| 버튼ID | 버튼명 | 소속 그리드 | 셀 | 핸들러 | 설명 |
|---|---|---|---|---|---|
| GB-001 | 빼기 | G3 (SELECTED_YN = Y 줄, 또는 방금 넣은 줄) | 줄 오른쪽 | 화면 안 | 저장된 줄이면 「뺌」 칩을 붙여 변경(뺌)에 담는다. 방금 넣은 줄이면 변경에서 지운다 |
| GB-002 | 되살리기 | G3 (뺌 칩이 붙은 줄) | 줄 오른쪽 | 화면 안 | 변경(뺌)에서 지운다 |

- 두 단추 모두 서버를 부르지 않는다. 고친 내용은 팀마다 화면 안에 쌓이고 B-003 이 서버로 보낸다.

### 5.2 버튼별 동작 상세

| 버튼ID | 트리거 | 선행 조건 | 동작 (단계별) | 호출 액션 |
|---|---|---|---|---|
| (진입) | 화면 열림 | 없음 | 1. searchTeams 2. 첫 팀을 고른다 3. searchTeamStd, searchTeamMembers | searchTeams, searchTeamStd, searchTeamMembers |
| (팀 행 클릭) | G1 행 클릭 | 없음 | 1. 그 팀을 고른다 2. S-004 를 비운다 3. searchTeamStd, searchTeamMembers 4. 인사 탭이 열려 있고 S-006 = 이 팀 관련이면 searchHrApplyHist. 다른 팀의 저장 안 한 변경은 남긴다 | searchTeamStd, searchTeamMembers |
| B-001, B-002 | 클릭 | `searchTeams` 토큰 | 입력을 읽거나 비운 뒤 searchTeams. 응답에 고른 팀이 없으면 첫 팀을 고른다 | searchTeams |
| B-003 | 클릭 | `saveTeamStd` 토큰, ST-002 | 1. 고친 팀마다 `PREVIEW_YN` = Y 로 saveTeamStd 2. 응답 G7 을 모아 P-001 을 연다. 부서 기준 정보에 없는 팀은 고칠 수 없으므로 목록에 없다 | saveTeamStd |
| B-004 | 클릭 | 없음 | S-003 = todo 로 searchTeams | searchTeams |
| B-005 | 클릭 | 없음 | 탭 전환 후 searchHrApplyHist | searchHrApplyHist |
| B-006 | 클릭 | S-004 에서 그룹을 골랐다 | 고른 그룹을 변경(넣음)에 담고 S-004 를 비운다. 줄이 「넣음」 칩으로 보이고 G1 행에 「고침」 칩이 붙는다. G3-007 이 0 이면 힌트로 알린다 | 없음 |
| B-007 | 클릭 | 팀 표준 없음, 후보 ≥ 1 | 후보 = G4 에서 계산 제외가 아닌 사람의 개인 추가 그룹 중 끝이 없는 것을 소속의 절반 이상이 가진 그룹. 모두 변경(넣음)에 담는다. 칩 「그룹 n/m명」 을 보인다 | 없음 |
| B-008 | 클릭 | 없음 | `commUserMng` 를 부서 코드 조건으로 연다(P-002) | 없음 |
| B-009 | 클릭 | N ≥ 1, 작업대 `loadDraft`, `saveDraft` 토큰 | 1. 작업대 loadDraft 로 내 초안을 읽는다 2. 겹치는 줄마다 `USER_GRP DEL`(KEY1 = USER_ID, KEY2 = ROLE_GROUP_ID)을 더한다. 이미 있는 줄은 더하지 않는다 3. 합친 목록 전체를 saveDraft 한다 4. 「작업대 초안에 개인 소속 빼기 n건을 담았습니다 — 팀 표준으로 계속 받으므로 권한은 그대로」 알림과 「작업대 열기」(P-003) | (작업대) loadDraft, saveDraft |
| B-010 | 클릭 | P-001 열림, D-001 5자 이상, 줄어드는 사람이 있으면 D-002 체크 | 1. 고친 팀을 순서대로 saveTeamStd(`PREVIEW_YN` 없음, `CONFIRM_LOSS`, `APPLY_MEMO`) 2. 성공한 팀은 변경에서 지운다 3. 실패하면 멈춘다. 실패한 팀 이름과 사유를 알린다. 뒤 팀은 저장 안 한 변경으로 남긴다 4. 끝나면 searchTeams, searchTeamStd, searchTeamMembers 를 다시 읽는다 | saveTeamStd |

### 5.3 그리드 동작

| 동작 | 설명 |
|---|---|
| 팀 행 클릭 (G1) | 그 팀을 고른다. 팀 표준 칸과 소속 탭이 그 팀으로 바뀐다 |
| 헤더 클릭 | 해당 없음. 정렬은 서버 순서(DEPT_CD 오름)를 따른다 |
| 페이지 변경 | 해당 없음. 팀 목록은 한 번에 모두 받는다 |
| 소속 탭의 정렬 | 구분 순(MAIN, SUB, PREV), 같으면 USER_ID 순 |
| 인사 탭의 정렬 | 발령일 내림차순 |
| 체크 가능 셀 | 없다. 모든 그리드는 읽기 전용이다. 팀 표준은 G3 줄의 단추(GB-001, GB-002, B-006, B-007)로 고친다 |

---

## 6. 입력값 검증 규칙

### 6.1 필드별 검증

| 규칙ID | 대상 필드 | 검증 내용 | 에러 메시지 |
|---|---|---|---|
| V-001 | APPLY_MEMO (D-001) | 비어 있지 않고 공백을 뺀 길이가 5자 이상이다 (FE, saveTeamStd 저장 때. 미리보기 때는 검사하지 않는다) | 사유를 5자 이상 입력하세요. |
| V-002 | APPLY_MEMO (D-001) | 1,000자 이하다 (VALIDATION_ERROR) | 사유는 1,000자 이하로 입력하세요. |
| V-003 | ADD, DEL | 넣을 그룹과 뺄 그룹을 합쳐 1건 이상이다 (FE, saveTeamStd) | 바뀐 것이 없습니다. |
| V-004 | ADD, DEL | 같은 ROLE_GROUP_ID 가 두 번 들어 있지 않다. 넣기와 빼기에 함께 있지 않다. 있으면 PERM_BAD_VALUE | 같은 그룹이 두 번 들어 있습니다: {ROLE_GROUP_ID} |
| V-005 | DEPT_CD | `TB_MCM_DEPT_INFO` 에 있는 팀 코드다. 없으면 NOT_FOUND | 부서 기준 정보에 없는 팀은 팀 표준을 저장할 수 없습니다. ERP 에 부서 등록을 확인하세요. |
| V-006 | ADD | 넣을 그룹이 있고 사용 중(USE_TP = Y)이다. 없으면 NOT_FOUND. 이미 팀 표준인 그룹을 넣거나 팀 표준이 아닌 그룹을 빼면 오류가 아니라 아무 일도 하지 않고 이력 줄도 남기지 않는다 | 사용 중인 역할 그룹만 넣을 수 있습니다: {ROLE_GROUP_ID} |
| V-007 | ADD | SYSADMIN 역할 또는 dbViewer 권한 역할을 가진 그룹이 아니다. 아니면 PERM_TEAM_STD_SENSITIVE | 시스템관리자 그룹과 민감 그룹은 팀 표준에 넣을 수 없습니다: {ROLE_GROUP_ID} |

### 6.2 연관 검증

| 규칙ID | 조건 | 에러 메시지 |
|---|---|---|
| XV-001 | LOSE_USER_CNT ≥ 1 이고 CONFIRM_LOSS ≠ Y 이면 PERM_NEED_CONFIRM | 줄어드는 사람이 {n}명 있습니다. 확인한 뒤 저장하세요. |
| XV-002 | 같은 팀을 다른 요청이 잠그고 있어 대기 5초를 넘으면 PERM_BUSY | 다른 변경이 진행 중입니다. 잠시 뒤 다시 저장하세요. |

- 오류 코드는 7개다. VALIDATION_ERROR(V-002), NOT_FOUND(V-005, V-006), PERM_BAD_VALUE(V-004), PERM_TEAM_STD_SENSITIVE(V-007), PERM_NEED_CONFIRM(XV-001), PERM_BUSY(XV-002)와 포털 게이트의 FORBIDDEN 이다. 문구는 `CODE: 상세` 이다.

### 6.3 검증 실행 순서

```
[저장] 클릭
  → 1단계 (FE) 고친 팀 확인 (ST-002), V-003
  → 팀마다 saveTeamStd (PREVIEW_YN = Y) → G7 → P-001 (줄어드는 사람 확인 XV-001 안내, 사유 입력 V-001, V-002)
[저장 실행] 클릭
  → 팀마다 saveTeamStd (서버)
      → V-003 → V-001 → V-002 → V-004 → V-005 → V-006 → V-007
      → 잠금 (XV-002)
      → 영향 다시 계산 → XV-001
  → 모두 통과 → 한 트랜잭션으로 쓴다
  → 실패 → 에러 코드별 처리 (BPMN설계서 §3)
```

- 미리보기는 V-001, V-002 와 XV-001 을 검사하지 않고 아무것도 쓰지 않는다.

---

## 7. 상태 정의 및 상태별 제어

### 7.1 상태 정의

| 상태코드 | 한글명 | 설명 | 단순 표시값/동작 제어값 | 수정 가능 | 삭제 가능 |
|---|---|---|---|---|---|
| NONE (ST-001) | 고친 것 없음 | 고친 팀 0곳 | 동작 제어값 | Y | N |
| DIRTY (ST-002) | 고친 팀 있음 | 고친 팀 1곳 이상 | 동작 제어값 | Y | N |
| CONFIRM (ST-003) | 확인 필요 | P-001 에서 LOSE_USER_CNT ≥ 1 인 팀이 있다 | 동작 제어값 | N | N |

### 7.2 상태 전이 규칙

```
NONE    → DIRTY    넣기(B-006), 후보로 채우기(B-007), 빼기(GB-001), 되살리기(GB-002) 로 저장된 값과 달라짐
DIRTY   → NONE     모든 팀이 저장된 값과 같아짐, 저장 성공, 조회로 다시 읽음 뒤 변경이 남지 않음
DIRTY   → CONFIRM  저장 클릭, LOSE_USER_CNT ≥ 1 인 팀이 있음 (P-001)
CONFIRM → DIRTY    P-001 닫기
CONFIRM → NONE     확인 체크 후 모든 팀 저장 성공
```

- 같은 팀을 고쳤다가 저장된 값과 같게 되돌리면 그 팀은 고친 팀에서 빠진다.
- 조회(B-001)는 저장 안 한 변경을 지우지 않는다.

### 7.3 상태별 필드 편집 가능 여부

| 필드 | NONE | DIRTY | CONFIRM |
|---|---|---|---|
| S-001-S-003 | 편집 | 편집 | 읽기 |
| S-004 | 편집 | 편집 | 읽기 |
| D-001 | - | - | 편집 |
| D-002 | - | - | 편집 |

- G1, G3, G4, G5 는 항상 읽기 전용이다.
- 팀 표준 변경은 권한 토큰 `saveTeamStd` 가 없으면 B-006, B-007, GB-001, GB-002 가 모두 꺼진다.
- 부서 기준 정보에 없는 팀은 팀 표준 칸을 고칠 수 없다. 칸 대신 안내 상자를 보인다.

### 7.4 상태별 버튼 활성/비활성

| 버튼 | NONE | DIRTY | CONFIRM |
|---|---|---|---|
| B-001, B-002 | 활성 | 활성 | 비활성 |
| B-003 저장 | 활성 (누르면 「바뀐 것이 없습니다」) | 활성 | 비활성 |
| B-004, B-005 | 활성 | 활성 | 비활성 |
| B-006-B-008 | 활성 | 활성 | 비활성 |
| B-009 | 활성 (N ≥ 1) | 활성 (N ≥ 1) | 비활성 |
| B-010 | - | - | 활성 (사유 5자 이상, 확인 체크 뒤) |

---

## 8. 권한 정의

권한 토큰은 action 이름과 같다. 메뉴 `csa/commTeamStdMng` 는 SYSADMIN 매핑으로 등록한다. 다른 역할은 역할 관리에서 토큰을 준다.

| 기능 | SYSADMIN | 권한 관리자 | 조회 전용 | 비고 |
|---|---|---|---|---|
| 팀 목록 · 팀 표준 · 소속 · 인사 반영 내역 조회 (searchTeams, searchTeamStd, searchTeamMembers, searchHrApplyHist) | O | O | O | `search*` 이름 규칙이라 읽기 프리셋에 들어간다 |
| 팀 표준 저장 (saveTeamStd, B-003, B-010) | O | O | X | 영향 미리보기도 같은 토큰이다 |
| 겹치는 개인 소속 정리 (B-009) | O | O | X | 작업대 `loadDraft`, `saveDraft` 토큰도 필요하다 |
| 사용자 관리 이동 (B-008) | △ | △ | △ | 대상 화면 열람 권한이 있을 때만 열린다 |

- 「권한 관리자」 는 5개 토큰을 모두 받은 역할이고, 「조회 전용」 은 `search*` 4개만 받은 역할이다.

---

## 9. 연동 화면 / 팝업

| 팝업ID | 대상 | 호출 방식 | 트리거 | 주고받는 데이터 |
|---|---|---|---|---|
| P-001 | 팀 표준 저장 창 | Modal | B-003 | 보내기: 팀마다 DEPT_CD, ADD, DEL, PREVIEW_YN = Y / 받기: GAIN_USER_CNT, LOSE_USER_CNT, SCREEN_CNT. 저장 실행에서 APPLY_MEMO, CONFIRM_LOSS 를 보낸다 |
| P-002 | 사용자 관리 (commUserMng) | 화면 이동 | B-008 | 보내기: 화면 ID, DEPT_CD / 받기: 없음. 돌아오면 다시 읽는다 |
| P-003 | 권한 작업대 (commPermBench) | 화면 이동 | B-009 뒤 알림 | 보내기: 화면 ID / 받기: 없음. 담은 초안은 작업대가 `loadDraft` 로 읽는다 |

- 화면 이동의 전달 방식은 기존 화면 이동 규칙을 조사한 뒤 따른다(commPermBench Q-015 와 같다).

---

## 10. 기타 열거형 (LoV)

| 열거형 (DB 컬럼) | 코드값 | 화면 표시명 | 설명 |
|---|---|---|---|
| ST_CD 팀 (LV-001) | NOMASTER | 부서 기준 정보에 없음 | 우선순위 1 |
| ST_CD 팀 | NOBASE | 팀 표준 없음 | 우선순위 2 |
| ST_CD 팀 | DUP | 겹치는 개인 소속 | 우선순위 3 |
| ST_CD 팀 | OK | 맞음 | |
| ST_CD 소속 (LV-002) | LEAVE | 휴직 · 계산 제외 | 우선순위 1 |
| ST_CD 소속 | NOMASTER | 부서 코드 ERP 확인 | 우선순위 2 |
| ST_CD 소속 | NOBASE | 팀 표준 없음 | 우선순위 3 (주 팀만) |
| ST_CD 소속 | SOON | 곧 끝남 | 우선순위 4 (이전 팀, 7일 이내) |
| ST_CD 소속 | PREV | 인수인계 | 이전 팀 |
| ST_CD 소속 | OK | 맞음 | |
| TEAM_TP (LV-003) | MAIN | 주 팀 | |
| TEAM_TP | SUB | 보조 팀 | 만드는 경로는 아직 없다(계약 §0.2) |
| TEAM_TP | PREV | 이전 팀 | 종료일까지 팀 표준을 받는다 |
| HR_ST (LV-004) | ACTIVE | 재직 | |
| HR_ST | LEAVE | 휴직 | 계산 제외 |
| HR_ST | RETIRED | 퇴직 | 계산 제외 |
| HR_ST | (빈 값) | 활성 | A6 |
| EVT_TP (LV-005) | HIRE | 입사 | |
| EVT_TP | MOVE | 부서 이동 | |
| EVT_TP | LEAVE | 휴직 | |
| EVT_TP | RETURN | 복직 | |
| EVT_TP | RETIRE | 퇴직 | |
| ALERT_CD (LV-006) | NONE | 없음 | |
| ALERT_CD | NOMASTER | 부서 코드 ERP 확인 | |
| ALERT_CD | NOBASE | 팀 표준 미등록 | |
| DISABLED_RSN (LV-007) | SYSADMIN | 시스템관리자 그룹 | 팀 표준 불가 |
| DISABLED_RSN | SENSITIVE | 민감 그룹 | 팀 표준 불가 |
| SELECTED_YN, overlapYn, PREVIEW_YN, CONFIRM_LOSS (LV-008) | Y | 예 | |
| 같음 | N | 아니오 | |
| TARGET_TP, OP_TP (LV-009) | DEPT_GRP, ADD, DEL | 팀 ↔ 그룹, 추가, 삭제 | 이력 줄에 쓴다 |

---

## 11. 특이사항 / 설계 결정

### 11.1 [확인필요] 인용 (분석리포트 §13 그대로)

| 분석리포트 §13 ID | 항목 | 영향도 | 후속 조치 | 상태 |
|---|---|---|---|---|
| Q-001 | screenId 부속서 미등재 | 낮음 | 조정자가 A.3 에 등재 | open |
| Q-002 | 저장 전 영향 미리보기와 초안 없는 적용 입구 | 중간 | T4, E4 가 계약 추가를 확인한다 | open |
| Q-003 | 계약에 없는 입력 · 출력 칸 | 중간 | T4 가 확인하고 바뀌면 설계서를 갱신한다 | open |
| Q-004 | 검색 입력 칸 수 | 낮음 | 없음 | open |
| Q-005 | 요청 키 표기 | 낮음 | 가이드 정리는 별도 | open |
| Q-006 | 「바뀐 이력」 탭 | 낮음 | 없음 | resolved (계약 §3.6 의 action 5개를 따른다) |
| Q-007 | 여러 팀 한 번에 저장 | 낮음 | 없음 | open |
| Q-008 | 영향 숫자 | 낮음 | 필요하면 엔진이 칸을 늘린다 | open |
| Q-009 | A1 옮기는 날 복사된 팀 표준 행 | 중간 | 사용자 결정 | 확정(2026-12-01) |
| Q-010 | A2 팀 표준에서 그룹을 뺄 때 유예 | 중간 | 사용자 결정 | 확정(2026-12-01) |
| Q-011 | A3 같은 날 대량 발령 알림 | 낮음 | 사용자 결정 | 확정(2026-12-01) |
| Q-012 | A4 팀 표준 고치는 곳 | 낮음 | 사용자 결정 | 확정(2026-12-01) |
| Q-013 | A6 인사 상태 | 낮음 | 사용자 결정 | 확정(2026-12-01) |
| Q-014 | A7 시계 | 낮음 | 사용자 결정 | 확정(2026-12-01) |
| Q-015 | 겹침 정리와 작업대 초안 | 중간 | 없음 | resolved (전체 교체 규칙을 따라 합쳐 보낸다) |
| Q-016 | 「후보로 채우기」 계산 위치 | 낮음 | 없음 | resolved (서버 칸을 더하지 않는다) |
| Q-017 | 설계 결정의 레퍼런스 등재 | 낮음 | 조정자가 마감 때 등재 | open |

### 11.2 검토한 대안

| 대안 | 장점 | 단점 | 채택 | 사유 |
|---|---|---|---|---|
| 팀 표준을 초안에 담아 한 번에 적용한다 (작업대 방식) | 영향을 본 뒤 고칠 수 있다 | 이 화면의 목적(바로 적용)과 다르다 | × | D40: 이 화면은 바로 적용, 작업대 팀 칸은 초안 |
| 팀 표준 저장 때 소속 사람의 개인 소속에 복사한다 | 계산이 단순하다 | 팀 표준을 고쳐도 복사한 사람은 그대로다 | × | D46: 계산 방식 |
| 소속 탭에서 소속 행을 고칠 수 있게 한다 | 인사 오류를 바로 고친다 | 인사 결과를 MES 가 바꾼다 | × | D47: 인사 처리는 모두 ERP |
| 인사 발령 반영 내역에 확인 · 보류 단추를 둔다 | 담당자가 사후 확인한다 | 반영을 막는 단계가 생긴다 | × | D47: 알림은 할 일 표시만 한다 |
| 고친 팀을 한 번의 요청으로 모두 저장한다 | 한 번에 끝난다 | 계약이 팀 하나 단위다. 한 팀 실패가 다른 팀을 되돌린다 | × | 팀마다 호출한다(Q-007) |
