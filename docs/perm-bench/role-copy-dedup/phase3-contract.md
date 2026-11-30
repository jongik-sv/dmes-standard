# 3단계 구현 계약 · 배정 (회차 role-dedup-p3, 2026-11-30)

> 정본. 계약(§3) 변경 = 메인 조정자 승인 필요. 설계 = [README.md](./README.md) 「구현 계획」 3단계. 2단계 = [phase2-contract.md](./phase2-contract.md). 조사 기준 = dev `bf01cf175`. 3단계 착수 기준 = 2단계 항목(M2·S31·V2·W2·I2·F2a·F2b·F2c) 전부 머지된 `origin/dev`. 조사 시점에 머지된 것은 M2(`ffbc3ade7`)·F2a(`9965ef356`) 뿐이다. 남은 항목이 건드리는 파일을 3단계 항목이 쓰면, 그 항목은 2단계 머지를 기다린다.

## 0. 범위

| 결정 | 3단계에서 하는 일 |
|---|---|
| D12·D28 ③ | 합치기: 남길 역할 A·없앨 역할 B → B 를 가진 그룹마다 `GRP_ROLE` DEL B·ADD A, B = `ROLE` UPD `useTp=N`. B 에만 있는 권한은 화면마다 「A 에 더함 / 버림」을 고른다. **기본값 없음** — 다 고르기 전에는 초안을 만들지 않는다. 화면마다 늘어나는·줄어드는 사람 수를 보인다 |
| D20 ⑤ | 나누기: 큰 역할 X → 작은 역할 여럿. 나누는 법 = 폴더별(기본)·화면별·조회/편집별. X 를 가진 그룹마다 `GRP_ROLE` DEL X·ADD 각 부분, X = `ROLE` UPD `useTp=N`. 받는 사람 권한이 그대로일 때만 적용. 부분이 기존 역할과 100% 같으면 새로 만들지 않고 그 역할을 다시 쓴다 |
| D18 | ③ 보고서 「기존 + 조금」 줄의 「나누기 초안」: X = A + 화면 N개 → 그룹에 A + 추가 역할 C(있으면 다시 씀, 없으면 ROLE ADD 종류 A), X 사용 안 함. 잃는 사람 0명 확인 |
| D21 | ⑥ 비교 창에서 합치기·나누기 창으로 바로 간다 |
| D26 | 만료 소속 정리 예약 작업: 종료일이 지난 `TB_MCM_SEC_USER_MAPPING` 줄을 지우고 이력을 남긴다 |
| V32 | 데이터 flyway: 새 조회 action 2개의 허용 값(V30 과 같은 방식). 스키마 변경 없음 |

- 안 함: 셋 이상 역할 합치기, 그룹 합치기(D19 는 보고서만), 승인 단계(D14), 담당자 칸(D6 나), 메뉴 개편 뒤 일괄 나누기·일괄 예외 사유, 종료 알림(화면 강조로 대신 — 2단계 F2b)
- 기준값 = 가정 상수. 이 문서의 새 상수: `GRACE_DAYS = 7`, `SPLIT_MAX_PARTS = 10`

## 1. 조사 결과 — 걸림돌과 코드 위치 (dev `bf01cf175`)

