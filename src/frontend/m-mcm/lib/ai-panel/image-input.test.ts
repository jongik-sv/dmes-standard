import { describe, expect, it, vi } from "vitest";
import { fitSize, IMAGE_BYTES_MAX, IMAGE_PNG_BYTES_MAX, prepareImages, type ImageCodec } from "./image-input";

const file = (name = "a.png", type = "image/png", size = 10) => {
  const f = new File(["x"], name, { type });
  Object.defineProperty(f, "size", { value: size });
  return f;
};
/** PNG 크기와 화질별 JPEG 크기를 정해 주는 가짜. */
function codec(png: number | null, jpeg: Record<number, number> = {}, dim = { width: 800, height: 600 }) {
  const close = vi.fn();
  const encode = vi.fn(async (_i: unknown, _w: number, _h: number, type: string, q?: number) => {
    const size = type === "image/png" ? png : (jpeg[q ?? 0] ?? null);
    return size == null ? null : new Blob([new Uint8Array(size)], { type });
  });
  const decode = vi.fn(async () => ({ ...dim, close }));
  return { decode, encode, close } satisfies ImageCodec & { close: unknown };
}
const qualities = (c: ReturnType<typeof codec>) => c.encode.mock.calls.map((a) => a[4]);

describe("prepareImages", () => {
  it("작으면 PNG 로, 줄이지 않고 보낸다", async () => {
    const c = codec(3);
    const original = file("가.png");
    const r = await prepareImages([original], { codec: c });
    expect(r.errors).toEqual([]);
    expect(r.images[0].file).toBe(original);
    expect(r.images).toMatchObject([{ name: "가.png", dataUrl: "data:image/png;base64,AAAA", bytes: 3 }]);
    expect(c.encode).toHaveBeenCalledWith(expect.anything(), 800, 600, "image/png");
    expect(c.close).toHaveBeenCalledTimes(1);
  });

  it("큰 PNG 는 JPEG 로, 1MB 이하가 될 때까지 화질을 낮춘다", async () => {
    const edge = codec(IMAGE_PNG_BYTES_MAX);
    expect((await prepareImages([file()], { codec: edge })).images[0].dataUrl).toMatch(/^data:image\/png;/);
    const c = codec(IMAGE_PNG_BYTES_MAX + 1, { 0.85: IMAGE_BYTES_MAX + 1, 0.75: IMAGE_BYTES_MAX });
    const r = await prepareImages([file()], { codec: c });
    expect(r.images[0].dataUrl).toMatch(/^data:image\/jpeg;base64,/);
    expect(r.images[0].bytes).toBe(IMAGE_BYTES_MAX);
    expect(qualities(c)).toEqual([undefined, 0.85, 0.75]);
  });

  it("끝까지 1MB 를 넘으면 안내한다", async () => {
    const big = IMAGE_BYTES_MAX + 1;
    const c = codec(big, { 0.85: big, 0.75: big, 0.6: big });
    const r = await prepareImages([file("큰.jpg", "image/jpeg")], { codec: c });
    expect(r.images).toEqual([]);
    expect(r.errors).toEqual(["「큰.jpg」 을 1MB 이하로 줄이지 못했습니다. 필요한 부분만 잘라 다시 붙이세요."]);
    expect(c.close).toHaveBeenCalledTimes(1);
  });

  it("긴 변을 1600px 로 줄인다", async () => {
    const c = codec(1, {}, { width: 3200, height: 1000 });
    await prepareImages([file()], { codec: c });
    expect(c.encode).toHaveBeenCalledWith(expect.anything(), 1600, 500, "image/png");
    expect(fitSize(1600, 1600)).toEqual({ width: 1600, height: 1600 });
    expect(fitSize(100, 4000)).toEqual({ width: 40, height: 1600 });
    expect(fitSize(1, 9000)).toEqual({ width: 1, height: 1600 });
  });

  it("모르는 형식·20MB 초과는 읽지 않는다", async () => {
    const c = codec(1);
    const r = await prepareImages([file("a.svg", "image/svg+xml"), file("b.pdf", "application/pdf"), file("c.png", "image/png", 20 * 1024 * 1024 + 1)], { codec: c });
    expect(r.images).toEqual([]);
    expect(r.errors).toHaveLength(3);
    expect(r.errors[2]).toContain("20MB");
    expect(c.decode).not.toHaveBeenCalled();
  });

  it.each(["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"])("%s 를 받는다", async (type) => {
    expect((await prepareImages([file("a", type)], { codec: codec(1) })).images).toHaveLength(1);
  });

  it("질문 하나에 3장 — 이미 붙인 수를 뺀다. 읽지 못한 파일은 세지 않는다", async () => {
    const c = codec(1);
    c.decode.mockRejectedValueOnce(new Error("깨짐"));
    const r = await prepareImages([file("깨짐.png"), file("b.png"), file("c.png"), file("d.png"), file("e.png")], { codec: c, existing: 1 });
    expect(r.images.map((i) => i.name)).toEqual(["b.png", "c.png"]);
    expect(new Set(r.images.map((i) => i.id)).size).toBe(2);
    expect(r.errors).toEqual(["「깨짐.png」 을 읽지 못했습니다. 파일이 깨졌거나 지원하지 않는 그림입니다.", "그림은 질문 하나에 3장까지 붙일 수 있습니다."]);
    expect((await prepareImages([file()], { codec: c, existing: 5 })).images).toEqual([]);
  });

  it("크기가 0 이거나 만들지 못하면 읽지 못한 것으로 안내한다", async () => {
    expect((await prepareImages([file()], { codec: codec(1, {}, { width: 0, height: 5 }) })).errors[0]).toContain("읽지 못했습니다");
    expect((await prepareImages([file()], { codec: codec(null) })).errors[0]).toContain("읽지 못했습니다");
  });

  it("큰 그림도 data URL 로 바르게 바꾼다", async () => {
    const r = await prepareImages([file()], { codec: codec(100_000) });
    expect(atob(r.images[0].dataUrl.split(",")[1])).toHaveLength(100_000);
  });
});
