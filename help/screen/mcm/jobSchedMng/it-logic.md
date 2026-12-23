---
이름: 예약 작업 관리 — 화면 로직
설명: 예약 작업 저장·사용 변경·삭제·지금 실행의 서버 규칙과 소스 위치를 설명합니다
찾는 말: [작업 저장 규칙, VER 충돌, 다른 사용자가 먼저 고쳤습니다, 지금 실행 접수, claimManual, NEXT_RUN_AT 재계산, 코드 작업 제약, JobSchedMngService, JobDefStore, 수집 값 쪽 나누기]
---

# 예약 작업 관리 화면 로직

예약 작업 관리 화면의 서버 검사 항목과 저장 순서를 소스 위치와 함께 설명합니다.
처리기·BPMN 작성 방법과 실행 구조는 [예약 작업 처리기·BPMN 만들기](it.md)에 있고, 칸과 메시지 설명은 [사용 방법](user.md)에 있습니다. 이 문서에서는 그 내용을 반복하지 않습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 예약 작업 관리 · `mcm:csa/jobSchedMng` · 메뉴 시스템관리(csa) |
| OASIS 서비스 | `/api/mcm/oasis/jobSchedMng/{action}` |
| 동작(조회) | `list` · `get` · `history` · `collectData` · `cronPreview` · `handlers` |
| 동작(변경) | `save` · `setUse` · `delete` · `runNow` |
| 화면 버튼 키 | `search`([조회] 버튼 권한 키, 서버 action 은 `list`) |
| BPMN | `src/backend/mcm/api/src/main/resources/services/csa/jobSchedMng.bpmn` |
| 서비스 빈 | `jobSchedMngService` → `JobSchedMngService.java`. `JobServerConfig` 가 `@Bean` 으로 등록합니다 |
| SQL | `JobDefStore.java`(JdbcTemplate, 스키마는 `dmes.job.schema` 설정) |
| 주 테이블 | `TB_MCM_JOB_DEF`(저장) · `TB_MCM_JOB_RUN`(지금 실행 INSERT, 삭제) · `TB_MCM_JOB_COLLECT_DATA`(삭제) |
| 함께 조회하는 테이블 | `TB_MCM_JOB_HANDLER`(코드 처리기 등록부) |
| 트랜잭션 | 서비스에 `@Transactional` 이 없습니다. 클래스 주석에 따르면 OASIS 가 서비스마다 트랜잭션을 시작합니다. 지금 실행의 RUN 행만 `REQUIRES_NEW` 로 별도 커밋합니다 |
| 줄 번호 기준 | `f33407534` |

- 경로 줄임: 서버 `…/job/` = `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/job/`. 화면 `…/jobSchedMng/` = `src/frontend/m-mcm/page-components/csa/jobSchedMng/`.
- 「소스」 줄에 줄 번호만 있는 항목은 `…/job/server/JobSchedMngService.java` 의 줄 번호입니다.

## 업무 목적

