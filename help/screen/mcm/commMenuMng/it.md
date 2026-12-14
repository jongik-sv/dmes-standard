---
이름: 메뉴 관리 처리 흐름·저장 규칙
설명: 메뉴·메뉴 폴더 저장 규칙, 메뉴 ID 자동 부여, 장애 대응을 설명합니다
찾는 말: [메뉴 저장 규칙, 메뉴 ID 자동 부여, 메뉴 순서, MENU_SEQ, 메뉴 폴더 삭제, 같은 폴더에 이 화면이 이미 있습니다, 모듈 폴더, FORM_URL 고정, MenuChangedEvent, MenuCatalog, 사이드바에 메뉴 안 보임]
---

# 메뉴 관리 IT 담당자 안내

메뉴 관리 화면의 저장 규칙, 처리 흐름, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 메뉴 관리 · `mcm:csa/commMenuMng` · 메뉴 공통관리 > 권한관리(cmc) |
| OASIS 서비스 | `/api/mcm/oasis/commMenuMng/{action}` |
| 동작 | `search` · `searchMenuGrp` · `save` · `searchObj` · `commonList` · `searchUnplacedObj` · `searchCmMenuFld` · `saveCmMenuFld` · `cancel`(화면 버튼 키, 서버 호출 없음) |
| BPMN | `src/backend/mcm/api/src/main/resources/services/csa/commMenuMng/commMenuMng.bpmn` |
| 서비스 빈 | `commMenuMngService` → `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commMenuMng/service/CommMenuMngService.java` |
| SQL | `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/repository/SecMenuNativeRepository.java`(모듈 공용 native SQL) |
| 주 테이블(저장) | `MCMAPUSER.TB_MCM_SEC_MENU`(화면 메뉴 줄) · `TB_MCM_SEC_MENU_FLD`(메뉴 폴더) |
| 함께 쓰는 테이블 | `TB_MCM_SEC_OBJ` — 조회, 저장 때 `FORM_URL` 만 수정 |
| 트랜잭션 | BPMN 한 번 = 트랜잭션 한 번(OASIS `SpringTransactionHandler`). 서비스에 `@Transactional` 없음(:52) |
| 줄 번호 기준 | `f33407534` |

## 업무 목적

- 포털 사이드바 메뉴 트리를 정합니다. 대상은 폴더 구조, 화면 메뉴 줄, 순서, 이름, 표시 여부입니다.
- 트리는 두 테이블로 나뉩니다.
  - 폴더 = `TB_MCM_SEC_MENU_FLD`. 최상위(부모 없음)가 모듈 폴더, 그 아래가 그룹 폴더입니다.
  - 화면 메뉴 줄 = `TB_MCM_SEC_MENU`. 항상 그룹 폴더 아래에 위치합니다(`PARENT_MENU_ID`).
- 메뉴 줄은 OBJECT 를 참조만 합니다. 화면 등록·허용 값은 OBJECT 관리가, 조회 권한은 역할·권한 작업대가 담당합니다.
- 메뉴 셋(`MENU_TP`)으로 웹(WEB)·모바일(MOBIL) 메뉴를 나눕니다. NULL 은 WEB 입니다.
- 한 OBJECT 를 여러 폴더·여러 셋에 배치할 수 있습니다. 같은 셋·같은 폴더에는 한 번만 배치할 수 있습니다.

### 누가 언제 쓰나

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 새 화면 배포 | OBJECT 를 그룹 폴더에 배치 | 권한 작업대에서 역할에 퍼미션 |
| 메뉴 개편 | 순서·폴더 이동, 이름 변경 | - |
| 화면 폐기 | 메뉴 줄 숨기기 또는 삭제 | OBJECT 관리 |
| 새 업무 묶음 | [필드 관리]에서 폴더 추가 | - |

- 권한 작업대의 「폴더 편집」 창도 이 화면의 `saveCmMenuFld` 를 호출합니다(`FolderEditModal.tsx` 공유).

## 핵심 규칙

