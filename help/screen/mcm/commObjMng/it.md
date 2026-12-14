---
이름: OBJECT 관리 처리 흐름·권한 계산
설명: OBJECT 저장 규칙, 허용 값과 권한 계산, 403 대응을 설명합니다
찾는 말: [오브젝트 저장 규칙, 허용 값 계산, 권한 키, 403 원인, PERM_TOO_LONG, DUPLICATE_DATA, 오브젝트 삭제 거절, RoleChangedEvent, ObjPermCatalog, SYSTEM_CODE 권한 키]
---

# OBJECT 관리 IT 담당자 안내

OBJECT 관리 화면의 저장 규칙, 권한 계산, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- OBJECT 는 권한을 부여하는 단위입니다.
- 메뉴는 OBJECT 를 참조합니다. 역할 퍼미션은 OBJECT 의 허용 값 안에서만 유효합니다.
- 허용 값을 줄이면 저장하는 즉시 그 동작을 사용하던 모든 역할에서 그 동작이 함께 꺼집니다.

| 항목 | 내용 |
|---|---|
| 화면 | OBJECT 관리 · `mcm:csa/commObjMng` · 메뉴 시스템관리(csa) |
| OASIS 서비스 | `/api/mcm/oasis/commObjMng/{action}` |
| 동작 | `search` · `save` · `lov` · `searchSystemLov` · `searchObjPerm` · `searchObjMenu` · `cancel`(화면 버튼 키, 서버 호출 없음) |
| BPMN | `src/backend/mcm/api/src/main/resources/services/csa/commObjMng/commObjMng.bpmn` |
| 서비스 빈 | `commObjMngService` → `CommObjMngService.java` |
| 주 테이블 | `MCMAPUSER.TB_MCM_SEC_OBJ`(쓰기) |
| 함께 읽는 테이블 | `TB_MCM_SEC_ROLE_PERM` · `TB_MCM_SEC_MENU` · `TB_MCM_SEC_MENU_FLD` · `TB_MCM_SEC_ROLE_MAPPING`(삭제 때 SYSADMIN 행 동반 삭제) |
| 트랜잭션 | BPMN 한 번 = 트랜잭션 한 번(OASIS `SpringTransactionHandler`). 서비스에 `@Transactional` 없음 |
| 줄 번호 기준 | `f33407534` |

## 업무 목적

- 포털에서 사용하는 화면·팝업·화면 안 기능·도구 위젯을 OBJECT 로 등록합니다.
- OBJECT ID 가 곧 OASIS 서비스 이름이고 BPMN 프로세스 ID 입니다.
- OBJECT 마다 사용할 수 있는 동작의 상한(허용 값)을 정합니다.
  - 버튼 권한(BTN)은 BPMN 동작 이름입니다.
  - 팝업 권한(POPUP)은 그 화면에서 여는 팝업 동작입니다.
- 역할 퍼미션은 이 상한 안에서만 유효합니다. 퍼미션 부여는 권한 작업대·PERMISSION 관리가, 상한 설정은 이 화면이 담당합니다.
- 메뉴는 OBJECT 를 참조만 합니다. OBJECT 는 메뉴 정보를 갖지 않습니다(2026-11-26 결정).
- 현업 사용자에게 표시되는 화면 이름·설명도 여기서 정합니다. 권한 작업대가 이 이름을 사용합니다.

### 누가 언제 쓰나

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 새 화면 배포 | OBJECT 등록, FORM_URL·허용 값 입력 | 메뉴 관리 → 권한 작업대 |
| BPMN 에 동작 추가 | 허용 값에 코드 추가. 추가하지 않으면 SYSADMIN 도 403 | 권한 작업대에서 역할에 켬 |
| 기능 폐기 | 허용 값에서 코드 제거. 영향 건수 확인 | - |
| 화면 폐기 | 메뉴·퍼미션을 먼저 제거하고 OBJECT 삭제 | 메뉴 관리, 권한 작업대 |

