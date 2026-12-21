/**
 * lgcColMng api — URL·action 이름(기능설계서 §6.2)·params·grid 모양. 서버 계약은 가정(types.ts 머리 주석)이므로,
 * BE 와 맞출 때 이 시험도 같이 고친다.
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

const OK = { meta: { success: true }, data: { result: { loadId: 7 } } };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("lgcColMng api", () => {
  it("search — 조회조건 params, URL 은 /api/mdm/oasis/lgcColMng/search", async () => {
    const calls = stubOasis(OK);
    await searchLegacy({ keyword: "코일", page: 0, size: 200 });
    expect(calls[0].url).toBe("/api/mdm/oasis/lgcColMng/search");
    expect(calls[0].body.meta).toEqual({ menuId: "lgcColMng" });
    expect(calls[0].body.params).toEqual({ keyword: "코일", page: 0, size: 200 });
    expect(calls[0].body.grids).toBeUndefined();
  });

  it("tables·view — COLUMN_NAME 으로", async () => {
    const calls = stubOasis(OK);
    await loadTables("COIL_ID", "CMT_DIFF");
    await viewLegacy("COIL_ID");
    expect(calls.map((c) => c.url.split("/").pop())).toEqual(["tables", "view"]);
    expect(calls[0].body.params).toEqual({ columnName: "COIL_ID", filter: "CMT_DIFF" });
    expect(calls[1].body.params).toEqual({ columnName: "COIL_ID" });
  });

  it("upload — 행은 grid rows, 첫 묶음은 loadId 없음, 응답을 펼친다", async () => {
    const calls = stubOasis(OK);
    const res = await uploadChunk({ fileName: "a.xlsx", seq: 0, last: false, totalRows: 1 }, [
      { owner: "O", tableName: "T", columnName: "C", comments: "" },
    ]);
    expect(res).toEqual({ loadId: 7 });
    expect(calls[0].url).toBe("/api/mdm/oasis/lgcColMng/upload");
    expect(calls[0].body.params).toEqual({ fileName: "a.xlsx", seq: 0, last: false, totalRows: 1 });
    expect(calls[0].body.grids).toEqual({ rows: { rows: [{ owner: "O", tableName: "T", columnName: "C", comments: "" }] } });
  });

  it("uploadType — 행은 grid rows", async () => {
    const calls = stubOasis(OK);
    await uploadTypeChunk({ fileName: "t.csv", seq: 1, last: true }, [
      { owner: "O", tableName: "T", columnName: "C", dataType: "NUMBER(10)", nullable: "Y", pkSeq: "" },
    ]);
    expect(calls[0].url).toBe("/api/mdm/oasis/lgcColMng/uploadType");
    expect((calls[0].body.grids as { rows: { rows: unknown[] } }).rows.rows).toHaveLength(1);
  });

  it("clean·split — 묶음 크기 500", async () => {
    const calls = stubOasis(OK);
    await cleanBatch();
    await splitBatch();
    expect(calls.map((c) => [c.url.split("/").pop(), c.body.params])).toEqual([
      ["clean", { batchSize: 500 }],
      ["split", { batchSize: 500 }],
    ]);
  });

  it("hold·exclude·release·editClean — ID 목록은 grid ids", async () => {
    const calls = stubOasis(OK);
    await changeStat("hold", [1, 2], "확인 필요");
    await changeStat("exclude", [3], "로그 테이블");
    await changeStat("release", [3], "");
    await editClean([1, 2], "코일 ID");
    expect(calls.map((c) => c.url.split("/").pop())).toEqual(["hold", "exclude", "release", "editClean"]);
    expect(calls[0].body.params).toEqual({ reason: "확인 필요" });
    expect(calls[0].body.grids).toEqual({ ids: { rows: [{ lgcColId: 1 }, { lgcColId: 2 }] } });
    expect(calls[3].body.params).toEqual({ cleanCmt: "코일 ID" });
  });

  it("boundaryStart·inferStatus·inferStop", async () => {
    const calls = stubOasis(OK);
    await boundaryStart();
    await inferStatus("J1");
    await inferStop("J1");
    expect(calls.map((c) => [c.url.split("/").pop(), c.body.params])).toEqual([
      ["boundaryStart", { all: true }],
      ["inferStatus", { jobId: "J1" }],
      ["inferStop", { jobId: "J1" }],
    ]);
  });
});
