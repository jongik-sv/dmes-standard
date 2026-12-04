# AI 단추 누르기·그리드 편집·작업 순서 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** AI 채팅창이 공통 부품 단추를 누르고(저장·삭제·실행은 채팅창 확인 카드 뒤), 편집 그리드 칸을 고치고, 그리드 순서·트리·폴더로 옮기기를 하고, 도움말 「작업 순서」를 따라 컬럼 사전·용어 관리·메뉴 관리에서 저장까지 끝낸다.

**Architecture:** 단추는 `screenOpsStore` 에 스스로 등록한다(입력 칸과 같은 방식). 화면 메시지(`MessageProvider`·`ErrorModal`)는 전역 메시지 버스에 알리고, `press` 가 그 버스를 듣는다. AI 쪽은 `code-runner` 에 `buttons`·`press`·`addRow` 를 더하고, 확인 카드는 기존 `ChatPanelConfirm` 을 쓴다.

**Tech Stack:** React 19, Next.js, Mantine 9, ag-grid 33, vitest, Java 21(Spring), Node 스크립트(`scripts/help`).

**Spec:** `docs/superpowers/specs/2026-12-04-ai-press-buttons-design.md`

## Global Constraints

- 작업 폴더: `/Users/jji/project/dmes-standard-wt/ai-buttons`, 브랜치 `jongik-sv/ai-buttons`. 메인 폴더 손대지 않는다.
- 사람이 못 누르는 단추(권한 없음·`disabled`·숨김)는 AI도 못 누른다.
- 모르는 단추 이름 = 확인 필요(`confirm`).
- 확인 한 번 = 단추 한 번 누름.
- 화면 확인 창 자동 답: 확인받은 `press` 직후 10초 안, 같은 탭, 하나만.
- `press` 결과 대기 최대 10초.
- 확인 카드: 폼 값 최대 12줄(빈 칸 뺌, AI가 넣은 칸 `●`), 그리드 고친 칸 최대 10줄.
- 비밀번호·서버 주소·접속 값을 커밋하지 않는다(공개 저장소).
- shared 부품을 바꾸면 같은 작업에서 `.claude/skills/mantine-aggrid-ui/references/components/*.md` 와 색인(`llms.txt`)을 고친다.
- 커밋 꼬리: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. `docs/idea.md` 바뀌면 함께 커밋.
- FE 시험 전에 `cd src/frontend && node scripts/lib-dev.mjs build --force shared` (m-mcm·m-mdm 시험이면 `m-mdm` 도).
- 문체: 주석·문서는 회사 한국어(짧은 문장, 번역체 금지).

## Review Focus

1. **탭 전환 중 확인:** 카드가 떠 있는 동안 사용자가 다른 탭으로 가면 [확인] 해도 누르지 않고 「화면이 바뀌어 멈춤」 → Task 6 시험 `press_refuses_after_tab_change`.
2. **확인 창이 두 개 뜸:** 저장 확인 창 뒤 또 확인 창(예: 「덮어쓸까요?」)이 오면 둘째는 답하지 않고 글만 돌려줌 → Task 3 시험 `answers_only_first_confirm`.
3. **같은 이름 단추 여럿:** 「저장」이 머리와 대화 상자에 둘 → 이름만 주면 오류, 자리 붙이면 하나 → Task 4 시험 `press_ambiguous_label_errors`.
4. **저장 막힘(사전 검사 실패):** `ErrorModal` 로 뜬 글이 `messages` 에 `error` 로 와서 AI가 성공이라 말하지 않음 → Task 3 시험 `error_modal_reaches_bus`, Task 6 시험 `press_reports_error_message`.
5. **바로 저장 그리드:** 자동 저장 켠 그리드는 `acceptsValues()` false → Task 5 시험 `autosave_grid_refuses_values`.

---

### Task 1: 단추 종류 판정

**Files:**
- Create: `src/frontend/shared/src/screen-ops/button-kind.ts`
- Create: `src/frontend/shared/src/screen-ops/button-words.json` (이름 목록 — Node 스크립트도 읽음)
- Test: `src/frontend/shared/tests/unit/screen-ops-button-kind.unit.test.ts`

**Interfaces:**
- Produces:
  - `type AiPress = "direct" | "confirm" | "never"`
  - `buttonKind(label: string, opts?: { action?: string; aiPress?: AiPress; siblings?: readonly string[] }): AiPress`
  - `button-words.json`: `{ "direct": string[], "directActions": string[] }`

판정 순서: `aiPress` 있으면 그것 → `isNewButtonLabel(label, siblings)` 참이면 `direct` → `action` 이 `directActions`(`["search"]`)에 있으면 `direct` → 이름(공백 하나로 줄이고 앞 `+ ` 뺀 것)이 `direct` 목록 단어와 **똑같으면** `direct`(「승인 취소」 같은 이름이 「취소」로 끝난다고 바로 누르면 안 되므로 끝맺음 비교는 하지 않는다) → 나머지 `confirm`.
`direct` 시작 목록: 조회, 찾기, 검색, 분해, 적용, 상세에 적용, 새로고침, 펼치기, 접기, 미리보기, 신규, 추가, 행추가, 닫기, 취소.

- [ ] **Step 1: 실패하는 시험**

```ts
it.each([
  ["조회", {}, "direct"], ["분해", {}, "direct"], ["상세에 적용", {}, "direct"], ["신규", { action: "save" }, "direct"],
  ["저장", { action: "save" }, "confirm"], ["삭제", {}, "confirm"], ["확정", {}, "confirm"], ["동의어로 확정", {}, "confirm"],
  ["등록", { siblings: ["등록", "저장"] }, "direct"], ["등록", {}, "confirm"], ["이상한단추", {}, "confirm"],
  ["엑셀", { action: "search" }, "direct"], ["승인 취소", {}, "confirm"], ["일괄 적용", {}, "confirm"], ["저장", { aiPress: "never" }, "never"], ["분해", { aiPress: "confirm" }, "confirm"],
])("buttonKind(%s)", (label, opts, want) => expect(buttonKind(label, opts)).toBe(want));
```

