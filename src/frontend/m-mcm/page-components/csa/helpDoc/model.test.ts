import { describe, expect, it, vi } from "vitest";
import type { HelpDocument, HelpFindItem, HelpIndexItem } from "@/lib/help/help-doc";
import type { PortalShellMenuItem } from "@dk-oasis/shared/portal-shell-core";

import {
  ALL_GROUP,
  baseOf,
  docRefOf,
  filterByGroup,
  findRows,
  groupNames,
  indexRows,
  isRowSelected,
  menuNamesOf,
  rowSections,
  sectionTarget,
  slugOf,
  startLoad,
  subjectsOf,
  viewText,
} from "./model";

const item = (ref: string, name: string, group: string, pageId: string | null = null): HelpIndexItem => ({
  ref,
  objectId: pageId ? ref.split("/")[0] : null,
  pageId,
  name,
  desc: `${name} 설명`,
  group,
  type: pageId ? "screen" : ref.startsWith("widget:") ? "widget" : "flow",
  keywords: ["말"],
});
const menu = (over: Partial<PortalShellMenuItem>): PortalShellMenuItem => ({
  id: "x", name: "", displayText: "", type: "dir", items: [], parentId: null, expended: null, path: "", moduleId: null, pageName: null, componentPath: null, ...over,
});

const USER = [
  item("flow:rule", "룰 만들기", "업무 흐름"),
  item("widget:calc", "계산기", "위젯"),
  item("ruleEdit", "룰 화면", "마루 MDM", "mdm:dme/ruleEdit"),
  item("jobSchedMng", "예약 작업", "공통관리", "mcm:csa/jobSchedMng"),
  item("xx", "품질 화면", "mqc", "mqc:a/xx"),
];
const IT = [
  item("ruleEdit/it.gen", "구조", "마루 MDM", "mdm:dme/ruleEdit"),
  item("jobSchedMng/it", "처리기 만들기", "공통관리", "mcm:csa/jobSchedMng"),
  item("jobSchedMng/it.gen", "구조", "공통관리", "mcm:csa/jobSchedMng"),
];
const NAMES = menuNamesOf([
  menu({ displayText: "시스템", items: [menu({ type: "page", moduleId: "mcm", pageName: "jobSchedMng", componentPath: "csa/jobSchedMng", displayText: "예약 작업 관리" })] }),
]);

describe("helpDoc 주소", () => {
  it("문서·절·화면을 나눈다", () => {
    expect(docRefOf("ruleEdit/user-op#절~2")).toBe("ruleEdit/user-op");
    expect(slugOf("ruleEdit#절~2")).toBe("절");
    expect(slugOf("ruleEdit")).toBeNull();
    expect(baseOf("widget:calc/user-x#a")).toBe("widget:calc");
  });
});