### 메뉴 줄 저장 규칙

`saveCmMenu` :203 이 아래 규칙을 적용합니다.

- 상위 폴더는 필수입니다. 빈 값이면 거절합니다. 예전에는 자기참조로 저장되어 트리와 화면 어디에서도 수정할 수 없는 줄이 생겼습니다(2026-09-04).
- 새 줄이거나 상위 폴더를 바꾼 줄은 모듈 폴더에 둘 수 없습니다.
- 새 줄이거나 OBJECT 를 바꾼 줄은 POPUP·SUB·WIDGET 유형 OBJECT 를 참조할 수 없습니다.
- 저장 후 상태에서 같은 셋·같은 폴더·같은 OBJECT 줄이 둘이면 저장 전체를 거절합니다. DB 제약은 없고 애플리케이션만 검사합니다.
- 새 줄의 `MENU_ID` 가 이미 있으면 거절합니다. 기존 줄을 덮어쓰지 않습니다.
- 이미 그렇게 배치된 옛 줄은 다른 칸을 수정할 수 있습니다. 삭제도 허용합니다.
- 한 줄이라도 거절되면 같은 요청의 다른 줄도 모두 되돌립니다.

### 메뉴 ID 자동 부여

`MENU_ID` 가 빈 새 줄은 `assignMenuId` :549 가 ID 를 결정합니다.

```text
1순위 = OBJECT_ID
2순위 = OBJECT_ID + "_" + MENU_TP        (MENU_TP 가 비면 WEB)
3순위 = 2순위 + "_2", "_3" … "_999"
조건  = 30자 이하 · DB 에 없음 · 같은 요청에서 안 씀
```

- 후보가 30자를 넘거나 999를 넘으면 거절합니다. 이 경우에만 직접 입력해야 합니다.

### 순서 규칙

- 형제 순서 = 같은 부모 안 `MENU_SEQ`(숫자) → `MENU_ID` 입니다(`mcm.menu.MenuOrder`). `FULL_SEQ` 는 V23 에서 삭제했습니다.
- 서버는 `MENU_SEQ` 를 앞에 0을 채워 8자리로 저장합니다(`lpad8` :639). 숫자 검사는 화면이 담당합니다.
- 화면에서 끌어 놓으면 순서를 10 단위로 다시 매깁니다(`menu-order.ts` `SEQ_STEP`).

### 폴더 저장 규칙

`saveCmMenuFld` :445 가 아래 규칙을 적용합니다.

- 화면 메뉴 줄이 남은 폴더는 삭제할 수 없습니다. 저장을 시작하기 전에 검사합니다.
- 하위 폴더가 남은 폴더는 삭제할 수 없습니다.
- `MENU_VIEW_YN` 은 'N' 만 미표시입니다. NULL·빈 값·다른 값은 'Y' 로 저장합니다. 수정 요청에 칸이 없으면 DB 값을 유지합니다.

## 처리 흐름

action `save` 는 `saveCmMenu` :203 을 호출하며, 흐름은 아래와 같습니다.

```mermaid
flowchart TD
  A["저장 요청<br/>변경 줄만, rowStatus"] --> P1["P-01 화면 검사<br/>필수 4칸·상위 폴더"]
  P1 --> P2["P-02 FORM_URL 먼저 고정"]
  P2 --> P3["P-03 같은 자리 중복 검사<br/>DUPLICATE_DATA"]
  P3 --> P4["P-04 새 줄 MENU_ID 자동 부여"]
  P4 --> S{"rowStatus"}
  S -->|삭제| P5["P-05 메뉴 줄 삭제"]
  S -->|추가·수정| P6["P-06 줄 검사·저장<br/>TB_MCM_SEC_MENU"]
  P5 --> P7["P-07 FORM_URL 다시 고정<br/>MenuChangedEvent"]
  P6 --> P7
  P7 --> P8["P-08 다시 조회해 응답"]
  P3 -. 거절 .-> X["BusinessException<br/>트랜잭션 전체 롤백"]
  P4 -. 거절 .-> X
  P6 -. 거절 .-> X
```

