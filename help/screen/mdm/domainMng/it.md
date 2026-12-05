---
이름: 도메인 관리 — IT 담당자 안내
설명: 도메인 저장 검사, 상속 규칙, 하위 재검사, 삭제 이관과 소스 위치를 설명합니다
찾는 말: [도메인 저장 거부, MDM015, ROW_VERSION_CONFLICT, R06, S01, S02, W01, 부모 연결 제거, 하위 재검사, 도메인 삭제, structure-change-allowed, DomainRuleChecker]
---

# 도메인 관리 IT 담당자 안내

도메인 관리 화면의 검사 규칙, 상속, 저장·삭제 흐름, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 도메인 관리 · `mdm:dma/domainMng` · 메뉴 마루 MDM > 용어·도메인 |
| OASIS 서비스 | `/api/mdm/oasis/domainMng/{action}` |
| 동작 | `search` · `view` · `validate`(검사만) · `execute`(서버 미리보기) · `save` · `delete` |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dma/domainMng.bpmn` |
| 서비스 빈 | `domainMngService` → `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dma/domainMng/service/DomainMngService.java` |
| 검사 클래스 | 같은 폴더의 `DomainRuleChecker`(거부·경고) · `DomainChangeClassifier`(변경 분류) · `DomainUnlinkMaterializer`(연결 제거·삭제 때 값 복사) · `DomainTestCaseRunner`(테스트 케이스) |
| 주 테이블 | `TB_MDM_DOMAIN`(저장) |
| 함께 사용하는 테이블 | `TB_MDM_COLUMN`·`TB_MDM_RULE_VAR`(삭제 때 `DOMAIN_ID` 이관), `TB_MDM_UNIT`(단위 확인), `TB_MDM_META_REV`(메타 캐시 무효화 기록) |
| 트랜잭션 | BPMN 한 번 = 트랜잭션 한 번. `save` 는 하위 재검사에서 예외가 발생하면 자기 행 저장까지 롤백합니다. `delete` 는 `TransactionTemplate`(REQUIRED)로 감쌉니다 |
| 줄 번호 기준 | `d0f569e59` |

## 업무 목적

- 컬럼이 따르는 값의 정의(종류·타입·길이·소수·단위·검증식)를 도메인으로 묶어 관리합니다.
- 도메인은 부모-자식 트리입니다. 자식은 부모 정의를 상속하며 더 좁은 범위로만 지정할 수 있습니다.
- 표준식(값 하나만 검사하는 식)과 비즈니스식(다른 컬럼을 변수로 사용하는 식)이 있습니다. 테스트 케이스로 식을 검증합니다.
- 저장 전에 반드시 [도메인검증] 을 거칩니다. 검증한 초안과 현재 초안이 같고 오류가 없을 때만 [저장] 이 활성화됩니다(`page.tsx` :246).

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 새 값 정의 | [도메인 등록] 또는 [하위 도메인 등록] → 검증 → 저장 | 컬럼 사전 |
| 트리 정리 | [부모 연결]·[연결 제거] | - |
| 도메인 폐기 | [도메인 삭제]. 하위·참조를 부모로 이관 | 컬럼 사전에서 결과 확인 |

## 핵심 규칙

### 상속

```text
유효 길이·소수·단위 = 자기 값 ?: 가장 가까운 조상 값       (대체 상속)
유효 표준식·비즈니스식 = 조상 식 && … && 자기 식           (누적 상속)
자식 길이 ≤ 부모 유효 길이, 자식 소수 ≤ 부모 유효 소수     (R06)
자식 종류·타입·단위 = 부모 값                              (S02)
```

- 트리 깊이는 50 까지 확인합니다(`DomainTreeSnapshot.MAX_DEPTH`). 50을 넘거나 자기 자신으로 돌아오면 순환(R07)입니다.
- 유효값은 저장하지 않고 조회 때마다 조립합니다(`DomainChainAssembler`).

### 변경 분류

`DomainChangeClassifier.classify` 가 결정합니다. 여러 분류에 해당하면 표의 위쪽 분류가 우선합니다.

| 분류 | 바뀐 칸 | 결과 |
|---|---|---|
| `NEW` | 새 행 | 자기 검사만 |
| `STRUCTURAL` | 종류·타입·단위 | 운영은 S01 거부. 개발 설정에서는 하위가 있을 때만 S07 거부 |
| `PARENT_CHANGE` | 부모 | 경고 W04, 하위 재검사 |
| `NARROW_OR_WIDEN` | 길이·소수·표준식·비즈니스식 | 하위 재검사 |
| `COMPATIBLE` | 이름·표준명·정의·예시·테스트 케이스 | 자기 검사만 |

- 부모가 바뀔 때 단위 칸은 구조 칸으로 간주하지 않습니다. 유효 단위가 그대로인지는 S02 로 검사합니다.

## 검사 코드

`DomainIssueCode` 의 문구입니다. 거부(R·S)가 하나라도 있으면 `DomainRejections.reject` 가 `MDM015` `도메인 저장 거부: 코드[대상] 내용; …` 예외를 발생시킵니다.

| 코드 | 문구 | 담당 |
|---|---|---|
| R01 · R02 · R04 · S05 | 식 해석·함수·표준식 변수·식 작성 규칙 | `DomainExpressionCompiler` |
| R03 | 검증식 결과가 참·거짓이 아닙니다(예시·케이스 값으로 평가) | `DomainTestCaseRunner.checkResultTypes` :99 |
| R05 | 컬럼 사전에 없는 변수입니다 | `columnDictionary` :202 |
| R06 | 길이·소수 자리는 부모 이하로만 정할 수 있습니다 | `inheritance` :289 · `descendantLengthIssues` :118 |
| R07 | 상속이 순환합니다 | `cycle` :219 |
| R08 | 테스트 케이스가 기대와 다릅니다 | `DomainTestCaseRunner` |
| S01 · S07 | 구조 변경 거부 | `structural` :245 |
| S02 | 부모에서 고정된 속성입니다 | `inheritance` · `parentUnit` :265 |
| S04 | FLAG 최상위 도메인은 허용 값 목록(표준식)이 필요합니다 | `check` :77 |
| S06 | 필수 입력·형식 | `requiredAndFormat` :144 |
| W01-W07 | 경고(저장은 됨) | W01 은 화면이 저장 전에 한 번 더 확인을 요청합니다 |

- 「소스」 줄 번호는 `DomainRuleChecker.java` 기준입니다.
- S06 세부: 도메인명 필수, 표준명 `^[A-Z][A-Z0-9_]*$` 50자, 종류·타입이 열거값, 길이·소수 0 이상, 단위가 단위 원장에 있음, QTY 는 NUMBER·최상위는 단위 필수, 소수 ≤ 유효 길이, 4000바이트 칸 상한.

## 처리 흐름

```mermaid
flowchart TD
  A["화면 도메인검증<br/>action validate"] --> P1["P-01 자기 행 검사<br/>구체화·검사·분류"]
  P1 --> P2["P-02 하위 미리 검사<br/>메모리 스냅샷"]
  P2 --> B{"오류 없음<br/>초안 그대로"}
  B -->|저장| P3["P-03 동시 수정 검사<br/>VER 비교"]
  P3 --> P4["P-04 자기 행 다시 검사"]
  P4 --> P5["P-05 자기 행 쓰기"]
  P5 --> P6["P-06 하위 재검사<br/>쓰고 난 DB 기준"]
  P6 --> P7["P-07 메타 변경 기록"]
  P4 -. 거부 .-> X["MDM015<br/>트랜잭션 롤백"]
  P6 -. 거부 .-> X
  P3 -. VER 다름 .-> Y["MDM001"]
