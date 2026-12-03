# AI 채팅창 1차 시험 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development 또는 superpowers:executing-plans. 단계는 체크박스로 관리한다.

**Goal:** 포털 오른쪽 AI 채팅창으로 메뉴 열기·화면 설명·데이터 설명·조회·값 넣기를 하고 시험 화면 두 개에서 확인한다.

**Architecture:** 서버 `aiPanel/step` 은 로컬 AI 를 한 번만 부르는 상태 없는 호출이다. 반복은 브라우저(`m-mcm/lib/ai-panel`)가 돌고, AI 코드는 shared `code-sandbox`(sandbox iframe + Worker)에서, 화면 조작은 shared `screen-ops` 등록소를 거쳐 실행한다.

**Tech Stack:** Spring Boot(mcm-core, OASIS BPMN), React 19·Next(m-mcm), shared(tsup), ag-grid 33 community, vitest, JUnit 5.

**Spec:** docs/superpowers/specs/2026-12-03-ai-chat-panel-design.md

## Global Constraints

- 저장·삭제·확정 함수는 만들지 않는다. 값 넣기는 `acceptScreenApply` 켠 그리드만.
- 제한값: 계산 5초, 실행 60초, `rows` 50,000행, 화면 함수 200번(`search` 5, `open` 2), 값 넣기 500칸(20칸 초과 시 확인), 결과 4,000자, AI 호출 8번/질문, 본문 200KB, 질문 2,000자, 도구 결과 8,000자, 하루 500번.
- 설정 `dmes.ai-panel.enabled` 기본 false, `allowed-users` 비면 아무도 못 씀, `*` 는 모두.
- shared 전역 저장소는 `globalThis` 에 둔다(tsup `splitting:false`). m-mcm 순수 로직 시험은 shared 런타임을 import 하지 않는다.
- 화면 모듈은 `@mantine/*`·`ag-grid-*` 를 import 하지 않는다. 색은 의미 토큰만.
- 브라우저 시험은 사용자 승인 뒤. 커밋은 작업 폴더 브랜치에만, push·머지 안 함.

## Review Focus

- 모델이 깨진 JSON 인자를 보냄 → 빈 코드로 실행하지 않고 오류로 돌려준다(Task 1·6).
- 실행 중 사용자가 탭을 닫음 → 화면 함수가 오류를 주고 반복이 끝난다(Task 3·6).
- 그리드 필터로 숨은 행 → `rows`·`fillCell` 이 건드리지 않는다(Task 4).
- 코드가 값을 예약한 뒤 던짐 → 칸이 하나도 바뀌지 않는다(Task 2·6).
- [멈춤] 뒤 늦게 온 응답 → 버려지고 다음 질문에 섞이지 않는다(Task 6).

## Task 1: 서버 `aiPanel` (mcm-core·mcm/api·m-mcm/proxy.ts)

**Files** — Create `mcm-core/.../mcm/ai/panel/{AiPanelConfig,AiPanelProperties}.java`, `ai/panel/dto/AiPanelRequest.java`, `ai/panel/service/{AiPanelService,AiPanelPrompt}.java`, `mcm/api/src/main/resources/services/roleManagement/aiPanel.bpmn`, 시험 `AiPanelServiceTest`, `AiPanelBpmnActionTest`. Modify `LlmClient`, `LlmOptions`(새), `LlmToolCall`, `LlmJson`, `OpenAiCompatibleLlmClient`, `WidgetChatConfig`(생성자 맞춤), `application.yml`, `EndpointPermissionFilter`, `m-mcm/proxy.ts`, `scripts/perm/gen-obj-perm.mjs --write` 산출물.

**Produces**
- `POST /api/mcm/oasis/aiPanel/info` → `result { enabled, modelLabel, remainingToday }`
- `POST /api/mcm/oasis/aiPanel/step` params `{ turnId, stepNo, pageId, messagesJson }` → `result { text, toolCalls:[{id,name,input,invalid}], finish, thinking, remainingToday }`. `finish` = `stop|tool|truncated`.
- `messagesJson` 원소 `{ role:"user"|"assistant"|"tool", text?, toolCalls?:[{id,name,input}], toolResults?:[{toolCallId, content, error}] }`
- `LlmClient.chat(system, messages, tools, LlmOptions)` 기본 메서드(옵션 무시). `LlmOptions(Boolean thinking)`; null 이면 본문에 아무것도 더하지 않는다.
- `LlmToolCall.invalidArguments()`(원문, 없으면 null).