## 핵심 규칙

### 계산 규칙

`PermResolver` 가 역할 × OBJECT 마다 계산합니다.

```text
효과      = (퍼미션.BTN ∩ OBJECT.BTN) ∪ (퍼미션.POPUP ∩ OBJECT.POPUP)
SYSADMIN = 사용 중 OBJECT 전부 × (OBJECT.BTN ∪ OBJECT.POPUP)   -- 퍼미션 행 없음(D13)
런타임 키 = lower(SYSTEM_CODE ?: mcm) / lower(OBJECT_ID) / action   (D26)
```

- 퍼미션 행은 수정하지 않고 교집합으로 범위를 줄입니다.
- USE_TP 가 Y 가 아니거나 유효 기간 밖이면 계산에서 제외합니다. 역할·그룹·OBJECT 모두 같은 규칙입니다.
- 런타임 키는 요청 URL `/api/{모듈}/oasis/{OBJECT_ID}/{action}` 과 비교합니다. 서비스 자리는 `oasis` 로 고정입니다.

### 저장 규칙

`CommObjMngService.saveCmObj` 가 아래 규칙을 적용합니다.

- 허용 값에서 코드를 제거해도 퍼미션 행은 수정하지 않습니다(D15). 교집합 계산으로 꺼지고, 코드를 다시 추가하면 다시 유효해집니다.
- 메뉴에 배치된 OBJECT 는 SCREEN 이외의 유형으로 바꿀 수 없습니다.
- 새 행의 OBJECT ID 가 이미 있으면 저장 전체를 거절합니다. 기존 행을 덮어쓰지 않습니다.
- 메뉴·역할 매핑·퍼미션이 하나라도 있으면 삭제를 거절합니다.
- 한 행이라도 거절되면 아무 행도 저장되지 않습니다.

### SYSTEM_CODE 를 바꾸면 키가 바뀝니다

- 예: `mcm` 을 `mdm` 으로 바꾸면 키가 `mdm/commobjmng/save` 가 됩니다.
- 화면이 계속 `/api/mcm/oasis/commObjMng/save` 를 호출하면 퍼미션이 있어도 403 이 발생합니다.
- SYSTEM_CODE 는 그 OBJECT 의 서비스가 실제로 배포된 모듈과 같아야 합니다.

## 저장 흐름

action `save` 는 `saveCmObj` :196 을 호출하며, 흐름은 아래와 같습니다.

- P-01-P-03 은 저장 전에 모든 행을 검사합니다. 하나라도 걸리면 아무것도 저장하지 않습니다.
- P-04-P-06 은 행마다 반복합니다. P-04 가 중간 행에서 거절하면 앞 행은 이미 저장된 상태이지만, 트랜잭션이 함께 되돌립니다.
- P-07·P-08 은 모든 행을 처리한 뒤 한 번 실행합니다.

```mermaid
flowchart TD
  A["저장 요청<br/>변경 행만"] --> P1["P-01 허용 값 정규화<br/>1000자 넘으면 PERM_TOO_LONG"]
  P1 --> P2["P-02 유형 검증·메뉴 배치 검사"]
  P2 --> P3["P-03 새 OBJECT ID 중복 검사<br/>DUPLICATE_DATA"]
  P3 --> S{"행 상태<br/>rowStatus"}
  S -->|삭제| P4["P-04 참조 검사<br/>메뉴·역할 매핑·퍼미션 수"]
  P4 -->|참조 0건| D["옛 매핑 동반 삭제<br/>OBJECT 삭제"]
  S -->|추가·수정| P5["P-05 추가·수정 저장<br/>TB_MCM_SEC_OBJ"]
  P5 --> P6["P-06 영향 모음<br/>뺀 코드·사용 안 함"]
  D --> P7["P-07 캐시 무효화 이벤트<br/>RoleChanged·MenuChanged"]
  P6 --> P7
  P7 --> P8["P-08 다시 조회해 응답<br/>cnt_merge·ds_main·impacts"]
  P1 -. 거절 .-> X["BusinessException<br/>트랜잭션 전체 롤백"]
  P2 -. 거절 .-> X
  P3 -. 거절 .-> X
  P4 -. 참조 있음 .-> X
```

