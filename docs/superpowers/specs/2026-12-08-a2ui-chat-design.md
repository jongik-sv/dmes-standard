# AI 도우미 작은 화면(A2UI) 설계

상태: 구현(2026-12-08, 브랜치 `jongik-sv/a2ui-chat`). 시험 결과는 [2026-12-08-a2ui-spike-result.md](2026-12-08-a2ui-spike-result.md), 시안은 `docs/ai-panel/a2ui-chat-mock.html`.

## 무엇을, 왜

- AI 도우미가 되물을 때 지금은 글로 묻고 사용자가 글로 답한다. 동명이인 고르기, 빠진 값 받기, 결과 표는 작은 화면이 빠르고 틀릴 일이 적다.
- Google A2UI 1.0 형식으로 AI 가 화면을 보내고, 채팅창이 답 아래에 그린다. 사용자가 단추를 누르면 고른 값이 다음 질문으로 AI 에 간다.

## 정한 것(시안 「정할 것」 7가지, 사용자 승인 12-08)

| 항목 | 결정 |
|---|---|
| 넣는 방법 | 도구 `show_ui` 하나 추가(도구 3개: `menu_cli`·`run_code`·`show_ui`) |
| AI 가 쓰는 형식 | A2UI 메시지 JSON 그대로(Direct JSON) |
| 부품 | A2UI 기본 부품 11개 + 읽기 전용 `Table` 을 공통 입력 부품으로 다시 그림. 공통 채팅창(`@dk-oasis/shared/chat-panel`)에 넣음 |
| 단추가 하는 일 | 고른 값만 AI 에 보냄. 저장은 지금처럼 화면 단추 + AI 권한 + 확인 카드 |
| AI 작성 표시 | 보라 점선 테두리 + 「AI 작성」 |
| 보낸 뒤 화면 | 흐리게 하고 잠금(「보냄: …」 한 줄) |
| 링크 열기(openUrl) | 뺌(단추 `functionCall` 전체를 받지 않음) |

## 방법 비교

| 방법 | 장점 | 단점 | 판단 |
|---|---|---|---|
| `@a2ui/react` 렌더러 + 기본 카탈로그 | 공식 구현 | zod 3 필요(프로젝트 zod 4), Lit 웹 컴포넌트라 Mantine 과 모양이 다름, 부품을 어차피 다시 만들어야 함 | 안 씀 |
| **A2UI 1.0 형식 + DMES 검사기·렌더러 직접 작성** | 의존 없음, 공통 입력 부품 그대로, 오류 글을 한국어로 AI 에 돌려줌 | 형식 호환은 우리가 지킴 | **채택** |
| 답 글 안 `<a2ui-json>` 블록 | 도구 하나 덜 씀 | 답 글과 섞여 검사·재시도 흐름이 따로 필요 | 안 씀 |

- 형식은 A2UI 1.0 그대로다(`createSurface`·`updateComponents`·`updateDataModel`, `{"@path"}`, `{"@call"}`, `@checks`, `action.event`). 렌더러는 우리 것이다. 사용자에게는 「A2UI 형식 + DMES 렌더러」 로 알린다.

## 구조

```
모델 ─show_ui(ui)─▶ agent-loop(브라우저) ─parseA2uiSurface─▶ 틀리면 오류 결과 → 모델이 고쳐 다시 부름
                                         └ 맞으면 질문 끝 → 답 항목에 ui → ChatPanel → A2uiSurfaceView
사용자 단추 ─▶ onUiAction ─▶ 「보냄」 잠금 + 다음 질문(AI 글 / 사용자 한 줄 따로)
```

- 서버(`mcm-core` `AiPanelPrompt`·`AiPanelService`)
  - 도구 `show_ui(ui: array)`. 필수 인자 검사는 「빈 배열·빈 글이 아님」 만. 내용 검사는 브라우저가 한다.
  - 지시문 `[show_ui]` 절: 쓸 때 3가지(되묻기·빠진 값·결과 표), 안 쓸 때, 부품 목록, 값 연결 규칙.