- [ ] **Step 2:** `cd src/frontend/shared && npx vitest run tests/unit/screen-ops-button-kind.unit.test.ts` → FAIL(모듈 없음)
- [ ] **Step 3:** 구현. `index.ts` 에서 `buttonKind`, `AiPress` 내보내기.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** 커밋 `feat(screen-ops): 단추 종류(바로·확인·금지) 판정`

### Task 2: 단추 등록 — 머리 단추 전부·공통 Button

**Files:**
- Modify: `src/frontend/shared/src/screen-ops/types.ts` (`ScreenAction`, `ScreenDescription`)
- Modify: `src/frontend/shared/src/screen-ops/useScreenActions.ts`
- Modify: `src/frontend/shared/src/screen-ops/auto-form.ts` (자리 이름 함수 내보내기)
- Modify: `src/frontend/shared/src/layout/PageLayout.tsx:151`, `src/frontend/shared/src/components/grid/GridPanel.tsx:305`
- Modify: `src/frontend/shared/src/components/form/Button.tsx`
- Modify: `src/frontend/shared/src/screen-ops/session.ts` (`describe`·`newForm`)
- Test: `src/frontend/shared/tests/unit/screen-ops-register.unit.test.ts` (더함)

**Interfaces:**
- Consumes: `buttonKind` (Task 1)
- Produces:
  ```ts
  interface ScreenAction {            // 넓힘. 기존 label·disabled·run 유지
    id: string;                       // 탭 안에서 안정적인 값(등록 owner + 순번)
    label: string; place: string;     // place = 놓인 자리 제목(대화 상자·GridPanel·ContentPanel), 없으면 ""
    kind: AiPress;                    // never 는 list() 에서 뺀다
    startsNew: boolean;
    row?: string;                     // 그리드 행 안 단추면 ag-row 의 row-id
    disabled: boolean;
    el(): HTMLElement | null;
    run(): void;
  }
  interface ScreenButtonDescription { id: string; label: string; place: string; kind: "direct" | "confirm"; disabled: boolean; row?: string }
  ScreenDescription.buttons: ScreenButtonDescription[]   // 새 필드. newButtons 는 그대로(startsNew 만)
  ButtonProps.aiPress?: AiPress
  ScreenActionButton.action?: string; ScreenActionButton.aiPress?: AiPress   // useScreenActions 입력
  export function placeTitle(el: HTMLElement): string    // auto-form.ts — 폼 title 과 같은 글
  ```

규칙:
- `useScreenActions` 는 모든 단추를 올린다. `newForm` 은 `startsNew` 인 것만 쓴다(`session.ts:442`).
- 공통 `Button`: `useScreenActions(() => ref.current, [{label, disabled, aiPress, onClick}])` 와 같은 길로 등록. 이름 = `list()` 때 단추의 화면 글(`el.textContent` 정리, 예: `{PLACEHOLDER} 용어 등록` → 「*** 용어 등록」), 없으면 `ariaLabel`, 둘 다 없으면 목록에서 뺀다.
- 화면 덮어쓰기 2곳(이 작업에서 함께): `termMng/TermDetailPane.tsx` [동의어로 확정] `aiPress="direct"`(폼 칸만 바꿈), `termMng/page.tsx` [재인코딩 배치 실행] `aiPress: "never"`(전체 배치). `el.closest("[data-screen-actions]")` 안이면 목록에서 뺀다(머리 단추 중복 방지 — PageLayout 머리·GridPanel 머리 감싸개에 이 속성을 단다).
- 행 안 단추: `el.closest(".ag-row")?.getAttribute("row-id")`.
- 숨은 단추는 `list()` 에 안 나온다(`isVisible`). `disabled` 단추는 `disabled: true` 로 나온다.
- `ScreenFillOff` 안이면 등록 안 함(기존 `useScreenFillOff`).

- [ ] **Step 1: 실패하는 시험** — `screen-ops-register.unit.test.ts` 에 더함:
  - `page_header_lists_all_buttons`: PageLayout 단추 [조회(search)·신규(save)·저장(save)] → `describe().buttons` 라벨 3개, kind `direct·direct·confirm`, `newButtons` = `["신규"]`.
  - `shared_button_registers_with_place`: GridPanel(title "분해 결과") 안 `<Button>분해</Button>` → `{label:"분해", place:"분해 결과", kind:"direct"}`.
  - `row_button_carries_row_id`: `.ag-row[row-id="T1"]` 안 `<Button>용어 등록</Button>` → `row: "T1"`.
  - `icon_button_without_label_skipped`, `never_button_hidden`, `fill_off_button_skipped`, `header_button_not_duplicated`(머리 안 공통 Button 은 한 번만).
- [ ] **Step 2:** `npx vitest run tests/unit/screen-ops-register.unit.test.ts` → FAIL
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** register·session·auto-form 시험 모두 PASS: `npx vitest run tests/unit/screen-ops-*.unit.test.ts`
- [ ] **Step 5:** `.claude/skills/mantine-aggrid-ui/references/components/button.md`(`aiPress`, 등록 규칙), `page-layout.md`·`grid-panel.md`(머리 단추 전부 등록) 고침.
- [ ] **Step 6:** 커밋 `feat(screen-ops): 공통 단추를 AI 목록에 등록`

### Task 3: 화면 메시지 버스 — MessageProvider·ErrorModal

