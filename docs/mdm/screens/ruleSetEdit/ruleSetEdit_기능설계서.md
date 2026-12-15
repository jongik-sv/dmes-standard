---
screenId: ruleSetEdit
asIsId: 해당 없음 (As-Is 레거시 없음 — 06 설계 문서 기반 신규 화면)
moduleId: mdm
moduleGroup: dme
작성일: 2026-09-26
개정일: 2026-10-06 (세트 탭·룰 세트 노드(SET)·디버거 안으로 들어가기 — 하위 세트 호출)
작성자: Agent
---

# mdm — 룰 세트 편집 기능설계서

> **2026-09-30 개정(룰 세트 흐름도 2단계)**: 룰 목록 그리드 자리가 React Flow 캔버스로 바뀌었다. 분기(IF·병렬)를 그려 저장하고, 저장 전 흐름을
> 서버에서 기록 실행해 노드 단위로 따라가는 디버거가 붙었다. 스펙 `docs/superpowers/specs/2026-09-29-rule-set-flow-design.md` §7·§8, 결정 D-111~D-117.

> **2026-09-30 개정(룰 세트 흐름도 3단계)**: 캔버스 편집기에 끌어 놓기·[+]·되돌리기·우클릭 메뉴·복사·분기 편집·선 경로 편집·찾기·접기를 더하고,
> 아래 패널의 시뮬레이션 탭을 [보기][편집][디버그] 세 모드 가운데 **디버그 모드**로 옮겼다(단계 실행·중단점·조사식·식 즉석 평가·테스트 케이스·실행 비교).
> 옛 시뮬레이션 탭과 오른쪽 「실행 결과」 탭은 없어졌다(설명도 지웠다). 스펙 `docs/superpowers/specs/2026-09-30-rule-set-flow-editor-debugger-design.md`, 결정 D-118~D-123.
> 이 문서에서 「3단계 P-D n」은 3단계 계획의 편차 번호이고, 앞에 「3단계」가 없는 P-D n 은 2단계 계획의 편차 번호다(번호가 겹친다). 이 문서는 구현된 동작을 기준으로 적는다 — 스펙과 다른 곳은 §11 N-25 에 모았다.

> **2026-10-06 개정(룰 세트 하위 세트 호출)**: 한 화면 안에 **세트 탭**(최대 8개)을 두어 세트를 여러 개 연다. 흐름에 **룰 세트 노드(SET)** 를 놓아 확정된 다른 세트를 부르고,
> 디버거는 하위 세트 안으로 들어가 따라간다. 스펙 `docs/superpowers/specs/2026-10-01-rule-set-flow-subset-call-design.md` §9~§12, 결정 D-135, 구현 기록 `docs/rule-set-subset/progress-ui.md`(ui:7·ui:5t·ui:8·ui:9).
> 아래 §2.1(세트 탭)·§3.2 SET 행·§5.7(룰 세트 노드)·§5.8(디버거 안으로 들어가기)·§11 N-33~N-35 가 이 개정 내용이다.

> **인용 정본 예외 (DEC-001 선례 준용, TSK-08-02 `ruleEdit` 선례)**: 본 화면은 **As-Is 레거시가 없는 신규 화면**이라
> 분석리포트가 없고 5종 설계 산출물 게이트가 성립하지 않는다. 5종을 **기능설계서 1종**으로 줄여 쓴다. 표는 원천 설계
> (`docs/mdm/design/basic/06-business-rule.md`)와 선행 Design 산출물(`docs/mdm/tasks/TSK-08-06/design.md`)을 근거로 삼는다.
>
> **Frontend 개발 연계 값** (§1.2 정본) — mesModule `m-mdm` / moduleGroup `dme` / pageName `ruleSetEdit` /
> pageId `ruleSetEdit` / 페이지 유형 `B` / tsup entry key `pages/dme/ruleSetEdit/page`

## 1. 화면 개요

### 1.1 업무/설계 측면

| 항목 | 내용 |
|---|---|
| 화면명 | 룰 세트 편집 |
| 화면 식별자 | `ruleSetEdit` |
| 모듈 | `mdm`(마루 MDM) / moduleGroup `dme`(업무기준) |
| 화면 목적 | 세트 하나를 골라 **흐름도 캔버스**에서 룰 박스와 분기(IF·병렬)를 그려 편집하고, 흐름이 바뀔 때마다 세트 입출력 표·세트 검사를 화면에서 즉시 다시 계산한다. 저장하면 서버가 같은 검사를 다시 돌리고, 거부(순환·순서·없는 룰·흐름 구조 오류 등)가 있어도 DRAFT 는 저장해 검사 결과를 응답에 싣는다(2026-10-06 사용자 결정 — 확정·되살리기만 거부로 막는다). 3단계 편집기는 끌어 놓기·선 위 [+]·되돌리기·우클릭 메뉴·복사 붙여넣기·분기 바꾸기·풀기·선 경로 편집·찾기·블록 접기를 준다. 저장하지 않은 흐름을 레코드 하나로 서버에서 기록 실행해 노드를 한 단계씩 따라가 보는 **디버그 모드**(단계 실행·중단점·조사식·식 즉석 평가·테스트 케이스·실행 비교)가 있다. 폐기·되살리기도 이 화면에서 한다 |
| 주요 사용자 | 담당자(`MDM_STEWARD`, 조회·편집·디버거 실행·테스트 케이스 저장) / 표준 관리자(`MDM_STD_ADMIN`, 조회만 — 디버그 모드에는 들어가 볼 수 있으나 실행·케이스 실행·식 평가·케이스 저장은 못 한다, 2단계 P-D3·3단계 P-D1·P-D2) |
| 접근 경로 | 포털 → 마루 MDM > 업무기준 > 룰 세트 편집, 룰 세트(`ruleSetMng`) 등록 성공·세트 ID 링크 |

근거: 06:756 「화면」 룰 세트 편집, 06:766 폐기 확인, 06:1092 저장 시 검사, 06:1110-1122 구성 지침, 시안 H:309-336, TSK-08-06 design §6.2~§6.6·§6.9·§6.10, 수용 기준 3·4·5. 2단계: 스펙 §7(캔버스)·§8(디버거)·§9.1, 결정 D-111~D-117. 3단계: 스펙 2026-09-30 §3(편집기)·§4(디버거), 결정 D-118~D-123.

### 1.2 Frontend 개발 연계 값

| 항목 | 값 | 근거 / 룰 |
|---|---|---|
| moduleId / moduleGroup | `mdm` / `dme` | `docs/mdm/screens/README.md`, design D1 |
| mesModule | `m-mdm` | 01 A.4.5 |
| 화면식별자 (screenId) = pageName = serviceId = OBJECT_ID | `ruleSetEdit` | design I17 |
| 페이지 유형 | `B`(상단 고르기 + 툴바 + 왼쪽 패널·캔버스·오른쪽 패널·아래 패널 분할) | 08-02 `ruleEdit` 골격(그 기능설계서에는 유형 칸이 없어 조회+상세 계열 `B` 로 둔다) |
| 주요 API path (UI→BFF) | `POST /api/mdm/oasis/ruleSetEdit/{action}` | design §6.12 |
| 주요 API path (BFF→BE) | `POST /oasis/ruleSetEdit/{action}` | 상동 |
| Frontend 파일 | `m-mdm/pages/dme/ruleSetEdit/` 아래 — `page.tsx`, `api.ts`, `types.ts`, `links.ts`, 순수 모듈 `set-model.ts`(목록 함수는 코퍼스 동치 테스트용, `flowIo`·`flowChecks`)·`flow-model.ts`(파싱·구조 검사)·`flow-edit.ts`(편집 연산 — 3단계에 `moveNode`·`replaceRule`·`copyFragment`·`pasteFragment`·`duplicateNode`·`changeSplitKind`·`dissolveSplit`·`reorderBranches` 추가)·`flow-layout.ts`(dagre 배치)·`flow-vars.ts`(변수 칩·검사 표시·가장 가까운 선·끌기 대상 선)·`trace-view.ts`(기록 해석·`debugOverlay`), 상태 `state/{useRuleSetEdit,edit-history,useEditActions,useDragActions,useFind,useCollapse}.ts`, 캔버스 `canvas/{FlowCanvas,FlowToolbar,ToolButton,FlowPalette,RulePanel,RuleSearchModal,ContextMenu,context-menu,shortcuts,collapse,route-path,snap,nodes,overlay,react-flow}` 와 우클릭 메뉴 제공자 `canvas/menus/{index,edit-menu,collapse-menu,debug-menu,view-menu}`, 패널 `panels/{SetPanel,PropertyPanel,ChecksPanel,BottomPanel}`, 카드 `cards/{SetIoTables,GuideCard}`, 디버거 `debugger/{DebugToolbar,DebugInputs,InputForm,VariablePanel,TestCasePanel,CaseEditModal,ValuesTab,ValueTable,RunCompare,SimWarnings,TraceDetail,useSimulation,useTestCases,useExprEval,debug-model,expr-eval,local-store}`, 스타일 `rsf-styles.ts`·`styles/{base,collapse,debug,drag,menu,props,route,space,label,snap,connect}.ts`(TS 문자열 + `<style href precedence>`, 로컬 `.css` import 없음 — Local-Rules §17). 선 경로 편집(C14)의 순수 계산(둥근 꺾은선 경로·가운데 점·점 더하기)은 `canvas/route-path.ts`, 손잡이 스타일은 `styles/route.ts` 에 있다. 끌 때 맞춤 안내선·스냅(G1)의 순수 계산(`snapMove`, 맞은 대상 ID 까지 돌려주는 `snapHitIn`)은 `canvas/snap.ts`, 안내선 스타일은 `styles/snap.ts` 에 있다. 네 변 잇기(C1)의 연결점은 `canvas/nodes.tsx`(`handlesOf`·`LinkHandles`), 잇기 규칙 `linkAllowed`·선 [+] 자리 `addSpot`(FF U1) 은 `canvas/FlowCanvas.tsx`, 모양은 `styles/connect.ts` 에 있다 | 2단계 계획 Task 5~11, 3단계 계획 Task 0~12·15. 1단계 목록 카드(`RuleSetCard`·`RuleListGrid`)는 삭제(D-113), 2단계 `SimulationPanel`·`TraceStepper`·시뮬레이션 탭은 삭제(D-118) |
| tsup entry key | `pages/dme/ruleSetEdit/page` | `m-mdm/tsup.config.ts` |
| action 어휘 | `search`·`view`(READ), `save`·`delete`(`target` = `SET`(폐기)·`VERSION`(DRAFT 삭제)·`CONFIRM`(확정취소))·`restore`(되살리기)·`copy`(새 버전 major/minor)·`lock`·`unlock`·`handover`(D-144 2단계, 새 동사 없이 ADR-0002 권한 어휘를 쓴다)·`validate`(조건식 IO)·`execute`(기록 실행 = 디버거)(EDIT). 서비스 메서드는 `validate`→`condIo`, `execute`→`simulate`. **3단계는 새 action 동사를 만들지 않고 칸만 더한다**(ADR-0003 D5 16단어): `save` 의 `part=CASE`(테스트 케이스 저장, 삭제는 `caseDeleted=true`), `view` 응답의 `cases`(케이스 목록), `validate` 의 `exprText`(식 파싱만 — 응답 `expr`), `execute` 의 `runCases`·`caseIds`·`setId`(저장된 케이스 일괄 실행 — 응답 `cases`, `trace` 는 null). **4단계도 칸만 더한다**: `execute` 의 `editsJson`(고친 값을 끼워 처음부터 다시 실행 — 응답 `trace.edits`, `runCases` 면 읽지 않는다) | design §6.12·I17, 2단계 P5·P-D2, D-112, 3단계 P-D1·P-D12, D-120·D-122, 4단계 spec §2.3 |
| 메뉴 계층 | 마루 MDM(`mdm`) > 업무기준(`dme`) > 룰 세트 편집(`ruleSetEdit`, seq 005, fullSeq 5050500) | `DataInitializer.seedMdmRuleSetMenus()`, design D12 |
| 화면 간 파라미터 | `useMdmPageParams("dme/ruleSetEdit", tabId, p => open(p.setId))` | design I22 |

## 2. 화면 영역 정의

화면은 위에서 아래로 툴바 한 줄(세트 고르기 + 흐름 툴바, 디버그 모드면 그 아래 디버그 툴바 한 줄이 더 붙는다) → (왼쪽 패널 | 캔버스 | 오른쪽 패널) → 아래 패널이다. 툴바 단추는 모두 아이콘 단추이고 이름·단축키·꺼진 이유는 단추 아래 즉시 툴팁(`data-tip`)으로 보인다(2026-10-01 한 줄 툴바). 분할선은 끌어 크기를 바꾼다(`ContentBody resizable`, 저장 키 `mdm.dme.ruleSetEdit`·`.main`). 오른쪽 패널(360)은 늘 두고, 왼쪽 패널(280)은 디버그 모드에서만 둔다(너비는 key 로 기억한다 — 디버그로 돌아오면 사용자가 끈 너비 그대로다). 아래 패널 기본 높이는 280 이다.
오른쪽 패널은 계획의 `ResizableFormPanel` 대신 `ContentBody resizable` + `ContentPanel width=360` 이다(FrontEnd Part B §4-3 이 신규 화면의 `ResizableFormPanel` 사용을 금지한다).

> **2026-10-01 개정(노드 찾기 위젯)**: 툴바의 찾기 칸·[다음]·건수를 캔버스 오른쪽 위에 떠 있는 찾기 위젯(VS Code·Monaco 방식, `flow-find-widget`)으로 옮기고
> 툴바에는 위젯을 여는 [노드 찾기](`flow-find-open`) 단추만 남겼다. 위젯에 대소문자 구분·단어 단위·정규식 옵션과 [이전] 을 더했다(B-019·§5.4). 같은 때 툴바 아이콘 단추를 26×26 정사각형으로 줄였다(A-TOOL).

모드는 툴바의 [보기][편집][디버그] 셋이다. 세트를 열면 보기 모드다. 배치는 모드마다 다르다.

```
[보기]
┌ 툴바 한 줄: 세트 고르기 · 세트(ID·이름·상태) · [보기][편집][디버그] · 되돌리기 · [노드 찾기] · [?] · 정렬·맞춤·변수·미니맵 · 폐기·저장 ┐
├ 가운데: 캔버스 ──────────────────────────────────────────┬ 오른쪽: 세트 패널 / 속성 ────┤
│ 왼쪽 위 도구 상자([손][영역 선택]), 노드·선·메모·그룹,      │ 선택 없음 = 세트 패널         │
│ 접힌 블록, 오른쪽 위 찾기 위젯(열었을 때)·미니맵,          │
│ 오른쪽 아래 확대 막대                                      │ 선택 있음 = 속성(읽기 전용)   │
│                                                            │ 아래: 룰 목록(찾기·목록)      │
├────────────────────────────────────────────────────────────┴──────────────────────────────┤
│ 아래 패널: [검사 결과 n]                                                           │
└────────────────────────────────────────────────────────────────────────────────┘

[편집]  도구 상자에 [공간]·구분선·요소 다섯(룰·IF·병렬·메모·그룹)이 더해지고 목록 줄은 캔버스 선 위로 끌 수 있다. 오른쪽 속성은 고칠 수 있다. 캔버스는 끌기·[+]·우클릭 편집이 켜진다.

[디버그]
┌ 흐름 툴바 ─────────────────────────────────────────────────────────────────────┐
├ 디버그 툴바: [계속][한 단계][이전][여기까지][처음부터][끝까지][중지](아이콘) · 3/7 r2 실행 전 · 지난 흐름 기준 ┤
├ 왼쪽: 입력 ───────┬ 가운데: 캔버스 ────────────────┬ 오른쪽: 변수 ───────────────┤
│ 판정 시각          │ 실행한 노드: 초록·순번         │ 조사식(고정 변수)            │
│ 입력 변수 폼       │ 지금 노드: 굵은 테두리         │ 변수 표(커서 자리 전체,      │
│ [JSON 붙여넣기]▾   │ 다음 노드: 점선                │  바뀐 값 강조·새 배지)       │
│ 최근 입력 ▾        │ 아직 안 탄 노드: 회색          │ 노드 상세(선택 노드)         │
│ 테스트 케이스      │ 중단점: 노드 왼쪽 빨간 점      │ 식 평가                      │
│ (목록·모두 실행)   │ 접힌 블록: "안쪽 실행 k개"     │                              │
├───────────────────┴────────────────────────────────┴─────────────────────────────┤
│ 아래 패널: [값 표(변수×단계)] [실행 비교] [검사 결과 n]                              │
└────────────────────────────────────────────────────────────────────────────────┘
```

- 디버그 모드에서는 캔버스를 고칠 수 없다(끌기·연결·[+]·삭제·붙여넣기·편집 메뉴 항목 없음). 흐름을 고치려면 편집 모드로 돌아간다. 입력값·중단점·조사식·기록은 모드를 오가도 유지한다(훅이 page 에 있다).
- 디버그 모드에서는 속성 패널 자리에 변수 패널이 오므로 노드를 눌러도 속성이 아니라 노드 상세가 보인다. 속성을 보려면 보기·편집 모드로 간다.
- 디버그 모드에 들어가면 [변수 흐름]이 꺼져 있을 때 마지막으로 쓴 켜진 표시(ID·이름, 처음이면 ID)로 켜고, 나오면 들어가기 전 값으로 돌린다(3단계 P-D16, V1). 이 자동 전환은 브라우저 저장소에 쓰지 않는다. 아래 패널은 모드를 바꿀 때 그 모드의 첫 탭(디버그 = 값 표, 그 밖 = 검사 결과)으로 간다.
- 디버그 툴바는 세트 툴바 아래 둘째 줄이다(3단계 P-D22 — 한 줄에 단추가 넘친다). 스펙 §4.1 그림은 한 줄로 그렸다.

| 영역ID | 영역명 | 설명 |
|---|---|---|
| `A-TOP` | 세트 고르기(`set-edit-topbar`, 흐름 툴바 줄 맨 앞 — 세트를 열기 전에는 이것만 있는 줄) | 세트 ID·세트명 검색(`set-pick-keyword`, 라벨 없이 placeholder) + 찾기 → 칸 아래 드롭다운 후보(`set-pick-list` 안 `set-pick-{setId}`, 룰 화면 룰 고르기와 같은 `IdPicker` — ↑↓·Enter·Esc, 20건이면 좁혀 검색 안내), 현재 세트(`set-edit-current`, `ID · 세트명` — 세트를 열면 흐름 툴바의 세트 머리가 되고 길면 말줄임, 전체는 title). 고르기 전에는 "세트를 골라 편집한다. 새 세트는 룰 세트 화면에서 등록한다"(`set-edit-empty`) |
| `A-VER` | 버전 줄(`set-ver-row`, D-144 2단계) | 버전 고르기(`set-ver-select`, `v1.000 (DRAFT)` 형식 — 기본은 내 DRAFT, 없으면 지금 적용 중인 RELEASED, 없으면 가장 큰 버전) · 상태 배지(`VersionStatusBadge`) · 소유자 배지(`DraftLockBadge`) · 읽기 전용 배지(`set-ver-readonly`, 새 버전을 만들 수 있고 내 DRAFT 가 없으면 "고치려면 새 버전을 만든다" 를 붙인다) · 공통 버전 버튼(`VersionActionBar`): 새 버전(major)(`set-ver-new-major`)·새 버전(minor)(`set-ver-new-minor`)·삭제(`set-ver-delete`)·확정(`set-ver-confirm` → `dme/ruleSetConfirm`)·확정취소(`set-ver-cancel-confirm`)·선점(`set-ver-lock`)·해제(`set-ver-unlock`)·넘기기(`set-ver-handover`, 받는 사람 입력 칸 `set-ver-handover-to` 가 비면 꺼진다). 지금 고른 버전 말고 지금 적용 중인 버전보다 뒤에 적용될 RELEASED(예약 버전)가 있으면 예약 배지(`set-ver-reserved`, 예: `예약 v1.001`)가 뜬다. 저장하지 않은 변경·자동 저장·불러오는 중에는 모두 꺼진다 |
| `A-TOOL` | 흐름 툴바(`flow-toolbar`) | 아이콘 단추 줄(`ToolButton` — `aria-label` 이 단추 이름, 툴팁은 감싼 `span.rsf-tip[data-tip]`, `title` 없음. 단추는 26×26 정사각형·아이콘 14px로 디버그 툴바·찾기 위젯과 같은 크기다). 세트 고르기(A-TOP) · 세트 ID(`set-card-id`, `set-edit-current` 안)·세트 상태 배지(`set-status` — 부모 상태 CREATED·INUSE·DEPRECATED, 선택 버전의 상태는 A-VER 의 `VersionStatusBadge` 가 보인다. title "세트 상태 — 저장은 내 DRAFT 버전에 쓰고, 확정해야 적용된다")·선택 버전 행의 row_version(`set-row-version`) · [보기](`flow-mode-view`)/[편집](`flow-mode-edit`)/[디버그](`flow-mode-debug`) · [되돌리기](`flow-undo`)·[다시 하기](`flow-redo`) · [노드 찾기](`flow-find-open`, 돋보기 — 캔버스 오른쪽 위 찾기 위젯을 연다, 툴팁 "노드 찾기 (⌘F)"/"(Ctrl+F)", 위젯이 열려 있으면 `aria-expanded`)·[?] 단축키 도움말(`flow-help`→`flow-help-panel`) · [자동 정렬](`flow-auto-layout`, 편집 모드만 켜진다)·[화면 맞춤](`flow-fit`)·[표시](`flow-var-toggle`, 끔·ID·이름 세 상태 — `data-mode`, 끔이 아니면 `aria-pressed`, 상태마다 아이콘이 다르고 aria-label 이 "표시: 끔/ID/이름")·[미니맵](`flow-minimap-toggle`, `aria-pressed`) · [세트 저장](`set-save`)·[폐기](`set-deprecate`)→[폐기 확인](`set-deprecate-confirm`)/[취소](`set-deprecate-cancel`)·[되살리기](`set-restore`)·[다시 불러오기](`set-reload`, MDM001 뒤에만) · 메시지 줄(`set-message`) |
| `A-DBG` | 디버그 툴바(`dbg-toolbar`, 디버그 모드만) | 아이콘 단추(이름·단축키·꺼진 이유는 툴팁) [계속](`dbg-continue`)·[한 단계](`dbg-step`)·[이전](`dbg-step-back`)·[여기까지](`dbg-run-to`)·[처음부터](`dbg-restart`)·[끝까지](`dbg-finish`)·[중지](`dbg-stop`) · 상태 문구(`dbg-status`, `data-end` = idle·running·done·error) · 낡은 기록 배지(`dbg-stale`) · 알림(`dbg-notice`, `data-kind` = notice·error) |
| `A-LEFT` | 왼쪽 패널 | 디버그 모드만 = **입력 패널**(`dbg-inputs`, 3단계 P-D10). 보기·편집 모드는 왼쪽 칸이 없다(4단계 P1) (D-128) |
| `A-TOOLBOX` | 도구 상자(`flow-toolbox`) | 캔버스 안 왼쪽 위(12px) 세로 막대. 도구 [손](`flow-tool-hand`)·[영역 선택](`flow-tool-select`)·[공간](`flow-space-tool`, 편집만) — 한 번에 하나, `aria-pressed`. 구분선 아래 요소(`flow-palette` — `flow-add-*`, 편집만). 아이콘만, 이름은 오른쪽 툴팁·`aria-label`. 기본 도구 = 편집 [영역 선택]·보기·디버그 [손], Esc·모드 바꾸기·다른 세트 열기로 기본 도구로 돌아간다. 저장하지 않는다 (D-128) |
| `A-CANVAS` | 흐름도 캔버스(`flow-canvas`) | React Flow. 노드·선·메모·그룹 틀. 표시 내용은 §3.2. 오른쪽 아래 확대 막대(`Controls` — 확대·축소·화면 맞춤, 잠금 단추 없음), 오른쪽 위 미니맵. 찾기 위젯(`flow-find-widget`, B-019)은 감싸개 안 오른쪽 위에 뜨고, 열려 있는 동안 감싸개의 `data-find-open` 으로 미니맵을 위젯 아래로 내려 겹치지 않는다. 캔버스 감싸개(`rsf-canvas-host`)가 단축키(§5.4)를 받고(되돌리기·다시 하기만 편집 모드에서 캔버스 밖에서도 받는다 — 입력 칸·대화 상자·메뉴 안 제외, 화면이 숨으면 받지 않는다, D-131) 우클릭·[+] 메뉴(`flow-menu`, §5.5)를 안에 띄운다 |
| `A-PROPS` | 오른쪽 패널(`flow-props`) | 보기·편집 = **머리글**(`flow-panel-header` — 종류 아이콘·종류 이름 `flow-panel-kind`·이름 `flow-panel-name`) + **접는 섹션**(`flow-section-{id}`, 머리 `flow-section-{id}-head` `aria-expanded`, 여러 개 함께 펼침, 펼침 상태는 종류별로 화면 메모리에만 두고 저장하지 않는다). 섹션 목록은 4단계 계획 Task 8 의 섹션 표 그대로 — 세트(고른 것 없음): 기본 정보·세트 입출력·구성 지침·룰 목록, 룰: 룰 정보·입력 변수 N개·결과 변수 N개, IF·병렬: 분기·갈래 N개, 시작·끝·합류: 설명, 메모: 메모, 그룹: 그룹·구성 노드 N개. 속성 패널 testid 는 그대로다 — 세트 패널 `flow-prop-set`(세트명 `set-name`·설명 `set-desc`·세트 입출력 표 `set-io-*`·구성 지침 `set-guide-*`), 룰 노드 `flow-prop-rule`, IF `flow-prop-if`, 병렬 `flow-prop-par`, 시작·끝·합류 `flow-prop-node`, 메모 `flow-prop-note`, 그룹 `flow-prop-group`. 세트 패널로 돌아가려면 캔버스 빈 곳을 누른다. **룰 목록 섹션**(`rules`): 편집 모드에서 룰 노드를 고르면 「룰 지정」(맨 위, 줄마다 [지정] `flow-rule-assign-{ruleId}`), 그 밖은 「룰 목록」(맨 아래). 선을 고르면 속성 섹션 없이 룰 목록만 보인다. 디버그 = **변수 패널**(`var-panel`) — 조사식(`var-watches`)·변수 표(`var-grid` — 값 칸 편집·줄 끝 [비우기] `var-clear-{name}`/[되돌리기] `var-edit-undo-{name}`·[변수 추가] `var-add`(`var-add-form`·`var-add-name`·`var-add-type`·`var-add-value`·`var-add-ok`·`var-add-close`)·[고침 취소] `var-edit-cancel`·거절 문구 `var-edit-error`·안내 `var-edit-note`)·노드 상세(`sim-detail`)·식 평가(`expr-input`) 보기·편집 모드의 룰 목록(`flow-rule-panel` — 접기는 섹션 머리 `flow-section-rules-head`, 검색 `flow-rule-panel-search`·`flow-rule-panel-find`, 목록 `flow-rule-rows`, 줄 `flow-rule-row-{ruleId}`)은 룰 목록 섹션 안에 있다 (D-128) |
| `A-BOTTOM` | 아래 패널(`flow-bottom`) | 접기 `flow-bottom-toggle`(`aria-expanded`). 보기·편집 = 탭 하나 「검사 결과 n」(`flow-tab-checks`, 검사 목록 `set-checks`·항목 `set-check-{i}`). 디버그 = 「값 표」(`flow-tab-values`, 안에 `sim-values`·`sim-warnings`)·「실행 비교」(`flow-tab-compare`, 안에 `run-compare`)·「검사 결과 n」. 탭 testid 는 탭 버튼 안쪽 `span` 에 붙어 있다(`aria-selected` 는 부모 버튼 `role="tab"` 에 있다) |

### 2.1 세트 탭 (하위 세트 spec §10, D-135)

화면 전체(툴바·분할 패널·아래 패널)를 세트 탭 하나가 하나씩 가진다. 탭 틀은 `RuleSetTabs`(shared `closable-tabs` 의 `ClosableTabs`, `testIdPrefix` `set-tab`, 접근 이름 「열린 룰 세트」), 탭마다 편집기 `RuleSetEditor` 가 따로 있다. 탭 틀 위에 따로 바는 두지 않는다 — 세트 고르기는 편집기 툴바 줄 맨 앞(A-TOP) 그대로다.

