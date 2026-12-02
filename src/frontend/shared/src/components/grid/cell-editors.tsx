"use client";

import { useState, useRef, useEffect, type CSSProperties } from "react";
import { createPortal } from "react-dom";

/**
 * datetime-local 인라인 셀 편집기.
 * 표시값("YYYY-MM-DD HH:mm")을 받아 datetime-local 위젯으로 편집한 뒤
 * ISO 초단위("YYYY-MM-DDTHH:mm:00") 문자열로 반환한다(미입력 시 빈 문자열).
 */
export const DateTimeCellEditor = function DateTimeCellEditor(
  // ★ag-grid v33 계약: 값 전달 = onValueChange(레거시 forwardRef getValue() 는 v33이 읽지 않음).
  props: { value?: unknown; onValueChange?: (value: unknown) => void }
) {
  const initial =
    typeof props.value === "string" && props.value
      ? props.value.slice(0, 16).replace(" ", "T")
      : "";
  const [value, setValue] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
    // 초기값도 v33 계약으로 밀어둔다(미변경 종료 시 undefined 커밋 방지).
    props.onValueChange?.(initial ? `${initial}:00` : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <input
      ref={inputRef}
      type="datetime-local"
      value={value}
      onChange={(e) => {
        setValue(e.target.value);
        props.onValueChange?.(e.target.value ? `${e.target.value}:00` : "");
      }}
      style={{
        width: "100%",
        height: "100%",
        border: "none",
        outline: "none",
        padding: "0 8px",
        boxSizing: "border-box",
        font: "inherit",
      }}
    />
  );
};

/**
 * 행별 라벨 select 인라인 셀 편집기 — `cellEditorOptionsGetter` 전용.
 *
 * ★배경: ag-grid 기본 agSelectCellEditor 의 라벨 경로(refData)는 **컬럼 단위 전역 맵**이라,
 *   같은 키가 행마다 다른 라벨을 가지는 경우(예: 렉번호 R01 이 창고마다 다른 렉명) 라벨이 충돌한다.
 *   이 편집기는 편집 시작 시점의 행(row)으로 {value,label} 옵션을 계산해 행별 라벨을 정확히 표시한다.
 *   선택 즉시 편집을 종료(commit)해 agSelectCellEditor 와 동일한 UX 를 유지한다.
 */
export const SelectCellEditor = function SelectCellEditor(props: {
  value?: unknown;
  options?: { value: string; label: string }[];
  // ★ag-grid v33 커스텀 에디터 계약: 값 전달 = onValueChange(레거시 forwardRef getValue() 는 v33이 읽지 않음
  //   → 선택해도 undefined 커밋 = 빈칸 버그의 원인). stopEditing 도 props 로 직접 온다.
  onValueChange?: (value: unknown) => void;
  stopEditing?: (suppressNavigateAfterEdit?: boolean) => void;
  api?: { stopEditing?: (cancel?: boolean) => void };
}) {
  const valueRef = useRef(String(props.value ?? ""));
  const [value, setValue] = useState(valueRef.current);
  const selRef = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    const el = selRef.current;
    if (!el) return;
    el.focus();
    // ★단일 클릭에 드롭다운이 바로 열리도록 — 편집 진입(클릭 제스처) 직후 네이티브 피커를 연다.
    //   showPicker 미지원/사용자활성화 제약 시엔 조용히 무시(포커스만 유지).
    try {
      (el as HTMLSelectElement & { showPicker?: () => void }).showPicker?.();
    } catch {
      /* noop */
    }
  }, []);
  const options = props.options ?? [];
  // 현재 값이 후보에 없으면(옵션 미로드 등) 임시 항목으로 유지해 값 소실을 방지.
  const hasCurrent = options.some((o) => o.value === valueRef.current);
  return (
    <select
      ref={selRef}
      value={value}
      onChange={(e) => {
        valueRef.current = e.target.value;
        setValue(e.target.value);
        props.onValueChange?.(e.target.value); // ★v33: 그리드에 값 커밋
        (props.stopEditing ?? props.api?.stopEditing)?.();
      }}
      style={{
        width: "100%",
        height: "100%",
        border: "none",
        outline: "none",
        padding: "0 6px",
        boxSizing: "border-box",
        font: "inherit",
        background: "inherit",
      }}
    >
      {!hasCurrent ? <option value={valueRef.current}>{valueRef.current}</option> : null}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
};

