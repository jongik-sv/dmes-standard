# 5단계 구현 계약 — 역할 관리 중복 정리 (D32 · D33 · D36 · D37 + 작업대 D34 · D35, 2026-12-02)

> 정본. 설계 = [README.md](./README.md) D32-D37, 화면 = [perm-mng-screen.html](./perm-mng-screen.html) 「역할 관리」 탭(D34 는 「권한 작업대」 탭). 조사 기준 = dev `221e5f36b`.
> 레인 4개. A = 서버, B = 역할 관리 목록 · 점검, C = 역할 관리 비교 · 합치기 · 나누기, D = 작업대. 공유 파일 소유 = §2.2.
> 빈틈 조사(12-02): D37 은 아무것도 구현되지 않음. 역할 관리(`commRoleMng`)에는 비슷함 계산 · 정리 상태 · 비교 · 합치기 · 나누기가 하나도 없다.

## 0. 범위

| 결정 | 5단계에서 하는 일 |
|---|---|
| D32 | 역할 관리 「정리할 것」 띠(할 일 수 · 분기 진행률 · 「정리할 것만 보기」), 목록 「정리」 칸, 「그대로 둠」(사유) · 되돌리기, 상태 표 V37 |
| D33 | 오른쪽 「점검」 탭: 문제 · 권장 · 작업 버튼 · 가장 비슷한 역할. 초안 없이 |
| D36 | 「점검」 탭 중복도 순위(한 역할 대 전체), 목록 「중복 지도」, 새 역할 만들기 전 확인 |
| D37 | 조회 조건 「점검」, 목록 칸(가장 비슷한 역할 · 점검 칩 · 정리 상태), 아래 「비교」 탭, 합치기 · 사용 안 함 · 나누기 창 → 바로 저장(초안 없음), 「이 역할의 퍼미션」 화면 체크 → 나누기, 저장 때 비슷함 검사 |
| D34 · D35 | 작업대 쓰기 쉬움 고침. C 머지 뒤 작업대 합치기 · 나누기 · 정리 대상 보고서 → 「역할 관리에서 정리」 바로 가기만 |

### 0.1 사용자 결정 (2026-12-02)

- 새 서버 action = `commRoleMng.bpmn` · commRoleMng 서비스 쪽. `commPermBench` 에 두지 않음 → 역할 관리 버튼 권한이 그대로 적용됨.
- 역할 관리 UI 가 다시 쓰는 작업대 조회 action(비교 · 합치기 계획 · 나누기 계획 · 역할 퍼미션)도 `commRoleMng.bpmn` 에 같은 이름 분기(별칭)로 둔다. 권한 검사 = URL `/oasis/{serviceId}/{action}` 기준이라 작업대 권한 없는 운영자도 역할 관리에서 쓸 수 있어야 함.
- 레인 4개(A · B · C · D). BPMN · 권한 등록 · 시드 지문 · Flyway V37 = A 만.

### 0.2 가정 (README 가 열어 둔 것 — 바꾸면 이 표와 README 를 고친다)

| # | 미결정 항목 | 가정(기본값) | 이유 |
|---|---|---|---|
| A1 | 저장 때 사유를 받는 판정 | **SAME = 막음. SUBSET · NEAR · DIFF_SMALL = 사유. PLUS = 안내만(사유 없음).** `saveCmRoleMap` · `checkRolePerms` 같은 규칙 | D37 「100% 막음, 90% 이상이거나 기존 역할이 모두 가지면 사유」 + D29(차이 2개 이하 경고)는 작업대 엔진과 맞춤. PLUS 는 D37 규칙에 없음 |
| A2 | 「기존 역할이 모두 가짐」 판정 | 새 사유 코드 **`SUBSET`** = 다른 비교 대상 역할이 이 권한 낱개를 100% 가짐(같음 아님). `RoleSimilarity.checkDraft` 는 그대로, 새 `checkPerms` 에만 | `checkDraft`(RoleSimilarity.java:310)는 SAME · NEAR · DIFF_SMALL · PLUS · NONE 뿐. 고치면 작업대 적용 규칙이 바뀜 |
| A3 | 새 역할 저장 순서 | 화면(B)이 `checkRolePerms` 를 **역할 마스터 저장 전에** 부른다. BLOCK 이면 아무것도 보내지 않음. WARN 이면 사유 창 → `saveCmRole` → `saveCmRoleMap(simReason)` | `handleSave`(page.tsx:1004)는 `saveCmRole` → `saveCmRoleMap` 두 요청. 서버 검사(S1)는 막음 장치. 서버가 막으면 지금처럼 「역할은 저장했지만 퍼미션은 저장하지 못했습니다」(page.tsx:1078) — 빈 새 역할이 남음, 사용자가 행삭제 |
| A4 | 새 역할 행 퍼미션 | 새 행에서도 화면 넣기 · 칩 켜기를 허용(저장 전 초안). 지금 `NEW_ROLE_MSG`(page.tsx:267)로 막음 → B 가 푼다 | D37 「화면을 넣는 즉시 만들기 전 확인」 |
| A5 | 저장 때 사유 이력 | 사유를 받은 `saveCmRoleMap` 만 `TB_MCM_SEC_PERM_HIS` 머리 + `ROLE_OBJ` 줄을 쓴다. 사유 없는 저장은 지금처럼 이력 없음 | 이력 쓰기를 모든 저장으로 넓히는 일은 범위 밖 |
| A6 | 정리 상태 저장 값 | 표에는 **KEEP · DONE 만.** TODO = 계산(행 없음 또는 KEEP 지문 다름). 「초안에 담음」은 역할 관리에 없음(초안 경로 없음) → 5단계에 저장 · 표시 안 함 | D32 상태 4개 중 2개만 사람이 정함 |
| A7 | 권한 지문 | `PERM_FP` = `PermDraftFingerprint.hashRows(RoleSimilarity.tokens(그 역할 퍼미션))`, 64자 16진. 그 역할 퍼미션만(이름 · 설명 · 그룹 제외, DATA_PERM 제외) | D32 「역할 권한이 바뀌면 다시 할 일」. 이름을 고쳐도 다시 나오지 않음 |
| A8 | 되돌리기 | KEEP 행 삭제. DONE 은 되돌리기 없음(역할 사용 여부 복구는 이력 · 역할 관리 저장으로) | 상태 이력 표를 따로 두지 않음 |
| A9 | 분기 | 달력 분기, KST(`Asia/Seoul`). 진행률 = 끝냄 ÷ (할 일 + 끝냄). 끝냄 = 이번 분기 `PROC_AT` 의 KEEP(지문 같음) · DONE 행 | 시안 「이번 분기 n건 끝냄」 |
| A10 | 중복 지도 크기 | 기본 40개 · 최대 80개. 넘으면 「가장 비슷한 상대 일치율」 높은 순으로 자름 + 폴더 고르기(`folderId`) | D36 「상위 n개 · 폴더별」. 80 × 80 아래 삼각형 = 3,160 칸 |
| A11 | 나누기 방법 | 역할 관리 = `FOLDER` · `SCREEN` · `PLUS` 셋. `READEDIT` 은 안 보임(작업대에서만) | 시안 나누기 창 방법 셋 |
| A12 | 한 창의 사유 | 창 사유 하나 = `applyRoleClean` 의 `reason` → 서버가 memo 와 simReason 둘 다로 넘김. 메모에 같은 글 두 번 안 씀 | 창에 사유 칸 하나(시안) |
| A13 | 작업대 → 역할 관리 바로 가기 | 기존 `openLegacy("role", "edit", roleId)`(nav.ts:77). 받는 쪽은 `from = commPermBench` 면 「점검」 탭을 연다. `OpenWith` 에 칸을 더하지 않음 | D 와 B 사이 타입 변경 없음 |
| A14 | 점검 조회 조건 거르기 | 화면에서 거름. `search` 결과 × `searchRoleCheck` 를 `ROLE_ID` 로 맞춤 | 역할 수 수백 개, 조회 한 번 |

