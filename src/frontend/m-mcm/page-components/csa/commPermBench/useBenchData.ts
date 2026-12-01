"use client";

/**
 * commPermBench 자료 캐시 — 작업대 API 응답을 키별로 한 번만 받아 둔다.
 *
 * - bench: searchBench 한 번(사람·그룹·역할·연결). 서버 현재 값만 있다(초안 소속은 화면이 draft.ts overlayBench 로 얹는다)
 * - menuTrees: searchMenuTree. 키 `r:<ROLE_ID>#<셋>`(역할 기준·메뉴 칸) · `u:<USER_ID>#<셋>`(사람 기준 미리보기).
 *   셋 = WEB · MOBIL · ALL(m23 D5) — 서버가 그 셋으로 거른 트리를 셋마다 따로 둔다(ALL 은 menuTp 빈 값)
 * - rolePerms: searchRolePerm(역할 하나의 퍼미션 줄 전부). 보는 사람이 받은 역할·고른 역할·초안에 든 역할만 읽는다
 *   menuFolderId 없이 부르면 서버는 퍼미션 있는 줄만 준다(bench-be #13). 퍼미션 없는 화면을 고르면 그 폴더로 한 번 더 불러
 *   (ensureFolderPerms, z2 F5) 오브젝트 허용 값이 든 빈 줄을 얹는다 — 역할 줄 전부에 없는 줄만 채운다.
 * - explains: explain. 키 `<USER_ID>|<OBJECT_ID>`
 *
 * 캐시는 source(현재 CUR / 저장한 초안 DRAFT)마다 따로 둔다. 읽기 함수는 source 를 인자로 받는다(기본 CUR).
 * 칸·칩·역할 기준 미리보기는 CUR + 화면 초안을 쓰고, 사람 기준 미리보기의 「초안」 보기만 서버 DRAFT 를 읽는다.
 * 초안을 저장할 때마다 invalidateDraft 가 DRAFT 세대를 올린다 — 앞 DRAFT 자료는 새 응답이 올 때까지 그대로 보이고
 * (깜빡이지 않는다), 앞 세대의 늦은 응답은 버린다. CUR 읽기는 건드리지 않는다.
 * 다시 읽기(reload)는 세대 번호를 올려 앞 세대의 늦은 응답을 버리고, epoch 를 올려 지금 보는 것의 자료를 다시 요청하게 한다.
 * 읽기에 실패한 키는 failed 에 남아 화면이 「읽지 못했습니다 · 다시 읽기」를 보인다(retry).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { withNewRoleSource } from "./api";
import { buildMenuTree, indexBench, toRolePermMap, type BenchIndex, type MenuTree, type RolePermMap } from "./model";
import type { ExplainResult, MenuSetChoice, PermBenchApi, PermSource, RolePermRow } from "./types";

export type BenchKind = "t" | "p" | "e";

export interface BenchData {
  bench: BenchIndex | null;
  /** 처음 읽기·다시 읽기 중. */
  benchLoading: boolean;
  /** 알려 줄 오류 글: 작업대 읽기 실패 또는 읽지 못한 키 하나의 글. 없으면 null. */
  error: string | null;
  /** 현재 값(CUR). */
  menuTrees: ReadonlyMap<string, MenuTree>;
  rolePerms: ReadonlyMap<string, RolePermMap>;
  explains: ReadonlyMap<string, ExplainResult>;
  /** 저장한 초안(DRAFT) — 미리보기 「초안」 보기용. */
  draftTrees: ReadonlyMap<string, MenuTree>;
  draftExplains: ReadonlyMap<string, ExplainResult>;
  /** 다시 읽기 횟수. 읽기 효과가 deps 에 두어, 다시 읽은 뒤 지금 보는 것의 자료를 다시 요청한다. */
  epoch: number;
  /** 다시 읽기: 캐시를 모두 비우고 작업대부터 새로 읽는다. */
  reload: () => void;
  /** 읽지 못한 키만 다시 요청한다(캐시는 두고). */
  retry: () => void;
  /** 초안을 저장·버림·적용한 뒤: DRAFT 자료를 낡은 것으로 표시하고 다시 요청하게 한다. */
  invalidateDraft: () => void;
  /** 이 키(종류 + 키)의 읽기가 실패했는가. kind: t = 메뉴 트리 · p = 역할 퍼미션 · e = explain. */
  hasFailed: (kind: BenchKind, key: string, source?: PermSource) => boolean;
  /** fresh = 초안에만 있는 새 역할(주면 그 역할의 조회만 source=DRAFT 로 보낸다 — 렌더 값을 호출 때 넘긴다). */
  ensureMenuTree: (key: string, source?: PermSource, fresh?: FreshRoles) => void;
  ensureRolePerms: (roleIds: readonly string[], source?: PermSource, fresh?: FreshRoles) => void;
  /** 역할 하나 × 메뉴 폴더 하나의 퍼미션 줄(퍼미션 없는 오브젝트 줄 포함, CUR). 역할 줄 전부에 없는 줄만 rolePerms 에 얹는다. */
  ensureFolderPerms: (roleId: string, menuFolderId: string, fresh?: FreshRoles) => void;
  /**
   * 폴더 여럿의 퍼미션 줄을 바로 읽어 얹고 읽은 줄(OBJECT_ID → 줄)을 돌려준다 — 접힌 폴더 체크(한꺼번에 등록) 전에 쓴다(z2 F5).
   * 하나라도 실패하면 "failed", 그사이 다시 읽기를 하면 "stale"(자료를 새로 읽으므로 알리지 않는다).
   */
  fetchFolderPerms: (roleId: string, menuFolderIds: readonly string[], fresh?: FreshRoles) => Promise<ReadonlyMap<string, RolePermRow> | "failed" | "stale">;
  /** 다 읽은 폴더 키(folderPermKey, CUR). */
  folderDone: ReadonlySet<string>;
  ensureExplain: (userId: string, objectId: string, source?: PermSource, spec?: string) => void;
}

