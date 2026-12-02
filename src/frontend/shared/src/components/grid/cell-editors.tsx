"use client";

import { useState, useRef, useEffect, type CSSProperties, type RefObject } from "react";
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

/** 편집을 연 키로 시작 글자를 정한다 — 글자 키는 그 글자로 바꿔 쓰고, Backspace·Delete 는 비운다. 그 밖(Enter·F2·더블클릭)은 지금 값. */
function comboStart(eventKey: string | null | undefined, value: unknown): { text: string; typed: boolean } {
  if (eventKey && eventKey.length === 1) return { text: eventKey, typed: true };
  if (eventKey === "Backspace" || eventKey === "Delete") return { text: "", typed: true };
  return { text: value == null ? "" : String(value), typed: false };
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

type ComboEditorProps = {
  value?: unknown;
  eventKey?: string | null;
  options?: ComboCellOption[];
  /** 여러 값 칸(IN 처럼 값 여러 개) — 고른 값을 칩으로 보인다(저장 값은 `", "` 로 이은 글자). */
  tokens?: boolean;
  onValueChange?: (value: unknown) => void;
  stopEditing?: (suppressNavigateAfterEdit?: boolean) => void;
  api?: { stopEditing?: (cancel?: boolean) => void };
};

/** 쉼표 목록 글자 → 값 배열(빈 조각 뺌). */
function listOf(value: unknown): string[] {
  return value == null ? [] : String(value).split(",").map((p) => p.trim()).filter((p) => p !== "");
}

/** 후보 목록(body 에 띄움) — 단일 값·칩 편집기가 같이 쓴다. 누를 때 입력 칸의 포커스를 잃지 않는다. */
function ComboList(props: {
  anchor: { top: number; left: number; width: number } | null;
  shown: ComboCellOption[];
  active: number;
  hover: number;
  setHover: (i: number) => void;
  onPick: (value: string) => void;
  listRef: RefObject<HTMLUListElement | null>;
}) {
  const { anchor, shown, active, hover } = props;
  if (!anchor || shown.length === 0 || typeof document === "undefined") return null;
  return createPortal(
    <ul
      ref={props.listRef}
      role="listbox"
      data-testid="grid-combo-list"
      // body 에 띄운 목록을 그리드가 「팝업 밖」으로 보지 않게 한다 — 안 그러면 칸 위에 띄운 편집기(popup)는
      // 목록을 누르는 mousedown 에 편집을 끝내 버려 마우스로 고른 값이 안 들어간다(2026-12-02 사용자).
      className="ag-custom-component-popup"
      style={{ ...COMBO_LIST_STYLE, top: anchor.top, left: anchor.left, minWidth: anchor.width }}
      onMouseDown={(e) => e.preventDefault()}
      onMouseLeave={() => props.setHover(-1)}
    >
      {shown.map((o, i) => (
        <li
          key={o.value}
          role="option"
          aria-selected={i === active}
          data-value={o.value}
          onMouseEnter={() => props.setHover(i)}
          onClick={() => props.onPick(o.value)}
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
  );
}

/** 고른 후보를 목록에서 보이게 스크롤한다. */
function useScrollActive(listRef: RefObject<HTMLUListElement | null>, active: number) {
  useEffect(() => {
    if (active < 0) return;
    const item = listRef.current?.children[active] as HTMLElement | undefined;
    item?.scrollIntoView?.({ block: "nearest" });
  }, [listRef, active]);
}

const COMBO_INPUT_STYLE: CSSProperties = {
  height: "100%",
  border: "none",
  outline: "none",
  boxSizing: "border-box",
  font: "inherit",
  background: "inherit",
};

/**
 * 글자 입력 + 후보 목록 인라인 셀 편집기(`GridColumn.cellEditor: "combo"`, 2026-12-02).
 *
 * - 목록에 없는 값도 그대로 적을 수 있다(자유 입력). 후보를 누르면 그 값을 바로 저장하고 편집을 끝낸다.
 * - 처음에는 후보 전부를 보이고 지금 값을 표시한다. 글자를 치면 값·라벨에 그 글자가 든 후보만 남긴다.
 * - 글자를 치면 걸러진 목록의 맨 위(친 글자와 값이 똑같은 후보가 있으면 그것)를 미리 고른다 — Enter·Tab 이 그 후보를 저장한다.
 *   ↑·↓ 로 고른 후보를 옮긴다. 걸러진 후보가 없으면 Enter·Tab 은 친 글자를 그대로 저장한다. Escape 는 그리드가 편집을 취소한다.
 * - 칸을 떠나면(포커스 이동) 그리드가 친 글자를 저장한다 — 글자를 칠 때마다 `onValueChange` 로 넘기기 때문이다(v33 계약).
 * - 목록은 셀에 잘리지 않게 body 에 띄운다. 목록을 눌러도 입력 칸의 포커스를 잃지 않는다(mousedown 기본 동작을 막는다).
 * - `tokens`(여러 값 칸): 고른 값을 칩으로 보인다(아래 `ComboChipsEditor`).
 */
export const ComboCellEditor = function ComboCellEditor(props: ComboEditorProps) {
  return props.tokens ? <ComboChipsEditor {...props} /> : <ComboSingleEditor {...props} />;
};

function ComboSingleEditor(props: ComboEditorProps) {
  const [start] = useState(() => comboStart(props.eventKey, props.value));
  const [text, setText] = useState(start.text);
  const [typed, setTyped] = useState(start.typed);
  const options = props.options ?? [];
  const shownFor = (t: string, wasTyped: boolean) => (wasTyped ? filterComboOptions(options, t) : options);
  const shown = shownFor(text, typed);
  const [active, setActive] = useState(() =>
    start.typed ? comboDefaultActive(shownFor(start.text, true), start.text) : options.findIndex((o) => o.value === start.text)
  );
  // 마우스를 올린 후보는 색만 칠한다 — Enter 가 고르는 후보(active)는 ↑·↓·글자로만 정한다.
  // (후보를 누른 뒤 포인터가 목록 위에 남아 있으면 그 자리 후보가 Enter 에 덧붙던 문제, 2026-12-02 브라우저 확인)
  const [hover, setHover] = useState(-1);
  const [anchor, setAnchor] = useState<{ top: number; left: number; width: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    // StrictMode(개발 서버)는 효과를 뗐다 다시 붙인다 — 뗄 때 켠 「끝남」 표시를 다시 붙일 때 푼다(안 풀면 저장이 모두 무시된다).
    doneRef.current = false;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    if (start.typed) el.setSelectionRange(el.value.length, el.value.length);
    else el.select();
    // 초기값도 v33 계약으로 밀어 둔다(바꾸지 않고 끝내도 undefined 가 저장되지 않게).
    props.onValueChange?.(start.text);
    const r = el.getBoundingClientRect();
    setAnchor({ top: r.bottom, left: r.left, width: r.width });
    return () => {
      doneRef.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useScrollActive(listRef, active);

  const commit = (value: string) => {
    if (doneRef.current) return;
    doneRef.current = true;
    props.onValueChange?.(value);
    (props.stopEditing ?? props.api?.stopEditing)?.();
  };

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
          setActive(comboDefaultActive(shownFor(e.target.value, true), e.target.value));
          // ★v33: 친 글자를 바로 넘긴다(칸을 떠나면 그리드가 이 값을 저장).
          props.onValueChange?.(e.target.value);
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
            commit(active >= 0 && active < shown.length ? shown[active].value : text);
          }
        }}
        style={{ ...COMBO_INPUT_STYLE, width: "100%", padding: "0 8px" }}
      />
      <ComboList anchor={anchor} shown={shown} active={active} hover={hover} setHover={setHover} onPick={commit} listRef={listRef} />
    </>
  );
}

const CHIP_STYLE: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 2,
  flex: "0 0 auto",
  height: 18,
  padding: "0 2px 0 6px",
  borderRadius: "var(--radius-sm)",
  background: "var(--color-primary-soft)",
  color: "var(--color-text)",
  fontSize: "0.92em",
  lineHeight: "18px",
  whiteSpace: "nowrap",
};

const CHIP_X_STYLE: CSSProperties = {
  border: "none",
  background: "transparent",
  padding: "0 2px",
  cursor: "pointer",
  color: "var(--color-text-secondary)",
  font: "inherit",
  lineHeight: 1,
};

/**
 * 여러 값 칸 편집기(`tokens`, 2026-12-02 사용자: 쉼표 글자는 지우려면 범위를 골라야 해서 칩으로).
 *
 * - 고른 값은 칩으로 보이고 칩의 × 로 하나씩 뺀다. 입력 칸이 빈 채 Backspace 는 마지막 칩을 뺀다.
 * - 입력 칸 글자로 후보를 거르고(이미 고른 값은 뺀다) 맨 위를 미리 고른다. 후보를 누르거나 쉼표를 치면 칩을 하나 넣고 편집을 이어 간다
 *   (쉼표는 고른 후보가 없으면 친 글자를 칩으로 — 목록 밖 값).
 * - Enter·Tab 은 고른 후보(없으면 친 글자)가 있으면 칩으로 넣고 이어 간다. 입력 칸이 비었고 고른 후보도 없으면 칩 그대로 저장해 끝낸다
 *   (그래서 값 넣기 = 글자 + Enter, 마치기 = 한 번 더 Enter).
 * - 쉼표가 든 글자를 붙여 넣으면 앞 조각은 칩, 마지막 조각은 입력 칸에 남는다.
 * - 저장 값 = 칩(+ 입력 칸 글자)을 `", "` 로 이은 글자 — 칸을 떠나면 입력 칸 글자까지 저장된다.
 * - 글자 키로 열면 칩은 두고 그 글자부터, Backspace·Delete 로 열면 칩을 다 비운다.
 */
function ComboChipsEditor(props: ComboEditorProps) {
  const [start] = useState(() => {
    const k = props.eventKey;
    if (k === "Backspace" || k === "Delete") return { chips: [] as string[], text: "" };
    return { chips: listOf(props.value), text: k && k.length === 1 && k !== "," ? k : "" };
  });
  const [chips, setChips] = useState<string[]>(start.chips);
  const [text, setText] = useState(start.text);
  const options = props.options ?? [];
  const shownFor = (t: string, cs: readonly string[]) => filterComboOptions(options, t).filter((o) => !cs.includes(o.value));
  const shown = shownFor(text, chips);
  const [active, setActive] = useState(() => comboDefaultActive(shownFor(start.text, start.chips), start.text));
  const [hover, setHover] = useState(-1);
  const [anchor, setAnchor] = useState<{ top: number; left: number; width: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const doneRef = useRef(false);

  const joined = (cs: readonly string[], t: string) => [...cs, t.trim()].filter((p) => p !== "").join(", ");
  const push = (cs: readonly string[], t: string) => props.onValueChange?.(joined(cs, t));

  useEffect(() => {
    // StrictMode(개발 서버)는 효과를 뗐다 다시 붙인다 — 뗄 때 켠 「끝남」 표시를 다시 붙일 때 푼다(안 풀면 저장이 모두 무시된다).
    doneRef.current = false;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    push(start.chips, start.text);
    const r = (boxRef.current ?? el).getBoundingClientRect();
    setAnchor({ top: r.bottom, left: r.left, width: r.width });
    return () => {
      doneRef.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useScrollActive(listRef, active);
  // 칩이 늘어 줄이 바뀌면 상자 높이가 달라지므로 목록 자리를 다시 잡는다.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const r = box.getBoundingClientRect();
    setAnchor((a) => (a && a.top === r.bottom && a.left === r.left && a.width === r.width ? a : { top: r.bottom, left: r.left, width: r.width }));
  }, [chips]);

  const setAll = (cs: string[], t: string) => {
    setChips(cs);
    setText(t);
    setActive(comboDefaultActive(shownFor(t, cs), t));
    push(cs, t);
    inputRef.current?.focus();
  };
  const add = (value: string) => {
    const v = value.trim();
    setAll(v === "" || chips.includes(v) ? chips : [...chips, v], "");
  };
  const remove = (i: number) => setAll(chips.filter((_, k) => k !== i), text);
  const picked = () => (active >= 0 && active < shown.length ? shown[active].value : text.trim() || null);
  const commit = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    const p = picked();
    props.onValueChange?.(joined(p != null && !chips.includes(p) ? [...chips, p] : chips, ""));
    (props.stopEditing ?? props.api?.stopEditing)?.();
  };

  return (
    <>
      <div
        ref={boxRef}
        data-testid="grid-combo-chips"
        onMouseDown={(e) => {
          // 칩 사이 빈 곳을 눌러도 입력 칸에 포커스를 둔다.
          if (e.target !== inputRef.current) e.preventDefault();
          inputRef.current?.focus();
        }}
        // 칸 위에 띄운 상자(열 정의 popup) — 칸보다 넓게 두고 칩이 많으면 줄을 바꿔 모두 보인다.
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 3,
          minWidth: 280,
          maxWidth: 520,
          minHeight: 28,
          padding: "3px 4px",
          boxSizing: "border-box",
          background: "var(--color-bg)",
        }}
      >
        {chips.map((c, i) => (
          <span key={`${c}\u0000${i}`} data-chip={c} style={CHIP_STYLE}>
            {c}
            <button type="button" aria-label={`${c} 지우기`} tabIndex={-1} style={CHIP_X_STYLE} onMouseDown={(e) => e.preventDefault()} onClick={() => remove(i)}>
              ×
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={shown.length > 0}
          aria-autocomplete="list"
          value={text}
          onChange={(e) => {
            const v = e.target.value;
            if (v.includes(",")) {
              // 붙여 넣기 — 앞 조각은 칩, 마지막 조각은 입력 칸.
              const sp = splitComboTokens(v);
              setAll([...chips, ...sp.done.filter((d, k, arr) => !chips.includes(d) && arr.indexOf(d) === k)], sp.last);
              return;
            }
            setText(v);
            setActive(comboDefaultActive(shownFor(v, chips), v));
            push(chips, v);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, shown.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, -1));
            } else if (e.key === "Enter" || e.key === "Tab") {
              // 고른 후보(없으면 친 글자)가 있으면 칩으로 넣고 이어 간다. 입력 칸이 비면 저장해 끝낸다(2026-12-02 사용자: 바로 나가 버림).
              e.preventDefault();
              const p = picked();
              if (p != null) add(p);
              else commit();
            } else if (e.key === ",") {
              e.preventDefault();
              const p = picked();
              if (p != null) add(p);
            } else if (e.key === "Backspace" && text === "" && chips.length > 0) {
              e.preventDefault();
              remove(chips.length - 1);
            }
          }}
          style={{ ...COMBO_INPUT_STYLE, height: 20, flex: "1 0 80px", minWidth: 80, padding: "0 4px" }}
        />
      </div>
      <ComboList anchor={anchor} shown={shown} active={active} hover={hover} setHover={setHover} onPick={add} listRef={listRef} />
    </>
  );
}
