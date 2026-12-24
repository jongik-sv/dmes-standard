/**
 * 탭 ② 용어 대상 — 서버 응답을 화면 칸으로 바꾸는 순수 함수. 그리드 열 키는 시안 열(CandTab 의 열 정의)을 그대로 두고, 서버 칸 이름은 여기서만 안다.
 */
import {
  type InferStartResult,
  type CandAlignResult,
  type CandAlignPart,
  CAND_ACTION_LABEL,
  CAND_CONF_LABEL,
  CAND_TAB_KEYS,
  CAND_TAB_LABEL,
  type CandAbbrHint,
  type CandHintKind,
  type CandAiFields,
  type CandCheck,
  type CandCounts,
  type CandDeleteResult,
  type CandDraft,
  type RefKureRow,
  type CandEditKey,
  type CandFixPayload,
  type CandListKey,
  type CandTextKey,
  type CandProgress,
  type CandRegisterItem,
  type CandRow,
  type CandSource,
  type CandSourceGroup,
  type CandStatKey,
  type CandView,
  type CompoundSuggest,
  type InferModel,
  type InferStatus,
  type KeywordInfo,
  type KeywordTerm,
  type KureRow,
  type SplitPartPreview,
  type TermLookupRow,
  type WordCutResult,
  InferFixAction,
} from "./CandTypes";

const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v.toLocaleString() : "—");
const has = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";

// ── 낱말 찾기 판정 ──────────────────────────────────────────────────────────

const SAME_BY_TEXT: Record<string, string> = { ABBR: "약어", ALIAS: "별칭", SYNONYM: "동의어" };

/** 「시험 (TST)」. */
const withAbbr = (name: string | null | undefined, abbr: string | null | undefined) => (has(abbr) ? `${name ?? ""} (${abbr})` : (name ?? ""));

/** 찾은 낱말 안내 — 목록이 비었을 때 새로 등록해야 하는지 알린다(2026-12-22 사용자 지적). */
export interface KeywordNotice {
  tone: "success" | "primary" | "warning";
  /** 굵게 보일 판정. */
  head: string;
  /** 까닭. */
  body: string;
  /** 빈 목록 안에 보일 짧은 글. */
  empty: string;
  /** 용어 관리에서 열 용어. */
  term: KeywordTerm | null;
  /** [용어 대상에 넣기] 를 보이는가. */
  canAdd: boolean;
}

function keywordPartsText(parts: readonly SplitPartPreview[]): string {
  return parts.map((p) => (p.kind === "TERM" ? withAbbr(p.termName ?? p.part, p.engAbbr) : p.part)).join(" + ");
}

/**
 * 판정 → 안내. `listed` = 지금 목록에 행이 있는가, `total` = 모든 상태에서 찾은 수, `asked` = 탭 ① 에서 넘어온 낱말인가.
 * 목록만 보고 알 수 있으면(대상이 보임, 비슷한 대상이 있음) null.
 */
export function keywordNotice(info: KeywordInfo | null, listed: boolean, total: number, asked = false): KeywordNotice | null {
  if (!info) return null;
  const w = info.word;
  if (info.verdict === "TERM") {
    const t = info.terms?.[0];
    if (!t) return null;
    const by = SAME_BY_TEXT[t.sameBy ?? ""];
    const more = (info.terms?.length ?? 0) - 1;
    const systems = (t.systems ?? []).join(", ");
    return {
      tone: "success",
      head: "이미 등록된 용어입니다. 새로 등록하지 않아도 됩니다.",
      body: `${by ? `「${w}」 은(는) 용어 「${withAbbr(t.termName, t.abbr)}」 의 ${by}입니다.` : `「${withAbbr(t.termName, t.abbr)}」`}${systems ? ` 사용 시스템: ${systems}.` : ""}${more > 0 ? ` 같은 말 용어 ${more.toLocaleString()}개 더 있음.` : ""}`,
      empty: `「${w}」 은(는) 이미 등록된 용어라 용어 대상에 없습니다.`,
      term: t,
      canAdd: false,
    };
  }
  if (info.verdict === "CAND") {
    if (listed) return null;
    const stat = isStatKey(info.candStat) ? CAND_TAB_LABEL[info.candStat] : (info.candStat ?? "");
    return { tone: "primary", head: "용어 대상에 있는 낱말입니다.", body: `「${w}」 의 상태는 「${stat}」 입니다. 그 상태 탭이나 「전체」 탭에서 확인하세요.`, empty: `「${w}」 은(는) 「${stat}」 탭에 있습니다.`, term: null, canAdd: false };
  }
  const parts = info.parts ?? [];
  if (info.verdict === "COVERED") {
    return {
      tone: "success",
      head: "등록된 용어로 만들 수 있는 말입니다. 새로 등록하지 않아도 됩니다.",
      body: `「${w}」 = ${keywordPartsText(parts)}. 뜻이 다르면 용어 대상에 넣으세요.`,
      empty: `「${w}」 은(는) 등록된 용어로 만들 수 있어 용어 대상에 없습니다.`,
      term: null,
      canAdd: true,
    };
  }
  // 비슷한 대상이 목록에 있으면 안내하지 않는다 — 치는 중인 낱말 조각일 수 있다. 탭 ① 에서 넘어온 낱말은 늘 알린다.
  if (total > 0 && !asked) {
    return listed ? null : { tone: "primary", head: "이 상태에는 없습니다.", body: `「${w}」 이(가) 든 용어 대상 ${total.toLocaleString()}건이 다른 상태에 있습니다. 「전체」 탭에서 확인하세요.`, empty: "이 상태에는 없습니다.", term: null, canAdd: false };
  }
  const known = parts.filter((p) => p.kind === "TERM");
  const unknown = parts.filter((p) => p.kind === "CAND" || p.kind === "NEW").map((p) => `「${p.part}」${p.kind === "CAND" ? "(용어 대상)" : ""}`);
  return {
    tone: "warning",
    head: "등록되지 않은 낱말입니다. 필요하면 용어 대상에 넣어 등록하세요.",
    body: `「${w}」 은(는) 용어 사전에도 용어 대상에도 없습니다.${known.length > 0 ? ` 사전에 있는 조각: ${known.map((p) => withAbbr(p.termName ?? p.part, p.engAbbr)).join(", ")} · 없는 조각: ${unknown.join(", ")}.` : ""}`,
    empty: `「${w}」 은(는) 용어 사전에도 용어 대상에도 없습니다.`,
    term: null,
    canAdd: true,
  };
}

/** 등록 용어 행의 상태 값 — 용어 대상 상태가 아니다. */
export const TERM_ROW_STAT = "TERM";

/**
 * 등록 용어 → 목록 행(수정 불가). 행 키는 용어 ID 의 음수라 용어 대상 ID 와 겹치지 않는다.
 * 같은 이름의 용어로 등록 끝난 대상이 이미 보이면 뺀다. 별칭으로 등록한 대상(개수 → 수)은 이름이 달라 용어도 보인다.
 */