| 항목 | 동작 |
|---|---|
| 상한 | 최대 8개. 넘으면 메시지 줄에 「세트 탭은 8개까지 연다. 다른 탭을 닫고 다시 연다」. 다음 동작이 문구를 지운다 |
| 탭 머리 | 세트 ID(세트를 못 연 빈 탭은 「새 탭」) · 세트 이름은 툴팁 · 저장하지 않은 변경이 있으면 점 · 닫기 단추. 탭이 하나뿐이면 닫기 단추가 없다. 키보드는 지금 탭의 닫기 단추만 Tab 정지(Enter·Space 로 닫음) |
| 닫기 | 저장하지 않은 변경이 있으면 공통 확인 창(`useConfirm`) 「저장하지 않은 변경이 있습니다. 변경을 버리고 닫을까요?」. 취소하면 닫지 않는다 |
| 포털 파라미터 | 룰 세트 화면의 링크·등록으로 `setId`(·`ver`)가 오면: 세트가 없는 탭이 **하나뿐이면 그 탭**에서 열고, 아니면 **새 탭**으로 연다. 이미 열린 세트(같은 버전)면 그 탭으로 옮기기만 하고 다시 불러오지 않는다. 다른 버전이 오면 그 탭에서 다시 연다. 불러오기에 실패한 탭은 빈 탭으로 보아 다시 쓴다 |
| 링크로 열기 | SET 노드 링크 아이콘·보기 메뉴 「세트 탭으로 열기」·속성 패널·부르는 세트 목록·메시지 줄 링크 모두 한 길(`openSet`)이다. 열린 탭이 있으면 그 탭으로, 없으면 지금 탭 오른쪽에 새 탭(상한 8) |
| 툴바 세트 고르기 | **지금 탭**에서 연다. 고른 세트가 다른 탭에 이미 열려 있으면 그 탭으로 옮긴다(같은 세트를 두 탭이 편집하지 않게) |
| 탭마다 독립 | 자동 저장·DRAFT 선점·되돌리기·모드·`beforeunload`(숨은 탭이 저장하지 않았어도 막는다). 클립보드도 탭마다라 탭 사이 복사·붙여넣기는 안 된다 |
| 보는 사람 설정 공유 | [변수 흐름]·[미니맵]을 바꾸면 다른 탭이 따른다(디버그 모드 탭은 변수 표시를 따르지 않는다). 자동 저장 켜짐·분할 크기는 새로 여는 탭이 따르고 열린 탭끼리 실시간으로 맞추지는 않는다 |
| 다른 탭 쓰기 알림 | 한 탭이 세트를 쓰면(저장·폐기·되살리기·버전 조작) 흐름이 그 세트를 부르는 다른 탭이 겉모양(`CALL_IO`)을 다시 묻는다 |
| 숨은 탭 | 패널은 `display:none` 으로 숨기고 마운트를 유지한다. 숨은 탭은 단축키(⌘Z·캔버스 키·도움말 Esc)를 받지 않고, 오류 창·테스트 케이스 편집 창 같은 포털 대화 상자를 그리지 않고(탭을 고르면 이어서 뜬다), 우클릭 메뉴는 닫으며, 캔버스 화면 한계 재맞춤을 건너뛴다 |

남은 한계: 버전 줄 [삭제]·[확정 취소] 확인창(전역 메시지 창)과 마크다운 도식 크게 보기는 shared 안이라 탭이 바뀌어도 닫히지 않는다(확인은 시작한 탭의 세트에 적용되어 대상이 틀어지지는 않는다).

## 3. 조회조건 정의 (영역: A-TOP)

| 필드ID | DB 컬럼명 | 화면 표시명 | 입력 방식 | 필수 | 기본값 | 설명 |
|---|---|---|---|---|---|---|
| S-001 | `MARU_RULE_SET_ID`/`MARU_RULE_SET_NAME` | 룰 세트 | TextBox | N | (빈값) | `search{target:"SET", keyword}` — ID 대문자 포함 또는 세트명 포함, ID 순 20건. 후보는 `ID · 세트명 · 상태`(상태는 ruleSetMng 와 같은 계산 상태) |

### 3.2 캔버스 노드 (룰 목록 그리드를 대신한다 — 1단계의 `set-rules-grid` 는 없어졌다)

노드 ID 는 흐름 JSON 의 `nodes[].id` 다. testid 는 `flow-node-{nodeId}` 이고 요소에 `data-kind`(노드 종류)·`data-state`(디버거 겹침 상태, 없으면 `idle`)·`data-selected` 가 붙는다.
한 줄 세트(`FLOW_JSON` NULL)는 `start` · `r1`…`rN`(RULE_IDS 순서) · `end` 로 그린다(`linearFlow`).

| 노드 종류 | 모양 | 표시 내용 | 부속 testid |
|---|---|---|---|
| `START` / `END` | 알약 | "시작" / "끝" | — |
| `RULE` | 박스 | 룰명(없는 룰이면 "(없는 룰)"), 종류·정책(`DECISION · FIRST`), 룰 ID | 링크 아이콘 `flow-rule-open-{nodeId}` → `openRuleEdit(ruleId)`, 검사 경고 점 `flow-node-mark-{nodeId}`(`data-severity` REJECT/WARN) · 외관(S1, D-130): `view.styles` 의 색(`data-color`)·모양(`data-shape`)·아이콘(`flow-node-icon-{nodeId}`)·숨긴 표시 항목(종류·정책 줄·룰 ID 줄·열기 단추)·크기(232~640 × 68~320, 높으면 제목 여러 줄) |
| `TASK` | 점선 박스(4단계) | 제목만(`flow-task-title-{nodeId}`, 기본 「빈 단계」). 편집 모드에서 제목을 두 번 눌러 고친다(`flow-task-title-input-{nodeId}` — Enter·칸 밖 = 저장, Esc = 취소, 되돌리기 한 칸). 실행 때 아무것도 읽거나 만들지 않고 지나가며 디버거는 한 단계로 멈춘다(중단점 가능). 노드 ID 는 룰과 같은 r 접두어 | 검사 경고 점 `flow-node-mark-{nodeId}` (D-125) · 외관(S1): 룰과 같고 숨길 항목은 안내 줄 하나 |
| `IF` | 마름모 | 이름(`label`, 기본 "조건") | `flow-node-mark-{nodeId}` |
| `PARALLEL` | 가로 막대 | 이름(`label`, 기본 "병렬") | `flow-node-mark-{nodeId}` |
| `MERGE` | 이중선 막대(200×14, 병렬 분기와 같은 크기) | 병렬 합류(`splitId` = 병렬 분기 ID). IF 와 받는 노드에는 합류가 없다 — 갈래가 모이는 자리로 바로 간다(D-136). 툴팁 「병렬 합류」 | `flow-node-mark-{nodeId}` |
| `CATCH`(받는 노드, D-134) | 룰 테두리에 걸친 빨간 원(번개). 기본은 아래 테두리 왼쪽부터 늘어놓고, 편집 모드에서 원을 끌면 룰 네 변 어디로든 옮긴다(D-142, `view.catchSpots` 에 변·거리 저장, 다른 받는 노드와 겹치면 제자리). 나가는 선은 원이 걸친 변 바깥쪽으로 나간다. 룰을 따라 움직이고 `view.positions` 에는 저장하지 않는다(룰이 선택되면 원이 룰 위에 그려진다). 나가는 선은 빨간 점선(`6 4`, 선택·실행 상태가 색을 덮어도 점선은 그대로) | 원 요소 `flow-node-{id}`(클래스 `rsf-catch`, `data-kind="CATCH"`). 편집 모드에서 접히지 않은 룰 노드 오른쪽 아래 「예외」 연결점 `flow-catch-handle-{ruleNodeId}` 를 끌어 다른 노드에 놓으면 받는 노드와 처리 갈래 첫 선이 함께 생긴다. 받는 노드로 들어가는 선·나가는 두 번째 선은 만들 수 없다. 설명(`desc`)은 달 수 없다. 고르면 오른쪽 패널 「받는 노드」·「받을 예외」 섹션(§4.2 아래 설명). 처리 갈래 첫 선의 변수 칩은 `CATCH_KIND`·`CATCH_RULE`·`CATCH_CODE`·`CATCH_MSG` 넷에 `CATCH_SET`(하위 세트 개정)을 더해 다섯이다. 받는 노드는 SET 에도 붙는다(§5.7) |
| `SET`(룰 세트 노드, D-135) | 룰과 같은 크기의 박스 | 노드 이름·세트 ID·세트명, 작은 줄 「룰 세트 {ID}」 등(§5.7). 외관 바꾸기 불가 | `flow-node-{id}` `data-kind="SET"`, 링크 아이콘 `flow-set-open-{nodeId}`, 작은 줄 `flow-set-sub-{id}`, 검사 경고 점 `flow-node-mark-{nodeId}`. 노드 ID 접두어 `s` |

선·부속 요소:

| 요소 | testid | 설명 |
|---|---|---|
| 선 이름 | `flow-edge-label-{edgeId}` | 선의 `label`. `data-state` = 디버거 선 상태(`run`·`chosen`·`dim`·`idle`). 같은 두 노드를 잇는 경로 없는 선이 여럿이면(빈 갈래 둘인 분기 등) 선 그림이 같으므로 이름·[+]·「여기에 넣기」 묶음을 선 순서대로 가로 120px 씩 벌려 겹치지 않게 한다 |
| 변수 칩 | `flow-edge-chips-{edgeId}` | [변수 흐름]이 ID 이면 룰 노드에서 나가는 선에 그 룰의 결과 변수 ID 가, 이름이면 변수 표시명(서버가 주는 `IoName.label`; 없으면 ID)이 붙는다(`edgeChips`). 칩 툴팁은 모드와 관계없이 `표시명 (ID)`(표시명 없으면 없음)이다. 칩은 아래 노드에 가리지 않게 노드 위에 그린다(고른 노드는 칩 위) |
| 메모 | `flow-note-{id}` (글 `flow-note-text-{id}`) | 화면 전용 글상자. 노드에 붙일 수 있다(`attach`) |
| 그룹 틀 | `flow-group-{id}` · 크기 손잡이 `flow-group-grip-{id}-{nw\|n\|ne\|e\|se\|s\|sw\|w}` | 구성 노드를 감싸는 바깥 상자(제목). 크기 = 구성 노드 경계 + 여백 16 + 저장한 여백 `pad`(G2). 편집 모드에서 고른 그룹에만 네 모서리·네 변 손잡이가 보인다. 화면 전용 (D-127) |
| 디버거 겹침 | 순번 `flow-node-seq-{nodeId}`, 칩 `flow-node-chip-{nodeId}`, 고친 지점 `flow-node-edited-{nodeId}` | 실행된 노드의 순번(지금 노드는 순번·칩 없음), 룰 결과 첫 항목(`이름=값`) 또는 오류 코드. 디버그 모드에서는 `data-state` 값에 `current`·`next`·`pending` 이 더 있다(아래 표). 기록에 고친 값이 있으면 그 지점 노드 오른쪽 아래에 연필 원(title 「이 노드 직전에 값을 고쳤다」) |

3단계에서 캔버스에 더해진 요소:

| 요소 | testid | 설명 |
|---|---|---|
| 선 위 [+] | `flow-edge-add-{edgeId}` | 편집 모드에서만. **그 선에 마우스를 올렸거나(선·조건 라벨·변수 칩·[+] 위) 그 선을 골랐을 때, 또는 끌어 끼우기 대상일 때만 그린다(L1)** — 짧은 선에서 칩·라벨을 가리지 않게. 선에서 떠난 뒤 150ms 동안은 남아 있어 [+] 로 옮겨 갈 수 있다. 선 가운데(조건 라벨이 있으면 라벨 기본 자리 오른쪽)에 둔다. 누르면 메뉴(룰 넣기·IF 넣기·병렬 넣기, 클립보드가 있으면 붙여넣기) |
| 끌기 대상 선 강조 | `flow-edge-drop-{edgeId}` | 팔레트 항목·룰 목록 줄·놓인 노드/블록을 끄는 동안 커서에서 화면 80px 안(`80/zoom` 흐름 좌표) 가장 가까운 선을 굵은 파란 선으로 그리고 가운데에 「여기에 넣기」 표지를 띄운다 |
| 즉석 조건식 입력 칸 | `flow-edge-cond-input-{edgeId}` | IF 의 「그 외」가 아닌 갈래의 선 라벨을 두 번 누르면 라벨 자리에 열린다(§5.3). 선 라벨 요소에 `data-cond-edge` |
| 중단점 점 | `flow-bp-{nodeId}` (`data-on` = true·false) | 룰·IF·병렬·합류 노드의 왼쪽 가장자리. 디버그 모드에서는 눌러 켜고 끄는 단추이고(노드 선택은 바뀌지 않는다), 그 밖 모드에서는 켜진 것만 작은 점으로 보이며 누를 수 없다 |
| 룰 노드 제목 | `rsf-title`·`rsf-id` | 룰 노드(232×68)의 제목·작은 줄이 [표시]를 따른다. ID 이면 제목=룰 ID·작은 줄=룰명(룰명이 없으면 작은 줄 생략), 이름·끔이면 제목=룰명(없으면 ID)·작은 줄=ID. 없는 룰 「(없는 룰)」·접힌 분기·IF·병렬·메모는 바뀌지 않는다. 긴 ID 는 말줄임 (노드 이름이 있으면 N-29) |
| 접힌 블록 | `flow-collapsed-{splitId}` (`data-error`), `flow-collapsed-ran-{splitId}` | 접힌 분기를 룰 박스 크기의 노드 하나로 그린다 — 문구 「IF 조건 · 노드 6개」/「병렬 · 노드 6개」(분기를 뺀 안쪽 노드 수, 병렬은 짝 합류도 뺀다). 디버거 기록이 있으면 형제 요소 「안쪽 실행 k개」, 안쪽 또는 합류가 오류로 끝났으면 빨간 테두리. 접힌 분기에서 나가는 선은 병렬이면 합류 뒤로, IF 면 모이는 자리로 이어지고 갈래 이름·조건 편집이 없다. 접힘은 화면 상태이고 저장하지 않는다 |
| 디버그 상태 모양 | 노드 `data-state` | `current` 굵은 강조 테두리, `next` 점선, `pending` 회색(끝에 닿으면 2단계 최종 겹침과 같이 `run`·`error`·`dim`). 변수 칩(`flow-edge-chips-{edgeId}`)에 마우스를 올리면 `title` 로 커서 자리 값(`표시명 (ID) = 값`, 표시명이 없으면 `ID = 값`, 아직이면 `… · 아직 없음`)을 보인다. 이름표 층은 누름을 받지 않으므로 툴팁이 있는 칩만 `pointer-events: auto` 로 다시 켠다(`styles/collapse.ts`, L1 고침 1회차 — 그 전에는 툴팁이 뜨지 않았다) |
| 선 경로 손잡이(C14·W1) | 저장 점 `flow-route-handle-{edgeId}-{i}`(`data-selected="true"` = 고른 손잡이, `data-dragging="true"` = 끌리는 손잡이) · 자동 경로 점 `flow-route-auto-{edgeId}-{i}`(`data-auto="true"`, 점선 테두리) · 선분 막대 `flow-route-seg-{edgeId}-{i}`(`data-axis="h"`·`"v"`) | 편집 모드에서 선에 마우스를 올리거나(떠난 뒤 150ms 유예) 선을 고르면 보인다. 동작은 §5.3 (D-126) |
| 잇기 손잡이(C1) | `flow-handle-{nodeId}-{side}` (side = `top`·`right`·`bottom`·`left`) | 편집 모드에서만. 노드에 마우스를 올리면 네 변 가운데에 보이는 작은 원(React Flow source 손잡이, id = 변 이름). 끝(END)에는 없다(나가는 선이 없다). 동작은 §5.3 「선 잇기·지우기」 |
| 몸통 받기(C1) | `flow-drop-{nodeId}` | 편집 모드에서만. 노드 전체를 덮는 투명 target(id `body`). 평소에는 누름을 받지 않아 노드 끌기·누르기·우클릭이 그대로이고, 선을 끄는 동안에만 받는다(React Flow `connectionindicator`). 놓을 수 있는 노드 위에 오면 바깥 테두리가 강조된다. 시작(START)에는 없다(들어오는 선이 없다) |

`FLOW_JSON.view` — 화면 전용 저장 칸. 판정에는 쓰지 않는다.

| 키 | 내용 |
|---|---|
| `positions` | 노드 ID → `{x, y}` (흐름 좌표, 제 크기 상자의 좌상단). 끈 노드·[자동 정렬]·**공간 넓히기를 쓰면 모든 노드 위치가 저장된다**(그린 위치 그대로 전부 고정 — §5.3) |
| `notes` | 메모 목록(글·위치·붙은 노드) |
| `groups` | 그룹 틀(제목·구성 노드·더한 여백 `pad?: {l, t, r, b}` — 흐름 좌표 정수 0~2000, 없거나 모두 0 이면 키가 없어 예전 저장본과 글자가 같다, G2) (D-127) |
| `routes` (C14, Task 15 구현) | 선 ID → 꺾는 점 목록 `{x, y}[]` (흐름 좌표). 선 하나에 20개까지. 키 순서는 선 순서이고 없는 선의 경로는 버린다. 꺾는 점이 없는 선은 자동 경로로 그린다 |
| `labels` (L1, 사용자 승인 추가) | 선 ID → `{ label?: {dx, dy}, chips?: {dx, dy} }` — 조건 라벨·변수 칩 묶음을 **기본 자리(선 끝·경로에서 계산한 자리)에서 옮긴 거리**(흐름 좌표, 정수, ±600 으로 자른다). 선 끝이 움직여도 기본 자리를 따라간다. 옮기지 않은 선·부분은 키가 없다({0,0} 도 지운다). 키 순서는 선 순서, 항목은 label→chips 순서이고 없는 선의 오프셋은 버린다. `labels` 가 없는 옛 저장본은 빈 값으로 읽어 열자마자 바뀐 것으로 보지 않는다 |

서버 `RuleSetFlowJson` 은 view 를 읽지 않는다(객체인지만 본다) — 정규 JSON 을 다시 쓸 때 받은 view 객체를 그대로 싣는다(`out.set("view", view)` 확인). 그래서 `routes`·`labels` 를 더해도 서버·DB·엔진은 바뀌지 않는다. 화면 `sanitizeView`·`flowJsonOf` 만 `routes`·`labels` 를 읽고 쓴다. **앞 스펙(2026-09-29) §3.3 저장 형식의 view 정의에는 `routes` 가 없다 — view 의 정본은 이 문서다.** 블록 접힘·중단점·조사식·최근 입력·미니맵 표시는 view 에 넣지 않는다(개인 화면 상태, 일부는 브라우저 저장소 — §5.6).

### 3.3 세트 입출력 표 (`SetIoTables`, 저장하지 않는 계산값 — 선택이 없을 때 오른쪽 세트 패널에 있다)

| 표 | 칸 | 설명 |
|---|---|---|
| 입력 변수(`set-io-inputs`, 행 `set-io-input-{이름}`) | 변수·표시명·타입·출처·읽는 룰 | 머리 "입력 변수 N개 · 세트를 부를 때 레코드에 넣어야 하는 값". 출처 배지 "컬럼 사전"(DICT)/"프로그램 변수"(PROG)/"어디에도 없음"(NONE). 앞 룰이 만들기 전에 읽는 이름도 여기 잡힌다 |
| 결과 변수(`set-io-results`, 행 `set-io-result-{이름}`) | 변수·타입·구분·만드는 룰·읽는 룰 | 머리 "결과 변수 N개 · 최종 a개, 중간 b개". 최종 먼저. 만드는 룰이 둘 이상이면 "덮어씀" 배지 |

타입 표시: NUMBER 는 `Number(scale 또는 -)`, 일자 String 은 "일자 String", 코드 도메인은 "코드 String", 그 밖은 dataType, 없으면 "-".

## 4. 편집 필드 정의 (영역: A-PROPS·A-LEFT·A-DBG)

| 필드ID | DB 컬럼명 | 화면 표시명 | 입력 방식 | 필수 | 기본값 | 설명 |
|---|---|---|---|---|---|---|
| D-001 | `MARU_RULE_SET_NAME` | 세트명 | TextBox(`set-name`) | Y | 불러온 값 | 100자 이하 |
| D-002 | `DESCRIPTION` | 설명 | Textarea(`set-desc`) | N | 불러온 값 | 빈 값은 null |
| D-003 | `FLOW_JSON` | 흐름 | 캔버스 편집(팔레트 끼우기·끌어 놓기·놓인 노드/블록 옮기기·선 위 [+]·복사 붙여넣기·복제·룰 바꾸기·분기 바꾸기·풀기·갈래 순서 끌기·선 경로 편집(Task 15)·연결·속성 패널·지침 적용) | — | 불러온 흐름(없으면 `RULE_IDS` 의 한 줄 흐름) | P2 정규 JSON 문자열(`flowJson`). 서버가 파싱한 정의로 다시 써 저장하고 `RULE_IDS` 는 서버가 흐름을 깊이 우선으로 펼친 중복 없는 룰 목록으로 채운다. 같은 룰이 다른 갈래에 두 번 있을 수 있다. 노드는 200개까지이고 넘게 하는 끼우기·붙여넣기는 거부한다(「노드는 흐름 하나에 200개까지 둔다」) |
| D-004 | — | 룰 지정 | 오른쪽 「룰 지정」 섹션의 찾기 칸(`flow-rule-panel-search`) + 찾기(`flow-rule-panel-find`) + 줄의 [지정](`flow-rule-assign-{id}`) | — | — | 도구 상자 [룰]·선 [+]/우클릭 「룰 넣기」가 빈 단계를 놓고 이 섹션을 연다(4단계 Task 9 — 룰 찾기 팝업은 없어졌다). `search{target:"RULE"}` 룰 ID·룰명 앞부분 20건, RELEASED 버전이 없는 룰은 뺀다. 이미 흐름에 있는 룰은 줄에 「사용 중」 배지(`flow-rule-used-{id}`)가 붙지만 막지는 않는다 |
| D-005 | — | 지침 결과 변수 | TextBox(`set-guide-var`) + 찾기(`set-guide-run`) | — | — | `search{target:"GUIDE", resultVar}` — 세트 패널에 있다 |
| D-006 | (`FLOW_JSON.view`) | 속성 패널 입력(오른쪽 접는 섹션 안 — 4단계 Task 8) | 룰(읽기 전용 표), IF·병렬 갈래 이름 `flow-prop-branch-{edgeId}-label`·조건식 `flow-prop-branch-{edgeId}-cond`("그 외" 갈래는 조건식 칸 없음), 분기 이름 `flow-prop-label`, 메모 글 `flow-prop-note-text`, 그룹 제목 `flow-prop-group-title` | — | — | 보기 모드에서는 모두 읽기 전용이고 ▲▼✕·지우기·더하기·끌기 손잡이가 없다. 입력 칸은 같은 칸을 1초 안에 연달아 고치면 되돌리기 기록 한 번으로 합친다(§5.4) |

### 4.1 디버그 모드 입력 필드 (영역: A-DBG·A-LEFT·A-PROPS)

| 필드ID | 화면 표시명 | 입력 방식 | 필수 | 기본값 | 설명 |
|---|---|---|---|---|---|
| D-007 | 판정 시각 | TextBox(`dbg-evalts`) | N | 빈값(= 서버 현재 시각) | `yyyy-MM-dd HH:mm:ss` (KST). 형식이 틀리면 칸 아래 오류이고 실행하지 않는다 |
| D-021 | 룰 버전(D-156) | Select(`dbg-rule-versions`, 항목 「적용 중(기본)」·「내 DRAFT 우선」, `@dk-oasis/shared/form` `Select`) | N | 적용 중(기본) = `RELEASED` | 디버그 입력 폼의 판정 시각 바로 아래 칸이다. 단건 실행과 케이스 일괄 실행이 같은 칸 값을 쓴다(요청 `ruleVersions` = `RELEASED`·`MY_DRAFT`). 보는 사람 설정으로 `localStorage` `rsf:ruleVersions` 에 기억한다(세트와 무관, §5.6). 모드를 바꾸면 입력이 달라진 것이라 다음 [한 단계]·[계속]이 새로 실행하고, 모드가 다른 기록에서는 값 고치기가 막힌다. 「내 DRAFT 우선」이면 칸 아래에 `dbg-draft-check-note` 「검사 결과(거부·경고)는 적용 중 버전 기준이다. 실행만 내 DRAFT 를 쓴다」가 보인다(화면 검사는 RELEASED 기준 유지) |
| D-008 | 입력 변수 | 줄마다 키 보냄 체크(`dbg-send-{name}`) + 값 TextBox(`dbg-input-{name}`) | N | 보냄 | `flowIo` 입력 변수 가운데 출처가 컬럼 사전(DICT)·프로그램 변수(PROG)인 이름만 칸으로 만든다(NONE 은 검사가 이미 거부한다, 2단계 P-D8). 켜 놓고 비운 칸은 null 로, 끈 칸은 키를 보내지 않는다 |
| D-009 | JSON 붙여넣기 | Textarea(`dbg-json`) + [폼으로 가져오기](`dbg-json-import`) — 접이 영역 | N | 빈값 | 글이 있으면 **폼 대신 이것을 보낸다**. 그동안 폼 칸(키 보냄·값)은 꺼지고 「JSON 입력을 보낸다. 폼을 쓰려면 JSON 칸을 비운다」(`dbg-json-active`)가 뜬다. 객체가 아니면 칸 아래 오류이고 실행하지 않는다. [폼으로 가져오기]는 객체를 폼 줄로 풀고 칸을 비운다 |
| D-010 | 최근 입력 | Select(`dbg-recent`) | N | — | 세트별 최근 10개(같은 입력은 한 번만 — 룰 버전 모드까지 같아야 같은 입력이다, D-156). 고르면 폼에 채운다. 실행에 성공한 입력만 기억한다. 모드를 함께 저장해 고르면 「룰 버전」 칸도 바뀌고, 내 DRAFT 우선 항목은 라벨 앞에 「DRAFT · 」가 붙는다. 케이스 입력을 불러올 때는 지금 모드를 유지한다 |
| D-011 | 케이스 이름 | TextBox(`case-modal-name`) | Y | 「케이스 N」 | 케이스 팝업. 100자 이하 |
| D-012 | 케이스 설명 | TextBox(`case-modal-desc`) | N | 빈값 | |
| D-013 | 케이스 입력 JSON | Textarea(`case-modal-input`) | Y | 지금 입력 | 객체 |
| D-014 | 케이스 판정 시각 | TextBox(`case-modal-evalts`) | N | 지금 입력의 판정 시각 | 형식 D-007 과 같다. 비우면 실행할 때의 시각 |
| D-015 | 케이스 기대 JSON | Textarea(`case-modal-expected`) | N | 조건부 — 새 케이스이고 낡지 않은 마지막 기록의 입력이 지금 입력과 같을 때만 그 기록의 최종 변수로 채운다. 고친 값이 든 기록이면 채우지 않는다(4단계 E4 — [지금 입력 저장] title 「고친 값으로 나온 결과라 기대값으로 쓸 수 없다」) | **결과 변수만** 적는다(입력 변수 이름은 「결과에 없음」 실패). 비우면 기대값 없이 실행만 하는 케이스. 내 DRAFT 우선 기록으로 채우면 케이스 팝업에 「내 DRAFT 우선으로 돌린 결과다. 룰 DRAFT 를 확정해야 세트 확정 검사가 이 기대값으로 통과한다」(`case-edit-draft-note`)를 보이고 채우기는 막지 않는다(D-156) |
| D-016 | 조사식 | 변수 표 핀 칸 누르기 / 조사식 ✕(`var-watch-remove-{name}`) | N | 없음 | 세트별 브라우저 저장. 흐름 입력·결과 이름이 아니면 「없는 변수」 배지(`data-missing="true"`) |
| D-017 | 식 | TextBox(`expr-input`) | N | 빈값 | Enter 로 평가. 최근 식 5개(`expr-recent-{i}`) |
| D-018 | 변수 값 고치기 | 변수 표 값 칸 두 번 누르기(AG Grid 글자 편집기)·줄 끝 [비우기](`var-clear-{name}`) | N | 커서 자리 값 | 기록이 최신이고(흐름·입력이 실행 때와 같다) 커서가 노드 k 실행 전(k < n)일 때만 열린다(4단계 E4). 원래 타입에 맞지 않으면 칸에서 거절하고 원래 값으로 되돌린다 — NUMBER 는 `^[+-]?\d+(\.\d+)?$`(「숫자가 아니다 — 값을 고치지 않았다」), BOOLEAN 은 true·false(대소문자 무시), STRING 은 글자 그대로, NULL 줄은 세트 선언 타입(없거나 DATE 면 글자), LIST 는 [비우기]만. 고친 줄은 「고침 대기」, [되돌리기](`var-edit-undo-{name}`)·[고침 취소](`var-edit-cancel`)로 버린다. 저장하지 않는다(이번 디버그 실행에만) (D-124) |
| D-019 | 변수 추가 | [변수 추가](`var-add`) → 이름(`var-add-name`)·타입(`var-add-type` 글자·숫자·참거짓)·값(`var-add-value`) → [넣기](`var-add-ok`) | N | — | 이름이 비면 「변수 이름을 적는다」, 커서 자리에 이미 있는 이름(대소문자 무시)이면 「이 자리에 이미 있는 이름이다. 표에서 값을 고친다」. 값이 비면 NULL. 검증은 D-018 과 같다 (D-124) |
| D-020 | 받는 노드 속성(D-134) | 받는 노드를 고르면 오른쪽 패널(`flow-panel-kind` 문구 「받는 노드」, 섹션 `flow-prop-catch`)에 제목(`flow-prop-catch-title`, 이름이 없으면 종류 이름)·붙은 룰·CATCH_* 안내, 「받을 예외」 종류 체크 넷(`flow-prop-catch-kind-{종류}`, 체크 입력은 `aria-label="{종류 이름} 받기"`) | N | 켜진 종류 | 같은 룰의 다른 받는 노드가 받는 종류는 꺼져 있고 `flow-prop-catch-owner-{종류}` 에 「{id}가 받는다」를 보인다. 종류 옆에 그 종류의 `CATCH_NEVER` 경고(`flow-prop-catch-never-{종류}`)가 있으면 보인다. 체크 하나를 바꾸면 편집 한 번이고(`setCatchKinds`, 종류는 정해진 순서로 정렬해 저장), 마지막 종류를 끄면 `CATCH_KINDS_EMPTY` 로 거부해 알림을 띄운다. 설명 입력 칸은 없다 |
| D-007 | (`FLOW_JSON.view.styles`) | 외관(S1) | 오른쪽 「외관」 섹션(`flow-section-node-style`, 편집 모드의 룰·빈 단계만): 아이콘 13칸 `flow-style-icon-{키\|none}`, 모양 3가지 `flow-style-shape-{round\|square\|pill}`, 표시 항목 체크(「…보이기」), 너비·높이 `flow-style-w`·`flow-style-h` + [기본 크기] `flow-style-size-reset`, [외관 초기화] `flow-style-reset` | — | 없음(지금 모양) | 조작 하나가 편집 한 번(되돌리기 한 칸). 숫자 칸은 Enter·칸 밖 누르기에 저장하고 범위로 자른다. 크기를 바꾸면 그때 그린 위치 전부를 저장 위치로 적는다. 외관을 쓰지 않은 세트는 `styles` 키가 없어 저장 글자가 예전과 같다(D-130). 색은 이 섹션이 아니라 노드 우클릭 메뉴 「색상」(§5.5, 견본 `flow-menu-swatch-{색}`, 6색 default·blue·orange·green·red·purple)에서 고른다(D-131) |


