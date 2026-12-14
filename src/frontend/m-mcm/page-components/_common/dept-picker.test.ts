import { describe, expect, it } from "vitest";

import { filterDepts, pageDeptRows, toDeptOptions } from "./dept-picker";

const depts = [
  { deptCd: "DEPT_001", deptNm: "경영지원본부" },
  { deptCd: "DEPT_002", deptNm: "정보기술팀" },
  { deptCd: "X01", deptNm: "QA Lab" },
];

describe("pageDeptRows — 부서 팝업 한 페이지", () => {
  it("페이지 크기만큼 {code, name} 으로 자르고 전체 건수를 준다", () => {
    expect(pageDeptRows(depts, 0, 2)).toEqual({
      rows: [
        { code: "DEPT_001", name: "경영지원본부" },
        { code: "DEPT_002", name: "정보기술팀" },
      ],
      totalElements: 3,
    });
    expect(pageDeptRows(depts, 1, 2).rows).toEqual([{ code: "X01", name: "QA Lab" }]);
    expect(pageDeptRows(depts, 5, 2)).toEqual({ rows: [], totalElements: 3 });
    expect(pageDeptRows([], 0, 10)).toEqual({ rows: [], totalElements: 0 });
  });
});

describe("filterDepts — 코드 앞부분·이름 포함(대소문자 무시)", () => {
  it("빈 검색어는 전체", () => {
    expect(filterDepts(depts, "  ")).toHaveLength(3);
  });
  it("코드 앞부분과 이름 포함으로 거른다", () => {
    expect(filterDepts(depts, "dept_00").map((d) => d.deptCd)).toEqual(["DEPT_001", "DEPT_002"]);
    expect(filterDepts(depts, "기술").map((d) => d.deptCd)).toEqual(["DEPT_002"]);
    expect(filterDepts(depts, "qa l").map((d) => d.deptCd)).toEqual(["X01"]);
    expect(filterDepts(depts, "002")).toEqual([]); // 코드는 앞부분만
  });
});

describe("toDeptOptions — 마스터코드 콤보 응답", () => {
  it("{ data: [{ value, displayValue }] } 를 부서 목록으로, 코드가 빈 줄은 뺀다", () => {
    expect(
      toDeptOptions({
        data: [
          { value: "DEPT_001", displayValue: "경영지원본부" },
          { value: "", displayValue: "빈칸" },
          { value: "DEPT_009", displayValue: null },
        ],
      })
    ).toEqual([
      { deptCd: "DEPT_001", deptNm: "경영지원본부" },
      { deptCd: "DEPT_009", deptNm: "" },
    ]);
    expect(toDeptOptions(null)).toEqual([]);
    expect(toDeptOptions({ data: null })).toEqual([]);
  });
});
