# 2단계 구현 계약 · 배정 (회차 role-dedup-p2, 2026-11-30)

> 정본. 계약(§3) 변경 = 메인 조정자 승인 필요. 설계 = [README.md](./README.md) 「구현 계획」 2단계. 1단계 = [phase1-contract.md](./phase1-contract.md)(기준 dev `10a7f25de` 이후 1단계 머지분). **역할 복사 = 만들지 않음.** 2단계 착수 기준 = 1단계 항목(R7·C1·F4·A23·S456·F23·F56) 전부 머지된 `origin/dev`. 아직 안 된 항목이 있으면 그 파일을 건드리는 2단계 항목만 기다린다.

## 0. 범위

> **2026-12-01 D43**: D17(역할 종류)·D24(예외 사유·폴더 2곳 경고)·D30 을 없앴다. 화면은 종류·예외 사유를 보내지 않고, 서버 `PermRoleWarnings` 는 NAME_WORD 만 낸다(FOLDER_MULTI 없음), 적용 사유 예외는 같은 권한 그룹만. DB 칸은 그대로. 근거 = [perm-admin-guide.md](./perm-admin-guide.md) §2.6 D43.

| 결정 | 2단계에서 하는 일 |
|---|---|
| D1 | 초안 종류 `ROLE`(ADD·UPD) · `ROLEGROUP`(ADD) 추가. `USER_GRP` 에 UPD(기간) 추가. 적용 = 한 트랜잭션 |
| D6 | 새 역할(ROLE ADD) = 목적(`ROLE_DESC`) 필수, 10자 이상 |
| D16 ④ | 「대신 이렇게」에 「더한 화면만 가진 추가 역할을 새로 만들기」 — ROLE ADD(종류 A) + ROLE_OBJ ADD + 그룹에 GRP_ROLE ADD |
| D17 | 역할 종류 칸(기본 B · 추가 A). 역할 칸 칩 |
| D22 | 「역할 추가」 창·④ 경로에서 새 역할 그룹 함께 만들기(기본 = 안 만듦). 권한 같은 기존 그룹 알림 |
| D23 | 이름 금지어 경고(막지 않음): 「복사」·「사본」·「(신)」·「(옛)」·끝 숫자 |
| D24 | 예외 사유 칸. 기본 역할이 최하위 폴더 2곳 이상이면 사유 요청(저장은 막지 않음, 적용 때 사유 없으면 경고 사유 칸으로 받음) |
| D26 ⑦ | 사람-그룹 소속 시작·종료일(`TB_MCM_SEC_USER_MAPPING`). 팀 이동 = 새 그룹 ADD(상시) + 옛 그룹 UPD(종료일) 한 초안 |
| V31 | 스키마: 역할 종류·예외 사유, 소속 기간·사유, 이력 CK 넓히기. 컬럼 순서 재배치 같은 파일 |

- 안 함: 역할 복사, 합치기·나누기, 만료 소속 정리 예약 작업, 승인 단계(D14), 담당자 칸(D6 나)
- **다음(3단계)**: 보고서에서 합치기(D12·D28)·나누기(D18·D20, ⑤ 폴더별 기본) 초안 + 만료 소속 정리 예약 작업.

## 1. 조사 결과 — 걸림돌과 코드 위치 (p2a, dev `10a7f25de`)

