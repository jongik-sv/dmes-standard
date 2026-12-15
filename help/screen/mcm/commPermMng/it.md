---
이름: PERMISSION 관리 처리 흐름·저장 규칙
설명: 퍼미션 저장 검사, 허용 값 교집합, 거절 코드와 소스 위치를 설명합니다
찾는 말: [퍼미션 저장 규칙, TB_MCM_SEC_ROLE_PERM, PERM_EMPTY_BTN, PERM_NOT_IN_OBJ, PERM_BAD_ROW, PERM_SYSADMIN, PERM_TEAM_STD_SENSITIVE, SYSADMIN_ONLY, 조회만 값, OBJ_READ_PERM, RoleChangedEvent, notifyPermChanged, AI_PERM, AI 권한, aiYn, canDoAiButton, 막힘 AI 권한, D48]
---

# PERMISSION 관리 IT 담당자 안내

PERMISSION 관리 화면의 저장 규칙, 조회 방식, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 퍼미션 한 건 = 역할 하나 × 오브젝트 하나입니다. `TB_MCM_SEC_ROLE_PERM` 한 행입니다.
- 버튼·팝업 값은 오브젝트 허용 값 안에서만 저장합니다.
- AI 권한(`AI_PERM`, D48)은 AI 도우미가 누를 수 있는 버튼입니다. 그 줄의 BTN ∪ POPUP 안에서만 저장합니다.
- 화면은 변경 건을 보관하다가 [저장] 시 한 번에 전송합니다.

