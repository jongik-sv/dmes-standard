"use client";

/**
 * termMng 합성어(D-172) 칸 — 상세 표 안의 「구성 용어」·「구성 후보」 내용. 용어 관리 업무에만 쓰는 부품이라 화면 폴더에 둔다.
 *
 * - {@link PartsField}: 구성 용어 칩(순서 ◀ ▶·빼기 ×)과 [찾기]·[추가]. 의미를 고르지 않은 동음이의어 칩은 의미 선택 칸이 된다(결정 18).
 * - {@link CompoundCheck}: 서버 확인 결과 — 문제(결정 12 등)와 같은 구성 합성어(결정 17, 새 용어면 [동의어로 등록]).
 * - {@link SuggestionList}: 이름·옛 약어로 찾은 구성 후보와 [이 구성 사용](결정 16 — 사람이 확인해 고른다).
 *
 * 모두 memo 라 다른 칸을 입력하는 동안에는 다시 그리지 않는다(Screen-Performance-Guide R12). 콜백은 상세 폼이 useCallback 으로 고정해 넘긴다.
 */
import { memo, useCallback, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { IconChevronLeft, IconChevronRight, IconX } from "@tabler/icons-react";

import { Badge, Button, IconButton, Input, Select, type SelectOption } from "@dk-oasis/shared/form";

import { searchTerms } from "./api";
import {
  SUGGESTION_SOURCE_LABEL,
  firstUnresolved,
  insertPart,
  isResolved,
  movePart,
  partLabel,
  partRefsFromRows,
  partsFromSuggestion,
  removePart,
  resolvePart,
  sameCompoundMessage,
  sameParts,
  senseLabel,
  suggestionText,
  unresolvedMessage,
} from "./compound";
import type { CompoundSuggestion, PartRef, RecommendCandidate, TermPart } from "./types";

/** [동의어로 등록] 대상 — 추천 후보 행이나 같은 구성 합성어. */
export type SynonymTarget = Pick<RecommendCandidate, "termId" | "termName">;

const LINE: CSSProperties = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--spacing-xs)" };
const CHIP: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 2,
  minHeight: 24,
  padding: "0 2px",
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-md)",
  background: "var(--color-bg-light)",
};
const MUTED: CSSProperties = { color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)" };
const NOTE: CSSProperties = { margin: "var(--spacing-xs) 0 0", ...MUTED };
const LIST: CSSProperties = { listStyle: "none", margin: "var(--spacing-xs) 0 0", padding: 0 };
const ERROR_LIST: CSSProperties = { ...LIST, whiteSpace: "pre-line" };

/** 구성 용어 칸 — 칩과 [찾기]·[추가]. */
export const PartsField = memo(function PartsField({
  parts,
  selfTermId,
  disabled,
  onChange,
}: {
  parts: readonly TermPart[];
  /** 고치는 용어 ID(새 용어면 null) — 찾기 결과에서 뺀다. */
  selfTermId: number | null;
  disabled: boolean;
  onChange: (next: TermPart[]) => void;
}) {
  const unresolved = firstUnresolved(parts);
  return (
    <div data-testid="term-parts">
      {parts.length > 0 && (
        <div style={LINE}>
          {parts.map((p, i) => (
            <PartChip
              // 같은 용어가 두 번 들어갈 수 있어 자리를 함께 키로 쓴다.
              key={`${i}-${p.termId ?? p.termName}`}
              part={p}
              index={i}
              last={i === parts.length - 1}
              disabled={disabled}
              onMove={(delta) => onChange(movePart(parts, i, delta))}
              onRemove={() => onChange(removePart(parts, i))}
              onResolve={(chosen) => onChange(resolvePart(parts, i, chosen))}
            />
          ))}
        </div>
      )}
      <PartPicker
        selfTermId={selfTermId}
        disabled={disabled}
        onAdd={(ref) => onChange(insertPart(parts as TermPart[], ref))}
        spaced={parts.length > 0}
      />
      {unresolved && (
        <p className="form-error-message" role="alert" data-testid="term-parts-unresolved" style={{ margin: "var(--spacing-xs) 0 0" }}>
          {unresolvedMessage(unresolved)}
        </p>
      )}
    </div>
  );
});

