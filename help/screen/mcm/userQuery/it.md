---
이름: 맞춤 레포트 조회 실행 규칙·장애 대응
설명: 레포트 실행 때의 할당 확인, 호출 상한, 실행 기록과 장애 대응을 설명합니다
찾는 말: [맞춤 레포트 실행, 쿼리를 찾을 수 없습니다, 잠시 후 다시 조회하세요, 쿼리 정의에 오류가 있습니다, 조회하지 못했습니다, 맞춤 레포트 실행 기록, 호출 상한, IDOR, UserQueryService]
---

# 맞춤 레포트 조회 IT 담당자 안내

## 시스템 개요

- 사용자는 자기에게 할당되고 사용 중인 레포트만 실행합니다.
- 요청에는 쿼리 ID 와 조건 값만 포함됩니다. SQL 은 요청과 응답 어디에도 포함되지 않습니다.
- 정의 등록과 할당은 [맞춤 레포트 관리](../userQueryMng/user.md)에서 합니다.

| 항목 | 내용 |
|---|---|
| 화면 | 맞춤 레포트 조회 · `mcm:cmq/userQuery` · 메뉴 공통관리 > 맞춤 레포트 |
| OASIS 서비스 | `/api/mcm/oasis/userQuery/{action}` |
| 동작 | `myList` · `getDef` · `run` |
| BPMN | `src/backend/mcm/api/src/main/resources/services/cmq/userQuery.bpmn` |
| 서비스 빈 | `userQueryService` → `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/userq/service/UserQueryService.java` |
| SQL 실행기 | `WidgetQueryRunner.run` → `mcm/widget/query/WidgetQueryExecutor.java` :222 |
| 조회 테이블 | `MCMAPUSER.TB_MCM_USRQ_DEF` · `TB_MCM_USRQ_ASSIGN`. 저장 테이블 없음 |
| 트랜잭션 | BPMN 한 번 = 트랜잭션 한 번(OASIS). SQL 은 실행기가 별도로 얻은 읽기 전용 연결에서 실행하고 항상 롤백 |
| 줄 번호 기준 | `f33407534` |

## 업무 목적

- 현업이 IT 에 매번 자료 추출을 요청하지 않고, 정해진 조회를 직접 실행합니다.
- 사용자별로 조회할 수 있는 레포트는 관리자가 지정합니다. 부서·역할 단위 할당은 없습니다.
- 관리 화면 「할당」 탭의 「부서 전체」는 그 부서의 현재 인원을 한 번에 선택하는 기능입니다. 나중에 그 부서로 온 사람에게는 할당되지 않습니다.
- 결과는 화면 그리드로 확인하고 엑셀로 다운로드합니다. 엑셀·합계·목록 필터는 화면에서 처리합니다.

## 핵심 규칙

- 사용자 ID 는 항상 인증 정보에서 가져옵니다(`WidgetUserContextResolver`). 요청의 사용자 칸은 사용하지 않습니다.
- `getDef`·`run` 은 매번 DB 에서 아래 세 조건을 다시 확인합니다. 하나라도 맞지 않으면 같은 문구 `쿼리를 찾을 수 없습니다` 로 거절합니다.
  - 정의가 있다.
  - USE_YN 이 Y 다.
  - 나에게 할당 행이 있다.
- 거절 이유는 구분하지 않습니다. 다른 사람의 레포트가 있는지 알 수 없게 하기 위해서입니다(IDOR 방지).
- `run` 은 사용자별로 1분에 20번까지 호출할 수 있습니다. 넘으면 `잠시 후 다시 조회하세요` 를 반환합니다.
  - 호출 수는 서버 메모리에서 집계합니다(`WidgetUserQuota`). 재기동하면 0 부터 다시 집계하고, 인스턴스마다 따로 집계합니다.
