"use client";

/**
 * codeItemEdit — 코드 편집(TSK-06-03, 카테고리 편집 TSK-06-04 를 합침 D-101). 정본:
 * docs/mdm/screens/codeItemEdit/codeItemEdit_기능설계서.md, design.md §6.8.
 *
 * 마스터 코드 하나의 버전 V 모습을 [코드]·[트리]·[카테고리] 탭과 오른쪽 카테고리 미리보기로 보인다. DRAFT(소유자·편집
 * 가능)에서는 코드 행을 추가·수정·삭제·되돌리고 카테고리(REGEX·TABLE)·소속을 편집하며, RELEASED 에서는 이름·약칭·순서·
 * 설명만 경미 수정한다. [저장] 은 하나다 — 코드 행·카테고리·소속 세 그리드를 codeItemEdit `save` 한 번으로 보낸다. 저장
 * 판정(저장 검사)은 서버가 하고, 거부되면 같은 세 그리드로 validate 를 불러 코드 행 이슈는 그리드에, 카테고리 이슈는
 * 카테고리 탭에 보인다. 카테고리 조회·REGEX 미리보기는 codeCateEdit 서비스 그대로다(cate/). 트리·콤보는 시뮬레이터
 * 규칙의 FE 순수 함수다(D9). OBJECT_ID = screenId = BPMN process id = 'codeItemEdit'.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { IconAlertCircle } from "@tabler/icons-react";
import { Badge, Button, Checkbox, Select } from "@dk-oasis/shared/form";
import { AgDataGrid, GridBadge, GridPanel, type GridColumn } from "@dk-oasis/shared/grid";
import {
  ContentBody, ContentPanel, ErrorModal, SearchArea, SearchField, canDoButton, useUserButtonRbac,
} from "@dk-oasis/shared/layout";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { Tabs } from "@dk-oasis/shared/tabs";
import { Tree } from "@dk-oasis/shared/tree";
import "@dk-oasis/shared/tree.css";
import { IdPicker, MdmPageLayout, VersionStatusBadge, peekMdmPageParams, useMdmPageParams, type IdPickRow } from "@/shell";
import {
  patchRow, previewCategory, revertRow, saveAll, searchCodes, validateAll, viewCode, type SaveChanges,
} from "./api";
import { allNodeValues, buildCodeTree, LVL_KEYS, toTreeItems, type HierRow } from "@/hier-tree";
import {
  addRow, changesOf, filterByNode, isCellEditable, isFixedRow, pathOf, removeRow, reorderRows, toEditRows, undoLocal,
  type EditRow, type ServerRow,
} from "./grid-state";
import { useEditRows } from "./useEditRows";
import { PatchPanel, type PatchValues } from "./components/PatchPanel";
import { PreviewPanel, type PreviewMode } from "./components/PreviewPanel";
import { hint, issueText, struck, toolbar } from "./components/styles";
import { CategoryTab } from "./cate/CategoryTab";
import { useCategoryEdit } from "./cate/useCategoryEdit";
import type { Issue, PreviewResult, ViewResult } from "./types";

const SCREEN_ID = "codeItemEdit";
const COMPONENT_PATH = "dmc/codeItemEdit";
const EMPTY_TEXT = "보일 코드가 없습니다";
/** 마스터 코드 고르기 후보 건수 — 서버 search 는 한도 없이 주므로 화면에서 자른다(룰·세트 고르기와 같은 20건). */
const CODE_PICK_LIMIT = 20;

/** 마스터 코드 고르기 — 서버 search(ID·이름 부분 일치)를 `IdPicker` 줄로 바꾼다. */
async function searchCodePicks(keyword: string): Promise<IdPickRow[]> {
  const out = await searchCodes(keyword);
  return (out.codes ?? []).slice(0, CODE_PICK_LIMIT).map((c) => ({
    id: c.maruCodeId, name: c.maruCodeName, external: c.sourceKind !== "MDM", status: c.status,
  }));
}

type Tab = "grid" | "tree";
type RightTab = "cateEdit" | "codeTest";