- 폴더 저장(`saveCmMenuFld`)은 P-09-P-11 에서 설명합니다.

## 로직 상세

- 줄 번호는 `f33407534` 기준입니다.
- 「소스」 줄의 줄 번호만 적은 것은 `CommMenuMngService.java` 의 줄입니다. 「repo」 는 `SecMenuNativeRepository.java` 입니다.

### 메뉴 저장 검사 P-01-P-04

<details open>
<summary>**P-01** 화면 저장 전 검사</summary>

- **입력**: 상태가 있는 줄 중 삭제가 아닌 줄
- **처리**:
  1. 바뀐 줄이 없으면 `저장할 데이터가 없습니다.`
  2. `MENU_ID`(새 줄 제외)·`MENU_SEQ`·`MENU_NM`·`OBJECT_ID` 빈 값 → `… 는 필수 입력입니다.`
  3. 상위 폴더가 빈 값이거나 자기 `MENU_ID` 와 같으면 거절
  4. `저장하시겠습니까?` 확인
- **출력**: 줄마다 `rowStatus` 를 붙여 `grids.master.rows` 로 보냅니다
- **소스**: `page.tsx` `handleSave` :1089
</details>

<details open>
<summary>**P-02** OBJECT 화면 코드 경로 먼저 고정</summary>

- **입력**: 없음(DB 상태)
- **처리**: `FORM_URL` 이 비었거나 `/` 가 없는 내부 OBJECT 중 메뉴 줄이 있는 OBJECT 에 `MIN(PARENT_MENU_ID || '/' || OBJECT_ID)` 를 저장합니다. 외부 OBJECT 는 변경하지 않습니다
- **왜**: 폴더를 옮기기 전에 옛 경로를 고정해야 즐겨찾기·사용 통계의 옛 키가 계속 일치하고 화면이 열립니다
- **출력**: 수정한 OBJECT 수(이벤트 판정에 사용)
- **소스**: :205 · repo `backfillObjectFormUrl` :445
</details>

<details>
<summary>**P-03** 같은 셋·폴더·OBJECT 중복 검사</summary>

- **입력**: 추가·수정 줄의 (셋, 폴더, OBJECT_ID). 폴더·OBJECT 가 빈 줄은 검사하지 않습니다
- **처리**: 자리마다 요청 안 개수 + DB 에 있는 줄 수(이 요청이 수정하거나 삭제하는 `MENU_ID` 는 제외)를 집계합니다
- **예외**: 2 이상 → `DUPLICATE_DATA` `같은 폴더에 이 화면이 이미 있습니다 (메뉴 셋=…, 폴더=…, OBJECT_ID=…)`
- **소스**: `rejectDuplicatePlaces` :585 · repo `findMenuIdsAtPlace` :401
</details>

<details>
<summary>**P-04** 새 줄 MENU_ID 자동 부여</summary>

- **입력**: 상태 `inserted`·`C` 이고 `MENU_ID` 가 빈 줄
- **처리**: 「메뉴 ID 자동 부여」 규칙대로 결정합니다
- **예외**: OBJECT 없음 → `MENU_ID 가 비어 있고 OBJECT 도 지정되지 않아 …`. 후보 초과 → `MENU_ID 를 자동으로 정하지 못했습니다 …`
- **예외(이어서)**: 다른 상태의 빈 `MENU_ID` 줄은 경고 로그만 남기고 건너뜁니다(:233-236)
- **소스**: :227-231 · `assignMenuId` :549 · `isFreeMenuId` :629
</details>

### 메뉴 저장 P-05-P-08

<details>
<summary>**P-05** 메뉴 줄 삭제</summary>

- **입력**: 상태 `deleted`·`D` 줄
- **처리**: `MENU_ID` 가 있으면 삭제합니다. 없으면 오류 없이 건너뜁니다
- **출력**: `TB_MCM_SEC_MENU` 1행 삭제. OBJECT·퍼미션은 변경하지 않습니다
- **소스**: :238-242
</details>

