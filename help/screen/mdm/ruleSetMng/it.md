---
이름: 룰 세트 조회·등록 처리 흐름
설명: 룰 세트 목록 계산 칸, 등록 규칙, 오류 대응과 소스 위치를 설명합니다
찾는 말: [룰 세트 등록 규칙, 세트 검사 계산, 표시 버전, 계산 상태, CREATED INUSE, RuleSetMngService, RuleSetIdRules, DUPLICATE_DATA, MDM013, 결과 변수 검색]
---

# 룰 세트 IT 담당자 안내

룰 세트 화면의 목록 계산, 등록 규칙, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 룰 세트는 룰 여러 개를 흐름으로 이은 판정 묶음입니다.
- 이 화면은 세트 조회와 빈 세트 등록만 담당합니다. 흐름 편집·버전 조작은 룰 세트 편집이, 확정은 룰 세트 확정이 담당합니다.
- 목록의 최종 결과 변수·입력 변수 수·세트 검사는 저장하지 않는 값입니다. 조회할 때마다 계산합니다.

| 항목 | 내용 |
|---|---|
| 화면 | 룰 세트 · `mdm:dme/ruleSetMng` · 메뉴 업무기준(dme) |
| OASIS 서비스 | `/api/mdm/oasis/ruleSetMng/{action}` |
| 동작 | `search` · `reg` |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dme/ruleSetMng.bpmn` |
| 서비스 빈 | `ruleSetMngService` → `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dme/ruleSetMng/service/RuleSetMngService.java` |
| 주 테이블 | `TB_MDM_RULE_SET`(저장) · `TB_MDM_RULE_SET_VER`(저장, 등록 시 1행) |
| 함께 조회하는 것 | 멤버 룰의 RELEASED 입출력(`common/rule/RuleIoReader`) |
| 트랜잭션 | 서비스에 `@Transactional` 없음(OASIS 파라미터 바인딩이 깨짐). 등록 시 `TransactionTemplate` 하나로 부모·버전 두 행을 함께 저장합니다 |
| 줄 번호 기준 | `d0f569e59` |

## 업무 목적

- 룰 세트 ID 를 정하고 빈 세트를 만드는 유일한 화면입니다. 세트 ID 는 등록 후 변경할 수 없습니다.
- 어떤 룰·결과 변수를 사용하는 세트인지 찾는 영향 조회 화면이기도 합니다. 룰을 수정하기 전에 이 화면에서 영향 범위를 확인합니다.
- 세트 삭제 기능은 없습니다. 사용하지 않는 세트는 룰 세트 편집에서 폐기합니다.

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 새 판정 묶음이 필요함 | 세트 ID·세트명 등록 | 룰 세트 편집(자동으로 열림) |
| 룰을 수정하거나 폐기하려 함 | 「담은 룰」로 그 룰을 사용하는 세트 조회 | 룰 세트 편집 |
| 어떤 값을 내는 세트를 찾음 | 「결과 변수」로 조회 | 룰 세트 편집 |

## 핵심 규칙

### 목록 계산

```text
표시 버전  = 지금 적용 중인 RELEASED, 없으면 VER 최대        (RuleSetVersionQueries.display)
계산 상태  = 저장 CREATED 이고 적용된 RELEASED 가 있으면 INUSE, 아니면 저장 상태   (RuleVersions.effectiveStatus)
멤버 룰    = 표시 버전의 RULE_IDS
세트 검사  = RuleSetAnalyzer.checks(멤버 룰, 멤버 룰의 지금 RELEASED 입출력)
```

- 세트 검사는 RULE_IDS 를 한 줄로 이은 목록 기준입니다. 흐름(분기·조건식·하위 세트)은 반영하지 않습니다. 세트 편집과 결과가 다를 수 있습니다(「확인 필요」 참고).
- 룰이 폐기되거나 새 버전이 적용되면 세트를 수정하지 않아도 검사 결과가 바뀝니다.
- DEPRECATED 세트는 검사를 실행하지 않습니다. 거부·경고 수는 0 으로 반환합니다(`toRow` :176).

### 등록 규칙

- 세트 ID = 컬럼 물리명 규칙(`NamingRules.STD_PHYS_NAME`), 50자 이하. 화면 검사는 안내용이고 서버가 다시 판정합니다.
- 세트명 필수·100자 이하, 설명 4,000바이트(UTF-8) 이하.
- 룰 담당자 역할(MDM013)이 있어야 합니다. 역할 판단은 `RuleStewardCheck` 한 곳에서만 합니다.
- 부모는 CREATED, 버전은 1.000 MAJOR DRAFT(룰 없음 `[]`, 소유자 = 등록자)로 저장합니다. 확정 후 적용되어야 INUSE 가 됩니다.

## 등록 흐름

action `reg` → `register` :193 의 흐름입니다.

```mermaid
flowchart TD
  A["등록 요청<br/>세트 ID·세트명·설명"] --> P1["P-01 입력 검사<br/>ID 규칙·세트명·설명 바이트"]
  P1 --> P2["P-02 담당자 역할·ID 중복"]
  P2 --> P3["P-03 부모 CREATED + 1.000 DRAFT 쓰기"]
  P3 --> R["응답 setId·rowVersion 0·ver 1.000<br/>화면이 세트 편집 탭을 엶"]
  P1 -. 거절 .-> X["BusinessException<br/>아무 행도 안 씀"]
  P2 -. 거절 .-> X
