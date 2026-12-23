"use client";

/** 사진 한 장을 누가 언제 어떻게 바꿨는지. 정보를 고친 이력과 태그 이력을 시각 순서로 합쳐 보인다. */
import { useEffect, useState } from "react";
import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL } from "@dk-oasis/shared/layout";
import { Button, NoticeBox, Spinner } from "@dk-oasis/shared/form";
import { Modal } from "@dk-oasis/shared/modal";
import { loadHistory, type Photo, type PhotoHistory, type Purpose, type TagHistory } from "./photo-api";
import { historyLabel, stampLabel, takenLabel } from "./photo-model";

interface Entry {
  at: string;
  by: string;
  text: string;
}

const valueLabel = (item: string, value: string | null) => (!value ? "없음" : item === "takenAt" ? takenLabel(value) : value);

export function toEntries(photo: Photo, changes: readonly PhotoHistory[], tags: readonly TagHistory[], purposes: readonly Purpose[]): Entry[] {
  const entries: Entry[] = [{ at: photo.createdAt, by: photo.createdBy, text: "사진 등록" }];
  for (const c of changes) {
    entries.push({
      at: c.changedAt,
      by: c.changedBy,
      text:
        c.item === "trash"
          ? c.after === "Y" ? "휴지통에 넣음" : "휴지통에서 되돌림"
          : `${historyLabel(c.item, purposes)}: ${valueLabel(c.item, c.before)}에서 ${valueLabel(c.item, c.after)}(으)로 바꿈`,
    });
  }
  for (const t of tags) {
    entries.push({ at: t.addedAt, by: t.addedBy, text: `「${t.name}」 태그 붙임` });
    if (t.removedAt) entries.push({ at: t.removedAt, by: t.removedBy ?? "", text: `「${t.name}」 태그 뗌` });
  }
  return entries.sort((a, b) => b.at.localeCompare(a.at));
}

export function HistoryModal({ photo, purposes, onClose }: { photo: Photo | null; purposes: readonly Purpose[]; onClose: () => void }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!photo) return;
    let alive = true;
    setEntries(null);
    setError("");
    loadHistory(photo.fileId).then(
      ([changes, tags]) => alive && setEntries(toEntries(photo, changes, tags, purposes)),
      (e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      alive = false;
    };
  }, [photo, purposes]);

  return (
    <Modal
      open={photo !== null}
      title="변경 이력"
      size="md"
      closeOnClickOutside
      resizeStorageKey="mqc.qca.photoMng.history"
      onClose={onClose}
      footer={<Button onClick={onClose}>닫기</Button>}
    >
      {error ? (
        <NoticeBox tone="danger" alert>{error}</NoticeBox>
      ) : !entries ? (
        <Spinner label="조회 중..." />
      ) : (
        <table style={DETAIL_TABLE_STYLE} data-testid="photo-history">
          <tbody>
            {entries.map((e, i) => (
              <tr key={i}>
                <th style={{ ...DETAIL_LABEL_CELL, fontVariantNumeric: "tabular-nums" }}>{stampLabel(e.at)}</th>
                <td style={DETAIL_VALUE_CELL}>{e.text}</td>
                <td style={{ ...DETAIL_VALUE_CELL, width: 110, color: "var(--color-text-muted)" }}>{e.by}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
