/**
 * 합성어(D-172) 화면 계산 — 구성 용어 목록을 다루는 순수 함수. 규칙의 정본은 서버(TermCompoundSupport)다. 여기서는 입력 중 바로 보일
 * 값(자동 약어·영문명 채움·칩 이름)과 저장 전 선검사(동음이의어 의미 선택)만 한다.
 *
 * 합성어 = 다른 용어(구성 용어)를 차례로 이은 용어. 영문 약어는 구성 용어 약어를 `_` 로 이은 값이고 사람이 고치지 않는다(결정 10).
 * 예: 고객사 = 고객(CUS) + 업체(CMP) → CUS_CMP.
 */
import type { CompoundSuggestion, PartRef, SaveImpact, TermPart, TermRow } from "./types";

/** 단일어 약어에 `_` 를 넣었을 때 보이는 안내(결정 11). 서버가 새로 넣거나 바꾼 약어는 거부한다. */
export const SINGLE_ABBR_UNDERSCORE_WARNING =
  "단일어 약어에는 _ 를 넣지 않습니다. 여러 말을 이은 약어는 구성 용어를 지정해 합성어로 등록하세요.";

/** 합성어 약어 칸 안내(결정 10). */
export const DERIVED_ABBR_HINT = "구성 용어 약어를 _ 로 이어 자동으로 만듭니다.";

/** 구성 용어가 있을 때 영문명 칸 안내. */
export const PARTS_ENG_NAME_HINT = "구성 용어 영문명으로 채웁니다. 고칠 수 있습니다.";

/** 저장 경고 코드 — 약어가 바뀌어 이 용어를 쓰는 합성어 약어도 함께 바뀌었다(결정 14). */
export const COMPOUND_ABBR_CHANGED = "COMPOUND_ABBR_CHANGED";
export const COMPOUND_ABBR_CHANGED_MESSAGE = "이 용어를 쓰는 합성어 약어도 함께 바꿨습니다.";
/** 저장 경고 코드 — 이 용어를 쓰는 사전 컬럼 이름도 함께 바꿨다(D-174). */
export const COLUMNS_RENAMED = "COLUMNS_RENAMED";
export const COLUMNS_RENAMED_MESSAGE = "이 용어를 쓰는 사전 컬럼 이름도 함께 바꿨습니다.";

/** 구성 후보 출처 표시(결정 16). */
export const SUGGESTION_SOURCE_LABEL: Record<CompoundSuggestion["source"], string> = {
  NAME: "이름에서",
  ABBR: "약어에서",
  BOTH: "이름·약어",
};

/** [추가] 찾기 결과에 보일 최대 건수(검색어 조회는 서버 상한이 없다). */
export const PART_PICK_LIMIT = 50;

/** 영향 확인 창에 이름을 보일 컬럼 최대 건수 — 나머지는 「그 밖에 N건」. */
export const IMPACT_SHOWN_COLUMNS = 30;

/** 의미를 고른(용어가 정해진) 구성 용어인가. */
export function isResolved<T extends Pick<PartRef, "termId">>(part: T): part is T & { termId: number } {
  return part.termId != null;
}

/** 저장·확인 요청에 싣는 구성 용어 ID — 순서대로 쉼표로 잇는다. 의미를 아직 고르지 않은 조각은 뺀다. 비었으면 "". */
export function partsCsv(parts: readonly Pick<PartRef, "termId">[] | undefined): string {
  return (parts ?? [])
    .filter(isResolved)
    .map((p) => String(p.termId))
    .join(",");
}

/**
 * 구성 용어 약어를 대문자로 `_` 로 잇는다(결정 10, 서버와 같은 규칙). 구성 용어가 없거나, 하나라도 약어가 없으면(의미를 고르지 않은
 * 동음이의어 포함) null.
 */
export function deriveAbbr(parts: readonly Pick<PartRef, "engAbbr">[] | undefined): string | null {
  if (!parts || parts.length === 0) return null;
  const abbrs: string[] = [];
  for (const p of parts) {
    const a = p.engAbbr?.trim();
    if (!a) return null;
    abbrs.push(a.toUpperCase());
  }
  return abbrs.join("_");
}

