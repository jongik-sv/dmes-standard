"use client";

/**
 * subMatLoadRslt — 상하차실적처리 (부재료관리 lsi, 샘플). As-Is 현행 MES 화면 M301002020.
 *
 * 확정한 배차(위) → 품목별 배차수량(가운데) → 포장ID 상세(아래)를 차례로 골라, 포장ID 마다 하(상)차위치·번지를 정하고 저장하는 화면이다.
 * 백엔드를 부르지 않는다. 표본은 ../_data/m30-load-demo.ts(배차정보 조회 표본을 상하차 전 상태로 바꾼 것)다.
 * 현행처럼 하차위치를 바꾸면 그 행이 체크되고, 원래 위치로 되돌리면 체크가 풀린다. 배차 공정과 다른 위치면 확인을 받는다.
 * [저장]은 현행 검사(번지·하차위치·입문 여부)를 한 뒤 「샘플 화면이라 저장하지 않았습니다.」 만 알린다.
 */
import { useCallback, useMemo } from "react";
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
import { M30_LOAD_DETAILS, M30_LOAD_DISPATCHES } from "../_data/m30-load-demo";
import {
  fallbackLoc,
  isLoadable,
  isLocEditable,
  isProcMismatch,
  serverCheckError,
  validateAddress,
  validateLoadSave,
} from "../_shared/m30-load-rules";
import {
  SAMPLE_SAVE_MESSAGE,
  SampleNotice,
  ToneBadge,
  formatNumber,
  includesText,
  numberColumn,
} from "../_shared/m30-common";

const SCREEN_ID = "subMatLoadRslt";

type Filters = { alcCarNo: string; carNoFul: string; smtlSlpCd: string };
const INITIAL_FILTERS: Filters = { alcCarNo: "", carNoFul: "", smtlSlpCd: "" };

type Edit = { smtlLoc?: string; smtlLocAdr?: string };

const CAR_OPTIONS = [
  { value: "", label: "전체" },
  ...[...new Set(M30_LOAD_DISPATCHES.map((r) => String(r.carNoFul)))].map((v) => ({ value: v, label: v })),
];
const LOC_CODES = M30_LOC_OPTIONS.filter((o) => o.value).map((o) => o.value);
const LOC_LABELS = Object.fromEntries(M30_LOC_OPTIONS.filter((o) => o.value).map((o) => [o.value, `${o.label}(${o.value})`]));

const MASTER_COLUMNS: GridColumn[] = [
  { key: "alcCarNo", header: "배차번호", width: 130, align: "center" },
  { key: "alcCarDd", header: "입(출)문 예정일자", width: 120, align: "center" },
  { key: "alcCarRgsDd", header: "배차등록일자", width: 110, align: "center" },
  { key: "smtlSlpNm", header: "공급업체", width: 180 },
  { key: "rfidNo", header: "RFID", width: 70, align: "center" },
  { key: "carNoFul", header: "차량번호", width: 100 },
  { key: "smtlMeaYn", header: "계량여부", width: 70, align: "center" },
  { key: "drvNm", header: "운전자명", width: 90 },
  { key: "drvTelNo", header: "운전자 전화번호", width: 130 },
  {
    key: "cicoTp",
    header: "반입반출",
    width: 80,
    align: "center",
    render: (value) => <ToneBadge value={value} tones={{ 반입: "info", 반출: "warning" }} />,
  },
  {
    key: "meaStarted",
    header: "입문",
    width: 60,
    align: "center",
    render: (value) => <ToneBadge value={value === "Y" ? "완료" : "전"} tones={{ 완료: "success", 전: "muted" }} />,
  },
];

const ITEM_COLUMNS: GridColumn[] = [
  { key: "smtlKndNm", header: "품목", width: 160 },
  numberColumn("alcCarQty", "배차수량", 100),
  numberColumn("crynRepQty", "대체수량", 100),
  { key: "alcCarUnt", header: "배차단위", width: 80, align: "center" },
];

const PRG_NAME: Record<string, string> = { A: "입고대기", B: "상하차완료", C: "입고완료" };

