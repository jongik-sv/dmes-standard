"use client";

/** 코일 연결 등록 — 공정마다 들어간 코일과 나온 코일을 한 줄씩 넣는다. Excel 표를 그대로 붙여넣을 수 있다. */
import { useState } from "react";
import { IconPlus, IconTrash, IconX } from "@tabler/icons-react";
import { PanelFrame } from "@dk-oasis/shared/layout";
import { Button, Checkbox, IconButton, Input, LinkButton, NoticeBox, useBusy } from "@dk-oasis/shared/form";
import { useConfirm, useMessage } from "@dk-oasis/shared/message-provider";
import { cancelCoilLink, saveCoilLinks, type CoilLink } from "./photo-api";
import { emptyLink, isBlankLink, linkProblem, parseLinks, toLinkInputs, type LinkRow } from "./folder-model";

const COLUMNS: { key: Exclude<keyof LinkRow, "error">; label: string; width: string; placeholder: string }[] = [
  { key: "processCode", label: "공정", width: "17%", placeholder: "" },
  { key: "fromCoilId", label: "들어간 코일", width: "24%", placeholder: "" },
  { key: "toCoilId", label: "나온 코일", width: "24%", placeholder: "" },
  { key: "workAt", label: "작업일", width: "21%", placeholder: "2026-12-04" },
];
const CELL: React.CSSProperties = { padding: "2px", borderBottom: "1px solid var(--color-border-light)", verticalAlign: "top" };

export interface LinkFormProps {
  /** 앞 공정을 모르는 코일. 첫 줄의 나온 코일에 넣어 둔다. */
  coilId: string;
  /** 이미 등록된 연결. 잘못 넣은 것을 취소한다. */
  links: readonly CoilLink[];
  canDelete: boolean;
  onClose: () => void;
  /** 바뀐 것이 있으면 부른다. `done` 이면 모두 저장된 것이다. */
  onChanged: (done: boolean) => void;
}