| 걸림돌 | 지금 코드 | 3단계 처리 |
|---|---|---|
| 2단계 미머지 | `PermChangeValidator.java:95-96` 빈 KEY2 거절, `:99` UPD 는 ROLE_OBJ 만 → ROLE UPD 를 아직 받지 못함. `PermApplyService.java:78` 쓰기 = USER_GRP·GRP_ROLE·ROLE_OBJ 만. V31 없음(`mcmapuser` 끝 = `V30__perm_bench_dedup_actions.sql`) | ROLE UPD·ROLE ADD 를 쓰는 3단계 BE 항목(V3·P3)은 V2·W2·S31 머지 뒤 시작. 순수 계산(K3)·FE 모델(F3a)은 계약만으로 먼저 시작 |
| 1단계 보고서 BE | `PermSimBenchService.java:47` `@Service("commPermBenchSimService")`, `:65` 생성자(`ObjectProvider<PermGraphLoader>`·`SecRoleRepository` …), `:96` `searchRoleSimilar()`·`:289` `searchRoleCompare(…)` → Map 반환. BPMN `commPermBench.bpmn:16`(bean 설명)·`:278` 블록 | P3 의 새 bean 은 이 클래스와 같은 모양(그래프 로더 주입·Map 반환·`output="result"`)으로 만든다. 시험도 `PermSimBenchServiceTest` 와 같은 방식 |
| 그래프 메타 | `PermGraph.java:83-94` ROLE ADD → `RoleMeta(id,"Y",null,null)`, ROLE UPD → `useTp` 만 교체. `RoleSimilarity.comparable`(:91) = USE_TP=Y·기간 안·SYSADMIN 아님 | 없앤 역할(B·X)은 적용 후 그래프에서 비교 대상 밖 → 합친 A·나눈 부분이 B·X 와 같다고 막히지 않음. 코드 변경 없음 |
| 권한 낱개 | `RoleSimilarity.tokens`(:55) = `OBJ\|B\|tok`·`OBJ\|P\|tok`·`OBJ\|-\|`(DATA_PERM 제외). `usersOf`(:361) = 그룹 거쳐 받는 사람 | 「받는 사람 권한 그대로」 판정 = 사람마다 적용 전·후 사용 중 역할 tokens 합집합 비교. 사람은 그룹으로만 역할을 받는다(`AbstractPermGraphLoader.java:89·91` USER_MAPPING·ROLEGROUP_MAPPING 만 읽음) |
| DATA_PERM | `PermApplyStore.java:61` `insertRolePerm(roleId, objectId, btnPerm, popupPerm)` — DATA_PERM 을 받지 않음. `:63-64` UPD 는 DATA_PERM 그대로. `PermEvaluator`·`ImpactCalculator` 는 dataPerm 을 쓰지 않음 | 나누기로 새 역할을 만들거나 합치기로 A 에 줄을 더하면 DATA_PERM 이 빠진다. 대상 역할 줄 중 DATA_PERM 이 있으면 3단계는 막는다(§3.5 `PERM_BAD_VALUE: role:R dataPerm`) |
| 조회/편집 구분 | `RoleSimilarity.readEditSplit`(:166-184) — 조회 = `PermTokens.readPreset`(`PermTokens.java:72`) 이 고르는 값 + `READ_EXTRA`(:47 `excel·print·export·download`) | 조회/편집별 나누기의 분류 규칙으로 그대로 쓴다. 분류 함수만 public 으로 뽑는다(K3) |
| 기존 + 조금 | `RoleSimilarity.plusOf`(:197)·`plusAll(g, Index)`(:206), `Plus.altRoleIds` = 줘도 권한이 늘지 않는 추가 역할 | D18 나누기 초안의 재료. alt 첫 번째 = 다시 쓸 추가 역할. 없으면 2단계 `suggestAddonId`(phase2 §3.5) 이름 규칙으로 새로 |
| 폴더 | `CommPermQueryRepository.java:121` `objMenus()` → `ObjMenu(menuId, menuNm, folderId, folderPath, sortKey, menuCnt)`(:151), 대표 행(WEB 우선). `RoleSimilarity.folderCnt(g, folderOfObject)`(:341) | 폴더별 나누기 = 같은 `folderId` 끼리 한 부분. 폴더 없는 화면 = 「폴더 없음」 한 부분. 이름 = `folderPath` 마지막 마디 + 「 담당」 |
| 잃는 사람 확인 | `PermApplyService.java:268` 잃는 사람 ≥1·`confirmLoss≠Y` → `PERM_NEED_CONFIRM`. `PermImpactService.java:109` summary `gainUserCnt·loseUserCnt` | 합치기 「버림」 = 기존 확인 흐름. 나누기 = 잃는 사람이 있으면 확인으로도 못 넘김(`PERM_SPLIT_LOSS`) |
| 초안 넣기(FE) | `useBenchDraft.ts:59` `mutate(fn)`, `draft.ts:129` `roleAddRow`·`:136` `roleGroupAddRow`·`:152` `setLink`·`:302` `setPerm` | 합치기·나누기 초안 = 순수 함수가 DraftMap 을 돌려주고 `page.tsx` 가 `mutate` 로 넣는다. `useBenchDraft.ts` 변경 없음 |
| 보고서·비교 창 | `SimilarReportModal.tsx:18` props = `onCompare` 만, `:93` plus·`:108` multiFolder 줄. `CompareModal.tsx:14` props 에 동작 없음. `page.tsx:376-377` 두 창 연결 | 보고서 줄에 「합치기」·「나누기 초안」, 비교 창에 「합치기」·「나누기」 버튼. props `onMerge`·`onSplit` 추가 |
| 이력 이름표 | `draft.ts:686` `HISTORY_TP_LABEL` 에 ROLE·ROLEGROUP 있음 | 이력 값 `RETIRE=` 표시만 더함 |
| 예약 작업 | `job/agent/ScheduledJob.java:16-30`(`id`·`defaultCron`·`int run(JobContext)`), `job/server/JobServerConfig.java:92-96` `mcmRevokedTokenPurge` = `SimpleScheduledJob` + `ObjectProvider<…Purger>`. `defaultCron` 이 있으면 기동 때 `TB_MCM_JOB_DEF`(`V3__job_scheduler.sql:18`) 에 없을 때만 등록. `NoStraySchedulingTest`(test `job/`) = `@Scheduled` 금지. 작업 실행에 트랜잭션 없음 | 새 `ScheduledJob` bean 1개 + 트랜잭션 가진 `@Component`. job 정의 flyway 불필요 |
| 캐시 | `UserPermCache.java:187` `invalidateAll()`, `:195` `RoleChangedEvent` 수신. `MenuCatalog` 도 같은 이벤트를 받음 | 정리 작업이 지운 줄 ≥1 이면 커밋 뒤 `RoleChangedEvent` 발행. 효과는 이미 로더가 뺐으므로(phase2 §3.4) 캐시 갱신은 정리 차원 |
| 이력 표 | `V20__perm_model.sql:93` `TB_MCM_SEC_PERM_HIS(APPLY_ID 40, APPLY_USER_ID 100, …, APPLY_MEMO 1000)`. `PermApplyService.java:541` `newApplyId` = `PA`+시각+일련 | 정리 작업 이력 = 같은 표, APPLY_ID 머리 `PJ`, APPLY_USER_ID `JOB:mcm.permMembershipPurge` |
| action 등록 | `ObjPermCatalog.java:32` BTN 목록, `McmMenuSeeder.java:345` 조회 action, `scripts/perm/obj-perm.generated.json:99`, `scripts/perm/rest-supplement.json:16`, V30 = 이미 채운 DB 에 토큰 붙이기 | 새 action 2개 = 다섯 곳 + V32 |