- [ ] 시험: 끔이 기본이면 본문에 `chat_template_kwargs.enable_thinking=false`; 옵션 없으면 칸이 없음(기존 시험 그대로 통과)
- [ ] 시험: 인자 JSON 이 깨지면 `invalid=true`, 다시 보낼 때 `{}`
- [ ] 시험: `run_code` 연달아 2번 오류 → 켬, 오류 사이에 성공이 끼면 끔, `menu_cli` 오류는 세지 않음
- [ ] 시험: `system` 역할·200KB 초과·질문 2,000자 초과·도구 결과 8,000자 초과·AI 호출 8번 초과·짝이 없는 toolCallId → 거절, AI 를 부르지 않음
- [ ] 시험: `enabled=false`·목록 밖 사용자 → `info.enabled=false`, `step` 거절; `*` 허용
- [ ] 시험: 하루 한도, `length` 끊김 → `finish=truncated`, 도구 호출 비움; AI 오류 → 「AI 서버에 연결할 수 없습니다.」
- [ ] 시험: `LlmClient` 빈은 여전히 `widgetLlmClient` 하나
- [ ] 구현, `node scripts/perm/gen-obj-perm.mjs --write`, `oasis-contract-check` ERROR 0, 커밋

## Task 2: `shared/code-sandbox`

**Files** — Create `shared/src/code-sandbox/{index,host,frame-source,types}.ts`; `tsup.config.ts`, `package.json` exports; Test `shared/tests/unit/code-sandbox.unit.test.ts`.

**Produces**
```ts
export interface SandboxLimits { computeMs: number; totalMs: number; maxCalls: number; maxCallsByName?: Record<string, number>; }
export const SANDBOX_DEFAULT_LIMITS: SandboxLimits; // 5000, 60000, 200, { search: 5, open: 2 }
export type SandboxResult = { ok: true; value: unknown } | { ok: false; error: string; kind: "error" | "timeout" | "limit" | "aborted" | "unavailable" };
export function runInSandbox(code: string, opts: { functions: readonly string[]; call: (name: string, args: unknown[]) => Promise<unknown>; signal?: AbortSignal; limits?: Partial<SandboxLimits>; openChannel?: () => Promise<SandboxChannel> }): Promise<SandboxResult>;
export interface SandboxChannel { post(msg: unknown): void; onMessage(cb: (msg: unknown) => void): void; close(): void; }
```
- [ ] 시험(가짜 channel): 값 돌려줌 / 던짐 → error / 목록 밖 함수 → 함수 오류로 돌아가고 `call` 안 부름 / 계산 시간은 함수 대기 중 멈춤 / 5초 넘으면 timeout 과 close / 호출 수 한도 → limit / abort → aborted / 모양이 틀린 메시지 무시 / 끝난 뒤 메시지 무시
- [ ] 시험: `SANDBOX_FRAME_HTML` 에 `default-src 'none'` CSP 가 있고 `allow-same-origin` 이 어디에도 없다
- [ ] 구현, 커밋

## Task 3: `shared/screen-ops`(등록소 + 세션)

**Files** — Create `shared/src/screen-ops/{types,store,session,hooks,index}.ts`; tsup·exports; Test `shared/tests/unit/screen-ops-session.unit.test.ts`.