/** 콤보 편집기 후보 한 줄 — 셀에는 `value` 를 저장하고 목록에는 `label` 을 보인다. */
export interface ComboCellOption {
  value: string;
  label: string;
}

/** 입력 글자로 후보를 거른다 — 값이나 라벨에 글자가 들어 있으면 남긴다(대소문자 무시). 빈 글자는 전부. */
export function filterComboOptions(options: readonly ComboCellOption[], text: string): ComboCellOption[] {
  const q = text.trim().toLowerCase();
  if (!q) return [...options];
  return options.filter((o) => o.value.toLowerCase().includes(q) || o.label.toLowerCase().includes(q));
}

/**
 * 편집을 연 키로 시작 글자를 정한다 — 글자 키는 그 글자로 바꿔 쓰고, Backspace·Delete 는 비운다. 그 밖(Enter·F2·더블클릭)은 지금 값.
 * 쉼표 목록 칸은 지금 값 뒤에 `", "` 를 붙여 새 조각부터 적게 한다(후보를 고르면 앞 값 뒤에 붙는다).
 */
function comboStart(eventKey: string | null | undefined, value: unknown, tokens: boolean): { text: string; typed: boolean } {
  if (eventKey && eventKey.length === 1) return { text: eventKey, typed: true };
  if (eventKey === "Backspace" || eventKey === "Delete") return { text: "", typed: true };
  const text = value == null ? "" : String(value);
  if (tokens) return { text: text.trim() ? `${trimListEnd(text)}, ` : "", typed: true };
  return { text, typed: false };
}

/** 쉼표 목록 끝의 빈 조각(`", "`)을 뗀다 — 저장할 값. */
function trimListEnd(text: string): string {
  return text.replace(/[\s,]+$/, "");
}

/** 쉼표 목록을 앞 조각(다 적은 값)과 마지막 조각(지금 적는 글자)으로 나눈다. */
export function splitComboTokens(text: string): { done: string[]; last: string } {
  const parts = text.split(",");
  const last = (parts.pop() ?? "").trim();
  return { done: parts.map((p) => p.trim()).filter((p) => p !== ""), last };
}

/**
 * 글자를 친 뒤 Enter 가 고를 후보(2026-12-02 사용자: 「Enter 를 치면 가장 위에 있는 것」) — 친 글자와 값이 똑같은 후보가 있으면 그것,
 * 없으면 걸러진 목록의 맨 위. 친 글자가 비었거나 걸러진 후보가 없으면 -1(Enter = 친 글자 그대로).
 */
export function comboDefaultActive(shown: readonly ComboCellOption[], query: string): number {
  const q = query.trim().toLowerCase();
  if (!q || shown.length === 0) return -1;
  const exact = shown.findIndex((o) => o.value.toLowerCase() === q);
  return exact >= 0 ? exact : 0;
}

/**
 * 콤보 편집기가 그리드 대신 다루는 키(열 정의 `suppressKeyboardEvent`) — 편집 중 ↑·↓·Enter·Tab. Escape(취소)는 그리드가 다룬다.
 * Tab 은 Enter 와 같다(2026-12-02 사용자) — 고른 후보를 저장하고 그 칸에서 편집을 끝낸다(다음 칸으로 넘어가지 않는다).
 */
export function comboSuppressesKey(params: { editing: boolean; event: KeyboardEvent }): boolean {
  return params.editing && (params.event.key === "ArrowUp" || params.event.key === "ArrowDown" || params.event.key === "Enter" || params.event.key === "Tab");
}

