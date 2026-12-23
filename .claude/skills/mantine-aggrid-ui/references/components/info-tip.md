# InfoTip

화면에 늘 보일 필요가 없는 설명 글(규칙·기준값·표시 뜻)을 ⓘ 아이콘에 접어 두고, 마우스를 올리거나 Tab 으로 가면 툴팁으로 보일 때 쓴다.

- import: `import { InfoTip, type InfoTipProps } from "@dk-oasis/shared/form";` (CSS import 없음 — 컴포넌트가 자기 `<style>` 을 넣는다)
- 소스: `src/frontend/shared/src/components/form/InfoTip.tsx`
- 내부 구현: `useHoverTip` + `HoverTipPortal`(FormGroup 라벨 툴팁과 같은 상자, document.body 포털). 패널 스크롤·overflow 에 잘리지 않는다. Mantine `Tooltip` 을 쓰지 않는다(사유는 `useHoverTip.tsx` 머리 주석)
- 시험: `src/frontend/shared/tests/unit/info-tip.unit.test.ts`

## 언제 쓰나

- 쓴다: 섹션 머리 옆 「진하게 = 점수 0.65 이상」 같은 읽는 법, 기준값, 배지 뜻처럼 한 번 읽으면 되는 설명.
- 쓰지 않는다: 사용자가 꼭 봐야 하는 경고·결과 → [NoticeBox](notice-box.md). 입력 칸 라벨 설명 → [FormGroup](form-group.md) `tooltip`. 긴 도움말 문서 → [DocHelpModal](doc-help-modal.md).
- 클릭 동작은 없다. 눌러서 여는 상자가 필요하면 [DetailPopover](detail-popover.md) 다.

## 표준 사용

```tsx
import { InfoTip } from "@dk-oasis/shared/form";

<div style={{ display: "flex", gap: 8, alignItems: "center" }}>
  <strong>KURE 비슷한 용어</strong>
  <InfoTip
    label="KURE 비슷한 용어 설명"
    text={["진하게 = 의미 점수 0.65 이상", "「확인함」 = 등록 전 용어"]}
  />
</div>
```

## props

| prop | 뜻 | 기본 |
|---|---|---|
| `text` | 툴팁 글. 배열이면 줄마다 한 줄 | 필수 |
| `label` | `aria-label`(화면 낭독기 이름) | 「설명」 |
| `size` | 아이콘 크기(px) | 14 |
| `testId` | 아이콘 `data-testid` | 없음 |

## 주의

- 툴팁 글에 단추 이름을 쓸 때는 화면 글자 그대로 `[별칭으로 등록]` 처럼 쓴다.
- 아이콘은 `tabIndex=0` 이라 키보드로도 열린다. 키보드 순서가 중요한 입력 폼 한가운데에는 두지 않는다.