- 정해진 시각에 실행할 작업(작업 정의)을 등록합니다. 일정·사용·변수를 수정하고, 실행 이력과 수집 값을 조회합니다.
- 이 화면은 작업 정의만 저장합니다. 매분 판정·모듈 호출·결과 기록은 MCM 트리거와 모듈 서버가 담당합니다([it.md 전체 구조](it.md#전체-구조)).
- 저장 내용은 커밋 후 다음 분 판정부터 모든 MCM 서버에 반영됩니다. 정의 캐시는 없습니다.

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 새 작업 | 유형(코드·서비스·쿼리·수집)을 선택해 저장 | - |
| 코드 작업 조정 | 일정·사용 여부·시간 초과·변수 값만 변경 | - |
| 잠시 멈춤 | [미사용으로] 로 사용 여부를 N 으로 변경(`setUse`) | - |
| 바로 확인 | 지금 실행 후 실행 이력 확인 | 로그 뷰어(서비스 태그) |

## 핵심 규칙

### 저장 규칙

- 서비스 ID·Action 은 유형에 따라 정해집니다. 사용자가 서비스를 직접 선택하는 유형은 서비스 실행(BPMN)뿐입니다.

```text
CODE    → jobCode/run     (configJson.handlerId 가 그 모듈 처리기 등록부에 있어야 함)
QUERY   → jobQuery/run    (configJson.sql 이 DML 한 문장 또는 프로시저 호출 하나)
COLLECT → jobCollect/run  (수집 설정 검사 + 일정 최소 간격 5분)
BPMN    → 입력한 serviceId/svcAction  (jobCode·jobQuery·jobCollect·jobDispatch 는 거절)
```

- 수정 시에는 VER 로 낙관 잠금을 적용합니다. 화면이 전송한 VER 이 다르거나 UPDATE 결과가 0행이면 거절합니다.
- 일정이 바뀌었거나 미사용(N)에서 사용(Y)으로 바뀌면 NEXT_RUN_AT 을 현재 시각 기준으로 다시 계산합니다. 이전 시각이 남아 밀린 회차가 한꺼번에 실행되는 것을 막기 위해서입니다.
- AI 예약(`JOB_KIND=AGENT`)은 목록에서 제외합니다(`JobDefStore`). 작업 ID 를 직접 보내도 저장·사용 전환·지금 실행·삭제를 거절하고 중지만 허용합니다(`rejectAgent` :388). 담당자의 권한으로 실행되므로 이 화면에서 바꾸면 다른 사람의 권한을 사용하게 됩니다. 저장된 유형도 확인해 유형을 바꿔 덮어쓰는 것을 막습니다([AI 예약](../aiAgentJob/it.md)).
- `misfireRunYn` 이 없으면 새 작업은 N 으로 저장하고, 수정하는 작업은 현재 값을 유지합니다.
- 코드로 생성한 작업(`OWNER_TP=CODE`)은 이름·유형·모듈·처리기 설정·변수 이름과 형식을 변경할 수 없습니다([사용 방법](user.md#코드-작업의-제약)).

### 삭제·지금 실행 규칙

- 삭제는 `OWNER_TP=USER` 작업이고 살아 있는 RUN 이 없을 때만 가능합니다. 정의·실행 이력·수집 값을 함께 삭제합니다.
- 살아 있는 RUN = `STATUS='RUN'` 이고 `STARTED_AT + TIMEOUT_SEC + 300초` 가 지나지 않은 행입니다.
- 지금 실행은 일정(NEXT_RUN_AT)을 변경하지 않습니다. 이력은 `TRIGGER_TP='M'` 입니다.

## 저장 흐름

action `save` → `save` :212 의 흐름입니다. P-01-P-03 은 저장 전 검사입니다. 하나라도 실패하면 아무것도 저장하지 않습니다.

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
  2. DB 에 있는지 확인합니다. `newJob=true` 인데 이미 있거나, `newJob=false` 인데 없으면 거절합니다
  3. 모듈은 MCM·MDM·MPP·MLS·MQC·MPN, 유형은 CODE·BPMN·QUERY·COLLECT(대문자로 변환해 비교)
  4. 이름 1-100자, 시간 초과 10-86400초, 설명 500자. useYn 은 N 이 아니면 Y
  5. misfireRunYn 은 Y·N·없음만
- **출력**: 정리한 값, 기존 행(있으면)
- **예외**: `작업 ID 는 영문·숫자·_ . - 1~60자여야 합니다` · `이미 있는 작업 ID 입니다: …` · `작업을 찾을 수 없습니다: …` 등. 모두 `INVALID_VALUE`
- **소스**: :213-233 · 화면 쪽 `validateForm` `…/jobSchedMng/form-model.ts:405`
</details>

<details>
<summary>**P-02** 일정·변수·고급 설정 검사</summary>

- **입력**: cronExpr, varsJson, optsJson
- **처리**:
  1. `CronSpec.parse`: 5칸 crontab(Asia/Seoul). 매크로 `@hourly` 등 허용, 6칸·`? L W #`·일과 요일 동시 제한은 거절
  2. `JobVars.parse`·`validate`: 30개까지, 이름 형식·예약어·중복, 값 1000자, 실행 변수(`:today` 등)·형별 값 검사
  3. `checkOpts`: `retry.count` 0-5, count 가 1 이상이면 `retry.intervalMin` 1-120. 빈 객체는 NULL 로 저장
- **출력**: 정규화한 crontab 식, 변수 목록, 고급 설정
- **예외**: 각 검사기의 첫 문구를 그대로 반환합니다. 일정 문구는 [사용 방법](user.md#지켜야-할-점)
- **소스**: :235-249 · `checkOpts` :445 · `…/job/def/CronSpec.java` `parse` :43 · `…/job/def/JobVars.java` `validate` :78
</details>

### 저장 P-03-P-04

<details>
<summary>**P-03** 유형별 검사·서비스 ID 결정</summary>

- **입력**: jobKind, configJson, serviceId, svcAction, P-02 의 변수 이름
- **처리**:
  1. CODE: `handlerId` 가 `TB_MCM_JOB_HANDLER` 에 그 모듈의 처리기로 등록되어 있어야 합니다
  2. BPMN: serviceId·Action 형식 검사, 내장 서비스와 `jobDispatch` 거절. configJson 은 버리고 NULL 로 저장합니다
  3. QUERY: `QueryStatementGuard.check` 로 문장 검사. SQL 의 `:이름` 은 모두 변수 표에 있어야 합니다
  4. COLLECT: `CollectConfigs.check`(원천 SQL 은 `JobCollectSql.validate`), 일정 최소 간격 5분
- **출력**: serviceId, svcAction(BPMN 외에는 `run`), configJson
- **예외**: `등록된 처리기가 아닙니다: … (그 모듈 앱이 기동할 때 등록됩니다)` · `판정 서비스(jobDispatch)는 예약 작업으로 등록할 수 없습니다` · `변수 :이름 를 변수 표에 선언해 주세요` · `수집 간격은 5분 이상이어야 합니다(지금 최소 n분)`
- **소스**: :252-293 · `…/job/builtin/QueryStatementGuard.java` `check` :35 · `…/job/builtin/collect/CollectConfigs.java` `check` :64 · 문장 규칙은 [사용 방법](user.md#거절되는-문장)
</details>

<details>
<summary>**P-04** INSERT 또는 UPDATE</summary>

- **입력**: P-01-P-03 결과, 인증된 사용자 ID(요청 본문의 값은 사용하지 않음)
- **처리**:
  1. 새 작업: `OWNER_TP=USER`, `NEXT_RUN_AT = cron.next(DB 시각)`, VER 0 으로 INSERT
  2. 기존 작업: 코드 작업이면 `checkCodeOwnedEdit`. 요청 VER 이 있고 DB 값과 다르면 거절
  3. 일정이 바뀌었거나 N → Y 이면 NEXT_RUN_AT 을 다시 계산합니다. 아니면 NULL 을 전달해 기존 값을 유지합니다(`NVL`)
  4. `UPDATE … WHERE JOB_ID = ? AND VER = ?`, VER + 1. 0행이면 거절
- **출력**: 다시 조회한 `def`
- **화면**: 응답으로 폼을 먼저 갱신하고 목록·이력을 다시 조회합니다. 재조회가 실패해도 이전 VER 이 남지 않습니다
- **예외**: `다른 사용자가 먼저 고쳤습니다. 다시 불러온 뒤 저장해 주세요` · `코드 작업은 이름을 바꿀 수 없습니다` · `코드 작업은 유형·모듈을 바꿀 수 없습니다` · `코드 작업은 처리기를 바꿀 수 없습니다` · `코드 작업의 변수는 값만 바꿀 수 있습니다(이름·형식은 코드가 정합니다)`
- **소스**: :295-312 · `checkCodeOwnedEdit` :370 · `…/job/server/JobDefStore.java` `insert` :85 · `update` :101 · 화면 `doSave` `…/jobSchedMng/page.tsx:279`
</details>

### 사용 변경·삭제 P-05-P-06

<details>
<summary>**P-05** 사용 여부 변경(setUse)</summary>

- **입력**: jobId, useYn
- **처리**: N 이 아니면 Y. 미사용(N)에서 사용(Y)으로 변경할 때만 NEXT_RUN_AT 을 현재 시각 기준으로 다시 계산합니다. VER + 1
- **출력**: 다시 조회한 `def`
- **화면**: 저장하지 않은 변경이 있으면 먼저 저장하도록 안내하고 진행하지 않습니다. 응답으로 폼을 갱신해 새 VER 을 받습니다
- **비고**: VER 을 비교하지 않습니다. 코드 작업도 변경할 수 있습니다
- **소스**: `setUse` :315 · `JobDefStore.setUse` :117 · 화면 `doToggleUse` `page.tsx:316`
</details>

<details>
<summary>**P-06** 삭제(delete)</summary>

- **입력**: jobId
- **처리**:
  1. `OWNER_TP` 가 USER 가 아니면 거절
  2. 살아 있는 RUN 이 있으면 거절(`hasLiveRun`)
  3. `TB_MCM_JOB_COLLECT_DATA` → `TB_MCM_JOB_RUN` → `TB_MCM_JOB_DEF` 순서로 삭제합니다
- **출력**: `deleted`(jobId)
- **예외**: `코드 작업은 삭제할 수 없습니다 — 사용 안 함으로 바꾸세요` · `실행 중인 작업은 삭제할 수 없습니다`
- **소스**: `delete` :326 · `JobDefStore.hasLiveRun` :126 · `JobDefStore.delete` :137 · 화면 `doDelete` `page.tsx:407`
</details>

### 지금 실행 P-07-P-08

<details>
<summary>**P-07** 실행 선점(claimManual)</summary>

- **입력**: jobId, varOverridesJson(이번 한 번만 사용할 변수 값), 인증된 사용자 ID
- **처리**: `REQUIRES_NEW` 트랜잭션에서
  1. 정의 행을 `FOR UPDATE WAIT 5` 로 잠급니다
  2. 같은 작업에 살아 있는 RUN 이 있으면 거절
  3. 변수 덮어쓰기 값을 합쳐 실행 요청을 만들고 `TRIGGER_TP='M'` RUN 행을 INSERT 한 뒤 커밋합니다
- **출력**: 실행 요청(runId) 또는 거절 사유
- **비고**: 별도로 커밋하는 이유는 두 가지입니다. 잠금을 잡은 채 모듈을 호출하지 않기 위해서이고, 화면 트랜잭션이 롤백되어도 RUN 행 없이 모듈만 실행되는 일을 막기 위해서입니다
- **예외(accepted=false)**: `다른 요청이 이 작업을 처리하는 중입니다. …` · `이미 실행 중인 작업입니다` · `같은 초에 이미 요청한 실행이 있습니다` · `정의 오류: …`
- **소스**: `runNow` :340 · `…/job/server/JobDispatchService.java` `claimManual` :200 · `manualTx` :134
</details>

<details>
<summary>**P-08** 호출·접수 대기</summary>

- **입력**: P-07 의 실행 요청
- **처리**:
  1. `JobCaller.submit` 이 호출 풀에 추가합니다. 풀이 가득 차면 RUN 을 `SKIP`(호출 대기열 가득)으로 종료합니다
  2. `awaitDecision` 이 최대 8초 동안 150ms 마다 RUN 행을 다시 조회합니다
- **출력**: `accepted` · `message` · `runId`. 문구는 접수(`접수되었습니다(서버)`), 이미 끝남, 실행 안 됨(사유), 모름(`… 실행 이력을 확인하세요`) 네 가지 중 하나입니다
- **화면**: 요청 후 목록·이력을 다시 조회합니다. 최근 상태가 RUN 이면 2-10초 간격으로 6번(합계 약 33초)까지 다시 조회합니다
- **소스**: :350-365 · `JobDefStore.awaitDecision` :199 · `…/job/server/JobCaller.java` `submit` :71 · 대기 8초 `…/job/server/JobServerConfig.java:102` · 화면 `doRunNow` `page.tsx:373` · `run-watch.ts`
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| `list` | `list` :73 | JOB_DEF, JOB_RUN(작업마다 최근 1건), JOB_HANDLER | 조건 5개(모듈·유형·사용·최근 상태·검색어)로 필터링합니다. 모듈·ID 순 500건까지. CODE 작업의 처리기가 7일 넘게 기동 등록되지 않으면 `codeMissing` |
| `get` | `get` :97 | JOB_DEF | 상세. CLOB 칸(설정·변수·고급)은 상세에서만 조회합니다 |
| `history` | `history` :101 | JOB_RUN | 최근 실행 기록. 기본 50, 1-100건(화면은 100 요청) |
| `collectData` | `collectData` :125 | JOB_COLLECT_DATA | COLLECT 작업만. 최근 N일(기본 7, 1-90) 또는 가장 최근 회차 하나. 페이지당 500행. 경계에 걸친 회차는 다음 페이지로 통째로 넘깁니다 |
| `cronPreview` | `cronPreview` :174 | DB 시각 | 식 설명, 다음 5회, 최소 간격(분). 식이 틀리면 `valid=false` 와 문구 |
| `handlers` | `handlers` :189 | JOB_HANDLER | 처리기 등록부. 7일 넘게 기동 등록되지 않으면 `missing` |

- 수집 값 쪽 나누기: `limit + 1` 행을 조회해 다음 페이지가 있는지 확인하고, `nextBeforeSlot` 으로 이어서 조회합니다(`…/job/server/CollectDataPaging.java` `trim` :50).
- 검색어는 대문자로 변환하고 `%`·`_` 를 제거한 뒤 작업 ID·이름에서 부분 일치로 찾습니다(`JobDefStore.java:67-70`).

## 데이터

### TB_MCM_JOB_DEF 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 서버 검사 |
|---|---|---|---|
| `JOB_ID` PK | 작업 ID | 60 | 형식 1-60자 |
| `MODULE_CD` | 모듈 | 10 | 6개 값(CHECK 제약도 같음) |
| `JOB_NM` | 작업명 | 100 | 1-100자 |
| `JOB_KIND` | 유형 | 10 | 4개 값(CHECK) |
| `SERVICE_ID` · `ACTION` | 서비스 ID · Action | 200 · 50 | 유형에 따라 정해짐, BPMN 만 형식 검사 |
| `CRON_EXPR` | 일정 | 100 | `CronSpec` 문법. 길이는 검사하지 않음 |
| `USE_YN` | 사용 | char 1 | Y·N(CHECK) |
| `CONFIG_JSON` · `VARS_JSON` · `OPTS_JSON` | 유형 설정 · 변수 · 재시도 | clob | P-02·P-03 |
| `TIMEOUT_SEC` | 시간 초과(초) | number(6) | 10-86400 |
| `NEXT_RUN_AT` | 다음 실행 | timestamp | 서버 계산 |
| `JOB_DESC` | 설명 | 500 | 500자 |
| `OWNER_TP` | (출처) | 10 | CODE·USER(CHECK). 화면에서 저장하면 항상 USER |
| `MISFIRE_RUN_YN` | 놓친 회차 한 번 실행 | char 1, 기본 N | Y·N(V7) |
| `VER` | - | number(19) | 낙관 잠금 |

- 길이 근거: `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser/V3__job_scheduler.sql` :18(생성) · `V7__job_misfire_run_once.sql`.

### 함께 보는 테이블

- `TB_MCM_JOB_RUN`: 실행 기록. PK(JOB_ID, SCHED_AT, TRIGGER_TP), RUN_ID 유일. 이 화면은 지금 실행 INSERT 와 삭제만 합니다. 결과는 모듈 서버가 저장합니다
- `TB_MCM_JOB_COLLECT_DATA`: 수집 값. PK(JOB_ID, SLOT, ITEM_KEY), SLOT 은 `yyyyMMddHHmm`
- `TB_MCM_JOB_HANDLER`: 코드 처리기 등록부. 모듈 앱이 기동할 때 MERGE 합니다([it.md 모듈 키와 기동 때 등록](it.md#모듈-키와-기동-때-등록))

## 런타임

1. 화면이 `/api/mcm/oasis/jobSchedMng/{action}` 을 호출합니다. 메뉴 권한(버튼 허용 값)으로 접근을 제한합니다.
2. `JobSchedMngService` 빈은 `dmes.job.server.enabled=true` 인 MCM 앱에만 있습니다(`JobServerConfig` :29-31, :98-103). 설정이 꺼진 앱은 이 서비스를 실행할 수 없습니다.
3. 시각은 모두 DB 시각(`SYSTIMESTAMP AT TIME ZONE 'Asia/Seoul'`) 기준입니다.
4. 정의는 캐시하지 않습니다. 매분 판정 시 DB 를 직접 조회합니다.

- 판정·호출·시간 초과·놓친 회차는 [it.md 전체 구조](it.md#전체-구조), [시간 초과](it.md#시간-초과), [놓친 회차](it.md#놓친-회차-한-번-실행misfire_run_yn)를 참고하세요.
- 지금 실행·저장 로그는 MCM 업무 로그의 서비스 `jobSchedMng` 에 기록됩니다([it.md 로그](it.md#로그와-실행-기록에-남는-것)).

## 처음 값과 배포

- 테이블: `V3__job_scheduler.sql`(4개 테이블), `V7__job_misfire_run_once.sql`(MISFIRE_RUN_YN, TRIGGER_TP `C`).
- 시험 작업 예: `V5__weather_collect_seed.sql`, `V6__weather_collect_retry.sql`, `V9__seoul_weather_cron_shift.sql`, `V10__job_query_bizday_sample.sql`, `V11__job_bpmn_sample.sql`.
- 코드 작업(`OWNER_TP=CODE`)은 모듈 앱이 기동할 때 처리기와 함께 생성됩니다. MCM 기본 작업(실행 정리, 기록 보관 삭제 등)은 `JobServerConfig` 의 `SimpleScheduledJob` 빈입니다.
- 허용 값 처음 값은 생성 파일 `ObjPermCatalog.java`(`src/backend/mcm/api/src/main/java/com/dongkuk/dmes/mcm/init/seed/`)에 있습니다. 기동 시더는 칸이 비었을 때만 채웁니다(`fillObjPermIfNull`).
- `search` 는 BPMN 에 없는 버튼 키이며 `scripts/perm/rest-supplement.json` 에 정의되어 있습니다. action 을 추가하면 `node scripts/perm/gen-obj-perm.mjs --write` 로 다시 생성합니다.

## 장애 대응

- 실행 이력의 상태·메시지 뜻은 [사용 방법 메시지](user.md#메시지)를, 지금 실행 거절 문구는 [사용 방법 지금 실행](user.md#지금-실행)을 참고하세요.
- 아래는 그 문서에 없는 저장 거절 문구입니다.

| 문구 | 원인 | 조치 |
|---|---|---|
| `다른 사용자가 먼저 고쳤습니다. 다시 불러온 뒤 저장해 주세요` | VER 불일치. 다른 사람의 저장·사용 변경, 또는 매 회차 판정이 NEXT_RUN_AT 을 갱신하며 VER 을 올림 | 작업을 다시 열고 저장 |
| `코드 작업은 삭제할 수 없습니다 — 사용 안 함으로 바꾸세요` | OWNER_TP=CODE | [미사용으로] 로 실행을 멈춤 |
| `코드 작업은 … 바꿀 수 없습니다` | 코드 작업의 이름·유형·모듈·처리기 변경 | 일정·사용 여부·변수 값만 수정 |
| `수집 간격은 5분 이상이어야 합니다(지금 최소 n분)` | COLLECT 일정 간격이 5분보다 짧음 | 일정 간격을 늘림 |
| `판정 서비스(jobDispatch)는 예약 작업으로 등록할 수 없습니다` | BPMN 유형에 판정 서비스 입력 | 다른 서비스 ID |
| `수집 작업이 아닙니다.` · `beforeSlot 은 yyyyMMddHHmm(숫자 12자)여야 합니다` | `collectData` 를 COLLECT 가 아닌 작업이나 잘못된 페이지 값으로 호출함 | 화면 새로 고침 |

### 작업이 안 돌 때 볼 순서

1. 목록에서 사용이 Y 인지, 다음 실행 시각이 있는지 확인합니다.
2. CODE 작업이면 「코드 없음」(`codeMissing`) 표시를 확인합니다. 이 표시는 그 모듈 앱이 7일 넘게 기동 등록을 하지 않았다는 뜻입니다.
3. 실행 이력에서 최근 상태와 메시지를 확인합니다. SKIP·FAIL 뜻은 [사용 방법 메시지](user.md#메시지)에 있습니다.
4. 이력이 아예 없으면 MCM 앱의 `dmes.job.server.enabled` 와 매분 트리거 로그(sch 로그)를 확인합니다.

## 확인 필요

소스 확인 중 발견한 불일치입니다. 수정하지 않고 기록만 합니다.

- **일정 식 길이**: DB 는 100자입니다(`V3__job_scheduler.sql:25`). 서버 `CronSpec.parse`(`CronSpec.java:43-67`)와 `save`(:235-240)는 길이를 검사하지 않습니다. 100자를 넘는 목록식(예: 분 칸에 값 수십 개)을 입력하면 DB 오류가 발생할 것으로 추정합니다. 실측하지 않았습니다.
- **검색어의 `_`**: 목록 검색은 검색어에서 `%` 와 `_` 를 제거합니다(`JobDefStore.java:69`). `mcm_job` 처럼 `_` 를 포함해 검색하면 `MCMJOB` 으로 검색되어 `_` 가 포함된 ID 가 조회되지 않습니다. LIKE 이스케이프 대신 문자를 제거한 것으로 추정합니다.
- **변수 덮어쓰기**: 서버 `runNow` 는 `varOverridesJson` 을 받습니다(:342, `JobDispatchService.java:240`). 화면은 항상 빈 값으로 호출합니다(`page.tsx:388` → `api.ts:153-156`). 화면에서는 사용하지 않는 기능입니다.
- **판정이 VER 을 올림**: 매 회차 판정이 NEXT_RUN_AT 을 갱신하면서 `VER = VER + 1` 을 실행합니다(`JobDispatchService.java:125-133`). 저장은 VER 이 같아야 성공합니다(:301-303, `JobDefStore.java:109`). 매분 실행되는 작업을 열어 두고 1분 넘게 수정하면, 다른 사람이 수정하지 않아도 「다른 사용자가 먼저 고쳤습니다」가 발생할 것으로 추정합니다. 실측하지 않았습니다.
- **로그 분석자의 수집 값 보기**: 시더가 로그 분석자에게 부여하는 값은 `search,list,get,history,handlers,cronPreview` 입니다(`CoreRbacSeeder.java:424`). 조회 전용인 `collectData` 가 빠져 있어 수집 값 칸에서 403 이 발생할 것으로 추정합니다. 사용 방법에는 로그 분석자가 「조회만」 한다고 적혀 있습니다(`user.md:32`). 서비스 주석에는 SYSADMIN 만 호출한다고 적혀 있습니다(:33).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `…/jobSchedMng/page.tsx` | 조회·저장·사용 변경·지금 실행·삭제, 실행 후 재조회 |
| 화면 | `…/jobSchedMng/JobDetailForm.tsx` · `KindEditors.tsx` · `KindPickerModal.tsx` | 상세 폼, 유형별 편집기, 일정 미리보기 호출 |
| 화면 | `…/jobSchedMng/form-model.ts` · `api.ts` · `types.ts` | 폼 변환·화면 검사, 호출 |
| 화면 | `…/jobSchedMng/HistoryPanel.tsx` · `CollectDataPanel.tsx` · `collect-data.ts` · `run-watch.ts` | 실행 이력, 수집 값 페이지 조회·피벗, 재조회 간격 |
| 서비스 | `src/backend/mcm/api/src/main/resources/services/csa/jobSchedMng.bpmn` | action 분기 10개 |
| 서비스 | `…/job/server/JobSchedMngService.java` | 조회·저장·사용·삭제·지금 실행 |
| 서비스 | `…/job/server/JobDefStore.java` | 관리 화면 SQL, 접수 대기 |
| 서비스 | `…/job/server/JobDispatchService.java` · `JobCaller.java` · `JobServerConfig.java` | 지금 실행 선점, 모듈 호출, 빈 구성 |
| 검사 | `…/job/def/CronSpec.java` · `JobVars.java` · `…/job/builtin/QueryStatementGuard.java` · `…/job/builtin/collect/CollectConfigs.java` | 일정·변수·쿼리 문장·수집 설정 |
| 데이터 | `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser/V3__job_scheduler.sql` · `V7__job_misfire_run_once.sql` | 테이블·제약 |
| 시험 | `src/backend/mcm-core/src/test/java/com/dongkuk/dmes/mcm/job/def/CronSpecTest.java` · `JobVarsTest.java` · `…/job/builtin/QueryStatementGuardTest.java` · `…/job/server/JobDispatchDecideTest.java` | 일정·변수·문장 검사·판정 |
| 시험 | `…/jobSchedMng/form-model.test.ts` · `api.test.ts` · `run-watch.test.ts` · `collect-data.test.ts` | 화면 검사·호출·재조회 |
