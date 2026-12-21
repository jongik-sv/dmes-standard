"use client";

/**
 * commRoleMng 화면 — 역할 관리.
 *
 * 2026-11-27 perm-bench f6 — 새 설계(시안 docs/perm-bench/mock-v16.html lgRoleNext, decompose.md §0.4).
 *   ① 역할 목록에 집계 칸 그룹 수(GROUP_CNT) · 받은 사람(USER_CNT) · 퍼미션(PERM_CNT, -1 = 「모두」 — D13)
 *   ② 상세에 「들어 있는 그룹」(읽기만, 넣고 빼기는 역할 그룹 관리) · 받은 사람 수 · 「권한 작업대에서 이 역할 보기」(f7)
 *   ③ 옛 세 칸(현재 버튼 권한 · OBJECT 선택 · 권한 선택)을 「이 역할의 퍼미션」 한 칸으로 — 한 줄 = 퍼미션 한 건(ROLE_ID, OBJECT_ID),
 *      버튼·팝업 칩을 그 자리에서 켜고 끈다. PERMISSION_ID 고르기 없음
 *   ④ 「메뉴에서 오브젝트 추가」 — 메뉴 폴더 안 오브젝트를 골라 한 번에 퍼미션을 만든다(처음 버튼 = 조회만 / 허용 버튼 모두)
 *   ⑤ 사용 여부를 N 으로 둘 때 받은 사람 수·멈추는 퍼미션 수를 먼저 보이고 확인을 받는다
 *   그대로 둔 것: 조회 조건(역할 ID · 역할명 · 사용 여부), 상세 입력 칸, 상단 조회 · 초기화 · 저장, 행추가 · 행복사 · 행삭제 · 행취소.
 *
 * 2026-11-28 역할 MENU_ID 칼럼(TB_MCM_SEC_ROLE.MENU_ID)을 없앴다 — 권한 범위는 정하지 않았고 ROLE_ID 자동 접두(role_ + MENU_ID + _ + ID)·
 *   역할 목록 MENU 칸·새 역할의 「메뉴 ID」 필수 고르기에만 쓰였다. 이제 새 역할의 ROLE_ID = 입력한 ID(앞뒤 공백 제거) 그대로.
 *   기존 ROLE_ID 는 바뀌지 않는다. 폴더 기본값도 역할 MENU_ID 를 보지 않는다 — 「이 역할의 퍼미션」 폴더 거르기 = 첫 폴더(없으면 모든 폴더),
 *   「메뉴에서 오브젝트 추가」 = 폴더 목록의 첫 폴더.
 *
 * 퍼미션 변경은 저장 전까지 화면 초안(role-perm.ts)으로 들고 있다가 [저장] 때 역할 마스터(save) 다음에
 * 퍼미션(saveCmRoleMap, 바뀐 줄만 MERGE·DEL)을 보낸다. 저장하지 않은 퍼미션 변경이 있으면 다른 역할로 옮기거나
 * 다시 조회할 때 확인을 받는다.
 *
 * AsIs 인용 정본(옛 화면):
 *   - xfdl: docs/external/SampleErp/orgErpSource/mui/src/nxuiMui/csa/CommRoleMng.xfdl
 *   - BPMN: services/csa/CommRoleMng.bpmn · Mapper: persistence/mappers-csa/CommRoleMngMapper.xml
 */

