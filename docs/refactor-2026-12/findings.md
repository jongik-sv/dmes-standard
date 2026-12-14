# 화면 리팩토링·튜닝 2026-12 — 점검 근거

점검일 2026-12-14, 기준 `dev` aeafb52d7. 대상 앱: m-mcm·m-mdm·m-mls·m-analog(빈 껍데기 m-mpn·m-mpp·m-mqc, 시안 m-design-dummy 제외). `node_modules`·`.next`·`dist`·`archive`·시험 파일은 뺐다.

## 0. 점검 방법

| 도구 | 결과 |
|---|---|
| `A audit`(aggrid_docs.mjs, 1,489 파일) | 금지 import·deprecated 0건. 성능 경고 36건(P-R1 7, P-S2 29) |
| `M audit`(mantine_docs.mjs, 1,494 파일) | 화면 CSS 색 값 직접 34건 — 30건이 쓰지 않는 `access-management/page-layout.css` |
| 원시 HTML 원소 세기(주석 제외) | `<button>` 83 · `<input>` 10 · `<select>` 1 · `<textarea>` 2 |
| `<table>` 54개 파일 | `<thead>` 0건 — 모두 라벨-값 폼 표라 규칙상 허용. 항목 아님 |
| shared 와 내용 비교(줄 단위 겹침) | 아래 §2·§5 |

`style={{` 779곳과 `title=` 632곳은 대부분 배치 한 줄·prop 이라 항목으로 삼지 않았다. 모습(테두리·배경·머리 색)을 다시 그리는 인라인 스타일만 §4 에 적었다.

## 1. R1 쓰지 않는 코드·개발 화면

- `m-mcm/page-components/access-management/` = `page-layout.css`·`permission-actions.ts`. 가져다 쓰는 곳이 없다(`generate-page-registry.mjs` 는 depth 3+ 도구 폴더로 무시).
- `m-mcm/app/oasis-test/page.tsx`: 옛 OASIS 호출 시험 화면. `proxy.ts` 는 `/portal`·`/login`·`/api/*` 만 보므로 이 화면은 로그인 없이 열린다(호출하는 API 는 인증을 거친다). 아이디·비밀번호 칸 기본값이 admin/admin 이다. 원시 `<input>`·`<textarea>`·`alert` 를 쓴다. 마지막 변경 feecd6851.

## 2. R2 규칙 흐름 편집기의 shared react-flow 사본

shared `components/react-flow` 는 2026-10-11 ERD 화면용으로 뽑아냈다(40c3d90c4). ruleSetEdit 은 일부만 shared 를 쓰고 아래 사본을 그대로 들고 있다.

| 파일(`m-mdm/pages/dme/ruleSetEdit/canvas/`) | shared 와 다른 줄 | 판단 |
|---|---|---|
| viewport-guard.ts | 1 | 바로 교체 |
| snap.ts | 1 | 바로 교체 |
| ToolButton.tsx | 34 | 차이 확인 |
| ViewportGuard.tsx | 106 | 차이 확인 |
| ContextMenu.tsx | 108 | 차이 확인(색 견본·하위 묶음 기능이 화면 쪽에만 있을 수 있음) |
| FindWidget.tsx | 123 | 차이 확인 |
| shortcuts.ts | 146 | 차이 확인 |
| context-menu.ts | 120 | 차이 확인 |

차이를 shared 에 올리면 ERD 화면도 함께 바뀌므로 그 경우는 승인 항목이다.

## 3. R3·R6·R7 원시 `<button>` 83곳

shared `Button` 의 모양은 `default`·`primary`·`danger` 셋뿐이다. 아이콘만 있는 단추, 글자 링크 모양 단추가 없어서 화면이 직접 만든다. shared 에는 `react-flow/ToolButton`(캔버스 전용) 하나뿐이다.

