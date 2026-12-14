# 4단계 구현 계약 — 팀 표준 권한 계산 (D44 · D45 · D46 · D47, 2026-12-01)

> 정본. 설계 = [README.md](./README.md) D44~D47 · 「D46 · D47 뒤 시안 정리」, 화면 = [perm-mng-screen.html](./perm-mng-screen.html) 「팀 기본 권한」 · 「권한 작업대」 · 「권한 구조」 탭. 조사 기준 = dev `03940744f`(origin/dev 와 코드 같음, 3단계 K3~F3c 머지 끝).
> 이 회차는 맥 세션 하나가 서브에이전트로 진행한다(원격 레인 없음). 공유 파일 소유 = 항목 표의 「파일」 칸.

## 0. 범위

| 결정 | 4단계에서 하는 일 |
|---|---|
| D46 | 새 표 `TB_MCM_SEC_USER_TEAM`(사용자-팀 소속) · `TB_MCM_SEC_DEPT_ROLEGROUP`(팀 표준). 받는 그룹 = 오늘 살아 있는 소속 행의 팀 표준 ∪ 살아 있는 개인 소속(USER_MAPPING) |
| D44 · D45 | 인사 발령(MOVE) 반영: 옛 MAIN → PREV + 종료 = 발령일 + 1개월, 새 MAIN 행. 입사 · 계정 생성 = MAIN 행, 퇴사 = 소속 행 종료 |
| D47 | 인사 결과만 적용. 대기 · 확인 · 보류 단계 없음. 팀 화면의 인사 탭 = 읽기 전용 반영 내역 |
| D40 | 팀 표준 고치기 = 「팀 기본 권한」 화면(바로 적용) + 작업대 팀 칸(초안). 둘 다 같은 적용 엔진(`DEPT_GRP` 변경 종류) |
| 보완 | 이전 팀 「바로 끝내기」(`USER_TEAM` UPD, PREV 만, 종료일 당기기만) · 겹치는 개인 소속 정리(기존 `USER_GRP DEL` 초안) · SYSADMIN · 민감 그룹 팀 표준 금지 |

### 0.1 가정 (사용자 확정 2026-12-01 — 바꾸면 이 표와 README 를 고친다)

| # | 미결정 항목 | 가정 | 이유 |
|---|---|---|---|
| A1 | 옮기는 날 USER_MAPPING 에 복사된 팀 표준 행 일괄 삭제 | **지우지 않는다.** 팀 화면 「겹치는 개인 소속 정리」 → 작업대 초안으로 담당자가 지운다 | 지우기 = 되돌리기 어려움, 사용자 승인 필요. 겹쳐도 권한은 같다 |
| A2 | 팀 표준에서 그룹을 뺄 때 유예 | **바로 뺀다.** 저장 창에 줄어드는 사람 · 사유 필수 | 시안 저장 창 「저장하면 바로 바뀜」. `DEPT_ROLEGROUP` 에 기간 칸을 두지 않는다(나중에 유예를 주면 새 V 파일) |
| A3 | 같은 날 대량 발령 알림 | **안 만든다.** 반영 내역 목록으로 본다 | D47 결과만 적용 |
| A4 | 팀 표준 고치는 곳 | **두 곳.** 엔진 하나(`DEPT_GRP`) | D40 시안 그대로 |
| A5 | 역할 관리 「받은 사람」 수 | **팀 표준으로 받는 사람 포함**(기간 안 · 휴직 · 퇴사 제외) | 계산 방식이면 실제 받는 사람이 기준 |
| A6 | 인사 상태 | `HR_ST` NULL = 활성(관리자 · 협력사 계정). LEAVE · RETIRED 는 팀 경로 제외 | `SysadminGuard.activeByDay:111` 와 같은 규칙. NULL 을 막으면 시드 관리자가 잠긴다 |
| A7 | 시계 | 소속 기간 판정 = KST(`Asia/Seoul`) 하나 | 로더는 JVM 시각, SysadminGuard · purger 는 KST 로 섞여 있음 |

### 0.2 안 함 (이 단계 밖)

