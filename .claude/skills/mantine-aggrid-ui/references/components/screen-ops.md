# 화면 조작 등록소 (screen-ops · ScreenFillOff · useScreenLimited · useFormScreenOps · useScreenControl · createScreenSession)

업무 화면의 조회 조건·그리드·입력 폼을 밖에서 읽고 조작하는 통로다. 공통 부품이 포털 탭 안에서 스스로 올라오므로 **화면은 아무것도 적지 않는다**. 공통 부품으로 만든 화면이면 AI 도우미가 바로 조회하고, 폼을 채우고, 그리드 설정 메뉴를 쓰고, 화면 단추(머리 단추·공통 `Button`, `aiPress`)와 공통 `Tabs` 의 탭을 읽고 누르고, 그리드에 행을 더한다.

- import: `import { useScreenLimited, screenOpsStore, createScreenSession, type ScreenSession, type ScreenCellChange, type ScreenDescription } from "@dk-oasis/shared/screen-ops";`
- 소스: `src/frontend/shared/src/screen-ops/store.ts`(등록소), `session.ts`(조작), `auto-form.ts`(자동 입력 폼), `layout/use-search-screen-ops.ts`·`components/grid/useGridScreenOps.ts`·`screen-ops/useScreenControl.ts`·`useScreenActions.ts`(등록)
- Part B 허용 목록(§1): `screen-ops` OPTIONAL. 화면은 `ScreenFillOff`·`useScreenLimited`·`useFormScreenOps`·`SCREEN_TOOL_AREA`·`screenPlace` 만 쓴다. `useScreenControl` 은 공통 입력 부품을 새로 만들 때 쓴다. 나머지는 포털 「AI 도우미」가 쓴다.

## 언제 쓰나

- 화면이 첫 조회 상한으로 잘렸는데 `GridLimitNotice` 를 쓰지 않고 안내를 직접 그린다 → `useScreenLimited(잘렸는가)`. `GridLimitNotice` 는 스스로 알린다.
- 편집 가능한 열이 있는 그리드는 도우미가 값을 넣을 수 있다(`acceptScreenApply` 기본 「자동」). **칸을 고치자마자 서버에 저장하는 화면에는 `acceptScreenApply={false}` 를 준다.**
- **값을 바꾸면 바로(또는 자동 저장으로) 서버에 저장되는 화면**, 사람이 확인했다는 표시, 다른 건을 여는 선택 칸은 `<ScreenFillOff>` 로 감싼다. 안의 입력·단추·대화 상자가 도우미에게 보이지 않는다. 글자가 「…확인했습니다」·「…동의합니다」로 끝나는 `Checkbox` 는 저절로 빠진다.
- [신규] 단추 이름은 「신규」·「추가」·「… 추가」·「… 등록」·「새 …」로 짓는다. 「행복사」(고른 행을 본떠 새 행을 만든다, 저장 안 함)도 새로 쓰기 단추로 보고 바로 누른다. 단 `addRow`·이름 없는 `newForm` 은 빈 행 단추만 누르고 「행복사」와 고른 행에 일하는 단추(`target: "selected"`, 이름을 바꾼 복사 단추 포함)는 고르지 않는다. 「등록」 한 단어는 같은 자리에 「저장」이 따로 있을 때만 새로 쓰기로 본다. 누르면 바로 저장되는 단추가 이런 이름이면 `PageButton`·`GridButton` 에 `startsNew: false`, 다른 이름인데 새로 쓰기면 `startsNew: true` 를 준다.
- 단추 종류는 `buttonKind(label, { action, aiPress, siblings, source })` 가 정한다. 모르는 이름은 확인 뒤 누른다. 머리 단추(`source: "header"`, 기본)는 바로 누르는 이름·새로 쓰기 이름(신규·추가·… 등록)·`action: "search"` 를 바로 누른다. 공통 `Button`(`source: "body"`)은 읽기만 하는 이름(`button-words.json` 의 `bodyDirect`)만 바로 누르고 [신규] 단추로 치지 않는다. 보거나 내려받기만 하는 단추(`button-words.json` 의 `directEndings` — 「… 보기」「다운로드」「… 내려받기」, 뒤 「(N건)」 은 뗀다)는 머리·본문 모두 바로 누른다. 창·목록을 닫는 단추(`neverEndings` — 「… 닫기」「… 숨기기」, 모달 대화 상자 밖)는 누르지 않는다. 사라졌거나 막힌 단추의 `run()` 은 오류를 낸다. 단추 `onClick` 이 Promise 를 주면 도우미가 끝날 때까지 기다린다. 이름과 동작이 다르면 `PageButton`·`GridButton`·`Button` 에 `aiPress`(`direct`·`confirm`·`never`)를 준다.
- 자동 폼으로 모자란 화면만 `useFormScreenOps` 로 폼을 직접 올린다(칸 이름·행 이름을 화면이 정해야 할 때). 직접 올리면 같은 화면(대화 상자 폼이면 대화 상자)의 자동 폼은 빠진다. 칸이 모두 `readOnly` 인 폼(확인 카드에 싣는 읽기 전용 줄)은 자동 폼을 빼지 않는다.
- 선택 행을 위젯에 넘기는 통로는 [screen-context](screen-context.md) 다.

