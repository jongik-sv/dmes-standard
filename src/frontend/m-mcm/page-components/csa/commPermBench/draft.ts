/**
 * commPermBench 초안 순수 계산(2단계 f3) — 화면 상태·API 와 떨어진 함수만 둔다(f8 이 vitest 로 시험한다).
 *
 * 초안 = 현재(CUR) 값과 다른 것만 담은 변경 목록(PermChangeRow). 키 `TP|KEY1|KEY2` 마다 한 줄.
 *   - 체크를 현재 값으로 되돌리면 그 줄을 지운다(되돌리기 = 줄 지우기).
 *   - 퍼미션(ROLE_OBJ): 현재 행 없음 → ADD, 버튼이 비면 DEL(D14 마지막 칩 끄기 = 퍼미션 빼기), 값이 다르면 UPD.
 *   - AI 권한(AI_PERM, D48): 버튼·팝업을 새로 켜면 AI 도 켜고, 끄면 AI 도 끈다. AI ⊆ 그 줄 BTN ∪ POPUP. AI 만 바꿔도 UPD.
 *   - 오브젝트 밖 값(D15, 서버 ⊆ 검사): 사용자가 고친 줄만 저장 값에서 뺀다. 고친 값이 현재 값과 같으면 줄을 지워
 *     오브젝트 밖 값이 말없이 빠지지 않게 한다.
 * 화면 값 = 서버 현재 값 + 초안(overlayBench·overlayRolePerm). 서버의 DRAFT source 는 저장한 초안만 안다.
 */
import { parseTokens } from "@dk-oasis/shared/token-chip-input";
import {
  PERM_SYSADMIN_ROLE_ID,
  PermApplyError,
  attrsOfRow,
  fromDraftChange,
  type BenchGroupRow,
  type BenchRoleRow,
  type DraftChange,
  type ImpactRow,
  type PermChangeRow,
  type PermChangeTp,
  type RolePermRow,
} from "./types";
import { fmtNum, hasPerm, periodKey, type BenchIndex, type RolePermMap } from "./model";
import { PERIOD_MAX_MONTHS, ymdOf } from "./roleRules";
import { endTeamRow, indexTeams, type TeamData } from "./team";
import { USE_YN_FALLBACK, USE_YN_HEADER } from "@/page-components/_common/code-labels";

/** 초안 = 키 → 변경 한 줄(넣은 순서 유지). */
export type DraftMap = ReadonlyMap<string, PermChangeRow>;

export const EMPTY_DRAFT: DraftMap = new Map();

export const changeKey = (tp: PermChangeTp, key1: string, key2: string): string => `${tp}|${key1}|${key2}`;
export const keyOf = (c: PermChangeRow): string => changeKey(c.TP, c.KEY1, c.KEY2);

/** 변경 줄 목록 → 초안. 같은 키가 둘이면 뒤 것이 이긴다. */
export function draftFromRows(rows: readonly PermChangeRow[]): Map<string, PermChangeRow> {
  const out = new Map<string, PermChangeRow>();
  for (const r of rows) {
    const k = keyOf(r);
    out.delete(k);
    out.set(k, r);
  }
  return out;
}

export const draftRows = (d: DraftMap): PermChangeRow[] => [...d.values()];

// 서명 캐시 — 편집마다 새 Map 이 생기지만 바뀌지 않은 줄은 같은 객체다. 줄 글은 줄마다 한 번, 서명은 Map 마다 한 번만 만든다(f3 리뷰 4).
const rowJsonCache = new WeakMap<PermChangeRow, string>();
const rowJson = (r: PermChangeRow): string => {
  let s = rowJsonCache.get(r);
  if (s === undefined) rowJsonCache.set(r, (s = JSON.stringify(r)));
  return s;
};
/** 최근 서명 → 줄(서명 글을 다시 JSON.parse 하지 않게). 작게 둔다. */
const SIG_ROWS_MAX = 16;
const sigRows = new Map<string, readonly PermChangeRow[]>();
const sigOf = (rows: readonly PermChangeRow[]): string => {
  const sig = `[${rows.map(rowJson).join(",")}]`;
  if (!sigRows.has(sig)) {
    if (sigRows.size >= SIG_ROWS_MAX) sigRows.delete(sigRows.keys().next().value as string);
    sigRows.set(sig, rows);
  }
  return sig;
};

/** 서명 글 → 줄. 방금 만든 서명이면 그 줄을 그대로(복사 없이) 돌려주고, 모르면 JSON.parse 한다. 돌려받은 줄은 고치지 않는다. */
export const rowsOfSig = (sig: string): readonly PermChangeRow[] => sigRows.get(sig) ?? (JSON.parse(sig) as PermChangeRow[]);
function cached(cache: WeakMap<DraftMap, string>, d: DraftMap, make: () => string): string {
  let s = cache.get(d);
  if (s === undefined) cache.set(d, (s = make()));
  return s;
}
const sigCache = new WeakMap<DraftMap, string>();
const linkSigCache = new WeakMap<DraftMap, string>();
const permSigCache = new WeakMap<DraftMap, string>();
const roleSigCache = new WeakMap<DraftMap, Map<string, string>>();

/** 초안 비교용 서명(같은 내용이면 같은 글 = JSON.stringify(draftRows(d))). */
export const draftSig = (d: DraftMap): string => cached(sigCache, d, () => sigOf(draftRows(d)));

/**
 * 서버 초안 CHANGES_JSON(camelCase) 읽기. 배열이 아니거나 JSON 이 깨졌으면 PermApplyError(PERM_DRAFT_CORRUPT).
 */
export function parseChangesJson(json: string | null | undefined): Map<string, PermChangeRow> {
  if (!json) return new Map();
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new PermApplyError("PERM_DRAFT_CORRUPT", "초안 JSON 을 읽지 못했습니다.");
  }
  if (!Array.isArray(raw)) throw new PermApplyError("PERM_DRAFT_CORRUPT", "초안 JSON 이 목록이 아닙니다.");
  const rows: PermChangeRow[] = [];
  for (const x of raw as DraftChange[]) {
    // ROLE·ROLEGROUP·USER_TEAM 의 KEY2 는 "" 다(2·4단계). 그 밖은 KEY2 가 있어야 한다
    const key2Free = x?.tp === "ROLE" || x?.tp === "ROLEGROUP" || x?.tp === "USER_TEAM";
    if (!x || typeof x !== "object" || !x.tp || !x.key1 || (!key2Free && !x.key2) || !x.op) throw new PermApplyError("PERM_DRAFT_CORRUPT", "초안 줄 모양이 맞지 않습니다.");
    rows.push(fromDraftChange(x));
  }
  return draftFromRows(rows);
}

const sameRow = (a: PermChangeRow | undefined, b: PermChangeRow) =>
  !!a && a.OP === b.OP && a.BTN_PERM === b.BTN_PERM && a.POPUP_PERM === b.POPUP_PERM && JSON.stringify(attrsOfRow(a)) === JSON.stringify(attrsOfRow(b));

const withSet = (d: DraftMap, k: string, row: PermChangeRow): DraftMap => {
  if (sameRow(d.get(k), row)) return d;
  const next = new Map(d);
  next.delete(k);
  next.set(k, row);
  return next;
};

const withDelete = (d: DraftMap, k: string): DraftMap => {
  if (!d.has(k)) return d;
  const next = new Map(d);
  next.delete(k);
  return next;
};

/** 줄 하나 되돌리기. */
export const revertChange = (d: DraftMap, key: string): DraftMap => withDelete(d, key);

/** 줄 하나 넣기(같은 키는 바꿈, 같은 줄이면 같은 객체). 새 역할·그룹·소속 기간 줄을 넣는 길(2단계). */
export const putChange = (d: DraftMap, row: PermChangeRow): DraftMap => withSet(d, keyOf(row), row);