/**
 * 사람 기준 미리보기 눈 아이콘의 키 꼬리 — 끈 것 `!g=G1,G2;r=R1`, 켠 것이 있으면 `;ag=G3;ar=R7` 를 붙인다(정렬).
 * 모두 비면 "" 라 키가 예전과 같다. 꼬리가 있으면 트리·explain 을 따로 읽는다(서버가 계산에만 얹는다, 초안·DB 는 그대로).
 * - 끈 그룹·역할(groups·roles) = 사용 안 함으로 계산. 켠 그룹·역할(onGroups·onRoles) = 그 사람이 받았다고 보고 계산.
 */
export interface OffSet {
  groups: ReadonlySet<string>;
  roles: ReadonlySet<string>;
  onGroups?: ReadonlySet<string>;
  onRoles?: ReadonlySet<string>;
}
const sortedOf = (s?: ReadonlySet<string>): string => (s ? [...s].sort().join(",") : "");
export const offSpec = (off?: OffSet): string => {
  if (!off) return "";
  const g = sortedOf(off.groups);
  const r = sortedOf(off.roles);
  const ag = sortedOf(off.onGroups);
  const ar = sortedOf(off.onRoles);
  if (!g && !r && !ag && !ar) return "";
  return `!g=${g};r=${r}${ag || ar ? `;ag=${ag};ar=${ar}` : ""}`;
};
export interface SimParams {
  offGroupIds?: string;
  offRoleIds?: string;
  onGroupIds?: string;
  onRoleIds?: string;
}
const SPEC_PARAM: Record<string, keyof SimParams> = { g: "offGroupIds", r: "offRoleIds", ag: "onGroupIds", ar: "onRoleIds" };
/** 키 꼬리 → 서버 인자. 꼬리가 없으면 빈 객체. */
export function offParams(spec: string): SimParams {
  if (!spec.startsWith("!")) return {};
  const out: SimParams = {};
  for (const part of spec.slice(1).split(";")) {
    const at = part.indexOf("=");
    const name = SPEC_PARAM[part.slice(0, at)];
    const v = part.slice(at + 1);
    if (at > 0 && name && v) out[name] = v;
  }
  return out;
}
/** 키에서 꼬리(`!…`)를 뗀다. */
const splitSpec = (key: string, from: number): [string, string] => {
  const at = key.indexOf("!", from);
  return at < 0 ? [key, ""] : [key.slice(0, at), key.slice(at)];
};