/** 칩 하나 — ◀ 이름 약어 ▶ ×. 의미를 고르지 않은 동음이의어면 이름 자리에 의미 선택 칸을 둔다. */
function PartChip({
  part,
  index,
  last,
  disabled,
  onMove,
  onRemove,
  onResolve,
}: {
  part: TermPart;
  index: number;
  last: boolean;
  disabled: boolean;
  onMove: (delta: number) => void;
  onRemove: () => void;
  onResolve: (chosen: PartRef) => void;
}) {
  const name = partLabel(part);
  const options: SelectOption[] = (part.candidates ?? [])
    .filter(isResolved)
    .map((c) => ({ value: String(c.termId), label: senseLabel(c) }));
  return (
    <>
      {index > 0 && (
        <span style={MUTED} aria-hidden="true">
          +
        </span>
      )}
      <span style={CHIP} data-testid={`term-part-${index}`}>
        <IconButton
          icon={<IconChevronLeft size={14} />}
          label={`「${name}」 앞으로`}
          size="sm"
          aiPress="direct"
          disabled={disabled || index === 0}
          onClick={() => onMove(-1)}
        />
        {isResolved(part) ? (
          <span title={senseLabel(part)}>
            {name} <span style={MUTED}>{part.engAbbr?.trim() ? part.engAbbr : "약어 없음"}</span>
          </span>
        ) : (
          <Select
            value=""
            options={options}
            placeholder={`${part.termName} 의미 선택`}
            aria-label={`「${part.termName}」 의미 선택`}
            data-testid={`term-part-sense-${index}`}
            disabled={disabled}
            onChange={(v) => {
              const chosen = (part.candidates ?? []).find((c) => String(c.termId) === v);
              if (chosen) onResolve(chosen);
            }}
          />
        )}
        <IconButton
          icon={<IconChevronRight size={14} />}
          label={`「${name}」 뒤로`}
          size="sm"
          aiPress="direct"
          disabled={disabled || last}
          onClick={() => onMove(1)}
        />
        <IconButton
          icon={<IconX size={14} />}
          label={`「${name}」 빼기`}
          size="sm"
          tone="danger"
          aiPress="direct"
          disabled={disabled}
          onClick={onRemove}
        />
      </span>
    </>
  );
}

