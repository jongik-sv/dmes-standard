---
이름: AI 예약 — IT 담당자 안내
설명: AI 예약의 실행 흐름, 권한 판정, 설정, 장애 대응과 소스 위치를 설명합니다
찾는 말: [ONCE, 한 번만 실행, dispatchSample, AI_AGENT_ENABLED, aiAgentJob, AgentWorker, DONE_NOAI, BLOCKED, STOP_YN, make_schedule]
---

# AI 예약 — IT 담당자 안내

등록한 시각에 서버가 맞춤 레포트를 조회하고 보고서를 저장하는 기능입니다. 화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | AI 예약 · `mcm:cmq/aiAgentJob` · 메뉴 공통관리 > 맞춤 레포트 |
| OASIS 서비스 | `/api/mcm/oasis/aiAgentJob/{action}` |
| 동작 | `resultList` `result` `search` `get` `reports` `preview` `save` `setUse` `delete` `runNow` `searchAll` `stopAll` |
| BPMN | `src/backend/mcm/api/src/main/resources/services/cmq/aiAgentJob.bpmn` |
| 서비스 빈 | `aiAgentJobService` → `AiAgentJobService.java`. `AiAgentConfig` 가 `@Bean` 으로 등록합니다 |
| 저장 테이블 | `TB_MCM_JOB_DEF`(일정, `JOB_KIND='AGENT'`), `TB_MCM_AGENT_*` 6개, `TB_MCM_AI_USAGE` |
| 트랜잭션 | 화면 동작은 OASIS 가 서비스마다 엽니다. 작업자는 상태 변경마다 따로 엽니다 |
| 기준 커밋 | `e154d52b5` 다음의 작업 브랜치(줄 번호 기준) |

- 경로 줄임: 서버 `…/ai/agent/` = `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/ai/agent/`, `…/job/server/` = 같은 위치의 `job/server/`.
- 설계: `docs/superpowers/specs/2026-12-23-ai-scheduled-tasks-design.md`

## 업무 목적

- 매일 같은 자료를 조회해 보고서를 만드는 반복 작업을 없앱니다.
- 조회할 자료와 계산식은 개발자가 보고서 양식(`AgentReport`)으로 만듭니다. 사용자는 양식·주기·받는 사람만 선택합니다.

| 상황 | 사용할 화면 |
|---|---|
| 정기 보고서 | AI 예약 |
| 자료를 지금 확인 | 맞춤 레포트 조회 |
| 집계·정리·수집 같은 서버 작업 | 예약 작업 관리. AI 예약은 조회와 중지만 됩니다 |

## 핵심 규칙

- **실행 주체 = 등록자**: `TB_MCM_AGENT_JOB.OWNER_USR_ID`. 요청 값으로 바꿀 수 없고, 관리자가 [지금 실행]을 눌러도 등록자의 권한으로 실행합니다.
- **권한 판정** (`AgentAccess.denyRun` :49): 사용 중인 사용자, `aiAgentJob/save`, `userQuery/run`, `userQuery/run` 의 AI 권한, 맞춤 레포트 사용 중, 레포트 할당. 하나라도 없으면 거절합니다. 등록·재개·실행 때 캐시 없이 DB 에서 조회합니다.
- **결과 열람** (`AgentAccess.canRead` :62): 받은 사용자이면서 지금 `userQuery/run` 권한과 레포트 할당이 있어야 합니다.
- **숫자는 프로그램이 계산**: AI 는 값 목록의 키(`{{run_cnt}}`)만 사용합니다. 숫자나 증감 표현을 직접 쓰면 한 번 다시 요청하고, 또 어기면 문장 없이 `DONE_NOAI` 로 끝냅니다(`ReportWriter.write` :71).
- **비교 값에는 대상까지 포함**: `실행 5건 증가` 처럼 만듭니다. `5건 증가` 만 주면 다른 건수의 증감으로 읽히는 문장이 나옵니다.
- **AI 에 도구 없음**: 실행 중 할 수 있는 일은 양식에 정한 레포트 조회 하나입니다.
- **받는 사람 제한**: 레포트 SQL 이 `:userId`·`:deptCd` 를 사용하면 등록자만 받습니다. 최대 20명입니다.
- **한 번만 실행(`ONCE`)**: crontab 식은 일·월을 고정하고(`55 19 23 12 *`) 연도는 `NEXT_RUN_AT` 에 있습니다. 회차를 접수하거나 건너뛰는 트랜잭션에서 `USE_YN='N'` 으로 바꾸므로 다음 해에 다시 실행되지 않습니다. 서버가 꺼져 놓치면 켜진 뒤 한 번 실행합니다. 끝난 예약은 5개 상한에 포함하지 않습니다.
- **대상일** = 회차 시각의 전날. 접수할 때 정하고 재시도해도 바뀌지 않습니다.

