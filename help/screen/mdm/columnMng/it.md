---
이름: 컬럼 사전 처리 흐름·저장 규칙
설명: 컬럼 저장 규칙, 분해·팝업 처리, 장애 대응과 소스 위치를 설명합니다
찾는 말: [컬럼 저장 규칙, 컬럼 분해, compare, MDM016, MDM017, MDM018, MDM019, MDM020, 표준 관리자, MDM_STD_ADMIN, 시스템 별칭, TB_MDM_COLUMN_SYSTEM, 확정 대기, termRegPop, domainRegPop, codeRegPop, TB_MDM_META_REV, TERM_IDS, 용어 변경 컬럼 이름, D-174]
---

# 컬럼 사전 IT 담당자 안내

컬럼 사전 화면과 이 화면이 여는 팝업 3개(용어 인라인 등록, 새 도메인, 새 마스터 코드)의 저장 규칙, 처리 흐름, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 컬럼 사전 · `mdm:dma/columnMng` |
| OASIS 서비스 | `/api/mdm/oasis/columnMng/{action}` |
| 동작 | `search` · `view` · `compare` · `save` |
| 함께 호출하는 서비스 | `ruleEdit/search`(도메인 칸 찾기) · `termRegPop` · `domainRegPop` · `codeRegPop`(팝업) |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dma/columnMng.bpmn` |
| 서비스 빈 | `columnMngService` → `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dma/columnMng/service/ColumnMngService.java` |
| 주 테이블 | `TB_MDM_COLUMN` · `TB_MDM_COLUMN_SYSTEM`(저장) · `TB_MDM_META_REV`(변경 기록) |
| 함께 조회하는 테이블 | `TB_MDM_TERM` · `TB_MDM_DOMAIN` · `TB_MDM_SYSTEM` · 마스터 코드 원장(`TB_MDM_CODE`·`TB_MDM_CODE_VER`) |
| 트랜잭션 | BPMN 한 번 = 트랜잭션 한 번(OASIS). 서비스에 `@Transactional` 없음. 저장 중 예외가 나면 앞서 저장한 내용도 모두 롤백 |
| 줄 번호 기준 | `a4c44f583` |

## 업무 목적

- 컬럼 하나의 논리명, 표준 물리명, 표시명, 도메인 또는 마스터 코드 참조, 설명을 한 곳에서 관리합니다.
- 표준 물리명은 용어 사전의 영문 약어를 밑줄로 이어 만듭니다. 분해 규칙은 서버(`compare`)에만 있고, 화면은 따로 구현하지 않습니다.
- 시스템마다 다른 실제 필드명(시스템 별칭)을 등록합니다. 업무 모듈의 메타 캐시는 이 별칭으로도 컬럼을 찾습니다.
- 다른 화면과의 역할 구분은 다음과 같습니다.
  - 용어(낱말·약어)는 용어 관리, 값 규칙(타입·길이·검증식)은 도메인 관리에서 정합니다.
  - 테이블에 컬럼을 추가하는 작업은 ERD 설계에서 합니다.
  - 이 화면에는 컬럼 삭제가 없습니다.

### 누가 언제 쓰나

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 새 컬럼이 필요함 | 논리명 분해 → 상세에 적용 → 저장 | ERD 설계 |
| 분해에 `***` 가 남음 | 용어 인라인 등록 팝업으로 용어 추가 | 용어 관리(동의어·별칭 보충) |
| 맞는 도메인이 없음 | 새 도메인 팝업으로 한 행 등록 | 도메인 관리(테스트 케이스 보충) |
| 코드 값 컬럼 | 참조 종류 CODE, 마스터 코드 연결 또는 새 마스터 코드 등록 | 마스터 코드 확정 |

## 핵심 규칙

### 유효 타입

```text
유효 타입 = 도메인 있음 → 도메인(부모 체인 포함) 유효 값
          | 참조 종류 CODE → STRING + 마스터 코드 CODE_LEN
          | 그 밖 → 컬럼 기본 타입(DATA_TYPE·LENGTH·SCALE)