export const explainKey = (userId: string, objectId: string, spec = ""): string => `${userId}|${objectId}${spec}`;
/** explain 키 → OBJECT_ID(꼬리 없이). */
export const explainObjectOf = (key: string): string => splitSpec(key.slice(key.indexOf("|") + 1), 0)[0];
/** 메뉴 트리 키. 셋은 꼭 준다(m23 D5 — 셋마다 다른 트리다). 사람 트리는 끈 그룹·역할 꼬리(offSpec)를 붙일 수 있다. */
export const roleTreeKey = (roleId: string, set: MenuSetChoice): string => `r:${roleId}#${set}`;
export const userTreeKey = (userId: string, set: MenuSetChoice, spec = ""): string => `u:${userId}#${set}${spec}`;

const MENU_SETS: readonly MenuSetChoice[] = ["WEB", "MOBIL", "ALL"];

/** 메뉴 트리 키 → 종류(r·u)·ID·셋. ID 에 #이 들어가도 되게 마지막 # 로 가른다. 모양이 틀리면 null. */
export function parseTreeKey(key: string): { kind: "r" | "u"; id: string; set: MenuSetChoice; spec: string } | null {
  const kind = key.slice(0, 1);
  const at = key.lastIndexOf("#");
  if ((kind !== "r" && kind !== "u") || key.slice(1, 2) !== ":" || at < 2) return null;
  const [setPart, spec] = splitSpec(key, at + 1);
  const set = setPart.slice(at + 1) as MenuSetChoice;
  const id = key.slice(2, at);
  return id && MENU_SETS.includes(set) ? { kind, id, set, spec } : null;
}
export const folderPermKey = (roleId: string, menuFolderId: string): string => `${roleId}@${menuFolderId}`;

/**
 * 역할 줄 전부(perms)에 폴더로 읽은 줄(folder)을 얹는다. 역할 줄 전부가 아직 없는 역할은 얹지 않는다(읽는 중으로 둔다).
 * 역할 줄 전부에 이미 있는 줄은 그대로(퍼미션 줄의 정본). 바뀐 게 없으면 같은 객체.
 */
export function withFolderRows(perms: ReadonlyMap<string, RolePermMap>, folder: ReadonlyMap<string, RolePermMap>): ReadonlyMap<string, RolePermMap> {
  if (!folder.size) return perms;
  let out: Map<string, RolePermMap> | null = null;
  for (const [rid, extra] of folder) {
    const base = perms.get(rid);
    if (!base) continue;
    const missing = [...extra.values()].filter((r) => !base.has(r.OBJECT_ID));
    if (!missing.length) continue;
    const m = new Map(base);
    for (const r of missing) m.set(r.OBJECT_ID, r);
    out ??= new Map(perms);
    out.set(rid, m);
  }
  return out ?? perms;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : "조회하지 못했습니다.");

function setIn<V>(prev: ReadonlyMap<string, V>, key: string, value: V): Map<string, V> {
  const next = new Map(prev);
  next.set(key, value);
  return next;
}

/** source 한 쪽의 캐시 묶음. */
interface Bundle {
  trees: ReadonlyMap<string, MenuTree>;
  perms: ReadonlyMap<string, RolePermMap>;
  /** 폴더로 읽은 줄(역할 → 오브젝트 → 줄). 여러 폴더를 읽으면 합친다. */
  folderPerms: ReadonlyMap<string, RolePermMap>;
  /** 다 읽은 폴더 키(folderPermKey). */
  folderDone: ReadonlySet<string>;
  explains: ReadonlyMap<string, ExplainResult>;
}
const EMPTY: Bundle = { trees: new Map(), perms: new Map(), folderPerms: new Map(), folderDone: new Set(), explains: new Map() };
type Caches = Partial<Record<PermSource, Bundle>>;

