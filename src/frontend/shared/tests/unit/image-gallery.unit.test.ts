/** @vitest-environment happy-dom */

// 이미지 목록·큰 그림·파일 첨부 칸(shared image-gallery) — 파일 규칙, 고르기, 미리 보기 주소 해제.
import { act, createElement as h, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_IMAGE_RULE, ImageFileInput, ImageGallery, ImagePreview, addImageFiles, formatFileSize, rejectMessage,
} from "../../src/components/image-gallery";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const file = (name: string, type = "image/png", size = 10) =>
  new File([new Uint8Array(size)], name, { type, lastModified: 1 });

describe("addImageFiles", () => {
  it("맞는 파일은 뒤에 붙이고 입력 배열은 바꾸지 않는다", () => {
    const current = [file("a.png")];
    const { files, rejected } = addImageFiles(current, [file("b.jpg", "image/jpeg")]);
    expect(files.map((f) => f.name)).toEqual(["a.png", "b.jpg"]);
    expect(rejected).toEqual([]);
    expect(current).toHaveLength(1);
  });

  it("형식·크기·중복·개수에 걸린 파일을 까닭과 함께 뺀다", () => {
    const rule = { ...DEFAULT_IMAGE_RULE, maxBytes: 20, maxFiles: 2 };
    const picked = [file("a.svg", "image/svg+xml"), file("big.png", "image/png", 21), file("a.png"), file("b.png"), file("c.png")];
    const { files, rejected } = addImageFiles([file("a.png")], picked, rule);
    expect(files.map((f) => f.name)).toEqual(["a.png", "b.png"]);
    expect(rejected.map((r) => r.reason)).toEqual(["type", "size", "duplicate", "count"]);
  });

  it("크기 경계값은 받는다", () => {
    const rule = { ...DEFAULT_IMAGE_RULE, maxBytes: 20 };
    expect(addImageFiles([], [file("a.png", "image/png", 20)], rule).files).toHaveLength(1);
  });

  it("안내 글에 파일 이름과 한도를 적는다", () => {
    expect(rejectMessage({ name: "a.bmp", reason: "type" })).toBe("a.bmp: 올릴 수 없는 형식입니다(png·jpg·gif·webp만 가능)");
    expect(rejectMessage({ name: "a.png", reason: "size" })).toContain("10MB");
    expect([formatFileSize(512), formatFileSize(2048), formatFileSize(1_572_864)]).toEqual(["512B", "2KB", "1.5MB"]);
  });
});

describe("화면", () => {
  let box: HTMLDivElement;
  let root: Root;
  const created: string[] = [];
  const revoked: string[] = [];
  const byId = (id: string) => box.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const render = (node: ReturnType<typeof h>) => act(async () => root.render(h(MantineProvider, null, node)));

  beforeEach(() => {
    created.length = 0;
    revoked.length = 0;
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
      created.push(`blob:${created.length + 1}`);
      return created[created.length - 1];
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => void revoked.push(url));
    box = document.createElement("div");
    document.body.appendChild(box);
    root = createRoot(box);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    box.remove();
    vi.restoreAllMocks();
  });

  it("고른 항목만 눌린 상태이고, 누르면 id 를 알린다", async () => {
    const onSelect = vi.fn();
    const items = [{ id: "1", src: "a", title: "가" }, { id: "2", src: "b", title: "나" }];
    await render(h(ImageGallery, { items, selectedId: "2", onSelect }));
    expect(byId("image-gallery-item-1")?.getAttribute("aria-pressed")).toBe("false");
    expect(byId("image-gallery-item-2")?.getAttribute("aria-pressed")).toBe("true");
    await act(async () => byId("image-gallery-item-1")?.click());
    expect(onSelect).toHaveBeenCalledWith("1");
  });

  it("항목·그림이 없으면 안내 글을 보인다", async () => {
    await render(h("div", null, h(ImageGallery, { items: [], onSelect: vi.fn(), emptyMessage: "없음" }), h(ImagePreview, { emptyMessage: "고르기" })));
    expect(byId("image-gallery-empty")?.textContent).toBe("없음");
    expect(byId("image-preview")?.textContent).toBe("고르기");
  });

  it("파일을 고르면 미리 보고, 못 받는 파일은 까닭을 보이며, 빼거나 닫으면 주소를 해제한다", async () => {
    function Host() {
      const [files, setFiles] = useState<File[]>([]);
      return h(ImageFileInput, { value: files, onChange: setFiles });
    }
    await render(h(Host));
    const input = byId("image-file-input-file") as HTMLInputElement;
    Object.defineProperty(input, "files", { configurable: true, value: [file("a.png"), file("b.txt", "text/plain")] });
    await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
    expect(byId("image-file-input-list")?.querySelectorAll("img")).toHaveLength(1);
    expect(byId("image-file-input-reject")?.textContent).toContain("b.txt");

    await act(async () => box.querySelector<HTMLElement>('[aria-label="a.png 빼기"]')?.click());
    expect(byId("image-file-input-list")).toBeNull();
    expect(byId("image-file-input-reject")).toBeNull();
    expect(created.length).toBeGreaterThan(0);
    expect(revoked).toEqual(created);
  });
});
