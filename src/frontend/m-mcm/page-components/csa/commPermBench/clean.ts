/**
 * 합치기·나누기 순수 가공(3단계 F3a, phase3-contract.md §3.6) — 화면(F3b)·초안 영향(F3c)이 쓰는 계산만 둔다.
 * 계획(MergePlanResult·SplitPlanResult)은 서버가 CUR 기준으로 만든다. 여기서는 그 계획과 사람이 고른 것으로 초안 줄을 만든다.
 * 초안 줄은 draft.ts 의 putChange·setLink·setPerm 규칙을 그대로 쓴다(되돌리기 = 줄 지우기).
 */
import { parseTokens } from "@dk-oasis/shared/token-chip-input";
import { changeKey, keyOf, permBaseOf, putChange, roleAddRow, setLink, setPerm, type DraftMap, type PermBase } from "./draft";
import type { RolePermMap } from "./model";
import { NAME_MAX, SYSADMIN_LOCK_TEXT, TEXT_MAX, descError, idError, idTaken, isSysadminId, lenError, nameWarn } from "./roleRules";
import type {
  MergeOnlyRow,
  MergePlanResult,
  PermChangeRow,
  RetireRow,
  RolePermRow,
  SplitBlockCd,
  SplitPartPermRow,
  SplitPartRow,
  SplitPlanResult,
} from "./types";

// ── 합치기 ───────────────────────────────────────────────────

/** 화면(OBJECT_ID)마다 「A 에 더함」 또는 「버림」. 기본값 없음 — 안 고른 화면은 map 에 없다. */
export type MergeChoice = "ADD" | "DROP";

/** B 에만 있는 화면을 전부 골랐나. 화면이 없으면(합칠 것이 없음) 참. */
export function mergeReady(plan: MergePlanResult, choice: ReadonlyMap<string, MergeChoice>): boolean {
  return plan.onlyRetire.every((r) => choice.has(r.OBJECT_ID));
}

/** 고른 만큼 늘어나는·줄어드는 사람 수(화면별 수의 합 — 사람이 겹쳐 근사. 정확한 수 = 초안 영향). */
export function mergeCounts(plan: MergePlanResult, choice: ReadonlyMap<string, MergeChoice>): { gain: number; lose: number } {
  let gain = 0;
  let lose = 0;
  for (const r of plan.onlyRetire) {
    const c = choice.get(r.OBJECT_ID);
    if (c === "ADD") gain += r.ADD_GAIN_USER_CNT;
    else if (c === "DROP") lose += r.DROP_LOSE_USER_CNT;
  }
  return { gain, lose };
}

/** 화면 한 줄의 값 글 — 「search,save · itemPop」. */
export const valueText = (r: { BTN_PERM: string | null; POPUP_PERM: string | null }): string =>
  [parseTokens(r.BTN_PERM).join(","), parseTokens(r.POPUP_PERM).join(",")].filter(Boolean).join(" · ");

/** 합치기 창이 그리는 모양. 안 고른 화면은 choice 가 null. */
export interface MergeView {
  keepId: string;
  retireId: string;
  groupCnt: number;
  haveKeepCnt: number;
  /** A 에만 있는 것 때문에 B 받던 사람 중 새로 얻는 수. */
  keepOnlyGain: number;
  dataPerm: boolean;
  items: Array<{ objectId: string; name: string; path: string | null; value: string; register: boolean; addGain: number; dropLose: number; choice: MergeChoice | null }>;
}

export function mergeView(plan: MergePlanResult, choice: ReadonlyMap<string, MergeChoice> = new Map()): MergeView | null {
  const s = plan.summary[0];
  if (!s) return null;
  return {
    keepId: s.KEEP_ROLE_ID,
    retireId: s.RETIRE_ROLE_ID,
    groupCnt: s.GROUP_CNT,
    haveKeepCnt: s.GROUP_HAVE_KEEP_CNT,
    keepOnlyGain: s.KEEP_ONLY_GAIN_USER_CNT,
    dataPerm: s.DATA_PERM_YN === "Y",
    items: plan.onlyRetire.map((r) => ({
      objectId: r.OBJECT_ID,
      name: r.OBJECT_NM ?? r.OBJECT_ID,
      path: r.FOLDER_PATH,
      value: valueText(r),
      register: r.REGISTER_YN === "Y",
      addGain: r.ADD_GAIN_USER_CNT,
      dropLose: r.DROP_LOSE_USER_CNT,
      choice: choice.get(r.OBJECT_ID) ?? null,
    })),
  };
}

