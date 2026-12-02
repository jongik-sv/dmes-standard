"use client";

/**
 * commPermBench 화면 — 권한 작업대(시안 docs/perm-bench/mock-v16.html 「권한 작업대」 본문).
 *
 * 1단계(f2, 보기만): 사람 → 역할 그룹 → 역할 → 메뉴 칸, 사람 기준·역할 기준 미리보기, 버튼 아래 켠 역할과 잠긴 이유, 퍼미션 칩·이 메뉴를 연 역할.
 * 2단계(f3, 편집·초안): 모든 체크·칩 편집 → 화면 초안(자동 저장) → 초안 막대(바꾼 것·영향·이력·버리기·적용), 미리보기 「현재/초안」 비교,
 *   초안 영향(타일·바꾼 것 되돌리기·영향받는 사람), 잃는 사람 확인, 충돌 안내.
 * 3단계(f4): 칸 머리 ↗·폴더 연필 = 원래 프로그램 링크(nav.ts), 돌아오면 다시 읽기.
 *
 * 칸 폭: 칸 사이 경계를 끌거나 ← → 키. 사람 기준·역할 기준 칸 폭은 따로 저장한다.
 */
import { lazy, Suspense, useCallback, useMemo, useRef, useState, type CSSProperties } from "react";
import { PageLayout, type PageButton } from "@dk-oasis/shared/layout";
import { canDoButton, useUserButtonRbac } from "@dk-oasis/shared/portal-shell";
import { Button } from "@dk-oasis/shared/form";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { ResizableColumns, type ResizableColumnDef, type ResizableColumnsHandle } from "@dk-oasis/shared/resizable-columns";
import { createPermBenchApi } from "./api";
import { reloadDraftKeepingEdits } from "./draftReload";
import { usePermChangeRefresh } from "@/lib/perm-change-signal";
import { fmtNum, screenRowOf, unusedObjectsOf } from "./model";
import { activeTeamRoleIds, teamEmptyText, teamRolesOf, teamStdGroupsOf, unionRolePerm } from "./teamView";
import { deptName } from "./team";
import { TeamRoleCol } from "./TeamRoleCol";
import { PERM_SYSADMIN_ROLE_ID, PermApplyError, type NewAddonRow, type PermChangeRow, type SimCheckRow, type SplitTp, type YN } from "./types";
import { benchErrorText, groupGivesSysadmin, localDate, needConfirmText, putChange, scopeNames, setDeptGroup, type DraftMap } from "./draft";
import { TeamListCol } from "./TeamListCol";
import { TeamStdCol } from "./TeamStdCol";
import { BenchContext, ChipLegend, FoldContext, Why, type BenchCtx } from "./parts";
import { draftStep, draftWarnCount, editBlockedText } from "./draftBar";
import { foldColumns, foldStorageKey, useFold } from "./fold";
import { openLegacy, type LegacyMode, type LegacyTarget } from "./nav";
import { PeopleCol } from "./PeopleCol";
import { GroupCol } from "./GroupCol";
import { RoleAllCol, RoleCol } from "./RoleCol";
import { MenuCol } from "./MenuCol";
import { Preview } from "./Preview";
import { DraftBar, ImpactBlock } from "./DraftParts";
import { ApplyModal, HistoryModal, type ApplyOutcome } from "./DraftModals";
import { SimilarReportModal } from "./SimilarReportModal";
import { CompareModal } from "./CompareModal";
import { RoleAddModal } from "./RoleAddModal";
import { RoleEditModal } from "./RoleEditModal";
import { GroupEditModal } from "./GroupEditModal";
import { applyGroupEdit, type GroupForm } from "./groupForm";
import { MergeModal } from "./MergeModal";
import { SplitModal } from "./SplitModal";
import { overlapText } from "./clean";
import { applyRoleEdit, type RoleUpdPatch } from "./roleAddForm";
import { TeamMoveModal } from "./TeamMoveModal";
import { MemberAddModal } from "./MemberAddModal";
import { SimApiContext } from "./ObjRolesPanel";
import { PERM_BENCH_CSS, PERM_BENCH_STYLE_HREF } from "./styles";
import { useBenchState } from "./useBenchState";
import { DraftSaveError } from "./useBenchDraft";
import { explainKey, explainObjectOf, roleTreeKey, userTreeKey } from "./useBenchData";

const SCREEN_ID = "commPermBench";
const RulesHelpModal = lazy(() => import("./RulesHelpModal"));
// 사용자·폴더 창은 원래 화면(사용자 관리·메뉴 관리)의 폼·저장 규칙을 그대로 쓴다. 바로 저장 — 초안에 담기지 않는다
const UserEditModal = lazy(() => import("@/page-components/csa/commUserMng/UserEditModal").then((m) => ({ default: m.UserEditModal })));
const FolderEditModal = lazy(() => import("@/page-components/csa/commMenuMng/FolderEditModal").then((m) => ({ default: m.FolderEditModal })));

/** 칸 폭(시안 WD0). 숫자 = px. */
const PERSON_COLUMNS: ResizableColumnDef[] = [
  { key: "people", width: 210 },
  { key: "groups", width: 230 },
  { key: "roles", width: 240 },
  { key: "menu", width: 540 },
  { key: "preview", width: 860 },
];
/** 칸 높이 = 작업 영역 높이(칸 안에서 스크롤). 너무 낮은 창에서는 560px 아래로 줄이지 않고 바깥이 스크롤한다. */
const WORK_STYLE: CSSProperties = { height: "100%", minHeight: 560, gridTemplateRows: "minmax(0, 1fr)" };
const ROLE_COLUMNS: ResizableColumnDef[] = [
  { key: "roles", width: 280 },
  { key: "menu", width: 540 },
  { key: "preview", width: 860 },
];