## 등록되는 것

| 부품 | 올리는 것 | 올리지 않는 것 |
|---|---|---|
| `SearchArea` | `name`·`defaultKey` 가 있는 `SearchField` 의 이름·형식·선택지·값, `onSearch`, 설정 메뉴. 화면이 직접 그린 칸(children)은 날짜 칸, 선택지가 있고 막히지 않은·읽기 전용이 아닌 고르는 요소(select·입력·콤보·체크·라디오)가 있는 선택 칸(찾기 단추만 살아 있으면 아님), 막히지 않은 글 입력이 하나뿐인 글 칸만 그 `onChange` 로 넣는다. 나머지는 읽기만 한다 | 키 없는 칸, 대화 상자 안, 포털 탭 밖, `ScreenFillOff` 안(조회 영역 전체나 그 안의 칸 하나) |
| 공통 입력 부품(`Input`·`Textarea`·`Select`·`ComboBox`·`MultiSelectComboBox`·`Checkbox`·`Radio`·`SegmentedControl`·`DatePicker`·`DateTimePicker`·`ToggleChipGroup`·`LookupTextField`·`MarkdownEditor`·`HtmlEditor`) | 이름·형식·선택지·지금 값. 놓인 자리(대화 상자 → `GridPanel` → `ContentPanel` → 화면)마다 폼 하나 | 비밀번호·파일 칸, 조회 영역·그리드 안, 이름 없는 칸, 보이지 않는 칸, `ScreenFillOff` 안 |
| `PageLayout`·`GridPanel` 의 머리 단추, 공통 `Button`·`Tabs`(탭마다 바로 누르는 단추, 자리 = `title` 또는 「탭」) | 이름·자리 제목·종류(바로·확인 뒤)·막힘·새로 쓰기 여부, 그리드 행 안이면 행 키. 권한이 없어 막힌 단추(`PageLayout` 버튼 권한, `GridPanel` `usePermission`)는 `disabledBy: "권한"` 을 싣는다. 권한 답을 아직 모르면(불러오는 중·조회 오류, action 없는 단추) 싣지 않는다. `PageLayout` 머리 단추는 사람 권한은 있지만 AI 권한(역할 퍼미션 `AI_PERM`, D48 — `canDoAiButton`)이 없으면 `disabled: true`·`disabledBy: "AI 권한"` 으로 싣는다. 사람 단추 모양·막힘은 그대로이고, 사람 권한 막힘(「권한」)이 먼저다. `GridPanel` 단추·공통 `Button` 은 AI 권한을 보지 않는다. 공통 `Button` 은 권한 신호가 없어 싣지 않는다. 글이 기호뿐(◀·▶)이면 `aria-label` → `title` → 툴팁 글을 이름으로 쓴다 | 숨은 단추, `aiPress: "never"`, 이름 없는 아이콘 단추, 다른 이름 없는 기호 단추(개발 모드 경고), `ScreenFillOff` 안, 포털 탭 밖 |
| `useFormScreenOps` | 폼 칸의 이름·형식·선택지·값, 새로 쓰기(`onNew`) | `readOnly` 칸에 값 넣기, 포털 탭 밖 |
| `Tree` | 이름(`treeId`, 기본 `main`)·제목, 모든 노드(깊이·부모·펼침·선택·자식 유무), 고르기(`onSelectedItemsChange`)·펼치기(`onExpandedItemsChange`) | 콜백이 없는 조작, 보이지 않는 트리, `ScreenFillOff` 안, 포털 탭 밖 |
| `AgDataGrid` | 제목, `rowKey`, 열, 지금 보이는 행, `loading`, 고친 칸, 행 누르기(`onRowClick`), 행 더블클릭(`onRowDoubleClick`, `aiDoubleClick: "never"` 면 뺌), 정렬·열 이동, 설정 메뉴(`settingsMenu` 가 켜져 있을 때 — 엑셀·열 숨김·고정·너비·필터·스위치·컬럼 설정·초기화) | 필터로 숨은 행, 합계(고정) 행, 모달이 아닌 대화 상자(펼친 목록 등) 안 |

