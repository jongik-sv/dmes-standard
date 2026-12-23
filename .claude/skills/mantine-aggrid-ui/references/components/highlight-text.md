# HighlightText

글 안의 한 곳을 옅은 경고 바탕으로 강조한다(`HighlightText`). 서버가 준 자리 `[시작, 끝)` 를 먼저 쓰고, 자리가 없거나 글과 맞지 않으면 찾는 말이 처음 나온 자리(대소문자 무시)를 강조한다. 둘 다 없으면 글을 그대로 보인다.

- import: `import { HighlightText, highlightSlices, HIGHLIGHT_MARK_STYLE, type HighlightTextProps, type HighlightSlices } from "@dk-oasis/shared/card";` (CSS import 없음 — 인라인 스타일, 색은 의미 토큰 `--color-warning-soft`)
- 소스: `src/frontend/shared/src/components/card/HighlightText.tsx`
- 내부 구현: 원시 `<mark>`(Mantine `Highlight` 미사용 — 서버 자리를 그대로 받기 위해).
- Part B 허용 목록(§1): `card` 서브패스에 더함(Part B §18 로 등록, 처음 쓴 곳은 m-mdm 기존 컬럼 관리 「용어 대상」 근거 표, 2026-12-22).

## 언제 쓰나

- 쓴다: 표·상세 칸의 설명 글에서 낱말 하나가 어디 있는지 보여 줄 때(예: 「코일내경**링**중량」). 분해 결과처럼 서버가 글자 자리를 알면 `range`, 모르면 `query` 만 준다.
- 쓰지 않는다:
  - 한 글에서 여러 곳·여러 낱말을 강조 → 화면이 조각 목록을 만들어 그린다(예: m-mdm `LegacyMarks.tsx` `MarkedText`).
  - 입력 중 검색어 강조가 필요한 목록 선택지 → [combo-box](combo-box.md) 등 입력 부품이 맡는다.
  - 상태·종류 표지 → [badge](badge.md).
- 자리는 UTF-16 글자 위치다. 화면이 글을 `trim()` 했으면 앞 빈칸 수만큼 자리를 당겨 넘긴다.
- 같은 모양을 다른 조각(예: 컬럼명 `_` 조각)에 맞추려면 `HIGHLIGHT_MARK_STYLE` 을 `<mark style>` 에 쓴다.

## 표준 사용

```tsx
import { HighlightText } from "@dk-oasis/shared/card";

export function DescCell({ desc, word, at }: { desc: string; word: string; at: [number, number] | null }) {
  return <HighlightText text={desc} range={at} query={word} empty="—" />;
}
```

## Props

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `text` | `string \| null \| undefined` | — | 보일 글. 비면 `empty` |
| `range` | `readonly number[] \| null` | — | 강조 자리 `[시작, 끝)`. 범위 밖·시작 ≥ 끝이면 무시 |
| `query` | `string \| null` | — | `range` 를 못 쓸 때 찾는 말(대소문자 무시, 처음 나온 자리) |
| `empty` | `ReactNode` | `""` | 글이 비었을 때 보일 것 |
| `testId` | `string` | — | 주면 뿌리 `<span data-testid>` 로 감싼다. 없으면 감싸지 않는다 |

- `highlightSlices(text, range?, query?)` → `{ before, hit, after } | null` — 같은 계산의 순수 함수(시험·다른 표시용).

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| `trim()` 한 글에 다듬기 전 글 기준 자리를 그대로 넘김 | 앞 빈칸 수만큼 자리를 당긴다 |
| 자리가 틀려도 `query` 를 안 줌 | 서버 자리가 낡을 수 있으니 `query` 도 같이 준다 |
| 색 값을 직접 써서 같은 모양을 만듦 | `HIGHLIGHT_MARK_STYLE` 을 쓴다 |