## 5. 버튼 및 기능 동작 정의

### 5.1 버튼 목록

| 버튼ID | 버튼명(testid) | 위치 | To-Be action | 설명 |
|---|---|---|---|---|
| B-001 | 찾기 | A-TOP | `search`(SET) | 세트 후보 |
| B-002 | 세트 저장(`set-save`) | A-TOOL | `save` | 선택 버전이 내 DRAFT 이고(아니면 읽기 전용, D-144) 편집 모드이고 dirty 이며 조건식 IO 응답을 기다리지 않을 때 켜진다(P-D4). 거부(REJECT) 검사가 있어도 켜진다(2026-10-06 사용자 결정 — N-8 개정). 꺼진 까닭은 툴팁(`data-tip`)으로 보인다 |
| B-003 | 폐기(`set-deprecate`) → 폐기 확인(`set-deprecate-confirm`)/취소(`set-deprecate-cancel`) | A-TOOL | `delete`(target `SET`) | 담당자·INUSE·미적용 버전 없음(`flags.canDeprecate`, Ruling P2-17)·`delete` 권한. 내 DRAFT 를 고른 동안에도 미적용 버전이 있으면 꺼진다. 두 단계로만 폐기한다(D14, I14) |
| B-004 | 되살리기(`set-restore`) | A-TOOL | `restore` | DEPRECATED·restorable·`restore` 권한 |
| B-005 | 다시 불러오기(`set-reload`) | A-TOOL | `view` | MDM001 충돌 뒤에만 보인다 |
| B-006 | 보기(`flow-mode-view`)/편집(`flow-mode-edit`)/디버그(`flow-mode-debug`) | A-TOOL | (없음) | 세트를 열면 보기 모드다. [편집]은 `view.editable`(담당자·고른 버전이 내 DRAFT·폐기 아님)이고 세트가 폐기되지 않았고(CREATED 세트도 편집한다) `save` 권한일 때만 켜진다. [디버그]는 누구나 들어간다(실행 단추는 `execute` 권한이 따로 켠다). 편집 → 보기/디버그는 편집 내용을 버리지 않는다. 디버그 모드 입력값·중단점·조사식·기록은 모드를 오가도 유지한다 |
| B-007 | 자동 정렬(`flow-auto-layout`) | A-TOOL | (없음) | dagre 위→아래 배치로 모든 노드 위치를 다시 잡는다(편집 모드만 켜진다). 모든 선의 경로(`view.routes`)와 옮긴 조건 라벨·변수 칩 자리(`view.labels`, L1)도 함께 지운다(C14). 위치와 경로·이름표 지우기는 이력 한 칸이라 되돌리기 한 번으로 함께 살아난다. 공간 넓히기로 적힌 위치·옮긴 꺾는 점도 이것으로 초기화된다 |
| B-008 | 화면 맞춤(`flow-fit`)·표시(`flow-var-toggle`)·미니맵(`flow-minimap-toggle`) | A-TOOL | (없음) | 보기 조절. 서버를 부르지 않는다. [표시](`flow-var-toggle`)는 선 변수 칩과 룰 노드 제목에 함께 적용되고, 누를 때마다 끔 → ID → 이름 → 끔으로 돌며 단추에 지금 상태("표시: 끔/ID/이름")를 보이고(툴팁: 선 변수 칩과 룰 노드 제목을 ID·이름으로 바꾼다. 끄면 변수 칩을 숨긴다) 마지막 선택을 브라우저 저장소(`rsf:varDisplay`, 이상한 값이면 끔)에 기억한다. 미니맵은 켜고 끔을 브라우저 저장소(`rsf:minimap`)에 기억한다 |
| B-009 | 룰(`flow-add-rule`)·IF(`flow-add-if`)·병렬(`flow-add-par`)·메모(`flow-add-note`)·그룹(`flow-add-group`) | A-TOOLBOX(요소) | (없음) | 편집 모드만. [룰] 은 룰 찾기 창 없이 빈 단계를 놓고(누르기 = 고른 선, 없으면 END 앞 선 / 끌어 놓기 = 놓은 선) 그 노드를 고른 채 오른쪽 「룰 지정」 섹션을 펴 찾기 칸에 초점을 둔다. 동작은 §5.3 |
| B-010 | 찾기(지침, `set-guide-run`) | A-PROPS(세트 패널) | `search`(GUIDE) | |
| B-011 | 이 순서로 한 줄 흐름 만들기(`set-guide-apply`) | A-PROPS(세트 패널) | (없음) | 한 줄 흐름이면 제안 순서로 `linearFlow(순서)` 를 만들고(배치 초기화) 응답 `rules` 의 입출력을 더한다(dirty). 편집 모드·`save` 권한일 때만 켜진다. **분기가 있는 흐름이면 꺼진다**(P-D5, 1단계 Ruling 13) |
| B-012 | 지우기(`flow-prop-delete`) | A-PROPS | (없음) | 룰·분기·메모·그룹 지우기. 룰은 앞뒤 선을 이어 붙이고 병렬은 짝 합류까지, IF 는 모이는 자리 앞까지(끝내는 갈래 몸 포함) 블록째 지운다. 시작·끝·병렬 합류는 지울 수 없다 |
| B-013 | 갈래 더하기(`flow-prop-add-branch`)·갈래 ▲▼✕(`flow-prop-branch-{edgeId}-up/-down/-remove`) | A-PROPS(IF·병렬) | (없음) | 갈래는 2개 미만으로 줄일 수 없고 IF 의 "그 외" 갈래는 지울 수 없다 |
| B-014 | 룰 편집 열기(`flow-prop-rule-open`) | A-PROPS(룰) | (없음) | `openRuleEdit(ruleId)` |
| B-015 | 그룹 구성 노드 빼기(`flow-prop-group-remove-{nodeId}`)·선택 노드 더하기(`flow-prop-group-add`) | A-PROPS(그룹) | (없음) | 구성 노드 목록 `flow-prop-group-member-{nodeId}`. 다 빼면 그룹이 없어진다 |
| B-016 | 접기(`flow-bottom-toggle`)·탭(`flow-tab-checks`, 디버그 모드는 `flow-tab-values`·`flow-tab-compare` 가 더 있다) | A-BOTTOM | (없음) | |
| B-017 | 검사 항목(`set-check-{i}`) | A-BOTTOM | (없음) | 누르면 그 노드를 고르고 캔버스를 그 노드로 옮긴다(노드 ID 가 없는 항목은 눌 수 없다) |
| B-018 | 되돌리기(`flow-undo`)·다시 하기(`flow-redo`) | A-TOOL | (없음) | 편집 모드에서 이력이 있을 때만 켜진다. 단축키 Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z·Y(§5.4 — 편집 모드면 캔버스 밖에서도, 입력 칸 제외). 이력은 흐름 사본 100개까지. 아이콘만 있는 단추라 마우스를 올리거나 키보드 초점(focus-visible)을 두면 단추 아래에 즉시 툴팁(`data-tip` — Mac 「되돌리기 (⌘Z)」·「다시 하기 (⌘⇧Z)」, Win 「되돌리기 (Ctrl+Z)」·「다시 하기 (Ctrl+Shift+Z)」)이 뜬다. 꺼진 단추에서도 뜬다. 브라우저 기본 툴팁과 겹치지 않게 `title` 은 두지 않고 `aria-label` 로 이름을 준다 (D-131) |
| B-019 | 찾기 위젯(`flow-find-widget`) — 찾기 칸(`flow-find`)·옵션(`flow-find-case`·`flow-find-word`·`flow-find-regex`)·개수(`flow-find-count`)·이전(`flow-find-prev`)·다음(`flow-find-next`)·닫기(`flow-find-close`), 여는 단추 [노드 찾기](`flow-find-open`) | A-CANVAS(오른쪽 위), 여는 단추는 A-TOOL | (없음) | VS Code 찾기 위젯 방식(바꾸기·선택 영역 안 찾기는 없다). Ctrl/Cmd+F(캔버스 감싸개)나 [노드 찾기] 로 열면 찾기 칸에 초점이 가고 글이 있으면 전체 선택한다(위젯 안에서 다시 눌러도 같다, 브라우저 찾기는 막는다). 룰 ID·룰 이름·노드 라벨로 찾는다 — 기본은 대소문자 무시 부분 일치이고, 칸 안쪽 오른쪽 토글(`aria-pressed`)로 대소문자 구분(Aa)·단어 단위(ab — 앞뒤가 글자·숫자·밑줄이 아니어야 한다, 한글도 글자)·정규식(.*)을 켠다. 잘못된 정규식이면 칸 테두리가 오류 색(`form-error`, `aria-invalid`)이고 결과는 0건이다. 개수는 "2/5", 결과가 없으면 "결과 없음", 글자가 비면 비운다. **Enter(또는 [다음]) = 다음, Shift+Enter(또는 [이전]) = 이전 결과**로만 옮기고 글자·옵션을 바꾸는 동안은 옮기지 않는다 — 첫 Enter 는 첫 결과, 첫 Shift+Enter 는 마지막 결과, 그다음부터 한 칸씩 돌아 끝에서 처음(이전은 처음에서 끝)으로 간다. 한글 조합 중 Enter 는 무시한다. 옮기면 그 노드를 고르고 캔버스를 그 노드로 옮기며 깜빡인다. 접힌 블록 안의 노드면 블록을 펼친다. Esc(위젯 안에 초점이 있을 때)·[닫기] 는 위젯을 닫고 초점을 캔버스로 돌린다. 닫아도 찾을 글·옵션은 남아 다시 열면 그대로다. 위젯 단추는 눌러도 초점을 가져가지 않고(초점은 찾기 칸), 위젯 안의 키는 캔버스 단축키로 가지 않는다. 보기·편집·디버그 모든 모드 |
| B-020 | 단축키 도움말(`flow-help` → `flow-help-panel`) | A-TOOL | (없음) | [?] 단추도 B-018 과 같은 즉시 툴팁(`data-tip`)이고 도움말이 열린 동안은 툴팁을 숨긴다. 지금 모드에서 쓸 수 있는 단축키만 표로 보인다. Mac 이면 「F9·F10·F5 는 fn 과 함께 누른다」 안내. Esc 로 닫을 때 초점이 [?] 단추·도움말 안·문서 본문(body)에 있으면 초점을 캔버스(`flow-canvas`)로 돌려 다음 Esc·단축키가 캔버스에 닿는다(찾기 칸 등 다른 곳의 초점은 그대로). [?] 를 다시 눌러 닫으면 초점을 옮기지 않는다(바깥 누르기로 닫는 동작은 없다) |
| B-021 | 룰 목록 찾기(`flow-rule-panel-find`, 검색 칸 Enter)·줄(`flow-rule-row-{ruleId}`)·[지정](`flow-rule-assign-{ruleId}`) | A-PROPS(룰 목록 섹션) | `search`(RULE) | 룰 ID·룰명으로 찾아 RELEASED 버전이 있는 룰만 보인다. 편집 모드 「룰 목록」: 줄을 선 위로 끌거나 두 번 누르면 끼운다(두 번 누르기는 고른 선, 없으면 END 앞 선 — 끼운 뒤 새 룰에서 나가는 선을 골라 다음 두 번 누르기가 그 뒤에 잇는다). 「룰 지정」(빈 단계·룰 노드를 고름): [지정]·두 번 누르기, 또는 줄을 빈 단계·룰 노드 위에 끌어 놓으면 룰을 지정한다 — 빈 단계는 같은 ID·자리·선·경로의 룰 노드가 되고, 룰 노드는 룰만 바뀐다. 되돌리기 한 번. 흐름에 이미 있는 룰은 줄에 「사용 중」(`flow-rule-used-{id}`) — 막지는 않는다. 찾은 줄은 섹션을 접거나 자리가 바뀌어도 남는다 |
| B-022 | 계속(`dbg-continue`)·한 단계(`dbg-step`)·여기까지(`dbg-run-to`)·처음부터(`dbg-restart`)·끝까지(`dbg-finish`) | A-DBG | `execute` | `execute` 권한(EDIT)이 없으면 꺼지고 툴팁 `디버거는 편집 권한이 있어야 쓸 수 있다`(2단계 P-D3). 실행 중에는 모두 꺼진다(단 [중지]는 예외 — B-031). [여기까지]는 캔버스에서 고른 흐름 노드가 있어야 켜진다. 동작은 §5.2 |
| B-023 | 이전(`dbg-step-back`) | A-DBG | (없음) | 커서를 한 칸 되돌린다(0 아래로는 가지 않는다). 서버를 부르지 않으므로 `execute` 권한과 무관하다. Shift+F10 |
| B-031 | 중지(`dbg-stop`, 아이콘 ■) | A-DBG | (없음) | 기록이 있거나 실행 중일 때 켜지고 **실행 중에도 누를 수 있다**(다른 단추는 실행 중 꺼진다). 서버를 부르지 않으므로 `execute` 권한과 무관하다. Shift+F5(Mac fn+⇧F5). 툴팁 `중지 — 디버그를 끝내고 실행 전으로 (Shift+F5)`. 동작은 §5.2 (디버그 실행) 7) |
| B-024 | 중단점 점(`flow-bp-{nodeId}`)·우클릭 「중단점 켜기/끄기」·F9 | A-CANVAS | (없음) | 룰·빈 단계·IF·병렬·합류에 걸 수 있다. 개인 화면 상태(브라우저 저장소 `rsf:bp:<setId>`)라 권한과 무관하다. 흐름에서 사라진 노드의 중단점은 불러올 때 버린다 (D-125) |
| B-025 | 케이스: 지금 입력 저장(`case-save-current`)·모두 실행(`case-run-all`)·불러오기(`case-load`)·디버그로 열기(`case-debug`)·고치기(`case-edit`)·삭제(`case-delete` → `case-delete-confirm`/`case-delete-cancel`) | A-LEFT(디버그) | `save`(part=CASE)·`execute`(runCases) | [지금 입력 저장]·[고치기]·[삭제]는 편집할 수 있는 세트(담당자·INUSE·`save` 권한)일 때만, [모두 실행]·[디버그로 열기]는 `execute` 권한이 있을 때만 켜진다. 팝업(`case-modal` — 저장 `case-modal-save`·취소 `case-modal-cancel`). 동작은 §5.2 |
| B-026 | 변수 표 핀 칸·값 칸 편집·[비우기]·[되돌리기]·[변수 추가]·[고침 취소]·조사식 ✕(`var-watch-remove-{name}`)·식 평가(`expr-input` Enter)·최근 식(`expr-recent-{i}`) | A-PROPS(디버그) | `validate`(식 파싱) | 식 평가는 `validate` 권한(EDIT)이 없거나 실행 기록이 없으면 칸이 꺼지고 title 로 이유를 보인다. 동작은 §5.2. 값 고치기는 서버를 부르지 않고 고침 대기로 둔다(반영은 B-022) (D-124) |
| B-027 | 아래 탭 값 표(`flow-tab-values`)·실행 비교(`flow-tab-compare`) | A-BOTTOM(디버그) | (없음) | 서버를 부르지 않는다 |
| B-028 | 공간(`flow-space-tool`, `aria-pressed`) | A-TOOLBOX | (없음) | 도구 상자의 도구 하나(4단계 P1 — 툴바에서 옮김). 다시 누르면 [영역 선택] 으로 돌아간다. S1(사용자 승인 추가). 편집 모드에서만 켜진다(보기·디버그 모드는 단추가 없다). 켜고 끌 때 모두 초점을 캔버스로 옮긴다(단추에 초점이 남으면 Esc 가 캔버스 단축키에 닿지 않고, 스페이스+끌기의 스페이스가 단추를 다시 누른다). 흐름 툴바 단추는 모두 마우스로 눌러도 초점을 가져가지 않고(mousedown 기본 동작을 막는다 — 키보드 Tab·Enter 는 그대로), 팔레트 단추는 HTML5 끌기를 살리려고 누르거나 끌어 놓은 뒤 초점을 놓는다. 켜면 캔버스 빈 곳 끌기가 공간 넓히기다(§5.3, 영역 선택보다 이긴다). 한 번 쓰면(놓으면) 저절로 꺼지고, Esc(켜져 있으면 끄기만 하고 선택은 그대로)·편집 모드를 떠나기·다른 세트 열기로도 꺼진다. Alt(⌥)+끌기는 단추 없이 같은 동작이다 (D-128) |
| B-029 | [손](`flow-tool-hand`)·[영역 선택](`flow-tool-select`) | A-TOOLBOX | (없음) | 빈 곳 끌기를 화면 이동/영역 선택으로 바꾼다. 휠·Shift+끌기 영역 선택·다중 선택 키는 모드를 따른다. 누르면 초점을 캔버스로 옮긴다 (D-128) |
| B-030 | 섹션 머리(`flow-section-{id}-head`) | A-PROPS | (없음) | 누르면 펴고 접는다. 종류(룰 세트·룰·분기 등)마다 따로 기억하고 저장하지 않는다 (D-128) |
| B-031 | 새 버전(major)(`set-ver-new-major`)·새 버전(minor)(`set-ver-new-minor`) | A-VER | `copy`(`verKind` = MAJOR·MINOR) | 직전(최신) RELEASED 의 흐름·룰 목록을 복사해 `BASE_VER` 를 그 버전으로 둔 DRAFT 를 만들고 그 DRAFT 로 옮긴다(번호는 세트 최대 버전에서 major 는 정수부+1, minor 는 +0.001. 버전이 하나도 없으면 1.000 과 빈 목록). 폐기 세트·미적용 버전이 이미 있음(MDM006)·번호 상한이면 꺼진다(`flags.canNewMajor`·`canNewMinor`, 폐기 세트는 둘 다 꺼진다)(D-144) |
| B-032 | 삭제(`set-ver-delete`) | A-VER | `delete`(target `VERSION`) | 내 DRAFT 만 지운다. 하나뿐인 DRAFT 를 지우면 버전이 없는 세트가 되어 빈 흐름·읽기 전용으로 열린다 |
| B-033 | 확정(`set-ver-confirm`) | A-VER | (화면 이동 `dme/ruleSetConfirm`) | 내 DRAFT 이고 RBAC `confirm` 이 있을 때만 켠다. 확정 화면에서 검사 4가지와 적용 시각을 거쳐 확정한다. 확정 자체의 action 은 그 화면의 `confirm` |
| B-034 | 확정취소(`set-ver-cancel-confirm`) | A-VER | `delete`(target `CONFIRM`) | 아직 적용되지 않은 확정 버전을 DRAFT 로 되돌린다(ADR-0002 D8-10) |
| B-035 | 선점(`set-ver-lock`) | A-VER | `lock` | 소유자 없는 DRAFT 의 소유자가 된다 |
| B-036 | 해제(`set-ver-unlock`) | A-VER | `unlock` | 내 DRAFT 의 소유를 푼다 |
| B-037 | 넘기기(`set-ver-handover`) | A-VER | `handover` | 내 DRAFT 의 소유자를 다른 담당자로 바꾼다 |

### 5.1-1 캔버스·표 안의 인라인 동작 (GB-NNN)

| 버튼ID | 버튼명 | 소속 | 핸들러 | 설명 |
|---|---|---|---|---|
| GB-001 | 룰 박스 링크 아이콘(`flow-rule-open-{nodeId}`) | 캔버스 RULE 노드 | `openRuleEdit(ruleId)`(`@/dme/rule-handoff`, 버전 없음) | 룰 화면 탭을 연다. **박스 누르기는 선택 + 속성 패널만 열고 룰 화면을 열지 않는다.** 두 번 누르기는 아무것도 하지 않는다. 디버그 모드에서는 값을 함께 넘겨 룰 화면 값 테스트 칸을 채운다 — 커서 노드(실행 전)면 커서 시점 변수 값(그 노드 실행 전 값, 변수 표와 같다), 커서 앞에서 실행된 노드면 마지막 실행 기록의 읽은 값(`reads`), 커서 뒤에만 있는 노드는 값 없이. 우클릭 [룰 편집 열기]도 같다 |
| GB-002 | (변수 링크 `set-var-link-{이름}`) | 세트 입출력 표 | DICT → `openMdmPage("dma/columnMng")`(파라미터 없음, D13), 결과 변수 → 만드는 첫 룰의 `openRuleEdit` | PROG·NONE 은 링크 없음(title "컬럼 사전 밖 이름이라 갈 곳이 없다") |
| GB-003 | 룰 박스 누르기 | 캔버스 | 선택 → 속성 패널 | 룰 노드의 속성 패널은 입력 변수(`flow-prop-input-{이름}`)의 출처·앞 룰 결과 여부, 결과 변수(`flow-prop-result-{이름}`), 그 노드에 걸린 검사 문구를 보인다 |
| GB-004 | 선 위 [+](`flow-edge-add-{edgeId}`) | 캔버스 선(편집 모드) | 메뉴 열기(`{kind:"edge", via:"plus"}`) | 룰 넣기·IF 넣기·병렬 넣기·(클립보드가 있으면) 붙여넣기. 누른 자리 화면 좌표에 뜬다 |
| GB-005 | 선 라벨 두 번 누르기(`flow-edge-label-{edgeId}`) | 캔버스 선(편집 모드, IF 의 「그 외」가 아닌 갈래만) | 즉석 조건식 입력 칸 | 3단계 P-D17 — 라벨은 갈래 이름을 보이지만 여는 칸은 **조건식(`cond`)** 이다. Enter 확정(속성 패널과 같은 `updateEdge`, 되돌리기 합치기 키 `cond:{edgeId}`), Esc·칸 밖 누르기·초점 잃음은 취소 |
| GB-006 | 중단점 점(`flow-bp-{nodeId}`) | 캔버스 노드(디버그 모드) | `toggleBreakpoint(nodeId)` | 노드 선택은 바뀌지 않는다 |
| GB-007 | 룰 목록 줄 두 번 누르기 | 오른쪽 룰 목록 섹션(편집 모드) | `insertListRule(고른 선 또는 END 앞 선)` / 「룰 지정」이면 `assignRule(고른 노드)` | B-021 |

### 5.2 버튼별 동작 상세