- 행 상한은 정의의 MAX_ROW_CNT 입니다. 상한+1 행을 조회해 상한을 넘으면 넘는 행은 버리고 `truncated` 를 true 로 설정합니다.
- 결과 캐시는 사용하지 않습니다. 쿼리 시간 상한은 10초입니다(실행기 `QUERY_TIMEOUT_SEC`).

## 로직 상세

- 파일 이름 없이 줄 번호만 적은 것은 `UserQueryService.java` 의 줄입니다. 화면 파일은 `src/frontend/m-mcm/page-components/cmq/userQuery/` 아래에 있습니다.

<details open>
<summary>**P-01** 실행 전 화면 검사</summary>

- **입력**: 선택한 레포트의 조건 칸 값
- **처리**: 필수 조건이 비었는지 확인합니다
- **출력**: 서버로 보낼 값
- **예외**: 비어 있으면 서버를 호출하지 않고 `조건을 입력하고 조회하세요` 를 표시합니다. 그리드는 유지하고 행만 비웁니다
- **소스**: `decideRun` :147 · `run-model.ts` · `search` :121 · `RunPane.tsx`
</details>

<details>
<summary>**P-02** 호출 상한·할당 확인</summary>

- **입력**: queryId, 인증 사용자
- **처리**: 먼저 1분 20번 상한을 집계합니다. 그다음 정의·사용 여부·할당을 확인합니다
- **출력**: 정의 entity
- **예외**: `잠시 후 다시 조회하세요` · `쿼리를 찾을 수 없습니다`
- **소스**: `run` :111-116 · `assignedDef` :164 · `RUN_LIMIT_PER_MIN` :47
</details>

<details>
<summary>**P-03** 조건 값 해석·실행</summary>

- **입력**: `paramsJson`(이름 → 값), 정의의 SQL·입력 정의·MAX_ROW_CNT
- **처리**:
  1. 값을 해석합니다(`QueryParams.parseValues`). 값 오류 문구는 그대로 사용자에게 반환합니다
  2. 실행기가 SQL 을 다시 검사하고, 시스템 변수(`:userId` 등)를 서버에서 채웁니다
  3. 읽기 전용 연결에서 실행하고 롤백합니다
- **출력**: `columns` · `rows` · `truncated` · `maxRowCnt`
- **예외**: SQL·입력 정의 오류 → `쿼리 정의에 오류가 있습니다. 관리자에게 문의하세요`. DB·연결 오류 → `조회하지 못했습니다. 관리자에게 문의하세요`. 원인은 서버 로그 WARN 에만 기록합니다
- **소스**: :117-127 · `WidgetQueryRunException.safeMessage` · 실행기 `run` :222
</details>

<details>
<summary>**P-04** 실행 기록</summary>

- **입력**: 성공한 실행
- **처리**: 서버 로그에 INFO 두 줄을 기록합니다. 별도 테이블은 없습니다
  1. `맞춤 레포트 실행 queryId=… userId=… rows=… truncated=… ms=… params=…`
  2. `맞춤 레포트 실행 SQL queryId=…` 다음 줄부터 SQL 본문
- **출력**: 없음. [로그 뷰어](../../analog/logViewer/user.md)에서 조회합니다
- **예외**: 조건 값의 줄바꿈은 공백으로 바꾸고 500자를 넘으면 자릅니다
- **소스**: `logRun` :145 · `paramsForLog` :152
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| `myList` | `myList` :74 | USRQ_ASSIGN, USRQ_DEF | 나에게 할당되고 USE_YN=Y 인 정의. 분류·이름·ID 순 |
| `getDef` | `getDef` :93 | USRQ_DEF, USRQ_ASSIGN | 이름·분류·모듈·설명·조건 정의·출력 열·최대 행. SQL 은 포함하지 않음 |
| `run` | `run` :111 | 정의의 SQL | 위 P-02-P-04 |