### 0.3 안 함 (이 단계 밖)

- 팀 기본 권한 「바뀐 이력」 탭, 발령 반영 설정, 「빠진 기본 그룹 주기」, 역할 종류(목록 「종류」 칸 포함), 역할 복사.
- 선택 백로그(일감 아님): D23 정기 보고 알림, 역할 그룹 관리 「이 그룹을 기본으로 쓰는 팀」.
- D32 작업 버튼 「연장」(시한부 소속은 작업대 「시한부 소속 현황」에 남음). 「추가 역할로 바꾸기」 = 나누기 `PLUS` 로 합침(D37).
- 행복사 퍼미션 복사(지금처럼 역할 정보만).

## 1. 조사 결과 — 코드 위치 (dev `221e5f36b`)

경로 줄임: `M/` = `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/`, `API/` = `src/backend/mcm/api/src/`, `MIG/` = `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser/`, `FE/` = `src/frontend/m-mcm/page-components/csa/`, `BS/` = `M/csa/commPermBench/`.

### 1.1 역할 관리 지금 모양

| 위치 | 지금 | 빠진 것 |
|---|---|---|
| `API/main/resources/services/csa/commRoleMng/commRoleMng.bpmn:54-70` | 분기 9개(search · save · searchCmRoleMap · saveCmRoleMap · searchCmPerm · lov · searchObjectLov · searchRoleGroups · searchFolderObj), bean `commRoleMngService` | 비슷함 · 정리 action 없음 |
| `M/csa/commRoleMng/service/CommRoleMngService.java:355`(`saveCmRoleMap`) | 줄 검사 → MERGE · DEL 쓰기 → `RoleChangedEvent` | **비슷함 검사 없음**(같은 권한 역할을 그대로 저장함) → S1 |
| `CommRoleMngService.java:162`(`searchCmRole`) | 역할 줄 + GROUP_CNT · USER_CNT · PERM_CNT | 가장 비슷한 역할 · 점검 칩 · 정리 상태 |
| `FE/commRoleMng/page.tsx:179`(`ROLE_COLUMNS`) · `:292`(`RoleListPanel`) · `:372`(`RoleDetailPanel`) | 목록 · 상세 | 「점검」 조회 조건, 띠, 칸 3개, 중복 지도, 「점검」 탭 |
| `page.tsx:1199`(`RolePermPanel`), `FE/commRoleMng/RolePermPanel.tsx:25` | 「이 역할의 퍼미션」 | 화면 체크 칸 · 나누기 버튼, 「비교」 탭 |
| `page.tsx:267` `NEW_ROLE_MSG` | 새 역할은 저장 전 퍼미션 못 넣음 | A4 |
| `page.tsx:1004-1080` `handleSave` | `saveCmRole` → `saveCmRoleMap` | 저장 전 확인 · 사유 창(A3) |
| `page.tsx:1106` `pageButtons`(`action` 키) | 버튼 게이트 | 칸 안 버튼 게이트 = `canDoButton(rbac, "commRoleMng", action)`(`shared/src/portal-shell/use-user-button-rbac.ts:245`, 사용 예 `FE/commTeamStdMng/page.tsx:38`) |
| `page.tsx:978` · `FE/commRoleMng/role-perm.ts:545`(`openWithStep`) | 작업대에서 열기 받기 | A13 「점검」 탭 열기 |

### 1.2 다시 쓰는 서버

| 위치 | 쓰임 |
|---|---|
| `BS/similar/RoleSimilarity.java:42-43` | 기준값 BLOCK 100 · WARN 90 · CONTAIN 90 · PLUS_CONTAIN 95 · WARN_DIFF_MAX 2 · PLUS_SCREEN_MAX 3 |
| `RoleSimilarity.java:55`(`tokens`) · `:102`(`Pair`) · `:106`(`pair`) · `:116-121`(`nearest`, 역색인, 문턱 없음) · `:126`(`Index`) · `:131-136`(`pairsAtLeast`) · `:197-215`(`plusOf`) · `:310`(`checkDraft`) · `:364`(`folderCnt`) · `:384`(`usersOf`) | 계산 식 D7 그대로. `candidates`(`:548`)는 private → 한 역할 대 전체 순위용 public 메서드를 A 가 더함 |
| `BS/service/PermSimBenchService.java:96`(`searchRoleSimilar`) | roles(칩) · pairs · contains · plus · noUser(생성 30일 미만 제외, `:51`) · multiFolder. **roles 칩 = 90% 이상 쌍만**(`chipRows` `:118`) → 목록 칸은 문턱 없는 `nearest` 를 새로 씀 |
| `PermSimBenchService.java:289`(`searchRoleCompare`) | 두 역할 비교(summary · rows) |
| `BS/service/PermCleanBenchService.java:69`(`searchMergePlan`) · `:111`(`searchSplitPlan`) | 합치기 · 나누기 계획. 그래프 = `loadAll()`, 초안 안 읽음(`:41`) → 별칭으로 그대로 씀 |
| `BS/service/PermApplyService.java:277`(`applyChanges`) · `:291`(`previewChanges`) · `:309`(`run`) | 초안 없는 적용 · 영향. `applyChanges` 는 `run(…, simReason = null, …)` → **simReason 인자 없음**. 비슷함 WARN 이면 `PERM_SIM_REASON` 으로 막힘 |
| `PermApplyService.java:475`(`simMemo`) | 메모 앞 `[유사] R≈S 92.0% · 사유: …` |
| `M/csa/commTeamStdMng/service/CommTeamStdMngService.java:463 · 476` | `previewChanges` · `applyChanges` 직접 부르는 본보기 |
| `BS/service/PermImpactService.java:96-103 · 204-206` | 작업대 `impact` 출력 칸(summary · impacts · similar · retire …) |
| `M/security/perm/PermChange.java:17-43` · `BS/service/PermChangeValidator.java:174-188 · 468-513` | ROLE UPD attrs(useTp · retireTp · intoRoleIds), FE 칸 `USE_TP` · `RETIRE_TP` · `INTO_ROLE_IDS` → attrs |
| `BS/service/PermDraftFingerprint.java:85`(`hashRows`) | SHA-256 16진(A7) |
| `M/csa/commRoleMng/query/CommRoleMngQuery.java:72`(`folderObjects`) | 폴더(아래 포함) 화면 → 중복 지도 `folderId` |

### 1.3 다시 쓰는 FE (작업대 순수 함수 · 타입)

| 파일 | 내보냄(C 가 import 만, 고치지 않음) |
|---|---|
| `FE/commPermBench/clean.ts` | `mergeView:60` · `mergeReady:28` · `mergeCounts:33` · `mergeDraft:98` · `splitPartInputs:133` · `splitView:180` · `splitBlockText:153` · `screenPartsParam:195` · `splitDraft:202` · `reuseSplitPart:227` · `checkSplitParts:300` · `splitPartsOk:325` · `pickKeep:280` · `retireText:268` |
| `FE/commPermBench/report.ts` | `buildCompareLines:106` · `buildCompareView:130` · `COMPARE_STATUS_TEXT:95` · `itemText:98` · `pctText:86` · `roleLabel:80` · `REPORT_CSS:154` |
| `FE/commPermBench/draft.ts` | `EMPTY_DRAFT:32` · `draftRows:48` · `benchErrorText:634` · `needConfirmText:624` |
| `FE/commPermBench/similar.ts` | `SIM_REASON_MIN:18` · `SIM_MEMO_MAX:20` · `simErrorText:172` |
| `FE/commPermBench/api.ts:168` | `createPermBenchApi(fetchImpl)` — URL 을 `/api/mcm/oasis/commPermBench/` → `/api/mcm/oasis/commRoleMng/` 로 바꾸는 `fetchImpl` 을 넘기면 별칭 action 을 같은 파싱으로 부름 |
| `FE/commPermBench/model.ts` | `toRolePermMap` (12-02 p5-role-cmp 요청으로 더함) |
| `FE/commPermBench/types.ts` | `PermChangeRow` · `MergePlanResult:499` · `SplitPlanResult:538` · `SplitTp:475` · `CompareRolesResult:700` · `ImpactResult` · `SimCheckRow` · `RetireRow` · `ImpactRow` |