| 버튼ID | 트리거 | 선행 조건 | 동작(단계별) | 호출 액션 |
|---|---|---|---|---|
| (세트 열기) | 후보 클릭·넘겨받은 setId | dirty 면 확인 "저장하지 않은 변경이 있습니다. 버리고 이동할까요?" | `view{setId, ver?}`(`ver` 가 비면 서버가 고른다) → 세트·흐름·멤버 룰 입출력·검사·조건식 IO(`condIo`)·**테스트 케이스 목록(`cases`)**·`editable`·`restorable`·`versions`(VER 내림차순, 행마다 `verStatus`·`cancelConfirmable`)·`flags`(`canNewMajor`·`canNewMinor`·`nextMajor`·`nextMinor`·`unappliedCount`·`currentVer`·`canDeprecate`·`canEditCases`)·`me`. 흐름은 `toEditFlow` 로 편집 모델이 되고 모드는 보기다. 편집 이력은 비운다. 다른 세트로 바뀌면 선택·접힘·디버거 기록과 커서를 지우고 그 세트의 중단점·조사식·최근 입력을 브라우저 저장소에서 읽는다. 저장된 흐름을 읽을 수 없으면 MDM026 을 문장으로 보인다 | `view` |
| B-002 | 클릭 | 위 조건 | 1) `save{setId, ver, setName, description?, rowVersion, flowJson}`(`ver` 필수 — `rowVersion` 은 그 버전 행의 값) — `flowJson` 은 `flowJsonOf(flow)`(P2 정규 JSON 과 같은 키 순서). `grids` 는 보내지 않는다 2) 서버 순서: 길이(262,144자) → 형식(MDM021) → 룰 ID 규칙 → 담당자 → 세트 저장 검사(거부가 있어도 막지 않고 응답 checks 에 싣는다) → 트랜잭션: 부모 조회 → 폐기 세트면 MDM009 → 내 DRAFT 가드(`beginDraftWrite`, §아래 D-144 문단과 같은 코드) → DRAFT 행의 정규 JSON·펼친 `RULE_IDS` 갱신 → 부모의 세트명·설명 갱신 3) 성공 "저장 · row_version N" + 경고 줄(거부 검사는 아래 검사 결과에 이미 있어 경고 줄에서 뺀다) → 서버 정규 흐름으로 다시 불러온다. **모드와 되돌리기 이력은 그대로다**(3단계 P1 — 편집 모드에서 저장하면 편집 모드에 남는다. 폐기·되살리기 뒤 편집할 수 없게 되면 보기로 내린다) 4) 입력·상태 거부(MDM021·MDM009·MDM001 등)는 서버 `meta.message`(`set-message`), 편집 중 흐름은 둔다 5) MDM001 은 "다른 창에서 바뀌었습니다. 다시 불러오세요" + 다시 불러오기 6) `flowJson` 없는 옛 목록 저장이 `FLOW_JSON` 이 있는 세트에 오면 `FLOW_READONLY` 로 거부한다(§6.2 XV-019) | `save` |
| (조건식 IO) | IF 의 "그 외"가 아닌 갈래의 `(id, cond)` 가 바뀜 | 편집 모드 | 400ms 디바운스 뒤 `validate{flowJson}` → `condIo`(선 ID → 조건식이 읽는 변수의 출처·타입). 요청 순번으로 늦게 온 응답은 버리고(Local-Rules §11), 응답을 기다리는 동안(`condIoPending`) 저장을 막는다. 실패하면 오류 창 + 기다림 해제(condIo 는 그대로) | `validate` |
| B-003 | 폐기 → 폐기 확인 | INUSE·미적용 버전 없음 | 1) 폐기를 누르면 경고 "폐기하면 이 세트를 부르는 호출은 판정 오류가 난다."와 폐기 확인/취소 2) 폐기 확인 → `delete{setId, target:"SET"}` 3) "폐기. 행은 남기고 되살릴 수 있다" | `delete` |
| B-004 | 클릭 | DEPRECATED | `restore{setId}` → 저장된 흐름으로 검사를 다시 돌려 거부가 없을 때만 INUSE. "되살림" + 경고. 저장된 흐름이 손상됐으면 MDM026 | `restore` |
| B-010 | 클릭·Enter | 결과 변수 입력 | `search{target:"GUIDE", resultVar}` → 오류(`set-guide-error`) 또는 "제안 순서 · 1. A → 2. B …" + "고르기" 배지(한 결과 변수를 만드는 룰이 둘 이상) | `search` |
| (디버그 실행) | [한 단계]·[계속]·[여기까지]·[처음부터]·[끝까지]·F10·F5 | `execute` 권한, 실행 중 아님, 입력 오류 없음 | 1) **새로 실행하는 경우** — 기록이 없거나, 기록이 낡았거나(흐름 구조가 실행 뒤 바뀜), 지금 입력이 기록 입력과 다르다(3단계 P-D9). 그때 `execute{flowJson, recordJson, evalTs?}` 를 **저장하지 않은 현재 흐름**으로 보낸다(폼에서 만든 레코드, `dbg-json` 이 있으면 그것, 빈 판정 시각은 보내지 않는다). 응답의 실행 기록과 **그때의 흐름 사본**을 결과에 두고, 바로 전 결과는 「이전 실행」(한 개)으로 보관한다. 실행에 성공한 입력은 최근 입력(10개)에 기억한다 2) **기록이 있는 동안은 서버를 다시 부르지 않고** 커서만 옮긴다(스펙 §4.2 — 실행이 결정적이라 미리 끝까지 돌리고 한 칸씩 보여 주는 것이 진짜 단계 실행과 결과가 같다) 3) 커서 위치: 새 실행 직후 — [한 단계]·[처음부터] 0, [계속] 중단점 노드가 처음 나오는 칸(0 포함, 없으면 끝), [여기까지] 고른 노드가 처음 나오는 칸, [끝까지] 끝. 기록이 있을 때 — [한 단계] 한 칸(끝에서 멈춤), [계속] 커서 **뒤**에서 중단점 노드가 처음 나오는 칸(없으면 끝), [여기까지] 커서 뒤에서 고른 노드가 처음 나오는 칸, [처음부터] 0, [끝까지] 끝, [이전] 한 칸 뒤로 4) [여기까지]로 고른 노드가 커서 뒤에 없으면 알림(`dbg-notice`) — 앞에 있으면 「이 노드는 이미 지났다. [처음부터] 뒤 다시 누른다」, 기록에 없으면 「이 입력으로는 이 노드를 지나지 않는다」 5) 요청을 보내지 못하면(서버 거부·입력 오류) 오류 문구만 두고 기록·커서는 그대로. 늦게 온 응답은 요청 순번·세트·흐름 버전으로 버린다. 6) **고침 대기가 있으면**(4단계 E4) [한 단계]·[계속]·[여기까지]·[끝까지]는 지금 기록의 고친 값에 대기를 합쳐(같은 지점은 값을 합치고, 뒤 지점의 고친 값은 버리며 「뒤에서 고친 값 N건을 지웠다」) `execute{flowJson, recordJson, evalTs?, editsJson}` 로 처음부터 다시 실행하고, 새 기록 위에서 커서 k 에서 그 동작을 한다. 고친 값이 든 기록도 입력이 같으면 낡지 않았다. [처음부터]는 고친 값을 모두 지운다 — 고친 값이 든 기록이면 edit 없이 다시 실행한다. 입력·흐름 구조가 바뀌거나 [이전]·커서 이동으로 자리를 옮기면 대기를 버린다(자리 옮김은 「자리를 옮겨 고침 대기 N건을 버렸다」). `editsJson` 은 `[{beforeSeq, nodeId, values:{이름: 값}}]` 이고 값은 `recordJson` 과 같은 JSON 원형(숫자는 적은 글자 그대로 — `1.10` 보존, 불린, `null`, 글자)이다 7) **[중지](`dbg-stop`, Shift+F5)** — 서버를 부르지 않는다. 기다리던 응답이 있으면 요청 순번을 올려 버리고, 기록·커서·고침 대기·알림을 비워 「실행 전」 상태로 돌린다. 입력·중단점·조사식·최근 입력·이전 실행(실행 비교)은 남는다. 기록이 있거나 실행 중일 때 켜지고 실행 중에도 누를 수 있다. `execute` 권한과 무관하다. 8) **룰 버전 모드(D-156)** — 새로 실행할 때 「룰 버전」 칸(D-021) 값을 `ruleVersions` 로 함께 보낸다(`RELEASED` 면 칸 없이 보내도 같다). 모드를 바꾸면 지금 입력이 기록 입력과 달라진 것이라 다음 동작이 새로 실행하고, 고침 대기가 있으면 모드를 바꿀 때 입력 변경으로 보고 버린다. 고친 값 재실행은 기록이 만들어진 모드를 쓴다. 서버 응답: `{trace, warnings}`(§11 N-16)에 응답 `ruleVersions`·`draftVersions` 가 더해진다 | `execute` |
| (조사식) | 변수 표 핀 칸 누르기 | 디버그 모드 | 이름을 `var-watches` 에 더하거나 뺀다(대소문자 무시). 값은 커서 자리 값, 아직 없으면 「아직 없음」. 세트별 브라우저 저장소 `rsf:watch:<setId>` | (없음) |
| (식 즉석 평가) | 식 칸 Enter | 실행 기록이 있고 `validate` 권한 | 1) `validate{exprText}` 로 **서버가 파싱만** 한다(`ast`·`refVars`·`supported`·`problems`, 3단계 P-D1) 2) 화면이 브라우저 `evalex` `evaluate` 로 커서 자리 변수(세트가 선언한 타입으로 바꿔 넣는다)에 대해 평가한다 3) 결과 `expr-result`(`data-kind`): 참·거짓·NULL·값·「오류 — …」. `supported=false` 이거나 평가기가 폴백 신호를 내는 식(평가 시각에 기대는 함수, LIST 값 변수를 읽는 식, 3단계 P-D15)이면 「화면에서 계산할 수 없는 식이다」만 보이고 서버 평가를 부르지 않는다 4) 「참고용이다. 실행 판정은 서버가 한다」를 작게 보인다. 최근 식 5개 `rsf:expr:<setId>` | `validate` |
| (케이스 저장) | [지금 입력 저장] → 팝업 [저장] / [고치기] → [저장] | 담당자·폐기 아님(`flags.canEditCases`)·`save` 권한, 입력 오류 없음 | `save{part:"CASE", setId, caseId?, rowVersion?, caseName, inputJson, evalTs?, expectedJson?, description?}`. 새 케이스는 서버가 같은 세트 안 최대 번호 + 1 로 발급. 성공하면 `view` 를 다시 불러 **`cases` 만** 받는다 — 세트 흐름·모드·dirty·이력·커서는 건드리지 않는다(3단계 P-D11). 옛 결과(통과·실패)는 그 케이스에서 지운다. 저장이 MDM001(다른 창에서 바뀜/동시 저장)이면 목록을 다시 읽고 충돌 문구. 폐기된 세트는 MDM009 | `save` |
| (케이스 삭제) | [삭제] → [지우기] | 케이스를 고름 | 두 단계(Local-Rules §9). `save{part:"CASE", setId, caseId, rowVersion, caseDeleted:true}` 뒤 케이스 목록만 다시 읽는다 | `save` |
| (케이스 모두 실행) | [모두 실행] | `execute` 권한, 케이스 1건 이상 | `execute{setId, flowJson(현재 흐름 — 저장 전 포함), runCases:true, caseIds(콤마로 이은 문자열)}` → `{cases:[{caseId, caseName, outcome, pass, mismatches, finalValues, errors}]}`(`trace` 는 null). 목록 「마지막 결과」 칸이 통과·실패·실행만(`pass=null`)으로 바뀌고 요약 `case-summary` 「8/10 통과」(분모는 기대값이 있는 케이스만, `pass=null` 은 「· 실행만 N건」 로 따로). 실패한 케이스를 고르면 `case-diff` — 기대·실제 표(실제가 null 이면 결과에 그 키가 있을 때 「NULL」, 키가 없으면 「결과에 없음」으로 가른다), 오류로 끝난 케이스는 오류 문장 목록(`case-diff-error-{i}`, 단계·코드는 title). 늦게 온 응답은 순번으로 버린다 | `execute` |
| (케이스 불러오기) | [불러오기] / [디버그로 열기] | 케이스를 고름 | 입력을 폼에 채운다(값이 모두 글자·null 인 객체면 폼만, 숫자·불린 값이 있으면 뜻을 잃지 않게 보낼 원문을 JSON 칸에 둔다). [디버그로 열기]는 이어서 [처음부터] 를 누른 것과 같다 — 바뀐 입력이므로 새로 실행한다 | `execute` |

빈 단계(TASK)는 한 단계로 멈추고 지나간다. 변수 패널은 바뀌지 않는다(갈래 안이면 그 갈래 범위 값). 값 표에 열이 없다.

디버그 툴바 상태 문구(`dbg-status`, 커서 k 는 「노드 k 실행 전」 — N-19): 기록이 없으면 `아직 실행하지 않았다. [한 단계]·[계속]으로 시작한다`, 기록 노드가 0개면 `실행 전 오류 — {첫 위반 문구}`, k < n 이면 `{k+1}/{n} · {nodeId} 실행 전`, k = n 이고 마지막 노드가 오류면 `오류로 멈춤 — {nodeId}: {첫 위반 문구}`, 그 밖 k = n 이면 `완료 · {n}단계 · 결과 변수 {m}개`, 기록에 고친 값이 있으면 ` · 고친 값 N건`, 고침 대기가 있으면 ` · 고침 대기 N건` 이 붙고(4단계 E4), 실행 중에는 ` · 실행 중`이 붙는다. 흐름 구조가 실행 뒤 바뀌면 문구 옆 배지 `dbg-stale` 「지난 흐름 기준」(툴팁: 흐름 구조가 이 실행 뒤 바뀌었다. 다음 동작에서 새로 실행한다). 값 표 `sim-values`(행 = 변수, 열 = 단계, 바뀐 칸 배경 강조·지금 단계 열 테두리, 값 없음은 `—`), 경고 `sim-warnings`(코드 배지 + 문구), 노드 상세 `sim-detail`. 실행 비교 `run-compare`: 바로 전 실행과 지금 실행의 최종 변수 이전·지금·같음/다름 표(`run-compare-values`)와 한쪽 실행에만 지난 노드(`run-compare-path` — 「이전에만」 `run-compare-only-before`·「지금만」 `run-compare-only-after`). 이전 실행이 없으면 안내 문구. 변수 패널: 커서 k 자리의 변수 전체(이름 순)를 보이고 직전 노드가 바꾼 값은 노란 배경, 새로 생긴 값은 「새」 배지. 고친 값은 「고침」(지금 값이 고친 값과 같은 동안), 보내지 않은 값은 「고침 대기」 배지다. 병렬 갈래 안에서는 그 갈래 범위의 값을 보인다. 노드 상세는 **커서 앞에서 실행된** 노드만 보이고 아니면 「아직 실행하지 않은 노드다」. 기록이 없으면 「실행하면 커서 시점 값이 보인다」.

**DRAFT 실행 표시(D-156)**: 마지막 실행이 「내 DRAFT 우선」(응답 `ruleVersions` = `MY_DRAFT`)이면 `dbg-stale` 옆에 경고 배지 `dbg-draft-run` 「내 DRAFT 우선으로 실행 · 흐름의 DRAFT 룰 n개·세트 m개」가 보인다. n·m 은 엔진이 흐름 준비 때 묻는 룰·세트(하위 세트 포함)라 지나가지 않은 갈래의 DRAFT 도 센다. 룰 노드 상세는 `버전 1.003` 옆에 「DRAFT」 배지(`sim-detail-draft`)를 붙이고, 조건은 응답 `draftVersions.rules[ruleId]` 와 노드 `ver`(`normVer` 로 맞춤)가 같을 때뿐이라 지나간 노드에만 붙는다. 하위 세트 프레임 머리(`FrameDetail`)는 `draftVersions.sets[setId]` 가 있으면 「하위 세트 S · DRAFT 2.001」(`frame-detail-draft`)로 보인다. 캔버스 노드 위 표시는 하지 않는다(후속 F4). 서버 오류 글에 「내 DRAFT 버전」 머리말이 있으면(MDM026) 글 끝에 「[적용 중(기본)] 으로 바꾸면 RELEASED 로 돌릴 수 있다」를 붙인다. 최근 입력 목록은 내 DRAFT 우선 항목의 라벨 앞에 「DRAFT · 」를 붙이고 고르면 모드도 함께 바뀐다.

**실행 비교의 모드 차이(D-156)**: 이전 실행과 지금 실행의 모드가 다르면 표 위에 `run-compare-mode`(`role="status"`) 「이전 실행은 {적용 중|내 DRAFT 우선}, 지금은 {…}으로 돌렸다」가 보인다. 같으면 보이지 않는다.

**케이스 일괄 실행의 모드(D-156)**: [모두 실행]은 같은 「룰 버전」 칸 값을 `ruleVersions` 로 보낸다. 내 DRAFT 우선으로 돌렸으면 결과 머리에 `case-draft-run`(`role="status"`) 「내 DRAFT 우선으로 돌렸다 — 확정 검사는 적용 중 버전으로 돌린다 · DRAFT 룰 R1·R2」(DRAFT 룰이 없으면 「없음」)가 보인다. DRAFT 목록은 일괄 실행 전체에 한 묶음이다. [지금 입력 저장]의 기대값 채우기는 내 DRAFT 우선 기록으로도 채우되 막지 않고, 그때 케이스 팝업에 `case-edit-draft-note` 「내 DRAFT 우선으로 돌린 결과다. 룰 DRAFT 를 확정해야 세트 확정 검사가 이 기대값으로 통과한다」를 보인다.

### 5.3 캔버스 동작

