"use client";

/**
 * 직접 맞추기(2026-12-23) — 용어 대상 상세 「근거」 표 한 행의 설명을 낱말로 나누고, 기존 컬럼명 조각을 낱말 칸에 넣는다.
 * 조각은 끌어다 놓거나(마우스·터치), 조각을 누른 뒤 낱말 칸을 눌러 넣는다. 저장하면 그 행의 옛 약어 단서·유추 근거가 이 값을 먼저 쓴다.
 * 초안은 이 부품 안에만 둔다. 규칙(나누기·잇기·넣기)은 CandHelpers 의 순수 함수다.
 */
import { memo, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";

import { Badge, Button, Radio, Select } from "@dk-oasis/shared/form";
import { MutedText } from "@dk-oasis/shared/card";

import { alignDraftOf, alignPartsOf, alignPlace, alignToggleCut, alignWords, columnPartList, type AlignDraft, type EvidenceRow } from "./CandHelpers";
import type { CandAlignPart } from "./CandTypes";

/** 끌기로 보는 움직임(px) — 이보다 짧으면 누르기. */
const DRAG_MIN_PX = 6;
const TRAY = "tray";
const SCOPES = [
  { value: "same", label: "컬럼명과 설명이 같은 행 모두" },
  { value: "one", label: "이 행만" },
];

const BOX = {
  border: "1px solid var(--color-primary, #0b4f8a)",
  borderRadius: 6,
  padding: "var(--spacing-sm)",
  display: "flex",
  flexDirection: "column",
  gap: "var(--spacing-sm)",
} as const;
const WRAP = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)", alignItems: "center" } as const;
const CUT_BTN = { border: 0, background: "none", cursor: "pointer", width: 20, minHeight: 28, padding: 0, fontSize: "var(--font-size-lg, 16px)" } as const;
const MONO_FONT = "var(--font-mono, ui-monospace, monospace)";

function pieceStyle(state: "placed" | "rest" | "picked", dragging = false) {
  return {
    fontFamily: MONO_FONT,
    minHeight: 30,
    padding: "2px 10px",
    borderRadius: 6,
    cursor: "grab",
    touchAction: "none",
    userSelect: "none",
    opacity: dragging ? 0.35 : 1,
    border: state === "rest" ? "1px dashed var(--color-danger, #c1121f)" : "1px solid var(--color-primary, #0b4f8a)",
    background: state === "picked" ? "var(--color-primary, #0b4f8a)" : "transparent",
    color: state === "picked" ? "var(--color-on-primary, #fff)" : state === "rest" ? "var(--color-danger, #c1121f)" : "var(--color-primary, #0b4f8a)",
  } as const;
}

function zoneStyle(over: boolean, armed: boolean, focus = false) {
  return {
    border: `${focus ? 2 : 1}px ${armed ? "dashed" : "solid"} ${armed || focus || over ? "var(--color-primary, #0b4f8a)" : "var(--color-border, #e5e7eb)"}`,
    outline: over ? "3px solid var(--color-primary, #0b4f8a)" : "none",
    borderRadius: 6,
    padding: "var(--spacing-xs)",
  } as const;
}

export interface CandAlignSave {
  /** 빈 목록이면 직접 맞춤을 지운다(자동으로). */
  parts: CandAlignPart[];
  lgcColIds: number[];
  sameRows: boolean;
  /** 저장 뒤 이 낱말을 다시 유추한다. */
  reinfer: boolean;
}

export interface CandAlignEditorProps {
  row: EvidenceRow;
  /** 보고 있는 낱말 — 그 칸을 굵은 테두리로 보인다. */
  word: string;
  busy: boolean;
  canInfer: boolean;
  onSave: (v: CandAlignSave) => void;
  onClose: () => void;
}

interface Drag {
  piece: number;
  x: number;
  y: number;
  over: string | null;
}