- ERP 연동 받기 연결(`CommUserMngHrService.receive:74` 를 부르는 곳이 없다). ERP 쪽과 따로 정한다.
- 겸직 · TFT 발령 종류(EVT_TP). ERP 와 코드를 정하기 전에는 만들지 않는다. 표는 SUB 행을 받을 수 있으나 만드는 경로는 없다.
- 공지 게시판 권한(JWT `ROLE_` 클레임)은 다음 로그인 · 토큰 갱신 때 반영된다. 즉시 반영은 하지 않는다.
- 상위 부서(`UPPER_DEPT_CD`), `TB_MCM_DEPT_INFO` 변경.

## 1. 조사 결과 — 코드 위치 (dev `03940744f`)

경로 줄임: `M/` = `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/`, `LIB/` = `src/backend/mcm/lib/src/main/java/com/dongkuk/dmes/mcm/`, `API/` = `src/backend/mcm/api/src/`, `MIG/` = `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser/`, `FE/` = `src/frontend/m-mcm/page-components/csa/`.

### 1.1 소속을 읽는 곳 — E = 팀 경로 더함, P = 개인 소속만 그대로

| 위치 | 하는 일 | 처리 |
|---|---|---|
| `M/security/service/ActiveMemberships.java:28,35,45` | 지금 유효한 개인 소속 | **그대로(P).** `MembershipGrants.activeMappingsToCopy:50` 가 역할 복사에 쓴다. 고치면 팀 그룹이 개인 행으로 복사된다. 새 `EffectiveMemberships` 를 만든다 |
| `M/security/perm/load/AbstractPermGraphLoader.java:66-68 · 81-88 · 94-95 · 168` | PermGraph 사람→그룹(V2 · Legacy 로더 공통) | E. `loadForRoles` 는 거꾸로 길(그룹 → DEPT_ROLEGROUP → USER_TEAM → 사람)도 |
| `M/security/endpoint/UserPermCache.java:159` | 다음 소속 바뀜 시각 = 캐시 만료 | E. USER_TEAM 시작 · 종료일 포함 |
| `UserPermCache.java:257`(`buildLegacy`) | Legacy 엔진이 로더를 거치지 않음 | E |
| `UserPermCache.java:206` | SYSADMIN 통과 검사 | P(SYSADMIN 팀 표준 금지) |
| `LIB/domain/security/service/McmAuthService.java:126-136` | 로그인 · 토큰 갱신 `ROLE_` 클레임 | E |
| `M/security/service/SecUserService.java:382-388`(`resolveRoleIds`) | 메뉴 · myPermissions · 버튼 | E |
| `M/csa/commPerm/SysadminGuard.java:136-162` | 마지막 SYSADMIN · 자기 잠금 | P |
| `SysadminGuard.java:457-480` `usersInSensitiveGroups` | 민감 계정 보호 | P + **민감 그룹(SYSADMIN · dbViewer 권한 역할을 가진 그룹)은 팀 표준 금지**로 막는다 |
| `M/csa/commPerm/GroupUsageQuery.java:29-31` | 역할 그룹 목록 USER_CNT | E |
| `M/repository/SecRoleGroupRepository.java:72-78 · 85` | 행 삭제 막기 · 삭제 검사 | E. `DEPT_ROLEGROUP` 행도 센다(DB 외래 키 없음) |
| `M/csa/commRoleGrpMng/service/CommRoleGrpMngService.java:144-148 · 432` | 기간 있는 소속이 있는 그룹에 SYSADMIN 역할 막기 | 더함: 팀 표준에 쓰인 그룹에도 SYSADMIN 역할 막기 |
| `M/repository/CommPermQueryRepository.java:196-236` | 역할 「받은 사람」 수(역할 관리 · 화면 관리 · 권한 관리) | E(A5). 지금 기간도 안 본다 → 기간 · 인사 상태도 본다 |
| `M/csa/commPermBench/repository/CommPermBenchQueryRepository.java:141-148 · 168 · 189` | 작업대 사람 거르기 · 수 | E |
| `CommPermBenchQueryRepository.java:232-240` `searchUserGroups` | 작업대 개인 소속 행 | P + 팀 소속 행 따로 내려줌 |
| `M/csa/commPermBench/repository/PermScopeRowRepository.java:47-51` · `service/PermDraftFingerprint.java:47-74` | 초안 지문 `user:` | P + 새 범위 `dept:` |
| `M/csa/commUserMng/service/*`, `commUserRoleCopy/*`, `MembershipGrants` | 개인 소속 저장 · 복사 · 퇴사 회수 | P. 퇴사(`UserLifecycleCore.revokeRoleGroups:297`)는 소속 행 종료 더함(H4) |
| 그래프 소비자: `PermEvaluator:83` · `DefaultImpactCalculator:60` · `PermImpactCalculator:171-220` · `RoleSimilarity:395` · `RoleCleanPlan:553` · `PermExplainService:96-120` | `graph.userGroups()` | 로더 · PermGraph 가 합쳐 주면 E. 설명(Explain)은 「팀 ○○ 표준으로 받음」 경로를 더함 |