/** 구성 용어 영문명을 빈칸으로 잇는다. 영문명이 없는 조각은 건너뛴다. */
export function partsEngName(parts: readonly Pick<PartRef, "engName">[] | undefined): string {
  return (parts ?? [])
    .map((p) => p.engName?.trim() ?? "")
    .filter(Boolean)
    .join(" ");
}

/**
 * 구성 용어가 바뀐 뒤의 영문명. 영문명이 비었거나 이전 구성으로 채운 값 그대로면 새 구성 영문명으로 바꾸고, 사람이 고친 값이면 그대로 둔다.
 * 새 구성에 영문명이 하나도 없으면(구성 용어를 모두 뺀 경우 포함) 그대로 둔다.
 */
export function nextEngName(
  current: string,
  prev: readonly Pick<PartRef, "engName">[],
  next: readonly Pick<PartRef, "engName">[],
): string {
  const fill = partsEngName(next);
  // 구성 용어를 모두 빼거나 채울 영문명이 없으면 그대로 둔다(단일어로 되돌려도 영문명은 남긴다).
  if (fill === "") return current;
  const filled = current.trim();
  if (filled !== "" && filled !== partsEngName(prev)) return current;
  return fill;
}

/** 칩·목록에 보일 구성 용어 이름 — 동음이의어면 의미 번호를 붙인다(결정 18). 예: 「작업 1」. */
export function partLabel(part: Pick<PartRef, "termName" | "senseNo" | "homonym">): string {
  return part.homonym && part.senseNo != null ? `${part.termName} ${part.senseNo}` : part.termName;
}

/** 목록 「구성」 칸 — 「고객 + 업체」. 단일어는 빈 글자. */
export function partsText(parts: readonly Pick<PartRef, "termName" | "senseNo" | "homonym">[] | undefined): string {
  return (parts ?? []).map(partLabel).join(" + ");
}

/** 용어 고르기 목록 한 줄 — 「이름 의미번호 (약어)」. 예: 「작업 1 (WK)」. */
export function senseLabel(ref: Pick<PartRef, "termName" | "senseNo" | "engAbbr">): string {
  const sense = ref.senseNo != null ? ` ${ref.senseNo}` : "";
  return `${ref.termName}${sense} (${ref.engAbbr?.trim() ? ref.engAbbr : "약어 없음"})`;
}

/** index 자리의 구성 용어를 delta 칸 옮긴다(새 배열). 범위를 벗어나면 그대로 돌려준다. */
export function movePart<T>(parts: readonly T[], index: number, delta: number): T[] {
  const to = index + delta;
  if (index < 0 || index >= parts.length || to < 0 || to >= parts.length || delta === 0) return parts as T[];
  const next = [...parts];
  const [moved] = next.splice(index, 1);
  next.splice(to, 0, moved);
  return next;
}

/** index 자리의 구성 용어를 뺀다(새 배열). */
export function removePart<T>(parts: readonly T[], index: number): T[] {
  return parts.filter((_, i) => i !== index);
}

/** 구성 용어를 at 자리(생략하면 끝)에 넣는다(새 배열). */
export function insertPart<T>(parts: readonly T[], part: T, at?: number): T[] {
  const i = at == null || at < 0 || at > parts.length ? parts.length : at;
  return [...parts.slice(0, i), part, ...parts.slice(i)];
}

/** 의미를 고르지 않은 동음이의어 조각의 의미를 정한다(새 배열). 그 자리의 이름과 후보 목록 위치는 그대로 둔다. */
export function resolvePart(parts: readonly TermPart[], index: number, chosen: PartRef): TermPart[] {
  return parts.map((p, i) => (i === index ? { ...p, ...chosen, candidates: p.candidates } : p));
}

/** 구성 후보를 폼 구성 용어로 바꾼다(결정 16 [이 구성 사용]). 입력 조각 글자(surface)는 버리고, 동음이의어 후보는 남긴다. */
export function partsFromSuggestion(s: CompoundSuggestion): TermPart[] {
  return s.parts.map((p) => ({
    termId: p.termId,
    termName: p.termName,
    senseNo: p.senseNo,
    engName: p.engName,
    engAbbr: p.engAbbr,
    compound: p.compound,
    homonym: p.homonym,
    ...(p.termId == null && p.candidates ? { candidates: p.candidates } : {}),
  }));
}

/** 의미를 아직 고르지 않은 첫 조각. 없으면 null. */
export function firstUnresolved<T extends Pick<PartRef, "termId">>(parts: readonly T[] | undefined): T | null {
  return (parts ?? []).find((p) => !isResolved(p)) ?? null;
}

