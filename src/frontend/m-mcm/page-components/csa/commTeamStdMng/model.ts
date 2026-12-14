/**
 * commTeamStdMng 순수 함수 — 상태 칩, 저장 안 한 변경, 저장 영향 요약, 소속·인사 탭 표시.
 *
 * 규칙 정본: docs/mcm/design/commTeamStdMng/commTeamStdMng_기능설계서.md §3·§5·§6.
 * 상태 판정(ST_CD)은 서버가 내려 준다. 여기서는 표시와 화면 안 조작만 한다.
 */
import type {
  HrAlertCd,
  HrApplyRow,
  PersonalGroup,
  SaveImpactRow,
  StdGroupRow,
  TeamMemberRow,
  TeamRow,
  TeamTp,
} from "./types";
import { HR_EVT_TP_LABEL } from "@/page-components/_common/code-labels";

/** 칩 색 뜻. ok=초록, warn=주황, bad=빨강, edit=보라, line=윤곽. */
export type ChipTone = "ok" | "warn" | "bad" | "edit" | "line";
export interface Chip {
  tone: ChipTone;
  label: string;
}

// ── 팀 목록 ─────────────────────────────────────────────

export const teamMemberCount = (t: Pick<TeamRow, "MAIN_CNT" | "SUB_CNT" | "PREV_CNT">): number => t.MAIN_CNT + t.SUB_CNT + t.PREV_CNT;

export function teamChip(t: TeamRow): Chip {
  switch (t.ST_CD) {
    case "NOMASTER":
      return { tone: "bad", label: "부서 기준 정보에 없음" };
    case "NOBASE":
      return { tone: "warn", label: `팀 표준 없음 · ${teamMemberCount(t)}명` };
    case "DUP":
      return { tone: "line", label: `겹치는 개인 소속 ${t.DUP_CNT}` };
    default:
      return { tone: "ok", label: "맞음" };
  }
}

/** 「보조 · 이전」 칸. 둘 다 0 이면 "0". */
export const subPrevText = (t: Pick<TeamRow, "SUB_CNT" | "PREV_CNT">): string => (t.SUB_CNT + t.PREV_CNT ? `${t.SUB_CNT} · ${t.PREV_CNT}` : "0");

/** 팀 코드(대소문자 무시)·팀명 부분 일치(AND). 서버에는 보내지 않는다(Q-004). */
export function filterTeams<T extends Pick<TeamRow, "DEPT_CD" | "DEPT_NM">>(rows: readonly T[], code: string, name: string): T[] {
  const c = code.trim().toLowerCase();
  const n = name.trim().toLowerCase();
  return rows.filter((t) => (!c || t.DEPT_CD.toLowerCase().includes(c)) && (!n || (t.DEPT_NM ?? "").toLowerCase().includes(n)));
}

// ── 저장 안 한 변경(팀마다) ───────────────────────────────

export interface TeamChange {
  add: readonly string[];
  del: readonly string[];
}
/** DEPT_CD → 변경. 비면 그 팀은 빠진다. */
export type PendingChanges = ReadonlyMap<string, TeamChange>;

const NO_CHANGE: TeamChange = { add: [], del: [] };

export const changeOf = (p: PendingChanges, dept: string): TeamChange => p.get(dept) ?? NO_CHANGE;

function withChange(p: PendingChanges, dept: string, c: TeamChange): PendingChanges {
  const next = new Map(p);
  if (c.add.length || c.del.length) next.set(dept, c);
  else next.delete(dept);
  return next;
}

/** 넣기. 뺌 표시가 있던 저장된 그룹이면 그 표시를 지운다. */
export function addGroup(p: PendingChanges, dept: string, groupId: string, saved: readonly string[]): PendingChanges {
  const c = changeOf(p, dept);
  if (c.del.includes(groupId)) return withChange(p, dept, { add: c.add, del: c.del.filter((g) => g !== groupId) });
  if (saved.includes(groupId) || c.add.includes(groupId)) return p;
  return withChange(p, dept, { add: [...c.add, groupId], del: c.del });
}

