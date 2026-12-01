---
screenId: commTeamStdMng
asIsId: 해당 없음 (To-Be only 신규 화면)
moduleId: mcm
moduleGroup: csa
작성일: 2026-12-01
작성자: Agent
---

# 팀 기본 권한 분석리포트

> 근거 우선순위: (1) `docs/perm-bench/role-copy-dedup/phase4-contract.md` §0, §0.1, §3.1, §3.5, §3.6, (2) `docs/perm-bench/role-copy-dedup/README.md` 결정 D44, D45, D46, D47 과 「D46 · D47 뒤 시안 정리」, (3) 시안 `docs/perm-bench/role-copy-dedup/perm-mng-screen.html` 의 「팀 기본 권한」 탭(`#scrTeam`). 서로 어긋나면 위 순서로 따른다. 어긋난 곳은 §8 과 §13 에 적는다.

## §0. 환경 제약 (R-13 / R-14 적용 여부와 사유)

| 항목 | 결정 | 사유 |
|---|---|---|
| 화면 유형 | To-Be only 신규 화면 | 옛 ERP 화면이 없다. 팀별 기본 권한(팀 표준)을 한 화면에서 고르고, 소속과 인사 반영 결과를 읽는다. 선례: `commPermBench` |
| Auto Manifest Runner (R-14) | 적용 안 함 (N/A) | Runner 는 WinForms `designer.cs` · `cs` · `sp.sql` 을 읽는다. 이 화면에는 해당 자료가 없다 |
| SOP 30 Step (R-13) | 기록 안 함 (N/A) | Step 1-30 은 Runner 산출물을 전제로 한다. 대신 §2 인벤토리와 §14 커버리지 합 일치로 전수성을 보인다 |
| 사전 판정표 §0.1-§0.5 | 시안 기준으로 대체 | designer.cs 좌표 대신 시안 `#scrTeam` 의 영역 순서를 쓴다. 시안 전용 요소는 §3.4 에 모은다 |
| 자체 grep | 허용 | Runner 가 없으므로 시안과 계약 문서를 직접 읽는다. 근거는 `파일:줄` 로 적는다 |
| 5종 산출물 순서 | 분석 → 기능 → 디자인 → BPMN → 정합체크 | RULE.md 분기 1 |
| 코드 구현 정합 (§K) | 미착수 | 이 산출물은 4단계 항목 D4 이다. BE 는 T4, FE 는 F4b 가 만든다 |

### §-1. SOP 30 Step 실행 결과 기록표

해당 없음. 위 표의 R-13, R-14 행과 같은 사유다. Step 1-30 대신 §14 커버리지 합 일치와 §15 게이트로 전수성을 보인다.

### 0.1 자연 제외 5 단계 판정표 (L1-L5)

L1-L4 는 As-Is 소스가 없어 해당 없음이다. L5 에 해당하는 시안 전용 요소(제품 범위 밖)를 §3.4 에 모았고 여기서 인용한다.

| 우선순위 | 원천 | 요소 | 사유 | Q-NNN | 근거 |
|---|---|---|---|---|---|
| L5 (대체) | 시안 | 「새 화면 (D38)」 등 결정 칩 3개 | 시안 설명용 | - | §3.4 #1 |
| L5 (대체) | 시안 | 가상 표본(`TEAMS`, `MEM`, `HR`, `HIST`) | 표본 데이터 | - | §3.4 #2 |
| L5 (대체) | 시안 | 「바뀐 이력」 탭 | 계약에 action 이 없다 | Q-006 | §3.4 #3 |
| L5 (대체) | 시안 | 저장 뒤 시안 동작(`t.base = now`, `HIST.unshift`) | 서버 `saveTeamStd` 로 대체 | - | §3.4 #4 |
| L5 (대체) | 시안 | 「사용자 관리 화면이 열립니다 (시안)」 알림 | 화면 이동으로 대체 | - | §3.4 #5 |
| L5 (대체) | 시안 | 「겹치는 개인 소속 정리」 의 시안 안 초안(`B.draft`) | 작업대 `saveDraft` 로 대체 | - | §3.4 #6 |

## §1. 분석 대상

| 항목 | 값 |
|---|---|
| 화면명 | 팀 기본 권한 |
| 화면 식별자 (screenId) | commTeamStdMng |
| As-Is 식별자 (asIsId) | 해당 없음 (To-Be only) |
| moduleId | mcm (공통관리) |
| moduleGroup | csa (시스템관리) |
| 메뉴 계층 | 공통관리 (mcm) › 시스템관리 (csa) › 팀 기본 권한 (commTeamStdMng) |
| 적용 명명 룰 | MES 단일 룰 (`{화면명}` camelCase 하나) |
| pageName | commTeamStdMng |
| pageId | commTeamStdMng |
| serviceId | commTeamStdMng |
| Frontend 파일명 | `commTeamStdMng.tsx` (엔트리), 구현은 `m-mcm/page-components/csa/commTeamStdMng/{page,api,types}.ts(x)` |
| BPMN 파일 | `src/backend/mcm/api/src/main/resources/services/csa/commTeamStdMng/commTeamStdMng.bpmn` |
| OASIS 객체 | commTeamStdMng (Bean `commTeamStdMngService`) |
| 메뉴 등록 | `csa/commTeamStdMng`, SYSADMIN 매핑 (phase4-contract §3.6) |
| 분석 일자 | 2026-12-01 |

**화면 목적** (패턴 1):

> 팀 기본 권한은 신규 화면의 조회, 수정, 상태변경을 수행한다.

- 주 사용자: 시스템 관리자와 권한 운영 담당자.
- 한 화면에서 하는 일 세 가지.
  1. 팀 표준 고르기: 팀마다 「팀 표준 역할 그룹」 을 넣고 뺀다. 저장하면 그 팀 소속 전원의 권한이 바로 바뀐다(D46, D40).
  2. 소속 보기: 그 팀의 주 팀 · 보조 팀 · 이전 팀 사람과, 팀 표준으로 받는 그룹 · 개인 추가 그룹을 읽는다.
  3. 인사 발령 반영 내역 보기: ERP 인사 결과를 MES 가 받은 대로 반영한 기록을 읽는다. 읽기 전용이다(D47).
- 바탕 규칙.
  - 팀 표준은 계산 방식이다. 사람의 개인 소속(`USER_MAPPING`)에 복사하지 않는다(D46).
  - 인사 처리는 모두 ERP 가 한다. MES 는 결과만 적용한다. 대기 · 확인 · 보류 단계가 없다(D47).
  - 팀이 바뀌면 옛 팀 권한을 1개월 더 준다(D45). 이 기간은 사용자-팀 소속의 이전 팀(PREV) 행으로 계산한다.

## §2. 자료 수집 인벤토리