export function termListRows(terms: readonly TermLookupRow[], rows: readonly CandRow[]): Record<string, unknown>[] {
  const shown = new Set(rows.filter((r) => r.termId != null).map((r) => `${r.termId}|${r.word}`));
  return terms
    .filter((t) => !shown.has(`${t.termId}|${t.termName}`))
    .map((t) => ({
      candId: -t.termId,
      termId: t.termId,
      word: t.termName,
      candStat: TERM_ROW_STAT,
      action: "수정 불가",
      srcKind: "용어 관리",
      aiResult: [withAbbr(t.termName, t.engAbbr), t.engName].filter(has).join(" · "),
    }));
}

/** 등록 용어 상세 항목 — 용어 관리 「용어 상세」와 같은 이름·순서. 값이 없으면 「—」. */
export function termFields(t: TermLookupRow): { label: string; value: string }[] {
  const text = (v: unknown) => (has(v) ? String(v) : "—");
  const list = (v: readonly string[] | null | undefined, sep = ", ") => text((v ?? []).filter(has).join(sep));
  return [
    { label: "표기", value: text(t.termName) },
    { label: "의미 번호", value: text(t.senseNo) },
    { label: "정의", value: text(t.definition) },
    { label: "맥락", value: text(t.context) },
    { label: "사용 시스템", value: list(t.systems) },
    { label: "구성 용어", value: list(t.partNames, " + ") },
    { label: "영문명", value: text(t.engName) },
    { label: "영문 약어", value: text(t.engAbbr) },
    { label: "동의어", value: list(t.synonyms) },
    { label: "별칭", value: list(t.aliases) },
    { label: "표준 결정 근거", value: text(t.stdBasis) },
  ];
}

// ── 머리·상태 탭 ────────────────────────────────────────────────────────────

/** 머리 글(§4.1). 서버가 주는 값만 잇는다. 전체 낱말 수는 progress.unknownTotal, 없으면 상태별 수 「전체」. */
export function goalText(p: CandProgress, counts: CandCounts): string {
  const parts: string[] = [];
  if (typeof p.round === "number") parts.push(`지금 ${num(p.round)}회차`);
  parts.push(`남은 한글 모르는 낱말 ${num(p.unknownLeft)} / ${num(p.unknownTotal ?? counts.ALL)}`);
  const descLeft = p.descLeft ?? p.descsBlocked;
  if (typeof descLeft === "number") parts.push(`분해 안 끝난 설명 ${num(descLeft)}${typeof p.descTotal === "number" ? ` / ${num(p.descTotal)}` : ""}`);
  parts.push(`모르는 낱말로 막힌 기존 컬럼 ${num(p.colsBlocked)}`);
  return parts.join(" · ");
}

/** 접힌 목표 머리에 남기는 한마디 — 「남은 낱말 910 / 1,742」. */
export function goalLeftText(p: CandProgress, counts: CandCounts): string {
  return `남은 낱말 ${num(p.unknownLeft)} / ${num(p.unknownTotal ?? counts.ALL)}`;
}

/** 상태 탭 글 — 「유추 전 12」. */
export function statusTabItems(counts: CandCounts): Array<{ key: string; label: string }> {
  return CAND_TAB_KEYS.map((k) => ({ key: k, label: `${CAND_TAB_LABEL[k]} ${(counts[k] ?? 0).toLocaleString()}` }));
}

/** 목표 막대 — 등록 끝 비율(0~100). */
export function registeredPercent(counts: CandCounts): number {
  const total = counts.ALL ?? 0;
  return total > 0 ? Math.round(((counts.REGISTERED ?? 0) / total) * 100) : 0;
}

export function isStatKey(v: unknown): v is CandStatKey {
  return typeof v === "string" && v !== "ALL" && (CAND_TAB_KEYS as readonly string[]).includes(v);
}

// ── 목록 행 ────────────────────────────────────────────────────────────────

export function actionLabel(a: string | null | undefined): string {
  if (!a) return "—";
  return CAND_ACTION_LABEL[a as keyof typeof CAND_ACTION_LABEL] ?? a;
}

export function confLabel(c: string | null | undefined): string {
  if (!c) return "—";
  return CAND_CONF_LABEL[c.toUpperCase()] ?? c;
}

/** 출처(G-102) — 서버 값이 있으면 그대로, 없으면 「모르는 낱말」(시안) + 글자 종류(한글이 아니면). */
export function srcKindText(row: Pick<CandRow, "srcKind" | "word">): string {
  if (has(row.srcKind)) return String(row.srcKind);
  const w = row.word ?? "";
  const hangul = /[가-힣]/.test(w);
  const latin = /[A-Za-z]/.test(w);
  const digit = /\d/.test(w);
  if (hangul && !latin && !digit) return "모르는 낱말";
  if (latin && !hangul && !digit) return "모르는 낱말(영문)";
  return "모르는 낱말(섞임)";
}

/** 유추 결과(G-106) — 대체·동의어는 「→ 대표」, 그 밖은 「용어명 · 약어」. 확정 값이 있으면 확정 값. */
export function aiResultText(row: CandRow): string {
  const action = row.fixAction ?? row.aiAction;
  const name = row.fixTermName ?? row.aiTermName;
  const abbr = row.fixAbbr ?? row.aiAbbr;
  if (!has(name) && !has(abbr)) return "—";
  const body = [name, abbr].filter(has).join(" · ");
  return action === "ALIAS" || action === "SYNONYM" ? `→ ${body}` : body;
}

/** 검사 칸(G-108) — 유추 실패가 먼저, 다음은 서버 검사(글 또는 목록: 걸린 것만, 없으면 「통과」). */
export function rowChecksText(row: Pick<CandRow, "inferErr" | "checks">): string {
  if (has(row.inferErr)) return `유추 실패: ${row.inferErr}`;
  const c = row.checks;
  if (typeof c === "string") return c || "—";
  if (Array.isArray(c)) return checksSummary(c);
  return "—";
}

/** 검사 목록 한 줄 — 걸린 것만 잇고, 모두 통과면 「통과」. 목록이 비면 「—」. */
export function checksSummary(checks: readonly CandCheck[] | null | undefined): string {
  const list = checks ?? [];
  if (list.length === 0) return "—";
  const bad = list.filter(isFailedCheck).map((c) => c.message || c.code || "");
  return bad.length > 0 ? bad.filter(Boolean).join(" · ") : "통과";
}

/** 걸린 검사 — ok=false, 또는 ok 없이 수준(ERROR·WARN)이 있는 유추 값 검사. */
export function isFailedCheck(c: CandCheck): boolean {
  if (c.ok === false) return true;
  if (c.ok === true) return false;
  return typeof c.level === "string" && c.level !== "" && c.level.toUpperCase() !== "INFO";
}

