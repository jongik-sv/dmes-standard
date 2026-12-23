/**
 * lgcColMng 사람 맵핑 순수 도우미 — 제안 값 채우기, 대상 고르기(체크한 행·컬럼명 전체), 요청 값, 바뀌는 맵핑(옛 → 새),
 * 지금 맵핑 묶음, 알림 글, 강제 맵핑 오류 판정.
 */
import { describe, expect, it } from "vitest";

import { LgcCallError, toPickRow } from "../../../pages/dma/lgcColMng/api";
import {
  draftFromSuggest,
  groupMaps,
  hasPlaceholder,
  isMapLocked,
  isMappable,
  isPhysConflict,
  mapCancelMessage,
  mapGroupText,
  mapNameText,
  mapSaveMessage,
  mapSaveParams,
  mapScopeParams,
  mapStatBadge,
  mapTargetInfo,
  mapTargetOf,
  mapTargetRows,
  objJosa,
  remapLines,
  suggestedColId,
  unmappedCount,
} from "../../../pages/dma/lgcColMng/helpers";
import type { MapEntry, MapSuggest } from "../../../pages/dma/lgcColMng/types";

const SUGGEST: MapSuggest = { logical: "코일 ID", phys: "COIL_ID", dictColId: 7, placeholder: false };
const NEW_SUGGEST: MapSuggest = { logical: "코일 약품", phys: "COIL_***", dictColId: null, placeholder: true };

const entry = (lgcColId: number, colId: number, colName: string, colPhys: string, mapStat: MapEntry["mapStat"] = "DRAFT"): MapEntry => ({
  lgcColId,
  owner: "MESAPUSER",
  tableName: `TB_${lgcColId}`,
  colId,
  colName,
  colPhys,
  mapStat,
});

describe("제안 값·대상", () => {
  it("view.suggest 로 입력 칸을 채운다. 없으면 빈 값", () => {
    expect(draftFromSuggest(SUGGEST)).toEqual({ logical: "코일 ID", phys: "COIL_ID" });
    expect(draftFromSuggest(null)).toEqual({ logical: "", phys: "" });
  });

  it("제안 그대로면 사전 컬럼 ID 로 보내고, 고치면 새 이름으로 보낸다", () => {
    const draft = draftFromSuggest(SUGGEST);
    expect(suggestedColId(draft, SUGGEST)).toBe(7);
    expect(mapTargetOf(null, draft, SUGGEST)).toEqual({ colId: 7 });
    const edited = { ...draft, logical: "모코일 ID", phys: "MO_COIL_ID" };
    expect(suggestedColId(edited, SUGGEST)).toBeNull();
    expect(mapTargetOf(null, edited, SUGGEST)).toEqual({ logical: "모코일 ID", phys: "MO_COIL_ID" });
  });

  it("고른 사전 컬럼이 직접 입력을 이긴다. 직접 입력이 비면 대상 없음", () => {
    const picked = { colId: 42, columnName: "모코일 ID", physName: "MO_COIL_ID" };
    expect(mapTargetOf(picked, { logical: "", phys: "" }, NEW_SUGGEST)).toEqual({ colId: 42 });
    expect(mapTargetInfo(picked, { logical: "", phys: "" }, NEW_SUGGEST)).toEqual({ colId: 42, name: "모코일 ID", phys: "MO_COIL_ID" });
    expect(mapTargetOf(null, { logical: " ", phys: "COIL_ID" }, null)).toBeNull();
    expect(mapTargetOf(null, { logical: "코일 ID", phys: "" }, null)).toBeNull();
  });

  it("*** 가 든 이름은 막지 않고 표시만 한다(대상은 그대로 만든다)", () => {
    const draft = draftFromSuggest(NEW_SUGGEST);
    expect(hasPlaceholder(draft.logical, draft.phys)).toBe(true);
    expect(hasPlaceholder("코일 ID", "COIL_ID")).toBe(false);
    expect(mapTargetOf(null, draft, NEW_SUGGEST)).toEqual({ logical: "코일 약품", phys: "COIL_***" });
  });
});