| # | 자료 구분 | 경로 | 확인 (Y/N) | 분석에 사용한 내용 | 미확인 시 영향 |
|---:|---|---|---|---|---|
| 1 | 구현 계약 | `docs/perm-bench/role-copy-dedup/phase4-contract.md` (§0-§3.7) | Y | 가정 A1-A7, 새 표 2개, `DEPT_GRP` 변경 종류, action 5개, 메뉴 | API 근거 없음 |
| 2 | 결정 기록 | `docs/perm-bench/role-copy-dedup/README.md` D44, D45, D46, D47, 「D46 · D47 뒤 시안 정리」 | Y | 계산 방식, 1개월 유예, ERP 결과만 적용 | 규칙 근거 없음 |
| 3 | 시안 | `docs/perm-bench/role-copy-dedup/perm-mng-screen.html` `#scrTeam` (246-285줄)과 스크립트(893-1090줄) | Y | 영역, 팀 목록 8열, 팀 표준 칸, 저장 창, 두 탭 | 레이아웃 근거 없음 |
| 4 | 현행 인사 처리 | `phase4-contract.md` §1.3 (`HrEventProcessor.move:168-182` 등) | Y | 지금은 부서 코드만 바꾸고 권한을 정리하지 않는다 | As-Is 서술 근거 없음 |
| 5 | 형제 화면 설계 | `docs/mcm/design/commPermBench/` 5종 | Y | 산출물 양식, 적용 엔진 에러 코드, 이력 | 양식 근거 없음 |
| 6 | OASIS 계약 | `.claude/skills/oasis-contract-check/SKILL.md` | Y | `@Transactional` 금지, `output` 명시, `grid` 속성 금지, `grids` 입력 | BPMN 형식 위반 |
| 7 | 설계 가이드 | `docs/guide/design/**`, `docs/guide/MES/Mes-Guide.md` §4, `Korean-STE-Writing-Guide.md` | Y | 게이트, 진입 가드, 문체 | 없음 |
| 8 | shared 컴포넌트 | `src/frontend/shared/src/components/{tabs,form,toggle-chip-group}`, `layout` | Y | 쓸 수 있는 부품 이름 | 디자인 이름 오류 |
| 9 | 엔티티 | `mcm-core/.../entity/{SecHrEvt,DeptInfo,SecUser}.java` | Y | 칼럼 길이(§6.3) | 표시 형식 미확정 |
| 10 | 운영 화면 캡처 | 없음 | N | 신규 화면. 시안이 기준 | 와이어프레임은 디자인설계서 §2.2 |
| 11 | 원본 ERP 자료 | `docs/external/` | N (해당 없음, To-Be only 신규 화면) | 옛 ERP 화면이 없다 | 없음 |

## §3. As-Is 현황과 신규 설계의 근거

### §3.0 검색/탐색 기준

- `docs/mcm/design/` 아래에 팀 표준 화면이 없다(2026-12-01 확인).
- 현행 코드에 팀별 기본 권한 표가 없다. 두 표(`TB_MCM_SEC_USER_TEAM`, `TB_MCM_SEC_DEPT_ROLEGROUP`)는 이 4단계가 처음 만든다.

### §3.1 현행 모델과 문제

| # | 현행 | 문제 | 근거 |
|---:|---|---|---|
| 1 | 팀 이동(MOVE)은 `DEPT_CD` 만 바꾼다. 이벤트도 캐시 비우기도 없다 | 권한이 따라 바뀌지 않는다. 담당자가 사람마다 그룹을 고친다 | phase4-contract §1.3 |
| 2 | 팀 표준 개념이 없다. 사람마다 개인 소속(`USER_MAPPING`)을 복사해 둔다 | 팀 표준을 고쳐도 이미 복사한 사람은 그대로다. 같은 그룹이 팀과 개인으로 겹친다 | D46 |
| 3 | 옛 팀 권한을 정리하는 규칙이 없다 | 옛 팀 권한이 남거나 즉시 사라진다 | D45 |
| 4 | 인사 발령 반영 결과를 볼 화면이 없다 | 부서 코드 오류, 팀 표준 미등록을 사람이 찾아야 한다 | D47 |

### §3.2 신규 설계의 정당화

| # | 설계 | 근거 |
|---:|---|---|
| 1 | 팀 표준을 팀 단위로 한 곳에서 고른다 | D40 |
| 2 | 저장하면 소속 전원에게 바로 계산한다. 복사하지 않는다 | D46 |
| 3 | 소속과 인사 반영은 읽기 전용이다. 인사 결과를 이 화면이 바꾸지 않는다 | D47 |
| 4 | 부서 코드 없음 · 팀 표준 없음은 알림(할 일 표시)이다. 반영을 막지 않는다 | D47, 「D46 · D47 뒤 시안 정리」 |

### §3.3 이 화면이 맡지 않는 일

- 사용자-팀 소속 만들기와 고치기. ERP 인사 결과로만 생긴다(`UserTeamSync`, H4).
- 이전 팀 「바로 끝내기」. 작업대 사람 칸이 맡는다(`USER_TEAM` UPD, E4, F4a).
- 겸직 · TFT 발령 종류. 계약 §0.2 가 이번 단계 밖으로 둔다.
- 부서 기준 정보(`TB_MCM_DEPT_INFO`) 등록. ERP 결과다.

### §3.4 시안 전용 요소 (제품 범위 밖, L 등급 대체. §0.1 이 인용한다)

| # | 시안 요소 | 위치 | 제외 사유 |
|---|---|---|---|
| 1 | 머리 칩 「새 화면 (D38)」 「팀 표준 = 계산 (D46)」 「인사 결과 자동 반영 (D44 · D47)」 | `perm-mng-screen.html:249` | 결정 번호 설명용 |
| 2 | 가상 표본 `TEAMS`, `MEM`, `HR`, `HIST` | `perm-mng-screen.html:797-840` | 표본 데이터 |
| 3 | 아래 세 번째 탭 「바뀐 이력」 (`renderHist`) | `perm-mng-screen.html:282, 1016` | 계약 §3.6 의 action 5개에 이력 조회가 없다. 팀 표준 변경 이력은 권한 이력(`PERM_HIS` 의 `DEPT_GRP`)이라 작업대 「적용 이력」 에서 본다(Q-006) |
| 4 | 저장 뒤 시안 동작 (`x.t.base = [...x.now]`, `HIST.unshift`, `renderBench()`) | `perm-mng-screen.html:1057` | 서버 `saveTeamStd` 로 대체 |
| 5 | 「사용자 관리 화면이 부서 코드 조건으로 열립니다 (시안)」 알림 | `perm-mng-screen.html:1089` | 화면 이동(P-002)으로 대체 |
| 6 | 「겹치는 개인 소속 정리」 가 시안 작업대 초안(`B.draft`)에 담는 동작 | `perm-mng-screen.html:1080` | 작업대 `loadDraft` · `saveDraft` 호출로 대체(Q-015) |

## §4. 화면 요소 전수

### §4.1 카운트

| 구분 | 수 | 위치 |
|---|---:|---|
| 영역 (A-) | 5 | §4.1.1 |
| 조회조건·보기 전환 (S-NNN) | 8 | §4.2 |
| 응답 그리드 (G1-G7) | 7 | §4.3 |
| 그리드 컬럼 (G{n}-NNN) | 50 | §4.3 |
| 상세 필드 (D-NNN) | 2 | §4.4 |
| 라인 필드 (L-NNN) | 0 | §4.4 (해당 없음) |
| 버튼 (B-NNN) | 10 | §4.5 |
| 그리드셀 인라인 (GB-NNN) | 2 | §4.5-1 |
| 팝업·화면 연동 (P-NNN) | 3 | §4.6 |

