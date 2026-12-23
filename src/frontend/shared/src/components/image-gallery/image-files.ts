/**
 * 이미지 파일 고르기 순수 함수 — 업무 도메인과 무관하다. 형식·크기·개수·중복만 확인한다.
 * 형식은 브라우저가 준 MIME 값이라 위조할 수 있다. 저장하는 서버가 파일 내용으로 다시 확인해야 한다.
 */

/** 받지 않은 까닭. */
export type ImageRejectReason = "type" | "size" | "count" | "duplicate";

export interface ImageReject {
  name: string;
  reason: ImageRejectReason;
}

export interface ImageFileRule {
  /** 받을 MIME 형식. `image/*` 로 두면 SVG 도 들어오므로 하나씩 적는다. */
  accept: readonly string[];
  /** 파일 하나의 최대 크기(바이트). */
  maxBytes: number;
  /** 고를 수 있는 최대 개수. */
  maxFiles: number;
}

export const DEFAULT_IMAGE_RULE: ImageFileRule = {
  accept: ["image/png", "image/jpeg", "image/gif", "image/webp"],
  maxBytes: 10 * 1024 * 1024,
  maxFiles: 10,
};

const sameFile = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

/** 고른 파일을 지금 목록 뒤에 붙인다. 규칙에 맞지 않는 파일은 빼고 까닭을 돌려준다. 입력 배열은 바꾸지 않는다. */
export function addImageFiles(
  current: readonly File[], picked: readonly File[], rule: ImageFileRule = DEFAULT_IMAGE_RULE,
): { files: File[]; rejected: ImageReject[] } {
  const files = [...current];
  const rejected: ImageReject[] = [];
  for (const file of picked) {
    let reason: ImageRejectReason | null = null;
    if (!rule.accept.includes(file.type)) reason = "type";
    else if (file.size > rule.maxBytes) reason = "size";
    else if (files.some((f) => sameFile(f, file))) reason = "duplicate";
    else if (files.length >= rule.maxFiles) reason = "count";
    if (reason) rejected.push({ name: file.name, reason });
    else files.push(file);
  }
  return { files, rejected };
}

/** 바이트를 KB·MB 글자로 바꾼다. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${Number((bytes / (1024 * 1024)).toFixed(1))}MB`;
}

const TYPE_LABEL: Record<string, string> = { "image/jpeg": "jpg", "video/quicktime": "mov" };

/** `image/jpeg` → `jpg`. 안내 글에 쓴다. */
export function imageTypeLabel(mime: string): string {
  return TYPE_LABEL[mime] ?? mime.slice(mime.indexOf("/") + 1);
}

/** 받지 않은 파일 한 건의 안내 글. */
export function rejectMessage(reject: ImageReject, rule: ImageFileRule = DEFAULT_IMAGE_RULE): string {
  const why: Record<ImageRejectReason, string> = {
    type: `올릴 수 없는 형식입니다(${rule.accept.map(imageTypeLabel).join("·")}만 가능)`,
    size: `파일 하나는 ${formatFileSize(rule.maxBytes)}까지 올릴 수 있습니다`,
    count: `한 번에 ${rule.maxFiles}개까지 올릴 수 있습니다`,
    duplicate: "이미 선택한 파일입니다",
  };
  return `${reject.name}: ${why[reject.reason]}`;
}
