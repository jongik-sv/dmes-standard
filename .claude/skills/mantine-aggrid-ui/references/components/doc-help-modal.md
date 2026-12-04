# DocHelpModal

화면 「도움말」 처럼 목차가 있는 긴 마크다운 문서를 큰 모달로 보여 줄 때 쓴다. 문서가 둘 이상이면 위에 탭 줄이 생긴다.

- import: `import { DocHelpModal, type DocHelpDoc, type DocHelpModalProps } from "@dk-oasis/shared/doc-help-modal";` (CSS import 없음 — 컴포넌트가 자기 `<style>` 을 넣는다)
- 소스: `src/frontend/shared/src/components/doc-help-modal/DocHelpModal.tsx`
- 내부 구현: [Modal](modal.md)(`size="xl"`, 폭 92vw·최대 1600px, 높이 92dvh) + [MarkdownDocViewer](markdown-editor.md)(`skipTitle` — 문서의 `#` 제목은 모달 제목으로 보인다).
- Part B 허용 목록(§1): `doc-help-modal` SHOULD.

## 언제 쓰나

- 쓴다: 화면 사용 방법·용어·규칙을 설명하는 도움말. 예: 룰 화면(`m-mdm` `ruleEdit`), 예약 작업 관리·위젯 관리(`m-mcm`).
- 쓰지 않는다: 위젯 도움말 → 위젯 메타 `help`([widget](widget.md)). 한두 문장 안내 → [NoticeBox](notice-box.md). 처음 둘러보기 말풍선 → [tour](tour.md). 패널 안에 문서만 보이기 → `MarkdownDocViewer`.
- 문서 보기 번들이 약 1MB 다. **누른 뒤에만 읽도록 지연 import 한다.**
- 원문(.md)은 저장소 문서(`docs/guide/FrontEnd/`)가 정본이고, 화면은 생성 스크립트가 만든 TS 사본을 쓴다. 사본이 원문과 같은지 시험으로 지킨다(`gen-rule-edit-guide.mjs`·`rule-edit-guide.test.ts`, `gen-job-sched-guide.mjs`).
- 도움말 단추는 업무 권한과 무관하다. 권한 단추(`PageLayout buttons`)에 넣지 않고 머리 오른쪽·정보 줄에 `aria-haspopup="dialog"` 로 둔다.

## 표준 사용

```tsx
import { Suspense, lazy, useState } from "react";
import { Button } from "@dk-oasis/shared/form";

const DocHelpModal = lazy(() => import("@dk-oasis/shared/doc-help-modal").then((m) => ({ default: m.DocHelpModal })));

const DOCS = [
  { key: "use", tab: "사용 방법", title: "예시 화면 사용 방법", ariaLabel: "예시 화면 사용 방법", markdown: "# 예시\n\n## 화면 구성\n\n본문", testId: "sample-help-doc" },
];

export function SampleHelp() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        도움말
      </Button>
      {open ? (
        <Suspense fallback={null}>
          <DocHelpModal open onClose={() => setOpen(false)} docs={DOCS} testIdPrefix="sample-help" />
        </Suspense>
      ) : null}
    </>
  );
}
```

## Props

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `open` | `boolean` | — | 열림 |
| `onClose` | `() => void` | — | 닫기(✕·Esc·바깥 누름) |
| `docs` | `readonly DocHelpDoc[]` | — | 문서 목록. 1개면 탭 줄이 없고, 비면 아무것도 그리지 않는다 |
| `className` | `string` | `"cm-doc-help-modal"` | 모달 최상위 클래스. 한 화면에 이 모달이 둘이면 다르게 준다 |
| `testIdPrefix` | `string` | `"doc-help"` | `{접두}-tabs`·`{접두}-tab-{key}`·`{접두}-body` |

`DocHelpDoc` — `key`·`tab`(탭 글자)·`title`(모달 제목)·`ariaLabel`·`markdown`·`testId`(문서 영역, 목차는 `<testId>-toc`).

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| 화면 모듈 맨 위에서 정적 import | `lazy`(m-mdm 등 tsup 모듈) 또는 `next/dynamic`(m-mcm)으로 지연 import 하고 열었을 때만 그린다 |
| 본문에 물결표 하나(`~`)로 범위를 적음 | GFM 이 취소선으로 그릴 수 있다. `-` 로 적거나 `\~` 로 막는다 |
| 표 칸 안에 `\|` 를 그대로 적음 | 표 칸이 나뉜다. `\\|` 로 막는다 |
