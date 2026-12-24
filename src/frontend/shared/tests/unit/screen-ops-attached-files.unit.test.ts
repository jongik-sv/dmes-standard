/** @vitest-environment happy-dom */

// 채팅에 붙인 그림을 AI 도우미가 화면의 파일 칸에 이름으로 넣고, 표가 아닌 목록을 읽는지.
import { act, createElement as h, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImageFileInput } from "../../src/components/image-gallery";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { attachedFiles, createScreenSession, screenOpsStore, useScreenList } from "../../src/screen-ops";
import { ATTACHED_FILES_MAX, createAttachedFiles } from "../../src/screen-ops/attached-files";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const file = (name: string, type = "image/jpeg", size = 10) => new File([new Uint8Array(size)], name, { type, lastModified: 7 });

describe("붙인 그림 보관", () => {
  it("이름이 겹치면 번호를 붙이고 쉼표를 빼며, 내용과 고친 시각은 그대로 둔다", async () => {
    const box = createAttachedFiles();
    const first = file("image.png", "image/png", 3);
    expect(box.add([first, file("image.png", "image/png", 4), file("코일, 앞면.jpg")])).toEqual(["image.png", "image (2).png", "코일 앞면.jpg"]);
    expect(box.list()[0]).toBe(first);
    expect(box.list()[1]).toMatchObject({ size: 4, type: "image/png", lastModified: 7 });
  });

  it("같은 파일을 다시 붙여도(「다시」 단추) 하나만 둔다. 오래된 것부터 빼고, 비울 수 있다", () => {
    const box = createAttachedFiles();
    const one = file("a.jpg");
    expect([box.add([one]), box.add([one])]).toEqual([["a.jpg"], ["a.jpg"]]);
    expect(box.list()).toHaveLength(1);
    box.add(Array.from({ length: ATTACHED_FILES_MAX }, (_, i) => file(`b${i}.jpg`)));
    expect(box.list()).toHaveLength(ATTACHED_FILES_MAX);
    expect(box.list()[0].name).toBe("b0.jpg");
    box.clear();
    expect(box.list()).toEqual([]);
  });
});

describe("화면", () => {
  let box: HTMLDivElement;
  let root: Root;
  let files: File[];
  const opened = vi.fn();
  const session = () => createScreenSession(() => screenOpsStore.get("t1"));
  const field = () => session().describe()!.forms[0].fields.find((f) => f.key === "사진 파일")!;
  const fill = async (names: string) => {
    const s = session();
    s.fillCell(s.describe()!.forms[0].gridId, s.describe()!.forms[0].key, "사진 파일", names);
    let out: ReturnType<typeof s.commit>;
    await act(async () => void (out = s.commit()));
    return out!;
  };

  function Host({ disabled = false, rows = [] as Record<string, unknown>[] }) {
    const [value, setValue] = useState<File[]>([file("고른 것.jpg")]);
    files = value;
    useScreenList({ gridId: "photos", title: "코일 목록", columns: ["코일 번호", "사진 수"], rows, loading: false, onOpen: opened });
    return h("div", { className: "content-panel" }, h(ImageFileInput, { "aria-label": "사진 파일", value, onChange: setValue, disabled, rule: { accept: ["image/jpeg", "image/png"], maxFiles: 2 } }));
  }
  const render = (props: Parameters<typeof Host>[0] = {}) =>
    act(async () => root.render(h(MantineProvider, null, h(TabPageContext.Provider, { value: { tabId: "t1", pageId: "mqc:x" } as never }, h(Host, props)))));

  beforeEach(() => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:1");
    vi.spyOn(URL, "revokeObjectURL").mockReturnValue();
    // happy-dom 은 배치가 없어 보이는 칸도 안 보인다고 한다.
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as never);
    attachedFiles.clear();
    opened.mockClear();
    box = document.createElement("div");
    document.body.appendChild(box);
    root = createRoot(box);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    box.remove();
    vi.restoreAllMocks();
  });

  it("규칙에 맞는 붙인 그림만 고를 수 있고, 넣으면 그 원본 파일이 들어가며, 되돌릴 수 있다", async () => {
    await render();
    const original = file("앞면.jpg", "image/jpeg", 500);
    attachedFiles.add([original, file("움직임.webp", "image/webp")]);
    expect(field()).toMatchObject({ type: "multi", value: "고른 것.jpg", editable: true });
    expect(field().options?.map((o) => o.value)).toEqual(["고른 것.jpg", "앞면.jpg"]);
    expect(field().hint).toContain("jpg·png만 받습니다");

    const out = await fill("앞면.jpg");
    expect(out.applied).toMatchObject([{ before: "고른 것.jpg", after: "앞면.jpg" }]);
    expect(files).toEqual([original]);
    expect(files[0]).toBe(original);

    // 되돌리기는 앞 값을 다시 넣는다. 사람이 고른 파일도 돌아온다.
    await fill("고른 것.jpg");
    expect(files.map((f) => f.name)).toEqual(["고른 것.jpg"]);
    await fill("");
    expect(files).toEqual([]);
  });

  it("없는 이름은 거절하고, 최대 개수를 넘으면 넣지 못했다고 알린다", async () => {
    await render();
    attachedFiles.add([file("a.jpg"), file("b.jpg")]);
    await expect(fill("c.jpg")).rejects.toThrow("없는 값입니다: c.jpg");
    expect((await fill("고른 것.jpg,a.jpg,b.jpg")).skipped).toHaveLength(1);
  });

  it("올리는 중에는 넣을 수 없다", async () => {
    await render({ disabled: true });
    expect(field().editable).toBe(false);
  });

  it("그림 목록의 행과 건수를 읽고, 행을 열 수 있다", async () => {
    await render({ rows: [{ __key: "C1", "코일 번호": "C1", "사진 수": 3 }] });
    const s = session();
    const grid = s.describe()!.grids.find((g) => g.gridId === "photos")!;
    expect(grid).toMatchObject({ title: "코일 목록", rowCount: 1, canFill: false });
    expect((await s.rows("photos")).rows).toEqual([{ __key: "C1", "코일 번호": "C1", "사진 수": 3 }]);
    await s.openRow("photos", "C1");
    expect(opened).toHaveBeenCalledWith("C1");
    const handle = screenOpsStore.get("t1")!.grids.get("photos")!;
    const before = handle.version();
    await render({ rows: [] });
    expect(handle.version()).toBe(before + 1);
    expect(handle.openRow?.("C1")).toMatchObject({ ok: false });
  });
});
