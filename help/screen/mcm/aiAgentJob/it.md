---
이름: AI 예약 — IT 담당자 안내
설명: AI 예약의 실행 흐름, 권한 판정, 설정, 장애 대응과 소스 위치를 설명합니다
찾는 말: [AI_DOC, DocAuthor, DocPlan, DocSources, DocPivot, DocPeriod, PLAN_JSON, 보고서 구성, 프롬프트, ONCE, 한 번만 실행, dispatchSample, AI_AGENT_ENABLED, aiAgentJob, AgentWorker, DONE_NOAI, BLOCKED, STOP_YN, make_schedule, 담당자 변경, changeOwner, 양식 고정, keepYn, CRON, 반복 예약으로 등록]
---

# AI 예약 — IT 담당자 안내

등록한 시각에 서버가 자료를 조회하고 보고서를 저장하는 기능입니다. 보고서는 등록할 때 AI가 구성합니다. 화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | AI 예약 · `mcm:cmq/aiAgentJob` · 메뉴 공통관리 > 맞춤 레포트 |
| OASIS 서비스 | `/api/mcm/oasis/aiAgentJob/{action}` |
| 동작 | `resultList` `result` `search` `get` `reports` `draft` `preview` `save` `setUse` `delete` `runNow` `ownerSearch` `changeOwner` `searchAll` `stopAll` |
| BPMN | `src/backend/mcm/api/src/main/resources/services/cmq/aiAgentJob.bpmn` |
| 서비스 빈 | `aiAgentJobService` → `AiAgentJobService.java`. `AiAgentConfig` 가 `@Bean` 으로 등록합니다 |
| 저장 테이블 | `TB_MCM_JOB_DEF`(일정, `JOB_KIND='AGENT'`), `TB_MCM_AGENT_*` 6개, `TB_MCM_AI_USAGE` |
| 트랜잭션 | 화면 동작은 OASIS 가 서비스마다 엽니다. 작업자는 상태 변경마다 따로 엽니다 |
| 기준 커밋 | `e154d52b5` 다음의 작업 브랜치(줄 번호 기준) |

- 경로 줄임: 서버 `…/ai/agent/` = `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/ai/agent/`, `…/job/server/` = 같은 위치의 `job/server/`.
- 설계: `docs/superpowers/specs/2026-12-23-ai-scheduled-tasks-design.md`

## 업무 목적

- 자료를 조회하고 가공해 엑셀·PPT 보고서를 만드는 작업을 AI에 맡깁니다.
- 기본은 「AI가 구성하는 보고서」(`RPT_ID='AI_DOC'`)입니다. 화면마다 개발하지 않습니다.
- 숫자의 정의가 정해진 보고서는 개발자가 `AgentReport` 양식으로 추가합니다.

| 상황 | 사용할 화면 |
|---|---|
| 정기 보고서 | AI 예약 |
| 자료를 지금 확인 | 맞춤 레포트 조회 |
| 시스템이 사용하는 집계·정리·수집 작업 | 예약 작업 관리. AI 예약은 그 목록에 나오지 않습니다 |

## 핵심 규칙

