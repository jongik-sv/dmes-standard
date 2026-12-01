import { describe, expect, it } from "vitest";
import type { DraftResult, SaveDraftRequest } from "../commPermBench/types";
import { addCleanupToDraft } from "./cleanup";

describe("겹치는 개인 소속 정리", () => {
  it("저장된 초안을 지키며 없는 줄만 USER_GRP DEL 로 담고, 새로 담을 것이 없으면 저장하지 않는다", async () => {
    let json = JSON.stringify([{ tp: "USER_GRP", key1: "u1", key2: "G1", op: "DEL", btnPerm: null, popupPerm: null, attrs: {} }]);
    const saved: SaveDraftRequest[] = [];
    const api = {
      loadDraft: async (): Promise<DraftResult> => ({ draft: [{ CHANGES_JSON: json, CHANGE_CNT: 1, U_AT: null }] }),
      saveDraft: async (req: SaveDraftRequest): Promise<DraftResult> => {
        saved.push(req);
        return { draft: [] };
      },
    };
    const list = [{ userId: "u1", groupId: "G1" }, { userId: "u2", groupId: "G1" }];
    expect(await addCleanupToDraft(api, list)).toBe(1);
    expect(saved[0].grids.changes.rows.map((r) => `${r.OP} ${r.KEY1}`)).toEqual(["DEL u1", "DEL u2"]);
    json = JSON.stringify(saved[0].grids.changes.rows.map((r) => ({ tp: r.TP, key1: r.KEY1, key2: r.KEY2, op: r.OP, btnPerm: null, popupPerm: null, attrs: {} })));
    expect(await addCleanupToDraft(api, list)).toBe(0);
    expect(saved).toHaveLength(1);
  });
});