- 작업대 창(`CompareModal` · `MergeModal` · `SplitModal` · `SimilarReportModal`)은 초안에 담는 창 → 역할 관리는 새 창을 만든다(바로 저장). 순수 함수만 같이 씀.
- `splitDraft` 의 `groupRoles` 는 안 넘겨도 됨: 이미 있는 GRP_ROLE ADD = 쓰기 no-op(PermApplyService 쓰기 규칙).

### 1.4 작업대 D34 · D35 고칠 곳

| 위치 | 지금 | 고침 |
|---|---|---|
| `FE/commPermBench/RoleCol.tsx:69-92` | 비교 · 역할 수정 · 새 역할 = 글자 없는 아이콘 | 글자 「비교」 · 「역할 수정」 · 「새 역할」 |
| `PeopleCol.tsx:59` | 팀 이동 아이콘 | 「팀 이동」 |
| `GroupCol.tsx:76-82` | 기간 소속 · 그룹 수정 아이콘 | 「기간 소속」 · 「그룹 수정」 |
| `page.tsx:716 · 750` | 편집 권한 없으면 `onMerge` · `onSplit` = undefined → 버튼 사라짐 | 흐리게 + 이유(title). 보고서 버튼 쓸 수 있는지는 누를 때 판단 |
| `RoleCol.tsx:153` | `canEdit` 거짓이면 `onAddRole` · `onEditRole` 없음 → 옛 화면 링크 | 같은 원칙(흐리게 + 이유)으로 맞춤 |
| `ObjRolesPanel.tsx:51` | 칩 글 `폴더 ${n}` | `폴더 ${n}곳` |
| `page.tsx:336` | 버튼 「정리 보고서」 | 「정리 대상 보고서」(`SimilarReportModal.tsx:133` 제목과 같게) |
| `styles.ts:88-89` | 폴더 연필 `opacity: 0`, 마우스 올릴 때만 | 늘 보임 |
| 칩 뜻(동일 · 유사 · 폴더 · 팀 …) | `title` 로만 | 칩 범례 줄 |
| `page.tsx:516-533` | 「초안 영향」(`ImpactBlock`) = 오른쪽 미리보기 칸 아래 | 맨 위 「초안」 줄(바꾼 것 n · 경고 n · 「확인하고 적용」) → 누르면 바로 아래 펼침 |
| `rules.md:84` | 「비교」 문구 | 버튼 글자와 맞춤 |
| `nav.ts:77`(`openLegacy`) | 원래 프로그램 열기 | 역할 칩 「역할 관리에서 정리」 바로 가기(A13) |

### 1.5 README 낡은 줄 번호

- README D35 `page.tsx:510`, D37 `page.tsx:1052` = 옛 줄. 지금 작업대 `page.tsx` = 758줄. 바로 가기 = `nav.ts:77`(`openLegacy`) · `nav.ts:95`(`openBench`) · 받는 쪽 `FE/commRoleMng/role-perm.ts:545`. 보고서 버튼 = `page.tsx:336`. README 는 마감 때 조정자가 고침.

### 1.6 등록 · 스키마 부속

- 다음 Flyway 번호 = **V37**(`MIG/` 마지막 `V36__user_role_copy_menu_off.sql`). V37 하나에 표 + BTN_PERM 토큰.
- 새 action = BPMN 분기 → `node scripts/perm/gen-obj-perm.mjs --write`(`scripts/perm/obj-perm.generated.json` · `API/main/java/com/dongkuk/dmes/mcm/init/seed/ObjPermCatalog.java:35`) → 이미 채운 DB 용 토큰 = V37(V32 방식) → 지문 `API/test/resources/init/data-initializer-fingerprint.golden.txt`(`FINGERPRINT_UPDATE=true`).
- `scripts/perm/rest-supplement.json` `commRoleMng`(`:27`): BPMN 분기로 잡히면 손대지 않음. FE 전용 게이트 키를 새로 만들면 여기.
- 칸 순서 `scripts/db-order/column-order.json`(`node scripts/db-order/gen.mjs rules`) → `src/backend/mcm-core/src/test/java/com/dongkuk/dmes/mcm/oracheck/ColumnOrderOraTest.java`. 시험 정리 목록 `PermModelParityOraTest.java:101` · `LoginKeyBuildTimeOraTest.java:82`.
- `commRoleMng` OASIS 시험 파일 없음 → 새 `API/test/java/com/dongkuk/dmes/mcm/csa/commRoleMng/CommRoleMngOasisServiceTest.java`(본보기 `…/csa/commTeamStdMng/CommTeamStdMngOasisServiceTest.java`).

## 2. 항목

### 2.1 항목 표