describe("요청 값", () => {
  it("체크한 행은 lgcColIds, 컬럼명 전체는 columnName", () => {
    expect(mapScopeParams("checked", [11, 12], "COIL_ID")).toEqual({ lgcColIds: [11, 12] });
    expect(mapScopeParams("column", [11], "COIL_ID")).toEqual({ columnName: "COIL_ID" });
  });

  it("mapSave — force 는 true 일 때만 싣는다", () => {
    expect(mapSaveParams("checked", [11], "COIL_ID", { colId: 7 })).toEqual({ lgcColIds: [11], target: { colId: 7 } });
    expect(mapSaveParams("column", [], "COIL_ID", { logical: "코일 ID", phys: "COIL_ID" }, true)).toEqual({
      columnName: "COIL_ID",
      target: { logical: "코일 ID", phys: "COIL_ID" },
      force: true,
    });
  });

  it("컬럼명 전체 대상은 제외·보류 행을 뺀다", () => {
    expect([{ procStat: "NEW" }, { procStat: "HOLD" }, { procStat: "EXCLUDED" }, { procStat: "SPLIT" }].filter(isMappable)).toHaveLength(2);
  });
});

describe("다시 맵핑 — 바뀌는 맵핑", () => {
  const tables = [
    { lgcColId: 11, colId: 7, colName: "코일 ID", colPhys: "COIL_ID" },
    { lgcColId: 12, colId: 7, colName: "코일 ID", colPhys: "COIL_ID" },
    { lgcColId: 13, colId: null },
    { lgcColId: 14, colId: 9, colName: "모코일 ID", colPhys: "MO_COIL_ID" },
  ];

  it("체크한 행은 관련 테이블 행, 컬럼명 전체는 view.maps", () => {
    expect(mapTargetRows("checked", [11, 13], tables, []).map((r) => r.lgcColId)).toEqual([11, 13]);
    const maps = [entry(11, 7, "코일 ID", "COIL_ID")];
    expect(mapTargetRows("column", [11, 13], tables, maps)).toEqual(maps);
    // 컬럼명 전체는 제외·보류 행을 뺀다(서버와 같다).
    const withExcl = [...maps, { ...entry(12, 7, "코일 ID", "COIL_ID"), procStat: "HOLD" as const }];
    expect(mapTargetRows("column", [], tables, withExcl)).toEqual(maps);
  });

  it("다른 사전 컬럼에 이어진 행만 옛 컬럼별로 묶는다", () => {
    expect(remapLines(tables, { colId: 9, name: "모코일 ID", phys: "MO_COIL_ID" })).toEqual(["코일 ID (COIL_ID) 2행 → 모코일 ID (MO_COIL_ID)"]);
    expect(remapLines(tables, { colId: 7, name: "코일 ID", phys: "COIL_ID" })).toEqual(["모코일 ID (MO_COIL_ID) 1행 → 코일 ID (COIL_ID)"]);
  });

  it("새로 만들 이름(colId 없음)은 물리명으로 견준다", () => {
    expect(remapLines(tables, { colId: null, name: "코일 ID", phys: "COIL_ID" })).toEqual(["모코일 ID (MO_COIL_ID) 1행 → 코일 ID (COIL_ID)"]);
    expect(remapLines([{ lgcColId: 13, colId: null }], { colId: null, name: "x", phys: "X" })).toEqual([]);
  });
});