- **실행 주체 = 담당자**: `TB_MCM_AGENT_JOB.OWNER_USR_ID`. `changeOwner` 로만 바꿀 수 있고, 관리자가 [지금 실행]을 눌러도 담당자의 권한으로 실행합니다.
- **AI는 조회문을 만들지 않습니다**: 숫자는 등록된 맞춤 레포트의 결과를 서버가 집계한 값입니다. AI는 등록할 때 레포트 선택, 조회 조건, 묶는 기준, 쪽 구성, 문장만 정합니다. 업무 기준은 레포트의 SQL이 결정합니다.
- **실행은 저장된 구성으로 합니다**: 실행할 때 AI가 구성을 바꾸지 않습니다. 같은 자료면 결과가 같습니다.
- **보고서의 권한** (`AgentAccess.denyRun` :56): 사용 중인 사용자, `aiAgentJob/save`, `userQuery/run`, `userQuery/run` 의 AI 권한, 사용하는 모든 맞춤 레포트의 사용 여부와 할당. 하나라도 없으면 거절합니다. 구성·등록·재개·담당자 변경·실행 때 캐시 없이 DB 에서 조회합니다.
- **브라우저가 보낸 구성도 다시 확인합니다** (`DocDesk.verified` :80): 조회문이 들어 있거나 할당되지 않은 레포트가 있으면 저장하지 않습니다.
- **실행할 때 AI 가 양식을 다시 만들지 않습니다**: 반복 예약도 저장된 구성만 사용합니다. 「양식 고정」 은 사용자가 [다시 구성]할 때의 방식만 정합니다.
- **없는 자료를 다른 자료로 대신하지 않습니다** (`DocFit.subjects` :33): AI가 요청에서 보고서의 대상을 찾고, 서버가 그 말이 요청과 레포트의 이름·설명·조건·열에 있는지 다시 확인합니다. 대상이 하나라도 없으면 구성하지 않고 등록과 할당을 요청하도록 안내합니다. 그래서 레포트의 이름과 설명에는 사용자가 쓰는 업무 용어를 적습니다.
- **요청한 조건 값을 빠뜨리지 않습니다** (`DocFit.unfiltered` :82): 요청에 레포트 조건의 선택 값(「폐기소모」)이 있는데 그 값으로 거르는 조회가 없으면 다시 구성합니다.
- **일부만 조회된 자료로는 만들지 않습니다**: 레포트의 최대 행 수를 넘으면 합계가 틀리므로 거절합니다.
- **단위가 다른 수량은 더하지 않습니다** (`DocPivot`): 단위 열의 값이 섞이면 합계를 비우고 차트에서 제외합니다.
- **결과 열람** (`AgentAccess.canRead` :80): 받은 사용자이면서 지금 `userQuery/run` 권한과 사용한 모든 레포트의 할당이 있어야 합니다. 조회문으로 만든 이전 결과는 사용한 자료를 확인할 수 없어 `searchAll` 권한이 있는 담당자만 엽니다.
- **견본 양식의 문장**: AI 는 값 목록의 키(`{{run_cnt}}`)만 사용합니다. 숫자나 증감 표현을 직접 쓰면 한 번 다시 요청하고, 또 어기면 문장 없이 `DONE_NOAI` 로 끝냅니다(`ReportWriter.write` :71).
- **비교 값에는 대상까지 포함**: `실행 5건 증가` 처럼 만듭니다. `5건 증가` 만 주면 다른 건수의 증감으로 읽히는 문장이 나옵니다.
- **AI 에 도구 없음**: 실행 중 할 수 있는 일은 저장된 구성이나 양식의 레포트 조회뿐입니다.
- **받는 사람 제한**: 레포트 SQL 이 `:userId`·`:deptCd` 를 사용하면 담당자만 받습니다. 최대 20명입니다.
- **한 번만 실행(`ONCE`)**: crontab 식은 일·월을 고정하고(`55 19 23 12 *`) 연도는 `NEXT_RUN_AT` 에 있습니다. `CRON` 은 사용자가 정한 5칸 식이고 간격은 60분 이상입니다. 「한 번」 회차를 접수하거나 건너뛰는 트랜잭션에서 `USE_YN='N'` 으로 바꾸므로 다음 해에 다시 실행되지 않습니다. 서버가 꺼져 놓치면 켜진 뒤 한 번 실행합니다. 끝난 예약은 5개 상한에 포함하지 않습니다.
- **대상일** = 회차 시각의 전날. 접수할 때 정하고 재시도해도 바뀌지 않습니다.

## 처리 흐름

```mermaid
flowchart TD
  T["매분 판정<br/>JobDispatchService"] --> Q["P-01 회차 선점<br/>접수 기록 OK + 대기 행 WAIT"]
  M["화면 지금 실행"] --> Q
  Q --> C["P-02 작업자 선점<br/>10초 간격, WAIT → RUN"]
  C --> A{"P-03 권한 확인"}
  A -- 없음 --> B["BLOCKED<br/>예약 중지"]
  A -- 견본 양식 --> R["P-04 레포트 조회<br/>담당자로 실행"]
  A -- AI 구성 --> D["P-09 맞춤 레포트 조회와 집계<br/>값 채우기, 문서 저장"]
  R -- 마감 전 --> H["10분 뒤 재확인<br/>최대 6번"]
  R --> F["P-05 숫자 계산, 문장 작성"]
  F --> S["P-06 결과 저장<br/>DONE 또는 DONE_NOAI"]
```

## 로직 상세

### 접수와 선점 P-01-P-02

<details open>
<summary>**P-01** 회차 접수</summary>

