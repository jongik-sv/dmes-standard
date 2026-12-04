# AI 채팅창 — 단추 누르기·그리드 편집·작업 순서 설계

상태: 승인(2026-12-04 사용자 「승인!!」).
관련: [AI 채팅창 설계](2026-12-03-ai-chat-panel-design.md), [화면 도움말 설계](2026-12-04-help-docs-design.md)

## 1. 하려는 일

AI 채팅창이 도움말과 화면 정보를 보고 실제 업무를 끝까지 하게 합니다. 칸과 그리드에 값을 넣고 고치고, 단추를 누르고, 저장까지 합니다.

- 사용자 걱정(12-04): 도움말이 너무 짧아 AI가 편집·저장 같은 일을 못 할 것 같다.
- 지금 AI는 조회, 새로 쓰기, 행 열기, 칸 채우기까지만 합니다. 저장은 사람이 누릅니다(12-03 결정).

### 정해진 것 (사용자 결정 2026-12-04)

- [저장]·[삭제]·[실행]·[확정] 같은 단추도 AI가 누릅니다. 단, 채팅창 확인 카드에서 사람이 [확인]을 누른 뒤에만 누릅니다. 12-03 「저장은 사람」 결정을 이렇게 바꿉니다.
- 방법은 「공통 부품이 스스로 등록」입니다. 화면마다 작업하지 않습니다. 새 화면도 공통 부품을 쓰면 저절로 됩니다.
- 화면이 띄우는 확인 창(「저장하시겠습니까?」)은 사람이 채팅창에서 이미 확인했으므로 AI가 [확인]으로 답합니다(제안, 사용자 이의 없음).
- 첫 시험 화면은 컬럼 사전(`mdm:dma/columnMng`)과 용어 관리(`mdm:dma/termMng`)입니다.

### 하지 않는 것

- 공통 부품을 안 쓴 단추(raw `<button>`, Mantine 직접 사용)는 다루지 않습니다. 목록만 남깁니다.
- 서버 감사 기록에 「AI가 눌렀음」을 따로 남기는 일은 이번에 하지 않습니다. 저장 요청은 사람이 누른 것과 같은 사용자로 갑니다. 대화 내려받기에는 남습니다(§6).
- 권한을 넓히지 않습니다. 사람이 못 누르는 단추(권한 없음·막힘)는 AI도 못 누릅니다.
- AI 모델 교체는 범위 밖입니다.

### 이러면 실패입니다

- 사람이 확인하지 않았는데 저장·삭제·실행이 일어난다.
- 확인 카드에 보인 것과 다른 화면·다른 단추가 눌린다(탭을 바꾼 사이 등).
- 화면 확인 창에 AI가 답한 것이 사람이 확인한 단추가 아닌 다른 일의 창이다.
- 화면마다 코드를 고쳐야 새 화면에서 된다.

## 2. 지금 코드의 사실 (2026-12-04 확인)