| 동작 | 설명 |
|---|---|
| 노드 누르기 | 선택하고 오른쪽 패널을 그 노드의 속성으로 바꾼다. 빈 곳을 누르면 선택이 풀린다. 보기 모드에서도 선택·속성 보기는 된다(읽기 전용) |
| 다중 선택·영역 선택 | 편집 모드에서 Shift(또는 Ctrl·Meta)+누르기로 노드를 더한다. **빈 곳을 그냥 끌면 영역 선택**이다(Figma 방식, S1 — React Flow `selectionOnDrag`, `selectionMode` 는 **부분 포함**(`partial`): 상자에 조금이라도 걸린 노드·메모가 골라진다). Shift+끌기도 영역 선택이다. 고른 결과는 다중 선택 목록으로 올라가고([그룹]·정렬·화살표 옮기기·Delete 가 쓴다 — 복사·복제는 여러 선택을 쓰지 않고 단일 선택 노드 하나만 본다) 여러 노드·메모를 고른 채 끌면 함께 움직이며 되돌리기 한 칸이다. Esc 는 선택을 비운다. 영역 선택을 시작하면 단일 선택(속성 패널 대상인 노드·선)을 푼다. 메뉴(「메모 더하기」 등)·찾기·검사 항목처럼 캔버스 밖에서 하나를 고르면 캔버스 선택도 그 하나로 맞춘다 — 화살표·정렬과 Delete·속성 패널이 늘 같은 대상을 가리킨다(FF M1). 노드 누르기(Shift 로 더하기·빼기 포함)는 React Flow 선택 그대로다. 상자는 그룹 틀을 고르지 않는다(그룹은 제목을 눌러 고른다). 영역 선택 뒤 React Flow 가 고른 노드 위에 덮는 선택 상자(`nodesselection-rect`)는 누름을 받지 않아 우클릭 메뉴·누르기·링크 아이콘·손잡이가 아래 노드·선으로 간다. 메모·그룹은 다중 선택 목록에 넣지 않는다. [그룹]은 이 목록(없으면 고른 노드 하나)으로 그룹을 만든다 |
| 화면 이동·확대(S1) | **편집 모드**: 스페이스+끌기·가운데 버튼 끌기·트랙패드 두 손가락 스크롤(휠)로 화면을 옮기고, 핀치·Ctrl(Mac ⌘)+휠로 확대한다(React Flow `panActivationKeyCode="Space"`·`panOnDrag=[1]`·`panOnScroll`·`zoomOnPinch`, `zoomActivationKeyCode` 는 설치본 기본값 — Mac Meta, 그 밖 Control). 스페이스는 입력 칸에 초점이 있으면 가로채지 않는다(React Flow 내장 판정). 우클릭은 그대로 메뉴다. **보기·디버그 모드**: 지금처럼 빈 곳 끌기 = 화면 이동, 휠 = 확대 |
| 공간 넓히기(S1, 사용자 승인 추가) | 편집 모드에서 [공간](B-028)을 켜거나 Alt(⌥)를 누른 채 **빈 곳**을 끈다(노드·선·손잡이 위에서 시작하면 해당 없음). 누른 자리가 기준이고, 처음 화면 6px 을 넘는 순간 주축으로 방향이 정해진다 — 가로로 더 끌었으면 가로(기준선은 세로선 x = 누른 x), 아니면 세로(기준선은 가로선 y = 누른 y). 정한 뒤 방향은 바뀌지 않는다. 끄는 동안 기준선을 점선으로 그리고 **기준선 너머**를 끈 거리만큼 화면에서만 옮긴다. 너머 판정은 **상자 좌상단**이다 — 가로면 노드·메모 상자 왼쪽 x ≥ 기준선, 세로면 상자 위 y ≥ 기준선(기준선에 걸친 상자도 너머), 꺾는 점은 점마다 같은 규칙. 음수(줄이기)도 되며, 밀리는 것 가운데 기준선에 가장 가까운 것이 기준선을 넘지 않는 데서 멈춘다(겹침이 아니라 순서 유지가 기준). 놓으면 편집 한 번(되돌리기 한 칸, `shiftSpace`): `view.positions` 를 **모든 노드의 그린 위치**(너머는 끈 거리를 더함)로 채우고(전부 고정), 메모·꺾는 점도 같은 규칙으로 옮긴다. 그룹 틀은 멤버에서 계산하므로 따로 적지 않는다. 접힌 블록은 접힌 상자로 판정하고 숨은 멤버·숨은 선의 꺾는 점은 블록과 같은 만큼 옮긴다(숨은 멤버 위치는 블록 끌기와 같은 기준 — 전체 흐름의 그린 자리를 블록에 맞춘 값). 방향이 정해지기 전에 놓았거나 옮긴 거리가 0 이면 기록이 없다. **알려진 한계**: 블록을 접은 채 쓰면 접힌 표시의 자리(블록 아래 노드는 접힌 배치 기준)로 모두 고정되므로, 펼쳤을 때 블록 멤버가 아래 노드와 겹칠 수 있다(고정 노드끼리라 겹침 풀기 대상이 아니다 — 펼친 뒤 [자동 정렬]이나 끌기로 푼다). 끄는 동안 page 를 다시 그리지 않고 배치(dagre)도 다시 돌지 않는다(캔버스 안 저장소, Local-Rules §16). [자동 정렬]은 이 결과도 초기화한다 |
| 노드 끌기 | 편집 모드에서 위치를 바꾼다(`view.positions` 저장). 선 위에 놓았으면 「놓인 노드 옮기기」(아래), 아니면 위치만 바뀌므로 구조가 아니라 디버거 표시는 유지된다. 분기를 끌면 안쪽 노드(병렬은 짝 합류 포함, IF 는 모이는 자리 앞까지)까지 블록 전체가 같은 만큼 움직인다 |
| 정렬·간격 고르게(A1, Figma 식) | 편집 모드에서 흐름 노드·메모를 **2개 이상** 고르면(영역 선택·Shift 누르기, 그룹 틀은 세지 않는다) 여섯 맞춤(왼쪽·가로 가운데·오른쪽·위·세로 가운데·아래)을 쓸 수 있고, **3개 이상**이면 가로·세로 간격 고르게도 된다. 맞춤 기준은 **고른 것들의 경계 상자**이고 크기가 달라도 그 상자의 가장자리·가운데에 맞춘다. 간격 고르게는 그 축의 **양 끝을 고정**하고 사이 빈 간격을 같게 한다(상자 크기를 뺀 뒤 나눈다). 기준 위치는 지금 **그린 위치**(겹침을 푼 자리)이고, 하나라도 움직이면 고른 노드 전부(안 움직인 기준 노드 포함)를 그린 위치로 `view.positions` 에 적어 고정하고(겹침 해소가 기준을 밀지 않게), 메모는 `view.notes` 에 적는다. 분기(IF·병렬, 접힘·펼침 모두)를 옮기면 끌기와 같이 블록 멤버·합류가 같은 만큼 함께 간다(블록 멤버가 선택에 같이 들어 있으면 따로 세지 않는다). 맞춤 기준 상자는 고른 노드 상자 그대로이고 블록 경계로 넓히지 않는다. 접힌 분기는 룰 크기 상자로 맞춘다. 선의 꺾는 점은 옮기지 않는다. 한 번 = 편집 한 번(되돌리기 한 칸), 이미 맞아 있으면 기록하지 않는다. 우클릭 메뉴 「정렬」(§5.5)과 단축키(§5.4)로 한다 |
| 화살표로 조금씩 옮기기(A1) | 편집 모드에서 캔버스에 초점이 있고 흐름 노드·메모를 하나 이상 고른 상태의 ←→↑↓ = 흐름 좌표 1px, Shift+화살표 = 10px. 고른 것 모두를 같은 만큼 옮기고 위치 쓰기는 정렬과 같다. 1초 안에 같은 대상을 이어 옮기면 편집 이력을 한 칸으로 합친다(`nudge:{고른 ID}`). 고른 것이 없으면 아무 일 없고 `preventDefault` 도 하지 않는다(화면 스크롤 등 기본 동작 유지). React Flow 내장 화살표 이동(`disableKeyboardA11y`)은 계속 끈다 |
| 맞춤 안내선·스냅(G1, 사용자 요청 2026-10-01 — Figma식 편집 2번) | 편집 모드에서 노드·메모를 끌면(여러 개를 고른 채 끌면 **묶음 경계 상자**) 끄는 대상의 왼쪽·가운데·오른쪽 x 와 위·가운데·아래 y 를 끌지 않는 **보이는** 흐름 노드·메모(접힌 블록은 접힌 상자, 룰 크기)의 같은 6개 기준과 견준다. 화면 거리 **6px 안**(흐름 좌표 `6/zoom`)이면 그 자리에 붙는다. 축마다 가장 가까운 하나에만 붙고(거리가 같으면 왼·가운데·오른쪽, 위·가운데·아래 순서로 앞의 것), 붙은 축마다 안내선 하나를 그린다 — 맞은 노드와 끄는 대상 둘을 잇는 길이의 1px 실선(`--color-primary`, `flow-snap-guide`, `data-axis` x = 세로선·y = 가로선). 같은 기준값인 노드가 여럿이면 끄는 대상과 가장 가까운 노드와 잇는다. 안내선은 끄는 동안만 보이고 놓으면 사라진다. 놓으면 붙은 자리가 기존 끌기처럼 편집 한 번(되돌리기 한 칸)으로 저장된다. 이때 안내선이 이은 대상(축마다 하나) 가운데 저장 위치가 없는(고정 안 된) 흐름 노드는 지금 그린 위치로 같은 편집에 함께 적어 고정한다 — 겹침 풀기(Ruling 19)가 맞춘 대상을 밀어 정렬이 깨지지 않게(FF I2, 정렬 A1 의 「고른 것 전부 고정」과 같은 방식). 접힌 분기는 제 크기 기준 좌표로, 분기면 블록 멤버도 그린 위치로 적는다. 이미 저장 위치가 있는 대상과 메모는 다시 적지 않는다. 분기를 끌면 짝 합류·안쪽 노드도 붙은 만큼 함께 가며, 함께 움직이는 블록 멤버와 그룹 틀은 기준이 되지 않는다. **Alt(⌥)를 누른 채 끌면 붙지 않는다**(끄는 프레임마다 포인터 이벤트의 `altKey` 로 본다 — 노드 위에서 시작한 끌기라 빈 곳 Alt+끌기인 공간 넓히기와 겹치지 않는다. Figma 는 Ctrl 이지만 Mac 의 Ctrl+누르기는 우클릭이다). **끼우기 대상 선이 강조된 동안은 붙이지 않고 안내선도 없다**(놓으면 끼우기가 이긴다). 격자 스냅은 없다. 후보 기준값은 끌기 시작 때 한 번 모아 정렬하고 프레임마다 이분 탐색한다 — 끄는 동안 page 를 다시 그리지 않고 배치(dagre)도 다시 돌지 않는다(Local-Rules §16). 보기·디버그 모드는 끌기가 없어 해당 없다 |
| 그룹 크기(G2, 4단계) | 편집 모드에서 그룹을 고르면(제목 누르기) 틀의 네 모서리·네 변에 손잡이가 뜬다. 끌면 그 변(모서리는 두 변)이 움직이고, 끄는 동안은 화면에서만 바뀌며 놓을 때 한 번 기록한다(되돌리기 한 칸). 크기는 구성 노드 경계에 더한 여백(`view.groups[].pad`, 0~2000)으로 저장하므로 구성 노드를 옮기면 틀이 따라가고 구성 노드보다 작게는 줄지 않는다. 크기를 바꿔도 소속은 바뀌지 않는다(틀 안으로 들어온 노드를 넣지 않는다). 보기·디버그 모드도 저장된 크기로 그린다 (D-127) |
| 노드 크기(S1) | 편집 모드에서 룰·빈 단계 노드 하나만 고르면 오른쪽 변·아래 변(각 75% 자리 — 가운데는 잇기 손잡이)·오른쪽 아래 모서리에 손잡이(`flow-node-grip-{nodeId}-{e\|s\|se}`)가 뜬다. 왼쪽 위는 고정이고 너비 232~640·높이 68~320 으로 자른다. 끄는 동안은 화면에서만 바뀌고 놓을 때 한 번 기록한다(되돌리기 한 칸). 기록할 때 그린 위치 전부를 저장 위치로 적어 이웃이 밀리지 않으며, 커져서 겹치면 겹친 채 둔다([자동 정렬]이 노드별 크기로 다시 놓는다). 접힌 블록·분기·시작·끝·메모에는 손잡이가 없다 |
| 선 잇기·지우기 | 편집 모드에서 노드에 마우스를 올리면 네 변(위·오른쪽·아래·왼쪽) 가운데에 잇기 손잡이(`flow-handle-{nodeId}-{side}`)가 보인다(C1, Ruling 28). **어느 손잡이에서 끌어도 그 노드에서 나가는 선**이고, 대상 노드의 **몸통 어디에나** 놓으면 이어진다(`connect` — 끈 노드 → 놓은 노드, 편집 한 번 = 되돌리기 한 칸). 대상의 변 손잡이 위나 연결점 20px 안(React Flow `connectionRadius` 기본값)에 놓아도 그 노드로 잇는다. 시작(START)은 들어오는 선이 없어 네 손잡이 모두 나가기이고 놓을 수 없다(거부), 끝(END)은 나가는 선이 없어 손잡이가 없고 놓기만 된다. 자기 자신에 놓거나 빈 곳에 놓으면 아무 일도 없다(기록 없음). 같은 두 노드를 잇는 선이 이미 있으면 거부한다(편집 실패 알림). **선은 손잡이와 관계없이 늘 출발 노드 아래 가운데 → 도착 노드 위 가운데로 그린다** — 흐름 JSON 에는 손잡이 개념이 없고(선 = from→to) 네 손잡이는 잡기 편하게 하려는 것일 뿐이다. 손잡이를 누르기만 하고 다른 노드를 누르는 잇기(React Flow `connectOnClick`)는 끈다 — 손잡이를 잘못 누른 뒤 노드를 눌러 선이 생기지 않게. 손잡이는 `nodrag` 라 누르면 노드 끌기·영역 선택·공간 넓히기가 시작되지 않고, 노드 끌기는 손잡이 밖 몸통에서 시작한다. 끄는 동안의 연결 상태는 React Flow 안에만 있어 page 를 다시 그리지 않고 배치(dagre)도 다시 돌지 않는다. 보기·디버그 모드에는 손잡이가 없다. 고른 선의 끝 손잡이(R1, 노드 바깥쪽 원)와 위·아래 잇기 손잡이는 노드 가장자리에서 몇 px 겹치는데, 겹친 곳은 노드 층이 위라 잇기 손잡이가 눌린다(끝 손잡이는 바깥쪽을 잡는다). 선을 고른 뒤 Delete·Backspace 로 지운다(`removeEdge` — 키는 단축키 디스패처가 받는다, §5.4) |
| 팔레트로 끼우기 | 팔레트 **누르기**의 끼울 선은 **고른 선**이다. 고른 선이 없으면 END 로 들어가는 선이다(2단계 P-D10). [룰]은 빈 단계를, [IF]는 분기와 「갈래 1」 빈 단계(「그 외」는 끼운 선의 도착으로 바로. 끼운 선의 도착이 끝 노드면 모이는 자리 빈 단계를 하나 더 두어 IF→갈래 1 빈 단계→모이는 자리, IF→모이는 자리(그 외), 모이는 자리→끝 모양이 되고 노드가 셋 늘며 빈 단계 경고는 「빈 단계 2개」가 된다. D-136), [병렬]은 분기+짝 합류(갈래 2개)를 그 선에 끼우고 새 노드를 고른다. 노드가 200개를 넘게 하는 끼우기는 막는다(문구 "노드는 흐름 하나에 200개까지 둔다") |
| 팔레트·룰 목록 끌어 놓기(A1·A4) | 항목을 끄는 동안 커서에서 화면 80px 안(`80/zoom` 흐름 좌표)의 가장 가까운 선을 굵은 파란 선으로 강조하고 가운데에 「여기에 넣기」(`flow-edge-drop-{edgeId}`)를 띄운다. 선 위에 놓으면 그 선에 끼운다(같은 연산). **빈 곳에 놓으면 넣지 않고 「선 위에 놓아야 한다」 알림**을 띄운다(2단계의 "없으면 고른 선·END 앞 선"은 없어졌다). 룰 줄을 빈 단계·룰 노드 상자 위에 놓으면 선 끼우기 대신 그 노드에 룰을 지정한다(끄는 동안 그 노드를 강조하고 선 강조는 없다). 메모·그룹은 선이 필요 없어 놓은 자리에 만들거나 묶는다(끄는 동안은 메모·그룹도 선 강조가 뜬다 — 놓은 결과는 정상) |
| 놓인 노드·블록 옮기기(A2) | 룰 노드나 분기(IF·병렬)를 끌어 다른 선 가까이 가면 같은 강조를 띄운다. 놓으면 흐름에서 떼어 그 선에 끼우고(`moveNode`) 떠난 자리는 앞뒤를 다시 잇는다. 자기 자신에 붙은 선·자기 블록 안쪽 선은 대상에서 뺀다. 선에서 먼 곳에 놓으면 위치만 바뀐다. 거부되면(룰 노드의 선이 하나씩이 아님·자기 자리·블록이 닫히지 않음) 알림을 띄우고 끌던 위치를 되돌린다. 위치 적기와 옮기기는 되돌리기 **한 번**이다. **접힌 분기는 선 위로 옮길 수 없다**(위치 이동만) |
| 선 위 [+]·복사 붙여넣기(A3·B9) | [+] 메뉴(§5.5)에서 룰·IF·병렬·붙여넣기. 복사 단위는 룰 노드 하나 또는 분기 블록 하나(안쪽 전체)이며 여러 노드 선택 복사는 없다. 클립보드는 화면 메모리라 세트를 바꿔도 남고 새로 고침하면 사라진다(시스템 클립보드는 쓰지 않는다). 붙여넣기는 고른 선(또는 [+]·선 우클릭의 선)에 끼우고 노드·선 ID 를 새로 발급하며 조건식·갈래 이름·분기 이름은 복사한다. 붙여 넣은 노드의 위치는 아래 「새 노드 자리·겹침 풀기」를 따른다(3단계 P-D18 개정). 다른 세트에 붙일 때 룰 정보가 없으면 복사한 조각의 룰 입출력을 함께 들여온다. 복제(Ctrl+D)는 복사한 뒤 원본 바로 뒤 선에 붙인다. 결과가 노드 200개를 넘으면 거부 |
| 새 노드 자리·겹침 풀기 | 3단계 P-D18(개정, Ruling 19): 저장 위치가 없는 노드는 그리는 흐름에서 고정 노드와 겹치지 않게 비킨다, 좌표는 저장하지 않는다. 저장된 위치(`view.positions`)가 있는 노드를 **고정**으로 본다. 캔버스는 그리는 흐름(접힌 블록은 룰 크기 상자로 본 접힌 흐름 — 자동 배치도 접힌 분기를 룰 크기로 배치해 접을 때 아래 노드와 겹치거나 옆으로 뛰지 않는다)의 자동 배치 위에서, 고정 안 된 노드가 먼저 자리 잡은 노드(고정 노드·앞 노드)와 16px 안으로 가까우면 노드 순서대로 하나씩 가로로 민다(오른쪽 먼저, 좌우 번갈아 24px 씩 40번까지, 그 안에 빈자리가 없으면 그 자리에 둔다). 고정 노드는 움직이지 않는다. 저장 위치가 하나도 없는 흐름은 자동 배치 그대로다. 끼우기·붙여넣기·복제·지우기 등 어떤 편집 뒤에도 그릴 때마다 풀며 **좌표는 저장하지 않는다**(dirty·되돌리기는 구조 편집 그대로). 비켜 그린 노드를 끌면 그린 자리에서 시작하고(블록 끌기의 멤버 위치·거부된 옮기기 뒤 복원·메모 기본 자리도 그린 위치 기준 — 선택 노드 옆 메모는 접힌 표시의 그린 자리 오른쪽, 아무것도 고르지 않았으면 접힌 표시의 그린 노드 전체 상자 가운데), 놓으면 그 노드가 고정이 된다. 위치 적기(`setPositions`)는 흐름에 있는 노드 ID 만 남긴다 |
| 분기 편집(C11~C13) | **IF↔병렬 바꾸기** — IF→병렬은 갈래 조건식·「그 외」 표시를 지우고 순서를 1..n 으로 다시 매긴다, 병렬→IF 는 마지막 갈래를 「그 외」로 두고 나머지 조건식을 비운다(빈 조건식은 검사 오류로 드러나 사용자가 채운다). 노드 ID 는 유지하고 기본 라벨(「조건」·「병렬」)이면 새 기본 라벨로 바꾼다. **분기 풀기** — 고른 갈래의 안쪽 노드만 남겨 분기 앞 선과 합류 뒤 선(IF 는 모이는 자리로 가는 선) 사이에 잇고 분기·병렬 합류·다른 갈래는 지운다(빈 갈래를 고르면 앞뒤를 바로 잇는다). **갈래 순서 끌기** — 속성 패널 갈래의 손잡이(`flow-prop-branch-{edgeId}-handle`)를 끌어 놓은 자리에 맞게 순서를 바꾼다(`reorderBranches`, IF 의 「그 외」는 손잡이가 없고 늘 마지막). ▲▼ 단추도 그대로 있다 IF→병렬은 끝내는 갈래가 있으면 거부, 병렬→IF 는 합류를 없애고 같은 도착 빈 갈래에 빈 단계를 채운다(D-136). |
| 블록 접기(D16) | 우클릭 「접기/펼치기」(§5.5). 접힌 블록은 분기 앞 선과 합류 뒤 선(IF 는 모이는 자리로 가는 대표 선)을 이어 받는 노드 하나로 그린다. 접힘은 화면 상태라 저장하지 않고 세트를 바꾸면 비운다. 분기가 사라지거나 블록이 닫히지 않게 되면 접힘은 풀린다. 찾기·검사 항목 이동이 접힌 블록 안 노드를 가리키면 그 블록을 펼친다. **접힌 블록의 구성이 편집으로 바뀌면(접힌 채 갈래 더하기 등) 편집 직후에 그 분기를 펼친다** — 스펙의 「편집 전에 먼저 펼친다」와 다르다(N-25). 위치만 바뀌는 흐름 변경은 접힘을 건드리지 않는다. 디버거 겹침은 접힌 블록에 「안쪽 실행 k개」 배지를 달고 안쪽 오류가 있으면 빨간 테두리를 그린다. 커서가 접힌 블록 안 노드에 있으면 접힌 블록으로 옮기고 깜빡인다(펼치지 않는다). **분기를 접으면 숨는 노드와 선을 가리키던 선택은 푼다**(Task 11 고침) — 보이지 않는 대상에 속성 패널·Delete·복사가 적용되지 않게 한다. **접힌 상자(룰 크기)는 제 크기 분기와 가운데·위를 맞춰 그린다** — 저장 좌표(`view.positions`)는 늘 제 크기 기준 좌상단이고 접힌 상자 좌상단 x 는 거기서 폭 차이의 절반(IF 28·병렬 16)을 뺀 값이다(`foldOffsetX`). 그래서 접은 채 끌어 놓고 펼치면 블록 전체가 끈 만큼 가고, 다시 접어도 놓은 자리에 있다(bfix 재리뷰-2 Minor C) 접힌 IF 는 모이는 자리가 블록 밖이라 남고, 블록에서 모이는 자리로 가는 선들 대신 그리기 전용 대표 선(fold:{분기}) 하나로 잇는다 — 고르기·우클릭·[+] 가 없다(D-136). |
| 선 경로 편집(C14·W1) | 편집 모드에서 선에 마우스를 올리거나 선을 고르면 손잡이가 보인다 — 저장한 꺾는 점마다 점 손잡이, 경로가 없는 선은 자동 경로의 꺾임에 점 손잡이(라벨·[+] 자리에서 화면 24px 안이면 그리지 않는다), 가로·세로 선분(화면 28px 이상) 가운데에 막대. 막대가 라벨·[+] 자리에서 24px 안이면 선분의 1/4 지점(먼 쪽)으로 비키고 그 자리도 가까우면 그리지 않는다(dagre 기본 간격의 짧은 곧은 선에는 막대가 없다). [+] 는 막대를 비킨다. 막대를 끌면 선분이 수직으로만 움직이고 양 끝 점이 따라간다. 노드에 붙은 선분은 노드에서 20px(선분 길이의 1/3 까지) 나온 짧은 선분과 꺾임을 끼워 나가는 방향을 지킨다. 안쪽 선분은 노드에 붙은 이웃 선분이 20px 밑으로 줄거나 뒤집히지 않게 끄는 거리를 자른다. 끄는 선분이 안쪽 이웃 선분과 화면 6px 안이면 일직선으로 맞추고(노드 연결점 좌표에는 맞추지 않는다), 놓을 때 한 직선 위 가운데 점과 길이 0 선분을 지워 합친다. 자동 경로의 점·선분을 끌면 그때 저장 경로로 바뀐다(자동 점은 고를 수 없어 Delete 가 없다). 경로 없는 선을 두 번 누르면 자동 경로의 꺾임을 이어받고 누른 자리에 점이 하나 더해진다. 끄는 동안 공간 넓히기 미리보기를 따라가고, 놓을 때 한 번 기록한다(되돌리기 한 칸). 손잡이를 끌어 옮기고, 선을 두 번 누르면 누른 자리(가장 가까운 구간)에 꺾는 점을 더한다. 고른 선의 끝 손잡이(R1) 위를 두 번 눌러도 같다 — 짧은 선은 첫 누르기로 선이 골라지며 뜬 끝 손잡이가 선을 덮어 두 번째 누르기를 받기 때문이다(FF U2, 누르기만으로는 끝이 옮겨지지 않는다)(편집 모드의 변수 칩·조건 라벨은 끌 수 있게 누름을 받으므로 그 위를 두 번 누르면 점이 더해지지 않는다 — 선의 다른 곳을 두 번 누른다, L1). 손잡이를 두 번 누르거나 손잡이를 고른 채 Delete 를 누르면 그 점을 뺀다. 꺾는 점이 있는 선은 시작 손잡이 → 꺾는 점들 → 끝 손잡이를 모서리를 둥글게 한 직선으로 그리고, 없으면 지금처럼 자동 경로로 그린다. 조건 라벨과 [+] 는 경로 길이의 가운데에 두고(라벨이 있으면 [+] 는 그 옆), 변수 칩은 경로가 있는 선이면 그 가운데에서 20px 아래에, 경로가 없는 선이면 2단계처럼 출발점 아래 20px 에 둔다. 선 우클릭 메뉴 [경로 초기화](`route-reset`)는 그 선의 꺾는 점과 옮긴 라벨·칩 자리(L1)를 모두 지우고 [자동 정렬]은 모든 선의 경로·이름표 자리를 함께 지운다(되돌리기로 살린다). 편집 연산이 선을 없애면(노드 삭제·옮기기·분기 풀기 등) 그 선의 경로도 버린다. 노드를 옮겨도 꺾는 점은 흐름 좌표에 그대로 있고 양 끝만 노드를 따라간다. 꺾는 점은 선 하나에 20개까지. 보기·디버그 모드에서는 저장된 경로로 그리기만 한다. 저장은 `view.routes`(§3.2) (D-126) |
| 선 끝 옮기기(R1, 사용자 승인 추가) | 편집 모드에서 선을 고르면 양 끝에 끝 손잡이(React Flow 의 선 다시 잇기 원)가 뜬다. 한쪽 끝을 끌어 다른 노드의 손잡이나 **몸통 어디에나**(C1 — 편집 모드의 몸통 받기) 놓으면 새 선을 만들지 않고 그 선이 옮겨 붙는다(출발 쪽·도착 쪽 모두 — 출발 쪽 끝을 몸통(target)에 놓을 수 있도록 연결 모드를 느슨하게(`ConnectionMode.Loose`) 둔다. 시작(START)으로 들어가기·끝(END)에서 나가기·자기 잇기는 `linkAllowed` 가 막는다). 선 ID·조건식·갈래 이름·순서·"그 외" 표시는 유지하고 그 선의 꺾는 점(`view.routes`)은 버린다. 같은 출발→도착 선이 이미 있거나 자기 자신으로 잇거나 빈 곳에 놓으면 선은 원래대로이고(앞의 둘은 편집 실패 알림) 이력은 남지 않는다. 옮기기 한 번이 되돌리기 한 칸이다. 보기·디버그 모드와 접힌 분기가 이어 받은 선에는 끝 손잡이가 없다. 합류를 건너뛰는 등 구조가 틀어지는 옮기기는 막지 않고 흐름 검사가 표시한다. 꺾는 점 손잡이(HTML)가 끝 손잡이(SVG)보다 위에 있어 둘이 겹치면 꺾는 점이 눌린다. 연산은 `reconnectEdge`(`flow-edit.ts`), 캔버스는 `onReconnect` prop, 손잡이 모양은 `styles/route.ts`. 옮긴 라벨·칩 자리(`view.labels`)는 기본 자리 기준 거리라 그대로 둔다 |
| 선 [+] 표시 조건(L1, 사용자 요청 2026-10-01) | 편집 모드의 [+] 는 그 선에 마우스를 올렸을 때(선 자체·조건 라벨·변수 칩·[+] 위 모두 그 선으로 본다)와 그 선을 골랐을 때, 끌어 끼우기 대상일 때만 보인다. 보일 때 [+] 는 늘 변수 칩·조건 라벨보다 위에 그리고(z-index), 그 선의 칩·라벨 상자와 겹치면(짧은 선에서 가운데와 출발점 아래 칩이 만날 때 등) 겹친 상자 오른쪽 끝 + 4px 로 비킨다(FF U1 — 상자 크기는 [+] 가 보일 때만 잰다). 선에서 떠나면 150ms 뒤에 사라지고 그 사이 같은 선의 라벨·칩·[+] 에 들어오면 남는다. 보기·디버그 모드에는 [+] 가 없다. hover 는 캔버스 안 저장소에 두고 선마다 따로 구독해 page 를 다시 그리지 않는다(Local-Rules §16). 터치 화면은 선을 눌러 고르면 보인다 |
| 조건 라벨·변수 칩 끌어 옮기기(L1, 사용자 요청 2026-10-01) | 편집 모드에서 조건 라벨(`flow-edge-label-{edgeId}`)이나 변수 칩 묶음(`flow-edge-chips-{edgeId}`)을 화면 4px 넘게 끌면 옮긴다. 끄는 동안은 화면에서만 움직이고(page 는 다시 그리지 않는다) 놓을 때 편집 한 번 = 되돌리기 한 칸이다(`setLabelOffset`). 4px 미만이면 끌기가 아니어서 라벨 두 번 누르기(조건식 칸, B10)와 칩 툴팁은 그대로다. 처음 자리로 돌아와 놓거나 끌기가 취소되면(pointercancel·창 밖에서 놓음) 기록하지 않는다. 옮긴 거리는 ±600 에서 멈춘다. 라벨·칩은 `nodrag nopan nokey` 라 노드 끌기·화면 이동·영역 선택(Shift 포함)·공간 넓히기와 섞이지 않는다. 보기·디버그 모드와 접힌 분기가 이어 받은 선은 저장된 자리대로 그리기만 하고 끌 수 없다(접힌 선은 오프셋을 쓰지 않는다). 저장은 `view.labels`(§3.2). 선을 지우면 그 선의 자리도 버리고, 선 끝 옮기기(R1)는 남기며, 공간 넓히기는 거리라 바꾸지 않는다. 모양은 `styles/label.ts` |
| 조건식 즉석 편집(B10) | IF 의 「그 외」가 아닌 갈래 선의 라벨을 두 번 누르거나 우클릭 「조건 편집」을 고르면 그 자리에 조건식 입력 칸이 열린다. Enter 확정, Esc·칸 밖 누르기·초점 잃음은 취소. 병렬 갈래·「그 외」·접힌 분기에서 나가는 선은 열리지 않는다 |
| 검사 이동 | 검사 항목 `set-check-{i}` 를 누르면 그 노드를 고르고 화면을 그 노드로 옮긴다(접힌 블록 안이면 펼친다). 같은 항목을 다시 눌러도 다시 옮기고 깜빡인다 |
| 즉시 재계산 | 흐름이 바뀔 때마다 `set-model.ts` 의 `flowIo`·`flowChecks`(서버 `RuleSetAnalyzer` 와 코퍼스로 동치)로 입출력 표·검사·경고 점을 다시 그린다. 조건식 IO 는 `validate` 응답으로 갱신한다 |
| 화면 맞춤·자동 정렬 | [화면 맞춤]은 전체가 보이게 하고 [자동 정렬]은 위치를 다시 잡는다 |
| 디버거 겹침 | 디버그 모드에서 **낡지 않은 기록**이 있으면 `debugOverlay(trace, flow, cursor)` 로 노드 `data-state`(`run`·`error`·`current`·`next`·`pending`·`dim`)·순번·칩, 선 상태(`run`·`chosen`·`dim`·`idle`)를 그린다. 커서 k = 「노드 k 실행 전」: 앞 노드(0..k-1) 초록·순번·결과 칩(오류면 `error`), 노드 k 는 굵은 강조 테두리(`current`, 순번·칩 없음), 노드 k+1 은 점선(`next`), 나머지는 회색(`pending`). 끝(k = n)에 닿으면 2단계 최종 겹침(안 탄 갈래 `dim`)이다. 기록이 낡았으면(흐름 구조가 실행 뒤 바뀜) **캔버스에는 겹침을 그리지 않고** 패널(변수·값 표·실행 비교·노드 상세)만 옛 기록 기준으로 남기며 「지난 흐름 기준」 배지를 보인다(3단계 P-D9). 커서가 옮겨지면 그 노드로 캔버스를 옮기되 노드가 이미 화면 안에 다 보이면 옮기지 않고 깜빡이기만 한다(화면이 흔들리지 않게). 보기·편집 모드에는 실행 겹침이 없다 |
| 받는 노드 디버그(D-134) | 받는 노드로 넘긴 룰은 `data-state="caught"`(클래스 `rsf-node-caught`)로 주황 점선 테두리와 순번 배지·칩 주황, 칩은 받은 종류 이름(결과 없음·입력 오류·계산 오류·판정 충돌)이고 받은 룰의 정상 갈래 선은 실행 선으로 칠하지 않는다. 탄 받는 노드·처리 갈래는 실행 표시(칩은 자기 종류 이름)이고 안 탄 받는 노드는 흐림이다. 접힌 분기 블록의 「안쪽 실행 k개」는 안쪽 받은 룰도 세지만 `data-error` 로 보지는 않는다. 툴바 상태 문구는 처리 갈래가 끝으로 가서 끝나면 `예외로 끝남: {받는 노드 제목} · {n}단계 · 결과 변수 {m}개`이고, 받은 예외가 있으면 `받은 예외 {n}건` 단추(`dbg-caught-toggle`, `aria-expanded`)가 목록(`dbg-caught-list`, 줄 `dbg-caught-{받는 노드 ID}`)을 연다. 목록은 이 단추로만 닫힌다. 변수 패널은 처리 갈래 안 커서 자리에서 `CATCH_*` 넷을 보이고 돌아오는 합류·끝 뒤에는 없다(중첩이면 바깥 값). 노드 상세: 받는 노드는 종류·코드·메시지·CATCH_* 값(`sim-detail-catch`·`sim-detail-catch-values`), 받은 룰은 상태 배지 「받음」과 「받은 예외」 위반 목록(결과 없음은 전용 줄 `sim-violation-no-result`)과 [룰 편집 열기]다. 값 고치기에서 `CATCH_*` 줄은 고칠 수 없고([비우기]·칸 편집 없음) [변수 추가]에 그 이름(대소문자 무시)을 넣으면 `받는 노드가 넣는 값이라 고치지 않는다: {이름}` 으로 거절한다. CATCH 노드 입력 키 오류로 멈추면 앞의 받은 룰에는 종류 칩을 달지 않는다 끝내는 IF 갈래로 끝난 실행은 툴바 상태가 「완료 · {n}단계 · 결과 변수 {m}개 · IF {제목}의 「{갈래}」 갈래에서 끝냈다」 이고 END 노드 상세에 같은 문장(`sim-detail-ended-branch`)이 보인다(D-136). |
| 옛 형식 열기(D-136) | 저장된 흐름에 IF 합류·돌아오는 합류가 있으면 열 때 없앤 형식으로 바꿔 그리고(END 로 바로 나가는 합류는 빈 단계로) 메시지 줄에 「옛 합류 노드 {n}개를 없앤 형식으로 바꿔 열었다. 저장하면 새 형식으로 남는다.」 를 한 번 보인다. 열기만 해서는 dirty 가 아니다 |
| 끝내는 갈래(D-136) | IF 갈래의 마지막 선을 끝 노드로 이으면 그 갈래는 세트를 끝내는 갈래가 된다. IF 속성 패널 갈래 목록에 「끝냄」(`flow-prop-branch-{edgeId}-ending`)과 안내 한 줄(`flow-prop-if-ending-help`)이 보이고, 자동 정렬은 끝내는 갈래 몸을 오른쪽에 비켜 놓는다 |

### 5.4 단축키

스펙 §2: 단축키는 보조 수단이다 — 모든 동작은 툴바·메뉴 버튼으로 할 수 있어야 한다. 키 처리는 **디스패처 한 곳**(`canvas/shortcuts.ts`)이다. page 가 캔버스 감싸개(`rsf-canvas-host`)의 `onKeyDown` 에서 모드별 손잡이 표를 만들어 한 번 부른다. **예외 — 되돌리기·다시 하기**는 편집 모드에서 화면 어디서나(오른쪽 패널·툴바 단추·문서 본문) 받는다: page 가 마운트된 동안 `document` keydown 을 듣되 입력 칸(`input`·`textarea`·`select`·`contenteditable` — 입력 칸 되돌리기 그대로)·캔버스 감싸개 안(감싸개 처리와 이중 실행 방지)·열린 대화 상자(`role="dialog"`)·메뉴(`role="menu"`) 안에서 온 키와 보기·디버그 모드는 건드리지 않는다. 화면이 보이지 않으면(포털이 고르지 않은 탭을 `display:none` 으로 숨긴다) 받지 않는다 — 다른 탭에서 누른 Cmd+Z 가 숨은 흐름을 되돌리지 않게. 받으면 되돌릴 것이 없거나 바빠도 `preventDefault` 한다(브라우저 기본 되돌리기가 세트 찾기 칸으로 초점을 옮기지 않게). 초점은 옮기지 않는다. 나머지 단축키는 캔버스에서만 받는다(패널에 초점이 있을 때 노드가 지워지는 사고 방지) (D-131). 디스패처가 받은 키로 편집한 뒤 초점이 문서(body)로 빠졌으면(초점을 가진 선·노드를 지웠을 때) 다시 그린 뒤 캔버스로 초점을 돌려 이어서 Ctrl+Z 등이 먹게 한다(FF U3 — 도움말 Esc·메뉴 닫힘의 초점 복귀와 같은 규칙, 초점이 입력 칸 등 다른 곳이면 두지 않는다).

| 동작 | Win/Linux | Mac | 모드 | 설명 |
|---|---|---|---|---|
| 되돌리기 | Ctrl+Z | Cmd+Z | 편집 | 흐름 사본 이력 100개까지. 저장해도 비우지 않는다. 캔버스 밖에서도 받는다(위 예외, 입력 칸 제외) |
| 다시 하기 | Ctrl+Shift+Z · Ctrl+Y | Cmd+Shift+Z · Cmd+Y | 편집 | 캔버스 밖에서도 받는다(위 예외, 입력 칸 제외) |
| 선택 삭제 | Delete · Backspace | ⌫ · Delete | 편집 | 고른 꺾는 점(C14)이 있으면 그 점만 먼저 빼고 이웃 점을 고른 채로 둔다(점이 남아 있는 동안 연속 Delete 는 이웃 점을 뺀다. 마지막 점을 뺀 뒤의 Delete 는 선을 지운다). 고른 점이 없으면 고른 노드·메모·그룹·선을 지운다. 영역 선택·Shift 누르기로 **여럿 골랐으면**(또는 캔버스 선택이 단일 선택과 다르면) 고른 흐름 노드·메모·그룹 전부를 **편집 한 번**(되돌리기 한 칸)에 지운다 — 시작·끝·합류와 앞서 지운 분기 블록 안 노드는 건너뛰고, 하나도 못 지우면 단일 삭제와 같은 알림을 띄운다(FF M2). 노드를 고른 채 Shift(Cmd·Ctrl)+선을 눌러 **노드와 선을 섞어 골랐으면 고른 선도 같은 편집에서 함께 지운다**(Figma 처럼 고른 것 전부, FF N1). 선은 노드를 지운 뒤에 지우고, 지운 노드에 붙어 있던 선은 노드와 함께 정리되므로 다시 지우지 않는다(룰 노드를 지우면 앞뒤를 잇는 선은 남는다). 선만 골랐으면 그 선을 지운다. 시작·끝·합류는 지울 수 없다. 고른 것이 없으면 키를 쓰지 않는다(preventDefault 안 함). Shift+Delete·Shift+Backspace 는 무시한다 |
| 복사 / 붙여넣기 / 복제 | Ctrl+C / Ctrl+V / Ctrl+D | Cmd+C / Cmd+V / Cmd+D | 편집 | 복사·복제는 흐름 노드를 골라야 하고, 붙여넣기는 선을 골라야 한다(없으면 알림) |
| 노드 찾기 | Ctrl+F | Cmd+F | 모든 모드 | 캔버스 오른쪽 위 찾기 위젯(B-019)을 열고 찾기 칸에 초점을 두며 글을 전체 선택한다. 위젯 안에서 눌러도 찾기 칸을 다시 선택한다(위젯이 받는다). 브라우저 찾기는 막는다 |
| 찾기 위젯 다음 · 이전 | Enter · Shift+Enter | Enter · ⇧Enter | 모든 모드 | 찾기 칸에서만(위젯이 받는다, 디스패처 밖). 한글 조합 중이면 무시한다 |
| 찾기 위젯 닫기 | Esc | Esc | 모든 모드 | 위젯 안에 초점이 있을 때만 위젯 루트가 캡처 단계에서 받아 닫고 초점을 캔버스로 돌린다. 캔버스에 초점이 있을 때의 Esc 는 아래 「선택 해제」 그대로다 |
| 선택 해제·메뉴 닫기 | Esc | Esc | 모든 모드 | 한 번에 하나만 닫는다 — 순서는 단축키 도움말(문서 캡처, 어디서 눌러도) → 찾기 위젯(초점이 위젯 안일 때) → 메뉴 → [공간] 등 기본 도구가 아닌 도구(선택은 그대로) → 즉석 조건식 편집 취소·선택 해제 |
| 왼쪽·오른쪽 맞춤 | Alt+A · Alt+D | ⌥A · ⌥D | 편집 | 고른 것 2개 이상. `e.code`(물리 키)로 판정해 Mac Option 특수문자(`e.key` 가 'å' 등)여도 된다. Ctrl·Meta 가 같이 눌리면 무시한다 |
| 위·아래 맞춤 | Alt+W · Alt+S | ⌥W · ⌥S | 편집 | 같음 |
| 가로·세로 가운데 맞춤 | Alt+H · Alt+V | ⌥H · ⌥V | 편집 | 같음 |
| 가로·세로 간격 고르게 | Alt+Shift+H · Alt+Shift+V | ⌥⇧H · ⌥⇧V | 편집 | 고른 것 3개 이상. 모자라거나 움직일 게 없으면 키를 쓰지 않는다(preventDefault 안 함 — 정렬 키도 같다) |
| 조금씩 옮기기 | ←↑→↓ · Shift+←↑→↓ | 같음 | 편집 | 1px · 10px. 고른 것이 없으면 키를 쓰지 않는다(preventDefault 안 함). 연속 입력은 1초 안이면 한 칸으로 합친다 |
| 영역 선택 | 끌기(빈 곳) | 끌기(빈 곳) | 편집 | 포인터 조작 — 디스패처가 아니라 React Flow 가 받는다(§5.3). 도움말에도 보인다 |
| 공간 넓히기 | Alt+끌기(빈 곳) | ⌥+끌기(빈 곳) | 편집 | 포인터 이벤트의 `altKey` 로 본다(새 키 처리 없음). [공간] 단추와 같다 |
| 끌 때 스냅 끄기 | Alt+끌기(노드·메모) | ⌥+끌기(노드·메모) | 편집 | 맞춤 안내선·스냅(§5.3)을 그 끌기 동안 끈다. 포인터 이벤트의 `altKey` 로 본다(새 키 처리 없음). 도움말에도 보인다 |
| 화면 이동 | 스페이스+끌기 · 가운데 버튼 · 두 손가락 스크롤 | 같음 | 편집 | React Flow 내장 `panActivationKeyCode`(디스패처 밖). 보기·디버그 모드는 끌기 = 이동 |
| 확대·축소 | Ctrl+휠 · 핀치 | ⌘+휠 · 핀치 | 편집 | 보기·디버그 모드는 휠 = 확대 |
| 계속 | F5 | fn+F5 | 디버그 | `execute` 권한이 있을 때만 |
| 중지 | Shift+F5 | fn+Shift+F5 | 디버그 | 기록이 있거나 실행 중일 때. 권한과 무관 |
| 한 단계 / 이전 | F10 / Shift+F10 | fn+F10 / fn+Shift+F10 | 디버그 | 한 단계는 `execute` 권한이 있을 때만, 이전은 권한과 무관 |
| 중단점 켜고 끄기 | F9 | fn+F9 | 디버그 | 흐름 노드를 골랐을 때만 |