/** 새 역할 줄(ROLE ADD). 역할 종류·예외 사유는 보내지 않는다(2026-12-01 없앰 — 서버가 DB 칸을 기본값으로 둔다). */
export const roleAddRow = (id: string, a: { roleNm: string; roleDesc: string }): PermChangeRow => ({
  TP: "ROLE", KEY1: id, KEY2: "", OP: "ADD", BTN_PERM: null, POPUP_PERM: null,
  ROLE_NM: a.roleNm, ROLE_DESC: a.roleDesc,
});

/** 새 역할 그룹 줄(ROLEGROUP ADD). */
export const roleGroupAddRow = (id: string, a: { roleGroupNm: string; roleGroupDesc?: string }): PermChangeRow => ({
  TP: "ROLEGROUP", KEY1: id, KEY2: "", OP: "ADD", BTN_PERM: null, POPUP_PERM: null,
  ROLE_GROUP_NM: a.roleGroupNm, ...(a.roleGroupDesc ? { ROLE_GROUP_DESC: a.roleGroupDesc } : {}),
});

/** 소속 종료일 줄(USER_GRP UPD). endDate "" = 상시로 되돌림. */
export const userGrpEndRow = (userId: string, groupId: string, endDate: string, periodRsn: string): PermChangeRow => ({
  TP: "USER_GRP", KEY1: userId, KEY2: groupId, OP: "UPD", BTN_PERM: null, POPUP_PERM: null, END_DATE: endDate, PERIOD_RSN: periodRsn,
});

// ── 팀(4단계) ────────────────────────────────────────────────

/** 이전 팀 「바로 끝내기」(USER_TEAM UPD). 종료일 = 어제 — 자정 종료는 그날 끝까지라 오늘이면 오늘 밤까지 남는다. */
export const endPrevTeamRow = (userTeamId: string, rsn: string, today: string = localDate()): PermChangeRow => ({
  TP: "USER_TEAM", KEY1: userTeamId, KEY2: "", OP: "UPD", BTN_PERM: null, POPUP_PERM: null, END_DATE: minusDays(today, 1), PERIOD_RSN: rsn,
});

/** 팀 표준 고르기(DEPT_GRP: KEY1 DEPT_CD · KEY2 ROLE_GROUP_ID). 현재 값과 같으면 줄을 지운다. */
export const setDeptGroup = (d: DraftMap, deptCd: string, groupId: string, on: boolean, curOn: boolean): DraftMap => setLink(d, "DEPT_GRP", deptCd, groupId, on, curOn);

/** 초안의 DEPT_GRP·USER_TEAM 을 팀 자료에 얹는다. 해당 줄이 없으면 같은 객체. */
function overlayTeams(teams: TeamData | undefined, rows: readonly PermChangeRow[]): TeamData | undefined {
  const changes = rows.filter((c) => c.TP === "DEPT_GRP" || c.TP === "USER_TEAM");
  if (!changes.length) return teams;
  let out: TeamData = teams ?? indexTeams([], []);
  const today = localDate();
  let deptGroups: Map<string, string[]> | null = null;
  for (const c of changes) {
    if (c.TP === "DEPT_GRP") {
      deptGroups ??= new Map(out.deptGroups);
      const list = (deptGroups.get(c.KEY1) ?? []).filter((g) => g !== c.KEY2);
      deptGroups.set(c.KEY1, c.OP === "DEL" ? list : [...list, c.KEY2]);
    } else if (c.END_DATE) out = endTeamRow(out, c.KEY1, c.END_DATE, today);
  }
  return deptGroups ? { ...out, deptGroups } : out;
}

// ── 소속(사람 ↔ 그룹 · 그룹 ↔ 역할) ─────────────────────────

/**
 * 사람 ↔ 그룹(USER_GRP: KEY1 USER_ID · KEY2 ROLE_GROUP_ID) 또는 그룹 ↔ 역할(GRP_ROLE: KEY1 ROLE_GROUP_ID · KEY2 ROLE_ID) 체크.
 * curOn = 현재 값. on 이 현재 값과 같으면 줄을 지운다.
 */
export function setLink(d: DraftMap, tp: "USER_GRP" | "GRP_ROLE" | "DEPT_GRP", key1: string, key2: string, on: boolean, curOn: boolean): DraftMap {
  const k = changeKey(tp, key1, key2);
  if (on === curOn) return withDelete(d, k);
  return withSet(d, k, { TP: tp, KEY1: key1, KEY2: key2, OP: on ? "ADD" : "DEL", BTN_PERM: null, POPUP_PERM: null });
}

/**
 * 초안을 얹은 작업대 색인. 소속·새 역할·새 그룹 변경이 없으면 같은 객체.
 * - USER_GRP·GRP_ROLE ADD/DEL = 소속 편집. USER_GRP UPD(기간만 바꿈)는 소속을 바꾸지 않는다.
 * - ROLE ADD·ROLEGROUP ADD = 목록 끝에 `isNew` 줄로 합친다(이미 있는 ID 면 합치지 않음). ROLE UPD = 이름·종류·목적·사유·사용 칸만 덮는다.
 *   ROLEGROUP UPD = 이름·설명·사용 칸만 덮는다.
 */
export function overlayBench(idx: BenchIndex, d: DraftMap | readonly PermChangeRow[]): BenchIndex {
  const all = Array.isArray(d) ? (d as readonly PermChangeRow[]) : draftRows(d as DraftMap);
  const rows = all.filter((c) => (c.TP === "USER_GRP" && c.OP !== "UPD") || c.TP === "GRP_ROLE");
  const roleRows = all.filter((c) => c.TP === "ROLE");
  const groupRows = all.filter((c) => c.TP === "ROLEGROUP");
  // 소속 기간: 종료일이 있는 ADD·UPD 는 기간을 얹고, 종료일 없는 ADD(되살림)·UPD ""(상시)·DEL 은 기간을 지운다
  const periodRows = all.filter((c) => c.TP === "USER_GRP" && (c.OP === "UPD" || c.END_DATE != null || c.START_DATE != null || (idx.periods?.has(periodKey(c.KEY1, c.KEY2)) ?? false)));
  const teams = overlayTeams(idx.teams, all);
  if (!rows.length && !roleRows.length && !groupRows.length && !periodRows.length && teams === idx.teams) return idx;
  const userGroups = new Map([...idx.userGroups].map(([k, v]) => [k, [...v]]));
  const groupRoles = new Map([...idx.groupRoles].map(([k, v]) => [k, [...v]]));
  const edit = (m: Map<string, string[]>, k: string, v: string, add: boolean) => {
    const list = m.get(k) ?? [];
    if (add) {
      if (!list.includes(v)) m.set(k, [...list, v]);
    } else m.set(k, list.filter((x) => x !== v));
  };
  for (const c of rows) edit(c.TP === "USER_GRP" ? userGroups : groupRoles, c.KEY1, c.KEY2, c.OP !== "DEL");
  const roleGroups = new Map<string, string[]>();
  for (const [g, rs] of groupRoles) {
    for (const r of rs) {
      const list = roleGroups.get(r);
      if (!list) roleGroups.set(r, [g]);
      else if (!list.includes(g)) list.push(g);
    }
  }
  let periods = idx.periods;
  if (periodRows.length) {
    periods = new Map(idx.periods ?? []);
    for (const c of periodRows) {
      const k = periodKey(c.KEY1, c.KEY2);
      const end = ymdOf(c.END_DATE);
      if (c.OP === "DEL") periods.delete(k);
      else if (end) periods.set(k, { start: c.OP === "ADD" ? ymdOf(c.START_DATE) : periods.get(k)?.start ?? null, end, rsn: c.PERIOD_RSN ?? null });
      else if (c.OP === "UPD" && c.END_DATE === "") periods.delete(k);
      else if (c.OP === "ADD" && ymdOf(c.START_DATE)) periods.set(k, { start: ymdOf(c.START_DATE), end: null, rsn: c.PERIOD_RSN ?? null });
      else if (c.OP === "ADD") periods.delete(k);
    }
  }
  let roles = idx.roles;
  let groups = idx.groups;
  if (roleRows.length) {
    const list = idx.roles.map((r) => ({ ...r }));
    const byId = new Map(list.map((r) => [r.ROLE_ID, r]));
    for (const c of roleRows) {
      const hit = byId.get(c.KEY1);
      if (c.OP === "ADD" && !hit) {
        const r: BenchRoleRow = {
          ROLE_ID: c.KEY1, ROLE_NM: c.ROLE_NM?.trim() || c.KEY1, USE_TP: "Y", GROUP_CNT: 0, USER_CNT: 0, PERM_CNT: 0,
          ROLE_DESC: c.ROLE_DESC ?? null, isNew: true,
        };
        list.push(r);
        byId.set(r.ROLE_ID, r);
      } else if (c.OP === "UPD" && hit) {
        if (c.ROLE_NM) hit.ROLE_NM = c.ROLE_NM;
        if (c.ROLE_DESC != null) hit.ROLE_DESC = c.ROLE_DESC;
        if (c.USE_TP) hit.USE_TP = c.USE_TP === "N" ? "N" : "Y";
      }
    }
    roles = list;
  }
  if (groupRows.length) {
    const list = idx.groups.map((g) => ({ ...g }));
    const byId = new Map(list.map((g) => [g.ROLE_GROUP_ID, g]));
    for (const c of groupRows) {
      const hit = byId.get(c.KEY1);
      if (c.OP === "ADD" && !hit) {
        const g: BenchGroupRow = {
          ROLE_GROUP_ID: c.KEY1, ROLE_GROUP_NM: c.ROLE_GROUP_NM?.trim() || c.KEY1, ROLE_GROUP_DESC: c.ROLE_GROUP_DESC ?? null, USE_TP: "Y", USER_CNT: 0, isNew: true,
        };
        list.push(g);
        byId.set(g.ROLE_GROUP_ID, g);
      } else if (c.OP === "UPD" && hit) {
        if (c.ROLE_GROUP_NM) hit.ROLE_GROUP_NM = c.ROLE_GROUP_NM;
        if (c.ROLE_GROUP_DESC != null) hit.ROLE_GROUP_DESC = c.ROLE_GROUP_DESC;
        if (c.USE_TP) hit.USE_TP = c.USE_TP === "N" ? "N" : "Y";
      }
    }
    groups = list;
  }
  return {
    ...idx,
    groups,
    roles,
    userGroups,
    groupRoles,
    roleGroups,
    ...(periods !== idx.periods ? { periods } : {}),
    ...(teams !== idx.teams ? { teams } : {}),
    ...(groups !== idx.groups ? { groupById: new Map(groups.map((g) => [g.ROLE_GROUP_ID, g])) } : {}),
    ...(roles !== idx.roles ? { roleById: new Map(roles.map((r) => [r.ROLE_ID, r])), roleOrder: new Map(roles.map((r, i) => [r.ROLE_ID, i])) } : {}),
  };
}