/** 탭 이름 — 저장 검사 이슈가 있으면 옆에 경고 아이콘. */
function tabLabel(testId: string, text: string, hasIssue = false): ReactNode {
  return (
    <span data-testid={testId} style={{ display: "inline-flex", alignItems: "center", gap: "var(--spacing-xs)" }}>
      {text}
      {hasIssue && (
        <span data-testid={`${testId}-issue`} title="저장 검사 이슈가 있습니다" style={{ display: "inline-flex" }}>
          <IconAlertCircle size={14} color="var(--color-danger)" />
        </span>
      )}
    </span>
  );
}

const blank = (v: unknown) => v === null || v === undefined || v === "";
const same = (a: unknown, b: unknown) => (blank(a) ? "" : String(a)) === (blank(b) ? "" : String(b));

/** 고정 값 표시 설명 — 「고정」 배지와 꺼진 [삭제] 에 쓴다. */
const FIXED_TITLE = "고정 값: 프로그램이 쓰는 값이라 뺄 수 없습니다(이름은 바꿀 수 있습니다)";

function badgeOf(row: EditRow): { label: string; bg: string; color: string } | null {
  const local = row.__local;
  const change = row.change as string | undefined;
  if (local === "deleted" || change === "REMOVED") {
    return { label: "삭제", bg: "var(--color-danger-soft)", color: "var(--color-danger)" };
  }
  if (local === "new" || change === "ADDED") {
    return { label: "추가", bg: "var(--color-success-soft)", color: "var(--color-success)" };
  }
  if (local === "edited" || change === "CHANGED") {
    return { label: "수정", bg: "var(--color-warning-soft)", color: "var(--color-warning)" };
  }
  return null;
}