| id | 레인 | 내용 | 크기 | 선행 |
|---|---|---|---|---|
| S1 | A | **긴급.** `saveCmRoleMap` 비슷함 검사(§3.4): `RoleSimilarity.checkPerms` 새로(SUBSET 포함), `simReason` 칸, BLOCK · WARN 오류, 사유 있으면 이력(A5) + 시험 | M | - |
| S2 | A | `PermApplyService.applyChanges(changes, memo, simReason, confirmLoss)` 더함(옛 3인자 = simReason null 로 넘김, commTeamStdMng 그대로). 변경 목록 미리보기 묶음(영향 + similar + retire, 작업대 `impact` 와 같은 칸) 공용 메서드 + 시험 | S | S1 |
| S3 | A | V37(§3.1): 정리 상태 표 + 엔티티 · 저장소 + BTN_PERM 토큰, 칸 순서, 시험 정리 목록 | M | - |
| S4 | A | 읽기 action 4개 + 별칭 4개(§3.3): `searchRoleCheck` · `searchRoleRank` · `searchRoleMap` · `checkRolePerms`, 별칭 `searchRoleCompare` · `searchMergePlan` · `searchSplitPlan` · `searchRolePerm`. 새 bean · BPMN 분기 · OASIS 시험 | M | S1, S3 |
| S5 | A | 쓰기 action 2개(§3.3 · §3.5): `saveCleanState`, `applyRoleClean`(미리보기 · 적용 · DONE 행) + BPMN 분기 · OASIS 시험 | M | S2, S4 |
| S6 | A | 등록 마감: `gen-obj-perm --write` · `ObjPermCatalog` · `obj-perm.generated.json` · 지문 golden · `check-backfill.sql`(있으면) | S | S5 |
| L1 | B | 조회 조건 「점검」(전체 · 정리할 것만 · 유사 · 동일 · 화면만 추가 · 대부분 포함 · 사용자 없음 · 폴더 여러 곳), 「정리할 것」 띠(할 일 · 이번 분기 끝냄 · 진행 막대 · 기준 글 · 「정리할 것만 보기」), 목록 칸 「가장 비슷한 역할」(이름 + 일치율, 모든 역할, 90% 이상 주황) · 「점검」 칩 · 「정리」(할 일 · 그대로 둠 · 처리함) | M | - |
| L2 | B | 목록 ↔ 「중복 지도」 바꾸기: 아래 삼각형 표, 90% 이상 주황 · 100% 빨강 · 50% 이상 옅은 파랑, 폴더 고르기, 잘림 안내, 칸 누르면 두 역할 → 아래 「비교」 탭 | M | - |
| L3 | B | 오른쪽 「상세 정보」 \| 「점검」 탭: 상태 칩 · 문제 목록 · 권장 · 작업 버튼(§3.2) · 중복도 순위(5줄 + 「더 보기」, 「비교」 버튼). 「그대로 둠」 창(사유 5자 이상) · 「되돌리기」 | M | - |
| L4 | B | 저장 전 확인: 새 역할 행 퍼미션 허용(A4), 퍼미션 바뀔 때마다 `checkRolePerms`(300 ms 늦춤) → 「점검」 탭 저장 전 확인 상자(§3.2 글), 저장 때 SAME 막음 · WARN 사유 창(「비교 보기」 · 「그래도 저장」) → `saveCmRoleMap` `simReason` | M | - |
| L5 | B | C 부품 붙이기: 아래 「이 역할의 퍼미션」 \| 「비교」 탭, 작업 버튼 → 합치기 · 사용 안 함 · 나누기 창, 퍼미션 체크 칸 props, 저장 뒤 다시 조회. 작업대에서 열기 = 「점검」 탭(A13) | S | L1-L4, M1-M5 |
| M1 | C | 「비교」 탭 `RoleComparePanel`: 상대 고르기 · 일치율 칩 · 같음/이쪽만/저쪽만/버튼 다름 수 · 받은 사람 수 · 「모두 \| 다른 것만」 · 화면별 나란히 표 · 합치기 버튼 2개(받은 사람 적은 쪽 없앰이 주 버튼) · 「A 나누기」 · 저장 안 한 역할이면 「저장한 뒤 합칠 수 있습니다.」 | M | - |
| M2 | C | 합치기 창 `RoleMergeModal`: 없앨 역할 · ⇄ 바꾸기 · 남길 역할, 그룹 교체 · 사용 안 함 · 받은 사람 글, 한쪽에만 있던 권한 「넣기 \| 버림」(기본값 없음) + 늘어나는 · 줄어드는 사람, 사유 → `applyRoleClean` MERGE(미리보기 → 저장, 잃는 사람 확인) | M | - |
| M3 | C | 사용 안 함 창 `RoleOffModal`: 받은 사람 · 멈추는 퍼미션 수, 받은 사람 있으면 빨간 경고 + 「먼저 합치기를 권장」, 미리보기 잃는 사람 수, 사유 → `applyRoleClean` OFF | S | - |
| M4 | C | 나누기 창 `RoleSplitModal`: 방법 셋(A11, 못 쓰는 방법 흐리게), 조각 표(① ② …, 이름 고치기, 화면, 중복 확인 = 같음 → 「기존 역할과 같음 → 그 역할 씀」 · 90% 이상 경고 · 「새 역할」), 그룹 교체 글, 받은 사람 권한 「그대로」, 사유 → `applyRoleClean` SPLIT | L | - |
| M5 | C | `RolePermPanel` 화면 체크 칸 + 「고른 화면으로 나누기 (n)」 · 「폴더별로 나누기 (n)」(§3.6 props). 저장 안 한 변경 · 새 역할 · 화면 1개면 숨김 | S | - |
| W1 | D | D35 글자: RoleCol · PeopleCol · GroupCol 아이콘 버튼 글자, `rules.md:84` 「비교」 문구 맞춤 | S | - |
| W2 | D | D35 흐리게 + 이유: 못 쓰는 버튼을 없애지 않음(page.tsx:716 · 750, RoleCol.tsx:153). 보고서 버튼 판단은 누를 때 | S | - |
| W3 | D | D35 이름 · 범례: 칩 범례 줄, 「폴더 N곳」(ObjRolesPanel.tsx:51), 「정리 대상 보고서」(page.tsx:336), 폴더 연필 늘 보임(styles.ts:88-89) | S | - |
| W4 | D | D34 초안 줄: 맨 위 「초안」 줄(바꾼 것 n · 경고 n · 「확인하고 적용」), 누르면 바로 아래 적용 전 확인(경고 · 막음 · 대신 이렇게 · 사유) = 지금 `ImpactBlock`(page.tsx:516-533)을 옮김, 빈 상태 「초안은 따로 만들지 않음 — 버튼을 누르면 모임」, 작업 순서 3단계(고르기 → 바꾸기 → 적용). 「초안」 용어 그대로 | M | - |
| W5 | D | 역할 칩 「역할 관리에서 정리」 바로 가기(`openLegacy("role", "edit", roleId)`), 작업대 합치기 · 나누기 · 정리 대상 보고서 → 바로 가기만(창 안 띄움). `clean.ts` · `report.ts` 내보냄은 지우지 않음 | M | L5 머지 |

### 2.2 소유 · 동결

| 레인 | 파일(이 레인만 고침) |
|---|---|
| A | `M/csa/commRoleMng/**`(서비스 · dto · query · 새 `service/CommRoleMngCleanService.java`), 새 `M/entity/SecRoleClean.java` · `M/repository/SecRoleCleanRepository.java`, `BS/similar/RoleSimilarity.java`, `BS/service/PermApplyService.java` · `PermImpactService.java`(공용 메서드 빼기만), `API/main/resources/services/csa/commRoleMng/commRoleMng.bpmn`, `ObjPermCatalog.java`, `scripts/perm/obj-perm.generated.json` · `rest-supplement.json` · `check-backfill.sql`, 지문 golden, `MIG/V37__role_clean_state.sql`, `column-order.json`, `PermModelParityOraTest.java` · `LoginKeyBuildTimeOraTest.java` 정리 목록, 새 `CommRoleMngOasisServiceTest.java` + mcm-core 시험 |
| B | `FE/commRoleMng/page.tsx`(**B 만**), `api.ts` · `types.ts` · `role-perm.ts` · `RoleAddObjPanel.tsx` · `RoleDetailFields.tsx` + 기존 시험, 새 `check-types.ts` · `check-api.ts` · `check.fixture.ts` · `check.ts`(칩 → 권장 · 버튼 순수 함수) · `RoleCheckPanel.tsx` · `RoleMapView.tsx` · `RoleKeepModal.tsx` · `SimReasonModal.tsx` + 시험 |
| C | `FE/commRoleMng/RolePermPanel.tsx`, 새 `clean-api.ts` · `clean.fixture.ts` · `clean-change.ts`(창 값 → 변경 줄 순수 함수) · `RoleComparePanel.tsx` · `RoleMergeModal.tsx` · `RoleSplitModal.tsx` · `RoleOffModal.tsx` + 시험. page.tsx 붙이기는 B 에 요청(L5) |
| D | `FE/commPermBench/**`. 단 §1.3 표 내보냄 이름 · 인자 · 결과 모양은 W5 머지까지 동결(C 가 씀) |

- 서버 파일(`BS/**` Java 포함)은 D 가 손대지 않음. A 는 `FE/**` 를 손대지 않음.
- 새 공통 UI 부품이 필요하면 `@dk-oasis/shared` 로(CLAUDE.md). 등록 = 그 부품을 만든 레인, 문서 · 색인 같이.
- 계약(§3) 칸 이름 · 오류 코드 = 동결. 바꿀 일 → 조정자에게 `머지 요청:` 전에 알림 → 조정자가 이 파일을 고침. 칸 **더하기**는 A 가 해도 됨(FE 는 모르는 칸 무시).
- 파일이 다른 레인 것인데 고쳐야 하면 → 그 레인에 요청. 직접 고치지 않음.

### 2.3 순서 · 머지

- A: **S1 먼저 머지**(운영 위험) → S2 · S3 → S4 → S5 → S6.
- B · C · D: 처음부터 병렬. B · C 는 fixture(§3.7)로 만든다. S4 · S5 머지 뒤 실제 서버로 확인.
- C(M1-M5) 머지 → B L5 → D W5.
- 커밋 = 항목마다 1개 이상, 레인 브랜치. 머지 = 조정자. push 는 조정자 판단.
- 마감: FE `pnpm --filter @dk-oasis/mcm build` 1회, 역할 관리 화면 확인(ego-browser), README D32-D37 「구현됨」 표시 · 낡은 줄 번호(§1.5) 정리 = 조정자.

