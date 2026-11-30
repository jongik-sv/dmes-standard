# 1단계 구현 계약 · 배정 (회차 role-dedup-p1, 2026-11-30)

> 정본. 계약(§3) 변경 = 메인 조정자 승인 필요. 설계 = [README.md](./README.md) 「구현 계획」 1단계. 역할 복사 = 만들지 않음.

## 0. 조정 구조

- 메인 조정자: 16:30 까지 mac `dmes-standard-9a`, 그 뒤 win30 `coord-win30`(하위 조정 겸임)
- 하위 조정자: `coord-win30`·`coord-win144`·`coord-linux`. 자기 PC 레인을 스스로 결정·관리. 다른 PC 와 겹치는 일(공유 파일·계약·머지 순서)만 메인에 요청
- 사용자에게 묻지 않음. 메인 조정자가 최적안으로 결정
- 머지: 메인 조정자가 한 번에 하나 허가. 허가받은 쪽이 `origin/dev` 최신 위로 rebase·squash(커밋 1개) → `git push origin <SHA>:dev`(ff 만, force 금지) → `머지 완료` 보고
- 주제 브랜치 push 허용(넘김·공유용): `topic/<이름>`. force push 금지 — 다시 올릴 땐 새 이름(`-2`)
- PC별 로컬 DB: mac·win30·win144 = Oracle 있음, linux = 없음(순수 Java 단위 시험·FE 만)

## 1. 항목

| id | 내용 | 크기 | 파일 | 선행 | 담당 |
|---|---|---|---|---|---|
| C1 | 비슷함 계산 core(순수 계산, PermGraph 입력) | M | `src/backend/**/mcm/csa/commPermBench/similar/**` + 같은 경로 test | - | mac M1 (넘김 → linux) |
| R7 | action 목록 정리 + `searchObjRoles` BE(item 7) + FE 계약 타입·api·fixture | M | `commPermBench.bpmn`, `ObjPermCatalog.java`, `scripts/perm/obj-perm.generated.json`, `McmMenuSeeder`(seedPermBenchMenu), `CommPermBenchOasisServiceTest`, 새 `PermObjRolesService.java`·`CommPermBenchSearchObjRolesRequest.java`, FE `types.ts`·`api.ts`·`bench.fixture.ts`·`api.test.ts` | - | mac M2 (넘김 → win30) |
| A23 | impact 에 `similar` + apply 점검·사유(item 2·3) | M | `PermImpactService.java`, `PermApplyService.java`, `CommPermBenchApplyRequest.java`, 그 시험 | C1 | mac M3 (넘김 → win30) |
| F4 | 역할 칸 칩(동일/유사 n%/폴더 N곳) + 「비교」 버튼 + item 7 「이 화면을 가진 역할」 표시 | S | `RoleCol.tsx`, 새 `ObjRolesPanel.tsx`, `PermCol.tsx`, 시험 | R7 | mac M4 (넘김 → linux) |
| S456 | `searchRoleSimilar`(보고서·칩) + `compareRoles` BE | M | 새 `PermSimBenchService.java`(bean `commPermBenchSimService`), DTO 2개, BPMN 2블록·카탈로그(R7 머지 뒤 넘겨받음), 시험 | C1, R7 | win144 |
| F23 | 초안 영향 ②④ 표시, 「권장안으로 변경」(GRP_ROLE 만), 적용 창 사유 칸 | M | `DraftParts.tsx`, `DraftModals.tsx`, `useBenchDraft.ts`, 새 `similar.ts`, 시험 | R7(BE 는 A23) | win30 |
| F56 | 정리 보고서 창 ③ + 역할 비교 창 ⑥ + `page.tsx` 연결 | M | 새 `SimilarReportModal.tsx`·`CompareModal.tsx`·`report.ts`, `page.tsx`, 시험 | R7, F4 | linux |

- 머지 순서: R7 → C1 → F4 → A23 → S456 → F23 → F56(마지막에 FE 전체 빌드)
- 계약을 먼저 정했으므로 각자 fixture·뼈대로 병렬 진행. 의존물 머지 뒤 rebase
- 공유 파일 소유: BPMN·카탈로그·generated json·seeder·OasisServiceTest = R7 머지까지 mac M2, 그 뒤 win144. FE `types.ts`·`api.ts`·`bench.fixture.ts` = R7 머지까지 mac M2, 그 뒤 win30. `page.tsx` = linux 만. `CommPermBenchService.java` = 누구도 고치지 않음(새 action 은 새 bean)
- mac 마감: 16:10 까지 머지 못 할 레인 → `topic/<id>` push + 남은 일 한 줄을 커밋 메시지·보고에 → 넘김 대상 PC 가 이어받음

## 2. 결정 (메인 조정자, 2026-11-30)