| 걸림돌 | 지금 코드 | 2단계 처리 |
|---|---|---|
| 초안 종류 | FE `types.ts:218` `PermChangeTp = "USER_GRP"\|"GRP_ROLE"\|"ROLE_OBJ"`. BE `security/perm/PermChange.java:15` record `(tp,key1,key2,op,btnPerm,popupPerm)` | TP 에 `ROLE`·`ROLEGROUP`. record 에 `attrs` 칸(§3.1). 6칸 생성자는 남긴다(기존 호출 그대로) |
| 이력 CK | `V20__perm_model.sql:136` `CK_TB_MCM_SEC_PERM_HIS_DTL_TP in ('USER_GRP','GRP_ROLE','ROLE_OBJ')`. `TARGET_TP varchar2(10)` | V31 에서 CK drop·재생성(+`ROLE`,`ROLEGROUP`). `ROLEGROUP` = 9자, 칸 길이 그대로 |
| 같은 초안 안 새 역할 참조 | `PermChangeValidator.checkTargetsExist`(:139) — GRP_ROLE ADD 의 role·ROLE_OBJ 의 role·USER_GRP ADD 의 group 을 DB(`lookup.existing`)에서만 찾음 | 같은 요청의 ROLE ADD·ROLEGROUP ADD 키를 「있음」으로 더한다. 반대로 ROLE ADD·ROLEGROUP ADD 키가 DB 에 이미 있으면 `PERM_DUP_ID` |
| 쓰기 순서 | `PermApplyService` javadoc :70 — USER_GRP → GRP_ROLE → ROLE_OBJ → flush. `PermApplyStore`(:42-67) 에 역할·그룹 행 쓰기 없음 | 순서 = ROLEGROUP → ROLE → USER_GRP → GRP_ROLE → ROLE_OBJ → flush. store 에 메서드 4개(§3.3) |
| 잠금·지문 키 | `PermDraftFingerprint` :28-33 — USER_GRP → `user:KEY1`, GRP_ROLE → `group:KEY1`, ROLE_OBJ → `role:KEY1`. 잠금 순서 group → object → role → user | ROLE → `role:KEY1`, ROLEGROUP → `group:KEY1`(새 종류 키 없음). `PermScopeRowSource` 의 role 줄에 역할 행(이름·목적·종류·사용·예외 사유) 1줄, group 줄에 그룹 행 1줄, user 줄에 소속 기간을 더한다 → 「없던 것이 생김」·메타 변경도 충돌로 잡힘. ADD 동시 경쟁 = PK 위반 → `PERM_CONFLICT` |
| SYSADMIN | `checkSysadmin`(:187) — GRP_ROLE·ROLE_OBJ 만 봄. `SysadminGuard.isSysadminRoleId`(:291) 대소문자 무시 | ROLE ADD 의 ID 가 `isSysadminRoleId` → `PERM_FORBIDDEN`. ROLE UPD 대상이 SYSADMIN·민감 역할(`rolesWithSysadminOnlyObjects`) → `PERM_FORBIDDEN`(USE_TP 변경 포함). ROLEGROUP ADD 는 SYSADMIN 무관(역할을 담는 GRP_ROLE 은 기존 검사) |
| 미리보기 그래프 메타 | `PermGraph.applyChanges`(:41-57) — 링크·퍼미션만 바꿈, `roles`·`groups` 메타는 그대로. `PermEvaluator.roleActive`(:70) 메타 없으면 true. `PermExplainService.roleMenuTree`(:96-98) `known = g.roles().containsKey(roleId)` → 새 역할은 `NO_ROLE`. `CommPermBenchService.requireRole`(:485, `searchRolePerm`) 도 `g.roles()` 에 없으면 `PERM_BAD_VALUE` | `applyChanges` 가 ROLE ADD → `RoleMeta(id,"Y",null,null)` 추가(→ `source=DRAFT` 그래프에서 `requireRole`·`known` 통과, `CommPermBenchService` 변경 없음. 새 역할 조회는 FE 가 늘 `source=DRAFT`), ROLE UPD → useTp 교체, ROLEGROUP ADD → `GroupMeta` 추가, USER_GRP UPD → 소속 기간 반영(§3.2) |
| role 지문 키 | `role:R` = 그 역할 `TB_MCM_SEC_ROLE_PERM` 줄들. 역할 행 자체는 지문 밖 | 위 「잠금·지문 키」 대로 역할 행 1줄을 지문 줄에 더함. 옛 초안(BASE_FP_JSON)은 적용 때 지문이 달라 `PERM_CONFLICT` 한 번 → 다시 저장하면 됨(배포 공지) |
| USER_MAPPING 칸(D26) | V1 `TB_MCM_SEC_USER_MAPPING(ROLE_GROUP_ID, USER_ID, VER, 감사 8)` — 기간 없음. `SecUserMapping` 엔티티 키 2칸. 로더 `AbstractPermGraphLoader` :65·78·82·89 `SELECT USER_ID, ROLE_GROUP_ID` | V31 칸 3개(§3.4). 로더가 기간 칸을 같이 읽고 기간 밖 소속을 `userGroups` 에서 뺀다(판정 = `PermEvaluator.active` 와 같은 규칙, 자정 = 그날 끝) |
| 권한 캐시 | `security/endpoint/UserPermCache` TTL 10분(:66), 적용 커밋 뒤 `RoleChangedEvent` → 전체 무효화(D30). `PermBenchMenuCache` TTL 5분(메뉴 트리, 소속 무관) | 적용으로 바뀐 소속 = 바로 반영. **종료일 도달(적용 없음) = 이벤트 없음 → 최대 10분 늦게 반영**(가정 허용, 안내서에 적음). 다른 캐시(BFF 메뉴) 는 R-F 에서 확인만 |
| 역할 추가 진입 | `RoleCol.tsx:36` `LegacyIconButton mode="new"`(역할 관리 프로그램 열기) | 작업대 안 「역할 추가」 창으로 바꿈(옛 버튼은 「역할 관리에서 열기」로 남김) |
| 1단계 위 | `similar/RoleSimilarity.checkDraft`(검사 대상 = ROLE_OBJ KEY1), `PermImpactService` `similar`, `PermApplyService` `simReason` | 새 역할(ROLE ADD)도 ROLE_OBJ 가 있으면 자동으로 검사 대상. 새 그룹 = `groupSame` 검사 추가(§3.5) |

## 2. 항목