const union = (a: readonly string[], b: readonly string[]) => [...new Set([...a, ...b])];

/** A 쪽 그 화면의 기준값. A 에 줄이 있으면 그 줄 기준, 없으면 B 값 안에서만 새로 등록한다. */
function keepBaseOf(row: MergeOnlyRow, keepRow: RolePermRow | undefined): PermBase {
  if (keepRow) {
    const b = permBaseOf(keepRow);
    return { ...b, allowedBtn: union(b.allowedBtn, parseTokens(row.BTN_PERM)), allowedPopup: union(b.allowedPopup, parseTokens(row.POPUP_PERM)) };
  }
  return { has: false, btn: [], popup: [], allowedBtn: parseTokens(row.BTN_PERM), allowedPopup: parseTokens(row.POPUP_PERM), readBtn: [], ai: [] };
}

/** B 쪽 그 화면의 AI 값(D48). 옛 서버(칸 없음)는 B 의 BTN ∪ POPUP 으로 본다(서버 처음 값과 같음). */
const retireAiOf = (row: MergeOnlyRow): string[] =>
  row.AI_PERM != null ? parseTokens(row.AI_PERM) : union(parseTokens(row.BTN_PERM), parseTokens(row.POPUP_PERM));

/**
 * 합치기 초안 — 그룹마다 GRP_ROLE DEL B(+ A 없으면 ADD A), 「A 에 더함」 화면은 A 에 ROLE_OBJ ADD(A 에 없음)·UPD(A 값 ∪ B 값),
 * B = ROLE UPD {useTp:N, retireTp:MERGE, intoRoleIds:A}. 「버림」 화면은 줄 없음. 안 고른 화면이 있으면 초안을 만들지 않고 d 를 그대로 돌려준다.
 */
export function mergeDraft(d: DraftMap, plan: MergePlanResult, choice: ReadonlyMap<string, MergeChoice>, keepPerms: RolePermMap): DraftMap {
  const s = plan.summary[0];
  if (!s || !mergeReady(plan, choice)) return d;
  const a = s.KEEP_ROLE_ID;
  const b = s.RETIRE_ROLE_ID;
  let out = d;
  for (const g of plan.groups) {
    out = setLink(out, "GRP_ROLE", g.ROLE_GROUP_ID, b, false, true);
    if (g.HAS_KEEP_YN !== "Y") out = setLink(out, "GRP_ROLE", g.ROLE_GROUP_ID, a, true, false);
  }
  for (const r of plan.onlyRetire) {
    if (choice.get(r.OBJECT_ID) !== "ADD") continue;
    const cur = keepPerms.get(r.OBJECT_ID);
    const base = keepBaseOf(r, cur);
    // AI 권한 = A 의 AI ∪ B 의 AI(서버 합치기와 같다) — 켬 연동(link) 없이 그대로 싣는다
    out = setPerm(out, a, r.OBJECT_ID, union(base.btn, parseTokens(r.BTN_PERM)), union(base.popup, parseTokens(r.POPUP_PERM)), union(base.ai, retireAiOf(r)), base, { link: false });
  }
  return putChange(out, retireRow(b, "MERGE", [a]));
}

const retireRow = (roleId: string, tp: "MERGE" | "SPLIT", into: readonly string[]): PermChangeRow => ({
  TP: "ROLE", KEY1: roleId, KEY2: "", OP: "UPD", BTN_PERM: null, POPUP_PERM: null, USE_TP: "N", RETIRE_TP: tp, INTO_ROLE_IDS: into.join(","),
});

// ── 나누기 ───────────────────────────────────────────────────

/** 나누기 창이 부분마다 받는 값. reuse = 기존 역할을 다시 씀(새로 만들지 않음, roleId = 그 역할). */
export interface SplitPartInput {
  roleId: string;
  reuse: boolean;
  roleNm: string;
  roleDesc: string;
  perms: SplitPartPermRow[];
}