/** 상세 검사 — candView 검사 + 유추 값 검사(AI_JSON.checks). 같은 코드·글은 한 번만. */
export function mergeChecks(view: readonly CandCheck[] | null | undefined, ai: readonly CandCheck[] | null | undefined): CandCheck[] {
  const out: CandCheck[] = [];
  const seen = new Set<string>();
  for (const c of [...(view ?? []), ...(ai ?? [])]) {
    const k = `${c.code ?? ""}|${c.message ?? ""}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(c);
  }
  return out;
}

/** 목록 그리드 한 행 — 열 키는 시안 열(word·srcKind·srcText·candStat·action·aiResult·confidence·checks)과 옛 약어·주변 말(abbrHint·wordContext). */
export function toListRow(row: CandRow): Record<string, unknown> {
  return {
    candId: row.candId,
    word: row.word,
    hasHint: row.hasHint === true || has(row.hint),
    srcKind: srcKindText(row),
    abbrHint: has(row.abbrHint) ? `${String(row.abbrHint)}${HINT_MARK[hintKindOf(row.abbrHintKind)]}` : "",
    abbrHintTip: has(row.abbrHint)
      ? hintKindOf(row.abbrHintKind) === "MANUAL"
        ? `${HINT_TIP.MANUAL} ${String(row.abbrHint)}`
        : `${HINT_TIP[hintKindOf(row.abbrHintKind)]} ${String(row.abbrHint)} · ${num(row.abbrHintRows)}행`
      : null,
    wordContext: has(row.wordContext) ? String(row.wordContext) : "",
    srcText: `${num(row.srcDescCnt ?? row.srcColCnt)} · ${num(row.srcRowCnt)}`,
    candStat: row.stat ?? null,
    action: actionLabel(row.fixAction ?? row.aiAction),
    aiResult: aiResultText(row),
    confidence: confLabel(row.aiConfidence),
    checks: rowChecksText(row),
  };
}

// ── 상세 초안 ──────────────────────────────────────────────────────────────

/** 구성 약어 → 「SHT + CNT」. */
export function partsText(v: CandAiFields["partAbbrs"]): string {
  if (Array.isArray(v)) return v.filter(has).join(" + ");
  if (typeof v === "string") return parseParts(v).join(" + ");
  return "";
}

/** 「SHT + CNT」·「SHT_CNT」·「SHT, CNT」 → ["SHT","CNT"]. 단일 약어에는 `_` 가 없다(XV-103). */
export function parseParts(text: string): string[] {
  return text
    .split(/[\s,+_]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
}

/** 별칭·동의어 값 → 말 목록. 배열·쉼표 글 모두 받고 다듬는다(겹친 말은 한 번). */
export function surfaceList(v: unknown): string[] {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    for (const p of item.split(/[,，]/)) {
      const t = p.trim();
      const k = t.toUpperCase();
      if (t === "" || seen.has(k)) continue;
      seen.add(k);
      out.push(t);
    }
  }
  return out;
}

function fieldText(f: CandAiFields | null | undefined, key: CandTextKey): string {
  if (!f) return "";
  if (key === "partAbbrs") return partsText(f.partAbbrs);
  if (key === "parts") return splitPartsOf(f.parts).join(" / ");
  const v = f[key];
  return v === null || v === undefined ? "" : String(v);
}

const TEXT_KEYS: readonly CandTextKey[] = ["action", "termName", "engAbbr", "engName", "definition", "repTermId", "partAbbrs", "parts"];
const LIST_KEYS: readonly CandListKey[] = ["aliases", "synonyms"];

export function isListKey(k: CandEditKey | "sysUse"): k is CandListKey {
  return k === "aliases" || k === "synonyms";
}

function fixHas(fix: CandAiFields | null | undefined, key: CandEditKey): boolean {
  if (!fix) return false;
  const v = fix[key];
  return Array.isArray(v) ? v.length > 0 : has(v);
}

/** 확정 칸 첫 값 — 확정 값이 있으면 그 값, 없으면 유추 값(시안: 유추 값을 옆 칸에 미리 채움). 확정 값이 저장됐으면 비어 있는 목록도 확정 값이다. */
export function initialDraft(ai: CandAiFields | null | undefined, fix: CandAiFields | null | undefined): CandDraft {
  const out = {} as CandDraft;
  for (const k of TEXT_KEYS) out[k] = fixHas(fix, k) ? fieldText(fix, k) : fieldText(ai, k);
  // 저장한 확정 값의 목록은 비어 있어도 사람이 정한 값이다. 칸이 없는 옛 확정 값이면 유추 값을 쓴다.
  for (const k of LIST_KEYS) out[k] = fix != null && has(fix.action) && Array.isArray(fix[k]) ? surfaceList(fix[k]) : surfaceList(ai?.[k]);
  // 대표가 확인함 대상이면 「cand:대상 ID」(대표 용어 칸이 같은 칸으로 고른다)
  if (fix != null && has(fix.action) && fix.repCandId != null) out.repTermId = repCandValue(fix.repCandId);
  return out;
}

/** 대표 칸 값 머리 — 확인함 대상(등록 전 용어)을 사전 용어 ID 와 가른다. */
export const REP_CAND_PREFIX = "cand:";

export function repCandValue(candId: number | string): string {
  return `${REP_CAND_PREFIX}${candId}`;
}

/** 대표 칸 값이 확인함 대상이면 그 대상 ID, 아니면 null. */
export function repCandIdOf(v: string | null | undefined): number | null {
  if (!v || !v.startsWith(REP_CAND_PREFIX)) return null;
  const n = Number(v.slice(REP_CAND_PREFIX.length));
  return Number.isFinite(n) ? n : null;
}

/** 유추에 같이 보낼 조치 — 사람이 조치를 합성어로 바꿨거나, 앞서 합성어로 정하고 유추한 대상이면 합성어. 아니면 LLM 이 고른다. */
export function inferFixAction(draft: CandDraft, ai: CandAiFields | null | undefined): InferFixAction | undefined {
  return draft.action === "COMPOUND" && (ai?.action !== "COMPOUND" || ai.fixAction === "COMPOUND") ? "COMPOUND" : undefined;
}

/** 유추 값 칸 글. 별칭·동의어는 「어닐링, 풀림」. */
export function aiText(ai: CandAiFields | null | undefined, key: CandEditKey): string {
  if (isListKey(key)) return surfaceList(ai?.[key]).join(", ");
  return fieldText(ai, key);
}

const keySet = (list: readonly string[]) => new Set(list.map((s) => s.trim().toUpperCase()).filter(Boolean));

/** 사람이 고친 칸 — 확정 칸 값이 유추 값과 다르다. 앞뒤 빈칸·약어 대소문자·구성 약어 구분 글자, 별칭·동의어 순서·대소문자는 같은 값으로 본다. */
export function editedKeys(draft: CandDraft, ai: CandAiFields | null | undefined): Set<CandEditKey> {
  const out = new Set<CandEditKey>();
  for (const k of TEXT_KEYS) {
    const a = fieldText(ai, k).trim();
    const d = draft[k].trim();
    const same =
      k === "partAbbrs"
        ? parseParts(a).join("+") === parseParts(d).join("+")
        : k === "parts"
          ? splitPartsOf(a).join("/") === splitPartsOf(d).join("/")
          : k === "engAbbr"
            ? a.toUpperCase() === d.toUpperCase()
            : a === d;
    if (!same) out.add(k);
  }
  for (const k of LIST_KEYS) {
    const a = keySet(surfaceList(ai?.[k]));
    const d = keySet(draft[k]);
    if (a.size !== d.size || [...a].some((x) => !d.has(x))) out.add(k);
  }
  return out;
}

const nul = (s: string) => (s.trim() === "" ? null : s.trim());

/** 초안 → `candSave` 확정 값. */
export function draftToFix(d: CandDraft): CandFixPayload {
  const rep = Number(d.repTermId);
  const repCandId = repCandIdOf(d.repTermId);
  return {
    action: nul(d.action),
    termName: nul(d.termName),
    engAbbr: d.engAbbr.trim() === "" ? null : d.engAbbr.trim().toUpperCase(),
    engName: nul(d.engName),
    definition: nul(d.definition),
    aliases: surfaceList(d.aliases),
    synonyms: surfaceList(d.synonyms),
    repTermId: repCandId == null && d.repTermId.trim() !== "" && Number.isFinite(rep) ? rep : null,
    repCandId,
    partAbbrs: parseParts(d.partAbbrs),
    parts: d.action === "SPLIT" ? splitPartsOf(d.parts) : [],
  };
}

/** 나누기 조각 — 목록 또는 「전주문 / 칼라」 글(나누기 창 글도). 빈칸을 떼고 빈 조각은 뺀다. */
export function splitPartsOf(v: readonly string[] | string | null | undefined): string[] {
  const list = Array.isArray(v) ? v : typeof v === "string" ? v.split("/") : [];
  return list.map((x) => String(x).replace(/\s+/g, "")).filter((x) => x !== "");
}

/** 대표 용어 칸 글 — 이름이 있으면 「케미컬 (CHM)」, KURE 에서 찾으면 그 이름, 아니면 「용어 #12」. */
export function repTermText(id: string | number | null | undefined, kure: readonly KureRow[], name?: string | null): string {
  if (id === null || id === undefined || String(id).trim() === "") return "";
  if (has(name)) return String(name);
  const cand = repCandIdOf(String(id));
  if (cand != null) {
    const c = kure.find((r) => r.candId === cand);
    return c ? `${kureLabel(c)} · 확인함` : `확인함 대상 #${cand}`;
  }
  const k = kure.find((r) => r.termId != null && String(r.termId) === String(id));
  return k ? kureLabel(k) : `용어 #${id}`;
}

