"use client";

import { useEffect, useId, useRef } from "react";
import { flushSync } from "react-dom";
import { useTabPage } from "../portal-shell/tab-page-context";
import { screenOpsKey } from "./hooks";
import { isRealDate } from "./values";
import { screenOpsStore } from "./store";
import type { ScreenCellCheck, ScreenGridHandle, ScreenOption } from "./types";

/** 입력 폼의 칸 하나. */
export interface FormScreenField {
  key: string;
  label: string;
  /** multi 는 여럿을 고르는 칸 — 값은 쉼표로 이은 글이다(배열 값은 이어서 낸다). */
  type?: "text" | "number" | "select" | "multi" | "date";
  /** 고를 수 있는 값(select·multi). 참·거짓 칸은 "Y"·"N" 처럼 선택지로 적는다. */
  options?: readonly ScreenOption[];
  maxLength?: number;
  /** 밖에서 값을 넣을 수 없는 칸(표시 전용, 팝업으로 고르는 칸). */
  readOnly?: boolean;
}

export interface UseFormScreenOpsOptions {
  /** 폼 이름표. 같은 탭의 그리드 gridId 와 다르게 짓는다. */
  formId: string;
  title: string;
  fields: readonly FormScreenField[];
  /** 지금 폼의 값. 열린 것이 없으면 null. 비밀번호처럼 밖에 내면 안 되는 칸은 fields 에 넣지 않는다. */
  values: object | null;
  /** 지금 폼이 담은 것의 이름(공지번호 등). 새로 쓰는 중이면 "신규". */
  recordKey: string;
  /** 저장하지 않은 변경이 있는가. */
  dirty: boolean;
  /** 저장 중 등으로 막혔는가. */
  disabled?: boolean;
  /** 대화 상자 안의 폼인가 — 그 대화 상자 하나가 열려 있어도 칸을 채운다. */
  dialog?: boolean;
  /** 사람이 칸을 고친 것과 같은 길. 값은 글자로 온다(multi 는 쉼표로 이은 글). */
  onChange: (key: string, value: string) => void;
  /** [신규] 단추와 같은 일. 없거나 권한이 없으면 주지 않는다. */
  onNew?: () => void;
}

/**
 * 상세 입력 폼을 화면 조작 등록소(screen-ops)에 올린다 — AI 도우미가 새로 쓰기를 시작하고 칸을 채운다. 저장은 하지 못한다.
 * 폼은 행이 하나뿐인 그리드처럼 다룬다(행 키 = recordKey). 포털 탭 밖이면 올리지 않는다. 렌더를 일으키지 않는다.
 * 대화 상자 폼은 두 곳에서 같은 formId 로 부른다 — 화면(여는 쪽, values null 과 onNew)과 대화 상자(values 와 onChange).
 */
