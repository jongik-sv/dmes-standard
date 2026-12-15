---
이름: 맞춤 레포트 관리 처리 흐름·검사 규칙
설명: 레포트 정의 저장 검사, SQL 검사, 할당 저장과 장애 대응을 설명합니다
찾는 말: [맞춤 레포트 저장 규칙, SQL 검사, SqlGuard, 쓸 수 없는 낱말, 바인드 변수, 할당 저장, 다른 사람이 먼저 고쳤습니다, 이미 등록된 쿼리 ID, 출력 정의 mask, USRQ_CTG, TB_MCM_USRQ_DEF, TB_MCM_USRQ_ASSIGN, WidgetQueryRunner]
---

# 맞춤 레포트 관리 IT 담당자 안내

## 시스템 개요

- 맞춤 레포트 하나는 SQL 한 문장, 입력 정의(조건), 출력 정의(열 서식), 조회 대상자(할당)로 구성됩니다.
- 이 화면은 SQL 원문을 다루는 관리자 화면입니다. 사용자는 [맞춤 레포트 조회](../userQuery/user.md)에서 SQL 없이 실행합니다.
- SQL 은 저장·시험·실행할 때마다 같은 검사(`SqlGuard`)를 다시 거칩니다.

| 항목 | 내용 |
|---|---|
| 화면 | 맞춤 레포트 관리 · `mcm:cmq/userQueryMng` · 메뉴 공통관리 > 맞춤 레포트 |
| OASIS 서비스 | `/api/mcm/oasis/userQueryMng/{action}` |
| 동작 | `search` · `get` · `save` · `delete` · `previewQuery` · `validate` · `searchAssign` · `saveAssign` · `searchUserList` · `searchDepts` |
| BPMN | `src/backend/mcm/api/src/main/resources/services/cmq/userQueryMng.bpmn` |
| 서비스 빈 | `userQueryMngService` → `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/userq/service/UserQueryMngService.java` |
| SQL 실행기 | `WidgetQueryRunner` → `mcm/widget/query/WidgetQueryExecutor.java`(위젯 관리와 같은 실행기) |
| 주 테이블 | `MCMAPUSER.TB_MCM_USRQ_DEF`(정의) · `TB_MCM_USRQ_ASSIGN`(할당) |
| 함께 조회하는 테이블 | `TB_MCM_SEC_USER`(할당 후보) · MDM 마스터코드 `DEPT`(담당 부서 이름, 없으면 코드) |
| 트랜잭션 | BPMN 한 번 = 트랜잭션 한 번(OASIS). 서비스에 `@Transactional` 없음 |
| 줄 번호 기준 | `47cd17abc`. 화면 `page.tsx`·`DefTab.tsx`·`form-model.ts` 줄 번호만 `f33407534` |

## 업무 목적

- 현업이 자주 찾는 자료를 IT 담당자가 SQL 로 한 번 만들어 두고, 필요한 사람에게만 공개합니다.
- 위젯 관리(`commWidgetMng`)의 쿼리 위젯과 같은 실행기를 사용합니다. 차이점은 할당이 사람 단위라는 점입니다.
- DB 뷰어는 IT 담당자가 테이블을 직접 조회하는 도구이고, 이 화면은 현업에 배포할 레포트를 만드는 화면입니다.

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 새 레포트 요청 | [신규] → SQL·조건·열 작성 → [쿼리 시험]·[SQL 검증] → [저장] | 「할당」 탭 |
| 조회 대상자 추가·제외 | 「할당」 탭에서 사용자를 옮기고 [할당 저장] | 맞춤 레포트 조회 |
| 잠시 숨김 | 사용 여부를 미사용으로 저장. 할당은 유지 | - |
| 폐기 | [삭제]. 할당도 함께 삭제 | - |

## 핵심 규칙

### SQL 규칙

`SqlGuard` 가 저장·시험·실행 모두에서 검사합니다(`mcm/widget/query/SqlGuard.java`).

- 첫 키워드는 `SELECT` 또는 `WITH` 이어야 합니다. 문장은 하나만 허용하며, 끝의 `;` 는 하나만 허용합니다.
- 쓰기·DDL·권한·트랜잭션 키워드와 `SELECT … INTO`, `FOR UPDATE` 는 거절합니다.
- 부수효과가 있는 함수(대기·잠금·DB 링크·문자열 SQL 실행 등)를 호출하는 형태이면 거절합니다.
- 변수는 두 종류뿐입니다.
  - 시스템 변수: `:userId` · `:deptCd` · `:today` · `:yesterday` · `:monthStart` · `:now` · `:bizDate` · `:bizYesterday` · `:baseHour`. 서버가 인증 정보로 채웁니다.
  - 사용자 변수: 입력 정의에 선언한 이름과 정확히 같을 때만 허용합니다. 다중 선택 조건은 `IN (:이름)` 위치에만 사용합니다.