#### §4.1.1 영역

| 영역ID | 영역명 | 시안 근거 |
|---|---|---|
| A-BTN | 위쪽 버튼줄 (조회, 초기화, 저장)과 「저장 안 한 변경」 안내 | `perm-mng-screen.html:247-255` |
| A-FILTER | 조회 조건 줄과 「할 일」 요약 줄 | `perm-mng-screen.html:257-268` |
| A-GRID | 팀 목록 (8열) | `perm-mng-screen.html:271-274` |
| A-DETAIL | 팀 표준 역할 그룹 칸 (고른 팀의 팀 표준 줄, 그룹 고르기, 저장 영향 안내) | `perm-mng-screen.html:275-278` |
| A-GRID-EXT | 아래 탭 영역 (「소속」, 「인사 발령 반영 내역」) | `perm-mng-screen.html:281-284` |

### §4.2 조회조건과 보기 전환 (S-NNN)

| 필드ID | 화면 표시명 | 요청 키 | DB 컬럼 | 입력 방식 | 영역 | 시안 근거 |
|---|---|---|---|---|---|---|
| S-001 | 팀 코드 | (화면 안) | DEPT_CD | TextBox | A-FILTER | `perm-mng-screen.html:258` |
| S-002 | 팀명 | (화면 안) | DEPT_NM | TextBox | A-FILTER | `perm-mng-screen.html:259` |
| S-003 | 상태 | ST | ST_CD | ComboBox | A-FILTER | `perm-mng-screen.html:260` |
| S-004 | 팀 표준 그룹 고르기 | (화면 안) | ROLE_GROUP_ID | ComboBox | A-DETAIL | `perm-mng-screen.html:973` |
| S-005 | 아래 탭 (소속 / 인사 발령 반영 내역) | (화면 안) | - | ComboBox (탭) | A-GRID-EXT | `perm-mng-screen.html:282` |
| S-006 | 인사 반영 범위 (전체 / 이 팀 관련) | DEPT_CD (이 팀 관련일 때) | DEPT_CD | ComboBox (구분 버튼) | A-GRID-EXT | `perm-mng-screen.html:1008` |
| S-007 | 발령 기간 시작 | FROM_DT | EVT_DT | (화면에 없음) | A-GRID-EXT | phase4-contract §3.6 `searchHrApplyHist` 의 기간. 시안에 없음 (Q-003) |
| S-008 | 발령 기간 끝 | TO_DT | EVT_DT | (화면에 없음) | A-GRID-EXT | 같음 |

- 요청 키 `KEYWORD` 는 서버가 받는다. 화면은 S-001, S-002 를 화면 안에서 걸러 `KEYWORD` 를 보내지 않는다(Q-004).
- 요청 키 `DEPT_CD` 는 입력칸이 아니라 팀 행 선택으로 정한다(G1 행, §4.3).
- 화면은 S-007, S-008 을 두지 않고 오늘 기준 30일 전부터 오늘까지를 보낸다(Q-003).

### §4.3 응답 그리드와 컬럼 (G{n}-NNN)

컬럼 이름은 phase4-contract §3.6 의 출력 설명에서 뽑았다. 계약이 이름만 준 칸은 §0.1, §3 의 시안 열에서 정했다(Q-003).

| 그리드 | action | 키 | 컬럼 수 | 화면에서 하는 일 |
|---|---|---|---:|---|
| G1 | searchTeams | teams | 11 | 팀 목록 |
| G2 | searchTeams | summary | 6 | 「할 일」 요약 줄 (한 행) |
| G3 | searchTeamStd | stdGroups | 8 | 팀 표준 역할 그룹 칸 |
| G4 | searchTeamMembers | members | 11 | 「소속」 탭 |
| G5 | searchHrApplyHist | hrHist | 9 | 「인사 발령 반영 내역」 탭 |
| G6 | saveTeamStd | result | 2 | 저장 결과 |
| G7 | saveTeamStd | impact | 3 | 저장 전 영향 (`PREVIEW_YN` = Y 일 때. Q-002) |

| 컬럼ID | DB 컬럼명 | 화면 표시명 | 비고 |
|---|---|---|---|
| G1-001 | DEPT_CD | 팀 코드 | `TB_MCM_DEPT_INFO` 와 `TB_MCM_SEC_USER_TEAM` 의 합집합 |
| G1-002 | DEPT_NM | 팀 | 부서 기준 정보에 없으면 비어 있다 |
| G1-003 | MAIN_CNT | 주 팀 | 살아 있는 MAIN 행 수 |
| G1-004 | SUB_CNT | 보조 · 이전 | 살아 있는 SUB 행 수. 화면은 `SUB · PREV` 로 붙여 보인다 |
| G1-005 | PREV_CNT | (G1-004 에 합쳐 보임) | 살아 있는 PREV 행 수. 표시하지 않음 |
| G1-006 | STD_GRP_CNT | 팀 표준 그룹 수 | `DEPT_ROLEGROUP` 행 수 |
| G1-007 | STD_GRP_NMS | 팀 표준 그룹 | 그룹 이름을 쉼표로 이은 글. Q-003 |
| G1-008 | SCREEN_CNT | 받는 화면 | 팀 표준 그룹이 여는 화면 수. Q-003 |
| G1-009 | LEAVE_CNT | 휴직 수 | 표시하지 않음. 행 툴팁에 쓴다 |
| G1-010 | DUP_CNT | 겹치는 개인 소속 | 팀 표준과 같은 그룹을 개인 소속으로도 가진 건수 |
| G1-011 | ST_CD | 상태 | 상태 칩. 값은 LV-001 |
| G2-001 | NOBASE_TEAM_CNT | 팀 표준 없는 팀 | Q-003 |
| G2-002 | NOBASE_MEMBER_CNT | 팀 표준 없는 팀의 소속 수 | Q-003 |
| G2-003 | DUP_CNT | 겹치는 개인 소속 | Q-003 |
| G2-004 | PREV_SOON_CNT | 이전 팀 7일 안에 끝남 | 사람 수. Q-003 |
| G2-005 | NOMASTER_CNT | 부서 기준 정보에 없는 코드 | Q-003 |
| G2-006 | RECENT_HR_CNT | 최근 7일 인사 발령 | Q-003 |
| G3-001 | ROLE_GROUP_ID | 역할 그룹 ID | 작은 고정폭 글씨 |
| G3-002 | ROLE_GROUP_NM | 역할 그룹 | 첫 줄 |
| G3-003 | SELECTED_YN | 팀 표준 여부 | Y 이면 지금 팀 표준이다 |
| G3-004 | DISABLED_RSN | 고를 수 없는 이유 | `SYSADMIN`, `SENSITIVE`. 비면 고를 수 있다 |
| G3-005 | ROLE_NMS | 포함 역할 | 쉼표로 이은 역할 이름 |
| G3-006 | SCREEN_CNT | 화면 수 | 그룹이 여는 화면 수 |
| G3-007 | NEW_SCREEN_CNT | 늘어나는 화면 | 저장된 팀 표준에 더하면 늘어나는 화면 수. Q-003 |
| G3-008 | OTHER_TEAM_NMS | 같이 쓰는 팀 | 다른 팀 이름을 쉼표로 이은 글 |
| G4-001 | USER_ID | 사용자 ID | |
| G4-002 | USER_NM | 이름 | |
| G4-003 | TEAM_TP | 구분 | MAIN, SUB, PREV (LV-003) |
| G4-004 | START_ACTIVE_DATE | 기간 | 시작 날짜. 화면은 시작과 끝을 붙여 보인다 |
| G4-005 | END_ACTIVE_DATE | (G4-004 에 합쳐 보임) | 비면 끝 없음. PREV 는 남은 일수를 함께 보인다 |
| G4-006 | HR_ST | 인사 상태 | ACTIVE, LEAVE, RETIRED, 빈 값 (LV-004) |
| G4-007 | STD_GRP_NMS | 팀 표준으로 받음 | 쉼표로 이은 글. 계산 제외면 비운다 |
| G4-008 | PERSONAL_GRPS_JSON | 개인 추가 | 원소 `{groupId, groupNm, endDate, overlapYn}` |
| G4-009 | DUP_CNT | 겹침 수 | 표시하지 않음. 정리 단추 건수에 쓴다 |
| G4-010 | SCREEN_CNT | 받는 화면 | 계산 결과 화면 수 |
| G4-011 | ST_CD | 상태 | 값은 LV-002 |
| G5-001 | EVT_DT | 발령일 | `yyyyMMdd` |
| G5-002 | EVT_TP | 종류 | LV-005 |
| G5-003 | ORDER_NO | 발령 번호 | |
| G5-004 | USER_ID | 사용자 ID | |
| G5-005 | USER_NM | 이름 | |
| G5-006 | FROM_DEPT_CD | 옛 팀 코드 | 표시하지 않음. 「이 팀 관련」 판정에 쓴다 |
| G5-007 | TO_DEPT_CD | 새 팀 코드 | 표시하지 않음. 알림 글에 쓴다 |
| G5-008 | APPLY_DESC | 사용자-팀 소속 반영 | 서버가 만든 글. 예: 주 팀 A · 이전 팀 B ~MM/DD |
| G5-009 | ALERT_CD | 알림 | LV-006 |
| G6-001 | APPLY_ID | 적용 ID | |
| G6-002 | CHANGE_CNT | 바꾼 건수 | |
| G7-001 | GAIN_USER_CNT | 늘어나는 사람 | Q-002 |
| G7-002 | LOSE_USER_CNT | 줄어드는 사람 | Q-002 |
| G7-003 | SCREEN_CNT | 화면 수 | Q-002 |