/** KURE 행 대표 칸 값 — 사전 용어는 ID, 확인함 대상은 「cand:ID」. */
export function kureRepValue(k: Pick<KureRow, "termId" | "candId">): string {
  return k.termId == null && k.candId != null ? repCandValue(k.candId) : String(k.termId);
}

export function kureLabel(k: Pick<KureRow, "termName" | "abbr">): string {
  return has(k.abbr) ? `${k.termName} (${k.abbr})` : k.termName;
}

/** 사전 찾기 행 이름 — 「발주 (PORD)」. */
export function lookupLabel(r: Pick<TermLookupRow, "termName" | "engAbbr">): string {
  return has(r.engAbbr) ? `${r.termName} (${r.engAbbr})` : r.termName;
}

/**
 * 대표 용어 선택지 — KURE 후보 먼저, 사전 찾기 결과(겹침 빼고), 지금 값(목록에 없으면 맨 앞). `found` 는 사전 찾기 결과와 전에 고른 용어
 * 이름(KURE 밖)을 함께 넣는다.
 */
export function repTermOptions(
  kure: readonly KureRow[],
  current: string,
  currentName?: string | null,
  found: readonly TermLookupRow[] = [],
): Array<{ value: string; label: string }> {
  const opts = kure.map((k) => ({ value: kureRepValue(k), label: k.provisional ? `${kureLabel(k)} · 확인함` : kureLabel(k) }));
  for (const r of found) {
    const v = String(r.termId);
    if (!opts.some((o) => o.value === v)) opts.push({ value: v, label: `${lookupLabel(r)} · 사전` });
  }
  if (current.trim() !== "" && !opts.some((o) => o.value === current)) opts.unshift({ value: current, label: repTermText(current, kure, currentName) });
  return opts;
}

/** KURE 행 진하게 — 점수가 기준(지금 모델의 wordNear, KURE-v1 0.65) 이상이고 근거가 「글자」 가 아닐 때(근거가 없으면 점수만 본다). */
export function isStrongKure(row: { score?: unknown; reason?: unknown }, threshold: number): boolean {
  if (typeof row.score !== "number" || row.score < threshold) return false;
  return typeof row.reason !== "string" || !row.reason.startsWith("글자");
}

/** 사용 시스템 — 걸린 기존 컬럼의 원천 시스템(겹침 없이). */
export function sysUseText(sources: readonly CandSource[] | null | undefined): string {
  const set = new Set((sources ?? []).map((s) => s.srcSys).filter((s): s is string => has(s)));
  return [...set].join(" · ");
}

/** 근거 표 한 행 — 설명 | 기존 컬럼명 | 사용 테이블(소유자·테이블) · 원천 시스템. */
export interface EvidenceRow {
  desc: string;
  columnName: string;
  tables: Array<{ owner: string; tableName: string; lgcColId?: number }>;
  srcSys: string[];
  /** 설명 안 낱말 자리 [시작, 끝) — 서버 묶음이 줄 때만. */
  wordAt: [number, number] | null;
  /** 그 행 컬럼명의 낱말 단서 조각 자리(`_` 로 나눈 빈 아닌 조각 순번) — 서버 묶음이 줄 때만. */
  hintAt: number[];
  /** 그 행 낱말 단서 종류 — 서버 묶음이 줄 때만. */
  hintKind: CandHintKind | null;
  /** 직접 맞추기 처음 값 — 서버 묶음이 줄 때만(없으면 빈 목록, 맞추기 불가). */
  parts: CandAlignPart[];
  /** 사람이 직접 맞춘 행. */
  aligned: boolean;
}

/**
 * 근거 표 — 서버 묶음(`candView.sourceGroups`)이 있으면 그대로, 없으면 걸린 컬럼(`sources`)을 (설명, 기존 컬럼명)으로 묶어
 * 사용 테이블·원천 시스템을 모은다(겹침 뺌).
 */