| 폴더 | 곳(대략) | 모양 |
|---|---|---|
| m-mcm csa/commPermBench | 20 | 칩·연필·눈·× 아이콘(`pb-*`) |
| m-mdm ruleSetEdit(canvas·panels·본체) | 21 | 캔버스 도구·노드 안 단추·접는 머리(`rsf-*`) |
| m-analog log-viewer·db-viewer | 15 | 탭 닫기·트리 줄·아이콘(`anl-*`) |
| m-mdm 목록 셀 링크 | 4 | `mdm-rule-link`·`mdm-data-edit-link`·`mdm-code-edit-link` |
| 위젯 본체(calculator·media·unit-converter) | 7 | 위젯 안 작은 단추 |
| 기타 | 16 | helpDoc 목록, dashboard-overview(`rounded px-4 py-2 text-white` — Tailwind 식 클래스) 등 |

m-analog 는 탭(`doc-tabs.tsx`·`workspace-tab-bar.tsx`, `role="tab"`), 트리(`tree-tab.tsx`·`db-menu-tree.tsx`), `<select>`(`tree-tab.tsx:415`), 칸 나누기, 967줄 CSS 를 직접 만든다. shared `closable-tabs`·`tree`·`Select`·`ContentBody resizable` 로 덮을 수 있는지는 미확인이다.

## 4. R4·R5 옛 관리 화면

`window.confirm` 12곳:

| 파일 | 곳 |
|---|---|
| m-mcm csa/commUserMng/page.tsx | 5 |
| m-mcm csa/commMenuMng/page.tsx | 2 |
| m-mcm csa/commRoleGrpMng/page.tsx | 1 |
| m-mcm csa/commUserRoleCopy/page.tsx | 1 |
| m-mdm dme/ruleSetEdit/RuleSetTabs.tsx | 1 |
| m-mdm dme/ruleSetEdit/state/useRuleSetEdit.ts | 1 |
| m-mdm dme/ruleEdit/state/useRuleEdit.ts | 1 |

규칙 화면 세 곳은 결과를 바로 `boolean` 으로 돌려주는 동기 검사다. shared `useMessage` 확인 창은 콜백 방식이고, 기다릴 수 있는 확인 함수는 없다(`WidgetWorkspace` 안에만 `Promise<boolean>` confirm 이 있다). 그래서 새 훅(R4)이 먼저다.

손으로 그린 「상세 정보」 상자: `commMenuMng/page.tsx:1360`, `commRoleGrpMng/page.tsx:879` 가 `#d4dae0` 테두리·`#fff` 배경·`#f4f6f8` 머리를 인라인으로 그린다(파일당 색 값 30·14곳).

큰 파일: commMenuMng 2,048줄, commRoleMng 1,976줄, commUserMng 1,522줄, commRoleGrpMng 1,044줄. 그 밖에 FlowCanvas 2,679줄, flow-edit.ts 1,778줄, useCanvasEditing.ts 1,456줄, code-runner.ts 1,206줄.

## 5. R8 page-layout.css 사본

`m-mcm/app/globals.css:11` 이 `./page-layout.css`(973줄)를 들여온다. shared `PageLayout.tsx:5` 도 자기 `page-layout.css` 를 들여온다. 두 파일은 줄 겹침 97%, 다른 줄 303줄이다. 최근 변경(619ffe8f3)이 두 파일을 함께 고친 것으로 보아 손으로 맞추고 있다. 나중에 들어온 쪽이 이기므로 어느 규칙이 실제로 적용되는지 파일만 봐서는 알기 어렵다.

## 6. T 튜닝

- P-R1(첫 조회 상한 없음): `cmq/userQueryMng/page.tsx:118` searchUserQueries · `dma/columnMng/CodePickerModal.tsx:34` searchCodes · `dma/domainMng/page.tsx:112` searchDomains · `dma/domainRegPop/domainRegPop.tsx:133` searchSimilarDomains · `dmc/codeMng/page.tsx:146` searchCodes · `dmd/dataMng/page.tsx:128` searchDataMng. `dmc/codeItemEdit/page.tsx:50` 은 정보 1건(피커 래퍼).
- 화면 묶음: 포털은 화면마다 `import()` 로 따로 불러온다. 문제 없음.
- `m-mls/pages/lsi/_data/m30-mock-data.ts` 10,152줄을 부재료 샘플 화면·모달 10개 파일이 들여온다. 샘플 단계라 보류.
- 다시 그리기(R12): 측정 전이라 미확인. T0 에서 React Profiler 로 잰다.
