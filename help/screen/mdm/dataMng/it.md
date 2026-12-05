---
이름: 마루 데이터 — IT 담당자 안내
설명: 마루 데이터 등록·헤더 저장·폐기 규칙, 잠금과 충돌 대응, 소스 위치를 설명합니다
찾는 말: [마루 데이터 등록 규칙, MDM011, MDM001, ROW_VERSION_CONFLICT, 이름 공간 충돌, 계층 칸 수 줄이기, 키 패턴 정규식, BASE 카테고리, dataEdit, 폐기된 마루 데이터, auditVer]
---

# 마루 데이터 IT 담당자 안내

마루 데이터 화면의 등록·헤더 저장·폐기 규칙과 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 화면 하나가 서비스 두 개를 부릅니다. 목록·등록은 `dataMng`, 오른쪽 상세(조회·저장·폐기)는 `dataEdit` 입니다.
- `dataEdit` 은 옛 화면이었습니다. 2026-09-29 이 화면에 합쳤고(D-104), 서비스 경로와 권한 키는 그대로 남았습니다.

| 항목 | 내용 |
|---|---|
| 화면 | 마루 데이터 · `mdm:dmd/dataMng` · 메뉴 dmd |
| OASIS 서비스 | `/api/mdm/oasis/dataMng/{action}` · `/api/mdm/oasis/dataEdit/{action}` |
| 동작 | dataMng: `search` · `reg`. dataEdit: `view` · `save` · `delete`(method `deprecate`) |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dmd/dataMng.bpmn` · `…/dmd/dataEdit.bpmn` |
| 서비스 빈 | `dataMngService` → `DataMngService.java` · `dataEditService` → `DataEditService.java` (`src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dmd/…/service/`) |
| 주 테이블 | `TB_MDM_DATA`(쓰기) · `TB_MDM_DATA_CATE`(등록 때 BASE 1행 쓰기) |
| 함께 읽는 테이블 | `TB_MDM_CODE`(ID 이름 공간) · `TB_MDM_DATA_ITEM`(항목 수·계층 칸 검사) · `TB_MDM_DATA_CATE_ITEM`(TABLE 카테고리 건수) |
| 트랜잭션 | 서비스가 직접 쥔 `TransactionTemplate`. `reg`·`save`·`delete` 는 쓰기, `view` 는 읽기 전용. `@Transactional` 금지(OASIS 파라미터 바인딩이 깨짐) |
| 줄 번호 기준 | `d0f569e59` |

## 업무 목적

- 마루 데이터는 버전 없이 항목(키·이름·계층·추가 칸)을 모아 두는 기준 데이터입니다. 이 화면은 그 머리(헤더)를 관리합니다.
- 항목 값은 [항목 편집](../dataItemMng/user.md) 화면이 맡습니다. 이 화면은 항목을 쓰지 않습니다.
- 버전으로 관리하는 코드 목록은 마루 코드(`codeMng`)가 맡습니다. 두 화면의 ID 는 한 이름 공간입니다.

| 상황 | 하는 일 | 다음 화면 |
|---|---|---|
| 새 기준 데이터 | [데이터 등록]으로 ID·이름·키 패턴 등록 | 항목 편집 |
| 항목에 칸 추가 | 「② 추가 컬럼 라벨」에 이름 넣고 [헤더 저장] | 항목 편집 |
| 계층 깊이 변경 | 「계층 칸 수」 바꾸고 [헤더 저장] | - |
| 다 쓴 데이터 | [폐기]. 되돌리는 동작은 없음 | - |

## 핵심 규칙

### 등록 규칙

`DataMngService.register` :101 이 지킵니다.

- 원천은 늘 `MDM`, 상태는 `INUSE` 로 시작합니다. 화면은 원천을 받지 않습니다.
- ID 는 1-50자, 점·콤마·공백 금지, `^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$` 입니다(`MaruHeaderRules.requireValidId`).
- 같은 ID 가 `TB_MDM_DATA` 나 `TB_MDM_CODE` 에 있으면 거절합니다(MDM011).
- 등록과 함께 BASE 카테고리(이름 「전체」, REGEX `.*`)를 만듭니다. 둘은 한 트랜잭션입니다.

### 저장·폐기 규칙

`DataEditService.save` :80 · `deprecate` :125 가 지킵니다.

```text
잠금   = UPDATE TB_MDM_DATA SET LAST_CHG_SEQ = LAST_CHG_SEQ WHERE MARU_DATA_ID = :id   (값을 읽기 전 한 번)
충돌   = 요청 auditVer ≠ TB_MDM_DATA.VER  →  MDM001
편집 가능(view.editable) = SOURCE_KIND = 'MDM' AND STATUS = 'INUSE'
```

- `DEPRECATED` 이면 저장·폐기 모두 거절합니다. 폐기를 되돌리는 동작은 없습니다.
- 계층 칸 수를 줄이면, 줄인 칸(LVL n+1-5)에 값이 있는 항목이 하나도 없어야 합니다. 닫힌 항목도 봅니다.
- 빈 라벨은 NULL 로 저장해 그 칸을 지웁니다. 항목의 ATTR 값은 지우지 않습니다.
- 한 검사라도 걸리면 트랜잭션 전체가 되돌아갑니다.

## 저장 흐름

action `save`(헤더 저장)의 흐름입니다. 등록·폐기도 같은 틀(검사 → 잠금 → 쓰기 → 다시 읽어 응답)입니다.

```mermaid
flowchart TD
  A["[헤더 저장]"] --> P5["P-05 화면 검사<br/>이름·키 패턴 필수"]
  P5 --> P6["P-06 행 잠금·폐기 검사<br/>DataSegmentLock.lock"]
  P6 --> P7["P-07 값 검사<br/>이름·설명·키 패턴·정규식·계층·라벨"]
  P7 --> P8["P-08 auditVer 비교·갱신<br/>다시 읽어 응답"]
  P8 --> R["화면: 폼 맞춤·목록 재조회<br/>저장했습니다"]
  P6 -. 폐기됨 .-> X["거절<br/>트랜잭션 롤백"]
  P7 -. 거절 .-> X
  P8 -. MDM001 .-> C["P-10 충돌 오류창<br/>닫으면 다시 불러오기"]