- 화면 조작 등록소: `shared/src/screen-ops/`. 입력 칸은 `useScreenControl`로 스스로 등록하고, `auto-form.ts`가 자리별로 폼을 묶습니다.
- 단추: `useScreenActions`가 `PageLayout` 머리 단추와 `GridPanel` 머리 단추를 등록합니다. 그러나 `list()`가 「새로 쓰기」 단추만 내보냅니다(`isNewButtonLabel`).
- 본문 안 단추(예: 컬럼 사전 `NameGenPanel`의 [분해]·[상세에 적용], 용어 관리의 [동의어로 확정])는 공통 `Button`(`shared/src/components/form/Button.tsx`)이지만 등록되지 않습니다.
- 그리드: `useGridScreenOps`의 `setCell`은 `acceptScreenApply`를 켠 그리드만 받습니다(지금 `dataItemMng`, `subMatConsumeInq`). 행 추가 명령은 없습니다. 행 추가는 그리드 머리 [행추가]가 「새로 쓰기」 단추로 잡힐 때만 됩니다.
- 메시지: 화면의 알림·확인 창·토스트는 대부분 `MessageProvider.showMessage`(`shared/src/components/message-provider.tsx`)를 지납니다. 확인 창은 `onConfirm`·`onCancel`을 받습니다. 그러나 컬럼 사전·용어 관리의 저장 오류(저장 전 검사 포함)는 `setErrorMessage` → `ErrorModal`(`shared/src/layout/ErrorModal.tsx`)로 보입니다.
- 폼은 처음 값을 기억하지 않습니다. 자동 폼의 `editedCount`는 늘 0이고 `touched`는 예/아니오뿐입니다.
- `code-runner`는 `fillCell`을 코드가 끝까지 성공할 때까지 모아 두었다가 한꺼번에 넣습니다. 값이 쌓여 있으면 `open`을 거절합니다.
- 그리드 `onCellValueChanged`에서 서버 쪽 호출이 보이는 화면은 3곳입니다: 메뉴 관리(`commMenuMng`), 코드 편집(`codeItemEdit`), 룰 값 테스트(`ValueTestCard`).
- 채팅창 확인 카드: `ChatPanelConfirm {text, onYes, onNo}`가 있습니다(`AiPanelHost`가 고친 칸이 남았을 때 묻는 데 씀).
- AI 코드 실행: AI가 쓴 코드가 격리 환경에서 `screen.*` 함수를 부릅니다(`m-mcm/lib/ai-panel/code-runner.ts`). 지시문은 `AiPanelPrompt.java`.
- 도움말 생성: `scripts/help/build-help.mjs`가 `ai.gen.md`(하는 일·절·다음 화면·낱말)와 `it.gen.md`(소스·서비스·테이블)를 만듭니다. `code-scan.mjs`가 화면 소스에서 단추·칸 이름을 찾습니다.

## 3. 방법

| 방법 | 내용 | 판단 |
|---|---|---|
| **A. 공통 부품이 스스로 등록 (고름)** | 공통 `Button`·`PageLayout` 머리·`GridPanel` 머리 단추가 이름·자리·막힘을 등록소에 올린다. 이름으로 「바로」와 「확인 필요」를 나눈다 | 새 화면도 저절로 된다. 이름이 틀리면 속성 하나로 바로잡는다 |
| B. 화면의 `<button>`을 읽어 누르기 | DOM 글자로 찾고 누른다 | 공통 부품 밖 단추도 되지만, 권한·막힘을 정확히 모르고 위험하다 |
| C. 화면마다 단추 목록 선언 | 화면이 목록을 준다 | 정확하지만 화면마다 작업. 「공통으로」 원칙과 어긋난다 |

사용자가 A를 골랐습니다(12-04).

## 4. 설계

### 4.1 단추 등록

- 공통 `Button`이 `useScreenControl`과 같은 방식으로 등록합니다. 이름은 글자(`children` 글) 또는 `ariaLabel`입니다. 자리(대화 상자·GridPanel·ContentPanel·화면)는 `auto-form`의 자리 찾기를 그대로 씁니다.
- `useScreenActions`는 「새로 쓰기」만 거르지 않고 모든 머리 단추를 올립니다. 「새로 쓰기」 판정은 `newForm`에 계속 씁니다.
- 숨은 단추, 막힌 단추(`disabled`)는 목록에 「막힘」으로 보입니다. 누를 수 없습니다.
- `ScreenFillOff` 안의 단추는 올리지 않습니다(바로 저장되는 화면 등, 이미 정한 제외).
- 아이콘만 있는 단추는 `ariaLabel`이 있을 때만 올립니다.

### 4.2 단추 종류

이름으로 나눕니다. 모르는 이름은 안전한 쪽(확인 필요)입니다.

| 종류 | 이름 예 | AI 동작 |
|---|---|---|
| 바로 | 조회, 찾기, 검색, 분해, 적용, 상세에 적용, 새로고침, 펼치기, 접기, 미리보기, 신규, 추가, 행추가, 닫기, 취소 | 바로 누른다 |
| 확인 필요 | 저장, 삭제, 실행, 확정, 등록(저장 겸용), 승인, 반려, 초기화, 내보내기, 그 밖의 모든 이름 | 확인 카드 뒤 누른다 |

- 속성 `aiPress?: "direct" | "confirm" | "never"`로 화면이 덮어씁니다. `never`는 AI 목록에서 뺍니다(예: 비밀번호 초기화).
- 판정 함수와 이름 목록은 `shared/src/screen-ops/`에 하나로 두고 시험합니다.