**Files:**
- Create: `src/frontend/shared/src/screen-ops/message-bus.ts`
- Modify: `src/frontend/shared/src/components/message-provider.tsx:119-132`
- Modify: `src/frontend/shared/src/layout/ErrorModal.tsx`
- Test: `src/frontend/shared/tests/unit/screen-ops-message-bus.unit.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type ScreenMessageType = "info" | "warning" | "error" | "success" | "confirm";
  interface ScreenMessage { type: ScreenMessageType; text: string; at: number; answered?: "yes" }
  interface ScreenMessageBus {
    /** 화면이 띄운 글. confirm 이면 answer 를 준다. 자동 답했으면 true 를 돌려준다(그러면 창을 띄우지 않는다). */
    note(msg: { type: ScreenMessageType; text: string; answer?: () => void }): boolean;
    /** press 하나가 듣는다. confirm: 확인받은 단추면 true — 그때만 첫 확인 창 하나에 답한다. stillValid 가 false 면 답하지 않는다. */
    listen(opts: { confirm: boolean; until: number; stillValid: () => boolean }): { take(): ScreenMessage[]; stop(): void };
  }
  export const screenMessages: ScreenMessageBus   // globalThis 키 "__dkOasisScreenMessages__"
  ```
- `MessageProvider` 는 앱 전체에 하나라 탭을 모른다. 「같은 탭」은 `stillValid`(Task 6: 대상 탭이 지금 보이는 탭인가)로 본다.
- `MessageProvider.showMessage`: 맨 앞에서 `screenMessages.note({type: alertType, text: String(message), answer: alertType==="confirm" ? onConfirm : undefined})`; `true` 면 창을 띄우지 않고 끝. 토스트도 `note`.
- `ErrorModal`: `message` 가 null 이 아닌 값으로 바뀔 때 `useEffect` 로 `note({type:"error", text: message})`.

- [ ] **Step 1: 실패하는 시험**
  - `collects_messages_while_listening`: listen 뒤 note(info "저장했습니다") → `take()` 에 1건.
  - `answers_only_first_confirm`: listen({confirm:true}) 뒤 confirm 두 번 note → 첫째만 `answer` 불림·`note` true, 둘째 false·글은 `take()` 에.
  - `no_answer_after_until`: `until` 지난 뒤 confirm → 답 안 함.
  - `no_answer_when_invalid`: `stillValid` false → 답 안 함.
  - `no_answer_without_confirm_flag`: `confirm:false` → 답 안 함.
  - `error_modal_reaches_bus`: `<ErrorModal message="논리명을 입력하세요" …/>` 그리면 `take()` 에 error 1건(`@testing-library/react`).
  - `provider_skips_modal_when_answered`: 듣는 중 `showMessage({alertType:"confirm", onConfirm})` → `onConfirm` 불림, 창 안 뜸.
- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3:** 구현. `stop()` 뒤 note 는 모으지 않는다. 듣는 것이 없으면 `note` 는 늘 false.
- [ ] **Step 4:** PASS. `message.md` 문서에 「AI 확인 창 자동 답」 한 단락.
- [ ] **Step 5:** 커밋 `feat(screen-ops): 화면 메시지 버스와 확인 창 자동 답`

### Task 4: 세션 — buttons·press·addRow

**Files:**
- Modify: `src/frontend/shared/src/screen-ops/session.ts`, `types.ts` (`ScreenGridHandle.el?`)
- Modify: `src/frontend/shared/src/components/grid/useGridScreenOps.ts` (`el` 넘김)
- Test: `src/frontend/shared/tests/unit/screen-ops-session.unit.test.ts` (더함)

**Interfaces:**
- Consumes: `ScreenAction` (Task 2), `screenMessages` (Task 3)
- Produces (`ScreenSession` 에 더함):
  ```ts
  buttons(): ScreenButtonDescription[];
  /** 이름(「저장」 또는 「저장 (컬럼 상세)」)·id 로 고른다. 없음·여럿·막힘이면 throw. */
  findButton(name: unknown, opts?: { row?: unknown }): ScreenAction;
  /** 누르고 메시지를 기다린다. confirmed 면 첫 확인 창 하나에 답한다. */
  pressButton(button: ScreenAction, opts: { confirmed: boolean; stillValid: () => boolean; waitMs?: number }): Promise<ScreenPressResult>;
  /** 그 그리드 GridPanel 안의 startsNew 단추를 누른다. */
  addRow(gridId: unknown): Promise<{ added: boolean; rowCount: number }>;
  interface ScreenPressResult { pressed: true; messages: { type: ScreenMessageType; text: string; answered?: "yes" }[]; waited: number; forms: …; grids: … } // forms·grids 는 newForm 결과 모양과 같다
  ```
- `pressButton` 기다림: `waitMs` 기본 10 000. 끝나는 때 = (a) error·success·info 메시지가 오고 단추가 막힘에서 풀림, (b) 300ms 안에 단추가 막힘으로 바뀌지 않고 메시지도 없으면 1 500ms 뒤, (c) `waitMs` 지남. 기다리는 동안 `deps.sleep` 사용(시험에서 가짜 시계).
- `findButton` 오류 글(AI가 읽음): `단추 「X」가 없습니다. buttons() 로 이름을 보세요.` / `단추 「X」가 N개입니다: 「X (A)」, 「X (B)」 중 하나로 부르세요.` / `단추 「X」는 지금 누를 수 없습니다(막힘).`
- `deps.blocked` 이 이유를 주면 누르지 않고 throw(대화 상자 열림 등). 단추가 그 대화 상자 안이면 허용(`layers` 처럼 단추 `el` 이 열린 대화 상자 안인지 본다).

- [ ] **Step 1: 실패하는 시험**
  - `press_ambiguous_label_errors`: 「저장」 둘(place 다름) → 이름만 throw, `"저장 (컬럼 상세)"` → 하나.
  - `press_by_row`: 행 단추 3개 중 `{row:"T2"}` → T2 것.
  - `press_disabled_throws`.
  - `press_collects_toast`: run 이 `screenMessages.note({type:"success",text:"저장했습니다"})` → `messages` 에 그 글.
  - `press_reports_error_message`: run 이 error note → `messages[0].type === "error"`.
  - `press_answers_confirm_when_confirmed` / `press_ignores_confirm_when_not_confirmed`.
  - `add_row_presses_grid_new_button`: GridPanel 안 그리드 + [행추가] → `added:true`, `rowCount` 1 증가.
  - `add_row_without_button_throws`.
- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** `npx vitest run tests/unit/screen-ops-*.unit.test.ts` PASS.
- [ ] **Step 5:** 커밋 `feat(screen-ops): 단추 찾기·누르기·행 추가`

### Task 5: 편집 그리드 기본 열기

**Files:**
- Modify: `src/frontend/shared/src/components/grid/AgDataGrid.tsx:135,402,414`, `grid-types.ts:244`
- Modify: `src/frontend/m-mcm/page-components/csa/commMenuMng/page.tsx`, `src/frontend/m-mdm/pages/dmc/codeItemEdit/page.tsx`, `src/frontend/m-mdm/pages/dme/ruleEdit/cards/ValueTestCard.tsx` (확인 뒤 필요하면 `acceptScreenApply={false}`)
- Test: `src/frontend/shared/tests/unit/screen-ops-grid-accept.unit.test.ts`

**Interfaces:**
- Produces: `acceptScreenApply?: boolean` — 주지 않으면 「자동」: 편집 가능한 잎 열이 하나라도 있고 그리드 설정 「자동 저장」이 꺼져 있으면 true. `true`/`false` 를 주면 그대로.
- 자동 저장은 바뀔 수 있으므로 `acceptsValues()` 가 부를 때마다 본다.

- [ ] **Step 1: 실패하는 시험** — `editable_grid_accepts_by_default`, `readonly_grid_refuses`, `autosave_grid_refuses_values`, `explicit_false_refuses`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** 구현. 세 화면의 `onCellValueChanged` 를 읽고 서버 저장을 바로 부르면 `acceptScreenApply={false}` + 한 줄 주석(「칸을 고치면 바로 저장 — AI 값 넣기 막음」). 아니면 그대로 두고 커밋 글에 「확인함」.
- [ ] **Step 4:** `npx vitest run tests/unit/screen-ops-*.unit.test.ts tests/unit/*grid*.unit.test.ts` PASS. `cd src/frontend && pnpm -r --filter "./m-*" exec tsc --noEmit` 오류 0.
- [ ] **Step 5:** `ag-data-grid.md` 의 `acceptScreenApply` 설명 고침. 커밋 `feat(grid): 편집 그리드는 AI 값 넣기를 기본으로 받는다`

### Task 6: 채팅창 — buttons·press·addRow 와 확인 카드

**Files:**
- Create: `src/frontend/m-mcm/lib/ai-panel/press-card.ts`
- Modify: `src/frontend/m-mcm/lib/ai-panel/code-runner.ts` (FUNCTIONS·CALL_LIMITS·call·쌓인 값 먼저 넣기)
- Modify: `src/frontend/m-mcm/lib/ai-panel/AiPanelHost.tsx` (`stillValid`, 누른 단추 기록), `screen-text.ts` (단추 목록), `chat-export.ts`
- Test: `src/frontend/m-mcm/lib/ai-panel/press-card.test.ts`, `code-runner.test.ts` (더함), `chat-export.test.ts` (더함)

**Interfaces:**
- Consumes: `session.buttons/findButton/pressButton/addRow` (Task 4)
- Produces:
  ```ts
  // press-card.ts
  pressCardText(input: {
    screen: string; button: { label: string; place: string };
    forms: ScreenFormDescription[];            // 단추와 같은 place 의 폼, 없으면 전부
    aiFilled: ReadonlySet<string>;             // `${gridId}|${column}` — 이번 대화에서 AI가 넣은 칸
    gridEdits: { title: string; rows: number; cells: string[] }[];
    why: string;
  }): string
  // code-runner: FUNCTIONS 에 "buttons","press","addRow". CALL_LIMITS: buttons 10, press 5, addRow 20.
  // deps 에 더함: isTargetActive(): boolean; onPressed?(label: string, at: Date): void
  ```
- 카드 글 모양(설계 §4.4):
  ```
  컬럼 사전 › [저장]
  - 논리명: 설비 상태 코드 ●
  - 표준 물리명: EQP_STAT_CD
  까닭: 새 컬럼을 저장합니다.
  ```
  12줄 넘으면 `- … 외 N칸`. 그리드: `- 목록 「X」 고친 행 N개` 뒤 칸 줄 최대 10.
- `press(name, {row, why})` 흐름(runner):
  1. `session.pending() > 0` 이면 기존 commit 블록(20칸 넘으면 묻기 포함)을 함수 `flushPending()` 로 빼서 먼저 부른다. 거절이면 누르지 않고 throw.
  2. `findButton`. `kind === "confirm"` 이면 `deps.confirm(pressCardText(...))`. [아니요] → throw `사용자가 확인 카드에서 [아니요]를 눌렀습니다. 다시 시도하지 말고 그대로 알리세요.`
  3. 확인 뒤 다시 `findButton(button.id)` 하고 `deps.targetId()` 가 같고 `isTargetActive()` 인지 본다. 아니면 throw `화면이 바뀌어 멈췄습니다. 누르지 않았습니다.`
  4. `pressButton(b, {confirmed: kind==="confirm", stillValid: () => isTargetActive() && deps.targetId() === tab})`. confirm 이면 `onPressed(label, now)`.
- `screenText` 에 「단추:」 줄: `조회 · 신규 · 저장(확인) · 분해 (분해 결과)` 처럼, 막힌 것은 `(막힘)`.
- 대화 내려받기: `AI가 [저장]을 눌렀습니다 — 사용자 확인 12:01`.