- **입력**: 실행 시각이 된 `TB_MCM_JOB_DEF`(`JOB_KIND='AGENT'`, `USE_YN='Y'`)
- **처리**: 선점 트랜잭션에서 `TB_MCM_JOB_RUN`(상태 OK, 「AI 예약 접수…」)과 `TB_MCM_AGENT_RUN`(WAIT)을 같은 `RUN_ID` 로 추가합니다. 놓친 회차는 마지막 회차 하나로 합칩니다
- **출력**: 대기 행
- **예외**: 예약 상세가 없으면 정의 오류로 기록합니다. 기능이 꺼져 있으면 선점하지 않습니다
- **소스**: `JobDispatchService.java` `queueRun` :374 · `queueManual` :278 · `once` :369 · `lastSlot` :392 · `AgentRunStore.java` `enqueue` :93
</details>

<details>
<summary>**P-02** 작업자 선점</summary>

- **입력**: `NEXT_TRY_AT` 이 지난 WAIT, `LEASE_UNTIL` 이 지난 RUN
- **처리**: `VER` 조건으로 한 서버의 한 스레드만 선점합니다. 선점 시간은 10분입니다. 만료된 RUN 을 다시 선점하면 `ABORT_CNT` 가 1 증가합니다
- **예외**: `ABORT_CNT` 가 3이면 `FAIL` 로 끝냅니다
- **소스**: `AgentWorker.java` `drain` :62 · `AgentRunStore.java` `claim` :111
</details>

### 실행 P-03-P-06

<details>
<summary>**P-03** 전체 정지·권한 확인</summary>

- **처리**: `STOP_YN='Y'` 면 `STOPPED`, 권한이 없으면 `BLOCKED` 로 끝내고 예약을 `USE_YN='N'` 으로 바꿉니다
- **소스**: `AgentRunner.java` `execute` :79 · `AgentAccess.java` `denyRun` :51
</details>

<details>
<summary>**P-04** 레포트 조회</summary>

- **처리**: `RunScope.asUser` 로 담당자를 지정하고 대상일과 전일을 조회합니다. 맞춤 레포트의 할당 검사와 분당 20회 제한이 그대로 적용됩니다
- **예외**: 조회 오류는 5분 간격으로 2번 다시 실행한 뒤 `FAIL`. 최대 행 수를 넘으면 바로 `FAIL`. 마감 전이면 10분 간격으로 6번 확인한 뒤 `NO_DATA`
- **소스**: `AgentRunner.java` `query` :171 · `failed` :180 · `…/job/server/RunScope.java`
</details>

<details>
<summary>**P-05** 숫자 계산·문장 작성</summary>

- **처리**: 양식의 `facts` 가 값 목록을 만들고, `ReportWriter` 가 AI 답(JSON)을 검사한 뒤 키를 값으로 바꿉니다
- **출력**: 문장 또는 「문장 없음」. 호출마다 `TB_MCM_AI_USAGE` 에 토큰 수와 시간을 기록합니다. 질문과 답은 저장하지 않습니다
- **소스**: `ReportWriter.java` `write` :71 · `check` :113 · `JobRunDailyReport.java` · `DispatchSampleReport.java`
</details>

<details>
<summary>**P-06** 결과 저장</summary>

- **처리**: 자료·값·문장과 그때 사용한 요청·프롬프트·구성을 `TB_MCM_AGENT_RESULT` 에, 담당자와 받는 사용자를 `TB_MCM_AGENT_RESULT_USER` 에 추가합니다. `RUN_ID` 가 PK 라 두 번 저장되지 않습니다
- **소스**: `AgentRunStore.java` `complete` :213 · `finish` :200
</details>

### 등록·변경 P-07-P-08

<details>
<summary>**P-07** 저장</summary>

- **입력**: 양식, 이름, 반복(`ONCE` `CRON` `DAILY` `WEEKDAY` `WEEKLY` `MONTHLY`), 날짜(`ONCE` 만, 지금 이후 1년 안), 시각, crontab 식(`CRON` 만), 받는 사용자. 화면은 `ONCE` 와 `CRON` 만 보내고, 나머지는 AI 도우미가 사용합니다
- **예외**: `AI 예약은 한 사람이 …개까지 등록할 수 있습니다`, `다른 곳에서 먼저 변경했습니다. 다시 조회하세요`
- **소스**: `AiAgentJobService.java` `save` :341 · `preview` :322 · `setUse` :433 · `ScheduleSpec.java` `of` :43 · `firstRun` :106 · `fromCron` :129
</details>