| id | 내용 | 크기 | 파일(소유) | 선행 | heavy | PC |
|---|---|---|---|---|---|---|
| M2 | `PermChange.attrs`·새 TP·상수, `PermGraph.applyChanges` 메타·기간 반영, `PermExplainService` `known` 확인 | M | `security/perm/PermChange.java`, `PermGraph.java`, `UserGroupPeriod.java`(새), `PermExplainService.java`, `commPermBench/service/PermDraftService.java`(시험만) + 같은 경로 test | - | 아니오(단일 시험 클래스) | win30 |
| S31 | V31 flyway + 엔티티 칸 + 컬럼 순서 재배치 + 로더 기간 필터 + 작업대 조회 행 칸 | M | `db/migration/oracle/mcmapuser/V31__perm_role_kind_user_period.sql`(새), `entity/SecRole.java`, `entity/SecUserMapping.java`, `security/perm/load/AbstractPermGraphLoader.java`, `commPermBench/repository/CommPermBenchQueryRepository.java`, `dto/PermBenchRolesRow.java`, `dto/PermBenchUserGroupsRow.java`, `scripts/db-order/column-order.json` + test | M2(뼈대) | 예(flyway·Oracle 시험) | win144 |
| V2 | 검사: 새 TP parse·같은 초안 참조·ID 중복·SYSADMIN·목적 10자(D6)·금지어 경고(D23)·폴더 2곳 이상 예외 사유(D24)·기간 3개월(D26) | M | `commPermBench/service/PermChangeValidator.java`, `PermChangeLookup.java`, `DefaultPermChangeLookup.java`, 새 `RoleNameRules.java` + test | M2 | 아니오 | win30 |
| W2 | 적용 쓰기·이력·지문: store 메서드 4개, 쓰기 순서, 이력 값 형식, 지문 줄에 역할·그룹 행·소속 기간 | M | `PermApplyStore.java`, `repository/PermApplyRepository.java`, `PermApplyService.java`, `PermScopeRowSource.java`, `repository/PermScopeRowRepository.java`, `PermDraftFingerprint.java`(javadoc) + test | M2, S31 | 예(Oracle 적용 시험) | win144 |
| I2 | 영향: 새 역할 `similar` 포함 확인, ④ `newAddon` 제안, D22 `groupSame`, D24 `roleWarn`, 새 이름 채우기, apply 사유 검사 블록 | M | `PermImpactService.java`, `PermImpactNames.java`, `PermImpactCalculator.java`, `PermApplyService.java`(W2 머지 뒤, 사유 블록만), `similar/RoleSimilarity.java`(추가 메서드만), `similar/GroupSimilarity.java`(새) + test | M2, V2, W2 | 아니오 | win30 |
| F2a | FE 계약·모델: 타입·draft 모델·api·fixture, 이름 규칙(FE 쪽 같은 규칙), 초안 새 역할·그룹을 목록에 합치기, 이력 이름표 함수 | M | `types.ts`, `draft.ts`, `model.ts`, `api.ts`, `bench.fixture.ts`, 새 `roleRules.ts` + test | - (§3 계약 기준 바로) | 아니오 | linux |
| F2b | 화면: 「역할 추가」 창(D6·D17·D22·D23·D24), 역할 종류 칩, ⑦ 팀 이동 창·소속 기간 표시 | M | 새 `RoleAddModal.tsx`, 새 `TeamMoveModal.tsx`, `RoleCol.tsx`, `PeopleCol.tsx`, `GroupCol.tsx` + test | F2a | 마지막에 FE 전체 빌드 1회 | linux |
| F2c | ④ 「새 추가 역할 만들기」 버튼·창 연결, 초안 영향 `newAddon`·`groupSame`·`roleWarn` 표시, 이력 이름표 연결 | S | `DraftParts.tsx`, `DraftModals.tsx`, `useBenchDraft.ts`, `similar.ts` + test | F2a, F2b(`RoleAddModal` 재사용) | 아니오 | win30 (I2 뒤) |

- 머지 순서: **M2 → S31 → V2 → W2 → I2 → F2a → F2b → F2c**(F2c 뒤 FE 전체 빌드 1회, linux 가 아닌 win30 이 함)
- M2 뼈대: win30 이 시작 15분 안에 `PermChange`(attrs·상수·생성자)·`UserGroupPeriod` 시그니처를 `topic/p2-model` 로 push. S31·V2·W2 는 그 위에서 시작
- F2a 는 BE 를 기다리지 않는다(§3.6 타입 + fixture). BE 머지 뒤 실제 응답으로 api.test 1개 확인
- 공유 파일 소유(2단계 동안): `security/perm/**` = win30(M2) — 단 `load/AbstractPermGraphLoader.java` = win144(S31). `commPermBench/service/PermApply*`·`PermScope*`·`PermDraftFingerprint` = win144(단 `PermApplyService` 는 W2 머지 뒤 win30 으로 넘김 — I2 사유 블록). `PermChangeValidator`·`PermDraftService`·`PermImpact*`·`similar/**` = win30. FE `types.ts`·`draft.ts`·`model.ts`·`api.ts`·`bench.fixture.ts`·`RoleCol`·`PeopleCol`·`GroupCol`·새 Modal = linux. FE `DraftParts`·`DraftModals`·`useBenchDraft`·`similar.ts` = win30. `page.tsx` = linux(창 연결이 필요하면). `CommPermBenchService.java`·BPMN·카탈로그 = 누구도 고치지 않음(§3.7)
- 마감 못 하면 `topic/<id>` push(force 금지, 다시 올리면 `-2`) + 남은 일 한 줄 → 같은 PC 다음 레인 또는 조정자가 넘김 대상 지정

## 3. 계약

### 3.1 `PermChange` (M2)