/** 빼기. 방금 넣은 줄이면 넣음에서 지우고, 저장된 줄이면 뺌으로 담는다. */
export function removeGroup(p: PendingChanges, dept: string, groupId: string): PendingChanges {
  const c = changeOf(p, dept);
  if (c.add.includes(groupId)) return withChange(p, dept, { add: c.add.filter((g) => g !== groupId), del: c.del });
  if (c.del.includes(groupId)) return p;
  return withChange(p, dept, { add: c.add, del: [...c.del, groupId] });
}

export function dropTeam(p: PendingChanges, dept: string): PendingChanges {
  return withChange(p, dept, NO_CHANGE);
}

/** 서버에서 다시 읽은 저장 값에 맞춰 뜻 없어진 변경(이미 저장된 넣음·이미 없는 뺌)을 지운다. */
export function reconcile(p: PendingChanges, dept: string, saved: readonly string[]): PendingChanges {
  const c = p.get(dept);
  if (!c) return p;
  const add = c.add.filter((g) => !saved.includes(g));
  const del = c.del.filter((g) => saved.includes(g));
  return add.length === c.add.length && del.length === c.del.length ? p : withChange(p, dept, { add, del });
}

// ── 팀 표준 칸 ──────────────────────────────────────────

export const savedGroupIds = (rows: readonly StdGroupRow[]): string[] => rows.filter((r) => r.SELECTED_YN === "Y").map((r) => r.ROLE_GROUP_ID);

export type StdLineKind = "saved" | "add" | "del";
export interface StdLine {
  group: StdGroupRow;
  kind: StdLineKind;
}

/** 칸에 보일 줄 = 저장된 줄(뺌 포함) 뒤에 방금 넣은 줄. */
export function stdLines(rows: readonly StdGroupRow[], c: TeamChange): StdLine[] {
  const byId = new Map(rows.map((r) => [r.ROLE_GROUP_ID, r]));
  const saved = rows.filter((r) => r.SELECTED_YN === "Y").map((group): StdLine => ({ group, kind: c.del.includes(group.ROLE_GROUP_ID) ? "del" : "saved" }));
  const added = c.add.flatMap((id): StdLine[] => {
    const group = byId.get(id);
    return group && group.SELECTED_YN === "N" ? [{ group, kind: "add" }] : [];
  });
  return [...saved, ...added];
}

/** 「그룹 고르기」 후보. SYSADMIN·민감 그룹은 비활성이고 이름 뒤에 「— 팀 표준 불가」. */
export function pickOptions(rows: readonly StdGroupRow[], c: TeamChange): { value: string; label: string; disabled: boolean }[] {
  return rows
    .filter((r) => r.SELECTED_YN === "N" && !c.add.includes(r.ROLE_GROUP_ID))
    .map((r) => ({
      value: r.ROLE_GROUP_ID,
      label: `${r.ROLE_GROUP_NM} (${r.ROLE_GROUP_ID})${r.DISABLED_RSN ? " — 팀 표준 불가" : ""}`,
      disabled: !!r.DISABLED_RSN,
    }));
}

export function newScreenHint(row: StdGroupRow | undefined): Chip | null {
  if (!row) return null;
  return row.NEW_SCREEN_CNT > 0
    ? { tone: "ok", label: `화면 +${row.NEW_SCREEN_CNT}` }
    : { tone: "warn", label: "늘어나는 화면 없음 — 이미 다른 팀 표준 그룹에 들어 있음" };
}

export const splitNames = (names: string | null | undefined): string[] => (names ?? "").split(",").map((s) => s.trim()).filter(Boolean);

/** 서버는 이름 목록을 공백 없는 쉼표로 잇는다 — 화면에는 「, 」 로 보인다. */
export const namesText = (names: string | null | undefined): string => splitNames(names).join(", ");

export interface Candidate {
  groupId: string;
  groupNm: string;
  count: number;
  of: number;
}

const calcExcluded = (m: Pick<TeamMemberRow, "HR_ST">): boolean => m.HR_ST === "LEAVE" || m.HR_ST === "RETIRED";

/**
 * 「후보로 채우기」 — 계산 제외가 아닌 소속의 절반 이상이 끝 없는 개인 소속으로 가진 그룹(Q-016).
 * 팀 표준에 넣을 수 없는 그룹(DISABLED_RSN)과 후보 목록에 없는 그룹은 뺀다.
 */