<details>
<summary>**P-08** AI 도우미로 등록</summary>

- **처리**: 작업자가 켜진 서버에서만 AI 도우미에 `make_schedule` 도구를 줍니다. 반복을 말하지 않으면 한 번만, 그 시각이 다음에 오는 날로 정합니다. 브라우저가 값을 확인하고 `preview` → 확인 카드 → `save` 순서로 호출합니다. 「자동」 모드에서도 카드를 표시합니다
- **소스**: `src/frontend/m-mcm/lib/ai-panel/make-schedule.ts` · `AiPanelPrompt.java` `SCHEDULE_NOTE`
</details>

<details>
<summary>**P-11** 담당자 변경</summary>

- **입력**: 예약 ID, 새 담당자(`ownerUsrId`), 읽은 `VER`
- **처리**: 담당자나 관리자(`searchAll` 권한)만 바꿉니다. 새 담당자의 실행 권한과 예약 개수를 확인하고 `OWNER_USR_ID` 를 바꿉니다. 새 담당자는 받는 사용자 목록에서 뺍니다. 받은 결과(`TB_MCM_AGENT_RESULT_USER`)는 바꾸지 않습니다
- **예외**: 대기·실행 중이거나, 새 담당자의 권한이 없거나, 개수를 넘거나, `VER` 가 다르면 거절합니다
- **소스**: `AiAgentJobService.java` `changeOwner` :482 · `ownerSearch` :461 · `AiAgentJobStore.java` `changeOwner` :164
</details>

<details>
<summary>**P-12** 결과에서 반복 예약으로 등록</summary>

- **입력**: 결과의 `REQ_TXT`·`PROMPT_TXT`·`ADD_PROMPT_TXT`·`PLAN_JSON`
- **처리**: `result` 가 그 구성을 `origin` 으로 돌려주고, 화면이 새 예약 창에 넣습니다. 저장은 P-07 과 같고 AI 를 호출하지 않습니다. 구성이 남아 있지 않은 이전 결과는 예약의 지금 구성을 사용하고 화면에 알립니다
- **소스**: `src/frontend/m-mcm/page-components/cmq/aiAgentJob/ResultPane.tsx` · `model.ts` 의 `repeatForm`
</details>

### AI 보고서 실행 P-09

<details open>
<summary>**P-09** 저장된 구성으로 실행</summary>

- **입력**: `TB_MCM_AGENT_JOB.PLAN_JSON`(맞춤 레포트 ID·조회 조건·집계 방법·쪽·차트)
- **처리**: 담당자로 맞춤 레포트를 조회하고(`UserQueryService.run`) 서버 메모리에서 집계한 뒤 문장의 자리(`{{조회.열}}`)에 값을 채웁니다. 이번 값에 맞지 않는 문장(최댓값이 아닌 순위, 0건 권고)은 뺍니다. 자료가 0행인 차트도 뺍니다
- **출력**: 문서 JSON(`TB_MCM_AGENT_RESULT.REPORT_JSON`). 엑셀·PPT 파일은 브라우저가 만듭니다
- **기준 설명**: 레포트 이름, 실제 조회 조건, 행 수, 합계를 서버가 기록합니다(`DocSources.lines` :108). AI가 적은 날짜는 제외합니다
- **예외**: 할당이 빠졌으면 `BLOCKED`, 최대 행 수를 넘으면 `FAIL`. 조회문으로 만든 이전 구성은 조회하지 않고 `FAIL` 로 끝내고 다시 구성하도록 안내합니다. 사내 모델이 응답하지 않으면 「이번 결과 해석」 쪽만 빠지고 `DONE` 입니다
- **소스**: `AgentRunner.java` `compose` :133 · `…/ai/agent/doc/DocQueries.java` `run` · `DocPivot.java` `table` :83 · `DocReports.java` `make` :28 · `DocBuilder.java` `build` :21
</details>

### AI 보고서 구성 P-10

<details open>
<summary>**P-10** 구성(`draft`)</summary>