```java
public record PermChange(String tp, String key1, String key2, String op,
                         String btnPerm, String popupPerm, Map<String, String> attrs) {
  public static final String ROLE = "ROLE", ROLEGROUP = "ROLEGROUP";      // 기존 USER_GRP·GRP_ROLE·ROLE_OBJ·ADD·DEL·UPD 그대로
  /** 기존 6칸 호출 그대로 — attrs = Map.of() */
  public PermChange(String tp, String key1, String key2, String op, String btnPerm, String popupPerm) { … }
  // compact: attrs null → Map.of(), 불변 복사. key2 null → "" (ROLE·ROLEGROUP 은 KEY2 = "")
  public String attr(String k);                                           // 없으면 null
}
```

| TP | OP | KEY1 / KEY2 | attrs(키 camelCase) | 필수 |
|---|---|---|---|---|
| ROLE | ADD | ROLE_ID / "" | `roleNm`, `roleDesc`, `roleKindTp`(B\|A, 기본 B), `exceptRsn` | roleNm, roleDesc(10자 이상) |
| ROLE | UPD | ROLE_ID / "" | `roleNm`, `roleDesc`, `roleKindTp`, `exceptRsn`, `useTp` 중 보낸 것만 바꿈 | 하나 이상 |
| ROLEGROUP | ADD | ROLE_GROUP_ID / "" | `roleGroupNm`, `roleGroupDesc` | roleGroupNm |
| ROLEGROUP | UPD | ROLE_GROUP_ID / "" | `roleGroupNm`, `roleGroupDesc`, `useTp` 중 보낸 것만 바꿈(2026-12-01 추가, 작업대 「역할 그룹 편집」 창). 이름·설명 빈 글 거절(이름 100·설명 300자), 서버 값과 같으면 no-op | 하나 이상 |
| USER_GRP | ADD | USER_ID / ROLE_GROUP_ID | `startDate`, `endDate`(yyyy-MM-dd), `periodRsn` — 기간 없으면 상시(기존 동작) | endDate 있으면 periodRsn |
| USER_GRP | UPD | USER_ID / ROLE_GROUP_ID | `endDate`(빈 글 = 상시로 되돌림), `periodRsn` | periodRsn |

- 저장 모양(DRAFT_JSON 원소) = 기존 camelCase + `"attrs":{…}`(비면 `{}`). 옛 초안(attrs 없음) 읽기 = `Map.of()`. 직렬화 = `PermDraftService`(:137·:163) Jackson record — 정식 생성자(7칸)가 쓰이는지 M2 가 시험 1개(옛 JSON 읽기·새 JSON 왕복)로 확인. `PermDraftService` 는 M2 소유(코드 변경 없을 것으로 봄)
- 같은 초안 중복 키 = (tp,key1,key2). ROLE ADD 와 ROLE UPD 같은 키 동시 = `PERM_BAD_VALUE`
- 기간 상수 `PermChange.MAX_PERIOD_MONTHS = 3`(가정값, D26). endDate ≤ 오늘 + 3개월, endDate ≥ 오늘

### 3.2 그래프 (M2)

```java
// security/perm/UserGroupPeriod.java (새)
public record UserGroupPeriod(String userId, String roleGroupId, LocalDateTime start, LocalDateTime end, String rsn) {
  public static boolean active(LocalDateTime start, LocalDateTime end, LocalDateTime now); // PermEvaluator.active 와 같은 규칙(자정 = 그날 끝)
}
```

- `PermGraph` record 칸은 바꾸지 않는다(호출처 보호). `applyChanges`:
  - ROLE ADD → `roles` 에 `RoleMeta(id, "Y", null, null)`. ROLE UPD `useTp` → 그 RoleMeta 교체. 이름·목적·종류는 그래프 밖
  - ROLEGROUP ADD → `groups` 에 `GroupMeta(id, "Y", null, null)`
  - USER_GRP ADD·UPD = `UserGroupPeriod.active(start, end, now)` 참 → 링크 추가·유지, 거짓 → 링크 제거. 미래 시작 = 지금은 없음. 끝난 소속(로더가 이미 뺌)을 UPD `endDate=""`·새 종료일로 되살리면 링크 다시 추가
  - UPD 의 start 는 DB 값을 모르므로 그래프 계산에서 null(=이미 시작)로 본다(UPD 는 종료일만 바꿈)
- `PermEvaluator`·`PermExplainService` 는 메타가 생기므로 새 역할 미리보기 = 정상 계산. `PermExplainService` 는 시험만 추가(코드 변경 없으면 그대로)

### 3.3 적용 쓰기 (W2)

```java
// PermApplyStore 추가
void insertRole(String roleId, String roleNm, String roleDesc, String roleKindTp, String exceptRsn);   // USE_TP='Y', START_ACTIVE_DATE=now, PARENT_ROLE_ID=null
boolean updateRole(String roleId, Map<String, String> attrs);       // 보낸 칸만. 행 없음 = false → NOT_FOUND
void insertRoleGroup(String roleGroupId, String roleGroupNm, String roleGroupDesc);                  // USE_TP='Y', START_ACTIVE_DATE=now
boolean updateUserGroupPeriod(String userId, String roleGroupId, LocalDateTime end, String rsn);    // 링크 없음 = false → NOT_FOUND
// insertUserGroup 은 기간·사유 받는 겹 메서드 추가: insertUserGroup(userId, groupId, start, end, rsn)
```

