---
이름: PERMISSION 관리 처리 흐름·저장 규칙
설명: 퍼미션 저장 검사, 허용 값 교집합, 거절 코드와 소스 위치를 설명합니다
찾는 말: [퍼미션 저장 규칙, TB_MCM_SEC_ROLE_PERM, PERM_EMPTY_BTN, PERM_NOT_IN_OBJ, PERM_BAD_ROW, PERM_SYSADMIN, PERM_TEAM_STD_SENSITIVE, SYSADMIN_ONLY, 조회만 값, OBJ_READ_PERM, RoleChangedEvent, notifyPermChanged]
---

# PERMISSION 관리 IT 담당자 안내

PERMISSION 관리 화면의 저장 규칙, 조회 방식, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 퍼미션 한 건 = 역할 하나 × 오브젝트 하나입니다. `TB_MCM_SEC_ROLE_PERM` 한 행입니다.
- 버튼·팝업 값은 오브젝트 허용 값 안에서만 저장합니다.
- 화면은 변경 건을 보관하다가 [저장] 시 한 번에 전송합니다.

| 항목 | 내용 |
|---|---|
| 화면 | PERMISSION 관리(화면 제목 「퍼미션 관리」) · `mcm:csa/commPermMng` |
| OASIS 서비스 | `/api/mcm/oasis/commPermMng/{action}` |
| 동작 | `lov` · `search` · `searchPermOne` · `save` · `cancel`(「초기화」 버튼 키, 서버 호출 없음) |
| BPMN | `src/backend/mcm/api/src/main/resources/services/csa/commPermMng/commPermMng.bpmn` |
| 서비스 빈 | `commPermMngService` → `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commPermMng/service/CommPermMngService.java` |
| 주 테이블 | `MCMAPUSER.TB_MCM_SEC_ROLE_PERM`(저장) |
| 함께 조회하는 테이블 | `TB_MCM_SEC_ROLE` · `TB_MCM_SEC_OBJ` · `TB_MCM_SEC_MENU` · `TB_MCM_SEC_MENU_FLD` · 받는 사람 계산용 `TB_MCM_SEC_ROLEGROUP(_MAPPING)` · `TB_MCM_SEC_USER_MAPPING` · `TB_MCM_SEC_USER_TEAM` · `TB_MCM_SEC_DEPT_ROLEGROUP` · `TB_MCM_SEC_USER` |
| 트랜잭션 | BPMN 한 번 = 트랜잭션 한 번(OASIS). 서비스에 `@Transactional` 없음 |
| 줄 번호 기준 | `d0f569e59` |

## 업무 목적

- 역할별로 화면(오브젝트)에서 사용할 버튼·팝업을 켜고 끕니다.
- 오브젝트가 허용하는 값의 상한은 [OBJECT 관리](../commObjMng/it.md)가 정합니다. 이 화면은 그 범위 안에서만 선택합니다.
- 역할 자체(만들기·합치기)는 역할 관리 화면이 담당합니다. 사람·그룹·역할을 함께 확인하는 일은 권한 작업대가 담당합니다.
- SYSADMIN 은 퍼미션 행 없이 모든 권한을 가집니다(D13). 목록과 역할 선택에서 제외하고, 저장 요청은 거절합니다.

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 역할에 새 화면 권한 부여 | 「퍼미션 없는 오브젝트도」로 빈 줄을 확인하고 [만들기] | - |
| 버튼을 사용하는 역할 찾기 | 「버튼 · 팝업 코드」로 조회 | - |
| 오브젝트에 버튼 코드가 없음 | 허용 값부터 등록 | OBJECT 관리 |
| 사람 단위로 확인 | [권한 작업대에서 보기] | 권한 작업대 |

## 핵심 규칙

```text
효과 = (퍼미션.BTN ∩ 오브젝트.BTN) ∪ (퍼미션.POPUP ∩ 오브젝트.POPUP)
조회만(OBJ_READ_PERM) = 오브젝트.BTN 중 search·find·get·list·lov 로 시작 | view·query·explain | Lov 로 끝남
```