## 3. 계약

### 3.1 스키마 (S3, V37)

```sql
create table TB_MCM_SEC_ROLE_CLEAN (
    TARGET_TP varchar2(10 char) not null,           -- 'ROLE' (그룹 정리는 나중, 그때 CK 넓힘)
    TARGET_ID varchar2(30 char) not null,           -- 논리 FK TB_MCM_SEC_ROLE.ROLE_ID
    CLEAN_ST varchar2(10 char) not null,            -- KEEP · DONE (TODO 는 저장 안 함, A6)
    PERM_FP varchar2(64 char) not null,             -- 그때 권한 지문(A7). 지금 지문과 다르면 KEEP → 할 일
    CLEAN_RSN varchar2(1000 char),                  -- KEEP 필수(5자 이상), DONE = applyRoleClean 사유
    APPLY_ID varchar2(22 char),                     -- DONE 일 때 TB_MCM_SEC_PERM_HIS.APPLY_ID
    PROC_USER_ID varchar2(30 char) not null,
    PROC_AT timestamp(6) not null,                  -- KST
    VER number(19,0) default 0,
    C_USR_ID … U_PGM_ID                             -- 감사 칸 8개(V34 와 같음)
    constraint PK_TB_MCM_SEC_ROLE_CLEAN primary key (TARGET_TP, TARGET_ID),
    constraint CK_TB_MCM_SEC_ROLE_CLEAN_TP check (TARGET_TP in ('ROLE')),
    constraint CK_TB_MCM_SEC_ROLE_CLEAN_ST check (CLEAN_ST in ('KEEP','DONE'))
);
create index IX_TB_MCM_SEC_ROLE_CLEAN_01 on TB_MCM_SEC_ROLE_CLEAN (PROC_AT);

-- BTN_PERM 토큰(V32 방식, 이미 채운 DB). 오브젝트 commRoleMng 허용 값에 10개를 없을 때만 붙임(BTN_PERM NULL = 시더 몫)
--   읽기 8개: searchRoleCheck · searchRoleRank · searchRoleMap · checkRolePerms · searchRoleCompare · searchMergePlan · searchSplitPlan · searchRolePerm
--   쓰기 2개: saveCleanState · applyRoleClean
-- 역할 퍼미션(OBJECT_ID = 'commRoleMng', SYSADMIN · ROLE_SYSADMIN 제외):
--   BTN_PERM 에 search 가 있는 줄 → 읽기 8개, save 가 있는 줄 → 쓰기 2개
```

- 주석(`COMMENT ON`) 전부, 칸 순서 규칙 갱신. 처음 행 없음(빈 표 = 모두 계산값).
- 쓰기 규칙(코드가 지킴): KEEP 은 그 역할이 할 일일 때만. DONE 은 `applyRoleClean` 만 씀(사용 안 함 · 합치기 · 나누기로 없앤 역할).

### 3.2 판정 규칙

**목록 칩** (`searchRoleCheck` `CHIPS`, 쉼표, 이 순서). 대상 = 비교 대상 역할(`RoleSimilarity.comparable`, SYSADMIN · 사용 안 함 · 기간 밖 제외).

| 코드 | 글 | 조건 | 할 일에 셈 |
|---|---|---|---|
| SAME | 동일 | 가장 비슷한 역할과 차이 0(samePct 100) | O |
| NEAR | 유사 {n}% | 가장 비슷한 역할 samePct ≥ 90, < 100 | O |
| PLUS | 화면만 추가 | `plusOf` 있음, SAME 아님. 기존 역할 = `PLUS_BASE_ROLE_ID`, 더한 화면 ≤ 3 | O |
| INC | 대부분 포함 | `searchRoleSimilar` contains 의 작은 쪽(포함률 ≥ 90, 같음 아님, 조회 ⊂ 편집 쌍 제외). SAME · NEAR · PLUS 가 없을 때만 | O |
| NOUSE | 사용자 없음 | 사용 중, 받은 사람 0, 생성 30일 이상 | O |
| FOLD | 폴더 {n}곳 | 최하위 메뉴 폴더 ≥ 2 | **X**(참고) |

- 정리 상태 `CLEAN_ST`: SYSADMIN · 비교 대상 아님 → DONE 행 있으면 DONE, 없으면 NONE. 비교 대상 → KEEP 행 + 지문 같음 = KEEP, KEEP 행 + 지문 다름 = TODO(`STALE_YN` Y), 할 일 칩 있음 = TODO, 없음 = NONE.

**권장 · 작업 버튼** (B `check.ts`, 시안 `rec` · `acts` 그대로)

| 조건(위에서 먼저 맞는 것) | 권장 글 | 주 버튼 |
|---|---|---|
| (SAME 또는 NEAR) 이고 받은 사람 0 | 사용 안 함 — 받은 사람이 없고 같은 역할이 있음 | 사용 안 함 |
| PLUS | 나누기 — 「기존 역할 + 작은 역할」로 | 나누기 |
| SAME · NEAR · INC | 비교 후 합치기 | 합치기 |
| NOUSE | 사용 안 함 | 사용 안 함 |

- 버튼(할 일일 때): 「비교」(SIM_ROLE_ID 있음) · 「합치기」(SAME · NEAR · INC · PLUS) · 「사용 안 함」(NOUSE 또는 SAME/NEAR + 받은 사람 0) · 「나누기」(PLUS · FOLD) · 「그대로 둠」(늘).
- 합치기 상대 = PLUS 면 `PLUS_BASE_ROLE_ID`, 아니면 `SIM_ROLE_ID`(INC 면 `INC_ROLE_ID`). 없앨 쪽 = `pickKeep`(받은 사람 적은 쪽).
- 나누기 처음 방법 = PLUS → `PLUS`, 폴더 ≥ 2 → `FOLDER`, 아니면 `SCREEN`.
- KEEP → 「그대로 둠 · 사유: … · 권한이 바뀌면 다시 할 일로 나옵니다.」 + 「되돌리기」. DONE → 「처리함」.

**저장 전 확인 · 저장 검사** (`checkRolePerms` · `saveCmRoleMap` 같은 판정, A1 · A2). 비교 = 이 퍼미션 묶음 대 다른 비교 대상 역할(고치는 역할 자신 제외).

| 순서 | 조건 | VERDICT | REASON_CD | 저장 | 화면 글(시안) |
|---|---|---|---|---|---|
| 1 | 퍼미션 0줄 | OK | EMPTY | 지금 규칙(빈 퍼미션 저장 안 됨) | 「아래 「이 역할의 퍼미션」에서 화면을 넣으면 바로 확인합니다.」 |
| 2 | 차이 0 | BLOCK | SAME | 막음 | 「저장할 수 없음 — 「X」와 권한이 같습니다. 그 역할을 쓰세요.」 |
| 3 | 다른 역할이 이 낱개를 모두 가짐 | WARN | SUBSET | 사유 | 새 역할 「새 역할이 필요 없을 수 있음 — 「X」가 이 권한을 모두 가집니다…」 / 기존 「바꾸면 「X」에 모두 들어감…」 |
| 4 | samePct ≥ 90 | WARN | NEAR | 사유 | 「비슷한 역할 있음 — 「X」와 n% 같습니다. 저장하면 사유를 받습니다.」 |
| 5 | 차이(onlyA + onlyB) ≤ 2 | WARN | DIFF_SMALL | 사유 | 「「X」와 권한 n개만 다릅니다. 저장하면 사유를 받습니다.」 |
| 6 | 기존 역할 + 화면 ≤ 3 | WARN | PLUS | 사유 없음 | 「화면만 추가한 역할 — 「X」 + 화면 n개(…). 「기존 역할 + 더한 화면만 담은 작은 역할」을 권장합니다.」 |
| 7 | 그 밖 | OK | NONE | 그대로 | 「비슷한 역할 없음 — 저장해도 됩니다.」(폴더 ≥ 2 면 폴더별 나누기 참고 글) |