- **캔버스 초점 규칙**: 키 이벤트는 초점을 가진 캔버스(`rsf-canvas`, `tabIndex=0` — 캔버스를 누르면 초점이 간다)에서 올라온 것만 받는다. 캔버스 밖(툴바·패널)에서는 받지 않는다 — 되돌리기·다시 하기만 예외(위 머리말).
- **입력 칸 무시**: 초점이 `input`·`textarea`·`select`·`contenteditable` 에 있으면 판정하지 않는다(입력 칸에서 Delete·Ctrl+Z 가 캔버스를 건드리지 않는다). Alt 가 눌렸으면 정렬 글쇠(Alt+A·D·W·S·H·V, Shift 는 H·V 만)만 받고 나머지는 무시한다. Mac 에서 Ctrl+Z, Win 에서 Meta+Z 는 무시한다. F 키·Delete·Esc 는 Ctrl/Cmd 가 눌리면 무시한다.
- **손잡이가 있을 때만 가로챈다**: 그 모드에 손잡이가 있는 키만 `preventDefault`·`stopPropagation` 한다. 손잡이가 없으면 브라우저·포털 동작이 그대로다 — 예: 보기 모드의 Ctrl+D 는 북마크, 캔버스 초점 밖의 F5 는 새로 고침, `execute` 권한이 없는 디버그 모드의 F5·F10 도 브라우저 동작 그대로다. 캔버스 초점 밖에서 Cmd+F 는 브라우저 찾기가 뜬다.
- **Mac fn**: Mac 에서 F5·Shift+F5·F9·F10 은 fn 을 함께 눌러야 한다(도움말에 안내).
- **포털 전역 키와 겹치지 않는다**: 포털은 F8(저장 등 primary)·F3(메뉴 검색, 수정키 없음)·모달의 Esc 만 쓴다(`PageLayout`·`portal-shell`·`modal`).
- 저장하지 않은 편집이 있는 동안(dirty)에는 `beforeunload` 로 떠나기 전에 확인한다.
- 메뉴 단추(`flow-menu`)에 초점이 있으면 메뉴 루트가 Esc(닫기)를 스스로 처리하고 모든 키를 캔버스 디스패처로 올리지 않는다.
- 입력 칸 되돌리기 합치기: 같은 칸을 1초 안에 연달아 고치면 한 번으로 합친다(선 조건식 `cond:{edgeId}`, 선 이름 `elabel:{edgeId}`, 노드 이름 `nlabel:{nodeId}`, 메모 글 `note:{id}`, 그룹 제목 `group:{id}`). 끌기는 놓을 때 한 번 기록한다. 되돌린 뒤 첫 입력은 새 기록이다. dirty 는 저장된 정규 JSON 과 비교하므로 되돌려서 저장본과 같아지면 dirty 가 풀린다.

### 5.5 우클릭 메뉴

우클릭(노드·선·빈 곳)과 선 위 [+] 가 메뉴를 연다(`flow-menu`, 항목 `flow-menu-item-{id}`). 항목은 제공자(편집·정렬·접기·디버그·보기 순)가 모드로 걸러 만들고 항목이 0개면 메뉴를 열지 않는다. 꺼진 항목은 `disabled` + title 로 이유를 보인다. 항목을 누르면 실행한 뒤 닫는다. Esc·바깥 누르기·스크롤로 닫고, 화면 밖으로 넘치면 안쪽으로 당긴다.

| 대상 | 항목(id) | 모드 |
|---|---|---|
| 빈 단계 | 룰 지정…(`rule-assign` — 그 노드를 고르고 「룰 지정」 섹션을 펴 찾기 칸에 초점) · 복사 · 복제 · 예외 받기 추가(`catch-add`, D-136) · 색상(`color`, 룰 노드와 같다) · 삭제 | 편집 |
| 룰 노드 | 룰 바꾸기…(`rule-replace` — 그 노드를 고르고 「룰 지정」 섹션을 펴 찾기 칸에 초점) · 복사(`copy`) · 복제(`duplicate`) · 예외 받기 추가(`catch-add` — 끝으로 가는 처리 갈래와 받는 노드를 만든다, 받을 종류는 그 룰에서 아직 아무도 받지 않는 첫 종류, D-134) · 색상(`color`, 붓 아이콘 — 누르면 메뉴를 닫지 않고 그 아래에 3×2 견본 격자 `flow-menu-swatch-{색}` 를 펼친다. 6색 기본·파랑·주황·초록·빨강·보라(default·blue·orange·green·red·purple), 우클릭한 노드의 지금 색이 `aria-pressed`. 견본을 누르면 칠하고 닫는다. 우클릭한 노드가 다중 선택 안이고 고른 룰·빈 단계가 둘 이상이면 그 전부에 편집 한 번으로 칠한다. 색 칠한 노드는 고른 동안에도 테두리가 노드 색이고 선택은 바깥 고리로 보인다, D-131) · 삭제(`delete`) | 편집 |
| 룰 노드 | 중단점 켜기/끄기(`bp-toggle`) · 여기까지 실행(`run-to`, `execute` 권한이 없으면 꺼짐) | 디버그 |
| 룰 노드 | 룰 편집 열기(`open-rule`) | 모든 모드 |
| 분기(IF·병렬) | IF↔병렬 바꾸기(`split-kind`, 「병렬로 바꾸기」/「IF로 바꾸기」) · 분기 풀기(`dissolve` — 남길 갈래를 `dissolve-{edgeId}` 하위 항목으로 들여 써서 보인다. 라벨 = 갈래 이름, 빈 갈래는 「(빈 갈래)」, 끝내는 갈래는 「(끝냄)」 이고 흐려 고를 수 없다) · 갈래 더하기(`add-branch`) · 블록 복사(`copy`) · 블록 삭제(`delete`) | 편집 |
| 받는 노드 | 삭제(`delete` — 받는 노드와 그 나가는 선만, 처리 갈래 안 노드는 남는다). 흐름으로 돌아오기(`catch-return`, D-136 — 끝내는 처리 갈래의 맨 바깥 끝 선을 노드의 돌아오는 자리(없으면 정상 다음 노드)로 옮긴다. 다음이 끝 노드면 숨긴다). 옮기기·복사·복제·정렬 메뉴는 없다 | 편집 |
| 고른 노드(2개 이상 고른 상태, A1) | 정렬(`align` 묶음 — 왼쪽 맞춤 `align-left` · 가로 가운데 `align-hcenter` · 오른쪽 `align-right` · 위 `align-top` · 세로 가운데 `align-vcenter` · 아래 `align-bottom` · 가로 간격 고르게 `distribute-h` · 세로 간격 고르게 `distribute-v`). 간격 항목은 3개 미만이면 꺼진다. 고른 노드를 우클릭했을 때만 더한다 | 편집 |
| 분기(IF·병렬) | 접기/펼치기(`collapse`, 블록이 닫힌 분기만) | 모든 모드 |
| 분기·합류 | 중단점 켜기/끄기(`bp-toggle`) · 여기까지 실행(`run-to`) | 디버그 |
| 선 | 룰 넣기(`insert-rule`) · IF 넣기(`insert-if`) · 병렬 넣기(`insert-par`) · 붙여넣기(`paste`, 클립보드가 있을 때만 항목이 생긴다) · 조건 편집(`edit-cond`, IF 의 「그 외」가 아닌 갈래만) · 선 삭제(`edge-delete`). [+] 로 열면 앞 넷만 | 편집 |
| 선 | 경로 초기화(`route-reset`, `flow-menu-item-route-reset`) — 그 선에 꺾는 점이나 옮긴 라벨·칩 자리(`view.labels`, L1)가 있을 때만 항목이 생기고 둘을 함께 지운다(`clearEdgeLayout`). [+] 로 열면 나오지 않는다 | 편집 |
| 빈 곳 | 메모 더하기(`note-add`) · 붙여넣기(`paste` — 클립보드가 있고 **고른 선이 있을 때**, 대상은 고른 선) · 자동 정렬(`auto-layout`) | 편집 |
| 빈 곳 | 화면 맞춤(`fit`) | 모든 모드 |

보기 모드에는 편집 항목이 없고 `open-rule`·`collapse`·`fit` 만 남는다. 디버그 모드는 보기 모드 항목 + `bp-toggle`·`run-to` 다.

### 5.6 브라우저 저장소 (개인 편의)

중단점·조사식·최근 입력·최근 식·미니맵은 서버에 저장하지 않고 브라우저 `localStorage` 에만 기억한다. 읽기·쓰기는 모두 try/catch 로 감싸고 저장소가 없어도(시크릿 창·차단) 화면은 그대로 동작한다.

| 키 | 내용 |
|---|---|
| `rsf:bp:<setId>` | 중단점 노드 ID 목록 |
| `rsf:watch:<setId>` | 조사식 이름 목록 |
| `rsf:recent:<setId>` | 최근 입력 10개(레코드 JSON + 판정 시각 + 룰 버전 모드 — 예전 항목은 모드 없이 있고 적용 중으로 읽는다) |
| `rsf:expr:<setId>` | 최근 식 5개 |
| `rsf:minimap` | 미니맵 표시 여부 |
| `rsf:varDisplay` | [변수 흐름] 마지막 선택(`off`·`id`·`name`) |
| `rsf:ruleVersions` | 디버거 「룰 버전」 마지막 선택(`RELEASED`·`MY_DRAFT`, 세트와 무관, 값이 두 값 밖이면 `RELEASED`, D-156) |

세트 탭이 여럿이어도 키는 같다. 중단점·조사식·최근 입력·최근 식은 세트별 키라 탭끼리 섞이지 않고, `rsf:autoSave`·`rsf:minimap`·`rsf:varDisplay` 는 보는 사람 설정이라 새로 여는 탭이 따른다(§2.1).

### 5.7 룰 세트 노드(SET) — 하위 세트 호출 (스펙 §9, D-135)

흐름에서 확정된 다른 세트(RELEASED)를 부르는 단계다. 룰·빈 단계와 같은 단계라 지우기·옮기기·복사·복제·붙여넣기·중단점·받는 노드 붙이기가 같다.

| 항목 | 내용 |
|---|---|
| 놓기 | 편집 모드 도구 상자 「룰 세트」(`flow-add-set`)·선 우클릭 메뉴 「룰 세트 넣기」(`insert-set`, 「룰 넣기」 바로 뒤)가 세트 검색 팝업(`set-pick-modal`, 제목 「부를 룰 세트 고르기」)을 연다. 고르면 그 선에 SET 노드를 끼운다. 팝업은 편집 모드를 나가거나 다른 세트를 열면 닫히고, 숨은 탭에서는 그리지 않는다 |
| 후보 | 사용 중(INUSE) 세트만, 지금 편집 중인 세트는 뺀다. 순환이 될 세트는 미리 거르지 않고 저장 때 `CALL_CYCLE` 경고·확정 때 거부로 알린다. 서버 찾기가 20건에서 자르므로 거르며 줄이 빠졌으면 칸 위에 「앞 20건에서 사용 중이 아니거나 지금 세트인 줄을 뺐다 … 더 좁혀 검색하세요」(`set-pick-modal-cut`)를 보인다 |
| 그리기 | 룰과 같은 크기(232×68)의 박스. 제목 = 노드 이름(없으면 세트명, 세트 ID). 작은 줄(`flow-set-sub-{id}`) = 「룰 세트 {ID}」·「없는 세트(확정 버전 없음)」·「세트 정보를 받는 중」·「세트 정보를 받지 못했다」. 부르는 세트의 출력 변수가 나가는 선 칩으로 붙는다. 링크 아이콘(`flow-set-open-{nodeId}`)은 그 세트를 탭으로 연다. 외관(색·모양·아이콘·크기)·설명은 바꿀 수 없다(스펙 §9) |
| 속성 패널 | `flow-prop-set-node` — 섹션 `call-basic`·`call-inputs`·`call-outputs`·`call-callers`. 세트 ID(`flow-prop-set-id`)·세트명·상태, [세트 탭으로 열기](`flow-prop-set-open`), 부르는 세트 목록(`flow-prop-set-callers` — 이 세트를 부르는 다른 세트, 확정 버전 기준, 비면 「없음(확정 버전 기준)」, 받지 못하면 「부르는 세트를 받지 못했다」 한 줄, 쓰기 알림마다 다시 묻는다). 룰 목록 섹션은 붙지 않는다 |
| 받는 노드 | SET 에 붙이면 받을 종류는 INPUT_ERROR → EVAL_ERROR → HIT_CONFLICT → **SUBSET_ENDED(「하위 세트 예외 끝」)** 순이고 NO_RESULT 는 없다. SUBSET_ENDED 는 하위 세트가 처리 갈래로 끝났을 때 받는 종류이고 받는 노드가 없으면 정상 완료로 본다(스펙 §4.2). 처리 갈래 안에서 예약 이름 `CATCH_SET`(위반이 난 가장 안쪽 세트 ID)을 읽을 수 있다(RULE 에 붙은 받는 노드에서도 지금 세트 ID 로 생긴다). 목록 밖인데 저장된 종류는 체크된 칸 옆에 「이 노드에는 받을 수 없는 종류다. 풀어서 지운다」(`flow-prop-catch-outside-{k}`)로 풀 수 있고, 유일한 종류면 「유일한 종류라 풀 수 없다 …」 로 바뀐다 |
| 저장 메시지 | 저장·폐기 거부에 부르는 세트 경고가 있으면 메시지 줄 아래에 부르는 세트 링크(`set-message-callers`)가 붙어 그 세트 탭으로 간다(`CALLER_BROKEN 세트 P: …`·`부르는 세트에 경고가 생겼다: P1, P2`) |
| 검사 문구 | 서버·화면이 같은 문구를 낸다(코퍼스 대조). 대표: `CALL_MISSING`(WARN) 「{ID}는 없는 세트다」·「{ID}는 폐기된 세트다」·「세트 노드 {id}에 세트 ID가 없다」, `CALL_CYCLE`·`CALL_DEPTH`·`CALLER_BROKEN` 은 서버만 낸다. 받는 노드: 「받는 노드 {c}: 룰 노드에는 하위 세트 예외 끝(SUBSET_ENDED)을 붙일 수 없다」(빈 단계도 같은 꼴), 「…세트 노드에는 결과 없음(NO_RESULT)을 붙일 수 없다」, 「…세트 {ID}에는 END 로 가는 처리 갈래가 없어 하위 세트 예외 끝이 일어나지 않는다」. 겉모양을 받기 전·받지 못한 세트는 없는 세트로 검사한다 |
| 구성 지침 | SET 노드가 있는 흐름에는 적용하지 않는다(「룰 세트 노드가 있는 흐름에는 적용하지 않는다」) — 적용이 흐름을 룰 줄로 바꿔 SET 노드가 사라지기 때문이다 |

### 5.8 디버거 — 안으로 들어가기 (스펙 §11, D-135)

- SET 노드 상세(`sim-detail-set`): 세트 ID·부른 결과(출력)·하위 기록이 있으면 [안으로 들어가기](`sim-detail-enter`). 세트 ID 칸은 하위 기록이 없으면(하위 세트 전에 멈춤) 흐름 노드의 `setId` 로 채운다.
- [안으로 들어가기]는 **같은 캔버스에 하위 세트 흐름을 읽기 전용으로** 그린다(탭을 새로 열지 않는다). 위에 경로 표시 줄(`dbg-callpath` — 부모 › 하위, 조각을 누르면 그 단계로 돌아옴)과 ‹ ›(`dbg-frame-prev`·`dbg-frame-next`, 상태 `dbg-frame-status` = `{커서}/{n}`)가 뜬다. 프레임 상태 줄(`frame-detail-status`)에 하위 기록 기준 상태(끝내는 IF 갈래로 끝났으면 「IF {제목}의 「{갈래}」 갈래에서 끝냈다」)를 보인다. 손주 세트로도 들어갈 수 있다.
- 돌아오기: 경로 줄의 앞 조각. 새 기록이 생기거나 [중지]·디버그 모드를 나가면 프레임을 비우고 최상위로 돌아온다. 툴바·단축키 단계 실행으로 최상위 커서가 움직여도 최상위로 돌아온다.
- **`calledFlows`(실행 응답의 하위 세트 흐름)가 없으면 들어가기가 꺼지고** `sim-detail-enter-off` 「하위 세트 흐름을 받지 못해 안으로 들어갈 수 없다」 를 보인다.
- 프레임 안에서는 고칠 수 없다: 편집·값 고치기·중단점(우클릭·F9·중단점 점)·노드 찾기를 끈다(노드 ID 가 부모·하위에서 겹쳐 부모 노드에 닿지 않게). 변수 값 표는 하위 기록 기준이고 실행 경고는 최상위 것이라 보이지 않는다. 실행 비교에 이전 실행의 같은 하위 기록이 없으면 「이전 실행에는 이 하위 세트 기록이 없다」.
- **확정하지 않은 하위 세트 경고**(`dbg-subset-unconfirmed`, 디버그 툴바 바로 아래 줄, `role="status"`): 디버그 모드에서 이 탭 흐름의 SET 노드가 부르는 세트(자기 세트 제외) 중 다른 탭에 저장하지 않은 변경이 있거나 DRAFT 를 열고 있으면 세트마다 한 줄(`dbg-subset-unconfirmed-{setId}`) 「하위 세트 {S}에 확정하지 않은 변경이 있다. 실행은 판정 시각의 RELEASED 로 한다.」. 실행은 늘 확정 버전으로 한다. 손주 세트는 세지 않는다.


## 6. 입력값 검증 규칙

### 6.1 필드별 검증 (요청 검사, 쓰기 전에 거부 — I13)

| 규칙ID | 대상 필드 | 검증 내용 | 에러 메시지 |
|---|---|---|---|
| V-001 | D-001 | 필수, 100자 이하 | 세트명은 필수입니다. / 세트명은 100자 이하여야 합니다. |
| V-002 | D-003 | 흐름에 나온 룰 ID 마다 `RuleIdRules.validateRuleId` | 룰 ID 는 컬럼 물리명 규칙 … |
| V-003 | D-003 | 흐름 JSON 형식·크기: 노드 200·선 400·JSON 262,144자, `version` 정수 1, 문자열 칸이 문자열, `order` 정수, `otherwise` 불린, `view` 객체, 필수 칸 | MDM021 `흐름 형식이 올바르지 않습니다: {원인}` |
| V-004 | `rowVersion` | 필수 | (REQUIRED_VALUE) |
| V-005 | 케이스 이름(D-011) | 필수, 100자 이하 | 케이스 이름은 필수입니다. / 테스트 케이스 상한 — 케이스 이름이 N자다. 100자까지 받는다 |
| V-006 | 케이스 입력 JSON(D-013) | 필수, JSON 객체 | 입력 JSON(inputJson)은 필수입니다. / 입력 … 객체여야 한다 |
| V-007 | 케이스 기대 JSON(D-015) | 비었으면 실행만, 있으면 JSON 객체 | 기대 … 객체여야 한다 |
| V-008 | 케이스·실행 판정 시각(D-007·D-014) | `yyyy-MM-dd HH:mm:ss` (KST), 저장은 받은 글자를 그대로 둔다(3단계 P-D6) | 판정 시각은 yyyy-MM-dd HH:mm:ss 형식으로 쓴다 |
| V-009 | 세트당 케이스 수 | 새 케이스 저장은 50건까지(3단계 P-D5) | 입력값이 올바르지 않습니다: 테스트 케이스 상한 — 세트의 케이스가 이미 N건이다. 세트마다 50건까지 둔다 (MDM021) |
| V-010 | 일괄 실행 | 한 번에 50건까지. 넘으면 아무것도 돌리지 않고 거부 | 테스트 케이스 상한 — 한 번에 N건을 돌리려 한다. 50건까지 돌린다 (MDM021) |
| V-011 | 케이스 쓰기 | 폐기된 세트에는 쓸 수 없다(조회는 된다). 담당자만(MDM013). 낙관적 잠금 `ROW_VERSION` 불일치·동시 발급 충돌은 MDM001 | 폐기한 룰 세트에는 테스트 케이스를 쓸 수 없습니다 (MDM009) |
| V-012 | 고친 값(`editsJson`, execute) | 비었거나 `[]` 면 고친 값 없음. 있으면 JSON 배열이고 항목마다 `{beforeSeq: 1 이상 정수, nodeId: 글자, values: 객체}`, values 는 `recordJson` 과 같은 변환. `runCases` 면 읽지 않는다. 자리 어긋남·안 쓰임은 거부가 아니라 기록의 `EDIT_POINT_MISMATCH` 위반이다(4단계 spec §2.2) | 고친 값 JSON 은 배열이어야 합니다: {원문} / 고친 값 JSON 의 {i}번째 항목은 {beforeSeq: 1 이상 정수, nodeId: 글자, values: 객체} 여야 합니다: {원문} (INVALID_VALUE) (D-124) |

### 6.2 연관 검증 — 세트 검사 (서버 `RuleSetAnalyzer`·화면 `set-model.ts` 같은 알고리즘·같은 문구, 코퍼스 `rule-set-corpus.json` 이 고정)

| 규칙ID | 코드 | 심각도 | 조건 | 문구 |
|---|---|---|---|---|
| XV-001 | `EMPTY` | 거부 | 룰이 없다 | 룰(RULE)도 빈 단계(TASK)도 하나도 없다. 빈 단계만 있고 룰이 없으면 `EMPTY` 는 내지 않고 `EMPTY_TASK` 경고(XV-023)만 낸다 (D-125) |
| XV-002 | `RULE_NOT_FOUND` | 거부 | 없는 룰 | {id}는 없는 룰이다 |
| XV-003 | `RULE_DEPRECATED` | 거부 | 폐기된 룰 | {id}는 DEPRECATED다 |
| XV-004 | `NO_RELEASED` | 경고 | RELEASED 버전이 없는 룰(D5) | {id}는 RELEASED 버전이 없어 입출력을 계산하지 않았다. 이대로 부르면 판정 오류다 |
| XV-005 | `ORDER` | 거부 | 뒤 룰이 만드는 결과 변수를 앞 룰이 읽는다 / 받는 노드 처리 갈래 밖에서 CATCH_* 를 읽는다 | {id}가 뒤에 도는 {later}의 결과 변수 {var}를 읽는다. {later[0]}를 {id} 앞으로 옮긴다 / {id}가 읽는 {name}는 받는 노드의 처리 갈래 안에서만 있다 |
| XV-006 | `CYCLE` | 거부 | 뒤 룰이 의존 그래프를 따라 이 룰에 닿거나 이 룰 결과를 읽는다(이행적, D6) | {id}와 {cyc}가 서로의 결과 변수를 읽는다(순환). 순서를 바꿔서는 풀리지 않는다 |
| XV-007 | `UNKNOWN_INPUT` | 거부 | 컬럼 사전에도 없고 프로그램 변수도 아니며 세트 안 어느 룰도 만들지 않는 조건 변수 | {id}의 조건 변수 {var}는 컬럼 사전에 없고 세트 안의 어느 룰도 만들지 않는다 |
| XV-008 | `DUP_RESULT` | 경고 | 같은 결과 변수에 두 룰 이상이 대입 | {prev}와 {id}가 같은 결과 변수 {var}에 대입한다 |
| XV-013 | `FLOW_STRUCTURE` | 거부 | 흐름 구조 오류(시작·끝 개수, 없는 노드, 선 개수, 룰 ID 없음, 짝 합류, 병렬 갈래 조건·순서, 갈래가 짝 합류 밖으로 나감, 도달 불가 · 받는 노드: 처리 갈래가 돌아오는 자리(옛 형식은 돌아오는 합류)나 끝이 아닌 곳으로 감, 돌아오는 합류가 둘 이상, 처리 갈래 안 병렬 갈래가 합류 밖으로 나감(처리 갈래 안 IF 갈래가 끝으로 가는 것은 끝내는 갈래로 허용, D-136 J-D9). 들어오는 선은 모든 노드가 1개 이상이어야 한다 · 새 형식(D-136): 같은 도착 IF 갈래 선 둘(f4), IF 합류 둘 이상, 두 처리 갈래가 다른 노드로 돌아옴(S7), 처리 갈래가 정상 갈래 노드로 들어감(S8)). 1단계 검사는 모든 오류를 모아 보고하고 2단계 검사는 첫 오류에서 멈춘다. 순서·문구의 정본은 엔진 `com.dongkuk.dmes.mdm.engine.flow.FlowParser`, 화면 `pages/dme/ruleSetEdit/flow-model.ts`, 코퍼스 `src/backend/mdm/lib/src/test/resources/com/dongkuk/dmes/mdm/common/rule/rule-set-corpus.json` 이다 | 예: 분기 {id}를 닫는 합류가 {n}개다. 정확히 1개여야 한다 / 갈래가 {stop}에서 닫히지 않고 {cur}로 나간다 / {id}에 도달할 수 없다 / 처리 갈래 {c}가 합류 {m}나 끝에 닿지 않고 {cur}로 나간다 / 룰 {r}로 돌아오는 합류가 {n}개다. 1개까지 둔다 / IF {s}의 갈래 {e}가 갈래 {e0}와 같은 노드 {X}로 간다. 같은 노드로 가는 갈래는 하나만 둔다 / {R}의 처리 갈래 {c}가 {Y}로 돌아온다. 앞 처리 갈래 {c0}처럼 {X}로 돌아와야 한다 / 처리 갈래 {c}가 {R}의 정상 갈래 노드 {cur}로 들어간다. 처리 갈래는 한 노드로 돌아오거나 끝 노드로 가야 한다 / 처리 갈래 {c}가 돌아올 자리 {J}나 끝에 닿지 않고 {cur}로 나간다 / {id}를 두 번 지난다. 순환이 있거나 갈래가 모이는 자리 밖에서 만난다 |
| XV-014 | `FLOW_IF_ELSE` | 거부 | IF 의 "그 외" 갈래가 1개가 아니거나 "그 외" 가 아닌 갈래에 조건식이 없다 | IF {id}에 "그 외" 갈래가 {n}개다. 정확히 1개여야 한다 / IF {id}의 갈래 {edgeId}에 조건식이 없다 |
| XV-015 | `FLOW_COND` | 거부 | 갈래 조건식을 파싱할 수 없거나 그 지점에서 정의되지 않은 변수를 읽는다(불린이 아닌 결과는 실행 때 `BRANCH_EVAL_ERROR`) | {edgeId} 갈래 조건식을 읽을 수 없다: {오류} / {edgeId} 갈래 조건식이 읽는 {var}는 이 지점에서 정의되지 않았다 |
| XV-016 | `IF_SIBLING` | 거부 | IF 갈래 안의 룰이 같은 IF 의 다른 갈래에서만 만들어지는 결과를 읽는다 | {id}가 읽는 {var}는 같은 IF 의 다른 갈래({others})에서만 만들어진다. 이 갈래를 타면 값이 없다 |
| XV-017 | `PAR_SIBLING` | 거부 | 병렬 갈래가 형제 갈래의 결과를 읽거나 형제 갈래들이 같은 결과 변수를 쓴다 | {id}가 병렬 형제 갈래의 {other}가 만드는 {var}를 읽는다. 병렬 갈래끼리는 결과를 읽을 수 없다 / 병렬 갈래의 {other}와 {id}가 같은 결과 변수 {var}에 대입한다 |
| XV-018 | `FLOW_PARTIAL` | 경고 | IF 합류 뒤의 룰·조건식이 일부 갈래에서만 만들어지는 변수를 읽는다(실행 때 그 룰 직전에 키를 확인) | {id}가 읽는 {var}는 IF 의 일부 갈래에서만 만들어진다. 다른 갈래를 타면 판정 오류다 |
| XV-019 | `FLOW_READONLY` | 거부 | `flowJson` 없는 옛 목록 저장이 `FLOW_JSON` 이 있는 세트에 왔다(흐름·배치가 조용히 사라지지 않게 한다) | 분기 흐름: 분기가 있는 세트는 룰 목록으로 저장할 수 없다. 흐름도 편집기에서 저장한다 / 한 줄 흐름: 흐름도로 저장한 세트는 룰 목록으로 저장할 수 없다. 흐름도 편집기에서 저장한다 |
| XV-020 | `COND_UNTYPED` | 경고 | IF 조건식이 읽는 DICT 출처 변수가 세트 안 어느 룰의 입출력(`RuleIo.conds ∪ results`, 대소문자 무시)에도 없다. RELEASED 가 없는 룰은 입출력을 모르므로 선언에 치지 않는다(P-D7) | {edgeId} 갈래 조건식이 읽는 {var}는 세트 안 어느 룰도 타입을 선언하지 않아 레코드 값 그대로 비교한다. 숫자를 문자열로 넘기면 사전순으로 비교된다 |
| XV-023 | `EMPTY_TASK` | 경고 | 흐름에 빈 단계(TASK) 노드가 있다(겹친 노드 ID 는 첫 노드만 센다). `EMPTY` 바로 뒤에 한 줄. 저장·되살리기를 막지 않는다. 빈 단계만 있고 룰이 없어도 `EMPTY` 는 내지 않는다(RULE·TASK 가 모두 없을 때만 `EMPTY`) | 빈 단계 {n}개 — 실행 때 그냥 지나간다 (D-125) |
| XV-024 | `FLOW_CATCH` | 거부 | 받는 노드의 `attachTo` 가 없거나 룰이 아니다, `catches` 가 비었거나 모르는 키·겹친 키가 있다, 한 룰에서 같은 종류를 두 받는 노드가 받는다(문구·순서 정본은 `FlowParser`·`flow-model.ts`·코퍼스) | 받는 노드 {c}가 붙은 노드 {r}가 없다 / 받는 노드 {c}는 룰·빈 단계 노드에만 붙일 수 있다({r}는 {kind}) / 받는 노드 {c}에 받을 예외 종류가 없다 / 받는 노드 {c}의 예외 종류 {k}를 모른다 / 받는 노드 {c}에 예외 종류 {k}가 겹친다 / 룰 노드 {r}에서 예외 종류 {k}를 {c1}와 {c2}가 함께 받는다 (D-134) |
| XV-025 | `CATCH_NEVER` | 경고 | 받는 종류가 그 룰에서 일어날 수 없다 — 결과 없음인데 최신 RELEASED 에 기본 행이 있음, 판정 충돌인데 적중 정책이 UNIQUE·ANY 가 아님 / 받는 노드가 빈 단계에 붙음(받는 노드마다 한 줄, ruleId 없음) | {id}에 기본 행이 있어 {c}가 받는 결과 없음이 일어나지 않는다 / {id}의 적중 정책 {정책}에서는 {c}가 받는 판정 충돌이 일어나지 않는다 / {t}는 빈 단계라 {c}가 받는 예외가 일어나지 않는다 (D-134·D-136) |
| XV-009 | (MDM024) | — | 거부가 하나라도 있으면 되살리기·확정 거부(DRAFT 저장은 거부가 있어도 허용, 2026-10-06) | 룰 세트 저장 검사를 통과하지 못했습니다: {ruleId}[{var}] {code} {문구}; … |
| XV-010 | (MDM001) | — | `ROW_VERSION` 불일치 | 다른 창에서 바뀌었습니다(화면 안내) |
| XV-011 | (MDM009) | — | DEPRECATED 세트 저장·이미 DEPRECATED 폐기·INUSE 되살리기 | MDM009 허용되지 않는 상태 전이입니다 |
| XV-012 | (MDM013) | — | 쓰기(save·delete·restore) 요청자가 담당자가 아니다 | MDM013 담당자 역할이 있어야 할 수 있습니다 |
| XV-021 | (MDM021) | — | 흐름 JSON 형식·크기 위반(V-003) | 흐름 형식이 올바르지 않습니다: {원인} |
| XV-022 | (MDM026) | — | 저장된 룰 정의·FLOW_JSON 을 읽을 수 없다(손상, 500). 경로가 둘이다 — ① `view`·`restore` 는 저장된 FLOW_JSON 의 parse 실패를 `storedFlow()` 가 바로 MDM026 으로 바꾼다. ② 기록 실행은 `StoredDefinitionLookup` 이 저장된 룰 정의를 읽다 낸 IAE·ISE 를 `StoredDefinitionException` 으로 감싸고, 서비스 메서드 `simulate`(화면 action `execute`)와 OASIS 입구 `RuleSetRunner.execute` 가 이 예외만 MDM026 으로 바꾼다. 그 밖의 IAE·ISE 는 감싸지 않는다(엔진 버그를 입력 오류로 가리지 않는다). 문구에 룰 ID 는 붙이지 않는다(원인 그대로, 서버 로그로 추적) | 룰 세트 {setId} 의 저장된 흐름을 읽을 수 없습니다 — {원인} / 룰 세트 흐름의 저장된 룰 정의를 읽을 수 없어 실행하지 않습니다 — {원인} |