/** 읽는 중·실패 키. DRAFT 는 세대 번호를 붙여, 초안을 저장하면 같은 키를 다시 읽는다. */
const pendingKey = (source: PermSource, draftGen: number, kind: BenchKind, key: string) =>
  `${source === "DRAFT" ? `DRAFT#${draftGen}` : "CUR"}:${kind}:${key}`;

/** 초안에만 있는 새 역할(ROLE ADD) 판정 + 「남은 저장 끝내기」. 조회를 보내는 쪽(useBenchState)이 렌더 값으로 만들어 조회 함수에 넘긴다 — 효과 순서에 기대지 않는다. */
export interface FreshRoles {
  has: (roleId: string) => boolean;
  flush: () => Promise<unknown>;
}

export function useBenchData(api: PermBenchApi): BenchData {
  const [bench, setBench] = useState<BenchIndex | null>(null);
  const [benchLoading, setBenchLoading] = useState(true);
  const [benchError, setBenchError] = useState<string | null>(null);
  const [caches, setCaches] = useState<Caches>({});
  const [failed, setFailed] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [epoch, setEpoch] = useState(0);
  const [draftGen, setDraftGen] = useState(0);
  const gen = useRef(0);
  const draftGenRef = useRef(0);
  const pending = useRef(new Set<string>());

  /** 새 역할이 든 조회만 source=DRAFT 로 바꿔 보낸다(fresh 가 없으면 그대로). */
  const apiFor = useCallback((fresh?: FreshRoles): PermBenchApi => (fresh ? withNewRoleSource(api, fresh.has, fresh.flush) : api), [api]);

  /** searchBench 를 부른다. 응답 때만 상태를 바꾼다(효과 안에서 바로 setState 하지 않는다). */
  const fetchBench = useCallback(
    (g: number) => {
      api.searchBench({}).then(
        (res) => {
          if (g !== gen.current) return;
          setBench(indexBench(res));
          setBenchLoading(false);
        },
        (e: unknown) => {
          if (g !== gen.current) return;
          setBenchError(errText(e));
          setBenchLoading(false);
        },
      );
    },
    [api],
  );

  useEffect(() => {
    gen.current += 1;
    pending.current = new Set();
    fetchBench(gen.current);
  }, [fetchBench]);

  /** 다시 읽기(단추·원래 프로그램에서 돌아옴·적용 뒤). 캐시를 모두 비우고, epoch 를 올려 지금 보는 것의 자료를 다시 요청하게 한다. */
  const load = useCallback(() => {
    gen.current += 1;
    pending.current = new Set();
    setBenchLoading(true);
    setBenchError(null);
    setCaches({});
    setFailed(new Map());
    setEpoch((e) => e + 1);
    fetchBench(gen.current);
  }, [fetchBench]);

  /** 읽지 못한 키를 다시 요청한다. 읽기 효과가 epoch 로 다시 돌고, 이미 받은·읽는 중인 키는 건너뛴다. */
  const retry = useCallback(() => {
    setFailed((p) => (p.size ? new Map() : p));
    setEpoch((e) => e + 1);
  }, []);

  const invalidateDraft = useCallback(() => {
    draftGenRef.current += 1;
    for (const k of [...pending.current]) if (k.startsWith("DRAFT")) pending.current.delete(k);
    setDraftGen(draftGenRef.current);
    setFailed((p) => {
      if (![...p.keys()].some((k) => k.startsWith("DRAFT"))) return p;
      return new Map([...p].filter(([k]) => !k.startsWith("DRAFT")));
    });
    setEpoch((e) => e + 1);
  }, []);

  /** 캐시 한 칸을 채운다(그 source 묶음만 바꾼다). */
  const put = useCallback(<V,>(src: PermSource, field: keyof Bundle, key: string, value: V) => {
    setCaches((prev) => {
      const b = prev[src] ?? EMPTY;
      return { ...prev, [src]: { ...b, [field]: setIn(b[field] as ReadonlyMap<string, V>, key, value) } };
    });
  }, []);

  /** 키 하나를 한 번만 읽는다. 실패하면 키를 풀고 failed 에 남긴다(다시 읽기·다시 고르면 다시 읽는다). */
  const once = useCallback(<T,>(src: PermSource, kind: BenchKind, key: string, run: () => Promise<T>, done: (v: T) => void) => {
    const dg = draftGenRef.current;
    const pk = pendingKey(src, dg, kind, key);
    if (pending.current.has(pk)) return;
    pending.current.add(pk);
    const g = gen.current;
    const stale = () => g !== gen.current || (src === "DRAFT" && dg !== draftGenRef.current);
    run().then(
      (v) => {
        if (stale()) return;
        done(v);
        setFailed((p) => {
          if (!p.has(pk)) return p;
          const n = new Map(p);
          n.delete(pk);
          return n;
        });
      },
      (e: unknown) => {
        if (stale()) return;
        pending.current.delete(pk);
        setFailed((p) => setIn(p, pk, errText(e)));
      },
    );
  }, []);

  const ensureMenuTree = useCallback(
    (key: string, source: PermSource = "CUR", fresh?: FreshRoles) => {
      const k = parseTreeKey(key);
      if (!k) return;
      // ALL = 모든 셋(서버에는 빈 menuTp)
      const menuTp = k.set === "ALL" ? "" : k.set;
      once(source, "t", key, () => apiFor(fresh).searchMenuTree(k.kind === "u" ? { userId: k.id, source, menuTp, ...offParams(k.spec) } : { roleId: k.id, source, menuTp }), (res) =>
        put(source, "trees", key, buildMenuTree(res.menus)),
      );
    },
    [apiFor, once, put],
  );

  /**
   * 역할 여러 개의 퍼미션 줄 전부(m25 F1). 아직 없고 읽는 중도 아닌 역할만 모아 searchRolePerms 한 번으로 읽고,
   * 줄을 ROLE_ID 로 나눠 역할마다 캐시에 한꺼번에 넣는다. 줄이 없는 역할도 빈 맵을 넣는다(다시 요청하지 않게).
   * 실패하면 모은 역할 키를 모두 풀고 역할마다 failed 에 남긴다(hasFailed("p", roleId) 는 역할 하나 기준 그대로).
   */
  const ensureRolePerms = useCallback(
    (roleIds: readonly string[], source: PermSource = "CUR", fresh?: FreshRoles) => {
      const dg = draftGenRef.current;
      const want = [...new Set(roleIds)].filter((id) => id && !pending.current.has(pendingKey(source, dg, "p", id)));
      if (!want.length) return;
      const keys = want.map((id) => pendingKey(source, dg, "p", id));
      for (const k of keys) pending.current.add(k);
      const g = gen.current;
      const stale = () => g !== gen.current || (source === "DRAFT" && dg !== draftGenRef.current);
      apiFor(fresh).searchRolePerms({ roleIds: want, source }).then(
        (res) => {
          if (stale()) return;
          const byRole = new Map<string, RolePermRow[]>();
          for (const r of res.perms) {
            const list = byRole.get(r.ROLE_ID);
            if (list) list.push(r);
            else byRole.set(r.ROLE_ID, [r]);
          }
          setCaches((prev) => {
            const b = prev[source] ?? EMPTY;
            const perms = new Map(b.perms);
            for (const id of want) perms.set(id, toRolePermMap(byRole.get(id) ?? []));
            return { ...prev, [source]: { ...b, perms } };
          });
          setFailed((p) => {
            if (!keys.some((k) => p.has(k))) return p;
            const n = new Map(p);
            for (const k of keys) n.delete(k);
            return n;
          });
        },
        (e: unknown) => {
          if (stale()) return;
          const msg = errText(e);
          for (const k of keys) pending.current.delete(k);
          setFailed((p) => {
            const n = new Map(p);
            for (const k of keys) n.set(k, msg);
            return n;
          });
        },
      );
    },
    [apiFor],
  );

  /** 폴더로 읽은 줄을 역할의 folderPerms 에 합치고 그 폴더들을 다 읽음으로 둔다(CUR). */
  const putFolderRows = useCallback((roleId: string, folderIds: readonly string[], rows: Iterable<RolePermRow>) => {
    setCaches((prev) => {
      const b = prev.CUR ?? EMPTY;
      const next = new Map(b.folderPerms.get(roleId) ?? []);
      for (const r of rows) next.set(r.OBJECT_ID, r);
      const done = new Set(b.folderDone);
      for (const f of folderIds) done.add(folderPermKey(roleId, f));
      return { ...prev, CUR: { ...b, folderPerms: setIn(b.folderPerms, roleId, next), folderDone: done } };
    });
  }, []);

  const ensureFolderPerms = useCallback(
    (roleId: string, menuFolderId: string, fresh?: FreshRoles) => {
      if (!roleId || !menuFolderId) return;
      once("CUR", "p", folderPermKey(roleId, menuFolderId), () => apiFor(fresh).searchRolePerm({ roleId, menuFolderId, source: "CUR" }), (res) =>
        putFolderRows(roleId, [menuFolderId], res.perms),
      );
    },
    [apiFor, once, putFolderRows],
  );

  const fetchFolderPerms = useCallback(
    async (roleId: string, menuFolderIds: readonly string[], fresh?: FreshRoles): Promise<ReadonlyMap<string, RolePermRow> | "failed" | "stale"> => {
      const g = gen.current;
      try {
        const ids = [...new Set(menuFolderIds)];
        const res = await Promise.all(ids.map((f) => apiFor(fresh).searchRolePerm({ roleId, menuFolderId: f, source: "CUR" })));
        if (g !== gen.current) return "stale";
        const rows = new Map<string, RolePermRow>();
        for (const r of res) for (const row of r.perms) rows.set(row.OBJECT_ID, row);
        putFolderRows(roleId, ids, rows.values());
        return rows;
      } catch {
        return g !== gen.current ? "stale" : "failed";
      }
    },
    [apiFor, putFolderRows],
  );

  const ensureExplain = useCallback(
    (userId: string, objectId: string, source: PermSource = "CUR", spec = "") => {
      if (!userId || !objectId) return;
      const key = explainKey(userId, objectId, spec);
      once(source, "e", key, () => api.explain({ userId, objectId, source, ...offParams(spec) }), (res) => put(source, "explains", key, res));
    },
    [api, once, put],
  );

  const hasFailed = useCallback(
    (kind: BenchKind, key: string, source: PermSource = "CUR") => failed.has(pendingKey(source, draftGen, kind, key)),
    [failed, draftGen],
  );
  const error = benchError ?? (failed.size ? [...failed.values()][0] : null);
  const cur = caches.CUR ?? EMPTY;
  const dft = caches.DRAFT ?? EMPTY;
  const curPerms = useMemo(() => withFolderRows(cur.perms, cur.folderPerms), [cur.perms, cur.folderPerms]);

  return useMemo(
    () => ({
      bench, benchLoading, error, menuTrees: cur.trees, rolePerms: curPerms, folderDone: cur.folderDone, explains: cur.explains,
      draftTrees: dft.trees, draftExplains: dft.explains,
      epoch, reload: load, retry, invalidateDraft, hasFailed, ensureMenuTree, ensureRolePerms, ensureFolderPerms, fetchFolderPerms, ensureExplain,
    }),
    [bench, benchLoading, error, cur, curPerms, dft, epoch, load, retry, invalidateDraft, hasFailed, ensureMenuTree, ensureRolePerms, ensureFolderPerms, fetchFolderPerms, ensureExplain],
  );
}
