/**
 * 비슷한 역할 점검(role-dedup 1단계 ②④) 순수 계산 — 서버 impact 의 similar 줄 해석·판정 글·권장안 변경 목록·적용 창 판정.
 * 계약 정본: docs/perm-bench/role-copy-dedup/phase1-contract.md §3. 판정(VERDICT)은 서버가 한다 — 화면은 다시 계산하지 않는다.
 */
import { reuseSplitPart } from "./clean";
import { changeKey, keyOf, overlayBench, permBaseOf, putChange, revertChange, setLink, setPerm, type DraftMap } from "./draft";
import { rolesOfGroup, type BenchIndex } from "./model";
import { PERM_SYSADMIN_ROLE_ID, type ImpactResult, type NewAddonRow, type PermChangeRow, type RetireRow, type RolePermRow, type RoleWarnRow, type SimCheckRow } from "./types";

/** 서버 impact 의 similar. 옛 서버(칸 없음)·영향 없음 = 빈 목록. */
export const similarRows = (impact: ImpactResult | null): readonly SimCheckRow[] => impact?.similar ?? [];

export const splitIds = (csv: string | null | undefined): string[] => (csv ?? "").split(",").map((x) => x.trim()).filter(Boolean);

export const pctText = (v: number | null): string => (v == null ? "-" : `${Number(v).toFixed(1)}%`);

/** 사유 최소 글자 수(서버와 같다). */
export const SIM_REASON_MIN = 5;
/** 메모 + 사유 합계 최대 글자 수(서버 VALIDATION). */
export const SIM_MEMO_MAX = 1000;

/**
 * 서버가 APPLY_MEMO 에 사유·메모 말고 더 붙이는 글자 수(합계 1000자에 들어간다). PermApplyService.simMemo 형식:
 * 「[유사] R≈S 92.0%, R2≈S2 96.0% · [예외] R3, G=H · 사유: …( · 메모: …)」. PLUS 줄의 S 는 기존 역할이다.
 * [유사]·[예외] 는 있는 것만 붙는다. exceptions = {@link exceptionTexts}.
 */
export function simPrefixRoom(warned: readonly SimCheckRow[], exceptions: readonly string[] = []): number {
  const heads: number[] = [];
  if (warned.length) {
    heads.push(
      warned.reduce(
        (n, r) => n + r.ROLE_ID.length + ((r.REASON_CD === "PLUS" ? r.PLUS_BASE_ROLE_ID : r.SIM_ROLE_ID) ?? "?").length + " 100.0%≈, ".length,
        "[유사] ".length,
      ),
    );
  }
  if (exceptions.length) heads.push("[예외] ".length + exceptions.join(", ").length);
  return heads.reduce((n, h) => n + h, 0) + Math.max(heads.length - 1, 0) * " · ".length + " · 사유:  · 메모: ".length;
}

// ── 예외(2단계) — 비슷함 말고 사유가 필요한 것 ─────────────────

/** 폴더 2곳 이상인데 예외 사유가 빈 역할 경고(D24). */
export const folderWarns = (impact: ImpactResult | null): readonly RoleWarnRow[] => (impact?.roleWarn ?? []).filter((w) => w.WARN_CD === "FOLDER_MULTI");

/** 서버 PermApplyService.exceptions 의 메모 표기: 폴더 역할 「R」 다음에 같은 권한 그룹 「G=H」. 비어 있지 않으면 사유가 필요하다. */
export const exceptionTexts = (impact: ImpactResult | null): string[] => [
  ...folderWarns(impact).map((w) => w.ROLE_ID),
  ...(impact?.groupSame ?? []).map((g) => `${g.ROLE_GROUP_ID}=${g.SAME_GROUP_ID}`),
];

/** 앞 초안의 판정을 지운다(영향을 다시 읽지 못했을 때). 지울 것이 없으면 같은 객체. */
export function clearChecks(impact: ImpactResult): ImpactResult {
  const keys = (["similar", "newAddon", "groupSame", "roleWarn", "retire"] as const).filter((k) => impact[k]?.length);
  return keys.length ? { ...impact, ...Object.fromEntries(keys.map((k) => [k, []])) } : impact;
}

/** ② 에 보일 줄 — 비슷한 역할 판정(동일·유사·근소 차이). */
export const isNearRow = (r: SimCheckRow): boolean => r.VERDICT !== "OK" && r.REASON_CD !== "PLUS" && r.REASON_CD !== "NONE";
/** ④ 에 보일 줄 — 기존 역할 + 화면 추가. ② 판정이 앞서도 기존 역할이 오면 함께 보인다. */
export const isPlusRow = (r: SimCheckRow): boolean => r.VERDICT !== "OK" && !!r.PLUS_BASE_ROLE_ID;