import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import {
  PageLayout,
  SearchArea,
  SearchField,
  ContentBody,
  ContentPanel,
  ErrorModal,
  DETAIL_LABEL_CELL,
  DETAIL_VALUE_CELL,
  type PageButton,
} from "@dk-oasis/shared/layout";
import { GridPanel, AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { Badge, Button, SegmentedControl, useDetailDraft, type DetailDraftHandle } from "@dk-oasis/shared/form";
import { CardFrame, MutedText } from "@dk-oasis/shared/card";
import { MdmFieldLabel } from "@dk-oasis/shared/mdm-meta";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { bizErrorText } from "@/lib/utils/biz-error";
import { canDoButton, useCarryRestored, useCarryState, useUserButtonRbac } from "@dk-oasis/shared/portal-shell";
import { openBench, useOpenWith } from "@/page-components/csa/commPermBench/nav";
import { usePermChangeRefresh } from "@/lib/perm-change-signal";
import { USE_YN_HEADER } from "@/page-components/_common/code-labels";
import { useUseYnOptions } from "@/page-components/_common/use-yn";
import {
  searchCmRole as apiSearchCmRole,
  saveCmRole as apiSaveCmRole,
  searchRoleGroups as apiSearchRoleGroups,
  searchCmRoleMap as apiSearchCmRoleMap,
  saveCmRoleMap as apiSaveCmRoleMap,
  searchFolderObj as apiSearchFolderObj,
  loadLov as apiLoadLov,
} from "./api";
import { RolePermPanel, type RolePermSplitProps } from "./RolePermPanel";
import { RoleCheckPanel, type PreCheckState } from "./RoleCheckPanel";
import { RoleMapView } from "./RoleMapView";
import { RoleKeepModal } from "./RoleKeepModal";
import { RoleComparePanel } from "./RoleComparePanel";
import { RoleMergeModal } from "./RoleMergeModal";
import { RoleOffModal } from "./RoleOffModal";
import { RoleSplitModal } from "./RoleSplitModal";
import { pickKeep } from "../commPermBench/clean";
import { SimReasonModal } from "./SimReasonModal";
import {
  searchRoleCheck as apiSearchRoleCheck,
  searchRoleRank as apiSearchRoleRank,
  searchRoleMap as apiSearchRoleMap,
  checkRolePerms as apiCheckRolePerms,
  saveCleanState as apiSaveCleanState,
} from "./check-api";
import {
  CHECK_DEBOUNCE_MS,
  CHECK_FILTER_OPTIONS,
  CLEAN_ST_VIEW,
  EMPTY_PERMS_SUMMARY,
  bandNote,
  checkErrorText,
  checkPermRows,
  chipViews,
  cleanBlockReason,
  errorCodeOf,
  matchesFilter,
  mergeCounterpart,
  pctText,
  splitInitialTp,
  saveGate,
  verdictView,
  type CheckActionId,
} from "./check";
import { BADGE_TONE, pctColor } from "./check-style";
import type {
  CheckFilter,
  CheckPermsSummary,
  RoleCheckRow,
  RoleCheckSummary,
  RoleRankRow,
  SearchRoleMapResult,
} from "./check-types";
import { RoleDetailFields } from "./RoleDetailFields";
import { RoleAddControls, RoleAddPickGrid } from "./RoleAddObjPanel";
import {
  EMPTY_DRAFT,
  addFromFolder,
  applyRoleDraft,
  draftFromRows,
  effectiveFolder,
  emptyBtnObjects,
  folderFilterOptions,
  isSysAdmin,
  liveCount,
  openWithStep,
  pendingCount,
  permCntLabel,
  permSaveErrorText,
  pickableObjs,
  removePerm,
  saveRows,
  setBtns,
  setPops,
  undoPerm,
  roleOffMessage,
  viewRows,
  pickEmptyMessage,
  withRoleField,
  firstMissingRoleNm,
  keepSavedRole,
  type AddLevel,
  type BusinessError,
  type FolderOption,
  type PermDraft,
  applyRowDelete,
} from "./role-perm";
import type {
  CommRoleMngFilters,
  CommRoleMngRow,
  FolderObjRow,
  RoleGroupRow,
  RoleMenuLov,
  RoleRow,
  RowStatus,
} from "./types";

interface GridRow extends Record<string, unknown> {
  __gridTempId?: string;
  __rowId?: string;
  nativeeditor_status?: RowStatus;
}

/** 목록 그리드에만 붙는 점검 칸(계산 값 — 저장 줄에서 뺀다). */
interface CheckCols {
  __check?: RoleCheckRow;
  __simNm?: string;
}
type RoleGridRow = RoleRow & GridRow & CheckCols;

function getRowKey(row: GridRow): string {
  return (
    (row.__gridTempId as string) ||
    (row.__rowId as string) ||
    String((row as { ROLE_ID?: unknown }).ROLE_ID ?? "")
  );
}

/** 신규/조회 행 모두 `__rowId` 합성 — AgDataGrid rowKey 가 단일 컬럼만 지원 + 신규 row PK 충돌 회피. */
function withSyntheticId<T extends Partial<CommRoleMngRow>>(r: T, idx: number): T & { __rowId: string } {
  return { ...r, __rowId: `r-${idx}-${String(r.ROLE_ID ?? "")}` };
}

/** 저장 줄에서 화면 전용 칸(행 키·상태)과 계산 칸(집계)을 뺀다. */
const INTERNAL_KEYS = ["__gridTempId", "__rowId", "nativeeditor_status", "GROUP_CNT", "USER_CNT", "PERM_CNT", "__check", "__simNm", "SIM_ROLE_ID", "CHIPS", "CLEAN_ST"];

function stripInternal<T extends GridRow>(row: T): Record<string, unknown> {
  const rest: Record<string, unknown> = { ...row };
  for (const k of INTERNAL_KEYS) delete rest[k];
  return rest;
}

const DEFAULT_FILTERS: CommRoleMngFilters = {
  edt_ROLE_ID: "",
  edt_ROLE_NM: "",
  cbo_USE_TP: "",
};

/**
 * BE LocalDateTime ISO / "yyyyMMdd" 8자 / "yyyy-MM-dd" / null → "yyyy-MM-dd" 정규화 (W5 정본).
 */
function toDateInputValue(v: unknown): string {
  if (v == null) return "";
  const s = String(v).trim();
  if (!s || s === "null") return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.substring(0, 10);
  if (/^\d{8}$/.test(s)) return `${s.substring(0, 4)}-${s.substring(4, 6)}-${s.substring(6, 8)}`;
  return "";
}

/** 숫자 칸 표시(빈 값은 빈 칸). */
function numLabel(v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString() : String(v);
}

/**
 * 역할 목록 열 — 옛 6칸(AsIs grd_main 에서 MENU 칸을 뺐다, 2026-11-28) + 집계 3칸 + 점검 3칸(가장 비슷한 역할 · 점검 · 정리 — 5단계 D37).
 * 모두 계산 값(DB 칼럼 아님 — MDM 연결 끔). 9칸 이상이라 columnSizing="fixed".
 */
/** 사용 여부 이름은 마스터 코드 USE_YN(useUseYnOptions)에서 받는다 — 목록 패널이 한 번 불러 `labelOf` 를 넘긴다. */
const roleColumns = (ynLabelOf: (v: string) => string): GridColumn[] => [
  { key: "ROLE_ID", header: "ROLE ID", width: 190, editable: false, align: "left" },
  { key: "ROLE_NM", header: "ROLE 이름", width: 130, editable: false, align: "left" },
  { key: "ROLE_DESC", header: "ROLE 설명", width: 160, editable: false, align: "left" },
  {
    key: "USE_TP",
    header: USE_YN_HEADER,
    width: 70,
    editable: false,
    align: "center",
    render: (v) => ynLabelOf(String(v ?? "")),
  },
  {
    key: "START_ACTIVE_DATE",
    header: "유효개시일",
    width: 96,
    editable: false,
    align: "center",
    render: (v) => toDateInputValue(v),
  },
  {
    key: "END_ACTIVE_DATE",
    header: "유효기한일",
    width: 96,
    editable: false,
    align: "center",
    render: (v) => toDateInputValue(v),
  },
  { key: "GROUP_CNT", header: "그룹 수", meta: false, type: "number", width: 64, editable: false, align: "right", render: numLabel },
  { key: "USER_CNT", header: "받은 사람", meta: false, type: "number", width: 76, editable: false, align: "right", render: numLabel },
  { key: "PERM_CNT", header: "퍼미션", meta: false, type: "number", width: 64, editable: false, align: "right", render: permCntLabel },
  {
    key: "SIM_ROLE_ID",
    header: "가장 비슷한 역할",
    meta: false,
    width: 190,
    editable: false,
    align: "left",
    render: (_v, row) => {
      const c = (row as CheckCols).__check;
      if (!c || !c.SIM_ROLE_ID) return <span style={{ color: "var(--color-text-muted)" }}>-</span>;
      const pct = c.SAME_PCT;
      return (
        <span title={c.SIM_ROLE_ID}>
          {(row as CheckCols).__simNm || c.SIM_ROLE_ID}{" "}
          <b style={{ color: pctColor(pct) ?? "var(--color-text-muted)", fontWeight: pct != null && pct >= 90 ? 700 : 400 }}>{pctText(pct)}</b>
        </span>
      );
    },
  },
  {
    key: "CHIPS",
    header: "점검",
    meta: false,
    width: 200,
    editable: false,
    align: "left",
    tooltip: false,
    render: (_v, row) => {
      const c = (row as CheckCols).__check;
      if (!c) return null;
      return (
        <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
          {chipViews(c).map((v) => (
            <Badge key={v.code} label={v.text} tone={BADGE_TONE[v.tone]} title={v.desc} />
          ))}
        </span>
      );
    },
  },
  {
    key: "CLEAN_ST",
    header: "정리",
    meta: false,
    width: 84,
    editable: false,
    align: "center",
    tooltip: false,
    render: (_v, row) => {
      const c = (row as CheckCols).__check;
      if (!c || c.CLEAN_ST === "NONE") return <span style={{ color: "var(--color-text-muted)" }}>—</span>;
      const v = CLEAN_ST_VIEW[c.CLEAN_ST];
      return <Badge label={v.text} tone={BADGE_TONE[v.tone]} title={c.CLEAN_ST === "TODO" && c.STALE_YN === "Y" ? "그대로 둔 뒤 권한이 바뀌어 다시 나옴" : c.CLEAN_RSN ?? undefined} />;
    },
  },
];

/**
 * 행추가 default — AsIs xfdl:687~697 fn_rowAdd.
 */
function emptyRow(): CommRoleMngRow {
  const today = new Date().toISOString().slice(0, 10); // yyyy-MM-dd
  return {
    ROLE_ID: "",
    ROLE_NM: "",
    ROLE_DESC: "",
    USE_TP: "Y",
    START_ACTIVE_DATE: today,
    END_ACTIVE_DATE: "9999-12-31",
    ID: "",
  };
}

// ── 화면 상태 모양 ────────────────────────────────────────────────────────────

/** 역할 하나에 묶인 값 — roleId 가 지금 고른 역할과 다르면 쓰지 않는다(지난 응답·지난 고르기를 버린다). */
interface PermState {
  roleId: string;
  draft: PermDraft;
  loading: boolean;
  /** 퍼미션 조회 실패 — 있으면 두 칸을 잠그고 저장하지 않는다(빈 목록을 「퍼미션 0건」으로 오해하지 않게). */
  error: string | null;
}
interface GroupState {
  roleId: string;
  groups: RoleGroupRow[];
  userCnt: number | null;
  loading: boolean;
  error: boolean;
}
interface RolePick {
  roleId: string;
  folder: string;
}
interface FolderObjState {
  /** `${roleId}|${폴더}` — 지금 고른 것과 다르면 쓰지 않는다. */
  scope: string;
  objs: FolderObjRow[];
  loading: boolean;
  failed: boolean;
}

const EMPTY_PERM: PermState = { roleId: "", draft: EMPTY_DRAFT, loading: false, error: null };
const EMPTY_GROUP: GroupState = { roleId: "", groups: [], userCnt: null, loading: false, error: false };
const NO_PICK: RolePick = { roleId: "", folder: "" };
const EMPTY_FOLDER_OBJS: FolderObjState = { scope: "", objs: [], loading: false, failed: false };
const NO_PICKS: { scope: string; ids: string[] } = { scope: "", ids: [] };
const EMPTY_OBJS: FolderObjRow[] = [];
const EMPTY_IDS: string[] = [];

const SYSADMIN_PERM_MSG = "시스템 관리자는 퍼미션 없이 모든 화면의 모든 버튼을 씁니다.";
const SYSADMIN_ADD_MSG = "시스템 관리자에게는 추가할 퍼미션이 없습니다.";
const NO_ROLE_MSG = "역할을 고르세요.";
const DELETED_ROLE_MSG = "삭제할 역할입니다. 퍼미션을 바꾸지 않습니다.";
const PERM_LOAD_FAIL_MSG = "퍼미션을 불러오지 못했습니다. 다시 조회하세요.";

function saveDoneMessage(roleCnt: number | null, perm: { cnt_merge?: number; cnt_delete?: number } | null): string {
  const parts: string[] = [];
  if (roleCnt !== null) parts.push(`역할 ${roleCnt}건`);
  if (perm) parts.push(`퍼미션 추가·변경 ${perm.cnt_merge ?? 0}건 · 빼기 ${perm.cnt_delete ?? 0}건`);
  return `${parts.join(", ")} 저장되었습니다.`;
}

// ── 역할 목록 ────────────────────────────────────────────────────────────────

interface RoleListPanelProps {
  rows: RoleGridRow[];
  count: number;
  selectedKey: string | null;
  isSearching: boolean;
  isSaving: boolean;
  onSelect: (key: string) => void;
  onDataChange: (newData: Record<string, unknown>[], addedRowKey?: string) => void;
  onRowCancel: () => void;
  /** 목록 ↔ 중복 지도 바꾸기(D37). */
  view: "list" | "map";
  onViewChange: (v: "list" | "map") => void;
  /** 「중복 지도」 보기일 때 목록 자리에 그릴 것. */
  mapNode: ReactNode;
}

const VIEW_OPTIONS = [
  { value: "list", label: "목록" },
  { value: "map", label: "중복 지도" },
];

export const RoleListPanel = memo(function RoleListPanel({
  rows,
  count,
  selectedKey,
  isSearching,
  isSaving,
  onSelect,
  onDataChange,
  onRowCancel,
  view,
  onViewChange,
  mapNode,
}: RoleListPanelProps) {
  const buttons = useMemo(
    // [행취소]는 체크가 아니라 고른 행(selectedKey)에 일한다 — AI 확인 카드가 그 행을 싣는다(13i).
    () => [{ id: "btn_rowCancel", label: "행취소", onClick: onRowCancel, disabled: isSearching || isSaving, aiTarget: "selected" as const }],
    [onRowCancel, isSearching, isSaving],
  );
  const handleRowClick = useCallback((row: Record<string, unknown>) => onSelect(getRowKey(row as GridRow)), [onSelect]);
  const { labelOf: ynLabelOf } = useUseYnOptions();
  const columns = useMemo(() => roleColumns(ynLabelOf), [ynLabelOf]);
  return (
    <GridPanel
      title="역할 목록"
      count={count}
      showAddButton
      showCopyButton
      showDeleteButton
      buttons={buttons}
      data={rows}
      rowKey="__rowId"
      columns={columns}
      selectedRowKey={selectedKey}
      onDataChange={onDataChange}
      loading={isSaving}
      titleExtra={<SegmentedControl value={view} onChange={(v) => onViewChange(v === "map" ? "map" : "list")} options={VIEW_OPTIONS} ariaLabel="보기" />}
    >
      {view === "map" ? (
        mapNode
      ) : (
        <AgDataGrid
          gridId="roleList"
          columnSizing="fixed"
          columns={columns}
          data={rows}
          rowKey="__rowId"
          sortable
          highlightedRowKey={selectedKey}
          onRowClick={handleRowClick}
          loading={isSearching}
          loadingMessage="조회 중..."
          emptyMessage="조회된 역할이 없습니다."
        />
      )}
    </GridPanel>
  );
});

// ── 상세 ─────────────────────────────────────────────────────────────────────

const ASK_BOX: CSSProperties = {
  marginTop: 6,
  padding: "6px 8px",
  border: "1px solid var(--color-warning)",
  background: "var(--color-warning-soft)",
  borderRadius: 4,
};
const ASK_ROW: CSSProperties = { display: "flex", gap: 6, marginTop: 6 };
const CHIPS: CSSProperties = { display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" };
const INLINE: CSSProperties = { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" };

interface RoleDetailPanelProps {
  /** 루트가 저장·행 전환 때 초안을 읽는 핸들(R12 — 입력 초안은 이 패널 안에만 있다). */
  ref?: Ref<DetailDraftHandle<RoleGridRow>>;
  selected: RoleGridRow | null;
  groups: RoleGroupRow[];
  groupsLoading: boolean;
  groupsError: boolean;
  userCnt: number | null;
  /** 사용 안 함 확인 문구의 퍼미션 수 — 초안 기준(불러오기 전이면 저장된 PERM_CNT). -1 = 모두. */
  permCnt: number;
  /** 초안을 목록 행에 반영(blur·행 전환·저장 직전). 안정된 함수를 넘긴다. */
  onCommit: (draft: RoleGridRow) => void;
  /** 권한 작업대에서 이 역할 보기(f7). 없으면 단추를 잠근다. */
  onOpenBench?: (roleId: string) => void;
}

/**
 * 상세 정보 — 성능(화면 성능 가이드 R12): 입력 초안은 이 패널 안(useDetailDraft)에만 있다. 한 글자 입력은 이 패널만 다시 그리고,
 * 화면 루트·역할 목록 그리드에는 blur·행 전환·저장 직전에만 `onCommit` 으로 알린다. 사용 안 함 확인 상자 상태도 여기 둔다.
 */
const RoleDetailPanel = memo(function RoleDetailPanel({
  ref,
  selected,
  groups,
  groupsLoading,
  groupsError,
  userCnt,
  permCnt,
  onCommit,
  onOpenBench,
}: RoleDetailPanelProps) {
  const { draft, setDraft, containerProps, handle } = useDetailDraft<RoleGridRow>(selected, {
    onCommit: (d) => onCommit(d),
    rowKey: getRowKey,
  });
  useImperativeHandle(ref, () => handle, [handle]);
  /**
   * 사용 안 함 확인을 기다리는 행 — 물을 때의 목록 행(selected) 참조째 둔다. 행취소·행 전환·다시 조회로 목록 행이 바뀌면
   * 참조가 달라져 상자가 사라진다(되돌린 행에 「사용 안 함」이 다시 써지지 않게).
   */
  const [askUseOff, setAskUseOff] = useState<{ row: RoleGridRow | null; key: string } | null>(null);

  /** 한 칸 바꾸기 — 늘 최신 초안 위에서 계산한다(연속 입력에도 낡은 값을 쓰지 않는다). */
  const onField = useCallback(
    (field: string, value: string) => {
      const cur = handle.getDraft();
      if (cur) setDraft(withRoleField(cur, field, value));
    },
    [handle, setDraft],
  );
  const onUseChange = useCallback(
    (v: string) => {
      const cur = handle.getDraft();
      if (!cur) return;
      if (v === "N" && String(cur.USE_TP ?? "Y") !== "N" && cur.nativeeditor_status !== "inserted") {
        setAskUseOff({ row: selected, key: getRowKey(cur) });
        return;
      }
      setAskUseOff(null);
      onField("USE_TP", v);
    },
    [handle, onField, selected],
  );
  const onUseConfirm = useCallback(() => {
    setAskUseOff(null);
    onField("USE_TP", "N");
  }, [onField]);
  const onUseCancel = useCallback(() => setAskUseOff(null), []);

  if (!draft) {
    return (
      <CardFrame title="상세 정보" testId="role-detail">
        <MutedText>역할을 선택하거나 행을 추가하세요.</MutedText>
      </CardFrame>
    );
  }
  const isNewRow = draft.nativeeditor_status === "inserted";
  const roleId = String(draft.ROLE_ID ?? "");
  const people = userCnt ?? Number(draft.USER_CNT ?? 0);
  return (
    <CardFrame title="상세 정보" testId="role-detail">
      <div {...containerProps}>
      <RoleDetailFields
        variant="screen"
        value={draft}
        isNew={isNewRow}
        onField={onField}
        onUseChange={onUseChange}
        useExtra={
          askUseOff !== null && askUseOff.row === selected && askUseOff.key === getRowKey(draft) ? (
            <div role="alert" style={ASK_BOX} data-testid="role-use-off-ask">
              <div>{roleOffMessage(String(draft.ROLE_NM || roleId), people, permCnt)}</div>
              <div style={ASK_ROW}>
                <Button size="sm" variant="danger" onClick={onUseConfirm}>
                  사용 안 함으로 두기
                </Button>
                <Button size="sm" onClick={onUseCancel}>
                  그만두기
                </Button>
              </div>
            </div>
          ) : null
        }
      >
          <tr>
            <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="ROLE_GROUPS" meta={false} label="들어 있는 그룹" /></th>
            <td style={DETAIL_VALUE_CELL}>
              {isNewRow ? (
                <MutedText>새 역할입니다. 저장한 뒤 역할 그룹 관리에서 그룹에 넣습니다.</MutedText>
              ) : groupsLoading ? (
                <MutedText>불러오는 중…</MutedText>
              ) : groupsError ? (
                <MutedText>그룹을 불러오지 못했습니다. 다시 조회하세요.</MutedText>
              ) : groups.length === 0 ? (
                <MutedText>없음 — 아무도 받지 않습니다</MutedText>
              ) : (
                <div style={CHIPS}>
                  {groups.map((g) => (
                    <Badge
                      key={g.ROLE_GROUP_ID}
                      label={`${g.ROLE_GROUP_NM || g.ROLE_GROUP_ID} ${numLabel(g.USER_CNT ?? 0)}명`}
                      tone={g.USE_TP === "N" ? "warning" : "neutral"}
                      title={g.ROLE_GROUP_ID}
                    />
                  ))}
                  <MutedText>넣고 빼기는 역할 그룹 관리에서 합니다.</MutedText>
                </div>
              )}
            </td>
          </tr>

          <tr>
            <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="USER_CNT" meta={false} label="받은 사람" /></th>
            <td style={DETAIL_VALUE_CELL}>
              <div style={INLINE}>
                <span>
                  <b>{isNewRow ? 0 : numLabel(people)}</b>명
                </span>
                <Button
                  size="sm"
                  disabled={!onOpenBench || isNewRow || !roleId}
                  title={onOpenBench ? undefined : "권한 작업대 연결은 준비 중입니다."}
                  onClick={() => onOpenBench?.(roleId)}
                >
                  권한 작업대에서 이 역할 보기
                </Button>
              </div>
            </td>
          </tr>
      </RoleDetailFields>
      </div>
    </CardFrame>
  );
});

/** 점검 칸을 붙인 사본 캐시(행 객체 → 점검 줄 · 이름이 같으면 같은 사본). 행 객체가 사라지면 같이 사라진다. */
const AUG_CACHE = new WeakMap<object, { check: RoleCheckRow; nm: string | undefined; out: RoleGridRow }>();

// ── 퍼미션 초안 보조 — 저장 전 새 역할 행도 초안을 들고 있다(A4, 소유자 = `__new:<행 키>`) ──

/** 이 소유자의 초안. 다른 역할의 것이면 빈 초안. */
function draftOwnedBy(p: PermState, owner: string): PermDraft {
  return p.roleId === owner ? p.draft : EMPTY_DRAFT;
}

const NEW_OWNER_PREFIX = "__new:";

/** 점검 탭 · 저장 전 확인에서 쓰는 저장 전 확인 결과(요청 지문 sig 와 함께). */
interface PreResult {
  sig: string;
  summary: CheckPermsSummary | null;
  rank: RoleRankRow[];
  error: string | null;
}
const NO_PRE: PreResult = { sig: "", summary: null, rank: [], error: null };

/** 점검 불러오기 결과. */
interface CheckState {
  rows: RoleCheckRow[];
  summary: RoleCheckSummary | undefined;
  loading: boolean;
  error: boolean;
}
const NO_CHECK: CheckState = { rows: [], summary: undefined, loading: false, error: false };

interface RankState {
  roleId: string;
  rows: RoleRankRow[];
  loading: boolean;
  error: boolean;
}
const EMPTY_SET: ReadonlySet<string> = new Set();
const NO_RANK: RankState = { roleId: "", rows: [], loading: false, error: false };

interface MapState {
  key: string;
  data: SearchRoleMapResult | null;
  loading: boolean;
  error: boolean;
}
const NO_MAP: MapState = { key: "", data: null, loading: false, error: false };

/** 저장 사유 창 상태 — 저장을 이어 갈 값을 들고 있다. */
interface SimAsk {
  message: string;
  maxLen: number;
  compareRoleId: string | null;
  run: (simReason: string) => Promise<void>;
}

/** 정리 상태 · 칩 · 순위 버튼을 못 쓰는 이유(권한 없음). */
const NO_RIGHT_MSG = "이 작업 권한이 없습니다.";
/** 합치기 · 비교 창 대상이 저장 안 한 새 역할일 때. */
const NEW_COMPARE_MSG = "저장한 뒤 비교할 수 있습니다."

// ── 화면 ─────────────────────────────────────────────────────────────────────

export default function CommRoleMngPage() {
  const { showMessage } = useMessage();
  const useYn = useUseYnOptions();

  // 새 창으로 분리할 때 이어받는 상태(useCarryState) — 조회 조건·선택 키는 가볍게, 조회 결과 행은 bulky.
  // 퍼미션·그룹·폴더 오브젝트는 고른 역할이 정해지면 다시 조회하므로 이어받지 않는다(useState).
  const [filters, setFilters] = useCarryState<CommRoleMngFilters>("filters", DEFAULT_FILTERS);
  const [isSearching, setIsSearching] = useState(false);
  /** 역할 목록을 한 번이라도 조회했는가(작업대에서 넘긴 역할을 찾을 때를 고른다). */
  const [searched, setSearched] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [rows, setRows] = useCarryState<RoleGridRow[]>("rows", [], { bulky: true });
  const [selectedKey, setSelectedKey] = useCarryState<string | null>("selectedKey", null);
  const restored = useCarryRestored();

  const [menus, setMenus] = useState<RoleMenuLov[]>([]);

  const [perm, setPerm] = useState<PermState>(EMPTY_PERM);
  const [groupInfo, setGroupInfo] = useState<GroupState>(EMPTY_GROUP);
  const [permFolderPick, setPermFolderPick] = useState<RolePick>(NO_PICK);
  const [addFolderPick, setAddFolderPick] = useState<RolePick>(NO_PICK);
  const [folderObjs, setFolderObjs] = useState<FolderObjState>(EMPTY_FOLDER_OBJS);
  const [picks, setPicks] = useState(NO_PICKS);
  const [addLevel, setAddLevel] = useState<AddLevel>("read");
  const [objReload, setObjReload] = useState(0);
  /** 상세 패널 핸들 — 입력 초안은 패널 안에만 있다(R12). 저장·행취소·작업대 열기 때 읽는다. */
  const detailRef = useRef<DetailDraftHandle<RoleGridRow>>(null);

  // ── 점검(D37) ──
  const rbac = useUserButtonRbac();
  /** 점검 조회 조건 — 목록을 화면에서 거른다(A14). 조회 조건 칸이라 분리 창으로 이어받는다. */
  const [checkFilter, setCheckFilter] = useCarryState<CheckFilter>("checkFilter", "all");
  const [check, setCheck] = useState<CheckState>(NO_CHECK);
  /** 조회 조건에 안 걸려 목록에 없는 역할의 이름(가장 비슷한 역할 칸용). */
  const [extraNames, setExtraNames] = useState<ReadonlyMap<string, string>>(new Map());
  const [listView, setListView] = useState<"list" | "map">("list");
  const [sideTab, setSideTab] = useState<"detail" | "check">("detail");
  const [rank, setRank] = useState<RankState>(NO_RANK);
  const [pre, setPre] = useState<PreResult>(NO_PRE);
  const [mapFolder, setMapFolder] = useState("");
  const [mapState, setMapState] = useState<MapState>(NO_MAP);
  const [keepAsk, setKeepAsk] = useState<string | null>(null);
  /** 아래 탭 — 「이 역할의 퍼미션」 | 「비교」(L5). */
  const [botTab, setBotTab] = useState<"perm" | "cmp">("perm");
  /** 비교 대상: a = 기준 역할, b = 상대. a 가 지금 고른 역할과 다르면 쓰지 않는다(기본 상대 = 가장 비슷한 역할). */
  const [cmp, setCmp] = useState<{ a: string; b: string | null }>({ a: "", b: null });
  /** 합치기 · 사용 안 함 · 나누기 창. */
  const [cleanAsk, setCleanAsk] = useState<
    | { kind: "merge"; retire: string; keep: string }
    | { kind: "off"; roleId: string }
    | { kind: "split"; roleId: string; tp: "FOLDER" | "SCREEN" | "PLUS"; picked: readonly string[]; plusBase: string | null }
    | null
  >(null);
  /** 「이 역할의 퍼미션」 화면 체크(나누기용) — 역할이 바뀌면 비운다. */
  const [splitPick, setSplitPick] = useState<{ roleId: string; ids: ReadonlySet<string> }>({ roleId: "", ids: new Set() });
  const [simAsk, setSimAsk] = useState<SimAsk | null>(null);

  const selected = useMemo<RoleGridRow | null>(() => {
    if (!selectedKey) return null;
    return rows.find((r) => getRowKey(r) === selectedKey) ?? null;
  }, [rows, selectedKey]);

  const nameMap = useMemo(() => {
    const m = new Map<string, string>(extraNames);
    for (const r of rows) {
      const id = String(r.ROLE_ID ?? "");
      if (id && r.ROLE_NM) m.set(id, String(r.ROLE_NM));
    }
    return m;
  }, [rows, extraNames]);
  const nameOf = useCallback((id: string) => nameMap.get(id) || id, [nameMap]);
  const checkMap = useMemo(() => new Map(check.rows.map((c) => [c.ROLE_ID, c])), [check.rows]);

  /** 목록에 보이는 행 = 점검 조건에 맞는 행 + 고친 행(고친 행은 늘 보인다). 점검 칸을 붙인 사본이다. */
  // 점검 칸을 붙인 사본은 (행 · 점검 줄 · 비슷한 역할 이름)이 같으면 같은 객체를 돌려준다 — 상세 칸 blur 한 번에 모든 행이 새 객체가 되지 않게(R12).
  const gridRows = useMemo<RoleGridRow[]>(() => {
    const out: RoleGridRow[] = [];
    for (const r of rows) {
      const c = checkMap.get(String(r.ROLE_ID ?? ""));
      if (!r.nativeeditor_status && !matchesFilter(c, checkFilter)) continue;
      if (!c) {
        out.push(r);
        continue;
      }
      const nm = c.SIM_ROLE_ID ? nameOf(c.SIM_ROLE_ID) : undefined;
      const hit = AUG_CACHE.get(r);
      if (hit && hit.check === c && hit.nm === nm) {
        out.push(hit.out);
        continue;
      }
      const aug: RoleGridRow = { ...r, __check: c, __simNm: nm };
      AUG_CACHE.set(r, { check: c, nm, out: aug });
      out.push(aug);
    }
    return out;
  }, [rows, checkMap, checkFilter, nameOf]);
  const visibleCount = useMemo(() => gridRows.filter((r) => r.nativeeditor_status !== "deleted").length, [gridRows]);

  /**
   * 퍼미션·그룹 조회 대상 — 선택된 "저장된" 역할의 ROLE_ID. 신규(inserted) 행은 아직 DB 에 없다.
   * 행 key 가 아니라 ROLE_ID 로 본다(재조회로 key 가 바뀌어도 같은 역할이면 다시 부르지 않는다).
   */
  const isNewRow = selected?.nativeeditor_status === "inserted";
  const selectedRoleId = selected && !isNewRow ? String(selected.ROLE_ID ?? "") : "";
  const sysAdmin = isSysAdmin(selected);
  /** 퍼미션 초안의 주인 — 저장된 역할 = ROLE_ID, 저장 전 새 행 = `__new:<행 키>`(A4). */
  const permOwner = isNewRow && selectedKey ? `${NEW_OWNER_PREFIX}${selectedKey}` : selectedRoleId;

  // 행삭제로 지울 역할 — 역할을 먼저 지우고 퍼미션을 보내면 FK 오류·고아 줄이 되므로 퍼미션을 잠근다.
  const isDeletedRow = selected?.nativeeditor_status === "deleted";
  const permLoadFailed = !!selectedRoleId && perm.roleId === selectedRoleId && perm.error !== null;
  const permBlocked = !selected
    ? NO_ROLE_MSG
    : isDeletedRow
      ? DELETED_ROLE_MSG
      : sysAdmin
        ? SYSADMIN_PERM_MSG
        : permLoadFailed
          ? PERM_LOAD_FAIL_MSG
          : null;
  const addBlocked = !selected
    ? NO_ROLE_MSG
    : isDeletedRow
      ? DELETED_ROLE_MSG
      : sysAdmin
        ? SYSADMIN_ADD_MSG
        : permLoadFailed
          ? PERM_LOAD_FAIL_MSG
          : null;

  const draft = permOwner ? draftOwnedBy(perm, permOwner) : EMPTY_DRAFT;
  const permLoading = !!permOwner && perm.roleId === permOwner && perm.loading;
  // 지울 역할의 퍼미션 변경은 저장하지 않으므로 세지 않는다(행취소하면 다시 센다).
  const pendingCnt = useMemo(() => (isDeletedRow ? 0 : pendingCount(draft)), [draft, isDeletedRow]);
  // 퍼미션을 불러오는 중이거나 저장 중이면 초안을 고치지 못하게 한다(응답·재조회가 덮어써 고친 것이 사라지지 않게).
  const permBusy = permLoading || isSaving;
  const permBusyRef = useRef(false);
  /** 사용 안 함 확인 문구의 퍼미션 수 — 초안 기준(시안 lgRoleNext: roleScreens(DRAFT)). */
  const detailPermCnt = sysAdmin
    ? -1
    : permOwner && perm.roleId === permOwner && !perm.loading && perm.error === null
      ? liveCount(draft)
      : Number(selected?.PERM_CNT ?? 0) || 0;

  // 확인 창·고르기 판정이 읽는 최신 값(콜백을 다시 만들지 않으려고 ref 로 둔다).
  const pendingRef = useRef(0);
  const selectedKeyRef = useRef<string | null>(selectedKey);
  useEffect(() => {
    pendingRef.current = pendingCnt;
    selectedKeyRef.current = selectedKey;
    permBusyRef.current = permBusy;
  }, [pendingCnt, selectedKey, permBusy]);

  // ── LoV (Form onload · 조회 · 다른 화면 저장 뒤) ──
  // 폴더 목록은 메뉴 관리에서 바뀐다 — 처음 한 번만 읽으면 새 폴더가 「메뉴에서 오브젝트 추가」 고르기에 안 보인다.
  const lovSeq = useRef(0);
  // 받는 중이면 그 요청을 함께 쓴다 — 화면을 처음 열 때 onload 와 SearchArea autoSearch 의 조회(reloadAll)가 거의 함께 부른다.
  // onload 호출은 지우지 않는다: 복원된 탭·떠 있는 창처럼 autoSearch 가 건너뛰는 경우에도 LoV 가 차야 한다.
  const lovInFlight = useRef<Promise<void> | null>(null);
  const loadMenus = useCallback((): Promise<void> => {
    if (lovInFlight.current) return lovInFlight.current;
    const seq = ++lovSeq.current;
    const run = (async () => {
      try {
        const lov = await apiLoadLov();
        if (seq === lovSeq.current) setMenus(lov.menus ?? []);
      } catch (e) {
        if (seq === lovSeq.current) setError(bizErrorText(e, "LoV 조회 실패"));
      } finally {
        lovInFlight.current = null;
      }
    })();
    lovInFlight.current = run;
    return run;
  }, []);
  useEffect(() => {
    void loadMenus();
  }, [loadMenus]);

  // ── 역할 고르기 — 저장하지 않은 퍼미션 변경이 있으면 확인 ──
  const requestSelect = useCallback(
    (key: string | null) => {
      if (key === selectedKeyRef.current) return;
      const n = pendingRef.current;
      if (n > 0) {
        showMessage({
          alertType: "confirm",
          title: "퍼미션 변경 버리기",
          message: `저장하지 않은 퍼미션 변경 ${n}건이 있습니다. 버리고 다른 역할을 볼까요?`,
          onConfirm: () => setSelectedKey(key),
        });
        return;
      }
      setSelectedKey(key);
    },
    [showMessage, setSelectedKey],
  );

  // ── 고른 역할의 퍼미션·그룹 (순번으로 낡은 응답을 버린다, 두 조회의 실패는 따로 본다) ──
  const detailSeq = useRef(0);
  const loadRoleDetail = useCallback(async (roleId: string) => {
    const seq = ++detailSeq.current;
    setPerm({ roleId, draft: EMPTY_DRAFT, loading: true, error: null });
    setGroupInfo({ roleId, groups: [], userCnt: null, loading: true, error: false });
    const [pm, gr] = await Promise.allSettled([apiSearchCmRoleMap(roleId), apiSearchRoleGroups(roleId)]);
    if (seq !== detailSeq.current) return;
    if (pm.status === "fulfilled") {
      setPerm({ roleId, draft: draftFromRows(pm.value.perms ?? []), loading: false, error: null });
    } else {
      const msg = bizErrorText(pm.reason, "퍼미션 조회 실패");
      setPerm({ roleId, draft: EMPTY_DRAFT, loading: false, error: msg });
      setError(msg);
    }
    if (gr.status === "fulfilled") {
      setGroupInfo({ roleId, groups: gr.value.groups ?? [], userCnt: gr.value.USER_CNT ?? null, loading: false, error: false });
    } else {
      setGroupInfo({ roleId, groups: [], userCnt: null, loading: false, error: true });
      if (pm.status === "fulfilled") setError(bizErrorText(gr.reason, "그룹 조회 실패"));
    }
  }, []);

  // ── 점검 불러오기(searchRoleCheck) — 목록을 불러올 때마다 함께. 실패해도 목록은 그대로 쓴다 ──
  const checkSeq = useRef(0);
  const loadChecks = useCallback(async (f: CommRoleMngFilters) => {
    const seq = ++checkSeq.current;
    setCheck((p) => ({ ...p, loading: true, error: false }));
    const filtered = !!(f.edt_ROLE_ID || f.edt_ROLE_NM || f.cbo_USE_TP);
    try {
      // 조회 조건에 걸러진 역할의 이름도 「가장 비슷한 역할」 칸에 쓰므로 조건이 있으면 전체 이름을 따로 읽는다.
      const [res, all] = await Promise.all([
        apiSearchRoleCheck(),
        filtered ? apiSearchCmRole(DEFAULT_FILTERS).catch(() => null) : Promise.resolve(null),
      ]);
      if (seq !== checkSeq.current) return;
      setCheck({ rows: res.checks, summary: res.summary[0], loading: false, error: false });
      setExtraNames(new Map((all?.ds_main ?? []).map((r) => [String(r.ROLE_ID ?? ""), String(r.ROLE_NM ?? "")])));
    } catch {
      if (seq !== checkSeq.current) return;
      setCheck({ ...NO_CHECK, error: true });
    }
  }, []);

  // ── search (action=search) ──
  /** 마지막 조회의 행(행취소 때 고친 값을 되돌린다). 분리 창으로 이어받은 행은 없다 → 상태만 지운다. */
  const origRef = useRef<Map<string, RoleGridRow>>(new Map());
  /** 조회 후 고른 행의 ROLE_ID 를 돌려준다(없으면 null). */
  const loadList = useCallback(
    async (
      f: CommRoleMngFilters,
      opts?: { preferRoleId?: string; silent?: boolean; saved?: readonly RoleRow[] },
    ): Promise<string | null> => {
      setIsSearching(true);
      setError(null);
      try {
        const payload = await apiSearchCmRole(f);
        // 저장 뒤: 저장한 역할이 조건에 안 걸려 빠졌으면 저장 응답의 그 줄을 맨 위에 붙여 고른 채로 둔다(z2fix2 e)
        const list = keepSavedRole(payload.ds_main ?? [], opts?.preferRoleId, opts?.saved).map((r, i) => ({
          ...withSyntheticId(r, i),
          nativeeditor_status: "" as RowStatus,
        }));
        setRows(list);
        void loadChecks(f);
        origRef.current = new Map(list.map((r) => [getRowKey(r), r]));
        let picked: string | null = null;
        if (list.length > 0) {
          // 보고 있던 역할이 결과에 남아 있으면 그 행을 유지한다(없을 때만 첫 행).
          const prefer = opts?.preferRoleId
            ? list.find((r) => String(r.ROLE_ID ?? "") === opts.preferRoleId)
            : undefined;
          const row = prefer ?? list[0];
          setSelectedKey(getRowKey(row));
          picked = String(row.ROLE_ID ?? "") || null;
        } else {
          setSelectedKey(null);
        }
        if (!opts?.silent) {
          showMessage({ message: `${list.length}건 조회 되었습니다.`, toast: true });
        }
        return picked;
      } catch (e) {
        setError(bizErrorText(e, "조회 실패"));
        setRows([]);
        setSelectedKey(null);
        return null;
      } finally {
        setIsSearching(false);
        setSearched(true);
      }
    },
    [showMessage, setRows, setSelectedKey, loadChecks],
  );

  const handleFilterChange = useCallback(
    (k: keyof CommRoleMngFilters, v: string) => setFilters((p) => ({ ...p, [k]: v })),
    [setFilters],
  );

  /**
   * 목록·고른 역할의 퍼미션·그룹·폴더 오브젝트·폴더 LoV 를 지금 조건으로 다시 읽는다(보던 역할 유지).
   * silent = 다른 화면 저장 뒤 탭 복귀(건수 토스트 없음).
   */
  const reloadAll = useCallback(
    (silent: boolean) =>
      void (async () => {
        const prevRoleId = selectedRoleId;
        void loadMenus();
        const kept = await loadList(filters, { preferRoleId: prevRoleId || undefined, silent });
        // 같은 역할이 남으면 ROLE_ID 가 그대로라 퍼미션 조회 effect 가 돌지 않는다 → 퍼미션·그룹·폴더 오브젝트를 직접 다시 부른다.
        // 다른 역할로 바뀌면 effect 가 부른다(여기서 부르지 않아 두 호출이 겹치지 않는다).
        if (kept && kept === prevRoleId) {
          void loadRoleDetail(kept);
          setObjReload((n) => n + 1);
        }
      })(),
    [filters, selectedRoleId, loadList, loadRoleDetail, loadMenus],
  );

  // 다른 화면(권한 작업대 적용·메뉴/오브젝트/역할 그룹/사용자 저장)이 권한 자료를 바꾸면, 이 탭으로 돌아올 때 한 번 다시 읽는다.
  // 같은 역할 행을 다시 눌러도 선택이 같아 다시 읽지 않으므로 이것이 없으면 조회 단추를 눌러야만 새 값이 보인다.
  // 저장하지 않은 변경이 있으면 덮지 않고 미룬다(false — 조회 단추는 확인을 거쳐 다시 읽는다).
  const permChange = usePermChangeRefresh("commRoleMng", () => {
    if (!searched && !restored) return;
    if (isSearching || isSaving) return false;
    if (pendingRef.current > 0 || rows.some((r) => r.nativeeditor_status) || detailRef.current?.isDirty()) return false;
    reloadAll(true);
  });

  const handleSearch = useCallback(() => {
    const run = () => {
      permChange.markFresh();
      reloadAll(false);
    };
    const n = pendingRef.current;
    if (n > 0) {
      showMessage({
        alertType: "confirm",
        title: "퍼미션 변경 버리기",
        message: `저장하지 않은 퍼미션 변경 ${n}건이 있습니다. 버리고 다시 조회할까요?`,
        // 다시 조회하면 초안이 서버 값으로 바뀐다.
        onConfirm: run,
      });
      return;
    }
    run();
  }, [reloadAll, permChange, showMessage]);

  /** B-002 초기화 (fn_reset, xfdl:634) — 조회 조건만 비운다. */
  const handleReset = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
    setCheckFilter("all");
  }, [setFilters, setCheckFilter]);

  useEffect(() => {
    if (!selectedRoleId) return;
    // 조회 결과를 상태에 담는 비동기 호출이라 effect 안 setState 규칙에 걸린다(의도된 동작).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadRoleDetail(selectedRoleId);
  }, [selectedRoleId, loadRoleDetail]);

  // 복원됐는데 행이 없으면 이어받은 조건으로 조회한다. 복원 아닌 첫 조회는 SearchArea autoSearch 가 한다(설계 2026-10-07-search-defaults §6.4).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (restored && rows.length === 0) void loadList(filters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 이 역할의 퍼미션: 폴더 거르기 · 칩 ──
  const permFolderOpt = useMemo(() => folderFilterOptions(draft, menus), [draft, menus]);
  const permFolder = effectiveFolder(
    permFolderPick.roleId === permOwner ? permFolderPick.folder : "",
    permFolderOpt,
  );
  const permRows = useMemo(() => viewRows(draft, permFolder), [draft, permFolder]);
  const permCount = sysAdmin ? -1 : liveCount(draft);

  const handlePermFolderChange = useCallback(
    (folder: string) => setPermFolderPick({ roleId: permOwner, folder }),
    [permOwner],
  );

  const updateDraft = useCallback(
    (fn: (d: PermDraft) => PermDraft) => {
      if (permBusyRef.current || !permOwner) return;
      setPerm((p) => {
        // 저장 전 새 행은 아직 초안이 없을 수 있다 — 빈 초안에서 시작한다. 저장된 역할은 불러온 초안이 이 역할 것일 때만 고친다.
        const isNew = permOwner.startsWith(NEW_OWNER_PREFIX);
        if (p.roleId !== permOwner && !isNew) return p;
        const cur = draftOwnedBy(p, permOwner);
        const d = fn(cur);
        if (d === cur) return p;
        return { roleId: permOwner, draft: d, loading: false, error: null };
      });
    },
    [permOwner],
  );
  const handleBtnChange = useCallback(
    (objectId: string, next: string[]) => updateDraft((d) => setBtns(d, objectId, next)),
    [updateDraft],
  );
  const handlePopChange = useCallback(
    (objectId: string, next: string[]) => updateDraft((d) => setPops(d, objectId, next)),
    [updateDraft],
  );
  const handleRemovePerm = useCallback((objectId: string) => updateDraft((d) => removePerm(d, objectId)), [updateDraft]);
  const handleUndoPerm = useCallback((objectId: string) => updateDraft((d) => undoPerm(d, objectId)), [updateDraft]);

  // ── 메뉴에서 오브젝트 추가 ──
  const addFolderOptions = useMemo<FolderOption[]>(
    () => menus.map((m) => ({ value: m.MENU_ID, label: m.MENU_PATH || m.MENU_NM || m.MENU_ID })),
    [menus],
  );
  const addFolderDefault = menus[0]?.MENU_ID ?? "";
  const addFolder =
    addFolderPick.roleId === permOwner && addFolderPick.folder ? addFolderPick.folder : addFolderDefault;
  const objKey = `${permOwner}|${addFolder}`;

  const objSeq = useRef(0);
  useEffect(() => {
    if (!permOwner || !addFolder || sysAdmin) return;
    const seq = ++objSeq.current;
    const key = `${permOwner}|${addFolder}`;
    // 조회 시작 표시 — effect 안 setState 는 의도된 동작이다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFolderObjs((p) => ({ scope: key, objs: p.scope === key ? p.objs : EMPTY_OBJS, loading: true, failed: false }));
    void (async () => {
      try {
        // 저장 전 새 행은 서버에 역할이 없다 — 역할 ID 를 비워 보낸다(이미 가진 퍼미션 없음).
        const res = await apiSearchFolderObj(isNewRow ? "" : selectedRoleId, addFolder);
        if (seq !== objSeq.current) return;
        setFolderObjs({ scope: key, objs: res.objs ?? [], loading: false, failed: false });
      } catch (e) {
        if (seq !== objSeq.current) return;
        setError(bizErrorText(e, "메뉴 폴더 오브젝트 조회 실패"));
        setFolderObjs({ scope: key, objs: [], loading: false, failed: true });
      }
    })();
  }, [permOwner, isNewRow, selectedRoleId, addFolder, sysAdmin, objReload]);

  const folderObjList = folderObjs.scope === objKey ? folderObjs.objs : EMPTY_OBJS;
  const pickEmpty = pickEmptyMessage(folderObjs.scope === objKey && folderObjs.failed, folderObjList.length);
  const pickable = useMemo(() => pickableObjs(folderObjList, draft), [folderObjList, draft]);
  const pickedIds = useMemo(() => {
    if (picks.scope !== objKey || picks.ids.length === 0) return EMPTY_IDS;
    const ok = new Set(pickable.map((o) => o.OBJECT_ID));
    const ids = picks.ids.filter((id) => ok.has(id));
    return ids.length === picks.ids.length ? picks.ids : ids;
  }, [picks, objKey, pickable]);

  const handleAddFolderChange = useCallback(
    (folder: string) => setAddFolderPick({ roleId: permOwner, folder }),
    [permOwner],
  );
  const handlePickedChange = useCallback(
    (ids: string[]) =>
      // 그리드가 제어형 선택을 맞춘 뒤 같은 목록을 다시 알려도 상태를 바꾸지 않는다(되먹임 방지).
      setPicks((p) =>
        p.scope === objKey && p.ids.length === ids.length && p.ids.every((x, i) => x === ids[i]) ? p : { scope: objKey, ids },
      ),
    [objKey],
  );

  const addObjs = useCallback(
    (objs: FolderObjRow[]) => {
      if (objs.length === 0 || permBusyRef.current || !permOwner) return;
      const owner = permOwner;
      setPerm((p) => {
        if (p.roleId !== owner && !owner.startsWith(NEW_OWNER_PREFIX)) return p;
        const cur = draftOwnedBy(p, owner);
        return { roleId: owner, draft: addFromFolder(cur, objs, addLevel, menus, addFolder), loading: false, error: null };
      });
      setPicks({ scope: objKey, ids: [] });
      // 추가한 줄이 보이게 거르기를 그 폴더(또는 모든 폴더)로 둔다.
      setPermFolderPick({ roleId: owner, folder: "*" });
    },
    [permOwner, addLevel, menus, addFolder, objKey],
  );
  const handleAddPicked = useCallback(() => {
    const ids = new Set(pickedIds);
    addObjs(pickable.filter((o) => ids.has(o.OBJECT_ID)));
  }, [pickable, pickedIds, addObjs]);
  const handleAddAll = useCallback(() => addObjs(pickable), [pickable, addObjs]);

  // ── 행추가 / 행복사 / 행삭제 / 행취소 ──
  const handleRowCancel = useCallback(() => {
    if (!selectedKey) {
      setError("취소할 행을 선택하세요.");
      return;
    }
    const target = rows.find((r) => getRowKey(r) === selectedKey);
    if (!target?.nativeeditor_status) {
      setError("변경된 행이 아닙니다.");
      return;
    }
    // 반영 전 입력도 버린다(행이 조회 값으로 돌아오면 패널이 그 값을 다시 읽는다).
    detailRef.current?.reset(null);
    setRows((prev) => {
      if (target.nativeeditor_status === "inserted") {
        return prev.filter((r) => getRowKey(r) !== selectedKey);
      }
      // 고친 값도 조회 값으로 되돌린다(예: 사용 안 함으로 둔 뒤 행취소하면 다시 「사용」). 조회 값이 없으면 상태만 지운다.
      const orig = origRef.current.get(selectedKey);
      return prev.map((r) =>
        getRowKey(r) === selectedKey ? (orig ?? { ...r, nativeeditor_status: "" as RowStatus }) : r,
      );
    });
    if (target.nativeeditor_status === "inserted") setSelectedKey(null);
  }, [rows, selectedKey, setRows, setSelectedKey]);

  /** 행추가 / 행복사 / 행삭제 통합 (GridPanel showAddButton/showCopyButton/showDeleteButton onDataChange). */
  const handleDataChange = useCallback(
    (newData: Record<string, unknown>[], addedRowKey?: string) => {
      if (addedRowKey) {
        const sourceRow = newData.find(
          (r) => (r as GridRow).__gridTempId === addedRowKey,
        ) as Partial<CommRoleMngRow> | undefined;
        // GridPanel.createEmptyRow 는 columns 전 컬럼을 ""(빈 문자열)로 채워 넘긴다 → 빈 값만 기본값으로 되메운다.
        const base = (sourceRow ?? {}) as Record<string, unknown>;
        const merged: Record<string, unknown> = { ...emptyRow() };
        for (const [k, v] of Object.entries(base)) {
          if (v !== "" && v !== null && v !== undefined) merged[k] = v;
        }
        const newRow: RoleGridRow = {
          ...(merged as CommRoleMngRow),
          // ROLE_ID / ID 는 신규·복사 모두 비운다 — ID 를 입력하면 그 값이 ROLE_ID 가 된다. 집계 칸은 복사하지 않는다.
          ROLE_ID: "",
          ID: "",
          GROUP_CNT: undefined,
          USER_CNT: undefined,
          PERM_CNT: undefined,
          __rowId: addedRowKey,
          __gridTempId: addedRowKey,
          nativeeditor_status: "inserted" as RowStatus,
        };
        const apply = () => {
          setRows((prev) => [...prev, newRow]);
          setSelectedKey(addedRowKey);
        };
        // 저장하지 않은 퍼미션 변경이 있으면 행을 붙이기 전에 묻는다(그만두면 빈 행이 남지 않게).
        const n = pendingRef.current;
        if (n > 0) {
          showMessage({
            alertType: "confirm",
            title: "퍼미션 변경 버리기",
            message: `저장하지 않은 퍼미션 변경 ${n}건이 있습니다. 버리고 새 역할 행을 만들까요?`,
            onConfirm: apply,
          });
          return;
        }
        apply();
      } else {
        // 행삭제 — 쓰는 역할·SYSADMIN 은 막는다(perm-crudfix c4, 서버 ROLE_IN_USE 와 같은 기준). 옛 동작 = 「역할 0건 저장」으로 조용히 끝남
        // 점검 조건으로 가려진 행은 그리드에 없다 — 지운 것으로 보지 않고 그대로 둔다(applyRowDelete).
        const shownKeys = new Set(gridRows.map((r) => getRowKey(r)));
        const res = applyRowDelete(rows, shownKeys, newData as RoleGridRow[], getRowKey);
        if (res.block) {
          setError(res.block);
          return;
        }
        setRows(res.next);
      }
    },
    [rows, gridRows, setRows, setSelectedKey, showMessage],
  );

  // ── 권한 작업대에서 열기(dmes:open-with, f7) — 첫 조회가 끝난 뒤 받은 역할을 고르거나 새 역할 행을 연다 ──
  useOpenWith(
    "commRoleMng",
    (ow, attempt) => {
      // 작업대의 「역할 관리에서 정리」 바로 가기 = 「점검」 탭을 연다(A13).
      if (ow.from === "commPermBench") setSideTab("check");
      const dirty = pendingRef.current > 0 || rows.some((r) => r.nativeeditor_status) || !!detailRef.current?.isDirty();
      const step = openWithStep(ow, rows, getRowKey, attempt, dirty);
      if (step.kind === "new") return void handleDataChange([{ __gridTempId: `__new_ow_${ow.at}` }], `__new_ow_${ow.at}`);
      if (step.kind === "select") return void requestSelect(step.key);
      if (step.kind === "skip") return;
      const f = { ...DEFAULT_FILTERS, edt_ROLE_ID: step.roleId };
      setFilters(f);
      void loadList(f, { preferRoleId: step.roleId });
      return "wait";
    },
    (searched || restored) && !isSearching,
  );

  const handleOpenBench = useCallback((roleId: string) => openBench("commRoleMng", roleId), []);

  /** 상세 초안 → 목록 행(blur·행 전환·저장 직전). 같은 행이 없으면 목록 그대로. */
  const handleDetailCommit = useCallback(
    (d: RoleGridRow) => setRows((prev) => applyRoleDraft(prev, d, getRowKey)),
    [setRows],
  );

  // ── 저장 (B-003): [비슷함 확인(A3)] → 역할 마스터(save) → 퍼미션(saveCmRoleMap) → 재조회 ──
  /** 저장 한 번에 필요한 값(저장 사유 창에서 이어 갈 때 다시 계산하지 않는다). */
  interface SaveCtx {
    effective: RoleGridRow[];
    masterDirty: boolean;
    permSave: ReturnType<typeof saveRows>;
    keepRoleId: string;
    permRoleId: string;
  }

  const executeSave = useCallback(
    async (ctx: SaveCtx, simReason?: string) => {
      const { effective, masterDirty, permSave, keepRoleId, permRoleId } = ctx;
      setIsSaving(true);
      setError(null);
      let roleCnt: number | null = null;
      let savedRoles: RoleRow[] | undefined;
      let permRes: { cnt_merge?: number; cnt_delete?: number } | null = null;
      try {
        if (masterDirty) {
          const payload = effective
            .filter((r) => r.nativeeditor_status)
            .map((r) => ({
              ...stripInternal(r),
              rowStatus: r.nativeeditor_status,
            })) as unknown as CommRoleMngRow[];
          const res = await apiSaveCmRole(payload);
          roleCnt = res.cnt_merge ?? 0;
          savedRoles = res.ds_main;
        }
        let permErr: string | null = null;
        if (permSave.length > 0) {
          try {
            permRes = await apiSaveCmRoleMap(permRoleId, permSave, simReason);
          } catch (e) {
            const code = (e as BusinessError | undefined)?.code;
            const raw = e instanceof Error && e.message.trim() ? e.message : "퍼미션 저장 실패";
            const msg = (code ?? errorCodeOf(raw)).startsWith("PERM_SIM_")
              ? checkErrorText(raw, code)
              : permSaveErrorText(raw, code);
            permErr = roleCnt !== null ? `역할은 저장했지만 퍼미션은 저장하지 못했습니다.\n${msg}` : msg;
          }
        }
        if (roleCnt === null && !permRes) {
          // 아무것도 저장하지 못했다 — 다시 조회하지 않고 초안을 남겨 고칠 수 있게 한다.
          setError(permErr);
          return;
        }
        showMessage({ message: saveDoneMessage(roleCnt, permRes) });
        // 권한 작업대·역할 그룹·사용자 관리 등 다른 탭이 다음에 보일 때 다시 읽게 알린다.
        permChange.notify();
        // 현재 조건으로 다시 조회하고 보던 역할을 유지한다(집계 칸 · 점검 칸이 바뀐다).
        const kept = await loadList(filters, { preferRoleId: keepRoleId || undefined, silent: true, saved: savedRoles });
        // loadList 가 오류를 지우므로 퍼미션 저장 실패는 재조회 뒤에 보인다.
        if (permErr) setError(permErr);
        // 같은 역할이 남으면 ROLE_ID 가 그대로라 퍼미션 조회 effect 가 돌지 않는다 → 퍼미션을 저장했을 때만 직접 다시 부른다.
        // 다른 역할로 바뀌었으면(새 역할 포함) effect 가 부른다. 퍼미션 저장이 실패하면 초안을 남겨 고칠 수 있게 한다.
        if (permRes && kept && kept === selectedRoleId) {
          await loadRoleDetail(kept);
          setObjReload((n) => n + 1);
        }
      } catch (e) {
        setError(bizErrorText(e, "저장 실패 하였습니다."));
      } finally {
        setIsSaving(false);
      }
    },
    [selectedRoleId, filters, loadList, loadRoleDetail, showMessage, permChange],
  );

  const handleSave = useCallback(async () => {
    // 아직 blur 가 안 일어난 입력까지 반영한다(저장 단추는 패널 밖에 있다).
    const detailDraft = detailRef.current?.getDraft() ?? null;
    const detailDirty = detailRef.current?.isDirty() ?? false;
    detailRef.current?.commit();
    const effective = detailDraft && detailDirty ? applyRoleDraft(rows, detailDraft, getRowKey) : rows;
    const masterDirty = effective.some((r) => r.nativeeditor_status);
    // 새 행은 ROLE_ID 가 상세 초안에서 합성되므로 반영 전 초안을 먼저 본다.
    const keepRoleId = String((detailDraft && detailDirty ? detailDraft.ROLE_ID : selected?.ROLE_ID) ?? "");
    const permRoleId = isNewRow ? keepRoleId.trim() : selectedRoleId;
    const permSave =
      permRoleId && !sysAdmin && !isDeletedRow && !permLoadFailed ? saveRows(permRoleId, draft) : [];
    if (!masterDirty && permSave.length === 0) {
      setError("저장할 데이터가 없습니다.");
      return;
    }
    for (const r of effective) {
      if (!r.nativeeditor_status || r.nativeeditor_status === "deleted") continue;
      // 신규 행은 ID 가 있어야 한다(ROLE_ID = 입력한 ID).
      if (r.nativeeditor_status === "inserted") {
        if (!String(r.ID ?? "").trim()) {
          setError("ID 는 필수 입력입니다.");
          return;
        }
        // 접두 없이 입력값 그대로라 기존 역할과 겹칠 수 있다(서버도 ROLE_DUP 으로 거절 — 덮어쓰기 방지).
        const id = String(r.ROLE_ID ?? "").trim();
        if (id && effective.some((o) => o !== r && String(o.ROLE_ID ?? "").trim() === id)) {
          setError(`이미 있는 역할 ID 입니다. (${id})`);
          return;
        }
      }
      if (!r.ROLE_ID || String(r.ROLE_ID).trim().length === 0) {
        setError("역할 ID 가 비어 있습니다. ID 를 입력하세요.");
        return;
      }
    }
    // 역할명 필수(ID 검사 뒤, z2fix2 d — BE 도 ROLE_NM_REQUIRED 로 거절)
    const noName = firstMissingRoleNm(effective);
    if (noName) {
      const id = String(noName.ROLE_ID ?? "").trim();
      setError(`역할명은 필수 입력입니다.${id ? ` (${id})` : ""}`);
      return;
    }
    const emptyBtn = emptyBtnObjects(permSave);
    if (emptyBtn.length > 0) {
      setError(`버튼 권한이 빈 퍼미션이 있습니다(${emptyBtn.join(", ")}). 버튼을 하나 이상 켜거나 「빼기」를 누르세요.`);
      return;
    }

    const ctx: SaveCtx = { effective, masterDirty, permSave, keepRoleId, permRoleId };
    // 비슷함 확인(A3) — 역할 마스터를 저장하기 전에 한다. 같으면 아무것도 보내지 않고, 비슷하면 사유를 받는다.
    // 확인 호출이 실패하면 막지 않는다(서버 saveCmRoleMap 이 같은 규칙으로 다시 검사한다).
    let sim: CheckPermsSummary | null = null;
    const checkRows = permSave.length > 0 ? checkPermRows(draft) : [];
    if (checkRows.length > 0) {
      setIsSaving(true);
      try {
        const r = await apiCheckRolePerms({ roleId: isNewRow ? undefined : permRoleId, perms: checkRows });
        sim = r.summary[0] ?? null;
      } catch {
        sim = null;
      } finally {
        setIsSaving(false);
      }
    }
    const gate = saveGate(sim, nameOf, isNewRow, permRoleId);
    if (gate.kind === "block") {
      setSideTab("check");
      setError(gate.message);
      return;
    }
    if (gate.kind === "ask") {
      setSideTab("check");
      setSimAsk({
        message: gate.message,
        maxLen: gate.maxLen,
        compareRoleId: gate.compareRoleId,
        run: (reason) => executeSave(ctx, reason),
      });
      return;
    }
    await executeSave(ctx);
  }, [rows, selectedRoleId, isNewRow, sysAdmin, isDeletedRow, permLoadFailed, draft, selected, nameOf, executeSave]);

  // ── 점검 탭: 순위 · 저장 전 확인 · 중복 지도 · 작업 버튼 ──
  const checkRight = canDoButton(rbac, "commRoleMng", "searchRoleCheck");
  const canKeep = canDoButton(rbac, "commRoleMng", "saveCleanState");
  const selectedCheck = !isNewRow && selectedRoleId ? (checkMap.get(selectedRoleId) ?? null) : null;

  // 한 역할 대 전체 순위(고른 저장된 역할, 「점검」 탭을 볼 때만)
  const rankSeq = useRef(0);
  useEffect(() => {
    if (sideTab !== "check" || !selectedRoleId || sysAdmin || !checkRight) return;
    const seq = ++rankSeq.current;
    void (async () => {
      try {
        const res = await apiSearchRoleRank(selectedRoleId, 20);
        if (seq === rankSeq.current) setRank({ roleId: selectedRoleId, rows: res.rank, loading: false, error: false });
      } catch {
        if (seq === rankSeq.current) setRank({ roleId: selectedRoleId, rows: [], loading: false, error: true });
      }
    })();
  }, [sideTab, selectedRoleId, sysAdmin, checkRight, check.rows]);
  const rankFor: RankState = rank.roleId === selectedRoleId ? rank : NO_RANK;
  const rankLoading = !!selectedRoleId && sideTab === "check" && rank.roleId !== selectedRoleId;

  // 저장 전 확인 — 퍼미션을 바꿀 때마다(300 ms 늦춤) checkRolePerms. 0줄이면 서버를 부르지 않는다.
  const preActive = !!selected && !isDeletedRow && !sysAdmin && !permLoadFailed && !permLoading && !!permOwner && (isNewRow || pendingCnt > 0);
  const preRows = useMemo(() => (preActive ? checkPermRows(draft) : []), [preActive, draft]);
  const preSig = useMemo(
    () => (preActive && preRows.length > 0 ? JSON.stringify([isNewRow ? "" : selectedRoleId, preRows]) : ""),
    [preActive, preRows, isNewRow, selectedRoleId],
  );
  const preSeq = useRef(0);
  useEffect(() => {
    if (!preSig) return;
    const t = setTimeout(() => {
      const seq = ++preSeq.current;
      void apiCheckRolePerms({ roleId: isNewRow ? undefined : selectedRoleId, perms: preRows }).then(
        (r) => {
          if (seq === preSeq.current) setPre({ sig: preSig, summary: r.summary[0] ?? null, rank: r.rank, error: null });
        },
        (e: unknown) => {
          if (seq === preSeq.current) setPre({ sig: preSig, summary: null, rank: [], error: checkErrorText(e instanceof Error ? e.message : "") });
        },
      );
    }, CHECK_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [preSig, preRows, isNewRow, selectedRoleId]);
  const preState = useMemo<PreCheckState | null>(() => {
    if (!preActive) return null;
    const empty = preRows.length === 0;
    const summary = empty ? EMPTY_PERMS_SUMMARY : pre.summary;
    const fresh = pre.sig === preSig;
    return {
      isNew: isNewRow,
      loading: !empty && !fresh,
      error: !empty && fresh ? pre.error : null,
      verdict: verdictView(summary, nameOf, isNewRow),
      bestRoleId: summary?.BEST_ROLE_ID ?? null,
      bestPct: summary?.BEST_PCT ?? null,
      rank: empty ? [] : pre.rank,
    };
  }, [preActive, preRows, pre, preSig, isNewRow, nameOf]);

  /** 「점검」 탭 이름 — 저장 전 확인이 경고 · 막음이면 표시를 붙여 다른 탭을 보고 있어도 알아챈다. 아니면 할 일 수. */
  const preFlag = preState?.verdict && (preState.verdict.blocks || preState.verdict.tone === "warn" || preState.verdict.tone === "bad");
  const checkTabLabel = preFlag ? "점검 ⚠" : check.summary && check.summary.TODO_CNT > 0 ? `점검 (${check.summary.TODO_CNT})` : "점검";

  // 중복 지도 — 지도 보기일 때만 읽는다(폴더 고르기 · 점검 다시 읽을 때 새로)
  const mapSeq = useRef(0);
  useEffect(() => {
    if (listView !== "map" || !checkRight) return;
    const seq = ++mapSeq.current;
    const key = mapFolder;
    // 읽기 시작 표시 — effect 안 setState 는 의도된 동작이다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMapState((p) => ({ key, data: p.key === key ? p.data : null, loading: true, error: false }));
    void (async () => {
      try {
        const res = await apiSearchRoleMap({ folderId: mapFolder || undefined });
        if (seq === mapSeq.current) setMapState({ key, data: res, loading: false, error: false });
      } catch {
        if (seq === mapSeq.current) setMapState({ key, data: null, loading: false, error: true });
      }
    })();
  }, [listView, mapFolder, checkRight, check.rows]);

  const mapFolderOptions = useMemo(
    () => [{ value: "", label: "모든 폴더" }, ...menus.map((m) => ({ value: m.MENU_ID, label: m.MENU_PATH || m.MENU_NM || m.MENU_ID }))],
    [menus],
  );

  // ── L5: 비교 탭 · 합치기 · 사용 안 함 · 나누기 ──
  const canClean = canDoButton(rbac, "commRoleMng", "applyRoleClean");
  /** 저장 안 한 변경(역할 행 · 퍼미션)이 있으면 합치기 · 나누기 · 사용 안 함을 못 연다 — 서버 계획은 저장된 값 기준이다. */
  const rowsDirty = rows.some((r) => r.nativeeditor_status);
  const cleanBlock = cleanBlockReason({ canClean, isNew: isNewRow, pendingCnt, rowsDirty });

  const openCompare = useCallback(
    (roleB: string | null) => {
      if (!selectedRoleId) {
        showMessage({ message: NEW_COMPARE_MSG, toast: true });
        return;
      }
      setCmp({ a: selectedRoleId, b: roleB });
      setBotTab("cmp");
    },
    [selectedRoleId, showMessage],
  );
  /** 순위 줄 · 사유 창의 「비교」 — 지금 고른 역할과 상대 역할. */
  const handleCompare = useCallback((roleId?: string) => openCompare(roleId ?? null), [openCompare]);
  /** 지도 칸 — 두 역할을 아래 「비교」로(앞 역할을 고르고 뒤 역할을 상대로). */
  const handlePair = useCallback(
    (a: string, b: string) => {
      const target = rows.find((r) => r.nativeeditor_status !== "inserted" && String(r.ROLE_ID ?? "") === a);
      if (!target) {
        showMessage({ message: "목록에 없는 역할입니다. 조회 조건을 풀고 다시 조회하세요.", toast: true });
        return;
      }
      if (getRowKey(target) !== selectedKeyRef.current) requestSelect(getRowKey(target));
      setCmp({ a, b });
      setBotTab("cmp");
    },
    [rows, requestSelect, showMessage],
  );
  const userCntOf = useCallback(
    (id: string) => checkMap.get(id)?.USER_CNT ?? Number(rows.find((r) => String(r.ROLE_ID ?? "") === id)?.USER_CNT ?? 0),
    [checkMap, rows],
  );
  const cmpRoleOptions = useMemo(() => {
    const off = new Set(rows.filter((r) => r.USE_TP === "N").map((r) => String(r.ROLE_ID ?? "")));
    return check.rows
      .filter((c) => !off.has(c.ROLE_ID) && c.ROLE_ID !== selectedRoleId)
      .map((c) => ({ value: c.ROLE_ID, label: `${nameOf(c.ROLE_ID)} (${c.ROLE_ID})` }));
  }, [check.rows, rows, nameOf, selectedRoleId]);
  const existingRoleIds = useMemo<ReadonlySet<string>>(
    () => new Set([...check.rows.map((c) => c.ROLE_ID), ...rows.map((r) => String(r.ROLE_ID ?? ""))]),
    [check.rows, rows],
  );
  const cmpB = cmp.a === selectedRoleId ? cmp.b : (selectedCheck?.SIM_ROLE_ID ?? null);
  const handleCmpB = useCallback((id: string) => setCmp({ a: selectedRoleId, b: id }), [selectedRoleId]);
  const handleCmpMerge = useCallback((retire: string, keep: string) => setCleanAsk({ kind: "merge", retire, keep }), []);

  const splitFolderCnt = selectedCheck?.FOLDER_CNT ?? new Set(Object.values(draft.cur).map((e) => e.MENU_FOLDER_ID)).size;
  const splitPicked = splitPick.roleId === selectedRoleId ? splitPick.ids : EMPTY_SET;
  const openSplit = useCallback(
    (tp: "FOLDER" | "SCREEN" | "PLUS", picked: readonly string[], plusBase: string | null) =>
      selectedRoleId && setCleanAsk({ kind: "split", roleId: selectedRoleId, tp, picked, plusBase }),
    [selectedRoleId],
  );
  const handleCmpSplit = useCallback(
    () => openSplit(selectedCheck ? splitInitialTp(selectedCheck) : "SCREEN", [], selectedCheck?.PLUS_BASE_ROLE_ID ?? null),
    [openSplit, selectedCheck],
  );
  const handlePick = useCallback(
    (objectId: string, on: boolean) =>
      setSplitPick((p) => {
        const cur = p.roleId === selectedRoleId ? p.ids : EMPTY_SET;
        if (cur.has(objectId) === on) return p;
        const next = new Set(cur);
        if (on) next.add(objectId);
        else next.delete(objectId);
        return { roleId: selectedRoleId, ids: next };
      }),
    [selectedRoleId],
  );
  const splitProps = useMemo<RolePermSplitProps>(
    () => ({
      picked: splitPicked,
      onPick: handlePick,
      folderCnt: splitFolderCnt,
      disabledReason: cleanBlock,
      onSplitPicked: () => openSplit("SCREEN", [...splitPicked], selectedCheck?.PLUS_BASE_ROLE_ID ?? null),
      onSplitFolder: () => openSplit("FOLDER", [], selectedCheck?.PLUS_BASE_ROLE_ID ?? null),
    }),
    [splitPicked, handlePick, splitFolderCnt, cleanBlock, openSplit, selectedCheck],
  );

  const actionBlock = useCallback(
    (id: CheckActionId): string | null => {
      if (id === "keep") return canKeep ? null : NO_RIGHT_MSG;
      if (id === "cmp") return null;
      return cleanBlock;
    },
    [canKeep, cleanBlock],
  );
  const handleAction = useCallback(
    (id: CheckActionId) => {
      const c = selectedCheck;
      if (id === "keep") return void setKeepAsk(selectedRoleId || null);
      if (!c || !selectedRoleId) return;
      if (id === "cmp") return openCompare(c.SIM_ROLE_ID);
      if (id === "merge") {
        const other = mergeCounterpart(c);
        if (!other) return;
        const { keep, retire } = pickKeep(selectedRoleId, other, userCntOf(selectedRoleId), userCntOf(other));
        return setCleanAsk({ kind: "merge", retire, keep });
      }
      if (id === "off") return setCleanAsk({ kind: "off", roleId: selectedRoleId });
      if (id === "split") openSplit(splitInitialTp(c), [], c.PLUS_BASE_ROLE_ID);
    },
    [selectedCheck, selectedRoleId, openCompare, userCntOf, openSplit],
  );
  /** 창 저장이 끝난 뒤 — 목록 · 점검을 다시 읽고 남은 역할을 고른다. 같은 역할이면 퍼미션 · 그룹도 다시 부른다. */
  const handleCleanDone = useCallback(
    (preferRoleId: string) => {
      setCleanAsk(null);
      permChange.notify();
      void (async () => {
        const kept = await loadList(filters, { preferRoleId, silent: true });
        if (kept && kept === selectedRoleId) {
          void loadRoleDetail(kept);
          setObjReload((n) => n + 1);
        }
      })();
    },
    [filters, loadList, loadRoleDetail, permChange, selectedRoleId],
  );
  const handleKeepSubmit = useCallback(
    async (reason: string) => {
      const roleId = keepAsk;
      if (!roleId) return;
      try {
        await apiSaveCleanState({ roleId, state: "KEEP", reason });
      } catch (e) {
        setError(checkErrorText(e instanceof Error ? e.message : "", (e as BusinessError | undefined)?.code));
        throw e;
      }
      void loadChecks(filters);
    },
    [keepAsk, filters, loadChecks],
  );
  const handleUndo = useCallback(async () => {
    if (!selectedRoleId) return;
    try {
      await apiSaveCleanState({ roleId: selectedRoleId, state: "UNDO" });
      void loadChecks(filters);
    } catch (e) {
      setError(checkErrorText(e instanceof Error ? e.message : "", (e as BusinessError | undefined)?.code));
    }
  }, [selectedRoleId, filters, loadChecks]);
  const handleUndoClick = useCallback(() => void handleUndo(), [handleUndo]);

  const pageButtons = useMemo<PageButton[]>(
    () => [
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
    ],
    [handleSearch, handleReset, handleSave, isSearching, isSaving],
  );

  const groupsValid = groupInfo.roleId === selectedRoleId && !!selectedRoleId;

  return (
    <PageLayout
      title="역할 관리"
      breadcrumb="공통관리 > 권한관리 > 역할 관리"
      objId="commRoleMng"
      buttons={pageButtons}
    >
      <SearchArea onSearch={handleSearch} autoSearch>
        <SearchField
          label="역할 ID"
          name="ROLE_ID"
          value={filters.edt_ROLE_ID}
          onChange={(v) => handleFilterChange("edt_ROLE_ID", v)}
        />
        <SearchField
          label="역할명"
          name="ROLE_NM"
          value={filters.edt_ROLE_NM}
          onChange={(v) => handleFilterChange("edt_ROLE_NM", v)}
        />
        <SearchField
          label="사용 여부"
          name="USE_TP"
          type="select"
          options={useYn.filterOptions}
          value={filters.cbo_USE_TP}
          onChange={(v) => handleFilterChange("cbo_USE_TP", v)}
        />
        <SearchField
          label="점검"
          name="CHECK"
          meta={false}
          type="select"
          options={CHECK_FILTER_OPTIONS}
          value={checkFilter}
          onChange={(v) => setCheckFilter(v as CheckFilter)}
        />
      </SearchArea>

      {check.summary ? (
        <div
          aria-label="정리할 것"
          style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 10px", border: "1px solid var(--color-border)", borderRadius: 4, flexWrap: "wrap" }}
        >
          <b>정리할 것</b>
          <span>
            할 일 <b>{check.summary.TODO_CNT}</b>건 · 이번 분기 <b style={{ color: "var(--color-success)" }}>{check.summary.QTR_DONE_CNT}</b>건 끝냄
          </span>
          <span
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={check.summary.QTR_PCT}
            aria-label="이번 분기 진행률"
            style={{ display: "inline-block", width: 160, height: 8, background: "var(--color-border)", borderRadius: 4, overflow: "hidden" }}
          >
            <i style={{ display: "block", height: "100%", width: `${check.summary.QTR_PCT}%`, background: "var(--color-success)" }} />
          </span>
          <span style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-xs)" }}>{bandNote(check.summary)}</span>
          <span style={{ flex: 1 }} />
          <Button size="sm" onClick={() => setCheckFilter("todo")} disabled={checkFilter === "todo"}>
            정리할 것만 보기
          </Button>
        </div>
      ) : null}

      {/* 위 = 역할 목록 + 상세, 아래 = 이 역할의 퍼미션 + 메뉴에서 오브젝트 추가 */}
      <ContentBody root direction="column" resizable storageKey="mcm.csa.commRoleMng">
        <ContentBody resizable storageKey="mcm.csa.commRoleMng.top">
          <ContentPanel>
            <RoleListPanel
              rows={gridRows}
              count={visibleCount}
              selectedKey={selectedKey}
              isSearching={isSearching}
              isSaving={isSaving}
              onSelect={requestSelect}
              onDataChange={handleDataChange}
              onRowCancel={handleRowCancel}
              view={listView}
              onViewChange={setListView}
              mapNode={
                <RoleMapView
                  data={mapState.data}
                  loading={mapState.loading}
                  error={mapState.error || !checkRight}
                  nameOf={nameOf}
                  folderOptions={mapFolderOptions}
                  folder={mapFolder}
                  onFolderChange={setMapFolder}
                  onPair={handlePair}
                />
              }
            />
          </ContentPanel>
          <ContentPanel width={480} scrollY>
            <div style={{ padding: "4px 0" }}>
              <SegmentedControl
                value={sideTab}
                onChange={(v) => setSideTab(v === "check" ? "check" : "detail")}
                options={[
                  { value: "detail", label: "상세 정보" },
                  { value: "check", label: checkTabLabel },
                ]}
                ariaLabel="오른쪽 탭"
              />
            </div>
            {/* 두 탭을 모두 그려 둔다 — 상세 입력 초안(useDetailDraft)이 탭을 바꿔도 사라지지 않게. */}
            <div hidden={sideTab !== "detail"}>
            <RoleDetailPanel
              selected={selected}
              groups={groupsValid ? groupInfo.groups : EMPTY_GROUPS}
              groupsLoading={groupsValid ? groupInfo.loading : !!selectedRoleId}
              groupsError={groupsValid && groupInfo.error}
              userCnt={groupsValid ? groupInfo.userCnt : null}
              permCnt={detailPermCnt}
              ref={detailRef}
              onCommit={handleDetailCommit}
              onOpenBench={handleOpenBench}
            />
            </div>
            <div hidden={sideTab !== "check"}>
              <RoleCheckPanel
                roleName={String(selected?.ROLE_NM || selected?.ROLE_ID || "")}
                nameOf={nameOf}
                mode={!selected || isDeletedRow ? "none" : sysAdmin ? "sys" : preState ? "pre" : "saved"}
                check={selectedCheck}
                checkLoading={check.loading}
                checkError={check.error || !checkRight}
                rank={rankFor.rows}
                rankLoading={rankLoading}
                rankError={rankFor.error}
                pre={preState}
                actionBlock={actionBlock}
                onAction={handleAction}
                onCompare={handleCompare}
                onUndo={handleUndoClick}
              />
            </div>
          </ContentPanel>
        </ContentBody>

        <ContentBody height="55%" resizable storageKey="mcm.csa.commRoleMng.bottom">
          <ContentPanel>
            <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
              <div style={{ padding: "4px 0", flex: "0 0 auto" }}>
                <SegmentedControl
                  value={botTab}
                  onChange={(v) => setBotTab(v === "cmp" ? "cmp" : "perm")}
                  options={[
                    { value: "perm", label: "이 역할의 퍼미션" },
                    { value: "cmp", label: "비교" },
                  ]}
                  ariaLabel="아래 탭"
                />
              </div>
              <div style={{ flex: 1, minHeight: 0, minWidth: 0, overflow: botTab === "cmp" ? "auto" : undefined }}>
                {botTab === "perm" ? (
                  <RolePermPanel
                    rows={permRows}
                    count={permCount}
                    pendingCnt={pendingCnt}
                    loading={permLoading}
                    readOnly={permBusy}
                    blockedMessage={permBlocked}
                    folderOptions={permFolderOpt.options}
                    folder={permFolder}
                    onFolderChange={handlePermFolderChange}
                    onBtnChange={handleBtnChange}
                    onPopChange={handlePopChange}
                    onRemove={handleRemovePerm}
                    onUndo={handleUndoPerm}
                    split={splitProps}
                  />
                ) : selectedRoleId && !sysAdmin ? (
                  <RoleComparePanel
                    roleA={selectedRoleId}
                    roleB={cmpB}
                    roleOptions={cmpRoleOptions}
                    roleName={nameOf}
                    userCnt={userCntOf}
                    mergeDisabledReason={cleanBlock}
                    onRoleBChange={handleCmpB}
                    onMerge={handleCmpMerge}
                    onSplit={handleCmpSplit}
                  />
                ) : (
                  <MutedText>{sysAdmin ? "시스템관리자 역할은 비교하지 않습니다." : isNewRow ? NEW_COMPARE_MSG : NO_ROLE_MSG}</MutedText>
                )}
              </div>
            </div>
          </ContentPanel>
          {botTab === "perm" ? (
            <ContentBody direction="column" width={460}>
              <ContentPanel flex="0 0 auto">
                <RoleAddControls
                  blockedMessage={addBlocked}
                  busy={permBusy}
                  folderOptions={addFolderOptions}
                  folder={addFolder}
                  onFolderChange={handleAddFolderChange}
                  level={addLevel}
                  onLevelChange={setAddLevel}
                  pickedCnt={addBlocked ? 0 : pickedIds.length}
                  pickableCnt={addBlocked ? 0 : pickable.length}
                  onAddPicked={handleAddPicked}
                  onAddAll={handleAddAll}
                />
              </ContentPanel>
              <ContentPanel>
                <RoleAddPickGrid
                  blockedMessage={addBlocked}
                  objs={pickable}
                  loading={folderObjs.scope === objKey && folderObjs.loading}
                  emptyMessage={pickEmpty}
                  picked={pickedIds}
                  onPickedChange={handlePickedChange}
                />
              </ContentPanel>
            </ContentBody>
          ) : null}
        </ContentBody>
      </ContentBody>

      {cleanAsk?.kind === "merge" ? (
        <RoleMergeModal
          retireRoleId={cleanAsk.retire}
          keepRoleId={cleanAsk.keep}
          roleName={nameOf}
          onDone={() => handleCleanDone(cleanAsk.keep)}
          onClose={() => setCleanAsk(null)}
        />
      ) : null}
      {cleanAsk?.kind === "off" ? (
        <RoleOffModal
          roleId={cleanAsk.roleId}
          roleName={nameOf}
          userCnt={userCntOf(cleanAsk.roleId)}
          permCnt={Number(rows.find((r) => String(r.ROLE_ID ?? "") === cleanAsk.roleId)?.PERM_CNT ?? 0) || 0}
          onDone={() => handleCleanDone(cleanAsk.roleId)}
          onClose={() => setCleanAsk(null)}
        />
      ) : null}
      {cleanAsk?.kind === "split" ? (
        <RoleSplitModal
          roleId={cleanAsk.roleId}
          initialTp={cleanAsk.tp}
          pickedObjectIds={cleanAsk.picked}
          plusBaseRoleId={cleanAsk.plusBase}
          roleName={nameOf}
          existingRoleIds={existingRoleIds}
          onDone={() => handleCleanDone(cleanAsk.roleId)}
          onClose={() => setCleanAsk(null)}
        />
      ) : null}
      {keepAsk ? (
        <RoleKeepModal roleName={nameOf(keepAsk)} onSubmit={handleKeepSubmit} onClose={() => setKeepAsk(null)} />
      ) : null}
      {simAsk ? (
        <SimReasonModal
          message={simAsk.message}
          maxLen={simAsk.maxLen}
          compareRoleId={simAsk.compareRoleId}
          onCompare={(id) => {
            setSimAsk(null);
            handleCompare(id);
          }}
          onSubmit={simAsk.run}
          onClose={() => setSimAsk(null)}
        />
      ) : null}
      <ErrorModal message={error} onClose={() => setError(null)} />
    </PageLayout>
  );
}

const EMPTY_GROUPS: RoleGroupRow[] = [];