- 실행은 읽기 전용 연결에서 하며 항상 롤백합니다. 쿼리 시간 상한은 10초입니다(`QUERY_TIMEOUT_SEC` :92).

### 저장 규칙

`UserQueryMngService.save` :181 에서 검사합니다.

- 저장은 전체 교체 방식입니다. 선택 칸(분류·설명·담당 부서·입력 정의·출력 정의)이 요청에 없으면 NULL 로 저장합니다.
- 화면은 빈 칸을 요청에서 제외합니다(`_userq/api.ts` `cleanParams` :45). 따라서 칸을 비우고 저장하면 NULL 이 됩니다.
- 분류는 마스터 코드 USRQ_CTG 항목만 저장합니다(`MasterCodeCheck`). 없는 값이면 「쿼리 분류 코드가 올바르지 않습니다: 값」, MDM 에 연결할 수 없으면 「마스터 코드를 확인할 수 없어 저장하지 않았습니다. 잠시 뒤 다시 시도하세요」 로 거절합니다. 비우면 확인하지 않습니다.
- `ver` 가 없으면 새 정의입니다. 같은 ID 가 있으면 덮어쓰지 않고 거절합니다.
- `ver` 가 있으면 수정입니다. DB 의 VER 와 다르면 거절합니다(낙관적 잠금).
- 삭제는 할당을 먼저 삭제한 뒤 정의를 삭제합니다. 외래 키는 없습니다.
- 할당 저장도 전체 교체 방식입니다. 새 목록과 DB 목록의 차이만 반영하며, ver 검사는 없습니다.

## 저장 흐름

action `save` 의 흐름입니다. 검사에 하나라도 걸리면 아무것도 저장하지 않습니다.

```mermaid
flowchart TD
  A["[저장] 클릭"] --> F["P-01 화면 검사<br/>validateDef"]
  F --> P2["P-02 기본 칸 검사<br/>ID·이름·행 수·사용 여부·모듈"]
  P2 --> P3["P-03 입력 정의·SQL·출력 정의 검사"]
  P3 --> P4{"P-04 ver 있음?"}
  P4 -->|없음| N["새 정의<br/>같은 ID 있으면 거절"]
  P4 -->|있음| U["수정<br/>VER 다르면 거절"]
  N --> P5["P-05 saveAndFlush<br/>TB_MCM_USRQ_DEF"]
  U --> P5
  P5 --> R["응답 queryId·ver<br/>화면이 get 으로 다시 열고 목록 재조회"]
  F -. 문구 .-> W["경고 창, 서버 안 부름"]
  P2 -. 거절 .-> X["BusinessException<br/>트랜잭션 롤백"]
  P3 -. 거절 .-> X
  N -. 거절 .-> X
  U -. 거절 .-> X
```

## 로직 상세

- 줄 번호는 `47cd17abc` 기준입니다.
- 줄 번호만 적힌 항목은 `UserQueryMngService.java` 의 줄 번호입니다. 화면 파일은 `src/frontend/m-mcm/page-components/cmq/userQueryMng/` 아래에 있습니다.

### 저장 검사 P-01-P-03

<details open>
<summary>**P-01** 화면 검사</summary>

- **입력**: 「정의」 탭 폼 전체
- **처리**: 새 정의일 때만 쿼리 ID 형식을 검사합니다. 이어서 이름 1-100자, 모듈, 설명 500자, 최대 행 1-5000 정수, SQL, 입력 정의, 출력 정의 빈 필드를 차례로 검사합니다
- **출력**: 첫 오류 문구. 오류가 없으면 서버 호출
- **예외**: 경고 창만 띄우고 서버를 호출하지 않습니다
- **소스**: `validateDef` :112 · `form-model.ts` · `handleSave` :182 · `page.tsx`
</details>

<details>
<summary>**P-02** 기본 칸 검사</summary>

