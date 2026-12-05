---
이름: 맞춤 레포트 조회 실행 규칙·장애 대응
설명: 레포트 실행 때의 할당 확인, 호출 상한, 실행 기록과 장애 대응을 설명합니다
찾는 말: [맞춤 레포트 실행, 쿼리를 찾을 수 없습니다, 잠시 후 다시 조회하세요, 쿼리 정의에 오류가 있습니다, 조회하지 못했습니다, 맞춤 레포트 실행 기록, 호출 상한, IDOR, UserQueryService]
---

# 맞춤 레포트 조회 IT 담당자 안내

## 시스템 개요

- 사용자는 자기에게 할당되고 사용 중인 레포트만 실행합니다.
- 요청에는 쿼리 ID 와 조건 값만 실립니다. SQL 은 요청·응답 어디에도 없습니다.
- 정의를 만들고 할당하는 일은 [맞춤 레포트 관리](../userQueryMng/user.md)에서 합니다.

| 항목 | 내용 |
|---|---|
| 화면 | 맞춤 레포트 조회 · `mcm:cmq/userQuery` · 메뉴 공통관리 > 맞춤 레포트 |
| OASIS 서비스 | `/api/mcm/oasis/userQuery/{action}` |
| 동작 | `myList` · `getDef` · `run` |
| BPMN | `src/backend/mcm/api/src/main/resources/services/cmq/userQuery.bpmn` |
| 서비스 빈 | `userQueryService` → `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/userq/service/UserQueryService.java` |
| SQL 실행기 | `WidgetQueryRunner.run` → `mcm/widget/query/WidgetQueryExecutor.java` :222 |
| 읽는 테이블 | `MCMAPUSER.TB_MCM_USRQ_DEF` · `TB_MCM_USRQ_ASSIGN`. 쓰는 테이블 없음 |
| 트랜잭션 | BPMN 한 번 = 트랜잭션 한 번(OASIS). SQL 실행은 실행기가 따로 빌린 읽기 전용 연결에서 하고 늘 롤백 |
| 줄 번호 기준 | `47cd17abc` |

## 업무 목적

- 현업이 IT 에 자료 추출을 매번 부탁하지 않고 정해진 조회를 스스로 돌립니다.
- 볼 수 있는 레포트는 관리자가 사람마다 정합니다. 부서·역할 단위 할당은 없습니다.
- 관리 화면 「할당」 탭의 「부서 전체」는 그 부서의 지금 사람을 한 번에 고를 뿐입니다. 나중에 그 부서로 온 사람은 받지 않습니다.
- 결과는 화면 그리드로 보고 엑셀로 받습니다. 엑셀·합계·목록 거르기는 화면이 합니다.

## 핵심 규칙

- 사용자 ID 는 늘 인증 정보에서 읽습니다(`WidgetUserContextResolver`). 요청의 사용자 칸은 받지 않습니다.
- `getDef`·`run` 은 매번 DB 에서 셋을 다시 봅니다. 하나라도 아니면 같은 문구 `쿼리를 찾을 수 없습니다` 로 거절합니다.
  - 정의가 있다.
  - USE_YN 이 Y 다.
  - 나에게 할당 행이 있다.
- 거절 이유를 나누지 않습니다. 남의 레포트가 있는지 알 수 없게 하려는 것입니다(IDOR 방지).
- `run` 은 사용자마다 1분에 20번까지입니다. 넘으면 `잠시 후 다시 조회하세요`.
  - 세는 곳은 서버 메모리입니다(`WidgetUserQuota`). 재기동하면 0 부터 세고, 인스턴스마다 따로 셉니다.
- 행 상한은 정의의 MAX_ROW_CNT 입니다. 상한+1 행을 읽어 넘으면 버리고 `truncated` 를 켭니다.
- 결과 캐시는 쓰지 않습니다. 쿼리 시간 상한은 10초입니다(실행기 `QUERY_TIMEOUT_SEC`).

## 로직 상세

- 줄 번호만 적은 것은 `UserQueryService.java` 의 줄입니다. 화면 파일은 `src/frontend/m-mcm/page-components/cmq/userQuery/` 아래입니다.

<details open>
<summary>**P-01** 실행 전 화면 검사</summary>

- **입력**: 고른 레포트의 조건 칸 값
- **처리**: 필수 조건이 비었는지 봅니다
- **출력**: 서버로 보낼 값
- **예외**: 비면 서버를 부르지 않고 `조건을 입력하고 조회하세요` 를 보입니다. 그리드는 두고 행만 비웁니다
- **소스**: `decideRun` :131 · `run-model.ts` · `search` :121 · `RunPane.tsx`
</details>

<details>
<summary>**P-02** 호출 상한·할당 확인</summary>

- **입력**: queryId, 인증 사용자
- **처리**: 1분 20번 상한을 먼저 셉니다. 그다음 정의·사용 여부·할당을 봅니다
- **출력**: 정의 entity
- **예외**: `잠시 후 다시 조회하세요` · `쿼리를 찾을 수 없습니다`
- **소스**: `run` :111-116 · `assignedDef` :164 · `RUN_LIMIT_PER_MIN` :47
</details>

<details>
<summary>**P-03** 조건 값 해석·실행</summary>

- **입력**: `paramsJson`(이름 → 값), 정의의 SQL·입력 정의·MAX_ROW_CNT
- **처리**:
  1. 값을 풉니다(`QueryParams.parseValues`). 값 오류 문구는 그대로 사용자에게 갑니다
  2. 실행기가 SQL 을 다시 검사하고, 시스템 변수(`:userId` 등)를 서버에서 채웁니다
  3. 읽기 전용 연결에서 실행하고 롤백합니다