const DETAIL_COLUMNS: GridColumn[] = [
  { key: "smtlId", header: "포장ID", width: 95, align: "center" },
  { key: "smtlLotNo", header: "LOT번호", width: 120 },
  { key: "smtlKndNm", header: "품목", width: 100 },
  { key: "smtlCd", header: "부재료코드", width: 95, align: "center" },
  { key: "smtlClrCd", header: "칼라코드", width: 80 },
  { key: "smtlCharNo", header: "배치번호", width: 80 },
  {
    key: "qtyGroup",
    header: "수량",
    children: [
      numberColumn("alcCarQty", "배차", 80),
      numberColumn("crynRepQty", "대체", 70),
      { key: "alcCarUnt", header: "단위", width: 55, align: "center" },
    ],
  },
  {
    key: "deGroup",
    header: "공제물",
    children: [
      { key: "deTp", header: "유형", width: 110 },
      numberColumn("deCnt", "개수", 55),
    ],
  },
  {
    key: "pltGroup",
    header: "파렛트",
    children: [
      { key: "pltTp", header: "유형", width: 110 },
      numberColumn("pltCnt", "개수", 55),
    ],
  },
  { key: "procCd", header: "배차공정", width: 80, align: "center" },
  {
    key: "smtlLoc",
    header: "하(상)차위치",
    width: 150,
    editable: (row) => isLocEditable(row as M30Row),
    cellEditor: "select",
    cellEditorValues: LOC_CODES,
    cellEditorValueLabels: LOC_LABELS,
  },
  {
    key: "smtlLocAdr",
    header: "번지",
    width: 60,
    align: "center",
    editable: (row) => isLocEditable(row as M30Row) && row.smtlLoc === "B001",
  },
  { key: "drumTp", header: "드럼", width: 55, align: "center" },
  {
    key: "smtlPrgNm",
    header: "상태",
    width: 90,
    align: "center",
    render: (value) => <ToneBadge value={value} tones={{ 입고대기: "info", 상하차완료: "success", 입고완료: "muted" }} />,
  },
];

const canCheck = (row: Record<string, unknown>) => isLoadable(row as M30Row);