- [ ] **Step 1: 실패하는 시험**
  - press-card: `card_lists_form_values_with_ai_mark`, `card_skips_empty_and_caps_12`, `card_lists_grid_edits_capped_10`.
  - code-runner: `press_direct_does_not_ask`, `press_confirm_asks_then_presses`, `press_confirm_no_refuses`, `press_refuses_after_tab_change`(confirm 안에서 targetId 바꿈), `press_flushes_pending_first`(fillCell 뒤 press → 값이 먼저 들어가고 그 다음 run), `press_limit_5`.
  - chat-export: `export_includes_pressed_line`.
- [ ] **Step 2:** `cd src/frontend/m-mcm && npx vitest run lib/ai-panel` → FAIL.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** `npx vitest run lib/ai-panel` PASS, `npx tsc --noEmit` 오류 0.
- [ ] **Step 5:** 커밋 `feat(ai-panel): 단추 누르기와 확인 카드`

### Task 7: 지시문

**Files:**
- Modify: `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/ai/panel/service/AiPanelPrompt.java`
- Test: `src/backend/mcm-core/src/test/java/com/dongkuk/dmes/mcm/ai/panel/service/AiPanelServiceTest.java` (지시문 글 검사 더함)

넣을 줄(뜻을 지키며 기존 문체로):
- `screen.buttons()`: 지금 화면 단추 `{id,label,place,kind,disabled,row}`. kind confirm 은 사람이 확인 카드에서 [확인]해야 눌린다.
- `screen.press(이름, {row, why})`: 단추를 누르고 `{messages}` 를 돌려준다. why 는 확인 카드에 보일 까닭 한 줄. messages 에 error 가 있으면 실패로 알리고 그 글을 그대로 보여 준다. 성공 글이 없고 오류도 없으면 「눌렀지만 결과 글이 없음」으로 알린다.
- `screen.addRow(gridId)`: 그리드에 빈 행을 더한다. 그 뒤 fillCell 로 값을 넣는다.
- 도움말에 「작업 순서」 절이 있으면 help read 로 읽고 그 순서대로 한다. 단계마다 결과를 보고 다음으로 간다.
- 저장·삭제를 부탁받지 않았으면 kind confirm 단추를 누르지 않는다. 값만 넣고 「[저장]을 누를까요?」 라고 묻는다.
- 12-03 「저장은 사람이 누른다」 문장을 지운다.

- [ ] **Step 1:** 시험 `prompt_mentions_press_and_order`: 지시문에 `screen.press(`, `screen.addRow(`, `작업 순서` 가 있고 `저장은 사람` 이 없다.
- [ ] **Step 2:** `cd src/backend && JAVA_HOME=$(/usr/libexec/java_home -v 21) ./gradlew :mcm-core:test --tests '*AiPanelServiceTest*'` → FAIL.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** 같은 명령 PASS.
- [ ] **Step 5:** 커밋 `feat(ai-panel): 단추 누르기·작업 순서 지시문`

### Task 8: 도움말 — 단추 줄과 작업 순서 절

**Files:**
- Create: `scripts/help/lib/button-scan.mjs`
- Modify: `scripts/help/lib/render.mjs` (`renderCard`), `scripts/help/build-help.mjs` (넘기기)
- Modify: `help/screen/mdm/columnMng/user.md`, `help/screen/mdm/termMng/user.md`
- Test: `scripts/help/build-help.test.mjs` (더함)

**Interfaces:**
- Consumes: `src/frontend/shared/src/screen-ops/button-words.json` (Task 1)
- Produces: `buttonsOf(files: string[], read: (f)=>string): { label: string; kind: "direct"|"confirm" }[]` — 화면 소스에서 `label: "X"`(PageLayout·GridPanel 단추 배열)와 `<Button …>X</Button>`(글자만 든 것)를 찾는다. 중복 제거, 소스 순서. kind 는 Task 1 과 같은 규칙(이름·`action: "search"`).
- `renderCard`: 「절:」 앞에 `단추: 조회 · 신규 · 저장(확인) · …` 한 줄. 1 000자 넘으면 낱말보다 먼저가 아니라 **낱말 다음, 다음 화면 다음** 순서로 뺀다(단추 줄은 마지막까지 남김).

작업 순서 절(화면에서 이름을 확인하고 쓴다. 단추 이름은 `[ ]`, 칸은 「 」):
- columnMng `## 작업 순서 — 새 컬럼 만들기`: 1 [신규] 2 「논리명」 입력 3 [분해] 4 분해 결과에 「미등록」 용어가 있으면 그 행 [*** 용어 등록] 또는 용어 관리에서 등록 5 [상세에 적용] 6 「도메인」 고르기 7 [저장] 8 「저장했습니다」 확인.
- termMng `## 작업 순서 — 새 용어 등록`: 실제 단추([등록]·[저장]·[동의어로 확정])를 화면 소스에서 확인해 같은 모양으로 쓴다.

- [ ] **Step 1: 실패하는 시험** — `card_has_button_line`(fixture 화면 소스 → `단추: 조회 · 신규 · 저장(확인)`), `button_line_kept_when_long`.
- [ ] **Step 2:** `node --test scripts/help/build-help.test.mjs` → FAIL.
- [ ] **Step 3:** 구현, user.md 두 개에 절 추가.
- [ ] **Step 4:** `node scripts/help/build-help.mjs` 뒤 `node --test scripts/help/*.test.mjs` PASS, `checks` 의 「화면 소스에서 찾지 못한 이름」 알림 0(두 화면).
- [ ] **Step 5:** 커밋 `feat(help): AI 카드에 단추 줄, 컬럼 사전·용어 관리 작업 순서`

### Task 9: 그리드 순서 바꾸기 (moveRows)

