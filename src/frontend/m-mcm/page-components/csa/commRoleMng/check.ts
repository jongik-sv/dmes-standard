/**
 * 역할 관리 「점검」 순수 계산 — 칩 → 글 · 권장 · 작업 버튼 · 조회 거르기 · 저장 전 확인 글 · 사유 길이.
 * 정본 = phase5-contract.md §3.2(판정 규칙) · 시안 perm-mng-screen.html(`rec` · `acts` · `renderPre`).
 * 판정(칩 · VERDICT)은 서버가 한다 — 화면은 다시 계산하지 않고 글과 버튼만 고른다.
 */
import type { PermDraft } from "./role-perm";
import { inObject } from "./role-perm";
import type {
  CheckFilter,
  CheckPermRow,
  CheckPermsSummary,
  CheckChip,
  CleanSt,
  RoleCheckRow,
  RoleCheckSummary,
} from "./check-types";

/** 사유 최소 글자 수(서버 `PERM_CLEAN_REASON` · `PERM_SIM_REASON` 과 같다). */
export const REASON_MIN = 5;
/** 사유 최대 글자 수. */
export const REASON_MAX = 1000;
/** 저장 전 확인 호출 늦춤(ms, 계약 L4). */
export const CHECK_DEBOUNCE_MS = 300;

const CHIP_ORDER: readonly CheckChip[] = ["SAME", "NEAR", "PLUS", "INC", "NOUSE", "FOLD"];
const CHIP_SET: ReadonlySet<string> = new Set(CHIP_ORDER);

/** 칩 코드 쉼표 글 → 코드 목록(모르는 코드는 버린다). */
export function chipCodes(csv: string | null | undefined): CheckChip[] {
  const out: CheckChip[] = [];
  for (const x of String(csv ?? "").split(",")) {
    const t = x.trim();
    if (CHIP_SET.has(t) && !out.includes(t as CheckChip)) out.push(t as CheckChip);
  }
  return out;
}

/** 정리할 것(할 일)에 세는 칩 — 폴더 여러 곳은 참고라 뺀다. */
export const isTodoChip = (c: CheckChip): boolean => c !== "FOLD";

/** 일치율 글(소수 1자리, `.0` 은 뗀다). null = `-`. */
export function pctText(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(Number(v))) return "-";
  return `${(Math.round(Number(v) * 10) / 10).toFixed(1).replace(/\.0$/, "")}%`;
}

export type Tone = "bad" | "warn" | "line" | "ok" | "acc";

export interface ChipView {
  code: CheckChip;
  /** 칩 글. */
  text: string;
  tone: Tone;
  /** 마우스 올렸을 때 한 줄 풀이(「문제」 목록 글과 같다). */
  desc: string;
}

type NameOf = (roleId: string) => string;
const idName: NameOf = (id) => id;

/** 한 칩의 글 · 색 · 풀이. 칩이 이 행에 없으면 null. */
export function chipView(row: RoleCheckRow, code: CheckChip, nameOf: NameOf = idName): ChipView | null {
  const sim = row.SIM_ROLE_ID ? nameOf(row.SIM_ROLE_ID) : "";
  switch (code) {
    case "SAME":
      return { code, text: "동일", tone: "bad", desc: `「${sim}」와 권한이 같음` };
    case "NEAR":
      return { code, text: `유사 ${pctText(row.SAME_PCT)}`, tone: "warn", desc: `「${sim}」와 권한 ${pctText(row.SAME_PCT)} 같음` };
    case "PLUS": {
      const base = row.PLUS_BASE_ROLE_ID ? nameOf(row.PLUS_BASE_ROLE_ID) : "";
      const objs = String(row.PLUS_OBJECT_IDS ?? "").split(",").map((x) => x.trim()).filter(Boolean);
      return { code, text: "화면만 추가", tone: "warn", desc: `「${base}」 + 화면 ${objs.length}개(${objs.join(", ")})` };
    }
    case "INC": {
      const big = row.INC_ROLE_ID ? nameOf(row.INC_ROLE_ID) : "";
      return { code, text: "대부분 포함", tone: "warn", desc: `권한 ${pctText(row.INC_PCT)}가 「${big}」에 있음` };
    }
    case "NOUSE":
      return { code, text: "사용자 없음", tone: "warn", desc: `받은 사람 ${row.USER_CNT}명 · 그룹 ${row.GROUP_CNT}개` };
    case "FOLD": {
      const n = Number(row.FOLDER_CNT ?? 0);
      return {
        code,
        text: `폴더 ${n}곳`,
        tone: "line",
        desc: `메뉴 폴더 ${n}곳(${row.FOLDER_NMS || "-"}) · 참고(운영 기준, 사유 묻지 않음 · 정리할 것에는 안 셈)`,
      };
    }
    default:
      return null;
  }
}