- 쓰기 순서 ROLEGROUP → ROLE → USER_GRP → GRP_ROLE → ROLE_OBJ → flush. PK 위반 = `PERM_CONFLICT: role:R`
- USER_GRP ADD 인데 행이 이미 있음(지금 `PermApplyService:372` = 조용히 건너뜀): 끝난 소속(정리 전 남은 행)·기간이 다른 행 = **기간·사유를 덮어씀, 이력 OP_TP=UPD**. 기간까지 같으면 지금처럼 no-op. 판정은 걸러진 그래프가 아니라 DB 행(`PermApplyStore` 읽기)으로
- 이력 `TARGET_TP` = `ROLE`·`ROLEGROUP`. 값 형식(전·후):
  - ROLE: `NM=…|DESC=…|KIND=B|USE=Y|EXC=…`(ADD 전 = null). 2,000자 규칙 기존 그대로
  - ROLEGROUP: ADD `NM=…|DESC=…`(전 = null). UPD 전·후 `NM=…|DESC=…|USE=Y`
  - USER_GRP UPD: `END=2027-02-28|RSN=…`(상시 = `END=`). ADD 에 기간 있으면 후 값 `Y|END=…|RSN=…`
- 이벤트 roleIds 에 ROLE ADD·UPD 의 KEY1 포함. USER_GRP UPD 도 기존 USER_GRP 규칙(그룹이 가진 역할)
- 1단계 `simReason`·`[유사]` 메모 규칙 그대로. 새 역할 BLOCK·WARN 도 같은 길

### 3.4 V31 (S31) — `mcmapuser` 다음 번호 = V31(V30 = 1단계 데이터 전용)

```sql
-- 1) 역할 종류·예외 사유
alter table TB_MCM_SEC_ROLE add (ROLE_KIND_TP varchar2(1 char) default 'B' not null, EXCEPT_RSN varchar2(300 char));
alter table TB_MCM_SEC_ROLE add constraint CK_TB_MCM_SEC_ROLE_KIND check (ROLE_KIND_TP in ('B','A'));
-- 2) 소속 기간·사유 (TB_MCM_SEC_ROLE 의 기간 칸과 같은 timestamp(6))
alter table TB_MCM_SEC_USER_MAPPING add (START_ACTIVE_DATE timestamp(6), END_ACTIVE_DATE timestamp(6), PERIOD_RSN varchar2(300 char));
-- 3) 이력 CK
alter table TB_MCM_SEC_PERM_HIS_DTL drop constraint CK_TB_MCM_SEC_PERM_HIS_DTL_TP;
alter table TB_MCM_SEC_PERM_HIS_DTL add constraint CK_TB_MCM_SEC_PERM_HIS_DTL_TP
  check (TARGET_TP in ('USER_GRP','GRP_ROLE','ROLE_OBJ','ROLE','ROLEGROUP'));
-- 4) 주석(COMMENT ON COLUMN) 5칸
-- 5) 컬럼 순서 재배치(TB_MCM_SEC_ROLE, TB_MCM_SEC_USER_MAPPING) — 아래 절차로 생성해 같은 파일 끝에 붙임
```

- 컬럼 순서 절차(`docs/guide/Database/oracle-sql-rules.md:33`, 선례 = `V24__user_lifecycle.sql:42-` 손으로 쓴 재배치): ① 엔티티에 필드를 원하는 자리에 선언 — `SecRole`: `useTp` 다음 `roleKindTp`·`exceptRsn`, `SecUserMapping`: 키 다음 `startActiveDate`·`endActiveDate`·`periodRsn` ② V31 안에서 두 표를 V24 와 같은 방식으로 재배치(비-PK 칸 전부 `invisible` → 규칙 순서로 하나씩 `visible`). `gen.mjs relocate` 는 V16 재배치 파일이 이미 있어 새 파일을 만들지 않으므로 쓰지 않는다 ③ `node scripts/db-order/gen.mjs rules` 로 `scripts/db-order/column-order.json` 갱신 ④ `node scripts/db-order/gen.mjs check --base origin/dev` + `ColumnOrderOraTest` 통과
- `flyway-migration-add` 스킬로 채번·스캐폴딩. 머지된 V 파일은 고치지 않는다
- 기존 행: ROLE_KIND_TP = 'B', 소속 기간 = null(상시). 데이터 이관 없음
- 날짜 칸 타입: 규칙(`oracle-sql-rules.md`)의 날짜 전용 `VARCHAR2(8)` 대신 `timestamp(6)` — 역할·그룹 표의 기존 `START/END_ACTIVE_DATE` 와 같게 하고 `UserGroupPeriod.active`(자정 = 그날 끝)를 그대로 쓰려는 의도적 예외. V31 주석에 적는다
- 로더(`AbstractPermGraphLoader`): USER_MAPPING 4개 SELECT 에 `START_ACTIVE_DATE, END_ACTIVE_DATE` 추가, `UserGroupPeriod.active` 거짓이면 그 줄을 버림
- 작업대 조회 행: `PermBenchRolesRow` + `roleKindTp`, `roleDesc`, `exceptRsn`, `folderCnt`(1단계 `RoleSimilarity.folderCnt` 재사용). `PermBenchUserGroupsRow` + `startActiveDate`, `endActiveDate`, `periodRsn`(기간 밖 줄도 내려서 FE 가 「끝남」 표시). JSON 칸 = SNAKE(`ROLE_KIND_TP` 등)