### 1.2 PermGraph 를 나눠야 하는 이유

`M/security/perm/PermGraph.java:20-27 · 50-115` 는 `userGroups` 하나다. 팀 그룹을 그냥 합치면:
- 개인 소속 `USER_GRP DEL` 미리보기가 팀으로도 받는 그룹을 잘못 뺀다.
- `DEPT_GRP` 초안은 사람→팀 자료가 없어 미리보기를 못 한다.

→ PermGraph 에 개인 소속 · 팀 소속(사람→[팀, 종류, 종료일]) · 팀 표준(팀→그룹)을 따로 두고, `userGroups(u)` = 계산 결과(합집합)를 돌려준다. 기존 소비자는 그대로 쓴다.

### 1.3 인사 처리

- 처리 = 예약 작업 `M/csa/commUserMng/service/HrEventJob.java`(10분) → `processPending:106`, 한 건씩 `HrEventProcessor.processOne:69`(REQUIRES_NEW). 재시도 `retry:117`.
- MOVE `HrEventProcessor.move:168-182` = `DEPT_CD` 만 바꿈, 이벤트 · 캐시 무효화 없음 → **주 고리.**
- HIRE `hire:133`(HR_ST 만), 계정 만들기 `CommUserMngHrService.createAccount:176`(DEPT_CD 넣음), LEAVE · RETURN `UserLifecycleCore.hrLeave:177 · hrReturn:190`(캐시 무효화 없음), RETIRE `retire:145 → core.retire:213`.
- 인사 이벤트 없이 DEPT_CD 를 쓰는 곳: `CommUserMngSaveService.java:254`(`applyInsert`) · `:292`(`applyUpdate`).

### 1.4 캐시 · 이벤트

- `UserPermCache.java:226-237` 가 `RoleChangedEvent` 를 받으면 모두 비움(TTL 10분, 다음 소속 바뀜 시각으로 줄임).
- **roleIds 가 비면 버림:** BFF 리스너 `API/main/java/com/dongkuk/dmes/mcm/listener/RoleChangedEventListener.java:68`, `CommUserMngSaveService.publishRoleChanged:161-166`. → 팀 · 소속 변경은 관련 그룹의 역할 id 를 실어 보낸다. 역할이 없으면(빈 그룹) 이벤트 없이 끝낸다.
- 커밋 뒤 발행 = `PermMembershipPurger.publishAfterCommit:~139` 방식.

### 1.5 적용 엔진

| 위치 | 하는 일 |
|---|---|
| `M/security/perm/PermChange.java:27-34` | 변경 종류 |
| `M/csa/commPermBench/service/PermChangeValidator.java:72 · 95-135 · 174 · 194-280` | 종류 · 동작 쌍, 속성, SYSADMIN 검사 |
| `PermApplyService.java:176 · 466-541 · 553-566 · ~610 · 758-796` | 쓰기 순서 · 잠금 키 · 쓰기 · 역할 변경 이벤트 |
| `PermApplyStore.java:91-115`, `repository/PermApplyRepository.java:68-75 · 104-129 · 206-266` | 저장 · 잠금 표 |
| `PermImpactCalculator.java:184` | 영향 대상 사람 |
| 이력 CK `MIG/V31…:37-39` `CK_TB_MCM_SEC_PERM_HIS_DTL_TP` | `DEPT_GRP` · `USER_TEAM` 더함(TARGET_TP 10자) |

### 1.6 등록 · 스키마 부속