export function evidenceRows(
  sources: readonly CandSource[] | null | undefined,
  groups?: readonly CandSourceGroup[] | null,
): EvidenceRow[] {
  if (groups && groups.length > 0) {
    return groups.map((g) => {
      // 서버 자리(wordAt)는 다듬기 전 설명 기준 — 앞 빈칸을 뗀 만큼 당긴다
      const raw = g.comment ?? "";
      const lead = raw.length - raw.trimStart().length;
      return {
        desc: raw.trim(),
        columnName: (g.columnName ?? "").trim(),
        tables: (g.tables ?? []).filter((t) => has(t?.tableName)).map((t) => ({
          owner: (t.owner ?? "").trim(),
          tableName: String(t.tableName).trim(),
          ...(typeof t.lgcColId === "number" ? { lgcColId: t.lgcColId } : {}),
        })),
        srcSys: (g.srcSys ?? []).filter(has).map(String),
        wordAt: Array.isArray(g.wordAt) && g.wordAt.length === 2 ? [Number(g.wordAt[0]) - lead, Number(g.wordAt[1]) - lead] : null,
        hintAt: (g.hintAt ?? []).map(Number).filter((n) => Number.isInteger(n) && n >= 0),
        hintKind: g.hintKind ?? null,
        parts: (g.parts ?? []).filter((p) => has(p?.surface)).map((p) => ({ surface: p.surface, abbr: p.abbr ?? null, at: (p.at ?? []).map(Number) })),
        aligned: g.aligned === true,
      };
    });
  }
  const out: EvidenceRow[] = [];
  const byKey = new Map<string, EvidenceRow>();
  for (const s of sources ?? []) {
    const desc = (s.cleanCmt ?? s.comments ?? "").trim();
    const col = (s.columnName ?? "").trim();
    if (desc === "" && col === "") continue;
    const k = `${desc}\u0000${col}`;
    let row = byKey.get(k);
    if (!row) {
      row = { desc, columnName: col, tables: [], srcSys: [], wordAt: null, hintAt: [], hintKind: null, parts: [], aligned: false };
      byKey.set(k, row);
      out.push(row);
    }
    const t = (s.tableName ?? "").trim();
    const o = (s.owner ?? "").trim();
    if (t !== "" && !row.tables.some((x) => x.tableName === t && x.owner === o)) row.tables.push({ owner: o, tableName: t });
    const sys = (s.srcSys ?? "").trim();
    if (sys !== "" && !row.srcSys.includes(sys)) row.srcSys.push(sys);
  }
  return out;
}

// ── 옛 약어 단서·강조 ─────────────────────────────────────────────────────

/** 종류 — 없으면 자리 맞춤(옛 서버 응답). */
export function hintKindOf(k: CandHintKind | string | null | undefined): CandHintKind {
  return k === "MATCHES_TERM" || k === "LEFTOVER" || k === "MANUAL" ? k : "ALIGNED";
}

/** 목록 「옛 약어」 칸 표지 — 등록 약어와 같음 ✓, 자리 불확실 ?. */
const HINT_MARK: Record<CandHintKind, string> = { ALIGNED: "", MATCHES_TERM: " ✓", LEFTOVER: " ?", MANUAL: " ✎" };
/** 목록 「옛 약어」 툴팁 앞말. */
const HINT_TIP: Record<CandHintKind, string> = {
  ALIGNED: "기존 컬럼명 조각",
  MATCHES_TERM: "등록 약어와 같은 조각",
  LEFTOVER: "남은 조각(자리 불확실)",
  MANUAL: "사람이 정한 옛 약어",
};

/** 단서 칩 글 — 「SLV · 18행」, 등록 약어와 같으면 「FIN ✓ · 256행」. */
export function abbrHintLabel(h: CandAbbrHint): string {
  return `${h.abbr}${hintKindOf(h.kind) === "LEFTOVER" ? "" : HINT_MARK[hintKindOf(h.kind)]} · ${num(h.rows)}행`;
}

/** 단서 칩 모습 — 자리 맞춤은 보통, 등록 약어와 같음은 초록, 남은 조각은 흐리게. */
export function abbrHintTone(h: CandAbbrHint): { tone: "neutral" | "success"; variant: "outline" | "soft" } {
  const k = hintKindOf(h.kind);
  return k === "MATCHES_TERM" ? { tone: "success", variant: "outline" } : k === "LEFTOVER" ? { tone: "neutral", variant: "soft" } : { tone: "neutral", variant: "outline" };
}

/** 단서 칩 툴팁 — 종류 설명(자리 맞춤이 아니면)과 예 기존 컬럼명 줄마다. */
export function abbrHintTitle(h: CandAbbrHint): string {
  const k = hintKindOf(h.kind);
  const head = k === "MATCHES_TERM" ? "등록 약어와 같음" : k === "LEFTOVER" ? "자리 불확실 — 다른 낱말 조각일 수 있음" : k === "MANUAL" ? HINT_TIP.MANUAL : "";
  const s = (h.samples ?? []).filter(has).map(String);
  const body = s.length > 0 ? `예 기존 컬럼명\n${s.join("\n")}` : "";
  return [head, body].filter((x) => x !== "").join("\n");
}

/**
 * 기존 컬럼명 조각 — `_` 로 나눠 그 행 낱말 단서 조각(`hint`: 자리 맞춤·등록 약어와 같음, `unsure`: 자리 불확실)·나머지(`plain`)로 표시.
 * 밑줄은 `sep`. 자리(`at`)는 `_` 로 나눈 빈 아닌 조각 순번(0부터).
 */
export interface ColumnPiece {
  text: string;
  kind: "hint" | "unsure" | "plain" | "sep";
}

export function columnPieces(columnName: string, at: readonly number[], kind: CandHintKind | null | undefined): ColumnPiece[] {
  if (!columnName) return [];
  const set = new Set(at);
  const mark: ColumnPiece["kind"] = kind === "LEFTOVER" ? "unsure" : "hint";
  const out: ColumnPiece[] = [];
  let i = 0;
  columnName.split(/(_+)/).forEach((p) => {
    if (p === "") return;
    if (/^_+$/.test(p)) {
      out.push({ text: p, kind: "sep" });
      return;
    }
    out.push({ text: p, kind: kind && set.has(i) ? mark : "plain" });
    i += 1;
  });
  return out;
}

/** 사용 테이블 칸 — 보일 이름 n개, 남은 수, 전체 목록 글(툴팁, 「소유자.테이블」 줄마다). */
export function evidenceTables(row: EvidenceRow, shown: number): { shown: EvidenceRow["tables"]; rest: number; title: string } {
  return {
    shown: row.tables.slice(0, shown),
    rest: Math.max(0, row.tables.length - shown),
    title: row.tables.map((t) => (t.owner ? `${t.owner}.${t.tableName}` : t.tableName)).join("\n"),
  };
}

// ── 직접 맞추기(2026-12-23) ───────────────────────────────────────────────

/** 맞추기 초안 — 설명 글자, 나눈 자리(글자 순번 앞, 오름차순), 조각 순번 → 낱말 순번(없으면 남은 조각). */
export interface AlignDraft {
  text: string;
  cuts: number[];
  at: Record<number, number>;
}

export function alignDraftOf(parts: readonly CandAlignPart[]): AlignDraft {
  const cuts: number[] = [];
  const at: Record<number, number> = {};
  let text = "";
  parts.forEach((p, i) => {
    if (i > 0) cuts.push([...text].length);
    text += p.surface;
    p.at.forEach((n) => (at[n] = i));
  });
  return { text, cuts, at };
}