```

- 도메인과 마스터 코드 참조(CODE)는 함께 사용할 수 없습니다. 화면에서도 하나를 선택하면 다른 하나를 비웁니다(`ColumnDetailForm.tsx` `change` :104).
- 도메인이 있으면 기본 타입 칸은 NULL 로 저장합니다(`save` :464-467).
- 목록·상세의 `effectiveDataType`·`typeSource` 에 이 결과가 담깁니다(`ColumnEffectiveType`).

### 저장 규칙

`ColumnMngService.save` 에서 검사합니다.

- 표준 관리자(`MDM_STD_ADMIN`) 역할만 저장할 수 있습니다. SYSADMIN 이나 MDM_STEWARD 역할만 있으면 거절합니다(`MdmStdAdminGuard`).
- 논리명을 다시 분해해 `***` 가 남으면 거절합니다. 화면이 보낸 물리명보다 서버 분해 결과가 우선합니다.
- 논리명과 표준 물리명은 각각 전체에서 유일해야 합니다.
- 한 시스템 안에서 실제 필드명 하나는 컬럼 하나에만 연결할 수 있습니다. 대소문자는 구분하지 않습니다.
- 마스터 코드는 RELEASED 버전이 있으면 연결됩니다. DRAFT 만 있으면 카테고리가 비었거나 BASE 일 때만 연결됩니다(확정 대기).
- 한 가지라도 거절되면 아무것도 저장되지 않습니다.
- 저장한 `TERM_IDS`(용어 ID, 분해 조각 순서)는 용어를 바꿀 때 기준이 됩니다. 용어 관리에서 표기·영문 약어를 바꾸면 그 용어를 쓰는 컬럼의 논리명·물리명도 같은 트랜잭션에서 바뀝니다(D-174, D-172 결정 14 변경). 지금 사전 분해와 `TERM_IDS`·물리명이 맞지 않는 컬럼은 바꾸지 않고 용어 관리 확인 창에 「자동 변경 불가」로 표시됩니다. 자세한 규칙은 [용어 관리 IT 안내](../termMng/it.md#컬럼-이름-함께-변경)를 참고하세요.

## 처리 흐름

action `save` → `save` :415 의 흐름입니다. P-01-P-05 는 저장 전 검사이며, 하나라도 걸리면 아무것도 저장하지 않습니다.

```mermaid
flowchart TD
  A["저장 요청<br/>params + 그리드 systems·terms"] --> P1["P-01 역할 검사<br/>MDM016"]
  P1 --> P2["P-02 필수·미등록 용어<br/>MDM017"]
  P2 --> P3["P-03 형식·길이·참조 검사"]
  P3 --> P4["P-04 컬럼 유일성<br/>MDM019"]
  P4 --> P5["P-05 시스템 매핑 검사<br/>MDM018"]
  P5 --> P6["P-06 컬럼 저장<br/>TB_MDM_COLUMN"]
  P6 --> P7["P-07 메타 변경 기록<br/>TB_MDM_META_REV"]
  P7 --> P8["P-08 매핑 차분 저장<br/>응답 columnId"]
  P1 -. 거절 .-> X["BusinessException<br/>트랜잭션 전체 롤백"]
  P2 -. 거절 .-> X
  P3 -. 거절 .-> X
  P4 -. 거절 .-> X
  P5 -. 거절 .-> X
