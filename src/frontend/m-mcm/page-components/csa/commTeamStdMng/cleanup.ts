/**
 * 「겹치는 개인 소속 정리」 — 바로 지우지 않고 작업대 초안에 `USER_GRP DEL` 로 담는다(B-009).
 * saveDraft 는 목록 전체를 바꾸므로 먼저 loadDraft 로 읽어 합쳐 보낸다(Q-015).
 */
import { draftRows, keyOf, parseChangesJson, putChange, type DraftMap } from "../commPermBench/draft";
import type { PermBenchApi, PermChangeRow } from "../commPermBench/types";
import type { Overlap } from "./model";

const delRow = (o: Overlap): PermChangeRow => ({ TP: "USER_GRP", KEY1: o.userId, KEY2: o.groupId, OP: "DEL", BTN_PERM: null, POPUP_PERM: null });

/** 초안에 같은 대상의 줄이 이미 있으면 건드리지 않는다. */
export function mergeCleanup(draft: DraftMap, list: readonly Overlap[]): { draft: DraftMap; added: number } {
  let next = draft;
  let added = 0;
  for (const o of list) {
    const row = delRow(o);
    if (next.has(keyOf(row))) continue;
    next = putChange(next, row);
    added += 1;
  }
  return { draft: next, added };
}

/** 담은 줄 수를 돌려준다(0 = 이미 모두 담겨 있어 저장하지 않음). */
export async function addCleanupToDraft(api: Pick<PermBenchApi, "loadDraft" | "saveDraft">, list: readonly Overlap[]): Promise<number> {
  const cur = parseChangesJson((await api.loadDraft()).draft[0]?.CHANGES_JSON);
  const { draft, added } = mergeCleanup(cur, list);
  if (added) await api.saveDraft({ grids: { changes: { rows: draftRows(draft) } } });
  return added;
}
