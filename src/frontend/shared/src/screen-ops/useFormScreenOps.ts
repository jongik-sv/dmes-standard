"use client";

import { useEffect, useId, useRef } from "react";
import { useTabPage } from "../portal-shell/tab-page-context";
import { screenOpsKey } from "./hooks";
import { isRealDate } from "./values";
import { screenOpsStore } from "./store";
import type { ScreenCellCheck, ScreenGridHandle, ScreenOption } from "./types";

/** 입력 폼의 칸 하나. */
export interface FormScreenField {
  key: string;
  label: string;
  type?: "text" | "select" | "date";
  /** 고를 수 있는 값(select). */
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
  /** 지금 폼의 값. 열린 것이 없으면 null. */
  values: object | null;
  /** 지금 폼이 담은 것의 이름(공지번호 등). 새로 쓰는 중이면 "신규". */
  recordKey: string;
  /** 저장하지 않은 변경이 있는가. */
  dirty: boolean;
  /** 저장 중 등으로 막혔는가. */
  disabled?: boolean;
  /** 사람이 칸을 고친 것과 같은 길. */
  onChange: (key: string, value: string) => void;
  /** [신규] 단추와 같은 일. 없거나 권한이 없으면 주지 않는다. */
  onNew?: () => void;
}

/**
 * 상세 입력 폼을 화면 조작 등록소(screen-ops)에 올린다 — AI 도우미가 새로 쓰기를 시작하고 칸을 채운다. 저장은 하지 못한다.
 * 폼은 행이 하나뿐인 그리드처럼 다룬다(행 키 = recordKey). 포털 탭 밖이면 올리지 않는다. 렌더를 일으키지 않는다.
 */
export function useFormScreenOps(opts: UseFormScreenOpsOptions): void {
  const { tabId, pageId } = useTabPage();
  const owner = useId();
  const key = screenOpsKey(tabId, pageId);
  const ref = useRef(opts);
  ref.current = opts;

  useEffect(() => {
    if (!key) return undefined;
    const value = (column: string) => (ref.current.values as Record<string, unknown> | null)?.[column];
    const check = (rowKey: string, column: string, raw: unknown): ScreenCellCheck => {
      const { fields, values, recordKey, disabled } = ref.current;
      const no = (reason: string): ScreenCellCheck => ({ ok: false, reason });
      if (!values) return no("열린 입력이 없습니다. newForm 으로 새로 쓰기를 시작하거나 사용자에게 목록에서 고르라고 하세요.");
      if (disabled) return no("지금은 입력할 수 없습니다(처리 중).");
      if (rowKey !== recordKey) return no(`지금 폼은 ${recordKey} 입니다.`);
      const f = fields.find((x) => x.key === column);
      if (!f) return no(`없는 칸입니다. 쓸 수 있는 칸: ${fields.filter((x) => !x.readOnly).map((x) => `${x.key}(${x.label})`).join(", ")}`);
      if (f.readOnly) return no("사용자가 직접 골라야 하는 칸입니다.");
      const text = raw === null ? "" : String(raw);
      if (f.options && !f.options.some((o) => o.value === text)) return no(`쓸 수 있는 값: ${f.options.map((o) => `${JSON.stringify(o.value)}(${o.label})`).join(", ")}`);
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
        ref.current.onChange(column, String(c.after));
        return true;
      },
      getCell: (rowKey, column) => (rowKey === ref.current.recordKey ? (value(column) ?? "") : undefined),
      form: {
        recordKey: () => (ref.current.values ? ref.current.recordKey : null),
        canNew: () => !!ref.current.onNew && !ref.current.disabled,
        startNew: () => ref.current.onNew?.(),
        dateKeys: () => ref.current.fields.filter((f) => f.type === "date").map((f) => f.key),
      },
    };
    return screenOpsStore.registerGrid(key, owner, handle);
  }, [key, owner]);
}