export function candidateGroups(members: readonly TeamMemberRow[], rows: readonly StdGroupRow[]): Candidate[] {
  const live = members.filter((m) => !calcExcluded(m));
  if (!live.length) return [];
  const count = new Map<string, number>();
  for (const m of live) {
    const ids = new Set(personalGroups(m).filter((g) => !g.endDate).map((g) => g.groupId));
    for (const id of ids) count.set(id, (count.get(id) ?? 0) + 1);
  }
  return rows
    .filter((r) => r.SELECTED_YN === "N" && !r.DISABLED_RSN && (count.get(r.ROLE_GROUP_ID) ?? 0) * 2 >= live.length)
    .map((r) => ({ groupId: r.ROLE_GROUP_ID, groupNm: r.ROLE_GROUP_NM, count: count.get(r.ROLE_GROUP_ID)!, of: live.length }));
}

// ── 저장 창 ─────────────────────────────────────────────

export interface SaveItem {
  deptCd: string;
  deptNm: string;
  add: readonly string[];
  del: readonly string[];
  /** 「− 도금 조업, + 냉연 조업」 */
  changeText: string;
  memberCnt: number;
  impact: SaveImpactRow;
}

export function changeText(c: TeamChange, nameOf: (groupId: string) => string): string {
  return [...c.del.map((g) => `− ${nameOf(g)}`), ...c.add.map((g) => `+ ${nameOf(g)}`)].join(", ");
}

export const EMPTY_IMPACT: SaveImpactRow = { GAIN_USER_CNT: 0, LOSE_USER_CNT: 0, SCREEN_CNT: 0 };

export const hasLoss = (items: readonly Pick<SaveItem, "impact">[]): boolean => items.some((i) => i.impact.LOSE_USER_CNT > 0);

export function saveWarningText(items: readonly Pick<SaveItem, "impact">[]): string {
  const base = "저장하면 소속(주 · 보조 · 이전) 전원 권한이 바로 바뀝니다";
  return hasLoss(items) ? `${base} · 화면을 잃는 사람이 있음 — 업무 담당과 확인` : base;
}

/** AI 확인 카드의 한 줄 — 화면 조작 등록소에 읽기 전용 칸으로 올린다. */
export interface CardLine {
  key: string;
  label: string;
  value: string;
}

/**
 * AI 가 [저장]·[저장 실행] 을 누르기 전 확인 카드에 싣는 변경(#35). 맨 앞에 전원 바로 적용 안내, 이어서 팀마다 바뀌는 그룹.
 * 영향(impact)을 아직 모르면(저장 창 전) 소속 수를 싣는다.
 */
export function changeCardLines(items: readonly (Pick<SaveItem, "deptCd" | "deptNm" | "changeText" | "memberCnt"> & { impact?: SaveImpactRow })[]): CardLine[] {
  if (items.length === 0) return [];
  const lines = items.map((x) => ({
    key: x.deptCd,
    label: `${x.deptNm} (${x.deptCd})`,
    value: x.impact
      ? `${x.changeText} · 늘어나는 사람 ${x.impact.GAIN_USER_CNT}명 · 줄어드는 사람 ${x.impact.LOSE_USER_CNT}명`
      : `${x.changeText} · 소속 ${x.memberCnt}명`,
  }));
  const impacts = items.flatMap((x) => (x.impact ? [{ impact: x.impact }] : []));
  // 적용 안내는 맨 앞 — 확인 카드가 12줄에서 자를 때 안내가 먼저 잘리면 안 된다.
  return [{ key: "apply", label: "적용", value: saveWarningText(impacts) }, ...lines];
}

/** 카드 폼의 건 이름 — 바뀌는 팀 코드. 여럿이면 「첫 코드 외 n곳」. 맨 앞의 적용 안내 줄은 팀이 아니다. 카드에는 「(건 D7)」 로 보인다. */
export function changeCardKey(lines: readonly CardLine[]): string {
  const teams = lines.filter((l) => l.key !== "apply").map((l) => l.key);
  if (teams.length === 0) return "";
  return teams.length === 1 ? teams[0] : `${teams[0]} 외 ${teams.length - 1}곳`;
}

export const MEMO_MIN = 5;
export const MEMO_MAX = 1000;

export function memoError(memo: string): string | null {
  const t = memo.trim();
  if (t.length < MEMO_MIN) return "사유를 5자 이상 입력하세요.";
  return memo.length > MEMO_MAX ? "사유는 1,000자 이하로 입력하세요." : null;
}

