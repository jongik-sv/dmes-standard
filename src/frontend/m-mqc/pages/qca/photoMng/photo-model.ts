/** 사진 관리 — 조회 조건, 입력 검사, 표시 글을 만드는 순수 함수. */
import type { ImageFileRule, ImageGalleryItem, ImageStripItem } from "@dk-oasis/shared/image-gallery";
import { thumbnailUrl, type Photo, type PhotoGroups, type PhotoPage, type Purpose, type PurposeItem, type Tag } from "./photo-api";

/** 사진을 보는 방법. 묶음(코일·샘플)마다 한 줄, 사진마다 한 칸, 폴더, 휴지통. */
export type View = "group" | "list" | "folder" | "trash";

export interface Filters {
  purpose: string;
  /** 묶는 항목(코일 번호 등)의 앞부분. */
  group: string;
  fromDt: string;
  toDt: string;
  /** 태그 ID, 비면 전체, `NO_DEFECT_TAG` 면 불량 유형을 아직 정하지 않은 사진. */
  defect: string;
  lineCd: string;
}

/** 사진 한 장의 고칠 수 있는 값. */
export interface Draft {
  attributes: Record<string, string>;
  /** `yyyy-MM-dd HH:mm:ss` */
  takenAt: string;
  tagIds: string[];
}

export const DEFECT_GROUP = "DEFECT";
export const NO_DEFECT_TAG = "NONE";
/** 태그 그룹 가운데 이 화면에서 보이지 않는 것. 학습 기능을 만들 때 다시 정한다. */
const HIDDEN_TAG_GROUPS = new Set(["USAGE"]);
export const LINE_ITEM = "LINE_CD";

export const GROUP_PAGE_SIZE = 20;
export const PHOTO_PAGE_SIZE = 60;
/** 묶음 한 줄에 처음 펼치는 사진 수. 넘으면 「n장 더」로 편다. */
export const GROUP_TOP = 12;
/** 한 묶음에서 한 번에 받는 최대 사진 수(MMS 의 한 쪽 상한). */
export const GROUP_ALL = 200;

/** 서버(MMS)와 같은 규칙. */
export const PHOTO_RULE: ImageFileRule = {
  accept: ["image/jpeg", "image/png", "video/mp4", "video/quicktime"],
  maxBytes: 100 * 1024 * 1024,
  maxFiles: 30,
};

export const emptyFilters = (purpose: string): Filters => ({ purpose, group: "", fromDt: "", toDt: "", defect: "", lineCd: "" });

export const groupItemOf = (purpose: Purpose | undefined): PurposeItem | undefined =>
  purpose?.attributes.find((a) => a.code === purpose.groupBy);

/** 묶음을 부르는 말. `코일 번호` → `코일` */
export const groupNounOf = (purpose: Purpose | undefined) => (groupItemOf(purpose)?.name ?? "묶음").replace(/\s*번호$/, "");

export const has = (purpose: Purpose | undefined, code: string) => purpose?.attributes.some((a) => a.code === code) ?? false;

/** 화면 조건 → MMS 조회 조건. 고른 용도에 없는 항목(샘플의 공정 등)은 보내지 않는다. */
export function toQuery(filters: Filters, purpose: Purpose, view: View): URLSearchParams {
  const q = new URLSearchParams({ purpose: purpose.code });
  const group = filters.group.trim();
  if (group) q.set(`attr.${purpose.groupBy}`, `${group}*`);
  if (filters.lineCd && has(purpose, LINE_ITEM)) q.set(`attr.${LINE_ITEM}`, filters.lineCd);
  if (filters.fromDt) q.set("takenFrom", filters.fromDt);
  if (filters.toDt) q.set("takenTo", filters.toDt);
  if (filters.defect === NO_DEFECT_TAG) q.set("missingGroup", DEFECT_GROUP);
  else if (filters.defect) q.set("tagId", filters.defect);
  if (view === "trash") q.set("trash", "true");
  return q;
}

