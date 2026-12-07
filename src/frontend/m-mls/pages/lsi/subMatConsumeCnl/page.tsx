"use client";

/**
 * subMatConsumeCnl — 소모취소처리 (부재료관리 lsi, 샘플). As-Is 현행 MES 화면 M302001090.
 *
 * 위 목록 = 소모문서, 아래 목록 = 고른 문서의 소모실적 상세. 취소할 문서를 체크하고 [저장]을 누르는 화면이다.
 * 백엔드를 부르지 않는다. 소모문서는 소모실적 조회 표본(../_data/m30-consumption-demo.ts)을 문서 단위로 묶어 만든다.
 * 현행 규칙: 일반소모가 아닌 줄(폐기·반출·반품·조정)이 있는 문서는 체크할 수 없고, 불량판정·반출완료 품목이 있으면 취소를 막는다.
 * 원재료소모(FMES 자동소모)는 목록에서 뺀다.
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
import { M30_CONSUMPTION_DEMO_ROWS } from "../_data/m30-consumption-demo";
import { buildConsumeDocs, validateCancel } from "../_shared/m30-consume-cancel-rules";
import {
  SAMPLE_SAVE_MESSAGE,
  SampleNotice,
  ToneBadge,
  inDateRange,
  includesText,
  numberColumn,
} from "../_shared/m30-common";

const SCREEN_ID = "subMatConsumeCnl";

type Filters = {
  fromDay: string;
  toDay: string;
  apprPrsId: string;
  smtlLoc: string;
  smtlClrCd: string;
  smtlId: string;
};

/** 현행은 오늘 하루가 기본이다. 표본이 2026-11-30 까지라 마지막 한 주를 기본으로 둔다. */
const INITIAL_FILTERS: Filters = {
  fromDay: "2026-11-24",
  toDay: "2026-11-30",
  apprPrsId: "",
  smtlLoc: "",
  smtlClrCd: "",
  smtlId: "",
};

const { docs: ALL_DOCS, lines: ALL_LINES } = buildConsumeDocs(M30_CONSUMPTION_DEMO_ROWS);

const MASTER_COLUMNS: GridColumn[] = [
  { key: "csmPstDd", header: "소모전기일", width: 100, align: "center" },
  { key: "csmPrsDh", header: "소모처리일시", width: 140, align: "center" },
  { key: "csmDocNo", header: "소모문서번호", width: 130, align: "center" },
  { key: "csmPrsId", header: "소모처리자ID", width: 100, align: "center" },
  { key: "csmPrsNm", header: "소모처리자명", width: 100, align: "center" },
  { key: "pdaUiTp", header: "처리구분", width: 90, align: "center" },
  {
    key: "badJdgYn",
    header: "불량판정",
    width: 80,
    align: "center",
    render: (value) => <ToneBadge value={value === "Y" ? "Y" : ""} tones={{ Y: "danger" }} />,
  },
  {
    key: "cnlPrsYn",
    header: "취소가능",
    width: 80,
    align: "center",
    render: (value) => <ToneBadge value={value === "Y" ? "가능" : "불가"} tones={{ 가능: "success", 불가: "muted" }} />,
  },
  { key: "spcCmt", header: "비고", width: 220 },
];

const DETAIL_COLUMNS: GridColumn[] = [
  { key: "csmDocNo", header: "소모문서번호", width: 150, align: "center" },
  { key: "smtlClrCd", header: "칼라코드", width: 80, align: "center" },
  { key: "smtlId", header: "포장ID", width: 95, align: "center" },
  {
    key: "csmTp",
    header: "소모구분",
    width: 90,
    align: "center",
    render: (value) => (
      <ToneBadge value={value} tones={{ 일반소모: "info", 폐기소모: "danger", 반출소모: "warning", 반품소모: "warning", 조정소모: "warning" }} />
    ),
  },
  { key: "smtlLotNo", header: "LOT번호", width: 120 },
  { key: "smtlKndTp", header: "품목명", width: 90 },
  { key: "smtlCd", header: "부재료코드", width: 100 },
  { key: "smtlCharNo", header: "배치번호", width: 80, align: "center" },
  { key: "smtlLoc", header: "적재위치", width: 90, align: "center" },
  numberColumn("csmQty", "소모수량", 80),
  { key: "csmUnt", header: "단위", width: 55, align: "center" },
  numberColumn("csmCnt", "개수", 60),
  { key: "smtlGiglTpNm", header: "제품", width: 60, align: "center" },
  { key: "smtlPrgNm", header: "현재상태", width: 90, align: "center" },
];

/** 취소 가능 문서(일반소모만)만 체크할 수 있다. */
const isCancellable = (row: Record<string, unknown>) => row.cnlPrsYn === "Y";

const locLabelOf = (code: string) => (code ? (M30_LOC_OPTIONS.find((o) => o.value === code)?.label ?? "") : "");

function filterDocs(f: Filters) {
  const loc = locLabelOf(f.smtlLoc);
  return ALL_DOCS.filter((doc) => {
    if (!inDateRange(doc.csmPstDd, f.fromDay, f.toDay)) return false;
    if (!includesText(doc.csmPrsId, f.apprPrsId)) return false;
    const lines = ALL_LINES[String(doc.csmDocNo)] ?? [];
    return lines.some(
      (l) =>
        (!loc || l.smtlLoc === loc) &&
        includesText(l.smtlClrCd, f.smtlClrCd) &&
        includesText(l.smtlId, f.smtlId),
    );
  });
}

