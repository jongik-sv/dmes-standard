"use client";

/**
 * subMatPoWhs — PO기준 입고 (부재료관리 lsi, 샘플). As-Is 현행 MES 화면 M301002040 (+ 배차 선택 팝업 M301002040pop01).
 *
 * 반입이 끝난 배차를 골라, 줄마다 PO 를 붙이고 입고수량·입고전기일·적재위치를 정해 입고하는 화면이다.
 * 백엔드를 부르지 않는다. 표본은 ../_data/m30-po-whs-demo.ts(배차정보 조회 표본 + 지어 붙인 PO·계량 정보)다.
 * 현행 규칙: 아래 PO 를 더블클릭하면 고른 줄에 붙고, PO 잔량이 모자라면 줄을 나눠 복사본(「복」)에 나머지를 넣는다.
 * PO 잔량은 입고대상 줄의 입고수량을 빼서 바로 다시 계산한다. [저장]·[입고종료]는 검사·확인 뒤 처리하지 않았다고 알린다.
 */
import { useCallback, useMemo, useRef, useState } from "react";
import {
  ContentBody,
  ContentPanel,
  PageLayout,
  SearchArea,
  SearchField,
} from "@dk-oasis/shared/layout";
import { AgDataGrid, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { useCarryState } from "@dk-oasis/shared/portal-shell";
import { M30_LOC_OPTIONS, type M30Row } from "../_data/m30-mock-data";
import {
  M30_PO_ROWS,
  M30_PO_WHS_DISPATCHES,
  M30_PO_WHS_LINES,
  M30_PO_WHS_MEASURES,
} from "../_data/m30-po-whs-demo";
import {
  applyPo,
  calcRemain,
  copyLine,
  isPlating,
  pickPoRowId,
  poKey,
  removeCopy,
  validatePoPick,
  validateWhsLoc,
  validateWhsSave,
} from "../_shared/m30-po-whs-rules";
import {
  SAMPLE_ACTION_MESSAGE,
  SAMPLE_SAVE_MESSAGE,
  SampleNotice,
  ToneBadge,
  formatNumber,
  numberColumn,
} from "../_shared/m30-common";
import { DispatchPickModal } from "./dispatch-pick-modal";

const SCREEN_ID = "subMatPoWhs";

type Filters = { alcCarNo: string; meaReqNo: string };
const INITIAL_FILTERS: Filters = { alcCarNo: "", meaReqNo: "" };

/** 현행 기본 입고전기일 = SYSDATE − 7시간(07시 기준 일자). */
function shiftToday(): string {
  const d = new Date(Date.now() - 7 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const LOC_CODES = M30_LOC_OPTIONS.filter((o) => o.value).map((o) => o.value);
const LOC_LABELS = Object.fromEntries(M30_LOC_OPTIONS.filter((o) => o.value).map((o) => [o.value, `${o.label}(${o.value})`]));
const possible = (row: Record<string, unknown>) => row.whsPossFg === "Y";

function lineColumns(showCnt: boolean): GridColumn[] {
  return [
    {
      key: "copy",
      header: "복사",
      width: 50,
      align: "center",
      render: (value) => <ToneBadge value={value} tones={{ 복: "warning" }} />,
    },
    { key: "smtlPrdNm", header: "부재료품명", width: 100 },
    { key: "smtlSpc", header: "부재료규격", width: 230 },
    {
      key: "whsTp",
      header: "입고유형",
      width: 75,
      align: "center",
      render: (value) => <ToneBadge value={value === "B" ? "무상" : "PO"} tones={{ PO: "info", 무상: "warning" }} />,
    },
    numberColumn("deQty", "공제수량", 75),
    numberColumn("alcCarQty", "배차수량", 85),
    { ...numberColumn("whsQty", "입고수량", 85), editable: possible, cellEditor: "number" },
    { ...numberColumn("whsCnt", "입고개수", 75), editable: possible, cellEditor: "number", hide: !showCnt },
    {
      key: "smtlLoc",
      header: "적재위치",
      width: 140,
      editable: possible,
      cellEditor: "select",
      cellEditorValues: LOC_CODES,
      cellEditorValueLabels: LOC_LABELS,
    },
    { key: "smtlLocAdr", header: "번지", width: 55, align: "center", editable: (row) => possible(row) && row.smtlLoc === "B001" },
    { key: "whsPstDd", header: "입고전기일", width: 105, align: "center", editable: possible },
    numberColumn("remainQty", "PO잔량", 85),
    { key: "smtlPoNo", header: "PO번호", width: 105, align: "center" },
    { key: "smtlPoLn", header: "행번", width: 50, align: "center" },
    { key: "smtlCd", header: "부재료코드", width: 95, align: "center" },
    { key: "smtlId", header: "포장ID", width: 95, align: "center" },
    {
      key: "whsPossTxt",
      header: "입고가능 상태",
      width: 150,
      render: (value) => <ToneBadge value={value} tones={{ 입고가능: "success", 계량미완료: "danger" }} />,
    },
  ];
}
const LINE_COLUMNS = { cnt: lineColumns(true), plain: lineColumns(false) };

const MEASURE_COLUMNS: GridColumn[] = [
  { key: "meaNo", header: "계량번호", width: 110, align: "center" },
  numberColumn("meaQty", "계량중량", 90),
  { key: "procCd", header: "공정", width: 70, align: "center" },
  { key: "smtlCd", header: "부재료코드", width: 100, align: "center" },
];

const PO_COLUMNS: GridColumn[] = [
  { key: "smtlPoNo", header: "PO번호", width: 105, align: "center" },
  { key: "smtlPoLn", header: "행번", width: 50, align: "center" },
  { key: "smtlSpc", header: "부재료규격", width: 230 },
  numberColumn("smtlPordQty", "발주량", 85),
  numberColumn("remainQty", "PO잔량", 85),
  numberColumn("smtlPordUntPrc", "단가", 75),
  { key: "smtlPordUnt", header: "단위", width: 50, align: "center" },
  { key: "smtlFlowChl", header: "유통경로", width: 70, align: "center" },
  { key: "poCrtDd", header: "PO생성일", width: 95, align: "center" },
  { key: "poCrtPrsId", header: "등록자", width: 70, align: "center" },
  { key: "dlvSchDd", header: "납품예정일", width: 95, align: "center" },
  { key: "smtlSlpNm", header: "공급업체", width: 170 },
  { key: "smtlCd", header: "부재료코드", width: 95, align: "center" },
];

export default function SubMatPoWhsPage() {
  const { showMessage } = useMessage();
  const today = useMemo(shiftToday, []);
  const [filters, setFilters] = useCarryState<Filters>("filters", INITIAL_FILTERS);
  const [alcCarNo, setAlcCarNo] = useCarryState<string | null>("alcCarNo", null);
  const [lines, setLines] = useCarryState<M30Row[]>("lines", []);
  const [checked, setChecked] = useCarryState<string[]>("checked", []);
  const [targetId, setTargetId] = useCarryState<string | null>("targetId", null);
  const [pickOpen, setPickOpen] = useState(() => !alcCarNo);
  const copySeq = useRef(0);

  const setFilter = (key: keyof Filters, value: string) => setFilters((prev) => ({ ...prev, [key]: value }));

  const load = useCallback(
    (no: string) => {
      const rows = (M30_PO_WHS_LINES[no] ?? []).map((r): M30Row => (r.whsPossFg === "Y" ? { ...r, whsPstDd: today } : r));
      setAlcCarNo(no);
      setLines(rows);
      setChecked([]);
      const first = rows.find((r) => r.whsPossFg === "Y");
      setTargetId(first ? String(first.rowId) : null);
    },
    [today, setAlcCarNo, setLines, setChecked, setTargetId],
  );

  const handleSearch = useCallback(() => {
    const no = filters.alcCarNo.trim();
    const mea = filters.meaReqNo.trim();
    if (!no && !mea) {
      setPickOpen(true);
      return;
    }
    const found = M30_PO_WHS_DISPATCHES.find((d) => (no ? d.alcCarNo === no : true) && (mea ? d.meaReqNo === mea : true));
    if (!found) {
      showMessage({ message: "입고할 배차를 찾지 못했습니다. [배차 선택]으로 고르세요.", alertType: "warning" });
      return;
    }
    load(String(found.alcCarNo));
  }, [filters, load, showMessage]);

  const handlePick = useCallback(
    (no: string) => {
      const d = M30_PO_WHS_DISPATCHES.find((r) => r.alcCarNo === no);
      setFilters({ alcCarNo: no, meaReqNo: String(d?.meaReqNo ?? "") });
      setPickOpen(false);
      load(no);
    },
    [load, setFilters],
  );

  const remain = useMemo(() => calcRemain(lines, M30_PO_ROWS), [lines]);
  const viewLines = useMemo(
    () => lines.map((l): M30Row => ({ ...l, remainQty: l.smtlPoNo ? (remain[poKey(l)] ?? null) : null })),
    [lines, remain],
  );
  const target = useMemo(() => lines.find((l) => String(l.rowId) === targetId), [lines, targetId]);
  const dispatch = useMemo(() => M30_PO_WHS_DISPATCHES.find((d) => d.alcCarNo === alcCarNo), [alcCarNo]);
  const pos = useMemo(
    () =>
      target
        ? M30_PO_ROWS.filter((p) => p.smtlCd === target.smtlCd && p.smtlSlpCd === target.smtlSlpCd).map((p): M30Row => ({
            ...p,
            remainQty: remain[poKey(p)] ?? p.remainOrgQty,
          }))
        : [],
    [target, remain],
  );
  // PO정보조회는 늘 PO 하나를 고른 상태로 둔다 — 입고 줄을 바꾸면 첫 PO, 같은 줄에서 직접 고른 PO 는 그대로.
  const [poPick, setPoPick] = useState<{ targetId: string | null; rowId: string | null }>({ targetId: null, rowId: null });
  const shownPoRowId = pickPoRowId(pos, poPick.targetId === targetId ? poPick.rowId : null);
  const measures = alcCarNo ? (M30_PO_WHS_MEASURES[alcCarNo] ?? []) : [];
  const columns = lines.some((l) => isPlating(l)) ? LINE_COLUMNS.cnt : LINE_COLUMNS.plain;
  const totals = useMemo(
    () => ({
      de: lines.reduce((s, l) => s + Number(l.deQty ?? 0), 0),
      whs: lines.reduce((s, l) => s + Number(l.whsQty ?? 0), 0),
    }),
    [lines],
  );

  const nextCopyId = () => `copy-${Date.now()}-${++copySeq.current}`;

  const handlePoPick = useCallback(
    (po: Record<string, unknown>) => {
      const p = po as M30Row;
      const error = validatePoPick(target, p, Number(remain[poKey(p)] ?? p.remainOrgQty));
      if (error || !target) {
        showMessage({ message: error ?? "입고대상 줄을 먼저 고르세요.", alertType: "warning" });
        return;
      }
      const result = applyPo(lines, String(target.rowId), p, Number(remain[poKey(p)] ?? p.remainOrgQty), nextCopyId());
      setLines(result.lines);
      setChecked((prev) => [...new Set([...prev, ...result.checkIds])]);
      if (result.checkIds.length > 1) setTargetId(result.checkIds[1]);
    },
    [target, remain, lines, showMessage, setLines, setChecked, setTargetId],
  );

  const handleCellChange = useCallback(
    ({ rowKey, field, newValue, row }: { rowKey: string | number; field: string; newValue: unknown; row: Record<string, unknown> }) => {
      const id = String(rowKey);
      let value: string | number | null = newValue == null || newValue === "" ? null : (newValue as string | number);
      if (field === "smtlLoc") {
        const error = validateWhsLoc(String(row.smtlCd ?? ""), String(value ?? ""));
        if (error) {
          showMessage({ message: error, alertType: "warning" });
          setLines((prev) => [...prev]);
          return;
        }
      }
      if (field === "smtlLocAdr" && value != null) value = String(value).toUpperCase();
      setLines((prev) =>
        prev.map((l) =>
          String(l.rowId) !== id
            ? l
            : { ...l, [field]: value, ...(field === "smtlLoc" && value !== "B001" ? { smtlLocAdr: "" } : {}) },
        ),
      );
    },
    [setLines, showMessage],
  );

  /** 복사본은 체크를 풀 수 없다(현행: 복사본 체크 칸 잠금). */
  const handleRowSelect = useCallback(
    (ids: (string | number)[]) => {
      const next = ids.map(String);
      const copies = lines.filter((l) => l.copy === "복").map((l) => String(l.rowId));
      const missing = copies.filter((c) => !next.includes(c));
      if (missing.length) showMessage({ message: "복사본은 반드시 선택되어야 합니다.", alertType: "warning", toast: true });
      setChecked([...next, ...missing]);
    },
    [lines, setChecked, showMessage],
  );

  const handleCopy = useCallback(() => {
    if (!targetId) return;
    const result = copyLine(lines, targetId, nextCopyId());
    if (result.error) {
      showMessage({ message: result.error, alertType: "warning" });
      return;
    }
    setLines(result.lines);
    const added = result.lines.find((l) => !lines.includes(l));
    if (added) setChecked((prev) => [...prev, String(added.rowId), targetId]);
  }, [targetId, lines, showMessage, setLines, setChecked]);

  const handleRemove = useCallback(() => {
    if (!targetId) return;
    const result = removeCopy(lines, targetId);
    if (result.error) {
      showMessage({ message: result.error, alertType: "warning" });
      return;
    }
    setLines(result.lines);
    setChecked((prev) => prev.filter((id) => id !== targetId));
    setTargetId(null);
  }, [targetId, lines, showMessage, setLines, setChecked, setTargetId]);

  const handleClose = useCallback(() => {
    if (!alcCarNo) return;
    showMessage({
      title: "확인",
      message: `[${alcCarNo}]배차번호를 입고종료 하시겠습니까?`,
      alertType: "confirm",
      onConfirm: () => showMessage({ message: SAMPLE_ACTION_MESSAGE, toast: true }),
    });
  }, [alcCarNo, showMessage]);

  const handleSave = useCallback(() => {
    const error = validateWhsSave(lines, new Set(checked));
    if (error) {
      showMessage({ message: error, alertType: "warning" });
      return;
    }
    showMessage({
      title: "확인",
      message: "입고처리 하시겠습니까?",
      alertType: "confirm",
      onConfirm: () => showMessage({ message: SAMPLE_SAVE_MESSAGE, toast: true }),
    });
  }, [lines, checked, showMessage]);

  return (
    <PageLayout
      title="PO기준 입고"
      breadcrumb="부재료관리 > PO기준 입고"
      screenId={SCREEN_ID}
      buttons={[
        { id: "btn_search", label: "조회", type: "primary", onClick: handleSearch, action: "search" },
        { id: "btn_pick", label: "배차 선택", type: "light", onClick: () => setPickOpen(true) },
        { id: "btn_save", label: "저장", type: "save", onClick: handleSave, disabled: !alcCarNo, action: "save" },
      ]}
    >
      <SampleNotice />
      <SearchArea onSearch={handleSearch}>
        <SearchField label="배차번호" name="ALC_CAR_NO" value={filters.alcCarNo} onChange={(v) => setFilter("alcCarNo", v.toUpperCase())} />
        <SearchField label="계량요청번호" name="MEA_REQ_NO" value={filters.meaReqNo} onChange={(v) => setFilter("meaReqNo", v.toUpperCase())} />
      </SearchArea>

      <ContentBody root direction="column" resizable storageKey="mls.lsi.subMatPoWhs">
        <ContentPanel>
          <GridPanel
            title={dispatch ? `입고대상 PO-Base · ${String(dispatch.smtlSlpNm)}` : "입고대상 PO-Base"}
            count={lines.length}
            titleExtra={
              <span>
                총 공제수량 <b>{formatNumber(totals.de)}</b> · 총 입고수량 <b>{formatNumber(totals.whs)}</b> · 체크 {checked.length}건
              </span>
            }
            data={viewLines}
            rowKey="rowId"
            selectedRowKey={targetId}
            buttons={[
              { id: "btn_copy", label: "행 복사", onClick: handleCopy, disabled: !targetId, aiTarget: "selected" },
              { id: "btn_remove", label: "복사본 삭제", onClick: handleRemove, disabled: !targetId, aiTarget: "selected" },
              { id: "btn_close", label: "입고종료", onClick: handleClose, disabled: !alcCarNo, aiPress: "never" },
            ]}
          >
            <AgDataGrid
              gridId="lines"
              columns={columns}
              data={viewLines}
              rowKey="rowId"
              columnSizing="fixed"
              selectable
              multiSelect
              selectedRows={checked}
              onRowSelect={handleRowSelect}
              isRowSelectable={possible}
              highlightedRowKey={targetId}
              onRowClick={(row) => setTargetId(String(row.rowId))}
              singleClickEdit
              onCellValueChanged={handleCellChange}
              emptyMessage={alcCarNo ? undefined : "[배차 선택]으로 입고할 배차를 고르세요."}
            />
          </GridPanel>
        </ContentPanel>
        <ContentPanel height="38%">
          <ContentBody resizable storageKey="mls.lsi.subMatPoWhs.bottom">
            <ContentPanel width={380}>
              <GridPanel title="계량정보조회" count={measures.length}>
                <AgDataGrid
                  gridId="measure"
                  columns={MEASURE_COLUMNS}
                  data={measures}
                  rowKey="rowId"
                  columnSizing="fit"
                  emptyMessage={alcCarNo ? "계량 정보가 없습니다(계량 미완료)." : undefined}
                />
              </GridPanel>
            </ContentPanel>
            <ContentPanel>
              <GridPanel title="PO정보조회" count={pos.length} titleExtra={<span>PO 를 더블클릭하면 고른 줄에 붙습니다</span>}>
                <AgDataGrid
                  gridId="po"
                  columns={PO_COLUMNS}
                  data={pos}
                  rowKey="rowId"
                  columnSizing="fixed"
                  highlightedRowKey={shownPoRowId}
                  onRowClick={(row) => setPoPick({ targetId, rowId: String(row.rowId) })}
                  onRowDoubleClick={handlePoPick}
                  emptyMessage={target ? "이 부재료의 PO 가 없습니다." : "위 목록에서 입고할 줄을 고르세요."}
                />
              </GridPanel>
            </ContentPanel>
          </ContentBody>
        </ContentPanel>
      </ContentBody>

      <DispatchPickModal open={pickOpen} onClose={() => setPickOpen(false)} onPick={handlePick} />
    </PageLayout>
  );
}
