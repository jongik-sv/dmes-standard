---
이름: 예약 작업 관리 — 화면 로직
설명: 예약 작업 저장·사용 변경·삭제·지금 실행의 서버 규칙과 소스 위치를 설명합니다
찾는 말: [작업 저장 규칙, VER 충돌, 다른 사용자가 먼저 고쳤습니다, 지금 실행 접수, claimManual, NEXT_RUN_AT 재계산, 코드 작업 제약, JobSchedMngService, JobDefStore, 수집 값 쪽 나누기]
---

# 예약 작업 관리 화면 로직

예약 작업 관리 화면이 서버에서 무엇을 검사하고 어떤 순서로 쓰는지 소스 위치와 함께 설명합니다.
처리기·BPMN 을 만드는 법과 실행 구조는 [예약 작업 처리기·BPMN 만들기](it.md)에, 칸과 메시지 설명은 [사용 방법](user.md)에 있습니다. 이 문서는 그 내용을 되풀이하지 않습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 예약 작업 관리 · `mcm:csa/jobSchedMng` · 메뉴 시스템관리(csa) |
| OASIS 서비스 | `/api/mcm/oasis/jobSchedMng/{action}` |
| 동작(조회) | `list` · `get` · `history` · `collectData` · `cronPreview` · `handlers` |
| 동작(쓰기) | `save` · `setUse` · `delete` · `runNow` |
| 화면 단추 키 | `search`([조회] 단추 권한 키, 서버 action 은 `list`) |
| BPMN | `src/backend/mcm/api/src/main/resources/services/csa/jobSchedMng.bpmn` |
| 서비스 빈 | `jobSchedMngService` → `JobSchedMngService.java`. `JobServerConfig` 가 `@Bean` 으로 올립니다 |
| SQL | `JobDefStore.java`(JdbcTemplate, 스키마는 `dmes.job.schema` 설정) |
| 주 테이블 | `TB_MCM_JOB_DEF`(쓰기) · `TB_MCM_JOB_RUN`(지금 실행 INSERT, 삭제) · `TB_MCM_JOB_COLLECT_DATA`(삭제) |
| 함께 읽는 테이블 | `TB_MCM_JOB_HANDLER`(코드 처리기 등록부) |
| 트랜잭션 | 서비스에 `@Transactional` 이 없습니다. 클래스 주석: OASIS 가 서비스마다 트랜잭션을 엽니다. 지금 실행의 RUN 행만 `REQUIRES_NEW` 로 따로 커밋합니다 |
| 줄 번호 기준 | `d0f569e59` |

- 경로 줄임: 서버 `…/job/` = `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/job/`. 화면 `…/jobSchedMng/` = `src/frontend/m-mcm/page-components/csa/jobSchedMng/`.
- 「소스」 줄의 줄 번호만 적은 것은 `…/job/server/JobSchedMngService.java` 의 줄입니다.

## 업무 목적