/** 나눈 낱말 글. */
export function alignWords(d: AlignDraft): string[] {
  const chars = [...d.text];
  const edges = [0, ...d.cuts, chars.length];
  return edges.slice(1).map((e, i) => chars.slice(edges[i], e).join(""));
}

/** 글자 사이를 나누거나 잇는다. 나누면 그 낱말의 조각은 앞 낱말에 남고, 이으면 두 낱말의 조각을 모은다. */
export function alignToggleCut(d: AlignDraft, pos: number): AlignDraft {
  if (pos <= 0 || pos >= [...d.text].length) return d;
  const on = d.cuts.includes(pos);
  const cuts = on ? d.cuts.filter((c) => c !== pos) : [...d.cuts, pos].sort((a, b) => a - b);
  // 나누거나 이은 자리의 앞 낱말 순번 — 그 뒤 낱말만 한 칸씩 밀거나 당긴다
  const left = d.cuts.filter((c) => c < pos).length;
  const at: Record<number, number> = {};
  for (const [piece, w] of Object.entries(d.at)) at[Number(piece)] = w > left ? w + (on ? -1 : 1) : w;
  return { ...d, cuts, at };
}

/** 조각을 낱말에 넣는다. word 가 null 이면 남은 조각으로 뺀다. 조각 하나는 한 낱말에만 든다. */
export function alignPlace(d: AlignDraft, piece: number, word: number | null): AlignDraft {
  const at = { ...d.at };
  if (word == null) delete at[piece];
  else at[piece] = word;
  return { ...d, at };
}

/** 저장할 모양 — 낱말 순서대로, 조각은 오름차순. */
export function alignPartsOf(d: AlignDraft): CandAlignPart[] {
  return alignWords(d).map((surface, i) => ({
    surface,
    at: Object.keys(d.at).map(Number).filter((n) => d.at[n] === i).sort((a, b) => a - b),
  }));
}

/** 기존 컬럼명 조각 — `_` 로 나눈 빈 아닌 조각(서버 자리 번호와 같은 순번). */
export function columnPartList(columnName: string): string[] {
  return columnName.split("_").filter((p) => p !== "");
}

/** 근거 행 표지 — 직접 맞춤·자리 불확실·자동 맞춤. 단서가 없으면 null. */
export function evidenceMark(row: Pick<EvidenceRow, "aligned" | "hintKind">): { label: string; tone: "primary" | "warning" | "neutral" } | null {
  if (row.aligned) return { label: "직접 맞춤 ✎", tone: "primary" };
  if (row.hintKind === "LEFTOVER") return { label: "자리 불확실", tone: "warning" };
  return row.hintKind ? { label: "자동 맞춤", tone: "neutral" } : null;
}

/** 직접 맞추기 저장 알림. */
export function alignDoneMessage(word: string, r: CandAlignResult, cleared: boolean): string {
  const n = (r.changed ?? 0).toLocaleString();
  const head = cleared ? `직접 맞춤 ${n}행을 지우고 자동으로 다시 맞췄습니다.` : `직접 맞춤을 ${n}행에 저장했습니다.`;
  const born = (r.newCands ?? 0) > 0 ? ` 새 용어 대상 ${(r.newCands ?? 0).toLocaleString()}건.` : "";
  return `${head}${born}${r.left === 0 ? ` 「${word}」에 걸린 행이 없습니다. [삭제]로 정리하세요.` : ""}`;
}

/** [재분해 n] 단추 글. */
export function resplitLabel(n: number): string {
  return n > 0 ? `재분해 ${n.toLocaleString()}` : "재분해";
}

/** 유추 시작 알림 — 넣은 수, 뺀 수, 다시 분해하니 걸린 행이 없어진 낱말(5개까지). */
export function inferStartMessage(r: InferStartResult): { message: string; started: boolean } {
  const skipped = r.skipped ?? 0;
  const cleared = r.cleared ?? [];
  const skipNote = skipped > 0 ? ` 유추할 수 없는 상태라 뺀 대상 ${skipped.toLocaleString()}건.` : "";
  const more = cleared.length > 5 ? ` 외 ${(cleared.length - 5).toLocaleString()}건` : "";
  const clearNote = cleared.length > 0 ? ` 다시 분해하니 걸린 행이 없어 뺀 낱말: ${cleared.slice(0, 5).map((w) => `「${w}」`).join(", ")}${more}.` : "";
  if (r.queued === 0) return { message: `유추할 대상이 없습니다.${skipNote}${clearNote}`, started: false };
  return { message: `유추를 시작했습니다.${typeof r.queued === "number" ? ` 대상 ${r.queued.toLocaleString()}건.` : ""}${skipNote}${clearNote}`, started: true };
}

/** 신뢰도 표지 — H·M·L → 상·중·하와 색. 없으면 null. */
export function confBadge(c: string | null | undefined): { label: string; tone: "success" | "warning" | "danger" | "neutral" } | null {
  if (!has(c)) return null;
  const k = String(c).toUpperCase();
  if (k === "H") return { label: "상", tone: "success" };
  if (k === "M") return { label: "중", tone: "warning" };
  if (k === "L") return { label: "하", tone: "danger" };
  return { label: String(c), tone: "neutral" };
}

/**
 * [별칭으로 등록] 으로 이미 넣은 용어 — 상태가 등록 끝이고, 확정 조치가 별칭(또는 확정 값 없음)이고, 그 용어가 KURE 후보에 있을 때.
 * [확인함 일괄 등록] 으로 새 용어·합성어를 등록한 대상(확정 조치가 있음)은 KURE 가 그 새 용어를 돌려줘도 [등록 취소] 를 보이지 않는다.
 */
export function aliasTermIdOf(
  stat: string | null | undefined,
  termId: number | null | undefined,
  kure: readonly KureRow[],
  action?: string | null,
): number | null {
  if (stat !== "REGISTERED" || termId == null) return null;
  if (action && action !== "ALIAS") return null;
  return kure.some((k) => k.termId === termId) ? termId : null;
}

// ── 유추 작업 ──────────────────────────────────────────────────────────────

/** 「유추 중 3/10 · 지금 「수요가」 · 실패 1」. */
export function inferProgressText(s: Pick<InferStatus, "done" | "left" | "failed" | "current">): string {
  const parts = [`유추 중 ${s.done.toLocaleString()}/${(s.done + s.left).toLocaleString()}`];
  if (has(s.current)) parts.push(`지금 「${s.current}」`);
  if (s.failed > 0) parts.push(`실패 ${s.failed.toLocaleString()}`);
  return parts.join(" · ");
}

/** 모델 고르기 선택지 — 기본 모델에 「(기본)」. 이름과 모델 이름이 다르면 둘 다 보인다. */
export function modelOptions(models: readonly InferModel[]): Array<{ value: string; label: string }> {
  return models.map((m) => {
    const name = m.label && m.label !== m.model ? `${m.label} · ${m.model}` : m.model || m.id;
    return { value: m.id, label: m.isDefault ? `${name} (기본)` : name };
  });
}

