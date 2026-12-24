/** @vitest-environment happy-dom */

// 사진 관리의 폴더 보기 — 폴더마다의 조회 조건·코일 이력 줄·붙여넣은 연결 표와, 화면에서 폴더를 열고 담고 연결하는지(MMS 는 대역).
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import PhotoMngPage from "../pages/qca/photoMng/page";
import {
  autoTree, childrenQuery, coilQuery, collectionPath, collectionTree, isBlankLink, linkProblem, nodeId, parseLinks, parseNode, photosQuery, toLinkInputs, trailRows, trailSummary, treeNodeOf, workAtOf,
} from "../pages/qca/photoMng/folder-model";
import type { CoilHistory, CoilStep, Collection, Photo, Purpose } from "../pages/qca/photoMng/photo-api";
import { emptyFilters } from "../pages/qca/photoMng/photo-model";

const item = (code: string, name: string) => ({ code, name, rule: "UPPER" as const, maxLength: 30, required: false, requires: null });
const DEF: Purpose = { code: "DEF", name: "부적합", active: true, groupBy: "COIL_ID", attributes: [item("COIL_ID", "코일 번호"), item("LINE_CD", "라인")] };
const SMPL: Purpose = { code: "SMPL", name: "샘플", active: true, groupBy: "SMPL_NO", attributes: [item("SMPL_NO", "샘플 번호")] };
const PURPOSES = [DEF, SMPL];
const photo = (fileId: string, coil: string, over: Partial<Photo> = {}): Photo => ({
  fileId, originalName: `${fileId}.jpg`, mediaKind: "IMAGE", contentType: "image/jpeg", fileSize: 1000, width: 1600, height: 900, durationMs: null,
  purpose: "DEF", takenAt: "2026-12-04T14:05:00", attributes: { COIL_ID: coil }, tags: [], version: 1, createdBy: "kim", createdAt: "2026-12-04T15:00:00",
  trashedBy: null, trashedAt: null, original: true, exportedTo: null, ...over,
});
const step = (coilId: string, position: CoilStep["position"], distance: number, over: Partial<CoilStep> = {}): CoilStep => ({
  coilId, position, distance, processCode: "CGL", lineCode: null, workAt: "2026-12-04T09:00:00", rawMaterial: false, linkMissing: false, fileCount: 0, ...over,
});
const history = (over: Partial<CoilHistory> = {}): CoilHistory => ({
  coilId: "G1", at: "2026-12-04T09:00:00", otherPeriods: [], splits: [],
  steps: [step("H1", "BEFORE", 1, { rawMaterial: true, fileCount: 1 }), step("G1", "SELF", 0, { fileCount: 1 }), step("C1", "AFTER", 1)],
  links: [
    { linkId: "1".repeat(32), fromCoilId: "H1", toCoilId: "G1", processCode: "CGL", workAt: "2026-12-04T09:00:00" },
    { linkId: "2".repeat(32), fromCoilId: "G1", toCoilId: "C1", processCode: "CCL", workAt: "2026-12-05T09:00:00" },
  ],
  fileCount: 2, ...over,
});
const set = (folderId: string, name: string, parentId: string | null = null, fileCount = 0): Collection => ({ folderId, name, parentId, fileCount, createdBy: "kim" });
const plain = (q: URLSearchParams | null) => q && Object.fromEntries(q);