- 사유 = 5자 이상 1,000자 이하(코드 포인트, `SIM_REASON_MIN` 과 같음).
- 같은 순위면 nearest 규칙(samePct → screenPct → roleId).

### 3.3 action 표 — `commRoleMng.bpmn`

- 분기 이름 = action 이름. 새 bean `commRoleMngCleanService`(`CommRoleMngCleanService`), 별칭은 기존 bean. tx = 기존 process 와 같음.
- 응답 규칙(`FE/commRoleMng/api.ts:95` `unwrapPayload`): 결과 Map 의 줄 목록 = `grids.<칸>.rows`. 모든 칸을 줄 목록으로 낸다(한 줄 요약도 `summary[0]`).
- 입력 = `params`(camelCase, 목록은 쉼표 글) · `grids`. 날짜 글 = `YYYY-MM-DD HH:mm:ss`. % = 소수 1자리 숫자.
- 오류 = `BusinessException` 메시지가 `코드: 설명`(기존 commRoleMng 방식). FE 는 앞 코드로 나눈다.

| action | bean.method | 종류 | 토큰 |
|---|---|---|---|
| `searchRoleCheck` | commRoleMngCleanService.searchRoleCheck | 읽기 | search |
| `searchRoleRank` | commRoleMngCleanService.searchRoleRank | 읽기 | search |
| `searchRoleMap` | commRoleMngCleanService.searchRoleMap | 읽기 | search |
| `checkRolePerms` | commRoleMngCleanService.checkRolePerms | 읽기 | search |
| `saveCleanState` | commRoleMngCleanService.saveCleanState | 쓰기 | save |
| `applyRoleClean` | commRoleMngCleanService.applyRoleClean | 쓰기(미리보기 포함) | save |
| `searchRoleCompare` | commPermBenchSimService.searchRoleCompare(dto `CommPermBenchCompareRolesRequest`) | 별칭 | search |
| `searchMergePlan` | commPermBenchCleanService.searchMergePlan(dto `CommPermBenchMergePlanRequest`) | 별칭 | search |
| `searchSplitPlan` | commPermBenchCleanService.searchSplitPlan(dto `CommPermBenchSplitPlanRequest`) | 별칭 | search |
| `searchRolePerm` | commPermBenchService.searchRolePerm(dto `CommPermBenchSearchRolePermRequest`, 출력 `perms`) | 별칭 | search |
| `saveCmRoleMap` | 기존(S1 이 고침) | 쓰기 | 기존 |

- 별칭 입력 · 출력 = `commPermBench.bpmn` 같은 이름 분기와 **같음**(작업대 FE `api.ts` 파싱 그대로). A 는 BPMN 분기만 더한다.

#### searchRoleCheck — 목록 칸 · 띠

- 입력: 없음(역할 전부).
- 출력 `checks[]`(SYSADMIN 제외 모든 역할, ROLE_ID 순):

| 칸 | 형 | 뜻 |
|---|---|---|
| ROLE_ID | string | |
| SIM_ROLE_ID | string \| null | 가장 비슷한 역할(`nearest`, **문턱 없음**). 낱개를 하나도 같이 안 가지면 null |
| SAME_PCT | number \| null | 그 역할과 일치율 |
| SCREEN_PCT | number \| null | 화면 일치율 |
| IN_PCT | number \| null | 이 역할 권한 중 그 역할에도 있는 비율(포함) |
| CHIPS | string | §3.2 코드 쉼표. 없으면 "" |
| PLUS_BASE_ROLE_ID | string \| null | PLUS 기존 역할 |
| PLUS_OBJECT_IDS | string \| null | PLUS 더한 화면 쉼표 |
| INC_ROLE_ID | string \| null | INC 큰 쪽 역할 |
| INC_PCT | number \| null | INC 포함률 |
| FOLDER_CNT | number | 최하위 메뉴 폴더 수 |
| FOLDER_NMS | string | 폴더 경로 쉼표(FOLD 글용, 없으면 "") |
| USER_CNT | number | 받은 사람(4단계 A5 기준, `CommPermQueryRepository` 와 같음) |
| GROUP_CNT | number | 들어 있는 그룹 수 |
| CLEAN_ST | "TODO" \| "KEEP" \| "DONE" \| "NONE" | §3.2 |
| STALE_YN | "Y" \| "N" | KEEP 했는데 권한 바뀜 |
| CLEAN_RSN | string \| null | |
| CLEAN_USER_ID | string \| null | |
| CLEAN_AT | string \| null | |

- 출력 `summary[0]`: `TODO_CNT` number · `QTR` string(`2026-Q4`) · `QTR_DONE_CNT` number · `QTR_PCT` number(0-100 정수, 할 일 + 끝냄 = 0 이면 100) · `WARN_PCT` 90 · `PLUS_SCREEN_MAX` 3 · `NO_USER_MIN_AGE_DAYS` 30(띠 기준 글을 화면이 상수로 갖지 않게).
- 계산 = 그래프 1번 `loadAll` + `Index` 1번. 역할 1,000개 1초 안(D36 실측 기준).

#### searchRoleRank — 한 역할 대 전체

- 입력: `roleId`(필수), `limit`(선택, 기본 20, 1-200).
- 출력 `rank[]`(samePct 큰 순 → screenPct → ROLE_ID): `ROLE_ID` · `SAME_PCT` · `SCREEN_PCT` · `IN_PCT`(이 역할 낱개 중 그 역할에 있는 %) · `OTHER_IN_PCT`(그 역할 낱개 중 이 역할에 있는 %) · `COMMON_CNT`(같음) · `ONLY_A_CNT`(이 역할만) · `ONLY_B_CNT`(그 역할만) · `USER_CNT` · `GROUP_CNT`. 낱개를 하나도 같이 안 가진 역할은 없음.
- 출력 `summary[0]`: `ROLE_ID` · `TOTAL_CNT`(같이 가진 낱개가 있는 역할 수) · `SHOWN_CNT`.
- 오류: `roleId` 빔 = `PERM_BAD_ROW`, 없는 역할 = `PERM_NO_ROLE`. SYSADMIN = 빈 `rank`(오류 아님).
- 서버: `RoleSimilarity.rank(PermGraph g, Index idx, String roleId) → List<Pair>` public 새로(역색인, 전체 쌍 계산 없음).

#### searchRoleMap — 중복 지도

- 입력: `folderId`(선택, `lov` 의 메뉴 폴더 ID. 그 폴더 · 아래 폴더 화면을 하나라도 가진 역할만), `limit`(선택, 기본 40, 2-80, A10).
- 출력 `roles[]`(ORD 순): `ROLE_ID` · `ORD`(0부터) · `MAX_PCT`(가장 비슷한 상대 일치율, 없으면 0). 순서 = ROLE_ID.
- 출력 `cells[]`: `ROLE_A` · `ROLE_B`(ORD_A > ORD_B, 아래 삼각형만) · `SAME_PCT`. **SAME_PCT > 0 인 칸만.** 없는 칸 = 0.
- 출력 `summary[0]`: `TOTAL_CNT`(조건에 맞는 비교 대상 역할 수) · `SHOWN_CNT` · `CUT_YN`(잘렸으면 Y, 고른 기준 = MAX_PCT 큰 순 → ROLE_ID).
- 오류: 없는 폴더 = 빈 결과(오류 아님).

