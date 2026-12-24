/** 폴더 보기 — 나무의 자리, 폴더마다의 조회 조건, 코일 이력 줄, 붙여넣은 코일 연결 표를 다루는 순수 함수. */
import type { TreeNode } from "@dk-oasis/shared/tree";
import type { AutoFolderItem, CoilHistory, CoilLinkInput, CoilStep, Collection, LastCoil, Photo, Purpose } from "./photo-api";
import { DEFECT_GROUP, LINE_ITEM, NO_DEFECT_TAG, groupItemOf, type Filters } from "./photo-model";

export const COIL_ITEM = "COIL_ID";

/** 사진 정보로 저절로 나뉘는 폴더. */
export type AutoFolder = "month" | "coil" | "line" | "defect";
export const AUTO_FOLDERS: { by: AutoFolder; label: string }[] = [
  { by: "month", label: "용도와 월" },
  { by: "coil", label: "코일 이력" },
  { by: "line", label: "라인" },
  { by: "defect", label: "불량 유형" },
];

/** 폴더의 자리. `month/DEF/2026-12/C26L02604`, `coil/C26L02604/2026-12-04`, `set/<폴더 ID>` */
export type FolderRef =
  | { kind: "root"; by: AutoFolder }
  /** `group` 은 묶음(코일 번호 등) 하나를 연 것이다. */
  | { kind: "photos"; by: Exclude<AutoFolder, "coil">; value: string; month: string; group: string }
  /** `at` 은 같은 번호를 다시 사용했을 때 볼 코일의 때다. 비면 가장 나중 것이다. */
  | { kind: "coil"; coilId: string; at: string }
  | { kind: "set"; folderId: string };

export const nodeId = (...parts: string[]) => parts.map(encodeURIComponent).join("/");

export function parseNode(id: string): FolderRef {
  const [by, value = "", third = "", group = ""] = id.split("/").map(decodeURIComponent);
  if (by === "set" && value) return { kind: "set", folderId: value };
  if (by === "coil" && value) return { kind: "coil", coilId: value, at: third };
  const root = AUTO_FOLDERS.find((f) => f.by === by)?.by ?? "month";
  return value && root !== "coil" ? { kind: "photos", by: root, value, month: third, group } : { kind: "root", by: root };
}

/** 나무에서 표시할 자리. 묶음 하나를 열었으면 그 위 폴더다. */
export function treeNodeOf(id: string): string {
  const ref = parseNode(id);
  if (ref.kind === "photos") return ref.month ? nodeId(ref.by, ref.value, ref.month) : nodeId(ref.by, ref.value);
  return ref.kind === "coil" ? nodeId("coil", ref.coilId) : id;
}

/** `2026-12` → `2026년 12월` */
export const monthLabel = (month: string) => `${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월`;