/** 퍼미션 조회 source — 초안에만 있는 새 역할은 DB 에 없어 DRAFT 로 불러야 한다(2단계). 그 밖은 호출자가 정한 기본값. */
export const permSourceOf = (idx: BenchIndex, roleId: string, fallback: "CUR" | "DRAFT" = "CUR"): "CUR" | "DRAFT" =>
  idx.roleById.get(roleId)?.isNew ? "DRAFT" : fallback;

/** 초안에만 있는 새 역할 ID 들. */
export const newRoleIds = (d: DraftMap | readonly PermChangeRow[]): string[] =>
  (Array.isArray(d) ? (d as readonly PermChangeRow[]) : draftRows(d as DraftMap)).filter((c) => c.TP === "ROLE" && c.OP === "ADD").map((c) => c.KEY1);

/** 소속 변경만 뽑은 서명(작업대 색인 memo 키 — 퍼미션 칩을 바꿔도 색인이 그대로다). */
export const linkSig = (d: DraftMap): string => cached(linkSigCache, d, () => sigOf(draftRows(d).filter((c) => c.TP !== "ROLE_OBJ")));

/** 퍼미션 변경(ROLE_OBJ)만 뽑은 서명(퍼미션 overlay memo 키). */
export const permSig = (d: DraftMap): string => cached(permSigCache, d, () => sigOf(draftRows(d).filter((c) => c.TP === "ROLE_OBJ")));

/** 역할 하나의 퍼미션 변경 서명. */
export const roleSig = (d: DraftMap, roleId: string): string => {
  let m = roleSigCache.get(d);
  if (!m) roleSigCache.set(d, (m = new Map()));
  let s = m.get(roleId);
  if (s === undefined) m.set(roleId, (s = sigOf(draftRows(d).filter((c) => c.TP === "ROLE_OBJ" && c.KEY1 === roleId))));
  return s;
};

/** 퍼미션 변경이 있는 역할 ID 들. */
export const draftRoleIds = (d: DraftMap | readonly PermChangeRow[]): string[] =>
  [...new Set((Array.isArray(d) ? d : draftRows(d as DraftMap)).filter((c) => c.TP === "ROLE_OBJ").map((c) => c.KEY1))];

/** SYSADMIN 이 걸린 그룹인가(현재 또는 초안에서 그 그룹이 SYSADMIN 역할을 준다). */
export const groupGivesSysadmin = (idx: BenchIndex, groupId: string): boolean => (idx.groupRoles.get(groupId) ?? []).includes(PERM_SYSADMIN_ROLE_ID);

// ── 퍼미션(ROLE_OBJ) ─────────────────────────────────────────

/** 한 역할 × 한 오브젝트의 현재 값(초안 계산의 기준). */
export interface PermBase {
  has: boolean;
  btn: string[];
  popup: string[];
  /** 오브젝트 허용 값. */
  allowedBtn: string[];
  allowedPopup: string[];
  /** 「조회만」 값(서버 OBJ_READ_PERM, D18). */
  readBtn: string[];
  /** AI 권한(D48). 현재 행의 AI_PERM — null = 없음([]). */
  ai: string[];
}

export function permBaseOf(row: RolePermRow | undefined): PermBase {
  const allowedBtn = parseTokens(row?.OBJ_BTN_PERM);
  return {
    has: hasPerm(row),
    btn: hasPerm(row) ? parseTokens(row.BTN_PERM) : [],
    popup: hasPerm(row) ? parseTokens(row.POPUP_PERM) : [],
    allowedBtn,
    allowedPopup: parseTokens(row?.OBJ_POPUP_PERM),
    readBtn: parseTokens(row?.OBJ_READ_PERM).filter((x) => allowedBtn.includes(x)),
    ai: hasPerm(row) ? parseTokens(row.AI_PERM) : [],
  };
}

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** 허용 값 안만 남긴다(허용 값 순서). */
const keepAllowed = (list: readonly string[], allowed: readonly string[]) => allowed.filter((x) => list.includes(x));

/**
 * 초안 줄의 AI 값. AI_PERM 이 없으면(옛 초안) 서버 처음 값 = BTN ∪ POPUP. DEL 은 [].
 */
export const aiOfChange = (c: PermChangeRow): string[] =>
  c.OP === "DEL" ? [] : c.AI_PERM != null ? parseTokens(c.AI_PERM) : [...new Set([...parseTokens(c.BTN_PERM), ...parseTokens(c.POPUP_PERM)])];

/** 현재 값의 AI(허용 값 안 BTN ∪ POPUP 안만, 그 순서). 같음 비교에 쓴다. */
const baseAiOf = (b: PermBase): string[] => keepAllowed(b.ai, [...keepAllowed(b.btn, b.allowedBtn), ...keepAllowed(b.popup, b.allowedPopup)]);

/** 지금 보이는 퍼미션 값(초안 줄이 있으면 그 줄, 없으면 현재 값). */
function viewPermOf(d: DraftMap, k: string, base: PermBase): { btn: string[]; popup: string[]; ai: string[] } {
  const c = d.get(k);
  if (c) return c.OP === "DEL" ? { btn: [], popup: [], ai: [] } : { btn: parseTokens(c.BTN_PERM), popup: parseTokens(c.POPUP_PERM), ai: aiOfChange(c) };
  return base.has ? { btn: base.btn, popup: base.popup, ai: base.ai } : { btn: [], popup: [], ai: [] };
}

