# AI 도우미 만족도 받기 설계

- 날짜: 2026-12-08
- 상태: 구현(브랜치 `jongik-sv/ai-feedback`, dev 머지 전)
- 관련: [AI 채팅창 설계](2026-12-03-ai-chat-panel-design.md), [A2UI 설계](2026-12-08-a2ui-chat-design.md)

## 1. 목적

- AI 도우미 답의 만족도를 1-5 점으로 받는다(5 가 가장 좋음).
- 1-3 점이면 대화 전체를 함께 저장한다. 담당자가 저장된 대화로 문제를 분석한다.
- 묻기는 가끔만 한다. 사용자가 답이 아쉬우면 언제든 직접 점수를 줄 수 있다.

## 2. 결정(사용자 승인 2026-12-08)

| 항목 | 결정 |
|---|---|
| 묻는 답 | 일을 한 답만: 화면 열기(`menu open`), 코드 실행(`run_code` — 조회·값 넣기·단추 누르기). 도움말·메뉴 찾기만 한 답, 일반 답은 묻지 않음 |
| 묻는 빈도 | 그런 답 가운데 설정 비율(기본 0.2 = 5번에 1번꼴)로 무작위. 한 대화에 한 번까지. 「새 대화」에서 다시 셈 |
| 설정 | `dmes.ai-panel.feedback-rate`(환경 변수 `AI_PANEL_FEEDBACK_RATE`). 0 = 묻지 않음, 1 = 일을 한 답마다(한 대화 한 번). `aiPanel/info` 응답 `feedbackRate` 로 브라우저에 전달 |
| 직접 평가 | 모든 답 아래 흐린 「의견」 단추. 누르면 같은 1-5 점 줄. 가끔 묻기 횟수에 들지 않음 |
| 한 답 한 번 | 물어서 준 점수든 직접 준 점수든 답 하나에 한 번. 보낸 뒤 「의견 보냄 · 고맙습니다」 |
| 1-3 점 | 「무엇이 아쉬웠나요?」 한 줄(500자, 선택) + [보내기]. 보내면 「대화를 저장했습니다」 도 표시 |
| 4-5 점 | 누르면 바로 보냄. 점수만 저장 |
| 점수 안 줌 | 아무것도 저장하지 않음. 펼친 줄은 ×로 닫음 |
| 보관 기간 | 미정(자동 삭제 없음) — §7 |

## 3. 화면(ChatPanel 공통 부품)

`@dk-oasis/shared` ChatPanel 에 선택 칸을 더했다(기존 화면 영향 없음).

- `ChatPanelItem.feedback?: ChatPanelFeedback` — `{ asked?; status?: "sending"|"sent"|"failed"; conversationSaved?; error? }`.
- `onFeedback?(itemId, rating | null)` — `rating = { score; comment? }`, `null` = 펼친 줄을 닫음.
- 상태(보내는 중·보냄·실패)는 호출부(AiPanelHost)가 갖는다. 실패하면 다시 고를 수 있다.
- 모달이 아니라 답 아래 한 줄이다. 진행 중에도 지난 답을 평가할 수 있다.

## 4. 보내는 값(aiPanel/feedback)

| params | 설명 |
|---|---|
| `turnId` | 답의 질문 ID(로그 turnId 와 같음) |
| `pageId` | 답이 끝났을 때 대상 화면(없을 수 있음) |
| `score` | 1-5 |
| `source` | `ASKED`(가끔 물어서) / `USER`(「의견」 을 눌러서) |
| `question` | 그 답의 질문(2,000자) |
| `commentTxt` | 1-3 점만, 비면 뺌 |
| `convJson` | 1-3 점만. `{ v:1, ratedItemId, truncated, items, transcript }` |

- `items` = 채팅창에 보인 항목(그림은 이름만). `transcript` = AI 에 보낸 질문별 기록(TurnRecord: 도구 호출·코드·결과, 최근 10개).
- 상한 1 MiB(글자). 넘으면 오래된 transcript → 오래된 items 순으로 빼고 `truncated: true`. 한 항목이 너무 크면 뒤쪽 글만 `tail` 로 남긴다.
- 사용자 ID 는 보내지 않는다. 서버가 로그인 정보(SecurityIdentity)로 정한다.

## 5. 서버

- BPMN `services/roleManagement/aiPanel.bpmn` 에 `feedback` 분기 추가 → `AiPanelService.feedback(AiPanelRequest)`.
- 검사: 로그인, 채팅창 사용 허용(`allowed-users`, info·step 과 같음), `score` 1-5, `source` ASKED·USER, `turnId`·`pageId` 모양, `commentTxt` 500자, `convJson` 1 MiB·JSON 객체.
- 4-5 점은 `commentTxt`·`convJson` 을 버린다(저장하지 않음). 질문은 2,000자로 자른다. 모델 이름은 서버 설정 값.
- AI 를 호출하지 않으므로 하루 한도를 세지 않는다. 로그에는 ID·점수·대화 글자 수만 기록한다(질문·대화 글은 기록하지 않음).
- 저장: `JdbcAiFeedbackStore`(기본 DataSource, OASIS 트랜잭션 안).

## 6. 표(MCMAPUSER V46)

`TB_MCM_AI_FEEDBACK` — 넣기만 하는 표, 엔티티·VER 없음.

| 칸 | 형 | 비고 |
|---|---|---|
| FEEDBACK_ID | varchar2(36) | PK, UUID |
| USER_ID | varchar2(50) | not null |
| SCORE | number(1) | not null, check 1-5 |
| SOURCE | varchar2(10) | not null, check ASKED·USER |
| PAGE_ID | varchar2(200) | |
| TURN_ID | varchar2(64) | |
| MODEL_NM | varchar2(200) | |
| QUESTION | varchar2(2000) | |
| COMMENT_TXT | varchar2(500) | 1-3 점만 |
| CONV_JSON | clob | 1-3 점만 |
| C_USR_ID … U_PGM_ID | | 감사 8칸(C_SVC_ID = aiPanel, C_PGM_ID = pageId) |

인덱스: `IX_…_01 (C_AT)`, `IX_…_02 (SCORE, C_AT)` — 기간별·낮은 점수 조회용.

## 7. 남은 일

- **보관 기간 결정**: CONV_JSON 은 화면 데이터(사용자·값)를 담는다. 기간을 정하면 예약 작업으로 정리한다.
- 저장된 낮은 점수 대화를 보는 화면(지금은 DB 직접 조회).
- 오류로 끝난 답(답 대신 오류 줄)은 평가 단추가 없다. 필요하면 추가.
