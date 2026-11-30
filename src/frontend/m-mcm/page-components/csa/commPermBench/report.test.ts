import { describe, expect, it } from "vitest";
import { buildCompareLines, buildCompareView, buildReport, pctText, roleLabel, splitCsv } from "./report";
import { createMockPermBenchApi, MOCK_ROLE_SIMILAR } from "./bench.fixture";
import type { CompareLineRow, CompareRolesResult, RoleSimilarResult } from "./types";

/** 정렬·상태 판정용 손으로 만든 자료(bench.fixture 는 값이 바뀔 수 있어 고정 값은 여기서). */
const SIM: RoleSimilarResult = {
  roles: [],
  pairs: [
    { ROLE_A: "A", ROLE_B: "B", SAME_PCT: 92.3, SCREEN_PCT: 95, USER_CNT_A: 1, USER_CNT_B: 2, GROUP_CNT_A: 1, GROUP_CNT_B: 1 },
    { ROLE_A: "C", ROLE_B: "D", SAME_PCT: 100, SCREEN_PCT: 100, USER_CNT_A: 1, USER_CNT_B: 2, GROUP_CNT_A: 1, GROUP_CNT_B: 1 },
  ],
  contains: [
    { SMALL_ROLE_ID: "ITEM_VIEW", BIG_ROLE_ID: "ITEM_EDIT", CONTAIN_PCT: 91, SAME_PCT: 60, OUTSIDE_CNT: 4, SMALL_USER_CNT: 7, BOTH_USER_CNT: 2 },
    { SMALL_ROLE_ID: "BOM_VIEW", BIG_ROLE_ID: "BOM_EDIT", CONTAIN_PCT: 99, SAME_PCT: 70, OUTSIDE_CNT: 6, SMALL_USER_CNT: 4, BOTH_USER_CNT: 1 },
  ],
  plus: [],
  noUser: [],
  multiFolder: [],
  groupPlus: [],
};

const LINES: CompareLineRow[] = [
  { OBJECT_ID: "ITEM", OBJECT_NM: "품목", KIND: "B", VALUE: "search", SIDE: "BOTH" },
  { OBJECT_ID: "ITEM", OBJECT_NM: "품목", KIND: "-", VALUE: null, SIDE: "BOTH" },
  { OBJECT_ID: "ITEM", OBJECT_NM: "품목", KIND: "B", VALUE: "save", SIDE: "A" },
  { OBJECT_ID: "CUST", OBJECT_NM: "거래처", KIND: "-", VALUE: null, SIDE: "BOTH" },
  { OBJECT_ID: "QCX", OBJECT_NM: null, KIND: "-", VALUE: null, SIDE: "B" },
];

describe("buildReport", () => {
  it("절 6개를 정해진 순서로 만들고 건수를 센다", () => {
    const s = buildReport(SIM);
    expect(s.map((x) => x.key)).toEqual(["pairs", "contains", "plus", "noUser", "multiFolder", "groupPlus"]);
    expect(s.map((x) => x.count)).toEqual([2, 2, 0, 0, 0, 0]);
  });
  it("bench.fixture 자료는 종류마다 한 줄 이상 나온다", () => {
    expect(buildReport(MOCK_ROLE_SIMILAR).every((x) => x.count > 0)).toBe(true);
  });
  it("유사 쌍은 일치율 높은 순, 포함은 포함률 높은 순으로 정렬하고 원본은 건드리지 않는다", () => {
    const s = buildReport(SIM);
    expect(s[0].rows.map((r) => r.SAME_PCT)).toEqual([100, 92.3]);
    expect(s[1].rows.map((r) => r.SMALL_ROLE_ID)).toEqual(["BOM_VIEW", "ITEM_VIEW"]);
    expect(SIM.pairs[0].SAME_PCT).toBe(92.3);
  });
  it("빈 절·옛 서버의 빠진 배열도 빈 절로 남긴다", () => {
    const s = buildReport({ ...SIM, pairs: [], contains: [] });
    expect(s.every((x) => x.count === 0 && x.empty.length > 0)).toBe(true);
    expect(buildReport({ roles: [] } as never)[0].count).toBe(0);
  });
});

describe("표시 도우미", () => {
  it("pctText·splitCsv", () => {
    expect(pctText(92.34)).toBe("92.3%");
    expect(pctText(null)).toBe("-");
    expect(splitCsv(" A, ,B ")).toEqual(["A", "B"]);
    expect(splitCsv(null)).toEqual([]);
  });
});

describe("역할 비교", () => {
  it("화면별로 묶고 상태를 가른다(화면 사용 줄이 맨 앞)", () => {
    const l = buildCompareLines(LINES, false);
    expect(l.map((x) => [x.objectId, x.status])).toEqual([["ITEM", "DIFF"], ["CUST", "SAME"], ["QCX", "ONLY_B"]]);
    expect(l[0].items[0].kind).toBe("-");
    expect(l[2].objectName).toBe("QCX");
  });
  it("다른 것만 = 같음 화면을 뺀다", () => {
    expect(buildCompareLines(LINES, true).map((x) => x.objectId)).toEqual(["ITEM", "QCX"]);
    expect(buildCompareLines(undefined, true)).toEqual([]);
  });
  it("bench.fixture compareRoles 결과로 타일 4개와 줄이 나온다", async () => {
    const r = await createMockPermBenchApi().compareRoles({ roleA: "ROLE_CR_OPERATOR", roleB: "ROLE_GL_OPERATOR" });
    const v = buildCompareView(r)!;
    expect(v.tiles).toHaveLength(4);
    expect(v.counts.A + v.counts.B + v.counts.both).toBe(r.rows.length);
    expect(buildCompareLines(r.rows, true).every((x) => x.status !== "SAME")).toBe(true);
  });
  it("읽는 법: 같음·거의 같음·없음", () => {
    const sum = { ROLE_A: "A", ROLE_B: "B", SAME_PCT: 100, SCREEN_PCT: 100, A_IN_B_PCT: 100, B_IN_A_PCT: 100, USER_CNT_A: 0, USER_CNT_B: 0, GROUP_CNT_A: 0, GROUP_CNT_B: 0, BOTH_USER_CNT: 0 };
    const mk = (o: Partial<typeof sum>): CompareRolesResult => ({ summary: [{ ...sum, ...o }], rows: [] });
    expect(buildCompareView(mk({}))!.read).toContain("같습니다");
    expect(buildCompareView(mk({ SAME_PCT: 92 }))!.read).toContain("거의 같은");
    expect(buildCompareView({ summary: [], rows: [] })).toBeNull();
  });
});

describe("roleLabel", () => {
  it("이름이 있으면 「이름 (ID)」, 없거나 ID 와 같으면 ID 만", () => {
    const names: Record<string, string> = { R1: "생산 조회", R2: "R2" };
    const f = (id: string) => names[id];
    expect(roleLabel("R1", f)).toBe("생산 조회 (R1)");
    expect(roleLabel("R2", f)).toBe("R2");
    expect(roleLabel("R9", f)).toBe("R9");
    expect(roleLabel("R9")).toBe("R9");
  });
});
