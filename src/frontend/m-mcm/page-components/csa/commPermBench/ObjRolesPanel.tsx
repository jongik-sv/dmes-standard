"use client";

/**
 * 역할 중복 방지 1단계 FE(F4) — 계약 docs/perm-bench/role-copy-dedup/phase1-contract.md §3 「FE」.
 *   - SimApiContext: 작업대 api 중 이 기능이 쓰는 두 함수. page.tsx 가 `<SimApiContext.Provider value={api}>` 로 건다.
 *     없거나 함수가 없으면(옛 서버·옛 fixture) 칩·목록을 그리지 않는다.
 *   - useRoleSim: searchRoleSimilar 를 api 하나당 한 번만 부른다(지연 호출 — 역할 칸이 처음 그려질 때).
 *   - roleSimChips: 역할 칸 칩(동일 역할 / 유사 n% / 폴더 N곳). 시안 mock.html renderRoles.
 *   - ObjRolesPanel: 「이 화면을 가진 역할」(D13, item 7). 누를 때 searchObjRoles 로 읽는다. SYSADMIN 은 맨 위 따로.
 */
import { createContext, memo, useContext, useEffect, useState } from "react";
import { Button } from "@dk-oasis/shared/form";
import { RoleChip } from "./parts";
import { PERM_SYSADMIN_ROLE_ID, type ObjRoleRow, type RoleSimilarResult, type RoleSimRow } from "./types";

export type { ObjRoleRow, RoleSimRow } from "./types";
/** 칩은 roles 만 본다(PermBenchApi 는 그대로 넘길 수 있음). */
export type RoleSimilarLite = Pick<RoleSimilarResult, "roles">;
/** PermBenchApi 중 이 기능이 쓰는 두 함수(옛 서버·옛 fixture 면 없음). */
export interface SimApi {
  searchRoleSimilar?: () => Promise<RoleSimilarLite>;
  searchObjRoles?: (p: { objectId: string }) => Promise<{ roles: ObjRoleRow[] }>;
}

export const SimApiContext = createContext<SimApi | null>(null);

/** 칩 기준값(계약 §3 판정과 같은 가정값). 폴더 = 시안 renderRoles(최하위 폴더 2곳 이상). */
export const SIM_WARN_PCT = 90;
export const FOLDER_WARN_CNT = 2;

export interface SimChip {
  key: "same" | "near" | "folder";
  kind: "del" | "block";
  text: string;
  title: string;
}

const pctText = (n: number) => `${Math.round(n * 10) / 10}%`;

/** 역할 하나의 칩. SYSADMIN 은 비교 대상이 아니므로 없음. */
export function roleSimChips(row: RoleSimRow | undefined, simName?: (roleId: string) => string): SimChip[] {
  if (!row || row.ROLE_ID === PERM_SYSADMIN_ROLE_ID) return [];
  const out: SimChip[] = [];
  const sim = row.SIM_ROLE_ID ? (simName?.(row.SIM_ROLE_ID) ?? row.SIM_ROLE_ID) : "";
  if (row.SAME_YN === "Y" || (row.SAME_PCT != null && row.SAME_PCT >= 100)) {
    out.push({ key: "same", kind: "del", text: "동일 역할 있음", title: `권한이 동일한 역할이 이미 있습니다${sim ? `: ${sim}` : ""}` });
  } else if (row.SAME_PCT != null && row.SAME_PCT >= SIM_WARN_PCT) {
    out.push({ key: "near", kind: "block", text: `유사 ${pctText(row.SAME_PCT)}`, title: `권한이 ${pctText(row.SAME_PCT)} 일치하는 역할이 있습니다${sim ? `: ${sim}` : ""}` });
  }
  if (row.FOLDER_CNT >= FOLDER_WARN_CNT) {
    out.push({ key: "folder", kind: "block", text: `폴더 ${row.FOLDER_CNT}곳`, title: `메뉴 폴더 ${row.FOLDER_CNT}곳의 메뉴를 포함합니다 — 폴더별로 나누거나 사유를 적습니다` });
  }
  return out;
}

const simCache = new WeakMap<object, { key: unknown; p: Promise<Map<string, RoleSimRow>> }>();

/**
 * api 하나당 한 번 읽어 ROLE_ID → 칩 자료. 실패하면 빈 Map(칩 없음) 뒤 다음에 다시 시도.
 * key 가 바뀌면(서버 현재 값을 다시 읽음 = 적용 뒤) 새로 읽는다.
 */
export function loadRoleSim(api: SimApi, key?: unknown): Promise<Map<string, RoleSimRow>> {
  const hit = simCache.get(api);
  if (hit && hit.key === key) return hit.p;
  const p = (api.searchRoleSimilar ? api.searchRoleSimilar() : Promise.resolve({ roles: [] }))
    .then((r) => new Map((r?.roles ?? []).map((x) => [x.ROLE_ID, x] as const)))
    .catch(() => {
      if (simCache.get(api)?.p === p) simCache.delete(api);
      return new Map<string, RoleSimRow>();
    });
  simCache.set(api, { key, p });
  return p;
}

