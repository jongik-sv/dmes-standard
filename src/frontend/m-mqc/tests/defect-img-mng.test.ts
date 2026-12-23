/** @vitest-environment happy-dom */

// 불량 이미지 관리(샘플) — 걸러 보기·입력 검사와, 화면에서 조회·선택·신규 등록이 이어지는지.
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { DEFECT_IMAGES } from "../pages/qca/_data/defect-img-mock";
import DefectImgMngPage from "../pages/qca/defectImgMng/page";
import { INITIAL_FILTERS, checkForm, emptyForm, filterImages } from "../pages/qca/defectImgMng/types";

describe("filterImages", () => {
  const ids = (over: Partial<typeof INITIAL_FILTERS>) => filterImages(DEFECT_IMAGES, { ...INITIAL_FILTERS, ...over });

  it("처음 조건으로 표본 전부가 촬영일이 늦은 순서로 나온다", () => {
    const rows = ids({});
    expect(rows).toHaveLength(DEFECT_IMAGES.length);
    expect(rows.map((r) => r.photoDd)).toEqual(rows.map((r) => r.photoDd).sort().reverse());
  });

  it("기간은 양 끝 날짜를 포함하고, 코일 번호는 대소문자 없이 일부만 맞아도 된다", () => {
    expect(ids({ fromDt: "2026-12-21", toDt: "2026-12-22" })).toHaveLength(3);
    expect(ids({ coilNo: " smp2612001 " })).toHaveLength(2);
    expect(ids({ lineCd: "CCL3", defectTp: "FOREIGN" })).toHaveLength(2);
  });
});

describe("checkForm", () => {
  const ok = { ...emptyForm("2026-12-23"), coilNo: "C1", lineCd: "CGL2", defectTp: "DENT" };
  it("처음 빠진 항목 하나만 알린다", () => {
    expect(checkForm(emptyForm("2026-12-23"), 0, "2026-12-23")).toBe("이미지를 선택하세요.");
    expect(checkForm({ ...ok, coilNo: " " }, 1, "2026-12-23")).toBe("코일 번호를 입력하세요.");
    expect(checkForm(ok, 1, "2026-12-23")).toBeNull();
    expect(checkForm(ok, 1, "2026-12-22")).toBe("촬영일은 오늘 이전이거나 오늘이어야 합니다.");
  });
});

describe("화면", () => {
  let box: HTMLDivElement;
  let root: Root;
  let mounted = false;
  const fetchMock = vi.fn(async (_url: string) => new Response("{}", { status: 401 }));
  const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 50))));
  const buttons = (label: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].filter((b) => b.textContent?.trim() === label);
  const cards = () => [...document.querySelectorAll('[data-testid^="defect-img-gallery-item-"]')];
  const click = async (el: HTMLElement | null | undefined) => {
    expect(el).toBeTruthy();
    await act(async () => el!.click());
    await settle();
  };
  const setValue = async (el: HTMLInputElement | HTMLSelectElement, value: string) => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    await act(async () => {
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
    });
  };

  beforeEach(async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockClear();
    let n = 0;
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:t${++n}`);
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    box = document.createElement("div");
    document.body.appendChild(box);
    root = createRoot(box);
    await act(async () => root.render(h(DmesUiProvider, null, h(DefectImgMngPage))));
    mounted = true;
    await settle();
  });
  afterEach(async () => {
    if (mounted) await act(async () => root.unmount());
    mounted = false;
    box.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("샘플 표식과 표본 목록을 보이고, 이미지를 누르면 업무 정보를 보인다", async () => {
    expect(byId("qca-sample-notice")?.textContent).toContain("샘플 화면입니다");
    expect(cards()).toHaveLength(DEFECT_IMAGES.length);
    expect(byId("defect-img-preview")?.querySelector("img")).toBeNull();
    await click(byId("defect-img-gallery-item-sample-01"));
    expect(byId("defect-img-preview")?.querySelector("img")?.getAttribute("src")).toBe(DEFECT_IMAGES[0].src);
    expect(byId("defect-img-detail")?.textContent).toContain("2도금 라인");
  });

  it("이미지 없이 저장하면 막고, 채우면 목록 맨 앞에 추가하며 서버를 부르지 않는다", async () => {
    await click(buttons("신규")[0]);
    await click(buttons("저장")[0]);
    expect(document.body.textContent).toContain("이미지를 선택하세요.");
    expect(cards()).toHaveLength(DEFECT_IMAGES.length);
    await click(buttons("확인")[0]);

    const input = byId("defect-img-files-file") as HTMLInputElement;
    const file = new File([new Uint8Array(8)], "my.png", { type: "image/png" });
    Object.defineProperty(input, "files", { configurable: true, value: [file] });
    await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
    const field = <T extends Element>(tag: string, label: string) => {
      const el = document.querySelector<T>(`[role="dialog"] ${tag}[aria-label="${label}"]`);
      expect(el, label).toBeTruthy();
      return el!;
    };
    await setValue(field<HTMLInputElement>("input", "코일 번호"), "new001");
    await setValue(field<HTMLSelectElement>("select", "라인"), "CGL2");
    await setValue(field<HTMLSelectElement>("select", "불량 유형"), "DENT");
    await click(buttons("저장")[0]);

    expect(cards()).toHaveLength(DEFECT_IMAGES.length + 1);
    expect(cards()[0].textContent).toContain("NEW001");
    expect(byId("defect-img-detail")?.textContent).toContain("my.png");
    expect(document.body.textContent).toContain("서버에 저장하지 않았습니다");
    expect(fetchMock.mock.calls.map(([url]) => String(url)).filter((u) => /mqc|mms/i.test(u))).toEqual([]);

    const src = byId("defect-img-preview")!.querySelector("img")!.getAttribute("src");
    await act(async () => root.unmount());
    mounted = false;
    expect(vi.mocked(URL.revokeObjectURL).mock.calls.flat()).toContain(src);
  });
});
