"use client";

import { memo, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { Select } from "@mantine/core";
import clsx from "clsx";
import { useScreenControl } from "../../screen-ops/useScreenControl";

export interface ComboBoxProps {
  /** 원본 데이터 배열 (string[] 또는 object[]) */
  data: any[];
  /** value로 사용할 필드명 (기본: "value") */
  valueField?: string;
  /** 표시 텍스트로 사용할 필드명 (기본: "label") */
  labelField?: string;
  /** 선택된 value */
  value?: string;
  /** 값 변경 콜백 (value, 원본 객체) */
  onChange?: (value: string, item?: any) => void;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  error?: string;
  id?: string;
  className?: string;
  style?: CSSProperties;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  /**
   * Creatable 모드 활성화. 입력 텍스트가 기존 옵션과 일치하지 않을 때
   * 드롭다운 하단에 "+ '...' 신규 생성" 항목이 노출된다. 선택 시 호출됨.
   */
  onCreateNew?: (text: string) => void;
  /** Creatable 항목 라벨 포맷 (기본: `+ "{text}" 신규 생성`) */
  createLabel?: (text: string) => string;
  /**
   * 드롭다운에 한 번에 렌더할 최대 항목 수. 대용량(수만~수십만) 옵션을 받을 때
   * 초기 렌더/필터링이 폭주하지 않도록 캡을 둔다. 미지정 시 무제한.
   */
  maxVisible?: number;
}

interface ResolvedOption {
  value: string;
  label: string;
  raw: any;
}

function mergeDescribedBy(...values: Array<string | undefined>): string | undefined {
  const ids = values.flatMap((value) => value?.split(/\s+/) ?? []).filter(Boolean);
  return ids.length > 0 ? [...new Set(ids)].join(" ") : undefined;
}

function resolveOptions(data: any[], valueField: string, labelField: string): ResolvedOption[] {
  return data.map((item) => {
    if (typeof item === "string") {
      return { value: item, label: item, raw: item };
    }
    return {
      value: String(item[valueField] ?? ""),
      label: String(item[labelField] ?? item[valueField] ?? ""),
      raw: item,
    };
  });
}

export const ComboBox = memo(function ComboBox({
  data,
  valueField = "value",
  labelField = "label",
  value = "",
  onChange,
  placeholder = "",
  disabled = false,
  readOnly = false,
  error,
  id,
  className = "",
  style,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  onCreateNew,
  createLabel,
  maxVisible,
}: ComboBoxProps) {
  const autoId = useId();
  const comboId = id || autoId;
  const errorId = `${comboId}-error`;

  const options = useMemo(() => resolveOptions(data, valueField, labelField), [data, valueField, labelField]);

  // 선택된 옵션과 입력창에 보일 글자 — 렌더마다 목록을 훑지 않도록 options·value 가 바뀔 때만 구한다.
  const selected = useMemo(() => options.find((o) => o.value === value), [options, value]);
  const selectedText = selected ? selected.label : value || "";

  // 검색어를 직접 제어한다 — onCreateNew 노출 판정과 표시 텍스트 동기화에 필요하다.
  // 처음 값부터 선택 라벨로 시작해, 값이 있는 콤보가 마운트 직후 한 번 더 그려지지 않게 한다.
  const [searchValue, setSearchValue] = useState(selectedText);

  // value 가 현재 옵션 목록에 없어도(대용량 데이터의 maxVisible 캡 등으로 화면에 없을 수 있다)
  // 입력창 표시가 사라지지 않도록 임시 항목을 앞에 추가한다.
  const selectData = useMemo(() => {
    if (value && !selected) {
      return [{ value, label: value }, ...options];
    }
    return options;
  }, [options, value, selected]);

  // value(선택된 옵션)가 바뀌면 검색어를 그 라벨로 동기화한다. value 는 그대로이고 options 만
  // 바뀐 경우에는, 검색어가 마지막으로 맞춰 둔 텍스트와 같을 때(사용자가 손대지 않았을 때)만
  // 새 라벨로 맞춘다. 사용자가 치고 있던 글자는 목록 응답이 늦게 도착해도 지킨다.
  const syncedRef = useRef<{ value: string; text: string } | null>(null);
  const searchRef = useRef(searchValue);
  searchRef.current = searchValue;
  useEffect(() => {
    const text = selectedText;
    const prev = syncedRef.current;
    if (prev && prev.value === value && searchRef.current !== prev.text) return;
    syncedRef.current = { value, text };
    if (searchRef.current !== text) setSearchValue(text);
  }, [value, selectedText]);

  const trimmed = searchValue.trim();
  const showCreateItem = !!onCreateNew && trimmed.length > 0 && !options.some((o) => o.label === trimmed);

  const resolvedAriaInvalid = ariaInvalid ?? !!error;
  const resolvedAriaDescribedBy = mergeDescribedBy(ariaDescribedBy, error ? errorId : undefined);

  useScreenControl({
    el: comboId,
    type: "select",
    value: value || "",
    ownLabel: ariaLabel ?? placeholder,
    hint: placeholder,
    options: () => [{ value: "", label: "" }, ...options.filter((o) => o.value !== "")],
    locked: disabled || readOnly || !onChange,
    set: (text) => onChange?.(text, options.find((o) => o.value === text)?.raw),
  });

  return (
    <Select
      id={comboId}
      searchable
      data={selectData}
      value={value || null}
      onChange={(v) => {
        const item = v == null ? undefined : options.find((o) => o.value === v)?.raw;
        onChange?.(v ?? "", item);
      }}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      limit={maxVisible}
      placeholder={placeholder}
      disabled={disabled}
      readOnly={readOnly}
      comboboxProps={{ withinPortal: false }}
      nothingFoundMessage={
        showCreateItem ? (
          <button
            type="button"
            className="form-combobox-create"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onCreateNew?.(trimmed)}
          >
            {(createLabel ?? ((t) => `+ "${t}" 신규 생성`))(trimmed)}
          </button>
        ) : undefined
      }
      error={
        error ? (
          <span id={errorId} className="form-error-message" role="alert">
            {error}
          </span>
        ) : undefined
      }
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      // Mantine Select(InputBase 계열)는 자신의 error prop 으로만 aria-invalid/
      // aria-describedby 를 계산해 외부 주입값을 덮어써 버린다(Input.tsx 절 참고).
      // attributes.input 으로 SSR/CSR 첫 페인트부터 최종값을 강제한다.
      attributes={{
        input: {
          "aria-invalid": resolvedAriaInvalid ? "true" : "false",
          ...(resolvedAriaDescribedBy ? { "aria-describedby": resolvedAriaDescribedBy } : {}),
        },
      }}
      className={clsx("form-combobox", error && "form-error", className)}
      style={style}
    />
  );
});
