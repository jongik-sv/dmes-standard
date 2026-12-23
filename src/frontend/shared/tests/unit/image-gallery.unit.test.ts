/** @vitest-environment happy-dom */

// 이미지 목록·큰 그림·파일 첨부 칸(shared image-gallery) — 파일 규칙, 고르기, 미리 보기 주소 해제.
import { act, createElement as h, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_IMAGE_RULE, ImageFileInput, ImageGallery, ImageGroupList, ImagePreview, ImageStrip, ImageViewer, addImageFiles, formatFileSize, rejectMessage,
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

  it("두 번 누르거나 큰 그림을 누르면 크게 보기를 알리고, 기능을 주지 않으면 단추가 없다", async () => {
    const onOpen = vi.fn();
    const items = [{ id: "1", src: "a", title: "가" }];
    await render(h("div", null, h(ImageGallery, { items, onSelect: vi.fn(), onOpen }), h(ImagePreview, { src: "a", onOpen: () => onOpen("큰 그림") })));
    await act(async () => byId("image-gallery-item-1")?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
    await act(async () => byId("image-preview-open")?.click());
    expect(onOpen.mock.calls).toEqual([["1"], ["큰 그림"]]);
    await render(h(ImagePreview, { src: "a" }));
    expect(byId("image-preview")?.querySelector("img")).toBeTruthy();
    expect(byId("image-preview-open")).toBeNull();
  });

  it("크게 보기는 원본 크기로 열고, 누르면 화면에 맞춘다. 끌면 바꾸지 않고 옮긴다", async () => {
    const onClose = vi.fn();
    const find = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
    await render(h(ImageViewer, { open: true, src: "a", title: "가", onClose }));
    const area = find("image-viewer");
    const img = area.querySelector("img")!;
    Object.defineProperties(img, { naturalWidth: { value: 3200 }, naturalHeight: { value: 2400 } });
    img.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300 }) as DOMRect;
    Object.defineProperties(area, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
    await act(async () => img.dispatchEvent(new Event("load")));
    expect(find("image-viewer-size").textContent).toBe("원본 3,200 × 2,400");
    expect(area.dataset.mode).toBe("full");
    expect([area.scrollLeft, area.scrollTop]).toEqual([1200, 900]);

    const point = (type: string, x: number, y: number) =>
      act(async () => area.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y })));
    await point("pointerdown", 100, 100);
    await point("pointermove", 60, 80);
    await point("pointerup", 60, 80);
    expect(area.dataset.mode).toBe("full");
    expect([area.scrollLeft, area.scrollTop]).toEqual([1240, 920]);

    await point("pointerdown", 100, 75);
    await point("pointerup", 100, 75);
    expect(area.dataset.mode).toBe("fit");
    await point("pointerdown", 300, 75);
    await point("pointerup", 300, 75);
    expect(area.dataset.mode).toBe("full");
    expect([area.scrollLeft, area.scrollTop]).toEqual([2000, 300]);

    await act(async () => img.dispatchEvent(new Event("error")));
    expect(area.textContent).toBe("이미지를 불러오지 못했습니다.");
    await act(async () => document.querySelector<HTMLElement>('[role="dialog"] [aria-label="닫기"]')?.click());
    expect(onClose).toHaveBeenCalled();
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

  const key = (el: Element | null, name: string) =>
    act(async () => void el!.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })));

  it("그림 띠는 원본 비율대로 폭을 잡고, 화살표 키로 옮겨 고른다", async () => {
    const onSelect = vi.fn();
    const items = [
      { id: "wide", src: "w.jpg", title: "가로", width: 1600, height: 800 },
      { id: "tall", src: "t.jpg", title: "세로", width: 300, height: 3000 },
      { id: "clip", src: "c.jpg", title: "영상", kind: "video" as const, duration: "0:12", note: "긁힘" },
    ];
    await render(h(ImageStrip, { items, selectedId: "wide", onSelect, itemHeight: 100, testId: "s" }));
    const [wide, tall, clip] = items.map((i) => byId(`s-item-${i.id}`) as HTMLButtonElement);
    expect([wide.style.width, tall.style.width, clip.style.width]).toEqual(["200px", "56px", "133px"]);
    expect([wide.tabIndex, tall.tabIndex]).toEqual([0, -1]);
    expect(clip.textContent).toBe("0:12긁힘");
    await key(wide, "ArrowRight");
    expect(onSelect).toHaveBeenLastCalledWith("tall");
    expect(document.activeElement).toBe(tall);
    onSelect.mockClear();
    await key(wide, "ArrowLeft");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("묶음 목록은 전체 장수를 보이고, 다 펼치지 않은 묶음에만 더 보기 단추를 둔다", async () => {
    const onSelect = vi.fn();
    const onMore = vi.fn();
    const item = (id: string) => ({ id, src: `${id}.jpg`, title: id });
    await render(h(ImageGroupList, {
      groups: [
        { id: "A", title: "C-A", count: 15, items: [item("a1"), item("a2")] },
        { id: "B", title: "C-B", count: 1, items: [item("b1")] },
      ],
      selectedId: "a2", onSelect, onMore, testId: "g",
    }));
    expect(byId("g-group-A")!.textContent).toContain("15장");
    expect(byId("g-group-A")!.dataset.selected).toBe("true");
    expect(byId("g-group-B")!.dataset.selected).toBe("false");
    expect(byId("g-more-B")).toBeNull();
    expect(byId("g-more-A")!.textContent).toBe("13장 더");
    await act(async () => byId("g-more-A")!.click());
    expect(onMore).toHaveBeenCalledWith("A");
    await act(async () => byId("g-group-B")!.querySelector<HTMLElement>(".cm-imgr-head")!.click());
    expect(onSelect).toHaveBeenCalledWith("b1", "B");
    await render(h(ImageGroupList, { groups: [], onSelect, emptyMessage: "없음", testId: "g" }));
    expect(byId("g-empty")!.textContent).toBe("없음");
  });

  it("크게 보기 창은 앞뒤로 옮겨도 보기 크기와 초점을 지키고, 끝에서는 단추를 잠근다", async () => {
    const onNext = vi.fn();
    const viewer = (over: object) => h(ImageViewer, { open: true, src: "1.jpg", title: "하나", position: "1 / 2", onNext, onClose: () => {}, testId: "v", ...over });
    const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    await render(viewer({}));
    await act(async () => new Promise((r) => setTimeout(r, 30)));
    expect(document.activeElement, "열면 닫기 단추가 아니라 그림에 초점이 있다").toBe(q("v"));
    expect((q("v-prev") as HTMLButtonElement).disabled).toBe(true);
    expect(q("v-position")!.textContent).toBe("1 / 2");
    const fit = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="radio"]')).find((r) => r.value === "fit")!;
    await act(async () => fit.click());
    expect(q("v")!.dataset.mode).toBe("fit");
    await key(q("v"), "PageDown");
    expect(onNext).toHaveBeenCalledTimes(1);
    await render(viewer({ src: "2.jpg", onNext: undefined, onPrev: () => {} }));
    expect(q("v")!.querySelector("img")!.getAttribute("src")).toBe("2.jpg");
    expect(q("v")!.dataset.mode).toBe("fit");
    expect(document.activeElement).toBe(q("v"));
    // 다음 단추로 끝까지 가면 그 단추가 꺼진다. 꺼진 단추에 초점이 남으면 PageUp 이 듣지 않는다.
    await render(viewer({ src: "1.jpg" }));
    q("v-next")!.focus();
    await render(viewer({ src: "2.jpg", onNext: undefined, onPrev: () => {} }));
    expect(document.activeElement!.matches(":disabled")).toBe(false);
    await render(viewer({ src: "poster.jpg", video: "3.mp4" }));
    expect(q("v-video")!.getAttribute("src")).toBe("3.mp4");
    expect(q("v")).toBeNull();
  });

  it("동영상 파일은 형식 이름과 재생 칸으로 보이고, 파일마다 진행 상태를 덮는다", async () => {
    const mov = file("a.mov", "video/quicktime");
    await render(h(ImageFileInput, {
      value: [mov], onChange: () => {}, rule: { accept: ["image/jpeg", "video/quicktime"] }, buttonLabel: "파일 선택",
      detailOf: () => "40%", stateOf: () => ({ percent: 40, failed: true }), testId: "f",
    }));
    expect(byId("f")!.textContent).toContain("jpg·mov");
    expect(byId("f")!.textContent).toContain("파일 선택");
    const item = byId("f-list")!.querySelector("li")!;
    expect(item.querySelector("video")).toBeTruthy();
    expect(item.querySelector<HTMLElement>(".cm-imgf-veil")!.style.left).toBe("40%");
    expect(item.dataset.failed).toBe("true");
    expect(item.textContent).toContain("40%");
  });
});