<details>
<summary>**P-06** 추가·수정 줄 검사와 저장</summary>

- **입력**: 상태 `inserted`·`C`·`updated`·`U` 줄
- **처리**:
  1. `findById` 로 조회하고 없으면 새 entity. 새 줄인데 이미 있으면 거절
  2. 새 줄이거나 OBJECT 를 바꿨으면 OBJECT 유형 검사
  3. 모든 칸을 복사합니다. `MENU_SEQ` 는 8자리 0 채움
  4. 새 줄 유효 기간 기본값: 개시 = 현재 시각, 기한 = 9999-12-31 00:00
  5. 상위 폴더 필수, 새 줄이거나 폴더를 바꿨으면 모듈 폴더 검사
- **출력**: `TB_MCM_SEC_MENU` upsert. 감사 9칸은 `McmAuditListener` 가 채웁니다
- **예외**: `MENU_ID='…' 는 이미 존재합니다 (중복 등록 불가).` · `팝업·도구 위젯·화면 안 기능은 메뉴에 넣을 수 없습니다 (OBJECT_ID=…)` · `상위 폴더가 지정되지 않았습니다 …` · `모듈 폴더에는 메뉴를 바로 둘 수 없습니다. 아래 폴더를 고르세요 …`
- **소스**: :243-307 · `END_OF_TIME` :80 · `MODULE_FOLDER_MESSAGE` :573 · repo `isModuleFolder` :583 · `entity/SecObjType.java`
</details>

<details>
<summary>**P-07** FORM_URL 다시 고정·캐시 무효화</summary>

- **입력**: 저장 행 수와 P-02 에서 수정한 수
- **처리**: `flush` 후 P-02 를 한 번 더 호출합니다(새로 배치된 OBJECT 대상). 둘 중 하나라도 0보다 크면 `MenuChangedEvent(MENU)` 를 발행합니다
- **출력**: `MenuCatalog`(메뉴·OBJECT 전수 캐시)와 `PermBenchMenuCache` 를 비웁니다. 발행 즉시 한 번, 트랜잭션이 끝난 후 한 번 더 비웁니다
- **소스**: :314-320 · `common/event/MenuChangedEvent.java`
</details>

<details>
<summary>**P-08** 다시 조회해 응답</summary>

- **입력**: 없음
- **처리**: 조건 없이 전체 메뉴 줄을 다시 조회합니다
- **출력**: `cnt_merge`(저장 행 수) · `ds_menuList`
- **화면**: `n건 저장되었습니다.` 를 표시하고 `permChange.notify()` 로 권한 작업대·역할 관리·OBJECT 관리에 알립니다. 응답 목록은 사용하지 않고 마지막 조회조건(셋·트리 폴더)으로 다시 조회합니다
- **소스**: :323-327 · `page.tsx` `handleSave` :1151-1159
</details>

### 폴더 저장 P-09-P-11

<details>
<summary>**P-09** 폴더 삭제 전 검사</summary>

- **입력**: `nativeeditor_status` 가 `deleted`·`D` 인 폴더 줄
- **처리**: 폴더 바로 아래의 화면 메뉴 줄 수를 집계합니다. 저장을 시작하기 전에 모든 줄을 검사합니다
- **예외**: `폴더 안에 메뉴가 n개 있어 지울 수 없습니다. 메뉴를 먼저 옮기거나 지우세요. (MENU_ID=…)`
- **소스**: :449-458 · repo `countScreenMenusInFolder` :593
</details>

<details>
<summary>**P-10** 폴더 줄 쓰기</summary>

- **입력**: 창의 모든 줄(`folderSaveRow`). 상태가 빈 줄은 건너뜁니다
- **처리**:
  1. 추가(`inserted`·`I`): `MENU_SEQ`·`MENU_NM` 필수, 8자리 0 채움, 표시 여부 정규화 후 INSERT
  2. 수정(`updated`·`U`): 같은 필수 검사 후 UPDATE. 없는 `MENU_ID` 면 0건, 경고 로그
  3. 삭제: 하위 폴더가 있으면 거절, 없으면 DELETE
