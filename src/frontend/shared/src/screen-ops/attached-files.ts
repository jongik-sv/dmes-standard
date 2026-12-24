/**
 * AI 도우미 채팅에 붙인 그림의 원본 파일을 대화 동안 보관한다. 파일 칸(ImageFileInput)이 이 파일을 고를 수 있는 값으로 내준다.
 * AI 에는 줄인 그림과 이름만 가고, 화면에는 원본이 들어간다. shared 는 모듈마다 실리므로 globalThis 에 하나만 둔다.
 */
export interface AttachedFiles {
  /** 붙인 순서. */
  list(): readonly File[];
  /** 보관하고, 보관한 이름을 받은 순서로 준다. 이미 보관한 파일은 그 이름을 그대로 준다. */
  add(files: readonly File[]): string[];
  clear(): void;
}

/** 보관하는 최대 개수. 넘으면 오래된 것부터 뺀다. */
export const ATTACHED_FILES_MAX = 30;

/** 여러 이름을 쉼표로 이어 넣으므로 이름 안의 쉼표를 뺀다. */
export const fileLabel = (file: File): string => file.name.replace(/\s*,\s*/g, " ").trim() || "그림";

/** 겹치지 않는 이름. 붙여넣은 그림은 모두 image.png 라 번호를 붙인다. */
function uniqueName(name: string, used: ReadonlySet<string>): string {
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  let out = name;
  for (let n = 2; used.has(out); n += 1) out = `${stem} (${n})${ext}`;
  return out;
}

export function createAttachedFiles(): AttachedFiles {
  let kept: { source: File; file: File }[] = [];
  return {
    list: () => kept.map((k) => k.file),
    add(files) {
      const names = files.map((source) => {
        const hit = kept.find((k) => k.source === source);
        if (hit) return hit.file.name;
        const name = uniqueName(fileLabel(source), new Set(kept.map((k) => k.file.name)));
        // 이름만 바꾼다. 내용과 고친 시각은 원본 그대로다.
        const file = name === source.name ? source : new File([source], name, { type: source.type, lastModified: source.lastModified });
        kept.push({ source, file });
        return name;
      });
      kept = kept.slice(-ATTACHED_FILES_MAX);
      return names;
    },
    clear() {
      kept = [];
    },
  };
}

const GLOBAL_KEY = "__dkOasisAttachedFiles__";
const cache = globalThis as unknown as { [GLOBAL_KEY]?: AttachedFiles };

export const attachedFiles: AttachedFiles = (cache[GLOBAL_KEY] ??= createAttachedFiles());