function lastDay(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}`;
}

/** 모든 폴더에 함께 적용하는 화면 조건. 코일 번호는 폴더를 고르는 데 쓰므로 넣지 않는다. */
export function common(filters: Filters, month = ""): URLSearchParams {
  const q = new URLSearchParams();
  const from = [filters.fromDt, month ? `${month}-01` : ""].filter(Boolean).sort().at(-1);
  const to = [filters.toDt, month ? lastDay(month) : ""].filter(Boolean).sort()[0];
  if (from) q.set("takenFrom", from);
  if (to) q.set("takenTo", to);
  if (filters.defect && filters.defect !== NO_DEFECT_TAG) q.append("tagId", filters.defect);
  if (filters.lineCd) q.set(`attr.${LINE_ITEM}`, filters.lineCd);
  return q;
}

type PhotosRef = Extract<FolderRef, { kind: "photos" }>;

/** 폴더 안의 사진을 찾는 조건. */
export function photosQuery(ref: PhotosRef, filters: Filters, purposes: readonly Purpose[]): URLSearchParams {
  const q = common(filters, ref.month);
  if (ref.by === "month") q.set("purpose", ref.value);
  if (ref.by === "line") q.set(`attr.${LINE_ITEM}`, ref.value);
  if (ref.by === "defect" && ref.value !== filters.defect) q.append("tagId", ref.value);
  if (ref.group) q.set(`attr.${groupItemIn(ref, purposes)}`, ref.group);
  return q;
}

/** 코일 이력에 나오는 사진을 찾는 조건. 앞뒤 공정의 코일까지 찾는다. */
export function coilQuery(coilId: string, at: string): URLSearchParams {
  const q = new URLSearchParams({ [`attr.${COIL_ITEM}`]: coilId, coilScope: "all" });
  if (at) q.set("coilAt", at);
  return q;
}

/** 폴더 안에서 사진을 묶는 항목. 용도 폴더는 용도에 정한 항목, 나머지는 코일 번호다. */
export const groupItemIn = (ref: PhotosRef, purposes: readonly Purpose[]): string =>
  (ref.by === "month" && purposes.find((p) => p.code === ref.value)?.groupBy) || COIL_ITEM;

/** 묶음 항목의 이름(코일 번호, 샘플 번호). */
export const groupNameIn = (ref: PhotosRef, purposes: readonly Purpose[]): string =>
  (ref.by === "month" && groupItemOf(purposes.find((p) => p.code === ref.value))?.name) || "코일 번호";

/** 아래 폴더를 찾는 조건. 더 나눌 것이 없으면 null. */
export function childrenQuery(ref: FolderRef, filters: Filters): URLSearchParams | null {
  if (ref.kind === "root" && ref.by !== "coil") {
    const q = common(filters);
    q.set("by", { month: "purpose", line: `attr.${LINE_ITEM}`, defect: `tag.${DEFECT_GROUP}` }[ref.by]);
    return q;
  }
  if (ref.kind === "photos" && !ref.month) {
    const q = photosQuery(ref, filters, []);
    q.set("by", "takenMonth");
    return q;
  }
  return null;
}

/** ZIP 하나에 넣을 수 있는 양. 서버와 같은 규칙이다. */
export const ZIP_MAX_FILES = 500;
export const ZIP_MAX_BYTES = 2 * 1024 ** 3;

const withCount = (label: string, count: number) => `${label} (${count.toLocaleString()})`;
const waiting = (id: string): TreeNode[] => [{ id: `${id}/…`, label: "불러오는 중" }];
export const isWaiting = (id: string) => id.endsWith("/…");
/** 코일을 더 불러오는 자리. */
export const MORE_COILS = "coil/…more";

export interface Loaded {
  /** 폴더 자리 → 아래 폴더. 아직 펼치지 않았으면 없다. */
  children: Record<string, AutoFolderItem[]>;
  coils: LastCoil[] | null;
  hasMoreCoils: boolean;
}

/** 자동 폴더 나무. 아직 불러오지 않은 폴더에는 화살표가 생기도록 임시 줄을 넣는다. */
export function autoTree(loaded: Loaded, lineName: (code: string) => string): TreeNode[] {
  return AUTO_FOLDERS.map(({ by, label }) => {
    if (by === "coil") {
      const coils = loaded.coils?.map((c): TreeNode => ({ id: nodeId("coil", c.coilId), label: withCount(c.coilId, c.fileCount) }));
      return { id: by, label, children: coils ? [...coils, ...(loaded.hasMoreCoils ? [{ id: MORE_COILS, label: "더 보기" }] : [])] : waiting(by) };
    }
    const items = loaded.children[by];
    return {
      id: by,
      label,
      children: items?.map((item): TreeNode => {
        const id = nodeId(by, item.value);
        const months = loaded.children[id];
        return {
          id,
          label: withCount(by === "line" ? lineName(item.value) : item.name, item.fileCount),
          children: months?.map((m) => ({ id: nodeId(by, item.value, m.value), label: withCount(monthLabel(m.value), m.fileCount) })) ?? waiting(id),
        };
      }) ?? waiting(by),
    };
  });
}

export function collectionTree(sets: readonly Collection[], parentId: string | null = null): TreeNode[] {
  return sets.filter((s) => s.parentId === parentId).map((s) => {
    const children = collectionTree(sets, s.folderId);
    return { id: nodeId("set", s.folderId), label: withCount(s.name, s.fileCount), children: children.length > 0 ? children : undefined };
  });
}

/** 맨 위부터 이 폴더까지의 이름. */
export function collectionPath(sets: readonly Collection[], folderId: string): string[] {
  const names: string[] = [];
  for (let at = sets.find((s) => s.folderId === folderId); at; at = sets.find((s) => s.folderId === at?.parentId)) names.unshift(at.name);
  return names;
}

export interface TrailRow extends CoilStep {
  /** 원재료부터 센 공정 번호. 앞이 끊겨 알 수 없으면 null. */
  no: number | null;
  photos: Photo[];
  /** 이 코일이 나뉘어 나온 다른 쪽 번호. */
  others: string[];
  /** 뒤 공정이 아직 없는 코일. */
  last: boolean;
}

/** 거쳐 온 코일마다 사진을 붙인다. */
export function trailRows(history: CoilHistory, photos: readonly Photo[]): TrailRow[] {
  const before = Math.max(0, ...history.steps.filter((s) => s.position !== "AFTER").map((s) => s.distance));
  const known = history.steps.every((s) => !s.linkMissing);
  const used = new Set(history.links.map((l) => l.fromCoilId));
  return history.steps.map((s) => ({
    ...s,
    no: known ? before + (s.position === "AFTER" ? s.distance : -s.distance) : null,
    photos: photos.filter((p) => p.attributes[COIL_ITEM] === s.coilId),
    others: history.splits.find((x) => x.coilId === s.coilId)?.others ?? [],
    last: !used.has(s.coilId),
  }));
}

/** 폴더의 이름과 그 위 폴더들. */
export function crumbs(id: string, loaded: Loaded, sets: readonly Collection[], lineName: (code: string) => string): string[] {
  const ref = parseNode(id);
  if (ref.kind === "set") return collectionPath(sets, ref.folderId);
  const root = AUTO_FOLDERS.find((f) => f.by === (ref.kind === "coil" ? "coil" : ref.by))!.label;
  if (ref.kind === "root") return [root];
  if (ref.kind === "coil") return [root, ref.coilId];
  const name = ref.by === "line" ? lineName(ref.value) : (loaded.children[ref.by]?.find((i) => i.value === ref.value)?.name ?? ref.value);
  return [root, name, ref.month ? monthLabel(ref.month) : "", ref.group].filter(Boolean);
}

export function trailSummary(history: CoilHistory): string {
  const raw = history.steps.filter((s) => s.rawMaterial).map((s) => s.coilId);
  const start = raw.length === 1 ? `원재료 ${raw[0]}부터 ` : raw.length > 1 ? `원재료 ${raw.length}개부터 ` : "";
  return `${start}코일 번호 ${history.steps.length}개, 사진 ${history.fileCount.toLocaleString()}장`;
}

/** 코일 연결을 넣는 표의 한 줄. */
export interface LinkRow {
  processCode: string;
  fromCoilId: string;
  toCoilId: string;
  workAt: string;
  /** 서버가 받지 않은 까닭. */
  error?: string;
}

export const emptyLink = (toCoilId = ""): LinkRow => ({ processCode: "", fromCoilId: "", toCoilId, workAt: "" });
export const isBlankLink = (row: LinkRow) => ![row.processCode, row.fromCoilId, row.toCoilId, row.workAt].some((v) => v.trim());

/** `2026.12.4 9:05` → `2026-12-04T09:05:00`. 읽을 수 없으면 null. */
export function workAtOf(raw: string): string | null {
  const m = /^(\d{4})[-./]\s?(\d{1,2})[-./]\s?(\d{1,2})\.?(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(raw.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, s] = [m[1], m[2], m[3], m[4] ?? "0", m[5] ?? "0", m[6] ?? "0"].map(Number);
  const at = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  // 2월 30일 같은 값은 Date 가 다음 달로 넘긴다.
  return at.getUTCMonth() === mo - 1 && at.getUTCDate() === d && at.getUTCHours() === h ? at.toISOString().slice(0, 19) : null;
}

const same = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();

/** 저장할 수 없는 까닭. 괜찮으면 null. 나머지 규칙은 서버가 줄마다 확인한다. */
export function linkProblem(row: LinkRow): string | null {
  if (!row.fromCoilId.trim()) return "들어간 코일이 비어 있음";
  if (!row.toCoilId.trim()) return "나온 코일이 비어 있음";
  if (same(row.fromCoilId, row.toCoilId)) return "두 번호가 같음";
  if (!row.workAt.trim()) return "작업일이 비어 있음";
  if (!workAtOf(row.workAt)) return "작업일 형식 확인";
  return row.error ?? null;
}

/** Excel 에서 복사한 표. 열 순서는 화면과 같다(공정, 들어간 코일, 나온 코일, 작업일). 제목 줄은 뺀다. */
export function parseLinks(text: string): LinkRow[] {
  return text.replace(/\r\n?/g, "\n").split("\n").filter((line) => line.trim())
    .map((line) => line.split("\t").map((cell) => cell.trim()))
    .filter((cells, i) => !(i === 0 && cells.some((c) => /코일|공정|작업/.test(c)) && !workAtOf(cells[3] ?? "")))
    .map(([processCode = "", fromCoilId = "", toCoilId = "", workAt = ""]) => ({ processCode, fromCoilId, toCoilId, workAt }));
}

export const toLinkInputs = (rows: readonly LinkRow[], firstIsRaw: boolean): CoilLinkInput[] =>
  rows.map((row, i) => ({
    processCode: row.processCode.trim(), fromCoilId: row.fromCoilId.trim(), toCoilId: row.toCoilId.trim(),
    workAt: workAtOf(row.workAt)!, rawMaterial: firstIsRaw && i === 0,
  }));

/** 고른 것에 하나를 더하거나 뺀다. */
export function withId(ids: ReadonlySet<string>, id: string, on: boolean): Set<string> {
  const next = new Set(ids);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}