/** 이 행의 칩 전부(서버 순서). */
export function chipViews(row: RoleCheckRow, nameOf: NameOf = idName): ChipView[] {
  return chipCodes(row.CHIPS).flatMap((c) => {
    const v = chipView(row, c, nameOf);
    return v ? [v] : [];
  });
}

/** 정리 상태 글 · 색(NONE 은 없다). */
export const CLEAN_ST_VIEW: Readonly<Record<Exclude<CleanSt, "NONE">, { text: string; tone: Tone }>> = {
  TODO: { text: "할 일", tone: "warn" },
  KEEP: { text: "그대로 둠", tone: "line" },
  DONE: { text: "처리함", tone: "ok" },
};

// ── 권장 · 작업 버튼 ─────────────────────────────────────────────────────────

export type CheckActionId = "cmp" | "merge" | "off" | "split" | "keep";

export interface CheckAction {
  id: CheckActionId;
  label: string;
  primary: boolean;
}

/** 권장 글 — 위에서 먼저 맞는 것(계약 §3.2). 없으면 "". */
export function recommendText(row: RoleCheckRow): string {
  const k = new Set(chipCodes(row.CHIPS));
  const simLike = k.has("SAME") || k.has("NEAR");
  if (simLike && Number(row.USER_CNT ?? 0) === 0) return "사용 안 함 — 받은 사람이 없고 같은 역할이 있음";
  if (k.has("PLUS")) return "나누기 — 「기존 역할 + 작은 역할」로";
  if (simLike || k.has("INC")) return "비교 후 합치기";
  if (k.has("NOUSE")) return "사용 안 함";
  return "";
}

/** 주 버튼 id. */
function primaryOf(row: RoleCheckRow): CheckActionId {
  const k = new Set(chipCodes(row.CHIPS));
  const simLike = k.has("SAME") || k.has("NEAR");
  if (simLike && Number(row.USER_CNT ?? 0) === 0) return "off";
  if (k.has("NOUSE")) return "off";
  if (k.has("PLUS")) return "split";
  return "merge";
}

/**
 * 작업 버튼(할 일일 때만 쓴다). 비교 · 합치기 · 사용 안 함 · 나누기 · 그대로 둠 — 계약 §3.2 「버튼」.
 * 합치기 상대가 없으면(PLUS 인데 기존 역할 없음 등) 합치기는 뺀다.
 */
export function actionsOf(row: RoleCheckRow): CheckAction[] {
  const k = new Set(chipCodes(row.CHIPS));
  const simLike = k.has("SAME") || k.has("NEAR");
  const prim = primaryOf(row);
  const out: CheckActionId[] = [];
  if (row.SIM_ROLE_ID) out.push("cmp");
  if ((simLike || k.has("INC") || k.has("PLUS")) && mergeCounterpart(row)) out.push("merge");
  if (k.has("NOUSE") || (simLike && Number(row.USER_CNT ?? 0) === 0)) out.push("off");
  if (k.has("PLUS") || k.has("FOLD")) out.push("split");
  out.push("keep");
  const LABEL: Record<CheckActionId, string> = { cmp: "비교", merge: "합치기", off: "사용 안 함", split: "나누기", keep: "그대로 둠" };
  return out.map((id) => ({ id, label: LABEL[id], primary: id === prim }));
}

/** 합치기 상대 역할 — PLUS 면 기존 역할, INC 면 큰 쪽, 아니면 가장 비슷한 역할. 없으면 null. */
export function mergeCounterpart(row: RoleCheckRow): string | null {
  const k = new Set(chipCodes(row.CHIPS));
  if (k.has("PLUS") && row.PLUS_BASE_ROLE_ID) return row.PLUS_BASE_ROLE_ID;
  if (!k.has("SAME") && !k.has("NEAR") && k.has("INC") && row.INC_ROLE_ID) return row.INC_ROLE_ID;
  return row.SIM_ROLE_ID ?? null;
}