/** `2026-12-23T14:05:00` → `2026-12-23 14:05`. 시각을 모르는(0시) 사진은 날짜만 보인다. */
export function takenLabel(takenAt: string): string {
  const [date, time = ""] = takenAt.split("T");
  return !time || time.startsWith("00:00") ? date : `${date} ${time.slice(0, 5)}`;
}

export const stampLabel = (at: string) => at.replace("T", " ").slice(0, 16);

/** 72_300 → `1:12` */
export function durationLabel(ms: number | null): string | undefined {
  if (ms === null) return undefined;
  const total = Math.max(1, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export const tagText = (photo: Photo) =>
  photo.tags.filter((t) => t.groupCode === DEFECT_GROUP).map((t) => t.name).join(", ");

export const isVideo = (photo: Photo) => photo.mediaKind === "VIDEO";
/** 원본이 서버에 있는지. 내보내고 비운 사진은 축소 이미지만 볼 수 있다. */
export const hasOriginal = (photo: Photo) => photo.original !== false;

export const toStripItem = (photo: Photo): ImageStripItem => ({
  id: photo.fileId,
  src: thumbnailUrl(photo.fileId, "small"),
  title: [takenLabel(photo.takenAt), tagText(photo), photo.originalName].filter(Boolean).join(" "),
  width: photo.width,
  height: photo.height,
  note: tagText(photo) || undefined,
  kind: isVideo(photo) ? "video" : "image",
  duration: durationLabel(photo.durationMs),
});

/** @param title 비면 파일 이름 */
export const toGalleryItem = (photo: Photo, title?: string): ImageGalleryItem => ({
  id: photo.fileId,
  src: thumbnailUrl(photo.fileId, "small"),
  title: title || photo.originalName,
  caption: [takenLabel(photo.takenAt), tagText(photo)].filter(Boolean).join("  "),
  kind: isVideo(photo) ? "video" : "image",
  duration: durationLabel(photo.durationMs),
});

/** 보이는 목록을 글자 표로 바꾼다. AI 도우미가 조회 결과를 읽을 때 쓴다. 행 키는 묶음 값이나 사진 ID 다. */
export function listTable(
  result: { purpose: Purpose; groups?: PhotoGroups; photos?: PhotoPage } | null, lineName: (code: string) => string,
): { columns: string[]; rows: Record<string, unknown>[] } {
  if (!result) return { columns: [], rows: [] };
  const { purpose, groups, photos } = result;
  if (groups) {
    const name = groupItemOf(purpose)?.name ?? "번호";
    return {
      columns: [name, "사진 수", "최근 등록"],
      rows: groups.items.map((g) => ({ __key: g.value, [name]: g.value, "사진 수": g.fileCount, "최근 등록": g.files[0] ? stampLabel(g.files[0].createdAt) : "" })),
    };
  }
  return {
    columns: [...purpose.attributes.map((a) => a.name), "불량 유형", "촬영 일시", "종류", "파일 이름"],
    rows: (photos?.items ?? []).map((p) => ({
      __key: p.fileId,
      ...Object.fromEntries(purpose.attributes.map((a) => [a.name, a.code === LINE_ITEM ? lineName(p.attributes[a.code] ?? "") : (p.attributes[a.code] ?? "")])),
      "불량 유형": tagText(p),
      "촬영 일시": takenLabel(p.takenAt),
      종류: isVideo(p) ? "동영상" : "사진",
      "파일 이름": p.originalName,
    })),
  };
}

export const toDraft = (photo: Photo): Draft => ({
  attributes: { ...photo.attributes },
  takenAt: photo.takenAt.replace("T", " ").padEnd(19, ":00").slice(0, 19),
  tagIds: photo.tags.map((t) => t.tagId),
});

const clean = (v: string | undefined) => (v ?? "").trim();

/** 고친 것만 담는다. 비운 칸은 빈 글자로 보내야 MMS 가 값을 뺀다. */
export function changesOf(photo: Photo, draft: Draft, purpose: Purpose) {
  const attributes: Record<string, string> = {};
  for (const { code } of purpose.attributes) {
    if (clean(draft.attributes[code]) !== clean(photo.attributes[code])) attributes[code] = clean(draft.attributes[code]);
  }
  const before = toDraft(photo);
  const takenAt = draft.takenAt !== before.takenAt ? draft.takenAt.replace(" ", "T") : undefined;
  const add = draft.tagIds.filter((id) => !before.tagIds.includes(id));
  const remove = before.tagIds.filter((id) => !draft.tagIds.includes(id));
  const info = Object.keys(attributes).length > 0 || takenAt !== undefined;
  return { attributes, takenAt, add, remove, info, tags: add.length + remove.length > 0 };
}

/** 칸을 바꾼다. 값을 지우면 그 칸이 있어야 넣을 수 있는 칸도 비운다(공정을 지우면 패스 순번도). */
export function withAttribute(purpose: Purpose, attributes: Record<string, string>, code: string, value: string): Record<string, string> {
  let next = { ...attributes, [code]: value };
  if (!clean(value)) {
    for (const child of purpose.attributes.filter((a) => a.requires === code)) next = withAttribute(purpose, next, child.code, "");
  }
  return next;
}

/** 태그를 켜고 끈다. 「정상」처럼 혼자만 붙는 태그와 나머지는 서로 밀어낸다. */
export function toggleTag(tags: readonly Tag[], tagIds: readonly string[], tagId: string): string[] {
  if (tagIds.includes(tagId)) return tagIds.filter((id) => id !== tagId);
  const picked = tags.find((t) => t.tagId === tagId);
  if (!picked) return [...tagIds];
  const clash = new Set(
    tags.filter((t) => t.groupCode === picked.groupCode && (picked.exclusive || t.exclusive)).map((t) => t.tagId),
  );
  return [...tagIds.filter((id) => !clash.has(id)), tagId];
}

export interface TagGroup {
  code: string;
  name: string;
  tags: Tag[];
}

/** 고를 수 있는 태그를 그룹으로 묶는다. 불량 유형은 태그가 없어도 늘 맨 앞에 있다(여기서 새로 만든다). */
export function tagGroups(tags: readonly Tag[]): TagGroup[] {
  const groups = new Map<string, TagGroup>([[DEFECT_GROUP, { code: DEFECT_GROUP, name: "불량 유형", tags: [] }]]);
  for (const tag of tags) {
    if (HIDDEN_TAG_GROUPS.has(tag.groupCode)) continue;
    const group = groups.get(tag.groupCode) ?? { code: tag.groupCode, name: tag.groupName, tags: [] };
    group.tags.push(tag);
    groups.set(tag.groupCode, group);
  }
  return [...groups.values()];
}

/** `코일 번호` → `코일 번호를`, `공정` → `공정을` */
export function objectOf(word: string): string {
  const last = word.charCodeAt(word.length - 1) - 0xac00;
  return `${word}${last >= 0 && last < 11172 && last % 28 > 0 ? "을" : "를"}`;
}

/** 저장 전 검사. 처음 걸린 것 하나의 안내 글, 문제가 없으면 null. 나머지 규칙은 서버가 확인한다. */
export function checkDraft(purpose: Purpose, draft: Pick<Draft, "attributes">): string | null {
  const missing = purpose.attributes.find((a) => a.required && !clean(draft.attributes[a.code]));
  return missing ? `${objectOf(missing.name)} 입력하세요.` : null;
}

/** 이력의 항목 코드 → 화면 이름. */
export function historyLabel(item: string, purposes: readonly Purpose[]): string {
  if (item === "takenAt") return "촬영 일시";
  if (item === "purpose") return "용도";
  if (item === "trash") return "휴지통";
  const code = item.replace(/^attr\./, "");
  return purposes.flatMap((p) => p.attributes).find((a) => a.code === code)?.name ?? code;
}
