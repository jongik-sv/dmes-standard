"use client";

/** AI 가 구성한 보고서 한 건 — 화면에 문서를 보이고, 같은 문서를 엑셀·PPT 파일로 저장한다. 파일은 브라우저가 만든다. */
import { memo, useState } from "react";

import { Button, NoticeBox } from "@dk-oasis/shared/form";
import { PanelFrame } from "@dk-oasis/shared/layout";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { ReportDocView, saveReportFile, type ReportDoc } from "@dk-oasis/shared/report-doc";

import { errorText } from "./model";
import { StatusTag } from "./StatusBadge";
import type { ResultDetail } from "./types";

type FileKind = "xlsx" | "pptx";

export interface ResultDocProps {
  detail: ResultDetail;
  doc: ReportDoc;
  /** 이 결과를 만든 구성으로 반복 예약을 등록한다. 등록할 수 없으면(권한 없음·이미 반복 예약) 없다. */
  onRepeat?: () => void;
}

function ResultDocImpl({ detail, doc, onRepeat }: ResultDocProps) {
  const { showMessage } = useMessage();
  const [saving, setSaving] = useState<FileKind | null>(null);

  const save = async (kind: FileKind) => {
    setSaving(kind);
    try {
      await saveReportFile(doc, kind);
    } catch (e) {
      showMessage({ title: "오류", message: errorText(e), alertType: "error" });
    } finally {
      setSaving(null);
    }
  };

  const right = (
    <div style={{ display: "flex", alignItems: "center", gap: "var(--spacing-sm)" }}>
      <StatusTag status={detail.status} />
      {onRepeat ? (
        <Button size="sm" aiPress="direct" onClick={onRepeat}>
          반복 예약으로 등록
        </Button>
      ) : null}
      <Button size="sm" aiPress="direct" disabled={saving !== null} onClick={() => void save("xlsx")}>
        엑셀 저장
      </Button>
      <Button size="sm" aiPress="direct" disabled={saving !== null} onClick={() => void save("pptx")}>
        PPT 저장
      </Button>
    </div>
  );
  return (
    <PanelFrame title={detail.title} right={right} testId="ai-result-doc">
      {detail.msg ? <NoticeBox tone="warning">{detail.msg}</NoticeBox> : null}
      <ReportDocView doc={doc} />
    </PanelFrame>
  );
}

export const ResultDoc = memo(ResultDocImpl);