## 로직 상세

- 줄 번호는 `f33407534` 기준입니다.
- 「소스」 줄의 줄 번호만 적은 것은 `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/csa/commObjMng/service/CommObjMngService.java` 의 줄입니다.

### 검증 P-01-P-03

<details open>
<summary>**P-01** 허용 값 정규화·길이 검증</summary>

- **입력**: 추가·수정 행의 `BTN_PERM`·`POPUP_PERM`·`DATA_PERM`. 요청에 칸이 없으면 기존 값을 유지합니다
- **처리**: `PermTokens.parse` 로 공백·중복을 제거한 후 쉼표로 다시 연결합니다. 빈 값은 NULL 입니다
- **출력**: 행 순서대로 정규화한 값 목록. P-05 가 사용합니다
- **예외**: 1000자 초과 → `PERM_TOO_LONG: BTN_PERM 1000자 초과 (n)`. 아무 행도 저장하지 않습니다
- **소스**: `validatePermTokens` :420 · `normalizeTokens` :524 · `PERM_MAX_LEN` :96 · `security/perm/PermTokens.java`
</details>

<details>
<summary>**P-02** OBJECT TYPE 검증·메뉴 배치 검사</summary>

- **입력**: 추가·수정 행의 `OBJECT_TYPE`
- **처리**: `SecObjType.parse` 는 대소문자·앞뒤 공백을 무시합니다. 빈 값과 옛 값 `WEB` 은 SCREEN 입니다. 메뉴가 1건 이상인 OBJECT 를 POPUP·SUB·WIDGET 으로 바꾸면 거절합니다
- **출력**: 행별 유형. 칸이 없는 수정 행은 저장된 유형을 유지하고, 새 행은 SCREEN 입니다
- **예외**: 정의되지 않은 값 → `OBJECT TYPE 은 SCREEN(메뉴 화면)·POPUP(팝업)·SUB(화면 안 기능)·WIDGET(도구 위젯) 중 하나여야 합니다`. 메뉴 있음 → `메뉴에 놓인 오브젝트는 … 으로 바꿀 수 없습니다`
- **소스**: `validateObjectTypes` :453 · `entity/SecObjType.java` · `SecObjRepository.countMenuByObjectId`
</details>

<details>
<summary>**P-03** 새 OBJECT ID 중복 검사</summary>

- **입력**: 상태 `inserted`·`C` 행의 OBJECT_ID
- **처리**: 같은 요청 안의 중복과 DB 에 이미 있는 ID 를 모두 검사합니다
- **출력**: 없음(통과)
- **예외**: `DUPLICATE_DATA` `이미 있는 OBJECT ID 입니다: <OBJECT_ID>`. 2026-12-04 이전에는 오류 없이 덮어썼습니다
- **소스**: `requireNewObjectIdsFree` :499 · 문구 `duplicateObjectIdMessage` :515
</details>

### 삭제 P-04

<details>
<summary>**P-04** 참조 검사 후 삭제</summary>

- **입력**: 상태 `deleted`·`D` 행
- **처리**:
  1. 메뉴 수 = `TB_MCM_SEC_MENU` 에서 이 OBJECT 를 참조하는 행
  2. 역할 매핑 수 = `TB_MCM_SEC_ROLE_MAPPING` 중 SYSADMIN 이 아닌 행
  3. 퍼미션 수 = `TB_MCM_SEC_ROLE_PERM` 행
  4. 셋 다 0이면 SYSADMIN 옛 매핑을 함께 삭제하고 OBJECT 를 삭제합니다. 이벤트 대상에 SYSADMIN 을 추가합니다