#### checkRolePerms — 만들기 전 · 저장 전 확인 (읽기 전용)

- 입력: `roleId`(선택. 고치는 기존 역할. 새 역할이면 빔), `grids.perms.rows[]` = `OBJECT_ID` · `BTN_PERM` · `POPUP_PERM`(저장 전 퍼미션 **전부**, 빼기 대기 줄 제외. 쉼표 글).
- 출력 `summary[0]`: `VERDICT`("OK" \| "WARN" \| "BLOCK") · `REASON_CD`("EMPTY" \| "SAME" \| "SUBSET" \| "NEAR" \| "DIFF_SMALL" \| "PLUS" \| "NONE") · `NEED_REASON_YN` · `BEST_ROLE_ID` · `BEST_PCT` · `SUBSET_ROLE_ID`(이 권한을 모두 가진 역할 중 낱개가 가장 적은 것) · `DIFF_CNT` · `PLUS_BASE_ROLE_ID` · `PLUS_OBJECT_IDS`(기존 역할에 없는 화면 = 「작은 역할」에 넣을 것) · `FOLDER_CNT`. 없는 값 = null.
- 출력 `rank[]` = `searchRoleRank` 와 같은 칸, 앞 5줄.
- 오류: 줄 200개 초과 · OBJECT_ID 빔 · 같은 OBJECT_ID 두 줄 = `PERM_BAD_ROW`, 없는 오브젝트 = `PERM_NO_OBJ`, SYSADMIN 역할 = `PERM_SYSADMIN`.
- 서버: `RoleSimilarity.checkPerms(PermGraph g, String roleIdOrNull, Map<String, RolePerm> perms) → Check`(A2, §3.2 순서). `checkDraft` 는 그대로.

#### saveCleanState — 그대로 둠 · 되돌리기

- 입력: `roleId`(필수), `state`("KEEP" \| "UNDO"), `reason`(KEEP 필수, 5-1,000자).
- KEEP: 그 역할이 지금 TODO 여야 함. 행 넣기 또는 덮기(PERM_FP = 지금 지문, PROC_USER_ID = 나, PROC_AT = 지금 KST).
- UNDO: KEEP 행 삭제.
- 출력: `checks[0]`(그 역할 한 줄, `searchRoleCheck` 칸 그대로) · `summary[0]`(`searchRoleCheck` 와 같음).
- 오류: `PERM_BAD_ROW`(roleId · state 빔/모름), `PERM_NO_ROLE`, `PERM_SYSADMIN`, `PERM_CLEAN_REASON`(사유 5자 미만 · 1,000자 초과), `PERM_CLEAN_NOT_TODO`(KEEP 인데 할 일 아님), `PERM_CLEAN_BAD_ST`(UNDO 인데 KEEP 행 없음 · DONE).

#### saveCmRoleMap — 비슷함 검사 더함 (S1)

- 입력 더함: `simReason`(선택). 기존 칸 · 기존 오류 그대로.
- 기존 줄 검사 뒤, 쓰기 전: 그 역할의 저장 뒤 퍼미션 = DB 퍼미션 + 이번 MERGE · DEL → `checkPerms`. 퍼미션 줄이 바뀌지 않으면(쓸 것 0) 검사 안 함.
  - BLOCK → `PERM_SIM_SAME: {roleId}={bestRoleId}`. 아무것도 안 씀.
  - WARN + `NEED_REASON_YN` Y + `simReason` 5자 미만 → `PERM_SIM_REASON: {roleId}`.
  - WARN + 사유 있음 → 쓰기 + 이력 머리(`APPLY_MEMO` = `simMemo` 와 같은 `[유사] R≈S 92.0% · 사유: …`, SUBSET 은 `[포함] R⊂S · 사유: …`) + `ROLE_OBJ` 줄(실제로 쓴 것만, 값 형식 = PermApplyService 와 같음). APPLY_ID 규칙 = PermApplyService 와 같음(A 가 공용으로 뺌). 앞말 + 사유 합계 > 1,000자 = `PERM_SIM_REASON: 사유가 깁니다`(B 사유 창 최대 길이 = 1,000 - 앞말 길이).
- 출력 더함: `cnt_merge` · `cnt_delete`(기존) + `SIM_VERDICT` · `SIM_REASON_CD` · `SIM_ROLE_ID` · `SIM_PCT` · `APPLY_ID`(이력 쓴 때만, 없으면 null).
- 기존 시험 중 같은 권한 역할을 만드는 것은 A 가 맞춘다.

### 3.4 applyRoleClean — 합치기 · 나누기 · 사용 안 함 (S5)

- 입력 params: `kind`("MERGE" \| "SPLIT" \| "OFF", 필수) · `targetRoleId`(없앨 · 나눌 · 끌 역할, 필수) · `reason`(필수, 5-1,000자, A12) · `previewYn`("Y" = 저장 없이 미리보기) · `confirmLoss`("Y" = 잃는 사람 확인함).
- 입력 grids: `changes.rows[]` = 작업대 `PermChangeRow` 칸 그대로(`TP` · `OP` · `KEY1` · `KEY2` · `BTN_PERM` · `POPUP_PERM` · `ROLE_NM` · `ROLE_DESC` · `USE_TP` · `RETIRE_TP` · `INTO_ROLE_IDS` …, `saveDraft` 와 같음). C 는 `draftRows(mergeDraft(EMPTY_DRAFT, …))` · `draftRows(splitDraft(EMPTY_DRAFT, …))` 를 그대로 보냄.
- 허용 변경: `ROLE` ADD(SPLIT 새 조각만) · `ROLE` UPD · `ROLE_OBJ` ADD/UPD · `GRP_ROLE` ADD/DEL. 그 밖(USER_GRP · ROLEGROUP · DEPT_GRP · USER_TEAM · ROLE_OBJ DEL) = `PERM_BAD_VALUE: changes`.
- kind 맞춤(어기면 `PERM_BAD_VALUE: kind`):
  - MERGE = `ROLE` UPD 1줄 KEY1 = targetRoleId, `useTp` N · `retireTp` MERGE · `intoRoleIds` 1개.
  - SPLIT = `ROLE` UPD 1줄 KEY1 = targetRoleId, `retireTp` SPLIT · `intoRoleIds` ≥ 2.
  - OFF = 변경 1줄만, `ROLE` UPD KEY1 = targetRoleId, `USE_TP` N, `RETIRE_TP` 없음. 사유 → memo.
- targetRoleId SYSADMIN = `PERM_SYSADMIN`. reason 어김 = `PERM_CLEAN_REASON`.
- `previewYn` Y: S2 공용 미리보기(잠금 없음, 검사 = APPLY 모드). 출력 = 작업대 `impact` 와 같은 칸:
  - `summary[0]` = `GAIN_USER_CNT` · `LOSE_USER_CNT` · `SCREEN_CNT`
  - `impacts[]`(앞 200줄) = `USER_ID` · `USER_NM` · `OBJECT_ID` · `OBJECT_NM` · `GAINED` · `LOST`
  - `similar[]` = `SimCheckRow`(새 조각 · 넣기로 바뀐 역할 비슷함)
  - `retire[]` = `RetireRow`(없앤 역할 검사, `FAIL_CD`)
  - 검사 오류(PERM_BAD_VALUE · NOT_FOUND · PERM_FORBIDDEN …)는 미리보기에서도 던짐.
- `previewYn` N: `PermApplyService.applyChanges(changes, reason, reason, confirmLoss)`(S2). 검사 · SYSADMIN 보호 · DATA_PERM 막음 · 이력 · 이벤트 = 엔진 그대로. 같은 트랜잭션 안에서 `ROLE` UPD `useTp` N 으로 끈 역할마다 `TB_MCM_SEC_ROLE_CLEAN` DONE 행(APPLY_ID, CLEAN_RSN = reason)을 넣거나 덮음.
  - 출력 `result[0]` = `APPLY_ID` · `CHANGE_CNT`(작업대 `apply` 와 같음).
