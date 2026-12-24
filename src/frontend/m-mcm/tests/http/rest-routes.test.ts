/**
 * REST 신경로 허용 목록(lib/http/rest-routes.ts)과 미등록 경로 차단(proxy.ts unmatchedDeny) — 2026-12-15.
 *  - 권한이 있어도 그 권한에 적힌 BE 경로·메서드만 통과한다(로그 조회 권한으로 DB 조회 금지).
 *  - 권한키를 만들 수 없는 경로는 로그인했어도 403. RBAC_DEFAULT_DENY=false 일 때만 통과.
 *  - 화면 소스의 REST 호출은 모두 허용 목록에 있어야 한다(새 호출을 만들고 목록을 빠뜨리면 여기서 실패).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const getUserPerms = vi.hoisted(() => vi.fn(async (): Promise<string[]> => []));

vi.mock("next-auth/jwt", () => ({ getToken: vi.fn(async () => ({ sub: "user1", roles: ["USER"] })) }));
vi.mock("@dk-oasis/shared/auth-proxy", () => ({ createPortalAuthProxy: () => vi.fn() }));
vi.mock("@/lib/auth/api-permission-cache", () => ({
  getUserPerms,
  getUserRoles: vi.fn(async (): Promise<string[] | null> => null),
  resolveRoles: (fresh: string[] | null, cookie: string[]) => fresh ?? cookie,
}));

import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { REST_ROUTES } from "@/lib/http/rest-routes";

vi.spyOn(console, "warn").mockImplementation(() => {});

afterEach(() => {
  getUserPerms.mockReset();
  getUserPerms.mockResolvedValue([]);
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function status(path: string, method = "GET", run: typeof proxy = proxy): Promise<number> {
  return (await run(new NextRequest(`http://bff.test${path}`, { method }))).status;
}

const LOG = "/api/analog/rest/logViewer/search";
const DB = "/api/analog/rest/dbViewer/query";
const ERD = "/api/mdm/rest/erdEdit/view";

describe("REST 허용 목록", () => {
  it("화면이 쓰는 호출은 권한이 있으면 통과한다", async () => {
    getUserPerms.mockResolvedValue(["analog/logviewer/search", "analog/dbviewer/query", "mdm/erdedit/view", "mcm/commwidgetmng/upload"]);
    const calls: Array<[string, string]> = [
      ["GET", `${LOG}/api/meta`],
      ["GET", `${LOG}/log/range/time?from=1`],
      ["GET", `${LOG}/log/range/time/tree?from=1`],
      ["GET", `${LOG}/log/range/time/download?from=1`],
      ["GET", `${LOG}/log/refresh?module=mcm`],
      ["GET", `${DB}/db/tables`],
      ["GET", `${DB}/db/columns?table=A`],
      ["POST", `${DB}/db/query`],
      ["POST", `${DB}/db/lob`],
      ["GET", `${ERD}/api/mdm/erd/stream/mcm?session=a`],
      ["GET", `${ERD}/api/mdm/erd/stream/${encodeURIComponent("원가 모델")}?session=a`],
      ["POST", "/api/mcm/rest/commWidgetMng/upload/api/mcm/commWidgetMng/upload"],
    ];
    for (const [method, path] of calls) expect(await status(path, method), `${method} ${path}`).toBe(200);
  });

  it("로그 조회 권한으로 DB 조회를 부르면 403 — 반대도 같다", async () => {
    getUserPerms.mockResolvedValue(["analog/logviewer/search"]);
    expect(await status(`${LOG}/db/query`, "POST")).toBe(403);
    expect(await status(`${LOG}/db/tables`)).toBe(403);
    getUserPerms.mockResolvedValue(["analog/dbviewer/query"]);
    expect(await status(`${DB}/log/range/time`)).toBe(403);
  });

  it("전체 권한(*, 비상용)도 적히지 않은 REST 경로는 부르지 못한다", async () => {
    getUserPerms.mockResolvedValue(["*"]);
    expect(await status(`${LOG}/db/query`, "POST")).toBe(403);
    expect(await status(`${DB}/db/query`, "POST")).toBe(200);
  });

  it("사진 관리 — 조회·저장·삭제 권한이 서로의 일을 하지 못한다", async () => {
    const id = "0123456789abcdef0123456789abcdef";
    const url = (action: string, path: string) => `/api/mqc/rest/photoMng/${action}/api/mms/${path}`;
    const search: Array<[string, string]> = [
      ["GET", "purposes"], ["GET", "tags?includeInactive=true"], ["GET", "files?purpose=DEF"], ["GET", "files/groups?by=COIL_ID"],
      ["GET", `files/${id}`], ["GET", `files/${id}/original`], ["GET", `files/${id}/thumbnail?size=large`], ["GET", `files/${id}/history`], ["GET", `files/${id}/tag-history`],
      ["GET", "folders"], ["GET", "files/folders?by=purpose"], ["GET", "files/zip?purpose=DEF"], ["GET", "coils/last?skip=0"], ["GET", "coils/C26L02604/history?at=2026-12-04"],
    ];
    const save: Array<[string, string]> = [["POST", "tags"], ["POST", "files/tags"], ["PATCH", `files/${id}`],
      ["POST", "folders"], ["PATCH", `folders/${id}`], ["POST", `folders/${id}/files`], ["POST", "coil-links"]];
    const remove: Array<[string, string]> = [["DELETE", `files/${id}`], ["POST", `files/${id}/restore`], ["DELETE", `folders/${id}`], ["DELETE", `coil-links/${id}`]];
    const all = { search, save, delete: remove };
    for (const granted of ["search", "save", "delete"] as const) {
      getUserPerms.mockResolvedValue([`mqc/photomng/${granted}`]);
      for (const action of ["search", "save", "delete"] as const) {
        // 경로의 action 을 가진 권한으로 바꿔 적어도, 목록이 그 권한에 묶여 있어 통과하지 못한다
        for (const [method, path] of all[action]) {
          expect(await status(url(granted, path), method), `${granted}: ${method} ${path}`).toBe(granted === action ? 200 : 403);
        }
      }
    }
    getUserPerms.mockResolvedValue(["mqc/photomng/search", "mqc/photomng/save", "mqc/photomng/delete"]);
    for (const [method, path] of [["GET", `files/${id.toUpperCase()}`], ["GET", "files/x/original"], ["GET", `files/${id}/original/x`], ["GET", "purposesX"],
      ["HEAD", "files/zip"], ["GET", "coils/history"], ["GET", "coils/C26/x/history"], ["GET", "folders/x"]]) {
      expect(await status(url("search", path), method), path).toBe(403);
    }
    expect(await status(url("save", "tags/a"), "PATCH")).toBe(403);
  });

  it("메서드 · 경로 꼬리 · 빈 조각 · 인코딩이 다르면 403", async () => {
    getUserPerms.mockResolvedValue(["analog/logviewer/search", "analog/dbviewer/query", "mdm/erdedit/view"]);
    for (const [method, path] of [
      ["POST", `${LOG}/log/refresh`],
      ["GET", `${DB}/db/query`],
      ["GET", `${LOG}/log/range/time/extra`],
      ["GET", `${LOG}//log/range/time`],
      ["GET", `${LOG}/%6cog/range/time`],
      ["GET", `${ERD}/api/mdm/erd/stream/a/b`],
      ["GET", `${ERD}/erd/stream/mcm`],
    ]) expect(await status(path, method), `${method} ${path}`).toBe(403);
  });

  it("목록에 없는 권한키의 REST 경로는 권한이 있어도 403", async () => {
    getUserPerms.mockResolvedValue(["mdm/codeedit/save", "mls/some/search"]);
    expect(await status("/api/mdm/rest/codeEdit/save/api/mdm/anything", "POST")).toBe(403);
    expect(await status("/api/mls/rest/some/search/api/mls/sample-inventory-items")).toBe(403);
    expect(await status("/api/mdm/%72est/codeEdit/save/api/mdm/anything", "POST")).toBe(403);
  });

  it("권한이 없으면 허용 목록의 경로도 403", async () => {
    expect(await status(`${LOG}/api/meta`)).toBe(403);
  });

  it("화면 소스에 적힌 REST 호출은 모두 허용 목록에 있다", () => {
    const root = resolve(__dirname, "../../..");
    const skip = new Set(["node_modules", "dist", ".next", "tests", "e2e", "app", "coverage", "archive"]);
    const found = new Map<string, string>();
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (skip.has(name)) continue;
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.tsx?$/.test(name) && !/\.(test|spec|d)\.tsx?$/.test(name)) {
          // 주석을 뺀 글자열 리터럴만 — "…/api/{module}/rest/{objId}/{action}"
          const code = readFileSync(full, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
          for (const m of code.matchAll(/["'`]\/api\/(\w+)\/rest\/(\w+)\/(\w+)/g)) {
            found.set(`${m[1]}/${m[2]}/${m[3]}`.toLowerCase(), full);
          }
        }
      }
    };
    for (const name of readdirSync(root)) if (name === "shared" || name.startsWith("m-")) walk(join(root, name));
    // 하나도 못 찾으면 검사가 죽은 것이다
    expect([...found.keys()]).toContain("analog/logviewer/search");
    expect([...found].filter(([key]) => !(key in REST_ROUTES)).map(([key, file]) => `${key} ← ${file}`)).toEqual([]);
  });
});

describe("미등록 경로 차단(기본값)", () => {
  // 화면이 부르지 않는 경로 — 지금까지 로그인만 하면 BE 까지 갔다
  const UNMATCHED: Array<[string, string]> = [
    ["GET", "/api/mdm/erd/stream/mcm?session=a"],
    ["GET", "/api/mls/sample-inventory-items"],
    ["POST", "/api/mpn/sample-work-orders"],
    ["GET", "/api/mcm/widgetMedia/file/0123456789abcdef0123456789abcdef"],
    ["GET", "/api/sec/perm-keys"],
    ["GET", "/api/mcm/lov/master"],
  ];

  it("권한키를 만들 수 없는 경로는 로그인했어도 403", async () => {
    for (const [method, path] of UNMATCHED) expect(await status(path, method), `${method} ${path}`).toBe(403);
  });

  it("RBAC_DEFAULT_DENY=false 이면 통과한다(비상용)", async () => {
    vi.stubEnv("RBAC_DEFAULT_DENY", "false");
    vi.resetModules();
    const opened = (await import("@/proxy")).proxy;
    expect(await status("/api/mls/sample-inventory-items", "GET", opened)).toBe(200);
  });

  it("권한키 없이 로그인만으로 쓰는 경로는 그대로 통과한다", async () => {
    for (const [method, path] of [
      ["POST", "/api/mcm/oasis/secUser/myMenusTree"],
      ["POST", "/api/mls/mdmMeta/columns"],
      ["GET", "/api/mcm/mdmMeta/status"],
      ["GET", "/api/mcm/lov/master/USE_YN"],
      ["GET", "/api/mcm/lov/master/B029/items"],
      ["POST", "/api/mdm/oasis/ruleCalc/execute"],
      ["GET", "/api/auth/session"],
    ]) expect(await status(path, method), `${method} ${path}`).toBe(200);
  });

  it("로그인 없이 열린 옛 경로 /api/mcm/auth/* 는 닫혔다", async () => {
    expect(await status("/api/mcm/auth/refresh", "POST")).toBe(403);
  });
});
