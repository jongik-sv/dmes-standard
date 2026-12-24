/** @vitest-environment happy-dom */

// 사진 관리 — 조회 조건·입력 검사·촬영 시각 읽기와, 화면에서 조회·선택·수정·등록·휴지통이 이어지는지(MMS 는 대역).
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TabPageContext } from "@dk-oasis/shared/portal-shell";
import { attachedFiles, createScreenSession, screenOpsStore } from "@dk-oasis/shared/screen-ops";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { toEntries } from "../pages/qca/photoMng/HistoryModal";
import PhotoMngPage from "../pages/qca/photoMng/page";
import type { Photo, Purpose, Tag } from "../pages/qca/photoMng/photo-api";
import {
  changesOf, checkDraft, durationLabel, emptyFilters, groupNounOf, objectOf, tagGroups, takenLabel, toDraft, toQuery, toggleTag, withAttribute,
} from "../pages/qca/photoMng/photo-model";
import { exifTakenAt, takenAtOf } from "../pages/qca/photoMng/taken-at";

const item = (code: string, name: string, over: Partial<Purpose["attributes"][number]> = {}) => ({
  code, name, rule: "UPPER" as const, maxLength: 30, required: false, requires: null, ...over,
});
const DEF: Purpose = {
  code: "DEF", name: "부적합", active: true, groupBy: "COIL_ID",
  attributes: [
    item("COIL_ID", "코일 번호", { required: true }), item("LINE_CD", "라인"), item("PROC_CD", "공정"),
    item("PAS_PROC_SEQ", "통과 순서", { rule: "NUMBER", requires: "PROC_CD" }),
    item("DEF_HST_SEQ_NO", "부적합 이력 순번", { rule: "NUMBER", requires: "PAS_PROC_SEQ" }),
    item("REMARK", "비고", { rule: "TEXT", maxLength: 200 }),
  ],
};
const SMPL: Purpose = { code: "SMPL", name: "샘플", active: true, groupBy: "SMPL_NO", attributes: [item("SMPL_NO", "샘플 번호", { required: true })] };
const tag = (tagId: string, name: string, over: Partial<Tag> = {}): Tag => ({
  tagId, name, groupCode: "DEFECT", groupName: "불량 유형", exclusive: false, active: true, fileCount: 0, ...over,
});
const NORMAL = tag("NORMAL", "정상", { exclusive: true });
const SCRATCH = tag("SCR", "스크래치");
const DENT = tag("DENT", "찍힘");
const EXCLUDE = tag("EXC", "학습 제외", { groupCode: "USAGE", groupName: "학습 사용" });
const TAGS = [NORMAL, SCRATCH, DENT, EXCLUDE];
const photo = (fileId: string, coil: string, over: Partial<Photo> = {}): Photo => ({
  fileId, originalName: `${fileId}.jpg`, mediaKind: "IMAGE", contentType: "image/jpeg", fileSize: 1000, width: 1600, height: 900, durationMs: null,
  purpose: "DEF", takenAt: "2026-12-23T14:05:00", attributes: { COIL_ID: coil }, tags: [{ tagId: "SCR", groupCode: "DEFECT", name: "스크래치" }],
  version: 1, createdBy: "kim", createdAt: "2026-12-23T15:00:00", trashedBy: null, trashedAt: null, ...over,
});

describe("조회 조건", () => {
  it("묶는 항목은 앞부분 일치로, 빈 조건과 용도에 없는 항목은 보내지 않는다", () => {
    const all = { ...emptyFilters("DEF"), group: " c26 ", fromDt: "2026-12-01", toDt: "2026-12-23", lineCd: "CGL2", defect: "SCR" };
    expect(Object.fromEntries(toQuery(all, DEF, "group"))).toEqual({
      purpose: "DEF", "attr.COIL_ID": "c26*", "attr.LINE_CD": "CGL2", takenFrom: "2026-12-01", takenTo: "2026-12-23", tagId: "SCR",
    });
    expect(Object.fromEntries(toQuery({ ...all, purpose: "SMPL" }, SMPL, "list"))).toMatchObject({ "attr.SMPL_NO": "c26*" });
    expect(toQuery(all, SMPL, "list").has("attr.LINE_CD")).toBe(false);
    expect(Object.fromEntries(toQuery(emptyFilters("DEF"), DEF, "group"))).toEqual({ purpose: "DEF" });
  });

  it("불량 유형을 정하지 않은 사진과 휴지통을 찾는다", () => {
    const q = toQuery({ ...emptyFilters("DEF"), defect: "NONE" }, DEF, "trash");
    expect(Object.fromEntries(q)).toEqual({ purpose: "DEF", missingGroup: "DEFECT", trash: "true" });
  });
});

