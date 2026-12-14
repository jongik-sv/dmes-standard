# IconButton

글자 없이 아이콘만 있는 작은 도구 단추(닫기 ×·연필·눈·새로 고침·접기)를 그릴 때 쓴다. 이름(`label`)이 화면 읽기 이름·툴팁·AI 도우미 단추 이름이 된다.

- import: `import { IconButton } from "@dk-oasis/shared/form";` (CSS 는 `form.css` 에 있다)
- 소스: `src/frontend/shared/src/components/form/IconButton.tsx`
- 내부 구현: Mantine `ActionIcon` `variant="subtle"`. 색·hover·켜짐 모양은 `form.css` 의 `.form-icon-button` 이 토큰으로 정한다
- 화면 리팩토링 2026-12 R3 에서 등록했다. 화면이 원시 `<button>` 과 화면 CSS(`anl-db-icon-btn`·`pb-hicon` 등)로 만들던 것을 대신한다.

## 언제 쓰나

- 쓴다: 트리 줄·칩·패널 머리·탭 머리 안의 아이콘 단추, 켜고 끄는 아이콘(`pressed`).
- 쓰지 않는다: 글자가 있는 단추 → [button](button.md). 글자 링크 모양 → [link-button](link-button.md). 룩업 칸 옆 「상세 검색」 → [lookup](lookup.md) 의 `LookupIconButton`. React Flow 캔버스 도구 막대 → [react-flow](react-flow.md) 의 `ToolButton`.

## 표준 사용

```tsx
import { IconButton } from "@dk-oasis/shared/form";
import { IconPencil, IconX } from "@tabler/icons-react";

export function ChipActions({ onEdit, onRemove }: { onEdit: () => void; onRemove: () => void }) {
  return (
    <>
      <IconButton icon={<IconPencil size={14} />} label="이름 바꾸기" size="sm" onClick={onEdit} />
      <IconButton icon={<IconX size={14} />} label="빼기" size="sm" tone="danger" onClick={onRemove} />
    </>
  );
}
```

## Props

| 이름 | 타입 | 기본 | 설명 |
|---|---|---|---|
| `icon` | `ReactNode` | 필수 | 단추 안 아이콘 |
| `label` | `string` | 필수 | 화면 읽기 이름(`aria-label`)·기본 툴팁·AI 단추 이름 |
| `title` | `string` | `label` | 툴팁만 다르게(단축키 안내 등) |
| `tone` | `"default" \| "danger"` | `"default"` | `danger` 면 hover 때 위험 색 |
| `size` | `"default" \| "sm"` | `"default"` | 24px / 20px |
| `pressed` | `boolean` | — | 켜고 끄는 단추의 현재 값. `aria-pressed` 와 켜진 모양 |
| `aiPress` | `AiPress` | 이름으로 정함 | AI 도우미가 누르는 방식. `"never"` 면 목록에서 뺀다 |
| `disabled`·`onClick`·`className`·`data-*` | | | 단추에 그대로 |

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| 원시 `<button className="…-icon-btn">` + 화면 CSS | `IconButton` 을 쓰고 화면 CSS 를 지운다 |
| `label` 없이 `title` 만 줌 | `label` 은 필수다. AI 도우미와 화면 읽기가 이 이름을 쓴다 |
| `size`·색을 인라인 스타일로 바꿈 | `size`·`tone` prop 으로만 고른다 |
