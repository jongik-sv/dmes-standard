"use client";

/**
 * 이미지 파일 첨부 칸 — 단추로 고르거나 끌어 놓고, 고른 그림을 올리기 전에 미리 본다. 업무 도메인과 무관하다.
 *
 * - 제어형이다. 고른 파일 목록(`value`)을 부모가 쥔다. 올리는 일은 부모가 한다.
 * - 규칙(형식·크기·개수·중복)에 맞지 않는 파일은 목록에 넣지 않고 칸 아래에 까닭을 보인다.
 * - 미리 보기 주소(blob)는 이 부품이 만들고 해제한다.
 * - 스타일은 컴포넌트가 직접 넣는다(Part B §18-3). 색·간격은 공통 토큰만 쓴다.
 */
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { IconX } from "@tabler/icons-react";
import { attachedFiles, fileLabel } from "../../screen-ops/attached-files";
import { useScreenControl } from "../../screen-ops/useScreenControl";
import { Button } from "../form/Button";
import { IconButton } from "../form/IconButton";
import {
  DEFAULT_IMAGE_RULE, addImageFiles, formatFileSize, imageTypeLabel, rejectMessage, type ImageFileRule, type ImageReject,
} from "./image-files";

export interface ImageFileInputProps {
  /** 고른 파일(제어형). */
  value: readonly File[];
  onChange: (next: File[]) => void;
  /** 기본값(png·jpg·gif·webp, 10MB, 10개)에서 바꿀 것만 준다. */
  rule?: Partial<ImageFileRule>;
  disabled?: boolean;
  /** 고르기 단추 글. */
  buttonLabel?: string;
  /** 파일마다 이름 아래에 보일 것(촬영 시각, 올리는 중 진행률 등). */
  detailOf?: (file: File) => ReactNode;
  /** 그림 위에 덮을 진행 상태. 진행률(0~100)을 주면 그만큼 밝아지고, `failed` 면 붉은 테두리가 된다. */
  stateOf?: (file: File) => { percent?: number; failed?: boolean } | undefined;
  "aria-label"?: string;
  testId?: string;
}

const STYLE_HREF = "cm-image-file-input";
export const IMAGE_FILE_INPUT_CSS = `
.cm-imgf { box-sizing: border-box; display: flex; flex-direction: column; gap: var(--spacing-sm); padding: var(--spacing-sm); border: 1px dashed var(--color-border-medium); border-radius: var(--radius-md); background: var(--color-bg); }
.cm-imgf[data-over="true"] { border-color: var(--color-primary); background: var(--color-primary-soft); }
.cm-imgf-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--spacing-sm); font-size: var(--font-size-xs); color: var(--color-text-muted); }
.cm-imgf-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: var(--spacing-sm); }
.cm-imgf-item { position: relative; min-width: 0; }
.cm-imgf-pic { position: relative; display: block; overflow: hidden; aspect-ratio: 4 / 3; border: 1px solid var(--color-border-light); border-radius: var(--radius-sm); background: var(--color-bg-light); }
.cm-imgf-pic img, .cm-imgf-pic video { display: block; width: 100%; height: 100%; object-fit: cover; }
.cm-imgf-veil { position: absolute; inset: 0; background: color-mix(in srgb, var(--color-bg) 72%, transparent); transition: left 0.2s linear; }
.cm-imgf-item[data-failed="true"] .cm-imgf-pic { border-color: var(--color-danger); box-shadow: 0 0 0 1px var(--color-danger); }
.cm-imgf-detail { display: block; font-size: var(--font-size-xs); color: var(--color-text-muted); overflow-wrap: anywhere; }
.cm-imgf-item[data-failed="true"] .cm-imgf-detail { color: var(--color-danger); }
.cm-imgf-name { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--font-size-xs); color: var(--color-text-secondary); }
.cm-imgf-remove { position: absolute; top: 2px; right: 2px; border-radius: var(--radius-sm); background: var(--color-bg); }
.cm-imgf-reject { list-style: none; margin: 0; padding: 0; font-size: var(--font-size-xs); color: var(--color-danger); }
`;

