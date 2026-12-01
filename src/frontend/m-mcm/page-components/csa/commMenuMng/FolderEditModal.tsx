"use client";

/**
 * 「폴더 편집」 창 — 메뉴 폴더(TB_MCM_SEC_MENU_FLD) 한 개의 이름·표시 여부를 고쳐 바로 저장한다(saveCmMenuFld, commMenuMng 권한).
 * 권한 작업대 메뉴 칸 폴더 연필이 연다. 필수 검사·보낼 칸 모양은 메뉴 관리 「메뉴 필드 관리」 팝업과 같은 menu-folder.ts 를 쓴다.
 * 위치(상위 폴더)·순서·새 폴더는 메뉴 관리에서 한다.
 */
import { memo, useEffect, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { DETAIL_TABLE_STYLE, DETAIL_LABEL_CELL, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { Button, Input, Radio } from "@dk-oasis/shared/form";
import { MdmFieldLabel } from "@dk-oasis/shared/mdm-meta";
import { bizErrorText } from "@/lib/utils/biz-error";
import { searchCmMenuFld, saveCmMenuFld, type CommMenuMngFldRow } from "./api";
import { FOLDER_NM_MAX, folderRowError, folderSaveRow, normalizeViewYn } from "./menu-folder";

const VIEW_OPTIONS = [
  { value: "Y", label: "표시" },
  { value: "N", label: "미표시" },
];

export interface FolderEditModalProps {
  folderId: string;
  /** 저장한 뒤(창을 닫기 전) 부른다 — 부른 쪽이 다시 읽는다. */
  onSaved: (name: string) => void;
  onClose: () => void;
  /** 「메뉴 관리에서 열기 ↗」. 없으면 단추 없음. */
  onOpenFull?: () => void;
}

export const FolderEditModal = memo(function FolderEditModal({ folderId, onSaved, onClose, onOpenFull }: FolderEditModalProps) {
  const [row, setRow] = useState<CommMenuMngFldRow | null>(null);
  const [nm, setNm] = useState("");
  const [view, setView] = useState<"Y" | "N">("Y");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    searchCmMenuFld()
      .then((res) => {
        if (!alive) return;
        const hit = (res.ds_menuFldList ?? []).find((r) => String(r.MENU_ID ?? "") === folderId) ?? null;
        setRow(hit);
        setNm(String(hit?.MENU_NM ?? ""));
        setView(normalizeViewYn(hit?.MENU_VIEW_YN));
        if (!hit) setError("폴더를 찾지 못했습니다. 메뉴 관리에서 확인하세요.");
      })
      .catch((e: unknown) => alive && setError(bizErrorText(e, "폴더를 읽지 못했습니다.")))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [folderId]);

  const changed = !!row && (nm.trim() !== String(row.MENU_NM ?? "") || view !== normalizeViewYn(row.MENU_VIEW_YN));

  const save = async () => {
    if (!row || !changed) return;
    const next: CommMenuMngFldRow = { ...row, MENU_NM: nm.trim(), MENU_VIEW_YN: view, nativeeditor_status: "updated" };
    const msg = folderRowError(next);
    if (msg) {
      setError(msg);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveCmMenuFld([folderSaveRow(next)]);
      onSaved(nm.trim());
    } catch (e) {
      setError(bizErrorText(e, "저장하지 못했습니다."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title={`폴더 편집 — ${row?.MENU_NM ?? folderId}`}
      size="sm"
      onClose={saving ? undefined : onClose}
      footer={
        <>
          {onOpenFull && (
            <Button title="위치·순서·새 폴더는 메뉴 관리에서 합니다" onClick={onOpenFull} disabled={saving}>
              메뉴 관리에서 열기 ↗
            </Button>
          )}
          <Button onClick={onClose} disabled={saving}>
            취소
          </Button>
          <Button variant="primary" onClick={() => void save()} disabled={!changed || saving || loading}>
            {saving ? "저장 중…" : "저장"}
          </Button>
        </>
      }
    >
      <p style={{ margin: "0 0 8px", fontSize: 12 }}>저장하면 바로 반영됩니다(초안에 담기지 않습니다).</p>
      <table style={DETAIL_TABLE_STYLE}>
        <tbody>
          <tr>
            <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="MENU_ID" label="폴더 ID" /></th>
            <td style={DETAIL_VALUE_CELL}>
              <Input value={folderId} readOnly />
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="MENU_NM" label="폴더 이름" required /></th>
            <td style={DETAIL_VALUE_CELL}>
              <Input value={nm} onChange={setNm} maxLength={FOLDER_NM_MAX} disabled={loading || saving || !row} aria-label="폴더 이름" autoComplete="off" />
            </td>
          </tr>
          <tr>
            <th style={DETAIL_LABEL_CELL}><MdmFieldLabel name="MENU_VIEW_YN" label="표시 여부" /></th>
            <td style={DETAIL_VALUE_CELL}>
              <Radio
                name="MENU_VIEW_YN"
                value={view}
                options={VIEW_OPTIONS}
                disabled={loading || saving || !row}
                onChange={(v) => setView(v === "N" ? "N" : "Y")}
              />
            </td>
          </tr>
        </tbody>
      </table>
      {error && (
        <div role="alert" style={{ marginTop: 8, color: "var(--color-danger)", fontSize: 12 }}>
          {error}
        </div>
      )}
    </Modal>
  );
});
