"use client";

/**
 * commRoleGrpMng 화면 — 역할 그룹 관리 (As-Is CommRoleGrpMng.xfdl).
 *
 * 2026-06-02 round-2 — AsIs 1:1 재개발 (사용자 지적: AsIs/ToBe 레이아웃 완전 불일치).
 *
 * AsIs 인용 정본:
 *   - xfdl: docs/external/SampleErp/orgErpSource/mui/src/nxuiMui/csa/CommRoleGrpMng.xfdl
 *   - image: docs/external/SampleErp/orgErpSource/mui_screen/CommRoleGrpMng.jpg
 *   - BPMN: services/csa/CommRoleGrpMng.bpmn (action 7 → To-Be 6: lov 폐기)
 *   - Mapper: persistence/mappers-csa/CommRoleGrpMngMapper.xml
 *
 * To-Be 레이아웃 (사용자 결정 — 메뉴 트리 영역 제거):
 *   ┌──────────────────────────────────────┬─────────────────────────┐
 *   │ Row 1 좌 — 역할그룹 목록 (div_mainGrd) │ Row 1 우 — Detail        │
 *   │   STATUS/ID/NM/DESC/USE_TP/SAD/EAD    │   (div_mainDetail)      │
 *   │   width=메인:right=440 (좌 flex:1)     │   width=430              │
 *   ├────────────────────────┬──────────────┴─────────────────────────┤
 *   │ Row 2 좌 — 현재 역할     │ 셔틀  │ Row 2 우 — 전체 역할            │
 *   │ (sub1 div_subGrd1)     │ ◀▶   │ (sub2 div_subGrd2)             │
 *   └────────────────────────┴──────┴────────────────────────────────┘
 *   (Row 2 = sub1 flex:1 + 셔틀 36px + sub2 flex:1 3분할)
 *
 *   ※ 사용자 명시 (round 3): AsIs 메뉴 구조 트리 (grd_M0F1, width=250) 영역 제거.
 *
 * AsIs commonTopButton (xfdl:364): [btn_search], [btn_reset], [btn_save], [btn_close]
 * AsIs commonRightButton on grd_main (xfdl:376): [btn_rowAdd], [btn_rowDelete], [btn_rowCopy], [btn_rowCancel]
 * AsIs div_buttonGrp (xfdl:116~123): btn_right (▶ 좌→우 = 현재에서 제외) + btn_left (◀ 우→좌 = 현재에 추가)
 *
 * 2-chain auto load (xfdl:753~770 ds_main_onrowposchanged 中 2 회 호출만 유지):
 *   역할 그룹 행 선택 → searchCmRoleGrpMap + searchCmRole (2 회 fn_run).
 *   ※ AsIs 의 searchCmRoleGrpMenu 호출은 메뉴 트리 영역 제거로 동반 제거.
 *      BE action 자체는 보존 (다른 호출처 없음 확인 시점까지 안전 보존).
 *
 * To-Be 정책 #1: BIZ_SYSTEM_CODE 폐기 (S-001 / D-002 / G-005 / LV-001 / lov action 제거).
 *
 * W5 패턴 (A~G):
 *   - A: 메인 그리드 flex:1, Detail width=430 narrow
 *   - B: Detail wrapper marginTop=32 + 28px gray header "상세 정보"
 *   - C: form row alignment (table)
 *   - D: editable:false 전체 + date toDateInputValue + code LABEL_MAP
 *   - E: commonTopButton 4 (search/reset/save/close)
 *   - F: csa 자동조회 useEffect → loadList(DEFAULT_FILTERS)
 *   - G: BE END_OF_TIME=00:00:00 (이미 적용)
 *
 * 레이아웃 collapse 회피 (commRoleMng 검증 패턴):
 *   ContentBody root → 명시적 column stacker div → Row1 row + Row2 row.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  PageLayout,
  SearchArea,
  SearchField,
  ContentBody,
  ContentPanel,
  ErrorModal,
  DETAIL_TABLE_STYLE,
  DETAIL_LABEL_CELL,
  DETAIL_VALUE_CELL,
} from "@dk-oasis/shared/layout";
import { GridPanel, AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import {
  Button,
  Input,
  DatePicker,
  Radio,
} from "@dk-oasis/shared/form";
import { MdmFieldLabel } from "@dk-oasis/shared/mdm-meta";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { bizErrorText } from "@/lib/utils/biz-error";
import { useCarryRestored, useCarryState } from "@dk-oasis/shared/portal-shell";
import {
  searchCmRoleGrp as apiSearchCmRoleGrp,
  saveCmRoleGrp as apiSaveCmRoleGrp,
  searchCmRoleGrpMap as apiSearchCmRoleGrpMap,
  saveCmRoleGrpMap as apiSaveCmRoleGrpMap,
  searchCmRole as apiSearchCmRole,
} from "./api";
import { keepDirtyRows, lossMessage, lossTargets, todayYmd, withRoleCnt } from "./rolegrp-edit";
import { useOpenWith } from "@/page-components/csa/commPermBench/nav";
import { usePermChangeRefresh } from "@/lib/perm-change-signal";
import type {
  CommRoleGrpMngFilters,
  CommRoleGrpMngRoleMapRow,
  CommRoleGrpMngRoleRow,
  CommRoleGrpMngRow,
  RowStatus,
} from "./types";

interface GridRow extends Record<string, unknown> {
  __gridTempId?: string;
  __rowId?: string;
  nativeeditor_status?: RowStatus;
}

function getRowKey(row: GridRow): string {
  return (
    (row.__gridTempId as string) ||
    (row.__rowId as string) ||
    String((row as { ROLE_GROUP_ID?: unknown }).ROLE_GROUP_ID ?? "")
  );
}

/** 신규/조회 행 모두 `__rowId` 합성 — AgDataGrid rowKey 가 단일 컬럼만 지원 + 신규 row PK 충돌 회피. */
function withSyntheticId<T extends Partial<CommRoleGrpMngRow>>(r: T, idx: number): T & { __rowId: string } {
  return { ...r, __rowId: `rg-${idx}-${String(r.ROLE_GROUP_ID ?? "")}` };
}