- **R1 action 권한 검사**: M2 첫 5분에 서버가 action 마다 `TB_MCM_SEC_OBJ.BTN_PERM` 을 검사하는지 확인. 검사하면 ① 새 action 을 기존 버튼 권한(조회 = `search`)에 묶는 길이 있으면 그것 ② 없으면 데이터 전용 flyway 다음 번호(`flyway-migration-add` 스킬) 허용 — 2단계 스키마는 그다음 번호로. 고른 안을 메인에 보고
  - **확정(15:25)**: 서버가 action 마다 검사(EndpointPermissionFilter → UserPermCache, PermKey=module/oasis/objId/action) → ② 데이터 전용 **V30**(mcmapuser): commPermBench OBJ.BTN_PERM 에 3 action + searchBench 가진 역할 퍼미션에 3 조회 action. 소유 = mac p1-actions. **2단계 스키마 = V31 부터**
- **R3 apply 잠금**: 승인. 무거운 계산 = impact(잠금 밖). apply 잠금 안 = 이미 읽은 그래프로 바뀐 역할 × 전체 역할만 메모리에서 다시 확인. 전체 쌍 계산 금지
- **R4 SYSADMIN**: core 는 `SysadminGuard.isSysadminRoleId` 만 사용. 비교 대상에서 제외, item 7 목록에서는 맨 위 별도 줄
- **R5**: 「표준 조회⊂편집 쌍 제외」 = 화면 100% 같고 큰 역할에만 있는 값이 편집용(save·delete·approve 등)뿐이면 포함 목록에서 제외. 30일 기준 생성일 = adapter 가 `C_AT` 따로 읽음. 폴더 = `CommPermQueryRepository.objMenus()` 의 `ObjMenu.folderId`(대표 행, WEB 우선)
- **R2 성능**: 역색인 사용, 전체 쌍 R² 금지. 성능 측정은 회차 끝 몫(레인에서 Perf 시험 금지)
- 기준값(100·90·95·3·2·30일) = 상수, 가정값

## 3. 계약

### Java core — 패키지 `com.dongkuk.dmes.mcm.csa.commPermBench.similar`(Spring·DB 안 씀)

```java
public final class RoleSimilarity {
  public static final double BLOCK_PCT=100.0, WARN_PCT=90.0, CONTAIN_PCT=90.0, PLUS_CONTAIN_PCT=95.0;
  public static final int WARN_DIFF_MAX=2, PLUS_SCREEN_MAX=3;          // 모두 가정값(D8·D16·D29)
  /** 낱개 "OBJ|B|tok" · "OBJ|P|tok" · "OBJ|-|"(값 없이 화면만 등록한 줄도 하나). DATA_PERM 제외. */
  public static Set<String> tokens(Map<String, RolePerm> perms);
  public static Set<String> screens(Map<String, RolePerm> perms);
  /** USE_TP=Y, 유효 기간 안, !SysadminGuard.isSysadminRoleId */
  public static boolean comparable(PermGraph g, String roleId);
  public record Pair(String roleA, String roleB, double samePct, double screenPct,
      double aInBPct, double bInAPct, int common, int onlyA, int onlyB) {}   // pct 소수 1자리 반올림
  public static Pair pair(PermGraph g, String a, String b);
  public static Optional<Pair> nearest(PermGraph g, String roleId);        // 역색인, 전체 쌍 금지
  public static List<Pair> pairsAtLeast(PermGraph g, double minPct);       // samePct 또는 max(contain) >= min
  public record Plus(String roleId, String baseRoleId, double baseInRolePct,
      List<String> addedObjectIds, List<String> altRoleIds) {}             // alt = 줘도 roleId 보다 권한이 늘지 않는 역할
  public static List<Plus> plusOf(PermGraph g, String roleId);
  public static List<Plus> plusAll(PermGraph g);
  public enum Verdict { OK, WARN, BLOCK }
  public record Check(String roleId, Verdict verdict, String reasonCd /*SAME|NEAR|DIFF_SMALL|PLUS|NONE*/,
      Pair best, Plus plus) {}
  /** 검사 대상 = changes 의 ROLE_OBJ KEY1 역할. 비교 = before.applyChanges(changes) 기준. */
  public static List<Check> checkDraft(PermGraph before, List<PermChange> changes);
  public static Map<String,Integer> folderCnt(PermGraph g, Map<String,String> folderOfObject);
  public static Set<String> usersOf(PermGraph g, String roleId);           // 그룹 거쳐 받는 사람
  public record GroupPlus(String groupId, String baseGroupId, String addedRoleId) {}  // D19
  public static List<GroupPlus> groupPlus(PermGraph g);
}
```

- 판정: samePct = 100 → BLOCK(SAME). samePct ≥ 90 → WARN(NEAR). 차이(onlyA+onlyB) ≤ 2 → WARN(DIFF_SMALL). 기존 역할 포함률 ≥ 95 + 추가 화면 ≤ 3 → WARN(PLUS). 그 밖 OK(NONE)

### BE action