/** 지금 보이는 AI 값(초안 얹음). 호출자가 AI 를 따로 고르지 않을 때 쓴다. */
export const permAiOf = (d: DraftMap, roleId: string, objectId: string, base: PermBase): string[] =>
  viewPermOf(d, changeKey("ROLE_OBJ", roleId, objectId), base).ai;

/**
 * 버튼·팝업 켜고 끄기를 AI 에 잇는다(D48 결정 ③).
 * - 끈 값(prev 에 있고 지금 없음)은 AI 에서 뺀다 — AI ⊆ 지금 BTN ∪ POPUP.
 * - 새로 켠 값은 AI 에 더한다. 단 현재 값(base)에 원래 있던 값을 다시 켜면 현재 AI 상태로 돌린다(껐다 켜기 = 되돌리기).
 */
function linkAi(ai: readonly string[], prev: { btn: readonly string[]; popup: readonly string[] }, btn: readonly string[], popup: readonly string[], base: PermBase): string[] {
  const before = new Set([...prev.btn, ...prev.popup]);
  const now = [...btn, ...popup];
  const baseOn = new Set(base.has ? [...base.btn, ...base.popup] : []);
  const out = new Set(ai.filter((x) => now.includes(x)));
  for (const v of now) {
    if (before.has(v)) continue;
    if (!baseOn.has(v) || base.ai.includes(v)) out.add(v);
    else out.delete(v);
  }
  return [...out];
}

/** 오브젝트 밖 값(현재 줄에 있지만 허용 값에 없는 값). */
export const outsideOf = (b: PermBase): string[] => [...b.btn.filter((x) => !b.allowedBtn.includes(x)), ...b.popup.filter((x) => !b.allowedPopup.includes(x))];

/**
 * 퍼미션 값을 바꾼다. btn·popup 에 오브젝트 밖 값이 있어도 저장 줄에서는 뺀다(D15).
 * - 버튼이 비면: 현재 행이 있으면 DEL, 없으면 줄 지움(D14)
 * - 허용 값 안의 값(AI 포함)이 현재와 같으면 줄 지움(오브젝트 밖 값을 말없이 빼지 않는다)
 * - 그 밖: 현재 행이 있으면 UPD, 없으면 ADD
 * ai = 바꾼 뒤 AI 값(보통 지금 보이는 AI). opts.link(기본 true) 면 지금 보이는 값(초안 줄 또는 현재 값)과 견줘
 * 새로 켠 버튼·팝업은 AI 에 더하고 끈 것은 뺀다(linkAi). 다른 역할 값을 그대로 옮길 때만 link: false.
 * AI 는 늘 그 줄 BTN ∪ POPUP 안만 남는다.
 */
export function setPerm(
  d: DraftMap,
  roleId: string,
  objectId: string,
  btn: readonly string[],
  popup: readonly string[],
  ai: readonly string[],
  base: PermBase,
  opts: { link?: boolean } = {},
): DraftMap {
  if (roleId === PERM_SYSADMIN_ROLE_ID) return d;
  const k = changeKey("ROLE_OBJ", roleId, objectId);
  const a = opts.link === false ? ai : linkAi(ai, viewPermOf(d, k, base), btn, popup, base);
  const row = permRowOf(roleId, objectId, btn, popup, a, base);
  return row ? withSet(d, k, row) : withDelete(d, k);
}

/** setPerm 의 줄 계산. null = 그 키의 줄을 지운다(현재 값과 같음·현재 행 없이 버튼이 빔). AI 는 받은 값을 BTN ∪ POPUP 안으로 좁힌다. */
function permRowOf(roleId: string, objectId: string, btn: readonly string[], popup: readonly string[], ai: readonly string[], base: PermBase): PermChangeRow | null {
  const b = keepAllowed(btn, base.allowedBtn);
  const p = b.length ? keepAllowed(popup, base.allowedPopup) : [];
  if (!b.length) return base.has ? { TP: "ROLE_OBJ", KEY1: roleId, KEY2: objectId, OP: "DEL", BTN_PERM: null, POPUP_PERM: null } : null;
  const a = keepAllowed(ai, [...b, ...p]);
  if (base.has && sameSet(b, keepAllowed(base.btn, base.allowedBtn)) && sameSet(p, keepAllowed(base.popup, base.allowedPopup)) && sameSet(a, baseAiOf(base))) return null;
  return { TP: "ROLE_OBJ", KEY1: roleId, KEY2: objectId, OP: base.has ? "UPD" : "ADD", BTN_PERM: b.join(","), POPUP_PERM: p.join(","), AI_PERM: a.join(",") };
}

/** 메뉴 체크로 등록할 때 처음 값 = search 가 있으면 search, 없으면 첫 버튼(시안 reg). 버튼이 없으면 빈 목록(등록할 수 없다). */
export const registerDefault = (b: PermBase): string[] => (b.allowedBtn.includes("search") ? ["search"] : b.allowedBtn.slice(0, 1));

/**
 * 메뉴 칸 체크(화면 하나 또는 모듈·폴더 아래 전부)로 등록·해제한다.
 * - 등록: 지금(초안 얹은 값) 미등록인 화면만. 현재 행이 있던 화면은 현재 값으로 돌아가고, 없던 화면은 registerDefault 로 ADD
 * - 해제: 지금 등록된 화면만. 현재 행이 있으면 DEL, 초안에서 더한 것이면 줄 지움
 * changed = 바뀐 화면 수, skipped = 버튼이 없어 등록하지 못한 화면 수.
 */
export function setRegister(
  d: DraftMap,
  roleId: string,
  objectIds: readonly string[],
  on: boolean,
  baseOf: (objectId: string) => PermBase,
  isRegNow: (objectId: string) => boolean,
): { draft: DraftMap; changed: number; skipped: number } {
  if (roleId === PERM_SYSADMIN_ROLE_ID) return { draft: d, changed: 0, skipped: 0 };
  // 한 화면이 하위 폴더 두 곳에 걸리면 같은 ID 가 두 번 온다 — 한 번만 센다(f3 리뷰 8)
  const ids = [...new Set(objectIds)];
  // Map 은 한 번만 복사해 직접 고친다(화면마다 복사하면 1,000개 모듈에서 O(n²), f3 리뷰 4)
  let next: Map<string, PermChangeRow> | null = null;
  const own = () => (next ??= new Map(d));
  let changed = 0;
  let skipped = 0;
  for (const oid of ids) {
    if (isRegNow(oid) === on) continue;
    const b = baseOf(oid);
    const k = changeKey("ROLE_OBJ", roleId, oid);
    let row: PermChangeRow | null;
    if (on && b.has) row = null;
    else if (on) {
      const v = registerDefault(b);
      if (!v.length) {
        skipped += 1;
        continue;
      }
      // 새로 등록한 버튼 = AI 도 켬(D48 ③)
      row = permRowOf(roleId, oid, v, [], v, b);
    } else row = permRowOf(roleId, oid, [], [], [], b);
    const cur: DraftMap = next ?? d;
    if (!row) {
      if (cur.has(k)) own().delete(k);
    } else if (!sameRow(cur.get(k), row)) {
      const m = own();
      m.delete(k);
      m.set(k, row);
    }
    changed += 1;
  }
  return { draft: next ?? d, changed, skipped };
}