- **입력**: queryId·queryNm·sqlText·maxRowCnt·useYn·categoryCd·moduleCd·queryDesc·ownerDeptCd
- **처리**: 쿼리 ID `^[A-Z][A-Z0-9_]{2,39}$`. 최대 행 기본 1000. 사용 여부 기본 Y. 모듈은 MCM·MDM·MPP·MLS·MQC·MPN 중 하나
- **출력**: 앞뒤 공백을 제거한 값
- **예외**: `쿼리 ID 는 영문 대문자로 시작하는 3~40자(대문자·숫자·_)여야 합니다` · `최대 행 수는 1~5000 사이여야 합니다` · `모듈 이(가) 없습니다` · `… 은(는) n자 이하여야 합니다`
- **소스**: `save` :164-189 · `QUERY_ID` :53 · `MODULES` :57 · `requireText` :342 · `optional` :352
</details>

<details>
<summary>**P-03** 입력 정의·SQL·출력 정의 검사</summary>

- **입력**: paramsJson·sqlText·columnsJson
- **처리**:
  1. 입력 정의를 파싱합니다(`QueryParams.fromDefsJson`). 조건은 최대 10개입니다
  2. 코드 그룹 조건은 그룹이 존재하는지, 기본값이 그룹의 항목인지 확인합니다(`requireCodeGroups`)
  3. SQL 을 `validateSql` 로 검사합니다(SQL 규칙 절)
  4. 출력 정의: 배열, 100개 이하, field 1-128자, align·format 열거값, width 숫자
  5. 서식 칸: mask·sum 은 number 전용, codeGroup·badge 는 code 전용
- **출력**: 없음(통과)
- **예외**: `쓸 수 없는 낱말이 있습니다: …` · `출력 정의의 mask 는 number 형식에만 쓸 수 있습니다` 등. 문구는 그대로 화면에 표시됩니다
- **소스**: :191-194 · `validateColumns` :362 · `validateFormatKeys` :391 · `QueryParams.requireCodeGroups` :295
</details>

### 저장 P-04-P-05

<details>
<summary>**P-04** 새 정의·수정 판정</summary>

- **입력**: 요청의 `ver`, DB 의 정의
- **처리**: ver 가 없으면 새 정의, 있으면 수정입니다
- **출력**: 저장할 entity
- **예외**: 새 정의인데 ID 있음 → `이미 등록된 쿼리 ID 입니다: <ID>`. 수정인데 정의 없음 → `쿼리를 찾을 수 없습니다`. VER 다름 → `다른 사람이 먼저 고쳤습니다. 다시 조회하세요`
- **소스**: :196-204 · `conflict` :337
</details>

<details>
<summary>**P-05** 저장과 응답</summary>

- **입력**: P-02·P-03 을 통과한 값
- **처리**: 모든 칸을 덮어쓰고 `saveAndFlush` 를 호출합니다. VER·감사 칸은 `McmAuditListener` 가 채웁니다
- **출력**: `queryId` · `ver`. 화면은 `get` 으로 다시 열어 새 ver 를 받고 목록을 다시 조회합니다
- **예외**: 다시 열기에 실패해도 저장 응답의 ver 로 폼을 엽니다. 따라서 이어서 저장해도 충돌하지 않습니다
- **소스**: :205-218 · 화면 `handleSave` :182-211
</details>

### 삭제·할당

<details>
<summary>**P-06** 정의 삭제</summary>

- **입력**: queryId·ver. 화면은 `선택한 쿼리를 삭제하시겠습니까? 할당도 함께 삭제됩니다.` 확인 뒤 요청합니다
- **처리**: VER 를 비교한 뒤 `deleteByQueryId` 로 할당을 삭제하고 정의를 삭제합니다
- **출력**: `deleted` · `assignDeleted`
- **예외**: ver 없음·다름 → `다른 사람이 먼저 고쳤습니다. 다시 조회하세요`
- **소스**: `delete` :222 · 화면 `handleDelete` :213
</details>

<details>
<summary>**P-07** 할당 저장</summary>

- **입력**: queryId, `userIdsJson`(사용자 ID 글자 배열)
- **처리**:
  1. 정의가 있는지 확인합니다
  2. 공백·빈 값·중복을 정리합니다. 최대 2000명입니다
  3. 모든 ID 가 `TB_MCM_SEC_USER` 에 있는지 확인합니다
  4. 새 목록에만 있는 사용자는 추가하고, DB 에만 있는 사용자는 삭제합니다
