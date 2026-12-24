/**
 * 채팅에 붙인 그림을 보내기 좋게 줄인다 — 읽기 → 긴 변 1600px 이하 → PNG(작을 때)나 JPEG → data URL.
 * 다시 그려 넣으므로 원본의 촬영 정보는 남지 않고, 움직이는 GIF 는 첫 장면만 남는다.
 * 읽기·그리기는 {@link ImageCodec} 으로 바꿔 끼운다(시험).
 */

export interface PreparedImage {
  id: string;
  name: string;
  dataUrl: string;
  /** 줄이기 전 원본. 화면의 파일 칸에는 이것이 들어간다. */
  file: File;
  /** 줄인 그림의 크기(base64 앞). */
  bytes: number;
}

export interface DecodedImage {
  width: number;
  height: number;
  close?: () => void;
}

export interface ImageCodec<T extends DecodedImage = DecodedImage> {
  decode: (file: File) => Promise<T>;
  /** 만들지 못하면 null. 브라우저가 다른 형식으로 바꿔 줄 수 있어 결과의 `type` 을 쓴다. */
  encode: (image: T, width: number, height: number, type: "image/png" | "image/jpeg", quality?: number) => Promise<Blob | null>;
}

export interface PrepareImagesOptions {
  /** 이미 붙인 그림 수. */
  existing?: number;
  /** 질문 하나에 붙이는 최대 수. */
  max?: number;
  codec?: ImageCodec;
}

export const IMAGES_MAX = 3;
export const IMAGE_LONG_SIDE = 1600;
export const IMAGE_BYTES_MAX = 1024 * 1024;
export const IMAGE_PNG_BYTES_MAX = 700 * 1024;
export const IMAGE_FILE_BYTES_MAX = 20 * 1024 * 1024;
const JPEG_QUALITIES = [0.85, 0.75, 0.6];
const TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp", "image/x-ms-bmp"]);

let seq = 0;
// crypto.randomUUID 는 https 가 아니면 없다.
const nextId = () => `img-${Date.now().toString(36)}-${++seq}`;

const browserCodec: ImageCodec<ImageBitmap> = {
  decode: (file) => createImageBitmap(file),
  encode: (image, width, height, type, quality) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return Promise.resolve(null);
    if (type === "image/jpeg") {
      // JPEG 는 투명이 없다 — 바탕을 칠하지 않으면 검게 나온다.
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, width, height);
    }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, width, height);
    return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  },
};

/** 긴 변이 1600px 을 넘으면 비율대로 줄인다. 키우지는 않는다. */
export function fitSize(width: number, height: number, longSide = IMAGE_LONG_SIDE): { width: number; height: number } {
  const scale = Math.min(1, longSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function toDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(binary)}`;
}

async function shrink(image: DecodedImage, codec: ImageCodec): Promise<Blob | null> {
  const { width, height } = fitSize(image.width, image.height);
  const png = await codec.encode(image, width, height, "image/png");
  if (png && png.size <= IMAGE_PNG_BYTES_MAX) return png;
  let made = png != null;
  for (const quality of JPEG_QUALITIES) {
    const jpeg = await codec.encode(image, width, height, "image/jpeg", quality);
    made ||= jpeg != null;
    if (jpeg && jpeg.size <= IMAGE_BYTES_MAX) return jpeg;
  }
  if (!made) throw new Error("encode");
  return null;
}

/** 파일을 차례로 줄인다. 쓸 수 없는 파일은 빼고 그 까닭을 `errors` 에 담는다(던지지 않는다). */
export async function prepareImages(files: File[], opts: PrepareImagesOptions = {}): Promise<{ images: PreparedImage[]; errors: string[] }> {
  const max = opts.max ?? IMAGES_MAX;
  const codec = opts.codec ?? (browserCodec as unknown as ImageCodec);
  const room = Math.max(0, max - (opts.existing ?? 0));
  const images: PreparedImage[] = [];
  const errors = new Set<string>();
  for (const file of files) {
    const name = file.name || "그림";
    if (!TYPES.has(file.type.toLowerCase())) {
      errors.add(`「${name}」 은 붙일 수 없습니다. PNG·JPG·WEBP·GIF·BMP 그림만 됩니다.`);
      continue;
    }
    if (images.length >= room) {
      errors.add(`그림은 질문 하나에 ${max}장까지 붙일 수 있습니다.`);
      continue;
    }
    if (file.size > IMAGE_FILE_BYTES_MAX) {
      errors.add(`「${name}」 이 너무 큽니다. 20MB 이하 그림만 붙일 수 있습니다.`);
      continue;
    }
    let image: DecodedImage | null = null;
    try {
      image = await codec.decode(file);
      if (!(image.width > 0 && image.height > 0)) throw new Error("size");
      const blob = await shrink(image, codec);
      if (blob) images.push({ id: nextId(), name, dataUrl: await toDataUrl(blob), file, bytes: blob.size });
      else errors.add(`「${name}」 을 1MB 이하로 줄이지 못했습니다. 필요한 부분만 잘라 다시 붙이세요.`);
    } catch {
      errors.add(`「${name}」 을 읽지 못했습니다. 파일이 깨졌거나 지원하지 않는 그림입니다.`);
    } finally {
      image?.close?.();
    }
  }
  return { images, errors: [...errors] };
}