/**
 * 현재 값을 다시 읽은 뒤 초안을 새 현재 값에 맞춘다(f3 리뷰 3 — PERM_CONFLICT 뒤 다시 읽기·원래 프로그램에서 돌아옴).
 * - 소속 줄(USER_GRP·GRP_ROLE): 이제 현재 값과 같으면(ADD 인데 이미 있음·DEL 인데 이미 없음) 줄을 지운다.
 * - 퍼미션 줄(ROLE_OBJ): 현재 행 여부에 맞춰 ADD ↔ UPD 를 바꾸고, 현재 값과 같아졌거나 지울 행이 없으면(DEL) 줄을 지운다.
 *   그 역할 퍼미션을 아직 읽지 않았거나 그 오브젝트 줄이 없으면 그대로 둔다(모르는 채로 지우지 않는다 — 서버가 판정한다).
 *   저장 값(BTN_PERM·POPUP_PERM·AI_PERM)은 고치지 않는다. 같음 비교에는 AI 도 넣는다(AI 만 바꾼 줄을 지우지 않게).
 * 바뀐 것이 없으면 같은 객체.
 */
export function rebaseDraft(d: DraftMap, idx: BenchIndex, perms: ReadonlyMap<string, RolePermMap>): DraftMap {
  let next: Map<string, PermChangeRow> | null = null;
  const own = () => (next ??= new Map(d));
  for (const [k, c] of d) {
    // 새 역할·그룹·소속 기간 줄은 현재 값과 비교하지 않는다. 역할·그룹 ADD 는 이미 현재(새 표시 없이)에 있으면 줄을 지운다(다른 관리자가 먼저 만듦)
    if (c.TP === "ROLE" || c.TP === "ROLEGROUP") {
      const hit = (c.TP === "ROLE" ? idx.roleById : idx.groupById).get(c.KEY1);
      if (c.OP === "ADD" && hit && !hit.isNew) own().delete(k);
      continue;
    }
    if (c.TP === "USER_GRP" && c.OP === "UPD") continue;
    // 읽지 않은 사람(앞 200명 밖 — 팀 화면이 만든 초안)의 소속은 현재 값을 몰라 그대로 둔다
    if (c.TP === "USER_GRP" && !idx.userById.has(c.KEY1)) continue;
    // 팀 표준 줄은 소속 줄처럼 현재 값과 같아지면 지운다. 팀 자료를 모르면(읽기 실패·옛 서버) 그대로 둔다
    if (c.TP === "DEPT_GRP") {
      const list = idx.teams?.deptGroups.get(c.KEY1);
      if (list && list.includes(c.KEY2) === (c.OP !== "DEL")) own().delete(k);
      continue;
    }
    // 이전 팀 끝내기: 현재 종료일이 이미 그날 이하면 지운다
    if (c.TP === "USER_TEAM") {
      const end = idx.teams?.rowById.get(c.KEY1)?.END_ACTIVE_DATE?.slice(0, 10);
      if (end && c.END_DATE && end <= c.END_DATE) own().delete(k);
      continue;
    }
    if (c.TP === "USER_GRP" || c.TP === "GRP_ROLE") {
      const list = (c.TP === "USER_GRP" ? idx.userGroups : idx.groupRoles).get(c.KEY1) ?? [];
      if (list.includes(c.KEY2) === (c.OP !== "DEL")) own().delete(k);
      continue;
    }
    if (c.KEY1 === PERM_SYSADMIN_ROLE_ID) continue;
    const row = perms.get(c.KEY1)?.get(c.KEY2);
    if (!row) continue;
    const b = permBaseOf(row);
    if (c.OP === "DEL") {
      if (!b.has) own().delete(k);
      continue;
    }
    if (
      b.has &&
      sameSet(parseTokens(c.BTN_PERM), keepAllowed(b.btn, b.allowedBtn)) &&
      sameSet(parseTokens(c.POPUP_PERM), keepAllowed(b.popup, b.allowedPopup)) &&
      sameSet(aiOfChange(c), baseAiOf(b))
    ) {
      own().delete(k);
      continue;
    }
    const op = b.has ? "UPD" : "ADD";
    if (op !== c.OP) own().set(k, { ...c, OP: op });
  }
  return next ?? d;
}

/** 역할 하나의 퍼미션 줄에 초안을 얹는다. 그 역할 변경이 없으면 같은 객체. */
export function overlayRolePerm(map: RolePermMap, roleId: string, d: DraftMap | readonly PermChangeRow[]): RolePermMap {
  const rows = (Array.isArray(d) ? d : draftRows(d as DraftMap)).filter((c) => c.TP === "ROLE_OBJ" && c.KEY1 === roleId);
  if (!rows.length) return map;
  const next = new Map(map);
  for (const c of rows) {
    const row: RolePermRow = next.get(c.KEY2) ?? {
      ROLE_ID: roleId, OBJECT_ID: c.KEY2, OBJECT_NM: c.KEY2, MENU_PATH: "", OBJ_BTN_PERM: null, OBJ_POPUP_PERM: null, OBJ_READ_PERM: null,
      BTN_PERM: null, POPUP_PERM: null, AI_PERM: null, DATA_PERM: null,
    };
    next.set(
      c.KEY2,
      c.OP === "DEL"
        ? { ...row, BTN_PERM: null, POPUP_PERM: null, AI_PERM: null }
        : { ...row, BTN_PERM: c.BTN_PERM ?? "", POPUP_PERM: c.POPUP_PERM ?? "", AI_PERM: aiOfChange(c).join(",") },
    );
  }
  return next;
}

/** 읽어 둔 역할 퍼미션 전부에 초안을 얹는다. 변경이 없는 역할은 같은 객체. */
export function overlayRolePerms(maps: ReadonlyMap<string, RolePermMap>, d: DraftMap | readonly PermChangeRow[]): ReadonlyMap<string, RolePermMap> {
  const rows = (Array.isArray(d) ? d : draftRows(d as DraftMap)).filter((c) => c.TP === "ROLE_OBJ");
  if (!rows.length) return maps;
  const next = new Map(maps);
  for (const rid of new Set(rows.map((c) => c.KEY1))) {
    const m = maps.get(rid);
    if (m) next.set(rid, overlayRolePerm(m, rid, rows));
  }
  return next;
}

/** 현재 → 초안 퍼미션 줄 차이. add = 새로 등록 · del = 등록 해제 · mod = 값 바뀜. */
export type ChangeKind = "add" | "del" | "mod";

export function permDiffKind(base: RolePermRow | undefined, view: RolePermRow | undefined): ChangeKind | null {
  const a = hasPerm(base);
  const b = hasPerm(view);
  if (!a && !b) return null;
  if (!a) return "add";
  if (!b) return "del";
  return sameSet(parseTokens(base.BTN_PERM), parseTokens(view.BTN_PERM)) &&
    sameSet(parseTokens(base.POPUP_PERM), parseTokens(view.POPUP_PERM)) &&
    sameSet(parseTokens(base.AI_PERM), parseTokens(view.AI_PERM))
    ? null
    : "mod";
}

/** 소속 체크 차이. */
export const linkDiffKind = (cur: boolean, view: boolean): ChangeKind | null => (cur === view ? null : view ? "add" : "del");

// ── 바꾼 것 글(시안 changeText) ─────────────────────────────

export interface ChangeNames {
  user: (id: string) => string;
  group: (id: string) => string;
  role: (id: string) => string;
  object: (id: string) => string;
  /** 팀 이름(DEPT_CD). */
  dept?: (id: string) => string;
  /** 팀 소속 행(USER_TEAM_ID) → 「이름」의 이전 팀 글. */
  userTeam?: (id: string) => { user: string; dept: string } | undefined;
}