## 2. 항목

| id | 내용 | 크기 | 파일(소유) | 선행 | FE 전체 빌드 | 담당 |
|---|---|---|---|---|---|---|
| K3 | 순수 계산: 합치기 계획·나누기 계획(4가지)·없앤 역할 검사·ID/이름 제안 | M | 새 `similar/RoleCleanPlan.java`(조회/편집 분류 `isReadToken` public static 포함, `RoleSimilarity` 는 안 고침) + 같은 경로 test. `standardRoleId` = 그래프에 이름이 없으면 null(이름 기준 표준 역할 후보는 P3 가 DB 이름으로 채움). `suggestAddonId` = 2단계 I2 가 RoleSimilarity 에 추가(`<BASE>_ADD`, `_ADD2`…), K3 는 그 호출을 씀| - (2단계 M2 위) | 해당 없음 | linux |
| P3 | 새 action `searchMergePlan`·`searchSplitPlan`: bean·DTO·BPMN 2블록·카탈로그·generated json·rest-supplement·seeder·V32·OasisServiceTest | M | 새 `service/PermCleanBenchService.java`(bean `commPermBenchCleanService`), 새 `dto/CommPermBenchMergePlanRequest.java`·`CommPermBenchSplitPlanRequest.java`, `commPermBench.bpmn`, `ObjPermCatalog.java`, `McmMenuSeeder.java`, `obj-perm.generated.json`, `rest-supplement.json`, 새 `V32__perm_bench_clean_actions.sql`, `CommPermBenchOasisServiceTest`. K3 의 `IllegalArgumentException("role:R")` → `PERM_BAD_VALUE` 로 옮기고, `standardRoleId` 후보를 DB 이름(폴더명·조회/편집)으로 채움 | K3 | 해당 없음 | win144 |
| V3 | 검사·영향·적용: `RETIRE_TP`·`INTO_ROLE_IDS` 받기, 없앤 역할 검사(impact `retire` 블록, apply `PERM_SPLIT_LOSS`), DATA_PERM 막기, 이력 값 `RETIRE=` | M | `PermChange.java`(javadoc·상수), `PermChangeValidator.java`, `PermImpactService.java`, `PermApplyService.java`(사유 블록 옆 + ROLE 이력 값), 그 test | K3, 2단계 V2·W2·I2 | 해당 없음 | win30 |
| J3 | 만료 소속 정리 예약 작업 | S | 새 `commPermBench/service/PermMembershipPurger.java`, `repository/PermApplyRepository.java`(메서드 2개 추가), 새 `commPermBench/service/PermMembershipPurgeJob.java` + `McmCodeJobsTest` 1건·Oracle 시험 1건 | 2단계 S31(기간 칸) | 해당 없음 | win144 |
| F3a | FE 계약·모델: 타입·api·fixture, 새 `clean.ts`(합치기·나누기 초안 만들기, 부분 다시 쓰기, 수 합계) | M | `types.ts`, `api.ts`, `bench.fixture.ts`, 새 `clean.ts` + test | - (§3.6 계약 기준 바로) | 아니오 | linux |
| F3b | 화면: 합치기 창·나누기 창, 보고서·비교 창 버튼, `page.tsx` 연결 | M | 새 `MergeModal.tsx`·`SplitModal.tsx`, `SimilarReportModal.tsx`, `CompareModal.tsx`, `page.tsx` + test | F3a, 2단계 F2b(`page.tsx`) | 아니오 | linux |
| F3c | 초안 영향 `retire` 표시, `PERM_SPLIT_LOSS` 문구, 나눈 부분 SAME 줄의 「이 역할 다시 쓰기」, 이력 `RETIRE=` 표시 | S | `DraftParts.tsx`, `DraftModals.tsx`, `similar.ts`, `draft.ts`(`historyValText` 만) + test | F3a, V3, 2단계 F2c | **예(마지막 1회)** | win30 |

- 머지 순서: **K3 → F3a → J3 → P3 → V3 → F3b → F3c**(F3c 뒤 FE 전체 빌드 1회, win30)
- K3·F3a 는 BE 를 기다리지 않는다(§3.1·§3.6 계약 + fixture). P3·V3 머지 뒤 실제 응답으로 api.test 1개 확인
- 공유 파일 소유(3단계 동안): `similar/**` = linux(K3) 머지까지, 그 뒤 win30. `security/perm/PermChange.java`·`PermChangeValidator`·`PermImpact*`·`PermApplyService` = win30. `PermApplyRepository`·`PermMembershipPurgeJob` = win144(J3). BPMN·카탈로그·generated json·rest-supplement·seeder·OasisServiceTest·V32 = win144(P3). FE `types.ts`·`api.ts`·`bench.fixture.ts`·`clean.ts`·새 Modal·`SimilarReportModal`·`CompareModal`·`page.tsx` = linux. FE `DraftParts`·`DraftModals`·`similar.ts`·`draft.ts` = win30(F3c). `CommPermBenchService.java` = 누구도 고치지 않음(새 action = 새 bean)
- 마감 못 하면 `topic/<id>` push(force 금지, 다시 올리면 `-2`) + 남은 일 한 줄 → 같은 PC 다음 레인 또는 조정자가 넘김 대상 지정

## 3. 계약