- **입력**: 요청, 기본 프롬프트, 추가 프롬프트, 지금 화면의 pageId, 실행 주기, 양식 고정(`keepYn=Y` 와 지금 구성)
- **처리**: ⓪ 요청한 대상마다 맞는 레포트가 있는지 확인하고, 맞는 레포트만 다음 단계에 줍니다 ① 레포트의 이름·설명과 도움말 절 제목을 주고 AI가 선택합니다(최대 4개) ② 선택한 레포트의 조회 조건·열과 도움말로 구성 JSON을 만듭니다 ③ 서버가 실제로 조회하고 기간·단위·0값·순위·구성비와, 기준이 다른 두 집계를 섞은 문장을 점검합니다 ④ 문제가 있으면 점검 결과만 돌려보내 고칩니다. 최대 8번입니다
- **기간**: 한 번이면 요청한 기간을 고정하고, 반복이면 `prevMonthStart` 같은 상대 날짜로 실행하는 날 기준으로 조회합니다. 요청에 있는 달과 조회 기간이 다르면 구성을 거절합니다(`DocPeriod.problems` :93). 반복 예약에서 이번 달과 지난달로 고정한 날짜와 글의 「11월」 은 서버가 바꿉니다(`DocPlan.relative` :233). 고정한 날짜가 남으면 `fixedDates` 로 돌려줍니다
- **양식 고정**: AI 는 바꿀 조회 조건과 문구만 답하고, 서버가 지금 구성에 적용합니다. 조회·쪽·차트·표·열은 바꿀 수 없습니다. AI가 답하지 않은 조회 조건은 그대로 유지합니다
- **AI에 보내는 것**: 맞춤 레포트의 이름·설명·조회 조건·열 이름, 열마다 서로 다른 값의 수, 행 수, 도움말, 점검 문구. 조회 결과의 값과 레포트의 SQL은 보내지 않습니다
- **예외**: `「…」 자료가 없습니다…`, `무엇에 대한 보고서인지 알 수 없습니다…`, `보고서를 구성하지 못했습니다…`, 하루 호출 200번 초과
- **소스**: `…/ai/agent/doc/DocDesk.java` `draft` :52 · `DocAuthor.java` `draft` :99 · `DocFit.java` `subjects` :33 · `DocLint.java` `problems` :26
</details>

<details>
<summary>집계 규칙</summary>

- **세는 방법**: 행 수, 서로 다른 값의 수, 합계, 평균, 최소, 최대. 두 값의 비율·차이·구성비·누적 비율. 자료의 열끼리 곱하거나 나누지 않습니다. 금액이 필요하면 레포트의 SQL에 금액 열을 추가합니다
- **제한**: 한 구성에서 레포트 조회는 12번까지, 표 하나는 200행까지입니다. 레포트의 분당 20회 제한도 적용됩니다
- **소스**: `DocPivot.java` `table` :83 · `DocSources.java` `fetch` :89 · `DocPlan.java`
</details>

## 조회 동작

| 동작 | 메서드 | 하는 일 |
|---|---|---|
| `resultList` | `resultList` :81 | 받은 결과와 읽지 않은 건수. 기본 100건, 최대 300건 |
| `result` | `result` :98 | 결과 한 건을 반환하고 읽음으로 기록 |
| `search` | `search` :175 | 내 예약 |
| `searchAll` | `searchAll` :180 | 모든 담당자의 예약 |
| `get` | `get` :212 | 예약 한 건. 담당자만 |
| `reports` | `reports` :247 | 양식별 예약 가능 여부와 받을 수 있는 사용자 |
| `draft` | `draft` :289 | AI가 보고서를 구성. 저장하지 않음. 1분쯤 걸림 |
| `ownerSearch` | `ownerSearch` :461 | 새 담당자 후보. 실행할 수 있는 사용자만, 최대 50명 |
| `preview` | `preview` :322 | 저장하지 않고 검사와 다음 실행 시각 계산 |

## 데이터

| 테이블 | 내용 |
|---|---|
| `TB_MCM_AGENT_JOB` | 담당자, 양식, 요청 문장(`REQ_TXT`), 프롬프트(`PROMPT_TXT`·`ADD_PROMPT_TXT`), 구성(`PLAN_JSON`) |
| `TB_MCM_AGENT_RECV` | 받는 사용자(담당자 제외) |
| `TB_MCM_AGENT_RUN` | 실행과 대기. `STATUS`, `STEP_CD`, 재시도 횟수 |
| `TB_MCM_AGENT_RESULT` | 견본: 조회 자료, 값 목록, 문장. AI 구성: 문서 JSON, 그때의 요청·프롬프트·구성 |
| `TB_MCM_AGENT_RESULT_USER` | 받은 사용자와 읽은 시각 |
| `TB_MCM_AGENT_CFG` | `STOP_YN`, `MAX_JOB_PER_USER`(5), `KEEP_DAYS`(90) |
| `TB_MCM_AI_USAGE` | AI 호출의 토큰 수와 시간 |