/** 파일마다 미리 보기 주소를 만든다. 목록이 바뀌거나 칸이 사라지면 해제한다. */
function usePreviewUrls(files: readonly File[]): ReadonlyMap<File, string> {
  const [urls, setUrls] = useState<ReadonlyMap<File, string>>(new Map());
  useEffect(() => {
    const next = new Map(files.map((f) => [f, URL.createObjectURL(f)] as const));
    setUrls(next);
    return () => next.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);
  return urls;
}

export function ImageFileInput({
  value, onChange, rule: ruleOver, disabled = false, buttonLabel = "이미지 선택", detailOf, stateOf, "aria-label": ariaLabel = "이미지 파일", testId = "image-file-input",
}: ImageFileInputProps) {
  const rule: ImageFileRule = { ...DEFAULT_IMAGE_RULE, ...ruleOver };
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [rejected, setRejected] = useState<ImageReject[]>([]);
  const [over, setOver] = useState(false);
  const urls = usePreviewUrls(value);

  // AI 도우미가 뺀 파일. 되돌리기로 다시 넣을 수 있게 둔다.
  const takenOut = useRef<File[]>([]);
  // AI 도우미는 이 PC 의 파일을 고를 수 없다. 이미 고른 파일과 사용자가 채팅에 붙인 그림 가운데 규칙에 맞는 것만 이름으로 고른다.
  const choices = () => {
    const attached = attachedFiles.list().filter((f) => addImageFiles([], [f], rule).files.length > 0);
    return [...new Set([...value, ...takenOut.current, ...attached])];
  };
  useScreenControl({
    el: () => rootRef.current,
    type: "multi",
    value: value.map(fileLabel).join(","),
    ownLabel: ariaLabel,
    hint: `채팅에 붙인 그림의 이름을 쉼표로 이어 넣으면 원본 파일이 들어갑니다. ${rule.accept.map(imageTypeLabel).join("·")}만 받습니다`,
    options: () => choices().map((f) => ({ value: fileLabel(f), label: fileLabel(f) })),
    locked: disabled,
    set: (text) => {
      const left = choices();
      const picked = text.split(",").flatMap((name) => {
        const at = left.findIndex((f) => fileLabel(f) === name);
        return at < 0 ? [] : left.splice(at, 1);
      });
      const result = addImageFiles([], picked, rule);
      takenOut.current = [...takenOut.current, ...value].filter((f) => !result.files.includes(f));
      setRejected(result.rejected);
      onChange(result.files);
    },
  });

  const add = (picked: File[]) => {
    if (disabled || picked.length === 0) return;
    const result = addImageFiles(value, picked, rule);
    setRejected(result.rejected);
    if (result.files.length !== value.length) onChange(result.files);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setOver(false);
    add(Array.from(e.dataTransfer.files));
  };

  return (
    <>
      <style href={STYLE_HREF} precedence="default">
        {IMAGE_FILE_INPUT_CSS}
      </style>
      <div
        ref={rootRef}
        className="cm-imgf"
        role="group"
        aria-label={ariaLabel}
        data-over={over && !disabled}
        data-testid={testId}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={handleDrop}
      >
        <div className="cm-imgf-head">
          <Button size="sm" disabled={disabled} aiPress="never" onClick={() => inputRef.current?.click()}>
            {buttonLabel}
          </Button>
          <span>
            또는 여기로 끌어 놓으세요. {rule.accept.map(imageTypeLabel).join("·")}, 파일당 {formatFileSize(rule.maxBytes)}, 최대 {rule.maxFiles}개
          </span>
          <input
            ref={inputRef}
            type="file"
            hidden
            multiple={rule.maxFiles > 1}
            accept={rule.accept.join(",")}
            disabled={disabled}
            aria-label={ariaLabel}
            data-testid={`${testId}-file`}
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              // 같은 파일을 뺐다가 다시 골라도 change 가 오게 비운다.
              e.target.value = "";
              add(picked);
            }}
          />
        </div>
        {value.length > 0 ? (
          <ul className="cm-imgf-list" data-testid={`${testId}-list`}>
            {value.map((file, i) => {
              const state = stateOf?.(file);
              return (
                <li key={`${file.name}-${file.size}-${file.lastModified}`} className="cm-imgf-item" data-failed={state?.failed}>
                  <span className="cm-imgf-pic">
                    {!urls.has(file) ? null : file.type.startsWith("video/") ? (
                      <video src={urls.get(file)} muted preload="metadata" aria-label={file.name} />
                    ) : (
                      <img src={urls.get(file)} alt={file.name} />
                    )}
                    {state?.percent !== undefined ? <span className="cm-imgf-veil" style={{ left: `${state.percent}%` }} /> : null}
                  </span>
                  <span className="cm-imgf-name" title={file.name}>{file.name}</span>
                  {detailOf ? <span className="cm-imgf-detail">{detailOf(file)}</span> : null}
                  <span className="cm-imgf-remove">
                    <IconButton
                      icon={<IconX size={12} />}
                      label={`${file.name} 빼기`}
                      disabled={disabled}
                      onClick={() => {
                        setRejected([]);
                        onChange(value.filter((_, at) => at !== i));
                      }}
                    />
                  </span>
                </li>
              );
            })}
          </ul>
        ) : null}
        {rejected.length > 0 ? (
          <ul className="cm-imgf-reject" role="alert" data-testid={`${testId}-reject`}>
            {rejected.map((r, i) => (
              <li key={`${r.name}-${i}`}>{rejectMessage(r, rule)}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </>
  );
}
