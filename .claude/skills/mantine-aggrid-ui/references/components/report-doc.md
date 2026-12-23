# ReportDocView · buildReportXlsx · buildReportPptx · saveReportFile

보고서 문서(JSON) 하나를 화면(`ReportDocView`), 엑셀 파일(`buildReportXlsx`), 파워포인트 파일(`buildReportPptx`)로 만들 때 쓴다. 세 결과의 내용·숫자 서식·계열색이 같다.

- import: `import { ReportDocView, saveReportFile, buildReportXlsx, buildReportPptx, type ReportDoc, type ReportPage, type ReportBlock, type ReportDataset, type ReportColumn, type ReportFmt, type ReportChartKind, type ReportDocViewProps } from "@dk-oasis/shared/report-doc";` (자기 스타일은 컴포넌트가 `<style>` 로 넣는다. 표는 `AgDataGrid` 라서 `@dk-oasis/shared/grid.css` 가 필요하다 — 포털과 팝업 페이지가 이미 불러오므로 화면에서 따로 넣지 않는다)
- 소스: `src/frontend/shared/src/components/report-doc/` — `ReportDocView.tsx`·`ReportChart.tsx`(화면), `xlsx.ts`·`pptx.ts`(파일), `layout.ts`(슬라이드 배치), `data.ts`(자료 풀기), `chart-plan.ts`(차트 표시 규칙)
- Part B 허용 목록(§1): `report-doc` SHOULD (Part B §18 로 등록).

## 언제 쓰나

- 쓴다: 조회 결과로 만든 보고서를 화면에 보이고 엑셀·파워포인트로 내려받게 할 때(AI 예약 결과 등).
- 쓰지 않는다:
  - 보이는 목록을 그대로 엑셀로 → `AgDataGrid` 의 「엑셀 출력」 이나 `utils` 의 `exportToExcel`.
  - 화면 모양 그대로 PDF → `utils` 의 `printElementAsPage`.
  - 대시보드·업무 화면의 차트 하나 → `charts`.
- 이 부품은 서버를 부르지 않는다. 자료 조회와 문서 만들기는 화면(또는 서버)이 한다.
- `jszip`·`pptxgenjs` 는 파일을 만들 때만 내려받는다. 화면만 보이면 받지 않는다.

## 표준 사용

```tsx
import { useState } from "react";
import { Button } from "@dk-oasis/shared/form";
import { ReportDocView, saveReportFile, type ReportDoc } from "@dk-oasis/shared/report-doc";

const doc: ReportDoc = {
  title: "라인별 생산 현황",
  asOf: "2026-12-23 21:03",
  datasets: [
    {
      id: "line",
      title: "라인별 생산",
      columns: [
        { key: "LINE", label: "라인", fmt: "text" },
        { key: "QTY", label: "생산량", fmt: "int" },
        { key: "BAD", label: "불량률", fmt: "pct" },
      ],
      rows: [
        { LINE: "1라인", QTY: 1200, BAD: 1.2 },
        { LINE: "2라인", QTY: 980, BAD: 0.8 },
      ],
    },
  ],
  pages: [
    {
      title: "생산 현황",
      lead: "1라인이 전체의 55%를 생산했습니다.",
      blocks: [
        { type: "kpi", items: [{ label: "생산량", text: "2,180", unit: "톤" }] },
        { type: "chart", chart: "bar", title: "라인별 생산량", dataset: "line", x: "LINE", series: ["QTY"] },
        { type: "table", title: "라인별 실적", dataset: "line", columns: ["LINE", "QTY", "BAD"] },
      ],
    },
  ],
};

export function ReportResult() {
  const [busy, setBusy] = useState(false);
  const save = async (kind: "xlsx" | "pptx") => {
    setBusy(true);
    try {
      await saveReportFile(doc, kind);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button disabled={busy} onClick={() => void save("xlsx")}>엑셀</Button>
      <Button disabled={busy} onClick={() => void save("pptx")}>파워포인트</Button>
      <ReportDocView doc={doc} />
    </>
  );
}
```

## 함수와 Props

| 이름 | 타입 | 설명 |
|---|---|---|
| `ReportDocView` | `{ doc: ReportDoc }` | 화면 보기. 높이는 내용만큼이고 스크롤은 바깥 틀이 맡는다. `doc` 은 렌더마다 새로 만들지 않는다(`useMemo`·상태) |
| `buildReportXlsx` | `(doc) => Promise<Blob>` | 첫 시트 「보고서」 + 자료마다 한 시트. 차트는 자료 시트를 가리키는 엑셀 차트다 |
| `buildReportPptx` | `(doc) => Promise<Blob>` | 16:9. 표지 + 쪽마다 한 장 + 맨 뒤 참고 쪽(`notes`). 차트·표는 파워포인트에서 고칠 수 있다 |
| `saveReportFile` | `(doc, "xlsx" \| "pptx") => Promise<void>` | 파일을 만들어 내려받는다. 이름은 `제목_기준시각` 에서 못 쓰는 글자를 뺀 것 |