/** 저장을 막는 문구 — 동음이의어 조각의 의미를 고르지 않았다(결정 18). */
export function unresolvedMessage(part: Pick<PartRef, "termName">): string {
  return `동음이의어 「${part.termName}」의 의미를 선택하세요.`;
}

/** 두 구성이 같은 용어를 같은 순서로 쓰는가. 의미를 고르지 않은 조각끼리는 이름이 같으면 같은 자리로 본다. */
export function sameParts(
  a: readonly Pick<PartRef, "termId" | "termName">[],
  b: readonly Pick<PartRef, "termId" | "termName">[],
): boolean {
  if (a.length !== b.length) return false;
  return a.every((p, i) => {
    const q = b[i];
    if (!q) return false;
    return p.termId == null ? q.termId == null && p.termName === q.termName : p.termId === q.termId;
  });
}

/** 구성 후보 한 줄 — 「작업 + 사번 → WK_UID」. 의미를 고르지 않은 동음이의어가 있으면 약어 대신 「(의미 선택 필요)」. */
export function suggestionText(s: CompoundSuggestion): string {
  const names = s.parts.map(partLabel).join(" + ");
  return s.abbr ? `${names} → ${s.abbr}` : `${names} (의미 선택 필요)`;
}

/**
 * 추천(compare)에 합성어 확인을 함께 물을 때인가 — 구성 용어가 있거나, 약어가 비었거나(이름으로 구성 후보를 찾는다), 약어에 `_` 가
 * 있을 때(옛 약어로 구성 후보를 찾는다, 결정 16). 평범한 단일어 약어(예 CUS)면 묻지 않는다 — 서버 확인은 사전 전체를 읽는다.
 */
export function wantsCompoundCheck(parts: readonly unknown[] | undefined, engAbbr: string): boolean {
  return (parts ?? []).length > 0 || engAbbr.trim() === "" || engAbbr.includes("_");
}

/** 단일어인데 약어에 `_` 가 들어 있는가(결정 11 안내). */
export function singleAbbrHasUnderscore(parts: readonly unknown[] | undefined, engAbbr: string): boolean {
  return (parts ?? []).length === 0 && engAbbr.includes("_");
}

/** 같은 구성 합성어가 이미 있다는 안내(결정 17). 예: 구성이 같은 합성어 「고객사」(CUS_CMP)이(가) 이미 있습니다. */
export function sameCompoundMessage(ref: Pick<PartRef, "termName" | "engAbbr">): string {
  return `구성이 같은 합성어 「${ref.termName}」(${ref.engAbbr ?? ""})이(가) 이미 있습니다.`;
}

/** 후속 조치 종류 표시 이름. */
const FOLLOW_UP_KIND_LABEL: Record<string, string> = { LAYOUT: "전문", ERD: "ERD" };

/** 목록 앞 {@link IMPACT_SHOWN_COLUMNS} 건만 줄로 만들고 나머지는 「그 밖에 N건」(N = 전체 - 보인 건수). */
function shownLines<T>(items: readonly T[], total: number, line: (item: T) => string): string[] {
  const shown = items.slice(0, IMPACT_SHOWN_COLUMNS);
  const out = shown.map(line);
  if (total > shown.length) out.push(`- 그 밖에 ${total - shown.length}건`);
  return out;
}

/**
 * 용어 변경 영향 확인 문구(결정 14·D-174).
 * - 함께 바뀌는 합성어: 옛 약어 → 새 약어.
 * - 함께 바뀌는 컬럼: 옛 논리명(물리명) → 새 논리명(물리명).
 * - 자동 변경 불가: 이름을 바꾸지 않는 컬럼과 까닭.
 * - 후속 조치: 옛 물리명을 쓰는 확정 전문·ERD.
 * 컬럼·자동 변경 불가는 {@link IMPACT_SHOWN_COLUMNS} 건까지 이름을 보이고 나머지는 「그 밖에 N건」으로 센다.
 */
