# archive — 쓰지 않게 된 코드 보관

타입 검사(`tsconfig.json` include)·빌드(`tsup`)·시험(`vitest` include `tests/**`) 범위 밖이다. 지우지 않고 옮겨 두어 되돌리거나 비교할 수 있게 한다.

| 옮긴 파일 | 옮긴 날 | 이유 |
|---|---|---|
| `pages/dme/ruleSetEdit/canvas/snap.ts` | 2026-12-14 | shared `react-flow` 의 같은 파일을 쓴다(화면 리팩토링 R2) |
| `pages/dme/ruleSetEdit/canvas/viewport-guard.ts` | 2026-12-14 | 같은 이유 |
| `pages/dme/ruleSetEdit/canvas/ViewportGuard.tsx` | 2026-12-14 | shared `ViewportGuard` 를 `rsf` 접두·룰 세트 문구로 감싼 얇은 파일로 바꿈 |
| `pages/dme/ruleSetEdit/styles-viewport.ts` (원래 `styles/viewport.ts`) | 2026-12-14 | 같은 규칙을 shared 가 `viewportCss("rsf")` 로 넣는다 |
| `tests/dme/ruleSetEdit/snap.test.ts`·`viewport-guard.test.ts` | 2026-12-14 | 같은 시험이 shared `react-flow-snap`·`react-flow-viewport-guard` 단위 시험에 있다 |
