/** 사진 파일에 기록된 촬영 시각을 읽는다. */

const HEAD_BYTES = 256 * 1024;
const EXIF_POINTER = 0x8769;
const DATE_TIME_ORIGINAL = 0x9003;

const pad = (n: number) => String(n).padStart(2, "0");

/** 이 PC 시각으로 `yyyy-MM-dd HH:mm:ss` */
export const localStamp = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

/** JPEG 앞부분에서 EXIF 촬영 시각(DateTimeOriginal)을 찾는다. 없거나 깨졌으면 null. */
export function exifTakenAt(view: DataView): string | null {
  try {
    if (view.getUint16(0) !== 0xffd8) return null;
    let at = 2;
    while (view.getUint8(at) === 0xff) {
      const marker = view.getUint8(at + 1);
      // 그림 자료가 시작되면(SOS) 그 뒤에는 정보가 없다.
      if (marker === 0xda) return null;
      if (marker === 0xe1 && view.getUint32(at + 4) === 0x45786966) return fromTiff(view, at + 10);
      at += 2 + view.getUint16(at + 2);
    }
    return null;
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

function fromTiff(view: DataView, base: number): string | null {
  const little = view.getUint16(base) === 0x4949;
  const find = (ifd: number, tag: number): number | null => {
    const count = view.getUint16(base + ifd, little);
    for (let i = 0; i < count; i++) {
      const entry = base + ifd + 2 + i * 12;
      if (view.getUint16(entry, little) === tag) return view.getUint32(entry + 8, little);
    }
    return null;
  };
  const exif = find(view.getUint32(base + 4, little), EXIF_POINTER);
  const text = exif === null ? null : find(exif, DATE_TIME_ORIGINAL);
  if (text === null) return null;
  const raw = Array.from({ length: 19 }, (_, i) => String.fromCharCode(view.getUint8(base + text + i))).join("");
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(raw);
  // 시계를 맞추지 않은 카메라는 0000:00:00 을 적는다.
  return m && m[1] !== "0000" ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}` : null;
}

/** 촬영 시각. 사진에 기록이 없으면 파일을 만든(고친) 시각을 쓴다. */
export async function takenAtOf(file: File): Promise<string> {
  const recorded = file.type === "image/jpeg" ? exifTakenAt(new DataView(await file.slice(0, HEAD_BYTES).arrayBuffer())) : null;
  return recorded ?? localStamp(new Date(file.lastModified));
}