- **예외**: `MENU_SEQ 는 필수입니다 …` · `MENU_ID='…' INSERT 실패: …`(PK 중복 등) · `MENU_ID='…' 는 하위 폴더 n 건이 있어 삭제 불가합니다.`
- **소스**: :459-499 · repo `insertMenuFld` :540 · `updateMenuFld` :562 · `deleteMenuFld` :602 · 화면 `menu-folder.ts`
</details>

<details>
<summary>**P-11** 폴더 이벤트·응답</summary>

- **처리**: 추가·수정·삭제 건수의 합이 0보다 크면 `MenuChangedEvent(MENU_FOLDER)` 를 발행합니다
- **출력**: `cnt_insert`·`cnt_update`·`cnt_delete`·`ds_menuFldList`
- **화면**: `저장 완료 (insert=n / update=n / delete=n)` 를 표시하고 `searchMenuGrp` 로 왼쪽 트리를 다시 그립니다. 확인 창은 없습니다
- **소스**: :502-515 · `page.tsx` `handleFldSave` :1327
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| `search` | `searchCmMenu` :116 | SEC_MENU, SEC_OBJ(이름), SEC_MENU_FLD | 메뉴 줄과 폴더 트리를 함께 반환합니다. 트리 폴더를 선택하면 하위 폴더 전체(재귀 WITH)의 줄만. 메뉴 ID 는 대소문자 무시 부분 일치, 메뉴 명은 부분 일치 |
| `searchMenuGrp` | `searchMenuGrp` :146 | SEC_MENU_FLD | 폴더 트리(최상위부터 재귀, 경로 순). 화면을 열 때·폴더 저장 후 |
| `searchObj` | `searchObj` :342 | SEC_OBJ | 선택한 메뉴 줄의 「오브젝트 정보」 |
| `commonList` | `commonList` :362 | SEC_OBJ | 「OBJECT 검색」 팝업. 사용 중이고 메뉴에 배치할 수 있는 유형만 |
| `searchUnplacedObj` | `searchUnplacedObj` :381 | SEC_OBJ, SEC_MENU | 그 셋에 아직 없는 OBJECT. `chkPLACED=Y` 이면 이미 배치된 OBJECT 도 반환하고 `PLACE_CNT` 를 집계합니다 |
| `searchCmMenuFld` | `searchCmMenuFld` :399 | SEC_MENU_FLD | 「메뉴 필드 관리」 창. 트리 밖(부모를 못 찾은) 폴더는 맨 뒤 |

- 「메뉴에 넣을 수 있는 유형」 = `OBJECT_TYPE` 이 NULL 이거나 POPUP·SUB·WIDGET 이 아닌 유형(repo `MENU_PLACEABLE_OBJ` :59).
- 화면은 메뉴 줄을 폴더 트리 순서 → `MENU_SEQ` 로 다시 정렬해 표시합니다(`menu-order.ts` `sortMenuRows`).

## 데이터

### TB_MCM_SEC_MENU 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 화면 제한 | 사용처 |
|---|---|---|---|---|
| `MENU_ID` PK | 메뉴 ID | 30 | 30 | 새 줄만 입력, 비우면 자동 |
| `MENU_SEQ` | 메뉴 순서 | 30 | 숫자 8 | 형제 순서, 8자리 0 채움 |
| `MENU_NM` | 메뉴명 | 300 | 300 | 사이드바 이름 |
| `MENU_DESC` | 메뉴 설명 | 1000 | 1000 | - |
| `MENU_TP` | 메뉴 셋 | 10 | 콤보 | WEB·MOBIL, NULL = WEB |
| `OBJECT_ID` | OBJECT ID | 50 | 50 | 권한·화면 코드 경로 |
| `USE_TP` | 사용 여부 | 1 | 콤보 | 'Y' 만 사이드바에 표시 |
| `MENU_VIEW_YN` | 표시 여부 | 1 | 콤보 | 'N' 이면 숨김 |
| `PARENT_MENU_ID` | 상위 폴더 | 30 | 콤보 | 그룹 폴더 ID |
| `START_ACTIVE_DATE` · `END_ACTIVE_DATE` | 유효개시일·기한일 | timestamp(6) | 날짜 | 저장만 함(확인 필요 참고) |
| `MENU_PARAM1`-`3` | PARAM1-3 | 300 | 300 | 메뉴 추가 값 |