### 3.5 검사·영향 (V2·I2)

- `parse` 변경(V2): TP 목록 오류 문구에 5종, `KEY2=""` 허용은 ROLE·ROLEGROUP 만(지금 :97-101 은 빈 KEY2 거절), UPD 허용 = ROLE_OBJ·ROLE·USER_GRP·ROLEGROUP(2026-12-01 ROLEGROUP UPD 추가. ROLE DEL·ROLEGROUP DEL = `PERM_BAD_VALUE`). ROLEGROUP UPD `useTp=N` 은 그 그룹 사람이 권한을 잃는 변경으로 영향(PERM_NEED_CONFIRM)에 들어가고, SYSADMIN 역할이 든 그룹의 사용 안 함은 누구도 못 하며(PERM_FORBIDDEN) 그 밖 고침은 SYSADMIN 사용자만 한다. 요청 행 평평한 칸(§3.6) → `attrs` 로 모음
- 검사 시점: `PERM_DUP_ID`·목적·이름·기간 = SAVE·APPLY 둘 다. 같은 초안 참조(`checkTargetsExist`) = 지금처럼 APPLY(SAVE 는 오브젝트만). `checkSysadmin` 의 `rolesWithSysadminOnlyObjects()` 조회 조건(`anyLink`)에 ROLE UPD 도 넣음
- 오류 코드(기존 `PERM_*` 형식, 메시지 `코드: 대상`):
  - `PERM_DUP_ID: role:R` / `group:G` — ADD 키가 DB 에 있음(대소문자 무시 비교, 역할 관리 화면과 같은 규칙)
  - `PERM_BAD_VALUE: role:R roleDesc` — 목적 10자 미만(D6), roleNm 빔, roleKindTp ∉ {B,A}, ID 규칙 위반(30자 이하, 역할 관리 화면 규칙 재사용)
  - `PERM_FORBIDDEN: role:R` — SYSADMIN ID 로 ROLE ADD, SYSADMIN·민감 역할 ROLE UPD
  - `PERM_PERIOD: user:U,group:G` — endDate 형식·범위(오늘 ~ +3개월) 위반, 사유 빔
- 경고(막지 않음, impact 결과 `roleWarn` 블록):
  - `NAME_WORD` — D23 금지어: 이름에 `복사`·`사본`·`(신)`·`(옛)`, 또는 끝이 숫자(`[0-9]+$`). 규칙 = `RoleNameRules.check(roleNm)` = FE `roleRules.ts` 같은 목록
  - `FOLDER_MULTI` — D24/D30: 종류 B 이고 적용 후 최하위 폴더 ≥ 2, `exceptRsn` 빔. 종류 A 이고 화면 ≤ 5 이면 제외. 폴더 = 1단계 R5 규칙(`objMenus()` 대표 행)
  - apply 때 `FOLDER_MULTI` 남아 있으면 1단계 `simReason` 과 같은 사유 칸을 요구(`PERM_SIM_REASON` 재사용 — 사유 5자 이상). 사유는 `exceptRsn` 이 아니라 APPLY_MEMO 에 `[예외] R · 사유: …`
- `impact` 결과 칸 추가(I2):
  - `similar`(1단계) — 새 역할도 대상(코드 변경 없이 되는지 시험으로 확인)
  - `newAddon{ROLE_ID, BASE_ROLE_ID, ADDED_OBJECT_IDS(쉼표), SUGGEST_ROLE_ID, SUGGEST_ROLE_NM, GROUP_IDS(쉼표)}` — PLUS 판정인데 `ALT_ROLE_IDS` 가 빈 역할. 제안 ID = `<BASE>_ADD`(있으면 `_ADD2`…), 이름 = `<첫 화면 폴더명> 추가`
  - `groupSame{ROLE_GROUP_ID, SAME_GROUP_ID}` — 초안이 만든 그룹(ROLEGROUP ADD)의 적용 후 역할 목록의 권한 합이 기존 사용 중 그룹과 같음(D22). `GroupSimilarity.sameGroups(PermGraph after, Set<String> newGroupIds)`
  - `roleWarn{ROLE_ID, WARN_CD(NAME_WORD|FOLDER_MULTI), DETAIL}`
- apply: `groupSame` 있으면 `simReason` 필수(1단계 WARN 과 같은 규칙 · `PERM_SIM_REASON`)
- apply 때 사유 검사(`FOLDER_MULTI`·`groupSame`)는 **I2 가 `PermApplyService` 의 1단계 `simReason` 블록 옆에 추가**. `PermApplyService` 소유 = W2 머지까지 win144, 그 뒤 win30(I2)
- 이름: 새 역할·그룹 이름이 DB 에 없어 `PermImpactNames`·`PermImpactCalculator` 이름 조회가 빈다 → I2 가 초안 ROLE·ROLEGROUP ADD 의 `roleNm`·`roleGroupNm` 으로 채움(두 파일 I2 소유)

