# DocHelpModal

화면 「도움말」 처럼 목차가 있는 긴 마크다운 문서를 떠 있는 창(비모달)으로 보여 줄 때 쓴다. 문서가 둘 이상이면 위에 탭 줄이 생긴다. 도움말을 보면서 화면을 같이 조작할 수 있게 배경을 막지 않는다(2026-12-07, 큰 모달에서 바꿈). 이름은 부르는 쪽이 많아 `DocHelpModal` 그대로다.

- import: `import { DocHelpModal, type DocHelpDoc, type DocHelpModalProps } from "@dk-oasis/shared/doc-help-modal";` (CSS import 없음 — 컴포넌트가 자기 `<style>` 을 넣는다)
- 소스: `src/frontend/shared/src/components/doc-help-modal/DocHelpModal.tsx`
- 내부 구현: [FloatingPanel](floating-panel.md)(`edgeResize`, `storageKey="doc-help"`, z-index 250) + [MarkdownDocViewer](markdown-editor.md)(`skipTitle` — 문서의 `#` 제목은 창 제목으로 보인다).
- 창 동작:
  - 막대를 끌어 옮긴다. 왼쪽·오른쪽 가장자리나 오른쪽 아래 손잡이를 끌어 크기를 바꾼다. `−` 로 접으면 아이콘만 남는다.
  - 위치·크기는 모든 도움말 창이 함께 기억한다(localStorage `dmes:floating-panel:doc-help`). 처음에는 화면 오른쪽에 화면 높이로 붙여 연다(폭 = 화면의 42%, 480~900px).
  - 창 폭이 600px 아래면 목차를 숨긴다.
  - 층은 Mantine Modal(200) 위, 드롭다운(300) 아래다. 화면에서 등록 팝업을 열어도 도움말이 그 위에 보인다. 알림(10000)·도식 확대(9000)는 도움말 위다.
  - 팝업이 열려 있어도 도움말 본문은 휠로 스크롤된다. 창 안의 Esc 는 도움말만 닫고 아래 팝업은 닫지 않는다(공용 Modal 이 `.cm-float-win` 안의 Esc 를 건너뛴다).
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
| `onClose` | `() => void` | — | 닫기(✕, 창 안의 Esc). 바깥을 눌러도 닫히지 않는다 |
| `docs` | `readonly DocHelpDoc[]` | — | 문서 목록. 1개면 탭 줄이 없고, 비면 아무것도 그리지 않는다 |
| `className` | `string` | `"cm-doc-help-modal"` | 창 최상위 클래스. 한 화면에 이 창이 둘이면 다르게 준다 |
| `testIdPrefix` | `string` | `"doc-help"` | `{접두}-window`(창)·`{접두}-tabs`·`{접두}-tab-{key}`·`{접두}-body` |

`DocHelpDoc` — `key`·`tab`(탭 글자)·`title`(창 제목)·`ariaLabel`·`markdown`·`testId`(문서 영역, 목차는 `<testId>-toc`).

## DocHelpWindow — 창 틀만 쓰기

문서 보기를 앱이 따로 그릴 때(문서 주소로 서버에서 받아 여는 창, 링크 이동 기록 등) 창 틀만 쓴다. DocHelpModal 도 이 틀을 쓴다.

- import: `import { DocHelpWindow, type DocHelpWindowProps } from "@dk-oasis/shared/doc-help-modal";`
- 소스: `src/frontend/shared/src/components/doc-help-modal/DocHelpWindow.tsx`
- 쓰는 곳: m-mcm `HelpRefModal`(AI 채팅창 근거·「도움말」 화면), `RulesHelpModal`(권한 작업대 「업무 규칙」).
- children 은 세로 flex 칸(높이 = 창 본문)에 들어간다. 문서 보기 칸에 `flex: "1 1 0", minHeight: 0` 을 줘 남은 높이를 채운다. `calc(92dvh - …)` 같은 화면 높이 계산을 쓰지 않는다.
- 상수: `DOC_HELP_Z_INDEX`(250), `DOC_HELP_STORAGE_KEY`(`"doc-help"`).

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `title` | `string` | — | 창 막대 제목 |
| `open` | `boolean` | — | 열림 |
| `onClose` | `() => void` | — | 닫기(✕, 창 안의 Esc) |
| `className` | `string` | — | 창 최상위 클래스 |
| `testId` | `string` | - | 창 `data-testid` |
| `children` | `ReactNode` | — | 창 안 내용 |

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| 화면 모듈 맨 위에서 정적 import | `lazy`(m-mdm 등 tsup 모듈) 또는 `next/dynamic`(m-mcm)으로 지연 import 하고 열었을 때만 그린다 |
| 본문에 물결표 하나(`~`)로 범위를 적음 | GFM 이 취소선으로 그릴 수 있다. `-` 로 적거나 `\~` 로 막는다 |
| 표 칸 안에 `\|` 를 그대로 적음 | 표 칸이 나뉜다. `\\|` 로 막는다 |