**Produces**
```ts
export interface ScreenField { key: string; label: string; valueType: "text"|"select"|"radio"|"date"; options?: {value:string;label:string}[]; dependsOn?: string; settable: boolean; value: string }
export interface ScreenColumn { key: string; label: string; type?: string; editable: boolean; options?: {value:string;label:string}[]; meaning?: string }
export interface ScreenCellChange { gridId: string; rowKey: string; column: string; columnLabel: string; before: unknown; after: unknown }
export interface ScreenSearchHandle { fields(): ScreenField[]; getValue(key: string): string | undefined; setValue(key: string, v: string): void; canSearch: boolean; search(): unknown }
export interface ScreenGridHandle { gridId: string; title(): string; rowKey: string; columns(): ScreenColumn[]; rows(): { rows: Record<string, unknown>[]; hidden: number }; rowCount(): number; loading(): boolean; version(): number; editedCount(): number; acceptsValues(): boolean; checkCell(rowKey: string, column: string, value: unknown): { ok: true; before: unknown; after: unknown; columnLabel: string } | { ok: false; reason: string }; setCell(rowKey: string, column: string, value: unknown): boolean; getCell(rowKey: string, column: string): unknown }
export const screenOpsStore: { registerSearch(key, owner, h): () => void; registerGrid(key, owner, h): () => void; setLimited(key, owner, on: boolean): void; get(key): ScreenEntry | null }
export interface ScreenEntry { searches: ScreenSearchHandle[]; grids: Map<string, ScreenGridHandle>; limited: boolean }
export function createScreenSession(getEntry: () => ScreenEntry | null, deps?: { sleep?, now? }): ScreenSession
export interface ScreenSession { describe(): ScreenDescription | null; editedCount(): number; setCond(values: Record<string, unknown>): Promise<Record<string,string>>; search(): Promise<{ state: "완료"|"변화 없음"|"시간 초과"; grids: { gridId: string; count: number }[]; limited: boolean }>; rows(gridId?: string): { rows; hidden: number; limited: boolean }; fillCell(gridId, rowKey, column, value): void; pending(): number; commit(): { applied: ScreenCellChange[]; skipped: { rowKey; column; reason }[] }; discard(): void; undo(changes: ScreenCellChange[]): { undone: number; skipped: number } }
export function useScreenLimited(on: boolean): void
```
- [ ] 시험: 없는 키·선택지 밖 값·`settable:false` 거절(쓸 수 있는 값 안내) / `dependsOn` 순서 / 반영 안 되면 오류 / `search` 세 가지 끝 판정 / 조회 중 거절 / `rows` 50,000 초과 오류 / `fillCell` 500칸 초과 오류 / `commit` 이 안 되는 칸을 skipped / `undo` 는 사람이 다시 고친 칸을 건너뜀 / entry 가 null 이면 「화면이 닫혔습니다」 / `gridId` 생략은 그리드가 하나일 때만
- [ ] 시험: 등록소 — 같은 gridId 는 `main#2`, 해제, 한 탭의 limited 는 하나라도 true 면 true
- [ ] 구현, 커밋

## Task 4: SearchArea·AgDataGrid·GridLimitNotice 등록

**Files** — Modify `layout/search-defaults/area.ts`(`SearchDefaultsFieldInfo.custom?: boolean`), `layout/SearchField.tsx`(custom=children), `layout/SearchArea.tsx`, `components/grid/AgDataGrid.tsx`, `components/grid/GridLimitNotice.tsx`; Create `components/grid/useGridScreenOps.ts`; Test `shared/tests/unit/screen-ops-register.unit.test.ts`(jsdom).

**Consumes** Task 3. **Produces** 화면을 열면 `screenOpsStore.get(tabId)` 에 검색 영역과 그리드가 보인다.
- [ ] 시험: SearchArea 가 등록되고 최신 `onSearch` 를 부르며 `emitSearch` 도 부른다 / children 칸은 `settable:false` / 언마운트 해제 / 포털 밖(pageId·tabId 없음) 등록 안 함
- [ ] 시험: 그리드 — 보이는 행만(빠른 필터 적용), 고정 합계 행 제외, 편집 불가·숨은 열·선택지 밖 거절, `setCell` 이 `onCellValueChanged` 를 부름, 되돌리면 `editedCount` 0, `loading` 끝나면 0
- [ ] 시험: 등록이 렌더 횟수를 늘리지 않는다(기존 성능 시험 통과)
- [ ] 구현, 기존 grid·search 시험 전부 통과, 커밋

## Task 5: `PortalShell.sidePanel` + `shared/chat-panel`

**Files** — Modify `portal-shell/portal-shell.tsx`·`portal-shell.css`; Create `components/chat-panel/{ChatPanel.tsx,ChatText.tsx,chat-text.ts,index.ts}`; tsup·exports; Test `portal-shell-side-panel.unit.test.ts`, `chat-panel.unit.test.ts`; 스킬 문서 `chat-panel.md`·`code-sandbox.md`·`screen-ops.md`, `ui_docs.mjs` 분류, Part B §1 표.

