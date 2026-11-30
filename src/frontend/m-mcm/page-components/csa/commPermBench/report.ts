/**
 * 정리 보고서(③)·역할 비교(⑥) 자료 가공 — 순수 함수.
 * 타입은 types.ts(계약 §3) 것을 쓴다.
 */
import type {
  CompareLineRow,
  CompareRolesResult,
  CompareSide,
  PermBenchApi,
  RoleSimilarResult,
  SimContainRow,
  SimGroupPlusRow,
  SimMultiFolderRow,
  SimNoUserRow,
  SimPairRow,
  SimPlusRow,
} from "./types";

export type { CompareRolesResult, RoleSimilarResult } from "./types";

/** 두 창이 받는 api 모양 — PermBenchApi 의 일부(F4 의 SimApiContext 값과 같은 모양). */
export type SimApi = Pick<PermBenchApi, "searchRoleSimilar" | "compareRoles">;

// ── 보고서 ───────────────────────────────────────────
export type ReportSectionKey = "pairs" | "contains" | "plus" | "noUser" | "multiFolder" | "groupPlus";
export interface ReportSection<K extends ReportSectionKey = ReportSectionKey, R = unknown> {
  key: K;
  title: string;
  note: string;
  empty: string;
  count: number;
  rows: R[];
}
export type ReportSections = [
  ReportSection<"pairs", SimPairRow>,
  ReportSection<"contains", SimContainRow>,
  ReportSection<"plus", SimPlusRow>,
  ReportSection<"noUser", SimNoUserRow>,
  ReportSection<"multiFolder", SimMultiFolderRow>,
  ReportSection<"groupPlus", SimGroupPlusRow>,
];

const byNum = <T,>(f: (x: T) => number) => (a: T, b: T) => f(b) - f(a);
const byStr = <T,>(f: (x: T) => string) => (a: T, b: T) => f(a).localeCompare(f(b));
/** 정렬은 원본을 건드리지 않는다. null·undefined 배열도 빈 목록으로 본다(옛 서버). */
function sorted<T>(rows: T[] | null | undefined, ...cmps: Array<(a: T, b: T) => number>): T[] {
  return [...(rows ?? [])].sort((a, b) => {
    for (const c of cmps) {
      const d = c(a, b);
      if (d) return d;
    }
    return 0;
  });
}

/** 보고서 절 6개. 정렬: 유사 = 일치율 높은 순, 포함·기존+조금 = 포함률 높은 순, 폴더 = 많은 순, 나머지 = 이름 순. 빈 절도 남긴다(빈 문구용). */
export function buildReport(r: RoleSimilarResult): ReportSections {
  const pairs = sorted(r.pairs, byNum((x) => x.SAME_PCT), byStr((x) => x.ROLE_A + x.ROLE_B));
  const contains = sorted(r.contains, byNum((x) => x.CONTAIN_PCT), byStr((x) => x.SMALL_ROLE_ID));
  const plus = sorted(r.plus, byNum((x) => x.CONTAIN_PCT), byStr((x) => x.ROLE_ID));
  const noUser = sorted(r.noUser, byStr((x) => x.ROLE_ID));
  const multi = sorted(r.multiFolder, byNum((x) => x.FOLDER_CNT), byStr((x) => x.ROLE_ID));
  const groupPlus = sorted(r.groupPlus, byStr((x) => x.ROLE_GROUP_ID));
  return [
    { key: "pairs", title: "유사 역할", note: "권한이 90% 이상 같은 역할 쌍", empty: "권한이 90% 이상 같은 역할 쌍이 없습니다.", count: pairs.length, rows: pairs },
    { key: "contains", title: "다른 역할에 대부분 포함되는 역할", note: "포함률 90% 이상 · 안내만 합니다", empty: "다른 역할에 대부분 포함되는 역할이 없습니다.", count: contains.length, rows: contains },
    { key: "plus", title: "기존 역할에 화면만 추가한 역할", note: "기존 역할 포함률 95% 이상 · 추가 화면 3개 이하", empty: "기존 역할에 화면만 추가한 역할이 없습니다.", count: plus.length, rows: plus },
    { key: "noUser", title: "사용자가 없는 역할", note: "생성 30일 미만 제외", empty: "사용자가 없는 역할이 없습니다.", count: noUser.length, rows: noUser },
    { key: "multiFolder", title: "메뉴 폴더 여러 곳에 걸친 역할", note: "최하위 메뉴 폴더 기준", empty: "메뉴 폴더 여러 곳에 걸친 역할이 없습니다.", count: multi.length, rows: multi },
    { key: "groupPlus", title: "기존 그룹에 역할 하나만 더한 그룹", note: "역할 그룹 기준", empty: "기존 그룹에 역할 하나만 더한 그룹이 없습니다.", count: groupPlus.length, rows: groupPlus },
  ];
}