export function impactConfirmMessage(impact: SaveImpact | null | undefined): string {
  const compounds = impact?.compounds ?? [];
  const columns = impact?.columns ?? [];
  const total = Math.max(impact?.columnTotal ?? columns.length, columns.length);
  const autoFail = impact?.autoFail ?? [];
  const failTotal = Math.max(impact?.autoFailTotal ?? autoFail.length, autoFail.length);
  const followUps = impact?.followUps ?? [];
  const lines: string[] = [];
  if (compounds.length > 0) lines.push("저장하면 이 용어를 쓰는 합성어 약어도 함께 바뀝니다.");
  if (total > 0) lines.push("저장하면 이 용어를 쓰는 사전 컬럼의 논리명·물리명도 함께 바뀝니다.");
  if (lines.length === 0 && failTotal > 0) lines.push("이 용어를 쓰는 컬럼 가운데 이름을 자동으로 바꿀 수 없는 컬럼이 있습니다.");
  if (compounds.length > 0) {
    lines.push("", `함께 바뀌는 합성어 (${compounds.length}건)`);
    for (const c of compounds) lines.push(`- ${c.termName}: ${c.oldAbbr ?? "(없음)"} → ${c.newAbbr}`);
  }
  if (total > 0) {
    lines.push("", `함께 바뀌는 컬럼 (${total}건)`);
    lines.push(
      ...shownLines(columns, total, (col) =>
        col.newColumnName == null && col.newPhysName == null
          ? `- ${col.columnName} (${col.physName})`
          : `- ${col.columnName} (${col.physName}) → ${col.newColumnName ?? col.columnName} (${col.newPhysName ?? col.physName})`,
      ),
    );
  }
  if (failTotal > 0) {
    lines.push("", `자동 변경 불가 — 이름을 바꾸지 않는 컬럼 (${failTotal}건)`);
    lines.push(...shownLines(autoFail, failTotal, (col) => `- ${col.columnName} (${col.physName}): ${col.reason}`));
  }
  if (followUps.length > 0) {
    lines.push("", `후속 조치 — 옛 물리명을 쓰는 확정본 (${followUps.length}건). 새 버전·DDL 로 반영하세요.`);
    for (const f of followUps) {
      const vers = f.vers.length > 0 ? ` v${f.vers.join(", v")}` : "";
      lines.push(`- ${FOLLOW_UP_KIND_LABEL[f.kind] ?? f.kind} 「${f.targetName}」${vers}: ${f.physNames.join(", ")}`);
    }
  }
  lines.push("", "저장할까요?");
  return lines.join("\n");
}

/**
 * [추가] 찾기 결과(용어 목록 조회 행) → 고를 구성 용어. 자기 자신은 뺀다(자기 자신을 구성 용어로 넣을 수 없다). 이름이 검색어와 같은 것,
 * 검색어로 시작하는 것, 그 밖 순으로 놓고 같은 순위는 짧은 이름·의미 번호 순이다. 동음이의어는 목록 행의 homonym(같은 표기의 다른
 * 용어가 있음)을 쓰고, 값이 없는 옛 응답이면 결과 안에 같은 이름이 둘 이상이거나 의미 번호가 2 이상이면 동음이의어로 본다.
 */
export function partRefsFromRows(
  rows: readonly TermRow[],
  keyword: string,
  selfId: number | null,
  limit = PART_PICK_LIMIT,
): PartRef[] {
  const k = keyword.trim().toUpperCase();
  const rank = (name: string) => {
    const n = name.toUpperCase();
    return n === k ? 0 : n.startsWith(k) ? 1 : 2;
  };
  const nameCount = new Map<string, number>();
  for (const r of rows) nameCount.set(r.termName, (nameCount.get(r.termName) ?? 0) + 1);
  return rows
    .filter((r) => r.termId !== selfId)
    .slice()
    .sort(
      (a, b) =>
        rank(a.termName) - rank(b.termName) ||
        a.termName.length - b.termName.length ||
        a.termName.localeCompare(b.termName) ||
        a.senseNo - b.senseNo,
    )
    .slice(0, limit)
    .map((r) => ({
      termId: r.termId,
      termName: r.termName,
      senseNo: r.senseNo,
      engName: r.engName,
      engAbbr: r.engAbbr,
      compound: (r.partIds ?? []).length > 0,
      // 서버가 준 동음이의어 표시를 쓴다. 옛 응답(값 없음)이면 결과 안 같은 이름·의미 번호로 짐작한다.
      homonym: r.homonym ?? ((nameCount.get(r.termName) ?? 0) > 1 || r.senseNo > 1),
    }));
}