### 3.1 순수 계산 (K3) — `com.dongkuk.dmes.mcm.csa.commPermBench.similar`(Spring·DB 안 씀)

```java
public final class RoleCleanPlan {
  public static final int SPLIT_MAX_PARTS = 10;                 // 가정값. 폴더별이 이보다 많으면 SPLIT_TOO_MANY
  public enum SplitTp { FOLDER, SCREEN, READEDIT, PLUS }

  /** keep = A(남김), retire = B(없앰). 둘 다 comparable 이어야 함. */
  public static MergePlan merge(PermGraph g, String keep, String retire);
  public record MergePlan(String keep, String retire, List<String> groupIds,      // B 를 가진 사용 중 그룹
      List<String> groupsHaveKeep,                                                // 그중 이미 A 도 가진 그룹
      List<OnlyItem> onlyRetire,                                                  // B 에만 있는 것(화면 단위)
      int keepOnlyGainUserCnt,                                                    // A 에만 있는 것 때문에 B 받던 사람 중 새로 얻는 수
      boolean dataPerm) {}                                                        // A·B 줄 중 DATA_PERM 있음
  /** 화면 하나에서 B 에만 있는 낱개. add = 「A 에 더함」 때 새로 얻는 사람(A 받는 사람 중 다른 역할로 이미 가진 사람 제외),
   *  drop = 「버림」 때 잃는 사람(B 받는 사람 중 A·다른 역할로 못 받는 사람). 수는 사람 단위(낱개 하나라도 바뀌면 1). */
  public record OnlyItem(String objectId, List<String> btn, List<String> popup, boolean register,
      int addGainUserCnt, int dropLoseUserCnt) {}

  /** roleId = X. SCREEN 은 screenToPart(objectId → 0|1|2, 2 = 둘 다) 를 받음, 나머지는 null. folderOf = objMenus 대표 행 folderId. */
  public static SplitPlan split(PermGraph g, String roleId, SplitTp tp,
      Map<String, String> folderOf, Map<String, String> folderNm, Map<String, Integer> screenToPart);
  public record SplitPlan(String roleId, SplitTp tp, List<String> groupIds, int userCnt,
      List<Part> parts, List<String> lostTokens, boolean dataPerm, String blockCd) {} // blockCd = null | LOSS | DATA_PERM | SPLIT_TOO_MANY | ONE_PART
  /** reuseRoleId = tokens 가 100% 같은 comparable 역할(SYSADMIN·X 제외), `standardRoleId` 는 그래프에 이름이 없어 K3 는 null, 이름 기준 표준 역할 후보(폴더명·조회/편집, 참고만)는 P3 가 DB 이름으로 채움. */
  public record Part(String suggestId, String suggestNm, String roleKindTp, String folderId,
      Map<String, RolePerm> perms, String reuseRoleId, String standardRoleId) {}

  /** 적용 전·후 그래프로 없앤 역할 검사(V3 가 impact·apply 에서 부름). */
  public static List<Retire> checkRetire(PermGraph before, PermGraph after, List<PermChange> changes);
  public record Retire(String roleId, String retireTp, List<String> intoRoleIds, int groupCnt,
      int gainUserCnt, int loseUserCnt, String failCd) {}                         // failCd = null | GROUP_LEFT | INTO_MISSING | LOSS | DATA_PERM
}
// RoleCleanPlan 안 public static boolean isReadToken(String token) — readEditSplit 의 분류와 같은 규칙(RoleSimilarity 는 안 고침, 같음은 RoleCleanPlanTest 가 확인)
```

- 나누는 법:
  - FOLDER = `folderOf` 로 화면을 묶음. 폴더 1곳뿐 = `ONE_PART`(나눌 것 없음). 이름 = `<폴더명> 담당`, 종류 B
  - SCREEN = `screenToPart` 대로 ①·②. 빠진 화면 = `lostTokens` → `LOSS`
  - READEDIT = 화면 등록(`OBJ|-|`)은 둘 다, 조회 낱개(`isReadToken`)·팝업 = ①, 그 밖 = ②. 이름 = `<X 이름> 조회`·`<X 이름> 편집`
  - PLUS = `plusOf` 첫 줄의 base A(다시 씀) + 추가 역할 C = alt 첫 번째(다시 씀) 또는 새 역할(B−A 낱개, 종류 A, ID = 2단계 `suggestAddonId`)
- ID 제안: FOLDER·SCREEN = `<X>_1`·`_2`…, READEDIT = `<X>_VIEW`·`<X>_EDIT`. 30자 넘음·이미 있음 = `_` 뒤 번호를 늘림, 그래도 넘으면 빈 값(FE 가 입력 받음). D23 금지어는 이름만 검사(ID 끝 숫자는 허용)
- 「권한 그대로」 = X 받는 사람마다 적용 전 tokens 합집합 ⊆ 적용 후 합집합. 나눈 부분은 X 의 부분집합이라 늘지는 않음
- 수 계산은 `RoleSimilarity.Index` 하나로(전체 쌍 금지, 1단계 R2)

### 3.2 새 action (P3) — bean `commPermBenchCleanService`, 둘 다 조회·`output="result"`(Map 반환)