- **출력**: `columns` · `rows` · `truncated` · `maxRowCnt`
- **예외**: SQL·입력 정의 오류 → `쿼리 정의에 오류가 있습니다. 관리자에게 문의하세요`. DB·연결 오류 → `조회하지 못했습니다. 관리자에게 문의하세요`. 원인은 서버 로그 WARN 에만 남습니다
- **소스**: :117-127 · `WidgetQueryRunException.safeMessage` · 실행기 `run` :222
</details>

<details>
<summary>**P-04** 실행 기록</summary>

- **입력**: 성공한 실행
- **처리**: 서버 로그 INFO 두 줄을 남깁니다. 별도 테이블은 없습니다
  1. `맞춤 레포트 실행 queryId=… userId=… rows=… truncated=… ms=… params=…`
  2. `맞춤 레포트 실행 SQL queryId=…` 다음 줄부터 SQL 본문
- **출력**: 없음. [로그 뷰어](../../analog/logViewer/user.md)에서 찾습니다
- **예외**: 조건 값의 줄바꿈은 공백으로 바꾸고 500자에서 자릅니다
- **소스**: `logRun` :145 · `paramsForLog` :152
</details>

## 조회 동작

| action | 메서드 | 읽는 곳 | 하는 일 |
|---|---|---|---|
| `myList` | `myList` :74 | USRQ_ASSIGN, USRQ_DEF | 나에게 할당되고 USE_YN=Y 인 정의. 분류·이름·ID 순 |
| `getDef` | `getDef` :93 | USRQ_DEF, USRQ_ASSIGN | 이름·분류·모듈·설명·조건 정의·출력 열·최대 행. SQL 은 싣지 않음 |
| `run` | `run` :111 | 정의의 SQL | 위 P-02-P-04 |

- `myList` SQL 은 `userq/repository/UserQueryStore.java` `myList` :100 에 있습니다.
- 왼쪽 목록의 모듈·분류·이름 거르기는 서버를 다시 부르지 않고 화면에서 합니다(`filterQueryList` :45).
- 마지막에 고른 레포트는 브라우저 localStorage `mcm.cmq.userQuery.lastQueryId` 에 둡니다. 다시 열면 고르기만 하고 자동 조회는 하지 않습니다.
- 합계 행은 출력 정의 `sum` 열을 화면이 더합니다. 잘린 결과면 「표시한 행 합계」로 보입니다(`resultSumRows` :168).
- 깨진 입력 정의는 `getDef` 에서도 같은 안전 문구로 거절하고 원인은 로그에 남깁니다(`parseParams` :182).

## 데이터

- 정의·할당 컬럼은 맞춤 레포트 관리 IT 안내의 「데이터」 절과 같습니다.
- 이 화면이 보는 컬럼: `QUERY_ID` · `QUERY_NM` · `CATEGORY_CD` · `MODULE_CD` · `QUERY_DESC` · `PARAMS_JSON` · `COLUMNS_JSON` · `MAX_ROW_CNT` · `USE_YN`, 할당 `QUERY_ID` · `USER_ID`.
- `SQL_TEXT` 는 서버 안에서만 읽습니다.

## 장애 대응

| 문구 | 원인 | 할 일 |
|---|---|---|
| `쿼리를 찾을 수 없습니다` | 정의 없음, 미사용, 할당 없음 중 하나 | 관리 화면에서 사용 여부와 「할당」 탭 확인 |
| `잠시 후 다시 조회하세요` | 1분 20번 초과 | 1분 뒤 다시 조회 |
| `쿼리 정의에 오류가 있습니다. 관리자에게 문의하세요` | 저장 뒤 검사 규칙이 바뀌었거나 정의가 깨짐 | 로그 `공용 쿼리 실행 실패 … kind=DEFINITION 원인=…` 확인 → 관리 화면에서 [SQL 검증] |
| `조회하지 못했습니다. 관리자에게 문의하세요` | DB 오류·시간 초과·연결 실패 | 로그 `kind=EXECUTION 원인=…` 확인 |
| `할당된 쿼리가 없습니다. 관리자에게 요청하세요` | 목록이 비었음 | 관리 화면에서 할당 |

- 로그 뷰어에서 `공용 쿼리 실행 실패 queryId=<ID>` 로 찾으면 원인 한 줄이 나옵니다.
- 퇴직 처리된 사람은 할당이 모두 지워집니다(`csa/commUserMng/service/UserLifecycleCore.java` :248).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/cmq/userQuery/page.tsx` | 왼쪽 목록·오른쪽 실행 배치, [조회] |
| 화면 | `…/userQuery/QueryListPane.tsx` · `RunPane.tsx` | 내 목록 조회·거르기, 조건·실행·엑셀 |
| 화면 | `…/userQuery/run-model.ts` | 필수 검사, 열·합계·안내 문구 |
| 화면 | `src/frontend/m-mcm/page-components/_userq/api.ts` | `listMyUserQueries` :215 · `getUserQueryRunDef` :227 · `runUserQuery` :242 |
| 서비스 | `…/mcm/userq/service/UserQueryService.java` | 할당 확인·상한·실행·기록 |
| 실행기 | `…/mcm/widget/query/WidgetQueryExecutor.java` · `SqlGuard.java` · `QueryParams.java` | 검사·바인드·읽기 전용 실행 |
| 상한 | `…/mcm/widget/common/WidgetUserQuota.java` | 사용자별 호출 수(메모리) |
| 시험 | `mcm-core/src/test/…/userq/UserQueryServiceOraTest.java` · `run-model.test.ts` · `user-query-search.ai.test.ts` | 할당 확인·실행, 화면 규칙 |