- 길이 근거: `V1__baseline.sql:227-253`, `entity/SecMenu.java`. 화면 제한은 `page.tsx` 상세 폼(:1817-1982).
- 화면은 저장 값 대신 이름을 표시합니다. 저장 값(Y·N, WEB·MOBIL, SCREEN 등)은 바뀌지 않습니다.
  - 사용 여부: MDM 마스터 코드 `USE_YN` 의 이름. 조회 중이거나 실패하면 사용·미사용(`m-mcm/page-components/_common/use-yn.ts` `useUseYnOptions`, `code-labels.ts` `USE_YN_FALLBACK`)
  - 메뉴 셋·표시 여부·OBJECT TYPE: `_common/code-labels.ts` 공통 상수(`MENU_SET_OPTIONS`·`MENU_VIEW_YN_LABEL`·`objectTypeLabel`). OBJECT 관리와 같은 이름입니다

### TB_MCM_SEC_MENU_FLD 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 사용처 |
|---|---|---|---|
| `MENU_ID` PK | MENU_ID | 30 | 폴더 ID. 새 줄만 입력 |
| `MENU_SEQ` | MENU_SEQ | 30 | 형제 순서, 숫자 8자리 |
| `MENU_NM` | MENU_NM | 100 | 폴더 이름 |
| `PARENT_MENU_ID` | PARENT_MENU_ID | 30 | 비면 모듈 폴더 |
| `MENU_VIEW_YN` | 표시 여부 | 1 | 'N' 이면 사이드바에서 숨김 |
| `USE_TP` · `MENU_TP` · `BIZ_SYSTEM_CODE` | 없음 | 1 · 20 · 10 | 이 화면은 사용하지 않음. 사이드바는 `USE_TP='N'` 폴더를 제외 |

- 길이 근거: `V1__baseline.sql:1008-1019`. 폴더는 entity 없이 native SQL 로만 저장합니다.

## 런타임

1. 사이드바는 `secUser` 의 내 메뉴(`SecUserService.getMyMenus`)로 그립니다.
2. 메뉴 줄은 `MenuCatalog` 스냅샷에서 `USE_TP='Y'` 이고 해당 셋에 속한 줄만 선택합니다.
3. 조회 권한이 있는 OBJECT(`ScreenVisibility`)를 참조하는 줄만 남깁니다. 메뉴에 배치해도 퍼미션이 없으면 표시되지 않습니다.
4. 폴더는 표시되는 줄의 상위 폴더만 반환합니다. `MENU_VIEW_YN='N'` 은 `hiddenYn=Y` 로 반환합니다.
5. 화면 코드 경로는 OBJECT 의 `FORM_URL` 입니다. 비었거나 `/` 가 없으면 `PARENT_MENU_ID/OBJECT_ID` 를 대신 사용합니다(`mcm.menu.MenuCodePath`).

- 캐시 수명: `MenuCatalog`·`PermBenchMenuCache` 5분. 저장 이벤트로 바로 비워지지만 다른 인스턴스는 수명이 지나야 반영됩니다.
- DB 를 SQL 로 직접 수정하면 이벤트가 발행되지 않습니다. 5분 후 반영됩니다.
- 화면 버튼 숨김은 `PageLayout` 의 `objId`+`action` 을 기준으로 합니다. 실제 요청 거절은 서버 필터가 담당합니다.

## 처음 값과 배포

