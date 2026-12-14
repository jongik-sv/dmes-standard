# archive — 쓰지 않게 된 코드 보관

타입 검사(`tsconfig.json` include)·빌드(`tsup`)·시험(`vitest` include `tests/**`) 범위 밖이다. 지우지 않고 옮겨 두어 되돌리거나 비교할 수 있게 한다.

| 옮긴 파일 | 옮긴 날 | 이유 |
|---|---|---|
| `pages/dme/ruleSetEdit/canvas/snap.ts` | 2026-12-14 | shared `react-flow` 의 같은 파일을 쓴다(화면 리팩토링 R2) |
| `pages/dme/ruleSetEdit/canvas/viewport-guard.ts` | 2026-12-14 | 같은 이유 |
| `pages/dme/ruleSetEdit/canvas/ViewportGuard.tsx` | 2026-12-14 | shared `ViewportGuard` 를 `rsf` 접두·룰 세트 문구로 감싼 얇은 파일로 바꿈 |
| `pages/dme/ruleSetEdit/styles-viewport.ts` (원래 `styles/viewport.ts`) | 2026-12-14 | 같은 규칙을 shared 가 `viewportCss("rsf")` 로 넣는다 |
| `tests/dme/ruleSetEdit/snap.test.ts`·`viewport-guard.test.ts` | 2026-12-14 | 같은 시험이 shared `react-flow-snap`·`react-flow-viewport-guard` 단위 시험에 있다 |
| `pages/dme/ruleSetEdit/canvas/shortcuts.ts` | 2026-12-14 | shared `shortcutOf`·`dispatchShortcut`(키 표 방식)에 룰 세트 키 표(`CANVAS_SHORTCUTS` + 디버그·정렬·이동 키)를 넘기는 얇은 파일로 바꿈. 도움말 표는 그대로 |
| `pages/dme/ruleSetEdit/canvas/FindWidget.tsx` | 2026-12-14 | shared `FindWidget` 을 `rsf` 접두·「노드 찾기」 문구로 감싼 얇은 파일로 바꿈 |
| `pages/dme/ruleSetEdit/canvas/ContextMenu.tsx` | 2026-12-14 | shared `ContextMenu` 를 `rsf` 접두로 감싼 얇은 파일로 바꿈. 아이콘 키·견본 색 키는 감싸개가 아이콘 요소·색 토큰으로 바꾼다 |
| `pages/dme/ruleSetEdit/styles-menu.ts` (원래 `styles/menu.ts`, 지금 파일은 일부만 남음) | 2026-12-14 | 메뉴(`rsf-menu*`)·찾기 위젯(`rsf-find-*`) 규칙을 shared 가 `menuCss("rsf")`·`findCss("rsf")` 로 넣는다. 견본 `[data-color]` 규칙은 견본 인라인 색 토큰으로 바뀜 |