서버는 화면 검사 결과를 받지 않고 요청 흐름으로 다시 계산한다(I12). 흐름 세트는 같은 검사를 흐름 경로 기준으로 한다: `ORDER`·`CYCLE`·`DUP_RESULT` 는 같은 경로 위의 룰끼리만 보고, IF 의 서로 다른 갈래가 같은 결과를 쓰는 것은 정상이다. 검사 항목에는 흐름 위치 `nodeId`·`edgeId` 가 붙는다(목록 세트는 null). 2단계 화면은 흐름이 바뀔 때마다 `flowChecks` 로 검사를 다시 계산해 캔버스 경고 점·검사 패널·속성 패널에 보이고, 조건식이 읽는 변수의 출처·타입은 `view`·`validate` 의 `condIo` 로 받는다.

룰 확정 검사(`RuleSetOrderCheck`)의 `SET_IF_SIBLING`·`SET_PAR_SIBLING` 은 2단계에서 세트 저장 검사와 같은 경로 상태(`RuleSetPathState`)로 판정한다. 판정이 바뀐 사례는 §11 N-17 에 있다.

**확정 검사의 케이스 실패 안내(D-156)**: 확정 검사(`RuleSetConfirmChecks`)의 케이스 실행은 계속 적용 중(RELEASED) 버전으로 돌고 확정 동작(차단·경고 확인·확정 시 실행 버전)은 바뀌지 않는다. 케이스가 실패(`CASE_FAILED`)하거나 일괄 실행이 끝나지 못했고(`CASE_RUN_FAILED`), 확정하려는 세트 버전의 흐름 룰 가운데 그 세트 버전의 `OWNER_ID` 가 소유한 DRAFT 가 있는 룰이 있으면, 실패 문구 뒤에 `" — 룰 R1·R2 에 확정하지 않은 DRAFT 가 있다. 확정 검사는 적용 중 버전으로 돌리므로, 그 DRAFT 로 시험해 통과했다면 룰 DRAFT 를 먼저 확정한다"` 를 붙인다(`RuleSetConfirmReport.draftHint`). 기준은 현재 사용자가 아니라 확정 대상 세트 버전의 `OWNER_ID` 이다(확정 검사를 부르는 사람이 승인자일 수 있고, 디버거에서 「내 DRAFT 우선」 으로 시험한 사람은 세트 DRAFT 작성자이다). 새 이슈(코드)를 만들지 않으므로 이슈 수·코드·심각도와 경고 확인 절차는 그대로다(WARNING 이 하나라도 있으면 확정 서비스가 경고 확인을 요구한다). 하위 세트 안의 룰·하위 세트 DRAFT 는 보지 않는다(후속 F2).

### 6.3 테스트 케이스 판정 규칙 (서버 `RuleSetCaseJudge`, 룰 케이스 `RuleCaseJudge` 와 같은 비교)

케이스는 세트 하나에 딸린 입력·기대값 묶음이다(`TB_MDM_RULE_SET_TEST_CASE`, V15 — `MARU_RULE_SET_ID`(FK) + `CASE_ID` 복합 PK, 세트 테이블을 가리키는 **첫 FK** 라 앞으로 세트 테이블을 다시 만드는 마이그레이션은 자식 테이블을 먼저 다룬다, D-121). `CASE_ID` 는 같은 세트 안 최대 번호 + 1 로 발급하고 PK 충돌은 MDM001 로 거부한다. 세트를 폐기해도 케이스는 남고 `view` 는 상태와 무관하게 싣는다(폐기 세트는 읽기 전용, 3단계 P-D8).

| 규칙 | 내용 |
|---|---|
| 비교 대상(3단계 P-D4) | `EXPECTED_JSON` 에 **적힌 키만** `RunTrace.finalValues` 와 견준다. `finalValues` 는 **최상위에서 룰이 만든 결과 변수**만 담으므로 입력 변수 이름을 기대값에 적으면 「결과에 없음」 실패다. 키는 대소문자를 무시하고 찾는다 |
| 값 비교(3단계 P-D3) | `RuleCaseJudge.sameValue` — NUMBER 는 십진 값 비교(`1.10` = `1.1`), BOOLEAN 은 불린 또는 `"true"/"false"` 대소문자 무시, 목록은 원소별, 그 밖은 문자열. 스펙의 「TypedValue 계약 문자열 비교」가 아니다 |
| 통과·실패·실행만 | 실행이 오류로 끝나면 기대값이 없어도 `pass=false`(`outcome=ERROR`, 오류 코드·문구를 `errors` 로 준다). 오류가 없고 기대값이 비면 `pass=null`(**실행만**). 그 밖은 차이가 없으면 `true`, 있으면 `false` + `mismatches`(`{key, expected, actual}`) |
| 실행 입력 | 화면이 보낸 **현재 흐름**(저장 전 포함 `flowJson`)과 케이스 ID 목록(콤마 문자열). 케이스마다 `runner.trace` 를 돌린다. 깨진 입력 JSON 은 그 케이스만 오류다 |
| 상한(3단계 P-D5) | 세트당 저장 50건, 한 번 실행 50건 |
| 마지막 결과 | 화면 메모리에만 둔다(3단계 P-D19). 흐름 구조가 바뀌거나 세트를 바꾸면 모두 「안 돌림」으로 돌아간다 — 옛 흐름의 통과·실패를 지금 흐름의 결과로 보이지 않는다 |
| 왕복 | [지금 입력 저장]의 기대값은 실행 결과의 최종 변수로 채운다 — NUMBER 는 글자 그대로(`1.10` 을 `1.1` 로 바꾸지 않는다), BOOLEAN 은 불린, NULL 은 null, LIST 는 기록의 `items` 를 원소마다 푼 배열. 그래서 방금 실행한 결과로 채운 케이스는 같은 흐름에서 통과한다 |
| 룰 버전 모드(D-156) | 일괄 실행 요청의 `ruleVersions`(`RELEASED` 기본·`MY_DRAFT`)를 일괄 실행 전체가 한 세션으로 받는다. 내 DRAFT(상태 DRAFT·`OWNER_ID` = 현재 사용자)가 있는 룰·하위 세트는 판정 시각과 무관하게 그 DRAFT 로, 없으면 케이스 판정 시각의 RELEASED 로 돈다. 응답 `draftVersions`·`ruleVersions` 는 일괄 실행에 한 묶음이다. 케이스에는 모드를 저장하지 않고 실행할 때 「룰 버전」 칸(D-021) 값을 쓴다. 확정 검사의 케이스 실행은 늘 RELEASED 이다 |


## 7. 상태 정의 및 상태별 제어

| 상태 | 캔버스 편집(팔레트·끌기·[+]·메뉴·속성 입력)·세트명·설명·지침 적용 | 세트 저장 | 폐기 | 되살리기 | 디버그 모드 | 케이스 저장·삭제 |
|---|---|---|---|---|---|---|
| `CREATED`·`INUSE` · 보기 모드(세트를 열면 기본. 고른 버전이 내 DRAFT 가 아니면 늘 읽기 전용) | 읽기 전용 — 팔레트·[자동 정렬] 없음, 룰 목록 줄 끌기 없음, 속성 패널 입력 잠김. 노드 선택·속성 보기·룰 링크·접기·[변수 흐름]·[화면 맞춤]·찾기는 동작 | 비활성(title "편집 모드에서 저장한다") | O | — | 들어갈 수 있다. 실행은 `execute` 권한이면 O | — |
| `CREATED`·`INUSE` · 편집 모드([편집] — `view.editable`(담당자·내 DRAFT)·폐기 아님·`save` 권한일 때만. 첫 확정 전 CREATED 세트도 편집한다) | 편집 가능 | dirty 이고 거부 검사가 없고 조건식 IO 를 기다리지 않을 때만 | O | — | 들어갈 수 있다(편집 내용은 그대로) | — |
| `CREATED`·`INUSE` · 디버그 모드 | 캔버스 편집 꺼짐(끌기·연결·[+]·삭제·붙여넣기·편집 메뉴 없음), 왼쪽은 입력 패널, 오른쪽은 변수 패널 | 비활성(편집 모드만) | O | — | 실행 단추는 `execute` 권한 | 담당자·폐기 아님(`flags.canEditCases`, Ruling P2-18)·`save` 권한일 때만. 고른 버전과 무관하다(테스트 케이스는 세트 단위) |
| `DEPRECATED` | [편집]·팔레트 없음, 세트명·설명 잠김 | 비활성 | — | O | 들어갈 수 있고 케이스 목록도 보인다(읽기 전용) | 불가(MDM009) |
| 담당자가 아님 / `save` 권한 없음 | [편집] 비활성(title "편집 — 담당자이고 고른 버전이 내 DRAFT 이며 저장 권한이 있어야 편집한다") | 비활성 | 비활성 | 비활성 | 들어갈 수 있다. `execute` 권한 없으면 실행 단추 비활성 | 불가 |

**디버그 결과의 「지난 흐름 기준」(3단계 P-D9)**: 실행 뒤 흐름 **구조**(실행에 영향을 주는 칸 — 노드 id·kind·ruleId·splitId, 선 id·from·to·order·cond·otherwise)가 바뀌면 그 기록은 낡은 것이다. 낡은 기록은 캔버스 겹침을 그리지 않고 패널(변수·값 표·실행 비교·노드 상세)만 옛 기록으로 남기며 `dbg-stale` 배지를 보인다. 다음 [한 단계]·[계속]·[여기까지]·[처음부터]·[끝까지]는 새로 실행한다. 노드를 끌어 옮기거나 메모를 고치거나 `label` 만 바꾼 것은 구조 변경이 아니다. **지금 입력이 기록 입력과 다를 때도** 낡은 것과 같이 다음 동작에서 새로 실행한다(배지는 없다 — 흐름이 아니라 입력이 바뀐 것이다). 다른 세트를 열면 기록을 지운다.

분기가 있는 세트도 1단계와 달리 **읽기 전용이 아니다**. 캔버스에서 그대로 편집·저장한다(옛 안내 `set-branched-notice` 는 없어졌다). 다만 구성 지침의 "이 순서로 한 줄 흐름 만들기"는 분기 흐름이면 꺼진다(P-D5).
편집 → 보기/디버그 전환은 편집 내용을 버리지 않는다. **세트 저장·폐기·되살리기 뒤의 다시 불러오기는 모드와 되돌리기 이력을 그대로 둔다**(편집할 수 없게 되면 보기로 내린다). [다시 불러오기]·다른 세트 열기는 보기 모드로 돌아가고 이력을 비운다.

세트도 룰처럼 버전·DRAFT·소유자를 갖는다(2026-10-02 D-144 2단계, ADR-0006). 저장은 **선택 버전이 내 DRAFT 일 때만** 쓰고(공통 가드 `beginDraftWrite` 가 소유자 MDM003·row_version MDM001·DRAFT MDM002·다른 미적용 MDM007 을 본다), 그 밖에는 읽기 전용이다(배치·색 이동도 저장하지 않는다). 확정은 `dme/ruleSetConfirm` 이 4가지 검사(흐름 구조·참조 룰의 apply_from 시점 RELEASED·순서/순환·테스트 케이스)와 공통 "적용 순서" 항목을 보인 뒤에 한다. 예약된 미래 룰 버전이 세트를 깨뜨리면(apply_from 뒤 경계 시각마다 검사 1·3 을 다시 돌린다) 확정은 되고 WARNING 만 낸다(Ruling P2-14). 메뉴 이름은 "룰 세트 확정"(메뉴 5050600)이다. 화면 기능은 `ruleSetConfirm` 이 따로 가진다(별도 설계서는 후속). 운영 판정은 판정 시각의 RELEASED 세트 버전을 쓰고, 디버거·테스트 케이스는 화면에 열린 버전의 흐름을 직접 보낸다. 자동 저장이 MDM002·MDM003 으로 거부되면 자동 저장을 끄고 읽기 전용으로 다시 불러온다. 수동 [저장]도 같은 거부면 같은 경로로 읽기 전용으로 다시 불러온다. 세트명·설명은 부모 행에 있고 DRAFT 저장과 같은 트랜잭션에서 쓴다. 테스트 케이스는 세트 단위이고 케이스마다 `ROW_VERSION` 을 따로 가진다.


## 8. 권한 정의

| 기능 | SYSADMIN | MDM_STEWARD | MDM_STD_ADMIN | 비고 |
|---|---|---|---|---|
| 세트 고르기·보기·룰 검색·지침 찾기·케이스 목록 보기 | O | O | O | `search`·`view`(READ) |
| 편집 모드·저장·폐기·되살리기·지침 적용 | O | O | X | `save`·`delete`·`restore`(EDIT) + 서버 `RuleStewardCheck.requireSteward()`, view 의 `editable`·`restorable` 은 `isSteward()`. 권한이 없으면 버튼을 비활성으로 둔다 |
| 조건식 IO(`validate`) | O | O | X | EDIT. 편집 중에만 화면이 부른다. 서버는 읽기만 하므로 `requireSteward` 를 부르지 않고 권한 action 이 막는다 |
| **디버그 모드 진입**(중단점·조사식·입력 폼·최근 입력·변수 패널 보기) | O | O | O | 화면 모드일 뿐 서버를 부르지 않는다. 표준 관리자도 들어가 볼 수 있다 |
| **디버거 실행·케이스 실행**(`execute`) | O | O | **X** | EDIT (2단계 P-D2·P-D3, 3단계 P-D1). `execute` 가 EDIT 권한이라 DME 에서 READ 인 표준 관리자는 실행할 수 없다(BFF RBAC 403, 화면은 실행 단추 비활성 + title). 기록 실행·케이스 일괄 실행은 저장하지 않고 읽기만 하지만 어휘 16개를 늘리지 않으려 이렇게 정했다 — 사용자 확인 사항이다 |
| **테스트 케이스 저장·삭제**(`save` `part=CASE`) | O | O | X | 세트 저장과 같은 EDIT + 서버 `requireSteward()`(MDM013). 담당자이고 폐기되지 않은 세트(`flags.canEditCases`, 버전 무관)일 때만 |
| **식 즉석 평가**(`validate` `exprText`) | O | O | X | EDIT. 표준 관리자는 식 평가 칸이 꺼진다(title 로 이유). 평가 자체는 브라우저에서 하지만 파싱을 서버가 한다(3단계 P-D1) |
| 중단점·조사식·최근 입력·미니맵 | O | O | O | 서버를 부르지 않는 개인 화면 상태 |

권한 검증: 백엔드 필터 체인에는 RBAC 가 없어 HTTP 테스트로 403 을 만들 수 없다(BFF 몫). 그래서 (1) 표준 관리자의 케이스 저장·삭제가 MDM013 이고 DB 가 그대로임을 HTTP 로, (2) `save`·`execute`·`validate` 가 EDIT 어휘에 있고 READ 어휘에 없음을 계약 테스트로 고정한다. 실제 403 은 e2e 가 본다(3단계 P-D2).


## 9. 연동 화면 / 팝업

| 대상 | 방식 | 넘기는 값 |
|---|---|---|
| 룰 세트(`ruleSetMng`) → 이 화면 | `openMdmPage("dme/ruleSetEdit", {setId})` / `useMdmPageParams` | 세트 ID |
| 룰 세트 노드·부르는 세트 목록·메시지 링크 → 세트 탭 | 같은 화면 안(`tabsApi.openSet`, §2.1) | 세트 ID |
| 룰 화면(`ruleEdit`) | `@/dme/rule-handoff` `openRuleEdit(ruleId)` | 룰 ID |
| 컬럼 사전(`columnMng`) | `openMdmPage("dma/columnMng")` | 없음(D13) |
| 룰 화면(`ruleEdit`) — 디버그 모드 | `openRuleEdit(ruleId, undefined, {inputs})` (변수 패널·하위 프레임 노드 상세 [룰 편집 열기], 캔버스 링크·우클릭 — GB-001) | 룰 ID + 누른 실행이 읽은 값(`reads`, 없으면 룰 ID 만). 룰 화면은 값 테스트 입력 칸을 채운다(ruleEdit §5.5) |

## 10. 기타 열거형 (LoV)

| 열거형(DB 컬럼) | 코드값 | 화면 표시명 |
|---|---|---|
| LV-001 `STATUS` | `CREATED`/`INUSE`/`DEPRECATED` | 코드 그대로(배지) |
| LV-002 출처 | `DICT`/`PROG`/`NONE` | 컬럼 사전/프로그램 변수/어디에도 없음 |
| LV-003 심각도 | `REJECT`/`WARN` | 거부/경고 |
| LV-004 결과 구분 | (계산) | 최종(어느 룰도 다시 읽지 않음)/중간 |
| LV-005 노드 종류 | `START`/`END`/`RULE`/`IF`/`PARALLEL`/`MERGE` | 시작/끝/룰/조건(IF)/병렬/합류 |
| LV-006 디버거 노드 상태 | `run`/`error`/`current`/`next`/`pending`/`dim` | 실행됨/오류/지금(굵은 테두리)/다음(점선)/아직(회색)/흐림(`data-state`) |
| LV-007 디버거 선 상태 | `run`/`chosen`/`dim`/`idle` | 지나감/IF 가 고름/고르지 않음/표시 없음 |
| LV-008 케이스 마지막 결과 | 통과/실패/실행만/안 돌림 | `pass`=true/false/null, 결과 없음 |
| LV-009 식 평가 결과 종류 | `true`/`false`/`null`/`value`/`error`/`fallback` | 참/거짓/NULL/값/오류/화면에서 계산할 수 없는 식(`expr-result` 의 `data-kind`) |

## 11. 특이사항 / 설계 결정

