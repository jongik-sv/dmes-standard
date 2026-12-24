"use client";

/** 고른 사진 한 장 — 큰 그림, 같은 묶음의 사진 띠, 고칠 수 있는 업무 정보. */
import { IconDownload, IconHistory, IconPhotoPlus } from "@tabler/icons-react";
import { DETAIL_TABLE_STYLE, PanelFrame } from "@dk-oasis/shared/layout";
import { DateTimePicker, IconButton, NoticeBox } from "@dk-oasis/shared/form";
import { ImagePreview, ImageStrip, formatFileSize, imageTypeLabel } from "@dk-oasis/shared/image-gallery";
import { FieldRow, PhotoFields } from "./PhotoFields";
import { downloadUrl, originalUrl, thumbnailUrl, type Photo, type Purpose, type Tag } from "./photo-api";
import { durationLabel, groupNounOf, hasOriginal, isVideo, stampLabel, takenLabel, toStripItem, type Draft } from "./photo-model";

/** 실패해도(로그인 끝남 등) 화면이 오류 글로 바뀌지 않게, 주소를 옮기지 않고 내려받기로 연다. 이름은 서버가 준다. */
function download(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = "";
  a.click();
}

export interface PhotoDetailProps {
  photo: Photo;
  /** 같은 묶음의 사진. 띠와 이전·다음 단추가 이 순서를 따른다. */
  siblings: readonly Photo[];
  purpose: Purpose;
  tags: readonly Tag[];
  draft: Draft;
  busy: boolean;
  onDraft: (next: Draft) => void;
  onSelect: (photo: Photo) => void;
  onOpen: () => void;
  /** 등록 권한이 없으면 주지 않는다. */
  onAdd?: () => void;
  onHistory: () => void;
  onTagCreated: (tag: Tag) => void;
}

export function PhotoDetail({ photo, siblings, purpose, tags, draft, busy, onDraft, onSelect, onOpen, onAdd, onHistory, onTagCreated }: PhotoDetailProps) {
  const at = siblings.findIndex((p) => p.fileId === photo.fileId);
  const go = (step: number) => {
    const next = siblings[at + step];
    return at >= 0 && next ? () => onSelect(next) : undefined;
  };
  const video = isVideo(photo);
  const original = hasOriginal(photo);
  const trashed = photo.trashedAt !== null;
  const group = photo.attributes[purpose.groupBy] ?? "";
  const facts = [
    video ? `${durationLabel(photo.durationMs)} 동영상` : "",
    `${photo.width.toLocaleString()} × ${photo.height.toLocaleString()}`,
    imageTypeLabel(photo.contentType),
    formatFileSize(photo.fileSize),
  ].filter(Boolean).join(", ");

  return (
    <PanelFrame
      title={group}
      testId="photo-detail"
      right={
        <>
          {siblings.length > 1 && at >= 0 ? (
            <span style={{ marginRight: "var(--spacing-xs)", fontSize: "var(--font-size-sm)", fontVariantNumeric: "tabular-nums" }} data-testid="photo-position">
              {at + 1} / {siblings.length}
            </span>
          ) : null}
          {trashed || !onAdd ? null : <IconButton icon={<IconPhotoPlus size={16} />} label={`이 ${groupNounOf(purpose)}에 사진 추가`} onClick={onAdd} />}
          <IconButton icon={<IconHistory size={16} />} label="변경 이력" onClick={onHistory} />
          <IconButton icon={<IconDownload size={16} />} label="원본 내려받기" disabled={!original} onClick={() => download(downloadUrl(photo.fileId))} />
        </>
      }
    >
      <ImagePreview
        src={thumbnailUrl(photo.fileId, "large")}
        alt={`${group} ${takenLabel(photo.takenAt)}`}
        height={300}
        video={video && original ? originalUrl(photo.fileId) : undefined}
        onOpen={onOpen}
        onPrev={go(-1)}
        onNext={go(1)}
        testId="photo-preview"
      />
      {siblings.length > 1 ? (
        <div style={{ padding: "var(--spacing-xs)", borderBottom: "1px solid var(--color-border-light)" }}>
          <ImageStrip
            aria-label={`${group} 사진`}
            items={siblings.map(toStripItem).map((i) => ({ ...i, note: undefined }))}
            selectedId={photo.fileId}
            itemHeight={48}
            wrap={false}
            onSelect={(id) => {
              const next = siblings.find((p) => p.fileId === id);
              if (next) onSelect(next);
            }}
            onOpen={onOpen}
            testId="photo-siblings"
          />
        </div>
      ) : null}
      {original ? null : (
        <div style={{ padding: "var(--spacing-sm)" }}>
          <NoticeBox testId="photo-exported">
            원본은 서버 밖으로 내보내 여기에는 축소 이미지만 있습니다. 원본이 필요하면 사진 서버 관리자에게 요청하세요. 보관 위치: {photo.exportedTo ?? "기록 없음"}
          </NoticeBox>
        </div>
      )}
      {trashed ? (
        <div style={{ padding: "var(--spacing-sm)" }}>
          <NoticeBox tone="warning">
            {photo.trashedBy} 님이 {stampLabel(photo.trashedAt!)}에 휴지통에 넣었습니다. 되돌리면 다시 고칠 수 있습니다.
          </NoticeBox>
        </div>
      ) : null}
      <table style={DETAIL_TABLE_STYLE}>
        <tbody>
          <PhotoFields
            purpose={purpose}
            attributes={draft.attributes}
            onAttributes={(attributes) => onDraft({ ...draft, attributes })}
            tags={tags}
            tagIds={draft.tagIds}
            onTagIds={(tagIds) => onDraft({ ...draft, tagIds })}
            onTagCreated={onTagCreated}
            attached={photo.tags}
            disabled={trashed || busy}
          />
          <FieldRow label="촬영 일시" required>
            <DateTimePicker aria-label="촬영 일시" value={draft.takenAt} disabled={trashed || busy} onChange={(takenAt) => takenAt && onDraft({ ...draft, takenAt })} />
          </FieldRow>
          <FieldRow label="등록">
            {photo.createdBy} {stampLabel(photo.createdAt)}
          </FieldRow>
          <FieldRow label="파일">
            <span style={{ overflowWrap: "anywhere" }}>{photo.originalName}</span>
            <br />
            <span style={{ color: "var(--color-text-muted)" }}>{facts}</span>
          </FieldRow>
        </tbody>
      </table>
    </PanelFrame>
  );
}