describe("폴더의 자리와 조건", () => {
  it("번호에 빗금이나 한글이 있어도 자리를 그대로 되읽는다", () => {
    expect(parseNode(nodeId("month", "DEF", "2026-12", "가/1"))).toEqual({ kind: "photos", by: "month", value: "DEF", month: "2026-12", group: "가/1" });
    expect(parseNode(nodeId("coil", "C/1", "2006-05-01"))).toEqual({ kind: "coil", coilId: "C/1", at: "2006-05-01" });
    expect(parseNode("line")).toEqual({ kind: "root", by: "line" });
    expect(treeNodeOf(nodeId("month", "DEF", "2026-12", "C1"))).toBe("month/DEF/2026-12");
    expect(treeNodeOf(nodeId("month", "DEF", "", "C1"))).toBe("month/DEF");
  });

  it("월 폴더와 화면의 촬영일이 겹치는 기간만 찾는다", () => {
    const ref = parseNode("month/DEF/2026-02");
    if (ref.kind !== "photos") throw new Error();
    const filters = { ...emptyFilters("SMPL"), group: "C26", fromDt: "2026-02-10", toDt: "2026-12-31", defect: "SCR", lineCd: "CGL2" };
    // 코일 번호는 폴더를 찾는 값이라 조건에 넣지 않고, 화면에서 숨긴 용도도 보내지 않는다.
    expect(plain(photosQuery(ref, filters, PURPOSES))).toEqual({ purpose: "DEF", takenFrom: "2026-02-10", takenTo: "2026-02-28", tagId: "SCR", "attr.LINE_CD": "CGL2" });
    expect(plain(photosQuery({ ...ref, value: "SMPL", month: "", group: "S1" }, emptyFilters("DEF"), PURPOSES))).toEqual({ purpose: "SMPL", "attr.SMPL_NO": "S1" });
    expect(photosQuery(parseNode("defect/DENT") as typeof ref, filters, PURPOSES).getAll("tagId")).toEqual(["SCR", "DENT"]);
  });

  it("아래 폴더가 있는 자리만 더 읽는다", () => {
    const f = emptyFilters("DEF");
    expect(plain(childrenQuery(parseNode("line"), f))).toEqual({ by: "attr.LINE_CD" });
    expect(plain(childrenQuery(parseNode("defect/SCR"), f))).toEqual({ by: "takenMonth", tagId: "SCR" });
    expect([childrenQuery(parseNode("month/DEF/2026-12"), f), childrenQuery(parseNode("coil/C1"), f), childrenQuery(parseNode("set/x"), f)]).toEqual([null, null, null]);
    expect(plain(coilQuery("C1", ""))).toEqual({ "attr.COIL_ID": "C1", coilScope: "all" });
  });

  it("내 폴더는 안에 든 순서대로, 읽지 않은 자동 폴더는 펼칠 수 있게 놓는다", () => {
    const sets = [set("a", "고객 불만"), set("b", "긁힘", "a", 9), set("c", "회의", null, 1200)];
    expect(collectionTree(sets).map((n) => [n.label, n.children?.map((c) => c.label)])).toEqual([["고객 불만 (0)", ["긁힘 (9)"]], ["회의 (1,200)", undefined]]);
    expect(collectionPath(sets, "b")).toEqual(["고객 불만", "긁힘"]);
    const tree = autoTree({ children: { month: [{ value: "DEF", name: "부적합", fileCount: 3, bytes: 0 }] }, coils: null, hasMoreCoils: false }, (v) => v);
    expect(tree.map((n) => n.children?.length)).toEqual([1, 1, 1, 1]);
    expect(tree[0].children![0]).toMatchObject({ id: "month/DEF", label: "부적합 (3)" });
  });
});

describe("코일 이력", () => {
  it("원재료를 0번으로 세고, 앞이 끊겼으면 번호를 매기지 않는다", () => {
    const rows = trailRows(history(), [photo("p1", "H1"), photo("p2", "G1")]);
    expect(rows.map((r) => [r.coilId, r.no, r.photos.length, r.last])).toEqual([["H1", 0, 1, false], ["G1", 1, 1, false], ["C1", 2, 0, true]]);
    expect(trailSummary(history())).toBe("원재료 H1부터 코일 번호 3개, 사진 2장");
    const broken = history({ steps: [step("G1", "SELF", 0, { linkMissing: true }), step("C1", "AFTER", 1)] });
    expect(trailRows(broken, []).map((r) => r.no)).toEqual([null, null]);
  });
});

describe("코일 연결 표", () => {
  it("Excel 에서 복사한 줄을 읽고 제목 줄과 빈 줄은 뺀다", () => {
    expect(parseLinks("공정\t들어간 코일\t나온 코일\t작업일\r\n산세\tH1\tP1\t2026-11-05\r\n\r\n압연\t P1 \tT1\t2026. 11. 6\r\n")).toEqual([
      { processCode: "산세", fromCoilId: "H1", toCoilId: "P1", workAt: "2026-11-05" },
      { processCode: "압연", fromCoilId: "P1", toCoilId: "T1", workAt: "2026. 11. 6" },
    ]);
  });

  it("없는 날짜와 같은 번호를 막는다", () => {
    expect([workAtOf("2026.12.4 9:05"), workAtOf("2026-02-30"), workAtOf("11-05"), workAtOf("2026-12-04 25:00")]).toEqual(["2026-12-04T09:05:00", null, null, null]);
    const row = { processCode: "", fromCoilId: "e1", toCoilId: " E1", workAt: "2026-11-05" };
    expect([linkProblem(row), linkProblem({ ...row, toCoilId: "A1" }), linkProblem({ ...row, toCoilId: "A1", workAt: "어제" })]).toEqual(["두 번호가 같음", null, "작업일 형식 확인"]);
    expect(isBlankLink({ processCode: " ", fromCoilId: "", toCoilId: "", workAt: "" })).toBe(true);
    expect(toLinkInputs([{ ...row, toCoilId: "A1" }, { ...row, toCoilId: "B1" }], true).map((l) => [l.workAt, l.rawMaterial])).toEqual([["2026-11-05T00:00:00", true], ["2026-11-05T00:00:00", false]]);
  });
});