/** 계획 → 창의 처음 값. 다시 쓰는 부분(REUSE_ROLE_ID)은 reuse 로, 그 밖은 제안 ID·이름·목적(10자 이상, 고칠 수 있음). */
export function splitPartInputs(plan: SplitPlanResult, roleNm: string): SplitPartInput[] {
  const tp = plan.summary[0]?.SPLIT_TP;
  return plan.parts.map((p) => {
    const label = tp === "READEDIT" ? (p.SUGGEST_NM.endsWith("조회") ? "조회" : "편집") : lastSegment(p.FOLDER_PATH) ?? p.SUGGEST_NM;
    return {
      roleId: p.REUSE_ROLE_ID ?? p.SUGGEST_ID ?? "",
      reuse: !!p.REUSE_ROLE_ID,
      roleNm: p.SUGGEST_NM,
      roleDesc: `${roleNm} 에서 나눔 — ${label}`,
      perms: plan.partPerms.filter((x) => x.PART_NO === p.PART_NO),
    };
  });
}

const lastSegment = (path: string | null): string | null => {
  const s = (path ?? "").split("›").pop()?.trim();
  return s || null;
};

/** 나누기를 막는 이유 글(BLOCK_CD). 막힘이 없으면 null. */
export function splitBlockText(cd: SplitBlockCd | null, lostTokens: string | null): string | null {
  switch (cd) {
    case "LOSS":
      return `나누면 받는 사람이 잃는 권한이 있어 초안을 만들 수 없습니다.${lostTokens ? ` (${lostTokens})` : ""}`;
    case "DATA_PERM":
      return "데이터 권한(DATA_PERM)이 있는 역할은 나눌 수 없습니다.";
    case "SPLIT_TOO_MANY":
      return "나눌 부분이 너무 많습니다. 화면별·조회/편집별로 나눕니다.";
    case "ONE_PART":
      return "나눌 것이 없습니다(한 부분뿐입니다).";
    default:
      return null;
  }
}

/** 나누기 창이 그리는 모양. */
export interface SplitView {
  roleId: string;
  tp: SplitPlanResult["summary"][number]["SPLIT_TP"];
  groupCnt: number;
  userCnt: number;
  /** 막는 이유(null = 만들 수 있음). */
  block: string | null;
  lost: string[];
  parts: Array<SplitPartRow & { perms: SplitPartPermRow[] }>;
}

export function splitView(plan: SplitPlanResult): SplitView | null {
  const s = plan.summary[0];
  if (!s) return null;
  return {
    roleId: s.ROLE_ID,
    tp: s.SPLIT_TP,
    groupCnt: s.GROUP_CNT,
    userCnt: s.USER_CNT,
    block: splitBlockText(s.BLOCK_CD, s.LOST_TOKENS),
    lost: (s.LOST_TOKENS ?? "").split(",").map((x) => x.trim()).filter(Boolean),
    parts: plan.parts.map((p) => ({ ...p, perms: plan.partPerms.filter((x) => x.PART_NO === p.PART_NO) })),
  };
}

/** 화면별 나누기 — 화면마다 ①(0)·②(1)·둘 다(2) 고른 것(K3 RoleCleanPlan.screenToPart 와 같은 값) → searchSplitPlan 의 screenParts 「OBJ:1,OBJ:2」. 안 고른 화면은 뺀다(서버가 LOSS 로 본다). */
export const screenPartsParam = (choice: ReadonlyMap<string, 0 | 1 | 2>): string => [...choice].map(([oid, n]) => `${oid}:${n}`).join(",");

/**
 * 나누기 초안 — 새 부분마다 ROLE ADD + ROLE_OBJ ADD, 다시 쓰는 부분은 줄 없음,
 * 그룹마다 GRP_ROLE DEL X·ADD 각 부분(이미 가진 부분은 건너뜀), X = ROLE UPD {useTp:N, retireTp:SPLIT, intoRoleIds:부분 전부}.
 * 계획이 막혀 있거나(BLOCK_CD) 부분이 없으면 d 를 그대로 돌려준다. groupRoles = 현재 값 색인(그룹 → 역할들)으로 「이미 가진 부분」을 안다.
 */
