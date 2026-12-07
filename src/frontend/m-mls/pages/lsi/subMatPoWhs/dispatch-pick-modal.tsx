"use client";

/**
 * 배차 선택 팝업(현행 M301002040pop01). 입고를 기다리는 배차 표본에서 하나를 고른다.
 * 현행의 조회 조건(배차번호·계량요청번호·공급업체·배차일자)은 업체 한 칸으로 줄이고, 더블클릭이나 [선택]으로 고른다.
 */
import { useMemo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, Input } from "@dk-oasis/shared/form";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { M30_PO_WHS_DISPATCHES } from "../_data/m30-po-whs-demo";
import { includesText } from "../_shared/m30-common";

const COLUMNS: GridColumn[] = [
  { key: "alcCarNo", header: "배차번호", width: 120, align: "center" },
  { key: "meaReqNo", header: "계량요청번호", width: 120, align: "center" },
  { key: "meaNoList", header: "계량번호", width: 110, align: "center" },
  { key: "smtlPrdNmList", header: "품목", width: 220 },
  { key: "smtlSlpCd", header: "업체코드", width: 80, align: "center" },
  { key: "smtlSlpNm", header: "업체명", width: 200 },
  { key: "alcCarRgsDd", header: "배차일자", width: 100, align: "center" },
];

type Props = { open: boolean; onClose: () => void; onPick: (alcCarNo: string) => void };

export function DispatchPickModal({ open, onClose, onPick }: Props) {
  const [keyword, setKeyword] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const rows = useMemo(
    () => M30_PO_WHS_DISPATCHES.filter((r) => includesText(r.smtlSlpNm, keyword) || includesText(r.smtlSlpCd, keyword)),
    [keyword],
  );

  return (
    <Modal
      open={open}
      title="배차 선택"
      size="xl"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>닫기</Button>
          <Button variant="primary" disabled={!picked} onClick={() => picked && onPick(picked)}>
            선택
          </Button>
        </>
      }
    >
      <Input value={keyword} onChange={setKeyword} placeholder="공급업체 코드·이름으로 좁히기" data-testid="dispatch-pick-keyword" />
      <AgDataGrid
        title="배차 목록"
        gridId="dispatchPick"
        columns={COLUMNS}
        data={rows}
        rowKey="alcCarNo"
        height="auto"
        columnSizing="fixed"
        highlightedRowKey={picked}
        onRowClick={(row) => setPicked(String(row.alcCarNo))}
        onRowDoubleClick={(row) => onPick(String(row.alcCarNo))}
        // 더블클릭은 배차를 다시 불러와 입력 중인 입고 줄을 바꾼다 — AI 는 확인 카드가 뜨는 [선택] 단추로만 고른다.
        aiDoubleClick="never"
      />
    </Modal>
  );
}