- 다음 Flyway 번호 = **V34**(`flyway-migration-add` 스킬로 확인), 그다음 V35. 다른 스키마(mcm_source 등)는 손대지 않는다.
- 칸 순서 `scripts/db-order/column-order.json`(`node scripts/db-order/gen.mjs rules`) → `ColumnOrderOraTest`. 엔티티 검사 `EntitySchemaValidateOraTest`. 시드 지문 `API/test/resources/init/data-initializer-fingerprint.golden.txt`(`FINGERPRINT_UPDATE=true`). 시험 정리 목록 `PermModelParityOraTest.java:101` · `LoginKeyBuildTimeOraTest.java:82`.
- 새 action = BPMN 분기 → `node scripts/perm/gen-obj-perm.mjs --write`(generated json · `ObjPermCatalog`) → V 파일로 `BTN_PERM` 토큰 붙이기(V32 방식) → 지문 다시 만들기.
- 새 화면 = 메뉴 시드 `API/main/java/com/dongkuk/dmes/mcm/init/seed/McmMenuSeeder.java:349-370` + 기존 DB 용 V 파일. FE 라우트 = `FE/{화면}/page.tsx`(레지스트리 자동).
- RULE.md 분기 3 진입 가드: 새 화면 `commTeamStdMng` 는 `docs/mcm/design/commTeamStdMng/` 5종(To-Be only, commPermBench 와 같은 방식)이 먼저 있어야 한다(D4).

## 2. 항목

| id | 내용 | 크기 | 파일(소유) | 선행 |
|---|---|---|---|---|
| S4 | V34 스키마 + 엔티티 · 저장소 + 처음 MAIN 행 넣기 | M | 새 `MIG/V34__perm_team_std.sql`, 새 `M/entity/SecUserTeam.java` · `SecDeptRoleGroup.java`, 새 `M/repository/SecUserTeamRepository.java` · `SecDeptRoleGroupRepository.java`, `column-order.json`, 지문 golden, 시험 정리 목록 | - |
| M4 | 계산 핵심: `EffectiveMemberships`, PermGraph 나누기, 로더 3곳, Legacy 3곳, 캐시 만료, KST | L | 새 `M/security/service/EffectiveMemberships.java` · `UserTeamPeriod.java`, `PermGraph.java`, `AbstractPermGraphLoader.java`, `UserPermCache.java`, `SecUserService.java`, `LIB/.../McmAuthService.java`, `PermExplainService.java`(경로 이유) + 시험 | S4 |
| H4 | 인사 반영: MOVE · HIRE · 계정 만들기 · RETIRE · LEAVE/RETURN 이벤트, 사용자 저장 DEPT_CD 맞춤 | M | 새 `M/csa/commUserMng/service/UserTeamSync.java`, `HrEventProcessor.java`, `CommUserMngHrService.java`, `UserLifecycleCore.java`, `CommUserMngSaveService.java` + 시험 | M4 |
| Q4 | 수 · 검사: 받은 사람 수, 그룹 사용 수, 삭제 막기, SYSADMIN · 민감 그룹 막기(역할 그룹 화면) | M | `CommPermQueryRepository.java`, `GroupUsageQuery.java`, `SecRoleGroupRepository.java`, `CommRoleGrpMngService.java`, `CommPermBenchQueryRepository.java`(141-189 만) + 시험 | M4 |
| E4 | 적용 엔진: `DEPT_GRP` ADD/DEL, `USER_TEAM` UPD(PREV 종료일 당기기), 검사 · 잠금 `dept:` · 지문 · 쓰기 · 이력 · 이벤트, V35 이력 CK | M | `PermChange.java`, `PermChangeValidator.java`, `PermApplyService.java`, `PermApplyStore.java`, `PermApplyRepository.java`, `PermScopeRowRepository.java`, `PermDraftFingerprint.java`, `PermImpactCalculator.java` + 시험. CK 변경은 S4 의 V34 에 같이 넣는다 | M4 |
| D4 | 새 화면 설계 5종 `docs/mcm/design/commTeamStdMng/` | S | 그 폴더 | - |
| T4 | 팀 화면 BE: 새 bean · action 5개 · BPMN · 등록 · 메뉴 시드 · V35 | M | 새 `M/csa/commTeamStdMng/**`, 새 `API/main/resources/services/csa/commTeamStdMng/commTeamStdMng.bpmn`, `McmMenuSeeder.java`, `ObjPermCatalog.java` · `obj-perm.generated.json`(생성), 새 `MIG/V35__team_std_screen.sql`, 작업대 action `searchUserTeams`(`commPermBench.bpmn` · 새 bean) | E4, D4 |
| F4a | 작업대 FE: 팀 소속 표, 팀 그룹 회색 체크 + 「팀」 칩, PREV 「바로 끝내기」, 「개인 소속 빼기」, `DEPT_GRP` · `USER_TEAM` 초안 · 이력 글자 | M | `FE/commPermBench/types.ts` · `api.ts` · `model.ts` · `draft.ts` · `GroupCol.tsx` · `PeopleCol.tsx` · `parts.tsx` · `styles.ts` · `bench.fixture.ts` + test | T4 |
| F4b | 팀 기본 권한 화면 FE: 팀 목록 · 팀 표준 고르기 · 저장 창(영향 · 사유) · 소속 탭 · 인사 반영 내역 탭 | M | 새 `FE/commTeamStdMng/**` + test | T4, D4 |