**Files:**
- Modify: `src/frontend/shared/src/screen-ops/types.ts` (`ScreenGridHandle.moveRows?`, `ScreenGridDescription.canReorder`)
- Modify: `src/frontend/shared/src/components/grid/useGridScreenOps.ts`, `AgDataGrid.tsx` (`onRowOrderChange` 넘김)
- Modify: `src/frontend/shared/src/screen-ops/session.ts` (`moveRows`)
- Modify: `src/frontend/m-mcm/lib/ai-panel/code-runner.ts` (FUNCTIONS `moveRows`, CALL_LIMITS 20), `AiPanelPrompt.java` (명령 한 줄)
- Test: `screen-ops-session.unit.test.ts`, `code-runner.test.ts` (더함)

**Interfaces:**
- Produces:
  ```ts
  type ScreenRowPlace = "first" | "last" | { before: string } | { after: string };
  ScreenGridHandle.moveRows?(rowKeys: readonly string[], place: ScreenRowPlace): ScreenArrangeResult; // onRowOrderChange 없으면 없음
  ScreenSession.moveRows(gridId: unknown, rowKeys: unknown, place: unknown): Promise<{ order: string[] }>; // 바뀐 뒤 보이는 행 키 순서(최대 50)
  ```
- 새 순서 = 지금 보이는 행 순서에서 `rowKeys` 를 빼고(받은 순서 유지) 자리에 끼움. `before/after` 대상이 `rowKeys` 안이거나 없으면 실패 `{ok:false, reason}`. 같은 순서면 `onRowOrderChange` 부르지 않음.
- `onRowOrderChange` 는 화면이 `undefined` 로 막을 수 있다(메뉴 관리 `reorderBlockedReason`) → 그때 `moveRows` 없음, 설명 `canReorder:false`.
- 지시문: `screen.moveRows(gridId, [행 키], 자리)`: 행 순서를 바꾼다(저장 안 됨). canReorder 인 그리드만.

- [ ] Step 1 시험: `move_rows_before`, `move_rows_last_keeps_given_order`, `move_rows_target_inside_selection_fails`, `move_rows_absent_without_order_prop`, runner `move_rows_direct_no_confirm`.
- [ ] Step 2 FAIL → Step 3 구현 → Step 4 PASS(shared screen-ops 시험, m-mcm `lib/ai-panel`, `:mcm-core:test --tests '*AiPanelServiceTest*'`).
- [ ] Step 5 `ag-data-grid.md` 「AI 순서 바꾸기」 한 줄. 커밋 `feat(grid): AI 가 행 순서를 바꾼다`

### Task 10: 트리 읽기·고르기·펼치기

**Files:**
- Modify: `src/frontend/shared/src/components/tree/Tree.tsx` (등록), `screen-ops/types.ts`, `store.ts` (`registerTree`), `session.ts`
- Modify: `src/frontend/m-mcm/lib/ai-panel/code-runner.ts`, `screen-text.ts`, `AiPanelPrompt.java`
- Test: `src/frontend/shared/tests/unit/screen-ops-tree.unit.test.ts`, `code-runner.test.ts` (더함)

**Interfaces:**
- Produces:
  ```ts
  interface ScreenTreeNode { id: string; label: string; depth: number; parentId: string | null; expanded: boolean; selected: boolean; hasChildren: boolean }
  interface ScreenTreeHandle { treeId: string; title(): string; nodes(): ScreenTreeNode[]; select?(id: string): void; expand?(id: string, open: boolean): void }
  ScreenOpsStore.registerTree(key, owner, handle): () => void
  ScreenEntry.trees: ReadonlyMap<string, ScreenTreeHandle>
  ScreenDescription.trees: { treeId: string; title: string; nodes: ScreenTreeNode[]; more: number }[] // 펼친 노드까지, 최대 200, 나머지 수 more
  ScreenSession.tree(treeId: unknown): ScreenTreeNode[]           // 전부
  ScreenSession.selectNode(treeId: unknown, id: unknown): Promise<{ grids; forms }>   // openRow 와 같은 모양
  ScreenSession.expandNode(treeId: unknown, id: unknown, open: unknown): { expanded: string[] }
  TreeProps.treeId?: string; TreeProps.title?: string   // 없으면 "main"·가장 가까운 자리 제목(placeTitle)
  ```
- `select` 는 `onSelectedItemsChange(null, id)`, `expand` 는 `onExpandedItemsChange(null, 새 목록)`. 콜백이 없으면 그 조작이 없음. `ScreenFillOff` 안·숨은 트리는 안 올림.
- runner: FUNCTIONS `tree`·`selectNode`·`expandNode`, CALL_LIMITS 10·10·30. `selectNode` 는 `askTouched` 뒤(openRow 와 같다).
- `screenText`: 트리마다 `트리 「메뉴」: 들여쓰기 목록`(펼친 것까지).

- [ ] Step 1 시험: `tree_registers_nodes_with_depth`, `select_node_calls_callback`, `expand_node_adds_and_removes`, `tree_without_select_callback_has_no_select`, `description_caps_200_with_more`, runner `select_node_asks_touched`.
- [ ] Step 2 FAIL → 3 구현 → 4 PASS(+ m-mcm·m-mdm tsc).
- [ ] Step 5 `tree.md`(없으면 만들고 `llms.txt` 색인) 갱신. 커밋 `feat(tree): AI 가 트리를 읽고 고르고 펼친다`

### Task 11: 행을 트리 폴더로 옮기기 (dropRows)

**Files:**
- Modify: `src/frontend/shared/src/components/grid/grid-types.ts:126` (`GridRowDropZone.onDropToNode?`), `useGridScreenOps.ts`, `screen-ops/types.ts`, `session.ts`
- Modify: `src/frontend/m-mcm/page-components/csa/commMenuMng/page.tsx:779-870` (놓기 함수 나누기)
- Modify: `code-runner.ts`, `AiPanelPrompt.java`
- Test: `screen-ops-session.unit.test.ts`, `src/frontend/m-mcm/page-components/csa/commMenuMng/menu-folder.test.ts` 또는 새 `menu-drop.test.ts`, `code-runner.test.ts`

