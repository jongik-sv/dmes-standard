# AI 도우미 버튼 권한(AI_PERM, D48) 구현 계획

> 실행: 레인 4개 병렬(서브에이전트) → 도움말 → 전체 검토. 레인마다 자기 파일만 고친다.

**Goal:** 사람 버튼 권한과 따로, AI 도우미가 누를 수 있는 버튼을 역할 × 오브젝트 단위로 정한다.

**Spec(결정):** 시안 `docs/perm-bench/role-copy-dedup/perm-mng-screen.html#ai`(artifact LM67ZH7HPdbFCkG5s91sKW), 2026-12-07 사용자 「진행하자」 = ⑤ 표 권장안 전부.
1. 저장 = `TB_MCM_SEC_ROLE_PERM.AI_PERM`(쉼표 목록). NULL = AI 못 누름.
2. 기존 행 처음 값 = BTN_PERM + POPUP_PERM 복사(V45).
3. 버튼(또는 팝업)을 켜면 AI 도 같이 켬. 끄면 AI 도 꺼짐. AI ⊆ 그 줄 BTN ∪ POPUP.
4. 막는 곳 = 화면 공통 부품(AI 누르기). 서버 API 게이트는 안 바꿈(AI 코드는 격리 iframe, 서버 직접 호출 불가).
5. 권한 코드 없는 단추(objId 없음·GridPanel 단추) = 지금처럼 허용.
6. 행 더블클릭 = 대상 밖.
- 고정: SYSADMIN = AI 도 전부. 오브젝트 관리 화면 안 바꿈.
- 사용자 AI 권한 = ∪ 역할 ( 역할 AI_PERM ∩ 그 줄 효과 값 ), 줄 효과 값 = (BTN ∩ 오브젝트 BTN) ∪ (POPUP ∩ 오브젝트 POPUP).

## 공통 계약(T0 끝 — 이 커밋에 있음)

- `V45__role_perm_ai_perm.sql`(mcmapuser): 열 추가 + 복사.
- `SecRolePerm`: `aiPerm` 필드·getter/setter, 6칸 생성자 `(roleId, objectId, btnPerm, popupPerm, aiPerm, dataPerm)`. 5칸 생성자는 `aiPerm = SecRolePerm.defaultAiPerm(btn, popup)`.
- `RolePerm` record: `(roleId, objectId, btnPerm, popupPerm, List<String> aiPerm, dataPerm)`. `aiPerm == null` → btn ∪ popup. 5칸 생성자 유지. **DB NULL 은 `List.of()` 로 넘긴다.**
- `PermChange`: ROLE_OBJ ADD·UPD 의 AI 값 = `attrs.get(PermChange.ATTR_AI_PERM)`("aiPerm"). 키 없음 = 처음 값(btn ∪ popup), "" = 없음. `PermGraph` 적용은 반영함.
- 화면 ↔ 서버 JSON: 퍼미션 줄·초안 줄의 칸 이름 = `AI_PERM`(쉼표 글자, BTN_PERM 과 같은 자리). 초안 ROLE_OBJ 줄에 `AI_PERM` 이 없으면 처음 값.
- `myButtonEndpoints` 행: `{objId, action, endpoint, httpMethod, aiYn: "Y"|"N"}`. break-glass `{*,*}` 행은 `aiYn:"Y"`. 화면은 `aiYn` 이 없으면 "Y" 로 본다(옛 서버 호환).
- 화면 막힘 표시: AI 에게 보내는 버튼 목록에 `(막힘: AI 권한)`. 사람 화면의 버튼 모양은 안 바뀜.

## 레인

### A. 서버 읽기 — 권한 계산·내 버튼·AI 지침
- `security/perm/load/V2PermGraphLoader.java`: AI_PERM 읽기(NULL → `List.of()`).
- `security/perm/PermResolver.java`·`impl/DefaultPermResolver.java`(·`PermEvaluator` 필요하면): `aiActionsOf(...)` — `actionsOf` 와 같은 모양, 위 식. SYSADMIN = 전부.
- `security/service/SecUserService.getMyButtonEndpoints`: 행에 `aiYn`.
- `ai/panel/service/AiPanelPrompt.java`: 규칙 — `(막힘: AI 권한)` 단추는 누르지도 확인 카드를 띄우지도 않고, 사용자에게 「AI 권한이 없어 누르지 않았다, 직접 눌러 달라」고 알린다.
- 시험: resolver(역할 둘 합집합·SYSADMIN·AI ⊄ BTN 값 무시·NULL), myButtonEndpoints aiYn.