export default function SubMatLoadRsltPage() {
  const { showMessage } = useMessage();
  const [filters, setFilters] = useCarryState<Filters>("filters", INITIAL_FILTERS);
  const [applied, setApplied] = useCarryState<Filters>("applied", INITIAL_FILTERS);
  const [selectedAlcNo, setSelectedAlcNo] = useCarryState<string | null>("selectedAlcNo", null);
  const [selectedKnd, setSelectedKnd] = useCarryState<string | null>("selectedKnd", null);
  const [edits, setEdits] = useCarryState<Record<string, Edit>>("edits", {});
  const [checked, setChecked] = useCarryState<string[]>("checked", []);

  const setFilter = (key: keyof Filters, value: string) => setFilters((prev) => ({ ...prev, [key]: value }));

  const masters = useMemo(
    () =>
      M30_LOAD_DISPATCHES.filter(
        (r) =>
          includesText(r.alcCarNo, applied.alcCarNo) &&
          (!applied.carNoFul || r.carNoFul === applied.carNoFul) &&
          includesText(r.smtlSlpCd, applied.smtlSlpCd),
      ),
    [applied],
  );

  const allDetails = useMemo(() => (selectedAlcNo ? (M30_LOAD_DETAILS[selectedAlcNo] ?? []) : []), [selectedAlcNo]);

  const items = useMemo(() => {
    const byKnd = new Map<string, M30Row>();
    for (const d of allDetails) {
      const key = String(d.smtlKndTp);
      const prev = byKnd.get(key);
      byKnd.set(key, {
        smtlKndTp: key,
        smtlKndNm: d.smtlKndNm,
        alcCarQty: Number(prev?.alcCarQty ?? 0) + Number(d.alcCarQty ?? 0),
        crynRepQty: Number(prev?.crynRepQty ?? 0) + Number(d.crynRepQty ?? 0),
        alcCarUnt: d.alcCarUnt,
      });
    }
    return [...byKnd.values()];
  }, [allDetails]);

  const checkedSet = useMemo(() => new Set(checked), [checked]);
  const details = useMemo(
    () =>
      allDetails
        .filter((d) => d.smtlKndTp === selectedKnd)
        .map((d): M30Row => ({
          ...d,
          ...edits[String(d.rowId)],
          smtlPrgNm: PRG_NAME[String(d.smtlPrgCd)] ?? "",
        })),
    [allDetails, selectedKnd, edits],
  );

  const totals = useMemo(() => {
    const picked = details.filter((d) => checkedSet.has(String(d.rowId)));
    return { cnt: picked.length, qty: picked.reduce((s, d) => s + Number(d.alcCarQty ?? 0), 0) };
  }, [details, checkedSet]);

  const handleSearch = useCallback(() => {
    setApplied(filters);
    setSelectedAlcNo(null);
    setSelectedKnd(null);
    setEdits({});
    setChecked([]);
  }, [filters, setApplied, setSelectedAlcNo, setSelectedKnd, setEdits, setChecked]);

  const handleMasterClick = useCallback(
    (row: Record<string, unknown>) => {
      setSelectedAlcNo(String(row.alcCarNo));
      setSelectedKnd(null);
      setEdits({});
      setChecked([]);
    },
    [setSelectedAlcNo, setSelectedKnd, setEdits, setChecked],
  );

  const handleItemClick = useCallback(
    (row: Record<string, unknown>) => {
      setSelectedKnd(String(row.smtlKndTp));
      setEdits({});
      setChecked([]);
    },
    [setSelectedKnd, setEdits, setChecked],
  );

  const setCheck = useCallback(
    (rowId: string, on: boolean) =>
      setChecked((prev) => (on ? (prev.includes(rowId) ? prev : [...prev, rowId]) : prev.filter((id) => id !== rowId))),
    [setChecked],
  );

  /** 체크를 풀면 하차위치·번지를 원래대로 되돌린다(현행 onCheckboxEvent). */
  const handleRowSelect = useCallback(
    (ids: (string | number)[]) => {
      const next = ids.map(String);
      const removed = checked.filter((id) => !next.includes(id));
      if (removed.length) {
        setEdits((prev) => {
          const copy = { ...prev };
          for (const id of removed) delete copy[id];
          return copy;
        });
      }
      setChecked(next);
    },
    [checked, setChecked, setEdits],
  );

  const handleCellChange = useCallback(
    ({ rowKey, field, newValue, row }: { rowKey: string | number; field: string; newValue: unknown; row: Record<string, unknown> }) => {
      const id = String(rowKey);
      const value = newValue == null ? "" : String(newValue);
      const detail = row as M30Row;
      if (field === "smtlLocAdr") {
        const error = validateAddress(value);
        if (error) showMessage({ message: error, alertType: "warning" });
        setEdits((prev) => ({ ...prev, [id]: { ...prev[id], smtlLocAdr: error ? "" : value.toUpperCase() } }));
        if (!error && value) setCheck(id, true);
        return;
      }
      if (field !== "smtlLoc") return;
      const setLoc = (loc: string) =>
        setEdits((prev) => ({ ...prev, [id]: { ...prev[id], smtlLoc: loc, ...(loc === "B001" ? {} : { smtlLocAdr: "" }) } }));
      setLoc(value);
      if (!isProcMismatch(detail, value)) {
        setCheck(id, value !== String(detail.smtlLocOrg));
        return;
      }
      // 현행: 공정과 다르면 [확인] 때만 체크하고, [취소] 면 위치를 비우거나 FCL(FL00)로 되돌리고 체크하지 않는다.
      setCheck(id, false);
      showMessage({
        title: "하차위치 확인",
        message: `배차한 공정(${String(detail.procCd)})과 상이합니다. 계속 하시겠습니까?`,
        alertType: "confirm",
        onConfirm: () => setCheck(id, true),
        onCancel: () => {
          setLoc(fallbackLoc(String(detail.smtlCd)));
          setCheck(id, false);
        },
      });
    },
    [setEdits, setCheck, showMessage],
  );

  const handleSave = useCallback(() => {
    const error = validateLoadSave(details, checkedSet);
    if (error) {
      showMessage({ message: error, alertType: "warning" });
      return;
    }
    const meaStarted = masters.find((m) => m.alcCarNo === selectedAlcNo)?.meaStarted === "Y";
    showMessage({
      title: "확인",
      message: "저장하시겠습니까?",
      alertType: "confirm",
      onConfirm: () => {
        for (const row of details.filter((d) => checkedSet.has(String(d.rowId)))) {
          const serverError = serverCheckError(row, meaStarted);
          if (serverError) {
            showMessage({ title: "오류", message: serverError, alertType: "error" });
            return;
          }
        }
        showMessage({ message: SAMPLE_SAVE_MESSAGE, toast: true });
      },
    });
  }, [details, checkedSet, masters, selectedAlcNo, showMessage]);

  return (
    <PageLayout
      title="상하차실적처리"
      breadcrumb="부재료관리 > 상하차실적처리"
      screenId={SCREEN_ID}
      buttons={[
        { id: "btn_search", label: "조회", type: "primary", onClick: handleSearch, action: "search" },
        { id: "btn_save", label: "저장", type: "save", onClick: handleSave, disabled: !selectedKnd, action: "save" },
      ]}
    >
      <SampleNotice />
      <SearchArea onSearch={handleSearch}>
        <SearchField label="배차번호" name="ALC_CAR_NO" value={filters.alcCarNo} onChange={(v) => setFilter("alcCarNo", v.toUpperCase())} />
        <SearchField
          label="차량번호"
          name="CAR_NO_FUL"
          type="select"
          options={CAR_OPTIONS}
          value={filters.carNoFul}
          onChange={(v) => setFilter("carNoFul", v)}
        />
        <SearchField label="공급업체" name="SMTL_SLP_CD" value={filters.smtlSlpCd} onChange={(v) => setFilter("smtlSlpCd", v)} />
      </SearchArea>

      <ContentBody root direction="column" resizable storageKey="mls.lsi.subMatLoadRslt">
        <ContentPanel>
          <GridPanel title="배차현황" count={masters.length}>
            <AgDataGrid
              gridId="master"
              columns={MASTER_COLUMNS}
              data={masters}
              rowKey="alcCarNo"
              columnSizing="fixed"
              highlightedRowKey={selectedAlcNo}
              onRowClick={handleMasterClick}
            />
          </GridPanel>
        </ContentPanel>
        <ContentPanel height={170}>
          <GridPanel title="품목" count={items.length}>
            <AgDataGrid
              gridId="item"
              columns={ITEM_COLUMNS}
              data={items}
              rowKey="smtlKndTp"
              columnSizing="fit"
              highlightedRowKey={selectedKnd}
              onRowClick={handleItemClick}
              emptyMessage={selectedAlcNo ? undefined : "위 목록에서 배차를 선택하세요."}
            />
          </GridPanel>
        </ContentPanel>
        <ContentPanel height="40%">
          <GridPanel
            title="품목상세"
            count={details.length}
            titleExtra={
              <span>
                선택 {totals.cnt}건 · 수량 {formatNumber(totals.qty)}
              </span>
            }
          >
            <AgDataGrid
              gridId="detail"
              columns={DETAIL_COLUMNS}
              data={details}
              rowKey="rowId"
              columnSizing="fixed"
              selectable
              multiSelect
              selectedRows={checked}
              onRowSelect={handleRowSelect}
              isRowSelectable={canCheck}
              singleClickEdit
              onCellValueChanged={handleCellChange}
              emptyMessage={selectedKnd ? undefined : "가운데 목록에서 품목을 선택하세요."}
            />
          </GridPanel>
        </ContentPanel>
      </ContentBody>
    </PageLayout>
  );
}
