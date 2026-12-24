"use client";

/**
 * 용도에 정해진 업무 정보와 태그 입력 칸. 등록 창과 상세가 함께 쓴다.
 * 칸은 서버가 준 용도 정의로 만든다. 용도나 항목이 늘어도 이 화면은 고치지 않는다.
 */
import { useState } from "react";
import { DETAIL_LABEL_CELL, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { Button, Input, LinkButton, Select, Textarea } from "@dk-oasis/shared/form";
import { useMasterCode } from "@dk-oasis/shared/master-code";
import { useMessage } from "@dk-oasis/shared/message-provider";
import { ToggleChipGroup } from "@dk-oasis/shared/toggle-chip-group";
import { createTag, type Photo, type Purpose, type PurposeItem, type Tag } from "./photo-api";
import { LINE_ITEM, tagGroups, toggleTag, withAttribute, type TagGroup } from "./photo-model";

/** 마스터 코드 LINE_CD 를 받지 못했을 때 보일 이름. */
const LINE_FALLBACK = { PL1: "1산세 라인", CR1: "1냉연 라인", CGL2: "2도금 라인", CGL3: "3도금 라인", CCL3: "3컬러 라인" };
/** 이보다 긴 항목은 여러 줄 칸으로 보인다. */
const LONG_TEXT = 100;
const TAG_NAME_MAX = 50;

export const useLines = () => useMasterCode("mdm", "LINE_CD", { fallback: LINE_FALLBACK });

/** 이름과 입력 칸 한 줄. */
export function FieldRow({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <tr>
      <th style={DETAIL_LABEL_CELL}>
        {label}
        {required ? " *" : ""}
      </th>
      <td style={DETAIL_VALUE_CELL}>{children}</td>
    </tr>
  );
}

function ItemInput({ item, value, onChange, disabled, blockedBy }: {
  item: PurposeItem; value: string; onChange: (v: string) => void; disabled: boolean; blockedBy?: string;
}) {
  const { options, labelOf } = useLines();
  const locked = disabled || Boolean(blockedBy);
  if (item.code === LINE_ITEM) {
    const known = !value || options.some((o) => o.value === value);
    const all = [{ value: "", label: "선택 안 함" }, ...options, ...(known ? [] : [{ value, label: labelOf(value) }])];
    return <Select aria-label={item.name} options={all} value={value} disabled={locked} onChange={onChange} />;
  }
  if (item.maxLength > LONG_TEXT) {
    return <Textarea aria-label={item.name} rows={2} maxLength={item.maxLength} value={value} disabled={locked} onChange={onChange} />;
  }
  return (
    <Input
      aria-label={item.name}
      maxLength={item.maxLength}
      inputMode={item.rule === "NUMBER" ? "numeric" : undefined}
      placeholder={blockedBy ? `${blockedBy} 입력 후 넣을 수 있습니다` : ""}
      value={value}
      disabled={locked}
      onChange={(v) => onChange(item.rule === "NUMBER" ? v.replace(/\D/g, "") : v)}
    />
  );
}

function TagRow({ group, all, tagIds, onChange, disabled, onCreated }: {
  group: TagGroup; all: readonly Tag[]; tagIds: string[]; onChange: (next: string[]) => void; disabled: boolean; onCreated: (tag: Tag) => void;
}) {
  const { showMessage } = useMessage();
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const picked = group.tags.filter((t) => tagIds.includes(t.tagId)).map((t) => t.tagId);

  const add = async () => {
    const text = (name ?? "").trim();
    if (!text) return;
    setBusy(true);
    try {
      const tag = await createTag(group.code, text);
      onCreated(tag);
      onChange(toggleTag([...all, tag], tagIds, tag.tagId));
      setName(null);
    } catch (e) {
      showMessage({ title: "오류", message: e instanceof Error ? e.message : String(e), alertType: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FieldRow label={group.name}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--spacing-xs) var(--spacing-sm)" }}>
        <ToggleChipGroup
          aria-label={group.name}
          size="md"
          labelFont="text"
          options={group.tags.map((t) => ({ value: t.tagId, label: t.name, disabled: !t.active && !picked.includes(t.tagId) }))}
          value={picked}
          readOnly={disabled}
          onChange={(next) => {
            // 사람은 하나씩 누르지만 AI 도우미는 여러 개를 한 번에 바꾼다. 떼는 것을 먼저 한다.
            const changed = [...picked.filter((id) => !next.includes(id)), ...next.filter((id) => !picked.includes(id))];
            if (changed.length > 0) onChange(changed.reduce((ids, id) => toggleTag(all, ids, id), tagIds));
          }}
          testId={`photo-tags-${group.code}`}
        />
        {disabled ? null : name === null ? (
          <LinkButton onClick={() => setName("")}>새로 만들기</LinkButton>
        ) : (
          <span style={{ display: "inline-flex", gap: "var(--spacing-xs)" }}>
            <Input
              autoFocus
              aria-label={`새 ${group.name}`}
              placeholder={`새 ${group.name}`}
              maxLength={TAG_NAME_MAX}
              style={{ width: 130 }}
              value={name}
              onChange={setName}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void add();
                }
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setName(null);
                }
              }}
            />
            <Button size="sm" disabled={busy || !name.trim()} onClick={() => void add()}>
              추가
            </Button>
          </span>
        )}
      </div>
    </FieldRow>
  );
}

export interface PhotoFieldsProps {
  purpose: Purpose;
  attributes: Record<string, string>;
  onAttributes: (next: Record<string, string>) => void;
  tags: readonly Tag[];
  tagIds: string[];
  onTagIds: (next: string[]) => void;
  onTagCreated: (tag: Tag) => void;
  /** 이미 붙어 있는 태그. 사용 중지한 태그도 떼거나 볼 수 있게 한다. */
  attached?: Photo["tags"];
  disabled?: boolean;
}

export function PhotoFields({ purpose, attributes, onAttributes, tags, tagIds, onTagIds, onTagCreated, attached = [], disabled = false }: PhotoFieldsProps) {
  const retired = attached
    .filter((a) => !tags.some((t) => t.tagId === a.tagId))
    .map((a): Tag => ({ ...a, groupName: a.groupCode, exclusive: false, active: false, fileCount: 0 }));
  const all = [...tags, ...retired];
  const nameOf = (code: string) => purpose.attributes.find((a) => a.code === code)?.name;
  const [main, notes] = [purpose.attributes.filter((a) => a.maxLength <= LONG_TEXT), purpose.attributes.filter((a) => a.maxLength > LONG_TEXT)];
  const row = (item: PurposeItem) => (
    <FieldRow key={item.code} label={item.name} required={item.required}>
      <ItemInput
        item={item}
        value={attributes[item.code] ?? ""}
        disabled={disabled}
        blockedBy={item.requires && !attributes[item.requires]?.trim() ? nameOf(item.requires) : undefined}
        onChange={(v) => onAttributes(withAttribute(purpose, attributes, item.code, v))}
      />
    </FieldRow>
  );
  return (
    <>
      {main.map(row)}
      {tagGroups(all).map((group) => (
        <TagRow key={group.code} group={group} all={all} tagIds={tagIds} onChange={onTagIds} disabled={disabled} onCreated={onTagCreated} />
      ))}
      {notes.map(row)}
    </>
  );
}