```

## 로직 상세

- 「소스」에 줄 번호만 있는 항목은 `DomainMngService.java` 의 줄 번호입니다.

### 검증 P-01-P-02

<details open>
<summary>**P-01** 자기 행 검사</summary>

- **입력**: 초안 칸, `testCases`·`examples` 그리드
- **처리**:
  1. 저장된 행에 부모가 있고 초안에 부모가 없으면(연결 제거) 상속받던 값을 초안에 복사합니다. 길이·소수·단위는 비어 있을 때만 채웁니다. 식은 `&&` 로 연결합니다
  2. `DomainRuleChecker.check` 로 거부·경고를 모두 수집합니다(첫 오류에서 멈추지 않음)
  3. 결과 타입을 확인하고 변경을 분류합니다. 부모가 바뀌면 W04(참조 컬럼·하위 수), 값을 복사했으면 W05 를 추가합니다
  4. 순환·부모 없음이 아니면 유효 정의를 조립해 자기 테스트 케이스를 실행합니다
- **출력**: 이슈, 분류·diff, 케이스 결과
- **소스**: `check` :505 · `parentImpact` :556 · `DomainUnlinkMaterializer.materialize` :39
</details>

<details>
<summary>**P-02** 하위 미리 검사(validate 만)</summary>

- **입력**: P-01 결과. 분류가 `NARROW_OR_WIDEN`·`PARENT_CHANGE` 일 때만
- **처리**: 초안을 얹은 메모리 스냅샷으로 하위의 길이·소수(R06)와 하위 테스트 케이스(R08)를 검사합니다
- **출력**: `ok`·`issues`·`classification`·`diff`·`testResults`·`effective`·`requiredVars`·`impact`. 저장 없음
- **화면**: 「검사 목록」·「영향도와 처리」에 표시하고 이 초안 키를 기억합니다. 초안이 바뀌면 [저장] 이 다시 비활성화됩니다
- **소스**: `validate` :184 · `runDescendants` :583 · 화면 `handleValidate` :207
</details>

### 저장 P-03-P-07

<details>
<summary>**P-03** 동시 수정 검사</summary>

- **입력**: `domainId`·`ver`
- **처리**: 행을 조회해 `VER` 이 요청과 다르면 거절합니다
- **예외**: `MDM001` `다른 사용자가 수정했습니다. 다시 불러오세요`
- **소스**: `save` :249-260
</details>

<details>
<summary>**P-04** 자기 행 다시 검사</summary>

- **처리**: P-01 과 같은 `check` 를 서버에서 다시 실행합니다. 화면의 검증 결과를 신뢰하지 않습니다
- **예외**: 거부 이슈가 있으면 `MDM015` `도메인 저장 거부: …`
- **소스**: :262-266 · `DomainRejections.reject`
</details>

<details>
<summary>**P-05** 자기 행 쓰기</summary>

- **처리**: 새 행이면 entity 를 생성하고 초안 값을 설정합니다. 표준식·비즈니스식은 AST JSON(`STD_AST`·`BIZ_AST`)도 함께 저장합니다. 예시·테스트 케이스는 JSON 입니다
- **출력**: `TB_MDM_DOMAIN` upsert(`saveAndFlush`)
- **소스**: :268-272 · `apply` :619
</details>

<details>
<summary>**P-06** 하위 재검사</summary>

- **입력**: 분류가 `NARROW_OR_WIDEN`·`PARENT_CHANGE` 일 때만
- **처리**: 저장한 뒤 DB 를 다시 조회해 하위 R06·R08 을 검사합니다
- **예외**: 오류가 있으면 `MDM015` 예외를 발생시키고 P-05 저장까지 롤백합니다
- **출력**: 경고는 `warnings`, 다시 실행한 하위 ID 는 `rerunDomainIds`
- **소스**: :274-286
</details>

<details>
<summary>**P-07** 메타 변경 기록</summary>

- **처리**: `MetaRevisionRecorder.domain` 이 이 도메인·하위·참조 컬럼을 `TB_MDM_META_REV` 에 기록합니다. `COMPATIBLE` 이 아니면 그 컬럼을 사용하는 확정 전문까지 확장해 기록합니다
- **출력**: `domainId`·`ver`·`classification`·`warnings`·`rerunDomainIds`. 화면은 「저장했습니다.」를 표시한 뒤 다시 조회하고 그 도메인을 엽니다
- **소스**: :287-298 · `common/metarev/MetaRevisionRecorder.java` :116
</details>

### 삭제 P-08-P-10

<details>
<summary>**P-08** 하위 흡수 검사</summary>

- **입력**: `domainId`·`ver`
- **처리**:
  1. VER 을 비교합니다(MDM001)
  2. 직속 하위마다 삭제할 도메인의 자기 값을 흡수한 초안을 만들어(`absorb`) 메모리 스냅샷에 반영합니다
  3. 삭제 전 하위 오류를 기준으로 삼고, 삭제 후 새로 생긴 오류만 거부합니다
- **예외**: 새 오류가 있으면 `MDM015`. 삭제 전부터 있던 오류는 `preexistingIssues` 로 반환합니다
- **소스**: `deleteInTx` :323-366 · `childIssues` :461 · `DomainUnlinkMaterializer.absorb` :73
</details>

<details>
<summary>**P-09** 하위·참조 옮기기</summary>

- **처리**:
  1. 메타 변경을 먼저 기록합니다(저장 후에는 참조를 확장할 수 없음)
  2. 하위의 부모를 삭제할 도메인의 부모로 변경합니다
  3. `TB_MDM_COLUMN`·`TB_MDM_RULE_VAR` 의 `DOMAIN_ID` 를 삭제할 도메인의 부모로 이관합니다. 부모가 없으면 비웁니다
  4. 비운 컬럼은 삭제한 도메인의 유효 타입·길이·소수를 기본 타입으로 복사합니다. 타입이 NUMBER·STRING·BOOLEAN·DATE 이외이면 W06 경고만 기록합니다
  5. 비운 룰 변수는 `DATA_TYPE` 이 비어 있을 때 유효 타입을 설정합니다
- **소스**: :368-416
</details>

<details>
<summary>**P-10** 행 삭제·사후 검사</summary>

- **처리**: 행을 삭제한 뒤 DB 를 다시 조회해 이관한 하위를 검사합니다. 기존 오류를 제외한 새 오류가 있으면 예외를 발생시켜 모두 롤백합니다. 룰 변수를 이관한 룰마다 메타 변경을 기록합니다
- **출력**: `newParentDomainId`·`movedDomainIds`·`movedColumnCount`·`baseTypedColumnCount`·`movedRuleVarCount`·`warnings`·`preexistingIssues`
- **화면**: 「삭제했습니다. 하위 도메인 n개·참조 컬럼 n개를 옮겼습니다.」
- **소스**: :418-445 · 화면 `doDelete` :254
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 처리 내용 |
|---|---|---|---|
| `search` | `search` :123 | TB_MDM_DOMAIN 전체(스냅샷) | 도메인명·표준명 부분 일치(대소문자 무시)·종류 같음. 일치 행과 그 조상을 DFS 순으로 반환. `MATCHED`·유효값·`CHILD_COUNT` 를 추가 |
| `view` | `view` :162 | 스냅샷, 영향 조회 | 상세, 비즈니스식이 요구하는 변수와 컬럼 사전 등록 여부, 영향도 표, `structureChangeAllowed` |
| `execute` | `execute` :216 | 스냅샷 | 편집 중인 식을 컴파일하고 유효 식을 조립해 입력값을 평가. 저장 없음 |

- 영향도 표(`impactTable` :708) = 하위 도메인·참조 컬럼(재귀 조회) + 룰 변수·레이아웃 항목·기타 참조(`MdmDomainImpactLookup`) + 영향 시스템.
- 화면은 식·입력값이 바뀌면 400ms 뒤 `execute` 를 호출합니다. `execute` 권한이 있을 때만 호출합니다(`page.tsx` :42, :67).
- [도메인검증]·[저장] 버튼은 `validate`·`save` 권한이 모두 있을 때만 표시됩니다(`page.tsx` :428).

## 데이터

| 컬럼 | 화면 칸 | DB | 비고 |
|---|---|---|---|
| `DOMAIN_ID` PK | 없음 | NUMBER(19) IDENTITY | |
| `DOMAIN_NAME` · `STD_NAME` | 도메인명 · 표준명 | 4000 BYTE · 50 CHAR | 표준명은 대문자·숫자·밑줄, 화면 50자 |
| `PARENT_DOMAIN_ID` | 부모 | NUMBER(19) | 자기 FK |
| `DOMAIN_KIND` · `DATA_TYPE` | 종류 · 데이터 타입 | 각 20 CHAR | 구조 칸 |
| `LENGTH` · `SCALE` | 길이 · 소수 | NUMBER(10) | 대체 상속 |
| `UNIT_CODE` | 단위 | 20 CHAR | `TB_MDM_UNIT` FK, 구조 칸 |
| `STD_RULE` · `BIZ_RULE` | 표준식 · 비즈니스식 | 각 4000 BYTE | 누적 상속 |
| `STD_AST` · `BIZ_AST` | 없음 | CLOB(JSON) | 저장 때 컴파일 결과 |
| `DESCRIPTION` · `EXAMPLES` · `TEST_CASES` | 정의 · 예시 · 테스트 케이스 | 4000 BYTE · 4000 BYTE(JSON) · CLOB(JSON) | |
| `VER` | 없음 | NUMBER(19) | 동시 수정 검사 |

- 근거: `V1__baseline.sql` :459, CHECK :489-494, FK :1057·:1072-1073·:1095(`src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle/`).
- `V14__master_code_as_enum.sql` 이 CODE 종류 도메인과 `MARU_CODE_ID`·`CATE_ID` 칸을 삭제했습니다.

## 런타임

| 설정 키 | 뜻 | 기본 |
|---|---|---|
| `mdm.domain.structure-change-allowed`(환경 변수 `MDM_DOMAIN_STRUCTURE_CHANGE_ALLOWED`) | 수정 때 종류·타입·단위 변경 허용 | `application.yml` false, `application-dev.yml`·`application-local.yml` true |

- 허용이면 S01 대신 하위가 있을 때만 S07 로 거부합니다. 참조 컬럼 수는 W07 경고로 표시합니다.
- 화면은 허용이어도 최상위 도메인만 구조 칸을 활성화합니다(`structure-lock.ts`).
- 저장·삭제는 `TB_MDM_META_REV` 에 변경을 기록합니다. 업무 모듈 메타 캐시는 이 기록을 보고 갱신합니다.

## 장애 대응

| 문구 | 원인 | 조치 |
|---|---|---|
| `다른 사용자가 수정했습니다. 다시 불러오세요` | VER 다름 | 행을 다시 선택해 수정한 뒤 검증·저장 |
| `도메인 저장 거부: R06 …` | 자식 길이·소수가 부모보다 큼(자기 또는 하위) | 메시지의 도메인 ID 를 열어 값을 축소 |
| `도메인 저장 거부: S01 …` | 운영에서 구조 칸 변경 | 새 도메인을 만들고 컬럼을 이관 |
| `도메인 저장 거부: R05 …` | 비즈니스식 변수가 컬럼 사전 물리명에 없음 | 컬럼 사전에 등록하거나 식을 수정 |
| `도메인 저장 거부: R08 …` | 테스트 케이스 불일치(하위 포함) | 「검사 목록」의 하위 재실행 결과 확인 |
| [저장] 이 안 눌림 | 검증 안 함, 검증 후 초안 변경, 오류 있음 | 화면 안내 문구에 따라 [도메인검증] 재실행 |

## 확인 필요

- **CODE 종류**: `V14__master_code_as_enum.sql:8` 이 CODE 종류를 삭제했고 화면 목록에도 없습니다(`DomainBasicForm.tsx:11-14`). 서버 열거형에는 남아 있어(`MdmDomainKind.java:8`) 검사(`DomainRuleChecker.java:159-161`)가 API 로 들어온 CODE 를 거부하지 않습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dma/domainMng/page.tsx` | 트리·상세·검증·저장·삭제·미리보기 |
| 화면 | `…/domainMng/components/` | 기본 폼, 식 편집, 테스트 케이스, 영향도, 검사 목록, 부모 연결 창 |
| 화면 | `…/domainMng/api.ts` · `preview.ts` · `structure-lock.ts` · `delete-confirm.ts` | API 호출, 표준식 미리보기, 잠금, 삭제 확인 문구 |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dma/domainMng.bpmn` | action 분기 |
| 서비스 | `…/mdm/dma/domainMng/service/` | 서비스·검사기·분류·구체화·케이스 실행 |
| 공용 | `…/mdm/common/dictionary/` | 트리 스냅샷, 체인 조립, 영향 조회 |
| 모델 | `…/mdm/entity/MdmDomain.java` · `contract/dictionary/MdmDomainKind.java` · `MdmDataType.java` | 테이블 매핑, 열거값 |
| 시험 | `src/backend/mdm/api/src/test/java/com/dongkuk/dmes/mdm/dma/domainMng/` · `src/frontend/m-mdm/tests/dma/domainMng/` | 거부 조건, 부모 연결, 삭제, 구조 변경 |
