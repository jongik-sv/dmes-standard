<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. -->
# 팀 기본 권한 소스·서비스·권한 (mcm:csa/commTeamStdMng)

자동으로 찾은 것입니다. 빠진 것이 있을 수 있습니다.

## 화면 소스

- `src/frontend/m-mcm/page-components/csa/commTeamStdMng`
- `src/frontend/m-mcm/page-components/csa/commPermBench/api.ts` (함께 쓰는 소스)

## OASIS 서비스

- `/api/mcm/oasis/commPermBench` — `apply`, `discardDraft`, `explain`, `impact`, `loadDraft`, `saveDraft`, `searchBench`, `searchHistory`, `searchHistoryDtl`, `searchMenuTree`, `searchMergePlan`, `searchObjRoles`, `searchRoleCompare`, `searchRolePerm`, `searchRoleSimilar`, `searchSplitPlan`, `searchUserTeams`
- `/api/mcm/oasis/commTeamStdMng` — `saveTeamStd`, `searchHrApplyHist`, `searchTeamMembers`, `searchTeamStd`, `searchTeams`

## BPMN

- `src/backend/mcm/api/src/main/resources/services/csa/commPermBench/commPermBench.bpmn`
- `src/backend/mcm/api/src/main/resources/services/csa/commTeamStdMng/commTeamStdMng.bpmn`

## Java 서비스

- `commPermBenchCleanService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commPermBench/service/PermCleanBenchService.java`
- `commPermBenchObjRolesService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commPermBench/service/PermObjRolesService.java`
- `commPermBenchService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commPermBench/service/CommPermBenchService.java`
- `commPermBenchSimService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commPermBench/service/PermSimBenchService.java`
- `commPermBenchTeamService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commPermBench/service/PermBenchTeamService.java`
- `commTeamStdMngService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commTeamStdMng/service/CommTeamStdMngService.java`

## 테이블

- `TB_MCM_DEPT_INFO`
- `TB_MCM_SEC_DEPT_ROLEGROUP`
- `TB_MCM_SEC_HR_EVT`
- `TB_MCM_SEC_MENU`
- `TB_MCM_SEC_MENU_FLD`
- `TB_MCM_SEC_OBJ`
- `TB_MCM_SEC_PERM_DRAFT`
- `TB_MCM_SEC_PERM_HIS`
- `TB_MCM_SEC_PERM_HIS_DTL`
- `TB_MCM_SEC_ROLE`
- `TB_MCM_SEC_ROLEGROUP`
- `TB_MCM_SEC_ROLEGROUP_MAPPING`
- `TB_MCM_SEC_ROLE_PERM`
- `TB_MCM_SEC_USER`
- `TB_MCM_SEC_USER_MAPPING`
- `TB_MCM_SEC_USER_TEAM`

## 허용 동작

- 단추: `saveTeamStd`, `searchHrApplyHist`, `searchTeamMembers`, `searchTeamStd`, `searchTeams`