- G1 은 서버가 정한 순서(DEPT_CD 오름)로 준다. 정렬 단추는 두지 않는다.
- G5-006, G5-007, G1-009, G4-009 는 화면에 보이지 않는 칸이다.

### §4.4 상세 필드 (D-NNN)와 라인 필드 (L-NNN)

| 필드ID | DB 컬럼 | 화면 표시명 | 입력 방식 | 필수 | 요청 키 | 영역 |
|---|---|---|---|---|---|---|
| D-001 | APPLY_MEMO | 사유 | Textarea | Y | APPLY_MEMO | P-001 |
| D-002 | - | 줄어드는 사람 확인 | CheckBox | N | CONFIRM_LOSS | P-001 |

라인 필드(L-NNN)는 해당 없음이다.

### §4.5 버튼 (B-NNN)

| 버튼ID | 버튼명 | 영역 | 서버 호출 | 시안 근거 |
|---|---|---|---|---|
| B-001 | 조회 | A-BTN | searchTeams | `perm-mng-screen.html:252` |
| B-002 | 초기화 | A-BTN | searchTeams (입력 칸을 비운 뒤) | `perm-mng-screen.html:253` |
| B-003 | 저장 | A-BTN | saveTeamStd (`PREVIEW_YN` = Y) 뒤 P-001 을 연다 | `perm-mng-screen.html:254` |
| B-004 | 할 일 있는 팀만 | A-FILTER | searchTeams (ST = todo) | `perm-mng-screen.html:267` |
| B-005 | 인사 발령 반영 내역 | A-FILTER | searchHrApplyHist (탭을 연다) | `perm-mng-screen.html:266` |
| B-006 | 넣기 | A-DETAIL | 없음 (화면 안) | `perm-mng-screen.html:973` |
| B-007 | 후보로 채우기 | A-DETAIL | 없음 (화면 안. 소속 사람의 개인 소속으로 계산) | `perm-mng-screen.html:964` |
| B-008 | 사용자 관리에서 보기 | A-DETAIL | 없음 (P-002 로 이동) | `perm-mng-screen.html:950, 1089` |
| B-009 | 겹치는 개인 소속 정리 (N건) | A-GRID-EXT | 작업대 loadDraft, saveDraft | `perm-mng-screen.html:995, 1080` |
| B-010 | 저장 실행 (P-001 안) | P-001 | saveTeamStd | `perm-mng-screen.html:1052-1057` |

### §4.5-1 그리드셀 인라인 (GB-NNN)

| ID | 이름 | 소속 | 서버 호출 | 시안 근거 |
|---|---|---|---|---|
| GB-001 | 빼기 | G3 (SELECTED_YN = Y 인 줄) | 없음 (화면 안 변경) | `perm-mng-screen.html:941` |
| GB-002 | 되살리기 | G3 (뺀 줄) | 없음 (화면 안 변경) | `perm-mng-screen.html:941` |

### §4.6 팝업과 화면 연동 (P-NNN)

| 팝업ID | 대상 | 종류 | 트리거 | 시안 근거 |
|---|---|---|---|---|
| P-001 | 팀 표준 저장 창 (영향 표, 경고, 사유) | 이 화면의 Modal | B-003 | `perm-mng-screen.html:1040-1062` |
| P-002 | 사용자 관리 | 외부 화면 `commUserMng` | B-008 | `perm-mng-screen.html:950, 1089` |
| P-003 | 권한 작업대 | 외부 화면 `commPermBench` | B-009 뒤 알림의 「작업대 열기」 | `perm-mng-screen.html:1080` |

## §5. 서버 계약과 화면 이벤트 매핑 (As-Is 소스 분석 대체)

### §5.0 action 별 트리거

| API-ID | action | 트리거 | 출력 그리드 |
|---|---|---|---|
| API-001 | searchTeams | 화면 진입, B-001, B-002, B-004, 저장 성공 뒤 | G1, G2 |
| API-002 | searchTeamStd | 팀 행 선택, 저장 성공 뒤 | G3 |
| API-003 | searchTeamMembers | 팀 행 선택, 저장 성공 뒤 | G4 |
| API-004 | searchHrApplyHist | B-005, S-005 = 인사 발령 반영 내역, S-006 변경 | G5 |
| API-005 | saveTeamStd | B-003 (`PREVIEW_YN` = Y), B-010 | G6, G7 |

- 팀 행을 고르면 API-002 와 API-003 을 함께 부른다. 탭 이름 「소속 (n)」 의 n 이 G4 건수라서 탭을 열기 전에도 부른다.
- API-004 는 S-006 이 「이 팀 관련」 이면 `DEPT_CD` 를 보내고, 「전체」 이면 보내지 않는다.