- **출력**: `TB_MCM_SEC_OBJ` 1행 삭제
- **예외**: 하나라도 있으면 `OBJECT '<OBJECT_ID>' 은(는) 메뉴 n건, 역할 매핑 n건, 퍼미션 n건에서 쓰고 있어 삭제할 수 없습니다.` 0건인 항목은 문구에서 제외됩니다
- **비고**: 화면은 연결된 메뉴가 있는 삭제를 미리 차단하지 못합니다. 이 검사가 유일한 차단 수단입니다. 행 루프 안에서 예외를 발생시키므로 앞 행은 트랜잭션 롤백으로 되돌아갑니다
- **소스**: 분기 :218-238 · `deleteBlockedMessage` :666
</details>

### 추가·수정 P-05-P-06

<details>
<summary>**P-05** 추가·수정 저장</summary>

- **입력**: 상세 폼의 모든 칸과 P-01·P-02 결과
- **처리**: `findById` 로 조회하고, 없으면 새 entity 를 만듭니다. 새 행 기본값은 유효 개시일 = 현재 시각, 유효 기한일 = 9999-12-31 00:00 입니다. 수정 전 값(허용 값·USE_TP·SYSTEM_CODE·유효 기간)을 보관합니다
- **출력**: `TB_MCM_SEC_OBJ` upsert. 감사 9칸(C_·U_ 8칸과 VER)은 `McmAuditListener` 가 채웁니다
- **예외**: OBJECT_ID 가 빈 행은 경고 로그를 남기고 건너뜁니다(:213-216)
- **소스**: :239-263 · `END_OF_TIME` :84 · `entity/SecObj.java`
</details>

<details>
<summary>**P-06** 영향 모음(저장 영향 창의 숫자)</summary>

- **입력**: 수정 전 값과 수정 뒤 값. 새 행은 영향을 수집하지 않고 이벤트 대상에 SYSADMIN 만 추가합니다(:264-266)
- **처리**:
  1. BTN·POPUP 에서 빠진 코드마다 그 코드를 켠 퍼미션 수(PERM_CNT)와 그 역할을 부여받은 중복 없는 사용자 수(USER_CNT)를 집계합니다
  2. USE_TP 가 Y 에서 N 으로 바뀌면 이 OBJECT 의 모든 퍼미션을 한 줄로 집계합니다
  3. 허용 값·USE_TP·SYSTEM_CODE·유효 기간 중 하나라도 바뀌면 SYSADMIN 과 이 OBJECT 에 퍼미션을 가진 역할을 이벤트 대상에 추가합니다
- **출력**: `impacts`(OBJECT_ID·KIND·CODE·PERM_CNT·USER_CNT). PERM_CNT 가 0이면 줄을 만들지 않습니다
- **예외**: 없음. 퍼미션 행은 수정하지 않습니다(D15)
- **소스**: `collectImpacts` :543 · `addImpact` :585 · 화면 미리 계산 `page-components/csa/commObjMng/perm-impact.ts`
</details>

### 이벤트·응답 P-07-P-08

<details>
<summary>**P-07** 캐시 무효화 이벤트</summary>

- **입력**: P-04-P-06 이 수집한 이벤트 대상 역할과 저장 행 수
- **처리**: 이벤트 대상 역할이 있으면 `RoleChangedEvent` 1건을 발행합니다. 저장·삭제한 행이 1건 이상이면 `MenuChangedEvent(OBJECT)` 1건을 발행합니다
- **출력(RoleChangedEvent)**: `UserPermCache` 가 발행 즉시 한 번, 트랜잭션이 끝난 뒤(커밋·롤백 모두) 한 번 더 전체를 비웁니다. `MenuCatalog` 도 비우고, `RoleChangedEventListener` 가 BFF 의 역할 캐시 무효화를 호출합니다
- **출력(MenuChangedEvent)**: `MenuCatalog`(메뉴·OBJECT 전수 캐시)와 `PermBenchMenuCache`(권한 작업대 메뉴 트리)를 비웁니다
- **예외**: 이름·설명만 바꾼 수정은 RoleChangedEvent 를 발행하지 않습니다. 메뉴 카탈로그만 비웁니다
- **주의**: DB 를 SQL 로 직접 수정하면 이벤트가 발행되지 않습니다. 캐시 수명(`UserPermCache` 10분, `MenuCatalog`·`PermBenchMenuCache` 5분)이 지나야 반영됩니다
- **소스**: :276-284 · `common/event/RoleChangedEvent.java` · `common/event/MenuChangedEvent.java`
</details>

