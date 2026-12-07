"use client";

/**
 * subMatConsumeRpt — 소모보고 (부재료관리 lsi, 샘플). As-Is 현행 MES 화면 M302001050(+ QR 팝업 M302001050pop01).
 *
 * 적재위치·품목으로 소모 대상 재고를 고르고, 소모처리량을 넣고 체크해 저장하는 화면이다. 백엔드를 부르지 않는다.
 * 검사(라인 제한·창고 소모 불가·선입선출·수입검사·도금 제품구분)는 ../_shared/m30-consume-rules.ts 가 현행 조건대로 한다.
 * [저장]·[특채판정]·QR 저장은 확인까지 받은 뒤 「샘플 화면이라 저장하지 않았습니다.」 만 알린다.
 * 품목에 따라 칸이 바뀐다(도금 = 개수·제품구분, 라미나 = Top/End Loss·특기사항, 필름 = 필름폭, 생산필름 = FCL 소모라인).
 */
import { useCallback, useMemo, useState } from "react";
import {
  ContentBody,
  ContentPanel,
  PageLayout,
  SearchArea,
  SearchField,
} from "@dk-oasis/shared/layout";
import { AgDataGrid, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import { Button, Checkbox, Input } from "@dk-oasis/shared/form";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { useCarryState } from "@dk-oasis/shared/portal-shell";
import { M30_KND_TP_OPTIONS, M30_LOC_OPTIONS, type M30Row } from "../_data/m30-mock-data";
import { M30_CONSUME_REPORT_ROWS, M30_FILM_PRD_KINDS } from "../_data/m30-consume-report-demo";
import {
  FILM_KINDS,
  GIGL_OPTIONS,
  INS_CHECK_KINDS,
  LAMINA_KINDS,
  PLATING_KINDS,
  SAVE_DISABLED_LOCS,
  findEarlierStock,
  needsRemainReason,
  validateBeforeSave,
  validateCheckedRow,
} from "../_shared/m30-consume-rules";
import {
  SAMPLE_SAVE_MESSAGE,
  SampleNotice,
  ToneBadge,
  includesText,
  numberColumn,
} from "../_shared/m30-common";
import { QrConsumeModal } from "./qr-consume-modal";
import { RemainReasonModal } from "./remain-reason-modal";

const SCREEN_ID = "subMatConsumeRpt";

type Filters = {
  smtlLoc: string;
  smtlKndTp: string;
  smtlId: string;
  smtlCd: string;
  smtlClrCd: string;
  excludeEmpty: string;
};

const INITIAL_FILTERS: Filters = {
  smtlLoc: "A900",
  smtlKndTp: "S31",
  smtlId: "",
  smtlCd: "",
  smtlClrCd: "",
  excludeEmpty: "Y",
};

type Edit = Partial<Record<string, string>>;

const labelOf = (options: readonly { value: string; label: string }[], code: string) =>
  options.find((o) => o.value === code)?.label ?? code;
const locLabel = (code: string) => labelOf(M30_LOC_OPTIONS, code);
const kndLabel = (code: string) => labelOf(M30_KND_TP_OPTIONS, code);

/** 소모전기일 기본값. 현행처럼 지금보다 7시간 앞 날짜(밤 근무조가 전날로 잡히게)다. */
function shiftToday(): string {
  const d = new Date(Date.now() - 7 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const COST_CENTER_OPTIONS = [
  { value: "APL", label: "APL" },
  { value: "포장", label: "포장" },
];
const FMES_LINE_OPTIONS = [
  { value: "FL01", label: "FCL 1라인" },
  { value: "FL02", label: "FCL 2라인" },
];
const toLabels = (opts: { value: string; label: string }[]) =>
  Object.fromEntries(opts.map((o) => [o.value, o.label]));

/** 체크한 행(locked = "Y")은 편집을 잠근다. */
const unlocked = (row: Record<string, unknown>) => row.locked !== "Y";

type Group = "plating" | "lamina" | "film" | "base";
const groupOf = (knd: string): Group =>
  PLATING_KINDS.includes(knd) ? "plating" : LAMINA_KINDS.includes(knd) ? "lamina" : FILM_KINDS.includes(knd) ? "film" : "base";

/** 품목 묶음·생산필름 여부에 따른 열 정의. 같은 조합은 같은 배열을 돌려준다(열 상태 유지). */
const COLUMN_CACHE = new Map<string, GridColumn[]>();
function columnsFor(group: Group, filmPrd: boolean): GridColumn[] {
  const cacheKey = `${group}:${filmPrd}`;
  const hit = COLUMN_CACHE.get(cacheKey);
  if (hit) return hit;
  const plating = group === "plating";
  const lamina = group === "lamina";
  const cols: GridColumn[] = [
    { key: "smtlClrCd", header: "칼라코드", width: 80, align: "center", hide: plating },
    { key: "smtlKndNm", header: "품목명", width: 100 },
    { key: "smtlSpc", header: "규격", width: 240 },
    { key: "smtlLotNo", header: "LOT번호", width: 120, hide: plating },
    { key: "smtlId", header: "포장ID", width: 95, align: "center" },
    { key: "pstDd", header: "소모전기일", width: 105, align: "center", editable: unlocked },
    numberColumn("curQty", "현재고량", 80),
    numberColumn("prcQty", "선투입량", 80),
    numberColumn("posCsmQty", "최대소모가능량", 105),
    { key: "remCsmQty", header: "소모처리량", width: 90, align: "right", type: "number", editable: unlocked, cellEditor: "number" },
    { key: "curQtyUnt", header: "단위", width: 55, align: "center" },
    { key: "smtlGiglTp", header: "제품구분", width: 85, align: "center", hide: !plating, editable: unlocked, cellEditor: "select", cellEditorValues: GIGL_OPTIONS.map((o) => o.value), cellEditorValueLabels: toLabels(GIGL_OPTIONS) },
    { ...numberColumn("curCnt", "현재고개수", 85), hide: !plating },
    { key: "csmCnt", header: "소모개수", width: 80, align: "right", type: "number", hide: !plating, editable: unlocked, cellEditor: "number" },
    { key: "fmesLineCd", header: "FCL 소모라인", width: 110, align: "center", hide: !filmPrd, editable: unlocked, cellEditor: "select", cellEditorValues: FMES_LINE_OPTIONS.map((o) => o.value), cellEditorValueLabels: toLabels(FMES_LINE_OPTIONS) },
    { key: "csmTopLosQty", header: "Top Loss량", width: 90, align: "right", type: "number", hide: !lamina, editable: unlocked, cellEditor: "number" },
    { key: "csmEndLosQty", header: "End Loss량", width: 90, align: "right", type: "number", hide: !lamina, editable: unlocked, cellEditor: "number" },
    { key: "remark", header: "특기사항", width: 160, hide: !lamina, editable: unlocked },
    { key: "smtlCd", header: "부재료코드", width: 95 },
    { key: "smtlSlpNm", header: "공급업체명", width: 170, hide: plating },
    { ...numberColumn("smtlFlmWth", "필름폭", 70), hide: group !== "lamina" && group !== "film" },
    { key: "smtlLocNm", header: "위치", width: 80, align: "center" },
    { key: "smtlCostCenter", header: "코스트센터", width: 95, align: "center", editable: unlocked, cellEditor: "select", cellEditorValues: COST_CENTER_OPTIONS.map((o) => o.value), cellEditorValueLabels: toLabels(COST_CENTER_OPTIONS) },
    { key: "whsPstDd", header: "입고일", width: 100, align: "center" },
    {
      key: "insRltNm",
      header: "수입검사",
      width: 80,
      align: "center",
      render: (value) => <ToneBadge value={value} tones={{ 합격: "success", 불합격: "danger", 특채: "warning" }} />,
    },
    { key: "smtlChgCmt", header: "잔량사유", width: 160 },
  ];
  COLUMN_CACHE.set(cacheKey, cols);
  return cols;
}

const INS_NAME: Record<string, string> = { "1": "합격", "2": "불합격", "3": "특채" };

function filterRows(rows: readonly M30Row[], f: Filters) {
  return rows.filter(
    (row) =>
      row.smtlLoc === f.smtlLoc &&
      row.smtlKndTp === f.smtlKndTp &&
      includesText(row.smtlId, f.smtlId) &&
      includesText(row.smtlCd, f.smtlCd) &&
      includesText(row.smtlClrCd, f.smtlClrCd) &&
      (f.excludeEmpty !== "Y" || Number(row.curQty) > 0),
  );
}

/** 표본이 있는 「적재위치 · 품목」 조합 — 0건일 때 안내에 쓴다. */
const SAMPLE_COMBOS = [
  ...new Set(M30_CONSUME_REPORT_ROWS.map((r) => `${locLabel(String(r.smtlLoc))}·${kndLabel(String(r.smtlKndTp))}`)),
].join(", ");

export default function SubMatConsumeRptPage() {
  const { showMessage } = useMessage();
  const today = useMemo(shiftToday, []);
  const [filters, setFilters] = useCarryState<Filters>("filters", INITIAL_FILTERS);
  const [applied, setApplied] = useCarryState<Filters>("applied", INITIAL_FILTERS);
  const [edits, setEdits] = useCarryState<Record<string, Edit>>("edits", {});
  const [checked, setChecked] = useCarryState<string[]>("checked", []);
  const [selectedId, setSelectedId] = useCarryState<string | null>("selectedId", null);
  const [jdgCmt, setJdgCmt] = useState("");
  const [qrOpen, setQrOpen] = useState(false);
  const [reasonFor, setReasonFor] = useState<M30Row[] | null>(null);

  const setFilter = (key: keyof Filters, value: string) => setFilters((prev) => ({ ...prev, [key]: value }));

  /** 표본 전체에 화면에서 고친 값을 얹은 것 — 선입선출 검사는 조회 조건 밖 재고도 본다. */
  const allRows = useMemo(
    () =>
      M30_CONSUME_REPORT_ROWS.map((row) => {
        const e = edits[String(row.smtlId)] ?? {};
        const insRlt = e.insRlt ?? String(row.insRlt ?? "");
        return {
          ...row,
          smtlKndNm: kndLabel(String(row.smtlKndTp)),
          smtlLocNm: locLabel(String(row.smtlLoc)),
          pstDd: today,
          ...e,
          insRlt,
          insRltNm: INS_NAME[insRlt] ?? "",
        } as M30Row;
      }),
    [edits, today],
  );

  const checkedSet = useMemo(() => new Set(checked), [checked]);
  const rows = useMemo(
    () => filterRows(allRows, applied).map((row): M30Row => ({ ...row, locked: checkedSet.has(String(row.smtlId)) ? "Y" : "" })),
    [allRows, applied, checkedSet],
  );

  const columns = columnsFor(groupOf(applied.smtlKndTp), M30_FILM_PRD_KINDS.includes(applied.smtlKndTp));
  const saveDisabled = SAVE_DISABLED_LOCS.includes(applied.smtlLoc);

  const handleSearch = useCallback(() => {
    if (!filters.smtlLoc) {
      showMessage({ message: "적재위치는 필수입니다.", alertType: "warning" });
      return;
    }
    if (!filters.smtlKndTp) {
      showMessage({ message: "품목은 필수입니다.", alertType: "warning" });
      return;
    }
    setApplied(filters);
    setEdits({});
    setChecked([]);
    setSelectedId(null);
    if (!filterRows(M30_CONSUME_REPORT_ROWS, filters).length) {
      showMessage({ message: `이 조건의 표본이 없습니다. 표본이 있는 조합: ${SAMPLE_COMBOS}`, toast: true, toastDuration: 8000 });
    }
  }, [filters, showMessage, setApplied, setEdits, setChecked, setSelectedId]);

  const handleCellChange = useCallback(
    ({ rowKey, field, newValue, row }: { rowKey: string | number; field: string; newValue: unknown; row: Record<string, unknown> }) => {
      const value = newValue == null ? "" : String(newValue);
      const patch: Edit = { [field]: value };
      // 도금: 소모개수 × 평균중량 = 소모처리량(현행 onEditCellEvent).
      if (field === "csmCnt") {
        const cnt = Number(value);
        const avg = Number(row.avgQty ?? 0);
        if (cnt > 0 && avg > 0) patch.remCsmQty = String(cnt * avg);
        else if (!cnt) patch.remCsmQty = "";
        else showMessage({ message: "도금부재료의 평균중량이 없습니다", alertType: "warning" });
      }
      setEdits((prev) => ({ ...prev, [String(rowKey)]: { ...prev[String(rowKey)], ...patch } }));
    },
    [setEdits, showMessage],
  );

  /** 체크할 때 검사하고, 통과한 행만 체크로 남긴다. 체크한 행은 편집을 잠근다(현행 onCheckEvent). */
  const handleRowSelect = useCallback(
    (ids: (string | number)[]) => {
      const keep: string[] = [];
      for (const id of ids.map(String)) {
        if (checkedSet.has(id)) {
          keep.push(id);
          continue;
        }
        const row = allRows.find((r) => String(r.smtlId) === id);
        const error = row ? validateCheckedRow(row, today, M30_FILM_PRD_KINDS) : null;
        if (error) showMessage({ message: error, alertType: "warning" });
        else keep.push(id);
      }
      setChecked(keep);
    },
    [allRows, checkedSet, today, showMessage, setChecked],
  );

  /** 마지막 확인 — 검사를 다시 보고 저장 여부를 묻는다. 확인하면 저장하지 않았다고 알린다. */
  const confirmSave = useCallback(
    (targets: M30Row[]) => {
      for (const row of targets) {
        const error = validateCheckedRow(row, today, M30_FILM_PRD_KINDS) ?? validateBeforeSave(row);
        if (error) {
          showMessage({ message: error, alertType: "warning" });
          return;
        }
      }
      showMessage({
        title: "확인",
        message: "입력된 정보를 저장하시겠습니까?",
        alertType: "confirm",
        onConfirm: () => showMessage({ message: SAMPLE_SAVE_MESSAGE, toast: true }),
      });
    },
    [today, showMessage],
  );

  /** 선입선출 2단계: 직전 소모에서 잔량을 남긴 행은 사유(5자 이상)를 받은 뒤 마지막 확인으로 간다. */
  const askRemainReason = useCallback(
    (targets: M30Row[]) => {
      const needs = targets.filter((r) => needsRemainReason(r) && !String(r.smtlChgCmt ?? "").trim());
      if (needs.length) setReasonFor(needs);
      else confirmSave(targets);
    },
    [confirmSave],
  );

  const handleSave = useCallback(() => {
    const targets = rows.filter((r) => checkedSet.has(String(r.smtlId)));
    if (!targets.length) {
      showMessage({ message: "대상을 선택하세요.", alertType: "warning" });
      return;
    }
    // 선입선출 1단계: 같은 칼라·위치에 먼저 들어온 재고가 남아 있으면 확인을 받는다.
    const earlier = targets
      .map((r) => findEarlierStock(r, allRows))
      .filter((v): v is string => v != null);
    if (earlier.length) {
      showMessage({
        title: "잔량 도료 확인",
        message: `${earlier.join(" / ")} 잔량 도료가 있으니 우선 소진 요망`,
        alertType: "confirm",
        onConfirm: () => askRemainReason(targets),
      });
      return;
    }
    askRemainReason(targets);
  }, [rows, allRows, checkedSet, showMessage, askRemainReason]);

  const handleReasonSubmit = useCallback(
    (reason: string) => {
      const targets = reasonFor ?? [];
      setReasonFor(null);
      setEdits((prev) => {
        const next = { ...prev };
        for (const r of targets) next[String(r.smtlId)] = { ...next[String(r.smtlId)], smtlChgCmt: reason };
        return next;
      });
      const ids = new Set(targets.map((r) => String(r.smtlId)));
      const all = rows
        .filter((r) => checkedSet.has(String(r.smtlId)))
        .map((r) => (ids.has(String(r.smtlId)) ? { ...r, smtlChgCmt: reason } : r));
      confirmSave(all);
    },
    [reasonFor, rows, checkedSet, setEdits, confirmSave],
  );

  /** 특채판정(현행 insJudg): 고른 행이 수입검사 불합격이면 화면에서만 특채로 바꾼다. */
  const handleInsJudg = useCallback(() => {
    const row = rows.find((r) => String(r.smtlId) === selectedId);
    if (!row) {
      showMessage({ message: "선택된 포장 ID가 없습니다.", alertType: "warning" });
      return;
    }
    if (!INS_CHECK_KINDS.includes(String(row.smtlKndTp))) {
      showMessage({ message: "특채판정 대상 품목이 아닙니다.(PCM도료/Ink/Clear)", alertType: "warning" });
      return;
    }
    if (!jdgCmt.trim()) {
      showMessage({ message: "특채사유를 입력해주세요.", alertType: "warning" });
      return;
    }
    const smtlId = String(row.smtlId);
    showMessage({
      title: "확인",
      message: `포장ID [ ${smtlId}] 특채 판정 하시겠습니까?`,
      alertType: "confirm",
      onConfirm: () => {
        if (row.insRlt !== "2") {
          showMessage({ message: `포장ID [ ${smtlId} ]는 수입검사 불합격 판정이 아니여서 특채판정 할 수 없습니다.`, alertType: "info" });
          return;
        }
        setEdits((prev) => ({ ...prev, [smtlId]: { ...prev[smtlId], insRlt: "3" } }));
        setJdgCmt("");
        showMessage({ message: `${SAMPLE_SAVE_MESSAGE} 화면에서만 [ ${smtlId} ] 를 특채로 바꿨습니다.`, toast: true });
      },
    });
  }, [rows, selectedId, jdgCmt, showMessage, setEdits]);

  const handleRowClick = useCallback((row: Record<string, unknown>) => setSelectedId(String(row.smtlId)), [setSelectedId]);

  return (
    <PageLayout
      title="소모보고"
      breadcrumb="부재료관리 > 소모보고"
      screenId={SCREEN_ID}
      buttons={[
        { id: "btn_search", label: "조회", type: "primary", onClick: handleSearch, action: "search" },
        { id: "btn_qr", label: "바코드 소모", type: "light", onClick: () => setQrOpen(true) },
        { id: "btn_save", label: "저장", type: "save", onClick: handleSave, disabled: saveDisabled, action: "save" },
      ]}
    >
      <SampleNotice />
      <SearchArea onSearch={handleSearch}>
        <SearchField
          label="적재위치"
          name="SMTL_LOC"
          type="select"
          options={M30_LOC_OPTIONS}
          value={filters.smtlLoc}
          onChange={(v) => setFilter("smtlLoc", v)}
        />
        <SearchField
          label="품목"
          name="SMTL_KND_TP"
          type="select"
          options={M30_KND_TP_OPTIONS}
          value={filters.smtlKndTp}
          onChange={(v) => setFilter("smtlKndTp", v)}
        />
        <SearchField label="포장ID" name="SMTL_ID" value={filters.smtlId} onChange={(v) => setFilter("smtlId", v.toUpperCase())} />
        <SearchField label="자재코드" name="SMTL_CD" value={filters.smtlCd} onChange={(v) => setFilter("smtlCd", v.toUpperCase())} />
        <SearchField label="칼라코드" name="SMTL_CLR_CD" value={filters.smtlClrCd} onChange={(v) => setFilter("smtlClrCd", v.toUpperCase())} />
        <SearchField label="재고없음제외" defaultKey="excludeEmpty" value={filters.excludeEmpty} onChange={(v) => setFilter("excludeEmpty", v)}>
          <Checkbox
            checked={filters.excludeEmpty === "Y"}
            onChange={(c) => setFilter("excludeEmpty", c ? "Y" : "")}
            aria-label="재고없음제외"
          />
        </SearchField>
      </SearchArea>

      <ContentBody root>
        <ContentPanel>
          <GridPanel
            title="소모 대상"
            count={rows.length}
            titleExtra={
              <span>
                체크 {checked.length}건{saveDisabled ? " · 이 적재위치는 저장할 수 없습니다" : ""}
              </span>
            }
            headerExtra={
              <span style={{ display: "inline-flex", alignItems: "center", gap: "var(--spacing-xs)" }}>
                <Input value={jdgCmt} onChange={setJdgCmt} placeholder="특채사유" aria-label="특채사유" style={{ width: 200 }} />
                <Button onClick={handleInsJudg}>특채판정</Button>
              </span>
            }
          >
            <AgDataGrid
              columns={columns}
              data={rows}
              rowKey="smtlId"
              columnSizing="fixed"
              selectable
              multiSelect
              selectedRows={checked}
              onRowSelect={handleRowSelect}
              highlightedRowKey={selectedId}
              onRowClick={handleRowClick}
              singleClickEdit
              onCellValueChanged={handleCellChange}
            />
          </GridPanel>
        </ContentPanel>
      </ContentBody>

      <QrConsumeModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        rows={allRows}
        labelOfLoc={locLabel}
        labelOfKnd={kndLabel}
        today={today}
      />
      <RemainReasonModal
        targets={reasonFor}
        onCancel={() => setReasonFor(null)}
        onSubmit={handleReasonSubmit}
      />
    </PageLayout>
  );
}