- `impact`(기존): 결과에 칸 `similar` 추가. 행 칸 `ROLE_ID, VERDICT(OK|WARN|BLOCK), REASON_CD, SIM_ROLE_ID, SAME_PCT, SCREEN_PCT, CONTAIN_PCT, DIFF_CNT, PLUS_BASE_ROLE_ID, PLUS_OBJECT_IDS(쉼표), ALT_ROLE_IDS(쉼표)`
- `apply`(기존): params `simReason` 추가. BLOCK → `PERM_SIM_SAME: <ROLE>=<SIM_ROLE>`. WARN 인데 사유 5자 미만 → `PERM_SIM_REASON: <ROLE>,…`. APPLY_MEMO 앞에 `[유사] R≈S 92.0% · 사유: …`. 합계 1000자 초과 → VALIDATION
- `searchRoleSimilar` / bean `commPermBenchSimService` / params 없음 / output `result`:
  - `roles{ROLE_ID,SIM_ROLE_ID,SAME_PCT,SAME_YN,FOLDER_CNT}`(칩)
  - `pairs{ROLE_A,ROLE_B,SAME_PCT,SCREEN_PCT,USER_CNT_A,USER_CNT_B,GROUP_CNT_A,GROUP_CNT_B}`
  - `contains{SMALL_ROLE_ID,BIG_ROLE_ID,CONTAIN_PCT,SAME_PCT,OUTSIDE_CNT,SMALL_USER_CNT,BOTH_USER_CNT}`
  - `plus{ROLE_ID,BASE_ROLE_ID,CONTAIN_PCT,ADDED_OBJECT_IDS,ALT_ROLE_IDS,USER_CNT,GROUP_CNT}`
  - `noUser{ROLE_ID,ROLE_NM,GROUP_CNT}`(생성 30일 미만 제외)
  - `multiFolder{ROLE_ID,FOLDER_CNT,FOLDER_PATHS}`
  - `groupPlus{ROLE_GROUP_ID,BASE_GROUP_ID,ADDED_ROLE_ID}`
- `searchRoleCompare`(15:35 변경 — 조회 프리셋 이름 규칙. FE 메서드 이름은 compareRoles) / bean `commPermBenchSimService` / params `roleA`, `roleB`(비면 roleA 와 가장 비슷한 역할) / output `result`:
  - `summary{ROLE_A,ROLE_B,SAME_PCT,SCREEN_PCT,A_IN_B_PCT,B_IN_A_PCT,USER_CNT_A,USER_CNT_B,GROUP_CNT_A,GROUP_CNT_B,BOTH_USER_CNT}`
  - `rows{OBJECT_ID,OBJECT_NM,KIND(B|P|-),VALUE,SIDE(BOTH|A|B)}`
- `searchObjRoles` / bean `commPermBenchObjRolesService` / params `objectId` / output `roles{ROLE_ID,ROLE_NM,ROLE_USE_TP,BTN_PERM,POPUP_PERM,SYSADMIN_YN}`(SYSADMIN 맨 위). `CommObjMngQuery.rolePermsOfObject` 재사용

### FE (`types.ts`, M2 작성)

```ts
export type SimVerdict = "OK" | "WARN" | "BLOCK";
export interface SimCheckRow { ROLE_ID: string; VERDICT: SimVerdict; REASON_CD: "SAME"|"NEAR"|"DIFF_SMALL"|"PLUS"|"NONE";
  SIM_ROLE_ID: string|null; SAME_PCT: number|null; SCREEN_PCT: number|null; CONTAIN_PCT: number|null; DIFF_CNT: number|null;
  PLUS_BASE_ROLE_ID: string|null; PLUS_OBJECT_IDS: string|null; ALT_ROLE_IDS: string|null; }
// ImpactResult 에 similar?: SimCheckRow[] (옛 서버에는 없음)   ApplyParams 에 simReason?: string
export interface RoleSimRow { ROLE_ID: string; SIM_ROLE_ID: string|null; SAME_PCT: number|null; SAME_YN: YN; FOLDER_CNT: number; }
export interface RoleSimilarResult { roles: RoleSimRow[]; pairs: SimPairRow[]; contains: SimContainRow[]; plus: SimPlusRow[];
  noUser: SimNoUserRow[]; multiFolder: SimMultiFolderRow[]; groupPlus: SimGroupPlusRow[]; }   // 행 칸 = 위 BE 와 같음
export interface CompareRolesResult { summary: CompareSummaryRow[]; rows: CompareLineRow[]; }
export interface ObjRoleRow { ROLE_ID: string; ROLE_NM: string|null; ROLE_USE_TP: YN|null; BTN_PERM: string|null; POPUP_PERM: string|null; SYSADMIN_YN: YN; }
// PermBenchApi 에 추가: searchRoleSimilar(): Promise<RoleSimilarResult>;
//   compareRoles(p:{roleA:string; roleB?:string}): Promise<CompareRolesResult>;
//   searchObjRoles(p:{objectId:string}): Promise<{roles: ObjRoleRow[]}>;
```

- M2 가 `types.ts`·`api.ts`·`bench.fixture.ts` 를 머지하기 전 다른 PC = 위 타입을 자기 파일 안 임시 타입으로 두고, R7 머지 뒤 rebase 때 `types.ts` 로 바꿈
- C1 뼈대: M1 이 시작 10분 안에 시그니처(본문 `UnsupportedOperationException`)를 `topic/sim-core` 로 push. A23·S456 은 그 위에서 시작