```

## 로직 상세

- 줄 번호는 `d0f569e59` 기준입니다.
- 「소스」 줄에 줄 번호만 적힌 항목은 `ColumnMngService.java` 의 줄 번호입니다.

### 저장 검증 P-01-P-03

<details open>
<summary>**P-01** 역할 검사</summary>

- **입력**: 요청 사용자의 역할 목록
- **처리**: 다른 조회·저장보다 먼저 `MDM_STD_ADMIN` 이 있는지 확인합니다. 화면 버튼 권한(`save`)과 별도로 서버가 다시 확인합니다
- **출력**: 없음(통과)
- **예외**: `MDM016` 403 `표준 관리자 역할이 있어야 할 수 있습니다`
- **소스**: `guard.requireStdAdmin` :418 · `common/security/MdmStdAdminGuard.java`
</details>

<details>
<summary>**P-02** 필수·미등록 용어 검사</summary>

- **입력**: 논리명·표준 물리명, 그리드 `terms`(용어 ID 목록)
- **처리**:
  1. 화면에서 같은 문구로 먼저 거절합니다. `***` 검사를 필수 검사보다 먼저 합니다(`save-form.ts` `saveFormError` :17)
  2. 서버는 논리명을 정규화한 뒤 용어 사전을 새로 조회해 다시 분해합니다
  3. 물리명·논리명에 `*` 가 있거나 미등록 토큰이 있으면 거절합니다
  4. `terms` 가 비어 있으면 분해 기본 선택을 사용하고, 값이 있으면 모든 ID 가 DB 에 있어야 합니다
- **출력**: 용어 ID 목록(P-06 이 `TERM_IDS` 에 JSON 배열로 저장)
- **예외**: `논리명·표준 물리명은 필수입니다`. `MDM017` `미등록 용어(***)가 남아 있어 저장할 수 없습니다: <토큰>`
- **소스**: :422-436 · `resolveTermIds` :546
</details>

<details>
<summary>**P-03** 형식·길이·참조 검사</summary>

- **입력**: 상세 폼의 모든 칸
- **처리**:
  1. 표준 물리명 형식 `^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$`
  2. 길이: 논리명 100, 물리명·기본값·참조 대상·참조 카테고리 50, 표시명 24·12·6, 설명·활용처 메모 20,000자
  3. 도메인이 있으면 존재 여부 확인. 도메인과 CODE 는 함께 지정 불가
  4. 참조 종류는 빈 값·`MASTER`·`CODE`. CODE 는 마스터 코드 판정(`checkForColumn`), MASTER 는 마스터 데이터에 있는지 확인합니다
  5. `TERM_IDS` JSON 이 4,000바이트를 넘으면 거절
- **예외**: `INVALID_INPUT` 문구 그대로(예: `마스터 코드를 참조하는 컬럼은 도메인을 함께 고를 수 없습니다`)
- **소스**: `validateFields` :576 · `validateBaseType` :641 · `common/naming/NamingRules.java` · `common/mastercode/MasterCodeRefCheck.java`
</details>

### 저장 검증 P-04-P-05

<details>
<summary>**P-04** 컬럼 유일성</summary>

- **입력**: 논리명, 표준 물리명, 자기 컬럼 ID(수정일 때)
- **처리**: 같은 논리명, 같은 물리명을 가진 다른 컬럼을 각각 조회합니다. 자기 자신은 제외합니다
- **출력**: 없음(통과)
- **예외**: `MDM019` 409 `같은 논리명 또는 물리명의 컬럼이 이미 있습니다: 논리명 '…', 물리명 …`
- **소스**: :446-454 · DB 유일 제약 `UX_TB_MDM_COLUMN_NAME`·`UX_TB_MDM_COLUMN_PHYS_NAME`
</details>

<details>
<summary>**P-05** 시스템 매핑 검사</summary>

- **입력**: 그리드 `systems` 행(시스템·실제 필드명·변환 규칙·note)
- **처리**:
  1. 시스템·필드명이 둘 다 빈 행은 건너뜁니다. 하나만 비어 있으면 거절합니다
  2. 시스템은 `TB_MDM_SYSTEM` 의 `SELF_YN = 'N'` 목록에 있어야 합니다
  3. 필드명·변환 규칙 50자, note 4,000바이트
  4. 요청 안의 중복과, 같은 시스템에서 `UPPER(PHYS_NAME)` 이 같은 다른 컬럼의 행을 조회합니다
- **출력**: 검사한 매핑 목록(P-08 에서 사용)
- **예외**: `MDM018` 409 `한 시스템 안에서 필드명 하나는 컬럼 하나에만 붙일 수 있습니다: <시스템>·<필드명> → 컬럼 '<논리명>'`. 이 규칙은 DB 제약 없이 서비스에서만 검사합니다
- **소스**: `validateMappings` :662 · `systems` :765 · `MdmColumnSystemRepository.findBySystemCodeAndUpperPhysNameIn`
</details>

### 저장 P-06-P-08

<details>
<summary>**P-06** 컬럼 저장</summary>

- **입력**: P-02-P-05 를 통과한 값
- **처리**: 신규는 새 entity 를 만들고, 수정은 `findById` 로 조회해 변경 전 물리명·도메인·기본 타입을 보관합니다. 기본 타입은 도메인 있음 → NULL, CODE → `STRING` + `codeLen`, 그 밖 → 요청 값입니다. 설명·활용처 메모가 HTML 이면 소독해 저장합니다(`ColumnDescriptionSanitizer`)
- **출력**: `TB_MDM_COLUMN` 1행 저장(`columnRepository.save`)
- **예외**: 수정 대상이 없으면 `컬럼을 찾을 수 없습니다`
- **소스**: :461-501 · `richText` :926 · `entity/MdmColumn.java`
</details>

<details>
<summary>**P-07** 메타 변경 기록</summary>

- **입력**: 옛 물리명, 새 물리명, 바뀌기 전·뒤 시스템 별칭
- **처리**: 두 물리명과 모든 별칭을 COLUMN 키로 모읍니다. 신규·물리명 변경·도메인 변경·기본 타입 변경이면 그 물리명을 사용하는 RELEASED 전문을 LAYOUT 키로 추가합니다
- **출력**: `TB_MDM_META_REV` 에 INSERT 한 문장. 커밋 뒤 업무 모듈에 변경 신호(`MetaChangeSignaler`)
- **예외**: 없음. 같은 트랜잭션이라 저장이 롤백되면 기록도 롤백됩니다
- **소스**: :504-515 · `common/metarev/MetaRevisionRecorder.java` `column` :89
</details>

<details>
<summary>**P-08** 매핑 차분 저장과 응답</summary>

- **입력**: 저장 전 매핑, P-05 의 요청 매핑
- **처리**: 키(시스템, 필드명)가 같으면 변환 규칙·note 가 바뀐 경우에만 UPDATE, 새 키는 INSERT, 빠진 키는 DELETE 합니다. 같은 키를 삭제했다가 다시 추가하지 않습니다
- **출력**: `{ columnId }`. 화면은 「저장했습니다」 알림 뒤 현재 조건으로 목록을 다시 조회하고 해당 컬럼을 다시 엽니다
- **예외**: 없음
- **소스**: :517-540 · 화면 `page.tsx` `handleSave` :248
</details>

### 분해 compare

`compare` :361 은 저장하지 않는 READ 동작입니다. 서버 역할 검사가 없습니다.

- 입력 `direction`(`FORWARD`·`REVERSE`, 비우면 FORWARD)과 `input`. 빈 입력은 `분해할 이름을 입력하세요`
- 용어 사전은 요청마다 DB 에서 새로 조회합니다(`TermDictionaryLoader.load`). 캐시가 없으므로 용어를 등록하면 바로 반영됩니다
- `ColumnNameComposer` 가 토큰을 나누고 상태(`MATCHED`·`SYNONYM`·`AMBIGUOUS`·`NO_ABBR`·`UNKNOWN`)를 붙입니다
- 띄어 쓴 합성어(D-172 결정 13): 정방향 분해에서 구분자로 나눈 덩어리 2개 이상을 이은 글자가 합성어(`TermEntry.compound()`)의 표기·동의어·별칭과 같으면 그 구간을 토큰 하나로 처리합니다. 가장 긴 구간을 먼저 찾습니다(`compoundSpanAt` :328). 덩어리 일부만 맞으면 합성어로 처리하지 않습니다(`고객 사번` = 고객 + 사번)
- 논리명 낱말(`wordOf` :350, D-170·D-173): 별칭으로 찾은 낱말과 띄어 쓴 합성어는 입력한 말 그대로, 표기·동의어면 대표 용어 이름입니다. 토큰 상태 `SYNONYM`(화면 「별칭」)도 별칭으로 찾았을 때입니다(`resolved` :649). 후보 순서는 표기 < 별칭 < 동의어입니다. 물리명은 어느 쪽이든 대표 용어 약어입니다. 역분해는 대표 용어 이름입니다
- 토큰마다 `word`(논리명 낱말), 후보마다 `synonyms`(끝의 `(시스템)` 을 뗀 별칭, `TermDictionary.aliasWords` — 키 이름은 옛 계약 그대로)를 반환합니다(`tokenMap` :865). 화면 「사용할 말」 선택지가 이 값입니다
- FORWARD 면 `LabelSuggester` 로 표시명 3개를 제안합니다. 화면에서 「사용할 말」을 바꿔 논리명이 달라지면 [상세에 적용] 때 같은 규칙(`labels.ts` `suggestLabels`)으로 화면에서 다시 계산합니다
- `DomainSuggester` 가 물리명 꼬리와 도메인 표준명을 비교해 추천합니다. 맞는 도메인이 없으면 끝의 숫자·`{N}` 을 떼고 다시 비교합니다(`COIL_ID{N}` → `ID`)
- 중복 검사(`duplicates` :824): FORWARD 는 같은 논리명·물리명, REVERSE 는 같은 물리명과 같은 시스템 필드명(입력 그대로·대문자)
- 화면은 띄어 쓴 합성어 토큰(「작업자 사번」)을 대표 이름과 빈칸만 다른 같은 말로 처리합니다. 상태는 `MATCHED` 이고 대표 용어를 따로 표시하지 않습니다(`tokens.ts` `isMainWord`·`isSpacedCompound`)
- 화면은 「사용할 말」 선택(용어·낱말)을 기억해 두고, 다시 분해해도 그 용어가 후보에 있으면 유지합니다(`NameGenPanel.tsx` `runCompare` :136, `handlePickWord` :169). [상세에 적용]은 논리명·물리명·표시명·도메인만 덮어씁니다(`handleApply` :253)
- 화면 경고(저장은 막지 않음): 같은 용어가 두 번(`repeatedTerms`, 「확인」 줄), 물리명이 같은 컬럼이 다른 논리명으로 있음(「새로 만들지 말고 이 컬럼을 사용하세요」). 저장은 서버가 같은 물리명을 `COLUMN_DUPLICATED` 로 거절합니다

### 용어 뒤 숫자와 {N}

- `{N}` 은 용어 사전에 저장하지 않습니다(2026-12-21 결정). 용어 저장은 `NamingRules.numberSlotProblem` 이 중괄호를 거절합니다. 12-18 의 숫자 틀 용어(`{N}번`)는 폐지했습니다
- 숫자는 토큰을 따로 만들지 않고 앞 용어 토큰에 붙입니다(`attachNumber` :299). 토큰 1개 = 용어 ID 1개라 `TERM_IDS` 는 숫자와 무관합니다. 응답 토큰의 `number` 에 숫자가 있고, `surface`·`termName`·`engAbbr`·`abbr`·`word`·후보에는 이미 붙어 있습니다
- 붙이는 조건: 숫자가 덩어리 끝이거나 바로 뒤가 사전 용어일 때(`attachableNumberAt` :511). 맨 끝에 띄어 쓴 숫자만 순번(`_1`)이고 나머지는 약어에 바로 붙입니다
- 미등록으로 남는 숫자: 앞에 용어가 없는 숫자, 약어가 숫자로 끝나는 용어(`L2`) 바로 뒤의 숫자, 뒤에 모르는 말이 붙은 숫자(`코일1차`)
- 저장 형식은 `COLUMN_PHYS_NAME` 이 `{N}` 을 허용하고, 논리명과 물리명의 `{N}` 개수를 비교합니다(`validateFields`)
- 실제 물리명으로 사전을 찾을 때는 `physTemplates` :173 의 순서를 사용합니다. 그대로 → 끝 순번을 `{N}` 으로 → 용어 뒤 숫자를 `{N}` 으로 → 순번 뺀 이름. ERD 편집의 논리명 채우기와 표준 판정이 사용합니다
- 기존 컬럼 이관의 분해는 이 규칙을 끕니다(`ComposeOptions.attachNumbers`). 근거 자리 맞춤이 숫자 토큰을 따로 사용합니다
- 화면은 용어 등록 창과 새 도메인 창에 숫자를 뺀 말을 넘기고, 등록 뒤 숫자를 다시 붙입니다(`tokens.ts` `bareText`·`withTokenNumber`)

### 따옴표 묶음과 토큰 합치기·나누기

- 따옴표(`"…"`·`'…'`·`「…」`)로 묶은 구간은 나누지 않고 토큰 하나로 처리합니다(불변 규칙 I3c, `ColumnNameComposer.java` `segments` :381). 구간 안 구분자를 뺀 글자를 통째로 사전에서 조회하고, 없으면 `UNKNOWN` 하나입니다
- 따옴표는 논리명에 남지 않습니다. 닫히지 않은 따옴표는 구분자로, 빈 따옴표는 무시합니다
- 화면 [합치기]·[나누기]는 서버를 따로 호출하지 않습니다. 입력 글자를 따옴표·띄어쓰기로 수정하고 `compare` 를 다시 호출합니다(`handleMerge` :225, `handleSplit` :229, 입력 수정 규칙은 `tokens.ts` `mergeTokensInInput`·`splitTokenInInput`)
- 저장 때 서버는 논리명(토큰을 공백으로 이은 값)을 다시 분해합니다. 묶은 토큰은 논리명에서 덩어리 하나가 되므로 사전에 있으면 같은 토큰으로, 없으면 `***` 로 다시 나옵니다

### 용어 인라인 등록 termRegPop

분해 토큰의 [*** 용어 등록]으로 엽니다. 서비스 `termRegPopService` → `dma/termRegPop/service/TermRegPopService.java`, BPMN `services/dma/termRegPop.bpmn`.

- `search` :60 — 유사어(`SimilarTermFinder`), 다음 의미 번호, 영문명이 있으면 약어 제안. 팝업이 열릴 때 자동으로 한 번 호출합니다
- 화면 버튼 권한은 이 팝업의 OBJECT 로 판정합니다. [등록]은 `termRegPop`×`reg`, [약어 제안]은 `termRegPop`×`search` 입니다

<details>
<summary>**P-09** 용어 등록 reg</summary>

- **입력**: 표기, 의미 번호, 정의, 맥락, 영문명, 영문 약어
- **처리**:
  1. 표준 관리자 역할 검사(`MDM016`)
  2. 표기 `^[가-힣A-Za-z0-9]+$` 100자, 의미 번호 1 이상, 정의 필수·4,000바이트, 맥락·영문명 100자, 약어는 물리명과 같은 형식·50자
  3. 약어에 `_` 가 있으면 거절합니다. 이 팝업은 단일어만 등록하고, 합성어는 용어 관리에서 구성 용어를 지정해 등록합니다(D-172 결정 11)
  4. (표기, 의미 번호) 중복 → 약어 중복(대소문자 무시) 순서로 검사합니다
  5. `TermWriter.save` 로 저장. 출처 `SRC_ORIGIN = MDM:columnMng`. 인코더가 켜져 있으면 임베딩을 채우고, 커밋 뒤 추천 캐시를 갱신합니다
- **출력**: `TB_MDM_TERM` 1행. 화면은 해당 토큰을 새 용어로 바꾸고 `compare` 를 다시 호출합니다(`handleTermPicked` :187)
- **예외**: `MDM020` `같은 표기·의미 번호 또는 영문 약어의 용어가 이미 있습니다: 약어 X 사용 중. 대안 …` · `단일어 약어에는 _ 를 넣을 수 없습니다. 여러 말을 이은 약어는 용어 관리 화면에서 구성 용어를 지정해 합성어로 등록하세요`
- **소스**: `reg` :90 · `_` 거절 :119 · `dma/support/TermWriter.java` `save` :44
</details>

### 새 도메인 domainRegPop

상세 「도메인」 옆 [+ 새 도메인], 또는 추천 도메인이 없을 때 「컬럼명 자동 생성」의 [+ 새 도메인 「꼬리 용어」]로 엽니다. 서비스 `domainRegPopService` → `dma/domainRegPop/service/DomainRegPopService.java`, BPMN `services/dma/domainRegPop.bpmn`.

- `search` :67 — 비슷한 도메인 최대 10건. 근거 순서는 표준명 같음 → 도메인명 같음 → 표준명 꼬리 → 도메인명 부분 일치. 부모 추천은 입력 표준명의 가장 긴 꼬리와 표준명이 같은 도메인(순환 체인 제외)
- [이 도메인 사용]은 서버를 호출하지 않고 선택한 도메인을 반환합니다

<details>
<summary>**P-10** 새 도메인 저장 reg</summary>

- **입력**: 도메인명, 표준명, 부모, 종류, 데이터 타입, 길이·소수, 단위, 표준 검증식, 정의. 부모가 있으면 단위는 비우고 부모 값을 상속합니다
- **처리**: `domainId` 가 있으면 거절합니다. 그 밖의 검사와 저장은 도메인 관리 저장(`DomainMngService.save`)에 위임합니다. 테스트 케이스·예시 값은 빈 목록입니다
- **출력**: `TB_MDM_DOMAIN` 1행과 해당 도메인의 유효 값·경고. 화면은 받은 도메인을 상세 「도메인」 칸이나 추천 목록 맨 앞에 추가합니다. 컬럼은 [저장]을 눌러야 저장됩니다
- **예외**: `새 도메인만 등록합니다 — 고치려면 도메인 관리에서 하세요`. 도메인 저장 거절 문구는 도메인 관리와 같습니다
- **권한**: 서비스는 역할을 검사하지 않습니다. 화면 버튼·BFF 의 `domainRegPop`×`reg` 권한만 검사합니다
- **소스**: `reg` :96 · `dma/domainMng/service/DomainMngService.java` `save` :249
</details>

### 새 마스터 코드 codeRegPop

참조 종류가 CODE 일 때 [+ 새 마스터 코드]로 엽니다. 「마스터 코드」 [찾기]는 `CodePickerModal.tsx` 를 열며, 이 팝업이 아니라 `columnMng`×`search`(`target=CODE`, 20건)를 호출합니다. 서비스 `codeRegPopService` → `dmc/codeRegPop/service/CodeRegPopService.java`, BPMN `services/dmc/codeRegPop.bpmn`.

- `search` :84 — ID·이름 부분 일치 최대 10건. 밑줄로 이은 ID 는 마지막 조각으로도 찾습니다. 폐기된 코드는 제외합니다
- 버튼은 권한에 따라 하나만 표시됩니다. `confirm` 권한이면 [만들고 확정·연결], `reg` 만 있으면 [만들고 확정 요청]입니다(`codeRegPop.tsx` :213)

<details>
<summary>**P-11** 마스터 코드 등록 reg·confirm</summary>

- **입력**: 마스터 코드 ID, 이름, 설명, 코드 길이, 그리드 `items`(코드값·이름·약칭)
- **처리**:
  1. 코드값이 한 개 이상이고 빈 값·중복이 없어야 합니다. 코드 길이를 비우면 가장 긴 코드값 길이로 정하고, 그보다 짧으면 거절합니다
  2. `MasterCodeRegistrar.register` 가 머리(원천 MDM, 계층 0), v1.000 DRAFT(등록자 선점), BASE 카테고리를 저장합니다. 코드값은 `CodeItemEditService.save` 로 저장합니다
  3. `confirm` 은 확정 역할이 있을 때 확정 검사를 먼저 실행하고, 거부·경고가 0건일 때만 확정합니다(적용 시작 = 현재 시각)
- **출력**: `outcome` = `CONFIRMED`·`DRAFT`·`CHECK_FAILED`·`NOT_CONFIRMER`. 앞의 두 값은 바로 컬럼에 연결하고, 뒤의 두 값은 [확정 대기로 연결]을 눌러야 연결합니다
- **예외**: `코드값을 한 개 이상 넣으세요`, `코드 길이 n 이(가) 가장 긴 코드값 m자보다 짧습니다`, ID 겹침 `MARU_ID_NAMESPACE_CONFLICT`
- **소스**: `register` :137 · `confirm` :109 · `common/mastercode/MasterCodeRegistrar.java`
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 처리 |
|---|---|---|---|
| `search` (`optionsOnly`) | `search` :140 | TB_MDM_SYSTEM | 화면 진입 시 시스템 콤보만 반환. 목록은 비움 |
| `search` (조건 없음) | `search` :179-192 | TB_MDM_COLUMN 외 | [조회]는 `limit=1000` 을 전달합니다. 논리명·ID 순 앞 1,000건과 `totalCount`·`truncated`. [전체 보기]는 상한 없음 |
| `search` (조건 있음) | `search` :199-221 | 위와 같음 | `ColumnSearchPrefilter` 가 DB `LIKE` 로 후보를 줄이고, 대소문자 무시 부분 일치 최종 판정은 Java 에서 합니다 |
| `search` (`target=CODE`·`CODE_CATE`) | `search` :147-161 | 마스터 코드 원장 | 마스터 코드 찾기 20건, 선택한 코드의 카테고리(확정 대기면 BASE 만) |
| `view` | `view` :257 | TB_MDM_COLUMN, COLUMN_SYSTEM, TERM, 도메인 체인 | 상세·매핑·구성 용어. `columnId` 또는 `physName`(없으면 대문자로 한 번 더 조회). `refCodePending` 은 조회 시 판정 |
| `compare` | `compare` :361 | TB_MDM_TERM, TB_MDM_DOMAIN, TB_MDM_COLUMN | 분해·역분해, 추천 도메인, 중복 검사 |
| `ruleEdit/search` (`target=DOMAIN`) | `RuleEditService` | TB_MDM_DOMAIN | 상세 「도메인」 칸 찾기, 8건 |

- 검색어는 논리명·표준 물리명·시스템별 실제 필드명과, 도메인 조건은 도메인 ID·도메인명·표준명과 비교합니다.
- Oracle IN 1,000개 제한 때문에 ID 목록은 500개씩 나눠 조회합니다(`findAllInChunks` :750).

## 데이터

### TB_MDM_COLUMN 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 서버 검사 | 사용처 |
|---|---|---|---|---|
| `COLUMN_ID` PK | - | NUMBER(19) IDENTITY | - | 상세 키 |
| `COLUMN_NAME` | 논리명 | 4000 BYTE, 유일 | 100자 | 분해 입력, 중복 검사 |
| `PHYS_NAME` | 표준 물리명 | 50 CHAR, 유일 | 50자·형식 | 메타 캐시 키(계산) |
| `LABEL_LONG`·`MID`·`SHORT` | 표시명 | 4000 BYTE | 24·12·6자 | 화면 표시명 |
| `DOMAIN_ID` | 도메인 | NUMBER(19) | 존재 | 유효 타입(계산) |
| `DATA_TYPE`·`LENGTH`·`SCALE` | 없음 | 20 CHAR · 10 · 10 | 4종·0 이상 | 유효 타입(계산) |
| `REQUIRED` | 필수 | NUMBER(1) | - | Y·N |
| `DEFAULT_VALUE` | 기본값 | 50 CHAR | 50자 | - |
| `REF_KIND`·`REF_TARGET`·`REF_CATE_ID` | 참조 종류·대상·카테고리 | 20 · 50 · 50 CHAR | 값·존재 | CODE 면 유효 타입(계산) |
| `TERM_IDS` | 구성 용어 | 4000 BYTE, JSON | 4,000바이트 | 목록 「구성 용어」 |
| `DESCRIPTION`·`USAGE_NOTE` | 설명·활용처 메모 | CLOB | 20,000자 | 글 또는 소독한 HTML |

- 근거: `V1__baseline.sql` :205(TB_MDM_COLUMN), `V11__column_base_type.sql`(기본 타입 3칸), `V14__master_code_as_enum.sql`(REF_KIND `CODE`), `entity/MdmColumn.java`.

### TB_MDM_COLUMN_SYSTEM 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 서버 검사 |
|---|---|---|---|
| `COLUMN_ID`·`SYSTEM_CODE`·`PHYS_NAME` PK | -·시스템·실제 필드명 | 19 · 20 · 50 CHAR | 시스템 목록·50자 |
| `TRANSFORM` | 변환 규칙 | 50 CHAR | 50자 |
| `NOTE` | note | 4000 BYTE | 4,000바이트 |

- 근거: `V1__baseline.sql` :237, `entity/MdmColumnSystem.java`. 같은 시스템 안 필드명 유일은 DB 제약이 없습니다.

## 런타임

1. 화면이 `/api/mdm/oasis/columnMng/{action}` 을 호출합니다. BFF 가 인증 헤더를 붙여 `MDM_WAS_URL` 로 전달합니다.
2. BFF 가 화면 OBJECT × action 권한을 검사합니다. 팝업은 자기 OBJECT(`termRegPop`·`domainRegPop`·`codeRegPop`) × action 으로 검사합니다.
3. 저장 계열은 서버가 역할을 한 번 더 검사합니다. `columnMng/save`·`termRegPop/reg` 는 표준 관리자 역할을 검사하고, `domainRegPop`·`codeRegPop` 은 역할 검사가 없습니다.
4. 저장이 커밋되면 `TB_MDM_META_REV` 에 기록된 키로 업무 모듈에 확인 신호를 보냅니다. 신호는 최선 노력 방식이라 실패해도 저장에 영향이 없습니다.

- 업무 오류는 `meta.message` 만 화면에 전달됩니다. 화면은 이 문구를 오류 창에 그대로 표시합니다.
- 그리드 `systems`·`terms` 는 빈 목록이어도 항상 전달합니다. 빠지면 OASIS 파라미터 바인딩이 실패합니다(`api.ts` `saveColumn` :126).
- 값이 null·undefined 인 칸은 요청에서 제외합니다. OASIS 가 null 타입을 정하지 못해 요청이 실패하기 때문입니다(`api.ts` `callOasis` :42).

## 장애 대응

### 저장이 안 될 때 볼 순서

1. 오류 창 문구의 코드(`MDM016`-`MDM020`)를 아래 표에서 찾으세요.
2. `MDM016` 이면 사용자 역할에 `MDM_STD_ADMIN` 이 있는지 확인하세요. 버튼 표시 여부와 별도로 서버가 역할을 검사합니다.
3. `MDM017` 이면 「컬럼명 자동 생성」에서 같은 논리명을 [분해]해 `***` 위치를 확인하세요. 서버는 저장 시 논리명을 다시 분해합니다.
4. 버튼 자체가 표시되지 않으면 권한 작업대에서 `columnMng` 의 `save`·`compare`, 팝업 OBJECT 의 `reg`·`confirm` 권한을 확인하세요.

### 거절 문구

| 문구 | 원인 | 조치 |
|---|---|---|
| `표준 관리자 역할이 있어야 할 수 있습니다` (MDM016) | 역할 없음 | 표준 관리자 역할 부여 |
| `미등록 용어(***)가 남아 있어 저장할 수 없습니다` (MDM017) | 사전에 없는 낱말·약어 없는 용어 | 용어 등록 또는 약어 보충 |
| `한 시스템 안에서 필드명 하나는 컬럼 하나에만 붙일 수 있습니다` (MDM018) | 다른 컬럼이 같은 별칭을 사용함(대소문자 무시) | 문구에 나온 컬럼에서 먼저 별칭 제거 |
| `같은 논리명 또는 물리명의 컬럼이 이미 있습니다` (MDM019) | 중복 컬럼 | 기존 컬럼을 열어 수정 |
| `같은 표기·의미 번호 또는 영문 약어의 용어가 이미 있습니다` (MDM020) | 팝업 용어 중복 | 의미 번호나 약어 변경 |
| `마스터 코드 '…' 가 없거나 확정·작성 중인 버전이 없습니다` | 원장에 없거나 RELEASED·DRAFT 모두 없음 | 마스터 코드 ID 확인 |
| `카테고리 '…' 는 마스터 코드 '…' 의 RELEASED 버전에서 유효하지 않습니다 …` | 확정 대기 코드에 BASE 아닌 카테고리 | 카테고리를 비움(BASE) |
| `시스템 '…' 는 쓸 수 없습니다` | `TB_MDM_SYSTEM` 에 없거나 `SELF_YN = 'Y'` | 시스템 목록 확인 |

- 거절되면 저장 전체를 롤백합니다. 메타 변경 기록도 남지 않습니다.

## 확인 필요

소스를 확인하며 찾은 불일치입니다. 수정하지 않고 기록만 해 둡니다.

- **기본 타입이 지워질 수 있음**: 화면 저장 요청에 `dataType`·`length`·`scale` 이 없습니다(`save-form.ts:45-61`). 서버는 도메인도 CODE 도 아닌 컬럼이면 요청 값을 그대로 사용하므로 NULL 로 저장합니다(`ColumnMngService.java:464-467`, `:487-489`). `V12__column_base_type_backfill.sql` 이 채운 기본 타입이 이 화면 저장 한 번으로 비워질 수 있습니다. 실측하지 않았습니다.
- **도메인 칸이 다른 화면 권한을 씀**: 상세 「도메인」 찾기는 `ruleEdit/search` 를 호출합니다(`api.ts:72-79`). `ruleEdit`×`search` 권한이 없는 사용자는 찾기가 거절될 수 있습니다. 실측하지 않았습니다.
- **사용자 문서의 확정 조건**: `user.md:242` 는 「확정(RELEASED) 버전이 있어야 저장됩니다」, `user.md:284` 는 `… RELEASED 버전이 없습니다` 라고 적혀 있습니다. 서버는 DRAFT 만 있는 코드도 BASE 로 연결하고(`MasterCodeRefCheck.java:49-62`), 문구는 `… 확정·작성 중인 버전이 없습니다` 입니다(`ColumnMngService.java:615`).
- **약어 사용 중 문구**: `user.md:166` 은 `약어 사용 중 — 대안: …` 입니다. 팝업 안내는 `<약어> 사용 중 — 대안: …`(`termRegPop.tsx:345`), 서버 거절은 `약어 X 사용 중. 대안 …`(`TermRegPopService.java:131-132`)입니다.
- **시스템 필드 새 행 기본값**: 새 행 실제 필드명은 `ZZ_` + 표준 물리명입니다(`ColumnDetailForm.tsx:475`). 물리명이 48자를 넘으면 기본값이 50자를 넘어 저장이 거절됩니다(`ColumnMngService.java:686`). 그리드 칸에는 입력 길이 제한이 없습니다.
- **DTO 주석**: `ColumnMngSaveRequest.java:28` 은 참조 종류를 「null 또는 MASTER」로 적었지만 서비스는 `CODE` 도 허용합니다(`ColumnMngService.java:606`).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dma/columnMng/page.tsx` | 조회조건·목록·저장·권한 판정 |
| 화면 | `…/columnMng/NameGenPanel.tsx` · `tokens.ts` | 분해 결과, 토큰 조합, 상세에 적용 |
| 화면 | `…/columnMng/ColumnDetailForm.tsx` · `CodePickerModal.tsx` · `DescriptionField.tsx` | 상세 폼, 시스템 필드 그리드, 마스터 코드 찾기 |
| 화면 | `…/columnMng/api.ts` · `save-form.ts` · `types.ts` | 호출, 저장 선검사, 형식 |
| 팝업 | `…/pages/dma/termRegPop/` · `…/pages/dma/domainRegPop/` · `…/pages/dmc/codeRegPop/` | 용어·도메인·마스터 코드 등록 |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dma/columnMng.bpmn` | action 분기 4개 |
| 서비스 | `src/backend/mdm/lib/…/dma/columnMng/service/ColumnMngService.java` · `ColumnSearchPrefilter.java` · `ColumnDomainDetailReader.java` | 조회·분해·저장 |
| 서비스 | `…/dma/termRegPop/service/TermRegPopService.java` · `…/dma/domainRegPop/service/DomainRegPopService.java` · `…/dmc/codeRegPop/service/CodeRegPopService.java` | 팝업 서비스 |
| 규칙 | `…/dma/naming/*` · `…/common/naming/NamingRules.java` | 분해·약어·형식·길이 |
| 규칙 | `…/common/mastercode/MasterCodeRefCheck.java` · `MasterCodePicker.java` · `…/common/metarev/MetaRevisionRecorder.java` | 마스터 코드 판정·찾기, 메타 기록 |
| 모델 | `…/entity/MdmColumn.java` · `MdmColumnSystem.java` · Flyway `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle/` | 테이블 매핑 |
| 시험 | `src/backend/mdm/api/src/test/java/com/dongkuk/dmes/mdm/dma/columnMng/*` · `…/termRegPop/*` · `…/domainRegPop/*` · `…/dmc/codeRegPop/*` | 저장 규칙·조회·팝업 |
| 시험 | `src/frontend/m-mdm/tests/dma/columnMng/*` · `tests/dma/domainRegPop/*` · `tests/dmc/codeRegPop/*` | 화면 선검사·토큰·폼 |