const COMBO_LIST_STYLE: CSSProperties = {
  position: "fixed",
  zIndex: 9000, // body 띄움 팝오버 관례(DetailPopover 와 같은 값) — 대화 상자 안 그리드에서도 위에 보인다
  maxHeight: 240,
  overflowY: "auto",
  margin: 0,
  padding: "2px 0",
  listStyle: "none",
  boxSizing: "border-box",
  background: "var(--color-bg)",
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-sm)",
  boxShadow: "var(--shadow-dropdown)",
  font: "inherit",
};

/**
 * 글자 입력 + 후보 목록 인라인 셀 편집기(`GridColumn.cellEditor: "combo"`, 2026-12-02).
 *
 * - 목록에 없는 값도 그대로 적을 수 있다(자유 입력). 후보를 누르면 그 값을 바로 저장하고 편집을 끝낸다.
 * - 처음에는 후보 전부를 보이고 지금 값을 표시한다. 글자를 치면 값·라벨에 그 글자가 든 후보만 남긴다.
 * - ↑·↓ 로 후보를 옮기고 Enter 로 저장한다(고른 후보가 없으면 친 글자). Escape 는 그리드가 편집을 취소한다.
 * - 글자를 치면 걸러진 목록의 맨 위(친 글자와 값이 똑같은 후보가 있으면 그것)를 미리 고른다 — Enter 가 그 후보를 저장한다(2026-12-02).
 *   걸러진 후보가 없으면 Enter 는 친 글자를 그대로 저장한다.
 * - 칸을 떠나면(포커스 이동) 그리드가 친 글자를 저장한다 — 글자를 칠 때마다 `onValueChange` 로 넘기기 때문이다(v33 계약).
 * - 목록은 셀에 잘리지 않게 body 에 띄운다. 목록을 눌러도 입력 칸의 포커스를 잃지 않는다(mousedown 기본 동작을 막는다).
 * - `tokens`(쉼표 목록 칸): 마지막 쉼표 뒤 글자로만 거르고, 이미 적은 값은 목록에서 뺀다. 후보를 고르면 마지막 조각을 그 값으로 바꾸고
 *   `", "` 를 붙여 다음 값을 이어 고르게 둔다(편집은 끝내지 않는다). Enter·칸 떠남은 글자 전체(끝 쉼표를 뗀 것)를 저장한다.
 */