describe("입력 규칙", () => {
  it("고친 것만 보내고, 비운 칸은 빈 글자로 보낸다", () => {
    const p = photo("1", "C1", { attributes: { COIL_ID: "C1", REMARK: "긁힘" } });
    const same = changesOf(p, toDraft(p), DEF);
    expect([same.info, same.tags]).toEqual([false, false]);
    const c = changesOf(p, { attributes: { COIL_ID: " C1 ", REMARK: "", LINE_CD: "CR1" }, takenAt: "2026-12-22 08:00:00", tagIds: ["DENT"] }, DEF);
    expect(c).toMatchObject({ attributes: { REMARK: "", LINE_CD: "CR1" }, takenAt: "2026-12-22T08:00:00", add: ["DENT"], remove: ["SCR"], info: true, tags: true });
    expect(c.attributes).not.toHaveProperty("COIL_ID");
  });

  it("앞 칸을 지우면 그 칸에 딸린 칸을 끝까지 비운다", () => {
    const filled = { COIL_ID: "C1", PROC_CD: "P1", PAS_PROC_SEQ: "2", DEF_HST_SEQ_NO: "7" };
    expect(withAttribute(DEF, filled, "PROC_CD", " ")).toEqual({ COIL_ID: "C1", PROC_CD: " ", PAS_PROC_SEQ: "", DEF_HST_SEQ_NO: "" });
    expect(withAttribute(DEF, filled, "PROC_CD", "P2")).toEqual({ ...filled, PROC_CD: "P2" });
  });

  it("「정상」과 다른 불량 유형은 서로 밀어내고, 다른 그룹 태그는 그대로 둔다", () => {
    expect(toggleTag(TAGS, ["SCR", "DENT", "EXC"], "NORMAL")).toEqual(["EXC", "NORMAL"]);
    expect(toggleTag(TAGS, ["NORMAL", "EXC"], "SCR")).toEqual(["EXC", "SCR"]);
    expect(toggleTag(TAGS, ["SCR"], "DENT")).toEqual(["SCR", "DENT"]);
    expect(toggleTag(TAGS, ["SCR", "DENT"], "SCR")).toEqual(["DENT"]);
  });

  it("필수 칸 안내는 받침에 맞는 조사를 쓴다", () => {
    expect(checkDraft(DEF, { attributes: { COIL_ID: " " } })).toBe("코일 번호를 입력하세요.");
    expect(checkDraft(DEF, { attributes: { COIL_ID: "C1" } })).toBeNull();
    expect(objectOf("공정")).toBe("공정을");
  });

  it("학습용 태그는 보이지 않고, 불량 유형은 태그가 없어도 자리가 있다", () => {
    expect(tagGroups(TAGS).map((g) => [g.code, g.tags.length])).toEqual([["DEFECT", 3]]);
    expect(tagGroups([])).toEqual([{ code: "DEFECT", name: "불량 유형", tags: [] }]);
  });

  it("표시 글", () => {
    expect([takenLabel("2026-12-23T14:05:00"), takenLabel("2026-12-23T00:00:00")]).toEqual(["2026-12-23 14:05", "2026-12-23"]);
    expect([durationLabel(72_300), durationLabel(200), durationLabel(null)]).toEqual(["1:12", "0:01", undefined]);
    expect([groupNounOf(DEF), groupNounOf(SMPL)]).toEqual(["코일", "샘플"]);
  });

  it("이력은 최근 것부터 정보와 태그를 섞어 보인다", () => {
    const entries = toEntries(
      photo("1", "C1"),
      [{ version: 2, item: "attr.REMARK", before: null, after: "긁힘", changedBy: "lee", changedAt: "2026-12-23T16:00:00" },
        { version: 3, item: "trash", before: "N", after: "Y", changedBy: "lee", changedAt: "2026-12-23T18:00:00" }],
      [{ tagId: "SCR", groupCode: "DEFECT", name: "스크래치", addedBy: "kim", addedAt: "2026-12-23T15:30:00", removedBy: "lee", removedAt: "2026-12-23T17:00:00" }],
      [DEF],
    );
    expect(entries.map((e) => e.text)).toEqual([
      "휴지통에 넣음", "「스크래치」 태그 뗌", "비고: 없음에서 긁힘(으)로 바꿈", "「스크래치」 태그 붙임", "사진 등록",
    ]);
  });
});