- 공통(`shared/chat-panel/a2ui`)
  - `surface.ts`: 읽기·검사(`parseA2uiSurface`), JSON Pointer, 값 풀기, 검사 함수, 단추 값 풀기, 요약(`summarizeSurface`), 괄호 맞추기(`balanceBrackets`).
  - `A2uiSurfaceView.tsx`: 공통 `Input`·`Textarea`·`DatePicker`·`Radio`·`Checkbox`·`Button` 으로 그림.
  - `ChatPanel`: `ChatPanelItem.ui`·`uiLocked`·`uiNote`, prop `onUiAction`(기존 prop 은 그대로, 선택 칸만 더함).
- 포털 AI 도우미(`m-mcm/lib/ai-panel`)
  - `agent-loop.ts`: `show_ui` 하나만 부르면 검사 → 맞으면 질문 끝(`TurnOutcome.ui`). 다른 도구와 함께 부르면 그리지 않고 다시 부르게 함(값을 보기 전에 쓴 화면이므로). 지난 질문의 `show_ui` 인자는 생략 표시로 바꿔 보냄.
  - `ui-action.ts`: 단추 → AI 글(`[작은 화면 답] … 값: {JSON}`, 2,000자 안)과 사용자 한 줄(「이 사람으로 · HONG01」).
  - `AiPanelHost.tsx`: 새 질문이 시작되면 모든 지난 작은 화면을 잠금. 단추를 누르면 그 화면에 「보냄」 한 줄.

## 지시문 충돌을 막은 방법(내 판단)

- 기존 규칙이 먼저다. `show_ui` 는 기존 규칙·화면·도움말로 정할 수 없는 값만 묻는다.
  - 공지: 게시 시작일 = 오늘, 점검·중요면 상단 고정, 글은 초안을 써 넣는다 — 묻지 않는다.
  - 되묻기: 「똑같은 이름이 둘 이상」 일 때만(기존 규칙).
- 그래서 시안 ② 「공지 빠진 값」 은 실제로는 대부분 묻지 않고 바로 채운다. 묻는 예는 「단위 새로 등록」 처럼 값이 아무 데도 없을 때다.

## 재시험(실제 지시문 + 도구 3개, 사내 qwen, 2026-12-08)

시험 스크립트 `~/project/llm-chat-poc/a2ui-spike/bench2.mjs`(저장소 밖). `run_code` 는 가짜 화면 객체로 실제 실행, `show_ui` 는 `parseA2uiSurface` 로 검사.

| 경우 | 기대 | 결과(3회) |
|---|---|---|
| 홍길동 퇴직(동명이인 2명) | 고르기 화면 | 3/3, 후보 HONG01·HONG77 만(홍성민 제외) |
| 단위 새로 등록(값 없음) | 입력 칸 화면 | 3/3(괄호 맞추기 넣은 뒤, 고쳐 쓰기 0~1회) |
| 설비·자재별 소비 합계 | 표 | 3/3, 합계 1,250·980·32·14·410 맞음 |
| 서버 점검 공지 올려줘 | 화면 안 씀, 바로 채우고 저장 | 3/3 |
| 게시종료로 바꾸고 저장 | 화면 안 씀 | 2/2(1회는 연결 오류) |
| 재직 사용자 몇 명 | 화면 안 씀 | 3/3 |
| 입사일 순 정렬 | 화면 안 씀 | 3/3 |

- 인자를 JSON 글(string)로 정하면 qwen 이 닫는 괄호 하나를 빠뜨려(`]}]` ← `]}}]`) 8번 고쳐도 실패했다. 배열로 정해도 가끔 글로 준다. → 인자는 배열로 정하고, 글도 받되 `balanceBrackets` 로 괄호 짝을 맞춘다. 실패했던 응답 25개가 모두 읽혔다.
- 한 번에 5~12초(고쳐 쓰기 포함).

## 남은 것·한계

- 공식 스키마(`catalog.json`·`common_types.json`)로 시험 자료를 검사하는 시험은 넣지 않았다(스키마 파일이 저장소 밖). 형식 호환은 위 부품·속성 이름을 공식 스키마에서 그대로 옮겨 맞췄다.
- `formatString`·`formatDate`·`Image`·`Icon`·`Tabs`·`Modal` 등은 받지 않는다. 필요하면 카탈로그에 더한다.
- 시험 경우를 30건×3회로 늘리고 내용 판정을 자동화하는 일은 다음 회차.
