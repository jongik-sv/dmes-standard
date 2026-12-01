import { describe, expect, it } from "vitest";
import { indexBench } from "./model";
import { EMPTY_DRAFT, changeKey, changeText, historyValText, overlayBench, parseChangesJson, putChange, roleGroupAddRow } from "./draft";
import {
  GROUP_DESC_CLEAR_TEXT,
  SYSADMIN_GROUP_OFF_TEXT,
  applyGroupEdit,
  changedGroupFields,
  checkGroupAdd,
  checkGroupUpd,
  groupAddRows,
  groupFormOf,
  groupUpdRow,
} from "./groupForm";
import { toDraftChange, type BenchGroupRow, type SearchBenchResult } from "./types";

const G: BenchGroupRow = { ROLE_GROUP_ID: "G_QC", ROLE_GROUP_NM: "품질팀", ROLE_GROUP_DESC: "품질 검사", USE_TP: "Y", USER_CNT: 3 };
const idx = () =>
  indexBench({ users: [], groups: [G], roles: [], userGroups: [], groupRoles: [] } as unknown as SearchBenchResult);
const names = { user: (s: string) => s, group: (s: string) => (s === "G_QC" ? "품질팀" : s), role: (s: string) => s, object: (s: string) => s };

describe("역할 그룹 추가 검사", () => {
  it("빈 ID·이름은 막고, 있는 ID 는 대소문자 무시하고 막는다", () => {
    const e = checkGroupAdd(groupFormOf(), ["G_QC"]);
    expect(e.ROLE_GROUP_ID).toBeTruthy();
    expect(e.ROLE_GROUP_NM).toBeTruthy();
    expect(checkGroupAdd({ groupId: "g_qc", groupNm: "x", groupDesc: "", useTp: "Y" }, ["G_QC"]).ROLE_GROUP_ID).toBe("이미 있는 역할 그룹 ID 입니다.");
    expect(checkGroupAdd({ groupId: "G_NEW", groupNm: "새 팀", groupDesc: "", useTp: "Y" }, ["G_QC"])).toEqual({});
  });

  it("ROLEGROUP ADD 1줄 — 설명은 값이 있을 때만", () => {
    expect(groupAddRows({ groupId: " G_NEW ", groupNm: " 새 팀 ", groupDesc: "", useTp: "Y" })).toEqual([roleGroupAddRow("G_NEW", { roleGroupNm: "새 팀" })]);
  });
});

describe("역할 그룹 편집", () => {
  it("바꾼 칸만 남긴다", () => {
    expect(changedGroupFields(groupFormOf(G), G)).toEqual({});
    expect(changedGroupFields({ ...groupFormOf(G), groupNm: "품질1팀 ", useTp: "N" }, G)).toEqual({ roleGroupNm: "품질1팀", useTp: "N" });
  });

  it("이름·설명을 비우면 막고, SYSADMIN 을 주는 그룹은 사용 안 함을 막는다", () => {
    expect(checkGroupUpd({ roleGroupNm: "" }, false).ROLE_GROUP_NM).toBeTruthy();
    expect(checkGroupUpd({ useTp: "N" }, true).USE_TP).toBe(SYSADMIN_GROUP_OFF_TEXT);
    expect(checkGroupUpd({ useTp: "N" }, false)).toEqual({});
    expect(checkGroupUpd({ roleGroupDesc: "" }, false).ROLE_GROUP_DESC).toBe(GROUP_DESC_CLEAR_TEXT);
  });

  it("UPD 줄 — 바꾼 칸만 보낸다. 바뀐 게 없으면 null", () => {
    expect(groupUpdRow("G_QC", {})).toBeNull();
    expect(groupUpdRow("G_QC", { roleGroupDesc: "", useTp: "N" })).toEqual({
      TP: "ROLEGROUP", KEY1: "G_QC", KEY2: "", OP: "UPD", BTN_PERM: null, POPUP_PERM: null, ROLE_GROUP_DESC: "", USE_TP: "N",
    });
  });

  it("있는 그룹 = UPD 줄, 서버 값으로 되돌리면 줄을 지운다", () => {
    const d1 = applyGroupEdit(EMPTY_DRAFT, G, G, { ...groupFormOf(G), groupNm: "품질1팀" });
    expect(d1.get(changeKey("ROLEGROUP", "G_QC", ""))?.OP).toBe("UPD");
    const d2 = applyGroupEdit(d1, { ...G, ROLE_GROUP_NM: "품질1팀" }, G, groupFormOf(G));
    expect(d2.size).toBe(0);
  });

  it("초안 새 그룹은 ADD 줄을 다시 쓴다(ADD+UPD 를 만들지 않는다)", () => {
    const d0 = putChange(EMPTY_DRAFT, roleGroupAddRow("G_NEW", { roleGroupNm: "새 팀" }));
    const g: BenchGroupRow = { ROLE_GROUP_ID: "G_NEW", ROLE_GROUP_NM: "새 팀", USE_TP: "Y", USER_CNT: 0, isNew: true };
    const d1 = applyGroupEdit(d0, g, undefined, { groupId: "G_NEW", groupNm: "새 팀2", groupDesc: "설명", useTp: "Y" });
    expect([...d1.values()]).toEqual([roleGroupAddRow("G_NEW", { roleGroupNm: "새 팀2", roleGroupDesc: "설명" })]);
  });

  it("초안을 얹으면 그룹 이름·설명·사용 여부가 바뀌고, 바꾼 것 글·이력 글이 나온다", () => {
    const row = groupUpdRow("G_QC", { roleGroupNm: "품질1팀", roleGroupDesc: "검사·시험", useTp: "N" })!;
    const o = overlayBench(idx(), [row]);
    expect(o.groupById.get("G_QC")).toMatchObject({ ROLE_GROUP_NM: "품질1팀", ROLE_GROUP_DESC: "검사·시험", USE_TP: "N" });
    expect(changeText(row, names)).toBe("역할 그룹 「품질팀」 정보 고침(사용 안 함)");
    expect(historyValText("ROLEGROUP", "UPD", "NM=품질1팀|DESC=검사|USE=N")).toBe("이름 품질1팀 · 설명 검사 · 사용 N");
  });

  it("저장한 초안(CHANGES_JSON)을 다시 읽어도 ROLEGROUP UPD 줄이 그대로다", () => {
    const row = groupUpdRow("G_QC", { roleGroupNm: "품질1팀", useTp: "N" })!;
    const back = parseChangesJson(JSON.stringify([toDraftChange(row)]));
    expect([...back.values()]).toEqual([row]);
  });
});
