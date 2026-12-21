/**
 * lgcColMng api — URL·action 이름(기능설계서 §6.2)·params 모양. BE `LgcColMngService` DTO 와 같은 이름이다.
 * 이 서비스는 행 목록·ID 목록까지 params 로 받으므로 grids 를 보내지 않는다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  boundaryStart,
  changeStat,
  cleanBatch,
  editClean,
  inferStatus,
  inferStop,
  loadTables,
  searchLegacy,
  splitBatch,
  uploadChunk,
  uploadTypeChunk,
  viewLegacy,
} from "../../../pages/dma/lgcColMng/api";
import { stubOasis } from "../../helpers/oasis-envelope";

const OK = { meta: { success: true }, data: { result: { loadId: 7, done: false } } };

afterEach(() => {
  vi.unstubAllGlobals();
});

const action = (url: string) => url.split("/").pop();

describe("lgcColMng api", () => {
  it("search — 조회조건 params, URL 은 /api/mdm/oasis/lgcColMng/search", async () => {
    const calls = stubOasis(OK);
    await searchLegacy({ keyword: "코일", page: 1, pageSize: 200 });
    expect(calls[0].url).toBe("/api/mdm/oasis/lgcColMng/search");
    expect(calls[0].body.meta).toEqual({ menuId: "lgcColMng" });
    expect(calls[0].body.params).toEqual({ keyword: "코일", page: 1, pageSize: 200 });
    expect(calls[0].body.grids).toBeUndefined();
  });

  it("tables·view — COLUMN_NAME 으로", async () => {
    const calls = stubOasis(OK);
    await loadTables("COIL_ID", "DESC_DIFF");
    await viewLegacy("COIL_ID");
    expect(calls.map((c) => action(c.url))).toEqual(["tables", "view"]);
    expect(calls[0].body.params).toEqual({ columnName: "COIL_ID", filter: "DESC_DIFF" });
    expect(calls[1].body.params).toEqual({ columnName: "COIL_ID" });
  });

  it("upload — 행·머리 줄은 params, 응답(data.result)을 펼친다", async () => {
    const calls = stubOasis(OK);
    const res = await uploadChunk({
      fileName: "a.xlsx",
      headers: ["OWNER", "TABLE_NAME", "COLUMN_NAME", "COMMENTS"],
      rows: [{ OWNER: "O", TABLE_NAME: "T", COLUMN_NAME: "C", COMMENTS: "" }],
      last: false,
    });
    expect(res).toEqual({ loadId: 7, done: false });
    expect(calls[0].url).toBe("/api/mdm/oasis/lgcColMng/upload");
    expect(calls[0].body.params).toEqual({
      fileName: "a.xlsx",
      headers: ["OWNER", "TABLE_NAME", "COLUMN_NAME", "COMMENTS"],
      rows: [{ OWNER: "O", TABLE_NAME: "T", COLUMN_NAME: "C", COMMENTS: "" }],
      last: false,
    });
    expect(calls[0].body.grids).toBeUndefined();
  });

  it("uploadType — loadId 를 이어 보내고 typeSrc 를 싣는다", async () => {
    const calls = stubOasis(OK);
    await uploadTypeChunk({ loadId: 7, fileName: "t.csv", headers: ["OWNER"], rows: [{ OWNER: "O" }], last: true, typeSrc: "WIKI" });
    expect(action(calls[0].url)).toBe("uploadType");
    expect(calls[0].body.params).toMatchObject({ loadId: 7, last: true, typeSrc: "WIKI" });
  });

  it("clean·split — chunkSize 500, restart", async () => {
    const calls = stubOasis(OK);
    await cleanBatch(false);
    await splitBatch(true);
    expect(calls.map((c) => [action(c.url), c.body.params])).toEqual([
      ["clean", { chunkSize: 500, restart: false }],
      ["split", { chunkSize: 500, restart: true }],
    ]);
  });

  it("hold·exclude·release·editClean — ID 목록은 params.ids", async () => {
    const calls = stubOasis(OK);
    await changeStat("hold", [1, 2], "확인 필요");
    await changeStat("exclude", [3], "로그 테이블");
    await changeStat("release", [3], "");
    await editClean([1, 2], "코일 ID");
    await editClean([1], "", true);
    expect(calls.map((c) => action(c.url))).toEqual(["hold", "exclude", "release", "editClean", "editClean"]);
    expect(calls[0].body.params).toEqual({ ids: [1, 2], reason: "확인 필요" });
    expect(calls[3].body.params).toEqual({ ids: [1, 2], cleanCmt: "코일 ID", revert: false });
    expect(calls[4].body.params).toEqual({ ids: [1], cleanCmt: "", revert: true });
  });

  it("업무 오류(HTTP 200 + meta.success=false)는 거부한다 — 다음 묶음이 loadId 없이 나가지 않게", async () => {
    stubOasis({ meta: { success: false, message: "엑셀 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME 이 있어야 합니다." } });
    await expect(uploadChunk({ fileName: "a.xlsx", headers: ["A"], rows: [{ A: 1 }], last: false })).rejects.toThrow(
      "엑셀 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME 이 있어야 합니다.",
    );
  });

  it("boundaryStart·inferStatus·inferStop(BE 는 P2)", async () => {
    const calls = stubOasis(OK);
    await boundaryStart();
    await inferStatus("J1");
    await inferStop("J1");
    expect(calls.map((c) => [action(c.url), c.body.params])).toEqual([
      ["boundaryStart", { all: true }],
      ["inferStatus", { jobId: "J1" }],
      ["inferStop", { jobId: "J1" }],
    ]);
  });
});