/** 미리보기 위 눈 아이콘 안내 — 뺀 것·더한 것 수. */
function simNoteText(off: { groups: ReadonlySet<string>; roles: ReadonlySet<string>; onGroups: ReadonlySet<string>; onRoles: ReadonlySet<string> }): string {
  const parts: string[] = [];
  if (off.groups.size || off.roles.size) parts.push(`미리보기에서 뺀 것 — 그룹 ${off.groups.size} · 역할 ${off.roles.size}.`);
  if (off.onGroups.size || off.onRoles.size) parts.push(`받았다고 보고 더한 것 — 그룹 ${off.onGroups.size} · 역할 ${off.onRoles.size}.`);
  return parts.join(" ");
}

const PHASE_TEXT = { 1: "1단계 · 보기만", 2: "2단계 · 편집과 시뮬레이션", 3: "3단계 · 편집 · 원래 프로그램 링크" } as const;

export default function CommPermBenchPage() {
  const api = useMemo(() => createPermBenchApi(), []);
  const { showMessage } = useMessage();
  const onError = useCallback(
    (e: unknown) => {
      // 충돌·잃는 사람 확인은 적용 창이 따로 다룬다
      if (e instanceof PermApplyError && (e.code === "PERM_CONFLICT" || e.code === "PERM_NEED_CONFIRM")) return;
      const t = benchErrorText(e);
      // 잠금 충돌(같은 초안 저장 중·잠금 대기 넘음)은 잠시 뒤 다시 하면 되므로 경고 토스트로
      const busy = e instanceof PermApplyError && (e.code === "PERM_DRAFT_BUSY" || e.code === "PERM_BUSY");
      showMessage({ message: t.message, alertType: busy ? "warning" : "error", toast: busy });
    },
    [showMessage],
  );
  const { sel, data, view, draft, actions, edit, look, canEdit, canLink, isSysadmin, registerLoading, objRowState, off, offSpec, toggleOff, clearOff, team } = useBenchState(api, { onError });
  const { bench: base, benchLoading, error, menuTrees, rolePerms, explains, draftTrees, draftExplains, reload, retry, hasFailed } = data;
  const bench = view.bench;
  const roleName = useCallback((id: string) => bench?.roleById.get(id)?.ROLE_NM, [bench]);
  const rzRef = useRef<ResizableColumnsHandle>(null);
  const fold = useFold();
  const personCols = useMemo(() => foldColumns(PERSON_COLUMNS, fold.folded), [fold.folded]);
  const roleCols = useMemo(() => foldColumns(ROLE_COLUMNS, fold.folded), [fold.folded]);
  const [applyOpen, setApplyOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [conflict, setConflict] = useState<string[] | null>(null);
  // 정리 보고서(③)·역할 비교(⑥) 창. 비교 창은 보고서 창과 칸 「비교」 단추가 함께 연다
  const [reportOpen, setReportOpen] = useState(false);
  const [compare, setCompare] = useState<{ roleA: string; roleB?: string } | null>(null);
  const onReportOpen = useCallback(() => setReportOpen(true), []);
  const onReportClose = useCallback(() => setReportOpen(false), []);
  /** 비교 창 열기 — F4 가 RoleCol 의 onCompare(roleId) 를 이 핸들러에 잇는다(roleB 없음 = 가장 비슷한 역할). */
  const onCompare = useCallback((roleA: string, roleB?: string) => setCompare({ roleA, roleB }), []);
  /** F4 의 RoleCol·RoleAllCol `onCompare(roleId)` 에 잇는 핸들러 — roleB 를 비워 서버가 가장 비슷한 역할을 고르게 한다. */
  const openCompare = useCallback((roleId: string) => setCompare({ roleA: roleId }), []);
  const onCompareClose = useCallback(() => setCompare(null), []);
  // 새 역할 추가(D6·D22)·팀 이동(⑦) 창. 확인 = 초안 줄을 한꺼번에 넣는다
  const [roleAddOpen, setRoleAddOpen] = useState(false);
  const [teamMoveOpen, setTeamMoveOpen] = useState(false);
  const [periodOpen, setPeriodOpen] = useState(false);
  const onPeriodOpen = useCallback(() => setPeriodOpen(true), []);
  const onPeriodClose = useCallback(() => setPeriodOpen(false), []);
  const onRoleAddOpen = useCallback(() => setRoleAddOpen(true), []);
  // 합치기·나누기 창(3단계). 초안이 그 역할을 이미 고쳤으면 열지 않는다(계획은 CUR 기준)
  const [mergeReq, setMergeReq] = useState<{ keep: string; retire: string } | null>(null);
  const [splitReq, setSplitReq] = useState<{ roleId: string; tp: SplitTp } | null>(null);
  const roleNameOf = useCallback((id: string) => bench?.roleById.get(id)?.ROLE_NM ?? id, [bench]);
  const existingRoleIds = useMemo(() => (bench?.roles ?? []).map((r) => r.ROLE_ID), [bench]);
  const { draft: draftMap, mutate: draftMutate } = draft;
  const guardOverlap = useCallback(
    (ids: string[]): boolean => {
      const msg = overlapText(draftMap, ids);
      if (msg) showMessage({ message: msg, alertType: "warning" });
      return !msg;
    },
    [draftMap, showMessage],
  );
  const onMerge = useCallback(
    (keep: string, retire: string) => {
      if (!guardOverlap([keep, retire])) return;
      setReportOpen(false);
      setCompare(null);
      setMergeReq({ keep, retire });
    },
    [guardOverlap],
  );
  const onSplit = useCallback(
    (roleId: string, tp: SplitTp) => {
      if (!guardOverlap([roleId])) return;
      setReportOpen(false);
      setCompare(null);
      setSplitReq({ roleId, tp });
    },
    [guardOverlap],
  );
  // 못 쓰는 이유(D35). 편집 버튼은 흐리게 + 이유, 보고서 줄 버튼은 누를 때 이유를 알린다
  const editBlocked = canEdit ? null : editBlockedText({ phase: sel.phase, draftStatus: draft.status, discarding: draft.discarding, benchLoading });
  const guardEdit = useCallback(
    (what: string): boolean => {
      if (editBlocked) showMessage({ message: `${what}은(는) 초안에 담습니다. ${editBlocked}.`, alertType: "warning" });
      return !editBlocked;
    },
    [editBlocked, showMessage],
  );
  const onReportMerge = useCallback((keep: string, retire: string) => guardEdit("합치기") && onMerge(keep, retire), [guardEdit, onMerge]);
  const onReportSplit = useCallback((roleId: string, tp: SplitTp) => guardEdit("나누기") && onSplit(roleId, tp), [guardEdit, onSplit]);
  const onMergeClose = useCallback(() => setMergeReq(null), []);
  const onSplitClose = useCallback(() => setSplitReq(null), []);
  const onMergeConfirm = useCallback(
    (apply: (d: DraftMap) => DraftMap, keep: string, retire: string) => {
      draftMutate(apply);
      setMergeReq(null);
      actions.setFlash(`「${roleNameOf(retire)}」을(를) 「${roleNameOf(keep)}」에 합치는 초안을 담았습니다. 초안 영향에서 잃는 사람을 확인합니다`);
    },
    [draftMutate, actions, roleNameOf],
  );
  const onSplitConfirm = useCallback(
    (apply: (d: DraftMap) => DraftMap, roleId: string) => {
      draftMutate(apply);
      setSplitReq(null);
      actions.setFlash(`「${roleNameOf(roleId)}」을(를) 나누는 초안을 담았습니다. 초안 영향에서 잃는 사람이 0명인지 확인합니다`);
    },
    [draftMutate, actions, roleNameOf],
  );
  const [editRoleId, setEditRoleId] = useState<string | null>(null);
  const onEditRole = useCallback((id: string) => setEditRoleId(id), []);
  const onEditClose = useCallback(() => setEditRoleId(null), []);
  const onRoleAddClose = useCallback(() => setRoleAddOpen(false), []);
  const onTeamMoveOpen = useCallback(() => setTeamMoveOpen(true), []);
  const onTeamMoveClose = useCallback(() => setTeamMoveOpen(false), []);
  const { mutate } = draft;
  const putRows = useCallback((rows: PermChangeRow[]) => mutate((d) => rows.reduce((acc, r) => putChange(acc, r), d)), [mutate]);
  const onRoleAddConfirm = useCallback(
    (rows: PermChangeRow[]) => {
      putRows(rows);
      setRoleAddOpen(false);
      const role = rows[0];
      if (role?.TP === "ROLE") {
        actions.selectRoleAny(role.KEY1);
        actions.setFlash(`새 역할 「${role.ROLE_NM ?? role.KEY1}」을(를) 초안에 담았습니다`);
      }
    },
    [putRows, actions],
  );
  const onTeamMoveConfirm = useCallback(
    (rows: PermChangeRow[]) => {
      putRows(rows);
      setTeamMoveOpen(false);
      actions.setFlash("팀 이동을 초안에 담았습니다");
    },
    [putRows, actions],
  );
  const onEditConfirm = useCallback(
    (patch: RoleUpdPatch) => {
      const id = editRoleId;
      const role = id ? bench?.roleById.get(id) : undefined;
      if (!id || !role) return;
      mutate((d) => applyRoleEdit(d, role, base?.roleById.get(id), patch));
      setEditRoleId(null);
      actions.setFlash(`「${role.ROLE_NM}」 변경을 초안에 담았습니다`);
    },
    [editRoleId, bench, base, mutate, actions],
  );
  // 역할 그룹 추가·편집 창(초안 ROLEGROUP ADD·UPD). 칸은 역할 그룹 관리 상세와 같은 RoleGrpDetailFields
  const [groupEdit, setGroupEdit] = useState<{ id?: string } | null>(null);
  const onEditGroup = useCallback((id: string) => setGroupEdit({ id }), []);
  const onAddGroup = useCallback(() => setGroupEdit({}), []);
  const onGroupEditClose = useCallback(() => setGroupEdit(null), []);
  const onGroupAddConfirm = useCallback(
    (rows: PermChangeRow[]) => {
      putRows(rows);
      setGroupEdit(null);
      const g = rows[0];
      if (g) actions.setFlash(`새 역할 그룹 「${g.ROLE_GROUP_NM ?? g.KEY1}」을(를) 초안에 담았습니다`);
    },
    [putRows, actions],
  );
  const onGroupEditConfirm = useCallback(
    (form: GroupForm) => {
      const id = groupEdit?.id;
      const g = id ? bench?.groupById.get(id) : undefined;
      if (!id || !g) return;
      mutate((d) => applyGroupEdit(d, g, base?.groupById.get(id), form));
      setGroupEdit(null);
      actions.setFlash(`「${g.ROLE_GROUP_NM}」 변경을 초안에 담았습니다`);
    },
    [groupEdit, bench, base, mutate, actions],
  );
  const onPeriodConfirm = useCallback(
    (rows: PermChangeRow[]) => {
      putRows(rows);
      setPeriodOpen(false);
      actions.setFlash("기간 소속을 초안에 담았습니다");
    },
    [putRows, actions],
  );
  const today = useMemo(() => localDate(), []);

  // 4단계 「팀」 모드(사람 기준 첫 두 칸) — 팀 표준 고르기 = DEPT_GRP 초안. 역할 · 메뉴 · 미리보기 = 「이 팀 표준만 받은 사람」.
  // 팀 모드 상태 · 팀 표준 색인은 useBenchState 가 고르기와 함께 둔다(역할 고르기를 팀 표준 그룹으로 맞추려고)
  const teamMode = sel.team;
  const { teamCd, base: teamBase, bench: teamBench } = team;
  const { setTeamMode, selectTeamRole } = actions;
  const onTeamMode = useCallback(() => setTeamMode(true), [setTeamMode]);
  const onPeopleMode = useCallback(() => setTeamMode(false), [setTeamMode]);
  const onTeamAll = useCallback(() => selectTeamRole(null), [selectTeamRole]);
  const teamStd = teamCd ? team.stds.get(teamCd) : undefined;
  const teamRow = teamCd ? team.list.find((r) => r.DEPT_CD === teamCd) : undefined;
  const onToggleDeptGroup = useCallback(
    (deptCd: string, groupId: string, on: boolean) => {
      if (!canEdit || !teamBase) return;
      const curOn = teamBase.teams?.deptGroups.get(deptCd)?.includes(groupId) ?? false;
      mutate((d) => setDeptGroup(d, deptCd, groupId, on, curOn));
    },
    [canEdit, teamBase, mutate],
  );

  // 3단계(f4): 원래 프로그램에서 돌아오면 다시 읽는다(useReloadOnReturn 과 같은 규칙 — 처음 활성은 건너뛴다).
  // 분리 창 등 다른 창에서 권한 자료를 저장했으면 이 창이 focus 될 때도 다시 읽는다(탭 활성화 이벤트가 오지 않는다).
  // 현재 값과 함께 서버 초안도 다시 읽는다 — 팀 기본 권한 화면이 더한 초안 줄이 보이고, 다음 저장이 그 줄을 덮지 않게
  const { status: draftStatus, flush: flushDraft, reloadDraft } = draft;
  const reloadAll = useCallback(() => {
    reload();
    void reloadDraftKeepingEdits({ status: draftStatus, flush: flushDraft, reloadDraft });
  }, [reload, draftStatus, flushDraft, reloadDraft]);
  const permChange = usePermChangeRefresh("commPermBench", reloadAll, { refreshOnEveryReturn: true });
  const { markFresh, notify: notifyChanged } = permChange;
  const onReloadClick = useCallback(() => {
    markFresh();
    // 「다시 읽기」 = 눈 아이콘(미리보기에서 빼고·더한 그룹·역할)도 처음으로(2026-12-01 사용자 지시)
    clearOff();
    reloadAll();
  }, [markFresh, clearOff, reloadAll]);

  // 사용자·폴더 창(바로 저장). 그 화면 저장 권한이 있을 때만 링크 대신 창을 연다 — 서버도 commUserMng·commMenuMng 버튼 권한을 검사한다
  const rbac = useUserButtonRbac();
  const canUserSave = canDoButton(rbac, "commUserMng", "save");
  const canFolderSave = canDoButton(rbac, "commMenuMng", "saveCmMenuFld");
  const [userEdit, setUserEdit] = useState<string | null>(null);
  const [folderEdit, setFolderEdit] = useState<string | null>(null);
  const popup = useMemo<BenchCtx["popup"]>(() => {
    const targets = new Set<LegacyTarget>();
    if (canUserSave) targets.add("user");
    if (canFolderSave) targets.add("folder");
    if (!targets.size) return undefined;
    return {
      targets,
      open: (target: LegacyTarget, mode: LegacyMode, id?: string) => {
        // 사용자 생성은 작업대에서 하지 않는다(사람 칸에 ＋ 없음) — 편집만
        if (target === "user" && mode === "edit" && id) setUserEdit(id);
        else if (target === "folder" && id) setFolderEdit(id);
      },
    };
  }, [canUserSave, canFolderSave]);
  const onUserEditClose = useCallback(() => setUserEdit(null), []);
  const onFolderEditClose = useCallback(() => setFolderEdit(null), []);
  /** 바로 저장한 창 — 닫고 알린 뒤 다시 읽는다. 다른 화면(사용자 관리·메뉴 관리·역할 관리)도 다음에 보일 때 다시 읽게 알린다. */
  const onDirectSaved = useCallback(
    (message: string) => {
      setUserEdit(null);
      setFolderEdit(null);
      showMessage({ message, alertType: "success", toast: true });
      notifyChanged();
      markFresh();
      reload();
    },
    [showMessage, notifyChanged, markFresh, reload],
  );
  const onUserOpenFull = useCallback((id: string) => openLegacy("user", "edit", id), []);
  const onFolderOpenFull = useCallback(() => {
    if (folderEdit) openLegacy("folder", "edit", folderEdit);
    setFolderEdit(null);
  }, [folderEdit]);

  const [rulesOpen, setRulesOpen] = useState(false);
  const buttons = useMemo<PageButton[]>(
    () => [
      { id: "rules", label: "업무 규칙", onClick: () => setRulesOpen(true) },
      { id: "report", label: "정리 대상 보고서", onClick: onReportOpen },
      { id: "reload", label: "다시 읽기", type: "primary", onClick: onReloadClick },
    ],
    [onReloadClick, onReportOpen],
  );
  
  const ctx = useMemo<BenchCtx | null>(
    () => (teamBench && teamBase ? { bench: teamBench, base: teamBase, canLink, isSysadmin, popup, editBlocked } : null),
    [teamBench, teamBase, canLink, isSysadmin, popup, editBlocked],
  );

  const { by, userId, groupId, roleId, objectId, menuId, menuSet } = sel;
  const cmp = look === "DRAFT";
  // 팀 모드(사람 기준 칸에서) = 「팀 표준만 받은 사람」. 사람 기준 미리보기 · 눈 아이콘 · 영향의 「이 사람」은 쓰지 않는다
  const inTeam = by === "person" && teamMode;
  const personView = by === "person" && !teamMode;
  // 팀 모드 뼈대 트리(팀 표준 역할 하나의 역할 트리 — 메뉴 칸 「팀 전체」 · 미리보기가 퍼미션으로 다시 정한다)
  const teamTree = inTeam && team.treeRoleId ? menuTrees.get(roleTreeKey(team.treeRoleId, menuSet)) : undefined;
  const teamName = teamCd && teamBase ? deptName(teamBase, teamCd) : "";
  // 메뉴 칸·미리보기는 같은 메뉴 셋의 트리를 본다(m23 D5)
  const roleTree = roleId ? menuTrees.get(roleTreeKey(roleId, menuSet)) : undefined;
  // 사람 기준 미리보기는 끈 그룹·역할(눈 아이콘)을 뺀 트리·explain 을 본다(offSpec 꼬리, 비면 예전 키)
  const userTree = personView && userId ? menuTrees.get(userTreeKey(userId, menuSet, offSpec)) : undefined;
  const curPreviewTree = inTeam ? teamTree : by === "person" ? userTree : roleTree;
  const draftPreviewTree = cmp && !inTeam ? draftTrees.get(personView && userId ? userTreeKey(userId, menuSet, offSpec) : roleTreeKey(roleId ?? "", menuSet)) : undefined;
  const offCount = off.groups.size + off.roles.size + off.onGroups.size + off.onRoles.size;
  const onOffGroup = useCallback((id: string, held: boolean) => toggleOff("group", id, held), [toggleOff]);
  const onOffRole = useCallback((id: string, held: boolean) => toggleOff("role", id, held), [toggleOff]);
  const groupSim = useMemo(() => ({ off: off.groups, on: off.onGroups }), [off.groups, off.onGroups]);
  const roleSim = useMemo(() => ({ off: off.roles, on: off.onRoles }), [off.roles, off.onRoles]);
  const probeUserId = base?.users[0]?.USER_ID ?? "";
  const exKey = objectId ? (personView && userId ? explainKey(userId, objectId, offSpec) : explainKey(probeUserId, objectId)) : "";
  const curExplain = exKey ? explains.get(exKey) : undefined;
  // 역할 기준 · 팀 explain 은 허용 값·사용 여부만 쓰므로 현재 값으로 충분하다
  const lookExplain = cmp && personView ? (exKey ? draftExplains.get(exKey) : undefined) : curExplain;

  // 읽기 실패: 메뉴 칸 = 이 역할의 메뉴 트리·퍼미션, 미리보기 = 미리보기 메뉴 트리·판정(explain). 「다시 읽기」는 실패한 키만 다시 요청한다
  // 팀 모드 「팀 전체」 = 뼈대 트리 · 팀 표준 역할 퍼미션
  const teamFailed = inTeam && ((!!team.treeRoleId && hasFailed("t", roleTreeKey(team.treeRoleId, menuSet))) || team.roleIds.some((r) => hasFailed("p", r)));
  const menuFailed = roleId ? hasFailed("t", roleTreeKey(roleId, menuSet)) || hasFailed("p", roleId) : teamFailed;
  const previewTreeKey = personView && userId ? userTreeKey(userId, menuSet, offSpec) : !inTeam && roleId ? roleTreeKey(roleId, menuSet) : "";
  const previewFailed =
    teamFailed ||
    (!!previewTreeKey && (hasFailed("t", previewTreeKey) || (cmp && hasFailed("t", previewTreeKey, "DRAFT")))) ||
    (!!exKey && (hasFailed("e", exKey) || (cmp && personView && hasFailed("e", exKey, "DRAFT")))) ||
    objRowState === "failed";

  // 팀 모드 메뉴 칸 「팀 전체」(역할을 고르지 않음): 계산에 드는 팀 표준 역할 퍼미션의 합 — 초안 쪽 · 현재 쪽. 고른 역할이 있으면 null
  const teamUnion = useMemo(() => {
    if (!inTeam || roleId || !teamBench || !teamBase) return null;
    const now = activeTeamRoleIds(teamBench, teamCd);
    if (!now.length) return null;
    const was = activeTeamRoleIds(teamBase, teamCd);
    return { perm: unionRolePerm(now, view.rolePerms), base: unionRolePerm(was, rolePerms), all: now.includes(PERM_SYSADMIN_ROLE_ID), count: now.length };
  }, [inTeam, roleId, teamBench, teamBase, teamCd, view.rolePerms, rolePerms]);
  const unionInfo = useMemo(() => (teamUnion ? { all: teamUnion.all, count: teamUnion.count } : undefined), [teamUnion]);
  // 팀 모드 빈 안내(팀 표준 없음 등) — 앞 사람 자료를 보이지 않는다
  // 역할은 있는데 모두 사용 안 함(그룹 · 역할)이면 합칠 역할이 없다(teamUnion null)
  const teamEmpty =
    inTeam && !roleId && teamBench
      ? teamEmptyText(teamCd, team.ready, teamStdGroupsOf(teamBench, teamCd).length, teamRolesOf(teamBench, teamCd).length) ??
        (teamUnion ? null : "팀 표준 역할이 모두 「사용 안 함」이라 받는 메뉴가 없습니다.")
      : null;
  const teamPreview = useMemo(() => (inTeam ? { cd: teamCd, name: teamName, ready: team.ready } : undefined), [inTeam, teamCd, teamName, team.ready]);

  // 「오브젝트 사용 안 함」 모음 — 내용이 같으면 같은 Set 을 넘겨 메뉴 칸을 다시 펴지 않는다
  const unusedKey = useMemo(() => {
    const s = unusedObjectsOf(menuTrees.values());
    for (const [k, ex] of explains) {
      if (ex.buttons.some((b) => b.ALLOWED === "Y" && b.REASON === "OBJ_UNUSED")) s.add(explainObjectOf(k));
    }
    return [...s].sort().join(",");
  }, [menuTrees, explains]);
  const unusedObjs = useMemo<ReadonlySet<string>>(() => new Set(unusedKey ? unusedKey.split(",") : []), [unusedKey]);

  const crumb = useMemo(() => {
    if (!bench) return null;
    const t = roleTree ?? (inTeam ? teamTree : userTree);
    const objName = (objectId && t && screenRowOf(t, objectId, menuId)?.MENU_NM) || objectId || "화면 없음";
    const roleNm = roleId ? bench.roleById.get(roleId)?.ROLE_NM ?? roleId : inTeam ? "팀 표준 역할 전부" : "역할 없음";
    if (inTeam) {
      return (
        <>
          <b>{teamName || "팀 없음"} 팀 표준</b>
          <i>›</i>
          {roleNm}
          <i>›</i>
          {objName}
        </>
      );
    }
    if (by === "role") {
      return (
        <>
          <b>역할 기준</b>
          <i>›</i>
          {roleNm}
          <i>›</i>
          {objName}
        </>
      );
    }
    return (
      <>
        <b>{(userId && bench.userById.get(userId)?.USER_NM) || "사람 없음"}</b>
        <i>›</i>
        {groupId ? bench.groupById.get(groupId)?.ROLE_GROUP_NM ?? groupId : "그룹 없음"}
        <i>›</i>
        {roleNm}
        <i>›</i>
        {objName}
      </>
    );
  }, [bench, by, inTeam, teamName, teamTree, userId, groupId, roleId, objectId, menuId, roleTree, userTree]);

  // ── 초안 막대·적용 ────────────────────────────────────────
  const { flush, discard, apply } = draft;
  const onDiscard = useCallback(() => {
    showMessage({
      alertType: "confirm",
      message: draft.status === "corrupt" ? "깨진 초안을 버립니다. 버린 초안은 되살릴 수 없습니다." : `초안 ${fmtNum(draft.draft.size)}건을 버립니다. 버린 초안은 되살릴 수 없습니다.`,
      onConfirm: () => {
        // 버렸을 때만 안내하고 충돌 안내도 지운다(실패는 onError 가 알렸다, f3 리뷰 2·12)
        void discard().then((ok) => {
          if (!ok) return;
          setConflict(null);
          actions.setFlash("초안을 버렸습니다");
        });
      },
    });
  }, [showMessage, discard, draft.status, draft.draft.size, actions]);
  const onRetrySave = useCallback(() => void flush(), [flush]);
  const onReloadCur = useCallback(() => {
    setConflict(null);
    reload();
  }, [reload]);
  const onApplyOpen = useCallback(() => {
    // 영향·적용은 저장한 초안으로 센다 — 남은 저장을 먼저 끝낸다
    void flush().then((ok) => {
      if (ok) setApplyOpen(true);
    });
  }, [flush]);
  const onApplyClose = useCallback(() => setApplyOpen(false), []);
  const onApply = useCallback(
    async (memo: string, confirmLoss: YN, simReason?: string): Promise<ApplyOutcome> => {
      try {
        const r = await apply(memo, confirmLoss, simReason);
        const row = r.result[0];
        setConflict(null);
        reload();
        // 역할 관리(퍼미션·건수)·역할 그룹·사용자 관리가 다음에 보일 때 다시 읽게 알린다.
        notifyChanged();
        showMessage({ message: `초안 ${fmtNum(row?.CHANGE_CNT ?? 0)}건을 적용했습니다.${row?.APPLY_ID ? ` (${row.APPLY_ID})` : ""}`, alertType: "success" });
        return { kind: "done" };
      } catch (e) {
        if (e instanceof PermApplyError && e.code === "PERM_NEED_CONFIRM") return { kind: "confirm", message: needConfirmText(e.message) };
        if (e instanceof PermApplyError && e.code === "PERM_CONFLICT") {
          setConflict(base ? scopeNames(e.scopes, base) : e.scopes);
          return { kind: "done" };
        }
        // 적용 전 저장 실패는 저장 쪽이 이미 알렸다(f3 리뷰 6)
        if (e instanceof DraftSaveError) return { kind: "error" };
        const t = benchErrorText(e);
        showMessage({ message: t.message, alertType: "error" });
        return { kind: "error" };
      }
    },
    [apply, reload, showMessage, base, notifyChanged],
  );
  const onHistory = useCallback(() => setHistoryOpen(true), []);
  const onHistoryClose = useCallback(() => setHistoryOpen(false), []);

  // ④ 「권장안으로 변경」 — base 는 현재 값 색인
  const { recommend } = draft;
  const onRecommend = useCallback((row: SimCheckRow) => base && recommend(row, base), [recommend, base]);
  // ④ 「새 추가 역할 만들기」
  const { addAddon } = draft;
  const onNewAddon = useCallback((rows: PermChangeRow[], addon: NewAddonRow) => (base ? addAddon(rows, addon, base) : Promise.resolve(false)), [addAddon, base]);

  const pending = draft.dirty || draft.saving;
  // D34: 「확인하고 적용」 = 초안 줄 바로 아래에 적용 전 확인(예전 미리보기 칸 아래 「초안 영향」)을 편다. 바꾼 것이 없으면 접힌다
  const [checkOpen, setCheckOpen] = useState(false);
  const checkShown = checkOpen && sel.phase >= 2 && draft.draft.size > 0 && !!ctx;
  const onToggleCheck = useCallback(() => setCheckOpen((v) => !v), []);
  const warnCount = useMemo(() => draftWarnCount(draft.impact), [draft.impact]);
  const step = draftStep(draft.draft.size, !!(by === "person" ? (teamMode ? teamCd : userId) : roleId));
  const applyWhy = draft.status !== "ready" ? "초안을 쓸 수 없습니다" : draft.saveError ? "초안을 저장하지 못했습니다. 다시 저장한 뒤 적용합니다" : null;
  const checkBody = useMemo(
    () =>
      checkShown ? (
        <ImpactBlock
          changes={draft.draft}
          impact={draft.impact}
          impactLoading={draft.impactLoading}
          pending={pending}
          canEdit={canEdit}
          basePerms={rolePerms}
          userId={personView ? userId : null}
          onRevert={edit.revert}
          onSelectUser={actions.selectUser}
          onRecommend={onRecommend}
          onNewAddon={onNewAddon}
        />
      ) : null,
    [checkShown, draft.draft, draft.impact, draft.impactLoading, pending, canEdit, rolePerms, personView, userId, edit.revert, actions.selectUser, onRecommend, onNewAddon],
  );

  const menuCol = (
    <MenuCol
      roleId={roleId}
      objectId={objectId}
      menuId={menuId}
      tree={teamUnion ? teamTree : roleTree}
      rolePerm={teamUnion ? teamUnion.perm : view.menuRolePerm}
      basePerm={teamUnion ? teamUnion.base : roleId ? rolePerms.get(roleId) : undefined}
      union={unionInfo}
      emptyText={teamEmpty ?? undefined}
      failed={menuFailed}
      open={sel.open}
      mfilter={sel.mfilter}
      menuSet={menuSet}
      unusedObjs={unusedObjs}
      canEdit={canEdit && !teamUnion}
      registerLoading={registerLoading}
      onSelectObject={actions.selectObject}
      onToggleOpen={actions.toggleOpen}
      onExpandAll={actions.expandAll}
      onCollapseAll={actions.collapseAll}
      onFilter={actions.setFilter}
      onMenuSet={actions.setMenuSet}
      onToggleRegister={edit.toggleRegister}
      onRetry={retry}
    />
  );
  const offNote =
    personView && offCount > 0 ? (
      <div className="pb-offnote" role="status">
        <span>
          {simNoteText(off)} 초안·DB 는 그대로입니다.
        </span>
        <Button size="mini" onClick={clearOff}>
          모두 다시 넣기
        </Button>
      </div>
    ) : undefined;
  const preview = (
    <Preview
      offNote={offNote}
      by={by}
      userId={inTeam ? null : userId}
      roleId={roleId}
      objectId={objectId}
      menuId={menuId}
      nav={sel.nav}
      look={look}
      source={sel.source}
      showLook={sel.phase >= 2}
      pending={pending}
      tree={cmp ? draftPreviewTree : curPreviewTree}
      baseTree={cmp ? curPreviewTree : undefined}
      explain={lookExplain}
      baseExplain={cmp ? curExplain : undefined}
      failed={previewFailed}
      objRowState={objRowState}
      rolePerms={view.rolePerms}
      basePerms={rolePerms}
      unusedObjs={unusedObjs}
      canEdit={canEdit}
      onSetBy={actions.setBy}
      onSetSource={actions.setSource}
      onSelectObject={actions.selectObject}
      onToggleNav={actions.toggleNav}
      onExpandNav={actions.expandNav}
      onCollapseNav={actions.collapseNav}
      onGoRole={actions.goRole}
      onRetry={retry}
      onSetPerm={edit.setPermValues}
      onResetPerm={edit.resetPerm}
      team={teamPreview}
    />
  );

  return (
    <PageLayout
      title="권한 작업대"
      breadcrumb="공통관리 > 시스템관리 > 권한 작업대"
      screenId={SCREEN_ID}
      buttons={buttons}
    >
      <style href={PERM_BENCH_STYLE_HREF} precedence="default">
        {PERM_BENCH_CSS}
      </style>
      {rulesOpen && (
        <Suspense fallback={null}>
          <RulesHelpModal onClose={() => setRulesOpen(false)} />
        </Suspense>
      )}
      <div className="pb-root">
        <div className="pb-bar">
          <span className="pb-bar__tag">작업대</span>
          <span className="pb-phase">{PHASE_TEXT[sel.phase]}</span>
          {crumb && <span className="pb-crumb pb-small">{crumb}</span>}
          {sel.flash && (
            <span className="pb-flash" role="status">
              {sel.flash}
            </span>
          )}
          {error && (
            <span className="pb-err" role="alert">
              {error}
            </span>
          )}
          <span className="pb-sp" />
          <span className="pb-small pb-muted">칸 사이 경계를 끌면 폭이 바뀝니다 · ← → 키로도</span>
          <Button size="mini" onClick={() => rzRef.current?.resetAll()}>
            모든 칸 폭 처음대로
          </Button>
        </div>
        {sel.phase >= 2 && (
          <DraftBar
            status={draft.status}
            count={draft.draft.size}
            savedAt={draft.savedAt}
            dirty={draft.dirty}
            saving={draft.saving}
            saveError={draft.saveError}
            impact={draft.impact}
            impactLoading={draft.impactLoading}
            conflict={conflict}
            onDiscard={onDiscard}
            warnCount={warnCount}
            step={step}
            checkOpen={checkShown}
            onToggleCheck={onToggleCheck}
            onHistory={onHistory}
            onRetrySave={onRetrySave}
            onReloadDraft={draft.reloadDraft}
            onReloadCur={onReloadCur}
          />
        )}
        {checkShown && ctx && (
          <section id="pb-draftcheck" className="pb-draftcheck" aria-label="적용 전 확인">
            <BenchContext.Provider value={ctx}>{checkBody}</BenchContext.Provider>
            <div className="pb-draftcheck__foot">
              <span className="pb-small pb-muted">경고 · 막음 · 대신 이렇게를 확인했으면 적용합니다. 메모 · 사유는 다음 창에서 넣습니다.</span>
              <span className="pb-sp" />
              <Button size="mini" onClick={onToggleCheck}>
                접기
              </Button>
              <Why tip={applyWhy}>
                <Button size="mini" variant="primary" disabled={!!applyWhy} onClick={onApplyOpen}>
                  초안 적용
                </Button>
              </Why>
            </div>
          </section>
        )}
        <ChipLegend />
        <div className="pb-work">
          {!ctx ? (
            <div className="pb-cantopen">{benchLoading ? "작업대 자료를 읽는 중입니다." : error ?? "자료가 없습니다."}</div>
          ) : (
            <BenchContext.Provider value={ctx}>
              <SimApiContext.Provider value={api}>
                <FoldContext.Provider value={fold}>
                {by === "person" ? (
                  <ResizableColumns key="person" ref={rzRef} columns={personCols} storageKey={foldStorageKey(`${SCREEN_ID}:work-person`, PERSON_COLUMNS, fold.folded)} style={WORK_STYLE} testId="pb-work">
                    {teamMode ? (
                      <TeamListCol teamCd={teamCd} rows={team.list} failed={team.listFailed} onSelect={actions.selectTeam} onPeopleMode={onPeopleMode} />
                    ) : (
                      <PeopleCol userId={userId} canEdit={canEdit} onSelect={actions.selectUser} onTeamMove={onTeamMoveOpen} onTeamMode={onTeamMode} />
                    )}
                    {teamMode ? (
                      <TeamStdCol
                        teamCd={teamCd}
                        canEdit={canEdit}
                        ready={team.ready}
                        blockedIds={teamStd?.blocked}
                        memberTotal={teamRow ? teamRow.MAIN_CNT + teamRow.SUB_CNT + teamRow.PREV_CNT : undefined}
                        onToggle={onToggleDeptGroup}
                        groupId={sel.teamGroupOpen ? groupId : null}
                        onSelectGroup={actions.selectTeamGroup}
                      />
                    ) : (
                      <GroupCol userId={userId} groupId={groupId} canEdit={canEdit} onSelect={actions.selectGroup} onToggleMember={edit.toggleMember} onAddPeriod={onPeriodOpen} onEditGroup={onEditGroup} onAddGroup={onAddGroup} sim={groupSim} onToggleOff={onOffGroup} onPutRows={putRows} onRevert={edit.revert} />
                    )}
                    {!teamMode ? (
                      <RoleCol userId={userId} groupId={groupId} roleId={roleId} canEdit={canEdit} onSelect={actions.selectRole} onToggleGroupRole={edit.toggleGroupRole} onCompare={openCompare} onAddRole={onRoleAddOpen} onEditRole={onEditRole} sim={roleSim} onToggleOff={onOffRole} />
                    ) : sel.teamGroupOpen && groupId ? (
                      // 팀 표준 그룹을 고름 = 그 그룹의 역할을 고친다(GRP_ROLE 초안 — 사람 기준 역할 칸과 같다)
                      <RoleCol userId={null} groupId={groupId} roleId={roleId} canEdit={canEdit} onSelect={actions.selectRole} onToggleGroupRole={edit.toggleGroupRole} onCompare={openCompare} onAddRole={onRoleAddOpen} onEditRole={onEditRole} onTeamAll={onTeamAll} />
                    ) : (
                      <TeamRoleCol teamCd={teamCd} ready={team.ready} roleId={roleId} blockedIds={teamStd?.blocked} onSelect={actions.selectTeamRole} />
                    )}
                    {menuCol}
                    {preview}
                  </ResizableColumns>
                ) : (
                  <ResizableColumns key="role" ref={rzRef} columns={roleCols} storageKey={foldStorageKey(`${SCREEN_ID}:work-role`, ROLE_COLUMNS, fold.folded)} style={WORK_STYLE} testId="pb-work">
                    <RoleAllCol roleId={roleId} canEdit={canEdit} onSelect={actions.selectRoleAny} onCompare={openCompare} onAddRole={onRoleAddOpen} onEditRole={onEditRole} />
                    {menuCol}
                    {preview}
                  </ResizableColumns>
                )}
                </FoldContext.Provider>
                {applyOpen && <ApplyModal count={draft.draft.size} impact={draft.impact} impactLoading={draft.impactLoading || pending} onClose={onApplyClose} onApply={onApply} />}
                {historyOpen && base && <HistoryModal api={api} base={base} onClose={onHistoryClose} />}
                {reportOpen && <SimilarReportModal api={api} opened onClose={onReportClose} onCompare={onCompare} roleName={roleName} onMerge={onReportMerge} onSplit={onReportSplit} />}
                {roleAddOpen && <RoleAddModal roles={bench?.roles ?? []} groups={bench?.groups ?? []} onConfirm={onRoleAddConfirm} onClose={onRoleAddClose} />}
                {editRoleId && bench?.roleById.get(editRoleId) && <RoleEditModal role={bench.roleById.get(editRoleId)!} base={base?.roleById.get(editRoleId)} onConfirm={onEditConfirm} onClose={onEditClose} />}
                {groupEdit && bench && (!groupEdit.id || bench.groupById.get(groupEdit.id)) && (
                  <GroupEditModal
                    group={groupEdit.id ? bench.groupById.get(groupEdit.id) : undefined}
                    base={groupEdit.id ? base?.groupById.get(groupEdit.id) : undefined}
                    groupIds={bench.groups.map((g) => g.ROLE_GROUP_ID)}
                    sysadminGroup={groupEdit.id ? groupGivesSysadmin(bench, groupEdit.id) : false}
                    isSysadmin={isSysadmin}
                    onConfirmAdd={onGroupAddConfirm}
                    onConfirmEdit={onGroupEditConfirm}
                    onClose={onGroupEditClose}
                  />
                )}
                {userEdit && (
                  <Suspense fallback={null}>
                    <UserEditModal userId={userEdit} onSaved={onDirectSaved} onClose={onUserEditClose} onOpenFull={onUserOpenFull} />
                  </Suspense>
                )}
                {folderEdit && (
                  <Suspense fallback={null}>
                    <FolderEditModal
                      folderId={folderEdit}
                      onSaved={(nm) => onDirectSaved(`폴더 「${nm}」을(를) 저장했습니다.`)}
                      onClose={onFolderEditClose}
                      onOpenFull={onFolderOpenFull}
                    />
                  </Suspense>
                )}
                {periodOpen && bench && <MemberAddModal bench={bench} userId={userId} groupId={groupId} today={today} onConfirm={onPeriodConfirm} onClose={onPeriodClose} />}
                {mergeReq && <MergeModal api={api} keepRoleId={mergeReq.keep} retireRoleId={mergeReq.retire} roleName={roleNameOf} onConfirm={onMergeConfirm} onClose={onMergeClose} />}
                {splitReq && <SplitModal api={api} roleId={splitReq.roleId} initialTp={splitReq.tp} roleName={roleNameOf} existingRoleIds={existingRoleIds} groupRoles={base?.groupRoles} onConfirm={onSplitConfirm} onClose={onSplitClose} />}
                {teamMoveOpen && bench && <TeamMoveModal bench={bench} userId={userId} today={today} onConfirm={onTeamMoveConfirm} onClose={onTeamMoveClose} />}
                {compare && <CompareModal api={api} roleA={compare.roleA} roleB={compare.roleB} opened onClose={onCompareClose} roleName={roleName} onMerge={onMerge} onSplit={onSplit} editBlocked={editBlocked} />}
              </SimApiContext.Provider>
            </BenchContext.Provider>
          )}
        </div>
      </div>
    </PageLayout>
  );
}
