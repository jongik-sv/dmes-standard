# GuideSpotlight

화면 전체를 어둡게 하고 지정한 요소 여러 개만 밝게 뚫어 테두리를 그린다. 말풍선은 없다. 도움말 따라 하기처럼 「지금 이 칸과 이 단추를 쓰세요」를 보여 줄 때 쓴다. 비모달이라 어두운 곳을 포함해 화면을 그대로 조작할 수 있다. 업무 도메인과 무관한 범용 부품이다.

- import: `import { GuideSpotlight } from "@dk-oasis/shared/guide-spotlight";` (CSS import 없음 — SVG 마스크 한 장을 그린다. 테두리 색은 `--color-primary`)
- 소스: `src/frontend/shared/src/components/guide-spotlight/` (`GuideSpotlight.tsx`, 순수 함수 `spotlight-model.ts`, `index.ts`)
- 내부 구현: `createPortal`(body) + SVG `mask`. 대상은 함수로 받아 0.3초마다·스크롤·창 크기 변경 때 다시 찾는다
- 진입점: `@dk-oasis/shared/guide-spotlight` (2026-12-18 도움말 따라 하기에서 등록)

## 언제 쓰나

- 쓴다: 한 단계에서 여러 요소(입력 칸 + 단추)를 함께 강조할 때, 옆 칸(AI 도우미 등)은 밝게 두고 업무 화면만 어둡게 할 때.
- 쓰지 않는다: 단계별 말풍선 설명이 필요한 처음 둘러보기 → [Tour](tour.md). 답을 받아야 하는 창 → [Modal](modal.md).
- 대상 요소를 어떻게 찾을지(라벨·단추 이름 등)는 호출부가 정한다. 이 부품은 받은 요소만 그린다.

## 표준 사용

```tsx
import { useCallback } from "react";
import { GuideSpotlight } from "@dk-oasis/shared/guide-spotlight";

export function StepHighlight({ active, onExit }: { active: boolean; onExit: () => void }) {
  const getTargets = useCallback(
    () => [document.querySelector('[data-testid="search-keyword"]'), document.querySelector('[data-testid="btn-search"]')],
    [],
  );
  const getKeep = useCallback(() => [document.querySelector('[data-testid="portal-side-panel"]')], []);
  return <GuideSpotlight open={active} getTargets={getTargets} getKeep={getKeep} bar={{ text: "「새 용어 등록」 따라 하기 · 1 / 8단계", onExit }} />;
}
```

## Props

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `open` | `boolean` | 필수 | false 면 어둡게 하는 층을 그리지 않는다(진행 막대 `bar` 는 그대로 보인다) |
| `getTargets` | `() => readonly (Element \| null \| undefined)[]` | 필수 | 강조할 요소. 찾은 것이 하나도 없으면 어둡게 하지 않는다 |
| `getKeep` | `() => readonly (Element \| null \| undefined)[]` | — | 어둡게 하지 않을 요소(테두리 없음) |
| `padding` | `number` | `4` | 요소 둘레 여백(px) |
| `zIndex` | `number` | `9050` (`GUIDE_SPOTLIGHT_Z_INDEX`) | 화면 머리·사이드바 위, Tour(9100)·공용 Modal(9999) 아래 |
| `testId` | `string` | `"guide-spotlight"` | 층 뿌리. 테두리 묶음은 `data-spot="ring"`, 진행 막대 `-bar`, 끝내기 단추 `-exit` |
| `bar` | `{ text; exitLabel?; onExit }` (`GuideSpotlightBar`) | — | 화면 아래 가운데 진행 막대와 끝내기 단추(기본 「그만하기」). 주면 `open` 이 false 거나 대상이 없어도 늘 보여 언제든 끝낼 수 있다 |

순수 함수: `spotlightHoles(rects, padding, viewport)` — 요소 자리(`SpotlightRect`)를 여백만큼 넓히고 화면(`SpotlightViewport`) 밖을 자른 구멍 자리. `mergeStacked(holes, tolerance=2)` — 위아래로 붙은 같은 폭의 구멍(표의 이웃 줄)을 테두리 하나로 합친다. `sameHoles(a, b)` — 두 목록이 같은가(같으면 다시 그리지 않는다).

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| 대상 요소의 z-index 를 올려 어두운 층 위로 띄움 | 쌓임 맥락(ag-grid·Mantine·transform 패널) 때문에 실제 화면에서 깨진다. 이 부품은 층에 구멍을 낸다 |
| `box-shadow: 0 0 0 9999px` 로 여러 구멍을 냄 | 그림자끼리 서로의 구멍을 덮는다. 이 부품의 SVG 마스크를 쓴다 |
| `getTargets` 를 렌더마다 새 함수로 넘김 | 동작은 하지만 타이머를 다시 건다. `useCallback` 으로 고정한다 |