| action | params | 결과 블록 |
|---|---|---|
| `searchMergePlan` | `keepRoleId`, `retireRoleId` | `summary`(1줄: KEEP·RETIRE·GROUP_CNT·GROUP_HAVE_KEEP_CNT·KEEP_ONLY_GAIN_USER_CNT·DATA_PERM_YN) · `groups`(ROLE_GROUP_ID·HAS_KEEP_YN) · `onlyRetire`(OBJECT_ID·OBJECT_NM·FOLDER_PATH·BTN_PERM·POPUP_PERM·REGISTER_YN·ADD_GAIN_USER_CNT·DROP_LOSE_USER_CNT) |
| `searchSplitPlan` | `roleId`, `splitTp`(FOLDER\|SCREEN\|READEDIT\|PLUS), `screenParts`(SCREEN 만, `OBJ:0\|1\|2` 쉼표 목록, 2 = 둘 다) | `summary`(ROLE_ID·SPLIT_TP·GROUP_CNT·USER_CNT·BLOCK_CD·DATA_PERM_YN·LOST_TOKENS) · `parts`(PART_NO·SUGGEST_ID·SUGGEST_NM·ROLE_KIND_TP·FOLDER_ID·FOLDER_PATH·REUSE_ROLE_ID·STANDARD_ROLE_ID) · `partPerms`(PART_NO·OBJECT_ID·OBJECT_NM·BTN_PERM·POPUP_PERM) · `screens`(OBJECT_ID·OBJECT_NM·FOLDER_ID·FOLDER_PATH, SCREEN 창 고르기용) · `groups`(ROLE_GROUP_ID) |

- 그래프 = `PermBenchGraphSource` 의 CUR(DB). 초안은 섞지 않는다(§3.6 「초안 겹침」)
- 오류: 역할 없음·comparable 아님·keep=retire = `PERM_BAD_VALUE: role:R`. SYSADMIN·민감 역할(`rolesWithSysadminOnlyObjects`) = `PERM_FORBIDDEN: role:R`. K3 의 `IllegalArgumentException("role:R")` 는 P3 가 `PERM_BAD_VALUE` 로 옮기고, `parts` 의 `standardRoleId` 는 P3 가 DB 이름으로 채움. 막힘(`BLOCK_CD`)은 오류가 아니라 summary 로 돌려준다
- 등록 다섯 곳: `ObjPermCatalog.java:32` BTN 목록 끝, `McmMenuSeeder.java:345` 조회 action, `obj-perm.generated.json`, `rest-supplement.json:16`, `CommPermBenchOasisServiceTest` 각 action 1건
- V32(`mcmapuser`, 데이터 전용): V30 과 같은 두 UPDATE 묶음 × 2 토큰(`searchMergePlan`·`searchSplitPlan`) — OBJ BTN_PERM 에 붙이기, `searchBench` 가진 직무 퍼미션 줄에 붙이기(SYSADMIN 제외). `flyway-migration-add` 스킬로 채번. **V31 = 2단계 S31 몫이 먼저 머지되어야 V32 가 맞다.** 그 전에 머지 허가가 오면 번호를 다시 확인

### 3.3 `PermChange` attrs 추가 (V3) — ROLE UPD 에서만

| attrs | 값 | 뜻 |
|---|---|---|
| `retireTp` | `MERGE` \| `SPLIT` | 이 ROLE UPD(`useTp=N`)가 합치기·나누기로 역할을 없앤다 |
| `intoRoleIds` | 쉼표 ID 목록 | 대신 들어가는 역할(MERGE = A 1개, SPLIT = 부분 전부 — 새 역할·다시 쓰는 역할 모두) |

- 요청 행 평평한 칸 `RETIRE_TP`·`INTO_ROLE_IDS`(2단계 §3.6 방식). `retireTp` 있으면 `useTp=N` 필수, `intoRoleIds` 1개 이상·자기 자신 없음, 아니면 `PERM_BAD_VALUE: role:R retireTp`
- `retireTp` 없는 ROLE UPD `useTp=N` 도 받는다(역할 칸 「사용 안 함」). 검사는 아래 `GROUP_LEFT` 만 경고
- 이력 ROLE 값(2단계 §3.3 형식)에 `|RETIRE=SPLIT>R_1,R_2` 를 더함(2,000자 규칙 그대로)

### 3.4 없앤 역할 검사 (V3) — impact `retire` 블록, apply 막기

```
retire{ROLE_ID, RETIRE_TP, INTO_ROLE_IDS, GROUP_CNT, GAIN_USER_CNT, LOSE_USER_CNT, FAIL_CD}
```

| FAIL_CD | 조건 | apply |
|---|---|---|
| `GROUP_LEFT` | 적용 후에도 사용 중 그룹이 이 역할을 가짐 | retireTp 있음 = `PERM_BAD_VALUE: role:R group`. 없음 = 경고만 |
| `INTO_MISSING` | 적용 전 이 역할을 가진 그룹 중 `intoRoleIds` 를 다 갖지 않은 그룹이 있음 | `PERM_BAD_VALUE: role:R into` |
| `LOSS` | SPLIT 인데 잃는 사람 ≥1 | `PERM_SPLIT_LOSS: role:R`(`confirmLoss=Y` 로도 못 넘김) |
| `DATA_PERM` | 대상 역할(R·into 의 새 줄) ROLE_OBJ 에 DATA_PERM 있음 | `PERM_BAD_VALUE: role:R dataPerm` |