- 순서: **S4 → M4**(직렬, 핵심) → **H4 · Q4 · E4**(병렬, 파일 겹치지 않음) → **T4** → **F4a · F4b**(병렬) → FE 전체 빌드 1회.
- 커밋 = 항목마다 1개, 로컬. push 는 사용자 요청 때만.

## 3. 계약

### 3.1 스키마 (S4, V34)

```sql
create table TB_MCM_SEC_USER_TEAM (
    USER_TEAM_ID varchar2(40 char) not null,        -- 'UT' + UUID 30자 (EVT_ID 방식)
    USER_ID varchar2(30 char) not null,              -- 논리 FK TB_MCM_SEC_USER
    DEPT_CD varchar2(10 char) not null,              -- 논리 FK TB_MCM_DEPT_INFO
    TEAM_TP varchar2(10 char) not null,              -- MAIN · SUB · PREV
    START_ACTIVE_DATE timestamp(6) not null,
    END_ACTIVE_DATE timestamp(6),                    -- MAIN 은 비어도 됨, SUB · PREV 는 필수
    RSN varchar2(300 char),                          -- 「발령 HR…」 · 「바로 끝내기: 사유」
    EVT_ID varchar2(40 char),                        -- 만든 인사 이벤트(없으면 NULL)
    VER number(19,0) default 0,
    C_USR_ID … U_PGM_ID                              -- 감사 칸 8개(V24 HR_EVT 와 같음)
    constraint PK_TB_MCM_SEC_USER_TEAM primary key (USER_TEAM_ID),
    constraint CK_TB_MCM_SEC_USER_TEAM_TP check (TEAM_TP in ('MAIN','SUB','PREV')),
    constraint CK_TB_MCM_SEC_USER_TEAM_END check (TEAM_TP = 'MAIN' or END_ACTIVE_DATE is not null)
);
create unique index UX_TB_MCM_SEC_USER_TEAM_01 on TB_MCM_SEC_USER_TEAM (USER_ID, DEPT_CD, START_ACTIVE_DATE);
create index IX_TB_MCM_SEC_USER_TEAM_01 on TB_MCM_SEC_USER_TEAM (DEPT_CD);

create table TB_MCM_SEC_DEPT_ROLEGROUP (
    DEPT_CD varchar2(10 char) not null,
    ROLE_GROUP_ID varchar2(30 char) not null,
    VER … C_USR_ID … U_PGM_ID,
    constraint PK_TB_MCM_SEC_DEPT_ROLEGROUP primary key (DEPT_CD, ROLE_GROUP_ID)
);
create index IX_TB_MCM_SEC_DEPT_ROLEGROUP_01 on TB_MCM_SEC_DEPT_ROLEGROUP (ROLE_GROUP_ID);

-- 이력 대상 종류
alter table TB_MCM_SEC_PERM_HIS_DTL drop constraint CK_TB_MCM_SEC_PERM_HIS_DTL_TP;
alter table TB_MCM_SEC_PERM_HIS_DTL add constraint CK_TB_MCM_SEC_PERM_HIS_DTL_TP
    check (TARGET_TP in ('USER_GRP','GRP_ROLE','ROLE_OBJ','ROLE','ROLEGROUP','DEPT_GRP','USER_TEAM'));

-- 처음 MAIN 행(A1 · A6): DEPT_CD 가 있고 사용 중이며 HR_ST 가 NULL · ACTIVE 인 사람
insert into TB_MCM_SEC_USER_TEAM (USER_TEAM_ID, USER_ID, DEPT_CD, TEAM_TP, START_ACTIVE_DATE, RSN, C_USR_ID, C_AT, C_PGM_ID)
select 'UT' || substr(rawtohex(sys_guid()), 1, 30), USER_ID, DEPT_CD, 'MAIN', trunc(systimestamp), '처음 반영(V34)', 'FLYWAY', systimestamp, 'V34'
  from TB_MCM_SEC_USER
 where DEPT_CD is not null and USE_TP = 'Y' and (HR_ST is null or HR_ST = 'ACTIVE');
```

