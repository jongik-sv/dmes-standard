<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. -->
# 역할 관리 소스·서비스·권한 (mcm:csa/commRoleMng)

자동으로 찾은 것입니다. 빠진 것이 있을 수 있습니다.

## 화면 소스

- `src/frontend/m-mcm/page-components/csa/commRoleMng`
- `src/frontend/m-mcm/page-components/csa/commPermBench/api.ts` (함께 쓰는 소스)

## OASIS 서비스

- `/api/mcm/oasis/commPermBench` — `apply`, `discardDraft`, `explain`, `impact`, `loadDraft`, `saveDraft`, `searchBench`, `searchHistory`, `searchHistoryDtl`, `searchMenuTree`, `searchMergePlan`, `searchObjRoles`, `searchRoleCompare`, `searchRolePerm`, `searchRoleSimilar`, `searchSplitPlan`, `searchUserTeams`
- `/api/mcm/oasis/commRoleMng` — `applyRoleClean`, `lov`, `save`, `saveCmRoleMap`, `search`, `searchCmRoleMap`, `searchFolderObj`, `searchRoleGroups`

## BPMN

- `src/backend/mcm/api/src/main/resources/services/csa/commPermBench/commPermBench.bpmn`
- `src/backend/mcm/api/src/main/resources/services/csa/commRoleMng/commRoleMng.bpmn`

## Java 서비스

- `commPermBenchCleanService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commPermBench/service/PermCleanBenchService.java`
- `commPermBenchObjRolesService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commPermBench/service/PermObjRolesService.java`
- `commPermBenchService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commPermBench/service/CommPermBenchService.java`
- `commPermBenchSimService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commPermBench/service/PermSimBenchService.java`
- `commPermBenchTeamService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commPermBench/service/PermBenchTeamService.java`
- `commRoleMngCleanService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commRoleMng/service/CommRoleMngCleanService.java`
- `commRoleMngService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commRoleMng/service/CommRoleMngService.java`

## 테이블

- `TB_MCM_DEPT_INFO`
- `TB_MCM_SEC_DEPT_ROLEGROUP`
- `TB_MCM_SEC_HR_EVT`
- `TB_MCM_SEC_MENU`
- `TB_MCM_SEC_MENU_FLD`
- `TB_MCM_SEC_OBJ`
- `TB_MCM_SEC_PERM`
- `TB_MCM_SEC_PERM_DRAFT`
- `TB_MCM_SEC_PERM_HIS`
- `TB_MCM_SEC_PERM_HIS_DTL`
- `TB_MCM_SEC_ROLE`
- `TB_MCM_SEC_ROLEGROUP`
- `TB_MCM_SEC_ROLEGROUP_MAPPING`
- `TB_MCM_SEC_ROLE_CLEAN`
- `TB_MCM_SEC_ROLE_MAPPING`
- `TB_MCM_SEC_ROLE_PERM`
- `TB_MCM_SEC_USER`
- `TB_MCM_SEC_USER_MAPPING`
- `TB_MCM_SEC_USER_TEAM`

## 허용 동작

- 단추: `applyRoleClean`, `cancel`, `checkRolePerms`, `lov`, `save`, `saveCleanState`, `saveCmRoleMap`, `search`, `searchCmPerm`, `searchCmRoleMap`, `searchFolderObj`, `searchMergePlan`, `searchObjectLov`, `searchRoleCheck`, `searchRoleCompare`, `searchRoleGroups`, `searchRoleMap`, `searchRolePerm`, `searchRoleRank`, `searchSplitPlan`
