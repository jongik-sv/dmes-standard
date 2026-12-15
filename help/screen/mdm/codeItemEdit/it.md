---
이름: 코드 편집 처리 흐름·저장 검사
설명: 마스터 코드 한 버전의 코드 행·카테고리 저장 규칙과 경미 수정을 설명합니다
찾는 말: [코드 저장 거부, MDM022, MDM023, MDM012, 경미 수정, 코드 되돌리기, 선분, FROM_VER, TO_VER, 계층 칸, LVL_GAP, ATTR_WITHOUT_LABEL, 카테고리 소속, REGEX 카테고리, codeCateEdit, CodeItemEditService]
---

# 코드 편집 IT 담당자 안내

코드 편집 화면의 저장 검사, 버전 선분 저장, 경미 수정 규칙과 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 마스터 코드 한 버전(V)의 코드 행과 카테고리·소속을 수정합니다.
- 코드 행·카테고리는 버전 구간 선분(`FROM_VER`-`TO_VER`)으로 저장합니다. 화면에 표시하는 「버전 V 모습」은 V 가 구간 안에 포함되는 행입니다.
- 코드·카테고리·소속 세 그리드를 [저장] 한 번으로 함께 전송합니다. 카테고리 탭의 조회·미리보기·되돌리기는 `codeCateEdit` 서비스를 호출합니다.

| 항목 | 내용 |
|---|---|
| 화면 | 코드 편집 · `mdm:dmc/codeItemEdit` |
| OASIS 서비스 | `/api/mdm/oasis/codeItemEdit/{action}` · `/api/mdm/oasis/codeCateEdit/{action}` |
| 동작(codeItemEdit) | `search` · `view` · `compare`(→`preview`) · `validate` · `save` · `restore`(→`revert`) · `execute`(→`patch`, 경미 수정) |
| 동작(codeCateEdit, 화면이 호출하는 것) | `view` · `compare`(REGEX 미리보기) · `restore`(카테고리·소속 되돌리기) |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dmc/codeItemEdit.bpmn` · `codeCateEdit.bpmn` |
| 서비스 빈 | `codeItemEditService` → `dmc/codeItemEdit/service/CodeItemEditService.java` · `codeCateEditService` → `dmc/codeCateEdit/service/CodeCateEditService.java` |
| 규칙 | `common/mastercode/MasterCodeItemChecks.java`(코드 행) · `MasterCodeCateSaves.java`(카테고리·소속) · `MasterCodeCategoryResolver.java`(해석) |
| 주 테이블 | `TB_MDM_CODE_ITEM` · `TB_MDM_CODE_CATE` · `TB_MDM_CODE_CATE_ITEM`(저장) · `TB_MDM_CODE_VER`(ROW_VERSION 증가) |
| 함께 조회하는 테이블 | `TB_MDM_CODE`(계층 칸 수·라벨) |
| 트랜잭션 | `@Transactional` 없음. OASIS 가 action 단위로 트랜잭션을 시작합니다. 검사를 모두 끝낸 뒤에만 저장합니다 |
| 줄 번호 기준 | `d0f569e59` |

- 자바 경로 앞부분은 `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/` 입니다.

## 업무 목적

- 마스터 코드의 코드값(이름·약칭·순서·계층 LVL1-5·추가 컬럼 ATTR01-10)을 버전 단위로 수정합니다.
- 버전마다 행 전체를 복사하지 않고 바뀐 행만 선분으로 나눠 저장합니다. 따라서 과거 기준일 조회도 그대로 가능합니다.
- 확정한 버전의 이름·약칭·순서·설명은 새 버전 없이 경미 수정으로 바로 수정합니다.
- 버전 만들기·선점은 마스터 코드 화면(`codeMng`), 확정은 버전 확정 화면(`codeConfirm`)에서 처리합니다.

### 버전 수명 주기(룰·코드 공통)

```text
새 버전(DRAFT, 만든 사람이 소유자) → 편집(소유자만) → 확정(RELEASED, APPLY_FROM 부터 적용)
                                     ↘ 삭제(소유자)        ↘ 확정 취소(APPLY_FROM 전, 소유자) → DRAFT