/** 그룹 행 키(저장 전 변경 다시 얹기용) — 신규 행은 tempId, 조회 행은 ROLE_GROUP_ID. */
function groupKey(row: GridRow): string {
  return (row.__gridTempId as string) || String((row as { ROLE_GROUP_ID?: unknown }).ROLE_GROUP_ID ?? "");
}

/** 저장 전 변경 행을 다시 얹을 때 지금 행의 그리드 키·사용 현황은 지킨다(선택 키가 어긋나지 않게). */
function keepGridKeys<T extends GridRow>(cur: T, saved: T): T {
  return { ...saved, __rowId: cur.__rowId, __gridTempId: cur.__gridTempId, USER_CNT: cur.USER_CNT, ROLE_CNT: cur.ROLE_CNT };
}

function stripInternal<T extends GridRow>(row: T): Record<string, unknown> {
  const {
    __gridTempId: _t,
    __rowId: _r,
    nativeeditor_status: _s,
    __origUseTp: _ou,
    __origStart: _os,
    __origEnd: _oe,
    USER_CNT: _uc,
    ROLE_CNT: _rc,
    ...rest
  } = row as Record<string, unknown>;
  return rest;
}

const DEFAULT_FILTERS: CommRoleGrpMngFilters = {
  edt_ROLE_GROUP_ID: "",
  edt_ROLE_GROUP_NM: "",
  cbo_USE_TP: "",
};

/** S-004 / G-006 / D-005 — LV-002 정적 Y/N (xfdl ds_useTp / LV-003 라디오 Y=Yes / N=No 디자인 §3.3 §4.1). */
const USE_TP_OPTIONS: { value: string; label: string }[] = [
  { value: "Y", label: "Yes" },
  { value: "N", label: "No" },
];

/** S-004 검색 Combo — As-Is xfdl displaynulltext="전체" + 정적 Y/Y, N/N (xfdl:24~42). */
const USE_TP_SEARCH_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "전체" },
  { value: "Y", label: "Y" },
  { value: "N", label: "N" },
];

const USE_TP_LABEL: Record<string, string> = {
  Y: "Y",
  N: "N",
};