- 주석(`COMMENT ON`) 전부, 칸 순서 규칙 갱신. 팀 표준 행은 넣지 않는다(빈 표 = 지금과 같은 권한).
- 저장 규칙(쓰는 코드가 지킴, DB 제약 아님): 같은 사람 · 같은 팀 기간 겹침 금지, 기간 안 MAIN 1개 · SUB 3개까지, 같은 팀 MAIN · SUB 동시 금지.

### 3.2 계산 (M4)

```java
// M/security/service/UserTeamPeriod.java
public static final ZoneId KST = ZoneId.of("Asia/Seoul");
static boolean live(SecUserTeam t, LocalDateTime now);   // start <= now, end == null 또는 (end 가 자정이면 그날 끝까지) — UserGroupPeriod.active 규칙과 같음
static boolean hrExcluded(String hrSt);                  // "LEAVE" · "RETIRED" → true, NULL · ACTIVE → false

// M/security/service/EffectiveMemberships.java (@Component)
public record Source(String roleGroupId, String kind /* PERSONAL · TEAM */, String deptCd, String teamTp, LocalDateTime end) {}
Set<String> roleGroupIds(String userId);                  // ActiveMemberships.roleGroupIds 대신 런타임 3곳이 부름
List<Source> sources(String userId);                       // 같은 그룹이 여러 길로 오면 모두
Optional<LocalDateTime> nextChange(String userId);        // 개인 · 팀 소속 시작 · 종료 중 가장 가까운 미래
```

- `PermGraph` 새 칸: `personalGroups(u)`, `userTeams(u) → List<TeamLink(deptCd, teamTp, end)>`, `deptGroups(dept)`. `userGroups(u)` = 개인 ∪ 살아 있는 팀의 팀 표준(인사 제외 반영, 로더가 넣음). `applyChanges` 는 `USER_GRP` 를 개인 칸에만, `DEPT_GRP` 를 팀 표준에, `USER_TEAM` UPD 를 소속 종료일에 반영한 뒤 다시 계산한다.
- 로더: `loadForUsers` · `loadAll` = USER_TEAM(살아 있는 행) · DEPT_ROLEGROUP · SEC_USER.HR_ST 를 함께 읽는다. `loadForRoles` = 그룹 → 팀 → 소속 사람까지 사람 범위에 넣는다.
- `PermExplainService` 경로 이유 = 「팀 {팀 이름} 표준({주 · 보조 · 이전 ~MM/DD})」.
- 시험: 개인만 · 팀만 · 둘 다(DEL 미리보기 뒤에도 팀으로 남음) · PREV 종료 다음 날 사라짐 · LEAVE 제외 · HR_ST NULL 포함 · A→B→A.

### 3.3 인사 반영 (H4) — `UserTeamSync`