/** 쉼표로 이은 값 → 목록(빈 칸·공백 제거). */
export function splitCsv(s: string | null | undefined): string[] {
  return (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);
}

/** 역할 표시 — 「이름 (ID)」. 이름을 모르거나 ID 와 같으면 ID 만. */
export function roleLabel(roleId: string, nameOf?: (roleId: string) => string | null | undefined): string {
  const nm = nameOf?.(roleId)?.trim();
  return nm && nm !== roleId ? `${nm} (${roleId})` : roleId;
}

/** 퍼센트 표시 — 소수 1자리, 값이 없으면 「-」. */
export function pctText(v: number | null | undefined): string {
  return v == null || Number.isNaN(v) ? "-" : `${v.toFixed(1)}%`;
}

// ── 역할 비교 ────────────────────────────────────────
export type CompareStatus = "SAME" | "ONLY_A" | "ONLY_B" | "DIFF";
export interface CompareItem { kind: CompareLineRow["KIND"]; value: string; side: CompareSide }
export interface CompareObjectLine { objectId: string; objectName: string; status: CompareStatus; items: CompareItem[] }

export const COMPARE_STATUS_TEXT: Record<CompareStatus, string> = { SAME: "같음", ONLY_A: "A에만 있음", ONLY_B: "B에만 있음", DIFF: "버튼 권한 다름" };

/** 값 한 칸의 글 — 화면만 등록한 줄(KIND 「-」)은 「화면 사용」. */
export function itemText(i: CompareItem): string {
  return i.kind === "-" ? "화면 사용" : i.value;
}

/**
 * 줄(OBJECT_ID × KIND × VALUE × SIDE)을 화면별로 묶는다. 처음 나온 순서를 지키고 화면 사용 줄(「-」)을 맨 앞에 둔다.
 * 상태: 모두 BOTH = 같음, 모두 A = A에만, 모두 B = B에만, 섞이면 다름. diffOnly = 같음 화면을 뺀다.
 */
export function buildCompareLines(rows: CompareLineRow[] | null | undefined, diffOnly: boolean): CompareObjectLine[] {
  const by = new Map<string, CompareObjectLine>();
  for (const x of rows ?? []) {
    let l = by.get(x.OBJECT_ID);
    if (!l) {
      l = { objectId: x.OBJECT_ID, objectName: x.OBJECT_NM?.trim() || x.OBJECT_ID, status: "SAME", items: [] };
      by.set(x.OBJECT_ID, l);
    }
    l.items.push({ kind: x.KIND, value: x.VALUE ?? "", side: x.SIDE });
  }
  const out: CompareObjectLine[] = [];
  for (const l of by.values()) {
    const sides = new Set(l.items.map((i) => i.side));
    l.status = sides.size > 1 ? "DIFF" : sides.has("A") ? "ONLY_A" : sides.has("B") ? "ONLY_B" : "SAME";
    l.items.sort((a, b) => Number(b.kind === "-") - Number(a.kind === "-"));
    if (!(diffOnly && l.status === "SAME")) out.push(l);
  }
  return out;
}

