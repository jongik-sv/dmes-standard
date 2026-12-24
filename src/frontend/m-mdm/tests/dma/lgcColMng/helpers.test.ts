/**
 * lgcColMng 순수 도우미 — 묶음 나누기, 올리기 머리 검사(XV-001)·결과 글(XV-002·003 은 서버 누계), 조회조건 → params, 상태 배지, 반복 호출.
 * 기능설계서 docs/mdm/screens/lgcColMng/lgcColMng_기능설계서.md §3·§6·§8·§9.
 */
import { describe, expect, it, vi } from "vitest";

import {
  BATCH_SIZE,
  PAGE_SIZE,
  UPLOAD_CHUNK,
  EMPTY_TALLY,
  addSplitTally,
  badgeColors,
  checkLegacyHeader,
  checkTypeHeader,
  chunkRows,
  cleanDoneMessage,
  countBySrcSys,
  dictStatBadge,
  firstCandWord,
  isNamedOrLater,
  loadHeadText,
  loadLine,
  percent,
  pkText,
  procStatBadge,
  registerGate,
  propPhysText,
  resultCountText,
  filledConditions,
  runUntilDone,
  sendInChunks,
  skippedNotes,
  splitDoneMessage,
  checkedSplitMessage,
  splitAllConfirmText,
  splitButtonLabel,
  checkSrcSysName,
  srcSysBreakdownText,
  srcSysOptions,
  tableChecks,
  tableCntText,
  tableFilterOptions,
  toSearchParams,
  tokenChip,
  typeCellText,
  typeDoneMessage,
  unregisteredCount,
  uploadDoneMessage,
} from "../../../pages/dma/lgcColMng/helpers";
import { EMPTY_FILTER, TABLE_FILTERS } from "../../../pages/dma/lgcColMng/types";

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

describe("올리기 결과 글 — 서버 회차 누계", () => {
  it("§9 올리기 끝 문구", () => {
    expect(uploadDoneMessage({ rowCnt: 19214, newCnt: 19000, chgCnt: 14, delCnt: 0 })).toBe(
      "19,214행을 읽었습니다. 새로 19,000 · 바뀜 14 · 원본에 없음 0",
    );
    expect(uploadDoneMessage({})).toBe("0행을 읽었습니다. 새로 0 · 바뀜 0 · 원본에 없음 0");
  });

  it("건너뛴 행 알림(XV-002·003)", () => {
    expect(skippedNotes({ skipCnt: 0, dupCnt: 0 })).toEqual([]);
    expect(skippedNotes({ skipCnt: 3, dupCnt: 1200 })).toEqual([
      "빈 값이 있는 행 3개는 건너뛰었습니다.",
      "같은 키 행 1,200개는 뒤 행을 썼습니다.",
    ]);
  });

  it("타입 파일 끝 문구 — 직접 입력이라 그대로 둔 행은 있을 때만", () => {
    expect(typeDoneMessage({ rowCnt: 3, chgCnt: 2, missCnt: 1 }, 0)).toBe("3행을 읽었습니다. 타입 채움 2 · 기존 컬럼에 없음 1");
    expect(typeDoneMessage({ rowCnt: 3, chgCnt: 1, missCnt: 1 }, 1)).toBe(
      "3행을 읽었습니다. 타입 채움 1 · 기존 컬럼에 없음 1 · 직접 입력이라 그대로 둠 1",
    );
  });

  it("머리 회차 한 줄", () => {
    expect(loadLine("컬럼 목록", null)).toBeNull();
    expect(loadLine("컬럼 목록", { loadId: 3, fileName: "cols.xlsx", rowCnt: 19214, loadedAt: "2026-12-21T15:02:11" })).toBe(
      "컬럼 목록 회차 3 · cols.xlsx · 19,214행 · 2026-12-21 15:02",
    );
  });

  it("머리 적재 줄 — 「최근 적재」 로 시작해 전체 행 수로 읽히지 않는다", () => {
    expect(loadHeadText([null, null])).toBe("적재 회차 없음");
    expect(loadHeadText(["컬럼 목록 회차 2 · dmes.csv · 1,740행", null])).toBe("최근 적재: 컬럼 목록 회차 2 · dmes.csv · 1,740행");
    expect(loadHeadText(["컬럼 목록 회차 2 · a.csv · 1행", "타입 회차 3 · t.csv · 5행"])).toBe(
      "최근 적재: 컬럼 목록 회차 2 · a.csv · 1행  /  타입 회차 3 · t.csv · 5행",
    );
  });

  it("머리 조회 결과 — 행 수(rowStateCounts.ALL)·컬럼명 수(stateCounts.ALL)", () => {
    expect(resultCountText(undefined, 7)).toBeNull();
    expect(resultCountText(20954, 6842)).toBe("조회 결과 20,954행 · 컬럼명 6,842종");
    expect(resultCountText(0, undefined)).toBe("조회 결과 0행");
  });
});

