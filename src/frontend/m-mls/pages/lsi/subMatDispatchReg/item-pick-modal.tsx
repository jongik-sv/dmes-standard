"use client";

/**
 * 부재료 선택 팝업(현행 M301001020pop01). 현행의 탭 4개 중 자재코드·PR번호·무상입고 3개를 검색 구분으로 옮겼다.
 * 대체입고 탭은 대체반입 정보(TB_M30_SMTL_CRYN_INF) 표본이 없어 뺐다. 더블클릭이나 [추가]로 고른 줄을 배차 상세에 넣는다.
 */
import { useMemo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, Input, Radio } from "@dk-oasis/shared/form";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import type { M30Row } from "../_data/m30-mock-data";
import { M30_REG_MATERIALS, M30_REG_PRS } from "../_data/m30-dispatch-reg-demo";
import { includesText, numberColumn } from "../_shared/m30-common";

export type PickTp = "1" | "2" | "3";

const TABS = [
  { value: "1", label: "자재코드검색" },
  { value: "2", label: "PR번호검색" },
  { value: "3", label: "무상입고검색" },
];

const MATERIAL_COLUMNS: GridColumn[] = [
  { key: "smtlCd", header: "부재료코드", width: 100, align: "center" },
  { key: "smtlKndNm", header: "품목", width: 110 },
  { key: "smtlSpc", header: "규격", width: 300 },
  { key: "alcCarUnt", header: "단위", width: 60, align: "center" },
  { key: "smtlMeaYn", header: "계량", width: 60, align: "center" },
  { key: "dirInpYn", header: "직접입고", width: 75, align: "center" },
];

const PR_COLUMNS: GridColumn[] = [
  { key: "smtlPrNo", header: "PR번호", width: 100, align: "center" },
  { key: "smtlCd", header: "부재료코드", width: 100, align: "center" },
  { key: "smtlSpc", header: "규격", width: 280 },
  numberColumn("prQty", "발주량", 85),
  numberColumn("alcTotQty", "기배차량", 85),
  { key: "alcCarUnt", header: "단위", width: 60, align: "center" },
  { key: "smtlFlowChl", header: "유통경로", width: 80, align: "center" },
];

type Props = {
  open: boolean;
  slpCd: string;
  onClose: () => void;
  onPick: (row: M30Row, tp: PickTp) => void;
};

export function ItemPickModal({ open, slpCd, onClose, onPick }: Props) {
  const [tp, setTp] = useState<PickTp>("1");
  const [keyword, setKeyword] = useState("");
  const [picked, setPicked] = useState<string | null>(null);

  const rows = useMemo(() => {
    const src = tp === "2" ? M30_REG_PRS : M30_REG_MATERIALS;
    return src.filter(
      (r) =>
        r.smtlSlpCd === slpCd &&
        (includesText(r.smtlCd, keyword) || includesText(r.smtlSpc, keyword) || includesText(r.smtlPrNo, keyword)),
    );
  }, [tp, slpCd, keyword]);

  const pick = (rowId: string | null) => {
    const row = rows.find((r) => r.rowId === rowId);
    if (row) onPick(row, tp);
  };

  return (
    <Modal
      open={open}
      title="부재료 선택"
      size="xl"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>닫기</Button>
          <Button variant="primary" disabled={!picked} onClick={() => pick(picked)}>
            추가
          </Button>
        </>
      }
    >
      <Radio
        name="item-pick-tp"
        value={tp}
        onChange={(v) => {
          setTp(v as PickTp);
          setPicked(null);
        }}
        options={TABS}
      />
      <Input value={keyword} onChange={setKeyword} placeholder="부재료코드·규격·PR번호로 좁히기" data-testid="item-pick-keyword" />
      <AgDataGrid
        title={TABS.find((t) => t.value === tp)?.label}
        gridId="itemPick"
        columns={tp === "2" ? PR_COLUMNS : MATERIAL_COLUMNS}
        data={rows}
        rowKey="rowId"
        height={320}
        columnSizing="fixed"
        highlightedRowKey={picked}
        onRowClick={(row) => setPicked(String(row.rowId))}
        onRowDoubleClick={(row) => pick(String(row.rowId))}
        emptyMessage="이 공급업체의 후보가 없습니다."
      />
    </Modal>
  );
}