### §5.1 이벤트 12종 매트릭스

해당 없음. WinForms 이벤트가 없다. 대체: §5.0 의 트리거 ↔ action 표와 §4.5, §4.5-1 이다.

### §5.2 SP 분기 매트릭스

해당 없음. As-Is SP 가 없다. 계산은 `EffectiveMemberships` 와 `PermGraph` 계약(phase4-contract §3.2)이 정본이다.

### §5.3 외부 호출 깊이 D1-D3

| 깊이 | 대상 | 내용 | 근거 |
|---|---|---|---|
| D1 | 이 화면의 자산 | `commTeamStdMng.bpmn`, `CommTeamStdMngService`, 요청 DTO, 조회 저장소 | phase4-contract §2 T4 |
| D2 | 공용 계약 | 적용 엔진(`PermApplyService`, `DEPT_GRP` ADD/DEL), `PermChangeValidator`, `EffectiveMemberships`, `PermGraph`, 새 표 2개와 엔티티 `SecUserTeam`, `SecDeptRoleGroup` | phase4-contract §3.1, §3.2, §3.5 |
| D3 | 런타임 소비자와 이웃 화면 | `UserPermCache`(`RoleChangedEvent` 구독), 작업대 `loadDraft` · `saveDraft`(B-009), 사용자 관리 화면 이동(B-008) | phase4-contract §1.4 |

---

## §6. DB 와 테이블

### §6.1 새 테이블 (V34, phase4-contract §3.1)

| 테이블 | 엔티티 | 이 화면의 사용 | PK |
|---|---|---|---|
| TB_MCM_SEC_USER_TEAM | SecUserTeam | 읽기 (G1, G2, G4, G5). 이 화면은 쓰지 않는다 | USER_TEAM_ID |
| TB_MCM_SEC_DEPT_ROLEGROUP | SecDeptRoleGroup | 읽기 (G1, G3), 쓰기 (saveTeamStd 가 적용 엔진으로) | DEPT_CD + ROLE_GROUP_ID |

### §6.2 기존 테이블 (읽기와 saveTeamStd 의 쓰기)

| 테이블 | 엔티티 | 이 화면의 사용 |
|---|---|---|
| TB_MCM_DEPT_INFO | DeptInfo | 읽기 (G1 DEPT_NM, 팀 코드 존재 검사) |
| TB_MCM_SEC_USER | SecUser | 읽기 (G4 이름, HR_ST). 변경하지 않는다 |
| TB_MCM_SEC_HR_EVT | SecHrEvt | 읽기 (G5) |
| TB_MCM_SEC_ROLEGROUP | SecRoleGroup | 읽기 (G3), 사용 중 검사 |
| TB_MCM_SEC_ROLEGROUP_MAPPING | SecRoleGroupMapping | 읽기 (G3 포함 역할, 화면 수) |
| TB_MCM_SEC_ROLE | SecRole | 읽기 (G3 역할 이름, SYSADMIN · 민감 판정) |
| TB_MCM_SEC_ROLE_PERM | SecRolePerm | 읽기 (화면 수, dbViewer 판정) |
| TB_MCM_SEC_USER_MAPPING | SecUserMapping | 읽기 (개인 추가 그룹, 겹침). 쓰지 않는다 |
| TB_MCM_SEC_PERM_HIS, TB_MCM_SEC_PERM_HIS_DTL | SecPermHis, SecPermHisDtl | 쓰기 (적용 엔진이 TARGET_TP `DEPT_GRP` 로 남김) |

### §6.3 칼럼 길이 (표시 형식 근거)

| 칼럼 | 형식 | 근거 |
|---|---|---|
| USER_ID | varchar(30) | `SecUser.java` |
| USER_NM | varchar(30) | `SecUser.java`, `SecHrEvt.java:58` |
| DEPT_CD | varchar(10) | `DeptInfo.java:52`, phase4-contract §3.1 |
| DEPT_NM | varchar(100) | `DeptInfo.java:56` |
| ROLE_GROUP_ID | varchar(30) | `SecRoleGroup.java` |
| ROLE_GROUP_NM | varchar(100) | `SecRoleGroup.java` |
| TEAM_TP | varchar(10) | phase4-contract §3.1 |
| START_ACTIVE_DATE, END_ACTIVE_DATE | timestamp(6) | phase4-contract §3.1 |
| HR_ST | varchar(10) | `SecUser.java:155` |
| EVT_TP | varchar(10) | `SecHrEvt.java:48` |
| EVT_DT | varchar(8) | `SecHrEvt.java:52` |
| ORDER_NO | varchar(50) | `SecHrEvt.java:55` |
| APPLY_ID | varchar(40) | commPermBench 분석 §6.3 |
| APPLY_MEMO | varchar(1000) | commPermBench 분석 §6.3 |
| 계산 칼럼 (G1-007, G3-005, G3-008, G4-007, G4-008, G5-008) | 글 | 길이 상한은 구현이 정한다 (Q-003) |

## §7. To-Be 테이블 변환점

| # | 변환 | 근거 |
|---|---|---|
| 1 | 팀 표준은 `DEPT_ROLEGROUP` 행이다. `USER_MAPPING` 에 복사하지 않는다 | D46 |
| 2 | 사람이 받는 그룹 = 살아 있는 소속 행의 팀 표준 ∪ 살아 있는 개인 소속 | D46 |
| 3 | 팀 이동 = 옛 MAIN 행을 PREV 로 바꾸고 종료일을 발령일 + 1개월로 둔다. 새 MAIN 행을 더한다 | D45, phase4-contract §3.3 |
| 4 | 퇴사는 소속 행을 모두 끝낸다. 휴직은 계산에서만 뺀다 | phase4-contract §3.3, A6 |
| 5 | 팀 표준 변경 이력은 `PERM_HIS_DTL` 의 TARGET_TP `DEPT_GRP` 로 남긴다 | phase4-contract §3.5 |

## §8. 시안과 정본의 매핑 (불일치 처리)

| # | 시안 | 정본 | 선택 | 근거 |
|---|---|---|---|---|
| 1 | 팀 목록 입력 칸이 둘(팀 코드, 팀명) | 요청 키는 `KEYWORD` 하나 | 시안. 화면 안에서 걸러 `KEYWORD` 를 보내지 않는다 | Q-004 |
| 2 | 저장 창이 고친 팀 여러 곳을 한 표로 보인다 | `saveTeamStd` 는 `DEPT_CD` 하나 | 시안. 팀마다 한 번씩 호출한다 | Q-007 |
| 3 | 저장 창이 저장 전에 늘어나는 · 줄어드는 사람을 보인다 | 계약에 미리보기가 없다. 적용 엔진은 잃는 사람이 있으면 `PERM_NEED_CONFIRM` 으로 막는다 | 시안. `PREVIEW_YN` 을 더한다 | Q-002 |
| 4 | 영향 숫자 「N명 (+화면 합)」 | 엔진 summary 는 GAIN_USER_CNT, LOSE_USER_CNT, SCREEN_CNT 3칸 | 정본. 화면 합계는 보이지 않는다 | Q-008 |
| 5 | 세 번째 탭 「바뀐 이력」 | action 5개에 이력 조회가 없다 | 정본. 탭을 두지 않는다 | Q-006 |
| 6 | 시안 요약이 사람 수 · 건수를 시안 표본에서 센다 | 서버가 센다 | 정본. G2 로 받는다 | Q-003 |
| 7 | 후보 계산이 시안 안 `MEM` 에서 일어난다 | 소속 사람의 개인 추가 그룹은 G4-008 이다 | 시안 규칙을 FE 가 G4 로 계산한다 | Q-016 |