- `myList` SQL 은 `userq/repository/UserQueryStore.java` `myList` :96 에 있습니다.
- 왼쪽 목록의 모듈·분류·이름 필터는 서버를 다시 호출하지 않고 화면에서 처리합니다(`filterQueryList` :46). 모듈 칸은 코드(`moduleCd`)로 거르고, 목록 「모듈」 열은 MDM 마스터 코드 `MODULE` 이름(`moduleNm`, `toListRows`)을 표시합니다.
- 마지막에 선택한 레포트는 브라우저 localStorage `mcm.cmq.userQuery.lastQueryId` 에 저장합니다. 화면을 다시 열면 그 레포트를 선택만 하고 자동 조회는 하지 않습니다.
- 합계 행은 출력 정의의 `sum` 열을 화면에서 더합니다. 잘린 결과이면 「표시한 행 합계」로 표시합니다(`resultSumRows` :184).
- 입력 정의가 깨져 있으면 `getDef` 에서도 같은 안전 문구로 거절하고, 원인은 로그에 기록합니다(`parseParams` :182).

## 데이터

- 정의·할당 컬럼은 맞춤 레포트 관리 IT 안내의 「데이터」 절과 같습니다.
- 이 화면이 조회하는 컬럼: `QUERY_ID` · `QUERY_NM` · `CATEGORY_CD` · `MODULE_CD` · `QUERY_DESC` · `PARAMS_JSON` · `COLUMNS_JSON` · `MAX_ROW_CNT` · `USE_YN`, 할당 `QUERY_ID` · `USER_ID`.
- `SQL_TEXT` 는 서버 안에서만 조회합니다.

## 장애 대응

| 문구 | 원인 | 조치 |
|---|---|---|
| `쿼리를 찾을 수 없습니다` | 정의 없음, 미사용, 할당 없음 중 하나 | 관리 화면에서 사용 여부와 「할당」 탭 확인 |
| `잠시 후 다시 조회하세요` | 1분 20번 초과 | 1분 뒤 다시 조회 |
| `쿼리 정의에 오류가 있습니다. 관리자에게 문의하세요` | 저장 뒤 검사 규칙이 바뀌었거나 정의가 깨짐 | 로그 `공용 쿼리 실행 실패 … kind=DEFINITION 원인=…` 확인 → 관리 화면에서 [SQL 검증] |
| `조회하지 못했습니다. 관리자에게 문의하세요` | DB 오류·시간 초과·연결 실패 | 로그 `kind=EXECUTION 원인=…` 확인 |
| `할당된 쿼리가 없습니다. 관리자에게 요청하세요` | 목록이 비어 있음 | 관리 화면에서 할당 |

- 로그 뷰어에서 `공용 쿼리 실행 실패 queryId=<ID>` 로 검색하면 원인 한 줄을 확인할 수 있습니다.
- 퇴직 처리된 사람의 할당은 모두 삭제됩니다(`csa/commUserMng/service/UserLifecycleCore.java` :257).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/cmq/userQuery/page.tsx` | 왼쪽 목록·오른쪽 실행 배치, [조회] |
| 화면 | `…/userQuery/QueryListPane.tsx` · `RunPane.tsx` | 내 목록 조회·필터, 조건·실행·엑셀 |
| 화면 | `…/userQuery/run-model.ts` | 필수 검사, 열·합계·안내 문구 |
| 화면 | `src/frontend/m-mcm/page-components/_userq/api.ts` | `listMyUserQueries` :215 · `getUserQueryRunDef` :227 · `runUserQuery` :242 |
| 서비스 | `…/mcm/userq/service/UserQueryService.java` | 할당 확인·상한·실행·기록 |
| 실행기 | `…/mcm/widget/query/WidgetQueryExecutor.java` · `SqlGuard.java` · `QueryParams.java` | 검사·바인드·읽기 전용 실행 |
| 상한 | `…/mcm/widget/common/WidgetUserQuota.java` | 사용자별 호출 수(메모리) |
| 시험 | `mcm-core/src/test/…/userq/UserQueryServiceOraTest.java` · `run-model.test.ts` · `user-query-search.ai.test.ts` | 할당 확인·실행, 화면 규칙 |