/** ② 판정 글. other = 비슷한 역할 이름. */
export function verdictText(r: SimCheckRow, other: string): string {
  if (r.VERDICT === "BLOCK") return `「${other}」과(와) 권한이 같습니다. 새로 만들지 말고 기존 역할을 사용합니다.`;
  const same = `「${other}」과(와) 권한 일치율 ${pctText(r.SAME_PCT)} · 화면 일치율 ${pctText(r.SCREEN_PCT)}`;
  return r.REASON_CD === "DIFF_SMALL" ? `${same} · 차이 ${r.DIFF_CNT ?? "-"}개` : same;
}

export interface ApplyGate {
  /** 권한이 같은 역할이 있어 적용할 수 없는 줄. */
  blocked: readonly SimCheckRow[];
  /** 사유가 필요한 줄. */
  warned: readonly SimCheckRow[];
}

export const applyGate = (rows: readonly SimCheckRow[]): ApplyGate => ({
  blocked: rows.filter((r) => r.VERDICT === "BLOCK"),
  warned: rows.filter((r) => r.VERDICT === "WARN"),
});

// ── ④ 권장안(GRP_ROLE 변경만) ───────────────────────────────

export interface Recommend {
  /** 지금(초안 얹은 값) 그 역할을 주는 그룹. */
  groupIds: string[];
  /** 그 역할 대신 줄 역할(기존 역할 + 추가 역할). */
  addRoleIds: string[];
}

/** 권장안. 추가 역할 후보가 없으면 null(새 추가 역할 만들기 = 2단계). cur = 현재 값 색인. */
export function recommendOf(r: SimCheckRow, cur: BenchIndex, d: DraftMap): Recommend | null {
  const alt = splitIds(r.ALT_ROLE_IDS);
  if (!r.PLUS_BASE_ROLE_ID || !alt.length) return null;
  const addRoleIds = [...new Set([r.PLUS_BASE_ROLE_ID, ...alt])].filter((x) => x !== r.ROLE_ID && x !== PERM_SYSADMIN_ROLE_ID);
  return { groupIds: [...(overlayBench(cur, d).roleGroups.get(r.ROLE_ID) ?? [])], addRoleIds };
}

/** 그 역할의 이 초안 퍼미션 줄(ROLE_OBJ) 키. */
export const roleEditKeys = (d: DraftMap, roleId: string): string[] =>
  [...d.values()].filter((c) => c.TP === "ROLE_OBJ" && c.KEY1 === roleId).map(keyOf);

/**
 * 권장안을 초안에 반영한다: 그 역할을 주는 그룹마다 역할을 빼고 권장 역할을 넣고, 그 역할의 초안 퍼미션 줄은 되돌린다
 * (남기면 서버가 같은 판정을 계속 낸다). 현재 값은 바꾸지 않는다.
 */
export function applyRecommend(d: DraftMap, cur: BenchIndex, r: SimCheckRow): DraftMap {
  const retired = reuseSource(d, r);
  if (retired) {
    let out = reuseSplitPart(d, retired, r.ROLE_ID, r.SIM_ROLE_ID as string);
    // 그룹이 이미 가진 기존 역할을 다시 넣는 줄은 지운다
    for (const c of out.values()) {
      if (c.TP === "GRP_ROLE" && c.KEY2 === r.SIM_ROLE_ID && c.OP === "ADD" && rolesOfGroup(cur, c.KEY1).includes(c.KEY2)) out = revertChange(out, keyOf(c));
    }
    // 사람이 그룹에서 그 역할을 빼 둔 줄은 덮지 않는다(서버가 「대신 들어갈 역할이 없음」으로 알린다)
    for (const c of d.values()) if (c.TP === "GRP_ROLE" && c.KEY2 === r.SIM_ROLE_ID && c.OP === "DEL") out = putChange(out, c);
    return out;
  }
  const rec = recommendOf(r, cur, d);
  if (!rec || !rec.groupIds.length) return d;
  let next = roleEditKeys(d, r.ROLE_ID).reduce(revertChange, d);
  for (const g of rec.groupIds) {
    const curRoles = rolesOfGroup(cur, g);
    next = setLink(next, "GRP_ROLE", g, r.ROLE_ID, false, curRoles.includes(r.ROLE_ID));
    for (const add of rec.addRoleIds) next = setLink(next, "GRP_ROLE", g, add, true, curRoles.includes(add));
  }
  return next;
}

