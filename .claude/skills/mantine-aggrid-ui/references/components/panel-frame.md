# PanelFrame

트리·상세 폼처럼 그리드가 아닌 내용을 `GridPanel` 과 같은 머리줄(제목·건수·오른쪽 단추)과 테두리 안에 담을 때 쓴다.

- import: `import { PanelFrame } from "@dk-oasis/shared/layout";` (CSS import 없음 — 부품이 자기 `<style>` 을 넣는다)
- 소스: `src/frontend/shared/src/layout/PanelFrame.tsx`
- 내부 구현: `<section>` + 머리줄 + 본문. 머리줄 모양은 `grid.css` 의 `.grid-panel-header` 와 같고 색·간격은 토큰만 쓴다
- 화면 리팩토링 2026-12 R5 에서 등록했다. 화면이 `#d4dae0`·`#f4f6f8` 인라인 스타일로 그리던 「메뉴 구조」·「상세 정보」 상자를 대신한다.

## 언제 쓰나

- 쓴다: `ContentPanel` 안의 트리 패널, 그리드 옆 상세 폼 상자처럼 제목 줄이 필요한 그리드 아닌 내용.
- 쓰지 않는다: 그리드 → [grid-panel](grid-panel.md). 편집 화면에 카드 여러 장 쌓기 → [card](card.md) 의 `CardFrame`. 제목 없는 패널 → [content-body](content-body.md) 의 `ContentPanel` 만.

## 표준 사용

```tsx
import { Button } from "@dk-oasis/shared/form";
import { ContentPanel, PanelFrame } from "@dk-oasis/shared/layout";

export function MenuTreePanel({ count, onFields, children }: { count: number; onFields: () => void; children: React.ReactNode }) {
  return (
    <ContentPanel width={260}>
      <PanelFrame
        title="메뉴 구조"
        count={count}
        right={<Button size="sm" variant="primary" onClick={onFields}>필드 관리</Button>}
      >
        {children}
      </PanelFrame>
    </ContentPanel>
  );
}
```

## Props

| 이름 | 타입 | 기본 | 설명 |
|---|---|---|---|
| `title` | `ReactNode` | 필수 | 머리줄 왼쪽 제목 |
| `count` | `number` | — | 주면 제목 옆 「N건」 배지 |
| `right` | `ReactNode` | — | 머리줄 오른쪽 자리(단추) |
| `testId` | `string` | — | 뿌리 `data-testid` |
| `fill` | `boolean` | `true` | 놓인 패널 높이를 채운다. `false` 면 내용 높이만큼 |
| `children` | `ReactNode` | — | 본문. 넘치면 본문이 스크롤한다 |

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| `div` 에 `border: 1px solid #d4dae0`·`background: #f4f6f8` 로 머리줄을 직접 그림 | `PanelFrame` |
| 그리드를 `PanelFrame` 에 넣음 | 그리드는 `GridPanel`(설정 메뉴·건수·AI 등록을 함께 받는다) |
| 머리줄 단추에 인라인 색·크기 스타일 | `Button size="sm"`·`variant` 로만 고른다 |
