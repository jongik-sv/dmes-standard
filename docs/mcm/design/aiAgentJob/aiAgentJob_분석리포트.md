# aiAgentJob 분석리포트 (AI 예약)

- 날짜: 2026-12-23
- 작성 방식: 구현 후 작성(사용자 승인, 스펙 Q4)
- 스펙: `docs/superpowers/specs/2026-12-23-ai-scheduled-tasks-design.md`
- 구현: `src/frontend/m-mcm/page-components/cmq/aiAgentJob/`, `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/ai/agent/`

## 1. As-Is

- 레거시 화면이 없는 신규 공통 화면이다. `docs/external/` 대조 대상이 없다.
- 지금은 담당자가 매일 자료를 조회해 엑셀로 내려받고 보고서를 직접 작성한다.
- 첫 업무 대상인 생산일보는 조회 원본이 정해지지 않아(스펙 P1) 1차는 견본 양식으로 구현했다.

## 2. 입력 자료 인벤토리

| 구분 | 자료 | 용도 |
|---|---|---|
| 설계 정본 | 스펙 §2-§10 | 결정, 실행 흐름, 권한, 데이터, 시험 |
| 재사용(BE) | `JobDispatchService`, `CronSpec` | 회차 판정과 다음 실행 계산 |
| 재사용(BE) | `UserQueryService.run`, `getDef` | 레포트 조회. 할당 검사와 분당 제한 포함 |
| 재사용(BE) | `PermGraphLoader`, `PermResolver` | 등록자의 현재 권한 판정 |
| 재사용(BE) | `OpenAiCompatibleLlmClient` | 사내 모델 호출. 토큰 사용량 읽기를 추가 |
| 재사용(FE) | shared `PageLayout`, `SearchArea`, `ContentBody`, `GridPanel`, `AgDataGrid`, `Tabs`, 모달 | 화면 |
| 재사용(FE) | `_userq/api` 의 `cleanParams`, `parseColumns` | 요청 값 정리, 조회 자료의 열 |
| 신규 표 | `TB_MCM_AGENT_JOB`, `_RECV`, `_RUN`, `_RESULT`, `_RESULT_USER`, `_CFG`, `TB_MCM_AI_USAGE` | Flyway MCM V61 |
| 관련 화면 | `cmq/userQuery`, `cmq/userQueryMng`, `csa/jobSchedMng` | 조회 권한, 레포트 정의·할당, 예약 작업 관리(조회와 중지만) |

## 3. 게이트 G1-G7

기준은 `docs/guide/design/templates/analysis-report/04-api-decisions-gaps-gates.md` 이다. 레거시 원본을 전제로 한 게이트는 해당 없음으로 둔다.

| 게이트 | 판정 | 근거 |
|---|---|---|
| G1 자료 인벤토리 | 통과 | 위 §2. 레거시 자료는 해당 없음 |
| G2 화면 요소 전수성 | 통과 | 기능설계서 §2-§6 이 버튼, 조회조건, 목록 열, 등록 창 입력을 모두 적는다 |
| G3 소스 로직 연결성 | 해당 없음 | 레거시 소스 없음 |
| G4 DB 매핑성 | 통과 | 표 7개와 컬럼은 스펙 §7, `V61__ai_agent_job.sql` |
| G5 업무 규칙 반영성 | 통과 | 권한 판정, 대상일, 재확인, 숫자 검사, 제한값을 기능설계서 §7 에 반영했다 |
| G6 API 패턴 판정 | 통과 | OASIS BPMN + 서비스 빈. 실행은 API 가 아니라 서버 작업자가 한다(스펙 §4.2) |
| G7 커버리지 | 통과 | BPMN 의 12개 동작을 화면·위젯·AI 도우미가 모두 호출한다(정합체크 §2) |

## 4. 미결

| 번호 | 내용 | 상태 |
|---|---|---|
| Q1 | 생산일보 조회 원본 | 결정 대기. 4단계 선행 조건 |
| Q2 | 전일 실적 마감 판정 | 결정 대기. 기본값은 0행이면 마감 전 |
| Q3 | 처음에 예약 권한을 줄 역할 | 결정 대기. 지금은 SYSADMIN 만 사용 |
| Q5 | 보관 90일과 제한값 | 기본값으로 구현 |
| N1 | 평일 반복에서 공휴일 제외 | 구현하지 않음. 필요하면 회사 휴일 달력 연결 |

## 5. 결론

견본 양식 기준 1-3단계 구현을 마쳤다. 생산일보 연결(4단계)은 Q1, Q2 결정 뒤 진행한다.