/** 고른 모델 ID — 고른 값이 목록에 있으면 그 값, 아니면 기본 모델(목록이 비면 null, 서버 기본). */
export function pickModelId(chosen: string | null | undefined, s: Pick<InferStatus, "models" | "defaultModel"> | null | undefined): string | null {
  const models = s?.models ?? [];
  if (models.length === 0) return null;
  if (chosen && models.some((m) => m.id === chosen)) return chosen;
  return s?.defaultModel && models.some((m) => m.id === s.defaultModel) ? s.defaultModel : (models.find((m) => m.isDefault)?.id ?? models[0].id);
}

/** 다음 상태 조회까지 기다릴 시간 — 도는 동안만. 끝났으면 null. */
export function nextPollDelay(s: Pick<InferStatus, "running">, pollMs: number): number | null {
  return s.running ? pollMs : null;
}

/** 유추 끝 알림. */
export function inferDoneText(s: Pick<InferStatus, "done" | "failed">): string {
  const failed = s.failed > 0 ? ` 실패 ${s.failed.toLocaleString()}건은 「유추 전」으로 남았습니다.` : "";
  return `유추를 마쳤습니다. 처리 ${s.done.toLocaleString()}건.${failed}`;
}

// ── 일괄 등록 ──────────────────────────────────────────────────────────────

/** 등록할 대상 — 체크한 행 중 확인함만. 체크가 없으면 null(확인함 전체). */
export function registerTargets(checked: readonly number[], rows: readonly CandRow[]): { ids: number[]; skipped: number } | null {
  if (checked.length === 0) return null;
  const set = new Set(checked);
  const picked = rows.filter((r) => set.has(r.candId));
  const ids = picked.filter((r) => r.stat === "CONFIRMED").map((r) => r.candId);
  return { ids, skipped: checked.length - ids.length };
}

/**
 * [삭제] 를 누를 수 있는가 — 걸린 행(제외 행 뺌)이 0 이고 등록 끝·나눔이 아닐 때. 서버도 같은 규칙으로 다시 본다.
 * 걸린 행이 있으면 지워도 다음 모으기·분해가 같은 낱말을 다시 만든다.
 */
export function canDeleteCand(stat: string | null | undefined, srcRowCnt: number | null | undefined): boolean {
  if (stat == null || stat === "REGISTERED" || stat === "SPLIT") return false;
  return (srcRowCnt ?? 0) === 0;
}

/** 상세 [삭제] 확인 글. */
export function deleteConfirmText(word: string): string {
  return `「${word}」 용어 대상을 지웁니다. 유추 값·확정 값도 지워집니다.`;
}

/** 목록 [선택 삭제 n] 확인 글 — 지울 수 없는 대상은 서버가 건너뛴다. */
export function deleteCheckedConfirmText(n: number): string {
  return `체크한 용어 대상 ${n.toLocaleString()}건을 지웁니다. 유추 값·확정 값도 지워집니다.\n걸린 행이 있거나 등록 끝·나눔인 대상은 건너뜁니다.`;
}

/** [선택 삭제 n] 단추 글. */
export function deleteCheckedLabel(n: number): string {
  return n > 0 ? `선택 삭제 ${n.toLocaleString()}` : "선택 삭제";
}

