/** 결과 한 건을 파일 하나(HTML)로 만든다. 모든 글은 이스케이프하고, 바깥 주소를 부르지 않는다. */
import { formatCell } from "../../../widget-types/_query/format";
import { dashDate, headlineFacts, shortDateTime } from "./model";
import type { ResultDetail } from "./types";

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);
const list = (items: readonly string[]) => `<ul>${items.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>`;

const STYLE = `body{max-width:1100px;margin:24px auto;padding:0 16px;font:14px/1.6 "Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#222}
h1{font-size:20px;margin:0}h2{font-size:15px;margin:24px 0 6px}.m{margin:4px 0;color:#666;font-size:12px}.w{padding:8px 12px;background:#fff6e0;border-radius:6px}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:16px 0}dl div{border:1px solid #ddd;border-radius:6px;padding:8px 12px}
dt{color:#666;font-size:12px}dd{margin:0;font-size:20px;font-weight:700}ul{margin:0;padding-left:1.2em}
table{border-collapse:collapse;font-size:12px}th,td{border:1px solid #ccc;padding:3px 8px;text-align:left;white-space:nowrap}th{background:#f3f5f8}.n{text-align:right}.t{overflow-x:auto}
@media print{.t{overflow:visible}th,td{white-space:normal}}`;

/** 코드 열은 화면과 같은 이름으로 바꾼다(codeLabels: 그룹 → 코드 → 이름). */
export function resultHtml(detail: ResultDetail, codeLabels: Readonly<Record<string, Record<string, string>>> = {}): string {
  const columns = detail.columns.length > 0 ? detail.columns : Object.keys(detail.rows[0] ?? {}).map((field) => ({ field, header: field }) as ResultDetail["columns"][number]);
  const right = columns.map((c) => (c.align ? c.align === "right" : c.format === "number"));
  const cell = (row: Record<string, unknown>, c: (typeof columns)[number]) => {
    const text = formatCell(row[c.field], c.format, c.mask);
    return (c.format === "code" && c.codeGroup && codeLabels[c.codeGroup]?.[text]) || text;
  };
  const tr = (tag: "th" | "td", texts: string[]) => `<tr>${texts.map((t, i) => `<${tag}${right[i] ? ' class="n"' : ""}>${esc(t)}</${tag}>`).join("")}</tr>`;
  const tiles = headlineFacts(detail);
  const ai = `<p class="m">AI가 작성한 문장${detail.modelNm ? ` · 모델: ${esc(detail.modelNm)}` : ""}</p>`;
  const cut = detail.rowCnt > detail.rows.length ? ` 중 ${detail.rows.length}건` : "";
  const body = [
    `<h1>${esc(detail.title)}</h1>`,
    `<p class="m">대상일 ${esc(dashDate(detail.baseDd))} · 완료 ${esc(shortDateTime(detail.endedAt))} · 담당자 ${esc(detail.ownerNm)}</p>`,
    detail.msg && `<p class="w">${esc(detail.msg)}</p>`,
    tiles.length > 0 && `<dl>${tiles.map((f) => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.text)}</dd></div>`).join("")}</dl>`,
    detail.aiWritten && detail.summary.length > 0 && `<h2>요약</h2>${ai}${list(detail.summary)}`,
    detail.aiWritten && detail.checks.length > 0 && `<h2>확인할 점</h2>${ai}${list(detail.checks)}`,
    detail.facts.length > 0 && `<h2>계산 값</h2>${list(detail.facts.map((f) => `${f.label}: ${f.text}`))}`,
    detail.rows.length > 0 &&
      `<h2>조회 자료 (${detail.rowCnt}건${cut})</h2><div class="t"><table><thead>${tr("th", columns.map((c) => c.header || c.field))}</thead><tbody>${detail.rows.map((r) => tr("td", columns.map((c) => cell(r, c)))).join("\n")}</tbody></table></div>`,
  ];
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${esc(detail.title)}</title><style>${STYLE}</style></head>
<body>${body.filter(Boolean).join("\n")}</body></html>
`;
}

/** 파일 이름에 쓸 수 없는 글자는 _ 로 바꾼다. */
export const resultFileName = (detail: Pick<ResultDetail, "jobNm" | "baseDd">) => `${detail.jobNm.replace(/[\\/:*?"<>|\s]+/g, "_")}_${detail.baseDd}.html`;