<details>
<summary>**P-08** 다시 조회해 응답</summary>

- **입력**: 없음
- **처리**: 조회조건 없이 `findAll` 로 전체 OBJECT 를 다시 조회합니다
- **출력**: `cnt_merge`(저장 행 수) · `ds_main`(전체 OBJECT) · `impacts`
- **화면**: 응답을 받으면 현재 조회조건으로 다시 조회하고, 선택했던 OBJECT 를 다시 선택합니다. `impacts` 가 있으면 「저장 영향」 창을 표시합니다
- **소스**: :285-291 · 화면 `page.tsx` `handleSave` :505
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| `search` | `searchCmObj` :139 | SEC_OBJ, 폴더 조건이면 SEC_MENU·SEC_MENU_FLD | 조건 5개(OBJECT·사용 여부·SYSTEM·OBJECT TYPE·접속 경로)로 필터링한 뒤 메뉴 폴더(하위 포함, 재귀 `LV < 32`)로 한 번 더 필터링합니다. 메뉴 수·셋별 수·퍼미션 수를 붙입니다 |
| `searchObjPerm` | `searchObjPerm` :324 | SEC_ROLE_PERM, SEC_ROLE | 역할별 퍼미션과 효과 값(EFF_*), 부여받은 사용자 수. 맨 위 USER_CNT 는 중복을 제외한 사용자 수 |
| `searchObjMenu` | `searchObjMenu` :356 | SEC_MENU, 폴더 경로 | 이 OBJECT 를 참조하는 메뉴(WEB 먼저). MENU_TP 가 빈 값이면 WEB |
| `lov` | `lov` :306 | SEC_MENU_FLD(최상위 제외) | 메뉴 폴더 ID 목록 |
| `searchSystemLov` | `searchSystemLov` :395 | SEC_MENU_FLD(부모 없음) | SYSTEM 콤보 = 최상위 폴더(모듈) |

- 폴더·퍼미션·메뉴 SQL 은 `CommObjMngQuery.java` 에 있습니다(`objectIdsUnderFolder` :35, `rolePermsOfObject` :60, `menusOfObject` :90).
- 「OBJECT TYPE」 조회 조건은 유형 이름을 선택하는 콤보입니다(2026-12-15, 이전에는 자유 입력). 화면은 코드(SCREEN·POPUP·SUB·WIDGET)를 보내고, 서버는 그대로 대소문자 무시 부분 일치로 비교합니다(`SecObjRepository.java:53-54`). `OBJECT_TYPE` 이 NULL 인 행은 화면에 「메뉴 화면」으로 표시되지만 이 조건으로는 조회되지 않습니다. DB 기본값이 SCREEN 이라(V29) 보통 NULL 행은 없습니다.
- 화면은 저장 값 대신 이름을 표시합니다. 저장 값은 바뀌지 않습니다.
  - 사용 여부(목록·상세·아래 두 칸): MDM 마스터 코드 `USE_YN` 의 이름. 조회 중이거나 실패하면 사용·미사용(`m-mcm/page-components/_common/use-yn.ts` `useUseYnOptions`). 이전에는 Yes·No 였습니다
  - 메뉴 셋(「셋」)·표시 여부·OBJECT TYPE: `_common/code-labels.ts` 공통 상수(`menuSetLabel`·`menuViewYnLabel`·`OBJECT_TYPE_OPTIONS`). 메뉴 관리와 같은 이름입니다