/** EXIF 촬영 시각이 든 작은 JPEG 앞부분. */
function jpegWith(stamp: string, little: boolean): Uint8Array<ArrayBuffer> {
  const v = new DataView(new ArrayBuffer(90));
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  v.setUint16(0, 0xffd8);
  v.setUint16(2, 0xffe1);
  v.setUint16(4, 84);
  text(6, "Exif");
  const T = 12;
  text(T, little ? "II" : "MM");
  v.setUint16(T + 2, 42, little);
  v.setUint32(T + 4, 8, little);
  v.setUint16(T + 8, 1, little);
  v.setUint16(T + 10, 0x8769, little);
  v.setUint32(T + 18, 26, little);
  v.setUint16(T + 26, 1, little);
  v.setUint16(T + 28, 0x9003, little);
  v.setUint32(T + 36, 44, little);
  text(T + 44, stamp);
  return new Uint8Array(v.buffer);
}

describe("촬영 시각", () => {
  it("사진에 기록된 시각을 두 가지 바이트 순서로 읽는다", () => {
    for (const little of [true, false]) {
      expect(exifTakenAt(new DataView(jpegWith("2026:12:20 08:07:12", little).buffer))).toBe("2026-12-20 08:07:12");
    }
  });

  it("기록이 없거나, 시계를 맞추지 않았거나, 파일이 잘렸으면 null 이다", () => {
    expect(exifTakenAt(new DataView(jpegWith("0000:00:00 00:00:00", true).buffer))).toBeNull();
    expect(exifTakenAt(new DataView(jpegWith("2026:12:20 08:07:12", true).buffer.slice(0, 40)))).toBeNull();
    expect(exifTakenAt(new DataView(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer))).toBeNull();
  });

  it("기록이 없으면 파일 시각을 쓴다", async () => {
    const at = new Date(2026, 11, 19, 7, 5, 3).getTime();
    expect(await takenAtOf(new File(["x"], "a.png", { type: "image/png", lastModified: at }))).toBe("2026-12-19 07:05:03");
    expect(await takenAtOf(new File([jpegWith("2026:12:20 08:07:12", false)], "a.jpg", { type: "image/jpeg", lastModified: at }))).toBe("2026-12-20 08:07:12");
  });
});

