/**
 * lgcColMng 순수 도우미 — 묶음 나누기, 올리기 머리 검사(XV-001), 빈 키·중복(XV-002·003), 조회조건 → params, 상태 배지, 반복 호출.
 * 기능설계서 docs/mdm/screens/lgcColMng/lgcColMng_기능설계서.md §3·§6·§8·§9.
 */
import { describe, expect, it, vi } from "vitest";

import {
  BATCH_SIZE,
  PAGE_SIZE,
  UPLOAD_CHUNK,
  addSplitTally,
  badgeColors,
  checkLegacyHeader,
  checkTypeHeader,
  chunkRows,
  dictStatBadge,
  isNamedOrLater,
  jobProgressText,
  percent,
  procStatBadge,
  propPhysText,
  runUntilDone,
  sendInChunks,
  skippedNotes,
  splitDoneMessage,
  tableChecks,
  tableCntText,
  toSearchParams,
  toTypeRows,
  toUploadRows,
  tokenChip,
  uploadDoneMessage,
} from "../../../pages/dma/lgcColMng/helpers";
import { EMPTY_FILTER } from "../../../pages/dma/lgcColMng/types";

describe("상수", () => {
  it("올리기 2,000행, 한 쪽 200행, 분해 묶음 500", () => {
    expect(UPLOAD_CHUNK).toBe(2000);
    expect(PAGE_SIZE).toBe(200);
    expect(BATCH_SIZE).toBe(500);
  });
});