### 4.3 AI 명령

- `screen.buttons()`: 지금 탭의 단추 목록. `{id, label, place, kind: "direct"|"confirm", disabled}`. 화면 설명(`describe`)에도 같은 목록을 넣습니다.
- `screen.press(id 또는 이름, {why})`: 단추를 누릅니다.
  - `direct`면 바로 누릅니다.
  - `confirm`이면 실행을 멈추고 확인 카드를 띄웁니다(§4.4). 사람이 [확인]하면 누르고, [취소]하면 「사용자가 취소함」을 돌려줍니다.
  - 누른 뒤 최대 10초 동안 화면 메시지를 기다려 돌려줍니다: `{pressed, messages: [{type, text}], forms, grids}`. 저장 요청이 끝났는지는 메시지와 막힘 상태(저장 중 → 풀림)로 판단합니다.
- 같은 이름이 둘 이상이면 자리를 붙여 구분합니다(예: 「저장 (컬럼 상세)」). 이름만 주고 여럿이 맞으면 오류로 돌려 다시 고르게 합니다.
- 그리드 행 안의 단추(예: 컬럼 사전 분해 결과 행마다 있는 「*** 용어 등록」)는 가장 가까운 ag-grid 행의 행 키를 함께 등록합니다. AI는 `press(이름, {row: 행 키})`로 고릅니다. (제 판단: 화면 작업 없이 행을 가릴 수 있음)
- **쌓인 값 먼저 넣기:** `press` 앞에 `fillCell`로 쌓인 값이 있으면 그 값을 먼저 넣고 누릅니다. 20칸 넘으면 묻는 규칙은 그대로 둡니다. (제 판단: 「논리명 입력 → [분해]」를 한 번에 할 수 있게)

### 4.4 확인 카드

- 글: 화면 이름, 단추 이름, **그 단추가 저장할 폼의 지금 값**(빈 칸 빼고 최대 12줄, AI가 넣은 칸은 ● 표시), 그리드면 고친 행 수와 고친 칸(최대 10줄), AI가 적은 까닭 한 줄. (제 판단: [상세에 적용]처럼 화면이 채운 칸도 저장되므로 AI가 넣은 칸만 보이면 부족함. 처음 값 기억은 모든 입력 부품을 고쳐야 해서 하지 않음)
- 저장할 폼 = 단추와 같은 자리(대화 상자·GridPanel·ContentPanel)의 폼, 없으면 화면의 폼 전부.
  예:
  ```
  컬럼 사전 › [저장]
  - 논리명: (빈 칸) → 설비 상태 코드
  - 표준 물리명: (빈 칸) → EQP_STAT_CD
  - 도메인: (빈 칸) → CD_10
  까닭: 새 컬럼을 저장합니다.
  [확인] [취소]
  ```
- 확인을 누르는 순간 탭·화면·단추가 카드를 띄울 때와 같은지 다시 봅니다. 다르면 누르지 않고 「화면이 바뀌어 멈춤」을 돌려줍니다.
- 한 번 확인은 단추 한 번 누름에만 씁니다.

### 4.5 화면 확인 창에 답하기

- `MessageProvider`가 확인 창을 띄울 때 등록소에 알립니다(탭 ID, 글, 답하는 함수).
- 사람이 확인한 `press`를 누른 직후 10초 안에 **같은 탭**에 뜬 확인 창 하나에만 AI가 [확인]으로 답합니다.
- 그 밖의 확인 창은 답하지 않고 `messages`에 「확인 창이 떠 있음: …」으로 돌려줍니다. AI는 사람에게 창에서 답해 달라고 안내합니다.
- 알림·토스트는 글만 모아 돌려줍니다.
- **`ErrorModal`도 등록소에 알립니다.** 컬럼 사전·용어 관리의 저장 오류가 여기로 뜹니다. 알리지 않으면 실패를 성공으로 잘못 알립니다. 그래서 공통 `ErrorModal`도 바꾸는 곳에 넣습니다.

### 4.6 그리드 편집