- 버튼 값이 빈 퍼미션은 허용하지 않습니다(D14). 마지막 버튼을 끄면 그 퍼미션을 삭제합니다.
- 오브젝트에서 제외된 값은 퍼미션에 남아 있어도 계산에서 제외합니다. 화면에는 취소선 칩으로 표시합니다. 그 퍼미션을 수정해 저장하면 그 값을 제거합니다(D15).
- `DATA_PERM` 은 표시만 합니다. 저장 시 조회한 값을 그대로 다시 전송합니다(D21).
- 서버는 모든 줄을 먼저 검사합니다. 한 줄이라도 거절되면 아무것도 저장하지 않습니다.
- SYSADMIN 전용 오브젝트(`dbViewer`)의 권한은 SYSADMIN 만 부여·회수할 수 있습니다. 팀 표준에 사용하는 역할 그룹에 포함된 역할에는 부여할 수 없습니다(회수는 가능).
- 「조회만」 판정: `PermTokens.readPreset` · `isReadOnly` :85 · `src/backend/mcm-core/…/security/perm/PermTokens.java`. 화면은 서버가 반환한 `OBJ_READ_PERM` 만 사용합니다.

## 처리 흐름

action `save` → `saveCmPerm` :262 입니다. P-01-P-02 는 화면, P-03-P-06 은 서버입니다.

```mermaid
flowchart TD
  A["[저장]"] --> P1["P-01 화면 검사<br/>빈 버튼·바뀐 건 없음"]
  P1 --> P2["P-02 저장 줄 만들기<br/>삭제 확인 창"]
  P2 --> P3["P-03 줄 검사<br/>모든 줄을 먼저"]
  P3 -->|통과| P4["P-04 쓰기<br/>MERGE upsert · DEL 삭제"]
  P4 --> P5["P-05 RoleChangedEvent"]
  P5 --> P6["P-06 화면 반영<br/>다른 탭 알림 · 다시 조회"]
  P3 -. 거절 .-> X["BusinessException<br/>아무것도 쓰지 않음"]
```

## 로직 상세

- 「소스」 줄에 줄 번호만 있는 항목은 `CommPermMngService.java` 의 줄 번호입니다.
- 화면 파일은 `src/frontend/m-mcm/page-components/csa/commPermMng/` 아래에 있습니다.

### 화면 P-01-P-02

<details open>
<summary>**P-01** 화면 검사</summary>

- **입력**: 변경 건 목록(키 `ROLE_ID|OBJECT_ID`). 페이지를 넘겨도 유지됩니다
- **처리**:
  1. 저장 후 버튼이 하나도 남지 않는 MERGE 건을 찾습니다. 버튼 값이 모두 오브젝트 허용 값 밖인데 팝업만 수정한 경우입니다
  2. 있으면 그 줄을 선택하고 경고를 표시한 뒤 중단합니다
  3. 전송할 줄이 없으면 `변경된 데이터가 없습니다.` 를 표시합니다
- **출력**: 통과하면 P-02
- **예외**: `버튼 권한이 하나도 남지 않는 퍼미션이 있어 저장하지 않았습니다: …`
- **소스**: `handleSave` page.tsx:447 · `findEmptyBtn` perm-chips.ts:229
</details>

<details>
<summary>**P-02** 저장 줄 만들기·삭제 확인</summary>

- **입력**: 변경 건 목록
- **처리**:
  1. 퍼미션이 있으면 `OP_TP=MERGE`. 버튼·팝업은 허용 값 안의 값만 전송합니다
  2. 조회 시 있었으나 지금 없으면 `OP_TP=DEL`
  3. DEL 이 있으면 확인 창을 표시합니다. 이름은 5건까지 표시하고, 나머지는 `외 N건` 으로 표시합니다