```java
// similar/GroupSimilarity.java (새, Spring·DB 안 씀)
public final class GroupSimilarity {
  /** 그룹 권한 = 그룹의 사용 중 역할들 tokens 합집합. 같으면 쌍. SYSADMIN 든 그룹 제외 */
  public static List<Same> sameGroups(PermGraph g, Set<String> groupIds);
  public record Same(String groupId, String sameGroupId) {}
}
// RoleSimilarity 추가(기존 메서드 그대로)
public static String suggestAddonId(PermGraph g, String baseRoleId);   // <BASE>_ADD, _ADD2…
```

### 3.6 FE (F2a, `types.ts`)

```ts
export type PermChangeTp = "USER_GRP" | "GRP_ROLE" | "ROLE_OBJ" | "ROLE" | "ROLEGROUP";
export type RoleKindTp = "B" | "A";
export interface PermChangeAttrs {
  roleNm?: string; roleDesc?: string; roleKindTp?: RoleKindTp; exceptRsn?: string; useTp?: YN;
  roleGroupNm?: string; roleGroupDesc?: string;
  startDate?: string; endDate?: string; periodRsn?: string;   // yyyy-MM-dd, endDate "" = 상시
}
// PermChangeRow(요청 행)에 평평한 칸 추가 — grid 행 안 객체 값은 OASIS 통과가 확인 안 됨(리뷰) → 쓰지 않는다:
//   ROLE_NM?, ROLE_DESC?, ROLE_KIND_TP?, EXCEPT_RSN?, USE_TP?, ROLE_GROUP_NM?, ROLE_GROUP_DESC?,
//   START_DATE?, END_DATE?, PERIOD_RSN?: string | null   (서버 parse 가 값 있는 칸만 attrs 의 camelCase 키로)
// DraftChange 에 attrs: PermChangeAttrs (비면 {}) — toDraftChange·fromDraftChange 갱신
// ROLE·ROLEGROUP 의 KEY2 = "" ; changeKey 그대로
export interface NewAddonRow { ROLE_ID: string; BASE_ROLE_ID: string; ADDED_OBJECT_IDS: string;
  SUGGEST_ROLE_ID: string; SUGGEST_ROLE_NM: string; GROUP_IDS: string; }
export interface GroupSameRow { ROLE_GROUP_ID: string; SAME_GROUP_ID: string; }
export interface RoleWarnRow { ROLE_ID: string; WARN_CD: "NAME_WORD" | "FOLDER_MULTI"; DETAIL: string | null; }
// ImpactResult 에 newAddon?·groupSame?·roleWarn? (옛 서버에는 없음)
// RolesRow 에 ROLE_KIND_TP?: RoleKindTp; ROLE_DESC?: string|null; EXCEPT_RSN?: string|null; FOLDER_CNT?: number
// UserGroupsRow 에 START_ACTIVE_DATE?·END_ACTIVE_DATE?: string|null; PERIOD_RSN?: string|null
// roleRules.ts: NAME_WORDS = ["복사","사본","(신)","(옛)"], nameWarn(nm): string|null, DESC_MIN = 10, PERIOD_MAX_MONTHS = 3
```

- 「역할 추가」 창(F2b): ID·이름·목적(10자 이상)·종류(B 기본)·예외 사유(폴더 2곳 이상일 때만 보임) + 「새 역할 그룹도 만듭니다」(기본 꺼짐: 그룹 ID·이름·담을 기존 역할 고르기, 새 역할은 늘 담김). 확인 = 초안에 ROLE ADD(+ ROLEGROUP ADD + GRP_ROLE ADD 들). 퍼미션은 기존처럼 권한 칸에서 ROLE_OBJ 로 추가. 사람은 붙이지 않음
- ID 중복은 화면이 가진 역할·그룹 목록으로 바로 알림. 서버 `PERM_DUP_ID` 가 최종
- 초안에만 있는 역할·그룹(ROLE ADD·ROLEGROUP ADD)은 DB 조회 행(`PermBenchRolesRow`)에 없다 → F2a `model.ts` 가 초안 ADD 줄을 역할·그룹 목록에 「새」 표시로 합치고, 그 역할을 고르면 퍼미션 조회를 `source=DRAFT` 로 부른다. 그래야 권한 칸에서 ROLE_OBJ 를 붙일 수 있다
- 이력 창: ROLE·ROLEGROUP 이력 줄 이름표(「역할」·「역할 그룹」)와 USER_GRP UPD 값(`END=…`) 표시 = F2b(이력 표시 파일 `DraftModals.tsx` 는 win30 소유라 이름표 함수는 F2a `draft.ts` 에 두고 F2c 가 연결)
- ⑦ 팀 이동 창(F2b): 사람 고르기 → 새 그룹(상시 ADD) + 옛 그룹마다 종료일(기본 = 오늘 + 1개월, 최대 3개월)·사유 → USER_GRP ADD + USER_GRP UPD 한 초안. 사람 칸·그룹 칸에 「~2027-02-28」 칩, 끝난 소속은 흐리게
- ④(F2c): 1단계 「권장안으로 변경」 옆 「새 추가 역할 만들기」 — `newAddon` 제안값으로 `RoleAddModal` 을 종류 A·화면 미리 채움으로 열기. 확인 = ROLE ADD(A) + 더한 화면 ROLE_OBJ ADD(B 의 값 그대로) + 대상 그룹에 GRP_ROLE ADD 새 역할·BASE 역할, B 는 그대로(B 를 쓸지 사람은 결정)