## §9. 상태값과 코드값

### §9.1 상태값 (ST-NNN)

| 상태코드 | 한글명 | 설명 |
|---|---|---|
| NONE | 고친 것 없음 | 고친 팀 0곳. 「저장」 은 「바뀐 것이 없습니다」 만 알린다 |
| DIRTY | 고친 팀 있음 | 고친 팀 1곳 이상. 머리에 「저장 안 한 변경: 팀 N곳」 |
| CONFIRM | 줄어드는 사람 확인 필요 | P-001 에서 LOSE_USER_CNT ≥ 1 이다 |

| ID | 상태 | 값 |
|---|---|---|
| ST-001 | 고친 것 없음 | NONE |
| ST-002 | 고친 팀 있음 | DIRTY |
| ST-003 | 확인 필요 | CONFIRM |

### §9.2 코드값 (LV-NNN)

| ID | 대상 | 값 |
|---|---|---|
| LV-001 | G1-011 ST_CD (팀) | NOMASTER 부서 기준 정보에 없음, NOBASE 팀 표준 없음, DUP 겹치는 개인 소속 있음, OK 맞음. 우선순위는 앞에서부터 |
| LV-002 | G4-011 ST_CD (소속) | LEAVE 휴직 · 계산 제외, NOMASTER 부서 코드 ERP 확인, NOBASE 팀 표준 없음, SOON 곧 끝남(PREV 7일 이내), PREV 인수인계, OK 맞음. 우선순위는 앞에서부터 |
| LV-003 | TEAM_TP | MAIN 주 팀, SUB 보조 팀, PREV 이전 팀 |
| LV-004 | HR_ST | ACTIVE 재직, LEAVE 휴직, RETIRED 퇴직, 빈 값 = 활성(A6) |
| LV-005 | G5-002 EVT_TP | HIRE 입사, MOVE 부서 이동, LEAVE 휴직, RETURN 복직, RETIRE 퇴직 |
| LV-006 | G5-009 ALERT_CD | NONE 없음, NOMASTER 부서 코드 ERP 확인, NOBASE 팀 표준 미등록 |
| LV-007 | G3-004 DISABLED_RSN | SYSADMIN 시스템관리자 그룹, SENSITIVE 민감 그룹(dbViewer 권한 역할) |
| LV-008 | Y/N 플래그 | SELECTED_YN, overlapYn, PREVIEW_YN, CONFIRM_LOSS (Y 예, N 아니오) |
| LV-009 | TARGET_TP, OP_TP | DEPT_GRP, ADD, DEL |

## §10. 업무 규칙과 V-NNN

| # | 업무 규칙 | 유형 | 근거 | V-NNN | 반영 위치 |
|---:|---|---|---|---|---|
| 1 | 팀 표준은 계산 방식이다. 소속(주 · 보조 · 이전) 전원이 바로 받는다. 개인 소속에 복사하지 않는다 | 계산 | D46 | - | 적용 엔진, `EffectiveMemberships` |
| 2 | 저장은 바로 적용이다. 초안이 없다 | 저장 | D40 | - | saveTeamStd |
| 3 | 사유는 필수이고 5자 이상, 1,000자 이하다 | 검증 | 시안 `bindWhy`, phase4-contract §3.6 | V-001, V-002 | FE, saveTeamStd |
| 4 | 바뀐 것이 없으면 저장하지 않는다 | 검증 | 시안 `saveModal` | V-003 | FE, saveTeamStd |
| 5 | 같은 그룹을 넣기와 빼기에 함께 담지 않는다. 그룹 ID 는 중복이 없다 | 검증 | 적용 엔진 검증 선례(commPermBench V-008) | V-004 | saveTeamStd |
| 6 | 부서 기준 정보에 없는 팀 코드는 팀 표준을 저장할 수 없다 | 검증 | 시안 `renderSide`, phase4-contract §3.5 | V-005 | saveTeamStd |
| 7 | 사용 중인 그룹만 넣을 수 있다 | 검증 | phase4-contract §3.5 | V-006 | saveTeamStd |
| 8 | SYSADMIN 그룹과 민감 그룹(dbViewer 권한 역할)은 팀 표준에 넣을 수 없다 | 검증 | phase4-contract §0, §3.5 | V-007 | FE (G3-004 로 비활성), saveTeamStd |
| 9 | 줄어드는 사람이 있으면 확인 없이 저장하지 않는다 | 검증 | phase4-contract §3.5 | XV-001 | saveTeamStd |
| 10 | 같은 팀을 동시에 고치면 잠금으로 직렬화한다. 대기 5초를 넘으면 거절한다 | 검증 | phase4-contract §3.5 잠금 `dept:` | XV-002 | saveTeamStd |
| 11 | 팀 표준에서 그룹을 빼도 그 그룹을 개인 소속으로 가진 사람은 그대로 받는다 | 계산 | 시안 `renderSide` (「그대로」 안내), D46 | - | `EffectiveMemberships` |
| 12 | 저장은 한 트랜잭션이다. 이력(`DEPT_GRP`)을 남기고 커밋 뒤 `RoleChangedEvent` 를 발행한다. 그룹에 역할이 없으면 이벤트 없이 끝낸다 | 부수효과 | phase4-contract §1.4, §3.5 | - | saveTeamStd |
| 13 | 소속 행은 이 화면에서 바꿀 수 없다. ERP 인사 결과로만 생긴다 | 권한 | D47 | - | 읽기 전용 탭 |
| 14 | 알림(부서 코드 없음 · 팀 표준 없음)은 할 일 표시다. 반영을 막지 않는다 | 표시 | D47 | - | G5-009, G1-011 |
| 15 | 겹치는 개인 소속은 지우지 않는다. 작업대 초안에 `USER_GRP DEL` 로 담고 담당자가 적용한다 | 부수효과 | A1 | - | B-009 |
| 16 | 휴직 · 퇴직은 계산에서 뺀다. `HR_ST` 가 비면 활성이다 | 계산 | A6 | - | `UserTeamPeriod.hrExcluded` |
| 17 | 소속 기간 판정은 KST 하나다 | 계산 | A7 | - | `UserTeamPeriod` |
| 18 | 이전 팀(PREV)은 종료일까지 팀 표준을 받는다. 종료 다음 날 사라진다 | 계산 | D45 | - | `UserTeamPeriod.live` |

## §11. API 패턴 판정 (C1-C6)