| 사건 | 소속 행 |
|---|---|
| MOVE(발령일 D, 새 팀 N) | 살아 있는 MAIN(팀 O) → PREV, 종료 = D + 1개월 - 1일 끝. 같은 사람의 살아 있는 N 행(PREV · SUB)은 D - 1일로 닫음. 새 MAIN(N, 시작 D). O = N 이면 아무것도 안 함 |
| HIRE · 계정 만들기 | DEPT_CD 가 있고 살아 있는 MAIN 이 없으면 MAIN(시작 = 발령일) |
| RETIRE | 살아 있는 행 전부 종료 = 발령일 끝 |
| LEAVE · RETURN | 행은 그대로(계산에서 제외 · 포함). 역할 변경 이벤트만 |
| 사용자 화면 DEPT_CD 저장 | MOVE 와 같은 규칙, 발령일 = 오늘 |

- 기준 날짜 = 이벤트 `EVT_DT`(처리 시각 아님, 재시도가 늦어도 같은 결과). 같은 이벤트를 두 번 처리해도 결과가 같아야 한다(`EVT_ID` 로 확인).
- 이벤트: 옛 팀 · 새 팀 표준 그룹의 역할 id 합집합으로 `RoleChangedEvent`(커밋 뒤). 비면 보내지 않는다.

### 3.4 수 · 검사 (Q4)

- 받은 사람 = 개인(기간 안) ∪ 팀(살아 있는 소속 × 팀 표준), 인사 제외(LEAVE · RETIRED) 빼고 `COUNT(DISTINCT USER_ID)`.
- 그룹 삭제 검사 = 개인 소속 수 + 팀 표준 수. 메시지: 「팀 표준 n곳에서 쓰는 그룹」.
- 역할 그룹 화면: 팀 표준에 쓰인 그룹에 SYSADMIN 역할 · dbViewer 권한 역할 더하기 막음(오류 코드 `PERM_TEAM_STD_SENSITIVE`).

### 3.5 적용 엔진 (E4)

| TP | OP | KEY1 | KEY2 | 속성 | 검사 |
|---|---|---|---|---|---|
| `DEPT_GRP` | ADD · DEL | DEPT_CD | ROLE_GROUP_ID | - | 팀 코드가 MDM 마스터코드 `DEPT` 에 있음(2026-12-14 전환), 그룹 사용 중, SYSADMIN · 민감 그룹 금지(`PERM_TEAM_STD_SENSITIVE`) |
| `USER_TEAM` | UPD | USER_TEAM_ID | - | `endDate`(필수) | 행이 PREV, 새 종료일 ≤ 지금 종료일 · ≥ 오늘 - 1일. 사유 필수 |

- 잠금 = `dept:{DEPT_CD}`(`TB_MCM_SEC_TEAM_LOCK.DEPT_CD` FOR UPDATE, 행이 없으면 먼저 추가 — 2026-12-14 `TB_MCM_DEPT_INFO` 삭제로 바뀜), `user:{USER_ID}`(USER_TEAM UPD). 지문 범위 `dept:` = 그 팀 DEPT_ROLEGROUP 행.
- 영향 대상 사람 = 그 팀 살아 있는 소속 사람. 잃는 사람 ≥ 1 → 기존 `PERM_NEED_CONFIRM` 흐름.
- 이력 = `PERM_HIS_DTL` TARGET_TP `DEPT_GRP` · `USER_TEAM`. 쓰기 순서 = ROLE · ROLEGROUP 다음, USER_GRP 앞.

### 3.6 팀 화면 BE (T4) — bean `commTeamStdMngService`, BPMN `commTeamStdMng`

| action | 입력 | 출력 |
|---|---|---|
| `searchTeams` | `KEYWORD`, `ST`(all · todo · nobase · dup · nomaster) | 팀 줄: DEPT_CD · DEPT_NM · 주 팀 수 · 보조 · 이전 수 · 팀 표준 그룹 수 · 휴직 수 · 겹치는 개인 소속 수 · 상태 칩 |
| `searchTeamStd` | `DEPT_CD` | 팀 표준 그룹 줄 + 고를 수 있는 그룹(SYSADMIN · 민감 = `DISABLED_RSN`) |
| `searchTeamMembers` | `DEPT_CD` | 소속 줄: USER_ID · 이름 · TEAM_TP · 기간 · HR_ST · 팀 표준으로 받는 그룹 · 개인 추가 그룹 · 겹치는 개인 소속 |
| `searchHrApplyHist` | `DEPT_CD`, 기간 | 인사 이벤트(MOVE · HIRE · RETIRE …) 중 이 팀이 옛 팀 · 새 팀인 것 + 만든 소속 행 + 알림(부서 코드 없음 · 팀 표준 없음). 읽기 전용 |
| `saveTeamStd` | `DEPT_CD`, `ADD[]`, `DEL[]`, `APPLY_MEMO`(필수), `CONFIRM_LOSS` | `DEPT_GRP` 변경으로 적용 엔진(E4) 호출, 결과 = 적용 결과 그대로 |