```

## 로직 상세

- 「소스」 줄에 줄 번호만 있는 항목은 `RuleSetMngService.java` 의 줄 번호입니다.

<details open>
<summary>**P-01** 입력 검사</summary>

- **입력**: `setId` · `setName` · `description`(화면이 앞뒤 공백을 제거해 전송, `api.ts` `registerSet`)
- **처리**:
  1. `RuleSetIdRules.validate`: 빈 값, 50자 초과, 물리명 규칙 위반을 거절합니다
  2. 세트명 빈 값·100자 초과를 거절합니다
  3. 설명은 `MdmTextLimits.overBytes` 로 UTF-8 바이트 수를 계산합니다(ORA-12899 예방)
- **출력**: 통과
- **예외**: `룰 세트 ID 는 필수입니다.` · `룰 세트 ID 는 컬럼 물리명 규칙(…)을 따라야 합니다: <ID>` · `세트명은 필수입니다.` · `세트명은 100자 이하여야 합니다.` · `설명은 4000바이트(한글 약 1,333자)를 넘을 수 없습니다.`
- **소스**: `register` :193-210 · `RuleSetIdRules.validate` :19 · 화면 검사 `types.ts` `setIdError` :69
</details>

<details>
<summary>**P-02** 담당자 역할·ID 중복 검사</summary>

- **입력**: 요청 사용자의 역할, P-01 을 통과한 세트 ID
- **처리**: `stewardCheck.requireSteward()` 를 호출한 뒤 `setRepository.existsById(id)` 로 같은 ID 가 있는지 확인합니다. 화면이 ID 를 대문자로 변환해 전송합니다
- **출력**: 통과
- **예외**: 역할 없음 → MDM013 `담당자 역할이 있어야 할 수 있습니다` · 중복 → `DUPLICATE_DATA` `이미 있는 룰 세트 ID 입니다: <ID>`
- **소스**: :211-214 · `common/rule/RuleStewardCheck.java`
</details>

<details>
<summary>**P-03** 부모·첫 버전 쓰기</summary>

- **입력**: 검사를 통과한 값, 등록자 ID(`MdmCurrentUser.userId`)
- **처리**: `TransactionTemplate` 안에서 `MdmRuleSet`(CREATED)를 저장하고, `MdmRuleSetVer`(1.000, MAJOR, 소유자 등록자, RULE_IDS `[]`)를 저장합니다
- **출력**: `TB_MDM_RULE_SET` 1행 · `TB_MDM_RULE_SET_VER` 1행. 감사 칸(C_·U_)은 `CactusAuditEntity` 가 채웁니다. 응답 `setId`·`rowVersion 0`·`ver "1.000"`
- **화면**: 폼을 비우고 목록을 첫 페이지부터 다시 조회한 뒤 `openMdmPage("dme/ruleSetEdit", {setId})` 로 세트 편집을 엽니다
- **예외**: 두 행 중 하나가 실패하면 둘 다 롤백합니다
- **소스**: :215-222 · 화면 `components/RuleSetRegisterForm.tsx` `handleRegister` :36
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| `search` | `search` :92 | `TB_MDM_RULE_SET` 전체, 그 세트들의 `TB_MDM_RULE_SET_VER`, 멤버 룰 입출력 | 아래 3단계로 필터링하고 한 페이지만 계산합니다 |

1. 먼저 입출력 없이 필터링합니다. 조건은 상태(계산 상태와 같음), 세트(ID 대문자 포함 또는 세트명 포함), 담은 룰(표시 버전 멤버 ID 대문자 포함)입니다(:104-130).
2. 남은 세트의 멤버 룰 입출력을 한 번에 조회하고 결과 변수로 필터링합니다. 결과 변수는 대소문자 무시 **정확 일치**이고 중간 결과도 일치 대상입니다(`produces` :154).
3. 세트 ID 순으로 나눈 페이지의 행만 `toRow` :165 로 계산합니다. `page` 는 0 부터, `size` 기본 20·최대 100 입니다(:59-60).

- 세트 전체를 메모리에 올려 필터링합니다. 세트 수가 크게 늘면 이 조회부터 느려집니다.
- 화면은 자동 조회하지 않습니다. [조회]·Enter 로만 호출합니다(`page.tsx` :72).

## 데이터

### TB_MDM_RULE_SET 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 사용처 |
|---|---|---|---|
| `MARU_RULE_SET_ID` PK | 세트 ID | 50 CHAR | 버전·케이스 표의 키, 하위 세트 호출 ID |
| `MARU_RULE_SET_NAME` | 세트명 | 4000 BYTE | 앱에서 100자로 제한 |
| `DESCRIPTION` | 설명 | 4000 BYTE | 앱에서 바이트 수로 제한 |
| `STATUS` | 상태 | 20, CHECK CREATED·INUSE·DEPRECATED | 저장 상태. 목록은 계산 상태를 표시(계산) |
| `VER` | - | NUMBER(19) | 감사 카운터. 업무 버전이 아님 |

- 길이 근거: `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle/V1__baseline.sql` :738 · `entity/MdmRuleSet.java`
- 앱 길이(100자)가 DB(4000 BYTE)보다 짧아 넘칠 위험은 없습니다.

### 함께 보는 테이블

- `TB_MDM_RULE_SET_VER`: 세트 버전. 등록 시 1.000 DRAFT 를 저장합니다. 칸 설명은 [룰 세트 편집 IT 안내](../ruleSetEdit/it.md) 의 데이터 절에 있습니다
- 멤버 룰의 버전 표: 표시 버전 멤버 룰의 RELEASED 입출력을 조회만 합니다

## 장애 대응

| 증상·문구 | 원인 | 조치 |
|---|---|---|
| `이미 있는 룰 세트 ID 입니다` | 같은 ID 의 세트가 있음(폐기 세트 포함) | 다른 ID. 폐기 세트면 세트 편집에서 되살리기 |
| `담당자 역할이 있어야 할 수 있습니다`(MDM013) | 룰 담당자 역할 없음 | 역할 부여(권한 작업대) |
| [저장]이 눌리지 않음 | `reg` 동작 권한 없음 또는 ID·세트명 검사 미통과 | 버튼 권한(`canDoButton(…, "reg")`) 확인 |
| 결과 변수로 찾았는데 없음 | 부분 일치가 아니라 정확 일치 | 변수 이름 전체로 조회 |
| 어제 통과한 세트가 오늘 거부 | 멤버 룰이 폐기되거나 새 RELEASED 가 적용됨 | 세트 편집 「검사 결과」에서 원인 확인 |
| 목록이 느림 | 모든 세트를 조회해 메모리에서 필터링 | 세트 수·멤버 룰 수 확인 |

## 확인 필요

소스 확인 중 발견한 불일치입니다. 수정하지 않고 기록만 합니다.

- **등록 상태 주석**: 서비스는 부모를 CREATED 로 저장합니다(`RuleSetMngService.java:217`). 다음 세 곳의 주석에는 INUSE 로 저장한다고 적혀 있습니다: `RuleSetRegRequest.java:3`, `ruleSetMng/api.ts:28`, `components/RuleSetRegisterForm.tsx:4`.
- **목록 세트 검사가 흐름을 보지 않음**: 클래스 주석(`RuleSetMngService.java:48-49`)은 세트 편집·저장 검사와 같은 알고리즘이라고 적혀 있습니다. 실제 목록은 `RuleSetAnalyzer.checks(ids, io)` 로 RULE_IDS 한 줄 목록만 검사합니다(`RuleSetMngService.java:177`, 입출력 칸도 `RuleSetAnalyzer.io(ids, io)` :166). 세트 편집 view 는 FLOW_JSON 이 있으면 흐름 기준으로 검사합니다(`RuleSetEditService.java:306`). 분기·하위 세트가 있는 세트는 목록의 「세트 검사」와 편집 화면 「검사 결과」가 다를 수 있습니다(예: 형제 갈래 참조가 ORDER 로 판정됨, FLOW_COND·CALL_* 는 목록에 표시되지 않음, SET 노드는 룰 수·입출력에서 제외됨). 실측은 하지 않았습니다.
- **상태 조건 주석**: `RuleSetSearchRequest.java:15` 는 상태 값을 「INUSE·DEPRECATED」 로 기재하고 있습니다. 화면은 CREATED 도 전송합니다(`page.tsx:41`). 서비스는 계산 상태와 비교하므로 CREATED 조회는 동작합니다.
- **세트명 길이 문구**: 화면 검사 문구는 `세트명은 100자 이하입니다`(`RuleSetRegisterForm.tsx:31`), 서버 문구는 `세트명은 100자 이하여야 합니다.`(`RuleSetMngService.java:204`)입니다. 사용자 도움말은 화면 문구를 사용합니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dme/ruleSetMng/page.tsx` | 조회조건·목록·페이지 |
| 화면 | `…/ruleSetMng/components/RuleSetRegisterForm.tsx` | 등록 폼, 성공 후 세트 편집 열기 |
| 화면 | `…/ruleSetMng/types.ts` · `columns.tsx` · `api.ts` | ID 규칙·세트 검사 문구, 열, 호출 |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dme/ruleSetMng.bpmn` | action 분기 |
| 서비스 | `…/mdm/dme/ruleSetMng/service/RuleSetMngService.java` · `RuleSetIdRules.java` | 조회·등록, ID 규칙 |
| 공통 | `…/mdm/common/rule/RuleSetAnalyzer.java` · `RuleVersions.java` · `RuleSetVersionQueries.java` | 세트 검사, 계산 상태, 표시 버전 |
| 모델 | `…/mdm/entity/MdmRuleSet.java` · `MdmRuleSetVer.java` | 테이블 매핑 |
| 권한 | `scripts/perm/obj-perm.generated.json` · `mcm/api/…/init/seed/MdmMenuSeeder.java` | 허용 동작, 메뉴 등록 |
| 시험 | `src/backend/mdm/api/src/test/…/dme/ruleSetMng/RuleSetMngServiceTest.java` · `src/frontend/m-mdm/tests/dme/ruleSetMng/` | 등록·조회 규칙, 화면 |