## 데이터

### TB_MCM_SEC_OBJ 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 사용처 |
|---|---|---|---|
| `OBJECT_ID` PK | OBJECT ID | 50 | OASIS 서비스·BPMN ID, 런타임 키(계산) |
| `SYSTEM_CODE` | SYSTEM | 10 | 런타임 키 앞부분(계산) |
| `OBJECT_TYPE` | OBJECT TYPE | 10 | SCREEN 만 메뉴에 놓임 |
| `USE_TP` | 사용 여부 | 1 | N 이면 계산에서 제외(계산) |
| `START_ACTIVE_DATE` · `END_ACTIVE_DATE` | 유효 개시일·기한일 | timestamp(6) | 기간 밖이면 계산에서 제외(계산) |
| `BTN_PERM` | 버튼 권한 | 1000 | 허용 값 BTN(계산) |
| `POPUP_PERM` | 팝업 권한 | 1000 | 허용 값 POPUP(계산) |
| `DATA_PERM` | 데이터 권한 | 1000 | 칸만 있음, 계산에 사용하지 않음 |
| `FORM_URL` | FORM URL | 100 | 화면 코드 경로(포털 `page-registry` 키 모양), 도움말 대조(`HelpScreenCheck`) |
| `OBJECT_NM` · `PROGRAM_DESC` | OBJECT명 · 설명 | 100 · 300 | 화면 이름·설명 |
| `ACCESS_TP` · `OUT_ACCESS_IP` | 접속 경로 · 외부 접속 주소 | 10 · 150 | 내부·외부 구분 |
| `SERVICE` · `PARAM` | SERVICE · 파라메터 | 100 · 150 | 옛 칸. 권한 키의 서비스 자리는 `oasis` 고정 |

- 길이 근거: `V1__baseline.sql`(TB_MCM_SEC_OBJ 생성), `V20__perm_model.sql`(허용 값 3칸), `entity/SecObj.java`.

### 함께 보는 테이블

- `TB_MCM_SEC_ROLE_PERM`: 역할 × OBJECT 퍼미션(BTN·POPUP·DATA). 이 화면은 조회만 합니다
- `TB_MCM_SEC_MENU`: 메뉴 leaf. `OBJECT_ID` 로 OBJECT 를 참조합니다. 메뉴 관리 화면이 저장합니다
- `TB_MCM_SEC_MENU_FLD`: 메뉴 폴더. 최상위 폴더 = 모듈 = SYSTEM 콤보입니다
- `TB_MCM_SEC_ROLE_MAPPING`: 옛 역할 매핑. SYSADMIN 행은 OBJECT 삭제 때 함께 삭제합니다

## 런타임

요청이 처리되는 경로입니다.

1. 화면이 `/api/mcm/oasis/{OBJECT_ID}/{action}` 을 호출합니다.
2. `EndpointPermissionFilter` 가 URL 에서 키를 추출합니다(`PermKey.parseUrl`).
3. `UserPermCache` 에서 그 사용자의 키 집합을 찾습니다. 없으면 `PermGraphLoader` 가 사용자·그룹·역할·퍼미션·OBJECT 를 조회하고 `PermResolver` 가 키를 만듭니다(`mcm.security.perm-model: v2`).
4. 키가 있으면 통과하고, 없으면 403 을 반환합니다.

- 캐시 수명은 10분입니다. 소속·역할 그룹·역할·OBJECT 기간이 그 안에 시작하거나 끝나면 그 시각에 만료합니다.
- `AUTH_ONLY` 서비스(본인 메뉴·즐겨찾기·버튼 목록 등)는 로그인 여부만 확인합니다. 필터 목록과 BFF `proxy.ts` 목록이 같아야 합니다.
- 화면 버튼 숨김은 `secUser/myButtonEndpoints` 로 받은 키를 기준으로 합니다(`shared/src/portal-shell/use-user-button-rbac.ts`). 실제 요청 거절은 서버 필터가 담당합니다.
- 캐시는 인스턴스마다 따로 관리됩니다. 여러 인스턴스로 운영하면 무효화가 다른 인스턴스로 전파되지 않습니다(코드 주석: Redis 로 교체 권장).
- 소스: `mcm-core/…/security/endpoint/EndpointPermissionFilter.java` · `UserPermCache.java` · `PermKey.java` · `mcm-core/…/security/perm/PermResolver.java`

