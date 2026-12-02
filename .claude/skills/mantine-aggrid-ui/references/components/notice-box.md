# NoticeBox

폼·창 안에서 결과·경고·주의 한두 줄을 색 상자로 보일 때 쓴다(저장 전 확인, 막힘 이유, 영향 수 안내).

- import: `import { NoticeBox, type NoticeBoxProps, type NoticeBoxTone } from "@dk-oasis/shared/form";` (CSS import 없음 — 컴포넌트가 자기 `<style>` 을 넣는다)
- 소스: `src/frontend/shared/src/components/form/NoticeBox.tsx`
- 내부 구현: 일반 `div`. 색은 의미 토큰 쌍(배경 `--color-*-soft` + 글자 `--color-*`)으로만 칠한다. Mantine `Alert` 를 쓰지 않는다
- `form` 서브패스에 들어 있다(Badge 와 같은 이유로 따로 서브패스를 두지 않는다).

## 언제 쓰나

- 쓴다: 창 안 「받은 사람이 있어 권한이 줄어듭니다」 같은 한두 줄 경고, 저장 전 확인 결과, 막힘 이유, 「저장해도 됩니다」 같은 정상 안내.
- 쓰지 않는다: 짧은 분류·상태 표지 → [Badge](badge.md). 저장 결과 토스트·확인 대화상자 → [message](message.md)(`useMessage`). 그리드 머리의 잘림 안내 → [GridLimitNotice](grid-limit-notice.md).
- 입력 칸 아래 오류는 [FormGroup](form-group.md) 의 `error` 다.

## 표준 사용

```tsx
import { NoticeBox } from "@dk-oasis/shared/form";

<NoticeBox tone="danger" alert>
  받은 사람이 있어 권한이 줄어듭니다. 먼저 합치기를 권장합니다.
</NoticeBox>
<NoticeBox tone="success">받은 사람이 없어 아무도 권한이 줄지 않습니다.</NoticeBox>
```

## 변형

### 의미 색(tone)

| 의미 | tone |
|---|---|
| 기본·참고 | `neutral`(기본) |
| 진행·정보 | `primary` |
| 정상·문제 없음 | `success` |
| 주의·확인 필요 | `warning` |
| 막힘·위험·오류 | `danger` |

### 바로 알리기(alert)

`alert` 를 켜면 `role="alert"` 가 붙어 막힘·실패 글을 스크린리더가 바로 읽는다. 화면에 이미 떠 있는 안내(정상·참고)에는 켜지 않는다.

## Props

| Prop | 타입 | 기본값 | 설명 |
|---|---|---|---|
| children | `ReactNode` | 필수 | 상자 안 내용 |
| tone | `NoticeBoxTone` (`"neutral" \| "primary" \| "success" \| "warning" \| "danger"`) | `"neutral"` | 의미 색 |
| alert | `boolean` | `false` | `role="alert"` |
| title | `string` | - | 마우스오버 설명 |
| className | `string` | - | 뿌리에 더할 클래스(`cm-notice-box cm-notice-box--{tone}` 은 늘 붙는다) |
| testId | `string` | - | 뿌리 `data-testid` |

## 표준값: 모든 화면 동일

- 색은 `tone` 으로만 정한다. 16진수·`style` 로 색을 덮지 않는다.
- 한 변 컬러 바 대신 상자 색으로 상태를 보인다(Local-Rules §8).

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| 화면에 `.box-warn` 같은 색 상자 CSS 를 따로 만든다 | `NoticeBox tone` 을 쓴다 |
| 정상 안내에도 `alert` 를 켠다 | 막힘·실패에만 켠다 |
| 긴 설명·표를 상자에 넣는다 | 한두 줄만 둔다. 긴 내용은 본문에 쓴다 |

## 실제 사용 예

- `src/frontend/m-mcm/page-components/csa/commRoleMng/RoleMergeModal.tsx` · `RoleOffModal.tsx` · `clean-parts.tsx`: 합치기·사용 안 함 창의 경고·미리보기 결과.