/** 바꾼 것 한 줄의 글. base = 그 퍼미션의 현재 값(모르면 undefined — 값만 보인다). */
export function changeText(c: PermChangeRow, n: ChangeNames, base?: PermBase): string {
  if (c.TP === "DEPT_GRP") {
    const dept = n.dept?.(c.KEY1) ?? c.KEY1;
    return `${dept} 팀 표준${c.OP === "DEL" ? "에서" : "에"} 「${n.group(c.KEY2)}」 ${c.OP === "DEL" ? "뺌" : "넣음"}`;
  }
  if (c.TP === "USER_TEAM") {
    const t = n.userTeam?.(c.KEY1);
    const head = t ? `「${t.user}」의 이전 팀 ${t.dept}` : `이전 팀 소속 ${c.KEY1}`;
    return `${head} 바로 끝냄${c.PERIOD_RSN ? ` · 사유 ${c.PERIOD_RSN}` : ""}`;
  }
  if (c.TP === "ROLE") {
    const nm = c.ROLE_NM?.trim() || n.role(c.KEY1);
    if (c.OP === "ADD") return `새 역할 「${nm}」(${c.KEY1}) 만듦`;
    return `역할 「${n.role(c.KEY1)}」 정보 고침`;
  }
  if (c.TP === "ROLEGROUP") {
    if (c.OP === "UPD") return `역할 그룹 「${n.group(c.KEY1)}」 정보 고침${c.USE_TP === "N" ? "(사용 안 함)" : ""}`;
    return `새 역할 그룹 「${c.ROLE_GROUP_NM?.trim() || n.group(c.KEY1)}」(${c.KEY1}) 만듦`;
  }
  if (c.TP === "USER_GRP" && c.OP === "UPD") {
    const end = c.END_DATE ?? "";
    return `「${n.user(c.KEY1)}」의 「${n.group(c.KEY2)}」 소속 ${end ? `${end} 까지` : "상시로 되돌림"}`;
  }
  if (c.TP === "USER_GRP" && c.OP === "ADD" && (c.END_DATE || c.START_DATE)) {
    const span = [c.START_DATE ? `${c.START_DATE} 부터` : "", c.END_DATE ? `${c.END_DATE} 까지` : ""].filter(Boolean).join(" ");
    return `「${n.user(c.KEY1)}」을(를) 「${n.group(c.KEY2)}」에 ${span} 넣음`;
  }
  if (c.TP === "USER_GRP") return `「${n.user(c.KEY1)}」을(를) 「${n.group(c.KEY2)}」${c.OP === "DEL" ? "에서 뺌" : "에 넣음"}`;
  if (c.TP === "GRP_ROLE") return `「${n.group(c.KEY1)}」${c.OP === "DEL" ? "에서" : "에"} 「${n.role(c.KEY2)}」 ${c.OP === "DEL" ? "뺌" : "넣음"}`;
  const head = `「${n.role(c.KEY1)}」 × 「${n.object(c.KEY2)}」 ${c.KEY2}`;
  if (c.OP === "DEL") return `${head} 등록 해제`;
  const after = [...parseTokens(c.BTN_PERM), ...parseTokens(c.POPUP_PERM)];
  const before = base ? [...base.btn, ...base.popup] : [];
  const diffOf = (a: readonly string[], b: readonly string[]) =>
    [...a.filter((x) => !b.includes(x)).map((x) => `+${x}`), ...b.filter((x) => !a.includes(x)).map((x) => `−${x}`)].join(" ");
  const diff = diffOf(after, before);
  // AI 권한(D48): 값을 실은 줄만 말한다. 등록은 켠 값과 다를 때만 AI 값을, 바꿈은 현재 AI 와의 차이를
  let ai = "";
  if (typeof c.AI_PERM === "string") {
    const aiAfter = parseTokens(c.AI_PERM);
    if (c.OP === "ADD") ai = sameSet(aiAfter, after) ? "" : `AI ${aiAfter.join(",") || "없음"}`;
    else if (base) {
      const d = diffOf(aiAfter, base.ai);
      ai = d ? `AI ${d}` : "";
    }
  }
  if (c.OP === "ADD") return `${head} 등록${diff ? ` ${diff}` : ""}${ai ? ` · ${ai}` : ""}`;
  if (ai && !diff) return `${head} ${ai}`;
  return `${head} 버튼${diff ? ` ${diff}` : ""}${ai ? ` · ${ai}` : ""}`;
}

// ── 영향(impact) ─────────────────────────────────────────────

export interface ImpactPerson extends Record<string, unknown> {
  USER_ID: string;
  USER_NM: string;
  /** 얻는 화면 글(앞 2개 + 외 n개). */
  GAIN_TXT: string;
  LOSE_TXT: string;
  GAIN_CNT: number;
  LOSE_CNT: number;
}

const screensText = (list: Array<{ name: string; codes: string; sign: string }>): string => {
  const head = list.slice(0, 2).map((x) => `${x.name} ${x.sign}${x.codes}`);
  return list.length > 2 ? `${head.join(" · ")} 외 ${list.length - 2}개 화면` : head.join(" · ");
};

/** 영향 줄(사람 × 화면)을 사람마다 묶는다. 바뀐 화면이 많은 사람부터(시안 impactOf). */
export function impactPeople(rows: readonly ImpactRow[]): ImpactPerson[] {
  const by = new Map<string, { nm: string; gain: Array<{ name: string; codes: string; sign: string }>; lose: Array<{ name: string; codes: string; sign: string }> }>();
  for (const r of rows) {
    let p = by.get(r.USER_ID);
    if (!p) by.set(r.USER_ID, (p = { nm: r.USER_NM, gain: [], lose: [] }));
    if (r.GAINED) p.gain.push({ name: r.OBJECT_NM, codes: r.GAINED, sign: "+" });
    if (r.LOST) p.lose.push({ name: r.OBJECT_NM, codes: r.LOST, sign: "−" });
  }
  return [...by]
    .map(([id, p]) => ({ USER_ID: id, USER_NM: p.nm, GAIN_TXT: screensText(p.gain), LOSE_TXT: screensText(p.lose), GAIN_CNT: p.gain.length, LOSE_CNT: p.lose.length }))
    .sort((a, b) => b.GAIN_CNT + b.LOSE_CNT - (a.GAIN_CNT + a.LOSE_CNT));
}

// ── 적용 창 ──────────────────────────────────────────────────

/**
 * 적용 결과: done = 끝 · confirm = 잃는 사람 확인이 필요 · error = 실패(화면이 이미 메시지를 보였다, 초안은 남는다).
 */
export type ApplyOutcome = { kind: "done" } | { kind: "confirm"; message: string } | { kind: "error" };

/**
 * 적용 결과에 따른 적용 창의 다음 모습. confirm 만 창을 남겨 확인 글을 보이고, done·error 는 창을 닫는다.
 * 실패(PERM_SELF_LOCKOUT 등)는 창 밖 알림으로 보이므로 창을 남기면 「잃는 사람이 있어도 적용」 확인이 그대로 떠 있게 된다.
 */
export function applyModalNext(r: ApplyOutcome): { close: true } | { close: false; confirm: string } {
  return r.kind === "confirm" ? { close: false, confirm: r.message } : { close: true };
}

// ── 실패 안내 ────────────────────────────────────────────────

/** PERM_NEED_CONFIRM 상세 → 사람이 읽는 글. 서버 상세 = 잃는 사람 수(숫자)뿐이면 「잃는 사람 N명」. */
export function needConfirmText(detail: string): string {
  const t = detail.trim();
  return /^\d+$/.test(t) ? `잃는 사람 ${fmtNum(+t)}명` : t;
}

/** 실패를 사람이 읽는 글로. reload = 「현재 값 다시 읽기」를 권할지. */
/** 비교·찾기 action — 이 action 의 PERM_BAD_VALUE 는 기간 문구가 아니라 비교 불가 문구로 보인다. */
const COMPARE_ACTIONS: ReadonlySet<string> = new Set(["compareRoles", "searchRoleCompare", "searchRoleSimilar", "searchObjRoles"]);