- MERGE 의 잃는 사람 = 「버림」 결과. 기존 `PERM_NEED_CONFIRM`(`PermApplyService.java:268`) 흐름 그대로
- 계산 = `RoleCleanPlan.checkRetire(before, after, changes)`. impact 는 잠금 밖, apply 잠금 안에서는 이미 읽은 그래프로 대상 역할만 다시 확인(1단계 R3 와 같음)
- 1단계 `similar`·`PERM_SIM_SAME` 은 그대로 돈다. 나눈 새 부분이 기존 역할과 같으면 SAME BLOCK → FE 가 「이 역할 다시 쓰기」로 바꿈(F3c). FOLDER·READEDIT·PLUS 는 계획 단계에서 이미 `reuseRoleId` 로 다시 쓰므로 주로 SCREEN 에서 생김
- 순서: `PERM_SIM_SAME` → `PERM_SPLIT_LOSS`·`PERM_BAD_VALUE`(retire) → `PERM_SIM_REASON` → `PERM_NEED_CONFIRM`

### 3.5 만료 소속 정리 예약 작업 (J3)

```java
// commPermBench/service/PermMembershipPurgeJob.java (@Component implements ScheduledJob — HrEventJob 선례)
//   id "mcm.permMembershipPurge", JobModule.MCM, 이름 "만료 소속 정리", defaultCron "35 0 * * *", defaultTimeout 10분,
//   run(ctx) = purger.purgeExpired(). JobServerConfig 에는 두지 않는다(csa → job 의존이 이미 있어 job → csa 는 패키지 사이클).
// commPermBench/service/PermMembershipPurger.java (@Component)
public static final int GRACE_DAYS = 7;   // 가정값. 종료일 + 7일이 지난 줄만 지움(그동안 화면에 「끝남」, UPD 로 되살리기 가능)
@Transactional public int purgeExpired();  // 지운 줄 수
```

- 대상 = `END_ACTIVE_DATE < 오늘 0시 − GRACE_DAYS` 인 줄(= `!UserGroupPeriod.active(null, end, D)`, D = 오늘 0시 − GRACE_DAYS). 시작일은 보지 않는다. 판정 규칙(자정 = 그날 끝)은 2단계와 같다
- 한 트랜잭션: 대상 줄을 `FOR UPDATE SKIP LOCKED` 로 읽음 → 지움 → 이력(`PermApplyStore.insertHistory`) 머리 1줄(APPLY_ID `PJ`+시각+일련, APPLY_USER_ID `JOB:mcm.permMembershipPurge`, CHANGE_CNT = 지운 수, GAIN·LOSE = 0, APPLY_MEMO `[만료 정리] 종료일+7일 지난 소속`) + 줄마다 `USER_GRP DEL`, 전 값 `Y|START=…|END=…|RSN=…`(빈 날 = `START=`), 후 값 `N`. 0줄이면 이력 없음
- 커밋 뒤 `RoleChangedEvent`(지운 줄 그룹이 가진 역할) 발행. 잠긴 줄(적용 중)은 다음 날
- 효과: 권한은 종료일에 이미 로더가 뺐다(phase2 §3.4). 이 작업은 표 정리와 이력 남기기. 초안 지문(`user:KEY1` 에 소속 기간 포함, phase2 §1)이 바뀌어 그 사람을 다룬 초안은 `PERM_CONFLICT` 한 번
- 시험: `McmCodeJobsTest` 에 id·cron·`run` 1건, Oracle 시험 1건(지움·이력·잠긴 줄 건너뜀)

### 3.6 FE (F3a, `types.ts` · `clean.ts`)