describe("화면", () => {
  let box: HTMLDivElement;
  let root: Root;
  let calls: { method: string; path: string; query: URLSearchParams; body: unknown }[];
  let photos: Photo[];
  let answers: Record<string, () => Response | Promise<Response>>;
  let uploads: { url: string; form: FormData }[];
  let actions: string[];

  const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const settle = (ms = 40) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
  const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].filter((b) => b.textContent?.trim() === label).at(-1);
  const labeled = <T extends HTMLElement>(label: string) => [...document.querySelectorAll<T>(`[aria-label="${label}"]`)].at(-1)!;
  const strip = (coil: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid^="photo-groups-strip-${coil}-item-"]`)];
  const click = async (el: HTMLElement | null | undefined) => {
    expect(el).toBeTruthy();
    await act(async () => el!.click());
    await settle();
  };
  const type = async (el: HTMLElement, value: string) => {
    const proto = Object.getPrototypeOf(el);
    await act(async () => {
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
    });
  };
  const called = (method: string, path: string) => calls.filter((c) => c.method === method && c.path.includes(path));

  /** 화면이 부르는 만큼만 흉내 낸 MMS. */
  function mms(method: string, path: string, query: URLSearchParams, body: Record<string, unknown>): Response {
    const live = photos.filter((p) => (query.get("trash") === "true") === (p.trashedAt !== null) && p.purpose === query.get("purpose"));
    const coil = query.get("attr.COIL_ID");
    const found = live.filter((p) => !coil || (coil.endsWith("*") ? p.attributes.COIL_ID.startsWith(coil.slice(0, -1)) : p.attributes.COIL_ID === coil));
    if (path === "purposes") return ok([DEF, SMPL]);
    if (path === "tags") return method === "GET" ? ok(TAGS) : ok(tag("NEW", String(body.name)), 201);
    if (path === "files/groups") {
      const values = [...new Set(found.map((p) => p.attributes.COIL_ID))];
      const top = Number(query.get("top"));
      return ok({
        items: values.map((value) => {
          const files = found.filter((p) => p.attributes.COIL_ID === value);
          return { value, fileCount: files.length, files: files.slice(0, top) };
        }),
        total: values.length, ungroupedFiles: 0,
      });
    }
    if (path === "files") return ok({ items: found, total: found.length });
    if (path === "files/tags") return ok({ added: 1, removed: 0 });
    const target = photos.find((p) => p.fileId === path.split("/")[1])!;
    if (method === "PATCH") Object.assign(target, { version: target.version + 1, attributes: { ...target.attributes, ...(body.attributes as object) } });
    if (method === "DELETE") Object.assign(target, { trashedAt: "2026-12-23T18:00:00", trashedBy: "kim" });
    if (path.endsWith("/restore")) Object.assign(target, { trashedAt: null, trashedBy: null });
    return ok(target);
  }

  class FakeXhr {
    upload: { onprogress?: (e: object) => void } = {};
    onload?: () => void;
    status = 0;
    responseText = "";
    url = "";
    open(_method: string, url: string) {
      this.url = url;
    }
    abort() {}
    send(form: FormData) {
      uploads.push({ url: this.url, form });
      const name = (form.get("file") as File).name;
      const saved = photo(`up${uploads.length}`, String(form.get("attr.COIL_ID")).toUpperCase());
      this.status = name.startsWith("bad") ? 400 : 201;
      if (this.status === 201) photos.unshift(saved);
      this.responseText = JSON.stringify(this.status === 201 ? { file: saved, sameContentFileIds: [] } : { code: "BAD_FILE", message: "이미지가 아닙니다" });
      setTimeout(() => this.onload?.(), 0);
    }
  }

  const open = async () => {
    await act(async () => root.render(h(DmesUiProvider, null, h(PhotoMngPage))));
    await settle(80);
  };

  beforeEach(() => {
    calls = [];
    uploads = [];
    answers = {};
    actions = ["search", "save", "delete"];
    photos = [...Array.from({ length: 14 }, (_, i) => photo(`a${i}`, "C100")), photo("b0", "C200"), photo("b1", "C200")];
    sessionStorage.clear();
    for (const key of Object.getOwnPropertyNames(globalThis)) if (/rbac|currentuser/i.test(key)) delete (globalThis as Record<string, unknown>)[key];
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    vi.stubGlobal("fetch", vi.fn(async (input: string, init: RequestInit = {}) => {
      const url = new URL(input, "http://portal");
      const method = init.method ?? "GET";
      if (url.pathname === "/api/auth/me") return ok({ authenticated: true, user: { id: "kim", role: "viewer", roles: ["USER"], name: "김" } });
      if (url.pathname.endsWith("/myButtonEndpoints")) return ok({ grids: { buttons: { rows: actions.map((action) => ({ objId: "photoMng", action })) } } });
      const m = /^\/api\/mqc\/rest\/photoMng\/(search|save|delete)\/api\/mms\/(.+)$/.exec(url.pathname);
      if (!m) return ok({ data: [] });
      const body = init.body ? JSON.parse(String(init.body)) : {};
      calls.push({ method, path: m[2], query: url.searchParams, body });
      return (answers[`${method} ${m[2]}`] ?? (() => mms(method, m[2], url.searchParams, body)))();
    }));
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:t");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    box = document.createElement("div");
    document.body.appendChild(box);
    root = createRoot(box);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    box.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("코일마다 한 줄에 사진을 펼치고, 넘치면 그 자리에서 마저 편다", async () => {
    await open();
    expect([strip("C100").length, strip("C200").length]).toEqual([12, 2]);
    await click(button("2장 더"));
    expect(strip("C100")).toHaveLength(14);
    await click(strip("C200")[1]);
    expect(byId("photo-position")!.textContent).toBe("2 / 2");
    expect(called("GET", "files").at(-1)!.query.get("attr.COIL_ID")).toBe("C200");
    expect(labeled<HTMLInputElement>("코일 번호").value).toBe("C200");
  });

  it("고친 칸만 version 과 함께 보내고, 태그는 따로 보낸다", async () => {
    await open();
    await click(strip("C200")[0]);
    expect(button("저장")!.disabled).toBe(true);
    await type(labeled("비고"), "상면 긁힘");
    await click(button("찍힘"));
    await click(button("저장"));
    expect(called("PATCH", "files/b0").map((c) => c.body)).toEqual([{ version: 1, attributes: { REMARK: "상면 긁힘" } }]);
    expect(called("POST", "files/tags").map((c) => c.body)).toEqual([{ fileIds: ["b0"], add: ["DENT"], remove: [] }]);
    expect(document.body.textContent).toContain("저장되었습니다.");
    expect(button("저장")!.disabled).toBe(true);
  });

  it("정보는 저장되고 태그가 실패하면, 다시 저장할 때 정보를 옛 version 으로 또 보내지 않는다", async () => {
    await open();
    await click(strip("C200")[0]);
    await type(labeled("비고"), "긁힘");
    await click(button("찍힘"));
    answers["POST files/tags"] = () => ok({ code: "X", message: "태그를 붙이지 못했습니다" }, 500);
    await click(button("저장"));
    expect(document.body.textContent).toContain("태그를 붙이지 못했습니다");
    await click(button("확인"));
    delete answers["POST files/tags"];
    await click(button("저장"));
    expect(called("PATCH", "files/b0")).toHaveLength(1);
    expect(called("POST", "files/tags")).toHaveLength(2);
  });

  it("저장하지 않은 변경이 있으면 묻고, 취소하면 그대로 둔다", async () => {
    await open();
    await click(strip("C200")[0]);
    await type(labeled("비고"), "고치는 중");
    await click(strip("C100")[0]);
    expect(document.body.textContent).toContain("저장하지 않은 변경이 있습니다");
    await click(button("취소"));
    expect(labeled<HTMLTextAreaElement>("비고").value).toBe("고치는 중");
    expect(labeled<HTMLInputElement>("코일 번호").value).toBe("C200");
  });

  it("고치던 중 다른 사진을 두 번 누르면 한 번만 묻고, 버리지 않으면 확대 창을 열지 않는다", async () => {
    await open();
    await click(strip("C200")[0]);
    await type(labeled("비고"), "고치는 중");
    const other = strip("C100")[0];
    const doubleClick = async () => {
      await act(async () => {
        other.click();
        other.click();
        other.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      });
      await settle();
    };
    await doubleClick();
    await click(button("취소"));
    expect(document.body.textContent).not.toContain("저장하지 않은 변경이 있습니다");
    expect(byId("photo-viewer")).toBeNull();
    await doubleClick();
    await click(button("확인"));
    expect(byId("photo-viewer")).toBeTruthy();
    expect(labeled<HTMLInputElement>("코일 번호").value).toBe("C100");
  });

  it("지금 쪽이 없어지면 남은 마지막 쪽을 보인다", async () => {
    photos = Array.from({ length: 21 }, (_, i) => photo(`p${i}`, `C${100 + i}`));
    let gone = false;
    answers["GET files/groups"] = () => {
      const page = Number(calls.at(-1)!.query.get("page"));
      const rest = gone ? photos.slice(0, 20) : photos;
      return ok({ items: rest.slice(page * 20, page * 20 + 20).map((p) => ({ value: p.attributes.COIL_ID, fileCount: 1, files: [p] })), total: rest.length, ungroupedFiles: 0 });
    };
    await open();
    await click(document.querySelector<HTMLElement>('[aria-label*="다음 페이지"]') ?? button("다음"));
    expect([strip("C120").length, strip("C100").length]).toEqual([1, 0]);
    gone = true;
    await click(strip("C120")[0]);
    await click(button("삭제"));
    await click(button("확인"));
    await settle(80);
    expect(strip("C100")).toHaveLength(1);
  });

  it("삭제하면 휴지통에 넣고 같은 코일의 남은 사진을 이어 보며, 휴지통에서 되돌린다", async () => {
    await open();
    await click(strip("C200")[0]);
    await click(button("삭제"));
    expect(called("DELETE", "files")).toHaveLength(0);
    await click(button("확인"));
    expect(called("DELETE", "files/b0")).toHaveLength(1);
    expect(strip("C200").map((e) => e.dataset.testid)).toEqual(["photo-groups-strip-C200-item-b1"]);
    await click([...byId("photo-view")!.querySelectorAll<HTMLInputElement>("input")].find((i) => i.value === "trash"));
    await click(byId("photo-list-item-b0"));
    expect(labeled<HTMLInputElement>("코일 번호").disabled).toBe(true);
    await click(button("되돌리기"));
    expect(called("POST", "files/b0/restore")).toHaveLength(1);
    expect(document.body.textContent).toContain("휴지통이 비어 있습니다.");
  });

  it("여러 파일을 하나씩 올리고, 실패한 파일만 까닭과 함께 남긴다", async () => {
    await open();
    await click(button("신규"));
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const files = ["a.jpg", "bad.jpg"].map((n) => new File([jpegWith("2026:12:20 08:07:12", true)], n, { type: "image/jpeg" }));
    Object.defineProperty(input, "files", { configurable: true, value: files });
    await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
    await settle();
    await click(button("2개 저장"));
    expect(uploads).toHaveLength(0);
    expect(document.body.textContent).toContain("코일 번호를 입력하세요.");
    await click(button("확인"));
    await type(labeled("코일 번호"), "c300");
    // 목록의 사진 칸도 태그 이름을 글로 가져서, 태그 칸 안에서 찾는다.
    await click([...byId("photo-tags-DEFECT")!.querySelectorAll("button")].find((b) => b.textContent === "스크래치"));
    await click(button("2개 저장"));
    await settle(80);
    expect(uploads.map((u) => u.url)).toEqual(Array(2).fill("/api/mqc/rest/photoMng/save/api/mms/files"));
    expect([...uploads[0].form.entries()].filter(([k]) => k !== "file")).toEqual([
      ["purpose", "DEF"], ["takenAt", "2026-12-20T08:07:12"], ["attr.COIL_ID", "c300"], ["tagId", "SCR"],
    ]);
    expect(byId("photo-register-summary")!.textContent).toContain("2개 가운데 1개를 저장했습니다.");
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain("이미지가 아닙니다");
    expect(strip("C300")).toHaveLength(1);
  });

  it("AI 도우미가 목록을 읽고, 채팅에 붙인 그림을 등록 창에 넣어 원본을 올린다", async () => {
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as never);
    await act(async () => root.render(h(DmesUiProvider, null, h(TabPageContext.Provider, { value: { tabId: "t", pageId: "mqc:qca/photoMng" } as never }, h(PhotoMngPage)))));
    await settle(80);
    const session = createScreenSession(() => screenOpsStore.get("t"));
    expect(session.describe()!.grids.find((g) => g.gridId === "photos")).toMatchObject({ title: "코일 목록, 전체 2건", rowCount: 2 });
    expect((await session.rows("photos")).rows[0]).toMatchObject({ __key: "C100", "코일 번호": "C100", "사진 수": 14 });
    // 보는 방법은 저장할 값이 아니다. 눌러도 저장하지 않은 입력으로 보지 않는다.
    await click([...document.querySelectorAll<HTMLElement>('[data-testid="photo-view"] label')].find((l) => l.textContent === "사진별"));
    expect(session.touched()).toBe(false);
    expect((await session.rows("photos")).rows[0]).toMatchObject({ __key: "a0", "코일 번호": "C100", "불량 유형": "스크래치", "촬영 일시": "2026-12-23 14:05" });

    const original = new File([jpegWith("2026:12:20 08:07:12", true)], "앞면.jpg", { type: "image/jpeg" });
    attachedFiles.add([original]);
    await click(button("신규"));
    const form = () => session.describe()!.forms[0];
    const fill = (key: string, value: string) => session.fillCell(form().gridId, form().key, key, value);
    fill("사진 파일", "앞면.jpg");
    fill("코일 번호", "C300");
    fill("불량 유형", "스크래치,찍힘");
    await act(async () => void session.commit());
    expect(form().fields.find((f) => f.key === "불량 유형")?.value).toBe("SCR,DENT");
    await settle();
    // 목록이 늦게 와도, 결과를 알릴 때는 창이 닫히고 목록이 바뀌어 있어야 한다.
    answers["GET files/groups"] = () => new Promise<Response>((r) => setTimeout(() => r(mms("GET", "files/groups", new URLSearchParams("purpose=DEF&top=12"), {})), 150));
    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    env.IS_REACT_ACT_ENVIRONMENT = false;
    const pressed = await session.pressButton(session.findButton("저장 (사진 등록)"), { confirmed: true, stillValid: () => true });
    const after = session.describe()!;
    env.IS_REACT_ACT_ENVIRONMENT = true;
    expect(pressed.messages.map((m) => m.text)).toEqual(["저장되었습니다."]);
    expect([pressed.dialog, pressed.forms.filter((f) => f.gridId.startsWith("dialog"))]).toEqual([undefined, []]);
    expect(after.grids.find((g) => g.gridId === "photos")).toMatchObject({ title: "코일 목록, 전체 3건", rowCount: 3 });
    expect(uploads).toHaveLength(1);
    const sent = uploads[0].form.get("file") as File;
    expect([sent.name, sent.size]).toEqual(["앞면.jpg", original.size]);
    expect([uploads[0].form.get("takenAt"), uploads[0].form.getAll("tagId")]).toEqual(["2026-12-20T08:07:12", ["SCR", "DENT"]]);
    attachedFiles.clear();
  });

  it("권한이 없으면 빈 목록과 상세에 등록 단추가 없다", async () => {
    actions = ["search"];
    await open();
    await click(strip("C200")[0]);
    expect(document.querySelector('[aria-label="이 코일에 사진 추가"]')).toBeNull();
    expect(button("신규")!.disabled).toBe(true);
    photos = [];
    await click(button("조회"));
    expect(document.body.textContent).toContain("아직 등록한 부적합 사진이 없습니다.");
    expect(button("사진 등록")).toBeUndefined();
  });

  it("조회가 실패하면 앞 결과를 지우고 까닭을 보인다", async () => {
    await open();
    answers["GET files/groups"] = () => ok({ code: "X", message: "기간이 잘못됐습니다" }, 400);
    await click(button("조회"));
    expect(strip("C100")).toHaveLength(0);
    expect(document.body.textContent).toContain("기간이 잘못됐습니다");
  });

  it("사진 서버에 닿지 못하면 까닭과 다시 시도 단추를 보인다", async () => {
    answers["GET purposes"] = () => ok({ code: "X", message: "연결할 수 없습니다" }, 502);
    await open();
    expect(byId("photo-meta-error")!.textContent).toContain("연결할 수 없습니다");
    delete answers["GET purposes"];
    await click(button("다시 시도"));
    await settle(80);
    expect(strip("C200")).toHaveLength(2);
  });
});
