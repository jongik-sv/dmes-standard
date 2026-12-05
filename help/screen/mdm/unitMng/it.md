---
이름: 단위 마스터 — IT 담당자 안내
설명: 단위 저장·삭제 규칙, 환산 계산식, 거절 문구와 소스 위치를 설명합니다
찾는 말: [단위 저장 규칙, 기준 단위 일관성, 환산 계산식, 단위 삭제 거절, MdmUnitReferenceSpi, UnitForbiddenCodes, NUMBER(18,9), convertPreview]
---

# 단위 마스터 IT 담당자 안내

단위 마스터 화면의 저장·삭제 규칙, 환산 계산, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 단위 마스터 · `mdm:dma/unitMng` · 메뉴 마루 MDM > 용어·도메인 |
| OASIS 서비스 | `/api/mdm/oasis/unitMng/{action}` |
| 동작 | `search` · `save` · `delete` · `compare`(환산 미리보기) |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dma/unitMng.bpmn` |
| 서비스 빈 | `unitMngService` → `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dma/unitMng/service/UnitMngService.java` |
| 주 테이블 | `TB_MDM_UNIT`(저장) |
| 함께 조회하는 테이블 | `TB_MDM_DOMAIN`(삭제 전 참조), `TB_MDM_LAYOUT_ITEM`(삭제 전 참조, SPI 경유) |
| 트랜잭션 | BPMN 한 번 = 트랜잭션 한 번. 서비스에 `@Transactional` 을 붙이지 않습니다(:40 주석, OASIS 파라미터 바인딩 문제) |
| 줄 번호 기준 | `d0f569e59` |

## 업무 목적

- 단위 코드, 차원, 기준 단위, 환산 계수를 한 곳에서 관리합니다.
- 차원마다 기준 단위는 하나입니다. 환산은 기준 단위를 거쳐 계산합니다.
- 도메인 관리에서 도메인의 단위를 선택할 때 이 테이블을 사용합니다. 레이아웃 항목의 단위·전송 단위도 이 테이블을 FK 로 참조합니다.
- 환산 계산은 서버에서만 합니다. 화면은 서버 값의 표시 형식만 바꿔 표시합니다(I2).

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 새 차원 도입 | 그 차원의 첫 단위를 기준 단위(계수 1)로 등록 | 같은 화면에서 나머지 단위 등록 |
| 새 단위 추가 | 기존 차원을 선택하고 계수 입력 | 도메인 관리 |
| 단위 폐기 | 도메인·레이아웃 항목 참조를 먼저 제거 | 도메인 관리, 레이아웃 관리 |

## 핵심 규칙

### 환산 계산식

`convertPreview` :213 이 유일한 계산 근원입니다.

```text
환산값 = 값 × 입력 단위.FACTOR ÷ 대상 단위.FACTOR
나눗셈 = MathContext(34, HALF_UP), 결과 = setScale(9, HALF_UP)
```

- 차원이 다른 두 단위는 환산하지 않습니다(I1).

### 저장 규칙

`save` :107 에서 검사합니다.

- 단위 코드·기준 단위는 `^[A-Za-z0-9_]{1,20}$`, 차원은 `^[A-Za-z0-9_]{1,50}$` 입니다(I20, :49-50).
- 고정 계수가 없는 단위 코드(`MONTH`·`MON`·`YEAR`·`YR`·`BIZDAY`·`WORKHOUR`, 대소문자 무시)는 등록하지 않습니다(I4, `UnitForbiddenCodes`).
- 같은 차원에 다른 단위가 없으면 이 단위가 기준 단위이며, 계수는 1이어야 합니다.
- 같은 차원에 다른 단위가 있으면 기준 단위가 기존 값과 같아야 합니다(I3).
- 등록 시 `CHG_SEQ` = 0 으로 저장하고, 수정 시에는 변경하지 않습니다(I16).

### 삭제 규칙

`delete` :167 에서 검사합니다.

- 도메인이 이 단위를 참조하면 거절합니다(I5(a)).
- `MdmUnitReferenceSpi` 를 구현한 영역(현재는 레이아웃 항목)이 참조하면 거절합니다.
- 차원의 기준 단위이면서 같은 차원에 다른 단위가 남아 있으면 거절합니다(I5(b)).

## 로직 상세

- 「소스」 줄에 줄 번호만 적힌 항목은 `UnitMngService.java` 의 줄 번호입니다.

### 저장

<details open>
<summary>**P-01** 입력 형식 검증</summary>

- **입력**: `unitCode`·`dimension`·`baseUnit`·`factor`(문자열)
- **처리**:
  1. 앞뒤 공백을 제거하고 정규식으로 검사합니다
  2. `parseFactor` 가 계수를 `BigDecimal` 로 변환하고 범위를 검사합니다. 0 이하, 정수부 10자리 이상, 소수 9자리에서 반올림하면 0이 되는 값은 거절합니다
- **출력**: 정리된 값과 계수
- **예외**: `단위 코드는 영문·숫자·밑줄 20자 이내여야 합니다.` · `차원은 영문·숫자·밑줄 50자 이내여야 합니다.` · `기준 단위 값이 올바르지 않습니다.` · `환산 계수는 필수입니다.` · `환산 계수는 0보다 큰 숫자여야 합니다.` · `환산 계수의 정수부는 9자리를 넘을 수 없습니다.` · `환산 계수가 너무 작습니다. …`
- **소스**: `save` :111-124 · `parseFactor` :252 · `FACTOR_UPPER_LIMIT` :53 · `FACTOR_LOWER_LIMIT` :55
</details>

<details>
<summary>**P-02** 금지 코드·기준 단위 일관성</summary>

- **입력**: P-01 결과
- **처리**:
  1. `UnitForbiddenCodes.isForbidden` 으로 금지 코드를 걸러냅니다
  2. `findByDimension(dimension)` 결과에서 자기 자신을 제외한 단위를 확인합니다
  3. 없으면 `unitCode = baseUnit`, `factor = 1` 인지 확인합니다
  4. 있으면 첫 행의 `BASE_UNIT` 과 입력 기준 단위가 같은지 확인합니다
- **출력**: 없음(통과)
- **예외**: `월·년·영업일·근무시간처럼 고정 계수가 없는 단위는 등록할 수 없습니다.` · `새 차원의 첫 단위는 그 자신이 기준 단위(계수 1)여야 합니다.` · ``이 차원의 기준 단위는 이미 `X` 로 정해져 있습니다.``
- **소스**: :126-148 · `dma/unitMng/UnitForbiddenCodes.java`
</details>

<details>
<summary>**P-03** 등록·수정 저장</summary>

- **입력**: P-01·P-02 를 통과한 값
- **처리**: `findById` 로 조회하고, 없으면 새 entity 를 생성합니다. 새 행만 `CHG_SEQ` 를 0 으로 설정합니다
- **출력**: `TB_MDM_UNIT` upsert. 감사 칸은 `CactusAuditEntity` 가 채웁니다. 응답은 저장한 행 1건
- **화면**: 응답을 받으면 현재 조건으로 다시 조회하고 선택을 해제합니다(`page.tsx` `handleSave` :166)
- **소스**: :150-160 · `entity/MdmUnit.java`
</details>

### 삭제

<details>
<summary>**P-04** 참조 검사 후 삭제</summary>

- **입력**: `unitCode`
- **처리**:
  1. 행이 없으면 거절합니다
  2. `MdmDomainRepository.existsByUnitCode` 로 도메인 참조를 확인합니다
  3. 모든 `MdmUnitReferenceSpi` 빈에 차례로 참조 여부를 확인합니다. 레이아웃은 `UNIT_CODE`·`TRANS_UNIT` 둘 다 확인합니다
  4. 기준 단위이면 같은 차원에 다른 단위가 있는지 확인합니다
  5. 모두 통과하면 삭제합니다
- **출력**: `cntMerge` = 1
- **예외**: `삭제할 단위 코드가 없습니다.` · `삭제 대상 단위를 찾을 수 없습니다: X` · `다른 데이터(도메인)가 이 단위를 참조하고 있어 삭제할 수 없습니다.` · `다른 데이터(레이아웃 항목)가 …` · `이 단위는 차원의 기준 단위이며 같은 차원에 다른 단위가 남아 있어 삭제할 수 없습니다.`
- **소스**: `delete` :167-204 · `dmb/layout/LayoutUnitReferenceSpi.java`
</details>

### 환산

<details>
<summary>**P-05** 환산 미리보기</summary>

- **입력**: `value`·`fromUnitCode`·`toUnitCode`
- **처리**:
  1. 화면 `ConvertCalculator` 는 값을 입력받고 300ms 뒤 같은 차원의 단위마다 `compare` 를 병렬로 호출합니다
  2. 서버는 두 단위를 조회해 차원이 같은지 확인한 뒤 계산식으로 계산합니다
- **출력**: `value`(소수 9자리)·`fromUnitCode`·`toUnitCode`·`dimension`. 화면은 천 단위 쉼표, 유효숫자 15자리로 표시합니다
- **예외**: `변환할 단위 두 개를 모두 선택하세요.` · `환산할 값이 올바른 숫자가 아닙니다.` · `단위를 찾을 수 없습니다: X` · `서로 다른 차원끼리는 변환할 수 없습니다.` 실패한 칸은 「계산 실패」로 표시하고, 첫 오류만 창으로 알립니다
- **소스**: `convertPreview` :213-246 · `ConvertCalculator.tsx` :54-75 · `types.ts` `formatConvertedValue` :118
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 처리 |
|---|---|---|---|
| `search` | `search` :72 | TB_MDM_UNIT 전체 | `findAll` 뒤 메모리에서 거릅니다. 단위 코드는 대소문자 무시 부분 일치, 차원은 대소문자 무시 완전 일치 |
| `search` + `optionsOnly` | 같음 | 같음 | 목록은 비우고 콤보 값만 반환합니다. 화면 진입 시 호출합니다(`loadUnitOptions`) |

- 응답 `dimensionOptions` 는 차원별로 처음 나오는 행의 기준 단위입니다. 조건과 상관없이 전체 행으로 만듭니다(:86-92).
- 응답 `unitOptions` 는 환산 계산기 콤보용 전체 단위입니다. 차원·단위 코드 순입니다(:96-99).
- 첫 진입 시 목록을 자동 조회하지 않습니다(`page.tsx` :118).

## 데이터

### TB_MDM_UNIT 컬럼

| 컬럼 | 화면 칸 | DB | 사용처 |
|---|---|---|---|
| `UNIT_CODE` PK | 단위 코드 | VARCHAR2(20 CHAR) | 화면 입력 20자. 수정 시 잠김 |
| `DIMENSION` | 차원 | VARCHAR2(50 CHAR) | 같은 차원끼리만 환산(계산) |
| `BASE_UNIT` | 기준 단위 | VARCHAR2(20 CHAR) | 화면에서 직접 수정 불가. 차원을 선택하면 채워짐 |
| `FACTOR` | 환산 계수 | NUMBER(18,9) | 환산식(계산) |
| `CHG_SEQ` | 없음 | NUMBER(19) 기본 0 | 등록 시 0 |

- 길이 근거: `V1__baseline.sql` :979(`src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle/`), `entity/MdmUnit.java` :23-37.
- FK: `TB_MDM_DOMAIN.UNIT_CODE`(:1073), `TB_MDM_LAYOUT_ITEM.TRANS_UNIT`·`UNIT_CODE`(:1079-1080) 가 이 테이블을 참조합니다.

## 장애 대응

| 증상 | 원인 | 조치 |
|---|---|---|
| 「이 차원의 기준 단위는 이미 … 정해져 있습니다」 | 같은 차원 단위가 다른 기준 단위를 사용함 | 차원 콤보에서 기존 차원을 선택해 기준 단위를 자동으로 채움 |
| 「새 차원의 첫 단위는 …」 | 새 차원인데 기준 단위·계수가 자기 자신·1 이 아님 | 기준 단위 = 단위 코드, 계수 1 로 저장 |
| 「다른 데이터(…)가 이 단위를 참조하고 있어 …」 | 도메인·레이아웃 항목이 참조함 | 해당 화면에서 단위를 변경한 뒤 삭제 |
| 환산값이 「계산 실패」 | 서버 거절 또는 단위 없음 | 오류 창 문구를 위 표에서 확인 |
| 저장 오류가 화면에 표시되지 않음 | OASIS 는 거절을 HTTP 200 + `meta.success=false` 로 반환함 | `api.ts` 가 `callOasisAt` 공통 계약을 사용하는지 확인 |

## 확인 필요

- **차원 옮기기**: 수정 시 차원 칸을 변경할 수 있습니다(`UnitDetailForm.tsx:100`). 저장할 때는 새 차원의 일관성만 검사하고 기존 차원은 검사하지 않습니다(`UnitMngService.java:133-148`). 같은 차원에 다른 단위가 남은 기준 단위를 다른 차원으로 옮기면, 삭제(:189-196)는 거절하지만 저장은 거절하지 않습니다.
- **기준 단위 계수**: 다른 단위가 있는 차원에서 기준 단위 자신을 수정하면 계수가 1인지 검사하지 않습니다(`UnitMngService.java:142-147`). 1이 아닌 계수가 저장되면 환산식의 기준이 바뀝니다.
- **차원 입력 길이**: 새 차원 입력(`UnitDetailForm.tsx:97-104`)에 50자 제한이 없습니다. 서버(:118-119)가 거절합니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dma/unitMng/page.tsx` | 조회조건·목록·저장·삭제 |
| 화면 | `…/unitMng/UnitDetailForm.tsx` | 상세 폼, 차원 선택·새 차원 |
| 화면 | `…/unitMng/ConvertCalculator.tsx` · `types.ts` | 환산 계산기, 값 해석·표시 형식 |
| 화면 | `…/unitMng/api.ts` | OASIS 호출 |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dma/unitMng.bpmn` | action 분기 |
| 서비스 | `…/mdm/dma/unitMng/service/UnitMngService.java` · `UnitForbiddenCodes.java` | 조회·저장·삭제·환산 |
| 모델 | `…/mdm/entity/MdmUnit.java` · `repository/MdmUnitRepository.java` | 테이블 매핑 |
| 참조 | `…/mdm/contract/dictionary/MdmUnitReferenceSpi.java` · `dmb/layout/LayoutUnitReferenceSpi.java` | 삭제 전 다른 영역 참조 |
| 시험 | `src/backend/mdm/api/src/test/java/com/dongkuk/dmes/mdm/dma/unitMng/UnitMngServiceTest.java` · `src/frontend/m-mdm/tests/dma/unitMng/` | 저장·삭제 규칙, 계수 범위, 계산기 |
