# aiAgentJob 정합체크 (AI 예약)

- 날짜: 2026-12-23
- 작성 방식: 구현 후 작성(사용자 승인, 스펙 Q4)
- 스펙: `docs/superpowers/specs/2026-12-23-ai-scheduled-tasks-design.md`

판정은 일치, 차이, 미확인으로 표시한다. 구현 소스를 직접 읽고, 레인 DB 와 사내 모델로 실행해 확인했다.

## 1. 식별자·권한

| 항목 | 문서 | 구현 | 판정 |
|---|---|---|---|
| screenId, objId, serviceId | `aiAgentJob` | `types.ts` `SCREEN_ID`, BPMN process id | 일치 |
| componentPath | `cmq/aiAgentJob` | `page-components/cmq/aiAgentJob` | 일치 |
| 메뉴와 OBJECT | 공통관리 > 맞춤 레포트 | V62, `ModuleMenuSeeder` 가 같은 값 | 일치 |
| OBJECT 허용 동작 | BPMN 의 12개 | `obj-perm.generated.json`. `AiAgentJobBpmnTest` 가 BPMN 분기와 비교 | 일치 |
| 기본 역할 권한 | 부여하지 않음 | 역할 매핑 없음. 권한 없는 사용자의 호출은 403 | 일치 |

## 2. 동작별 호출

| action | 호출하는 곳 | 서비스 메서드 | 판정 |
|---|---|---|---|
| `resultList` | 받은 결과 탭, 홈 위젯, 완료 알림 | `resultList` | 일치 |
| `result` | 결과 선택 | `result` | 일치 |
| `search` | 내 예약 탭 | `search` | 일치 |
| `searchAll` | 전체 예약 탭 | `searchAll` | 일치 |
| `get` | 변경 창 | `get` | 일치 |
| `reports` | 등록 창, `make_schedule` | `reports` | 일치 |
| `preview` | 등록 창, `make_schedule` | `preview` | 일치 |
| `save` | 등록 창, 확인 카드의 [계속] | `save` | 일치 |
| `setUse` | 중지, 재개 | `setUse` | 일치 |
| `delete` | 삭제 | `delete` | 일치 |
| `runNow` | 지금 실행 | `runNow` | 일치 |
| `stopAll` | 전체 정지, 해제 | `stopAll` | 일치 |

## 3. 스펙 §10 시험

| 대상 | 근거 | 판정 |
|---|---|---|
| 권한 4가지를 하나씩 뺌 | `AgentRunnerOraTest.blocked` | 일치 |
| 관리자가 실행해도 등록자로 조회 | `AiAgentJobServiceOraTest.ownership` | 일치 |
| 받지 않은 사용자의 결과 조회 거절 | `AiAgentJobServiceOraTest.results` | 일치 |
| 예약 작업 관리 화면 우회 거절 | `JobSchedMngServiceOraTest`, 실제 서버에서 지금 실행·삭제·재개 거절 확인 | 일치 |
| 같은 시각 20건 | `AgentDispatchOraTest.burst`. 접수만 확인했고 20건을 사내 모델로 동시에 완료하는 시험은 하지 않았다 | 일부 미확인 |
| 겹침 | `AgentDispatchOraTest.overlap`, `manual` | 일치 |
| 중단 후 재실행 | `AgentRunnerOraTest.lease`(선점 만료로 재현). 실제 서버 강제 종료 시험은 하지 않았다 | 일부 미확인 |
| 대상일 | `AgentDispatchOraTest.baseDate`, `outage` | 일치 |
| 숫자 검사 | `ReportWriterTest` | 일치 |
| 허용하지 않은 호스트 | `AgentLlmTest.allowedHost` | 일치 |
| 행 잘림 | `AgentRunnerOraTest.queryFailure` | 일치 |

## 4. 실제 서버 확인 (2026-12-23, 레인 DB, 사내 모델)

| 확인 | 결과 |
|---|---|
| 정해진 시각(16:25) 실행 | 완료. 자동 실행으로 기록됨 |
| 지금 실행 | 약 10초 만에 완료. 숫자가 DB 집계와 같음(실행 10, 정상 5, 실패 3, 건너뜀 2) |
| AI 도우미로 등록 | 확인 카드 표시 후 [계속]을 눌러야 저장됨. 「자동」 모드에서도 같음 |
| 레포트 할당 회수 | 권한 없음으로 끝나고 예약이 중지됨. 재개와 지난 결과 열람도 거절됨 |
| 전체 정지 | 전체 정지 상태로 끝남 |
| 모델 서버 연결 실패 | 약 8초 만에 완료(AI 문장 없음). 숫자와 자료는 정상 |
| 엑셀 | 머리글 1행, 자료 10행 |
| 홈 위젯 | 결과를 누르면 화면에서 바로 열림(배치 수정 전 확인) |

## 5. 스펙과 다른 점

| 번호 | 내용 | 처리 |
|---|---|---|
| 1 | 확인 카드의 단추가 [등록]이 아니라 [계속] | 공통 확인 카드를 그대로 사용. 이름을 바꾸려면 공통 부품 변경 승인이 필요하다 |
| 2 | 전체 예약의 조회조건이 부서·상태가 아니라 이름/등록자·사용 여부 | 등록 수가 적은 1차에는 두 조건으로 충분. 스펙 §8.2 의 나머지 조건은 넣지 않았다 |
| 3 | 되묻고 답한 뒤 등록하면 `REQ_TXT` 에 마지막에 입력한 문장만 남음 | 1차는 유지 |
| 4 | 평일 반복이 공휴일에도 실행됨 | 도움말에 안내. 제외가 필요하면 별도 결정 |

## 6. 미확인

- 화면에서 등록 창의 [저장]을 눌러 등록하는 확인은 하지 않았다. 창의 동작은 `job-form-modal.test.ts`, 저장은 같은 서비스를 직접 호출해 확인했다.
- 마지막 수정 뒤 홈 위젯의 두 줄 배치, 「읽음」 열 폭, 등록 창의 「다음 실행」 은 브라우저로 다시 확인하지 않았다.
- 받는 사용자의 계정으로 화면을 여는 확인은 하지 않았다. 서비스 시험으로만 확인했다.
- 생산일보 양식은 조회 원본과 마감 기준이 정해지지 않아 구현하지 않았다.

## 7. 판정

견본 양식 기준 1-3단계 구현은 설계와 일치한다. §6 의 화면 확인이 끝나면 2단계 완료 조건(화면에서 등록부터 엑셀 다운로드까지)을 충족한다. 4단계는 스펙 Q1, Q2 결정 뒤 진행한다.