| 항목 | 내용 |
|---|---|
| 화면 | PERMISSION 관리(화면 제목 「퍼미션 관리」) · `mcm:csa/commPermMng` |
| OASIS 서비스 | `/api/mcm/oasis/commPermMng/{action}` |
| 동작 | `lov` · `search` · `searchPermOne` · `save` · `cancel`(「초기화」 버튼 키, 서버 호출 없음) |
| BPMN | `src/backend/mcm/api/src/main/resources/services/csa/commPermMng/commPermMng.bpmn` |
| 서비스 빈 | `commPermMngService` → `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commPermMng/service/CommPermMngService.java` |
| 주 테이블 | `MCMAPUSER.TB_MCM_SEC_ROLE_PERM`(저장) · 이력 `TB_MCM_SEC_PERM_HIS` · `TB_MCM_SEC_PERM_HIS_DTL`(저장) |
| 함께 조회하는 테이블 | `TB_MCM_SEC_ROLE` · `TB_MCM_SEC_OBJ` · `TB_MCM_SEC_MENU` · `TB_MCM_SEC_MENU_FLD` · 받는 사람 계산용 `TB_MCM_SEC_ROLEGROUP(_MAPPING)` · `TB_MCM_SEC_USER_MAPPING` · `TB_MCM_SEC_USER_TEAM` · `TB_MCM_SEC_DEPT_ROLEGROUP` · `TB_MCM_SEC_USER` |
| 트랜잭션 | BPMN 한 번 = 트랜잭션 한 번(OASIS). 서비스에 `@Transactional` 없음 |
| 줄 번호 기준 | `f33407534` |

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
AI 효과(역할×오브젝트) = 퍼미션.AI ∩ 효과        SYSADMIN = 효과 전부
사용자 AI 권한 = ∪ 사용 중인 역할의 AI 효과
```

- 버튼 값이 빈 퍼미션은 허용하지 않습니다(D14). 마지막 버튼을 끄면 그 퍼미션을 삭제합니다.
- 오브젝트에서 제외된 값은 퍼미션에 남아 있어도 계산에서 제외합니다. 화면에는 취소선 칩으로 표시합니다. 그 퍼미션을 수정해 저장하면 그 값을 제거합니다(D15).
- 칩 글자: 「버튼 권한」·「AI 권한」 칩은 버튼 이름(`btnPermLabel`, 예 `search` = 조회, `export` = 엑셀)으로 표시하고, 칩 title 에 코드를 둡니다. 이름 표는 역할 관리·권한 작업대와 같은 `BTN_PERM_LABEL` 입니다. 「팝업 권한」 칩과 표에 없는 코드는 코드 그대로 표시합니다(`PermChips` `labelOf`). 저장 값·검색·입력 칸은 코드 그대로입니다.
- `DATA_PERM` 은 표시만 합니다. 저장 시 조회한 값을 그대로 다시 전송합니다(D21).
- AI 권한은 [AI 권한](#ai-권한) 절에 따로 정리했습니다.
- 서버는 모든 줄을 먼저 검사합니다. 한 줄이라도 거절되면 아무것도 저장하지 않습니다.
- SYSADMIN 전용 오브젝트(`dbViewer`)의 권한은 SYSADMIN 만 부여·회수할 수 있습니다. 팀 표준에 사용하는 역할 그룹에 포함된 역할에는 부여할 수 없습니다(회수는 가능).
- 「조회만」 판정: `PermTokens.readPreset` · `isReadOnly` :85 · `src/backend/mcm-core/…/security/perm/PermTokens.java`. 화면은 서버가 반환한 `OBJ_READ_PERM` 만 사용합니다.

## 처리 흐름

action `save` → `saveCmPerm` :265 입니다. P-01-P-02 는 화면, P-03-P-06 은 서버입니다.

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
- **소스**: `handleSave` page.tsx:473 · `findEmptyBtn` perm-chips.ts:261
</details>

<details>
<summary>**P-02** 저장 줄 만들기·삭제 확인</summary>

- **입력**: 변경 건 목록
- **처리**:
  1. 퍼미션이 있으면 `OP_TP=MERGE`. 버튼·팝업은 허용 값 안의 값만 전송합니다. `AI_PERM` 은 전송할 BTN ∪ POPUP 안의 값만 전송합니다
  2. 조회 시 있었으나 지금 없으면 `OP_TP=DEL`
  3. DEL 이 있으면 확인 창을 표시합니다. 이름은 5건까지 표시하고, 나머지는 `외 N건` 으로 표시합니다
- **출력**: `grids.perms.rows`(ROLE_ID·OBJECT_ID·BTN_PERM·POPUP_PERM·AI_PERM·DATA_PERM·OP_TP)
- **예외**: 확인 창이 열린 동안 값이 바뀌거나 다른 저장이 진행 중이면 저장하지 않습니다
- **소스**: `toSaveRows` perm-chips.ts:225 · `deleteConfirmText` perm-chips.ts:277 · api.ts `saveCmPerm` :123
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
  9. `AI_PERM` 정리(`PermAiRules.resolve`): 칸이 없거나 null 이면 처음 값 BTN ∪ POPUP, 빈 글이면 없음(NULL). 그 줄 BTN ∪ POPUP 밖 값은 오류 없이 제외합니다. 1000자 초과면 `PERM_TOO_LONG`
- **출력**: MERGE 목록, DEL 목록
- **소스**: 루프 :272-326 · `requireNotTeamStdRole` :365 · `checkLen` :418 · `SysadminGuard.requireSysadmin` · `isSysadminOnlyObject` · `csa/commPermBench/service/PermAiRules.java`
</details>

<details>
<summary>**P-04** 쓰기</summary>

- **입력**: P-03 을 통과한 목록
- **처리**: MERGE 는 `findById` 로 조회한 뒤 BTN·POPUP·AI·DATA 를 덮어쓰고 저장합니다. 빈 팝업·AI·데이터는 NULL 로 저장합니다. DEL 은 행이 있을 때만 삭제합니다
- **출력**: `cnt_merge` · `cnt_delete`. 없는 행의 DEL 은 집계하지 않습니다
- **이력**: 실제로 바뀐 줄만 `TB_MCM_SEC_PERM_HIS`(메모 `[퍼미션 관리] 퍼미션 저장`)·`TB_MCM_SEC_PERM_HIS_DTL`(`ROLE_OBJ`) 에 기록합니다. 사람 수는 계산하지 않습니다(`-1`). 권한 작업대 [이력]에서 조회합니다
- **비고**: 감사 칸은 `McmAuditListener` 가 채웁니다
- **소스**: :330-349 · `csa/commPerm/PermHistoryWriter.java`
</details>

<details>
<summary>**P-05** 캐시 무효화 이벤트</summary>

- **입력**: 저장한 역할 집합
- **처리**: 1건 이상이면 `RoleChangedEvent` 1건을 발행합니다(D30). 이 이벤트로 퍼미션 캐시를 비웁니다. 자세한 흐름은 [OBJECT 관리 런타임](../commObjMng/it.md#런타임)과 같습니다
- **주의**: DB 를 SQL 로 직접 수정하면 이벤트가 발행되지 않아 캐시 수명이 지나야 반영됩니다
- **소스**: :350-352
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
- **소스**: `runSave` page.tsx:448 · `saveErrorText` :81 · `foldSaved` perm-chips.ts:296 · `src/frontend/m-mcm/lib/perm-change-signal.ts`
</details>

## 조회 동작

| action | 메서드 | 조회 테이블 | 작업 |
|---|---|---|---|
| `lov` | `lov` :106 | SEC_ROLE, SEC_MENU_FLD | 역할(SYSADMIN 제외, ROLE_ID 순)과 메뉴 폴더 트리(깊이 32 까지). 화면 진입 시 한 번 호출 |
| `search` | `searchCmPerm` :137 | SEC_ROLE_PERM, SEC_ROLE, SEC_OBJ, SEC_MENU, SEC_MENU_FLD | 아래 |
| `searchPermOne` | `searchPermOne` :204 | SEC_ROLE_PERM, 그룹·소속 표 | 같은 오브젝트의 다른 역할 퍼미션(AI_PERM 포함), 역할이 포함된 그룹과 그룹별 사람 수, 역할을 부여받은 서로 다른 사람 수 |

`search` 는 전체 데이터를 메모리에 올려 필터링합니다. 오브젝트 약 1,000 × 역할 약 20 규모를 전제로 합니다.

1. 역할을 선택하면 그 역할의 퍼미션만, 선택하지 않으면 전체 퍼미션을 조회합니다. SYSADMIN 은 제외합니다.
2. 메뉴 조건은 폴더 하위 트리에 메뉴가 있는 오브젝트만 남깁니다(`CommPermMngQuery.objectIdsUnderFolder` :32).
3. 오브젝트 조건은 ID·이름, 코드 조건은 BTN·POPUP 토큰에 부분 일치합니다. 대소문자는 무시합니다.
4. `showEmpty=Y` 이고 역할이 있으면 퍼미션 없는 오브젝트를 `HAS_PERM=N` 줄로 추가합니다. 이때 코드 조건은 오브젝트 허용 값에서 찾습니다.
5. 정렬 = ROLE_ID → 메뉴 트리 순서(메뉴 없는 오브젝트는 뒤) → OBJECT_ID. 화면은 한 페이지 200줄(`PAGE_SIZE` page.tsx:56), 서버 상한은 1000줄입니다.

- 받는 사람 수는 사용 중인 그룹·역할만 집계합니다. 개인 소속(기간 안)과 팀 표준 소속을 합치고 휴직·퇴직자는 제외합니다(`CommPermQueryRepository.RECIPIENTS_SQL`).

## 데이터

### TB_MCM_SEC_ROLE_PERM 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 사용처 |
|---|---|---|---|
| `ROLE_ID` PK | 역할 | 30 | FK → TB_MCM_SEC_ROLE |
| `OBJECT_ID` PK | 오브젝트 | 50 | FK → TB_MCM_SEC_OBJ |
| `BTN_PERM` | 버튼 권한 | 1000, NOT NULL | 효과 계산(계산) |
| `POPUP_PERM` | 팝업 권한 | 1000 | 효과 계산(계산) |
| `AI_PERM` | AI 권한 | 1000 | AI 효과 계산. NULL = AI 가 이 오브젝트의 버튼을 누르지 않음 |
| `DATA_PERM` | 데이터 권한 | 1000 | 표시만, 계산에 사용 안 함 |

- 길이 근거: `V20__perm_model.sql`(표 생성), `V45__role_perm_ai_perm.sql`(`AI_PERM` 추가), `entity/SecRolePerm.java`. 서버 `MAX_VALUE_LEN` :69 도 1000 입니다.
- `V45` 는 기존 행의 `AI_PERM` 을 `BTN_PERM` + `POPUP_PERM` 으로 채웠습니다. 배포 직후 AI 동작은 사람 버튼 권한과 같습니다.
- FK 에 ON DELETE 가 없습니다. 역할·오브젝트를 삭제할 때는 각 화면 서비스가 퍼미션을 먼저 검사합니다(D19).
- 이전 `TB_MCM_SEC_PERM` 은 남아 있지만 조회·저장 모두 하지 않습니다(D10). 데이터 이관은 `V21__perm_model_backfill.sql` 에서 합니다.

## AI 권한

AI 도우미가 사용자 대신 누를 수 있는 버튼을 역할 × 오브젝트 단위로 정합니다(D48). 사람 버튼 권한과 별도입니다.

### 값 규칙

- 저장 위치 = `TB_MCM_SEC_ROLE_PERM.AI_PERM`(action 코드 쉼표 목록). NULL = AI 는 이 오브젝트의 버튼을 누르지 않습니다.
- 값은 늘 그 줄의 BTN ∪ POPUP 안입니다. 밖 값은 저장 시 제외합니다(오류 아님).
- 화면 연동: 버튼·팝업을 새로 켜면 AI 에 추가하고, 끄면 AI 에서 제거합니다. 조회 시 있던 값을 다시 켜면 조회 시 AI 상태로 되돌립니다(`setCodes`·`linkAi` perm-chips.ts:175·:126).
- [만들기]·[조회만으로 만들기] = AI 도 조회 버튼, [오브젝트 값 모두로 만들기] = AI 도 BTN ∪ POPUP 전부(`makeValue` perm-chips.ts:194).
- 목록 「AI 권한」 열의 칸 키는 `__aiCell`(예 `find,send (AI 끔: save)`)입니다. 버튼만 바뀌어도 칸 값이 바뀌어 칩을 다시 그립니다(`aiCellText` perm-chips.ts:361).
- 사용자 AI 권한은 역할 합집합입니다. 한 화면에서 AI [저장]을 막으려면 그 화면을 가진 모든 역할에서 `save` 를 꺼야 합니다.
- 계산: `PermEvaluator.aiActionsOfUser` → `PermResolver.aiActionsOf`(`security/perm/`). SYSADMIN 은 퍼미션 행 없이 효과 전부입니다.

### 적용 위치

1. `myButtonEndpoints`(`SecUserService.getMyButtonEndpoints`)가 행마다 `aiYn`(Y·N)을 반환합니다. 와일드카드 행(SYSADMIN)과 이전 계산 경로는 늘 `Y` 입니다.
2. 화면 공통 `canDoAiButton`(`shared/src/portal-shell/use-user-button-rbac.ts`): objId 없음 → 허용, SYSADMIN → 허용, 불러오는 중 → 거절, 그 밖 = 일치 행이 있고 `aiYn ≠ N`. `aiYn` 이 없으면 `Y` 로 판정합니다(이전 서버 호환).
3. `PageLayout` 머리 단추마다 `aiDenied` 를 계산해 화면 조작 등록소(`shared/src/screen-ops/useScreenActions.ts`)에 전달합니다. 사람 단추 모양·비활성은 바뀌지 않습니다.
4. 등록소는 그 단추를 `disabled: true`·`disabledBy: "AI 권한"` 으로 등록합니다. 사람 권한 막힘(`"권한"`)이 먼저입니다. `findButton`·`waitButton`·`pressButton`·`newForm`·`addRow` 가 `AI 권한이 없어 누를 수 없습니다. 직접 눌러 주세요.` 로 거절합니다(`screen-ops/ai-denied.ts`·`session.ts`).
5. AI 채팅창은 단추 목록에 `(막힘: AI 권한)` 을 표시하고(`m-mcm/lib/ai-panel/screen-text.ts`), 누르기 요청을 확인 카드 전에 거절합니다(`code-runner.ts`). 지침(`AiPanelPrompt.java`)은 그 단추를 누르지 않고 사용자에게 직접 누르라고 안내하게 합니다.

### 알려진 한계

- 막는 곳은 화면 공통 부품뿐입니다. 서버 API 권한 검사는 바뀌지 않았습니다. AI 가 작성한 코드는 격리 실행 환경(`@dk-oasis/shared/code-sandbox`)에서 실행되어 서버를 직접 호출하지 못합니다.
- `PageLayout` 머리 단추만 대상입니다. `GridPanel` 머리·행 단추(`GridButton`), 공통 `Button` 본문 단추, 행 더블클릭은 AI 권한을 확인하지 않습니다.
- 조회 영역 조회(`session.search`)는 `SearchArea` 의 조회 함수를 호출합니다. 머리 [조회] 단추의 AI 권한을 끄더라도 AI 조회는 막히지 않습니다.
- 버튼 권한은 포털이 사용자별로 한 번 조회해 보관합니다. 저장 전부터 열려 있던 포털은 새로 고쳐야 새 AI 권한이 반영됩니다.

## 장애 대응

### 증상별 볼 순서

1. 칩을 켤 수 없다 → 퍼미션 없는 줄(`HAS_PERM=N`)이거나 오브젝트 허용 값에 그 코드가 없습니다. OBJECT 관리에서 허용 값을 확인하세요.
2. [만들기]가 비활성 상태다 → `OBJ_READ_PERM` 이 비어 있습니다. 「조회만」 판정 규칙에 맞는 코드가 오브젝트에 없습니다.
3. 저장 후에도 사용자에게 403 → 캐시를 확인하세요. 저장 이벤트로 캐시가 비워지지만, 다른 인스턴스는 캐시 수명(최대 10분)이 지나야 반영됩니다.
4. 「받는 사람」 수가 예상과 다르다 → 그룹·역할 USE_TP, 소속 기간, 인사 상태(LEAVE·RETIRED)를 확인하세요.
5. AI 권한을 껐는데 AI 가 누른다 → 그 사용자의 다른 역할 `AI_PERM` 을 확인하세요. `myButtonEndpoints` 응답의 `aiYn` 을 확인하고, 포털을 새로 고쳤는지 확인하세요. 대상 단추가 `PageLayout` 머리 단추인지도 확인하세요.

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

- **「조회만」 규칙 설명**: 서버는 `Lov` 로 끝나는 코드도 조회로 판정합니다(`PermTokens.java:86`). 사용자 도움말(`user.md:204`)은 이 경우를 설명하지 않습니다.
- **빈 목록 문구**: 역할을 선택하면 「퍼미션 없는 오브젝트도」를 이미 켰어도 `…를 켜면 만들 수 있습니다.` 가 표시됩니다(`page.tsx:699` 는 `showEmpty` 를 확인하지 않음).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/csa/commPermMng/page.tsx` | 조회조건·목록·저장 |
| 화면 | `…/commPermMng/PermOnePane.tsx` · `PermChips.tsx` | 오른쪽 상세, 칩, 코드 입력 검사 |
| 공용 화면 | `src/frontend/m-mcm/page-components/_common/code-labels.ts` | 버튼 권한 이름(`BTN_PERM_LABEL`·`btnPermLabel`) |
| 화면 | `…/commPermMng/perm-chips.ts` | 변경 건·저장 줄·삭제 확인 계산 |
| 화면 | `…/commPermMng/api.ts` · `types.ts` · `role-filter.ts` | 호출, 계약, 역할 선택 |
| 서비스 | `src/backend/mcm/api/src/main/resources/services/csa/commPermMng/commPermMng.bpmn` | action 분기 |
| 서비스 | `src/backend/mcm-core/…/csa/commPermMng/service/CommPermMngService.java` | 조회·저장·검사 |
| 서비스 | `…/csa/commPermMng/query/CommPermMngQuery.java` · `…/repository/CommPermQueryRepository.java` | 폴더·메뉴·받는 사람 SQL |
| 권한 | `…/csa/commPerm/SysadminGuard.java` · `…/security/perm/PermTokens.java` | SYSADMIN 전용 오브젝트, 토큰·조회만 규칙 |
| 모델 | `…/mcm/entity/SecRolePerm.java` | 테이블 매핑 |
| AI 권한 | `…/csa/commPermBench/service/PermAiRules.java` · `…/security/perm/impl/PermEvaluator.java` · `shared/src/screen-ops/ai-denied.ts` | AI 값 규칙, AI 효과 계산, 거절 문구 |
| 시험 | `mcm-core/src/test/…/csa/commPermMng/service/CommPermMngServiceTest.java` · `perm-chips.test.ts` · `role-filter.test.ts` | 조회·저장 규칙, 칩 계산 |