### 3.7 BPMN·action

- **새 action 없음.** `saveDraft`·`impact`·`apply` 의 요청 행 칸(평평한 새 칸, §3.6)과 결과 블록만 늘어난다 → BPMN·`ObjPermCatalog`·generated json·seeder·데이터 flyway 변경 없음
- `impact` 는 Map 반환 + `output="result"`(`commPermBench.bpmn:20`) 라 결과 블록 추가에 BPMN 변경이 필요 없다. 그래도 고칠 일이 생기면 조정자에게 「계약 변경」 요청(BPMN 소유 = win30 으로 넘김)

## 4. 결정 필요 (기본안으로 진행, 바꾸려면 메인 조정자)

| # | 질문 | 기본안 |
|---|---|---|
| Q1 | PermChange 새 값 운반: record 칸 `attrs` vs 종류별 칸 | `attrs` Map 1칸 + 6칸 생성자 유지(호출처 무변경). 요청 행은 평평한 칸(grid 행 안 객체 회피) |
| Q1b | USER_GRP ADD 인데 행이 이미 있음(끝난 소속 등) | 기간·사유 덮어쓰기, 이력 UPD(§3.3) |
| Q2 | 역할 종류 값 | `ROLE_KIND_TP` `B`(기본)·`A`(추가), 기본값 B |
| Q3 | 예외 사유 저장 위치(D24) | 새 칸 `TB_MCM_SEC_ROLE.EXCEPT_RSN`(300자). ROLE_DESC 와 섞지 않음 |
| Q4 | 소속 기간 사유 저장 | 새 칸 `USER_MAPPING.PERIOD_RSN` + 이력 값. 화면 ⑦ 에 보임 |
| Q5 | 소속 기간 판정 위치 | 로더가 기간 밖 줄을 버림(`PermGraph` 모양 유지). 미리보기·영향·런타임 권한이 같은 결과 |
| Q6 | 종료일 도달 반영 | 캐시 TTL 10분 늦음 허용. 만료 행 정리·알림 = 3단계 |
| Q7 | 금지어·폴더 2곳 이상 | 경고만(D23·D24). 폴더 2곳 이상은 적용 때 사유(APPLY_MEMO) |
| Q8 | ④ 새 추가 역할 ID 기본값 | `<BASE>_ADD`, 이름 `<폴더명> 추가`, 수정 가능 |
| Q9 | 옛 초안 지문(역할 행 줄 추가로 달라짐) | 배포 뒤 첫 적용 `PERM_CONFLICT` 한 번 허용 — 다시 저장 안내. 이관 코드 없음 |
| Q10 | 그룹 같음(D22) 적용 때 | 사유 필수(1단계 WARN 과 같음), 막지 않음 |
| Q11 | ROLE UPD 의 화면 진입점 | 2단계는 종류·예외 사유·목적 편집만(역할 칸 「편집」 창 안). `useTp` 는 3단계 합치기·나누기가 씀 — 계약만 둠 |
| Q12 | `PARENT_ROLE_ID` | 새 역할 = null(D4 는 복사 전제라 해당 없음) |

## 5. PC 배정 · 순서

| PC | DB | 항목 | 소유 파일 요약 |
|---|---|---|---|
| win30 | Oracle | M2 → V2 → I2 → F2c, 마지막 FE 전체 빌드 | `security/perm/**`(로더 제외), `PermDraftService`, `PermChangeValidator`·`PermChangeLookup`·`DefaultPermChangeLookup`·`RoleNameRules`, `PermImpactService`·`PermImpactNames`·`PermImpactCalculator`, `PermApplyService`(W2 뒤), `similar/**`, FE `DraftParts`·`DraftModals`·`useBenchDraft`·`similar.ts` |
| win144 | Oracle | S31 → W2 | V31, `SecRole`·`SecUserMapping`, `load/AbstractPermGraphLoader`, `CommPermBenchQueryRepository`·`PermBenchRolesRow`·`PermBenchUserGroupsRow`, `PermApply*`·`PermScope*`·`PermDraftFingerprint` |
| linux | 없음 | F2a → F2b | FE `types.ts`·`draft.ts`·`model.ts`·`api.ts`·`bench.fixture.ts`·`roleRules.ts`·`RoleAddModal`·`TeamMoveModal`·`RoleCol`·`PeopleCol`·`GroupCol`·`page.tsx` |

- 시간 순: win30 M2 뼈대 push(15분) → win144 S31·win30 V2·linux F2a 동시 → M2·S31 머지 → W2·I2 → F2a·F2b 머지 → F2c → FE 전체 빌드
- 시험: 바뀐 동작당 1~2개. Oracle 시험(V31 적용·적용 쓰기·로더 기간) = win144. 순수 Java·FE = 어디서나. Perf 시험 금지
- 겹침 위험: `PermApplyService`(W2) ↔ 1단계 `simReason` 블록, `PermImpactService`(I2) ↔ 1단계 `similar` 블록 — 1단계 머지 뒤 rebase, 같은 메서드는 블록 단위로만 추가
- 각 항목 끝: 구현 → 리뷰 1회(opus/high) → 수정 → squash 1커밋 → `머지 요청`