/** 나누기 창 처음 방법 — PLUS → `PLUS`, 폴더 2곳 이상 → `FOLDER`, 아니면 `SCREEN`. */
export function splitInitialTp(row: RoleCheckRow): "FOLDER" | "SCREEN" | "PLUS" {
  const k = new Set(chipCodes(row.CHIPS));
  if (k.has("PLUS")) return "PLUS";
  if (Number(row.FOLDER_CNT ?? 0) >= 2) return "FOLDER";
  return "SCREEN";
}

// ── 조회 조건 · 띠 ──────────────────────────────────────────────────────────

/** 점검 조회 조건(select 목록). */
export const CHECK_FILTER_OPTIONS: ReadonlyArray<{ value: CheckFilter; label: string }> = [
  { value: "all", label: "전체" },
  { value: "todo", label: "정리할 것만" },
  { value: "sim", label: "유사·동일" },
  { value: "plus", label: "화면만 추가" },
  { value: "inc", label: "대부분 포함" },
  { value: "nouse", label: "사용자 없음" },
  { value: "fold", label: "폴더 여러 곳" },
];

/** 점검 조건으로 이 역할을 남기는가. 점검 행이 없으면(새 행 · 아직 안 불러옴) 「전체」만 남긴다. */
export function matchesFilter(check: RoleCheckRow | undefined, filter: CheckFilter): boolean {
  if (filter === "all") return true;
  if (!check) return false;
  const k = new Set(chipCodes(check.CHIPS));
  switch (filter) {
    case "todo":
      return check.CLEAN_ST === "TODO";
    case "sim":
      return k.has("SAME") || k.has("NEAR");
    case "plus":
      return k.has("PLUS");
    case "inc":
      return k.has("INC");
    case "nouse":
      return k.has("NOUSE");
    case "fold":
      return k.has("FOLD");
    default:
      return true;
  }
}

/** 띠 기준 글 — 서버가 준 기준값으로 만든다(화면이 상수로 갖지 않는다). */
export function bandNote(s: RoleCheckSummary | undefined): string {
  if (!s) return "";
  return `기준: 권한 ${s.WARN_PCT}% 이상 같음 · 사용자 0명 · 기존 역할 + 화면 ${s.PLUS_SCREEN_MAX}개 이하`;
}

/** 지도 칸 색 — 100% 빨강 · 90% 이상 주황 · 50% 이상 옅은 파랑(시안). 일치율 0-100. */
export function mapCellTone(pct: number): "bad" | "warn" | "acc" | "none" {
  if (pct >= 100) return "bad";
  if (pct >= 90) return "warn";
  if (pct >= 50) return "acc";
  return "none";
}

// ── 저장 전 확인 ────────────────────────────────────────────────────────────

/** `checkRolePerms` 에 보낼 줄 — 빼기 대기를 뺀 지금 퍼미션 전부(오브젝트 허용 값 안 버튼 · 팝업만). */
export function checkPermRows(draft: PermDraft): CheckPermRow[] {
  return Object.values(draft.cur).map((e) => ({
    OBJECT_ID: e.OBJECT_ID,
    BTN_PERM: inObject(e.btn, e.objBtn).join(","),
    POPUP_PERM: inObject(e.pop, e.objPop).join(","),
  }));
}

export interface VerdictView {
  /** 상자 색. */
  tone: "bad" | "warn" | "ok" | "acc";
  /** 굵은 제목(없으면 ""). */
  title: string;
  /** 제목 뒤 글. */
  text: string;
  /** 저장을 막는가(BLOCK). */
  blocks: boolean;
  /** 저장 때 사유를 받는가. */
  needReason: boolean;
}

/**
 * 판정 → 화면 글(계약 §3.2 「저장 전 확인」 표). nameOf = 역할 ID → 이름. isNew = 새 역할(저장 전 행).
 * 서버 판정을 그대로 따른다 — 여기서 퍼센트를 다시 계산하지 않는다.
 */