describe("filledConditions — 접힌 조회조건 요약", () => {
  it("값이 있는 칸만 칸 순서대로, 고르기 칸은 화면 글로. 상태는 상태 탭에 보이므로 뺀다", () => {
    expect(filledConditions(EMPTY_FILTER)).toEqual([]);
    expect(filledConditions({ ...EMPTY_FILTER, tableName: "  ", status: "HOLD" })).toEqual([]);
    expect(filledConditions({ ...EMPTY_FILTER, srcSys: "MES", keyword: " 탈지 ", splitFilter: "UNKNOWN", regTarget: "N", mapStat: "DRAFT" })).toEqual([
      { label: "원천 시스템", value: "MES" },
      { label: "컬럼명·설명", value: "탈지" },
      { label: "분해 결과", value: "모르는 낱말 남음" },
      { label: "등록 대상", value: "대상 아님" },
      { label: "맵핑", value: "가안" },
    ]);
  });
});

describe("toSearchParams — 조회조건 → params", () => {
  it("빈 조건은 빼고, 화면 쪽(0부터)을 서버 쪽(1부터)으로", () => {
    expect(toSearchParams(EMPTY_FILTER, 0)).toEqual({ page: 1, pageSize: 200 });
  });

  it("모든 조건을 싣고 글은 앞뒤 공백을 뺀다", () => {
    expect(
      toSearchParams(
        { srcSys: "MES", tblGrp: " M47 ", tableName: " tb_coil ", keyword: " 코일 ", splitFilter: "WITH_CAND", status: "TERM_WAIT" },
        3,
      ),
    ).toEqual({ srcSys: "MES", tblGrp: "M47", tableName: "tb_coil", keyword: "코일", splitFilter: "WITH_CAND", procStat: "TERM_WAIT", page: 4, pageSize: 200 });
  });

  it("공백뿐인 글은 뺀다, 상태 섞임은 MIXED", () => {
    expect(toSearchParams({ ...EMPTY_FILTER, keyword: "   ", status: "MIXED" }, 0, 50)).toEqual({ procStat: "MIXED", page: 1, pageSize: 50 });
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

  it("분해 칩 — 등록 용어 파랑, 용어 대상 주황, 모르는 낱말 회색 ***, 숫자는 글자만", () => {
    const t = (status: string, abbr: string | null, numeric = false) => ({ surface: "말", status: status as never, abbr, numeric });
    expect(tokenChip(t("MATCHED", "COIL"))).toEqual({ label: "말", tone: "primary", abbr: "COIL", toCand: false });
    expect(tokenChip(t("SYNONYM", "COIL")).tone).toBe("primary");
    expect(tokenChip(t("CANDIDATE", "CHM"))).toEqual({ label: "말", tone: "warning", abbr: "CHM", toCand: true });
    expect(tokenChip(t("CANDIDATE", null)).abbr).toBe("***");
    expect(tokenChip(t("UNKNOWN", null))).toEqual({ label: "말", tone: "neutral", abbr: "***", toCand: true });
    expect(tokenChip(t("NO_ABBR", null))).toEqual({ label: "말", tone: "neutral", abbr: "***", toCand: false });
    expect(tokenChip(t("UNKNOWN", null, true))).toEqual({ label: "말", tone: "neutral", abbr: "", toCand: false });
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

  it("타입 — 갈리면 「여러 개」", () => {
    expect(typeCellText("VARCHAR2(20)", 1)).toBe("VARCHAR2(20)");
    expect(typeCellText("VARCHAR2(20)", 2)).toBe("VARCHAR2(20)");
  });

  it("새 물리명 — 갈리면 「여러 개(n)」", () => {
    expect(propPhysText("COIL_ID", 1)).toBe("COIL_ID");
    expect(propPhysText("COIL_ID", 3)).toBe("여러 개(3)");
    expect(propPhysText(null, null)).toBe("");
  });

  it("관련 테이블 확인 표시·필터 단추 건수", () => {
    expect(tableChecks({ descDiff: true, exclCand: true })).toBe("설명 다름 · 제외 후보");
    expect(tableChecks({})).toBe("");
    expect(tableFilterOptions(TABLE_FILTERS, { ALL: 3, DESC_DIFF: 1 }).map((o) => o.label)).toEqual(["전체 3", "설명 다름 1", "타입 다름", "제외 후보"]);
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
    let t = EMPTY_TALLY;
    t = addSplitTally(t, { termWaitRows: 10, splitRows: 90, newCands: 0, notCleaned: 4 });
    t = addSplitTally(t, { splitRows: 5, notCleaned: 0 });
    expect(splitDoneMessage(7721, t)).toBe("설명 7,721종을 분해했습니다. 용어 대기 10행 · 분해 끝 95행 · 새 용어 대상 0개");
    expect(splitDoneMessage(1, { ...t, notCleaned: 2 })).toContain("다듬기 전 설명 2개는 건너뛰었습니다.");
    // 체크 실행(2026-12-22) — 건너뛴 행은 상태 이름으로, 다듬기 전 행은 따로
    expect(
      checkedSplitMessage(2, { checkedRows: 5, processed: 2, termWaitRows: 1, splitRows: 1, newCands: 0, skipped: { HOLD: 1, NAMED: 1 }, notCleaned: 1 }),
    ).toBe(
      "체크한 컬럼 2개(5행) 중 2행을 다시 분해했습니다. 용어 대기 1행 · 분해 끝 1행 · 새 용어 대상 0개\n건너뛴 행: 보류 1 · 이름 확정 1(미처리·용어 대기·분해 끝 행만 다시 분해합니다)\n다듬기 전 1행은 건너뛰었습니다. 먼저 [설명 다듬기]를 실행하세요.",
    );
    expect(checkedSplitMessage(1, { checkedRows: 2, processed: 2, termWaitRows: 0, splitRows: 2, newCands: 0, skipped: {} })).not.toContain("건너뛴");
    expect(splitAllConfirmText(19214)).toBe("체크한 행이 없습니다. 전체 19,214행을 다시 분해할까요?");
    expect(splitButtonLabel(0)).toBe("용어 대조 실행");
    expect(splitButtonLabel(3)).toBe("용어 대조 실행 3");
    expect(cleanDoneMessage(500, 1200)).toBe("설명 500종(1,200행)을 다듬었습니다.");
  });
});

describe("진행 표시", () => {
  it("percent", () => {
    expect(percent(0, 0)).toBe(100);
    expect(percent(1, 3)).toBe(33);
    expect(percent(5, 4)).toBe(100);
  });
});

describe("관련 테이블 머리·상세 도우미(시안 1)", () => {
  it("PK 순서", () => {
    expect(pkText(3)).toBe("PK3");
    expect(pkText(null)).toBe("");
    expect(pkText(0)).toBe("");
  });

  it("원천 시스템별 수 — MES·APS 는 늘, DMES·기타는 있을 때만", () => {
    expect(countBySrcSys([{ srcSys: "MES" }, { srcSys: "MES" }, { srcSys: "APS" }, { srcSys: null }])).toEqual({ MES: 2, APS: 1, 기타: 1 });
    expect(srcSysBreakdownText({ MES: 158, APS: 57 })).toBe("(MES 158 · APS 57)");
    expect(srcSysBreakdownText({ MES: 2 })).toBe("(MES 2 · APS 0)");
    expect(srcSysBreakdownText({ DMES: 1, 기타: 2 })).toBe("(MES 0 · APS 0 · DMES 1 · 기타 2)");
    expect(srcSysBreakdownText(null)).toBe("");
  });

  const tok = (status: string, numeric = false, surface = "x") => ({ surface, status, abbr: null, numeric }) as never;

  it("미등록 낱말 수·등록 가능 여부", () => {
    const tokens = [tok("MATCHED"), tok("SYNONYM"), tok("CANDIDATE"), tok("UNKNOWN"), tok("UNKNOWN", true)];
    expect(unregisteredCount(tokens)).toBe(2);
    expect(registerGate(tokens, "BLOCKED")).toEqual({ label: "컬럼 등록 불가 — 미등록 용어 2개", tone: "warning" });
    expect(registerGate([tok("MATCHED")], "EXISTS")).toEqual({ label: "컬럼 등록 가능", tone: "success" });
    expect(registerGate([tok("MATCHED")], "BLOCKED")?.tone).toBe("warning");
    expect(registerGate([], null)).toBeNull();
    expect(registerGate(undefined, null)).toBeNull();
  });

  it("용어 대상 탭이 열 첫 낱말", () => {
    expect(firstCandWord([tok("MATCHED", false, "코일"), tok("UNKNOWN", false, "약품")])).toBe("약품");
    expect(firstCandWord([tok("MATCHED", false, "코일")])).toBe("");
    expect(firstCandWord(null)).toBe("");
  });
});

describe("원천 시스템", () => {
  it("콤보는 올라온 시스템으로 채우고, 고른 값이 목록에 없어도 남긴다", () => {
    expect(srcSysOptions(["MES", "ERP"]).map((o) => o.value)).toEqual(["", "MES", "ERP"]);
    expect(srcSysOptions(["MES"], "QMS").map((o) => o.value)).toEqual(["", "MES", "QMS"]);
  });
  it("이름은 비우거나 한글·영문·숫자·_·- 10자까지", () => {
    for (const ok of ["", " erp ", "구매", "QMS_2"]) expect(checkSrcSysName(ok)).toBeNull();
    for (const bad of ["ERP 1", "ABCDEFGHIJK", "A.B"]) expect(checkSrcSysName(bad)).not.toBeNull();
  });
});