### B. 서버 쓰기 — 작업대·권한 관리·역할 관리
- 작업대(`csa/commPermBench/**`): 퍼미션 조회 행에 AI_PERM(`PermBenchPermsRow`·`CommPermBenchQueryRepository`), 초안 JSON `AI_PERM` ↔ `PermChange.attrs aiPerm`(초안 저장·읽기·`DefaultPermChangeLookup`), 검사(`PermChangeValidator`: 그 줄 BTN∪POPUP 밖 AI 값은 저장 때 뺌 — D15 와 같은 방식), 적용(`PermApplyService.writeRoleObj`·`PermApplyRepository`·`PermApplyStore`: AI_PERM 쓰기, 이력 BEFORE/AFTER 값에 AI 포함 — 기존 표기 방식 확장), 정리·유사(`RoleCleanPlan`·`PermCleanBenchService`: 합치기는 AI 도 합집합, 나누기는 그 줄 BTN∪POPUP 안만). 유사도 계산(`RoleSimilarity`)은 AI 무시.
- 권한 관리(`csa/commPermMng/**` + `mcm/api/.../services/csa/commPermMng/commPermMng.bpmn`): 조회 AI_PERM, 저장 AI_PERM(없으면 처음 값, BTN∪POPUP 밖 값 뺌).
- 역할 관리(`csa/commRoleMng/**`): 역할 복사·합치기 경로가 SecRolePerm 을 만드는 곳에서 AI 를 이어받음(합집합).
- 오브젝트 관리(`csa/commObjMng/**`): 오브젝트 허용 값이 줄어 역할 퍼미션을 깎는 곳이 있으면 AI 도 같이 깎음.
- 시더(`mcm/api/.../init/seed/**`): 네이티브 SQL 로 ROLE_PERM 을 넣는 곳이 있으면 AI_PERM = BTN(+POPUP).
- 시험: 초안 왕복·적용 후 행·이력·검사(밖 값 빠짐)·권한 관리 저장.

### C. 화면 공통 — AI 누르기 막기
- `shared/src/portal-shell/use-user-button-rbac.ts`: 행 `aiYn` 저장, `canDoAiButton(state, objId, action)` — objId 없음 → true, SYSADMIN → true, 로딩 중 → false, 그 밖 = 그 (objId, action) 행이 있고 aiYn !== "N".
- `shared/src/layout/PageLayout.tsx`: 버튼마다 `aiDenied` 계산해 screen-ops 등록에 넘김(사람 disabled 는 그대로).
- `shared/src/screen-ops/**`(`useScreenActions`·`session.ts` describeButton·findButton): `aiDenied` 버튼 → 설명에 표시, AI 누르기는 거절(오류 문구 「AI 권한이 없어 누를 수 없습니다. 직접 눌러 주세요.」). 사람 권한 막힘이 먼저.
- `m-mcm/lib/ai-panel/screen-text.ts`: `(막힘: AI 권한)`. `code-runner.ts`: 확인 카드 전에 거절.
- 시험: vitest(canDoAiButton·screenText·findButton).

### D. 화면 — 권한 작업대·권한 관리
- `m-mcm/page-components/csa/commPermBench/**`: 퍼미션 행 타입에 AI_PERM, `PermCol` 「AI 권한 AI_PERM」 ToggleChipGroup(옵션 = 오브젝트 btn+popup, 그 줄에서 꺼진 값은 disabled, diff 표시), `draft.ts setPerm(…, btn, popup, ai, base)` — 버튼·팝업 새로 켠 값은 AI 에 더하고 끈 값은 AI 에서 뺌, 줄 같음 비교에 AI 포함, 줄에 `AI_PERM` 싣기. 초안 목록·영향 표시에 AI 바뀜이 보이게.
- `m-mcm/page-components/csa/commPermMng/**`: 「AI 권한」 열(버튼 권한 열과 같은 칩), 저장 `AI_PERM`.
- 시험: draft.ts vitest(켬·끔 연동, 같음이면 줄 없음).

### E. 마무리(레인 뒤)
- 도움말(help-doc 스킬): 권한 작업대·권한 관리·AI 채팅창.
- 전체: `./gradlew :mcm-core:test`, 화면 typecheck·vitest, 로컬 기동 확인.