export function verdictView(s: CheckPermsSummary | null | undefined, nameOf: NameOf, isNew: boolean): VerdictView | null {
  if (!s) return null;
  const best = s.BEST_ROLE_ID ? nameOf(s.BEST_ROLE_ID) : "";
  const sub = s.SUBSET_ROLE_ID ? nameOf(s.SUBSET_ROLE_ID) : "";
  switch (s.REASON_CD) {
    case "EMPTY":
      return { tone: "acc", title: "", text: "아래 「이 역할의 퍼미션」에서 화면을 넣으면 바로 확인합니다.", blocks: false, needReason: false };
    case "SAME":
      return { tone: "bad", title: "저장할 수 없음", text: ` — 「${best}」와 권한이 같습니다. 그 역할을 쓰세요.`, blocks: true, needReason: false };
    case "SUBSET":
      return isNew
        ? {
            tone: "bad",
            title: "새 역할이 필요 없을 수 있음",
            text: ` — 「${sub}」가 이 권한을 모두 가집니다. 그 역할을 주면 됩니다. 그래도 저장하면 사유를 받습니다.`,
            blocks: false,
            needReason: true,
          }
        : {
            tone: "warn",
            title: `바꾸면 「${sub}」에 모두 들어감`,
            text: ` — 이 역할 권한을 「${sub}」가 모두 가지게 됩니다. 합치기를 검토하세요. 그래도 저장하면 사유를 받습니다.`,
            blocks: false,
            needReason: true,
          };
    case "NEAR":
      return { tone: "warn", title: "비슷한 역할 있음", text: ` — 「${best}」와 ${pctText(s.BEST_PCT)} 같습니다. 저장하면 사유를 받습니다.`, blocks: false, needReason: true };
    case "DIFF_SMALL":
      return { tone: "warn", title: "비슷한 역할 있음", text: ` — 「${best}」와 권한 ${s.DIFF_CNT ?? 0}개만 다릅니다. 저장하면 사유를 받습니다.`, blocks: false, needReason: true };
    case "PLUS": {
      const base = s.PLUS_BASE_ROLE_ID ? nameOf(s.PLUS_BASE_ROLE_ID) : best;
      const objs = String(s.PLUS_OBJECT_IDS ?? "").split(",").map((x) => x.trim()).filter(Boolean);
      return {
        tone: "warn",
        title: "화면만 추가한 역할",
        text: ` — 「${base}」 + 화면 ${objs.length}개(${objs.join(", ")}). 「기존 역할 + 더한 화면만 담은 작은 역할」을 권장합니다.`,
        blocks: false,
        needReason: false,
      };
    }
    case "NONE":
    default: {
      const fold = Number(s.FOLDER_CNT ?? 0);
      return fold >= 2
        ? { tone: "acc", title: "비슷한 역할 없음", text: ` · 참고: 메뉴 폴더 ${fold}곳 — 나누는 편이 관리하기 쉬우면 폴더별 나누기(운영 기준, 업무 규칙 4)`, blocks: false, needReason: false }
        : { tone: "ok", title: "비슷한 역할 없음", text: " — 저장해도 됩니다.", blocks: false, needReason: false };
    }
  }
}

/** 사유 창에 묶어 보여 줄 한 줄 글(제목 + 글). */
export const verdictLine = (v: VerdictView): string => `${v.title}${v.text}`;

/**
 * 서버가 이력 메모 앞에 붙이는 글(`[유사] R≈S 92.0% · 사유: ` / SUBSET `[포함] R⊂S · 사유: `)의 길이.
 * 합계(앞말 + 사유)가 1,000자를 넘으면 서버가 `PERM_SIM_REASON: 사유가 깁니다` 로 거절한다(계약 §3.3).
 */
export function simPrefixLen(roleId: string, otherRoleId: string, reasonCd: string | null | undefined, pct: number | null | undefined): number {
  const r = roleId || "?";
  const o = otherRoleId || "?";
  if (reasonCd === "SUBSET") return `[포함] ${r}⊂${o} · 사유: `.length;
  return `[유사] ${r}≈${o} ${(Math.round(Number(pct ?? 0) * 10) / 10).toFixed(1)}% · 사유: `.length;
}

/** 사유 창 최대 글자 수 = 1,000 − 앞말 길이(계약 §3.3). 새 역할은 ID 를 아직 모르니 입력한 ID 를 넘긴다. */
export function simReasonMax(roleId: string, s: CheckPermsSummary): number {
  const other = s.REASON_CD === "SUBSET" ? s.SUBSET_ROLE_ID : s.BEST_ROLE_ID;
  return Math.max(REASON_MIN, REASON_MAX - simPrefixLen(roleId, other ?? "", s.REASON_CD, s.BEST_PCT));
}

/** 사유 글이 서버 규칙(5자 이상 max 이하, 코드 포인트)에 맞는가. */
export function reasonOk(text: string, max: number = REASON_MAX): boolean {
  const n = [...text.trim()].length;
  return n >= REASON_MIN && n <= max;
}

/** 사유 칸 아래 안내 글. 맞으면 "". */
export function reasonHint(text: string, max: number = REASON_MAX): string {
  const n = [...text.trim()].length;
  if (n < REASON_MIN) return `사유를 ${REASON_MIN}자 이상 쓰세요`;
  if (n > max) return `사유는 ${max.toLocaleString()}자까지 쓸 수 있습니다`;
  return "";
}