// ── 나눈 부분 다시 쓰기·없앤 역할(3단계) ──────────────────────

/** 「이 역할 다시 쓰기」를 줄 수 있는 SAME 차단 줄이면 나누는(없애는) 역할 ID. 대상이 초안의 새 역할이고 나눈 부분일 때만. */
export function reuseSource(d: DraftMap, r: SimCheckRow): string | null {
  if (r.VERDICT !== "BLOCK" || !r.SIM_ROLE_ID) return null;
  if (d.get(changeKey("ROLE", r.ROLE_ID, ""))?.OP !== "ADD") return null;
  for (const c of d.values()) {
    if (c.TP === "ROLE" && c.RETIRE_TP === "SPLIT" && c.KEY1 !== r.SIM_ROLE_ID && splitIds(c.INTO_ROLE_IDS).includes(r.ROLE_ID)) return c.KEY1;
  }
  return null;
}

/** 없앤 역할 검사에서 적용을 막는 줄. 종류(RETIRE_TP) 없는 「사용 안 함」의 FAIL_CD 는 경고일 뿐이다. */
export const retireBlocked = (impact: ImpactResult | null): readonly RetireRow[] => (impact?.retire ?? []).filter((r) => r.RETIRE_TP && r.FAIL_CD);

// ── ④ 새 추가 역할 만들기(2단계) ─────────────────────────────

/**
 * 「역할 추가」 창이 만든 줄(첫 줄 = ROLE ADD)에 더한 화면의 퍼미션과 그룹 연결을 얹는다(계약 §3.6).
 * - 더한 화면: 판정 역할(addon.ROLE_ID)의 값을 새 역할에 ADD(오브젝트 밖 값은 뺀다)
 * - 대상 그룹: 새 역할과 기존 역할(BASE_ROLE_ID)을 넣는다. 판정 역할은 그대로 둔다(쓸지는 사람이 정한다)
 * 더한 화면 가운데 값이 없는 것이 있으면 null(덜 담긴 역할을 만들지 않는다).
 * perms = 판정 역할의 초안 얹은 퍼미션 줄(source=DRAFT), cur = 현재 값 색인.
 */
export function applyNewAddon(d: DraftMap, cur: BenchIndex, addon: NewAddonRow, rows: readonly PermChangeRow[], perms: readonly RolePermRow[]): DraftMap | null {
  const roleId = rows[0].KEY1;
  let next = rows.reduce(putChange, d);
  const byObject = new Map(perms.map((p) => [p.OBJECT_ID, p]));
  for (const oid of splitIds(addon.ADDED_OBJECT_IDS)) {
    const row = byObject.get(oid);
    const from = permBaseOf(row);
    const added = setPerm(next, roleId, oid, from.btn, from.popup, { ...from, has: false, btn: [], popup: [] });
    if (added === next) return null;
    next = added;
  }
  for (const g of splitIds(addon.GROUP_IDS)) {
    const curRoles = rolesOfGroup(cur, g);
    for (const r of [roleId, addon.BASE_ROLE_ID]) next = setLink(next, "GRP_ROLE", g, r, true, curRoles.includes(r));
  }
  return next;
}

// ── apply 실패 글 ────────────────────────────────────────────

/** 서버의 PERM_SIM_SAME·PERM_SIM_REASON → 사람이 읽는 글. 그 밖의 실패는 null. */
export function simErrorText(e: unknown): string | null {
  if (!(e instanceof Error)) return null;
  // api.ts 가 아는 코드면 code + 상세, 모르면 message 가 「CODE: 상세」 원문이다
  const code = (e as { code?: unknown }).code;
  const full = typeof code === "string" ? `${code}: ${e.message}` : e.message;
  const m = /^(PERM_SIM_SAME|PERM_SIM_REASON)\s*(?::\s*([\s\S]*))?$/.exec(full.trim());
  if (!m) return null;
  const detail = (m[2] ?? "").replace(/^PERM_SIM_(SAME|REASON)\s*:\s*/, "").trim();
  const tail = detail ? ` (${detail})` : "";
  return m[1] === "PERM_SIM_SAME"
    ? `권한이 같은 역할이 있어 적용하지 않았습니다. 초안은 그대로 있습니다. 기존 역할을 사용하거나 권한을 고칩니다.${tail}`
    : `비슷한 역할·폴더 여러 곳·같은 권한 그룹이 있어 사유 ${SIM_REASON_MIN}자 이상이 필요합니다. 적용 창에서 사유를 넣고 다시 적용합니다.${tail}`;
}
