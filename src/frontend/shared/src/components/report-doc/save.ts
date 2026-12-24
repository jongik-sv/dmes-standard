/** 보고서 파일을 만들어 내려받는다. */
import { buildReportPptx } from "./pptx";
import { reportFileName } from "./text";
import type { ReportDoc } from "./types";
import { buildReportXlsx } from "./xlsx";

export async function saveReportFile(doc: ReportDoc, kind: "xlsx" | "pptx"): Promise<void> {
  const blob = await (kind === "xlsx" ? buildReportXlsx(doc) : buildReportPptx(doc));
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = reportFileName(doc.title, doc.asOf, kind);
  document.body.appendChild(link);
  link.click();
  link.remove();
  // 바로 해제하면 내려받기가 취소되는 브라우저가 있다.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