export function useFormScreenOps(opts: UseFormScreenOpsOptions): void {
  const { tabId, pageId } = useTabPage();
  const owner = useId();
  const key = screenOpsKey(tabId, pageId);
  const ref = useRef(opts);
  ref.current = opts;

  useEffect(() => {
    if (!key) return undefined;
    const value = (column: string): unknown => {
      const v = (ref.current.values as Record<string, unknown> | null)?.[column];
      return Array.isArray(v) ? v.join(",") : v;
    };
    const check = (rowKey: string, column: string, raw: unknown): ScreenCellCheck => {
      const { fields, values, recordKey, disabled } = ref.current;
      const no = (reason: string): ScreenCellCheck => ({ ok: false, reason });
      if (!values) return no("열린 입력이 없습니다. newForm 으로 새로 쓰기를 시작하거나 사용자에게 목록에서 고르라고 하세요.");
      if (disabled) return no("지금은 입력할 수 없습니다(처리 중).");
      if (rowKey !== recordKey) return no(`지금 폼은 ${recordKey} 입니다.`);
      const f = fields.find((x) => x.key === column);
      if (!f) return no(`없는 칸입니다. 쓸 수 있는 칸: ${fields.filter((x) => !x.readOnly).map((x) => `${x.key}(${x.label})`).join(", ")}`);
      if (f.readOnly) return no("사용자가 직접 골라야 하는 칸입니다.");
      let text = raw === null ? "" : String(raw);
      const options = f.options;
      if (options) {
        // 선택지가 많아 값을 다 싣지 못했을 수 있다 — 이름이 하나로 맞으면 받는다.
        const pick = (t: string): string | null => {
          if (options.some((o) => o.value === t)) return t;
          const named = options.filter((o) => o.label === t);
          return named.length === 1 ? named[0].value : null;
        };
        const parts = f.type === "multi" ? text.split(",").map((t) => t.trim()).filter(Boolean) : [text];
        const picked = parts.map(pick);
        const bad = parts.filter((_, i) => picked[i] === null);
        if (bad.length > 0) {
          const near = options.filter((o) => bad.some((b) => b !== "" && o.label.includes(b)));
          const show = (near.length > 0 ? near : options).slice(0, 30).map((o) => `${JSON.stringify(o.value)}(${o.label})`);
          return no(`없는 값입니다: ${bad.join(", ") || '""'}. 쓸 수 있는 값: ${show.join(", ") || "없음"}${options.length > show.length ? " 등" : ""}`);
        }
        text = picked.join(",");
      }
      if (f.type === "number" && text !== "" && !Number.isFinite(Number(text))) return no("숫자로 적으세요.");
      if (f.type === "date" && text !== "" && !isRealDate(text)) return no("있는 날짜를 YYYY-MM-DD 로 적으세요.");
      if (f.maxLength && text.length > f.maxLength) return no(`${f.maxLength}자 이하로 적으세요.`);
      return { ok: true, before: value(column) ?? "", after: text, columnLabel: f.label };
    };
    let version = 0;
    let seen: unknown;
    const handle: ScreenGridHandle = {
      get gridId() {
        return ref.current.formId;
      },
      rowKey: "__key",
      title: () => ref.current.title,
      columns: () =>
        ref.current.fields.map((f) => ({
          key: f.key,
          label: f.label,
          type: "string",
          editable: !f.readOnly,
          options: f.options,
        })),
      rows() {
        const { values, fields, recordKey } = ref.current;
        if (!values) return { rows: [], hidden: 0 };
        return { rows: [{ __key: recordKey, ...Object.fromEntries(fields.map((f) => [f.key, value(f.key) ?? ""])) }], hidden: 0 };
      },
      rowCount: () => (ref.current.values ? 1 : 0),
      loading: () => false,
      version() {
        if (seen !== ref.current.values) {
          seen = ref.current.values;
          version += 1;
        }
        return version;
      },
      editedCount: () => (ref.current.dirty ? 1 : 0),
      acceptsValues: () => true,
      checkCell: check,
      setCell(rowKey, column, v) {
        const c = check(rowKey, column, v);
        if (!c.ok) return false;
        // 다음 칸을 넣기 전에 그린다 — 화면이 이전 값을 펼쳐 쓰는 처리기여도 앞 칸이 지워지지 않는다.
        flushSync(() => ref.current.onChange(column, String(c.after)));
        return true;
      },
      getCell: (rowKey, column) => (rowKey === ref.current.recordKey ? (value(column) ?? "") : undefined),
      form: {
        recordKey: () => (ref.current.values ? ref.current.recordKey : null),
        canNew: () => !!ref.current.onNew && !ref.current.disabled,
        startNew: () => ref.current.onNew?.(),
        dialog: () => !!ref.current.dialog,
        fieldType: (column) => ref.current.fields.find((f) => f.key === column)?.type ?? "text",
      },
    };
    return screenOpsStore.registerGrid(key, owner, handle);
  }, [key, owner]);
}