미적용 버전 = DRAFT·REQUESTED·APPROVED 또는 APPLY_FROM > 지금인 RELEASED. 코드마다 한 개만 둡니다.
```

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 코드 추가·수정·삭제 | 내 DRAFT 를 선택해 수정하고 [저장] | 버전 확정 |
| 확정본 이름 오타 | RELEASED 버전에서 경미 수정 | - |
| 수정한 행을 원래대로 | 행 되돌리기 | - |

## 핵심 규칙

### 편집 가능 판정

```text
editable  = 상태 DRAFT && 원천 MDM && 미적용 버전 ≤ 1 && OWNER_ID = 나   (view 가 계산)
patchable = 원천 MDM && 상태 RELEASED
```

- 저장할 때는 공통 `beginDraftWrite` 가 소유자 → row_version → DRAFT → 미적용 1개를 다시 확인합니다. 통과하면 `ROW_VERSION` 을 1 증가시킵니다.
- 저장·되돌리기는 역할을 확인하지 않고 소유자만 확인합니다. 경미 수정은 담당자(`MDM_STEWARD`)만 할 수 있습니다.

### 코드 행 저장 검사

`MasterCodeItemChecks.check` 가 바뀐 행(touched)을 검사합니다. 이슈가 하나라도 있으면 `MDM022` 로 거절하고 아무것도 저장하지 않습니다.

| 이슈 코드 | 거절 조건 |
|---|---|
| `CODE_REQUIRED` · `CODE_FORBIDDEN_CHAR` · `KEY_TOO_LONG` | 코드값 빈 값, 콤마·공백, 50자 초과(계층 칸 값도 같음) |
| `LVL_BEYOND_CNT` · `LVL_GAP` · `LVL_PARENT_MISMATCH` | 계층 칸 수 뒤 칸에 값, 중간 빈 칸, 같은 값이 다른 부모 아래 |
| `ATTR_WITHOUT_LABEL` | 라벨 없는 추가 컬럼에 값 |
| `TEXT_TOO_LONG` | 이름·약칭·설명·추가 컬럼 4000바이트 초과 |
| `SEGMENT_OVERLAP` · `CODE_NOT_FOUND` · `SOURCE_EXTERNAL` | 구간 겹침, V 에 없는 코드, EXTERNAL 원천 |
| `FIXED_CODE_REMOVED` | 저장 전 V 에 있던 고정 값(`TB_MDM_CODE_FIXED`, V16)이 저장 뒤 V 에 없음. 같은 저장에서 지우고 다시 추가하면 통과 |

- 카테고리·소속 이슈(`MasterCodeCateIssueCode`): ID 필수·콤마 공백·길이, 이름 필수, 잘못된 정규식, 대상 칸 불가, 종류 변경 불가, ID 겹침, V 에 없는 카테고리·코드.
- 예약 카테고리 `BASE` 를 변경하면 `MDM012` `예약 카테고리 BASE 는 편집·삭제할 수 없습니다`.
- 고정 값 검사는 저장(`project` :465)과 행 되돌리기(`revert` :362)에서 합니다. 확정 검사 9항이 한 번 더 확인합니다(codeConfirm).
- 조회 응답 머리에 `protectedCode`·`fixedCodes`, 행마다 `fixed` 를 싣습니다(`view` :154·:216). 화면은 `fixed` 행의 [삭제]를 비활성화합니다(`grid-state.ts` `isFixedRow`).

## 저장 흐름

action `save` → `CodeItemEditService.save` :315 의 흐름입니다.

```mermaid
flowchart TD
  A["저장 요청<br/>rows·categories·members"] --> P1["P-01 입력·원천 검사"]
  P1 --> P2["P-02 V 모습에 메모리 적용·검사<br/>MDM022"]
  P2 --> P3["P-03 BASE 예약 검사<br/>MDM012"]
  P3 --> P4["P-04 beginDraftWrite<br/>소유자·row_version +1"]
  P4 --> P5["P-05 선분 쓰기<br/>코드 행 → 카테고리 → 소속"]
  P5 --> R["rowVersion·closedCategories 응답"]
  P1 -. 거절 .-> X["쓰기 없음"]
  P2 -. 거절 .-> X
  P3 -. 거절 .-> X
  P4 -. 거절 .-> Y["MDM001·MDM003·MDM007<br/>롤백"]