## 처음 값과 배포

- 허용 값 처음 값은 `ObjPermCatalog.java`(생성 파일)에 있습니다. 값 = BPMN 분기 이름 ∪ `scripts/perm/rest-supplement.json`.
- 다시 생성하려면 `node scripts/perm/gen-obj-perm.mjs --write` 를 실행하세요. 생성 파일을 직접 수정하지 마세요.
- 기동 시더는 칸이 비어 있을 때만 값을 채웁니다(`SeedSupport.fillObjPermIfNull`). 이미 값이 있는 DB 는 이 화면이나 Flyway 로 수정합니다.
- `cancel` 은 BPMN 에 없는 화면 버튼 키입니다. 이 화면에서는 「초기화」 버튼(`page.tsx` :589)가 사용합니다. 이 키는 보충 파일에 정의돼 있습니다.
- BPMN 에 action 을 추가했는데 허용 값에 없으면 SYSADMIN 도 403 을 받습니다. 기본 설정 `mcm.security.sysadmin-freepass: false` 기준입니다.

배포 순서는 아래와 같습니다.

1. BPMN 에 action 을 추가합니다.
2. 생성기를 다시 실행합니다.
3. 이 화면이나 Flyway 로 허용 값을 추가합니다.
4. 권한 작업대에서 역할에 켭니다.

### 관련 Flyway

위치: `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser`

| 파일 | 내용 |
|---|---|
| `V1__baseline.sql` | TB_MCM_SEC_OBJ 생성 |
| `V20__perm_model.sql` | 퍼미션 모델 v2, BTN·POPUP·DATA_PERM 칸 추가 |
| `V26__screen_btn_perm_narrow.sql` | 화면별 허용 값을 실제 action 으로 좁힘 |
| `V28__obj_type_code.sql` | OBJECT_TYPE 을 코드(WEB·POPUP·SUB·WIDGET)로 바꿈 |
| `V29__obj_type_screen.sql` | 메뉴 화면 코드 WEB → SCREEN |
| `V40__help_doc_screen.sql` | 도움말 OBJECT 등록 예(시더와 같은 값) |

## 장애 대응

### 403 이 날 때 볼 순서

1. OBJECT 가 있는지 이 화면에서 OBJECT ID 로 조회하세요.
2. 사용 여부가 사용(Y)이고 오늘이 유효 기간 안인지 확인하세요.
3. SYSTEM_CODE 가 URL 의 모듈(`/api/mcm/oasis/…` 의 `mcm`)과 같은지 확인하세요.
4. action 이 허용 값(BTN 또는 POPUP)에 있는지 확인하세요.
5. 그 사용자의 역할 퍼미션에 action 이 켜져 있는지 권한 작업대에서 확인하세요.
6. 방금 변경했다면 캐시를 확인하세요. 저장 이벤트로 캐시가 비워지지만 다른 인스턴스는 최대 10분이 걸립니다.
7. 본인 데이터 서비스이면 `AUTH_ONLY` 목록(필터·BFF) 두 곳에 모두 있는지 확인하세요.

### 저장 거절 문구