**Interfaces:**
- Produces:
  ```ts
  GridRowDropZone.onDropToNode?: (rows: Record<string, unknown>[], nodeId: string) => void | Promise<void>;
  GridRowDropZone.treeId?: string;               // 놓을 트리(AI 설명용). 없으면 그 자리 안 첫 트리
  ScreenGridHandle.dropRows?(rowKeys: readonly string[], nodeId: string): Promise<ScreenArrangeResult>;
  ScreenGridDescription.dropTo?: string[];       // 놓을 수 있는 treeId
  ScreenSession.dropRows(gridId: unknown, rowKeys: unknown, nodeId: unknown): Promise<{ rowCount: number }>;
  ```
- 메뉴 관리: `handleMenuDropOnTree(rows, e)` → `resolveDropFolder(e)` 로 폴더 id 를 구한 뒤 새 함수 `dropMenusToFolder(rows, folderId)` 를 부른다. 「메뉴에 없는 오브젝트」 도 같게(`dropUnplacedToFolder`). 두 zone 에 `onDropToNode` 로 새 함수를 준다. 막는 규칙(모듈 폴더에 화면 금지 등)은 새 함수 안에 있어 두 길에 똑같이 걸린다.
- 행 키가 없거나 `isRowDraggable` 이 false 인 행이 있으면 실패.
- 지시문: `screen.dropRows(gridId, [행 키], 노드 id)`: 행을 트리 폴더로 옮긴다(저장 안 됨). dropTo 가 있는 그리드만.

- [ ] Step 1 시험: `drop_rows_calls_on_drop_to_node`, `drop_rows_absent_without_handler`, `drop_rows_rejects_non_draggable`, 메뉴 `drop_to_module_folder_blocked_both_paths`.
- [ ] Step 2 FAIL → 3 구현 → 4 PASS(+ m-mcm tsc, 메뉴 관리 기존 시험).
- [ ] Step 5 `ag-data-grid.md` 놓을 자리 절. 커밋 `feat(grid): AI 가 행을 트리 폴더로 옮긴다`

### Task 12: 메뉴 관리 직접 그린 단추 → 공통 Button

**Files:**
- Modify: `src/frontend/m-mcm/page-components/csa/commMenuMng/page.tsx:1412,1877`

- 두 `<button>`(「필드 관리」, OBJECT 「검색」)을 `@dk-oasis/shared/form` `Button` 으로 바꾼다. 모양은 `className`/`style` 로 그대로 둔다. 둘 다 `aiPress="direct"`.
- 다른 m-* 화면은 이번에 손대지 않는다(목록만 결과 문서에 남김: `grep -rn "<button" src/frontend/m-*/pages src/frontend/m-mcm/page-components` 건수).

- [ ] Step 1 시험(register 방식): 메뉴 관리 화면 렌더 시험이 있으면 거기에 `field_button_listed`; 없으면 Task 2 의 shared Button 시험으로 충분하고 손 확인(Task 13)에서 본다.
- [ ] Step 2 구현, m-mcm tsc·메뉴 관리 시험 PASS, 화면 모양 같음(ego-browser 스크린샷 비교).
- [ ] Step 3 커밋 `refactor(commMenuMng): 직접 그린 단추를 공통 Button 으로`

### Task 14: 브라우저 기본 확인 창(window.confirm·alert) 잇기

시나리오 상세 조사(12-04): 사용자 관리·메뉴 관리·역할 그룹 관리 등 10개 파일이 `window.confirm("저장하시겠습니까?")` 를 직접 쓴다. 메시지 버스가 못 보면 확인받은 [저장]도 브라우저 창에서 멈춘다.

**Files:**
- Modify: `src/frontend/shared/src/screen-ops/message-bus.ts` (브라우저 창 잇기 설치 함수)
- Modify: 앱 시작점 한 곳(`src/frontend/shared/src/ui-provider/index.tsx` 의 `MessageProvider` 마운트 때 한 번 설치)
- Test: `src/frontend/shared/tests/unit/screen-ops-message-bus.unit.test.ts` (더함)

**Interfaces:**
- Produces: `installNativeDialogBridge(win: Window = window): () => void` — 한 번만 설치(두 번 불러도 한 번). `win.confirm(msg)` → `screenMessages.note({type:"confirm", text: msg, answer: () => {}})` 가 true 면 **동기로 true 반환**(창 안 띄움), 아니면 원래 `confirm`. `win.alert(msg)` → `note({type:"info", text})` 뒤 원래 `alert`(듣는 중이고 `stillValid` 면 창 없이 넘김 — AI 가 글을 읽음). 되돌리는 함수를 준다.
- 확인 창 자동 답 규칙은 Task 3 과 같다(확인받은 press 하나, 첫 창 하나, until·stillValid).

- [ ] Step 1 시험: `native_confirm_answered_when_armed`(true 반환·창 안 뜸), `native_confirm_falls_through_when_not_armed`(원래 confirm 불림), `native_second_confirm_not_answered`, `native_alert_noted`, `install_twice_once`.
- [ ] Step 2 FAIL → 3 구현 → 4 PASS(shared screen-ops 시험, tsc). `message.md` 한 단락.
- [ ] Step 5 커밋 `feat(screen-ops): 브라우저 확인 창도 AI 확인 흐름에 잇는다`

### Task 15: 그리드 행 체크 (checkRows)

시나리오 #4·#18·#34: 「역할 추가」처럼 체크한 행에 대해 단추가 일한다. AI 가 행을 체크할 명령이 없다.

**Files:**
- Modify: `src/frontend/shared/src/screen-ops/types.ts` (`ScreenGridHandle.checkRows?`, `ScreenGridDescription.checkable`, 행에 `__checked`), `session.ts`, `src/frontend/shared/src/components/grid/useGridScreenOps.ts`
- Modify: `src/frontend/m-mcm/lib/ai-panel/code-runner.ts` (FUNCTIONS `checkRows`, CALL_LIMITS 20), `AiPanelPrompt.java`
- Test: `screen-ops-session.unit.test.ts`, `screen-ops-register.unit.test.ts`(실제 AgDataGrid), `code-runner.test.ts`