```

## 로직 상세

- 줄 번호는 `d0f569e59` 기준입니다. 「소스」에 줄 번호만 있는 항목은 `CodeItemEditService.java` 의 줄 번호입니다.

### 저장 P-01-P-05

<details open>
<summary>**P-01** 입력·원천 검사</summary>

- **입력**: `maruCodeId`·`ver`·`rowVersion` + 그리드 `rows`·`categories`·`members`(빈 배열이라도 셋 다)
- **처리**: 코드 헤더 조회 → 버전 존재 확인 → 원천 EXTERNAL 거절 → 세 그리드가 모두 비어 있으면 거절 → rowVersion 필수
- **예외**: `SOURCE_EXTERNAL`(MDM022) · `저장할 변경이 없습니다` · `rowVersion 이 없습니다`
- **소스**: `save` :325-327
</details>

<details>
<summary>**P-02** V 모습에 메모리 적용·검사</summary>

- **입력**: 버전 V 모습(`segments.viewAt`)과 요청 행
- **처리**:
  1. 요청 코드 행을 메모리에서 V 모습에 적용한 뒤 바뀐 행을 `MasterCodeItemChecks.check` 로 검사합니다
  2. 적용 결과를 기준으로 카테고리·소속 그리드를 `MasterCodeCateSaves.project` 로 검사합니다. 같은 저장에서 추가한 코드는 소속에 추가할 수 있습니다. 삭제한 코드는 `MEMBER_CODE_NOT_FOUND` 입니다
- **출력**: 바뀐 코드 행 목록과 카테고리 계획
- **예외**: 이슈 1건 이상 → `코드 저장 검사를 통과하지 못했습니다`(MDM022, 이슈 목록 동봉)
- **비고**: `validate` 는 같은 코드로 검사만 하고 이슈를 성공 응답으로 반환합니다
- **소스**: `project` :465 · `validate` :294 · `MasterCodeItemChecks.check` :31
</details>

<details>
<summary>**P-03** BASE 예약 검사</summary>

- **입력**: 카테고리 계획
- **처리**: 계획에 `BASE` 카테고리 변경이 있으면 거절합니다
- **예외**: `예약 카테고리 BASE 는 편집·삭제할 수 없습니다`(MDM012)
- **소스**: `save` :345-337
</details>

<details>
<summary>**P-04** DRAFT 쓰기 시작(beginDraftWrite)</summary>

- **입력**: 버전 참조·rowVersion·요청 사용자
- **처리**: 소유자 → row_version → DRAFT → 다른 미적용 버전 없음 → `ROW_VERSION` 조건 UPDATE 로 +1
- **출력**: 새 rowVersion
- **예외**: `DRAFT 소유자만 할 수 있습니다`(MDM003) · MDM001 · MDM002 · MDM007
- **비고**: P-01-P-03 에서 거절되면 이 단계를 실행하지 않으므로 ROW_VERSION 은 변경되지 않습니다
- **소스**: `save` :350 · `common/version/DefaultVersionWriteGuard.beginDraftWrite`
</details>

<details>
<summary>**P-05** 선분 쓰기</summary>

- **입력**: P-02 결과
- **처리**: 코드 행 추가·수정·삭제를 선분으로 저장합니다(V 에서 시작하는 새 선분을 만들고 앞 선분은 V 에서 닫음). 이어서 카테고리, 소속 순서로 저장합니다
- **출력**: `rowVersion` · `closedCategories`(코드 삭제로 함께 닫힌 소속)
- **예외**: 저장 중 예외가 발생하면 OASIS 트랜잭션이 ROW_VERSION 증가분까지 롤백합니다
- **소스**: `save` :352-347 · `common/mastercode/MasterCodeItemSegmentOps.java` `applyItems` · `MasterCodeCateSaves.apply`
</details>

### 되돌리기·경미 수정 P-06-P-07

<details>
<summary>**P-06** 행 되돌리기(codeItemEdit restore, codeCateEdit restore)</summary>

- **입력**: 코드 행은 `code`, 카테고리는 `table`(CATE·CATE_ITEM)·`cateId`·`code`
- **처리**: 원천 EXTERNAL 거절(코드 행) → `beginDraftWrite` → 그 키의 V 선분 변경을 되돌립니다. 코드 행은 되돌린 뒤 V 모습을 다시 검사합니다
- **예외**: `rowVersion·code 가 필요합니다` · `rowVersion·table·cateId 가 필요합니다` · 되돌린 행이 검사에 걸리면 MDM022(롤백) · 이 DRAFT 에서 추가한 고정 값 행을 되돌리면 `FIXED_CODE_REMOVED`(MDM022, 롤백)
- **비고**: 되돌리기는 저장과 달리 `beginDraftWrite` 를 먼저 실행합니다. 거절되면 트랜잭션을 롤백합니다
- **소스**: `revert` :362 · `CodeCateEditService.revert` :243
</details>

<details>
<summary>**P-07** 경미 수정(codeItemEdit execute)</summary>

- **입력**: `code`·`fromVer`·이름·약칭·순서·설명(다른 칸은 DTO 에 없음)
- **처리**:
  1. 담당자 → EXTERNAL 아님 → 미적용 2개 미만 → 행 존재
  2. 그 행의 `FROM_VER` 버전이 RELEASED 여야 합니다
  3. DRAFT·REQUESTED·APPROVED 버전에서 같은 코드를 이미 수정했으면 거절합니다
  4. 이름·약칭·설명 4000바이트 검사 → 그 행을 제자리에서 수정합니다 → 메타 캐시 기록
- **예외**: MDM013 · `확정된 버전의 행만 경미 수정한다`(PATCH_NOT_RELEASED, MDM023) · `DRAFT에서 고치세요`(PATCH_KEY_CHANGED_IN_UNAPPLIED, MDM023) · `경미 수정할 행이 없습니다: <code>@<ver>`
- **비고**: `beginDraftWrite` 를 거치지 않으므로 ROW_VERSION 을 증가시키지 않습니다. 확정 검사 4항(바뀐 행 없음)에 걸리지 않고 이름만 수정하는 방법입니다
- **소스**: `patch` :398 · `PATCH_BLOCKING` :96 · `requireSteward` :449 · `MasterCodeItemChecks.checkPatchText` :110
</details>

## 조회 동작

| 서비스·action | 메서드 | 조회 대상 | 처리 내용 |
|---|---|---|---|
| `codeItemEdit` `search` | `search` :127 | CODE | 코드 선택 목록 |
| `codeItemEdit` `view` | `view` :149 | CODE·CODE_VER·선분 표 | 헤더, 버전 목록, 선택 버전(`editable`·`patchable`·`warning`), V 모습 행과 직전 대비 `change`(ADDED·CHANGED·NONE·REMOVED), 닫힌 코드 |
| `codeItemEdit` `compare` | `preview` :251 | 선분 표 | 카테고리 하나의 해석 결과(해당 코드·이유·건수) |
| `codeCateEdit` `view` | `CodeCateEditService.view` :117 | CATE·CATE_ITEM | 카테고리 목록·매칭 건수 |
| `codeCateEdit` `compare` | `CodeCateEditService.preview` :163 | 선분 표 | 저장 전 정규식으로 미리보기. 정규식은 서버 `Pattern` 으로만 해석 |

- 화면 버튼: [저장] = `editable` && 변경 있음 && `canDoButton(rbac,"codeItemEdit","save")`. 경미 수정 패널 = `patchable` && `execute` 권한(`page.tsx` :93-96, :122-123, :605).

## 데이터

### TB_MDM_CODE_ITEM 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 사용처 |
|---|---|---|---|
| `MARU_CODE_ID`·`CODE`·`FROM_VER` PK | 코드값 | 50 · 50 · NUMBER(7,3) | 코드값 콤마·공백 금지(DB CHECK 도 있음) |
| `TO_VER` | - | NUMBER(7,3), 기본 9999 | 선분 끝. 9999 = 열림 |
| `NAME`·`ALTER_NAME`·`DESCRIPTION` | 이름·약칭·설명 | 4000바이트 | 경미 수정 대상 |
| `SEQ` | 순서 | NUMBER(10) | 경미 수정 대상 |
| `LVL1`-`LVL5` | 계층 칸 | 50 | 계층 검사(계산) |
| `ATTR01`-`ATTR10` | 추가 컬럼 | 4000바이트 | 라벨(`TB_MDM_CODE.ATTRnn_NAME`) 있을 때만 |

### 함께 보는 테이블

- `TB_MDM_CODE_CATE`: 카테고리 정의. `DEF_KIND` REGEX 면 `DEF_EXPR`·`DEF_TARGET` 필수, TABLE 이면 둘 다 NULL(DB CHECK). PK 에 `FROM_VER` 포함.
- `TB_MDM_CODE_CATE_ITEM`: TABLE 카테고리 소속 코드. 선분.
- `TB_MDM_CODE_FIXED`(V16): 고정 값. 선분이 아닌 `(MARU_CODE_ID, CODE)` 한 행이라 코드 행이 바뀌어도 유지됩니다.
- 근거: `V1__baseline.sql`(TB_MDM_CODE_ITEM·CATE·CATE_ITEM), `entity/MdmCodeItem.java`. Flyway 위치는 `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle`.

## 장애 대응

### 편집이 안 될 때

1. 상태 줄이 「읽기 전용」이면 `selected.editable` 이 거짓입니다. 상태 DRAFT·소유자 = 나·원천 MDM·미적용 1개 이하인지 확인하세요.
2. 소유자가 아니면 마스터 코드 화면에서 선점하세요.
3. 카테고리 탭이 비어 있거나 오류가 나면 `codeCateEdit` OBJECT 의 `view`·`compare`·`restore` 퍼미션을 확인하세요.

### 거절 문구

| 문구 | 원인 | 조치 |
|---|---|---|
| `코드 저장 검사를 통과하지 못했습니다` | P-02 이슈 | 행에 표시된 이슈를 수정 |
| `예약 카테고리 BASE 는 편집·삭제할 수 없습니다` | BASE 변경 | BASE 는 변경하지 않음 |
| `… 고정 값이라 뺄 수 없습니다(이름은 바꿀 수 있습니다)` | 고정 값 행 삭제(`FIXED_CODE_REMOVED`) | 삭제 표시 취소. 고정 값을 풀려면 새 Flyway 파일 |
| `DRAFT 소유자만 할 수 있습니다` | 소유자 아님 | 선점 |
| `다른 사용자가 수정했습니다. 다시 불러오세요` | row_version 어긋남 | [조회] 후 다시 |
| `경미 수정을 할 수 없습니다` + `DRAFT에서 고치세요` | 미확정 버전에서 같은 코드를 수정함 | DRAFT 에서 수정 |
| `담당자 역할이 있어야 할 수 있습니다` | 경미 수정에 역할 없음 | 역할 부여 |

## 확인 필요

- **카테고리 탭 권한**: 탭의 조회·미리보기·되돌리기는 `codeCateEdit` 서비스를 호출하지만(`cate/api.ts:18`), 편집 버튼 판정은 `codeItemEdit` 의 `save` 권한을 기준으로 합니다(`cate/CategoryTab.tsx:35`). `codeItemEdit` 퍼미션만 받은 역할이 카테고리 탭에서 403 을 받는지 실측하지 않았습니다.
- **경미 수정 담당자 가드**: 공용 `MdmStewardGuard` 대신 서비스 안에 별도로 구현한 검사가 「06-02 머지 뒤 연결」 주석과 함께 남아 있습니다(`CodeItemEditService.java:449-453`). 동작은 같습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dmc/codeItemEdit/page.tsx` | 조회조건·코드 그리드·저장·경미 수정 |
| 화면 | `…/codeItemEdit/grid-state.ts` · `useEditRows.ts` · `api.ts` | 변경 행 수집, API 호출 |
| 화면 | `…/codeItemEdit/components/PatchPanel.tsx` · `PreviewPanel.tsx` | 경미 수정, 카테고리 미리보기 |
| 화면 | `…/codeItemEdit/cate/CategoryTab.tsx` · `useCategoryEdit.ts` · `cate/api.ts` | 카테고리 탭, `codeCateEdit` 호출 |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dmc/codeItemEdit.bpmn` · `codeCateEdit.bpmn` | action 분기 |
| 서비스 | `…/mdm/dmc/codeItemEdit/service/CodeItemEditService.java` · `dmc/codeCateEdit/service/CodeCateEditService.java` | 조회·검사·저장·경미 수정 |
| 규칙 | `…/mdm/common/mastercode/MasterCodeItemChecks.java` · `MasterCodeCateSaves.java` · `MasterCodeCategoryResolver.java` · `MasterCodeItemSegmentOps.java` | 검사, 카테고리 계획, 해석, 선분 저장 |
| 버전 공통 | `…/mdm/common/version/DefaultVersionWriteGuard.java` | DRAFT 쓰기 시작 |
| 모델 | `…/mdm/entity/MdmCodeItem.java` · `MdmCodeCate.java` · `MdmCodeCateItem.java` | 테이블 매핑 |
| 시험 | `src/backend/mdm/api/src/test/java/…/dmc/codeItemEdit/CodeItemEditServiceSqliteTest.java` · `CodeItemEditOasisHttpTest.java` | 저장·경미 수정 규칙 |