/** action = 오류가 난 요청 이름(있으면 문구를 맥락에 맞춘다). 없으면 기존 문구. */
export function benchErrorText(e: unknown, action?: string): { message: string; reload: boolean } {
  if (!(e instanceof PermApplyError)) return { message: e instanceof Error ? e.message : "요청을 처리하지 못했습니다.", reload: false };
  const d = e.message;
  switch (e.code) {
    case "PERM_CONFLICT":
      // 범위를 읽었으면(scopes) 상세 「group:G,…」 원문은 붙이지 않는다 — 범위 이름은 충돌 막대가 보인다
      return { message: `다른 관리자가 먼저 바꾼 범위가 있습니다. 현재 값을 다시 읽고 초안을 확인한 뒤 다시 적용합니다.${e.scopes.length || !d ? "" : ` (${d})`}`, reload: true };
    case "PERM_NEED_CONFIRM":
      return { message: `버튼을 잃는 사람이 있어 한 번 더 확인합니다. (${needConfirmText(d)})`, reload: false };
    case "PERM_NOT_IN_OBJ":
      return { message: `오브젝트에 없는 값이 있어 저장하지 못했습니다. 그 퍼미션의 칩을 다시 고릅니다. (${d})`, reload: false };
    case "PERM_EMPTY_BTN":
      return { message: `버튼이 하나도 없는 퍼미션은 둘 수 없습니다. 버튼을 하나 이상 켜거나 「없음」으로 등록을 해제합니다. (${d})`, reload: false };
    case "PERM_FORBIDDEN":
      // 역할 만들기·고치기(role:ID) — SYSADMIN ID 나 민감 역할
      if (/^role:/.test(d.trim())) return { message: `시스템 관리자(SYSADMIN) ID 로 역할을 만들 수 없고, 시스템 관리자·민감 역할은 고칠 수 없습니다. 그 변경을 되돌립니다. (${d})`, reload: false };
      return { message: `시스템 관리자(SYSADMIN) 역할이 걸린 변경은 할 수 없습니다. 그 변경을 되돌립니다. (${d})`, reload: false };
    case "PERM_TEAM_STD_SENSITIVE":
      return { message: `시스템 관리자·데이터 권한 그룹은 팀 표준에 넣을 수 없습니다. 그 변경을 되돌립니다. (${d})`, reload: false };
    case "PERM_LAST_SYSADMIN":
      // perm-crudfix c5 c — 적용 결과 활성 시스템관리자 0명 = 서버가 적용 전체를 거절(초안 남음)
      return { message: `적용하면 사용 중인 시스템관리자가 한 명도 남지 않아 적용하지 않았습니다. 초안은 그대로 있습니다. 시스템관리자를 빼는 변경을 되돌립니다. (${d})`, reload: false };
    case "PERM_SELF_LOCKOUT":
      return { message: "본인 계정의 시스템관리자 권한은 뺄 수 없어 적용하지 않았습니다. 초안은 그대로 있습니다. 본인 시스템관리자 그룹을 빼는 변경을 되돌립니다.", reload: false };
    case "PERM_DRAFT_BUSY":
      return { message: "다른 창에서 같은 초안을 저장하는 중입니다. 잠시 뒤 「다시 저장」을 누릅니다.", reload: false };
    case "PERM_NO_USER":
      return { message: "로그인 정보가 없습니다. 다시 로그인한 뒤 시도합니다.", reload: false };
    case "PERM_DRAFT_CORRUPT":
      return { message: "저장된 초안이 깨졌거나 지금 현재 값과 맞지 않습니다. 초안 막대의 「초안 버리기」로 초안을 버리고 다시 만들어 주세요.", reload: false };
    case "PERM_SIM_SAME":
      // 서버 상세 = 「ROLE=SIM_ROLE」(방금 만든 역할 = 이미 있는 같은 역할)
      return { message: `같은 역할이 이미 있습니다: ${d}`, reload: false };
    case "PERM_SIM_REASON":
      return { message: "비슷한 역할·폴더 여러 곳·같은 권한 그룹 중 하나라도 있으면 사유를 5자 이상 적어 주세요", reload: false };
    case "PERM_PERIOD":
      return { message: `소속 기간이 맞지 않습니다. 종료일은 오늘부터 ${PERIOD_MAX_MONTHS}개월 안이고 시작일은 종료일보다 앞이며 사유가 필요합니다. 기간을 고친 뒤 다시 시도합니다. (${d})`, reload: false };
    case "PERM_SPLIT_LOSS":
      return { message: `나누면 받는 사람이 잃는 권한이 있어 적용하지 않았습니다. 초안은 그대로 있습니다. 나누는 법을 바꾸거나 나누기를 되돌립니다. (${d})`, reload: false };
    case "PERM_DUP_ID":
      return { message: `이미 있는 ID 입니다. 다른 ID 로 바꿉니다. (${d})`, reload: false };
    case "PERM_BAD_VALUE":
      if (action && COMPARE_ACTIONS.has(action)) return { message: `이 역할은 비교할 수 없습니다(시스템관리자 등). (${d})`, reload: false };
      if (/^role:/.test(d.trim())) return { message: `역할 입력 값이 맞지 않습니다(목적 10자 이상·이름 100자·설명과 사유 300자·ID 30자 이하). 고친 뒤 다시 시도합니다. (${d})`, reload: false };
      return { message: `입력 값의 형식이 맞지 않습니다(기간 등). 값을 고친 뒤 다시 시도합니다. (${d})`, reload: false };
    case "PERM_BUSY":
      // 서버 문구가 두 가지다(잠금 대기·교착 「다른 적용이 진행 중입니다」 · APPLY_ID 충돌 「다른 적용과 겹쳤습니다. 다시 시도해 주세요」) — 코드로 가르고 문구는 그대로 보인다
      // 서버 문구에 「다시 시도」가 없으면(잠금 대기 문구) 뒤에 붙인다. 빈 문구면 기본 글
      if (!d.trim() || /^PERM_BUSY\s*:?\s*$/.test(d.trim())) return { message: "잠시 뒤 다시 시도해 주세요.", reload: false };
      return { message: d.includes("다시 시도") ? d : `${d.trim().replace(/[.。]?$/, ".")} 잠시 뒤 다시 시도해 주세요.`, reload: false };
    case "NOT_FOUND":
      return { message: `변경 대상이 없습니다. 다른 화면에서 지웠을 수 있습니다. 현재 값을 다시 읽거나 그 변경을 되돌립니다. (${d})`, reload: true };
    case "VALIDATION_ERROR":
      // 적용할 초안 없음·메모 1,000자 넘음 등 — 서버 설명이 사람이 읽는 글이다
      return { message: `값을 확인한 뒤 다시 시도합니다. (${d})`, reload: false };
    case "PERM_REQUIRED":
      return { message: `필요한 값이 빠졌습니다. (${d})`, reload: false };
    case "PERM_BAD_SOURCE":
      return { message: `보기 기준(현재·초안) 값이 맞지 않습니다. (${d})`, reload: false };
    case "PERM_NOT_READY":
    case "PERM_DRAFT_NOT_READY":
      return { message: `서버에 작업대 기능이 아직 준비되지 않았습니다. 시스템 담당자에게 알립니다. (${d})`, reload: false };
    default:
      return { message: d, reload: false };
  }
}

/**
 * 적용 충돌(PERM_CONFLICT) 막대 글. 범위 이름이 있으면 붙이고, 없으면(범위를 읽지 못함) 일반 안내만.
 * 어느 쪽이든 초안은 두고 「현재 값 다시 읽기」를 권한다.
 */
export function conflictText(names: readonly string[]): string {
  const head = names.length ? `다른 관리자가 먼저 바꾼 범위가 있습니다: ${names.join(", ")}.` : "적용하는 사이 다른 변경과 겹쳤습니다.";
  return `${head} 초안은 그대로 둡니다. 현재 값을 다시 읽고 초안을 확인한 뒤 다시 적용합니다.`;
}

/**
 * 충돌 범위 → 「사람 홍길동」·「그룹 냉연 조업」·「역할 냉연 조업자」. 모르는 ID 는 그대로.
 * 서버 범위 = 「user:ID」·「group:ID」·「role:ID」(접두가 있으면 그 종류에서만 찾는다). 접두 없는 ID 는 사람 → 그룹 → 역할 순.
 */