/** [찾기]·[추가] — 용어 목록 조회(searchTerms)로 찾아 「이름 의미번호 (약어)」 중 하나를 끝에 넣는다. */
function PartPicker({
  selfTermId,
  disabled,
  spaced,
  onAdd,
}: {
  selfTermId: number | null;
  disabled: boolean;
  spaced: boolean;
  onAdd: (ref: PartRef) => void;
}) {
  const [keyword, setKeyword] = useState("");
  const [found, setFound] = useState<PartRef[] | null>(null);
  const [picked, setPicked] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 늦게 온 이전 찾기 응답이 새 결과를 덮지 않게 순번으로 거른다.
  const seqRef = useRef(0);

  const search = useCallback(async () => {
    const k = keyword.trim();
    if (!k) return;
    const seq = ++seqRef.current;
    setSearching(true);
    setError(null);
    try {
      const payload = await searchTerms(k, "", "");
      if (seq !== seqRef.current) return;
      const refs = partRefsFromRows(payload.list ?? [], k, selfTermId);
      setFound(refs);
      setPicked(refs[0] ? String(refs[0].termId) : "");
    } catch (e) {
      if (seq !== seqRef.current) return;
      setFound(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (seq === seqRef.current) setSearching(false);
    }
  }, [keyword, selfTermId]);

  const add = useCallback(() => {
    const ref = found?.find((r) => String(r.termId) === picked);
    if (!ref) return;
    onAdd(ref);
    setKeyword("");
    setFound(null);
    setPicked("");
  }, [found, onAdd, picked]);

  const options: SelectOption[] = (found ?? []).map((r) => ({ value: String(r.termId), label: senseLabel(r) }));
  return (
    <div style={{ ...LINE, marginTop: spaced ? "var(--spacing-xs)" : 0 }}>
      <Input
        value={keyword}
        placeholder="추가할 용어 이름"
        aria-label="구성 용어 찾기"
        data-testid="term-part-keyword"
        disabled={disabled}
        style={{ width: 140 }}
        onChange={setKeyword}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void search();
          }
        }}
      />
      <Button size="mini" data-testid="term-part-search" aiPress="direct" disabled={disabled || searching || !keyword.trim()} onClick={() => void search()}>
        찾기
      </Button>
      {found && found.length > 0 && (
        <>
          <Select
            value={picked}
            options={options}
            aria-label="찾은 용어"
            data-testid="term-part-found"
            disabled={disabled}
            style={{ maxWidth: 200 }}
            onChange={setPicked}
          />
          <Button size="mini" data-testid="term-part-add" aiPress="direct" disabled={disabled || !picked} onClick={add}>
            추가
          </Button>
        </>
      )}
      {found && found.length === 0 && <span style={MUTED}>찾은 용어가 없습니다.</span>}
      {error && (
        <span className="form-error-message" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/** 서버 확인 결과 — 문제 목록과 같은 구성 합성어. 새 용어면 같은 구성 합성어의 동의어로 등록할 수 있다(결정 17). */
export const CompoundCheck = memo(function CompoundCheck({
  problems,
  sameCompound,
  isNew,
  canRegisterSynonym,
  busy,
  onRegisterSynonym,
}: {
  problems: readonly string[];
  sameCompound: PartRef | null;
  isNew: boolean;
  canRegisterSynonym: boolean;
  busy: boolean;
  onRegisterSynonym: (target: SynonymTarget) => void;
}) {
  if (problems.length === 0 && !sameCompound) return null;
  const same = sameCompound && isResolved(sameCompound) ? sameCompound : null;
  return (
    <>
      {problems.length > 0 && (
        <ul className="form-error-message" role="alert" data-testid="term-parts-problems" style={ERROR_LIST}>
          {problems.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      )}
      {same && (
        <div style={{ ...LINE, marginTop: "var(--spacing-xs)" }} data-testid="term-parts-same">
          <span className="form-error-message">{sameCompoundMessage(same)}</span>
          {isNew && (
            // 저장이라 AI 도우미는 채팅 확인 뒤 누른다(추천 행 [동의어로 등록] 과 같다).
            <Button
              size="mini"
              data-testid="term-parts-same-register"
              aiPress="confirm"
              disabled={!canRegisterSynonym || busy}
              onClick={() => onRegisterSynonym({ termId: same.termId, termName: same.termName })}
            >
              동의어로 등록
            </Button>
          )}
        </div>
      )}
    </>
  );
});

/** 구성 후보 목록 — 「이름에서 작업 + 사번 → WK_UID [이 구성 사용]」. 지금 구성과 같은 후보는 「사용 중」. */
export const SuggestionList = memo(function SuggestionList({
  suggestions,
  parts,
  disabled,
  onUse,
}: {
  suggestions: readonly CompoundSuggestion[];
  parts: readonly TermPart[];
  disabled: boolean;
  onUse: (s: CompoundSuggestion) => void;
}) {
  return (
    <ul style={{ ...LIST, margin: 0 }} data-testid="term-compound-suggestions">
      {suggestions.map((s, i) => {
        const inUse = sameParts(partsFromSuggestion(s), parts);
        return (
          <li key={`${s.source}-${i}`} style={{ ...LINE, marginTop: i > 0 ? "var(--spacing-xs)" : 0 }} data-testid={`term-compound-suggestion-${i}`}>
            <Badge label={SUGGESTION_SOURCE_LABEL[s.source]} />
            <span>{suggestionText(s)}</span>
            {s.sameAsAbbr && parts.length === 0 && <span style={MUTED}>지금 약어와 같음</span>}
            {inUse ? (
              <span style={MUTED}>사용 중</span>
            ) : (
              <Button size="mini" data-testid={`term-compound-use-${i}`} aiPress="direct" disabled={disabled} onClick={() => onUse(s)}>
                이 구성 사용
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
});

/** 칩 아래 안내 한 줄(흐린 글). */
export function Note({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <p style={NOTE} data-testid={testId}>
      {children}
    </p>
  );
}

/** 칩 아래 경고 한 줄(오류 색). 저장은 막지 않는다. */
export function WarnNote({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <p className="form-error-message" data-testid={testId} style={{ margin: "var(--spacing-xs) 0 0" }}>
      {children}
    </p>
  );
}