## 처리 흐름

```mermaid
flowchart TD
  T["매분 판정<br/>JobDispatchService"] --> Q["P-01 회차 선점<br/>접수 기록 OK + 대기 행 WAIT"]
  M["화면 지금 실행"] --> Q
  Q --> C["P-02 작업자 선점<br/>10초 간격, WAIT → RUN"]
  C --> A{"P-03 권한 확인"}
  A -- 없음 --> B["BLOCKED<br/>예약 중지"]
  A -- 있음 --> R["P-04 레포트 조회<br/>등록자로 실행"]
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
- **소스**: `JobDispatchService.java` `queueRun` :374 · `queueManual` :278 · `once` :369 · `lastSlot` :392 · `AgentRunStore.java` `enqueue` :83
</details>

<details>
<summary>**P-02** 작업자 선점</summary>

- **입력**: `NEXT_TRY_AT` 이 지난 WAIT, `LEASE_UNTIL` 이 지난 RUN
- **처리**: `VER` 조건으로 한 서버의 한 스레드만 선점합니다. 선점 시간은 10분입니다. 만료된 RUN 을 다시 선점하면 `ABORT_CNT` 가 1 증가합니다
- **예외**: `ABORT_CNT` 가 3이면 `FAIL` 로 끝냅니다
- **소스**: `AgentWorker.java` `drain` :62 · `AgentRunStore.java` `claim` :101
</details>

### 실행 P-03-P-06

<details>
<summary>**P-03** 전체 정지·권한 확인</summary>

- **처리**: `STOP_YN='Y'` 면 `STOPPED`, 권한이 없으면 `BLOCKED` 로 끝내고 예약을 `USE_YN='N'` 으로 바꿉니다
- **소스**: `AgentRunner.java` `execute` :70 · `AgentAccess.java` `denyRun` :49
</details>

<details>
<summary>**P-04** 레포트 조회</summary>

- **처리**: `RunScope.asUser` 로 등록자를 지정하고 대상일과 전일을 조회합니다. 맞춤 레포트의 할당 검사와 분당 20회 제한이 그대로 적용됩니다
- **예외**: 조회 오류는 5분 간격으로 2번 다시 실행한 뒤 `FAIL`. 최대 행 수를 넘으면 바로 `FAIL`. 마감 전이면 10분 간격으로 6번 확인한 뒤 `NO_DATA`
- **소스**: `AgentRunner.java` `query` :123 · `failed` :132 · `…/job/server/RunScope.java`
</details>

<details>
<summary>**P-05** 숫자 계산·문장 작성</summary>

- **처리**: 양식의 `facts` 가 값 목록을 만들고, `ReportWriter` 가 AI 답(JSON)을 검사한 뒤 키를 값으로 바꿉니다
- **출력**: 문장 또는 「문장 없음」. 호출마다 `TB_MCM_AI_USAGE` 에 토큰 수와 시간을 기록합니다. 질문과 답은 저장하지 않습니다
- **소스**: `ReportWriter.java` `write` :71 · `check` :113 · `JobRunDailyReport.java` · `DispatchSampleReport.java`
</details>

<details>
<summary>**P-06** 결과 저장</summary>

- **처리**: 자료·값·문장을 `TB_MCM_AGENT_RESULT` 에, 등록자와 받는 사용자를 `TB_MCM_AGENT_RESULT_USER` 에 추가합니다. `RUN_ID` 가 PK 라 두 번 저장되지 않습니다
- **소스**: `AgentRunStore.java` `complete` :184 · `finish` :171
</details>

### 등록·변경 P-07-P-08

<details>
<summary>**P-07** 저장</summary>

- **입력**: 양식, 이름, 반복(`ONCE` `DAILY` `WEEKDAY` `WEEKLY` `MONTHLY`), 날짜(`ONCE` 만, 지금 이후 1년 안), 시각, 받는 사용자. crontab 식은 받지 않고 서버가 만듭니다
- **예외**: `AI 예약은 한 사람이 …개까지 등록할 수 있습니다`, `다른 곳에서 먼저 변경했습니다. 다시 조회하세요`
- **소스**: `AiAgentJobService.java` `save` :249 · `preview` :231 · `setUse` :327 · `ScheduleSpec.java` `of` :43 · `firstRun` :91 · `fromCron` :113
</details>

<details>
<summary>**P-08** AI 도우미로 등록</summary>

- **처리**: 작업자가 켜진 서버에서만 AI 도우미에 `make_schedule` 도구를 줍니다. 반복을 말하지 않으면 한 번만, 그 시각이 다음에 오는 날로 정합니다. 브라우저가 값을 확인하고 `preview` → 확인 카드 → `save` 순서로 호출합니다. 「자동」 모드에서도 카드를 표시합니다
- **소스**: `src/frontend/m-mcm/lib/ai-panel/make-schedule.ts` · `AiPanelPrompt.java` `SCHEDULE_NOTE`
</details>

## 조회 동작

| 동작 | 메서드 | 하는 일 |
|---|---|---|
| `resultList` | `resultList` :73 | 받은 결과와 읽지 않은 건수. 기본 100건, 최대 300건 |
| `result` | `result` :89 | 결과 한 건을 반환하고 읽음으로 기록 |
| `search` | `search` :126 | 내 예약 |
| `searchAll` | `searchAll` :131 | 모든 등록자의 예약 |
| `get` | `get` :163 | 예약 한 건. 등록자만 |
| `reports` | `reports` :191 | 양식별 예약 가능 여부와 받을 수 있는 사용자 |
| `preview` | `preview` :231 | 저장하지 않고 검사와 다음 실행 시각 계산 |

## 데이터

| 테이블 | 내용 |
|---|---|
| `TB_MCM_AGENT_JOB` | 등록자, 양식, 등록할 때 입력한 문장 |
| `TB_MCM_AGENT_RECV` | 받는 사용자(등록자 제외) |
| `TB_MCM_AGENT_RUN` | 실행과 대기. `STATUS`, `STEP_CD`, 재시도 횟수 |
| `TB_MCM_AGENT_RESULT` | 조회 자료, 값 목록, 문장(JSON) |
| `TB_MCM_AGENT_RESULT_USER` | 받은 사용자와 읽은 시각 |
| `TB_MCM_AGENT_CFG` | `STOP_YN`, `MAX_JOB_PER_USER`(5), `KEEP_DAYS`(90) |
| `TB_MCM_AI_USAGE` | AI 호출의 토큰 수와 시간 |

- 예약 작업 관리의 실행 이력(`TB_MCM_JOB_RUN`)은 접수만 기록합니다. 실제 결과는 `TB_MCM_AGENT_RUN` 에서 확인합니다.

## 런타임

1. 작업자는 MCM 서버마다 스레드 2개입니다(`worker-threads`). 예약 작업 실행 풀과 분리되어 있어 AI 응답이 늦어도 다른 예약 작업이 밀리지 않습니다.
2. 서버를 종료하면 실행 중이던 회차는 최대 10분 뒤 다른 서버나 재기동한 서버가 다시 실행합니다.
3. 로그는 서비스 `aiAgentRun` 으로 기록됩니다. 회차가 끝날 때마다 `[aiAgent] 실행 끝 …` 한 줄을 기록합니다.
4. 완료 알림은 포털이 30초마다 `resultList`(읽지 않은 결과)를 조회해 표시합니다. 브라우저 창이 가려져 있으면 조회하지 않습니다. `resultList` 권한이 없는 사용자는 조회하지 않습니다.
5. 보관 기간이 지난 결과는 예약 작업 `mcm.agentResultPurge`(매일 03:50)가 삭제합니다.

## 처음 값과 배포

| 설정 이름 | 뜻 |
|---|---|
| `AI_AGENT_ENABLED` | 기능 켜기. 기본은 꺼짐 |
| `AI_AGENT_BASE_URL` `AI_AGENT_MODEL` | 사내 모델 서버와 모델 이름 |
| `AI_AGENT_ALLOWED_HOSTS` | 호출을 허용할 호스트. 모델 서버의 호스트가 여기 없으면 AI 를 호출하지 않고 `DONE_NOAI` 로 끝냅니다 |
| `AI_AGENT_THINKING_PARAM` `AI_AGENT_THINKING_STYLE` | 생각 끄기 값을 보내는 방식 |

- Flyway: MCM `V61`(테이블), `V62`(OBJECT 와 메뉴), `V63`(견본 배차 자료 뷰 `VI_MCM_SMPL_DISPATCH` 와 맞춤 레포트 `SAMPLE_DISPATCH_INQ`). 새 DB 는 `ModuleMenuSeeder` 가 같은 행을 추가합니다.
- 역할 권한은 추가하지 않습니다. 처음에는 SYSADMIN 만 사용합니다. `searchAll` 은 관리자용, `stopAll` 은 전체 정지용입니다.
- 새 보고서 양식: `AgentReport` 를 구현하고(`description` 은 등록 창과 확인 카드에 표시됩니다) `AiAgentConfig` 에 빈으로 등록합니다. 조회할 맞춤 레포트도 등록하고 할당합니다.

## 장애 대응

1. 「내 예약」 의 「다음 실행」 과 「사용 여부」 를 확인합니다.
2. 화면에 「서버에서 AI 예약 실행이 꺼져 있습니다」 가 표시되면 `AI_AGENT_ENABLED` 를 확인합니다.
3. `TB_MCM_AGENT_RUN` 에서 `STATUS`·`STEP_CD`·`MSG` 를 확인합니다.
4. 로그 분석에서 서비스 `aiAgentRun` 을 조회합니다.

| 증상 | 원인 | 할 일 |
|---|---|---|
| 대기(WAIT)가 계속됨 | 작업자가 꺼졌거나 스레드가 모두 사용 중 | 기동 로그의 `[aiAgent] 작업자 시작` 확인 |
| 완료(AI 문장 없음) | 모델 서버 응답 없음, 허용 호스트 누락, 문장 규칙 위반 2번 | 로그의 `AI 호출 실패` 또는 `규칙에 맞지 않습니다` 확인 |
| 권한 없음 | 등록자의 권한이나 할당이 빠짐 | 권한을 복구하고 등록자가 [재개] |
| 실행 중 서버가 3번 멈춰 끝남 | 메모리 부족이나 재기동 반복 | 서버 로그 확인 후 [지금 실행] |
| 결과 화면이 열리지 않음 | 받은 사용자의 레포트 권한이 빠짐 | 맞춤 레포트 할당 확인 |

## 확인 필요

- 완료 알림의 30초 조회(`aiAgentJob/resultList`)는 화면 사용 통계에서 제외합니다(`shared/src/portal-shell/usage-activity.ts`). 「받은 결과」의 [조회]도 같은 호출이라 함께 제외되고, 결과를 여는 호출은 집계합니다.
- 평일 반복은 공휴일을 제외하지 않습니다. 회사 휴일 달력을 연결할지 결정이 필요합니다.
- 대화로 등록하면 `REQ_TXT` 에는 마지막에 입력한 문장만 저장됩니다. 되묻는 과정이 있었으면 처음 요청 문장은 남지 않습니다.
- 배차정보 조회 보고서는 화면(`subMatDispatchInq`)에 들어 있는 견본 82건을 뷰로 옮긴 것입니다. 실제 배차 자료는 레거시 조회 `M301001010` 을 연결할지 결정한 뒤 바꿉니다.
- 생산일보 양식은 조회 원본과 마감 기준이 정해진 뒤 추가합니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/cmq/aiAgentJob/` | 탭 3개, 등록 창, 결과 보기. HTML 파일은 `result-html.ts` |
| 위젯 | `src/frontend/m-mcm/widgets/home/aiResults/` | 읽지 않은 결과 |
| 완료 알림 | `src/frontend/m-mcm/lib/ai-agent/AiResultNotifier.tsx` | 새 결과 확인과 알림 표시 |
| 화면 서비스 | `…/ai/agent/service/` | 등록·조회 규칙, 주기 변환 |
| 실행 | `…/ai/agent/run/` | 작업자, 실행 순서, 권한 판정 |
| 보고서 | `…/ai/agent/report/` | 양식, 문장 작성과 검사 |
| 저장소 | `…/ai/agent/store/` | SQL |
| 접수 | `…/job/server/JobDispatchService.java` | 회차 판정과 대기 행 추가 |
| 시험 | `src/backend/mcm-core/src/test/java/com/dongkuk/dmes/mcm/ai/agent/` | 실행·권한·문장 검사 |