- 메뉴·폴더 처음 값은 기동 시더(`mcm/api/…/init/seed/McmMenuSeeder.java` · `MdmMenuSeeder.java` · `ModuleMenuSeeder.java`)가 추가합니다. 마지막에 `MenuFinalizer` 가 FORM_URL 을 고정하고 `DataInitializer` 가 `MenuChangedEvent(SEED)` 를 발행합니다.
- 허용 값: `scripts/perm/obj-perm.generated.json` = BPMN 분기 8개 ∪ `rest-supplement.json` 의 `cancel`.
- 메뉴 위치를 바꾸는 배포는 Flyway 로 합니다. 예를 들어 V38 은 권한관리 폴더(cmc)를 만들고 화면 9개를 이동했습니다.

### 관련 Flyway

위치: `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser`

| 파일 | 내용 |
|---|---|
| `V1__baseline.sql` | 두 테이블 생성 |
| `V22__backfill_obj_form_url.sql` | OBJECT `FORM_URL` 고정(P-02 와 같은 문장) |
| `V23__drop_menu_full_seq.sql` | `FULL_SEQ` 칸 삭제. 앱 먼저 배포 |
| `V38__perm_menu_folder.sql` | 권한관리 폴더 신설, 화면 9개 이동 |
| `V35`·`V36`·`V39`·`V40` | 화면별 메뉴 줄 추가·수정 |

## 장애 대응

### 메뉴가 사이드바에 안 보일 때

1. 메뉴 줄의 셋이 맞는지(웹은 WEB 또는 빈 값) 확인하세요.
2. 사용 여부가 사용, 표시 여부가 표시인지 확인하세요. 폴더의 표시 여부도 확인하세요.
3. 상위 폴더가 그룹 폴더이고 트리에 연결되어 있는지 확인하세요.
4. 그 사용자에게 OBJECT 퍼미션이 있는지 권한 작업대에서 확인하세요.
5. 메뉴는 표시되는데 화면이 열리지 않으면 OBJECT 관리에서 `FORM_URL` 을 확인하세요.
6. 방금 변경했다면 캐시를 확인하세요. 다른 인스턴스는 최대 5분이 걸립니다.

### 저장 거절 문구

| 문구 | 원인 | 조치 |
|---|---|---|
| `같은 폴더에 이 화면이 이미 있습니다` | 같은 셋·폴더·OBJECT 두 줄 | 기존 줄을 사용 |
| `모듈 폴더에는 메뉴를 바로 둘 수 없습니다` | 상위 폴더가 최상위 | 그룹 폴더 선택 |
| `팝업·도구 위젯·화면 안 기능은 메뉴에 넣을 수 없습니다` | OBJECT 유형 | SCREEN OBJECT 선택 |
| `MENU_ID='…' 는 이미 존재합니다` | 새 줄 ID 가 DB 에 있음 | ID 를 비워 자동 부여 |
| `MENU_ID 를 자동으로 정하지 못했습니다` | 후보 30자 초과 | ID 직접 입력 |
| `폴더 안에 메뉴가 n개 있어 지울 수 없습니다` | 폴더에 화면 줄 | 줄을 먼저 이동 |
| `… 하위 폴더 n 건이 있어 삭제 불가합니다.` | 하위 폴더 | 하위 폴더 먼저 처리 |

- 거절되면 요청 전체를 되돌립니다.
- 화면에 아무 반응이 없으면 응답 `meta.success=false` 를 확인하세요. `api.ts` `unwrapPayload` 가 오류 창으로 바꿉니다.

## 확인 필요

소스를 확인하면서 찾은 불일치입니다. 수정하지 않고 기록만 해 둡니다.