- 설계 5종(D4, `docs/mcm/design/commTeamStdMng/`)에서 더함: `saveTeamStd` 의 `PREVIEW_YN=Y` = 저장 없이 영향(`impact` 그리드: 늘어나는 · 줄어드는 사람)만 돌려줌. E4 는 초안 없이 변경 목록을 받는 적용 · 영향 입구를 연다. 출력 칸 `STD_GRP_NMS` · `SCREEN_CNT` · `summary` 그리드, `searchHrApplyHist` 입력 `FROM_DT` · `TO_DT`. 정본 = 설계서 기능설계서 · Q-002 · Q-003.
- 작업대 action 하나 더: `searchUserTeams`(`USER_IDS[]` → 소속 행 + 팀 이름 + 팀 표준 그룹).
- `searchUserTeams` 출력(작업대 FE 가 이 모양으로 먼저 만든다, T4 가 맞춘다): `grids.teams.rows[]` = `USER_TEAM_ID` · `USER_ID` · `DEPT_CD` · `DEPT_NM` · `TEAM_TP` · `START_ACTIVE_DATE` · `END_ACTIVE_DATE`(문자 `YYYY-MM-DD HH:mm:ss` 또는 null, USER_GRP 기간과 같은 형식) · `RSN` · `LIVE_YN`, `grids.deptGroups.rows[]` = `DEPT_CD` · `ROLE_GROUP_ID`. 사용자 HR_ST 는 기존 사용자 줄에 `HR_ST` 칸을 더한다.
- 초안 줄(작업대 FE): `DEPT_GRP` = `{TP:"DEPT_GRP", OP:"ADD"|"DEL", KEY1:DEPT_CD, KEY2:ROLE_GROUP_ID}`, `USER_TEAM` = `{TP:"USER_TEAM", OP:"UPD", KEY1:USER_TEAM_ID, KEY2:"", ATTRS:{endDate}}`(기존 USER_GRP UPD 기간 칸과 같은 이름 규칙).
- 정함(12-01 p4-fe-bench 질문): `USER_TEAM` UPD ATTRS = `{endDate, periodRsn}`(사유 = periodRsn 필수, E4 가 받음). 「바로 끝내기」 endDate = 어제(오늘 - 1일, 자정 종료는 그날 끝까지라 오늘이면 오늘 밤까지 남음). `searchUserTeams` 입력 = `params.userIds` 쉼표 목록(`searchRolePerm` roleIds 와 같음, T4 가 맞춤). 작업대 「팀」 모드(팀 표준 고르기 → `DEPT_GRP` 초안, 시안 renderBenchTeam) = F4a 마지막 항목(A4).
- 메뉴 = 「팀 기본 권한」 `csa/commTeamStdMng`, SYSADMIN 매핑(작업대와 같은 방식).

### 3.7 FE (F4a · F4b)

- 작업대 사람 칸 = 시안 「권한 작업대」 탭 그대로: 팀 소속 표(읽기 전용, PREV 「바로 끝내기」), 역할 그룹 칸의 팀 그룹 = 회색 체크 + 「팀」 칩 + 팀 이름(보조 · 이전 ~MM/DD), 팀과 같은 개인 소속 줄 = 「개인 소속 빼기」.
- 팀 기본 권한 화면 = 시안 「팀 기본 권한」 탭 그대로: 요약 · 팀 목록 · 팀 표준 고르기 · 저장 창(늘어나는 · 줄어드는 사람, 경고, 사유 필수) · 「소속」 탭 · 「인사 발령 반영 내역」 탭.
- 시험 = vitest `*.test.ts`(순수 함수), 마지막에 `pnpm --filter @dk-oasis/mcm build` 1회.