/** `candDelete` 결과 알림 — 지운 수, 건너뛴 대상과 까닭(5건까지, 나머지는 「외 n건」). */
export function deleteResultMessage(r: CandDeleteResult): string {
  const head = `용어 대상 ${r.deleted.length.toLocaleString()}건을 지웠습니다.`;
  if (r.skipped.length === 0) return head;
  const shown = r.skipped.slice(0, 5).map((s) => `「${s.word ?? `#${s.candId}`}」 ${s.reason ?? ""}`.trim());
  const more = r.skipped.length > 5 ? ` 외 ${(r.skipped.length - 5).toLocaleString()}건` : "";
  return `${head} 건너뜀 ${r.skipped.length.toLocaleString()}건: ${shown.join(", ")}${more}`;
}

/** 등록 결과 코드 — 겹침 검사(약어·용어명)로 멈춤. [겹쳐도 등록] 으로 다시 한다. */
export const REGISTER_DUP_CODE = "DUP";

/** 등록 결과 한 줄의 낱말 — 결과에 없으면 아는 행에서 찾는다. 등록한 줄은 넣은 별칭·동의어를 뒤에 붙인다. */
export function registerLines(
  items: readonly CandRegisterItem[],
  words: ReadonlyMap<number, string>,
): Array<{ candId: number; word: string; ok: boolean; message: string; dup: boolean }> {
  return items.map((it) => {
    const base = it.message ?? (it.ok ? "등록함" : "등록 못 함");
    const aliases = it.ok ? surfaceList(it.aliases) : [];
    const synonyms = it.ok ? surfaceList(it.synonyms) : [];
    const added = [aliases.length > 0 ? `별칭 ${aliases.join(", ")}` : null, synonyms.length > 0 ? `동의어 ${synonyms.join(", ")}` : null].filter(Boolean);
    return {
      candId: it.candId,
      word: it.word ?? words.get(it.candId) ?? `#${it.candId}`,
      ok: it.ok === true,
      dup: it.ok !== true && it.code === REGISTER_DUP_CODE,
      message: [added.length > 0 ? `${base} · ${added.join(" · ")}` : base, it.ok && it.wordInTerm ? it.wordInTerm : null, it.ok && it.wordFragment ? it.wordFragment : null]
        .filter(Boolean)
        .join(" · "),
    };
  });
}

// ── 추천 합성어 ────────────────────────────────────────────────────────────

/** 추천 합성어 그리드 한 행 — 열 키는 시안 열(word·current·legacyGroup·suggest·reSplit). */
export function toCompoundRow(r: CompoundSuggest): Record<string, unknown> {
  const hit = r.hitRows ?? 0;
  const total = r.totalRows ?? 0;
  const pct = total > 0 ? Math.round((hit / total) * 100) : 0;
  const parts = Array.isArray(r.parts)
    ? r.parts.map((p) => (has(p.abbr) ? `${p.termName ?? ""}(${p.abbr})` : (p.termName ?? ""))).filter(Boolean).join(" + ")
    : (r.parts ?? "");
  return {
    word: r.word,
    abbrGroup: r.abbrGroup,
    current: r.current ?? (has(r.existingTermName) ? `「${r.existingTermName}」 별칭` : "—"),
    legacyGroup: total > 0 ? `${r.abbrGroup} — ${total.toLocaleString()}행 중 ${hit.toLocaleString()}행(${pct}%)` : r.abbrGroup,
    suggest: parts ? `${r.word} = ${parts} → ${r.abbrGroup}` : `${r.word} → ${r.abbrGroup}`,
    reSplit: typeof r.descCnt === "number" ? `「${r.word}」가 든 설명 ${r.descCnt.toLocaleString()}종 다시 분해` : `「${r.word}」가 든 설명 다시 분해`,
  };
}

/** 약어 묶음 검사 — 대문자·숫자 조각 둘 이상을 `_` 로 잇는다. */
export function isAbbrGroup(s: string): boolean {
  return /^[A-Z0-9]+(_[A-Z0-9]+)+$/.test(s.trim().toUpperCase());
}

// ── 모르는 낱말 모으기(candCollect) ────────────────────────────────────────

/** 모으기 누계. */
export interface CollectTally {
  processed: number;
  remaining: number | null;
  added: number;
  stopped: boolean;
}

/** 한 번에 끝나지 않을 때 부를 최대 횟수 — 서버가 done 을 주지 않아도 끝없이 돌지 않게 한다. */
export const COLLECT_MAX_ROUNDS = 10_000;

/**
 * `candCollect` 를 done 까지 부른다. 탭 ① 의 `runUntilDone` 과 달리 processed 가 없는 응답도 받는다(계약은 `{done, ...}`).
 * processed 를 줬는데 0 이고 done 이 아니면 같은 자리를 도는 것이므로 멈춘다.
 */
export async function collectUntilDone(
  step: (restart: boolean) => Promise<{ done?: boolean; processed?: number; remaining?: number; added?: number; newCands?: number }>,
  onStep: (t: CollectTally) => void,
  shouldStop: () => boolean = () => false,
  maxRounds: number = COLLECT_MAX_ROUNDS,
): Promise<CollectTally> {
  const t: CollectTally = { processed: 0, remaining: null, added: 0, stopped: false };
  for (let round = 0; ; round += 1) {
    if (shouldStop()) return { ...t, stopped: true };
    if (round >= maxRounds) throw new Error(`모르는 낱말 모으기가 ${maxRounds.toLocaleString()}번 안에 끝나지 않았습니다.`);
    const r = await step(round === 0);
    t.processed += r.processed ?? 0;
    t.remaining = typeof r.remaining === "number" ? r.remaining : t.remaining;
    t.added += r.added ?? r.newCands ?? 0;
    onStep({ ...t });
    if (r.done) return { ...t };
    if (r.processed === 0) throw new Error(`서버가 더 처리하지 않습니다(남은 ${(r.remaining ?? 0).toLocaleString()}건). 잠시 뒤 다시 실행하세요.`);
  }
}

/** 모으기 진행 글. */
export function collectProgressText(t: Pick<CollectTally, "processed" | "remaining" | "added">): string {
  const left = t.remaining != null ? ` · 남은 ${t.remaining.toLocaleString()}` : "";
  return `모르는 낱말 모으는 중 — 처리 ${t.processed.toLocaleString()}${left} · 새 대상 ${t.added.toLocaleString()}`;
}

// ── 서버 행 펴기 ───────────────────────────────────────────────────────────

/** JSON 글 → 객체. 깨졌으면 null. */
export function parseJsonObject(text: string | null | undefined): Record<string, unknown> | null {
  if (!text) return null;
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/** 목록 행 — 서버가 유추·확정 값을 JSON 글(aiJson·fixJson)로만 주면 칸으로 편다. 이미 있는 칸은 그대로 둔다. */
export function normalizeCandRow(row: CandRow): CandRow {
  const ai = parseJsonObject(row.aiJson);
  const fix = parseJsonObject(row.fixJson);
  if (!ai && !fix) return row;
  return {
    ...row,
    aiTermName: row.aiTermName ?? str(ai?.termName),
    aiAbbr: row.aiAbbr ?? str(ai?.engAbbr),
    aiAction: row.aiAction ?? str(ai?.action),
    aiConfidence: row.aiConfidence ?? str(ai?.confidence),
    fixTermName: row.fixTermName ?? str(fix?.termName),
    fixAbbr: row.fixAbbr ?? str(fix?.engAbbr),
    fixAction: row.fixAction ?? str(fix?.action),
  };
}

/** 상세 — ai·fix 가 없고 대상 행에 JSON 글만 있으면 편다. */
export function normalizeCandView(v: CandView): CandView {
  const cand = v.cand ? normalizeCandRow(v.cand) : v.cand;
  return {
    ...v,
    cand,
    ai: v.ai ?? (parseJsonObject(v.cand?.aiJson) as CandAiFields | null),
    fix: v.fix ?? (parseJsonObject(v.cand?.fixJson) as CandAiFields | null),
  };
}

/** 나누기 조각 검사 — 2개 이상, 이은 글자가 낱말과 같다(빈칸·대소문자 무시, 서버와 같음). 문제가 없으면 null. */
export function splitPartsCheck(word: string, parts: readonly string[]): string | null {
  if (parts.length < 2) return "조각을 2개 이상 「/」 로 나누세요.";
  const joined = parts.join("").toUpperCase();
  const w = word.replace(/\s+/g, "").toUpperCase();
  return joined === w ? null : `조각을 이은 글자가 낱말 「${word}」과 다릅니다.`;
}

/**
 * 낱말 바꾸기 창 글 → 새 낱말(「/」 로 나누고 빈칸을 뗀다, 빈 말·대소문자만 다른 말 뺌). 「누계량」 → [누계량], 「누계/량」 → [누계, 량].
 */
export function renameWordsOf(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of splitPartsOf(text)) {
    const k = p.toUpperCase();
    if (!seen.has(k)) {
      seen.add(k);
      out.push(p);
    }
  }
  return out;
}

/** 낱말 바꾸기 화면 검사 — 비었거나 지금 낱말 그대로면 안내(서버 검사는 미리 보기 `problem`). 문제가 없으면 null. */
export function renameWordsCheck(word: string, words: readonly string[]): string | null {
  if (words.length === 0) return "바꿀 낱말을 적으세요.";
  const w = word.replace(/\s+/g, "").toUpperCase();
  return words.some((x) => x.toUpperCase() === w) ? `지금 낱말 「${word}」 말고 바꿀 낱말을 적으세요.` : null;
}

/** 낱말로 자르기 끝 알림 — 다시 자른 행·새 용어 대상 수, 사전 용어인지. */
export function wordCutMessage(r: Pick<WordCutResult, "word" | "term" | "resplit" | "newCands">): string {
  const kind = r.term ? "사전 용어" : "용어 대상";
  return `「${r.word}」(${kind})로 ${r.resplit.toLocaleString()}행을 다시 잘랐습니다. 새 용어 대상 ${r.newCands.toLocaleString()}개.`;
}

/**
 * 참고 용어집 행으로 확정 값 채우기(2026-12-22) — 용어명·약어·영문명을 옮긴다. 조치가 새 용어·합성어가 아니면 새 용어로 바꾼다.
 * 약어는 대문자로, 영문명이 없으면 지금 값을 둔다. 정의·별칭·동의어는 그대로.
 */
export function refFillDraft(d: CandDraft, r: Pick<RefKureRow, "termName" | "abbr" | "engName">): CandDraft {
  const keepAction = d.action === "NEW_TERM" || d.action === "COMPOUND";
  return {
    ...d,
    action: keepAction ? d.action : "NEW_TERM",
    termName: r.termName,
    engAbbr: r.abbr ? r.abbr.trim().toUpperCase() : d.engAbbr,
    engName: r.engName?.trim() ? r.engName.trim() : d.engName,
  };
}