- 엔진 오류 그대로 지나감: `PERM_SIM_SAME: R=S` · `PERM_SPLIT_LOSS: role:R` · `PERM_BAD_VALUE: …` · `PERM_NEED_CONFIRM: {잃는 사람 수}` · `PERM_CONFLICT: …` · `PERM_BUSY` · `PERM_FORBIDDEN` · `PERM_LAST_SYSADMIN` · `NOT_FOUND` · `VALIDATION_ERROR`(메모 앞 `[유사] …` 를 붙인 합계 1,000자 초과, PermApplyService.java:85). FE 는 작업대 `benchErrorText` · `needConfirmText` 로 글을 만든다.
- C 창 사유 칸 최대 길이 = `SIM_MEMO_MAX` - `simPrefixRoom(similar)`(similar.ts:20 · :27, 미리보기 `similar[]` 기준).

### 3.5 FE 파일 · fixture

- B 가 만들어 처음 커밋(B 만 고침):
  - `FE/commRoleMng/check-types.ts` = §3.3 `searchRoleCheck` · `searchRoleRank` · `searchRoleMap` · `checkRolePerms` · `saveCleanState` 입력 · 출력 타입(칸 이름 · 형 = 위 표 그대로).
  - `FE/commRoleMng/check-api.ts` = 그 5개 부르기(`api.ts` 의 `callAction` 방식). `saveCmRoleMap(roleId, rows, simReason?)` 은 기존 `api.ts` 에서 인자 더함.
  - `FE/commRoleMng/check.fixture.ts` = 각 응답 1벌. 칩 6종 · CLEAN_ST 4종 · REASON_CD 7종이 한 번씩 나오게.
- C 가 만들어 처음 커밋(C 만 고침):
  - `FE/commRoleMng/clean-api.ts` = 별칭 4개(작업대 타입 그대로, `createPermBenchApi(fetchImpl)` 에 URL 을 `commRoleMng` 로 바꾸는 fetch 를 넘기거나 같은 파싱을 새로) + `applyRoleClean(p: { kind; targetRoleId; reason; previewYn; confirmLoss; changes: PermChangeRow[] }) → Promise<ImpactResult | { APPLY_ID: string; CHANGE_CNT: number }>`.
  - `FE/commRoleMng/clean.fixture.ts` = `searchMergePlan` · `searchSplitPlan`(FOLDER · SCREEN · PLUS) · `searchRoleCompare` · `applyRoleClean` 미리보기 · 적용 · `PERM_NEED_CONFIRM` 1벌씩.
- B · C 는 서로 fixture 파일을 고치지 않음. 정본 = §3(칸 이름 · 형 · 오류 코드). fixture 는 §3 을 따르고, 다르면 fixture 를 고친다. A 시험은 §3.3 칸 이름을 확인.
- fixture = vitest 와 A 머지 전 화면 확인용. 운영 코드에서 fixture 를 import 하지 않음.

### 3.6 C 부품 props (B 가 L5 에서 붙임)

```ts
// FE/commRoleMng/RoleComparePanel.tsx
export interface RoleComparePanelProps {
  roleA: string;
  roleB: string | null;                               // null = 빈 상태 「비교할 역할을 고르세요」
  roleOptions: { value: string; label: string }[];    // 비교 대상 역할(SYSADMIN · 사용 안 함 제외)
  roleName: (roleId: string) => string;
  userCnt: (roleId: string) => number;
  mergeDisabledReason: string | null;                 // 예 「저장한 뒤 합칠 수 있습니다.」 · 권한 없음
  onRoleBChange: (roleId: string) => void;
  onMerge: (retireRoleId: string, keepRoleId: string) => void;
  onSplit: (roleId: string) => void;
}
// FE/commRoleMng/RoleMergeModal.tsx
export interface RoleMergeModalProps { retireRoleId: string; keepRoleId: string; roleName: (id: string) => string; onDone: (r: { applyId: string }) => void; onClose: () => void }
// FE/commRoleMng/RoleSplitModal.tsx
export interface RoleSplitModalProps {
  roleId: string;
  initialTp: "FOLDER" | "SCREEN" | "PLUS";
  pickedObjectIds: readonly string[];                 // SCREEN: 떼어 낼 화면(「이 역할의 퍼미션」 체크)
  plusBaseRoleId: string | null;                      // PLUS 를 쓸 수 있으면 기존 역할
  roleName: (id: string) => string;
  existingRoleIds: ReadonlySet<string>;               // 새 조각 ID 겹침 검사(checkSplitParts)
  onDone: (r: { applyId: string }) => void;
  onClose: () => void;
}
// FE/commRoleMng/RoleOffModal.tsx
export interface RoleOffModalProps { roleId: string; roleName: (id: string) => string; userCnt: number; permCnt: number; onDone: (r: { applyId: string }) => void; onClose: () => void }
// RolePermPanel 더하는 props(없으면 체크 칸 · 버튼 숨김)
export interface RolePermSplitProps {
  picked: ReadonlySet<string>;
  onPick: (objectId: string, on: boolean) => void;
  folderCnt: number;
  disabledReason: string | null;                      // 저장 안 한 변경 · 권한 없음
  onSplitPicked: () => void;                          // 고른 화면 1개 이상 · 전부 아님
  onSplitFolder: () => void;                          // folderCnt ≥ 2
}
```

- 창 저장 성공 = `onDone` → B 가 `search` · `searchRoleCheck` 다시 부름, 고른 역할 유지(없앤 역할이면 남긴 역할 · 첫 조각으로).
- 창 버튼 게이트 = `canDoButton(rbac, "commRoleMng", "applyRoleClean")`. 「그대로 둠」 = `saveCleanState`. 별칭 읽기 = `search` 토큰 있으면 됨.
- 나누기 SCREEN 의 `screenParts` = 고른 화면 → 1, 나머지 → 0(`screenPartsParam`).

### 3.7 작업대 (D)

- W1-W4 는 언제든. 글자 · 범례 · 이름은 시안 「권한 작업대」 탭과 README D34 · D35 그대로.
- W5(L5 머지 뒤): 역할 칩 · 「정리 대상 보고서」 줄 · 비교 창의 합치기 · 나누기 버튼 → 「역할 관리에서 정리」 = `openLegacy("role", "edit", roleId)`. 작업대 합치기 · 나누기 창은 띄우지 않음. `MergeModal.tsx` · `SplitModal.tsx` 는 import 가 없으면 지워도 됨. `clean.ts` · `report.ts` · `draft.ts` · `similar.ts` 내보냄은 지우지 않음.
- 작업대 정리 대상 보고서 창 자체(표 보기)는 남김(D32 「같은 데이터를 표로 보는 곳」).

### 3.8 시험

- A: mcm-core 단위(`RoleSimilarity.checkPerms` 순서 7가지 · `rank` · 지문 같음/다름 · 분기 경계 KST), OASIS(`CommRoleMngOasisServiceTest`: 새 action 6개 + 별칭 4개 칸 이름, `saveCmRoleMap` SAME 막음 · 사유 없음 막음 · 사유 있음 이력, `applyRoleClean` MERGE · SPLIT · OFF 미리보기 · 적용 · DONE 행 · `PERM_NEED_CONFIRM` · 엉뚱한 변경 종류 거절, `saveCleanState` KEEP → 권한 바꿈 → TODO), ColumnOrder · EntitySchemaValidate · 지문 golden.
- B · C · D: vitest `*.test.ts`(순수 함수 · fixture 기준). 레인 마지막에 `pnpm --filter @dk-oasis/mcm build`.
- 마감(조정자): 실제 서버로 역할 관리 · 작업대 화면 확인 1회.