| 조건 | 충족 | 근거 | 판정 영향 |
|---|---|---|---|
| C1. As-Is SP case 분기 4종 이상 + 조회/트랜잭션 분리 | N | As-Is SP 가 없다 | 없음 |
| C2. LoV master 호출 컬럼 5종 이상 | N | 코드 마스터 LoV 가 없다. 콤보 값은 G3 에서 온다 | 없음 |
| C3. 회사·공장 종속 LoV | N | 없음 | 없음 |
| C4. 동적 컬럼 응답 | N | 컬럼이 고정이다(§4.3) | 없음 |
| C5. 독립 query 분리가 적합 | N | `mcm` 모듈은 SqlSession 이 없어 Phase 7 을 쓰지 않는다 | 없음 |
| C6. 외부 SP 호출 | N | 없음 | 없음 |

| 항목 | 값 |
|---|---|
| 충족 조건 수 | 0 |
| 채택 패턴 | OASIS 단일 BPMN |
| 라우팅 | `POST /oasis/commTeamStdMng/{action}` (FE 호출은 `POST /api/mcm/oasis/commTeamStdMng/{action}`) |
| Q-NNN 등재 여부 | Y (§13) |

### 11.3 자연 제외 항목

§0.1 의 L5 대체 행 6건을 그대로 인용한다(§3.4). 자체로 더한 항목은 없다.

## §12. 주요 설계 결정 (이 화면에 걸린 것)

| # | 결정 | 사유 (5 enum) | 사용자 확인 필요 |
|---:|---|---|---|
| 1 | action 5개를 한 BPMN, 한 Bean(`commTeamStdMngService`)에 둔다 | (2) 의도적 To-Be 정책 | N |
| 2 | 그리드가 둘 이상인 action(searchTeams, saveTeamStd)은 Map 반환 + `output="result"`. 그리드가 하나인 action 은 List 반환 + `output="<그리드 키>"` | (1) 가이드 6-D-1, 6-D-2 | N |
| 3 | 쓰기는 `saveTeamStd` 한 곳이다. 적용 엔진(E4)을 불러 쓴다. 이 서비스가 표에 직접 쓰지 않는다 | (2) | N |
| 4 | 목록 입력(넣을 그룹, 뺄 그룹)은 `grids.add.rows`, `grids.del.rows` 로 받는다. `params` 에 배열을 두지 않는다 | (1) 가이드 6-E-2 | N |
| 5 | 이 화면은 소속 표에 쓰지 않는다 | (2), D47 | N |
| 6 | 저장 전 영향은 `saveTeamStd` 의 `PREVIEW_YN` = Y 로 받는다. 쓰지 않고 G7 만 돌려준다 | (2) | Y (Q-002) |
| 7 | 고친 팀이 여럿이면 팀마다 따로 저장한다. 앞 팀이 실패하면 멈추고 뒤 팀은 「고침」 으로 남긴다 | (2) | Y (Q-007) |
| 8 | 오류는 mcm 공통 `BusinessException` 의 `CODE: 상세` 문구로 돌려준다 | (2) | N |

## §13. 확인필요와 Gap (Q-NNN)

기본값으로 진행한다. 열린 항목은 구현 항목(T4, F4b)이 조정자에게 확인한다. A1-A7 은 phase4-contract §0.1 의 가정이고 2026-12-01 사용자가 그대로 확정했다.

| ID | 항목 | 내용 | 영향도 | 설계 반영 방식 | 후속 조치 | 상태 |
|---|---|---|---|---|---|---|
| Q-001 | screenId 부속서 미등재 | 부속서 A.3 에 `commTeamStdMng` 가 없다 | 낮음 | 설계서에 값을 적고 진행 | 조정자가 A.3 에 등재 | open |
| Q-002 | 저장 전 영향 미리보기와 초안 없는 적용 입구 | 시안 저장 창은 저장 전에 늘어나는 · 줄어드는 사람을 보인다. 계약의 `saveTeamStd` 에는 미리보기가 없다. 적용 엔진은 초안을 읽어 적용하므로 초안 없이 변경 목록을 받는 입구도 필요하다 | 중간 | `saveTeamStd` 에 요청 키 `PREVIEW_YN` 을 더한다. Y 이면 쓰지 않고 G7 만 돌려준다. 변경 목록을 바로 적용하는 입구는 E4 가 연다 | T4, E4 가 계약 추가를 확인한다 | open |
| Q-003 | 계약에 없는 입력 · 출력 칸 | 계약은 칸 이름만 준다. 시안 8열과 「할 일」 줄을 채우려고 G1-007, G1-008, G2 전체(6), G3-007, G7 전체(3), 입력 S-007, S-008 을 더했다 | 중간 | §4.3 의 칸을 설계 기준으로 한다. 칸 길이는 구현이 정한다 | T4 가 확인하고 바뀌면 설계서를 갱신한다 | open |
| Q-004 | 검색 입력 칸 수 | 시안은 팀 코드, 팀명 두 칸이다. 계약은 `KEYWORD` 하나다 | 낮음 | 화면 안에서 두 칸을 AND 로 건다. `KEYWORD` 는 받기만 하고 보내지 않는다 | 없음 | open |
| Q-005 | 요청 키 표기 | 계약은 `KEYWORD`, `DEPT_CD`, `ADD[]` 를 쓴다. 식별자 규칙은 요청 키를 camelCase 로 정한다. 배열은 `grids` 로 보낸다 | 낮음 | 계약 표기(SNAKE_CASE)를 따른다. 배열은 `grids.add.rows`, `grids.del.rows` | 가이드 정리는 별도 | open |
| Q-006 | 「바뀐 이력」 탭 | 시안에 있고 계약 action 에 없다 | 낮음 | 탭을 두지 않는다. 이력은 작업대 「적용 이력」 의 `DEPT_GRP` 줄로 본다 | 없음 | resolved (계약 §3.6 의 action 5개를 따른다) |
| Q-007 | 여러 팀 한 번에 저장 | 시안 저장 창은 팀 여러 곳을 한 표로 보인다. `saveTeamStd` 는 팀 하나다 | 낮음 | 팀마다 호출한다. 한 팀은 한 트랜잭션이다. 앞 팀이 실패하면 멈춘다 | 없음 | open |
| Q-008 | 영향 숫자 | 시안 「N명 (+화면 합)」, 엔진 summary 는 3칸이다 | 낮음 | 사람 수 2칸과 화면 수 1칸만 보인다. 화면 합계는 보이지 않는다 | 필요하면 엔진이 칸을 늘린다 | open |
| Q-009 | A1 옮기는 날 복사된 팀 표준 행 | 지우지 않는다. 「겹치는 개인 소속 정리」 로 담당자가 지운다 | 중간 | B-009 를 둔다. 자동 삭제는 없다 | 사용자 결정 | 확정(2026-12-01) |
| Q-010 | A2 팀 표준에서 그룹을 뺄 때 유예 | 유예 없이 바로 뺀다. 저장 창에 줄어드는 사람과 사유 필수를 둔다 | 중간 | 기간 칸이 없다. 나중에 유예를 주면 새 V 파일 | 사용자 결정 | 확정(2026-12-01) |
| Q-011 | A3 같은 날 대량 발령 알림 | 만들지 않는다. 반영 내역 목록으로 본다 | 낮음 | 알림 없음 | 사용자 결정 | 확정(2026-12-01) |
| Q-012 | A4 팀 표준 고치는 곳 | 두 곳(이 화면, 작업대 팀 칸). 엔진은 하나(`DEPT_GRP`) | 낮음 | 이 화면은 바로 적용 | 사용자 결정 | 확정(2026-12-01) |
| Q-013 | A6 인사 상태 | `HR_ST` 가 비면 활성이다. LEAVE, RETIRED 는 계산에서 뺀다 | 낮음 | LV-004 | 사용자 결정 | 확정(2026-12-01) |
| Q-014 | A7 시계 | 소속 기간 판정은 KST 하나다 | 낮음 | 서버가 판정한다. 화면은 날짜만 보인다 | 사용자 결정 | 확정(2026-12-01) |
| Q-015 | 겹침 정리와 작업대 초안 | 작업대 `saveDraft` 는 전체 교체다. 초안은 관리자마다 1건이다 | 중간 | `loadDraft` 로 읽은 변경에 새 `USER_GRP DEL` 을 합쳐 `saveDraft` 한다 | 없음 | resolved (전체 교체 규칙을 따라 합쳐 보낸다) |
| Q-016 | 「후보로 채우기」 계산 위치 | 시안은 시안 표본으로 센다. 후보 = 기간 없는 개인 소속을 소속의 절반 이상이 가진 그룹 | 낮음 | FE 가 G4 로 계산한다. 계산 제외(LEAVE, RETIRED) 사람은 뺀다 | 없음 | resolved (서버 칸을 더하지 않는다) |
| Q-017 | 설계 결정의 레퍼런스 등재 | 이 화면의 결정이 `docs/guide/reference/mcm-reference.md` 에 없다 | 낮음 | 설계서가 근거로 쓴다 | 조정자가 마감 때 등재 | open |