| ID | 항목 | 근거 |
|---|---|---|
| N-1 | **세트 값 테스트 — 2단계 디버거로 채웠다(D-112).** 06:756 이 두라고 한 세트 값 테스트 카드는 1단계까지 운영 DB 를 읽는 정의 조회기가 없어 제외했다. 룰 세트 흐름도 1단계에서 조회기(`StoredDefinitionLookup`)와 실행기(`RuleSetRunner`)가 생겼고, 2단계에서 시뮬레이션 탭(`execute` action, 서비스 메서드 `simulate`)이 카드를 대신했고, 3단계에서 그 탭이 디버그 모드로 옮겨갔다(D-118). 저장하지 않은 흐름을 레코드 하나로 서버에서 기록 실행한다(N-16) | design D2, spec 제약, D-108(이름 조항은 D-112 가 대체), mdm ADR-0005 D4 |
| N-2 | 화면 그룹 `dme`(spec 의 `mdr` 아님) | design D1 |
| N-3 | "지금 RELEASED" = RELEASED 가운데 VER 최대 | design D3·I7 |
| N-4 | 룰 하나의 입출력은 엔진이 세트 실행 전에 요구하는 키와 같게 새로 정의(`RuleIoReader`). 룰 화면 활용처 카드(`RuleUsageFinder`)는 고치지 않아 드문 룰에서 의존 룰이 다르게 보일 수 있다 | design D4 |
| N-5 | 순환은 이행적으로 본다(세 룰 고리도 `CYCLE`) | design D6 |
| N-6 | 구성 지침 생산자 = DEPRECATED 아니고 RELEASED 있는 룰, 룰 ID 순 첫 룰, 여럿이면 "고르기". DICT·PROG 는 거슬러 찾지 않는다. 제안일 뿐 저장하지 않는다 | design D7·I16 |
| N-7 | 저장 거부는 오류 코드 `MDM024`(400) + 상세 message. 병렬 Task 와 번호가 겹치면 머지하는 쪽이 다음 번호로 바꾼다 | design D8 |
| N-8 | **재개정(2026-10-06 사용자 결정)**: 거부(REJECT) 검사가 있어도 DRAFT 저장은 수동·자동 모두 허용한다(저장 버튼·서버 save 모두 막지 않고 응답 checks 에 거부를 싣는다). 확정(`ruleSetConfirm`)과 되살리기(`restore`)에서만 거부로 막는다. 개정 전(P-D4, D-113)에는 화면 즉시 검사에 거부가 하나라도 있으면 저장 버튼을 끄고 서버도 MDM024 로 거부했다. 조건식 IO 응답을 기다리는 동안에는 지금도 저장을 막는다. 자동 저장 상태 글("자동 저장 실패…")은 툴바 줄이 아니라 툴바 아래 메시지 줄에 둔다 | 스펙 §7, 계획 P-D4, D-113 |
| N-9 | 저장은 DRAFT 버전 행(`TB_MDM_RULE_SET_VER`)과 부모의 세트명·설명만 바꾼다. 배포(07)는 여전히 이번 범위 밖이다(D-144 2단계) | design D11·I23, PRD FR-E5 |
| N-10 | 폐기는 두 단계 버튼(폐기 → 폐기 확인/취소) | design D14 |
| N-11 | 같은 룰을 두 번 담지 않는다 | design D15 |
| N-12 | 룰 목록 그리드 폭 문제(열 잘림)는 **그리드 삭제로 해당 없음**. 캔버스는 노드 크기가 고정(`NODE_SIZE`)이고 화면 맞춤으로 전체를 보인다 | D-113 |
| N-13 | e2e `src/frontend/e2e/mdm-ruleSetEdit.spec.ts`(E1~E12, 스모크 넷 = E1·E2·E5·E8), 픽스처 `e2e/fixtures/mdm-ruleSet-data.sql`(분기 세트 `E2S_FLOW` 포함). 2단계에서 목록 testid 를 쓰던 E2·E3·E4·E5·E6·E7·E9·E10 을 캔버스 기준으로 다시 쓰고 E11(디버거)·E12(룰 박스 링크 vs 박스 누르기)를 더했다. 거부 검사가 있는 DRAFT 저장 허용(N-8)과 확정·되살리기 거부는 e2e 가 아니라 서버 테스트·vitest 가 맡는다 | design §3.4.2, 2단계 Task 12 |
| N-14 | **흐름 저장(1단계)** — `TB_MDM_RULE_SET.FLOW_JSON`(흐름 정의 + 화면 전용 view — `positions`·`notes`·`groups` 와 3단계 `routes`, §3.2)을 저장하고 `RULE_IDS` 는 서버가 흐름을 깊이 우선으로 펼친 중복 없는 룰 목록으로 채운다(요청의 룰 목록을 믿지 않는다). `FLOW_JSON` 이 NULL 이면 `RULE_IDS` 순서의 한 줄 흐름이다. 분기 세트는 목록 편집으로 저장할 수 없다(`FLOW_READONLY`) | 스펙 `docs/superpowers/specs/2026-09-29-rule-set-flow-design.md` §3.3, D-107 |
| N-15 | 흐름 세트의 입출력 표·의존 룰은 1단계에서는 흐름을 펼친 룰 목록으로 계산했다. 2단계 세트 패널은 흐름 기준 `flowIo(flow, rules)`(경로 상태를 아는 입출력)로 계산하고, 속성 패널은 앞 룰이 만드는 변수와 컬럼 사전·프로그램 변수·"어디에도 없음"을 가려 보인다 | D-107(편차 D10), 2단계 Task 10 |
| N-16 | **디버거(2단계)** — ① *저장 전 흐름 실행*: `execute{flowJson, recordJson, evalTs}` 는 화면의 저장하지 않은 흐름을 서버 `RuleSetRunner.trace` 로 돌려 엔진 계약 `RunTrace` 를 스키마 그대로 JSON 으로 돌려준다(골든 `rule-set-trace-golden.json` 7사례로 고정, `NodeTrace.result` 가 없으면 키를 뺀다). 응답 `warnings` 는 `RULE_DEPRECATED` → `BRANCH_COND_NULL` → 룰 경고 순이다(D-110 운영 응답과 같은 순서). 입력 오류: 흐름 없음은 REQUIRED_VALUE, `recordJson` 이 객체가 아니거나 판정 시각 형식(`yyyy-MM-dd HH:mm:ss` KST)이 틀리면 INVALID_VALUE, 저장값 손상은 MDM026. ② *값 표 병렬 의미*: 병렬 갈래는 분기 직전 값의 **사본**에서 돌고, 합류에서 **각 갈래가 실제로 쓴 이름만** 갈래 실행 순서대로 덮어쓴다(뒤 갈래가 이긴다, 엔진 `FlowRun` 과 같다 — Ruling 10). 첫 갈래 값이 두 번째 갈래 단계에 보이지 않는다. IF 는 사본을 만들지 않는다. 값이 없는 칸은 NULL 값과 구별해 `—` 로 보인다. ③ *표시 유지·지움*: 실행에 영향을 주는 칸(노드 id·kind·ruleId·splitId, 선 id·from·to·order·cond·otherwise)이 바뀔 때만 흐름 구조가 바뀐 것으로 본다. 2단계는 이때 실행 표시를 지웠지만 **3단계는 기록을 지우지 않고 「지난 흐름 기준」(낡은 기록)으로 둔다**(§7, N-19). 노드를 끌어 옮기거나 메모를 고치거나 **`label` 만 바꾼 것은 구조 변경이 아니다**(Ruling 12). 다른 세트를 열면 지운다. ④ *권한*: `execute` 는 EDIT 라 표준 관리자는 실행할 수 없다(P-D3). 3단계는 `execute` 에 `runCases`·`caseIds`·`setId` 칸을 더해 저장된 케이스를 일괄 실행한다(N-20) | 스펙 §8, P5·P9, D-116·D-117 |
| N-17 | **룰 확정 검사의 형제 판정 변화(Task 3, §9.1-6, D-115·D-117)** — `RuleSetOrderCheck` 의 `SET_IF_SIBLING`·`SET_PAR_SIBLING`(읽기)이 노드 쌍 단위로 "읽는 노드 직전 경로에서 이미 정의된(defined) 또는 일부 갈래에서만 정의된(maybe) 이름"을 뺀다. 세트 저장 검사(`RuleSetAnalyzer`)와 같은 판정을 내기 위해서다. 판정이 바뀐 사례는 아래 「11.1 N-17 판정 변화 표」에 있다. #3b·#3c 는 확정이 **통과에서 거부로** 바뀐다 | 스펙 §9.1-6, 계획 P4, D-115·D-117, `RuleLedgerChecksTest` |
| N-18 | 화면 구성 이탈 세 가지 — 오른쪽 패널은 `ContentBody resizable`(§2), 분기 노드에도 [지우기]가 있고(없으면 분기를 지울 길이가 없다), 그룹은 다중 선택(Shift·Ctrl·Meta 누르기, Shift+끌기 상자)으로 만들고 구성 노드를 속성 패널에서 빼고 더한다(스펙 §7 그룹 틀이 여러 노드를 묶는 기능, Ruling 11) | 계획 P10 편차, Task 10 |
| N-19 | **디버거 커서 의미(3단계, D-119)** — 커서 k(0 ≤ k ≤ n, n = 기록 노드 수)는 **「노드 k 실행 전」**이다: nodes[0..k-1] 실행됨, nodes[k] 지금, nodes[k+1] 다음, k = n 이면 끝. 툴바 문구 「3/7 r2 실행 전」(§5.2)과 같은 뜻이고, 4단계 E4(멈춘 자리에서 값 고쳐 이어 실행, N-22)의 멈춤 위치와 같게 둔 것이다. 변수 패널은 노드 k 가 **실행되기 전** 그 노드 범위의 변수(병렬 갈래 범위를 지킨다)를 보인다. 새 실행 직후의 [계속]·[여기까지]는 커서 0 을 포함해 찾고, 기록이 있으면 커서 뒤(k+1..)부터 찾는다(3단계 P-D14). 첫 [한 단계]는 실행 후 커서 0 에 두고 그 뒤부터 한 칸씩 옮긴다. 낡은 기록과 입력이 달라진 경우는 §7 | 3단계 P-D9·P-D13·P-D14, D-119 |
| N-20 | **케이스 판정·왕복(3단계, D-120)** — 판정 규칙은 §6.3. 저장 → 화면 목록 → 모두 실행 → 차이 표 → [디버그로 열기]가 한 바퀴다. 케이스 쓰기 뒤에는 `view` 를 다시 불러 `cases` 만 받으므로 세트 흐름·모드·dirty·이력·커서가 유지된다(3단계 P-D11). 세트 테이블 칼럼 추가는 칼럼 순서 불변식 때문에 피해 케이스 번호는 세트 안 최대 + 1 로 발급한다(카운터 없음). OASIS 파라미터는 Map·List DTO 칸을 묶지 못하므로 케이스 ID 는 콤마 문자열, 입력·기대값은 JSON 문자열이다 | 스펙 §4.6, 3단계 P-D3~P-D8·P-D11·P-D12·P-D19, D-120·D-121 |
| N-21 | **디버그 모드의 왼쪽은 입력 패널(3단계 P-D10)** — 스펙 A4 는 「보기·디버그 모드에서는 룰 목록만 보이고 끌기는 꺼진다」고 했지만 §4.1 배치 그림이 같은 자리에 입력 패널을 요구한다. 배치 그림을 따랐다 — 디버그 모드에는 룰 목록이 없고, 보기 모드는 목록만(팔레트·끌기 없음), 편집 모드는 팔레트 + 목록(끌기)이다 | 3단계 P-D10, D-118 |
| N-22 | **E4 멈춘 자리에서 값 고쳐 이어 실행(4단계)** — 엔진 재개 입구 없이 **처음부터 다시 실행하며 끼워 넣는다**: `execute` 의 `editsJson` 으로 고친 값 목록을 보내면 엔진이 k 번째 노드를 시작하기 직전에 그 노드 범위의 ctx 에 넣는다(같은 이름이 그 범위의 결과에 있으면 결과도 바꾼다, 병렬 갈래 안 입력 고침은 그 갈래 안에서만). 실행이 결정적이라 k 앞 기록은 같다. 화면은 되돌려 받은 `trace.edits` 를 같은 규칙으로 프레임에 반영한다. 3단계 커서 의미(N-19)의 멈춤 위치를 그대로 쓴다. 고친 값은 저장하지 않고, 고친 값이 든 기록은 새 케이스 기대값으로 쓰지 않는다 | 스펙 `2026-10-01-rule-set-flow-phase4-design.md` §2, D-124. 3단계에서 범위 밖(다음 주 과제)이던 E4 를 4단계가 구현해 대체했다 — 서버 쪽 규칙은 N-26 |
| N-23 | **식 즉석 평가는 서버 파싱 + 화면 평가(3단계 P-D1, D-122)** — 스펙 §4.5 는 서버를 부르지 않는다고 했으나 화면에는 식 파서가 없다(불변 9 — `ruleEdit/expr/parse-expr.ts`). 파싱은 `validate` 의 `exprText`(`ruleEdit` 의 `parseExpr` 와 같은 코드)로 서버가 하고, 평가는 브라우저 `evalex` 가 한다. 그 결과 식 평가는 `validate` 권한(EDIT)이 필요하고 표준 관리자는 쓰지 못한다. 평가기에는 평가 시각 입력이 없어 시각에 기대는 함수·LIST 값 변수는 「화면에서 계산할 수 없는 식이다」로 보인다(3단계 P-D15). 변수 값은 세트가 선언한 타입으로 바꿔 넣는다(서버 `ValueConverter.toDeclared` 와 같은 규칙) | 3단계 P-D1·P-D15, D-122 |
| N-24 | **화면 구성 이탈(3단계)** — (1) `Controls` 는 잠금 단추를 뺀다: 잠금은 React Flow 의 끌기·연결을 켜고 끄는데 그 제어는 모드가 맡아 서로 덮어쓴다(3단계 P-D22). (2) 디버그 단추는 세트 툴바 아래 둘째 줄이다(3단계 P-D22). (3) [+] 단추는 `EdgeInsert.tsx` 를 따로 두지 않고 `FlowCanvas` 선 그리기 안에 있다(3단계 P-D21). (4) 끌기 대상 선은 부모가 아니라 캔버스 내부 상태다(3단계 P-D20). (5) 디버그 모드에 들어가면 [변수 흐름]이 켜지고 나오면 되돌아간다(3단계 P-D16) — 칩이 있어야 값 툴팁을 올릴 자리가 있다 | 3단계 P-D16·P-D20~P-D22, D-118·D-123 |
| N-25 | **스펙과 구현이 다른 곳(구현 기준으로 적었다)** — ① D16 「편집 연산이 접힌 블록 안 노드를 대상으로 하면 먼저 펼친다」는 구현이 **편집 직후 펼친다**(접힌 블록의 구성이 바뀌면 훅이 그 분기를 편다). ② 접힌 분기는 선 위로 옮기기(A2) 대상이 아니다(위치 이동만). ③ 찾기(D15)는 글자를 치는 동안이 아니라 **Enter(또는 [다음])에서만** 옮긴다. ④ 디버그 입력에서 JSON 붙여넣기 칸에 글이 있는 동안 폼 칸이 꺼진다(둘 중 하나만 보낸다). ⑤ B10 즉석 편집은 라벨을 두 번 눌러 **조건식**을 고치고(3단계 P-D17), Esc·밖 누르기 외에 초점을 잃어도 취소된다. ⑥ 룰 목록 줄 두 번 누르기는 고른 선이 없으면 END 앞 선이 아니라 알림이다(팔레트 누르기는 END 앞 선). ⑦ [이전]·F9 는 `execute` 권한과 무관하다(나머지 실행 단추·F5·F10 은 권한 필요). ⑧ 팔레트에서 메모·그룹을 끌 때도 「여기에 넣기」 강조가 뜬다. ⑨ 케이스 요약 분모는 기대값이 있는 케이스만이고, 새 케이스의 기대값은 낡지 않은 기록의 입력이 지금 입력과 같을 때만 미리 채운다. ⑩ 저장 뒤 편집 모드·이력이 유지된다(2단계 문서는 「보기 모드로 돌아간다」). ⑪ 낡은 기록은 캔버스 겹침 없이 패널만 남는다(3단계 P-D9). | 화면 코드 대조(`m-mdm/pages/dme/ruleSetEdit/`), 스펙 2026-09-30 |
| N-26 | **값 고쳐 이어 실행·빈 단계 — 서버(4단계)** — ① `execute{…, editsJson}` 은 처음부터 다시 실행하며 `beforeSeq` 번째 노드를 시작하기 직전 그 범위 ctx 에 고친 값을 넣는다(`RuleSetRunner.trace` 4인자 → 엔진 `traceSet(set, record, evalTs, edits)`). 같은 이름(대소문자 무시)이 그 범위에서 만든 결과에 있으면 결과도 바꾸므로 최상위 결과는 `finalValues` 까지 간다. 병렬 갈래 안에서 고친 입력은 그 갈래 안에서만 보인다. 받은 고친 값은 `trace.edits` 로 되돌려 주고(없으면 키가 없다), 자리의 노드 ID 가 다르거나 정상 완료인데 안 쓰인 고친 값이 있으면 `INPUT_CHECK/EDIT_POINT_MISMATCH` 위반이다. BPMN `execute` 는 dto 바인딩이라 DTO 필드만 더했다. ② 빈 단계(TASK)는 실행 때 `PathStep(TASK)`·`NodeTrace(kind=TASK, OK)` 만 남기고 키 검사는 건너뛴다. 저장 검사는 `EMPTY_TASK` 경고 한 줄이고(XV-023) `validate`(조건식 IO)는 검사를 싣지 않는다 | 4단계 spec §1.1·§2.2·§2.3, D-124·D-125 |
| N-27 | **화면 배치·선 편집·그룹 크기(4단계)** — ① 편집 화면 배치는 Camunda Modeler 식이다: 왼쪽 룰 패널 대신 떠 있는 도구 상자와 오른쪽 접는 섹션 패널이고, 3단계 P-D10 의 왼쪽 룰 패널 배치를 대체한다(디버그 모드의 입력 패널은 유지)(D-128). ② 선분 손잡이: 경로 없는 선을 두 번 누르면(고른 선의 끝 손잡이를 두 번 눌러도) 자동 경로의 꺾임을 이어받고, 화면 96px 미만 곧은 선에는 선분 막대를 그리지 않는다(D-126, 진행 장부 Ruling 3·4). ③ 그룹 크기는 `view.groups[].pad` 여백으로 저장하고 소속은 바꾸지 않는다(D-127) | 스펙 `2026-10-01-rule-set-flow-phase4-design.md` §1.3·§3·§4, D-126·D-127·D-128 |
| N-28 | **룰 노드 외관(S1)** — ① 저장은 `view.styles[nodeId]`(색·w·h·hide·icon·shape, 기본값과 같은 칸은 두지 않음)이고 백엔드는 view 를 그대로 통과시킨다. ② 디버그·검사·끌어 놓기 표시가 색보다 우선한다. 선택은 색 칠한 노드에서 테두리를 노드 색으로 두고 바깥 고리로만 보인다(C5, D-131). ③ 크기는 배치·스냅·그룹 틀·선 끝·놓기 대상 모두에 쓰이고 접힌 블록은 룰 기본 크기다(그룹 틀도 그린 접힌 상자로 잰다). ④ 노드를 지우면 외관도 지우고, 빈 단계에 룰을 지정해도·복사·복제해도 외관이 따라간다. ⑤ 앱에 어두운 테마가 없어 어두운 화면 값은 Mantine 의 `data-mantine-color-scheme="dark"` 에만 둔다 | 스펙 `2026-10-01-rule-set-flow-node-style-design.md`, D-130, D-131 |
| N-29 | **룰 노드 이름(사용자 라벨)** — ① 룰 노드도 흐름 노드의 `label` 칸을 쓴다(백엔드·엔진 변경 없음). 있으면 제목=이름(표시 [ID·이름·끔]과 상관없이)이고 작은 줄(`rsf-id`)은 이름이 없을 때 제목이던 값(이름·끔 = 룰명, 없으면 룰 ID / ID = 룰 ID)이다. 종류·정책 줄은 그대로고 없는 룰도 제목만 이름으로 바뀐다. 이름이 없으면 예전 그대로. ② 편집: 편집 모드에서 룰 노드 제목을 두 번 누르면 빈 단계와 같은 즉석 칸(`flow-rule-title-input-{nodeId}`, 코드는 `EditableTitle` 공유 — Enter·칸 밖 = 저장, Esc = 취소, 빈 값 = 이름 지우기, 보이는 값 그대로면 편집 없음, 되돌리기 한 칸)이 열리고, 오른쪽 패널 「룰 정보」 맨 위 「이름」 칸(`flow-prop-rule-label`, 빈 단계 「제목」 칸과 같은 `nlabel` 합치기 규칙, 칸 힌트=룰명)으로도 고친다. 보기·디버그 모드는 고칠 수 없다. ③ 빈 단계에 룰을 지정하거나 룰을 바꿔도 이름을 지우지 않는다 — 사용자가 붙인 빈 단계 제목이 룰 노드 이름으로 남는다(그림 먼저 그리고 채운다, D-125). 단 새 빈 단계의 기본 제목 「빈 단계」 는 이름이 아니라 비운다. ④ 복사·복제·붙여넣기는 이름을 함께 옮기고, 노드 찾기는 이름으로도 찾으며, 패널 머리글 이름은 이름을 먼저 쓴다 |
| N-30 | **선(화살표) 위 라벨** — ① 표시: 흐름 선의 `label`(저장 형식은 그대로, 백엔드·엔진 변경 없음)을 분기에서 나가지 않는 일반 선에도 선 가운데에 그린다. 갈래 칩과 구별되게 테두리 없는 작은 글자 + 캔버스 배경 바탕이고, 한 줄 최대 160px 에서 말줄임하며 `title` 이 전체를 보인다(저장은 자르지 않는다). 끌어 옮기기 오프셋(`view.labels`)은 분기 선과 같다. 분기 선의 표시는 그대로다. ② 오른쪽 패널: 선을 고르면 머리글 「연결선」 아래 접는 섹션 「연결선」에 출발→도착 이름(읽기 전용)과 「라벨」 칸이 있다(편집 모드만 고침, 빈 값 = 지움, 같은 선의 입력은 한 칸으로 합친다). 분기 선이면 분기 「갈래」 섹션의 갈래 이름과 같은 값이다. ③ 편집 모드 선 우클릭 「라벨 편집」은 선 가운데에 즉석 입력 칸을 연다(Enter·칸 밖 = 저장, Esc = 취소, 빈 값 = 지움, 같은 값 = 편집 없음, 한글 조합 중 Enter 무시). ④ 일반 선의 라벨 칩을 두 번 누르면 같은 칸이 열린다(분기 선 라벨 두 번 누르기 = 조건식 편집은 그대로). 보기·디버그 모드는 표시만 | 사용자 추가 요청(Task 9), N-25 ⑤ |
| N-31 | **예외 받는 노드(CATCH, D-134)** — ① 저장: FLOW_JSON `version` 은 1 그대로이고 CATCH 노드에 `attachTo`·`catches` 가 더해진다. 받는 노드 위치(`view.positions`)는 저장하지 않고 룰 테두리에 계산한다. ② 룰 확정 검사(`RuleSetOrderCheck`): 받는 룰과 그 처리 갈래 안 룰은 서로 배타로 본다 — 처리 갈래가 받는 룰과 같은 결과 변수를 써도 `SET_DUP_RESULT` 가 아니고, 처리 갈래 룰이 받는 룰의 결과를 읽으면 `SET_IF_SIBLING` 이다(정상 갈래 룰↔받는 룰은 앞뒤 그대로). ③ 지우기: 처리 갈래가 돌아오는 룰을 지우면 그 받는 노드와 나가는 선을 지우고 돌아오는 합류를 걷어 내 정상 쪽이 합류 뒤 노드로 바로 이어진다(정상 쪽 선이 하나가 아니면 `돌아오는 합류의 선이 하나씩이 아니라 룰을 지울 수 없다. 선을 먼저 정리한다`). 처리 갈래 안 노드는 끊긴 채 남아 `FLOW_STRUCTURE` 가 알리고, 들어오는 선이 0개인 룰·빈 단계도 지울 수 있다. 받는 룰이 든 분기 블록의 지우기·접기·풀기·갈래 지우기는 받는 노드와 처리 갈래를 함께 다룬다. ④ 옮기기·복사: 돌아오는 합류가 있는 룰은 옮길 수 없다(`처리 갈래가 돌아오는 룰은 옮길 수 없다`). 룰·블록을 자기 처리 갈래 선 위나 자기 블록 안으로는 옮길 수 없다(`자기 자리나 자기 블록 안으로는 옮길 수 없다`). 받는 노드는 옮기지 않고(`받는 노드는 룰을 옮겨서 옮긴다`) 복사·복제·그룹 넣기를 하지 않는다(`받는 노드는 복사하지 않는다`). 받는 노드가 든 분기 블록은 복사하지 않는다(`받는 노드가 든 블록은 복사하지 않는다`). 룰 하나의 복사·복제는 받는 노드 없이 룰만 만든다. ⑤ 자동 정렬: 처리 갈래는 안쪽부터 배치해 바깥 분기가 갈래 폭을 재고, 끝으로 가는 처리 갈래는 세로 범위 안 다른 노드 오른쪽 끝 밖으로 통째 옮긴다. ⑥ 구성 지침 적용(R19)은 받는 노드가 있으면 막는다(`받는 노드가 있는 흐름에는 적용하지 않는다`). ⑦ 예약 이름 `CATCH_*` 는 엔진 계약 §6 에 있고, 디버거 값 고치기에서 고칠 수 없다. ⑧ 새 연산: `addCatch`(첫 빈 종류, `label=null`, 대상이 없으면 끝으로 가는 처리 갈래)·`setCatchKinds`(빈 목록·다른 받는 노드가 받는 종류는 거부) |
| N-32 | **합류 없애기(D-136)** — IF·받는 노드 합류를 없애고 모이는 자리·돌아오는 자리를 계산한다. 병렬 합류만 남고 이중선 막대다. 끝내는 IF 갈래·빈 단계 받는 노드를 더한다. 옛 형식은 엔진이 받고 편집기가 열 때 바꾼다(결정 J-D1~J-D19, 계획 Rulings R1~R21) |
| N-33 | **세트 탭(하위 세트 호출, D-135·C-D13·C-D14)** — ① 탭 틀은 shared `closable-tabs` 를 화면 `RuleSetTabs` 가 감싼다(Part B §18 새 공통 컴포넌트). ② 포털 파라미터는 세트 없는 탭 하나뿐일 때만 그 탭(스펙 §10.3, 사용자 승인) — 옛 「포털 넘김이 같은 탭의 세트를 바꾼다」 시험 4건은 툴바 세트 고르기 길로 옮겼다. ③ 숨은 탭 처리(§2.1)는 Mantine `Tabs keepMounted` 기본 `activity` 가 숨은 패널의 효과를 내리므로 쓰지 않고 `display:none` 을 쓴다. ④ 겉모양(`CALL_IO`) 늦은 응답은 불러오기 성공마다 오르는 세대 번호로 버려 같은 세트를 다시 불러와도 옛 응답이 덮지 않는다. 구현 기록 `docs/rule-set-subset/progress-ui.md` ui:7 |
| N-34 | **룰 세트 노드(SET, D-135)** — ① `CALL_MISSING` 은 WARN(편차 13), 같은 세트 ID 는 첫 노드에만. ② SET 은 키 `set:{setId}` 의 입출력으로 룰처럼 돈다. 겉모양을 받기 전에도 같은 규칙(없는 세트로 검사)이고, 한 번 물은 ID 는 다시 묻지 않는다(받기 실패는 흐름 편집·다시 불러오기·다른 탭 쓰기 알림 때 다시 묻는다). ③ 받는 노드 종류는 노드 종류별(`catchKindsFor`) — RULE·빈 단계는 SUBSET_ENDED 를 뺀 넷(이미 저장돼 있으면 검사가 `FLOW_CATCH` 로 거부), SET 은 NO_RESULT 를 빼고 SUBSET_ENDED 를 더한 넷. ④ 구성 지침은 SET 노드가 있으면 적용하지 않는다. ⑤ `sim-dirty-subsets` 는 만들지 않고 §5.8 경고가 대신한다 |
| N-35 | **디버거 안으로 들어가기(D-135, C-D18)** — ① `calledFlows` 가 없으면 들어가기만 끈다(빈 흐름을 그리지 않는다). ② 프레임 안 편집·중단점·찾기를 끄는 까닭은 노드 ID 겹침이다. ③ 경고 문구와 조건은 §5.8. 서버 실제 응답과의 대조·브라우저 확인은 머지 뒤 조정 세션 몫(`progress-ui.md` ui:9 「srv:6 머지 뒤 남은 일」) |
| N-36 | **디버거·케이스 일괄 실행의 룰 버전 모드(D-156)** — ① 요청 `ruleVersions`(`RELEASED` 기본·`MY_DRAFT`, 그 밖은 `INVALID_VALUE` 「룰 버전은 RELEASED 또는 MY_DRAFT 여야 합니다: {값}」)를 단건 실행·케이스 일괄 실행이 읽는다. 운영 `execute`·`run`·`engine()`·확정 검사는 모드를 받지 않는다. ② 「내 DRAFT」 = 상태 DRAFT + `OWNER_ID` = 현재 사용자(`MdmCurrentUser`, 요청 칸으로 받지 않는다). REQUESTED·APPROVED·남의 DRAFT 는 고르지 않고, DRAFT 는 적용 기간이 없어 판정 시각과 무관하게 고른다. 없으면 판정 시각 RELEASED 이고 하위 세트도 같다. 사용자 ID 를 알 수 없으면 RELEASED 로 돌리고 경고 `DRAFT_USER_UNKNOWN` 「로그인 사용자를 알 수 없어 적용 중 버전으로 실행했다」를 경고 목록 맨 앞에 싣는다. ③ 서버: `RuleVersionPick`(RELEASED·`myDraft(userId)`)을 `StoredDefinitionLookup`(6인자 생성자, 인자 5개 생성자는 RELEASED 로 위임)과 `RuleSetRunner.session(pick)` 이 받는다. 모드는 세션마다 고정이라 캐시 키가 바뀌지 않는다. DRAFT 사용 기록은 `load`·`loadSet` 만 남기고 `prefetch` 는 남기지 않는다. 깨진 내 DRAFT 는 MDM026 문구 앞에 「룰 R 의 내 DRAFT 버전 x.xxx:」·「세트 S 의 내 DRAFT 버전 x.xxx:」 머리말이 붙는다. ④ 응답 `ruleVersions`(실제 모드)·`draftVersions`(엔진이 흐름 준비 때 물어 DRAFT 로 돌려받은, 흐름(하위 세트 포함)에 든 DRAFT 룰·세트 `{rules:{id:"1.003"}, sets:{id:"2.001"}}`, 지나간 갈래만이 아니다, 키는 늘 있다, 케이스 일괄 실행은 전체에 한 묶음)를 싣고 엔진 계약은 바뀌지 않는다. `calledFlows` 는 DRAFT 하위 세트의 저장된 행으로 흐름을 그린다. 한계: 하위 흐름 노드 제목용 `rules` 는 RELEASED 기준이라 DRAFT 에만 있는 룰은 제목이 룰 ID 로 보인다(후속 F1). ⑤ 화면: §4.1 D-021·§5.2(디버그 실행 8)·상태 문구 뒤 DRAFT 표시·실행 비교·케이스 일괄 실행)·§5.6·§6.2(확정 검사 안내)·§6.3. 화면 검사는 RELEASED 기준 그대로이고 안내 문구만 보인다. ⑥ 후속(스펙 §11): F1 검사·하위 흐름 노드 제목의 DRAFT 기준, F2 확정 안내를 하위 세트 안까지, F3 REQUESTED·APPROVED 선택 검토, F4 캔버스 노드 위 DRAFT 표시. 스펙 `docs/superpowers/specs/2026-10-06-rule-set-draft-rule-test-design.md` |

### 11.1 N-17 판정 변화 표 (룰 확정 검사 `SET_IF_SIBLING`·`SET_PAR_SIBLING`, Task 3 보고서 정본)

| # | 흐름 모양 | 옛 판정 | 새 판정 | 이유 |
|---|---|---|---|---|
| 1 | 앞 경로에서 이미 정의된 이름을 형제 갈래가 다시 만들고 me 가 읽는다(`r0(R_P:S_X) → IF/PAR { R_A:S_X ; R_B 읽기 S_X }`) | `SET_IF_SIBLING`/`SET_PAR_SIBLING`(거부) | 내지 않음 | 읽는 지점 직전 경로 상태(defined)에 S_X 가 있다. 세트 저장 검사도 통과시킨다 |
| 2 | 형제 갈래가 만드는 이름이 읽는 지점에서 일부 갈래에서만 정의됨(maybe) | SIBLING(거부) | SIBLING 없음 | maybe 는 세트 저장 검사가 `FLOW_PARTIAL`(경고)로 다룬다. 확정 검사는 이름을 거른다 |
| 3a | 같은 룰(other)이 me 의 형제 갈래에도 있고 me 와 같은 경로 **뒤**에도 있으며 me 가 other 의 결과를 읽는다 | `rels` 가 EXCLUSIVE 만일 때만 `SET_IF_SIBLING` 이라 `SET_ORDER` 만(거부) | `SET_ORDER` + `SET_IF_SIBLING`(거부 그대로, 메시지 한 건 늘어남) | 거르기는 **읽는 노드** 기준이다. other 가 형제 쌍의 me 노드 바로 그 노드 앞 경로에 있을 때만 걸러지고, me 의 다른 노드 앞에만 있으면 걸러지지 않는다(#3c) |
| 3b | me 가 IF 한 갈래에서 S_Y 를 만들고 other 가 다른 갈래에서 S_Y 를 읽으며 합류 **뒤**에도 other 가 있다 | 아무것도 내지 않음(**통과**) | `SET_IF_SIBLING`(**거부**) | 세트 저장 검사가 그 형제 노드에서 `IF_SIBLING` 으로 거부하는 흐름이다. 이미 INUSE 인 세트에 이 모양이 있으면(세트 저장 뒤 룰 정의가 바뀐 경우) 그 룰의 확정이 새로 막힌다 |
| 3c | me 가 IF 한 갈래(rM1)에서 S_Y 를 읽고 other 가 다른 갈래(rO)에서 S_Y 를 만들며 합류 **뒤**에 me 가 또 있다(rM2) | 아무것도 내지 않음(**통과**; 관계 {EXCLUSIVE, AFTER} 라 IF 판정을 건너뜀) | `SET_IF_SIBLING`(**거부**, 문구 `R_M ← [S_Y]`) | rM1 직전 경로에 S_Y 가 없다(R_O 는 rM2 앞에만 있다). 세트 저장 검사도 rM1 에서 `IF_SIBLING` 으로 거부한다. #3b 와 대칭인 통과 → 거부 모양 |
| 3d | 한 룰 쌍 안에 IF 형제 노드 쌍과 병렬 형제 노드 쌍이 함께 있고 한쪽이 다른 쪽 결과를 읽는다(관계 집합에 EXCLUSIVE·PARALLEL 이 함께) | `SET_PAR_SIBLING` 만(IF 게이트가 EXCLUSIVE 만일 때라 건너뜀, 거부) | `SET_PAR_SIBLING` + `SET_IF_SIBLING`(거부 그대로, 메시지 한 건 늘어남) | 노드 쌍 단위 판정. 관계별로 걸러진 이름이 남는 쌍마다 해당 코드를 낸다. **이 모양은 테스트가 아직 없다** |
| 4 | 문구의 `me ← […]`·`other ← […]` 자리 | 룰 전체의 겹치는 이름 | 노드 쌍에서 걸러지고 남은 이름의 합 | 노드 쌍 단위 판정 |

바뀌지 않은 것: `SET_ORDER`·`SET_CYCLE`·`SET_DUP_RESULT`·병렬 같은 이름 대입(`dup`) 판정. 기존 확정 검사 테스트 가운데 판정이 바뀐 것은 없다(앞 경로 정의가 없는 기존 4건은 그대로 통과).

합격 기준(두 방향):
- (가) **거친 판정 제거**: 확정 검사가 me 를 읽는 쪽으로 변수 x 에 `SET_IF_SIBLING`·`SET_PAR_SIBLING`(읽기)을 내면, 세트 저장 검사도 me 의 같은 노드·같은 변수 x 에 거부(`IF_SIBLING`·`PAR_SIBLING`·`ORDER`·`CYCLE` 중 하나)를 낸다.
- (나) **놓침 없음**: 세트 저장 검사가 `ruleId = me` 의 `IF_SIBLING`·`PAR_SIBLING`(읽기 문구)을 내면 확정 검사도 me 에 `SET_IF_SIBLING`·`SET_PAR_SIBLING` 을 낸다.
- 대조 입력은 코퍼스 52건 + 퍼즈 200건이고, 구조 오류(코퍼스 11·퍼즈 20)와 DICT 이름 겹침(코퍼스 2)을 뺀 219건에서 (가) me 쪽 172·other 쪽 172, (나) 39건이 통과했다.