export default function CodeItemEditPage({ tabId }: { tabId?: string }) {
  const rbac = useUserButtonRbac();
  const canSave = canDoButton(rbac, SCREEN_ID, "save");
  const canValidate = canDoButton(rbac, SCREEN_ID, "validate");
  const canRestore = canDoButton(rbac, SCREEN_ID, "restore");
  const canExecute = canDoButton(rbac, SCREEN_ID, "execute");
  const { showMessage } = useMessage();

  const [maruCodeId, setMaruCodeId] = useState("");
  const [view, setView] = useState<ViewResult | null>(null);
  const { rows, setRows, editCellNow } = useEditRows();
  const [issues, setIssues] = useState<Record<string, Issue[]>>({});
  const [showClosed, setShowClosed] = useState(false);
  /** 다른 화면이 마스터 코드를 넘겨 열었으면 조회 기본값이 그 코드를 덮지 않게 끈다. */
  const [handedOff] = useState(() => !!peekMdmPageParams(COMPONENT_PATH)?.maruCodeId);
  const [tab, setTab] = useState<Tab>("grid");
  const [rightTab, setRightTab] = useState<RightTab>("cateEdit");
  const [expanded, setExpanded] = useState<string[]>([]);
  const [treeSel, setTreeSel] = useState<string | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [cateId, setCateId] = useState("");
  const [previewMode, setPreviewMode] = useState<PreviewMode>("combo");
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const selected = view?.selected ?? null;
  const header = view?.header ?? null;
  const lvlCnt = header?.lvlCnt ?? 0;
  const attrLabels = useMemo(() => header?.attrLabels ?? [], [header]);
  const editable = !!selected?.editable;
  const patchable = !!selected?.patchable;
  const fail = (e: unknown) => setErrorMessage(e instanceof Error ? e.message : String(e));
  const cate = useCategoryEdit({ maruCodeId, ver: selected?.ver ?? null, codeRows: rows });
  const { load: loadCategories, reset: resetCategories, setIssues: setCateIssues } = cate;

  // 합친 저장의 세 그리드 — 저장 버튼 활성도 이것으로 판정해 보낼 것과 어긋나지 않게 한다.
  const saveChanges = useMemo<SaveChanges>(
    () => ({ rows: changesOf(rows), ...cate.changes }),
    [rows, cate.changes],
  );
  const dirty = saveChanges.rows.length + saveChanges.categories.length + saveChanges.members.length > 0;
  // 코드 그리드 __action 칸(handleRevert 포함)은 성능 때문에 columns useMemo 가 cate 변화로는 다시 그리지 않는다
  // (아래 columns useMemo 주석 참고) — 그 안의 stale 클로저가 최신 카테고리 편집 여부를 보도록 ref 로 읽는다.
  const cateChangesRef = useRef(cate.changes);
  cateChangesRef.current = cate.changes;

  // ── 조회 ──
  // 요청 순번(Local-Rules §11·§15). loadSeq — view, 다른 코드·버전으로 옮긴 뒤 늦게 온 옛 view 가 그리드·버전 Select 를
  // 덮지 않게. selectSeq — 고른 마스터 코드·버전이 바뀐 횟수, 쓰기·검사 응답을 기다리는 사이 바뀌었으면 옛 코드·버전으로
  // 다시 부르거나 이슈를 붙이지 않는다. 마스터 코드는 조회칸의 고르기(`IdPicker`)가 그때그때 서버에서 찾는다.
  const loadSeq = useRef(0);
  const selectSeq = useRef(0);
  const load = useCallback(async (id: string, ver?: string | null, keepKey?: string | null) => {
    if (!id) return;
    const seq = ++loadSeq.current;
    setBusy(true);
    try {
      const out = await viewCode(id, ver);
      if (seq !== loadSeq.current) return;
      const editRows = toEditRows(out.rows ?? []);
      setView(out);
      setRows(editRows);
      setIssues({});
      setFilter(null);
      setTreeSel(null);
      setSelectedKey(keepKey ?? null);
      setExpanded(allNodeValues(buildCodeTree(out.rows ?? [])));
      const cates = out.categories ?? [];
      setCateId((prev) => (cates.some((c) => c.cateId === prev) ? prev
        : cates.find((c) => c.cateId === "BASE")?.cateId ?? cates[0]?.cateId ?? ""));
      // 카테고리는 코드 view 가 고른 버전으로 따로 읽는다 — 실패해도 코드 탭은 그대로 쓴다(카테고리 탭에 안내).
      await loadCategories(id, out.selected?.ver ?? null);
    } catch (e) {
      if (seq === loadSeq.current) fail(e);
    } finally {
      if (seq === loadSeq.current) setBusy(false);
    }
  }, [loadCategories]);

  // 결과는 [코드 테스트] 탭만 쓴다 — 그 탭이 보일 때만 부른다. 다른 탭에 있는 동안 조회 기준(view·코드·카테고리)이
  // 바뀌었으면 탭에 돌아올 때 한 번 부르고, 그대로면 앞 결과를 그대로 보여 준다(탭을 오갈 때마다 다시 부르지 않는다).
  const previewFor = useRef<{ view: unknown; maruCodeId: string | null; cateId: string | null } | null>(null);
  useEffect(() => {
    const ver = view?.selected?.ver;
    if (!maruCodeId || !ver || !cateId) {
      previewFor.current = null;
      setPreview(null);
      return;
    }
    if (rightTab !== "codeTest") return;
    const last = previewFor.current;
    if (last && last.view === view && last.maruCodeId === maruCodeId && last.cateId === cateId) return;
    previewFor.current = { view, maruCodeId, cateId };
    let live = true;
    let done = false;
    previewCategory(maruCodeId, ver, cateId)
      .then((out) => { if (live) setPreview(out); })
      .catch(() => { if (live) setPreview(null); })
      .finally(() => { done = true; });
    return () => {
      live = false;
      // 응답 전에 조회 기준이 바뀌거나 탭을 떠나면 이번 호출은 버려진다 — 다음에 다시 부르게 기준을 지운다.
      if (!done) previewFor.current = null;
    };
  }, [view, maruCodeId, cateId, rightTab]);

  // 마스터 코드 화면이 [코드 편집]으로 넘긴 마스터 코드·버전(openMdmPage)을 받는다(§6.10). RELEASED 도 열린다(읽기 전용).
  useMdmPageParams(COMPONENT_PATH, tabId, (params) => {
    if (!params.maruCodeId) return;
    selectSeq.current++;
    setMaruCodeId(params.maruCodeId);
    void load(params.maruCodeId, params.ver ?? null);
  });

  const chooseVer = (ver: string) => {
    // 조회 기본값이 코드를 고르기 전이나 같은 버전으로 불러도 다시 읽지 않는다.
    if (!maruCodeId || ver === (selected?.ver ?? "")) return;
    selectSeq.current++;
    void load(maruCodeId, ver);
  };

  const chooseCode = (id: string) => {
    selectSeq.current++;
    setMaruCodeId(id);
    if (id) void load(id);
    else {
      loadSeq.current++;
      setView(null);
      resetCategories();
    }
  };

  // ── 검사·저장·되돌리기 ──
  // 세 그리드를 인자로 받는다 — 셀 편집 직후에는 아직 state 에 없는 새 행으로 검사해야 한다.
  const runValidate = useCallback(async (changes: SaveChanges) => {
    const ver = view?.selected?.ver;
    if (!ver || !canValidate) return;
    const origin = selectSeq.current;
    try {
      const out = await validateAll(maruCodeId, ver, changes);
      if (origin !== selectSeq.current) return; // 그사이 다른 코드를 골랐다 — 옛 코드의 이슈를 새 그리드에 붙이지 않는다
      const map: Record<string, Issue[]> = {};
      for (const i of out.issues ?? []) {
        const key = i.itemKey ?? "";
        (map[key] ??= []).push(i);
      }
      // 비었는데 또 비었으면 새 `{}` 로 갈아끼우지 않는다 — columns(deps: issues)가 매번 다시 만들어진다.
      setIssues((prev) => (Object.keys(prev).length === 0 && Object.keys(map).length === 0 ? prev : map));
      setCateIssues(out.cateIssues ?? []);
    } catch {
      // 미리 보기 검사는 저장을 막지 않는다 — 판정은 save 가 한다.
    }
  }, [view, maruCodeId, canValidate, setCateIssues]);

  const handleSave = async () => {
    if (!selected) return;
    if (!dirty) {
      setErrorMessage("저장할 변경이 없습니다");
      return;
    }
    const origin = selectSeq.current;
    setBusy(true);
    try {
      await saveAll(maruCodeId, selected.ver, selected.rowVersion, saveChanges);
      showMessage({ message: "저장했습니다", alertType: "info", toast: true });
      // 응답을 기다리는 사이 다른 코드를 골랐으면 옛 코드로 다시 부르지 않는다 — 새 코드의 view 를 덮는다.
      if (origin === selectSeq.current) await load(maruCodeId, selected.ver);
    } catch (e) {
      fail(e);
      if (origin === selectSeq.current) await runValidate(saveChanges);
    } finally {
      setBusy(false);
    }
  };

  const revertNow = async (code: string) => {
    if (!selected) return;
    const origin = selectSeq.current;
    setBusy(true);
    try {
      await revertRow(maruCodeId, selected.ver, selected.rowVersion, code);
      showMessage({ message: "되돌렸습니다", alertType: "info", toast: true });
      if (origin === selectSeq.current) await load(maruCodeId, selected.ver);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  // 되돌리기는 코드 전체를 다시 조회해(load → loadCategories) 카테고리 탭의 저장 안 한 편집(카테고리·소속)이 함께
  // 사라진다. 남겨 얹는 대신(§ 결함 2, 재조회한 서버 값 위에 편집을 다시 얹는 방식은 하지 않기로 함) 버릴 편집이 있으면
  // 먼저 확인을 받는다 — 기존 화면의 확인 모달(handleDelete 와 같은 showMessage alertType="confirm")을 그대로 쓴다.
  const handleRevert = async (code: string) => {
    if (!selected) return;
    const { categories, members } = cateChangesRef.current;
    const hasCateEdits = categories.length > 0 || members.length > 0;
    if (!hasCateEdits) {
      await revertNow(code);
      return;
    }
    showMessage({
      title: "확인",
      message: "저장하지 않은 카테고리 편집이 있습니다. 되돌리면 함께 사라집니다. 계속할까요?",
      alertType: "confirm",
      onConfirm: () => void revertNow(code),
    });
  };

  const handleDelete = (row: EditRow) => {
    const cates = (row.tableCategories as string[] | undefined) ?? [];
    const apply = () => setRows((rs) => removeRow(rs, row.__key));
    if (cates.length > 0) {
      showMessage({
        title: "확인", message: `카테고리 ${cates.length}개에서 함께 빠집니다. 삭제할까요?`, alertType: "confirm", onConfirm: apply,
      });
      return;
    }
    apply();
  };

  const handlePatch = async (values: PatchValues) => {
    const row = rows.find((r) => r.__key === selectedKey)?.__server;
    if (!row || !selected) return;
    const origin = selectSeq.current;
    setBusy(true);
    try {
      await patchRow({
        maruCodeId, code: row.code, fromVer: row.fromVer, name: values.name || null,
        alterName: values.alterName || null, seq: values.seq.trim() === "" ? null : Number(values.seq),
        description: values.description || null,
      });
      showMessage({ message: "경미 수정했습니다", alertType: "info", toast: true });
      if (origin === selectSeq.current) await load(maruCodeId, selected.ver, row.code);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = () => {
    const defaults: Record<string, unknown> = {};
    if (filter) pathOf(filter, rows).forEach((v, i) => { if (i < LVL_KEYS.length) defaults[LVL_KEYS[i]] = v; });
    setRows((rs) => addRow(rs, defaults));
  };

  // ── 그리드 ──
  const closedRows = useMemo<EditRow[]>(() => (view?.closed ?? []).map((r: ServerRow) => ({
    ...r, __key: `__closed_${r.code}`, __local: "none", __server: null, __closed: true,
  })), [view]);
  // 변경·동작 칸은 값 없이 행 상태로 그린다. 상태를 그 칸 값으로 실어야 ag-grid 가 행 갱신 때 두 칸을 다시 그린다
  // (값이 그대로인 칸은 다시 그리지 않아 [취소]·"삭제" 배지가 저장 전에 안 보였다).
  // 행 객체는 원본 행(상태 `rows`·`closedRows` 의 객체) 하나당 복제본 하나를 재사용한다 — 편집된 행만 새 객체가 되어
  // ag-grid 가 나머지 행을 다시 그리지 않는다. 복제본이라 ag-grid 가 편집 값을 넘겨받은 행 객체에 직접 써도 상태 원본은
  // 오염되지 않고(취소해도 원래 값), 편집하면 원본 행이 새 객체로 바뀌므로 값을 쓴 복제본은 다시 쓰이지 않는다.
  const rowClones = useRef(new WeakMap<EditRow, Record<string, unknown>>());
  const visibleRows = useMemo(() => [
    ...filterByNode(rows, filter),
    ...(showClosed ? filterByNode(closedRows, filter) : []),
  ].map((r) => {
    const cached = rowClones.current.get(r);
    if (cached) return cached;
    const state = `${r.__local}|${String(r.change ?? "")}`;
    const clone = { ...r, __change: state, __action: state };
    // 닫힌 행은 편집해도 원본 행이 바뀌지 않는다 — 복제본을 다시 쓰면 ag-grid 가 써 넣은 값이 남으므로 매번 새로 만든다.
    if (!r.__closed) rowClones.current.set(r, clone);
    return clone;
  }), [rows, closedRows, filter, showClosed]);

  const columns = useMemo<GridColumn[]>(() => {
    const cell = (key: string, header: string, width: number, extra: Partial<GridColumn> = {}): GridColumn => ({
      key, header, width,
      editable: (row) => isCellEditable(editable, row as EditRow, key),
      render: (value, row) => {
        if (row.__closed) return <span style={{ color: "var(--color-text-disabled)" }}>{String(value ?? "")}</span>;
        const prev = (row.prev as Record<string, unknown> | null | undefined)?.[key];
        if (row.change === "CHANGED" && row.__local !== "new" && prev !== undefined && !same(prev, value)) {
          return <><span style={struck}>{String(prev ?? "")}</span>{String(value ?? "")}</>;
        }
        return String(value ?? "");
      },
      ...extra,
    });
    const cols: GridColumn[] = [
      {
        key: "__drag", header: "", meta: false, width: 40, tooltip: false,
      },
      cell("code", "코드", 150, { meta: false }),
      cell("name", "이름", 160, { meta: false }),
      cell("alterName", "약칭", 110, { hideable: true }),
      cell("seq", "순서", 70, { meta: false, align: "right", cellEditor: "number" }),
      ...LVL_KEYS.slice(0, lvlCnt).map((k, i) => cell(k, `${i + 1}차`, 120)),
      ...attrLabels.map((a) => cell(`attr${String(a.no).padStart(2, "0")}`, a.label, 120)),
      cell("description", "설명", 180, { meta: false, hideable: true }),
      {
        key: "__change", header: "변경", meta: false, width: 220, tooltip: false, hideable: false,
        render: (_v, row) => {
          const r = row as EditRow;
          const badge = badgeOf(r);
          const rowIssues = issues[r.code] ?? [];
          return (
            <span>
              {isFixedRow(r) && <GridBadge label="고정" title={FIXED_TITLE} strong />}
              {badge && <GridBadge label={badge.label} bg={badge.bg} color={badge.color} />}
              {rowIssues.length > 0 && (
                <span data-testid={`code-row-issue-${r.code}`} style={issueText}
                  title={rowIssues.map((i) => i.code).join(", ")}>
                  {rowIssues.map((i) => i.message).join(" · ")}
                </span>
              )}
            </span>
          );
        },
      },
    ];
    if (editable) {
      cols.push({
        key: "__action", header: "동작", meta: false, width: 110, align: "center", tooltip: false, hideable: false,
        render: (_v, row) => {
          const r = row as EditRow;
          if (r.__closed) {
            return canRestore ? <Button size="mini" onClick={() => void handleRevert(r.code)}>되돌리기</Button> : null;
          }
          if (r.__local !== "none") {
            return <Button size="mini" onClick={() => setRows((rs) => undoLocal(rs, r.__key))}>취소</Button>;
          }
          // 고정 값(V16)은 빼지 못한다 — 이 DRAFT 에서 넣은 행의 되돌리기(행이 빠진다)와 [삭제] 를 끈다.
          const fixed = isFixedRow(r);
          if (r.change === "ADDED" || r.change === "CHANGED") {
            if (!canRestore) return null;
            const removes = r.change === "ADDED" && fixed;
            return (
              <Button size="mini" disabled={removes} title={removes ? FIXED_TITLE : undefined}
                onClick={() => void handleRevert(r.code)}>되돌리기</Button>
            );
          }
          return (
            <Button size="mini" disabled={fixed} title={fixed ? FIXED_TITLE : undefined}
              onClick={() => handleDelete(r)}>삭제</Button>
          );
        },
      });
    }
    return cols;
    // 핸들러는 렌더마다 새로 만들어지지만 열 모양은 아래 값에만 달려 있다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, lvlCnt, attrLabels, issues, canRestore, selected]);

  // ── 트리 ──
  // 트리는 [트리] 탭과 거르기 칩(filterIsGroup)만 쓴다 — 코드 탭에서 거르기가 없을 때는 편집마다 다시 계산하지 않는다.
  const needTree = tab === "tree" || filter !== null;
  const treeNodes = useMemo(() => !needTree ? [] : buildCodeTree(rows.filter((r) => r.__local !== "deleted" && r.code !== "")
    .map((r): HierRow => {
      const h: HierRow = { code: r.code, name: blank(r.name) ? null : String(r.name), seq: blank(r.seq) ? null : Number(r.seq) };
      for (const k of LVL_KEYS) h[k] = blank(r[k]) ? null : String(r[k]);
      return h;
    })), [rows, needTree]);
  const treeItems = useMemo(() => toTreeItems(treeNodes), [treeNodes]);
  const filterIsGroup = useMemo(() => {
    if (!filter) return false;
    const find = (ns: typeof treeNodes): boolean => ns.some((n) => (n.value === filter ? n.children.length > 0 : find(n.children)));
    return find(treeNodes);
  }, [filter, treeNodes]);

  const patchRowValue = useMemo(() => rows.find((r) => r.__key === selectedKey)?.__server ?? null, [rows, selectedKey]);
  const versions = view?.versions ?? [];
  const codeHasIssue = Object.values(issues).some((l) => l.length > 0);
  const cateHasIssue = cate.otherIssues.length > 0 || Object.keys(cate.issuesByCate).length > 0;

  return (
    <MdmPageLayout
      group="dmc"
      screenId={SCREEN_ID}
      title="코드 편집"
      buttons={[
        {
          id: "btn_view", label: "조회", type: "primary", action: "view", disabled: busy || !maruCodeId,
          onClick: () => void load(maruCodeId, selected?.ver),
        },
        ...(editable ? [{
          id: "btn_save", label: "저장", type: "save" as const, action: "save", disabled: busy || !dirty,
          onClick: () => void handleSave(),
        }] : []),
      ]}
    >
      <SearchArea onSearch={() => void load(maruCodeId, selected?.ver)} defaults={!handedOff}>
        <SearchField label="마스터 코드" defaultKey="maruCodeId" className="span-2" value={maruCodeId} onChange={chooseCode}>
          <IdPicker placeholder="코드 ID·코드명" noun="마스터 코드" testId="code-pick" search={searchCodePicks}
            limit={CODE_PICK_LIMIT} currentId={header?.maruCodeId ?? null} onPick={chooseCode} onError={(message) => setErrorMessage(message)} inputWidth={150} />
          {header && (
            <span data-testid="code-current" style={{ fontWeight: 600, whiteSpace: "nowrap" }}>
              {`${header.maruCodeId} ${header.maruCodeName}`}
            </span>
          )}
          {header?.protectedCode && (
            <Badge label="보호" tone="warning" testId="code-protected" title="보호 코드: 프로그램이 쓰는 코드라 삭제·폐기할 수 없습니다" />
          )}
        </SearchField>
        <SearchField label="버전" defaultKey="ver" type="select" value={selected?.ver ?? ""} onChange={chooseVer}
          options={versions.map((v) => ({ value: v.ver, label: `${v.display} ${v.status}` }))}>
          <Select data-testid="code-ver-select" value={selected?.ver ?? ""} disabled={versions.length === 0}
            options={versions.map((v) => ({ value: v.ver, label: `${v.display} ${v.status}` }))}
            onChange={chooseVer} />
        </SearchField>
        <SearchField label="닫힌 코드" defaultKey="showClosed" type="select" value={showClosed ? "Y" : "N"} onChange={(v) => setShowClosed(v === "Y")}
          options={[{ value: "N", label: "숨김" }, { value: "Y", label: "보기" }]}>
          <span data-testid="code-closed-toggle">
            <Checkbox label="닫힌 코드 보기" checked={showClosed} onChange={setShowClosed} />
          </span>
        </SearchField>
      </SearchArea>

      {selected && (
        <div style={toolbar}>
          <VersionStatusBadge status={selected.status}
            applyFrom={versions.find((v) => v.ver === selected.ver)?.applyFrom ?? null} />
          <span style={hint}>
            {editable ? `편집 가능 · 소유자 ${selected.ownerId ?? ""}` : "읽기 전용 · diff 보기"}
          </span>
          <span style={hint} data-testid="code-row-version">{`row_version = ${selected.rowVersion}`}</span>
          {selected.warning === "MULTIPLE_UNAPPLIED" && (
            <span style={issueText}>미적용 버전이 2개입니다. 하나를 삭제하세요</span>
          )}
          {header?.sourceKind === "EXTERNAL" && <span style={hint}>원천이 EXTERNAL 이라 조회 전용입니다</span>}
        </div>
      )}

      <ContentBody root resizable storageKey="mdm.dmc.codeItemEdit">
        <ContentPanel>
          <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
            <Tabs activeKey={tab} onChange={(k) => setTab(k as Tab)} items={[
              { key: "grid", label: tabLabel("code-tab-grid", "코드", codeHasIssue) },
              { key: "tree", label: tabLabel("code-tab-tree", "트리") },
            ]} />
            {tab === "grid" && (
              <div data-testid="code-grid" style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
                <div style={{ flex: 1, minHeight: 0 }}>
                  <GridPanel
                    title="코드"
                    count={visibleRows.length}
                    titleExtra={filter ? (
                      <span data-testid="code-filter-chip" style={{ display: "inline-flex", gap: "var(--spacing-xs)" }}>
                        <GridBadge label={filterIsGroup ? `${filter} 아래` : `${filter}만`} strong />
                        <Button data-testid="code-filter-clear" size="mini" onClick={() => setFilter(null)}>
                          ✕ 거르기 풀기
                        </Button>
                      </span>
                    ) : undefined}
                    headerExtra={editable && canSave ? (
                      // 빈 행을 그리드에만 더한다(서버 호출 없음 — 저장은 [저장] 이 따로). 그래서 AI 도 확인 없이 누른다(13g B2).
                      <Button aiPress="direct" data-testid="code-add" size="sm" disabled={busy} onClick={handleAdd}>코드 추가</Button>
                    ) : undefined}
                  >
                    <AgDataGrid gridId="codeItems"
                      columns={columns}
                      data={visibleRows}
                      rowKey="__key"
                      singleClickEdit
                      stopEditingWhenCellsLoseFocus
                      highlightedRowKey={selectedKey}
                      rowDragField="__drag"
                      isRowDraggable={(row) => !row.__closed}
                      onRowOrderChange={(orderedKeys) => setRows((rs) => reorderRows(rs, orderedKeys.map(String)))}
                      onRowClick={(row) => {
                        // 행 커서 — 클릭이랑 ↑/↓ 가 이걸 바꾼다(shared AgDataGrid 가 키를 가로챈다).
                        // 옛엔 DRAFT 에서 안 움직였다: 선택이 바뀌면 그리드가 다시 그려져 한 번 클릭 편집 시작과
                        // 겹친다고(E2E T4). shared 래퍼가 그 재그리기를 편집 종료로 미루도록 고쳐서(E2E T4 이후)
                        // 더 이상 겹치지 않는다 — 이제 언제든 커서를 옮긴다.
                        // 경미 수정 패널은 `patchable` 로 따로 가린다(여기서 옮겨도 패널은 안 열린다).
                        setSelectedKey(String(row.__key));
                      }}
                      onCellValueChanged={({ rowKey, field, newValue }) => {
                        // 칸이 한꺼번에 여러 개 와도 앞 편집이 사라지지 않게 최신 행에 얹는다(13g B1).
                        const next = editCellNow(String(rowKey), field, newValue);
                        if (field.startsWith("lvl") || field === "code") void runValidate({ ...saveChanges, rows: changesOf(next) });
                      }}
                      getRowClassExtra={(row) => (row.__closed ? "code-item-edit__row--closed" : undefined)}
                      loading={busy}
                      loadingMessage="조회 중..."
                      emptyMessage={EMPTY_TEXT}
                      emptyTestId="code-grid-empty"
                    />
                  </GridPanel>
                </div>
              </div>
            )}
            {tab === "tree" && (
              <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "var(--spacing-sm)" }}>
                <div style={toolbar}>
                  <Button data-testid="code-tree-to-grid" size="sm" disabled={!treeSel}
                    onClick={() => { setFilter(treeSel); setTab("grid"); }}>
                    이 노드로 편집
                  </Button>
                  <Button size="sm" onClick={() => setExpanded(allNodeValues(treeNodes))}>모두 펴기</Button>
                  <Button size="sm" onClick={() => setExpanded([])}>모두 접기</Button>
                </div>
                {lvlCnt === 0 && <p style={hint}>계층을 쓰지 않는 마스터 코드라 모든 코드가 한 단계에 순서(seq)대로 보입니다.</p>}
                <div data-testid="code-tree">
                  <Tree items={treeItems} expandedItems={expanded} selectedItems={treeSel ? [treeSel] : []}
                    onExpandedItemsChange={(_e, next) => setExpanded(next.map(String))}
                    onSelectedItemsChange={(_e, id) => setTreeSel(id)} />
                </div>
              </div>
            )}

          </div>
        </ContentPanel>

        <ContentBody direction="column" width="34%" resizable storageKey="mdm.dmc.codeItemEdit.right">
          <ContentPanel>
            <Tabs activeKey={rightTab} onChange={(k) => setRightTab(k as RightTab)} items={[
              { key: "cateEdit", label: tabLabel("code-right-tab-cate", "카테고리 편집", cateHasIssue) },
              { key: "codeTest", label: tabLabel("code-right-tab-test", "코드 테스트") },
            ]} />
            {rightTab === "cateEdit" && (
              <CategoryTab cate={cate} loaded={!!view && !!selected} editable={editable} canEdit={canSave}
                lvlCnt={lvlCnt} attrLabels={attrLabels}
                rowVersion={selected?.rowVersion ?? null} />
            )}
            {rightTab === "codeTest" && view && selected && (
              <PreviewPanel maruCodeId={maruCodeId} lvlCnt={lvlCnt} categories={view.categories ?? []}
                cateId={cateId} onCateChange={setCateId} mode={previewMode} onModeChange={setPreviewMode}
                result={preview} />
            )}
          </ContentPanel>
          {patchable && (
            <ContentPanel>
              <PatchPanel row={patchRowValue} lvlCnt={lvlCnt} attrLabels={attrLabels} canPatch={canExecute}
                busy={busy} onSave={(v) => void handlePatch(v)} />
            </ContentPanel>
          )}
        </ContentBody>
      </ContentBody>

      {errorMessage && <ErrorModal message={errorMessage} onClose={() => setErrorMessage(null)} />}
    </MdmPageLayout>
  );
}