- 예약 작업 관리의 실행 이력(`TB_MCM_JOB_RUN`)은 접수만 기록합니다. 실제 결과는 `TB_MCM_AGENT_RUN` 에서 확인합니다.

## 런타임

1. 작업자는 MCM 서버마다 스레드 2개입니다(`worker-threads`). 예약 작업 실행 풀과 분리되어 있어 AI 응답이 늦어도 다른 예약 작업이 밀리지 않습니다.
2. 서버를 종료하면 실행 중이던 회차는 최대 10분 뒤 다른 서버나 재기동한 서버가 다시 실행합니다.
3. 로그는 서비스 `aiAgentRun` 으로 기록됩니다. 회차가 끝날 때마다 `[aiAgent] 실행 끝 …` 한 줄을 기록합니다.
4. 완료 알림은 포털이 30초마다 `resultList`(`recentYn=Y`: 읽지 않은 결과와 읽은 지 1시간 이내인 결과)를 조회해 머리의 종 아이콘 목록에 표시합니다. 새 결과는 브라우저 탭마다 한 번 토스트로 안내합니다. 브라우저 창이 가려져 있으면 조회하지 않습니다. `resultList` 권한이 없는 사용자는 조회하지 않습니다.
5. 보관 기간이 지난 결과는 예약 작업 `mcm.agentResultPurge`(매일 03:50)가 삭제합니다.

## 처음 값과 배포

| 설정 이름 | 뜻 |
|---|---|
| `AI_AGENT_ENABLED` | 기능 켜기. 기본은 꺼짐 |
| `AI_AGENT_BASE_URL` `AI_AGENT_MODEL` | 사내 모델 서버와 모델 이름 |
| `AI_AGENT_ALLOWED_HOSTS` | 호출을 허용할 호스트. 모델 서버의 호스트가 여기 없으면 AI 를 호출하지 않고 `DONE_NOAI` 로 끝냅니다 |
| `AI_AGENT_THINKING_PARAM` `AI_AGENT_THINKING_STYLE` | 생각 끄기 값을 보내는 방식 |
| `AI_AGENT_AUTHOR_THINKING_STYLE` | 구성할 때의 생각 끄기 방식. 비우면 AI 도우미 설정을 따릅니다 |

- 구성은 AI 도우미의 모델(`AI_PANEL_*`)을 사용하고, 실행은 사내 모델(`AI_AGENT_*`)을 사용합니다. 조회한 값이 AI 도우미의 모델로 전송되지 않게 나눈 것입니다.

- Flyway: MCM `V61`(테이블), `V62`(OBJECT 와 메뉴), `V63`(견본 배차 자료 뷰 `VI_MCM_SMPL_DISPATCH` 와 맞춤 레포트 `SAMPLE_DISPATCH_INQ`), `V64`(프롬프트·구성 컬럼과 동작 `draft`), `V65`(결과의 구성 컬럼과 동작 `ownerSearch`·`changeOwner`). 새 DB 는 `ModuleMenuSeeder` 가 같은 행을 추가합니다.
- 역할 권한은 추가하지 않습니다. 처음에는 SYSADMIN 만 사용합니다. `searchAll` 은 관리자용, `stopAll` 은 전체 정지용입니다.
- 자료 추가: 맞춤 레포트 관리에서 등록하고 사용자에게 할당합니다. 이름과 설명을 보고 AI가 선택하므로 설명에 한 행의 뜻, 금액 계산식, 구분 값을 작성합니다. 합계를 비교할 열은 합계 표시를 켭니다.
- 정해진 양식 추가: `AgentReport` 를 구현하고(`description` 은 등록 창과 확인 카드에 표시됩니다) `AiAgentConfig` 에 빈으로 등록합니다. 조회할 맞춤 레포트도 등록하고 할당합니다.

## 장애 대응

1. 「내 예약」 의 「다음 실행」 과 「사용 여부」 를 확인합니다.
2. 화면에 「서버에서 AI 예약 실행이 꺼져 있습니다」 가 표시되면 `AI_AGENT_ENABLED` 를 확인합니다.
3. `TB_MCM_AGENT_RUN` 에서 `STATUS`·`STEP_CD`·`MSG` 를 확인합니다.
4. 로그 분석에서 서비스 `aiAgentRun` 을 조회합니다.

