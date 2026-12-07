"use client";

/**
 * subMatDispatchReg — 배차등록(일반) (부재료관리 lsi, 샘플). As-Is 현행 MES 화면 M301001020 (+ 부재료 선택 팝업 pop01·수량 합계 pop02).
 *
 * 공급업체를 고르고, 차량·운전자 공통 정보를 넣고, 부재료 선택 팝업으로 배차 상세 품목을 넣어 배차를 임시저장하는 화면이다.
 * 백엔드를 부르지 않는다. 후보는 ../_data/m30-dispatch-reg-demo.ts(배차정보 조회 표본에서 뽑은 업체별 부재료·PR)다.
 * [임시저장]은 현행 검사(공통 정보·상세 줄·RFID·유통경로·배차총량·포장ID)를 한 뒤 「샘플 화면이라 저장하지 않았습니다.」 만 알린다.
 */
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ContentBody,
  ContentPanel,
  DETAIL_LABEL_CELL,
  DETAIL_TABLE_STYLE,
  DETAIL_VALUE_CELL,
  PageLayout,
  SearchArea,
  SearchField,
} from "@dk-oasis/shared/layout";
import { AgDataGrid, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { DatePicker, Input } from "@dk-oasis/shared/form";
import { Modal } from "@dk-oasis/shared/modal";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { useCarryState } from "@dk-oasis/shared/portal-shell";
import type { M30Row } from "../_data/m30-mock-data";
import {
  M30_REG_DE_TP_OPTIONS,
  M30_REG_EXISTING_IDS,
  M30_REG_FLOW_OPTIONS,
  M30_REG_PLT_TP_OPTIONS,
  M30_REG_PROC_OPTIONS,
  M30_REG_RFID_IN_USE,
  M30_REG_SUPPLIERS,
} from "../_data/m30-dispatch-reg-demo";
import {
  ALC_CAR_TP_LABEL,
  copyDispatchLine,
  editableOf,
  newLine,
  onLineEdit,
  summarize,
  validateDispatch,
  type DispatchCommon,
} from "../_shared/m30-dispatch-reg-rules";
import {
  SAMPLE_SAVE_MESSAGE,
  SampleNotice,
  ToneBadge,
  formatNumber,
  numberColumn,
} from "../_shared/m30-common";
import { ItemPickModal, type PickTp } from "./item-pick-modal";

const SCREEN_ID = "subMatDispatchReg";

function today(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const EMPTY_COMMON: DispatchCommon = {
  alcCarDd: "",
  carNoFul: "",
  rfidNo: "",
  drvTelNo: "",
  drvNm: "",
};
const SUPPLIER_OPTIONS = [{ value: "", label: "선택" }, ...M30_REG_SUPPLIERS];

const as = (row: Record<string, unknown>) => row as M30Row;

const LINE_COLUMNS: GridColumn[] = [
  { key: "no", header: "No", width: 50, align: "center" },
  {
    key: "alcCarTp",
    header: "구분",
    width: 75,
    align: "center",
    render: (value) => (
      <ToneBadge
        value={ALC_CAR_TP_LABEL[String(value)] ?? ""}
        tones={{ PR: "info", 무상: "warning" }}
      />
    ),
  },
  { key: "smtlCd", header: "부재료코드", width: 95, align: "center" },
  { key: "smtlCusCd", header: "비고", width: 80 },
  { key: "smtlSpc", header: "규격", width: 230 },
  {
    key: "smtlId",
    header: "포장ID",
    width: 95,
    align: "center",
    editable: (r) => editableOf.smtlId(as(r)),
  },
  { key: "smtlCharNo", header: "배치번호", width: 80, align: "center" },
  {
    key: "smtlLotNo",
    header: "LOT번호",
    width: 110,
    editable: (r) => editableOf.smtlLotNo(as(r)),
  },
  { key: "smtlPrNo", header: "PR번호", width: 95, align: "center" },
  {
    key: "procCd",
    header: "공정코드",
    width: 85,
    align: "center",
    editable: true,
    cellEditor: "select",
    cellEditorValues: M30_REG_PROC_OPTIONS,
  },
  {
    key: "smtlFlowChl",
    header: "유통경로",
    width: 90,
    align: "center",
    editable: (r) => editableOf.smtlFlowChl(as(r)),
    cellEditor: "select",
    cellEditorValues: M30_REG_FLOW_OPTIONS,
  },
  {
    ...numberColumn("alcCarQty", "배차수량", 85),
    editable: true,
    cellEditor: "number",
  },
  numberColumn("crynRepQty", "대체수량", 75),
  { key: "alcCarUnt", header: "단위", width: 55, align: "center" },
  {
    key: "deGroup",
    header: "공제물",
    children: [
      {
        key: "deTp",
        header: "유형",
        width: 115,
        editable: (r) => editableOf.meaPart(as(r)),
        cellEditor: "select",
        cellEditorValues: ["", ...M30_REG_DE_TP_OPTIONS],
      },
      {
        ...numberColumn("deCnt", "개수", 60),
        editable: (r) => editableOf.meaCnt(as(r)),
        cellEditor: "number",
      },
    ],
  },
  {
    key: "pltGroup",
    header: "파렛트",
    children: [
      {
        key: "pltTp",
        header: "유형",
        width: 130,
        editable: (r) => editableOf.meaPart(as(r)),
        cellEditor: "select",
        cellEditorValues: ["", ...M30_REG_PLT_TP_OPTIONS],
      },
      {
        ...numberColumn("pltCnt", "개수", 60),
        editable: (r) => editableOf.meaCnt(as(r)),
        cellEditor: "number",
      },
    ],
  },
  { key: "sampleYn", header: "Test대상", width: 75, align: "center" },
];

const SUM_COLUMNS: GridColumn[] = [
  {
    key: "group",
    header: "구분",
    width: 80,
    align: "center",
    render: (value) => (
      <ToneBadge
        value={value}
        tones={{ 부재료: "success", 공제물: "muted", 파렛트: "info" }}
      />
    ),
  },
  { key: "name", header: "규격·유형", width: 320 },
  numberColumn("qty", "수량", 100),
  { key: "unt", header: "단위", width: 60, align: "center" },
];

export default function SubMatDispatchRegPage() {
  const { showMessage } = useMessage();
  const todayStr = useMemo(today, []);
  const [slpFilter, setSlpFilter] = useCarryState<string>("slpFilter", "");
  const [slpCd, setSlpCd] = useCarryState<string>("slpCd", "");
  const [common, setCommon] = useCarryState<DispatchCommon>("common", {
    ...EMPTY_COMMON,
    alcCarDd: todayStr,
  });
  const [lines, setLines] = useCarryState<M30Row[]>("lines", []);
  const [selectedId, setSelectedId] = useCarryState<string | null>(
    "selectedId",
    null,
  );
  const [pickOpen, setPickOpen] = useState(false);
  const [sumOpen, setSumOpen] = useState(false);
  const seq = useRef(0);

  const nextId = () => `ln-${Date.now()}-${++seq.current}`;
  const setCommonField = (key: keyof DispatchCommon, value: string) =>
    setCommon((prev) => ({ ...prev, [key]: value }));
  /** 현행 setNo: 역순 번호. */
  const viewLines = useMemo(
    () => lines.map((l, i): M30Row => ({ ...l, no: lines.length - i })),
    [lines],
  );
  const total = useMemo(
    () => lines.reduce((s, l) => s + Number(l.alcCarQty ?? 0), 0),
    [lines],
  );
  const slpName = M30_REG_SUPPLIERS.find((s) => s.value === slpCd)?.label ?? "";

  const handleSearch = useCallback(() => {
    if (!slpFilter) {
      showMessage({
        message: "공급업체코드를 입력하세요.",
        alertType: "warning",
      });
      return;
    }
    if (lines.length && slpFilter !== slpCd) {
      showMessage({
        message:
          "품목이 있는 동안 공급업체를 바꿀 수 없습니다. [초기화] 후 바꾸세요.",
        alertType: "warning",
      });
      return;
    }
    setSlpCd(slpFilter);
  }, [slpFilter, slpCd, lines.length, showMessage, setSlpCd]);

  const handleReset = useCallback(() => {
    showMessage({
      title: "초기화",
      message:
        "등록 및 수정하던 모든 배차 정보가 초기화됩니다. 계속 하시겠습니까?",
      alertType: "confirm",
      onConfirm: () => {
        setCommon({ ...EMPTY_COMMON, alcCarDd: todayStr });
        setLines([]);
        setSelectedId(null);
        setSlpCd("");
        setSlpFilter("");
      },
    });
  }, [
    showMessage,
    setCommon,
    setLines,
    setSelectedId,
    setSlpCd,
    setSlpFilter,
    todayStr,
  ]);

  const handleAdd = useCallback(() => {
    if (!slpCd) {
      showMessage({
        message: "공급업체코드를 입력하세요.",
        alertType: "warning",
      });
      return;
    }
    setPickOpen(true);
  }, [slpCd, showMessage]);

  const handlePick = useCallback(
    (row: M30Row, tp: PickTp) => {
      const line = newLine(row, tp, nextId());
      setLines((prev) => [line, ...prev]);
      setSelectedId(String(line.rowId));
      setPickOpen(false);
    },
    [setLines, setSelectedId],
  );

  const handleCopy = useCallback(() => {
    const row = lines.find((l) => l.rowId === selectedId);
    if (!row) return;
    const result = copyDispatchLine(row, nextId());
    if (result.error || !result.row) {
      showMessage({ message: result.error ?? "", alertType: "warning" });
      return;
    }
    const copied = result.row;
    setLines((prev) => {
      const i = prev.findIndex((l) => l.rowId === selectedId);
      const next = [...prev];
      next.splice(i + 1, 0, copied);
      return next;
    });
    setSelectedId(String(copied.rowId));
  }, [lines, selectedId, showMessage, setLines, setSelectedId]);

  const handleRemove = useCallback(() => {
    if (!selectedId) return;
    setLines((prev) => prev.filter((l) => l.rowId !== selectedId));
    setSelectedId(null);
  }, [selectedId, setLines, setSelectedId]);

  const handleCellChange = useCallback(
    ({
      rowKey,
      field,
      newValue,
      row,
    }: {
      rowKey: string | number;
      field: string;
      newValue: unknown;
      row: Record<string, unknown>;
    }) => {
      const value = newValue == null ? "" : String(newValue);
      const { patch, error } = onLineEdit(as(row), field, value);
      if (error) showMessage({ message: error, alertType: "warning" });
      setLines((prev) =>
        prev.map((l) =>
          String(l.rowId) === String(rowKey)
            ? { ...l, ...(error ? {} : patch) }
            : l,
        ),
      );
    },
    [setLines, showMessage],
  );

  const handleSave = useCallback(() => {
    const { error, rowId } = validateDispatch(slpCd, common, lines, todayStr, {
      existingIds: M30_REG_EXISTING_IDS,
      rfidInUse: M30_REG_RFID_IN_USE,
    });
    if (error) {
      if (rowId) setSelectedId(rowId);
      showMessage({
        message: error.replace(" <br> ", " "),
        alertType: "warning",
      });
      return;
    }
    showMessage({
      title: "확인",
      message: "저장하시겠습니까?",
      alertType: "confirm",
      onConfirm: () =>
        showMessage({ message: SAMPLE_SAVE_MESSAGE, toast: true }),
    });
  }, [slpCd, common, lines, todayStr, showMessage, setSelectedId]);

  const field = (label: string, node: ReactNode) => (
    <>
      <th style={DETAIL_LABEL_CELL}>{label}</th>
      <td style={DETAIL_VALUE_CELL}>{node}</td>
    </>
  );

  return (
    <PageLayout
      title="배차등록(일반)"
      breadcrumb="부재료관리 > 배차등록(일반)"
      screenId={SCREEN_ID}
      buttons={[
        {
          id: "btn_search",
          label: "조회",
          type: "primary",
          onClick: handleSearch,
          action: "search",
        },
        {
          id: "btn_reset",
          label: "초기화",
          type: "light",
          onClick: handleReset,
        },
        {
          id: "btn_save",
          label: "임시저장",
          type: "save",
          onClick: handleSave,
          action: "save",
        },
      ]}
    >
      <SampleNotice />
      <SearchArea onSearch={handleSearch}>
        <SearchField
          label="공급업체"
          name="SMTL_SLP_CD"
          type="select"
          options={SUPPLIER_OPTIONS}
          value={slpFilter}
          onChange={(v) => setSlpFilter(v)}
        />
      </SearchArea>

      <ContentBody
        root
        direction="column"
        resizable
        storageKey="mls.lsi.subMatDispatchReg"
      >
        <ContentPanel height={120}>
          <table style={DETAIL_TABLE_STYLE} data-testid="dispatch-common">
            <tbody>
              <tr>
                {field(
                  "입문예정일자",
                  <DatePicker
                    value={common.alcCarDd}
                    min={todayStr}
                    onChange={(v) => setCommonField("alcCarDd", v)}
                  />,
                )}
                {field(
                  "차량번호",
                  <Input
                    value={common.carNoFul}
                    onChange={(v) => setCommonField("carNoFul", v)}
                    placeholder="예: 부산12가3456"
                  />,
                )}
                {field(
                  "RFID번호",
                  <Input
                    value={common.rfidNo}
                    onChange={(v) => setCommonField("rfidNo", v)}
                    placeholder="계량 품목이 있으면 4자리"
                  />,
                )}
              </tr>
              <tr>
                {field(
                  "운전자전화번호",
                  <Input
                    value={common.drvTelNo}
                    onChange={(v) =>
                      setCommonField("drvTelNo", v.replace(/-/g, ""))
                    }
                    placeholder="숫자 10~11자리"
                  />,
                )}
                {field(
                  "운전자명",
                  <Input
                    value={common.drvNm}
                    onChange={(v) => setCommonField("drvNm", v)}
                  />,
                )}
                {field(
                  "공급업체",
                  <span>
                    {slpCd
                      ? `${slpCd} ${slpName}`
                      : "[조회]로 공급업체를 정하세요"}
                  </span>,
                )}
              </tr>
            </tbody>
          </table>
        </ContentPanel>
        <ContentPanel>
          <GridPanel
            title="배차 상세 품목"
            count={lines.length}
            titleExtra={<span>배차수량 합 {formatNumber(total)}</span>}
            data={viewLines}
            rowKey="rowId"
            selectedRowKey={selectedId}
            buttons={[
              {
                id: "btn_add",
                label: "품목 추가",
                onClick: handleAdd,
                disabled: !slpCd,
              },
              {
                id: "btn_copy",
                label: "품목 복사",
                onClick: handleCopy,
                disabled: !selectedId,
                aiTarget: "selected",
              },
              {
                id: "btn_remove",
                label: "품목 삭제",
                onClick: handleRemove,
                disabled: !selectedId,
                aiTarget: "selected",
              },
              {
                id: "btn_sum",
                label: "수량 합계",
                onClick: () => setSumOpen(true),
                disabled: !lines.length,
              },
            ]}
          >
            <AgDataGrid
              gridId="lines"
              columns={LINE_COLUMNS}
              data={viewLines}
              rowKey="rowId"
              columnSizing="fixed"
              highlightedRowKey={selectedId}
              onRowClick={(row) => setSelectedId(String(row.rowId))}
              singleClickEdit
              onCellValueChanged={handleCellChange}
              emptyMessage={
                slpCd
                  ? "[품목 추가]로 배차할 부재료를 넣으세요."
                  : "먼저 공급업체를 고르고 [조회]하세요."
              }
            />
          </GridPanel>
        </ContentPanel>
      </ContentBody>

      <ItemPickModal
        open={pickOpen}
        slpCd={slpCd}
        onClose={() => setPickOpen(false)}
        onPick={handlePick}
      />
      <Modal
        open={sumOpen}
        title="배차 품목별 수량 합계"
        size="lg"
        onClose={() => setSumOpen(false)}
      >
        <AgDataGrid
          title="수량 합계"
          gridId="sum"
          columns={SUM_COLUMNS}
          data={summarize(lines)}
          rowKey="rowId"
          height="auto"
          columnSizing="fit"
        />
      </Modal>
    </PageLayout>
  );
}