- 「편집 가능한 열이 있는 그리드」면 `setCell`을 받습니다. 다음은 뺍니다:
  - `ScreenFillOff` 안 그리드
  - `acceptScreenApply={false}`를 준 그리드(기본값을 `false`에서 「자동」으로 바꿈)
- 「자동 저장」은 열 배치 개인화 저장이라 값 넣기와 무관하다(12-04 확인).
- 칸 값이 바뀔 때 서버 쪽 호출이 보이는 3곳(메뉴 관리·코드 편집·룰 값 테스트)은 구현 때 하나씩 보고, 바로 저장하면 `acceptScreenApply={false}`를 줍니다. (제 판단)
- `screen.addRow(gridId)`: 그리드 머리의 행 추가 단추를 누르는 것과 같습니다. 단추가 없으면 오류.
- 고친 칸은 지금처럼 `__edited`로 보이고 「바꾼 칸」 요약과 되돌리기에 들어갑니다.

### 4.7 도움말

- **자동 생성:** `ai.gen.md`에 「단추」 줄을 더합니다. 화면 소스에서 찾은 단추 이름과 종류(바로/확인)입니다. 칸·그리드 열은 실행 중 화면 설명으로 AI가 이미 받으므로 넣지 않습니다(제 판단: 정적 분석은 틀리기 쉽고, 실행 중 정보가 정확함).
- **사람이 쓰는 「작업 순서」 절:** 순서가 있는 화면의 `user.md`에만 씁니다. 첫 화면 두 개:
  - 컬럼 사전 「새 컬럼 만들기」: 논리명 입력 → [분해] → 없는 용어는 「*** 용어 등록」 → [상세에 적용] → 도메인 고르기 → [저장].
  - 용어 관리 「새 용어 등록」: [등록] → 표기·의미 번호·정의 → 유사어 확인 → [저장].
- 지시문(`AiPanelPrompt`)에 「작업 순서 절이 있으면 그대로 따르고, 단계마다 결과를 보고 다음으로 간다」를 넣습니다.

### 4.8 측정

- 시험 질문을 화면마다 5개 둡니다(`~/project/llm-chat-poc/help-eval`에 더함). 예: 「컬럼 '설비 상태 코드'를 만들어 저장해 줘」.
- 성공 = 저장된 결과가 맞음 + 확인 카드가 한 번 떴음 + 확인 없이 저장 0건. 기준은 첫 측정 뒤 정합니다(제 제안: 10개 중 7개).
- 시험 DB는 따로 둡니다: `pdb.mjs`로 L_MAIN을 복제한 시험 PDB와 그 PDB에 붙인 시험 서버(5132·8120·8126, 앞서 도움말 시험에 쓴 방식). L_MAIN에 시험 데이터를 넣지 않습니다.
- 실행: 기존 실모델 하니스(`~/project/llm-chat-poc/panel-e2e`)를 넓혀 브라우저에서 질문하고, 확인 카드가 뜨면 스크립트가 [확인]을 누르고 몇 번 떴는지 셉니다. 저장 결과는 DB를 조회해 맞춥니다. (제 판단)

### 4.9 그리드 순서 바꾸기 (12-04 추가, 사용자 승인)

- 행 끌기로 순서를 바꾸는 그리드(공통 prop `onRowOrderChange` 가 있는 그리드)는 AI 명령 `screen.moveRows(gridId, 행 키들, 자리)` 를 받습니다. 자리 = `"first"`·`"last"`·`{before: 행 키}`·`{after: 행 키}`.
- 지금 보이는 순서에서 행을 옮긴 새 순서로 `onRowOrderChange` 를 부릅니다. 사람이 끈 것과 같은 길입니다.
- 저장하지 않습니다(메뉴 관리도 순서는 화면 값만 바꾸고 [저장]으로 저장). 그래서 바로 합니다.
- `onRowOrderChange` 가 없거나 화면이 막아 둔 때(예: 검색어로 일부만 보임)는 명령이 없습니다.

### 4.10 트리 읽기·고르기·펼치기 (12-04 추가)