export const ComboCellEditor = function ComboCellEditor(props: {
  value?: unknown;
  eventKey?: string | null;
  options?: ComboCellOption[];
  /** 쉼표 목록 칸(IN 처럼 값 여러 개) — 조각 단위로 거르고 고른다. */
  tokens?: boolean;
  onValueChange?: (value: unknown) => void;
  stopEditing?: (suppressNavigateAfterEdit?: boolean) => void;
  api?: { stopEditing?: (cancel?: boolean) => void };
}) {
  const tokens = !!props.tokens;
  const [start] = useState(() => comboStart(props.eventKey, props.value, tokens));
  const [text, setText] = useState(start.text);
  const [typed, setTyped] = useState(start.typed);
  const options = props.options ?? [];
  /** 글자 t 일 때 보일 후보와 거르는 글자(쉼표 목록은 마지막 조각). */
  const view = (t: string, wasTyped: boolean) => {
    const sp = tokens ? splitComboTokens(t) : null;
    if (sp) return { sp, query: sp.last, shown: filterComboOptions(options, sp.last).filter((o) => !sp.done.includes(o.value)) };
    return { sp, query: wasTyped ? t : "", shown: wasTyped ? filterComboOptions(options, t) : options };
  };
  const { sp: split, shown } = view(text, typed);
  const [active, setActive] = useState(() => {
    if (!start.typed) return options.findIndex((o) => o.value === start.text);
    const v = view(start.text, true);
    return comboDefaultActive(v.shown, v.query);
  });
  // 마우스를 올린 후보는 색만 칠한다 — Enter 가 고르는 후보(active)는 ↑·↓ 로만 옮긴다.
  // (후보를 누른 뒤 포인터가 목록 위에 남아 있으면 그 자리 후보가 Enter 에 덧붙던 문제, 2026-12-02 브라우저 확인)
  const [hover, setHover] = useState(-1);
  const [anchor, setAnchor] = useState<{ top: number; left: number; width: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    if (start.typed) el.setSelectionRange(el.value.length, el.value.length);
    else el.select();
    // 초기값도 v33 계약으로 밀어 둔다(바꾸지 않고 끝내도 undefined 가 저장되지 않게).
    props.onValueChange?.(tokens ? trimListEnd(start.text) : start.text);
    const r = el.getBoundingClientRect();
    setAnchor({ top: r.bottom, left: r.left, width: r.width });
    return () => {
      doneRef.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (active < 0) return;
    const item = listRef.current?.children[active] as HTMLElement | undefined;
    item?.scrollIntoView?.({ block: "nearest" });
  }, [active]);

  const commit = (value: string) => {
    if (doneRef.current) return;
    doneRef.current = true;
    props.onValueChange?.(value);
    (props.stopEditing ?? props.api?.stopEditing)?.();
  };

  /** 쉼표 목록 칸 — 마지막 조각을 고른 값으로 바꾼 목록(저장 값). */
  const withPicked = (value: string) => [...(split?.done ?? []), value].join(", ");

  /** 쉼표 목록 칸에서 후보를 고른다 — 글자를 바꾸고 편집은 이어 간다. */
  const pickToken = (value: string) => {
    const joined = withPicked(value);
    setText(`${joined}, `);
    setTyped(true);
    setActive(-1);
    props.onValueChange?.(joined);
    inputRef.current?.focus();
  };

  const list =
    anchor && shown.length > 0 && typeof document !== "undefined"
      ? createPortal(
          <ul
            ref={listRef}
            role="listbox"
            data-testid="grid-combo-list"
            style={{ ...COMBO_LIST_STYLE, top: anchor.top, left: anchor.left, minWidth: anchor.width }}
            onMouseDown={(e) => e.preventDefault()}
            onMouseLeave={() => setHover(-1)}
          >
            {shown.map((o, i) => (
              <li
                key={o.value}
                role="option"
                aria-selected={i === active}
                data-value={o.value}
                onMouseEnter={() => setHover(i)}
                onClick={() => (tokens ? pickToken(o.value) : commit(o.value))}
                style={{
                  padding: "3px 8px",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  color: "var(--color-text)",
                  background: i === active || i === hover ? "var(--color-primary-soft)" : undefined,
                }}
              >
                {o.label}
              </li>
            ))}
          </ul>,
          document.body
        )
      : null;

  return (
    <>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={shown.length > 0}
        aria-autocomplete="list"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setTyped(true);
          const v = view(e.target.value, true);
          setActive(comboDefaultActive(v.shown, v.query));
          // ★v33: 친 글자를 바로 넘긴다(칸을 떠나면 그리드가 이 값을 저장). 쉼표 목록은 끝의 빈 조각을 뗀다.
          props.onValueChange?.(tokens ? trimListEnd(e.target.value) : e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, shown.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, -1));
          } else if (e.key === "Enter" || e.key === "Tab") {
            e.preventDefault();
            const picked = active >= 0 && active < shown.length ? shown[active].value : null;
            if (tokens) commit(picked != null ? withPicked(picked) : trimListEnd(text));
            else commit(picked ?? text);
          }
        }}
        style={{
          width: "100%",
          height: "100%",
          border: "none",
          outline: "none",
          padding: "0 8px",
          boxSizing: "border-box",
          font: "inherit",
          background: "inherit",
        }}
      />
      {list}
    </>
  );
};