export function splitDraft(d: DraftMap, plan: SplitPlanResult, parts: readonly SplitPartInput[], groupRoles?: ReadonlyMap<string, readonly string[]>): DraftMap {
  const s = plan.summary[0];
  if (!s || s.BLOCK_CD || !parts.length) return d;
  const x = s.ROLE_ID;
  let out = d;
  for (const p of parts) {
    if (p.reuse) continue;
    out = putChange(out, roleAddRow(p.roleId, { roleNm: p.roleNm, roleDesc: p.roleDesc }));
    for (const q of p.perms) {
      if (!parseTokens(q.BTN_PERM).length) continue;
      // AI 권한: 나눌 역할의 값이 오면 그 줄 BTN ∪ POPUP 안만 싣고, 없으면(옛 서버) 싣지 않아 서버 처음 값(BTN ∪ POPUP)이 된다
      const on = union(parseTokens(q.BTN_PERM), parseTokens(q.POPUP_PERM));
      const ai = q.AI_PERM != null ? { AI_PERM: parseTokens(q.AI_PERM).filter((x) => on.includes(x)).join(",") } : {};
      out = putChange(out, { TP: "ROLE_OBJ", KEY1: p.roleId, KEY2: q.OBJECT_ID, OP: "ADD", BTN_PERM: q.BTN_PERM ?? "", POPUP_PERM: q.POPUP_PERM ?? "", ...ai });
    }
  }
  for (const g of plan.groups) {
    const has = groupRoles?.get(g.ROLE_GROUP_ID) ?? [];
    out = setLink(out, "GRP_ROLE", g.ROLE_GROUP_ID, x, false, true);
    for (const p of parts) out = setLink(out, "GRP_ROLE", g.ROLE_GROUP_ID, p.roleId, true, has.includes(p.roleId));
  }
  return putChange(out, retireRow(x, "SPLIT", parts.map((p) => p.roleId)));
}

/**
 * 나눈 새 부분이 기존 역할과 같다는 SAME 줄에서 「이 역할 다시 쓰기」 — 새 부분(ROLE ADD·그 ROLE_OBJ·그룹 GRP_ROLE ADD)을 초안에서 빼고
 * 그 자리를 기존 역할로 바꾼다(그룹 GRP_ROLE ADD 기존 역할, X 의 intoRoleIds). 새 부분이 초안에 없으면 d 를 그대로.
 */
export function reuseSplitPart(d: DraftMap, retireRoleId: string, newRoleId: string, existingRoleId: string): DraftMap {
  if (!d.has(changeKey("ROLE", newRoleId, ""))) return d;
  const out = new Map<string, PermChangeRow>();
  for (const [k, c] of d) {
    if (c.TP === "ROLE" && c.KEY1 === newRoleId) continue;
    if (c.TP === "ROLE_OBJ" && c.KEY1 === newRoleId) continue;
    if (c.TP === "GRP_ROLE" && c.KEY2 === newRoleId && c.OP === "ADD") {
      const row: PermChangeRow = { ...c, KEY2: existingRoleId };
      out.set(keyOf(row), row);
      continue;
    }
    if (c.TP === "ROLE" && c.KEY1 === retireRoleId && c.INTO_ROLE_IDS) {
      const into = [...new Set(c.INTO_ROLE_IDS.split(",").map((x) => (x === newRoleId ? existingRoleId : x)))];
      out.set(k, { ...c, INTO_ROLE_IDS: into.join(",") });
      continue;
    }
    out.set(k, c);
  }
  return out;
}

/** 초안이 이 역할들을 이미 고쳤나(ROLE·ROLE_OBJ 의 대상, GRP_ROLE 의 역할). 참이면 합치기·나누기 창을 열지 않는다(계획은 CUR 기준). */
export function touchesRoles(d: DraftMap, roleIds: readonly string[]): boolean {
  const ids = new Set(roleIds);
  for (const c of d.values()) {
    if ((c.TP === "ROLE" || c.TP === "ROLE_OBJ") && ids.has(c.KEY1)) return true;
    if (c.TP === "GRP_ROLE" && ids.has(c.KEY2)) return true;
  }
  return false;
}

// ── 없앤 역할 검사 표시(F3c 가 씀) ───────────────────────────