**Produces**
```ts
export interface PortalShellSidePanelTab { id: string; pageId: string; title: string; loading: boolean }
export interface PortalShellSidePanel { label: string; open: boolean; onToggle: () => void; render: (ctx: { activeTabId: string | null; tabs: PortalShellSidePanelTab[] }) => ReactNode }
export interface ChatPanelItem { id: string; kind: "user"|"assistant"|"status"|"error"|"changes"|"code"; text?: string; changes?: { label: string; before: string; after: string }[]; undone?: boolean }
export function ChatPanel(props: { title: string; subtitle?: string; items: ChatPanelItem[]; busyText?: string | null; confirm?: { text: string; onYes(): void; onNo(): void } | null; width: number; onWidthChange(w: number): void; onSend(text: string): void; onStop(): void; onNew(): void; onClose(): void; onUndo(id: string): void; maxLength?: number }): JSX.Element
```
- [ ] 시험: `sidePanel` 없으면 DOM 이 전과 같다 / 있으면 본문 세 번째 칸, 닫으면 `display:none` 으로 남음 / 탭 전체 화면이면 숨김
- [ ] 시험: Enter 보내기·Shift+Enter 줄바꿈·한글 조합 중 무시·빈 글 막기·2,000자 / busy 중 [멈춤] / 확인 카드 / 되돌리기 / `<img>`·링크가 글자로 보임, 굵게·목록·표만 그림
- [ ] 구현, `U coverage`·`U check-examples`, 커밋

## Task 6: m-mcm 연결

**Files** — Create `m-mcm/lib/ai-panel/{menu-cli,agent-loop,api,types}.ts`, `page-help.ts`, `AiPanelHost.tsx`, `use-ai-panel.ts`; 시험 `menu-cli.test.ts`, `agent-loop.test.ts`; Modify `app/portal/page.tsx`.

**Produces**
```ts
export function runMenuCommand(cmd: string, deps: { items: PortalShellMenuItem[]; allowed: ReadonlySet<string>; help(pageId): string | null; open(pageId): Promise<string> }): Promise<string>
export async function runTurn(q: string, deps: TurnDeps): Promise<TurnOutcome> // step·runCode·runMenu·describe·confirm·signal 주입
```
- [ ] 시험: 메뉴 명령(list·find·help·open, 없는 화면, 권한 없는 화면, 같은 이름 여럿)
- [ ] 시험: 반복(글 → 끝, 도구 → 결과 → 글, 8번에서 멈춤, 깨진 인자 → 오류 결과, 실행 오류 → `error:true`, 결과 4,000자 자르기, abort 뒤 응답 버림, 코드가 던지면 `discard`, 20칸 초과 확인·거절, 고친 값 있으면 첫 `setCond`/`search` 전에 한 번 확인, 지난 대화는 최근 10번 글 + 최근 3번 코드·결과)
- [ ] 구현, lint·tsc, 커밋

## Task 7: 시험 화면 준비

**Files** — Modify `m-mls/pages/lsi/_data/m30-mock-data.ts`(`M30_CONSUMPTION_ROWS` 를 400행으로), `subMatConsumeInq/page.tsx`(`acceptScreenApply`), `m-mdm/pages/dmd/dataItemMng/page.tsx`(`acceptScreenApply`·`useScreenLimited`).
- [ ] 60행은 그대로 두고 뒤에 결정적 생성 340행(2026-09-01~11-30, 소모구분·품목·판정사유 섞음, 문서번호 겹침 없음, 업체명은 가상). 합계 상수도 맞춘다
- [ ] 같은 예시를 쓰는 다른 화면 영향 확인, 모듈 시험·lint, 커밋

## Task 8: 확인

- [ ] shared·m-mcm·m-mls·m-mdm 단위 시험, lint, build, audit 두 개
- [ ] mcm-core·mcm/api 시험
- [ ] 새 리뷰어가 브랜치 전체를 본다(안전 경계 중심). 지적 반영
- [ ] 실제 모델로 도는 시험(브라우저 없이 `agent-loop` + 실제 화면 흉내)으로 지시문 확인 → 사용자에게 브라우저 시험 승인 요청