- **출력**: `grids.perms.rows`(ROLE_ID·OBJECT_ID·BTN_PERM·POPUP_PERM·DATA_PERM·OP_TP)
- **예외**: 확인 창이 열린 동안 값이 바뀌거나 다른 저장이 진행 중이면 저장하지 않습니다
- **소스**: `toSaveRows` perm-chips.ts:198 · `deleteConfirmText` perm-chips.ts:245 · api.ts `saveCmPerm` :123
</details>

### 서버 P-03-P-05

<details>
<summary>**P-03** 줄 검사</summary>

- **입력**: `perms` 줄 목록
- **처리**: 줄마다 아래 순서로 검사합니다. 하나라도 해당하면 즉시 예외를 발생시킵니다
  1. ROLE_ID·OBJECT_ID 빈 값 → `PERM_BAD_ROW`
  2. SYSADMIN·ROLE_SYSADMIN 역할 → `PERM_SYSADMIN`
  3. SYSADMIN 전용 오브젝트 + 로그인 사용자가 SYSADMIN 아님 → `SYSADMIN_ONLY` (DEL 도 해당)
  4. 같은 PK 가 두 줄 → `PERM_BAD_ROW`
  5. DEL 이면 검사 종료. MERGE·DEL 이 아니면 `PERM_BAD_ROW`
  6. 팀 표준 그룹의 역할 + SYSADMIN 전용 오브젝트 → `PERM_TEAM_STD_SENSITIVE`
  7. 없는 역할·오브젝트 → `PERM_NO_ROLE`·`PERM_NO_OBJ`
  8. `PermTokens.parse` 로 정규화. 버튼이 비면 `PERM_EMPTY_BTN`, 허용 값 밖이면 `PERM_NOT_IN_OBJ`, 1000자 초과면 `PERM_TOO_LONG`
- **출력**: MERGE 목록, DEL 목록
- **소스**: 루프 :269-320 · `requireNotTeamStdRole` :358 · `checkLen` :410 · `SysadminGuard.requireSysadmin` · `isSysadminOnlyObject`
</details>

<details>
<summary>**P-04** 쓰기</summary>

- **입력**: P-03 을 통과한 목록
- **처리**: MERGE 는 `findById` 로 조회한 뒤 BTN·POPUP·DATA 를 덮어쓰고 저장합니다. 빈 팝업·데이터는 NULL 로 저장합니다. DEL 은 행이 있을 때만 삭제합니다
- **출력**: `cnt_merge` · `cnt_delete`. 없는 행의 DEL 은 집계하지 않습니다
- **비고**: 감사 칸은 `McmAuditListener` 가 채웁니다
- **소스**: :323-342
</details>

<details>
<summary>**P-05** 캐시 무효화 이벤트</summary>