- 정해진 시각에 돌 작업(작업 정의)을 등록하고, 일정·사용·변수를 고치고, 실행 이력과 수집 값을 봅니다.
- 이 화면은 정의만 씁니다. 매분 판정·모듈 호출·결과 기록은 MCM 트리거와 모듈 서버가 합니다([it.md 전체 구조](it.md#전체-구조)).
- 저장은 커밋되면 다음 분 판정부터 모든 MCM 서버에 반영됩니다. 정의 캐시가 없습니다.

| 상황 | 하는 일 | 다음 화면 |
|---|---|---|
| 새 작업 | 유형(코드·서비스·쿼리·수집)을 골라 저장 | - |
| 코드 작업 조정 | 일정·사용·시간 초과·변수 값만 바꿈 | - |
| 잠시 멈춤 | 사용 중지(`setUse`) | - |
| 바로 확인 | 지금 실행 후 실행 이력 확인 | 로그 뷰어(서비스 태그) |

## 핵심 규칙

### 저장 규칙

- 서비스 ID·Action 은 유형이 정합니다. 사용자가 고르는 것은 서비스 실행(BPMN)뿐입니다.

```text
CODE    → jobCode/run     (configJson.handlerId 가 그 모듈 처리기 등록부에 있어야 함)
QUERY   → jobQuery/run    (configJson.sql 이 DML 한 문장 또는 프로시저 호출 하나)
COLLECT → jobCollect/run  (수집 설정 검사 + 일정 최소 간격 5분)
BPMN    → 입력한 serviceId/svcAction  (jobCode·jobQuery·jobCollect·jobDispatch 는 거절)
```

- 고칠 때는 VER 로 낙관 잠금을 합니다. 화면이 보낸 VER 이 다르거나 UPDATE 0행이면 거절합니다.
- 일정이 바뀌었거나 중지에서 사용으로 바뀌면 NEXT_RUN_AT 을 지금 기준으로 다시 계산합니다. 옛 시각이 남아 밀린 회차가 쏟아지지 않게 하려는 것입니다.
- `misfireRunYn` 이 없으면 새 작업은 N, 고치는 작업은 지금 값을 둡니다.
- 코드가 만든 작업(`OWNER_TP=CODE`)은 이름·유형·모듈·처리기 설정·변수 이름과 형식을 바꿀 수 없습니다([사용 방법](user.md#코드-작업의-제약)).

### 삭제·지금 실행 규칙

- 삭제는 `OWNER_TP=USER` 작업만, 살아 있는 RUN 이 없을 때만 됩니다. 정의·실행 이력·수집 값을 함께 지웁니다.
- 살아 있는 RUN = `STATUS='RUN'` 이고 `STARTED_AT + TIMEOUT_SEC + 300초` 가 지나지 않은 행입니다.
- 지금 실행은 일정(NEXT_RUN_AT)을 바꾸지 않습니다. 이력은 `TRIGGER_TP='M'` 입니다.

## 저장 흐름

action `save` → `save` :212 의 흐름입니다. P-01-P-03 은 쓰기 전 검사입니다. 하나라도 걸리면 아무것도 쓰지 않습니다.

```mermaid
flowchart TD
  A["화면 [저장]<br/>validateForm 통과"] --> P1["P-01 작업 ID·새/기존 확인<br/>기본 칸 검사"]
  P1 --> P2["P-02 일정·변수·고급 설정 검사<br/>CronSpec·JobVars·checkOpts"]
  P2 --> P3["P-03 유형별 검사<br/>서비스 ID 결정"]
  P3 --> N{"새 작업?"}
  N -->|예| I["P-04 INSERT<br/>OWNER_TP=USER, NEXT_RUN_AT 계산"]
  N -->|아니오| C["P-04 코드 작업 제약·VER 확인"]
  C --> U["UPDATE ... WHERE VER = ?<br/>필요할 때만 NEXT_RUN_AT"]
  I --> R["다시 읽어 def 응답"]
  U --> R
  P1 -. 거절 .-> X["BusinessException(INVALID_VALUE)<br/>쓰지 않음"]
  P2 -. 거절 .-> X
  P3 -. 거절 .-> X
  C -. 거절 .-> X
  U -. 0행 .-> X
```

## 로직 상세

### 저장 P-01-P-02

<details open>
<summary>**P-01** 작업 ID·새/기존 확인·기본 칸 검사</summary>

- **입력**: jobId, newJob, moduleCd, jobKind, jobNm, timeoutSec, jobDesc, useYn, misfireRunYn
- **처리**:
  1. 작업 ID 는 `^[A-Za-z0-9_.-]{1,60}$`
  2. DB 에 있는지 봅니다. `newJob=true` 인데 있으면, `newJob=false` 인데 없으면 거절합니다
  3. 모듈은 MCM·MDM·MPP·MLS·MQC·MPN, 유형은 CODE·BPMN·QUERY·COLLECT(대문자로 바꿔 봄)
  4. 이름 1-100자, 시간 초과 10-86400초, 설명 500자. useYn 은 N 이 아니면 Y
  5. misfireRunYn 은 Y·N·없음만
- **출력**: 다듬은 값, 기존 행(있으면)
- **예외**: `작업 ID 는 영문·숫자·_ . - 1~60자여야 합니다` · `이미 있는 작업 ID 입니다: …` · `작업을 찾을 수 없습니다: …` 등. 모두 `INVALID_VALUE`
- **소스**: :213-233 · 화면 판 `validateForm` `…/jobSchedMng/form-model.ts:405`
</details>

<details>
<summary>**P-02** 일정·변수·고급 설정 검사</summary>

- **입력**: cronExpr, varsJson, optsJson
- **처리**:
  1. `CronSpec.parse`: 5칸 crontab(Asia/Seoul). 매크로 `@hourly` 등 허용, 6칸·`? L W #`·일과 요일 동시 제한은 거절
  2. `JobVars.parse`·`validate`: 30개까지, 이름 형식·예약어·중복, 값 1000자, 실행 변수(`:today` 등)·형별 값 검사
  3. `checkOpts`: `retry.count` 0-5, count 가 1 이상이면 `retry.intervalMin` 1-120. 빈 객체는 NULL 로 저장
- **출력**: 정규화한 crontab 식, 변수 목록, 고급 설정
- **예외**: 각 검사기의 첫 문구를 그대로 돌려줍니다. 일정 문구는 [사용 방법](user.md#지켜야-할-점)
- **소스**: :235-249 · `checkOpts` :445 · `…/job/def/CronSpec.java` `parse` :43 · `…/job/def/JobVars.java` `validate` :78
</details>

### 저장 P-03-P-04

<details>
<summary>**P-03** 유형별 검사·서비스 ID 결정</summary>

- **입력**: jobKind, configJson, serviceId, svcAction, P-02 의 변수 이름
- **처리**:
  1. CODE: `handlerId` 가 `TB_MCM_JOB_HANDLER` 에 그 모듈로 있어야 합니다
  2. BPMN: serviceId·Action 형식 검사, 내장 서비스와 `jobDispatch` 거절. configJson 은 NULL 로 버립니다
  3. QUERY: `QueryStatementGuard.check` 로 문장 검사. SQL 의 `:이름` 은 모두 변수 표에 있어야 합니다
  4. COLLECT: `CollectConfigs.check`(원천 SQL 은 `JobCollectSql.validate`), 일정 최소 간격 5분
- **출력**: serviceId, svcAction(BPMN 말고는 `run`), configJson
- **예외**: `등록된 처리기가 아닙니다: … (그 모듈 앱이 기동할 때 등록됩니다)` · `판정 서비스(jobDispatch)는 예약 작업으로 등록할 수 없습니다` · `변수 :이름 를 변수 표에 선언해 주세요` · `수집 간격은 5분 이상이어야 합니다(지금 최소 n분)`
- **소스**: :252-293 · `…/job/builtin/QueryStatementGuard.java` `check` :35 · `…/job/builtin/collect/CollectConfigs.java` `check` :64 · 문장 규칙은 [사용 방법](user.md#거절되는-문장)
</details>

<details>
<summary>**P-04** INSERT 또는 UPDATE</summary>

- **입력**: P-01-P-03 결과, 인증된 사용자 ID(요청 본문의 값은 쓰지 않음)
- **처리**:
  1. 새 작업: `OWNER_TP=USER`, `NEXT_RUN_AT = cron.next(DB 시각)`, VER 0 으로 INSERT
  2. 기존 작업: 코드 작업이면 `checkCodeOwnedEdit`. 요청 VER 이 있고 DB 값과 다르면 거절
  3. 일정이 바뀌었거나 N → Y 면 NEXT_RUN_AT 을 다시 계산하고, 아니면 NULL 을 넘겨 그대로 둡니다(`NVL`)
  4. `UPDATE … WHERE JOB_ID = ? AND VER = ?`, VER + 1. 0행이면 거절
- **출력**: 다시 읽은 `def`
- **화면**: 응답으로 폼을 먼저 맞추고 목록·이력을 다시 받습니다. 다시 받기가 실패해도 옛 VER 로 남지 않습니다
- **예외**: `다른 사용자가 먼저 고쳤습니다. 다시 불러온 뒤 저장해 주세요` · `코드 작업은 이름을 바꿀 수 없습니다` · `코드 작업은 유형·모듈을 바꿀 수 없습니다` · `코드 작업은 처리기를 바꿀 수 없습니다` · `코드 작업의 변수는 값만 바꿀 수 있습니다(이름·형식은 코드가 정합니다)`
- **소스**: :295-312 · `checkCodeOwnedEdit` :370 · `…/job/server/JobDefStore.java` `insert` :85 · `update` :101 · 화면 `doSave` `…/jobSchedMng/page.tsx:273`
</details>

### 사용 변경·삭제 P-05-P-06

<details>
<summary>**P-05** 사용 여부 변경(setUse)</summary>

- **입력**: jobId, useYn
- **처리**: N 이 아니면 Y. 중지에서 사용으로 바꿀 때만 NEXT_RUN_AT 을 지금 기준으로 다시 계산합니다. VER + 1
- **출력**: 다시 읽은 `def`
- **화면**: 저장하지 않은 변경이 있으면 먼저 저장하라고 막습니다. 응답으로 폼을 다시 맞춰 새 VER 을 받습니다
- **비고**: VER 비교를 하지 않습니다. 코드 작업도 바꿀 수 있습니다
- **소스**: `setUse` :315 · `JobDefStore.setUse` :117 · 화면 `doToggleUse` `page.tsx:310`
</details>

<details>
<summary>**P-06** 삭제(delete)</summary>

- **입력**: jobId
- **처리**:
  1. `OWNER_TP` 가 USER 가 아니면 거절
  2. 살아 있는 RUN 이 있으면 거절(`hasLiveRun`)
  3. `TB_MCM_JOB_COLLECT_DATA` → `TB_MCM_JOB_RUN` → `TB_MCM_JOB_DEF` 순서로 지웁니다
- **출력**: `deleted`(jobId)
- **예외**: `코드 작업은 삭제할 수 없습니다 — 사용 안 함으로 바꾸세요` · `실행 중인 작업은 삭제할 수 없습니다`
- **소스**: `delete` :326 · `JobDefStore.hasLiveRun` :126 · `JobDefStore.delete` :137 · 화면 `doDelete` `page.tsx:401`
</details>

### 지금 실행 P-07-P-08

<details>
<summary>**P-07** 실행 선점(claimManual)</summary>

- **입력**: jobId, varOverridesJson(이번 한 번만 쓸 변수 값), 인증된 사용자 ID
- **처리**: `REQUIRES_NEW` 트랜잭션에서
  1. 정의 행을 `FOR UPDATE WAIT 5` 로 잠급니다
  2. 같은 작업에 살아 있는 RUN 이 있으면 거절
  3. 변수 덮어쓰기를 합쳐 실행 요청을 만들고 `TRIGGER_TP='M'` RUN 행을 INSERT 한 뒤 커밋합니다
- **출력**: 실행 요청(runId) 또는 거절 사유
- **비고**: 따로 커밋하는 이유는 잠금을 쥔 채 모듈을 부르지 않고, 화면 트랜잭션이 롤백돼도 RUN 행 없이 모듈만 도는 일을 막기 위해서입니다
- **예외(accepted=false)**: `다른 요청이 이 작업을 처리하는 중입니다. …` · `이미 실행 중인 작업입니다` · `같은 초에 이미 요청한 실행이 있습니다` · `정의 오류: …`
- **소스**: `runNow` :340 · `…/job/server/JobDispatchService.java` `claimManual` :200 · `manualTx` :134
</details>

<details>
<summary>**P-08** 호출·접수 기다리기</summary>

- **입력**: P-07 의 실행 요청
- **처리**:
  1. `JobCaller.submit` 이 호출 풀에 넣습니다. 풀이 가득이면 RUN 을 `SKIP`(호출 대기열 가득)으로 닫습니다
  2. `awaitDecision` 이 최대 8초 동안 150ms 마다 RUN 행을 다시 읽습니다
- **출력**: `accepted` · `message` · `runId`. 문구는 접수(`접수되었습니다(서버)`), 이미 끝남, 실행 안 됨(사유), 모름(`… 실행 이력을 확인하세요`) 넷 중 하나
- **화면**: 요청 뒤 목록·이력을 다시 받고, 최근 상태가 RUN 이면 2-10초 간격으로 6번(합계 약 33초)까지 다시 조회합니다
- **소스**: :350-365 · `JobDefStore.awaitDecision` :199 · `…/job/server/JobCaller.java` `submit` :71 · 대기 8초 `…/job/server/JobServerConfig.java:102` · 화면 `doRunNow` `page.tsx:367` · `run-watch.ts`
</details>

## 조회 동작

| action | 메서드 | 읽는 곳 | 하는 일 |
|---|---|---|---|
| `list` | `list` :73 | JOB_DEF, JOB_RUN(작업마다 최근 1건), JOB_HANDLER | 조건 5개(모듈·유형·사용·최근 상태·검색어)로 거릅니다. 모듈·ID 순 500건까지. CODE 작업의 처리기가 7일 넘게 기동 등록이 없으면 `codeMissing` |
| `get` | `get` :97 | JOB_DEF | 상세. CLOB 칸(설정·변수·고급)은 상세에서만 읽습니다 |
| `history` | `history` :101 | JOB_RUN | 최근 실행 기록. 기본 50, 1-100건(화면은 100 요청) |
| `collectData` | `collectData` :125 | JOB_COLLECT_DATA | COLLECT 작업만. 최근 N일(기본 7, 1-90) 또는 가장 최근 회차 하나. 쪽당 500행, 경계 회차는 다음 쪽으로 통째로 넘깁니다 |
| `cronPreview` | `cronPreview` :174 | DB 시각 | 식 설명, 다음 5회, 최소 간격(분). 틀리면 `valid=false` 와 문구 |
| `handlers` | `handlers` :189 | JOB_HANDLER | 처리기 등록부. 7일 넘게 기동 등록이 없으면 `missing` |

- 수집 값 쪽 나누기: `limit + 1` 행을 읽어 다음 쪽이 있는지 보고, `nextBeforeSlot` 으로 이어 읽습니다(`…/job/server/CollectDataPaging.java` `trim` :50).
- 검색어는 대문자로 바꾸고 `%`·`_` 를 지운 뒤 작업 ID·이름 부분 일치로 찾습니다(`JobDefStore.java:67-70`).

## 데이터

### TB_MCM_JOB_DEF 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 서버 검사 |
|---|---|---|---|
| `JOB_ID` PK | 작업 ID | 60 | 형식 1-60자 |
| `MODULE_CD` | 모듈 | 10 | 6개 값(CHECK 제약도 같음) |
| `JOB_NM` | 작업명 | 100 | 1-100자 |
| `JOB_KIND` | 유형 | 10 | 4개 값(CHECK) |
| `SERVICE_ID` · `ACTION` | 서비스 ID · Action | 200 · 50 | 유형이 정함, BPMN 만 형식 검사 |
| `CRON_EXPR` | 일정 | 100 | `CronSpec` 문법. 길이는 보지 않음 |
| `USE_YN` | 사용 | char 1 | Y·N(CHECK) |
| `CONFIG_JSON` · `VARS_JSON` · `OPTS_JSON` | 유형 설정 · 변수 · 재시도 | clob | P-02·P-03 |
| `TIMEOUT_SEC` | 시간 초과(초) | number(6) | 10-86400 |
| `NEXT_RUN_AT` | 다음 실행 | timestamp | 서버 계산 |
| `JOB_DESC` | 설명 | 500 | 500자 |
| `OWNER_TP` | (출처) | 10 | CODE·USER(CHECK). 화면 저장은 늘 USER |
| `MISFIRE_RUN_YN` | 놓친 회차 한 번 실행 | char 1, 기본 N | Y·N(V7) |
| `VER` | - | number(19) | 낙관 잠금 |

- 길이 근거: `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser/V3__job_scheduler.sql` :18(생성) · `V7__job_misfire_run_once.sql`.

### 함께 보는 테이블

- `TB_MCM_JOB_RUN`: 실행 기록. PK(JOB_ID, SCHED_AT, TRIGGER_TP), RUN_ID 유일. 이 화면은 지금 실행 INSERT 와 삭제만 합니다. 결과는 모듈 서버가 씁니다
- `TB_MCM_JOB_COLLECT_DATA`: 수집 값. PK(JOB_ID, SLOT, ITEM_KEY), SLOT 은 `yyyyMMddHHmm`
- `TB_MCM_JOB_HANDLER`: 코드 처리기 등록부. 모듈 앱이 기동할 때 MERGE 합니다([it.md 모듈 키와 기동 때 등록](it.md#모듈-키와-기동-때-등록))

## 런타임

1. 화면이 `/api/mcm/oasis/jobSchedMng/{action}` 을 부릅니다. 메뉴 권한(버튼 허용 값)으로 막습니다.
2. `JobSchedMngService` 빈은 `dmes.job.server.enabled=true` 인 MCM 앱에만 있습니다(`JobServerConfig` :29-31, :98-103). 설정이 꺼진 앱은 이 서비스를 실행할 수 없습니다.
3. 시각은 모두 DB 시각(`SYSTIMESTAMP AT TIME ZONE 'Asia/Seoul'`) 기준입니다.
4. 정의는 캐시하지 않습니다. 매분 판정이 DB 를 직접 읽습니다.

- 판정·호출·시간 초과·놓친 회차는 [it.md 전체 구조](it.md#전체-구조), [시간 초과](it.md#시간-초과), [놓친 회차](it.md#놓친-회차-한-번-실행misfire_run_yn)를 보세요.
- 지금 실행·저장 로그는 MCM 업무 로그의 서비스 `jobSchedMng` 에 남습니다([it.md 로그](it.md#로그와-실행-기록에-남는-것)).

## 처음 값과 배포

- 테이블: `V3__job_scheduler.sql`(4개 테이블), `V7__job_misfire_run_once.sql`(MISFIRE_RUN_YN, TRIGGER_TP `C`).
- 시험 작업 예: `V5__weather_collect_seed.sql`, `V6__weather_collect_retry.sql`, `V9__seoul_weather_cron_shift.sql`, `V10__job_query_bizday_sample.sql`, `V11__job_bpmn_sample.sql`.
- 코드 작업(`OWNER_TP=CODE`)은 모듈 앱이 기동할 때 처리기와 함께 만들어집니다. MCM 기본 작업(실행 정리, 기록 보관 삭제 등)은 `JobServerConfig` 의 `SimpleScheduledJob` 빈입니다.
- 허용 값 처음 값은 생성 파일 `ObjPermCatalog.java`(`src/backend/mcm/api/src/main/java/com/dongkuk/dmes/mcm/init/seed/`)에 있습니다. 기동 시더는 칸이 비었을 때만 채웁니다(`fillObjPermIfNull`).
- `search` 는 BPMN 에 없는 단추 키로 `scripts/perm/rest-supplement.json` 에서 옵니다. action 을 더하면 `node scripts/perm/gen-obj-perm.mjs --write` 로 다시 만듭니다.

## 장애 대응

- 실행 이력의 상태·메시지 뜻은 [사용 방법 메시지](user.md#메시지)를, 지금 실행 거절 문구는 [사용 방법 지금 실행](user.md#지금-실행)을 보세요.
- 아래는 그 문서에 없는 저장 거절 문구입니다.

| 문구 | 원인 | 할 일 |
|---|---|---|
| `다른 사용자가 먼저 고쳤습니다. 다시 불러온 뒤 저장해 주세요` | VER 불일치. 다른 사람의 저장·사용 변경, 또는 매 회차 판정이 NEXT_RUN_AT 을 고치며 VER 을 올림 | 작업을 다시 열고 저장 |
| `코드 작업은 삭제할 수 없습니다 — 사용 안 함으로 바꾸세요` | OWNER_TP=CODE | 사용 중지 |
| `코드 작업은 … 바꿀 수 없습니다` | 코드 작업의 이름·유형·모듈·처리기 변경 | 일정·사용·변수 값만 고침 |
| `수집 간격은 5분 이상이어야 합니다(지금 최소 n분)` | COLLECT 일정이 5분보다 촘촘함 | 일정 간격을 늘림 |
| `판정 서비스(jobDispatch)는 예약 작업으로 등록할 수 없습니다` | BPMN 유형에 판정 서비스 입력 | 다른 서비스 ID |
| `수집 작업이 아닙니다.` · `beforeSlot 은 yyyyMMddHHmm(숫자 12자)여야 합니다` | `collectData` 를 COLLECT 가 아닌 작업이나 틀린 쪽 값으로 부름 | 화면 새로 고침 |

### 작업이 안 돌 때 볼 순서

1. 목록에서 사용이 Y 인지, 다음 실행 시각이 있는지 봅니다.
2. CODE 작업이면 「코드 없음」(`codeMissing`) 표시를 봅니다. 그 모듈 앱이 7일 넘게 기동 등록을 하지 않은 것입니다.
3. 실행 이력에서 최근 상태와 메시지를 봅니다. SKIP·FAIL 뜻은 [사용 방법 메시지](user.md#메시지)에 있습니다.
4. 이력이 아예 없으면 MCM 앱의 `dmes.job.server.enabled` 와 매분 트리거 로그(sch 로그)를 봅니다.

## 확인 필요

소스를 확인하며 찾은 어긋남입니다. 고치지 않고 적어 둡니다.

- **일정 식 길이**: DB 는 100자입니다(`V3__job_scheduler.sql:25`). 서버 `CronSpec.parse`(`CronSpec.java:43-67`)와 `save`(:235-240)는 길이를 보지 않습니다. 100자를 넘는 목록식(예: 분 칸에 값 수십 개)을 넣으면 DB 오류가 날 것으로 보입니다. 실측하지 않았습니다.
- **검색어의 `_`**: 목록 검색은 검색어에서 `%` 와 `_` 를 지웁니다(`JobDefStore.java:69`). `mcm_job` 처럼 `_` 를 넣어 찾으면 `MCMJOB` 으로 찾아 `_` 가 든 ID 가 안 나옵니다. LIKE 이스케이프 대신 글자를 지운 것으로 보입니다.
- **변수 덮어쓰기**: 서버 `runNow` 는 `varOverridesJson` 을 받습니다(:342, `JobDispatchService.java:240`). 화면은 늘 빈 값으로 부릅니다(`page.tsx:382` → `api.ts:153-156`). 화면에서는 쓰지 않는 기능입니다.
- **판정이 VER 을 올림**: 매 회차 판정이 NEXT_RUN_AT 을 고치며 `VER = VER + 1` 을 합니다(`JobDispatchService.java:125-133`). 저장은 VER 이 같아야 합니다(:301-303, `JobDefStore.java:109`). 매분 도는 작업을 열어 두고 1분 넘게 고치면 남이 고치지 않아도 「다른 사용자가 먼저 고쳤습니다」가 날 것으로 보입니다. 실측하지 않았습니다.
- **로그 분석자의 수집 값 보기**: 시더가 로그 분석자에게 주는 값은 `search,list,get,history,handlers,cronPreview` 입니다(`CoreRbacSeeder.java:424`). 읽기 전용인 `collectData` 가 빠져 있어 수집 값 칸이 403 일 것으로 보입니다. 사용 방법은 로그 분석자가 「조회만」 한다고 적었습니다(`user.md:32`). 서비스 주석은 SYSADMIN 만 부른다고 적었습니다(:33).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `…/jobSchedMng/page.tsx` | 조회·저장·사용 변경·지금 실행·삭제, 실행 뒤 재조회 |
| 화면 | `…/jobSchedMng/JobDetailForm.tsx` · `KindEditors.tsx` · `KindPickerModal.tsx` | 상세 폼, 유형별 편집기, 일정 미리보기 호출 |
| 화면 | `…/jobSchedMng/form-model.ts` · `api.ts` · `types.ts` | 폼 변환·화면 검사, 호출 |
| 화면 | `…/jobSchedMng/HistoryPanel.tsx` · `CollectDataPanel.tsx` · `collect-data.ts` · `run-watch.ts` | 실행 이력, 수집 값 쪽 읽기·피벗, 재조회 간격 |
| 서비스 | `src/backend/mcm/api/src/main/resources/services/csa/jobSchedMng.bpmn` | action 분기 10개 |
| 서비스 | `…/job/server/JobSchedMngService.java` | 조회·저장·사용·삭제·지금 실행 |
| 서비스 | `…/job/server/JobDefStore.java` | 관리 화면 SQL, 접수 기다리기 |
| 서비스 | `…/job/server/JobDispatchService.java` · `JobCaller.java` · `JobServerConfig.java` | 지금 실행 선점, 모듈 호출, 빈 구성 |
| 검사 | `…/job/def/CronSpec.java` · `JobVars.java` · `…/job/builtin/QueryStatementGuard.java` · `…/job/builtin/collect/CollectConfigs.java` | 일정·변수·쿼리 문장·수집 설정 |
| 데이터 | `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser/V3__job_scheduler.sql` · `V7__job_misfire_run_once.sql` | 테이블·제약 |
| 시험 | `src/backend/mcm-core/src/test/java/com/dongkuk/dmes/mcm/job/def/CronSpecTest.java` · `JobVarsTest.java` · `…/job/builtin/QueryStatementGuardTest.java` · `…/job/server/JobDispatchDecideTest.java` | 일정·변수·문장 검사·판정 |
| 시험 | `…/jobSchedMng/form-model.test.ts` · `api.test.ts` · `run-watch.test.ts` · `collect-data.test.ts` | 화면 검사·호출·재조회 |
