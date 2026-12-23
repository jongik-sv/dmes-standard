import { DatePicker, Input, Select, Textarea } from "@dk-oasis/shared/form";
import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import type { Cell, Field } from "./spec";

/** 상세 폼·등록 팝업의 입력 칸. 값은 화면에만 남고 저장하지 않는다. */
export function FieldList({
  fields,
  values,
  onChange,
}: {
  fields: Field[];
  values: Record<string, Cell | undefined>;
  onChange: (key: string, value: string) => void;
}) {
  return (
    <table className="mk-fields" style={DETAIL_TABLE_STYLE}>
      <tbody>
        {fields.map((field) => {
          const value = String(values[field.key] ?? "");
          const set = (next: string) => onChange(field.key, next);
          return (
            <tr key={field.key}>
              <th style={DETAIL_LABEL_CELL}>
                {field.required && <span className="form-required">*</span>}
                {field.label}
              </th>
              <td style={DETAIL_VALUE_CELL}>
                {field.type === "select" ? (
                  <Select aria-label={field.label} value={value} onChange={set} options={field.options} placeholder="선택" />
                ) : field.type === "date" ? (
                  <DatePicker value={value} onChange={set} />
                ) : field.type === "textarea" ? (
                  <Textarea aria-label={field.label} value={value} onChange={set} />
                ) : (
                  <Input aria-label={field.label} type={field.type} value={value} onChange={set} />
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