```ts
export type SplitTp = "FOLDER" | "SCREEN" | "READEDIT" | "PLUS";
export type RetireTp = "MERGE" | "SPLIT";
// PermChangeAttrs 에 retireTp?: RetireTp; intoRoleIds?: string  /  PermChangeRow 에 RETIRE_TP?·INTO_ROLE_IDS?: string | null
export interface MergePlanSummaryRow { KEEP_ROLE_ID: string; RETIRE_ROLE_ID: string; GROUP_CNT: number;
  GROUP_HAVE_KEEP_CNT: number; KEEP_ONLY_GAIN_USER_CNT: number; DATA_PERM_YN: YN; }
export interface MergeOnlyRow { OBJECT_ID: string; OBJECT_NM: string | null; FOLDER_PATH: string | null;
  BTN_PERM: string | null; POPUP_PERM: string | null; REGISTER_YN: YN; ADD_GAIN_USER_CNT: number; DROP_LOSE_USER_CNT: number; }
export interface MergePlanResult { summary: MergePlanSummaryRow[]; groups: { ROLE_GROUP_ID: string; HAS_KEEP_YN: YN }[]; onlyRetire: MergeOnlyRow[]; }
export type SplitBlockCd = "LOSS" | "DATA_PERM" | "SPLIT_TOO_MANY" | "ONE_PART";
export interface SplitPlanSummaryRow { ROLE_ID: string; SPLIT_TP: SplitTp; GROUP_CNT: number; USER_CNT: number;
  BLOCK_CD: SplitBlockCd | null; DATA_PERM_YN: YN; LOST_TOKENS: string | null; }
export interface SplitPartRow { PART_NO: number; SUGGEST_ID: string | null; SUGGEST_NM: string; ROLE_KIND_TP: RoleKindTp;
  FOLDER_ID: string | null; FOLDER_PATH: string | null; REUSE_ROLE_ID: string | null; STANDARD_ROLE_ID: string | null; }
export interface SplitPartPermRow { PART_NO: number; OBJECT_ID: string; OBJECT_NM: string | null; BTN_PERM: string | null; POPUP_PERM: string | null; }
export interface SplitPlanResult { summary: SplitPlanSummaryRow[]; parts: SplitPartRow[]; partPerms: SplitPartPermRow[];
  screens: { OBJECT_ID: string; OBJECT_NM: string | null; FOLDER_ID: string | null; FOLDER_PATH: string | null }[];
  groups: { ROLE_GROUP_ID: string }[]; }
export interface RetireRow { ROLE_ID: string; RETIRE_TP: RetireTp | null; INTO_ROLE_IDS: string | null; GROUP_CNT: number;
  GAIN_USER_CNT: number; LOSE_USER_CNT: number; FAIL_CD: "GROUP_LEFT" | "INTO_MISSING" | "LOSS" | "DATA_PERM" | null; }
// ImpactResult 에 retire?: RetireRow[]  /  PermApplyErrorCode·PERM_ERROR_CODES 에 "PERM_SPLIT_LOSS"
// PermBenchApi 에 searchMergePlan(p: { keepRoleId: string; retireRoleId: string }): Promise<MergePlanResult>
//                 searchSplitPlan(p: { roleId: string; splitTp: SplitTp; screenParts?: string }): Promise<SplitPlanResult>

// clean.ts (순수 함수, DraftMap 을 돌려줌)
export type MergeChoice = "ADD" | "DROP";                                    // 기본값 없음
export function mergeReady(plan: MergePlanResult, choice: ReadonlyMap<string, MergeChoice>): boolean; // 화면 전부 골랐나
export function mergeCounts(plan: MergePlanResult, choice: ReadonlyMap<string, MergeChoice>): { gain: number; lose: number }; // 화면별 수의 합(겹침 있어 근사, 정확한 수 = impact)
export function mergeDraft(d: DraftMap, plan: MergePlanResult, choice: ReadonlyMap<string, MergeChoice>, keepPerms: RolePermMap): DraftMap;
export interface SplitPartInput { roleId: string; reuse: boolean; roleNm: string; roleDesc: string; roleKindTp: RoleKindTp; perms: SplitPartPermRow[]; }
export function splitDraft(d: DraftMap, plan: SplitPlanResult, parts: readonly SplitPartInput[]): DraftMap;
export function reuseSplitPart(d: DraftMap, retireRoleId: string, newRoleId: string, existingRoleId: string): DraftMap; // SAME BLOCK 줄에서
export function touchesRoles(d: DraftMap, roleIds: readonly string[]): boolean;     // 초안 겹침 검사
```

- `mergeDraft` = 그룹마다 `GRP_ROLE` DEL B(+ A 없으면 ADD A), ADD 고른 화면 = A 에 `ROLE_OBJ` ADD(A 에 그 화면 없음) 또는 UPD(A 값 ∪ B 값 — `setPerm` 규칙), B = `ROLE` UPD `{useTp:"N", retireTp:"MERGE", intoRoleIds:A}`. DROP 화면 = 줄 없음
- `splitDraft` = 새 부분마다 `roleAddRow` + `ROLE_OBJ` ADD(부분 값), 다시 쓰는 부분 = 줄 없음, 그룹마다 `GRP_ROLE` DEL X·ADD 각 부분(이미 가지면 건너뜀), X = `ROLE` UPD `{useTp:"N", retireTp:"SPLIT", intoRoleIds}`. 새 역할 목적 기본값 = `<X 이름> 에서 나눔 — <폴더명|조회|편집>`(10자 이상, 고칠 수 있음)
- 초안 겹침: 열 때 `touchesRoles(d, [A,B])`·`[X]` 참 → 「이 역할을 고친 초안이 있습니다. 적용하거나 버린 뒤 합치기/나누기를 합니다」, 창은 안 엶. 계획은 CUR 기준이라 섞으면 수가 틀린다
- 합치기 창(F3b): 위 = A·B 이름, 그룹 N개, 「A 에만 있는 것 때문에 새로 얻는 사람 n명」. 표 = B 에만 있는 화면마다 값·「A 에 더함 → +n명」·「버림 → −n명」 라디오(둘 다 안 고름 상태로 시작). 합계 줄 「늘어나는 사람 ≈ n · 줄어드는 사람 ≈ n」. 다 고르기 전 「합치기 초안 만들기」 잠금. `DATA_PERM_YN=Y` = 버튼 잠금 + 이유
- 나누기 창(F3b): 나누는 법 탭(폴더별 기본·화면별·조회/편집별, 보고서 「기존 + 조금」 줄에서 열면 PLUS 고정). 부분마다 ID·이름·목적·「다시 씀: <역할>」 표시·같은 폴더 표준 역할 후보. 화면별 = 화면마다 ①·②·둘 다(바꾸면 `searchSplitPlan` 다시 부름). `BLOCK_CD` 있으면 잃는 값(`LOST_TOKENS`)·이유를 보이고 「나누기 초안 만들기」 잠금. 확인 뒤 「초안 영향」을 보라는 알림
- 여는 곳(F3b): ③ 보고서 pairs·contains 줄 「합치기」(A = 받는 사람 많은 쪽 기본, 바꿀 수 있음), plus 줄 「나누기 초안」(PLUS), multiFolder 줄 「폴더별로 나누기」(FOLDER). ⑥ 비교 창 「합치기」·「나누기」. 역할 칸에는 두지 않음
- F3c: 초안 영향에 `retire` 줄(「X → R_1, R_2 로 나눔 · 그룹 n · 잃는 사람 0」, FAIL_CD 이면 빨강·이유), SAME BLOCK 줄이 초안의 새 역할이면 「이 역할 다시 쓰기」 → `reuseSplitPart`, `PERM_SPLIT_LOSS` 문구, 이력 `RETIRE=` 를 「합침 → A」·「나눔 → R_1, R_2」로