/** As-Is `yyyyMMdd` (8자) → `yyyy-MM-dd` 변환 (G-007/G-008 displaytype=date / GE1/GE2 동일). */
function formatDateCell(raw: unknown): string {
  if (raw == null) return "";
  const s = String(raw).trim();
  if (!s || s === "null") return "";
  if (s.includes("T")) return s.slice(0, 10);
  if (s.length >= 10 && s.charAt(4) === "-" && s.charAt(7) === "-") return s.slice(0, 10);
  if (s.length === 8 && /^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  return s;
}

function toIsoDate(raw: unknown): string {
  return formatDateCell(raw);
}

function fromIsoDate(iso: string): string {
  if (!iso) return "";
  if (iso.length === 10 && iso.charAt(4) === "-") {
    return iso.replace(/-/g, "");
  }
  return iso;
}

/** 메인 역할 그룹 그리드 컬럼 — 분석 §3.3 G-002~G-008 (To-Be 7 컬럼 / G-005 BIZ_SYSTEM_CODE 제외).
 *  editable: false (AsIs 행 클릭 → Detail 폼에서 수정 — xfdl ds_main_onrowposchanged → BindItem). */
const ROLEGRP_COLUMNS: GridColumn[] = [
  {
    key: "ROLE_GROUP_ID",
    header: "역할 그룹 ID *",
    width: 140,
    editable: false,
    align: "left",
  },
  { key: "ROLE_GROUP_NM", header: "역할 그룹명", width: 160, editable: false, align: "left" },
  { key: "ROLE_GROUP_DESC", header: "역할 그룹 설명", width: 240, editable: false, align: "left" },
  {
    key: "USE_TP",
    header: "사용구분",
    width: 80,
    editable: false,
    align: "center",
    render: (v) => USE_TP_LABEL[String(v ?? "")] ?? String(v ?? ""),
  },
  {
    key: "START_ACTIVE_DATE",
    header: "유효개시일",
    width: 100,
    editable: false,
    align: "center",
    render: (v) => formatDateCell(v),
  },
  {
    key: "END_ACTIVE_DATE",
    header: "유효기한일",
    width: 100,
    editable: false,
    align: "center",
    render: (v) => formatDateCell(v),
  },
];

/** sub1 — 현재 매핑 역할 그리드 (ds_roleGrpMap). xfdl:54~93 grd_sub1 8 col (CHK 컬럼은 셔틀용 selectable). */
const ROLEMAP_COLUMNS: GridColumn[] = [
  { key: "ROLE_ID", header: "역할 ID", width: 110, editable: false, align: "left" },
  { key: "ROLE_NM", header: "역할명", width: 140, editable: false, align: "left" },
  { key: "PARENT_ROLE_ID", header: "부모역할 ID", width: 110, editable: false, align: "left" },
  {
    key: "USE_TP",
    header: "사용 여부",
    width: 70,
    editable: false,
    align: "center",
    render: (v) => USE_TP_LABEL[String(v ?? "")] ?? String(v ?? ""),
  },
  {
    key: "START_ACTIVE_DATE",
    header: "유효개시일",
    width: 100,
    editable: false,
    align: "center",
    render: (v) => formatDateCell(v),
  },
  {
    key: "END_ACTIVE_DATE",
    header: "유효기한일",
    width: 100,
    editable: false,
    align: "center",
    render: (v) => formatDateCell(v),
  },
  { key: "ROLE_GROUP_ID", header: "역할 그룹 ID", width: 110, editable: false, align: "left" },
];

/** sub2 — 미매핑 전체 역할 그리드 (ds_role). xfdl:177~213 grd_sub2 7 col (CHK 컬럼은 셔틀용 selectable). */
const ROLE_COLUMNS: GridColumn[] = [
  { key: "ROLE_ID", header: "역할 ID", width: 110, editable: false, align: "left" },
  { key: "ROLE_NM", header: "역할명", width: 140, editable: false, align: "left" },
  { key: "PARENT_ROLE_ID", header: "부모역할 ID", width: 100, editable: false, align: "left" },
  {
    key: "USE_TP",
    header: "사용여부",
    width: 70,
    editable: false,
    align: "center",
    render: (v) => USE_TP_LABEL[String(v ?? "")] ?? String(v ?? ""),
  },
  {
    key: "START_ACTIVE_DATE",
    header: "유효개시일",
    width: 100,
    editable: false,
    align: "center",
    render: (v) => formatDateCell(v),
  },
  {
    key: "END_ACTIVE_DATE",
    header: "유효기한일",
    width: 100,
    editable: false,
    align: "center",
    render: (v) => formatDateCell(v),
  },
];

/**
 * 저장 결과 메시지.
 *
 * <p>2026-09-04 fix — BE 는 중복 PK / PK 누락 / 미지원 status 를 log.warn 후 조용히 건너뛰고
 * `meta.success=true` 로 응답한다. 그래서 셔틀 버튼을 눌러도 아무 일이 없는데 화면에는
 * "0건 저장되었습니다" 만 떠서 원인 추적이 불가능했다. 건너뛴 행 수(cnt_skip)를 함께 알린다.
 */
function saveResultMessage(cntMerge: number, cntSkip: number): string {
  if (cntSkip > 0) {
    return `${cntMerge}건 저장되었습니다. (${cntSkip}건은 이미 연결됐거나 대상이 없어 처리되지 않았습니다)`;
  }
  return `${cntMerge}건 저장되었습니다.`;
}

/**
 * 행추가 default (xfdl:710~723 fn_rowAdd):
 *  - USE_TP = 'Y'
 *  - START_ACTIVE_DATE = gfn_today() 8자
 *  - END_ACTIVE_DATE = "99991231" → BE END_OF_TIME (9999-12-31 00:00:00) 정정
 */
function emptyRow(): CommRoleGrpMngRow {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return {
    ROLE_GROUP_ID: "",
    ROLE_GROUP_NM: "",
    ROLE_GROUP_DESC: "",
    USE_TP: "Y",
    START_ACTIVE_DATE: today,
    END_ACTIVE_DATE: "99991231",
  };
}

export default function CommRoleGrpMngPage() {
  const { showMessage } = useMessage();

  // 새 창으로 분리할 때 이어받는 상태(useCarryState) — 조회 조건·선택 키·필터는 가볍게, 조회 결과 행은 bulky.
  // 하위 그리드(역할 매핑·역할 목록)와 체크 선택은 선택 키가 바뀔 때 다시 조회하므로 이어받지 않는다(useState).
  const [filters, setFilters] = useCarryState<CommRoleGrpMngFilters>("filters", DEFAULT_FILTERS);
  const [isSearching, setIsSearching] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [rows, setRows] = useCarryState<(CommRoleGrpMngRow & GridRow)[]>("rows", [], { bulky: true });
  const [selectedKey, setSelectedKey] = useCarryState<string | null>("selectedKey", null);
  const restored = useCarryRestored();
  /** 조회가 끝났을 때 고른 키가 그대로인지 본다(그대로면 하위 그리드를 직접 다시 읽는다). */
  const selectedKeyRef = useRef<string | null>(selectedKey);
  useEffect(() => {
    selectedKeyRef.current = selectedKey;
  }, [selectedKey]);

  const [roleMapRows, setRoleMapRows] = useState<(CommRoleGrpMngRoleMapRow & { __rmId: string })[]>([]);
  const [roleRows, setRoleRows] = useState<(CommRoleGrpMngRoleRow & { __rId: string })[]>([]);

  /** sub1/sub2 체크박스 선택 — AgDataGrid selectable+multiSelect (xfdl CHK 컬럼 등가). */
  const [roleMapSelectedKeys, setRoleMapSelectedKeys] = useState<(string | number)[]>([]);
  const [roleSelectedKeys, setRoleSelectedKeys] = useState<(string | number)[]>([]);

  /** GE2 필터 입력 — As-Is V-801 (xfdl:862~870 / `edt_rolefilter`). ROLE_ID indexOf 부분 일치. */
  const [roleFilter, setRoleFilter] = useCarryState<string>("roleFilter", "");

  const selected = useMemo<(CommRoleGrpMngRow & GridRow) | null>(() => {
    if (!selectedKey) return null;
    return rows.find((r) => getRowKey(r) === selectedKey) ?? null;
  }, [rows, selectedKey]);

  const hasAnyChanges = useMemo(
    () => rows.some((r) => r.nativeeditor_status),
    [rows],
  );

  const visibleCount = rows.filter((r) => r.nativeeditor_status !== "deleted").length;

  // GE2 필터 적용 — V-801 (xfdl:864)
  const filteredRoleRows = useMemo(() => {
    if (!roleFilter || roleFilter.trim().length === 0) return roleRows;
    const upper = roleFilter.toUpperCase();
    return roleRows.filter((r) => String(r.ROLE_ID ?? "").toUpperCase().includes(upper));
  }, [roleRows, roleFilter]);

  // ── row select — 자동 2 chain 갱신 (ds_main_onrowposchanged, xfdl:753~770 중 sub1/sub2 만 — 메뉴 트리 영역 제거) ──
  const loadSubGrids = useCallback(async (roleGroupId: string) => {
    try {
      const [rm, rl] = await Promise.all([
        apiSearchCmRoleGrpMap(roleGroupId),
        apiSearchCmRole(roleGroupId),
      ]);
      // c1 — 연결된 역할 수를 지금 매핑으로 맞춘다(끄기 확인·행삭제 막기 기준, 행 변경 표시는 그대로)
      setRows((prev) => withRoleCnt(prev, roleGroupId, (rm.ds_roleGrpMap ?? []).length));
      setRoleMapRows(
        (rm.ds_roleGrpMap ?? []).map((r, i) => ({
          ...r,
          __rmId: `rm-${i}-${String(r.ROLE_GROUP_ID ?? "")}-${String(r.ROLE_ID ?? "")}`,
        })),
      );
      setRoleRows(
        (rl.ds_role ?? []).map((r, i) => ({
          ...r,
          __rId: `r-${i}-${String(r.ROLE_ID ?? "")}`,
        })),
      );
      setRoleMapSelectedKeys([]);
      setRoleSelectedKeys([]);
    } catch (e) {
      setError(bizErrorText(e, "매핑 조회 실패"));
      setRoleMapRows([]);
      setRoleRows([]);
    }
  }, [setRows]);

  // ── search ──
  /** action=searchCmRoleGrp (EX-001 / fn_search → fn_run("searchCmRoleGrp"), xfdl:665). */
  const loadList = useCallback(
    async (
      f: CommRoleGrpMngFilters,
      opts?: { preferGroupId?: string; silent?: boolean },
    ) => {
      setIsSearching(true);
      setError(null);
      try {
        const payload = await apiSearchCmRoleGrp(f);
        const list = (payload.ds_main ?? []).map((r, i) => ({
          ...withSyntheticId(r, i),
          // c1 — 조회 시점 사용 여부·종료일(저장 전 「역할을 잃습니다」 확인의 기준)
          __origUseTp: r.USE_TP,
          __origStart: r.START_ACTIVE_DATE,
          __origEnd: r.END_ACTIVE_DATE,
          nativeeditor_status: "" as RowStatus,
        }));
        setRows(list);
        if (list.length > 0) {
          // 2026-09-04 fix — 재조회할 때마다 첫 행으로 튀지 않게, 보고 있던 그룹이 결과에
          // 남아 있으면 그 행을 유지한다 (없을 때만 첫 행).
          const prefer = opts?.preferGroupId
            ? list.find((r) => String(r.ROLE_GROUP_ID ?? "") === opts.preferGroupId)
            : undefined;
          const next = prefer ?? list[0];
          const nextKey = getRowKey(next);
          // 고른 행의 키가 그대로면 selectedKey effect 가 돌지 않는다 — 역할 매핑·역할 목록이 조회 전 값으로 남지 않게 여기서 다시 읽는다
          // (권한 작업대 적용·역할 관리 저장으로 매핑이 바뀐 뒤 조회해도 옛 매핑이 보이던 문제).
          if (nextKey === selectedKeyRef.current && next.ROLE_GROUP_ID) void loadSubGrids(String(next.ROLE_GROUP_ID));
          setSelectedKey(nextKey);
        } else {
          setSelectedKey(null);
          setRoleMapRows([]);
          setRoleRows([]);
        }
        if (!opts?.silent) {
          showMessage({ message: `${list.length}건 조회 되었습니다.`, toast: true });
        }
      } catch (e) {
        setError(bizErrorText(e, "조회 실패"));
        setRows([]);
        setRoleMapRows([]);
        setRoleRows([]);
      } finally {
        setIsSearching(false);
      }
    },
    [showMessage, setRows, setSelectedKey, loadSubGrids],
  );

  const handleFilterChange = (k: keyof CommRoleGrpMngFilters, v: string) =>
    setFilters((p) => ({ ...p, [k]: v }));

  // 다른 화면(권한 작업대 적용·역할 관리·사용자 관리 저장)이 권한 자료를 바꾸면 이 탭으로 돌아올 때 한 번 다시 읽는다.
  // 저장하지 않은 그룹 변경이 있으면 덮지 않고 미룬다(false).
  const permChange = usePermChangeRefresh("commRoleGrpMng", () => {
    if (rows.length === 0) return;
    if (isSearching || isSaving || hasAnyChanges) return false;
    void loadList(filters, { preferGroupId: String(selected?.ROLE_GROUP_ID ?? "") || undefined, silent: true });
  });

  const handleSearch = (trigger?: "auto") => {
    // c2 — 자동 조회(조회 기본값 적용 등)가 저장 안 한 그룹 변경을 덮지 않게 한다. 버튼·F8 조회는 그대로 다시 읽는다.
    if (trigger === "auto" && hasAnyChanges) return;
    permChange.markFresh();
    void loadList(filters, { preferGroupId: String(selected?.ROLE_GROUP_ID ?? "") || undefined });
  };

  /** EX-002 초기화 (fn_reset, xfdl:669). */
  const handleReset = () => {
    setFilters(DEFAULT_FILTERS);
  };

  // W5 F — csa 그룹 화면 진입 시 자동조회 (AsIs gfn_formOnLoad(obj,true) 정합).
  useEffect(() => {
    // 복원됐는데 행이 없으면 이어받은 조건으로 조회한다. 복원 아닌 첫 조회는 SearchArea autoSearch 가 한다(설계 2026-10-07-search-defaults §6.4).
    // 이어받은 선택 키를 먼저 비운다 — 조회 뒤 같은 키가 다시 잡혀도 하위 그리드 effect(selectedKey 변경)가 돌게 한다.
    if (restored && rows.length === 0) {
      setSelectedKey(null);
      // 조회 결과를 상태에 담는 비동기 호출이라 effect 안 setState 규칙에 걸린다.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void loadList(filters);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // selectedKey 변경 시 2 sub 자동 갱신 (inserted ✗ / 메뉴 트리 영역 제거로 2-chain)
  useEffect(() => {
    if (!selectedKey || !selected) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRoleMapRows([]);
      setRoleRows([]);
      return;
    }
    if (selected.nativeeditor_status === "inserted") {
      setRoleMapRows([]);
      setRoleRows([]);
      return;
    }
    const roleGroupId = String(selected.ROLE_GROUP_ID ?? "");
    if (roleGroupId) {
      void loadSubGrids(roleGroupId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey]);

  /**
   * EX3-004 행취소 — 선택된 단일 row 만 취소.
   * inserted → row 제거 / updated/deleted → status reset.
   */
  const handleRowCancel = useCallback(() => {
    if (!selectedKey) {
      setError("취소할 행을 선택하세요.");
      return;
    }
    // 2026-09-04 fix — 취소 대상 판정을 setRows updater 안에서 하고 그 밖에서 무조건
    // setSelectedKey(null) 하던 구조라, "변경된 행이 아닙니다" 로 거부해 놓고도 선택이 풀렸다.
    // (updater 안 setError 는 React StrictMode 이중 호출 대상이기도 하다.)
    const target = rows.find((r) => getRowKey(r) === selectedKey);
    if (!target?.nativeeditor_status) {
      setError("변경된 행이 아닙니다.");
      return;
    }
    if (target.nativeeditor_status === "inserted") {
      setRows((prev) => prev.filter((r) => getRowKey(r) !== selectedKey));
      setSelectedKey(null);
      return;
    }
    setRows((prev) =>
      prev.map((r) =>
        getRowKey(r) === selectedKey
          ? { ...r, nativeeditor_status: "" as RowStatus }
          : r,
      ),
    );
  }, [rows, selectedKey, setRows, setSelectedKey]);

  /** 행추가 / 행복사 / 행삭제 통합 (GridPanel showAddButton/showCopyButton/showDeleteButton onDataChange). */
  const handleDataChange = useCallback(
    (newData: Record<string, unknown>[], addedRowKey?: string) => {
      if (addedRowKey) {
        const sourceRow = newData.find(
          (r) => (r as GridRow).__gridTempId === addedRowKey,
        ) as Partial<CommRoleGrpMngRow> | undefined;
        setRows((prev) => {
          // 2026-09-04 fix — GridPanel.createEmptyRow 는 columns 전 컬럼을 ""(빈 문자열)로 채워 넘긴다.
          // 그대로 spread 하면 emptyRow() 의 기본값(USE_TP='Y' / 유효개시일 / 유효기한일)이 빈 문자열로
          // 덮여 사라진다. 사용여부 라디오가 아무것도 선택 안 된 상태로 보이고, 그대로 저장하면
          // USE_TP='' 가 DB 에 들어간다. → 빈 값만 기본값으로 되메운다 (행복사 원본 값은 보존).
          const base = (sourceRow ?? {}) as Record<string, unknown>;
          const merged: Record<string, unknown> = { ...emptyRow() };
          for (const [k, v] of Object.entries(base)) {
            if (v !== "" && v !== null && v !== undefined) merged[k] = v;
          }
          const newRow: CommRoleGrpMngRow & GridRow = {
            ...(merged as CommRoleGrpMngRow),
            ROLE_GROUP_ID: "", // PK 사용자 입력 강제
            // AgDataGrid rowKey — 신규 행이 ""(전 행 중복 key)이 되지 않도록 tempId 로 채운다.
            __rowId: addedRowKey,
            __gridTempId: addedRowKey,
            nativeeditor_status: "inserted" as RowStatus,
          };
          return [...prev, newRow];
        });
        setSelectedKey(addedRowKey);
      } else {
        // 행삭제 — V-101 USER_ID 클라 검증 (선 검증 — 서버는 NOT EXISTS 재검증)
        for (const oldRow of rows) {
          if (!newData.some((r) => getRowKey(r as GridRow) === getRowKey(oldRow))) {
            if (oldRow.USER_ID && String(oldRow.USER_ID).trim().length > 0) {
              setError("연결된 사용자가 존재합니다. 제외 후 삭제 하세요.");
              return;
            }
            // V-003 — 역할이 연결된 그룹은 지우지 않는다(수정 막기는 c1 에서 없앴고 삭제 막기만 남긴다. 서버도 건너뛴다)
            if (oldRow.nativeeditor_status !== "inserted" && Number(oldRow.ROLE_CNT ?? 0) > 0) {
              setError("현재 연결된 역할이 존재 합니다. 역할을 뺀 뒤 삭제하세요.");
              return;
            }
          }
        }
        setRows((prev) => {
          const newKeys = new Set(newData.map((r) => getRowKey(r as GridRow)));
          const removed = prev.filter((r) => !newKeys.has(getRowKey(r)));
          const kept = newData as (CommRoleGrpMngRow & GridRow)[];
          const deleted = removed
            .filter((r) => r.nativeeditor_status !== "inserted")
            .map((r) => ({ ...r, nativeeditor_status: "deleted" as RowStatus }));
          return [...kept, ...deleted];
        });
      }
    },
    [rows, setRows, setSelectedKey],
  );

  /** 셀 변경 — Detail 폼 → 양방향 bind. PK ROLE_GROUP_ID 는 신규 행만 편집 가능. */
  // 권한 작업대에서 열기(dmes:open-with) — 첫 조회가 끝난 뒤 받은 역할 그룹을 고르거나 신규 행을 연다.
  useOpenWith("commRoleGrpMng", (ow, attempt) => {
    if (ow.mode === "new") return void handleDataChange([{ __gridTempId: `__new_ow_${ow.at}`, __rowId: "" }], `__new_ow_${ow.at}`);
    const hit = rows.find((r) => r.nativeeditor_status !== "deleted" && String(r.ROLE_GROUP_ID ?? "") === ow.id);
    if (hit) return void setSelectedKey(getRowKey(hit));
    if (!ow.id || attempt > 0 || hasAnyChanges) return;
    const f = { ...filters, edt_ROLE_GROUP_ID: ow.id, cbo_USE_TP: "" };
    setFilters(f);
    void loadList(f, { preferGroupId: ow.id, silent: true });
    return "wait";
  }, !isSearching && rows.length > 0);

  const handleCellChange = useCallback(
    (p: { rowKey: string | number; field: string; newValue: unknown }) => {
      setRows((prev) =>
        prev.map((r) => {
          if (getRowKey(r) !== String(p.rowKey)) return r;
          const fieldName = String(p.field);
          if (fieldName === "ROLE_GROUP_ID" && r.nativeeditor_status !== "inserted") {
            return r;
          }
          const updated: CommRoleGrpMngRow & GridRow = {
            ...r,
            [fieldName]: p.newValue,
          };
          updated.nativeeditor_status =
            r.nativeeditor_status === "inserted" ? "inserted" : "updated";
          return updated;
        }),
      );
    },
    [setRows],
  );

  /** 저장 본문 — 확인을 마친 뒤 부른다. */
  const doSave = useCallback(async () => {
    setIsSaving(true);
    setError(null);
    try {
      const payload = rows
        .filter((r) => r.nativeeditor_status)
        .map((r) => ({
          ...stripInternal(r),
          rowStatus: r.nativeeditor_status,
        })) as unknown as CommRoleGrpMngRow[];
      const keepGroupId = String(selected?.ROLE_GROUP_ID ?? "");
      const res = await apiSaveCmRoleGrp(payload);
      showMessage({ message: `${res.cnt_merge ?? 0}건 저장되었습니다.` });
      permChange.notify();
      // 2026-09-04 fix — 응답의 ds_main 은 BE 가 findAll() 로 만든 무조건 전체·무정렬 목록이라
      // 조건 조회 후 저장하면 갑자기 전체가 임의 순서로 뜬다. 현재 검색조건으로 다시 조회하고,
      // 방금 저장한 그룹의 선택을 유지한다 (이어서 역할을 붙이는 것이 실제 동선).
      await loadList(filters, { preferGroupId: keepGroupId || undefined, silent: true });
    } catch (e) {
      setError(bizErrorText(e, "저장 실패 하였습니다."));
    } finally {
      setIsSaving(false);
    }
  }, [rows, selected, filters, loadList, showMessage, permChange]);

  /**
   * EX-003 저장 (fn_save / xfdl:674~685).
   * V-002 — gfn_isDatasetChanged false 차단.
   * V-003(As-Is 「현재 연결된 역할이 존재 합니다」 수정 막기)는 없앤다(perm-crudfix c1) — 역할이 연결된 그룹도 고칠 수 있다.
   *   대신 그룹을 끄거나 종료일을 오늘 이전으로 바꿔 받은 사람이 역할을 잃으면 저장 전에 묻는다. 삭제 막기는 그대로(행삭제·서버).
   * V-004 — gfn_cpRequired("ROLE_GROUP_ID") 필수.
   */
  const handleSave = useCallback(() => {
    if (!hasAnyChanges) {
      setError("저장할 데이터가 없습니다.");
      return;
    }
    for (const r of rows) {
      if (!r.nativeeditor_status) continue;
      if (r.nativeeditor_status === "deleted") continue;
      if (!r.ROLE_GROUP_ID || String(r.ROLE_GROUP_ID).trim().length === 0) {
        setError("ROLE_GROUP_ID 는 필수 입력 항목 입니다.");
        return;
      }
    }
    const losing = lossTargets(rows, todayYmd());
    if (losing.length > 0) {
      showMessage({
        alertType: "confirm",
        title: "그룹 끄기 확인",
        message: lossMessage(losing),
        onConfirm: () => void doSave(),
      });
      return;
    }
    if (typeof window !== "undefined" && !window.confirm("저장하시겠습니까?")) {
      return;
    }
    void doSave();
  }, [rows, hasAnyChanges, doSave, showMessage]);

  // ── shuttle (div_buttonGrp xfdl:116~123) ──

  /** B-002 — 현재 역할 제외 (xfdl:611~623 / fn_removeRoleMapRow / saveCmRoleGrpMap action DELETE). btn_right ▶. */
  const handleShuttleRemove = useCallback(async () => {
    if (roleMapSelectedKeys.length === 0) {
      setError("제외할 역할을 선택하세요.");
      return;
    }
    const selKeySet = new Set(roleMapSelectedKeys.map((k) => String(k)));
    const checked = roleMapRows.filter((r) => selKeySet.has(r.__rmId));
    if (checked.length === 0) {
      setError("제외할 역할을 선택하세요.");
      return;
    }
    setIsSaving(true);
    setError(null);
    const dirty = rows.filter((r) => r.nativeeditor_status); // c2 — 매핑 저장이 그룹 행 변경을 지우지 않게
    try {
      const payload = checked.map((r) => ({
        ROLE_GROUP_ID: r.ROLE_GROUP_ID,
        ROLE_ID: r.ROLE_ID,
        rowStatus: "deleted" as RowStatus,
      })) as unknown as CommRoleGrpMngRoleMapRow[];
      const res = await apiSaveCmRoleGrpMap(payload);
      showMessage({ message: saveResultMessage(res.cnt_merge ?? 0, res.cnt_skip ?? 0) });
      if ((res.cnt_merge ?? 0) > 0) permChange.notify();
      // 후속 3 chain 재조회 (xfdl:572~578 fn_callBack saveCmRoleGrpMap)
      if (selected && selected.ROLE_GROUP_ID) {
        await loadSubGrids(String(selected.ROLE_GROUP_ID));
      }
    } catch (e) {
      setError(bizErrorText(e, "저장 실패"));
    } finally {
      setRows((prev) => keepDirtyRows(prev, dirty, groupKey, keepGridKeys));
      setIsSaving(false);
    }
  }, [rows, roleMapRows, roleMapSelectedKeys, selected, loadSubGrids, showMessage, setRows, permChange]);

  /** B-003 — 현재 역할 추가 (xfdl:625~645 / fn_appendRoleMapRow). V-401 + V-402 검증. btn_left ◀. */
  const handleShuttleAdd = useCallback(async () => {
    if (!selected || !selected.ROLE_GROUP_ID) {
      setError("선택된 Role 그룹 ID가 없습니다.");
      return;
    }
    if (roleSelectedKeys.length === 0) {
      setError("추가할 역할을 선택하세요.");
      return;
    }
    const selKeySet = new Set(roleSelectedKeys.map((k) => String(k)));
    const checked = roleRows.filter(
      (r) => selKeySet.has(r.__rId) && r.ROLE_ID && String(r.ROLE_ID).trim().length > 0,
    );
    if (checked.length === 0) {
      setError("추가할 역할을 선택하세요.");
      return;
    }
    setIsSaving(true);
    setError(null);
    const dirty = rows.filter((r) => r.nativeeditor_status); // c2 — 매핑 저장이 그룹 행 변경을 지우지 않게
    try {
      const payload = checked.map((r) => ({
        ROLE_GROUP_ID: String(selected.ROLE_GROUP_ID),
        ROLE_ID: r.ROLE_ID,
        rowStatus: "inserted" as RowStatus,
      })) as unknown as CommRoleGrpMngRoleMapRow[];
      const res = await apiSaveCmRoleGrpMap(payload);
      showMessage({ message: saveResultMessage(res.cnt_merge ?? 0, res.cnt_skip ?? 0) });
      if ((res.cnt_merge ?? 0) > 0) permChange.notify();
      if (selected.ROLE_GROUP_ID) {
        await loadSubGrids(String(selected.ROLE_GROUP_ID));
      }
    } catch (e) {
      setError(bizErrorText(e, "저장 실패"));
    } finally {
      setRows((prev) => keepDirtyRows(prev, dirty, groupKey, keepGridKeys));
      setIsSaving(false);
    }
  }, [rows, selected, roleRows, roleSelectedKeys, loadSubGrids, showMessage, setRows, permChange]);

  // ── Detail (D-NNN) ──
  const updateDetailField = (field: keyof CommRoleGrpMngRow, value: string) => {
    if (!selected) return;
    handleCellChange({ rowKey: getRowKey(selected), field: String(field), newValue: value });
  };

  const isNewRow = selected?.nativeeditor_status === "inserted";

  return (
    <PageLayout
      title="역할 그룹 관리"
      breadcrumb="공통관리 > 시스템관리 > 역할 그룹 관리"
      objId="commRoleGrpMng"
      // AsIs xfdl:364 commonTopButton: [btn_search], [btn_reset], [btn_save], [btn_close].
      buttons={[
        {
          id: "btn_search",
          label: "조회",
          onClick: handleSearch,
          type: "primary" as const,
          disabled: isSearching || isSaving,
          action: "search",
        },
        {
          id: "btn_reset",
          label: "초기화",
          onClick: handleReset,
          disabled: isSearching || isSaving,
          action: "cancel",
        },
        {
          id: "btn_save",
          label: "저장",
          onClick: () => void handleSave(),
          type: "save" as const,
          disabled: isSearching || isSaving,
          action: "save",
        },
      ]}
    >
      <SearchArea onSearch={handleSearch} autoSearch>
        {/* S-001 BIZ SYSTEM 콤보 폐기 (정책 #1) */}
        <SearchField
          label="역할 그룹 ID"
          name="ROLE_GROUP_ID"
          meta="ROLE_GRP_ID"
          value={filters.edt_ROLE_GROUP_ID}
          onChange={(v) => handleFilterChange("edt_ROLE_GROUP_ID", v)}
        />
        <SearchField
          label="역할 그룹명"
          name="ROLE_GROUP_NM"
          meta="ROLE_GRP_NM"
          value={filters.edt_ROLE_GROUP_NM}
          onChange={(v) => handleFilterChange("edt_ROLE_GROUP_NM", v)}
        />
        <SearchField
          label="사용 여부"
          name="USE_TP"
          type="select"
          options={USE_TP_SEARCH_OPTIONS}
          value={filters.cbo_USE_TP}
          onChange={(v) => handleFilterChange("cbo_USE_TP", v)}
        />
      </SearchArea>

      {/* AsIs 2-row layout — commRoleMng 검증 패턴 (외곽 ContentBody row + 명시적 column stacker). */}
      <ContentBody root>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flex: "1 1 0",
            gap: 6,
            minHeight: 0,
          }}
        >
          {/* ── Row 1: 역할그룹 목록 (좌, flex:1) + Detail (우, width=430) ── */}
          <div
            style={{
              display: "flex",
              flex: "1 1 0",
              flexDirection: "row",
              gap: 6,
              minHeight: 0,
            }}
          >
            {/* W5 A: 메인 그리드 flex:1 (xfdl div_mainGrd right=440 ↔ Detail width=430). */}
            <ContentPanel>
              <GridPanel
                title="역할그룹 목록"
                count={visibleCount}
                showAddButton
                showCopyButton
                showDeleteButton
                buttons={[
                  {
                    id: "btn_rowCancel",
                    label: "행취소",
                    onClick: handleRowCancel,
                    disabled: isSearching || isSaving,
                  },
                ]}
                data={rows}
                rowKey="__rowId"
                columns={ROLEGRP_COLUMNS}
                selectedRowKey={selectedKey}
                onDataChange={handleDataChange}
                loading={isSaving}
              >
                <AgDataGrid
                  gridId="roleGrpList"
                  columnSizing="fit"
                  columns={ROLEGRP_COLUMNS}
                  data={rows}
                  rowKey="__rowId"
                  sortable
                  highlightedRowKey={selectedKey}
                  onRowClick={(row) => setSelectedKey(getRowKey(row as GridRow))}
                  loading={isSearching}
                  loadingMessage="조회 중..."
                  emptyMessage="조회된 역할 그룹이 없습니다."
                />
              </GridPanel>
            </ContentPanel>

            {/* W5 A + B: Detail width=430 (AsIs xfdl:220 div_mainDetail width=430 정합). */}
            <ContentPanel width={430}>
              {selected ? (
                <div style={{
                  marginTop: 32,
                  display: "flex",
                  flexDirection: "column",
                  border: "1px solid #d4dae0",
                  background: "#fff",
                }}>
                  <div style={{
                    height: 28,
                    background: "#f4f6f8",
                    borderBottom: "1px solid #d4dae0",
                    padding: "0 10px",
                    display: "flex",
                    alignItems: "center",
                    fontWeight: 600,
                    fontSize: 13,
                    color: "#333",
                    flexShrink: 0,
                  }}>
                    상세 정보
                  </div>
                  <div style={{ padding: 0, background: "#fff" }}>
                    <table style={DETAIL_TABLE_STYLE}>
                      <tbody>
                        {/* D-001 역할 그룹 ID — 신규 행만 편집 (PK / V-004 필수 / xfdl:238 maxlength=90) */}
                        <tr>
                          <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="ROLE_GROUP_ID" label="역할 그룹 ID" required /></th>
                          <td style={DETAIL_VALUE_CELL}>
                            <Input
                              value={String(selected.ROLE_GROUP_ID ?? "")}
                              maxLength={100}
                              readOnly={selected.nativeeditor_status !== "inserted"}
                              onChange={(v: string) => updateDetailField("ROLE_GROUP_ID", v)}
                            />
                          </td>
                        </tr>
                        {/* D-002 BIZ SYSTEM 콤보 폐기 (정책 #1) */}
                        {/* D-003 역할 그룹명 (xfdl:240 maxlength=100) */}
                        <tr>
                          <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="ROLE_GROUP_NM" label="역할 그룹명" /></th>
                          <td style={DETAIL_VALUE_CELL}>
                            <Input
                              value={String(selected.ROLE_GROUP_NM ?? "")}
                              maxLength={100}
                              onChange={(v) => updateDetailField("ROLE_GROUP_NM", v)}
                            />
                          </td>
                        </tr>
                        {/* D-004 역할 그룹 설명 (xfdl:260 maxlength=100) */}
                        <tr>
                          <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="ROLE_GROUP_DESC" label="역할 그룹 설명" /></th>
                          <td style={DETAIL_VALUE_CELL}>
                            <Input
                              value={String(selected.ROLE_GROUP_DESC ?? "")}
                              maxLength={100}
                              onChange={(v) => updateDetailField("ROLE_GROUP_DESC", v)}
                            />
                          </td>
                        </tr>
                        {/* D-005 사용 여부 — Radio (xfdl:241~258 Y=Yes / N=No / direction=vertical) */}
                        <tr>
                          <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="USE_TP" label="사용 여부" /></th>
                          <td style={DETAIL_VALUE_CELL}>
                            <Radio
                              name="USE_TP"
                              value={String(selected.USE_TP ?? "Y")}
                              options={USE_TP_OPTIONS}
                              onChange={(v) => updateDetailField("USE_TP", v)}
                            />
                          </td>
                        </tr>
                        {/* D-006 유효 개시일 — DatePicker (xfdl:259 cal_start_active_date) */}
                        <tr>
                          <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="START_ACTIVE_DATE" label="유효 개시일" /></th>
                          <td style={DETAIL_VALUE_CELL}>
                            <DatePicker
                              value={toIsoDate(selected.START_ACTIVE_DATE)}
                              onChange={(iso) => updateDetailField("START_ACTIVE_DATE", fromIsoDate(iso))}
                            />
                          </td>
                        </tr>
                        {/* D-007 유효 기한일 — DatePicker (xfdl:239 cal_end_active_date) */}
                        <tr>
                          <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="END_ACTIVE_DATE" label="유효 기한일" /></th>
                          <td style={DETAIL_VALUE_CELL}>
                            <DatePicker
                              value={toIsoDate(selected.END_ACTIVE_DATE)}
                              onChange={(iso) => updateDetailField("END_ACTIVE_DATE", fromIsoDate(iso))}
                            />
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div style={{
                  marginTop: 32,
                  display: "flex",
                  flexDirection: "column",
                  border: "1px solid #d4dae0",
                  background: "#fff",
                }}>
                  <div style={{
                    height: 28,
                    background: "#f4f6f8",
                    borderBottom: "1px solid #d4dae0",
                    padding: "0 10px",
                    display: "flex",
                    alignItems: "center",
                    fontWeight: 600,
                    fontSize: 13,
                    color: "#333",
                  }}>
                    상세 정보
                  </div>
                  <div style={{ padding: 16, color: "#888", background: "#fff" }}>
                    역할 그룹을 선택하거나 행을 추가하세요.
                  </div>
                </div>
              )}
            </ContentPanel>
          </div>

          {/* ── Row 2: 현재 역할(좌, flex:1) + 셔틀(36px) + 전체 역할(우, flex:1) ──
              사용자 결정 (round 3): AsIs 메뉴 구조 트리 (width=250) 영역 제거.
              AsIs xfdl div_subGrd1 의 우측 sub1 (left=260) + div_buttonGrp (셔틀) + div_subGrd2 (sub2). */}
          <div
            style={{
              display: "flex",
              flex: "1 1 0",
              flexDirection: "row",
              gap: 6,
              minHeight: 0,
            }}
          >
            {/* GE1 — 현재 역할 (AsIs grd_sub1 sub1, div_subGrd1 의 우측 부분 left=260 right=0). */}
            <ContentPanel>
              <GridPanel
                title="현재 역할"
                count={roleMapRows.length}
                data={roleMapRows}
                rowKey="__rmId"
                columns={ROLEMAP_COLUMNS}
              >
                <AgDataGrid
                  gridId="currentRole"
                  columnSizing="fit"
                  columns={ROLEMAP_COLUMNS}
                  data={roleMapRows}
                  rowKey="__rmId"
                  selectable
                  multiSelect
                  sortable={false}
                  onRowSelect={(ids) => setRoleMapSelectedKeys(ids)}
                  emptyMessage="현재 매핑된 역할이 없습니다."
                />
              </GridPanel>
            </ContentPanel>

            {/* div_buttonGrp — 셔틀 버튼 (xfdl:116~123 width=24, btn_left 추가 / btn_right 제외).
                2026-09-04 fix — 두 그리드가 좌(현재 역할) ↔ 우(전체 역할) 로 나란히 놓여 있는데
                버튼만 ▲/▼ 라 이동 방향과 반대로 읽혔다. AsIs 이름(btn_left/btn_right)대로 ◀/▶ 로 정정.
                  ◀ = 우(전체) → 좌(현재) 추가 / ▶ = 좌(현재) → 우(전체) 제외 */}
            <div style={{
              flex: "0 0 36px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              padding: "0 4px",
            }}>
              <Button
                onClick={() => void handleShuttleAdd()}
                disabled={isSaving}
                ariaLabel="선택한 역할을 현재 역할에 추가 (B-003 btn_left)"
              >
                ◀
              </Button>
              <Button
                onClick={() => void handleShuttleRemove()}
                disabled={isSaving}
                ariaLabel="선택한 역할을 현재 역할에서 제외 (B-002 btn_right)"
              >
                ▶
              </Button>
            </div>

            {/* GE2 — 전체 역할 (AsIs grd_sub2 sub2, div_subGrd2). 우측 상단에 Role 라벨 + 필터 입력. */}
            <ContentPanel>
              <GridPanel
                title="전체 역할"
                count={filteredRoleRows.length}
                data={filteredRoleRows}
                rowKey="__rId"
                columns={ROLE_COLUMNS}
              >
                <div style={{ display: "flex", gap: 8, padding: 4, alignItems: "center", justifyContent: "flex-end" }}>
                  <span style={{ fontSize: 12, color: "#555" }}>Role</span>
                  <div style={{ width: 160 }}>
                    <Input
                      value={roleFilter}
                      onChange={(v) => setRoleFilter(v)}
                      placeholder="ROLE_ID 부분 일치"
                    />
                  </div>
                </div>
                <AgDataGrid
                  gridId="allRole"
                  columnSizing="fit"
                  columns={ROLE_COLUMNS}
                  data={filteredRoleRows}
                  rowKey="__rId"
                  selectable
                  multiSelect
                  sortable={false}
                  onRowSelect={(ids) => setRoleSelectedKeys(ids)}
                  emptyMessage="조회된 역할이 없습니다."
                />
              </GridPanel>
            </ContentPanel>
          </div>
        </div>
      </ContentBody>

      <ErrorModal message={error} onClose={() => setError(null)} />
    </PageLayout>
  );
}