/** 서버 오류 글 `코드: 설명` 의 앞 코드(없으면 ""). */
export function errorCodeOf(message: string): string {
  const m = /^\s*([A-Z][A-Z0-9_]+)\s*:/.exec(message);
  return m ? m[1] : "";
}

/** 저장 · 점검 오류 코드 → 사람 글. 모르는 코드는 서버 글 그대로. */
export function checkErrorText(message: string, code?: string): string {
  const c = code || errorCodeOf(message);
  switch (c) {
    case "PERM_SIM_SAME":
      return "저장할 수 없습니다 — 같은 권한의 역할이 이미 있습니다. 그 역할을 쓰세요.";
    case "PERM_SIM_REASON":
      return /길|깁/.test(message) ? "사유가 깁니다. 줄여서 다시 저장하세요." : "비슷한 역할이 있어 사유가 필요합니다. 사유를 5자 이상 쓰세요.";
    case "PERM_CLEAN_REASON":
      return "사유는 5자 이상 1,000자 이하로 쓰세요.";
    case "PERM_CLEAN_NOT_TODO":
      return "지금은 할 일이 아닙니다. 다시 조회해 보세요.";
    case "PERM_CLEAN_BAD_ST":
      return "되돌릴 「그대로 둠」이 없습니다. 다시 조회해 보세요.";
    case "PERM_NO_ROLE":
      return "없는 역할입니다. 다시 조회해 보세요.";
    case "PERM_SYSADMIN":
      return "시스템관리자 역할은 점검하지 않습니다.";
    default:
      return message;
  }
}

/** 퍼미션이 0줄일 때 서버를 부르지 않고 쓰는 판정(계약 §3.2 순서 1 — 지금 규칙, 저장은 퍼미션이 비면 안 한다). */
export const EMPTY_PERMS_SUMMARY: CheckPermsSummary = {
  VERDICT: "OK",
  REASON_CD: "EMPTY",
  NEED_REASON_YN: "N",
  BEST_ROLE_ID: null,
  BEST_PCT: null,
  SUBSET_ROLE_ID: null,
  DIFF_CNT: null,
  PLUS_BASE_ROLE_ID: null,
  PLUS_OBJECT_IDS: null,
  FOLDER_CNT: null,
};

export type SaveGate =
  | { kind: "go" }
  | { kind: "block"; message: string }
  | { kind: "ask"; message: string; maxLen: number; compareRoleId: string | null };

/**
 * 저장 전 관문(계약 A3) — 확인 결과로 「그냥 저장 · 막음 · 사유 받기」를 고른다. 판정은 서버가 했다.
 * sim 이 없으면(퍼미션이 안 바뀜 · 확인 호출 실패) 막지 않고 저장을 이어 간다(서버 saveCmRoleMap 이 같은 규칙으로 다시 검사한다).
 * BLOCK = 아무것도 보내지 않는다. 사유가 필요한 판정(SUBSET · NEAR · DIFF_SMALL) = 사유 창. PLUS · NONE · EMPTY = 그냥 저장.
 */
export function saveGate(
  sim: CheckPermsSummary | null | undefined,
  nameOf: NameOf,
  isNew: boolean,
  permRoleId: string,
): SaveGate {
  const v = verdictView(sim, nameOf, isNew);
  if (!sim || !v) return { kind: "go" };
  if (v.blocks) return { kind: "block", message: verdictLine(v) };
  if (v.needReason) {
    return {
      kind: "ask",
      message: verdictLine(v),
      maxLen: simReasonMax(permRoleId, sim),
      compareRoleId: (sim.REASON_CD === "SUBSET" ? sim.SUBSET_ROLE_ID : sim.BEST_ROLE_ID) ?? null,
    };
  }
  return { kind: "go" };
}

/** 합치기 · 사용 안 함 · 나누기를 못 여는 이유 — 권한 없음이 먼저, 저장 안 한 변경(새 역할 · 퍼미션 · 고친 행)이 다음. 열 수 있으면 null. */
export function cleanBlockReason(p: { canClean: boolean; isNew: boolean; pendingCnt: number; rowsDirty: boolean }): string | null {
  if (!p.canClean) return "이 작업 권한이 없습니다.";
  if (p.isNew || p.pendingCnt > 0 || p.rowsDirty) return "저장한 뒤 할 수 있습니다.";
  return null;
}
