/**
 * 사진 관리 — 미디어 관리 서버(MMS) 호출. 포털 BFF 가 권한(`mqc/photoMng/{search|save|delete}`)을 확인한 뒤 MMS 로 넘긴다.
 * 부를 수 있는 경로는 m-mcm lib/http/rest-routes.ts 에 적힌 것뿐이다.
 */
import { apiRequest } from "@dk-oasis/shared/http";

const SEARCH = "/api/mqc/rest/photoMng/search/api/mms";
const SAVE = "/api/mqc/rest/photoMng/save/api/mms";
const DELETE = "/api/mqc/rest/photoMng/delete/api/mms";
/** 본문이 10MB 를 넘을 수 있어 포털에 전용 라우트가 있다. 글자가 하나라도 다르면 일반 라우트로 가서 413 이 된다. */
export const PHOTO_UPLOAD_URL = `${SAVE}/files`;

/** 용도에 넣을 수 있는 업무 정보 항목 하나. */
export interface PurposeItem {
  code: string;
  name: string;
  rule: "TEXT" | "UPPER" | "NUMBER";
  maxLength: number;
  required: boolean;
  /** 먼저 채워야 하는 항목 코드. */
  requires: string | null;
}

/** 사진을 올리는 까닭(부적합, 샘플 등). 입력 칸과 묶는 항목이 여기서 정해진다. */
export interface Purpose {
  code: string;
  name: string;
  active: boolean;
  /** 사진을 묶는 항목 코드(부적합이면 코일 번호). */
  groupBy: string;
  attributes: PurposeItem[];
}

export interface Tag {
  tagId: string;
  groupCode: string;
  groupName: string;
  name: string;
  /** 같은 그룹의 다른 태그와 함께 붙일 수 없다(「정상」). */
  exclusive: boolean;
  active: boolean;
  fileCount: number;
}

export interface Photo {
  fileId: string;
  originalName: string;
  mediaKind: "IMAGE" | "VIDEO";
  contentType: string;
  fileSize: number;
  width: number;
  height: number;
  durationMs: number | null;
  purpose: string;
  /** 촬영 일시(`2026-12-23T14:05:00`, 한국 시각). 시각을 모르면 0시다. */
  takenAt: string;
  attributes: Record<string, string>;
  tags: { tagId: string; groupCode: string; name: string }[];
  version: number;
  createdBy: string;
  createdAt: string;
  trashedBy: string | null;
  trashedAt: string | null;
}

export interface PhotoPage {
  items: Photo[];
  total: number;
}

export interface PhotoGroup {
  value: string;
  fileCount: number;
  files: Photo[];
}

export interface PhotoGroups {
  items: PhotoGroup[];
  total: number;
  /** 묶는 항목이 비어 있어 어느 묶음에도 없는 사진 수. */
  ungroupedFiles: number;
}

export interface PhotoHistory {
  version: number;
  item: string;
  before: string | null;
  after: string | null;
  changedBy: string;
  changedAt: string;
}

export interface TagHistory {
  tagId: string;
  groupCode: string;
  name: string;
  addedBy: string;
  addedAt: string;
  removedBy: string | null;
  removedAt: string | null;
}

export interface PhotoChanges {
  version: number;
  takenAt?: string;
  attributes?: Record<string, string>;
}

export interface UploadInfo {
  purpose: string;
  takenAt: string;
  attributes: Record<string, string>;
  tagIds: string[];
}

export interface Uploaded {
  file: Photo;
  /** 내용이 똑같은 기존 사진. */
  sameContentFileIds: string[];
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const loadPurposes = () => apiRequest<Purpose[]>(`${SEARCH}/purposes`);
export const loadTags = () => apiRequest<Tag[]>(`${SEARCH}/tags`);
export const findPhotos = (query: URLSearchParams) => apiRequest<PhotoPage>(`${SEARCH}/files?${query}`);
export const findGroups = (query: URLSearchParams) => apiRequest<PhotoGroups>(`${SEARCH}/files/groups?${query}`);
export const loadHistory = (fileId: string) =>
  Promise.all([
    apiRequest<PhotoHistory[]>(`${SEARCH}/files/${fileId}/history`),
    apiRequest<TagHistory[]>(`${SEARCH}/files/${fileId}/tag-history`),
  ]);
export const changePhoto = (fileId: string, changes: PhotoChanges) => apiRequest<Photo>(`${SAVE}/files/${fileId}`, json("PATCH", changes));
export const changeTags = (fileId: string, add: string[], remove: string[]) =>
  apiRequest<unknown>(`${SAVE}/files/tags`, json("POST", { fileIds: [fileId], add, remove }));
export const createTag = (groupCode: string, name: string) => apiRequest<Tag>(`${SAVE}/tags`, json("POST", { groupCode, name }));
export const trashPhoto = (fileId: string) => apiRequest<Photo>(`${DELETE}/files/${fileId}`, { method: "DELETE" });
export const restorePhoto = (fileId: string) => apiRequest<Photo>(`${DELETE}/files/${fileId}/restore`, { method: "POST" });

/** @param size `small` 긴 쪽 320px, `large` 긴 쪽 1600px. 동영상은 대표 장면이다. */
export const thumbnailUrl = (fileId: string, size: "small" | "large") => `${SEARCH}/files/${fileId}/thumbnail?size=${size}`;
export const originalUrl = (fileId: string) => `${SEARCH}/files/${fileId}/original`;
export const downloadUrl = (fileId: string) => `${originalUrl(fileId)}?download=true`;

const NETWORK_MESSAGE = "서버와 연결할 수 없습니다. 네트워크를 확인한 뒤 다시 저장하세요.";

function uploadError(status: number, body: unknown): string {
  const b = (body ?? {}) as { message?: string; error?: { message?: string } };
  if (status === 401) return "로그인이 끝났습니다. 다시 로그인하세요.";
  return b.error?.message ?? b.message ?? `저장하지 못했습니다. (HTTP ${status})`;
}

/**
 * 파일 하나를 올린다. 진행률이 필요해 fetch 대신 XMLHttpRequest 를 쓴다.
 * @param signal 끊으면 올리던 것을 멈추고 `AbortError` 를 던진다
 */
export function uploadPhoto(file: File, info: UploadInfo, onProgress: (percent: number) => void, signal: AbortSignal): Promise<Uploaded> {
  const form = new FormData();
  form.append("purpose", info.purpose);
  form.append("takenAt", info.takenAt);
  for (const [code, value] of Object.entries(info.attributes)) if (value) form.append(`attr.${code}`, value);
  for (const tagId of info.tagIds) form.append("tagId", tagId);
  form.append("file", file, file.name);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const finish = (settle: () => void) => {
      signal.removeEventListener("abort", abort);
      settle();
    };
    signal.addEventListener("abort", abort);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () =>
      finish(() => {
        const body: unknown = (() => {
          try {
            return JSON.parse(xhr.responseText);
          } catch {
            return null;
          }
        })();
        if (xhr.status === 201 && body) resolve(body as Uploaded);
        else reject(new Error(uploadError(xhr.status, body)));
      });
    xhr.onerror = () => finish(() => reject(new Error(NETWORK_MESSAGE)));
    xhr.onabort = () => finish(() => reject(new DOMException("업로드를 멈췄습니다.", "AbortError")));
    xhr.open("POST", PHOTO_UPLOAD_URL);
    if (signal.aborted) return abort();
    xhr.send(form);
  });
}