- 화면이 `children` 으로 직접 그린 읽기 전용 칸(찾기 팝업 등)과 막은 칸은 읽기만 된다.
- 값 넣기는 보이는 행·보이는 열·편집 가능한 칸·선택지에 있는 값일 때만 되고, 사용자가 고친 것과 같은 `onCellValueChanged` 경로를 탄다.
- 모달 창(공통 `Modal`·`LookupModal`) 안 `AgDataGrid` 도 창이 열린 동안 오른다. `describe` 의 목록에 `place`(창 제목)가 붙는다. 읽기·체크(`checkRows`)·행 누르기(`openRow`)·행추가(`addRow`)·값 넣기·`gridChanges` 가 화면 목록과 같다. 창이 닫히면 내려간다.
- 행 더블클릭(`doubleClickRow(gridId, 행 키, { tabId?, stillValid? })`)은 `onRowDoubleClick` 이 있는 `AgDataGrid` 만 된다(`describe` 의 목록에 `canDoubleClick: true`). 사람처럼 행을 누른 뒤(`onRowClick` 이 있으면 `openRow` 와 같이 부르고 화면이 다시 그려지기를 잠깐 기다린다) `onRowDoubleClick(row)` 를 부르고 `openRow` 처럼 화면이 잦아들기를 기다려 `{grids, forms, messages?}` 를 준다. 처리 함수가 띄운 글은 `pressButton` 처럼 메시지 버스로 들어 `messages` 로 준다 — 듣는 동안 경고·안내는 창 대신 알림으로 뜨고, 확인 창에는 답하지 않는다(사람 몫). 예약한 값이 있으면 거절한다(값 넣기와 더블클릭은 코드를 나눈다). 화면이 `aiDoubleClick: "never"` 를 주면 오르지 않는다. 도우미는 확인 카드 없이 하고, 대상 탭이 보이지 않으면 하지 않는다.
- 창이 열린 동안 뒤 화면 목록은 고칠 수 없다(사람도 창 밖을 만질 수 없다). `describe` 의 `canFill`·`canReorder` 가 false 이고 `checkable`·`canDoubleClick`·`menu`·`dropTo` 가 없으며 `fillCell`·`checkRows`·`openRow`·`doubleClickRow`·정렬·행 옮기기는 `blocked` 글로 막힌다. 읽기(`rows`)는 된다. 창을 닫으면 다시 된다. 막힌 폼도 같다 — `describe().forms` 의 칸이 모두 `editable: false`, `required` 없음, `canNew: false`.
- 맨 위 창은 `openDialogs()`(screen-ops 공개) 로 정한다 — z-index → 열린 순번(globalThis) → 문서 순서. 호스트 `blocked` 도 이것을 쓴다.
- 맨 위 창에 도우미가 누를 단추가 없으면(알림 창 [확인] 은 탭 밖) `buttons`·`newButtons` 가 비고 `describe().blockedBy` 에 「사용자에게 「창 제목」 창을 닫아 달라고 안내하세요」 글이 실린다. `findButton` 도 이 글로 막는다. `blocked(dialogs, { topPressable })` 의 둘째 인자가 이것을 알린다.
- 자동 폼의 칸 이름은 `aria-labelledby` → `FormGroup` 라벨 → 같은 줄 `th` → 표 머리 → 글 칸의 `<label for>` → `aria-label`·체크 글자·안내 글 순서로 정한다. 한 라벨 아래 칸이 여럿이면 「라벨 + 부품 이름」이 된다. 같은 이름이면 뒤에 `#2` 가 붙는다.
- 라벨 글 앞이나 뒤에 `*` 가 붙은 칸(`th` 「코드 *」, `FormGroup required`, `MdmFieldLabel required`, Mantine `withAsterisk`)과 입력에 `required`·`aria-required="true"` 가 붙은 칸은 필수 칸이다. `describe` 의 폼 칸 가운데 넣을 수 있는(editable) 칸에만 `required: true` 가 붙는다. 막힌 칸에는 붙지 않는다. 칸 이름에는 `*` 가 없다. 표 머리글의 `*` 는 보지 않는다.
- 자동 폼과 단추 자리의 제목은 그 자리(대화 상자·`GridPanel`·`ContentPanel`)의 제목만 쓴다. 자리 안에 든 다른 `GridPanel` 의 제목은 빌리지 않는다. 제목 태그가 없으면 자리의 첫 글이 굵은 짧은 글(`<p style={{ fontWeight: 600 }}>컬럼 상세</p>`)일 때 그 글을 쓰고, 없으면 폼 제목은 「입력」, 단추 자리는 "" 다.
- 칸이 모두 `GridPanel` 머리(제목 줄 `titleExtra`·`headerExtra`)에 놓인 자동 폼은 목록 도구(거르기·보기)라 `describe` 의 폼에 `toolbar: true` 가 붙는다. AI 확인 카드는 이 폼을 열린 건으로 싣지 않는다.
- 저장할 건이 아니라 그 자리 단추만 쓰는 도구 입력(컬럼 사전 「컬럼명 자동 생성」 의 생성 방향·바꿀 이름)은 감싸개에 `SCREEN_TOOL_AREA` 를 펼쳐 붙인다(`<div {...SCREEN_TOOL_AREA}>`). 그 안의 칸만 있는 자동 폼도 `toolbar: true` 다. AI 는 칸을 그대로 채우고, 다른 자리 단추([저장])의 확인 카드에는 실리지 않는다. 채워도 `touched` 가 아니고 「저장 안 됨」·● 표시로 세지 않는다(찾기 창 검색 줄도 이것). 칸을 아예 빼려면 `ScreenFillOff` 를 쓴다.
- 제목 없는 자리(`ContentPanel` 등)에 조회 영역이 둘 이상이면 감싸개에 `screenPlace("이름")` 을 펼쳐 붙인다(`<div {...screenPlace("쿼리 목록")}>`). 그 안의 단추와 조회 영역의 자리 이름이 그 이름이 된다. 더 안쪽 `GridPanel`·대화 상자 안의 단추는 그 자리 제목을 쓴다. 자동 폼 제목은 바꾸지 않는다. 맞춤 레포트 조회가 왼쪽 「쿼리 목록」, 오른쪽 「쿼리 결과」 로 쓴다.
- 보이는 조회 영역이 둘 이상이면 `describe().searchAreas` 에 영역 이름(자리 이름, 없으면 「조회 영역 N」(이름 없는 영역이 하나뿐이고 화면 제목이 있으면 그 제목), 겹치면 「이름#2」)이 실리고, `search()` 는 이름 없이 부르면 「조회 영역이 둘 이상입니다: A, B — search("<이름>") 로 고르세요」 로 거절한다. `search("이름")`·`search({ place: "이름" })` 은 그 영역의 조회만 부른다. 숨은 탭 안 영역은 세지 않는다 — `describe().canSearch` 도 보이는 영역만 센다. 영역이 모두 숨었으면 「조회 영역이 보이지 않습니다 — 그 탭을 먼저 여세요」 로 거절한다. 영역이 하나면 이름 없이 그 영역을 부른다. 하나뿐일 때 틀린 이름은 거절하고 그 영역 이름과 「이름 없이 search() 로 부르세요」 를 알린다. `session.checkSearch(이름)`·`checkCond(값)` 은 조회·값 넣기 없이 search 가 거절할 일(없는 영역·창에 막힘)만 먼저 던진다 — AI 도우미가 「저장하지 않은 변경」 카드 앞에서 부른다. 머리·본문 단추에 row 를 주면 「행 안의 단추가 아닙니다」 로 거절하고, 체크 칸이 있는 목록 자리의 단추에만 「체크하거나 고른 행에 일합니다」 안내를 붙인다.
- 자리 밖 화면 머리 단추(`PageLayout`)의 이름이 등록된 다른 단추와 겹치면 자리로 화면 제목을 쓴다 — 머리 [조회] 와 「쿼리 목록」 [조회] 가 「조회 (맞춤 레포트 조회)」·「조회 (쿼리 목록)」 으로 갈린다. 겹치지 않으면 "" 그대로다. 겹침은 지금 그려진 단추로 센다 — 같은 이름 단추가 있는 창이 열린 동안에는 머리 단추 자리가 화면 제목으로 바뀐다. 이렇게 자리를 빌린 단추는 `ScreenAction.ownPlace` 가 "" 다 — 이름으로 고를 때는 `place` 를, 어느 건에 일하는지(머리 단추인지)·저장 기억은 `ownPlace ?? place` 를 쓴다.
- 자리 제목을 고를 때 머리줄을 스스로 그리는 그리드(`GridPanel` 밖의 제목 있는 `AgDataGrid`)의 제목은 빌리지 않는다. 그 그리드 머리줄 안 단추의 자리는 그 그리드 제목이다.
- `session.formsAround(el)` 은 단추를 품은 가장 안쪽 자리(대화 상자·`GridPanel`·`ContentPanel`)의 폼 `gridId` 를 준다. 자리 제목이 없어도 같은 패널의 폼을 짝짓는다 — AI 확인 카드가 단추와 같은 자리의 폼을 고를 때 쓴다.
- `GridPanel` 내장 [행삭제]·[행복사]는 `ScreenAction.target` 이 `"selected"` 다. 체크한 행이 아니라 고른 행(`selectedRowKey`)에 일한다. `selectedRow()` 가 처리 함수가 지금 일할 행의 키(rows() 의 `__key`)를 준다 — 고른 행이 없거나 data 에 없으면 `null`. `useScreenActions` 의 `target`·`selectedRow` 는 등록소 안의 값이라 단추 부품 prop 이 아니다. `session.pressTarget(b)` 가 그 행(같은 `GridPanel` 안 목록 하나의 행 복사본)을 준다. 다음이면 누르지 않고 던진다 — 고른 행이 없음(「[행삭제] 는 목록에서 고른(연) 행에 일합니다. 먼저 openRow 로 그 행을 고르세요. 체크는 이 단추에 쓰이지 않습니다.」, 막힘 글보다 먼저), 체크한 행(걸러 숨은 체크 포함)이 있는데 고른 행이 그 가운데 없음(「체크한 행과 고른 행이 다릅니다 — openRow 로 [행삭제] 가 일할 행을 고르고, 다른 행 체크는 checkRows(…, false) 로 푸세요.」), 같은 패널의 목록을 하나로 정하지 못함, 고른 행이 목록에 보이지 않음. 글의 조사(은/는·이/가)는 단추 이름 끝 글자에 맞춘다(`screen-ops/josa.ts` 의 `particle`). `findButton`·`waitButton`·`pressButton`·`newForm` 이 같은 검사를 한다. 화면이 만든 `GridButton` 도 처리 함수가 고른 행에 일하면 `aiTarget: "selected"` 를 주어 같은 표시를 단다([행취소]·직접 만든 [행삭제] 등, [GridPanel](grid-panel.md)). AI 확인 카드는 이 단추에 체크된 행 대신 「- 고른 행 (목록): 행 이름」 을 싣는다. 새 행이면 「(신규)」 같은 행 상태를, 이름이 같은 행(원본과 [행복사] 사본)이 있으면 「[키 …]」 를 붙인다. [계속] 뒤 누르기 바로 앞의 고른 행 키가 카드의 키와 다르면 누르지 않는다(「확인 뒤 고른 행이 바뀌어 누르지 않았습니다」).
- 공통 `Button` 단추는 `ScreenAction.source` 가 `"body"` 다(머리 단추는 없음). AI 확인 카드는 자리 없는 머리 단추만 열린 폼 전부로 넓히고, 자리 없는 본문 단추(셔틀 ◀▶ 등)는 고친 폼만 싣는다.
- 자동 폼에서 칸 여럿이 한꺼번에 바뀌면 다른 건이 열린 것으로 보고 행 키를 바꾼다. 앞 건에 예약한 값·되돌리기는 들어가지 않는다.
- 단, AI 가 `pressButton` 으로 바로 누르는(kind direct) 동안 바뀐 칸은 그 단추가 넣은 값이다 — 칸 수와 상관없이 고친 것(`touched`)이고 행 키는 그대로다(컬럼 사전 [상세에 적용], 찾기 창 [확인]). 확인받고 누른 단추([삭제]·[확정] 등) 뒤 값은 화면이 다시 읽은 값이라 건 열기다. 사람이 방금(1초 안) 같은 화면(`PageLayout` 틀)이나 입력 칸이 있는 대화 상자에서 누른 단추도 같다 — 조회 영역·목록 안 단추·트리 노드·탭, [저장]·[삭제]·[확정]·[승인], 입력 칸 없는 확인·알림 창 단추는 빼고. 채팅 창 등 화면 밖 단추는 아니다. 건을 여는 단추(새로 쓰기 단추, [조회]·[검색]·[새로고침]·[취소]·[초기화], action cancel — `isLoadButton`)는 전처럼 다른 건이 열린 것으로 본다.
- 자동 폼의 `touched` 는 AI 가 넣은 값과 사람이 고친 값만 센다. 그 가운데 사람이 손으로 고친 것(손짓·커서로 본 한 칸 바뀜, 사람이 누른 값 넣는 단추)은 `handTouched` 로도 따로 센다 — AI 의 `setCell`·AI 가 누른 단추가 넣은 값은 세지 않는다. 다만 AI 가 누르는 동안이라도 그 자리에 사람 손짓·커서가 있으면 사람 손으로도 센다(안전 쪽). 새 건이 열리거나 `markClean` 하면 둘 다 지운다. 칸 하나만 바뀐 것은 1초 안에 사람의 손짓(누르기·글쇠·붙여넣기)이 그 자리·펼친 목록·대화 상자에 있었거나 커서(포커스)가 그 자리 안에 있을 때만 고친 것이다. 화면이 상세를 나중에 한 칸 채우거나 저장 뒤 다시 읽은 값은 고친 것이 아니다.
- 등록은 구독이 없어 화면을 다시 그리지 않는다.

## 표준 사용

```tsx
import { useScreenLimited } from "@dk-oasis/shared/screen-ops";

export function LimitText({ shown, total }: { shown: number; total: number }) {
  const limited = shown < total;
  useScreenLimited(limited);
  return limited ? <span>{`${total}건 중 ${shown}건만 조회했습니다.`}</span> : null;
}
```

도우미가 건드리면 안 되는 곳:

```tsx
import type { ReactNode } from "react";
import { ScreenFillOff } from "@dk-oasis/shared/screen-ops";

export function AutoSavePage({ children }: { children: ReactNode }) {
  return <ScreenFillOff>{children}</ScreenFillOff>;
}
```

폼을 직접 올릴 때(드묾):

```tsx
import { canDoButton, useUserButtonRbac } from "@dk-oasis/shared/layout";
import { useFormScreenOps, type FormScreenField } from "@dk-oasis/shared/screen-ops";

const FIELDS: FormScreenField[] = [
  { key: "TITLE", label: "제목", maxLength: 200 },
  { key: "START_DT", label: "시작일", type: "date" },
];

// 화면 루트에서
const rbac = useUserButtonRbac(true);
useFormScreenOps({
  formId: "notice", title: "공지 입력", fields: FIELDS,
  values: form, recordKey: form?.NOTICE_ID || "신규", dirty: isDirty, disabled: isBusy,
  onChange: (key, value) => setField(key, value),
  onNew: canDoButton(rbac, SCREEN_ID, "save") ? handleNew : undefined,
});
```

- `onChange` 는 사람이 칸을 고친 것과 같은 함수를 준다. `onNew` 는 [신규] 단추와 같은 함수를 주고, 권한이 없으면 주지 않는다.
- `recordKey` 는 지금 폼이 담은 건을 가린다. 다른 건으로 바뀌면 예약한 값과 되돌리기를 넣지 않는다.

## 포털 쪽 API

| API | 하는 일 |
|---|---|
| `screenOpsStore.get(key)` | 탭(키 = `tabId`, 없으면 `pageId`)에 올라온 것. 없으면 `null` |
| `createScreenSession(getEntry, { blocked? })` | `describe`(조건·보이는 조회 영역이 둘 이상이면 영역 이름 `searchAreas`·그리드(저장 전 지움 표시 행이 있으면 그 수 `deleted` — 걸러 숨은 행 포함, 보이는 것은 `rowCount` 에 든다)·폼(고친 것이 있으면 `edited`)·단추 `buttons`·새로 쓰기 단추 `newButtons`·트리 `trees` — 펼친 노드까지 최대 200개, 나머지 수 `more`)·`setCond`·`search`(영역이 여럿이면 `search("이름")` — 위 「조회 영역이 둘 이상」)·`rows`(조회가 끝난 뒤의 행을 주는 Promise. 행마다 행 키 `__key` 가 붙는다 — `openRow`·`doubleClickRow`·`checkRows`·`moveRows`·`dropRows`·`fillCell` 이 받는 값. AgDataGrid 는 늘 그리드 행 이름(node.id)을 주고(키 칸이 빈 새 행도), 다른 목록은 `__key` 가 없으면 `rowKey` 칸 값. 행에 고친 칸 `__edited`(칸 편집으로 고친 칸과, 화면이 행을 새 객체로 바꿔 — 메뉴 폴더 옮기기·번호 다시 매김 — 저장 전 변경이 없던 때와 달라진 칸)과 그 칸의 처음 값 `__was`(`{열: 처음 값}`, 칸 편집은 고치기 전 값, 바뀐 행은 변경 전 행의 값 — 확인 카드가 「이전 → 새」 로 보인다), 체크 `__checked`, 저장 전 행 상태 `__status`(`inserted`·`updated`·`deleted`, `nativeeditor_status`·`_rowState` 에서)가 붙는다. 지움 표시 행(저장 전이라 목록에 남는 회색 줄)은 `__deleted: true` 도 붙는다 — 행 수로는 지워졌는지 알 수 없다. 예약했지만 아직 넣지 않은 값은 그 칸에 보이고 `__pending` 에 열 키로 적힌다)·`newForm`(폼이나 [신규] 단추로 새로 쓰기. 새로 쓰기 단추가 AI 권한으로만 막혔고 누를 수 있는 단추가 없으면 AI 권한 막힘 글로 거절 — 폼 새로 쓰기도 시작하지 않는다)·`openRow`(행 누르기)·`doubleClickRow`(행 더블클릭 — 위 「행 더블클릭」)·`sort`·`moveColumns`·`gridMenu`(그리드 설정 메뉴)·`searchMenu`(조회 영역 설정)·`touched`(폼에 고친 것이 남았나)·`markClean({ el, place }, { aiOnly? })`(누른 단추의 일이 성공했다 — 그 단추에 묶인 폼만 깨끗함으로 본다. 단추 이름은 보지 않는다. 언제 부를지는 부른 쪽이 정한다(도우미는 성공 글을 알아본 확인 단추 뒤에 부르고, 이름에 「저장」 이 없는 단추면 `aiOnly`). `aiOnly` 면 사람이 손으로 고친 것이 없는 폼(`handTouched` 가 거짓)만 지운다. `handTouched` 를 주지 않는 폼은 가를 수 없어 지우지 않는다. 묶인 폼 = 단추를 품은 자리(폼의 `box`)의 폼, 자리 제목이 `place` 와 같은 폼, 화면 위 도구 막대 단추면 대화 상자가 아닌 폼 전부. 다시 고치면 `touched` 가 다시 참)·`boundForms({ el, place })`(그 단추에 묶인 폼 gridId — `markClean` 과 같은 규칙. 확인 카드가 저장 뒤 사라진 폼이 그 단추의 것인지 볼 때 쓴다)·`tree`(트리의 모든 노드)·`selectNode`(노드 고르기, `openRow` 처럼 화면이 잦아들기를 기다려 `{grids, forms}` 를 준다)·`expandNode`(펼치기·접기, 펼친 노드 목록을 준다)·`fillCell`(예약. 고칠 수 없는 목록·열이면 같은 화면의 입력 폼 이름을 오류 글에 붙인다. 예약한 칸에 같은 값을 다시 넣으면 예약을 늘리지 않는다)·`commit`(화면에 이미 같은 값이면 못 넣은 칸 `skipped` 가 아니라 `unchanged` 로 준다)·`discard`·`undo`(되돌리지 못한 것을 `left` 로 준다)·`editedCount`·`gridChanges`(목록의 저장 전 변경을 행 단위로 센다 — 추가·삭제·바뀐 행, 칸을 고친 행, 걸러져 숨은 행 수. 숨은 행도 센다. 셀 수 없는 목록은 null)·`buttons`(단추 목록. 고른 행에 일하는 단추는 `acts: "고른 행에 일함"` — 도우미 화면 설명 글은 단추 줄에 「(고른 행에 일함)」 을 붙인다)·`pressTarget`(고른 행에 일하는 단추가 지금 일할 행 `{ gridId, title, rowKey, row }`, 다른 단추는 null. 어긋날 수 있으면 던진다 — 위 「`GridPanel` 내장 [행삭제]·[행복사]」)·`findButton`(이름·「이름 (자리)」·id, 행 단추는 `row`(행 키 글자·숫자)로 고른다. 없음·여럿·막힘이면 오류(권한 막힘이면 「권한이 없어 누를 수 없습니다(막힘: 권한)」, AI 권한 막힘이면 `aiDeniedText(이름)` 글). 행 안 단추가 아닌데 `row` 를 주면 row 없이 부르고 행은 `checkRows`·`openRow` 로 고르라는 오류(고른 행에 일하는 단추면 `openRow` 로 고르고 체크는 쓰이지 않는다는 글), 그 행에 단추가 없으면 단추가 있는 행 키를 알린다. `disabledOk` 면 막힌 단추도 준다 — 예약한 값이 그 단추를 켤 수 있을 때. 권한·AI 권한 막힘은 값으로 풀리지 않아 `disabledOk` 여도 오류)·`waitButton`(`findButton` 과 같되 막힌 단추면 화면이 다시 그려지기를 1초까지 기다린다. 값을 넣은 뒤 누를 단추를 다시 고를 때 쓴다. 그래도 막혀 있으면 막힘 오류)·`pressButton`(누르고 화면 글 `messages` 를 최대 10초 기다린다. `confirmed` 면 첫 확인 창 하나에 대신 답한다. `tabId` 를 주면 그 탭 화면이 띄운 창에만 답한다. 처리 함수의 Promise 가 끝나고 0.3초 뒤에는 답하지 않는다. 확인 단추는 `confirmed` 일 때만 누른다. 권한·AI 권한 막힘 단추는 `confirmed` 여도 누르지 않고 막힘 글로 던진다. 등록소의 `run()` 도 누르기 바로 앞에 AI 권한을 다시 보고 `AI_DENIED_TEXT` 로 던진다. 한 번에 하나만 누른다. 누른 뒤 대화 상자가 열려 있으면 그 제목을 `dialog` 로 준다. 누른 뒤 단추와 같은 자리(대화 상자·그리드 패널·내용 패널)에 새로 뜬 오류 알림 글을 `alerts` 로 따로 준다 — `role="alert"`(입력 칸 오류 글·오류 띠) 가운데 오류인 것만: Mantine `Alert` 는 빨간 색, `NoticeBox` 는 `danger`, `data-kind` 는 `error`·`danger`, `data-testid`·class 에 notice·warning 같은 안내 표지가 있으면 뺀다. 글로 견주어 누르기 전에 있던 글(다시 그려졌어도)과 창·토스트로 이미 온 똑같은 글은 뺀다. `messages` 에는 섞지 않는다 — 성공 글과 함께 오면 성공이 이기므로 오류로 칠지는 부른 쪽이 정한다. 처리 함수가 끝났고 새 오류 알림이 떴으면 단추가 막힌 채여도 기다림을 끝낸다)·`addRow`(그리드가 놓인 `GridPanel` 의 새로 쓰기 단추를 누르고 늘어난 행 수를 준다. 누를 단추가 AI 권한으로 막혔으면 AI 권한 막힘 글로 거절). `pressButton`·`openRow`·`newForm`·`selectNode` 가 주는 `grids` 의 목록마다 지움 표시 행이 있으면 `deleted`(걸러 숨은 행 포함)가 붙는다. `newForm`·`addRow` 는 확인이 필요한 단추를 누르지 않는다. `blocked` 가 이유를 주면(대화 상자 열림 등) 조건·조회·값 넣기·되돌리기를 하지 않는다. 목록·폼 일은 그 목록·폼을 품은 창까지는 열려 있어도 한다(창 안 목록·창 안 폼). 단추는 그 단추를 감싼 대화 상자(겹쳐 뜬 창이면 그 창과 아래 창들)만 열려 있으면 누른다. 대화 상자가 열려 있으면 `buttons`·`newButtons`·`findButton` 은 맨 위 창 안의 단추만 본다(대화 상자를 연 단추와 이름이 같아도 안의 것). 맨 위 창에 단추가 없으면(알림 창 등) 목록은 비고 `describe().blockedBy`·`findButton` 이 사용자에게 그 창을 닫아 달라고 안내한다. 창 막힘이 아닌데 누를 단추가 없으면 목록은 그대로이고 누를 때 막힘을 알린다. 조회 중인 그리드에는 값을 넣지 않는다. 그리드에 `loading` 을 주지 않은 화면은 조회가 끝난 때를 행 변화로만 짐작한다 |
| `useScreenControl({ el, type, value, ownLabel, options, locked, hidden, maxLength, set })` | 공통 입력 부품이 자기를 올린다. 참·거짓 칸은 `options: () => YES_NO` |
| `screenOpsKey(tabId, pageId)` | 등록소 키 |
| `AI_DENIED_TEXT`·`aiDeniedText(name)` | AI 권한 막힘 글(D48). `AI_DENIED_TEXT` = 「AI 권한이 없어 누를 수 없습니다. 직접 눌러 주세요.」, `aiDeniedText` 는 단추 이름과 `(막힘: AI 권한)`·확인 카드를 띄우지 말라는 안내를 붙인다. AI 도우미 `code-runner` 가 확인 카드 전에 거절할 때 쓴다 |
| `canDoAiButton(state, objId, action)`(`@dk-oasis/shared/portal-shell`) | AI 도우미가 그 버튼을 눌러도 되는가. objId 없음 → 참, action 없음 → 거짓, SYSADMIN → 참, 불러오는 중 → 거짓, 그 밖 = 같은 objId 의 그 action(또는 `*`) 행이 있고 `aiYn` 이 「N」 이 아님(`aiYn` 없음 = 「Y」, 옛 서버 호환). 사람 권한은 보지 않으므로 `canDoButton` 과 함께 쓴다 |
| `createScreenOpsStore()`·`sameCellValue(a, b)`·`SCREEN_FILL_MAX`·`SCREEN_ROWS_MAX` | 시험·내부용 |

타입: `ScreenOpsStore`·`ScreenSessionDeps`·`ScreenCommitResult`·`ScreenSearchResult`·`ScreenSearchState`·`ScreenCellCheck`·`ScreenColumn`·`ScreenEntry`·`ScreenField`·`ScreenFormDescription`·`ScreenFormOps`·`FormScreenField`·`UseFormScreenOpsOptions`·`ScreenGridDescription`·`ScreenGridChanges`·`ScreenGridHandle`·`ScreenGridMenu`·`ScreenSearchMenu`·`ScreenAction`·`ScreenActionHandle`·`ScreenButtonDescription`·`ScreenDisabledBy`(`"권한" | "AI 권한"`)·`ScreenPressResult`·`AiPress`·`ButtonSource`·`UseScreenControlOptions`·`ScreenOption`·`ScreenSearchHandle`·`ScreenTreeHandle`·`ScreenTreeNode`·`ScreenTreeDescription`.

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| 도우미가 쓰는 조건 칸에 `name`·`defaultKey` 가 없음 | 칸마다 키를 준다([search-area](search-area.md)) |
| 바꾸면 바로 저장되는 폼을 그대로 둠 | `ScreenFillOff` 로 감싼다 |
| 라벨 없이 칸만 둠 | `FormGroup`·`th`·`aria-label` 로 이름을 준다. 이름이 없으면 도우미가 채우지 못한다 |
| 업무 화면에 raw `<input>`·Mantine 입력을 직접 씀 | 공통 입력 부품을 쓴다 |
| 칸 편집이 곧 저장인 그리드를 기본값 그대로 둠 | `acceptScreenApply={false}` 를 준다. 저장은 사용자가 누른다 |