describe("지금 맵핑 묶음", () => {
  it("사전 컬럼별로 묶어 행 많은 순, 상태가 섞이면 MIXED", () => {
    const groups = groupMaps([
      entry(1, 9, "모코일 ID", "MO_COIL_ID"),
      entry(2, 7, "코일 ID", "COIL_ID", "DRAFT"),
      entry(3, 7, "코일 ID", "COIL_ID", "CONFIRMED"),
    ]);
    expect(groups.map((g) => [g.colId, g.rowCnt, g.stat])).toEqual([
      [7, 2, "MIXED"],
      [9, 1, "DRAFT"],
    ]);
    expect(mapGroupText("COIL_ID", { colName: "코일 ID", colPhys: "COIL_ID", rowCnt: 12 })).toBe("COIL_ID → 코일 ID (COIL_ID) · 12행");
    expect(groupMaps(undefined)).toEqual([]);
  });

  it("맵핑 없는 행(colId null)은 묶음에서 빼고 따로 센다. 제외·보류 행은 세지 않는다", () => {
    const maps = [
      entry(1, 7, "코일 ID", "COIL_ID"),
      { ...entry(2, 7, "코일 ID", "COIL_ID"), colId: null, colName: null, colPhys: null, mapStat: null },
      { ...entry(3, 7, "코일 ID", "COIL_ID"), colId: null, colName: null, colPhys: null, mapStat: null, procStat: "EXCLUDED" as const },
    ];
    expect(groupMaps(maps).map((g) => g.colId)).toEqual([7]);
    expect(unmappedCount(maps)).toBe(1);
  });

  it("대상 행이 모두 확정 맵핑이면 잠근다", () => {
    expect(isMapLocked([{ lgcColId: 1, colId: 7, mapStat: "CONFIRMED" }])).toBe(true);
    expect(isMapLocked([{ lgcColId: 1, colId: 7, mapStat: "CONFIRMED" }, { lgcColId: 2, colId: null, mapStat: null }])).toBe(false);
    expect(isMapLocked([{ lgcColId: 1, colId: 7, mapStat: "DRAFT" }])).toBe(false);
    expect(isMapLocked([])).toBe(false);
  });

  it("맵핑 상태 배지 — 가안·확정·섞임", () => {
    expect(mapStatBadge("DRAFT")).toEqual({ label: "가안", tone: "warning" });
    expect(mapStatBadge("CONFIRMED")).toEqual({ label: "확정", tone: "success" });
    expect(mapStatBadge("MIXED")?.label).toBe("가안·확정");
    expect(mapStatBadge(null)).toBeNull();
  });

  it("이름 한 줄", () => {
    expect(mapNameText("코일 ID", "COIL_ID")).toBe("코일 ID (COIL_ID)");
    expect(mapNameText(null, "COIL_ID")).toBe("COIL_ID");
  });
});

describe("알림·오류", () => {
  it("맵핑 등록 알림 — 있는 컬럼에 / 새로 만들고", () => {
    expect(mapSaveMessage({ created: false, mapped: 3 }, "코일 ID")).toBe("사전 컬럼 「코일 ID」에 3행을 맵핑했습니다");
    expect(mapSaveMessage({ created: true, mapped: 1 }, "코일 약품")).toBe("사전 컬럼 「코일 약품」을 새로 만들고 1행을 맵핑했습니다");
    expect(mapCancelMessage({ canceled: 2 })).toBe("2행의 맵핑을 해제했습니다");
  });

  it("목적격 조사 — 받침·한글 아님", () => {
    expect(objJosa("코일 약품")).toBe("을");
    expect(objJosa("두께")).toBe("를");
    expect(objJosa("코일 ID")).toBe("을(를)");
  });

  it("강제 맵핑 판정 — 오류 코드 MDM019, 코드가 없을 때만 메시지 글자", () => {
    expect(isPhysConflict(new LgcCallError("거부", "MDM019"))).toBe(true);
    expect(isPhysConflict(new LgcCallError("같은 물리명 컬럼 COIL_ID 이(가) 다른 논리명으로 있습니다.", null))).toBe(true);
    expect(isPhysConflict(new LgcCallError("물리명 COIL_ID 은(는) 사전에 「코일 아이디」로 있습니다.", null))).toBe(true);
    expect(isPhysConflict(new LgcCallError("같은 물리명 컬럼이 있습니다.", "MDM001"))).toBe(false);
    expect(isPhysConflict(new LgcCallError("확정된 맵핑은 바꿀 수 없습니다.", "MAP_CONFIRMED"))).toBe(false);
    expect(isPhysConflict(null)).toBe(false);
  });

  it("사전 검색 행 → 검색 팝업 행(colId 덧붙임)", () => {
    expect(
      toPickRow({ colId: 7, columnName: "코일 ID", physName: "COIL_ID", domainId: 3, domainName: "ID", dataType: "VARCHAR2", length: 20, scale: null }),
    ).toEqual({
      colId: 7,
      PHYS_NAME: "COIL_ID",
      COLUMN_NAME: "코일 ID",
      DISPLAY_NAME: "코일 ID",
      DOMAIN_ID: 3,
      DOMAIN_NAME: "ID",
      DATA_TYPE: "VARCHAR2",
      LENGTH: 20,
      SCALE: null,
    });
  });
});
