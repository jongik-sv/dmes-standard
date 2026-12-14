# LinkButton

글자 링크 모양의 단추를 그릴 때 쓴다. 그리드 셀의 「ID 를 누르면 상세·편집 화면을 연다」, 안내 글 속 「다시 시도」 같은 곳이다. 주소로 가는 링크가 아니라 처리 함수를 부르는 단추다.

- import: `import { LinkButton } from "@dk-oasis/shared/form";` (CSS 는 `form.css` 에 있다)
- 소스: `src/frontend/shared/src/components/form/LinkButton.tsx`
- 내부 구현: Mantine `UnstyledButton`. 색·밑줄은 `form.css` 의 `.form-link-button`(`--color-primary`)
- 화면 리팩토링 2026-12 R3 에서 등록했다. 화면이 원시 `<button>` 에 인라인 스타일로 밑줄을 그리던 것(`mdm-rule-link`·`anl-link-button` 등)을 대신한다.

## 언제 쓰나

- 쓴다: 그리드 `GridColumn.render` 안의 「눌러서 연다」 글자, 안내 문구 속 동작 글자.
- 쓰지 않는다: 다른 주소로 가는 진짜 링크(`<a href>`), 도구 단추 → [icon-button](icon-button.md), 일반 단추 → [button](button.md).

## 표준 사용

```tsx
import { LinkButton } from "@dk-oasis/shared/form";
import type { GridColumn } from "@dk-oasis/shared/grid";

type Row = { RULE_ID: string };

export const ruleIdColumn = (open: (id: string) => void): GridColumn<Row> => ({
  field: "RULE_ID",
  render: (value) => (
    <LinkButton data-testid={`rule-link-${String(value)}`} onClick={() => open(String(value))}>
      {String(value)}
    </LinkButton>
  ),
});
```

## Props

| 이름 | 타입 | 기본 | 설명 |
|---|---|---|---|
| `children` | `ReactNode` | — | 보이는 글자 |
| `aiPress` | `AiPress` | 없음 | 주면 AI 도우미 단추 목록에 오른다. 생략하면 오르지 않는다(그리드 행마다 단추가 늘지 않게) |
| `disabled`·`onClick`·`className`·`title`·`data-*` | | | 단추에 그대로 |

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| 원시 `<button style={{ border: "none", textDecoration: "underline" … }}>` | `LinkButton` |
| 페이지 이동인데 `LinkButton` | 주소가 있으면 `<a href>` |
| 그리드 셀 링크에 `aiPress` 를 줌 | 행 수만큼 AI 단추가 생긴다. 행 열기는 그리드의 행 동작으로 둔다 |