**Interfaces:**
- Produces: `ScreenGridHandle.checkRows?(rowKeys: readonly string[], on: boolean, only?: boolean): ScreenArrangeResult` — 사람이 체크 칸을 누른 것과 같은 길(ag-grid 선택 → 그리드의 `onRowSelect`). `only` 면 나머지 체크를 푼다. 체크 칸이 없는 그리드(`selectable` 아님)는 없음. `ScreenSession.checkRows(gridId, rowKeys, on, only?)` → `{ checked: string[] }`(최대 50).
- 저장하지 않으므로 바로 한다. `rows()` 의 행에 `__checked: true` 를 붙여 AI 가 지금 체크를 본다.
- 지시문: `screen.checkRows(gridId, [행 키], true|false, only)`: 행 체크(저장 안 됨). 체크한 행에 일하는 단추 앞에 쓴다.

- [ ] Step 1 시험: `check_rows_calls_on_row_select`, `check_only_clears_others`, `rows_show_checked`, `not_selectable_has_no_check`, runner `check_rows_direct_no_confirm`.
- [ ] Step 2 FAIL → 3 구현 → 4 PASS(shared, m-mcm ai-panel, `:mcm-core:test --tests '*AiPanel*'`). `ag-data-grid.md` 한 줄.
- [ ] Step 5 커밋 `feat(grid): AI 가 행을 체크한다`

### Task 16: 도움말 카드에 목록·입력 이름

사용자 요청(12-04): 「사용자 목록에서 찾아」처럼 목록 이름으로 말하면 AI 가 그 화면과 그 목록을 알아야 한다. 실행 중 화면 설명에는 그리드·폼 제목이 이미 있다. 화면을 열기 전 고르는 도움말 카드에도 넣는다.

**Files:**
- Modify: `scripts/help/lib/button-scan.mjs`(또는 새 `place-scan.mjs`), `scripts/help/lib/render.mjs`, `scripts/help/build-help.mjs`
- Test: `scripts/help/build-help.test.mjs`

**Interfaces:**
- 화면 소스에서 `GridPanel`·`ContentPanel`·`Modal` 의 `title="…"`(글자만)을 모아 카드에 `목록·입력: 사용자 목록 · 보유 역할그룹 · 추가 가능 역할그룹 · 사용자 상세` 한 줄. 줄임 순서는 단추 줄보다 먼저 남기고(이름이 짧고 화면 고르기에 더 쓸모), 넘치면 뒤에서 「외 N개」.
- 지시문(`AiPanelPrompt.java`)에 한 줄: 사용자가 목록·입력 이름을 말하면 화면 설명의 title 이 같은 그리드·폼을 쓴다. 찾기는 그 그리드의 rows() 나 필터로 한다.
- 같은 작업에서 Task 2 의 본문 단추 규칙(`bodyDirect`)을 `button-scan.mjs` 에 맞춘다(Task 8 미러).

- [ ] Step 1 시험: `card_has_place_line`(fixture: GridPanel title 2개·Modal title 1개), `place_line_kept_before_buttons`, `body_button_kind_matches_ts`(같은 표를 TS 시험과 공유하는 JSON fixture 로 두 쪽에서 검사).
- [ ] Step 2 FAIL → 3 구현 → 4 `node scripts/help/build-help.mjs`, `node --test scripts/help/*.test.mjs` PASS, Java AiPanel 시험 PASS.
- [ ] Step 5 커밋 `feat(help): AI 카드에 목록·입력 이름`

### Task 13: 실제 화면 확인·측정 (14~16 뒤에 마지막으로)

**Files:**
- Modify(저장소 밖): `~/project/llm-chat-poc/panel-e2e/` (질문 10개·확인 카드 자동 [확인]·횟수 세기)
- Create: `docs/superpowers/specs/2026-12-04-ai-press-buttons-result.md` (결과)

- [ ] **Step 1:** 시험 PDB: `node scripts/oracle/pdb.mjs` 로 L_MAIN 복제(이름 `L_AIBTN`). 시험 서버 FE 5132·MCM 8120·MDM 8126 을 이 작업 폴더에서 그 PDB로 띄운다(`.run.env` 값은 커밋하지 않음).
- [ ] **Step 2:** ego-browser 로 손 확인: 컬럼 사전에서 「컬럼 '설비 상태 코드'를 만들어 저장해 줘」 → 카드 1번 → [확인] → 「저장했습니다」·DB 행 1개. 탭을 바꾼 뒤 [확인] → 누르지 않음.
  - **사용자 요청 시나리오(12-04):** 시험 목록 1번(사용자 관리 — 기존 사용자를 복사해 새 사용자 추가). 실제 이름·사번은 저장소 밖 시험 파일에만 둔다.
- [ ] **Step 3:** `docs/superpowers/specs/2026-12-04-ai-press-buttons-scenarios.md` 의 46개(업무 말투 시험 포함)를 실제 채팅창(ego-browser, 실모델)에 넣어 판정한다. ❌ 중 공통 부품·도움말(작업 순서 절)·지시문 까닭은 고치고(고칠 때마다 해당 시험 추가) 다시 잰다. 화면 자체 버그는 목록으로 남긴다. 성공 = 결과가 DB와 맞음 + 카드 수가 기대와 같음 + 확인 없이 저장 0건.
- [ ] **Step 4:** 결과 md 에 성공 수·실패 까닭. 기준 제안 46개 중 34개 ✅. 확인 없이 저장 1건이라도 있으면 실패로 보고 멈춘다.
- [ ] **Step 5:** 시험 서버를 PID 로 끄고(`pkill -f` 금지) PDB 지움. 커밋 `docs(ai-panel): 단추 누르기 측정 결과`