export function LinkForm({ coilId, links, canDelete, onClose, onChanged }: LinkFormProps) {
  const { showMessage } = useMessage();
  const confirm = useConfirm();
  const { isBusy, run } = useBusy();
  const [rows, setRows] = useState<LinkRow[]>([emptyLink(coilId)]);
  const [firstIsRaw, setFirstIsRaw] = useState(false);
  const filled = rows.filter((row) => !isBlankLink(row));
  const problems = filled.filter((row) => linkProblem(row) !== null).length;
  const busy = isBusy("save");

  const change = (at: number, key: keyof LinkRow, value: string) =>
    setRows((prev) => prev.map((row, i) => (i === at ? { ...row, [key]: value, error: undefined } : row)));

  const paste = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData("text/plain");
    // 칸 하나에 번호 하나를 붙이는 것은 그대로 둔다.
    if (!/[\t\n]/.test(text.trim())) return;
    e.preventDefault();
    const pasted = parseLinks(text);
    // 첫 줄에 넣어 둔 번호만 있는 줄은 붙여넣은 표로 바꾼다.
    setRows((prev) => [...prev.filter((row) => row.fromCoilId.trim() || row.workAt.trim()), ...pasted]);
  };

  const showError = (e: unknown) => showMessage({ title: "오류", message: e instanceof Error ? e.message : String(e), alertType: "error" });

  const save = () =>
    run("save", async () => {
      try {
        const { results } = await saveCoilLinks(toLinkInputs(filled, firstIsRaw));
        const rejected = results.filter((r) => r.status === "REJECTED");
        if (rejected.length === 0) {
          showMessage({ message: `${filled.length}줄을 연결했습니다.`, alertType: "success", toast: true });
          onChanged(true);
          return;
        }
        // 저장된 줄은 빼고 고칠 줄만 남긴다.
        setRows(rejected.map((r) => ({ ...filled[r.row - 1], error: r.message ?? "저장하지 못함" })));
        if (!rejected.some((r) => r.row === 1)) setFirstIsRaw(false);
        if (rejected.length < filled.length) onChanged(false);
      } catch (e) {
        showError(e);
      }
    });

  const cancel = async (link: CoilLink) => {
    if (!(await confirm(`이 연결을 취소하시겠습니까? 들어간 코일 ${link.fromCoilId}, 나온 코일 ${link.toCoilId}. 사진은 지워지지 않습니다.`))) return;
    await run("save", async () => {
      try {
        await cancelCoilLink(link.linkId);
        onChanged(false);
      } catch (e) {
        showError(e);
      }
    });
  };

  return (
    <PanelFrame title="코일 연결 등록" testId="photo-link-form" right={<IconButton icon={<IconX size={16} />} label="닫기" onClick={onClose} />}>
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--spacing-md)", padding: "var(--spacing-md)", fontSize: "var(--font-size-md)" }} onPaste={paste}>
        <p style={{ margin: 0, color: "var(--color-text-secondary)" }}>공정마다 들어간 코일과 나온 코일을 한 줄씩 넣습니다. Excel 에서 네 칸을 복사해 표에 붙여넣을 수 있습니다.</p>
        <table style={{ width: "100%", tableLayout: "fixed", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.key} scope="col" style={{ ...CELL, width: c.width, padding: "6px 4px", textAlign: "left", fontSize: "var(--font-size-sm)", fontWeight: 600 }}>{c.label}</th>
              ))}
              <th style={CELL} aria-label="줄 빼기" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const problem = isBlankLink(row) ? null : linkProblem(row);
              return (
                <tr key={i} data-testid={`photo-link-row-${i}`}>
                  {COLUMNS.map((c) => (
                    <td key={c.key} style={CELL}>
                      <Input aria-label={`${i + 1}번째 줄 ${c.label}`} maxLength={30} placeholder={c.placeholder} value={row[c.key]} disabled={busy} onChange={(v) => change(i, c.key, v)} />
                      {c.key === "toCoilId" && problem ? <span role="alert" style={{ fontSize: "var(--font-size-xs)", color: "var(--color-danger)" }}>{problem}</span> : null}
                    </td>
                  ))}
                  <td style={{ ...CELL, textAlign: "center" }}>
                    <IconButton icon={<IconTrash size={16} />} label={`${i + 1}번째 줄 빼기`} disabled={busy || rows.length === 1} onClick={() => setRows((prev) => prev.filter((_, at) => at !== i))} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Checkbox label="첫 줄의 들어간 코일은 원재료입니다" checked={firstIsRaw} disabled={busy} onChange={setFirstIsRaw} />
        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--spacing-sm)" }}>
          <Button variant="primary" disabled={busy || filled.length === 0 || problems > 0} onClick={() => void save()}>{filled.length > 0 ? `${filled.length}줄 저장` : "저장"}</Button>
          <Button disabled={busy} onClick={() => setRows((prev) => [...prev, emptyLink()])}><IconPlus size={14} /> 줄 추가</Button>
        </div>
        {links.length > 0 ? (
          <section>
            <h3 style={{ margin: "0 0 var(--spacing-xs)", fontSize: "var(--font-size-md)", fontWeight: 600 }}>등록된 연결 {links.length}개</h3>
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {links.map((link) => (
                <li key={link.linkId} style={{ display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs) var(--spacing-md)", padding: "4px 0", borderBottom: "1px solid var(--color-border-light)" }}>
                  <span style={{ flex: "1 1 200px" }}>{link.fromCoilId}에서 {link.toCoilId}</span>
                  <span>{link.processCode ?? ""} {link.workAt.slice(0, 10)}</span>
                  {canDelete ? <LinkButton onClick={() => void cancel(link)}>취소</LinkButton> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <NoticeBox>새 MES 가 연결되면 공정이 끝날 때마다 저절로 들어옵니다. 여기서는 빠진 것만 채우면 됩니다.</NoticeBox>
      </div>
    </PanelFrame>
  );
}