describe("화면", () => {
  let box: HTMLDivElement;
  let root: Root;
  let calls: { method: string; path: string; query: URLSearchParams; body: Record<string, unknown> }[];
  let sets: Collection[];
  let trail: CoilHistory;
  let results: object[];
  let actions: string[];
  const photos = [photo("a1", "G1"), photo("a2", "G1"), photo("a3", "H1", { original: false, exportedTo: "/backup/2026" })];

  const ok = (body: unknown, status = 200) => (status === 204 ? new Response(null, { status }) : new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
  const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const settle = (ms = 40) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
  const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].filter((b) => b.textContent?.trim() === label).at(-1);
  const labeled = <T extends HTMLElement>(label: string) => [...document.querySelectorAll<T>(`[aria-label="${label}"]`)].at(-1)!;
  const node = (id: string) => document.querySelector<HTMLElement>(`[role="treeitem"][data-value="${id}"] .tree-item`);
  const click = async (el: HTMLElement | null | undefined) => {
    expect(el).toBeTruthy();
    await act(async () => el!.click());
    await settle();
  };
  const type = async (el: HTMLElement, value: string) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  const called = (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path);

  function mms(method: string, path: string, query: URLSearchParams, body: Record<string, unknown>): Response {
    const coil = query.get("attr.COIL_ID");
    const found = photos.filter((p) => !coil || query.has("coilScope") || p.attributes.COIL_ID === coil || (coil.endsWith("*") && p.attributes.COIL_ID.startsWith(coil.slice(0, -1))));
    if (path === "purposes") return ok(PURPOSES);
    if (path === "tags") return ok([]);
    if (path === "files") return ok({ items: found, total: found.length });
    if (path === "files/folders") {
      const by = query.get("by");
      const one = by === "takenMonth" ? { value: "2026-12", name: "2026-12" } : { value: "DEF", name: "부적합" };
      return ok({ by, items: [{ ...one, fileCount: found.length, bytes: found.length * 1000 }], none: 0 });
    }
    if (path === "files/groups") return ok({ items: [{ value: "G1", fileCount: 2, files: photos.slice(0, 2) }, { value: "H1", fileCount: 1, files: [photos[2]] }], total: 2, ungroupedFiles: 0 });
    if (path === "folders") {
      if (method === "GET") return ok(sets);
      const made = set("e".repeat(32), String(body.name), body.parentId as string | null);
      sets = [...sets, made];
      return ok(made, 201);
    }
    if (path.startsWith("folders/")) return method === "DELETE" ? ok(null, 204) : ok({ added: (body.add as string[]).length, removed: (body.remove as string[]).length });
    if (path === "coils/last") return ok({ items: [{ coilId: "C1", coilCount: 3, fileCount: 3, linkMissing: false }], next: null });
    if (path.startsWith("coils/")) return ok(trail);
    if (path === "coil-links") return ok({ results });
    return ok([]);
  }

  const open = async () => {
    await act(async () => root.render(h(DmesUiProvider, null, h(PhotoMngPage))));
    await settle(80);
    await click([...document.querySelectorAll<HTMLElement>('[data-testid="photo-view"] button, [data-testid="photo-view"] input, [data-testid="photo-view"] label')].find((e) => e.textContent === "폴더" || (e as HTMLInputElement).value === "folder"));
    await settle(80);
  };
  const find = async (coil: string) => {
    await type(labeled("코일 번호") as HTMLInputElement ?? document.querySelector("input")!, coil);
    await click(button("조회"));
    await settle(60);
  };

  beforeEach(() => {
    calls = [];
    sets = [set("d".repeat(32), "고객 불만", null, 2)];
    trail = history();
    results = [];
    actions = ["search", "save", "delete"];
    sessionStorage.clear();
    for (const key of Object.getOwnPropertyNames(globalThis)) if (/rbac|currentuser/i.test(key)) delete (globalThis as Record<string, unknown>)[key];
    vi.stubGlobal("fetch", vi.fn(async (input: string, init: RequestInit = {}) => {
      const url = new URL(input, "http://portal");
      if (url.pathname === "/api/auth/me") return ok({ authenticated: true, user: { id: "kim", role: "viewer", roles: ["USER"], name: "김" } });
      if (url.pathname.endsWith("/myButtonEndpoints")) return ok({ grids: { buttons: { rows: actions.map((action) => ({ objId: "photoMng", action })) } } });
      const m = /^\/api\/mqc\/rest\/photoMng\/(search|save|delete)\/api\/mms\/(.+)$/.exec(url.pathname);
      if (!m) return ok({ data: [] });
      const method = init.method ?? "GET";
      const body = init.body ? JSON.parse(String(init.body)) : {};
      calls.push({ method, path: m[2], query: url.searchParams, body });
      return mms(method, m[2], url.searchParams, body);
    }));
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

  it("용도와 월로 내려가 코일 폴더를 열고, 사진을 골라 내 폴더에 담는다", async () => {
    await open();
    await click(node("month/DEF"));
    expect(byId("photo-folder-title")!.textContent).toBe("용도와 월 / 부적합");
    await click(node("month/DEF/2026-12"));
    expect(byId("photo-folder-title")!.textContent).toBe("용도와 월 / 부적합 / 2026년 12월");
    expect(byId("photo-folder-sum")!.textContent).toBe("코일 번호 2개, 사진 3장");
    await click(byId("photo-folder-card-G1"));
    expect(called("GET", "files").at(-1)!.query.get("attr.COIL_ID")).toBe("G1");
    await click(byId("photo-folder-list-check-a2"));
    await click(button("내 폴더에 담기"));
    await click(button("담기"));
    expect(called("POST", `folders/${"d".repeat(32)}/files`).map((c) => c.body)).toEqual([{ add: ["a2"], remove: [] }]);
    expect(byId("photo-folder-list-check-a2")!.closest("input")).toHaveProperty("checked", false);
  });

  it("코일 번호로 찾으면 그 코일의 이력을 연다. 원본을 내보낸 사진은 축소 이미지와 위치를 보인다", async () => {
    await open();
    await find("g1");
    expect(byId("photo-folder-title")!.textContent).toBe("코일 이력 / G1");
    expect(called("GET", "coils/G1/history")).toHaveLength(1);
    expect(byId("photo-trail-G1")!.textContent).toContain("찾은 번호");
    await click(document.querySelector<HTMLElement>('[data-testid="photo-trail-strip-H1-item-a3"]'));
    expect(byId("photo-exported")!.textContent).toContain("/backup/2026");
    expect(labeled<HTMLButtonElement>("원본 내려받기").disabled).toBe(true);
  });

  it("앞 공정이 빠진 코일에 연결을 넣고, 서버가 거절한 줄만 까닭과 함께 남긴다", async () => {
    trail = history({ steps: [step("G1", "SELF", 0, { linkMissing: true, fileCount: 2 })], links: [] });
    results = [{ row: 1, status: "CREATED", message: null }, { row: 2, status: "REJECTED", message: "이미 원재료로 등록된 코일" }];
    await open();
    await find("G1");
    await click(button("앞 공정 번호 넣기"));
    expect(labeled<HTMLInputElement>("1번째 줄 나온 코일").value).toBe("G1");
    const data = new DataTransfer();
    data.setData("text/plain", "산세\tH1\tP1\t2026-11-05\n도금\tP1\tG1\t2026-12-04");
    await act(async () => labeled("1번째 줄 공정").dispatchEvent(Object.assign(new Event("paste", { bubbles: true, cancelable: true }), { clipboardData: data })));
    await click(button("2줄 저장"));
    expect((called("POST", "coil-links")[0].body.links as object[])[1]).toEqual({ processCode: "도금", fromCoilId: "P1", toCoilId: "G1", workAt: "2026-12-04T00:00:00", rawMaterial: false });
    expect(byId("photo-link-row-0")!.textContent).toContain("이미 원재료로 등록된 코일");
    expect(byId("photo-link-row-1")).toBeNull();
    expect(button("1줄 저장")!.disabled).toBe(true);
  });

  it("폴더에서 빼고, 새 폴더를 만들면 그 폴더를 연다", async () => {
    await open();
    await click(node(`set/${"d".repeat(32)}`));
    expect(called("GET", "files").at(-1)!.query.get("folderId")).toBe("d".repeat(32));
    await click(byId("photo-folder-list-check-a1"));
    await click(button("폴더에서 빼기"));
    expect(called("POST", `folders/${"d".repeat(32)}/files`)[0].body).toEqual({ add: [], remove: ["a1"] });
    await click(button("새 폴더"));
    await type(labeled("폴더 이름"), "12월 회의");
    await click([...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) => b.textContent === "저장"));
    expect(called("POST", "folders")[0].body).toEqual({ name: "12월 회의", parentId: null });
    expect(byId("photo-folder-title")!.textContent).toBe("12월 회의");
  });

  it("저장 권한이 없으면 담기·연결·새 폴더을 보이지 않는다", async () => {
    actions = ["search"];
    trail = history({ steps: [step("G1", "SELF", 0, { linkMissing: true })] });
    await open();
    await find("G1");
    for (const label of ["새 폴더", "내 폴더에 담기", "앞 공정 번호 넣기", "코일 연결 등록·취소"]) expect(button(label)).toBeUndefined();
    expect(button("ZIP 으로 내려받기")).toBeTruthy();
  });
});