describe("helpDoc 목록", () => {
  it("메뉴 이름이 문서 이름보다 먼저다", () => {
    const rows = indexRows(USER, "user", subjectsOf(USER, [], NAMES));
    expect(rows.find((r) => r.base === "jobSchedMng")?.name).toBe("예약 작업 관리");
    expect(rows.find((r) => r.base === "ruleEdit")?.name).toBe("룰 화면");
  });

  it("IT 목록은 화면마다 한 줄이고 사람이 쓴 문서를 연다", () => {
    const subjects = subjectsOf(USER, IT, NAMES);
    const sections = rowSections(indexRows(IT, "it", subjects), "it", subjects);
    expect(sections.map((s) => [s.title, s.rows.map((r) => [r.name, r.openRef, r.desc])])).toEqual([
      ["공통관리", [["예약 작업 관리", "jobSchedMng/it", "처리기 만들기 설명"]]],
      ["마루 MDM", [["룰 화면", "ruleEdit/it.gen", "구조 설명"]]],
    ]);
  });

  it("IT 대표 문서는 생성 문서가 먼저 와도 사람이 쓴 문서다", () => {
    const items = [item("a/it.gen", "구조", "공통관리", "mcm:x/a"), item("a/it", "흐름", "공통관리", "mcm:x/a")];
    const [row] = indexRows(items, "it", subjectsOf([], items, NAMES));
    expect([row.openRef, row.desc]).toEqual(["a/it", "흐름 설명"]);
  });

  it("read 가 없으면 IT 묶음 이름은 메뉴 이름, 없으면 OBJECT_ID 다", () => {
    const subjects = subjectsOf([], IT, NAMES);
    expect(subjects.get("jobSchedMng")?.name).toBe("예약 작업 관리");
    expect(subjects.get("ruleEdit")?.name).toBe("ruleEdit");
  });

  it("묶음은 정한 순서로, 위젯·업무 흐름이 끝이다", () => {
    expect(groupNames(USER)).toEqual([ALL_GROUP, "공통관리", "마루 MDM", "mqc", "위젯", "업무 흐름"]);
    const subjects = subjectsOf(USER, [], NAMES);
    const rows = indexRows(USER, "user", subjects);
    expect(rowSections(rows, "user", subjects).map((s) => s.title)).toEqual(["공통관리", "마루 MDM", "mqc", "위젯", "업무 흐름"]);
    expect(filterByGroup(rows, "위젯").map((r) => r.base)).toEqual(["widget:calc"]);
  });

  it("담당자 목록은 묶음 폴더보다 위에 제목 없이 고정한다", () => {
    const items = [...USER, item("flow:contacts", "담당자 목록", "업무 흐름")];
    const subjects = subjectsOf(items, [], NAMES);
    const sections = rowSections(indexRows(items, "user", subjects), "user", subjects);
    expect(sections[0]).toMatchObject({ key: "pinned", title: "" });
    expect(sections[0].rows.map((r) => r.base)).toEqual(["flow:contacts"]);
    const flow = sections.find((s) => s.title === "업무 흐름");
    expect(flow?.rows.some((r) => r.base === "flow:contacts")).toBe(false);
  });

  it("찾은 줄은 서버 순서를 지키고 절과 묶음을 붙인다", () => {
    const found: HelpFindItem[] = [
      { ref: "ruleEdit", pageId: "mdm:dme/ruleEdit", name: "룰 화면", desc: "d", hit: { ref: "ruleEdit#저장", title: "저장" } },
      { ref: "jobSchedMng", pageId: "mcm:csa/jobSchedMng", name: "예약 작업", desc: "d", hit: null },
    ];
    const rows = findRows(found, "user", subjectsOf(USER, [], NAMES));
    expect(rows.map((r) => [r.name, r.openRef, r.hitTitle, r.group])).toEqual([
      ["룰 화면", "ruleEdit#저장", "저장", "마루 MDM"],
      ["예약 작업 관리", "jobSchedMng", null, "공통관리"],
    ]);
    const it1 = findRows([{ ref: "jobSchedMng/it", pageId: null, name: "처리기 만들기", desc: "", hit: null }], "it", subjectsOf(USER, IT, NAMES));
    expect(it1[0].name).toBe("예약 작업 관리 · 처리기 만들기");
  });

  it("선택 표시 — 목록 줄은 화면, IT 찾은 줄은 문서로 맞춘다", () => {
    const subjects = subjectsOf(USER, IT, NAMES);
    const user = indexRows(USER, "user", subjects).find((r) => r.base === "ruleEdit")!;
    expect(isRowSelected(user, "user", "ruleEdit/user-op")).toBe(true);
    const job = indexRows(IT, "it", subjects).find((r) => r.base === "jobSchedMng")!;
    expect(isRowSelected(job, "it", "jobSchedMng/it.gen")).toBe(true);
    expect(isRowSelected(job, "it", null)).toBe(false);
    const [hit] = findRows([{ ref: "jobSchedMng/it", pageId: null, name: "처리기 만들기", desc: "", hit: null }], "it", subjects);
    expect(isRowSelected(hit, "it", "jobSchedMng/it")).toBe(true);
    expect(isRowSelected(hit, "it", "jobSchedMng/it.gen")).toBe(false);
  });
});

describe("helpDoc 문서", () => {
  it("첫 주석과 문서 제목 줄만 빼고 머리글은 남긴다", () => {
    expect(viewText("<!-- AUTO-GENERATED x -->\n# 가\n\n머리글\n<!-- 남김 -->\n## 나")).toBe("\n머리글\n<!-- 남김 -->\n## 나");
    expect(viewText("머리글\n# 남김")).toBe("머리글\n# 남김");
    expect(viewText("## 가")).toBe("## 가");
  });

  it("절은 같은 제목 가운데 뒤에서 몇 번째인지로 찾는다", () => {
    const sections: HelpDocument["sections"] = [
      { ref: "a#개요", title: "개요", level: 2 },
      { ref: "a#개요-2", title: "개요", level: 2 },
      { ref: "a#저장", title: "**저장**", level: 2 },
      { ref: "a#저장-2", title: "저장", level: 3 },
    ];
    expect(sectionTarget(sections, "개요")).toEqual({ key: "개요", level: 2, fromEnd: 1 });
    expect(sectionTarget(sections, "개요-2")).toEqual({ key: "개요", level: 2, fromEnd: 0 });
    expect(sectionTarget(sections, "저장")).toEqual({ key: "저장", level: 2, fromEnd: 0 });
    expect(sectionTarget(sections, "없음")).toBeNull();
    expect(sectionTarget(sections, null)).toBeNull();
  });
});

describe("startLoad", () => {
  it("그만둔 뒤 온 응답과 실패를 버린다", async () => {
    const done = vi.fn();
    const fail = vi.fn();
    let signal: AbortSignal | undefined;
    let answer: (v: string) => void = () => {};
    const stop = startLoad((s) => ((signal = s), new Promise<string>((r) => (answer = r))), done, fail);
    stop();
    answer("늦음");
    await Promise.resolve();
    const stop2 = startLoad(() => Promise.reject(new Error("중단")), done, fail);
    stop2();
    await new Promise((r) => setTimeout(r));
    expect(signal?.aborted).toBe(true);
    expect(done).not.toHaveBeenCalled();
    expect(fail).not.toHaveBeenCalled();
  });

  it("받은 값과 실패 문구를 넘긴다", async () => {
    const done = vi.fn();
    const fail = vi.fn();
    startLoad(async () => 1, done, fail);
    startLoad(() => Promise.reject(new Error("서버 문구")), done, fail);
    await new Promise((r) => setTimeout(r));
    expect(done).toHaveBeenCalledWith(1);
    expect(fail).toHaveBeenCalledWith("서버 문구");
  });
});