- **입력**: 저장한 역할 집합
- **처리**: 1건 이상이면 `RoleChangedEvent` 1건을 발행합니다(D30). 이 이벤트로 퍼미션 캐시를 비웁니다. 자세한 흐름은 [OBJECT 관리 런타임](../commObjMng/it.md#런타임)과 같습니다
- **주의**: DB 를 SQL 로 직접 수정하면 이벤트가 발행되지 않아 캐시 수명이 지나야 반영됩니다
- **소스**: :343-345
</details>

### 화면 반영 P-06

<details>
<summary>**P-06** 화면 반영·다른 탭 알림</summary>

- **입력**: 저장 응답
- **처리**:
  1. `notifyPermChanged("commPermMng")` 로 같은 창 이벤트와 localStorage 알림을 발생시킵니다. 역할 관리·권한 작업대는 다음에 표시될 때 다시 조회합니다
  2. 저장한 값을 조회 줄에 먼저 반영하고 변경 건 목록을 비웁니다
  3. 마지막 조회 조건으로 다시 조회합니다. 마지막 페이지가 비면 남은 마지막 페이지로 이동합니다
  4. 선택한 줄의 부가 정보(`searchPermOne`)를 다시 조회합니다
- **예외**: `PERM_NOT_IN_OBJ`·`PERM_EMPTY_BTN` 은 이해하기 쉬운 문구를 앞에 붙여 표시합니다. 나머지는 코드 접두어를 뗀 문구만 표시합니다
- **소스**: `runSave` page.tsx:422 · `saveErrorText` :78 · `foldSaved` perm-chips.ts:264 · `src/frontend/m-mcm/lib/perm-change-signal.ts`
</details>

## 조회 동작

| action | 메서드 | 조회 테이블 | 작업 |
|---|---|---|---|
| `lov` | `lov` :105 | SEC_ROLE, SEC_MENU_FLD | 역할(SYSADMIN 제외, ROLE_ID 순)과 메뉴 폴더 트리(깊이 32 까지). 화면 진입 시 한 번 호출 |
| `search` | `searchCmPerm` :136 | SEC_ROLE_PERM, SEC_ROLE, SEC_OBJ, SEC_MENU, SEC_MENU_FLD | 아래 |
| `searchPermOne` | `searchPermOne` :203 | SEC_ROLE_PERM, 그룹·소속 표 | 같은 오브젝트의 다른 역할 퍼미션, 역할이 포함된 그룹과 그룹별 사람 수, 역할을 부여받은 서로 다른 사람 수 |

`search` 는 전체 데이터를 메모리에 올려 필터링합니다. 오브젝트 약 1,000 × 역할 약 20 규모를 전제로 합니다.

1. 역할을 선택하면 그 역할의 퍼미션만, 선택하지 않으면 전체 퍼미션을 조회합니다. SYSADMIN 은 제외합니다.
2. 메뉴 조건은 폴더 하위 트리에 메뉴가 있는 오브젝트만 남깁니다(`CommPermMngQuery.objectIdsUnderFolder` :32).
3. 오브젝트 조건은 ID·이름, 코드 조건은 BTN·POPUP 토큰에 부분 일치합니다. 대소문자는 무시합니다.
4. `showEmpty=Y` 이고 역할이 있으면 퍼미션 없는 오브젝트를 `HAS_PERM=N` 줄로 추가합니다. 이때 코드 조건은 오브젝트 허용 값에서 찾습니다.
5. 정렬 = ROLE_ID → 메뉴 트리 순서(메뉴 없는 오브젝트는 뒤) → OBJECT_ID. 화면은 한 페이지 200줄(`PAGE_SIZE` page.tsx:53), 서버 상한은 1000줄입니다.

- 받는 사람 수는 사용 중인 그룹·역할만 집계합니다. 개인 소속(기간 안)과 팀 표준 소속을 합치고 휴직·퇴직자는 제외합니다(`CommPermQueryRepository.RECIPIENTS_SQL`).

## 데이터

### TB_MCM_SEC_ROLE_PERM 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 사용처 |
|---|---|---|---|
| `ROLE_ID` PK | 역할 | 30 | FK → TB_MCM_SEC_ROLE |
| `OBJECT_ID` PK | 오브젝트 | 50 | FK → TB_MCM_SEC_OBJ |
| `BTN_PERM` | 버튼 권한 | 1000, NOT NULL | 효과 계산(계산) |
| `POPUP_PERM` | 팝업 권한 | 1000 | 효과 계산(계산) |
| `DATA_PERM` | 데이터 권한 | 1000 | 표시만, 계산에 사용 안 함 |

- 길이 근거: `V20__perm_model.sql`(표 생성), `entity/SecRolePerm.java`. 서버 `MAX_VALUE_LEN` :68 도 1000 입니다.
- FK 에 ON DELETE 가 없습니다. 역할·오브젝트를 삭제할 때는 각 화면 서비스가 퍼미션을 먼저 검사합니다(D19).
- 이전 `TB_MCM_SEC_PERM` 은 남아 있지만 조회·저장 모두 하지 않습니다(D10). 데이터 이관은 `V21__perm_model_backfill.sql` 에서 합니다.

## 장애 대응

### 증상별 볼 순서

1. 칩을 켤 수 없다 → 퍼미션 없는 줄(`HAS_PERM=N`)이거나 오브젝트 허용 값에 그 코드가 없습니다. OBJECT 관리에서 허용 값을 확인하세요.
2. [만들기]가 비활성 상태다 → `OBJ_READ_PERM` 이 비어 있습니다. 「조회만」 판정 규칙에 맞는 코드가 오브젝트에 없습니다.
3. 저장 후에도 사용자에게 403 → 캐시를 확인하세요. 저장 이벤트로 캐시가 비워지지만, 다른 인스턴스는 캐시 수명(최대 10분)이 지나야 반영됩니다.
4. 「받는 사람」 수가 예상과 다르다 → 그룹·역할 USE_TP, 소속 기간, 인사 상태(LEAVE·RETIRED)를 확인하세요.

### 저장 거절 코드

| 코드 | 원인 | 조치 |
|---|---|---|
| `PERM_EMPTY_BTN` | 버튼 값이 빔 | 버튼을 켜거나 퍼미션을 삭제 |
| `PERM_NOT_IN_OBJ` | 오브젝트 허용 값 밖 코드 | 다시 조회. 다른 사람이 허용 값을 줄였을 수 있음 |
| `PERM_NO_ROLE` · `PERM_NO_OBJ` | 역할·오브젝트가 삭제됨 | 다시 조회 |
| `PERM_SYSADMIN` | SYSADMIN 줄을 전송함 | 화면 밖 호출 확인. 화면은 이 줄을 만들지 않음 |
| `PERM_BAD_ROW` | 빈 키, 같은 키 두 줄, 모르는 OP_TP | 호출 쪽 데이터 확인 |
| `PERM_TOO_LONG` | 값 1000자 초과 | 코드 정리 |
| `SYSADMIN_ONLY` | 비SYSADMIN 이 `dbViewer` 퍼미션 변경 | SYSADMIN 이 처리 |
| `PERM_TEAM_STD_SENSITIVE` | 팀 표준 그룹 역할에 `dbViewer` 부여 | 팀 표준에 사용하지 않는 역할에 부여 |

## 확인 필요

소스 확인 중 발견한 불일치입니다. 수정하지 않고 기록만 합니다.

- **「조회만」 규칙 설명**: 서버는 `Lov` 로 끝나는 코드도 조회로 판정합니다(`PermTokens.java:86`). 사용자 도움말(`user.md:200`)은 이 경우를 설명하지 않습니다.
- **빈 목록 문구**: 역할을 선택하면 「퍼미션 없는 오브젝트도」를 이미 켰어도 `…를 켜면 만들 수 있습니다.` 가 표시됩니다(`page.tsx:669` 는 `showEmpty` 를 확인하지 않음).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/csa/commPermMng/page.tsx` | 조회조건·목록·저장 |
| 화면 | `…/commPermMng/PermOnePane.tsx` · `PermChips.tsx` | 오른쪽 상세, 칩, 코드 입력 검사 |
| 화면 | `…/commPermMng/perm-chips.ts` | 변경 건·저장 줄·삭제 확인 계산 |
| 화면 | `…/commPermMng/api.ts` · `types.ts` · `role-filter.ts` | 호출, 계약, 역할 선택 |
| 서비스 | `src/backend/mcm/api/src/main/resources/services/csa/commPermMng/commPermMng.bpmn` | action 분기 |
| 서비스 | `src/backend/mcm-core/…/csa/commPermMng/service/CommPermMngService.java` | 조회·저장·검사 |
| 서비스 | `…/csa/commPermMng/query/CommPermMngQuery.java` · `…/repository/CommPermQueryRepository.java` | 폴더·메뉴·받는 사람 SQL |
| 권한 | `…/csa/commPerm/SysadminGuard.java` · `…/security/perm/PermTokens.java` | SYSADMIN 전용 오브젝트, 토큰·조회만 규칙 |
| 모델 | `…/mcm/entity/SecRolePerm.java` | 테이블 매핑 |
| 시험 | `mcm-core/src/test/…/csa/commPermMng/service/CommPermMngServiceTest.java` · `perm-chips.test.ts` · `role-filter.test.ts` | 조회·저장 규칙, 칩 계산 |