export interface CompareTile { label: string; value: string }
export interface CompareView { tiles: CompareTile[]; read: string; counts: { A: number; B: number; both: number } }

/** 수치 요약(타일 4개 + 읽는 법 한 줄 + 줄 수). summary 가 비면 null. */
export function buildCompareView(r: CompareRolesResult): CompareView | null {
  const s = r.summary?.[0];
  if (!s) return null;
  let read: string;
  if (s.ROLE_A === s.ROLE_B) read = "같은 역할을 선택했습니다.";
  else if (s.SAME_PCT >= 100) read = "두 역할의 권한이 같습니다. 하나로 합치세요.";
  else if (s.SAME_PCT >= 90) read = "거의 같은 역할입니다. 차이를 보고 합칠지 판단하세요.";
  else if (s.A_IN_B_PCT >= 90) read = "A가 B에 대부분 포함됩니다. 의도적으로 나눈 것인지 확인하세요.";
  else if (s.B_IN_A_PCT >= 90) read = "B가 A에 대부분 포함됩니다. 의도적으로 나눈 것인지 확인하세요.";
  else read = "서로 다른 역할입니다.";
  const rows = r.rows ?? [];
  return {
    tiles: [
      { label: "권한 일치율", value: pctText(s.SAME_PCT) },
      { label: "화면 일치율", value: pctText(s.SCREEN_PCT) },
      { label: "A의 B 포함률", value: pctText(s.A_IN_B_PCT) },
      { label: "B의 A 포함률", value: pctText(s.B_IN_A_PCT) },
    ],
    read,
    counts: { A: rows.filter((x) => x.SIDE === "A").length, B: rows.filter((x) => x.SIDE === "B").length, both: rows.filter((x) => x.SIDE === "BOTH").length },
  };
}

/** 두 모달이 같이 쓰는 모양(임시 — 공용 스타일 자리는 R7 뒤 정리). */
export const REPORT_CSS = `
.pbr-sec{margin:0 0 14px}.pbr-h{display:flex;align-items:center;gap:8px;margin:0 0 4px}.pbr-h h3{margin:0;font-size:14px;font-weight:700}
.pbr-cnt{font-size:12px;padding:0 7px;border-radius:9px;background:var(--color-primary-soft);color:var(--color-primary);font-variant-numeric:tabular-nums}
.pbr-note{font-size:12px;color:var(--color-text-muted)}.pbr-empty{padding:6px 2px;font-size:12px;color:var(--color-text-muted)}
.pbr-t{width:100%;border-collapse:collapse;font-size:12px}.pbr-t th,.pbr-t td{padding:4px 6px;border-bottom:1px solid var(--color-border-light);text-align:left;vertical-align:top}
.pbr-t .n{text-align:right;font-variant-numeric:tabular-nums}
.pbr-link{border:0;background:none;padding:0;font:inherit;color:var(--color-primary);cursor:pointer;text-decoration:underline}
.pbr-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0 0 8px}
.pbr-tiles>div{border:1px solid var(--color-border-light);border-radius:var(--radius-md);padding:6px 8px;display:flex;flex-direction:column}
.pbr-tiles b{font-size:16px}.pbr-tiles span{font-size:11px;color:var(--color-text-muted)}
.pbr-tok{display:inline-block;margin:1px 3px 1px 0;padding:0 6px;border-radius:8px;font-size:11px;background:var(--color-bg-hover)}
.pbr-tok.a{background:var(--color-warning-soft);color:var(--color-warning)}.pbr-tok.b{background:var(--color-success-soft);color:var(--color-success)}
.pbr-err{padding:2px 8px;border-radius:8px;background:var(--color-danger-soft);color:var(--color-danger);font-size:12px}
`;