```

## 로직 상세

- 「소스」 줄의 줄 번호만 적은 것은 그 단계 서비스(등록 = `DataMngService.java`, 저장·폐기 = `DataEditService.java`)의 줄입니다.
- 화면 줄은 `page.tsx` 입니다.

### 등록 P-01-P-04

<details open>
<summary>**P-01** 화면 검사</summary>

- **입력**: 「마루 데이터 등록」 창의 ID·이름·키 패턴·설명·계층 칸 수
- **처리**: 세 칸(ID·이름·키 패턴) 중 하나라도 비면 서버를 부르지 않습니다. ID 칸 50자, 이름 칸 100자 입력 제한이 있습니다
- **출력**: `reg` 요청. 값은 앞뒤 공백을 뺍니다(`api.ts` `registerDataMng` :30)
- **예외**: `마루 데이터 ID·이름·키 패턴을 입력하세요.`
- **소스**: `handleRegister` :304 · `components/DataRegisterForm.tsx`
</details>

<details>
<summary>**P-02** 서버 값 검사</summary>

- **입력**: `DataMngRegRequest`
- **처리**:
  1. ID 규칙(`requireValidId`): 길이 → 금지 문자 → 대문자 스네이크 순서
  2. 이름 1-100자, 설명 4000바이트 이하, 키 패턴 필수·4000바이트 이하, 키 패턴이 Java 정규식으로 컴파일됨
  3. 계층 칸 수: 비면 0, 0-5 밖이면 거절
  4. ID 가 `TB_MDM_DATA`·`TB_MDM_CODE` 에 있는지 확인
- **출력**: 없음(통과)
- **예외**: `마루 데이터 ID 는 영문 대문자로 시작하고 …` · `키 패턴 정규식이 올바르지 않습니다: …` · `계층 칸 수는 0~5 이어야 합니다` · MDM011 `마루 코드·마루 데이터에 같은 ID 가 있습니다`
- **소스**: `register` :101-117 · `common/support/MaruHeaderRules.java`
</details>

<details>
<summary>**P-03** 마루 데이터·BASE 카테고리 만들기</summary>

- **입력**: P-02 를 지난 값
- **처리**: 트랜잭션 안에서 `MdmData` 를 저장(INUSE·MDM)하고 `DataCategorySegmentCore.registerCate` 로 BASE 카테고리를 만듭니다. `registerCate` 는 같은 트랜잭션에 합류하고, 그 안의 잠금이 앞 저장을 flush 합니다
- **출력**: `TB_MDM_DATA` 1행, `TB_MDM_DATA_CATE` 1행(BASE, 이름 「전체」, REGEX `.*`). 응답 `maruDataId`
- **예외**: 카테고리 검사 거절이면 데이터 행도 함께 되돌아갑니다
- **소스**: :119-132 · `common/segment/DataCategorySegmentCore.java` `registerCate` :49 · `contract/category/CategoryConventions.java`
</details>

<details>
<summary>**P-04** 화면 뒤처리</summary>

- **입력**: 등록 응답
- **처리**: `등록했습니다` 알림 → 창 닫기 → 마지막 조회 조건으로 목록 재조회 → 새 데이터를 골라 상세(`dataEdit/view`)를 읽습니다
- **출력**: 목록에 새 행, 오른쪽에 새 상세
- **예외**: 실패하면 창을 입력값과 함께 열어 두고 오류창을 위에 띄웁니다
- **소스**: `handleRegister` :313-321 · `chooseDetail` :207
</details>

### 헤더 저장 P-05-P-08

<details>
<summary>**P-05** 화면 검사·보낼 auditVer</summary>

- **입력**: 「① 헤더」·「② 추가 컬럼 라벨」 폼
- **처리**: 이름·키 패턴이 비면 막습니다. auditVer 는 입력을 시작할 때 받은 값(`formAuditVer`)을 보냅니다. 빈 라벨도 보냅니다
- **출력**: `save` 요청(이름·설명·키 패턴·계층 칸 수·attr01Name-attr10Name·auditVer)
- **예외**: `이름·키 패턴을 입력하세요.`
- **소스**: `handleSaveHeader` :283 · `edit-api.ts` `saveHeader` :26
</details>

<details>
<summary>**P-06** 행 잠금·폐기 검사</summary>

- **입력**: `maruDataId`
- **처리**: 값을 바꾸지 않는 UPDATE 로 `TB_MDM_DATA` 행을 잠그고 머리 값을 다시 읽습니다. 상태가 `DEPRECATED` 이면 거절합니다
- **출력**: 잠근 머리 값(`LockedMaruData`: 상태·원천·계층 칸 수 등)
- **예외**: 행 없음 → `없는 마루 데이터입니다: <ID>`(MDM021). 폐기됨 → `폐기된 마루 데이터입니다: <ID>`(MDM021, 이슈 CHK1)
- **소스**: :83-84 · `common/segment/DataSegmentLock.java` `lock` :36 · `common/segment/DataItemChecks.java` `requireActive` :46
</details>

<details>
<summary>**P-07** 값 검사·계층 칸 줄임 검사</summary>

- **입력**: 요청 값과 P-06 의 계층 칸 수
- **처리**:
  1. 이름·설명·키 패턴·정규식 검사(P-02 와 같은 `MaruHeaderRules`)
  2. 계층 칸 수: 비면 지금 값, 0-5 밖이면 거절
  3. 라벨 10개: 앞뒤 공백 빼고 100자 이하, 비면 NULL
  4. 계층 칸 수가 줄면 키별 마지막 항목 행(닫힌 키 포함)의 줄인 칸 값을 봅니다
- **출력**: 저장할 값
- **예외**: `LVL<n> 에 값이 있는 코드가 있어 계층 칸 수를 <m> 로 줄일 수 없습니다` · `라벨 attr<nn> 은 100자 이내여야 합니다`
- **소스**: :86-99 · `requireNoValueBeyond` :143 · `DataSegmentRowStore.latestItemRows`
</details>

<details>
<summary>**P-08** auditVer 비교·갱신·응답</summary>

- **입력**: P-07 값과 요청 auditVer
- **처리**: 엔티티를 읽어 `VER` 와 요청 auditVer 를 비교합니다(데이터 헤더는 검사 맨 끝에 봄). 같으면 칸을 바꿉니다. 응답은 카테고리 요약을 먼저 만든 뒤 VER 를 읽습니다(flush 뒤 올라간 VER 를 내보내려는 순서)
- **출력**: `DataEditView`(헤더 값·auditVer·editable·categories·itemCount). 화면은 폼을 맞추고 목록을 다시 조회합니다
- **예외**: MDM001 `다른 사용자가 수정했습니다. 다시 불러오세요`(P-10)
- **소스**: :101-119 · `buildView` :187 · `MaruHeaderRules.requireAuditVer` :133
</details>

### 폐기 P-09

<details>
<summary>**P-09** 폐기(action delete)</summary>

- **입력**: 확인 창 `폐기하면 이 마루 데이터의 저장·항목 편집을 더 할 수 없습니다. 폐기할까요?` 뒤 `maruDataId`·auditVer(지금 상세의 값)
- **처리**: P-06 잠금·폐기 검사 → auditVer 비교 → `STATUS = 'DEPRECATED'`
- **출력**: 새 상세(editable = false). 화면은 `폐기했습니다` 알림, 목록 재조회. [헤더 저장]·[폐기]가 꺼집니다
- **예외**: 이미 폐기됨 → `폐기된 마루 데이터입니다`. 충돌 → MDM001
- **소스**: `deprecate` :125-138 · 화면 `handleDeprecate` :292 · `DataDetail.tsx` `DataCategoryCard` :161
</details>

### 오류·충돌 처리 P-10

<details>
<summary>**P-10** 오류창과 다시 불러오기</summary>

- **입력**: 서버 거절 문구(`meta.message`)
- **처리**: 문구가 `다른 사용자가 수정했습니다` 로 시작하면 충돌로 봅니다. 오류창을 닫을 때 지금 고른 데이터를 다시 읽고 입력을 버립니다. 다른 오류는 오류창만 띄웁니다
- **출력**: 다시 읽은 상세(충돌 때만)
- **예외**: 응답이 왔을 때 이미 다른 데이터를 골랐으면 그 응답은 버립니다(요청 순번 `detailSeq`). 쓰기 중에는 목록 행 클릭을 받지 않습니다
- **소스**: `fail` :117 · `ErrorModal` 닫기 :473-481 · `messages.ts` `ROW_VERSION_CONFLICT_PREFIX` · 서버 정본 `MdmErrorCode.java` :14
</details>

## 조회 동작

| action | 메서드 | 읽는 곳 | 하는 일 |
|---|---|---|---|
| `dataMng/search` | `DataMngService.search` :67 | TB_MDM_DATA | ID·이름은 대문자로 맞춘 부분 일치(LIKE, `%`·`_` 이스케이프). 상태는 같음. ID 순. 열은 ID·이름·원천·상태 |
| `dataEdit/view` | `DataEditService.view` :70 | TB_MDM_DATA, TB_MDM_DATA_CATE, TB_MDM_DATA_ITEM, TB_MDM_DATA_CATE_ITEM | 헤더 값, `editable`, 카테고리 요약, 열린 항목 수 |

- 카테고리 매칭 건수(`categorySummaries` :158): 닫힌 카테고리 0, TABLE 은 열린 소속 수, REGEX(BASE 포함)는 키별 마지막 항목 행 중 맞는 수(`DataCategoryResolver.preview`).
- 항목 수(`countOpenItems`): `VALID_TO` 가 열린 끝인 `TB_MDM_DATA_ITEM` 행 수.
- 화면은 처음에 자동 조회하지 않습니다(:239). 항목 편집 등에서 `{ maruDataId }` 로 넘어오면 조건을 비우고 목록을 조회한 뒤 그 데이터를 고릅니다(`useMdmPageParams` :228).

## 데이터

### TB_MDM_DATA 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 서버 검사 |
|---|---|---|---|
| `MARU_DATA_ID` PK | 마루 데이터 ID | 50 CHAR | 1-50자, 대문자 스네이크 |
| `MARU_DATA_NAME` | 이름 | 4000 BYTE | 1-100자 |
| `STATUS` | 상태 | 20 CHAR | `INUSE`·`DEPRECATED`(CHECK) |
| `SOURCE_KIND` · `SOURCE_SYSTEM` | 원천 | 20 CHAR · 20 CHAR | `MDM`·`EXTERNAL`. MDM 이면 시스템 NULL(CHECK) |
| `CODE_PATTERN` | 키 패턴 | 4000 BYTE | 필수, 4000바이트, 정규식 |
| `DESCRIPTION` | 설명 | 4000 BYTE | 4000바이트 |
| `ATTR01_NAME`-`ATTR10_NAME` | attr01-attr10 | 4000 BYTE | 100자, 비면 NULL |
| `LVL_CNT` | 계층 칸 수 | NUMBER(10) | 0-5(CHECK) |
| `LAST_CHG_SEQ` | - | NUMBER(19) | 잠금 UPDATE 대상 |
| `VER` | - | NUMBER(19) | auditVer(낙관적 잠금) |

- 길이 근거: `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle/V1__baseline.sql` :255, `entity/MdmData.java`.
- 감사 칸 8개(C_·U_)는 `CactusAuditEntity` 가 채웁니다.

### 함께 보는 테이블

- `TB_MDM_DATA_CATE`: 카테고리 선분. 등록 때 BASE 1행만 씁니다. 나머지 편집은 항목 편집 화면(`dataCateEdit`)이 합니다
- `TB_MDM_DATA_ITEM`: 항목 선분. 이 화면은 읽기만 합니다
- `TB_MDM_CODE`: 마루 코드. ID 중복 검사에만 씁니다

## 처음 값과 권한

- OBJECT 는 기동 시더가 만듭니다: `dataMng`(SCREEN, 메뉴 dmd/001), `dataEdit`(SUB, 메뉴 없음). SYSADMIN 매핑과 MDM 역할 권한도 함께 넣습니다(`MdmMenuSeeder.seedMdmDataMngMenus` :191).
- 옛 메뉴 `dataEdit` 행은 `removeMergedMdmDataMenus` :244 가 지웁니다. OBJECT·권한은 남깁니다.
- 허용 값: `dataMng` = `reg,search`, `dataEdit` = `delete,save,view`(`ObjPermCatalog.java` :43·:46, `scripts/perm/obj-perm.generated.json`).
- 화면 단추 판정: [데이터 등록] = `dataMng`·`reg`, [헤더 저장] = `dataEdit`·`save`, [폐기] = `dataEdit`·`delete`(`canReg` :332, `allowed` :334). 권한이 없으면 숨기지 않고 끕니다.
- 상세 읽기(`dataEdit/view`)는 단추 판정이 없습니다. BFF(`src/frontend/m-mcm/proxy.ts`)가 권한 키를 보고 없으면 403 입니다.

## 장애 대응

### 볼 순서

1. 상세가 안 열리고 오류창이 뜨면 그 사람 역할에 `dataEdit` 의 `view` 가 켜져 있는지 보세요. 목록(`dataMng/search`) 권한만으로는 상세를 못 읽습니다.
2. 입력 칸이 모두 흐리면 원천이 `MDM` 이고 상태가 `INUSE` 인지 보세요(`buildView` :209).
3. 충돌이 되풀이되면 다른 창·다른 사람이 같은 데이터를 고치는지 보세요.

### 거절 문구

| 문구 | 원인 | 할 일 |
|---|---|---|
| `마루 코드·마루 데이터에 같은 ID 가 있습니다` | MDM011. 같은 ID 가 마루 코드나 마루 데이터에 있음 | 다른 ID |
| `마루 데이터 ID 는 …` | ID 규칙 위반 | 대문자 스네이크 |
| `키 패턴 정규식이 올바르지 않습니다: …` | Java 정규식 컴파일 실패 | 정규식 수정 |
| `LVL<n> 에 값이 있는 코드가 있어 …` | 줄일 칸에 값 있는 항목(닫힌 항목 포함) | 항목 편집에서 값 지운 뒤 저장 |
| `폐기된 마루 데이터입니다` | 이미 DEPRECATED | 되돌리기 없음. 새로 등록 |
| `다른 사용자가 수정했습니다. 다시 불러오세요` | MDM001. auditVer 가 VER 와 다름 | 오류창을 닫으면 다시 불러옴. 다시 입력 |
| `없는 마루 데이터입니다` | 행 없음(다른 곳에서 지움 등) | 목록 다시 조회 |

- 모든 거절은 그 요청 전체를 되돌립니다.

## 확인 필요

소스를 확인하며 찾은 어긋남입니다. 고치지 않고 적어 둡니다.

- **원천 검사가 화면에만 있음**: `save`·`deprecate` 는 `DEPRECATED` 만 막고 원천(`SOURCE_KIND = 'MDM'`)은 보지 않습니다(`DataEditService.java:83-84`, `:128-129`). 원천 조건은 응답 `editable`(`:209-210`)로 화면 칸·단추만 끕니다. API 를 직접 부르면 `EXTERNAL` 데이터 헤더도 바뀝니다. 항목 저장은 `DataItemChecks.requireSourcePath`(`DataItemChecks.java:54`)로 막습니다.
- **설명·키 패턴 입력 제한 없음**: 화면 칸에 길이 제한이 없습니다(`DataDetail.tsx:78-94`, `DataRegisterForm.tsx:62-79`). 서버만 4000바이트로 거절합니다(`MaruHeaderRules.java:73`, `:85`).
- **이름 공간 검사 위치**: ID 중복 검사(`DataMngService.java:115`)가 쓰기 트랜잭션(`:119`) 밖입니다. 같은 ID 를 마루 코드와 마루 데이터에 거의 같은 때 등록하면 둘 다 지날 수 있습니다. 같은 표 안의 중복은 PK 가 막습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dmd/dataMng/page.tsx` | 목록·선택·상세 상태, 등록·저장·폐기 호출, 충돌 처리 |
| 화면 | `…/dataMng/DataDetail.tsx` | 「① 헤더」·「② 추가 컬럼 라벨」·「③ 카테고리 요약」 카드, 폐기 확인 창 |
| 화면 | `…/dataMng/components/DataRegisterForm.tsx` | 「마루 데이터 등록」 창 |
| 화면 | `…/dataMng/api.ts` · `edit-api.ts` · `messages.ts` | dataMng·dataEdit 호출, 충돌 문구 |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dmd/dataMng.bpmn` · `dataEdit.bpmn` | action 분기 |
| 서비스 | `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dmd/dataMng/service/DataMngService.java` | 조회·등록 |
| 서비스 | `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dmd/dataEdit/service/DataEditService.java` | 상세·헤더 저장·폐기 |
| 공통 | `…/mdm/common/support/MaruHeaderRules.java` | ID·이름·설명·키 패턴·라벨·auditVer 검사(마루 코드와 공용) |
| 공통 | `…/mdm/common/segment/DataSegmentLock.java` · `DataItemChecks.java` · `DataSegmentRowStore.java` | 행 잠금, 폐기 검사, 항목·카테고리 읽기 |
| 모델 | `…/mdm/entity/MdmData.java` · `contract/common/MdmErrorCode.java` | 테이블 매핑, 오류 코드 |
| 처음 값 | `src/backend/mcm/api/src/main/java/com/dongkuk/dmes/mcm/init/seed/MdmMenuSeeder.java` · `ObjPermCatalog.java` | OBJECT·메뉴·허용 값 |
| 시험 | `src/backend/mdm/api/src/test/java/com/dongkuk/dmes/mdm/dmd/dataMng/DataMngServiceSqliteTest.java` · `…/dmd/dataEdit/DataEditServiceSqliteTest.java` · `…/dmd/DmdScreenMessageParityTest.java` | 등록·저장 규칙, 화면·서버 문구 일치 |
| 시험 | `src/frontend/m-mdm/tests/dmd/dataMng/data-mng-page.test.ts` · `api.test.ts` | 화면 동작, 호출 |