/** key = 서버 현재 값 색인(useBench().base). 바뀌면 칩을 다시 읽는다. */
export function useRoleSim(key?: unknown): ReadonlyMap<string, RoleSimRow> | null {
  const api = useContext(SimApiContext);
  const [map, setMap] = useState<ReadonlyMap<string, RoleSimRow> | null>(null);
  useEffect(() => {
    if (!api?.searchRoleSimilar) return;
    let live = true;
    void loadRoleSim(api, key).then((m) => live && setMap(m));
    return () => {
      live = false;
    };
  }, [api, key]);
  return map;
}

/** SYSADMIN 을 맨 위 따로, 나머지는 받은 순서 그대로. */
export function splitObjRoles(rows: readonly ObjRoleRow[]): { admins: ObjRoleRow[]; rest: ObjRoleRow[] } {
  const isAdmin = (r: ObjRoleRow) => r.SYSADMIN_YN === "Y" || r.ROLE_ID === PERM_SYSADMIN_ROLE_ID;
  return { admins: rows.filter(isAdmin), rest: rows.filter((r) => !isAdmin(r)) };
}

type Load = { state: "idle" } | { state: "loading" } | { state: "done"; rows: ObjRoleRow[] } | { state: "error" };
/** 어느 api·화면의 결과인가 — 지금 것과 다르면 idle 로 본다(늦게 온 옛 응답·옛 화면 줄을 그리지 않음). */
type Slot = { api: SimApi | null; objectId: string; load: Load };
const IDLE: Load = { state: "idle" };

/** 「이 화면을 가진 역할」 — 받지 않은 역할까지 모든 역할 중 이 화면 퍼미션 줄이 있는 역할. */
export const ObjRolesPanel = memo(function ObjRolesPanel({ objectId, objectName }: { objectId: string; objectName: string }) {
  const api = useContext(SimApiContext);
  const [slot, setSlot] = useState<Slot>({ api, objectId, load: IDLE });
  if (!api?.searchObjRoles) return null;
  const search = api.searchObjRoles;
  const load = slot.api === api && slot.objectId === objectId ? slot.load : IDLE;

  const run = () => {
    const put = (l: Load) => setSlot((cur) => (cur.api === api && cur.objectId === objectId ? { ...cur, load: l } : cur));
    setSlot({ api, objectId, load: { state: "loading" } });
    search({ objectId })
      .then((r) => put({ state: "done", rows: r?.roles ?? [] }))
      .catch(() => put({ state: "error" }));
  };

  const { admins, rest } = load.state === "done" ? splitObjRoles(load.rows) : { admins: [], rest: [] };
  return (
    <div className="pb-openroles" data-testid="pb-obj-roles">
      <h4 className="pb-sub">
        이 화면을 가진 역할{" "}
        <span className="pb-small pb-muted">{load.state === "done" ? `모든 역할 중 ${rest.length}개` : "받지 않은 역할까지 모든 역할"}</span>
      </h4>
      {load.state !== "done" ? (
        <div>
          <Button size="mini" disabled={load.state === "loading"} onClick={run} title={`「${objectName}」 퍼미션 줄이 있는 역할을 모두 찾습니다`}>
            {load.state === "loading" ? "찾는 중…" : "역할 찾기"}
          </Button>
          {load.state === "error" && <span className="pb-small pb-bad"> 읽지 못했습니다. 다시 누릅니다.</span>}
        </div>
      ) : (
        <ul>
          {admins.map((admin) => (
            <li key={admin.ROLE_ID}>
              <RoleChip roleId={admin.ROLE_ID} />
              <span className="pb-btnlist">모든 버튼</span>
              <small>시스템 관리자 — 퍼미션 행 없이 모든 화면을 엶</small>
            </li>
          ))}
          {rest.map((r) => (
            <li key={r.ROLE_ID}>
              <RoleChip roleId={r.ROLE_ID} off={r.ROLE_USE_TP === "N"} />
              <span className="pb-btnlist">{r.BTN_PERM || "(버튼 없음)"}</span>
              {r.ROLE_USE_TP === "N" && <span className="pb-st block">사용 안 함</span>}
              <small>
                {r.ROLE_NM ?? r.ROLE_ID} · <span className="pb-mono">{r.ROLE_ID}</span>
                {r.POPUP_PERM ? ` · 팝업 ${r.POPUP_PERM}` : ""}
              </small>
            </li>
          ))}
          {!rest.length && <li className="is-none">이 화면 퍼미션 줄이 있는 역할이 없습니다.</li>}
        </ul>
      )}
    </div>
  );
});