| 증상 | 원인 | 할 일 |
|---|---|---|
| 대기(WAIT)가 계속됨 | 작업자가 꺼졌거나 스레드가 모두 사용 중 | 기동 로그의 `[aiAgent] 작업자 시작` 확인 |
| 완료(AI 문장 없음) | 모델 서버 응답 없음, 허용 호스트 누락, 문장 규칙 위반 2번 | 로그의 `AI 호출 실패` 또는 `규칙에 맞지 않습니다` 확인 |
| 권한 없음 | 담당자의 권한이나 할당이 빠짐 | 권한을 복구하고 담당자가 [재개] |
| 실행 중 서버가 3번 멈춰 끝남 | 메모리 부족이나 재기동 반복 | 서버 로그 확인 후 [지금 실행] |
| 결과 화면이 열리지 않음 | 받은 사용자의 레포트 권한이 빠짐 | 맞춤 레포트 할당 확인 |

## 확인 필요

- 완료 알림의 30초 조회(`aiAgentJob/resultList`)는 화면 사용 통계에서 제외합니다(`shared/src/portal-shell/usage-activity.ts`). 「받은 결과」의 [조회]도 같은 호출이라 함께 제외되고, 결과를 여는 호출은 집계합니다.
- 평일 반복은 공휴일을 제외하지 않습니다. 회사 휴일 달력을 연결할지 결정이 필요합니다.
- 담당자를 변경해도 새 담당자에게 알림을 보내지 않습니다. 알림이 필요한지 결정이 필요합니다.
- 구성은 등록할 때의 맞춤 레포트를 기준으로 합니다. 레포트의 열이나 조회 조건이 바뀌면 실행이 `FAIL` 이 되고 [변경]에서 다시 구성해야 합니다.
- AI가 요청을 잘못 해석한 구성은 점검으로 모두 찾을 수 없습니다. 확인 카드의 쪽 목록과 첫 결과를 사람이 확인해야 합니다.
- 배차정보 조회 보고서는 화면(`subMatDispatchInq`)에 들어 있는 견본 82건을 뷰로 옮긴 것입니다. 실제 배차 자료는 레거시 조회 `M301001010` 을 연결할지 결정한 뒤 바꿉니다.
- 생산일보는 자료가 이 DB 에 없어 구성할 수 없습니다. 조회 원본과 마감 기준이 정해진 뒤 맞춤 레포트로 추가합니다.
- 업무 화면의 조회 서비스를 자료로 사용하는 기능은 아직 없습니다. 맞춤 레포트로 등록된 자료만 사용합니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/cmq/aiAgentJob/` | 탭 3개, 등록 창, 결과 보기. HTML 파일은 `result-html.ts` |
| 위젯 | `src/frontend/m-mcm/widgets/home/aiResults/` | 읽지 않은 결과와 읽은 지 1시간 이내인 결과 |
| 완료 알림 | `src/frontend/m-mcm/lib/ai-agent/use-ai-result-inbox.ts` | 새 결과를 확인해 포털 종 아이콘에 전달 |
| 종 아이콘 | `src/frontend/shared/src/portal-shell/NotificationBell.tsx` | 지난 알림과 AI 예약 결과 목록, 안 읽은 건수, 토스트(공통 부품) |
| 보고서 구성 | `…/ai/agent/doc/` | 구성, 점검, 맞춤 레포트 조회와 집계, 값 채우기 |
| 보고서 표시·파일 | `src/frontend/shared/src/components/report-doc/` | 화면 표시와 엑셀·PPT 생성(공통 부품) |
| 화면 서비스 | `…/ai/agent/service/` | 등록·조회 규칙, 주기 변환 |
| 실행 | `…/ai/agent/run/` | 작업자, 실행 순서, 권한 판정 |
| 보고서 | `…/ai/agent/report/` | 양식, 문장 작성과 검사 |
| 저장소 | `…/ai/agent/store/` | SQL |
| 접수 | `…/job/server/JobDispatchService.java` | 회차 판정과 대기 행 추가 |
| 시험 | `src/backend/mcm-core/src/test/java/com/dongkuk/dmes/mcm/ai/agent/` | 실행·권한·문장 검사 |