/** 「저장 실행」 활성 조건. */
export function canExecuteSave(items: readonly Pick<SaveItem, "impact">[], memo: string, lossChecked: boolean): boolean {
  return items.length > 0 && memoError(memo) === null && (!hasLoss(items) || lossChecked);
}

// ── 소속 탭 ─────────────────────────────────────────────

export const TEAM_TP_CHIP: Readonly<Record<TeamTp, Chip>> = {
  MAIN: { tone: "ok", label: "주 팀" },
  SUB: { tone: "edit", label: "보조 팀" },
  PREV: { tone: "warn", label: "이전 팀" },
};

export function memberChip(m: Pick<TeamMemberRow, "ST_CD">): Chip {
  switch (m.ST_CD) {
    case "LEAVE":
      return { tone: "line", label: "휴직 · 계산 제외" };
    case "NOMASTER":
      return { tone: "bad", label: "부서 코드 MDM 확인" };
    case "NOBASE":
      return { tone: "warn", label: "팀 표준 없음" };
    case "SOON":
      return { tone: "warn", label: "곧 끝남" };
    case "PREV":
      return { tone: "line", label: "인수인계" };
    default:
      return { tone: "ok", label: "맞음" };
  }
}

export function personalGroups(m: Pick<TeamMemberRow, "PERSONAL_GRPS_JSON">): PersonalGroup[] {
  if (!m.PERSONAL_GRPS_JSON) return [];
  try {
    const v = JSON.parse(m.PERSONAL_GRPS_JSON) as unknown;
    return Array.isArray(v) ? (v as PersonalGroup[]).filter((g) => !!g?.groupId) : [];
  } catch {
    return [];
  }
}

/** 「팀 표준으로 받음」 칸 글. */
export function stdReceiveText(m: Pick<TeamMemberRow, "HR_ST" | "STD_GRP_NMS">): string {
  if (calcExcluded(m)) return "계산 제외";
  return namesText(m.STD_GRP_NMS) || "없음";
}

/**
 * 지금 살아 있는 소속 줄만. 닫힌 줄(같은 날 정정 = 시작 오늘·종료 어제)도 TEAM_TP 는 MAIN 으로 남는다.
 * LIVE_YN 이 있으면 그 값, 없으면 서버와 같은 규칙: 시작 <= 지금, 종료 없음 또는 종료 >= 지금(자정 종료는 그날 끝까지).
 * now = "yyyy-MM-dd HH:mm:ss".
 */
export function liveMembers(rows: readonly TeamMemberRow[], now: string): TeamMemberRow[] {
  const at = (s: string) => s.replace("T", " ");
  return rows.filter((m) => {
    if (m.LIVE_YN) return m.LIVE_YN === "Y";
    if (m.START_ACTIVE_DATE && at(m.START_ACTIVE_DATE) > now) return false;
    if (!m.END_ACTIVE_DATE) return true;
    const end = at(m.END_ACTIVE_DATE);
    const dateOnly = end.length === 10 || end.slice(11, 19) === "00:00:00";
    return dateOnly ? end.slice(0, 10) >= now.slice(0, 10) : end.slice(0, 19) >= now;
  });
}

const TP_ORDER: Readonly<Record<TeamTp, number>> = { MAIN: 0, SUB: 1, PREV: 2 };

export function sortMembers(rows: readonly TeamMemberRow[]): TeamMemberRow[] {
  return [...rows].sort((a, b) => TP_ORDER[a.TEAM_TP] - TP_ORDER[b.TEAM_TP] || a.USER_ID.localeCompare(b.USER_ID));
}

export interface Overlap {
  userId: string;
  groupId: string;
}

/** 팀 표준과 겹치는 개인 소속(사람 × 그룹). */
export function overlaps(members: readonly TeamMemberRow[]): Overlap[] {
  return members.flatMap((m) => personalGroups(m).filter((g) => g.overlapYn === "Y").map((g) => ({ userId: m.USER_ID, groupId: g.groupId })));
}

// ── 날짜 ────────────────────────────────────────────────