- 공통 `Tree`(`shared/src/components/tree/Tree.tsx`)가 등록소에 올라갑니다. AI는 `{treeId, title, nodes: [{id, label, depth, parentId, expanded, selected, hasChildren}]}` 를 봅니다.
- `screen.selectNode(treeId, 노드 id)`: 노드를 누른 것과 같음(`onSelectedItemsChange`). 폼에 저장 전 값이 있으면 기존처럼 묻습니다.
- `screen.expandNode(treeId, 노드 id, 열기 여부)`: 펼치기·접기(`onExpandedItemsChange`).
- 노드가 많으면 화면 설명에는 펼친 노드까지만 넣고(최대 200개), 나머지는 `screen.tree(treeId)` 로 전부 읽습니다.

### 4.11 행을 트리 폴더로 옮기기 (12-04 추가)

- 그리드 밖 놓을 자리(`GridRowDropZone`)에 선택 항목 `onDropToNode?(rows, nodeId)` 를 더합니다. 이것이 있는 자리만 AI 명령 `screen.dropRows(gridId, 행 키들, 노드 id)` 를 받습니다.
- 메뉴 관리는 지금 마우스 위치로 폴더를 찾습니다(`resolveDropFolder(event)`). 폴더 id 를 받는 함수로 나누고, 마우스 길과 AI 길이 같은 함수를 부르게 합니다.
- 메뉴 관리에서 놓기는 화면 값만 바꿉니다(저장은 [저장]). 그래서 바로 합니다. 놓기가 바로 저장하는 화면이 생기면 그 자리는 `aiPress: "confirm"` 을 줍니다.

### 4.12 메뉴 관리의 직접 그린 단추 (12-04 추가)

- 메뉴 관리의 HTML `<button>`(「필드 관리」, OBJECT 「검색」)을 공통 `Button` 으로 바꿔 AI 목록에 보이게 합니다. 모양은 그대로 둡니다.
- 「필드 관리」·「검색」은 창을 열 뿐이므로 `aiPress="direct"` 를 줍니다.

## 5. 바뀌는 곳

| 곳 | 내용 |
|---|---|
| `shared/src/components/form/Button.tsx` | 등록, `aiPress` 속성 |
| `shared/src/screen-ops/` | 단추 등록소·종류 판정·`press`·확인 창 연결 |
| `shared/src/layout/PageLayout.tsx`, `components/grid/GridPanel.tsx` | 머리 단추 모두 올리기 |
| `shared/src/components/message-provider.tsx` | 확인 창·메시지를 등록소에 알림 |
| `shared/src/layout/ErrorModal.tsx` | 오류 글을 등록소에 알림 |
| `shared/src/components/grid/useGridScreenOps.ts` | 편집 그리드 열기, `addRow` |
| `m-mcm/lib/ai-panel/` | `buttons`·`press`·`addRow`, 확인 카드, 화면 설명 |
| `mcm-core/.../AiPanelPrompt.java` | 명령 설명·작업 순서 규칙 |
| `scripts/help/` | `ai.gen.md` 「단추」 줄 |
| `help/screen/mdm/columnMng/user.md`, `termMng/user.md` | 「작업 순서」 절 |
| `shared/src/components/tree/Tree.tsx`, `grid-types.ts`(`GridRowDropZone.onDropToNode`) | 트리 등록, 폴더로 놓기 |
| `m-mcm/page-components/csa/commMenuMng/page.tsx` | 놓기 함수 나누기, 직접 그린 단추 → 공통 `Button` |
| `mantine-aggrid-ui` 문서 | `Button` `aiPress`, 등록소 문서, 트리, 놓을 자리 |

공통 부품(`Button`·`PageLayout`·`GridPanel`·`MessageProvider`·`ErrorModal`·그리드 `acceptScreenApply` 기본값)의 동작을 바꾸므로 사용자 승인 대상입니다. 이 설계 승인으로 갈음합니다.

## 6. 기록

- 대화 내려받기에 「AI가 [저장]을 눌렀습니다 — 사용자 확인 12:01」을 남깁니다.
- 채팅창의 「바꾼 내용」에 누른 단추도 한 줄로 보입니다(되돌리기는 칸만, 단추는 되돌릴 수 없음을 표시).

## 7. 빌더에게 맡기는 것

- 등록소 자료 구조, 단추 ID 만드는 법, 대기 시간(10초) 조정.
- 이름 목록의 세부(§4.2 표는 시작점).
- 시험 파일 배치.