## §14. 커버리지 매트릭스

발견 수 = 반영 수 + 확인필요 수 + 제외 수. 한 항목은 한 열에만 센다.

| 원천 | 발견 수 | 반영 수 | 확인필요 수 | 제외 수 | 합 일치 |
|---|---:|---:|---:|---:|---|
| 조회조건 (S) | 8 | 6 (S-001-S-006) | 2 (S-007, S-008: 시안에 없고 계약에서 옴, Q-003) | 0 | ○ |
| 응답 그리드 | 7 | 7 | 0 | 0 | ○ |
| 그리드 컬럼 (G{n}-NNN) | 50 | 38 | 12 (G1-007, G1-008, G2-001-G2-006, G3-007, G7-001-G7-003: Q-002, Q-003) | 0 | ○ |
| 상세 필드 (D) | 2 | 2 | 0 | 0 | ○ |
| 라인 필드 (L) | 0 | 0 | 0 | 0 | ○ (해당 없음) |
| 버튼 (B) | 10 | 10 | 0 | 0 | ○ |
| 그리드셀 (GB) | 2 | 2 | 0 | 0 | ○ |
| 팝업·연동 (P) | 3 | 3 | 0 | 0 | ○ |
| 상태값 (ST) | 3 | 3 | 0 | 0 | ○ |
| 코드값 (LV) | 9 | 9 | 0 | 0 | ○ |
| 검증 (V + XV) | 9 (7 + 2) | 9 | 0 | 0 | ○ |
| action | 5 | 5 | 0 | 0 | ○ |
| 시안 요소 | 6 | 0 | 0 | 6 (§3.4, §0.1) | ○ |

## §15. 분석완료 게이트

결과 값은 ○, ×, △ 만 쓴다.

| 게이트 | 결과 | 근거 | 후속 조치 |
|---|---|---|---|
| G1. 자료 인벤토리 | ○ | §2 자료 9건 확인, 운영 캡처와 원본 ERP 자료는 신규 화면이라 해당 없음으로 적었다 | 없음 |
| G2. 화면 요소 전수성 | ○ | §4.1 카운트와 §4.2-§4.6 행 수 일치 (S 8, G 50, D 2, B 10, GB 2, P 3) | 없음 |
| G3. 소스 로직 연결성 | ○ | §5.1 이벤트 12종, §5.2 SP 분기는 「해당 없음(사유)」 절로 두었다. 대체로 §5.0 트리거 ↔ action 5건 전수와 §3.1 현행 추적, §5.3 D1-D3 | 없음 |
| G4. DB 매핑성 | ○ | §6.1 새 2개, §6.2 기존 9개, §6.3 칼럼 길이와 §4.3 컬럼 연결 | 없음 |
| G5. 업무 규칙 반영성 | ○ | §10 규칙 18건 중 검증 규칙 8건이 V-001-V-007, XV-001-XV-002 (ID 9개)로 변환. 나머지는 계산, 부수효과, 권한 칸에 반영 위치가 있다 | 없음 |
| G6. API 패턴 판정 | ○ | §11 충족 0, OASIS 단일 BPMN | 없음 |
| G7. 커버리지 | ○ | §14 전 행 합 일치(발견 = 반영 + 확인필요 + 제외) | 없음 |
| G8. 사전 판정표 5종 | △ | §0.1-§0.5 를 만들었으나 As-Is 소스가 없어 시안 기준 대체 행이다. L1-L4 는 해당 없음 | 신규 화면 트랙 가이드가 생기면 다시 본다 |
| G9. 자유도 0 | △ | §1 화면 목적과 §3 서술에 자유 문장이 있다. §13 내용 칸은 `{원천}이 {조건}일 때 {조치}` 패턴이 아니다 | 가이드 정리 때 패턴으로 고친다 |

## §16. 설계서 반영 지시

| 설계서 | 인용 지점 |
|---|---|
| 기능설계서 §3 조회조건 | §4.2 (S-001-S-008) |
| 기능설계서 §3.2 그리드 | §4.3 (G1-G7, 50 컬럼) |
| 기능설계서 §4 상세 | §4.4 (D-001-D-002, L 해당 없음) |
| 기능설계서 §5 버튼 | §4.5 (B-001-B-010) + §4.5-1 (GB-001-GB-002) |
| 기능설계서 §6 검증 | §10 (V-001-V-007, XV-001-XV-002) |
| 기능설계서 §7 상태 | §9.1 (ST-001-ST-003) |
| 기능설계서 §9 팝업 | §4.6 (P-001-P-003) |
| 기능설계서 §10 LoV | §9.2 (LV-001-LV-009) |
| 기능설계서 §11 특이사항 | §13 (Q-001-Q-017) |
| 디자인설계서 §3 영역 | §4.1.1 |
| 디자인설계서 §4 컬럼 | 기능설계서 §3.2 인용 |
| BPMN설계서 §1.1 API | §5 (API-001-API-005), §11 |
| 정합체크서 | §14, §4.3 컬럼 표 |

## §17. As-Is Procedure 분석

해당 없음. As-Is 프로시저가 없다. 현행 서버 동작은 §3.1 에 적었고, 새 계산은 phase4-contract §3.2 가 정본이다.

## §18. 인용 검증

- 시안 인용은 `perm-mng-screen.html:줄` 형식이다. 정본 인용은 `phase4-contract.md §절`, `D번호`, `A번호` 형식이다.
- 현행 코드 인용은 `파일:줄` 형식이다. 이 작업에서 읽은 줄만 적었다.
- 시안과 정본이 다른 곳은 §8 과 §13 에 모두 적었다.