export const CandAlignEditor = memo(function CandAlignEditor({ row, word, busy, canInfer, onSave, onClose }: CandAlignEditorProps) {
  const [draft, setDraft] = useState<AlignDraft>(() => alignDraftOf(row.parts));
  const [pick, setPick] = useState<number | null>(null);
  const [scope, setScope] = useState<"same" | "one">("same");
  const [oneId, setOneId] = useState<number | null>(row.tables[0]?.lgcColId ?? null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const start = useRef<{ piece: number; x: number; y: number; moved: boolean } | null>(null);
  /** 끌고 놓은 뒤 따라오는 click 은 누르기로 보지 않는다. */
  const skipClick = useRef(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !start.current?.moved) return;
      start.current = null;
      setDrag(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pieces = columnPartList(row.columnName);
  const words = alignWords(draft);
  const abbrOf = new Map(row.parts.map((p) => [p.surface, p.abbr ?? null]));
  const rest = pieces.map((_, i) => i).filter((i) => draft.at[i] == null);
  const armed = pick != null || drag != null;

  const put = (piece: number, zone: string) => {
    setDraft((d) => alignPlace(d, piece, zone === TRAY ? null : Number(zone)));
    setPick(null);
  };
  const zoneAt = (x: number, y: number) =>
    (document.elementFromPoint?.(x, y)?.closest("[data-align-zone]") as HTMLElement | null)?.dataset.alignZone ?? null;

  const onDown = (piece: number) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    skipClick.current = false;
    if (busy || e.button !== 0) return;
    start.current = { piece, x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const s = start.current;
    if (!s) return;
    if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) < DRAG_MIN_PX) return;
    s.moved = true;
    setDrag({ piece: s.piece, x: e.clientX, y: e.clientY, over: zoneAt(e.clientX, e.clientY) });
  };
  const onUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const s = start.current;
    start.current = null;
    setDrag(null);
    if (!s?.moved) return;
    skipClick.current = true;
    const zone = zoneAt(e.clientX, e.clientY);
    if (zone != null) put(s.piece, zone);
  };
  const onCancel = () => {
    start.current = null;
    setDrag(null);
  };

  const pieceButton = (i: number) => (
    <button
      key={i}
      type="button"
      disabled={busy}
      aria-pressed={pick === i}
      aria-label={`약어 조각 ${pieces[i]}`}
      style={pieceStyle(pick === i ? "picked" : draft.at[i] == null ? "rest" : "placed", drag?.piece === i)}
      onPointerDown={onDown(i)}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onCancel}
      onClick={(e) => {
        e.stopPropagation();
        if (skipClick.current) {
          skipClick.current = false;
          return;
        }
        setPick((p) => (p === i ? null : i));
      }}
    >
      {pieces[i]}
    </button>
  );
  const onZoneClick = (zone: string) => () => {
    if (pick != null) put(pick, zone);
  };

  const ids = scope === "one" ? (oneId == null ? [] : [oneId]) : row.tables.map((t) => t.lgcColId).filter((x): x is number => x != null).slice(0, 1);
  const save = (reinfer: boolean) => onSave({ parts: alignPartsOf(draft), lgcColIds: ids, sameRows: scope === "same", reinfer });
  const chars = [...draft.text];

  return (
    <div style={BOX} data-testid="lgc-cand-align" role="group" aria-label={`${row.columnName} 직접 맞추기`}>
      <div>
        <strong>1. 설명 나누기</strong> <MutedText>글자 사이를 눌러 나누거나 이음</MutedText>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center" }}>
          {chars.map((c, i) => {
            const on = draft.cuts.includes(i);
            return (
              <span key={i} style={{ display: "inline-flex", alignItems: "center" }}>
                {i > 0 ? (
                  <button
                    type="button"
                    disabled={busy}
                    style={{ ...CUT_BTN, color: on ? "var(--color-danger, #c1121f)" : "var(--color-text-muted, #868e96)", fontWeight: on ? 700 : 400 }}
                    aria-label={`${chars[i - 1]}와 ${c} 사이 ${on ? "잇기" : "나누기"}`}
                    data-align-cut={i}
                    onClick={() => setDraft((d) => alignToggleCut(d, i))}
                  >
                    {on ? "|" : "·"}
                  </button>
                ) : null}
                <strong style={{ fontSize: "var(--font-size-lg, 16px)" }}>{c}</strong>
              </span>
            );
          })}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "var(--spacing-xs)" }}>
        <div>
          <strong>2. 약어 조각을 용어에 넣기</strong>{" "}
          <MutedText>{pick == null ? "조각을 끌어다 용어 칸에 놓음. 누른 뒤 용어 칸을 눌러도 됨" : `${pieces[pick]} 선택됨 — 넣을 용어 칸을 누르세요`}</MutedText>
        </div>
        <div style={zoneStyle(drag?.over === TRAY, armed)} data-align-zone={TRAY} data-testid="lgc-cand-align-tray" onClick={onZoneClick(TRAY)}>
          <div style={WRAP}>
            <MutedText>남은 조각</MutedText>
            {rest.length > 0 ? rest.map(pieceButton) : <MutedText>없음</MutedText>}
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(104px, 1fr))", gap: "var(--spacing-xs)" }}>
          {words.map((w, wi) => {
            const mine = pieces.map((_, i) => i).filter((i) => draft.at[i] === wi);
            const abbr = abbrOf.get(w);
            return (
              <div
                key={wi}
                style={{ ...zoneStyle(drag?.over === String(wi), armed, w === word), textAlign: "center", display: "flex", flexDirection: "column", gap: 4 }}
                data-align-zone={wi}
                data-testid={`lgc-cand-align-word-${wi}`}
                role="group"
                aria-label={w}
                onClick={onZoneClick(String(wi))}
              >
                <strong>{w}</strong>
                <MutedText>{abbr ? `등록 약어 ${abbr}` : "미등록"}</MutedText>
                {mine.length > 0 ? <div style={{ ...WRAP, justifyContent: "center" }}>{mine.map(pieceButton)}</div> : <MutedText>약어 없음</MutedText>}
              </div>
            );
          })}
        </div>
        {rest.length > 0 ? <MutedText>남은 조각은 「설명에 없는 조각」으로 저장</MutedText> : null}
      </div>

      <div>
        <strong>3. 저장 범위</strong>
        <div style={WRAP}>
          <Radio
            aria-label="저장 범위"
            name="lgc-cand-align-scope"
            value={scope}
            onChange={(v) => setScope(v === "one" ? "one" : "same")}
            options={SCOPES}
            disabled={busy}
          />
          {scope === "one" && row.tables.length > 1 ? (
            <Select
              aria-label="저장할 테이블"
              value={oneId == null ? "" : String(oneId)}
              onChange={(v) => setOneId(v ? Number(v) : null)}
              options={row.tables.filter((t) => t.lgcColId != null).map((t) => ({ value: String(t.lgcColId), label: t.owner ? `${t.owner}.${t.tableName}` : t.tableName }))}
            />
          ) : null}
          {row.aligned ? <Badge label="직접 맞춤 ✎" tone="primary" /> : null}
        </div>
      </div>

      <div style={{ ...WRAP, justifyContent: "flex-end" }}>
        <Button size="sm" onClick={onClose}>
          닫기
        </Button>
        <Button
          size="sm"
          disabled={busy}
          onClick={() => {
            setDraft(alignDraftOf(row.parts));
            setPick(null);
          }}
        >
          처음으로
        </Button>
        {row.aligned ? (
          <Button
            size="sm"
            disabled={busy}
            title="이 근거 행의 직접 맞춤을 지우고 자동으로 다시 맞춤"
            onClick={() => onSave({ parts: [], lgcColIds: row.tables.map((t) => t.lgcColId).filter((x): x is number => x != null), sameRows: false, reinfer: false })}
          >
            자동으로 되돌리기
          </Button>
        ) : null}
        <Button size="sm" aiPress="confirm" disabled={busy || !canInfer || ids.length === 0} onClick={() => save(true)}>
          저장하고 유추 다시
        </Button>
        <Button size="sm" variant="primary" aiPress="confirm" disabled={busy || ids.length === 0} onClick={() => save(false)} data-testid="lgc-cand-align-save">
          맞춤 저장
        </Button>
      </div>

      {drag
        ? createPortal(
            <div
              style={{ ...pieceStyle("picked"), position: "fixed", left: drag.x, top: drag.y, transform: "translate(-50%, -60%)", pointerEvents: "none", zIndex: 9999 }}
              data-testid="lgc-cand-align-ghost"
            >
              {pieces[drag.piece]}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
});