export default function SubMatConsumeCnlPage() {
  const { showMessage } = useMessage();
  const [filters, setFilters] = useCarryState<Filters>("filters", INITIAL_FILTERS);
  const [applied, setApplied] = useCarryState<Filters>("applied", INITIAL_FILTERS);
  const [checked, setChecked] = useCarryState<string[]>("checked", []);
  const [selectedDocNo, setSelectedDocNo] = useCarryState<string | null>("selectedDocNo", null);

  const setFilter = (key: keyof Filters, value: string) => setFilters((prev) => ({ ...prev, [key]: value }));

  const docs = useMemo(() => filterDocs(applied), [applied]);
  const detailRows = useMemo<M30Row[]>(() => (selectedDocNo ? (ALL_LINES[selectedDocNo] ?? []) : []), [selectedDocNo]);

  const handleSearch = useCallback(() => {
    if (!filters.fromDay || !filters.toDay) {
      showMessage({ message: "전기일을 입력하세요.", alertType: "warning" });
      return;
    }
    if (filters.fromDay > filters.toDay) {
      showMessage({ message: "시작일이 종료일보다 늦을 수 없습니다.", alertType: "warning" });
      return;
    }
    setApplied(filters);
    setChecked([]);
    setSelectedDocNo(null);
  }, [filters, showMessage, setApplied, setChecked, setSelectedDocNo]);

  const handleSave = useCallback(() => {
    const targets = docs.filter((d) => checked.includes(String(d.csmDocNo)));
    const error = validateCancel(targets);
    if (error) {
      showMessage({ message: error, alertType: "warning" });
      return;
    }
    showMessage({
      title: "확인",
      message: "입력된 정보를 저장하시겠습니까?",
      alertType: "confirm",
      onConfirm: () => showMessage({ message: SAMPLE_SAVE_MESSAGE, toast: true }),
    });
  }, [docs, checked, showMessage]);

  const handleRowSelect = useCallback((ids: (string | number)[]) => setChecked(ids.map(String)), [setChecked]);
  const handleMasterClick = useCallback(
    (row: Record<string, unknown>) => setSelectedDocNo(String(row.csmDocNo)),
    [setSelectedDocNo],
  );

  return (
    <PageLayout
      title="소모취소처리"
      breadcrumb="부재료관리 > 소모취소처리"
      screenId={SCREEN_ID}
      buttons={[
        { id: "btn_search", label: "조회", type: "primary", onClick: handleSearch, action: "search" },
        { id: "btn_save", label: "저장", type: "save", onClick: handleSave, action: "save" },
      ]}
    >
      <SampleNotice />
      <SearchArea onSearch={handleSearch}>
        <SearchField label="전기일" defaultKey="fromDay" type="date" value={filters.fromDay} onChange={(v) => setFilter("fromDay", v)} />
        <SearchField label="~" type="date" value={filters.toDay} onChange={(v) => setFilter("toDay", v)} />
        <SearchField label="처리자" name="APPR_PRS_ID" value={filters.apprPrsId} onChange={(v) => setFilter("apprPrsId", v.toUpperCase())} />
        <SearchField
          label="적재위치"
          name="SMTL_LOC"
          type="select"
          options={M30_LOC_OPTIONS}
          value={filters.smtlLoc}
          onChange={(v) => setFilter("smtlLoc", v)}
        />
        <SearchField label="칼라코드" name="SMTL_CLR_CD" value={filters.smtlClrCd} onChange={(v) => setFilter("smtlClrCd", v.toUpperCase())} />
        <SearchField label="포장ID" name="SMTL_ID" value={filters.smtlId} onChange={(v) => setFilter("smtlId", v.toUpperCase())} />
      </SearchArea>

      <ContentBody root direction="column" resizable storageKey="mls.lsi.subMatConsumeCnl">
        <ContentPanel>
          <GridPanel title="소모문서" count={docs.length} titleExtra={<span>체크 {checked.length}건 · 취소 불가 문서는 체크할 수 없습니다</span>}>
            <AgDataGrid
              gridId="master"
              columns={MASTER_COLUMNS}
              data={docs}
              rowKey="csmDocNo"
              columnSizing="fixed"
              selectable
              multiSelect
              selectedRows={checked}
              onRowSelect={handleRowSelect}
              isRowSelectable={isCancellable}
              highlightedRowKey={selectedDocNo}
              onRowClick={handleMasterClick}
            />
          </GridPanel>
        </ContentPanel>
        <ContentPanel height="45%">
          <GridPanel title="소모실적 상세정보" count={detailRows.length}>
            <AgDataGrid
              gridId="detail"
              columns={DETAIL_COLUMNS}
              data={detailRows}
              rowKey="csmDocNo"
              columnSizing="fixed"
              emptyMessage={selectedDocNo ? undefined : "위 목록에서 소모문서를 선택하세요."}
            />
          </GridPanel>
        </ContentPanel>
      </ContentBody>
    </PageLayout>
  );
}