| 문구 | 원인 | 조치 |
|---|---|---|
| `이미 있는 OBJECT ID 입니다` | 새 행 ID 가 DB 나 같은 요청에 있음 | 새 행을 제거하고 기존 OBJECT 를 선택해 수정 |
| `… 쓰고 있어 삭제할 수 없습니다` | 메뉴·역할 매핑·퍼미션이 남아 있음 | 메뉴 관리, 권한 작업대에서 먼저 제거 |
| `메뉴에 놓인 오브젝트는 … 바꿀 수 없습니다` | 메뉴 있는 OBJECT 의 유형 변경 | 메뉴를 먼저 제거 |
| `PERM_TOO_LONG` | 허용 값 1000자 초과 | 사용하지 않는 코드 정리 |
| `OBJECT TYPE 은 … 중 하나여야 합니다` | 정의되지 않은 유형 값 | SCREEN·POPUP·SUB·WIDGET 중 하나 |

- 거절되면 저장 전체를 되돌립니다. 함께 보낸 다른 행도 저장되지 않습니다.

## 확인 필요

소스를 확인하면서 찾은 불일치입니다. 수정하지 않고 기록만 해 둡니다.

- **OBJECT ID 길이**: 화면 입력은 100자입니다(`ObjDetailForm.tsx:168`, 사용자 도움말 `user.md:87` 도 「100자까지」). DB·entity 는 50자입니다(`V1__baseline.sql:256`, `SecObj.java:50`). 51-100자를 입력하면 DB 칸 길이를 넘습니다. 저장할 때 어떤 오류가 발생하는지는 실측하지 않았습니다.
- **버튼 권한 길이**: 화면은 500자입니다(`ObjDetailForm.tsx:48`, `user.md:101`). 서버·DB 는 1000자입니다(`CommObjMngService.java:96`, `SecObj.java:109`, `V20__perm_model.sql:44`). `ObjDetailForm.tsx:40` 주석은 「최대 글자 수는 BE 와 같다」고 적었지만 :48 과 맞지 않습니다.
- **「ID」 칸**: 필수 표시가 있습니다(`ObjDetailForm.tsx:187`). 저장 전 검사(`page.tsx:517-533`)는 OBJECT_ID·ACCESS_TP·USE_TP 만 확인합니다. 서버 저장(`CommObjMngService.java:244-262`)은 ID 를 사용하지 않고, `SecObj` 에 ID 컬럼이 없습니다. 이 칸의 값은 OBJECT_ID 의 `::` 뒷부분을 잘라 표시하기만 합니다(:661, :676).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/csa/commObjMng/page.tsx` | 조회조건·목록·저장·아래 두 칸 |
| 화면 | `…/commObjMng/ObjDetailForm.tsx` | 상세 폼, 허용 값 칩, FORM_URL 목록 |
| 화면 | `…/commObjMng/perm-impact.ts` | 코드를 제거할 때 영향 미리 계산 |
| 화면 | `…/commObjMng/api.ts` · `row-model.ts` · `useObjPanels.ts` | 호출, 행 모델, 아래 두 칸 조회 |
| 화면 | `src/frontend/m-mcm/page-components/_common/code-labels.ts` · `use-yn.ts` | 사용 여부·메뉴 셋·표시 여부·OBJECT TYPE 이름(메뉴 관리와 공유) |
| 서비스 | `src/backend/mcm/api/src/main/resources/services/csa/commObjMng/commObjMng.bpmn` | action 분기 |
| 서비스 | `src/backend/mcm-core/…/csa/commObjMng/service/CommObjMngService.java` | 조회·저장·검증·영향 |
| 서비스 | `src/backend/mcm-core/…/csa/commObjMng/query/CommObjMngQuery.java` | 폴더·퍼미션·메뉴 SQL |
| 모델 | `…/mcm/entity/SecObj.java` · `SecObjType.java` | 테이블 매핑, 유형 |
| 권한 | `…/mcm/security/perm/PermResolver.java` · `…/security/endpoint/*` | 계산 규칙, 요청 필터, 캐시 |
| 처음 값 | `src/backend/mcm/api/…/init/seed/ObjPermCatalog.java` · `scripts/perm/` | 허용 값 생성 |
| 시험 | `mcm-core/src/test/…/commObjMng/service/CommObjMngServiceTest.java` · `perm-impact.test.ts` | 저장 규칙·영향 계산 |