/** "yyyy-MM-dd…"·"yyyyMMdd" → [y, m, d]. 아니면 null. */
function ymdParts(s: string | null | undefined): [number, number, number] | null {
  const m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(s ?? "");
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function mmdd(s: string | null | undefined): string {
  const p = ymdParts(s);
  return p ? `${String(p[1]).padStart(2, "0")}/${String(p[2]).padStart(2, "0")}` : "";
}

/** 오늘(yyyy-MM-dd)부터 end 까지 남은 날 수. 오늘 끝나면 0. */
export function daysLeft(end: string | null | undefined, today: string): number | null {
  const e = ymdParts(end);
  const t = ymdParts(today);
  if (!e || !t) return null;
  return Math.round((Date.UTC(e[0], e[1] - 1, e[2]) - Date.UTC(t[0], t[1] - 1, t[2])) / 86_400_000);
}

/** 「MM/dd ~ MM/dd」 와 남은 일수(끝이 있을 때). */
export function periodOf(m: Pick<TeamMemberRow, "START_ACTIVE_DATE" | "END_ACTIVE_DATE">, today: string): { text: string; left: number | null } {
  return { text: `${mmdd(m.START_ACTIVE_DATE)} ~ ${mmdd(m.END_ACTIVE_DATE)}`.trimEnd(), left: daysLeft(m.END_ACTIVE_DATE, today) };
}

/** 이전 팀의 남은 일수를 주황으로 보일지(7일 이하). */
export const endsSoon = (m: Pick<TeamMemberRow, "TEAM_TP">, left: number | null): boolean => m.TEAM_TP === "PREV" && left !== null && left <= 7;

// ── 인사 발령 반영 내역 ─────────────────────────────────

/** 인사 정보 구분 이름 — 사용자 관리와 같은 6종 공통 표(_common/code-labels HR_EVT_TP_LABEL, 2026-12-15). 모르는 값은 화면이 코드 그대로 보인다. */
export const HR_EVT_LABEL: Readonly<Record<string, string>> = HR_EVT_TP_LABEL;

export function hrAlertChip(h: Pick<HrApplyRow, "ALERT_CD" | "TO_DEPT_CD">): Chip | null {
  const code: HrAlertCd = h.ALERT_CD;
  if (code === "NOMASTER") return { tone: "bad", label: `부서 코드 ${h.TO_DEPT_CD ?? ""} 가 기준 정보에 없음 — MDM 마스터코드 DEPT 확인` };
  if (code === "NOBASE") return { tone: "warn", label: "팀 표준 미등록 — 등록하면 바로 받음" };
  return null;
}

/** 발령일 내림차순. */
export function sortHr(rows: readonly HrApplyRow[]): HrApplyRow[] {
  return [...rows].sort((a, b) => b.EVT_DT.localeCompare(a.EVT_DT));
}

// ── 오류 문구 ───────────────────────────────────────────

const CODE_RE = /^([A-Z][A-Z0-9_]*)\s*:\s*([\s\S]*)$/;

/** 서버 오류 → 코드와 상세. 작업대의 PermApplyError(code 칸)와 "CODE: 상세" 문구 둘 다 읽는다. */
export function errorParts(e: unknown): { code: string | null; detail: string } {
  const message = e instanceof Error ? e.message : "";
  const code = (e as { code?: unknown } | null)?.code;
  if (typeof code === "string") return { code, detail: message };
  const m = CODE_RE.exec(message);
  return m ? { code: m[1], detail: m[2] } : { code: null, detail: message };
}

export function errorText(e: unknown): string {
  const { code, detail } = errorParts(e);
  switch (code) {
    case "PERM_NEED_CONFIRM":
      return `줄어드는 사람이 있습니다. 확인한 뒤 저장하세요. (${detail})`;
    case "PERM_BUSY":
      return "다른 변경이 진행 중입니다. 잠시 뒤 다시 저장하세요.";
    case "PERM_TEAM_STD_SENSITIVE":
      // 서버 문구는 「… 넣을 수 없습니다 (그룹)」 완결 문장이다 — 앞말을 겹쳐 붙이지 않는다. 그룹 ID 만 오면 붙인다
      return detail.includes("넣을 수 없습니다") ? detail : `시스템관리자 그룹과 민감 그룹은 팀 표준에 넣을 수 없습니다: ${detail}`;
    default:
      return detail || "요청을 처리하지 못했습니다.";
  }
}
