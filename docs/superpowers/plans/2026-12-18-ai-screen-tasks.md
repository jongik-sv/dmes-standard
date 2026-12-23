# AI 도우미 「이 화면 할 일」 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 채팅창 버튼 하나로 지금 화면에서 할 수 있는 일 목록(PickList)을 AI 가 보여 주고, 고르면 그 일을 이어 한다.

**Architecture:** 공용 `ChatPanel` 에 선택 prop 으로 버튼을 그린다. `AiPanelHost` 가 버튼을 받아 `[할 일 목록]` 고정 질문을 보낸다. AI 는 지시문 규칙에 따라 `show_ui` PickList(`screen_tasks`)로 답하고, 고른 값은 기존 작은 화면 답 흐름으로 돌아온다(picked 제외).

**Tech Stack:** React 19 · Mantine 9 · vitest(happy-dom) · Java 21(Spring) · JUnit 5

**Spec:** `docs/superpowers/specs/2026-12-18-ai-screen-tasks-design.md`

## Global Constraints

- 버튼 이름 「이 화면 할 일」, 채팅에 보일 질문 「이 화면에서 할 수 있는 일」.
- 고정 질문 머리표 `[할 일 목록]`, 작은 화면 id `screen_tasks`, 할 일 최대 8개.
- `screen_tasks` 에서 고른 값은 `picked` 로 넘기지 않는다(확인 카드 생략 금지).
- 기존 shared prop·동작은 바꾸지 않는다. 새 prop 은 선택(없으면 안 그림).

## Review Focus

- 열린 업무 화면이 없음(포털 홈) → 버튼 막힘. 시험: Task 2 「열린 화면이 없으면 막힌다」.
- 화면이 아직 등록 전(describe null) → AI 를 부르지 않고 안내 줄. 시험: Task 2 「화면 정보가 없으면 AI 를 부르지 않는다」.
- 진행 중 누름 → 막힘. 시험: Task 1 「busy 면 막힌다」.
- 할 일 목록에서 「저장」 골라도 확인 카드가 뜬다 → picked 미전달. 시험: Task 2 「screen_tasks 에서 고른 값은 picked 로 넘기지 않는다」.
- 권한 막힌 단추 일은 목록에서 뺀다 → 지시문. 시험: Task 3 문구 포함 검사.

---

### Task 1: ChatPanel 버튼

**Files:**
- Modify: `src/frontend/shared/src/components/chat-panel/ChatPanel.tsx`(props·`cm-chat__bar`)
- Test: `src/frontend/shared/tests/unit/chat-panel.unit.test.ts`
- Doc: mantine-aggrid-ui 스킬의 ChatPanel 문서(있으면 prop 한 줄)

**Interfaces:**
- Produces: `ChatPanelProps.screenTasks?: ChatPanelScreenTasks`, `export interface ChatPanelScreenTasks { label: string; title?: string; disabled?: boolean; onClick: () => void }`, `data-testid="chat-screen-tasks"`

- [ ] 시험: 「screenTasks 가 없으면 단추를 그리지 않는다」·「누르면 onClick」·「busy 이거나 disabled 면 막힌다」
- [ ] 실행 → 실패 확인
- [ ] 구현: 「생각」 앞에 `<button type="button" className="cm-chat__toggle">` 로 그림, `disabled={busy || disabled}`, `title` 툴팁
- [ ] 실행 → 통과

### Task 2: AiPanelHost 연결

**Files:**
- Modify: `src/frontend/m-mcm/lib/ai-panel/AiPanelHost.tsx`
- Create: `src/frontend/m-mcm/lib/ai-panel/screen-tasks.ts` — `SCREEN_TASKS_LABEL`, `SCREEN_TASKS_SHOWN`, `SCREEN_TASKS_SURFACE = "screen_tasks"`, `screenTasksQuestion(): string`(머리표 `[할 일 목록]` 로 시작)
- Test: `src/frontend/m-mcm/lib/ai-panel/ai-panel-host.test.ts`

**Interfaces:**
- Consumes: Task 1 `screenTasks` prop
- Produces: 보낸 질문 `screenTasksQuestion()`, 채팅 줄 `SCREEN_TASKS_SHOWN`

- [ ] 시험: 「누르면 고정 질문을 보내고 채팅엔 짧은 줄」·「열린 화면이 없으면 막힌다」·「화면 정보가 없으면 AI 를 부르지 않는다」·「screen_tasks 에서 고른 값은 picked 로 넘기지 않는다」(PickList 고른 뒤 저장 press 에 확인 카드가 뜸)
- [ ] 실행 → 실패 확인
- [ ] 구현: 대상 탭 없음 → disabled. 누르면 활성 탭으로 `describe()` 먼저 확인, null 이면 status 줄. `onUiAction` 에서 `action.surfaceId === SCREEN_TASKS_SURFACE` 면 picked 생략
- [ ] 실행 → 통과, `tsc --noEmit`

### Task 3: AI 지시문

**Files:**
- Modify: `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/ai/panel/service/AiPanelPrompt.java`(`[show_ui]` 절)
- Test: `src/backend/mcm-core/src/test/java/com/dongkuk/dmes/mcm/ai/panel/AiPanelConfigTest.java`

- [ ] 시험: SYSTEM 에 `[할 일 목록]`·`screen_tasks`·`8개` 포함
- [ ] 구현: 「세 경우」 → 네 번째 경우 추가(할 일 목록). 규칙: 화면 설명·도움말 카드 보고 실제로 할 수 있는 일만, 막힘 단추 제외, title 업무 말·sub 필요한 값/확인·value 요청 문장, 답 글 한 줄. 고른 값은 그 요청을 받은 것처럼 이어 한다
- [ ] `./gradlew :mcm-core:test --tests '*AiPanelConfigTest*'` 통과

### Task 4: 실제 창 확인 · 도움말

- [ ] mcm·mdm 재기동(공용 jar 다시 만들어짐), fe-run 반영 확인
- [ ] ego-browser 로 도움말 있는 화면 1·없는 화면 1 — 목록 뜸, 하나 골라 진행, 저장류는 확인 카드
- [ ] help-doc 스킬로 AI 도우미 사용자 도움말에 버튼 한 줄