- **메뉴 줄 유효 기간**: 화면은 유효개시일·기한일을 입력받고 서버가 저장합니다(`CommMenuMngService.java:269-272`). 내 메뉴는 `USE_TP`·셋·권한만 필터링하고 기간은 확인하지 않습니다. 응답에도 날짜가 없습니다(`SecUserService.java:200-205`, :250-277). 따라서 기간이 지난 메뉴도 표시됩니다.
- **폴더 칸 길이**: 「메뉴 필드 관리」 창 그리드는 `MENU_ID`·`MENU_NM` 길이 제한이 없습니다(`page.tsx:1706-1708`). DB 는 30·100자입니다(`V1__baseline.sql:1009-1011`). 권한 작업대 창은 이름을 100자로 제한합니다(`FolderEditModal.tsx:110`). 길이를 넘으면 Oracle 오류가 `INSERT 실패: …` 로 표시될 것으로 보이나 실측하지 않았습니다.
- **폴더 상위 ID 검사 없음**: 창의 `PARENT_MENU_ID` 는 자유 입력입니다(`page.tsx:1709`). 서버는 존재하는 폴더인지, 자기 자신이나 순환 참조인지 확인하지 않습니다(`CommMenuMngService.java:470-492`, `SecMenuNativeRepository.java:562`). 잘못 입력하면 그 폴더와 하위 메뉴가 트리에서 사라집니다(트리는 최상위부터 재귀, :205).
- **`cancel` 보충 설명**: `rest-supplement.json:9` 의 note 는 「행 취소 버튼」이라고 설명합니다. 실제로는 [초기화] 버튼이 사용합니다(`page.tsx:1387`). [행취소]에는 action 키가 없습니다(:1483-1489).
- **창 [저장] 권한 표시**: 「메뉴 필드 관리」 창의 [저장]에 action 키가 없어 `saveCmMenuFld` 권한이 없어도 표시됩니다(`page.tsx:1765`). 서버는 요청을 거절합니다. 권한 작업대는 `canDoButton(…, "saveCmMenuFld")` 로 버튼을 숨깁니다(`commPermBench/page.tsx:273`).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/csa/commMenuMng/page.tsx` | 트리·목록·상세·두 팝업·저장 |
| 화면 | `…/commMenuMng/menu-order.ts` · `menu-drop.ts` | 끌어 놓기 순서·폴더 계산, 모듈 폴더 차단 |
| 화면 | `…/commMenuMng/menu-new-row.ts` · `menu-folder.ts` | 새 줄 기본값, 폴더 저장 줄·검사 |
| 화면 | `…/commMenuMng/FolderEditModal.tsx` | 권한 작업대 「폴더 편집」 창(공유) |
| 화면 | `…/commMenuMng/api.ts` | 8개 action 호출, 실패 판정 |
| 화면 | `src/frontend/m-mcm/page-components/_common/code-labels.ts` · `use-yn.ts` | 사용 여부·메뉴 셋·표시 여부·OBJECT TYPE 이름(OBJECT 관리와 공유) |
| 서비스 | `src/backend/mcm/api/src/main/resources/services/csa/commMenuMng/commMenuMng.bpmn` | action 분기 |
| 서비스 | `…/csa/commMenuMng/service/CommMenuMngService.java` | 조회·저장·검사 |
| SQL | `…/mcm/repository/SecMenuNativeRepository.java` | 트리 재귀, 폴더 저장, FORM_URL 고정 |
| 모델 | `…/mcm/entity/SecMenu.java` · `MenuSet.java` · `SecObjType.java` | 메뉴 줄, 셋, OBJECT 유형 |
| 런타임 | `…/mcm/menu/MenuCatalog.java` · `MenuCodePath.java` · `MenuOrder.java` · `security/service/SecUserService.java` | 캐시, 코드 경로, 순서, 내 메뉴 |
| 시험 | `mcm-core/src/test/…/csa/CommMenuMngMenuSetTest.java` · `mcm/api/src/test/…/menu/CommMenuMngMenuSetOasisTest.java` | 자동 ID, 중복 자리, 모듈 폴더, 폴더 삭제 |
| 시험 | `…/commMenuMng/menu-order.test.ts` · `menu-drop.test.ts` · `menu-new-row.test.ts` | 화면 계산 |