export const RETIRE_FAIL_TEXT: Readonly<Record<NonNullable<RetireRow["FAIL_CD"]>, string>> = {
  GROUP_LEFT: "적용 뒤에도 사용 중인 그룹이 이 역할을 가집니다",
  INTO_MISSING: "이 역할을 가진 그룹이 대신 들어갈 역할을 다 갖지 않습니다",
  LOSS: "나누면 잃는 사람이 있어 적용할 수 없습니다",
  DATA_PERM: "데이터 권한(DATA_PERM)이 있어 적용할 수 없습니다",
};

/** impact retire 줄 → 「X → R_1, R_2 로 나눔 · 그룹 n · 잃는 사람 0」 + 실패 이유. nameOf = 역할 이름 찾기. */
export function retireText(r: RetireRow, nameOf: (id: string) => string): { text: string; fail: string | null } {
  const into = (r.INTO_ROLE_IDS ?? "").split(",").map((x) => x.trim()).filter(Boolean).map(nameOf).join(", ");
  const verb = r.RETIRE_TP === "MERGE" ? `${into} 에 합침` : r.RETIRE_TP === "SPLIT" ? `${into} 로 나눔` : "사용 안 함";
  return {
    text: `${nameOf(r.ROLE_ID)} → ${verb} · 그룹 ${r.GROUP_CNT} · 얻는 사람 ${r.GAIN_USER_CNT} · 잃는 사람 ${r.LOSE_USER_CNT}`,
    fail: r.FAIL_CD ? RETIRE_FAIL_TEXT[r.FAIL_CD] : null,
  };
}

// ── 창 보조(F3b) ─────────────────────────────────────────────

/** 합치기 때 남길 역할 기본값 = 받는 사람이 많은 쪽(같으면 A). 사람이 창에서 바꿀 수 있다. */
export function pickKeep(a: string, b: string, usersA: number, usersB: number): { keep: string; retire: string } {
  return usersB > usersA ? { keep: b, retire: a } : { keep: a, retire: b };
}

/** 초안이 이 역할들을 이미 고쳤을 때 창을 열지 않는 이유 글(계획은 CUR 기준이라 섞으면 수가 틀린다). 겹치지 않으면 null. */
export const overlapText = (d: DraftMap, roleIds: readonly string[]): string | null =>
  touchesRoles(d, roleIds) ? "이 역할을 고친 초안이 있습니다. 적용하거나 버린 뒤 합치기·나누기를 합니다." : null;

export interface SplitPartCheck {
  roleId?: string;
  roleNm?: string;
  roleDesc?: string;
  /** 막지 않는 경고(D23 이름 금지어). */
  nameWarn?: string;
}

/**
 * 나누기 부분 입력 검사 — 새로 만드는 부분만(다시 쓰는 부분은 검사 없음). 같은 계획 안 ID 중복·이미 있는 ID(대소문자 무시)·이름·목적 10자·길이.
 * 반환 = 부분 순서대로 오류(없으면 빈 객체). 하나라도 오류(nameWarn 제외)면 확인을 막는다.
 */
export function checkSplitParts(parts: readonly SplitPartInput[], existingRoleIds: Iterable<string>): SplitPartCheck[] {
  const taken = [...existingRoleIds];
  const seen: string[] = [];
  return parts.map((p) => {
    if (p.reuse) {
      seen.push(p.roleId);
      return {};
    }
    const e: SplitPartCheck = {};
    const id = p.roleId.trim();
    const idErr = idError(id);
    if (idErr) e.roleId = idErr;
    else if (isSysadminId(id)) e.roleId = SYSADMIN_LOCK_TEXT;
    else if (idTaken(id, taken) || idTaken(id, seen)) e.roleId = "이미 있는 역할 ID 입니다.";
    seen.push(id);
    if (!p.roleNm.trim()) e.roleNm = "이름을 적습니다.";
    else e.roleNm = lenError("이름", p.roleNm, NAME_MAX) ?? undefined;
    e.roleDesc = descError(p.roleDesc) ?? lenError("목적", p.roleDesc, TEXT_MAX) ?? undefined;
    const w = nameWarn(p.roleNm);
    if (w) e.nameWarn = w;
    for (const k of Object.keys(e) as (keyof SplitPartCheck)[]) if (!e[k]) delete e[k];
    return e;
  });
}

export const splitPartsOk = (checks: readonly SplitPartCheck[]): boolean => checks.every((c) => !c.roleId && !c.roleNm && !c.roleDesc);