- **출력**: `added` · `removed`
- **예외**: `없는 사용자입니다: <ID>` · `한 쿼리에 할당할 수 있는 사용자는 최대 2000명 입니다`. 화면은 「없는 사용자」 배지 행을 요청 전에 제외하고 `없는 사용자 n명은 제외했습니다` 를 표시합니다
- **소스**: `saveAssign` :252 · `parseUserIds` :439 · 화면 `AssignTab.tsx` `handleSave` :164
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 처리 |
|---|---|---|---|
| `search` | `search` :108 | USRQ_DEF, MDM `DEPT`, USRQ_ASSIGN, SEC_USER | 조건 6개로 목록. 이름·ID 는 부분 일치, 할당 사용자는 ID·이름 앞 일치. LIKE 값의 `%` `_` 는 이스케이프(`escapeLike` :480). 할당 수를 함께 반환 |
| `get` | `get` :117 | USRQ_DEF | SQL 원문·입력 정의·출력 정의·ver 전체 |
| `previewQuery` | `previewQuery` :141 | 실행기 | 50행 시험 실행. 조건은 기본값, 값 없는 필수 조건은 NULL. DB 오류는 `쿼리 오류: …` 로 그대로 표시 |
| `validate` | `validate` :152 | 실행기 | SQL 검사만 수행. 사용자 바인드 이름 목록을 반환 |
| `searchAssign` | `searchAssign` :236 | USRQ_ASSIGN, SEC_USER | 할당된 사용자. 사용자 테이블에 없으면 `missingYn=Y` |
| `searchUserList` | `searchUserList` :285 | SEC_USER | 할당 후보. 사용 중·기한 이내·퇴직 아님, 최대 5000명(`truncated`) |
| `searchDepts` | `searchDepts` :329 | MDM `DEPT` | 담당 부서 선택. 코드·이름 앞 일치 50건. MDM 을 조회할 수 없으면 오류 |

- 목록·할당 SQL 은 `userq/repository/UserQueryStore.java` 에 있습니다(`search` :46, `searchAssign` :119, `activeUsers` :136).
- [SQL 검증]은 SQL 에 있지만 선언하지 않은 `:이름` 을 글자 조건으로 먼저 추가한 뒤 `validate` 를 호출합니다(`DefTab.tsx` `handleValidate` :132).
- [쿼리 시험]이 성공하면 결과 열 중 출력 정의에 없는 열만 추가합니다(`DefTab.tsx` `handlePreview` :116).

## 데이터

### TB_MCM_USRQ_DEF 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 사용처 |
|---|---|---|---|
| `QUERY_ID` PK | 쿼리 ID | 40 | 형식 `^[A-Z][A-Z0-9_]{2,39}$` |
| `QUERY_NM` | 쿼리 이름 | 100 | 목록·조회 화면 이름 |
| `CATEGORY_CD` | 분류 | 20 | 공통코드 `USRQ_CTG`. 비어 있으면 화면에 「미분류」 |
| `MODULE_CD` | 모듈 | 10 | CHECK 6개 값, 기본 MCM(V14). 화면은 MDM 마스터 코드 `MODULE` 이름(공통·기준정보 …)으로 표시 |
| `QUERY_DESC` | 설명 | 500 | 조회 화면 설명 |
| `OWNER_DEPT_CD` | 담당 부서 | 10 | 외래 키 없음 |
| `SQL_TEXT` | SQL | CLOB | 실행 SQL(조회 화면에는 전달하지 않음) |
| `PARAMS_JSON` · `COLUMNS_JSON` | 입력 정의 · 출력 정의 | CLOB | 위젯 `QueryParam` · `TableColumnConfig` 형식 |
| `MAX_ROW_CNT` | 최대 행 | number(6) | CHECK 1-5000, 기본 1000 |
| `USE_YN` | 사용 여부 | char(1) | N 이면 조회 화면에서 제외. 화면 이름은 MDM 마스터 코드 `USE_YN`(사용·미사용) |

- `TB_MCM_USRQ_ASSIGN`: 키 (QUERY_ID, USER_ID). USER_ID 30자. 외래 키 없음. 사용자별 인덱스 `IX_TB_MCM_USRQ_ASSIGN_USER`.
- 길이 근거: `V13__user_query.sql`, `V14__user_query_module.sql`, `userq/entity/UserQueryDef.java`.

### 다른 화면이 쓰는 곳

- 맞춤 레포트 조회(`userQuery`): 할당되어 있고 USE_YN=Y 인 정의만 조회합니다.
- 사용자 관리 퇴직 처리: 해당 사용자의 할당을 모두 삭제합니다(`csa/commUserMng/service/UserLifecycleCore.java` :248).

## 처음 값과 배포

| 파일 | 내용 |
|---|---|
| `V13__user_query.sql` | 두 테이블 생성 |
| `V14__user_query_module.sql` | MODULE_CD 추가 |
| `V15__user_query_samples.sql` | 견본 정의 8개(`SAMPLE_` ID, 분류 SAMPLE) |
| `init/seed/UserQuerySampleSeeder.java` | 견본 8개를 `admin` 에 한 번만 할당 |
| `init/seed/UserQueryCategoryCodeSeeder.java` | 분류 공통코드 `USRQ_CTG` 9개 |