export function scopeNames(scopes: readonly string[], idx: BenchIndex): string[] {
  const names = scopes.map((scope) => {
    const m = /^(user|group|role|dept):(.+)$/.exec(scope);
    if (m) {
      const id = m[2].trim();
      if (m[1] === "user") return `사람 ${idx.userById.get(id)?.USER_NM ?? id}`;
      if (m[1] === "group") return `그룹 ${idx.groupById.get(id)?.ROLE_GROUP_NM ?? id}`;
      if (m[1] === "dept") return `팀 ${idx.teams?.deptNames.get(id) ?? id}`;
      return `역할 ${idx.roleById.get(id)?.ROLE_NM ?? id}`;
    }
    const id = scope;
    const u = idx.userById.get(id);
    if (u) return `사람 ${u.USER_NM}`;
    const g = idx.groupById.get(id);
    if (g) return `그룹 ${g.ROLE_GROUP_NM}`;
    const r = idx.roleById.get(id);
    if (r) return `역할 ${r.ROLE_NM}`;
    return id;
  });
  return [...new Set(names)];
}

// ── 권한 이력 기간(bench-be b5) ──────────────────────────────

/** 이력 기본 기간(일). toDt = 오늘, fromDt = toDt − 30일(둘 다 포함). */
export const HISTORY_DEFAULT_DAYS = 30;
/** 이력 기간 최대 길이(일, fromDt·toDt 양 끝 포함). 넘으면 서버가 PERM_BAD_VALUE(BE between+1 > 366). */
export const HISTORY_MAX_DAYS = 366;
/** 이력 최대 줄 수(APPLY_AT 내림차순 앞 500줄). */
export const HISTORY_MAX_ROWS = 500;

const pad2 = (n: number) => String(n).padStart(2, "0");

/** 보는 사람 시각의 날짜(YYYY-MM-DD). toISOString 은 UTC 라 KST 09시 전에는 어제가 된다. */
export const localDate = (d: Date = new Date()): string => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** YYYY-MM-DD → UTC 자정 ms. 모양·날짜가 틀리면 null. */
export function parseYmd(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const back = new Date(t);
  return back.getUTCFullYear() === +m[1] && back.getUTCMonth() === +m[2] - 1 && back.getUTCDate() === +m[3] ? t : null;
}

const DAY_MS = 86_400_000;

/** 날짜 글에서 n 일 앞. */
export function minusDays(ymd: string, n: number): string {
  const t = parseYmd(ymd);
  if (t === null) return ymd;
  const d = new Date(t - n * DAY_MS);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** 이력 기본 기간. */
export const defaultHistoryRange = (today: string = localDate()): { fromDt: string; toDt: string } => ({ fromDt: minusDays(today, HISTORY_DEFAULT_DAYS), toDt: today });

/** 이력 기간 검사(서버 PERM_BAD_VALUE 와 같은 규칙). 맞으면 null, 틀리면 사람이 읽는 글. */
export function historyRangeError(fromDt: string, toDt: string): string | null {
  const a = parseYmd(fromDt);
  const b = parseYmd(toDt);
  if (a === null || b === null) return "기간은 YYYY-MM-DD 모양의 날짜로 넣습니다.";
  if (a > b) return "시작일이 종료일보다 늦습니다.";
  if ((b - a) / DAY_MS + 1 > HISTORY_MAX_DAYS) return `기간은 ${HISTORY_MAX_DAYS}일까지 볼 수 있습니다. 기간을 좁혀 주세요.`;
  return null;
}

// ── 권한 이력 이름표(2단계) ───────────────────────────────────

/** 이력 줄 「종류」 이름표. DraftModals 가 이 함수를 쓴다(F2c 연결). 모르는 종류는 그대로. */
export const HISTORY_TP_LABEL: Readonly<Record<string, string>> = {
  USER_GRP: "사람 ↔ 그룹", GRP_ROLE: "그룹 ↔ 역할", ROLE_OBJ: "퍼미션", ROLE: "역할", ROLEGROUP: "역할 그룹",
  DEPT_GRP: "팀 표준", USER_TEAM: "팀 소속",
};
/** 팀 소속 값의 TP — team.ts 의 TEAM_TP_LABEL 에 「팀」을 붙인 글. */
const TEAM_TP_TEXT: Readonly<Record<string, string>> = { MAIN: "주 팀", SUB: "보조 팀", PREV: "이전 팀" };
export const historyTpLabel = (tp: string): string => HISTORY_TP_LABEL[tp] ?? tp;

/** 이력 「얻는 사람」·「잃는 사람」. 서버 -1 = 세지 않은 저장(작업대·팀 기본 권한 밖의 저장 — 역할 · 역할 그룹 · 퍼미션 · 사용자 관리 등) → 「-」(0명과 구분). */
export const historyUserCnt = (v: unknown): string => {
  const n = Number(v ?? 0);
  return n < 0 ? "-" : fmtNum(n);
};

/**
 * 이력 값(전·후) 글. USER_GRP UPD 의 `START=2026-12-01|END=2027-02-28|RSN=…` → 「시작일 2026-12-01 · 종료일 2027-02-28 · 사유 …」
 * (`END=` = 상시, 빈 시작일은 안 보임). USER_TEAM 도 같고, 사용자 관리·인사 연동 줄은 `TP=MAIN` 이 앞에 붙는다 → 「주 팀 · 시작일 … · 상시」. ROLE·ROLEGROUP 의 `NM=…|DESC=…|KIND=B|USE=Y|EXC=…` → 칸 이름을 붙여 「이름 … · 목적 … · 사용」(USE 는 값 이름만)
 * (KIND = 역할 종류는 2026-12-01 없앤 칸이라 보이지 않는다). 역할 관리·역할 그룹 관리 저장은 `START=…|END=…` 도 싣는다 → 「시작일 … · 종료일 …」,
 * `RETIRE=MERGE>A` → 「합침 → A」, `RETIRE=SPLIT>R_1,R_2` → 「나눔 → R_1, R_2」. 그 밖·null 은 그대로(null → "").
 */
export function historyValText(tp: string, op: string, val: string | null | undefined): string {
  if (val == null) return "";
  const pairs = (): Array<[string, string]> => val.split("|").map((p) => { const i = p.indexOf("="); return i < 0 ? [p, ""] : [p.slice(0, i), p.slice(i + 1)]; });
  if (tp === "USER_TEAM" && val.includes("END=")) {
    const m = new Map(pairs());
    const tpNm = TEAM_TP_TEXT[m.get("TP") ?? ""];
    const start = m.get("START") ?? "";
    const end = m.get("END") ?? "";
    const rsn = m.get("RSN") ?? "";
    return `${tpNm ? `${tpNm} · ` : ""}${start ? `시작일 ${start} · ` : ""}${end ? `종료일 ${end}` : "상시"}${rsn ? ` · 사유 ${rsn}` : ""}`;
  }
  if (tp === "USER_GRP" && op === "UPD") {
    const m = new Map(pairs());
    const start = m.get("START") ?? "";
    const end = m.get("END") ?? "";
    const rsn = m.get("RSN") ?? "";
    return `${start ? `시작일 ${start} · ` : ""}${end ? `종료일 ${end}` : "상시"}${rsn ? ` · 사유 ${rsn}` : ""}`;
  }
  if (tp === "ROLE" || tp === "ROLEGROUP") {
    const KEY: Record<string, string> = { NM: "이름", DESC: tp === "ROLEGROUP" ? "설명" : "목적", USE: USE_YN_HEADER, EXC: "예외 사유", START: "시작일", END: "종료일" };
    const retire = (v: string) => {
      const [how, ids = ""] = v.split(">");
      return `${how === "MERGE" ? "합침" : "나눔"} → ${ids.split(",").join(", ")}`;
    };
    return pairs()
      .filter(([k, v]) => v !== "" && k !== "KIND")
      // 사용 여부는 칸 이름 없이 값 이름만(사용 · 미사용 — 마스터 코드 USE_YN 기본 이름).
      .map(([k, v]) => (k === "RETIRE" ? retire(v) : k === "USE" && USE_YN_FALLBACK[v] ? USE_YN_FALLBACK[v] : `${KEY[k] ?? k} ${v}`))
      .join(" · ");
  }
  return val;
}