### 3.7 BPMN·action

- 새 action 2개 = 새 bean(`commPermBenchCleanService`), BPMN 2블록(1단계 `searchRoleSimilar` 블록과 같은 모양, `output="result"`, dto 지정). `CommPermBenchService.java` 는 고치지 않음
- `saveDraft`·`impact`·`apply` 는 요청 행 평평한 칸 2개(§3.3)와 결과 블록 `retire` 만 늘어남 → BPMN 변경 없음(phase2 §3.7 와 같은 이유)

## 4. 결정 필요 (기본안으로 진행, 바꾸려면 메인 조정자)

| # | 질문 | 기본안 |
|---|---|---|
| Q1 | 합치기 「A 에 더함 / 버림」 고르는 단위 | 화면 단위(그 화면의 B 에만 있는 낱개 전부 함께). 낱개 단위는 나중 |
| Q2 | DATA_PERM 있는 역할 합치기·나누기 | 막음(`PERM_BAD_VALUE: role:R dataPerm`, 계획 `DATA_PERM_YN`). `insertRolePerm` 에 DATA_PERM 겹 메서드를 더하는 일은 다음. 지금 `L_MAIN` DATA_PERM 0줄 |
| Q3 | 나눈 결과의 「권한 그대로」를 서버가 어떻게 아나 | ROLE UPD attrs `retireTp`·`intoRoleIds` 로 표시(§3.3), impact·apply 가 `checkRetire` 로 확인 |
| Q4 | 나누기 부분 수 | 폴더별 = 폴더 수(최대 `SPLIT_MAX_PARTS=10`, 가정), 화면별·조회/편집별 = 2, PLUS = 2(기존 + 추가) |
| Q5 | 조회/편집별에서 팝업 | ①(조회) 쪽. 화면 등록은 둘 다 |
| Q6 | 초안에 같은 역할 변경이 있을 때 | 합치기·나누기 창을 열지 않음(먼저 적용·버림). 계획은 CUR 기준 |
| Q7 | 만료 줄을 언제 지우나 | 종료일 + `GRACE_DAYS=7`(가정) 지난 줄. 그동안 「끝남」 표시·되살리기 가능 |
| Q8 | 정리 작업 시각·이력 | 매일 00:35, 이력 = 작업대 적용 이력 표(`PJ` 머리, 적용자 `JOB:…`). 0줄이면 이력 없음 |
| Q9 | SYSADMIN 그룹 소속이 끝난 줄 | 다른 줄과 같이 지움(권한은 이미 종료일에 빠짐). 마지막 SYSADMIN 보호는 2단계 기간 검사(V2) 몫 |
| Q10 | `retireTp` 없는 ROLE UPD `useTp=N` 인데 그룹이 아직 가짐 | 경고만(`GROUP_LEFT`). 잃는 사람은 기존 `PERM_NEED_CONFIRM` 으로 확인 |
| Q11 | 새 오류 코드 | `PERM_SPLIT_LOSS` 1개만 새로. 나머지는 `PERM_BAD_VALUE`·`PERM_FORBIDDEN` 재사용 |

## 5. PC 배정 · 순서

| PC | DB | 항목 | 소유 파일 요약 |
|---|---|---|---|
| linux | 없음 | K3 → F3a → F3b | `similar/RoleCleanPlan`·`RoleSimilarity`(K3 머지까지), FE `types.ts`·`api.ts`·`bench.fixture.ts`·`clean.ts`·`MergeModal`·`SplitModal`·`SimilarReportModal`·`CompareModal`·`page.tsx` |
| win144 | Oracle | J3 → P3 | `PermCleanBenchService`·DTO 2개, BPMN·카탈로그·generated json·rest-supplement·seeder·OasisServiceTest, V32, `PermMembershipPurger`·`PermApplyRepository`·`PermMembershipPurgeJob` |
| win30 | Oracle | V3 → F3c, 마지막 FE 전체 빌드 | `PermChange`, `PermChangeValidator`, `PermImpactService`, `PermApplyService`, `similar/**`(K3 머지 뒤), FE `DraftParts`·`DraftModals`·`similar.ts`·`draft.ts` |

- mac 은 배정하지 않음
- 시간 순: linux K3·F3a 와 win144 J3 동시(J3 는 S31 머지 뒤) → K3 머지 → P3·V3(V3 는 2단계 W2·I2 머지 뒤) → F3a·F3b 머지 → F3c → FE 전체 빌드
- 시험: 바뀐 동작당 1~2개. Oracle 시험(V32 적용·action·정리 작업) = win144, 적용 검사 = win30. 순수 Java(K3)·FE = linux. Perf 시험 금지
- 겹침 위험: `PermApplyService`·`PermImpactService`(V3) ↔ 2단계 W2·I2 블록 — 2단계 머지 뒤 rebase, 블록 단위로만 추가. `page.tsx`(F3b) ↔ 2단계 F2b. BPMN(P3) ↔ 1단계 S456 블록 — 블록 단위로만 추가
- 각 항목 끝: 구현 → 리뷰 1회(opus/high) → 수정 → squash 1커밋 → `머지 요청`