describe("chunkRows", () => {
  it("size 개씩 나누고 마지막 묶음은 남은 행", () => {
    expect(chunkRows([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("딱 나누어지면 남는 묶음이 없다", () => {
    const rows = Array.from({ length: 4000 }, (_, i) => i);
    const chunks = chunkRows(rows, UPLOAD_CHUNK);
    expect(chunks.map((c) => c.length)).toEqual([2000, 2000]);
    expect(chunks[1][0]).toBe(2000);
  });

  it("빈 목록은 빈 배열", () => {
    expect(chunkRows([], 10)).toEqual([]);
  });

  it("묶음 크기가 1 미만이면 오류", () => {
    expect(() => chunkRows([1], 0)).toThrow("묶음 크기는 1 이상의 정수여야 합니다");
  });
});

describe("sendInChunks", () => {
  it("차례로 보내고 마지막 묶음에만 last=true, 마지막 응답을 돌려준다", async () => {
    const sent: Array<{ chunk: number[]; seq: number; last: boolean }> = [];
    const progress: Array<[number, number]> = [];
    const res = await sendInChunks(
      [1, 2, 3, 4, 5],
      2,
      async (chunk, info) => {
        sent.push({ chunk, ...info });
        return `r${info.seq}`;
      },
      (s, t) => progress.push([s, t]),
    );
    expect(sent).toEqual([
      { chunk: [1, 2], seq: 0, last: false },
      { chunk: [3, 4], seq: 1, last: false },
      { chunk: [5], seq: 2, last: true },
    ]);
    expect(progress).toEqual([[2, 5], [4, 5], [5, 5]]);
    expect(res).toBe("r2");
  });

  it("행이 없으면 보내지 않고 null", async () => {
    const send = vi.fn();
    expect(await sendInChunks([], 2, send)).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it("묶음이 실패하면 거기서 멈춘다", async () => {
    const send = vi.fn(async (_c: number[], { seq }: { seq: number }) => {
      if (seq === 1) throw new Error("실패");
      return seq;
    });
    await expect(sendInChunks([1, 2, 3], 1, send)).rejects.toThrow("실패");
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("XV-001 머리 검사", () => {
  it("OWNER·TABLE_NAME·COLUMN_NAME 이 있으면 통과(대소문자·공백 무시)", () => {
    expect(checkLegacyHeader(["owner", " Table_Name ", "COLUMN_NAME", "COMMENTS"])).toBeNull();
  });

  it("하나라도 없으면 설계 문구", () => {
    expect(checkLegacyHeader(["OWNER", "TABLE_NAME", "COMMENTS"])).toBe(
      "엑셀 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME 이 있어야 합니다.",
    );
  });

  it("타입 파일은 DATA_TYPE 까지 있어야 한다", () => {
    expect(checkTypeHeader(["OWNER", "TABLE_NAME", "COLUMN_NAME", "DATA_TYPE"])).toBeNull();
    expect(checkTypeHeader(["OWNER", "TABLE_NAME", "COLUMN_NAME"])).toBe(
      "타입 파일 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME, DATA_TYPE 이 있어야 합니다.",
    );
  });
});

describe("toUploadRows — XV-002·003", () => {
  const header = ["owner", "TABLE_NAME", "Column_Name", "COMMENTS"];

  it("머리 대소문자가 달라도 읽고, 값의 앞뒤 공백을 뺀다", () => {
    const r = toUploadRows(header, [{ owner: " MESAPUSER ", TABLE_NAME: "TB_A", Column_Name: "COIL_ID", COMMENTS: " 코일ID " }]);
    expect(r).toEqual({
      rows: [{ owner: "MESAPUSER", tableName: "TB_A", columnName: "COIL_ID", comments: "코일ID" }],
      blankCnt: 0,
      dupCnt: 0,
    });
  });

  it("키 칸이 빈 행은 건너뛰고 센다(XV-002)", () => {
    const r = toUploadRows(header, [
      { owner: "", TABLE_NAME: "TB_A", Column_Name: "A", COMMENTS: "" },
      { owner: "O", TABLE_NAME: "  ", Column_Name: "A", COMMENTS: "" },
      { owner: "O", TABLE_NAME: "T", Column_Name: "A", COMMENTS: "" },
    ]);
    expect(r.rows).toHaveLength(1);
    expect(r.blankCnt).toBe(2);
  });

  it("같은 키가 또 나오면 뒤 행을 쓰고 센다(XV-003, 대소문자 무시)", () => {
    const r = toUploadRows(header, [
      { owner: "O", TABLE_NAME: "T", Column_Name: "A", COMMENTS: "앞" },
      { owner: "O", TABLE_NAME: "T", Column_Name: "B", COMMENTS: "" },
      { owner: "o", TABLE_NAME: "t", Column_Name: "a", COMMENTS: "뒤" },
    ]);
    expect(r.dupCnt).toBe(1);
    expect(r.rows.map((x) => [x.columnName, x.comments])).toEqual([
      ["a", "뒤"],
      ["B", ""],
    ]);
  });

  it("COMMENTS 칸이 없으면 설명은 빈 글, 숫자 값은 글로", () => {
    const r = toUploadRows(["OWNER", "TABLE_NAME", "COLUMN_NAME"], [{ OWNER: "O", TABLE_NAME: "T", COLUMN_NAME: 10 }]);
    expect(r.rows).toEqual([{ owner: "O", tableName: "T", columnName: "10", comments: "" }]);
  });

  it("건너뛴 행 알림", () => {
    expect(skippedNotes({ blankCnt: 0, dupCnt: 0 })).toEqual([]);
    expect(skippedNotes({ blankCnt: 3, dupCnt: 1200 })).toEqual([
      "빈 값이 있는 행 3개는 건너뛰었습니다.",
      "같은 키 행 1,200개는 뒤 행을 썼습니다.",
    ]);
  });
});

describe("toTypeRows", () => {
  it("타입 파일 칸을 읽고 없는 칸은 빈 글", () => {
    const r = toTypeRows(["OWNER", "TABLE_NAME", "COLUMN_NAME", "DATA_TYPE", "PK_SEQ"], [
      { OWNER: "O", TABLE_NAME: "T", COLUMN_NAME: "C", DATA_TYPE: "VARCHAR2(20)", PK_SEQ: 1 },
    ]);
    expect(r.rows).toEqual([{ owner: "O", tableName: "T", columnName: "C", dataType: "VARCHAR2(20)", nullable: "", pkSeq: "1" }]);
  });
});

describe("uploadDoneMessage", () => {
  it("§9 올리기 끝 문구", () => {
    expect(uploadDoneMessage(19214, { newCnt: 19000, chgCnt: 14, delCnt: 0 })).toBe(
      "19,214행을 읽었습니다. 새로 19,000 · 바뀜 14 · 원본에 없음 0",
    );
    expect(uploadDoneMessage(1, {})).toBe("1행을 읽었습니다. 새로 0 · 바뀜 0 · 원본에 없음 0");
  });
});

describe("toSearchParams — 조회조건 → params", () => {
  it("빈 조건은 빼고 쪽·크기만", () => {
    expect(toSearchParams(EMPTY_FILTER, 0)).toEqual({ page: 0, size: 200 });
  });

  it("모든 조건을 싣고 글은 앞뒤 공백을 뺀다", () => {
    expect(
      toSearchParams(
        { srcSys: "MES", tblGroup: " M47 ", tableName: " tb_coil ", keyword: " 코일 ", splitResult: "WITH_CAND", status: "TERM_WAIT" },
        3,
      ),
    ).toEqual({ srcSys: "MES", tblGroup: "M47", tableName: "tb_coil", keyword: "코일", splitResult: "WITH_CAND", procStat: "TERM_WAIT", page: 3, size: 200 });
  });

  it("공백뿐인 글은 뺀다, 상태 섞임은 MIXED", () => {
    expect(toSearchParams({ ...EMPTY_FILTER, keyword: "   ", status: "MIXED" }, 0, 50)).toEqual({ procStat: "MIXED", page: 0, size: 50 });
  });
});

describe("상태 배지", () => {
  it("기존 컬럼 상태 이름과 색", () => {
    expect(procStatBadge("NEW")).toEqual({ label: "미처리", tone: "neutral" });
    expect(procStatBadge("TERM_WAIT")).toEqual({ label: "용어 대기", tone: "warning" });
    expect(procStatBadge("SPLIT")).toEqual({ label: "분해 끝", tone: "primary" });
    expect(procStatBadge("NAMED")).toEqual({ label: "이름 확정", tone: "success" });
    expect(procStatBadge("HOLD")).toEqual({ label: "보류", tone: "warning" });
    expect(procStatBadge("EXCLUDED")).toEqual({ label: "제외", tone: "neutral" });
  });

  it("모르는 코드는 코드 그대로 회색, 빈 값은 빈 글", () => {
    expect(procStatBadge("ZZZ")).toEqual({ label: "ZZZ", tone: "neutral" });
    expect(procStatBadge(null)).toEqual({ label: "", tone: "neutral" });
  });

  it("사전 배지", () => {
    expect(dictStatBadge("EXISTS")).toEqual({ label: "있음", tone: "success" });
    expect(dictStatBadge("NEW")).toEqual({ label: "새로 만듦", tone: "primary" });
    expect(dictStatBadge("BLOCKED")).toEqual({ label: "등록 불가", tone: "danger" });
    expect(dictStatBadge(null)).toBeNull();
  });

  it("GridBadge 색 — 의미 토큰 쌍, 회색은 muted", () => {
    expect(badgeColors("warning")).toEqual({ bg: "var(--color-warning-soft)", color: "var(--color-warning)" });
    expect(badgeColors("neutral")).toEqual({ muted: true });
  });

  it("분해 칩 — 등록 용어 파랑, 유추된 대상 주황, 유추 전 회색 ***", () => {
    expect(tokenChip({ text: "코일", kind: "TERM", abbr: "COIL" })).toEqual({ label: "코일", tone: "primary", abbr: "COIL" });
    expect(tokenChip({ text: "약품", kind: "CAND", abbr: "CHM", candStat: "INFERRED" })).toEqual({ label: "약품", tone: "warning", abbr: "CHM" });
    expect(tokenChip({ text: "량", kind: "CAND", abbr: null, candStat: "NEW" })).toEqual({ label: "량", tone: "neutral", abbr: "***" });
    expect(tokenChip({ text: "량", kind: "CAND", abbr: "QTY", candStat: "NEW" }).tone).toBe("neutral");
  });

  it("이름 확정 이후 상태", () => {
    expect(["NAMED", "RULED", "MIGRATED"].every(isNamedOrLater)).toBe(true);
    expect(["NEW", "SPLIT", "TERM_WAIT", null].some(isNamedOrLater)).toBe(false);
  });
});

describe("목록 칸 글", () => {
  it("테이블 수 — 설명이 갈리면 「설명 n개」", () => {
    expect(tableCntText(3, 1)).toBe("3");
    expect(tableCntText(3, 2)).toBe("3 · 설명 2개");
  });

  it("새 물리명 — 갈리면 「여러 개(n)」", () => {
    expect(propPhysText("COIL_ID", 1)).toBe("COIL_ID");
    expect(propPhysText("COIL_ID", 3)).toBe("여러 개(3)");
    expect(propPhysText(null, null)).toBe("");
  });

  it("관련 테이블 확인 표시", () => {
    expect(tableChecks({ cmtDiff: true, exclCand: true })).toBe("설명 다름 · 제외 후보");
    expect(tableChecks({})).toBe("");
  });
});

describe("runUntilDone — clean·split 반복", () => {
  it("done 까지 부르고 누계를 알린다", async () => {
    const results = [
      { processed: 500, remaining: 700, done: false },
      { processed: 500, remaining: 200, done: false },
      { processed: 200, remaining: 0, done: true },
    ];
    const step = vi.fn(async () => results.shift()!);
    const seen: number[] = [];
    const r = await runUntilDone(step, (p) => seen.push(p.processed));
    expect(step).toHaveBeenCalledTimes(3);
    expect(seen).toEqual([500, 1000, 1200]);
    expect(r).toEqual({ processed: 1200, remaining: 0, stopped: false });
  });

  it("멈춤을 누르면 다음 호출 전에 멈춘다", async () => {
    let stop = false;
    const step = vi.fn(async () => {
      stop = true;
      return { processed: 10, remaining: 90, done: false };
    });
    const r = await runUntilDone(step, () => {}, () => stop);
    expect(step).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ processed: 10, remaining: 90, stopped: true });
  });

  it("done 이 아닌데 처리 0건이면 오류로 멈춘다(같은 자리 반복 방지)", async () => {
    const step = vi.fn(async () => ({ processed: 0, remaining: 5, done: false }));
    await expect(runUntilDone(step, () => {})).rejects.toThrow("서버가 더 처리하지 않습니다(남은 5건)");
    expect(step).toHaveBeenCalledTimes(1);
  });

  it("split 누계와 분해 끝 문구(§9)", () => {
    let t = { termWaitRows: 0, splitRows: 0, newCands: 0 };
    t = addSplitTally(t, { termWaitRows: 10, splitRows: 90, newCands: 3 });
    t = addSplitTally(t, { splitRows: 5 });
    expect(splitDoneMessage(7721, t)).toBe("설명 7,721종을 분해했습니다. 용어 대기 10행 · 분해 끝 95행 · 새 용어 대상 3개");
  });
});

describe("진행 표시", () => {
  it("percent", () => {
    expect(percent(0, 0)).toBe(100);
    expect(percent(1, 3)).toBe(33);
    expect(percent(5, 4)).toBe(100);
  });

  it("LLM 작업 진행 문구(§9)", () => {
    expect(jobProgressText({ processed: 12, remaining: 88, failed: 1, model: "qwen" })).toBe("유추 중 12 / 100 (실패 1) — 모델 qwen");
    expect(jobProgressText({})).toBe("유추 중 0 / 0 (실패 0) — 모델 -");
  });
});