- Flyway 위치: `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser`.
- 운영 실행기에는 읽기 권한만 가진 DB 계정을 별도로 연결합니다(`dmes.widget.query.datasource.*`, `require-dedicated: true`). 설정 설명은 `WidgetQueryProperties.java` 에 있습니다.

## 장애 대응

| 문구 | 원인 | 조치 |
|---|---|---|
| `다른 사람이 먼저 고쳤습니다. 다시 조회하세요` | VER 가 다름(다른 사람이 저장·삭제) | [조회] 후 다시 수정 |
| `이미 등록된 쿼리 ID 입니다` | 새 정의의 ID 가 이미 있음 | 다른 ID 사용, 또는 목록에서 선택해 수정 |
| `쓸 수 없는 낱말이 있습니다: X` | SQL 에 금지 키워드 | 열·테이블 이름이면 큰따옴표로 감쌈 |
| `쿼리 오류: ORA-…` | [쿼리 시험] 의 DB 오류 | SQL 문법·권한 확인 |
| `입력 조건 … 의 코드 그룹을 찾을 수 없습니다` | 조건의 코드 그룹이 없거나 미사용 | 공통코드 확인 |
| `없는 사용자입니다: <ID>` | 사용자 테이블에 없는 ID | 해당 사용자를 제외하고 저장 |

- 사용자가 「쿼리를 찾을 수 없습니다」라고 문의하면 이 화면에서 사용 여부와 할당을 확인하세요. 조회 화면은 이유를 알리지 않습니다.
- 실행 오류의 원인은 서버 로그에만 기록됩니다. 로그 뷰어에서 `공용 쿼리 실행 실패 queryId=` 로 검색하세요.

## 확인 필요

소스를 확인하며 찾은 불일치입니다. 수정하지 않고 기록만 해 둡니다.

- **안 쓰는 저장소 메서드**: `UserQueryDefRepository.findAllSummary` :22, `findByQueryId` :25 는 main 코드에서 호출하는 곳이 없습니다. :24 주석은 「getDef·run 용」이지만 두 서비스는 `findById` 를 사용합니다(`UserQueryService.java:167`).
- **조회조건 수 주석**: 조건은 6개입니다(`UserQueryMngService.java:104`). 그러나 `page.tsx:5`, `_userq/api.ts:115`, `UserQueryStore.java:11` 주석에는 5개로 적혀 있습니다.
- **호출 권한 주석**: `UserQueryMngService.java:40` 주석에는 「SYSADMIN 만 호출한다」고 적혀 있습니다. 실제로는 권한 키(`mcm/userquerymng/<action>`)로 제어하므로, 이 동작을 부여받은 역할이면 누구나 호출할 수 있습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/cmq/userQueryMng/page.tsx` | 조회조건·목록·버튼·저장 흐름 |
| 화면 | `…/userQueryMng/DefTab.tsx` · `form-model.ts` | 정의 폼, 화면 검사 |
| 화면 | `…/userQueryMng/AssignTab.tsx` · `DeptPicker.tsx` · `QueryListPanel.tsx` · `PreviewGrid.tsx` | 할당, 부서 선택, 목록, 미리보기 |
| 화면 | `src/frontend/m-mcm/page-components/_userq/api.ts` · `types.ts` | 호출, 모듈 목록(조회 화면과 공용) |
| 화면 | `src/frontend/m-mcm/widget-types/_query/` | SQL 편집기·입력 정의·출력 정의 편집기(위젯과 공용) |
| 서비스 | `…/mcm/userq/service/UserQueryMngService.java` | 조회·저장·검사·할당 |
| 서비스 | `…/mcm/userq/repository/UserQueryStore.java` | 목록·할당·후보 SQL |
| 실행기 | `…/mcm/widget/query/SqlGuard.java` · `WidgetQueryExecutor.java` · `QueryParams.java` | SQL 검사, 읽기 전용 실행, 입력 정의 |
| 모델 | `…/mcm/userq/entity/UserQueryDef.java` · `UserQueryAssign.java` | 테이블 매핑 |
| 시험 | `mcm-core/src/test/…/userq/UserQueryMngServiceOraTest.java` · `mcm/api/src/test/…/userq/UserQueryBpmnTest.java` · `form-model.test.ts` | 저장·할당·BPMN 분기 |