## ReportDoc

| 필드 | 설명 |
|---|---|
| `title` · `subtitle?` · `asOf` · `author?` | 표지·머리 글. `asOf` 는 보일 글 그대로다 |
| `datasets[]` | `{ id; title; columns: { key; label; fmt }[]; rows; truncated? }`. `truncated` 면 「앞의 N행만 조회한 자료입니다」 를 붙인다 |
| `pages[]` | `{ title; lead?; blocks }`. `lead` 는 그 쪽의 결론. 파워포인트에서는 첫 문장이 슬라이드 제목이 되고 `title` 은 그 위의 작은 분류 이름이 된다. 첫 문장은 40자 안팎으로 쓴다 |
| `notes?` | 자료 기준 같은 참고 글. 화면에서는 맨 아래, 파워포인트에서는 맨 뒤 쪽 |

| `fmt` | 표시 |
|---|---|
| `int` · `dec1` · `dec2` | 천 단위 쉼표, 소수 0·1·2자리 |
| `pct` | `12.3` → `12.3%`. 100을 곱하지 않는다 |
| `text` · `date` | 글 그대로. 시각이 0시인 날짜는 날짜만 보인다 |

| 블록 | 규칙 |
|---|---|
| `text` | `items` 가 글머리표 문장이 된다. `1순위: …`·`1. …` 로 시작하는 문장은 파워포인트에서 번호가 붙은 「먼저 할 일」 이 된다. 같은 블록의 다른 문장은 글머리표로 남는다 |
| `kpi` | `{ label; text; unit?; note? }`. `text` 는 서식을 마친 글. 파워포인트는 첫 쪽의 첫 지표를 강조색 카드로 크게 그리므로 가장 중요한 것을 처음에 둔다 |
| `chart` | `bar`·`hbar`·`stacked`·`line`·`pie`·`doughnut`. 계열은 6개까지. `maxRows` 기본은 막대 15, 선 120, 원 6 |
| `table` | `columns` 순서대로. `maxRows` 기본 20, 최대 100 |

스스로 정하는 것:

- 항목 이름이 막대 폭에 안 들어가면 막대를 눕힌다. 날짜 차례는 눕히지 않고 이름을 건너뛰며 적는다.
- 원으로 모든 행을 담지 못하거나 음수가 있으면 가로 막대로 그린다. 비율이 틀리기 때문이다. 전체의 3%보다 작은 조각이 있어도 가로 막대로 그린다. 조각이 보이지 않기 때문이다.
- 계열이 하나인 막대는 말하려는 막대 하나만 진하게 칠한다. 값 순서로 정렬한 자료면 첫째, 아니면 가장 큰 값이다. 날짜 차례이거나 값이 비기면 모두 같은 색이다.
- 이름이 진행률·비중처럼 전체 가운데 얼마인지를 뜻하는 `kpi` 비율에는 파워포인트에서 진행 막대를 붙인다.
- 다 못 보인 행은 「외 N행은 엑셀 자료를 참고하세요」 로 알린다. 엑셀의 자료 시트에는 받은 행이 모두 있다.
- 슬라이드 한 장에 다 못 담으면 「(계속)」 장을 만든다.
- 모르는 자료 id·열 key 는 빼고, 남는 것이 없으면 「자료 없음」, 행이 0건이면 「자료가 없습니다」 를 보인다.

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| 비율을 `0.123` 으로 넣고 `pct` 를 씀 | `0.1%` 가 된다. 조회에서 100을 곱해 `12.3` 으로 넣는다 |
| 코드·사번처럼 앞의 0이 뜻이 있는 값에 `int` 를 씀 | 0이 사라진다. `text` 로 둔다 |
| 화면이 숫자에 쉼표를 붙여 `text` 로 넘김 | 엑셀에서 합계를 낼 수 없다. 수를 그대로 넘기고 `fmt` 로 서식을 정한다 |
| 합계 행을 `rows` 에 넣고 차트를 그림 | 합계 막대가 함께 그려진다. 합계는 `kpi` 나 다른 자료로 둔다 |
| 한 쪽에 블록을 다섯 개 넘게 넣음 | 「(계속)」 장이 늘어난다. 쪽을 나눈다 |
