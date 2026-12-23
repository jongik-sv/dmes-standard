# aiAgentJob BPMN설계서 (AI 예약)

- 날짜: 2026-12-23
- 작성 방식: 구현 후 작성(사용자 승인, 스펙 Q4)
- 스펙: `docs/superpowers/specs/2026-12-23-ai-scheduled-tasks-design.md`

## 1. 식별

| 항목 | 값 |
|---|---|
| serviceId | `aiAgentJob` |
| 경로 | `POST /api/mcm/oasis/aiAgentJob/{action}` |
| BPMN 파일 | `src/backend/mcm/api/src/main/resources/services/cmq/aiAgentJob.bpmn` |
| 서비스 빈 | `aiAgentJobService`(`AiAgentConfig` 의 `@Bean`) |
| 요청 DTO | `AiAgentJobRequest`. 화면은 모든 값을 글자로 보낸다 |
| 권한 | 메뉴 OBJECT 권한 `aiAgentJob/{action}` |
| 모양 | `startEvent` → `exclusiveGateway`(동작 이름으로 분기) → 동작마다 `serviceTask` 하나 → `endEvent` |

## 2. 계약

| action | params | result |
|---|---|---|
| `resultList` | `unreadYn?`, `limit?` | `rows[]{runId,title,jobNm,baseDd,status,msg,schedAt,endedAt,ownerNm,readYn}`, `unreadCnt` |
| `result` | `runId` | 위 항목 + `hasReport`, `rowCnt`, `modelNm`, `columns`, `rows`, `facts`, `report` |
| `search` | `keyword?`, `useYn?` | `rows[]`, `enabled`, `stopYn`, `maxJobs` |
| `searchAll` | `keyword?`, `useYn?` | `search` 와 같음 |
| `get` | `jobId` | `job{jobId,jobNm,rptId,rptNm,reqTxt,useYn,nextRunAt,ver,scheduleDesc,repeatTp,days,dayOfMonth,time,receivers}` |
| `reports` | 없음 | `reports[]{rptId,rptNm,rptDesc,denyReason,ownerOnly,users[]}` |
| `preview` | `rptId`, `jobNm?`, `repeatTp`, `days?`, `dayOfMonth?`, `time`, `receiversJson?` | `jobNm`, `rptId`, `rptNm`, `scheduleDesc`, `nextRuns[3]`, `receivers`, `enabled` |
| `save` | `preview` 의 값 + `jobId?`, `ver?`, `reqTxt?` | `job` |
| `setUse` | `jobId`, `useYn` | `jobId`, `useYn` |
| `delete` | `jobId` | `deleted` |
| `runNow` | `jobId` | `accepted`, `message`, `runId` |
| `stopAll` | `stopYn` | `stopYn` |

- `jobId` 가 없으면 신규, 있으면 변경이다. 변경은 `ver` 가 DB 와 같아야 한다.
- `resultList` 의 `limit` 은 기본 100, 최대 300 이다.

## 3. 권한과 소유 확인

| 동작 | 확인 |
|---|---|
| `get`, `save`(변경), `delete` | 등록자만 |
| `setUse` | 중지는 등록자와 관리자(`searchAll`). 재개는 등록자만, 권한을 다시 판정한다 |
| `runNow` | 등록자와 관리자. 실행은 등록자의 권한으로 한다 |
| `result` | 받은 사용자이면서 지금 레포트 조회 권한이 있어야 한다 |

## 4. 트랜잭션

- 화면 동작은 전역 설정(`oasis.transactional=true`)의 트랜잭션 안에서 실행된다. 서비스에 `@Transactional` 을 붙이지 않는다.
- 회차 접수는 `TB_MCM_JOB_RUN` 과 `TB_MCM_AGENT_RUN` 을 한 트랜잭션에 추가한다.
- 작업자는 상태를 바꿀 때마다 따로 커밋하고, 결과 저장은 한 트랜잭션이다. AI 를 호출하는 동안 트랜잭션을 열어 두지 않는다.

## 5. BPMN 밖의 실행

예약 실행은 OASIS 서비스가 아니라 서버 작업자(`AgentWorker`)가 한다. 예약 작업 실행 풀이 작아 AI 응답을 기다리면 다른 예약 작업이 밀리기 때문이다(스펙 §4.2).

```mermaid
sequenceDiagram
  participant D as JobDispatchService
  participant Q as TB_MCM_AGENT_RUN
  participant W as AgentWorker
  participant U as 맞춤 레포트
  participant A as 사내 모델
  D->>Q: 접수(WAIT)
  W->>Q: 선점(RUN, 10분)
  W->>W: 등록자 권한 확인
  W->>U: 등록자로 조회
  W->>A: 계산 값 전달, 문장 요청
  W->>Q: 결과 저장(DONE)
```

## 6. 오류 문구

| 원인 | 문구 |
|---|---|
| 권한 없음 | `AI 예약 권한이 없습니다` 등 6가지(`AgentAccess.denyRun`) |
| 예약 수 초과 | `AI 예약은 한 사람이 5개까지 등록할 수 있습니다` |
| 받는 사람 | `맞춤 레포트가 할당되지 않은 사용자는 결과를 받을 수 없습니다: …`, `받는 사용자는 20명까지 지정할 수 있습니다` |
| 변경 충돌 | `다른 곳에서 먼저 변경했습니다. 다시 조회하세요` |
| 실행 중 | `이미 실행 중인 예약입니다`, `대기 또는 실행 중인 예약은 삭제할 수 없습니다. 끝난 뒤 다시 시도하세요` |
| 결과 열람 | `결과를 찾을 수 없습니다`(받지 않은 결과도 같은 문구), `이 결과의 맞춤 레포트를 조회할 권한이 없습니다` |
