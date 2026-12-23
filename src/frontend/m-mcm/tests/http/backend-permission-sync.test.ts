/**
 * 포털 권한 정책과 업무 모듈의 화면 권한 검사 설정이 같은지 — 2026-12-15.
 * 포털(proxy.ts · lib/http/rest-routes.ts)만 고치고 모듈 application.yml 을 빠뜨리면 화면 호출이 모듈에서 403 이 된다.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { REST_ROUTES } from "@/lib/http/rest-routes";

const ROOT = resolve(__dirname, "../../../..");
const MODULES = ["mdm", "mls", "mpn", "mpp", "mqc", "analog"];
const yml = (m: string) => readFileSync(resolve(ROOT, `backend/${m}/api/src/main/resources/application.yml`), "utf8");

/** permission-check.routes 한 줄: `- { method: GET, path: "…", key: … }` */
const routesOf = (m: string) =>
  [...yml(m).matchAll(/- \{ method: (\w+), path: "([^"]+)", key: ([\w/]+) \}/g)].map(([, method, path, key]) => `${key} ${method} ^${path}$`);

describe("포털과 업무 모듈의 권한 검사 설정", () => {
  it("모든 업무 모듈이 검사를 켠다(환경 변수로만 끈다)", () => {
    for (const m of MODULES) {
      expect(yml(m), m).toMatch(/permission-check:\n\s+enabled: \$\{PERMISSION_CHECK_ENABLED:true\}\n\s+mcm-base-url: \$\{MCM_WAS_URL:/);
    }
  });

  it("REST 허용 목록(rest-routes.ts)과 모듈 routes 가 같다", () => {
    const portal = Object.entries(REST_ROUTES)
      .filter(([key]) => !key.startsWith("mcm/")) // mcm 은 EndpointPermissionFilter 가 본다
      .flatMap(([key, routes]) =>
        // 미디어 관리 서버(MMS)는 이 저장소 밖이라 맞춰 볼 application.yml 이 없다
        routes.filter((r) => !r.path.source.startsWith("^\\/api\\/mms\\/")).map((r) => `${key} ${r.methods[0]} ${r.path.source.replaceAll("\\/", "/").replaceAll("[^\\/]", "[^/]")}`));
    expect(MODULES.flatMap(routesOf).sort()).toEqual(portal.sort());
  });

  it("로그인만 보는 OASIS(proxy.ts authOnlyPrefixes)와 모듈 login-only 가 같다", () => {
    const proxy = readFileSync(resolve(__dirname, "../../proxy.ts"), "utf8").replace(/^\s*\/\/.*$/gm, "");
    const portal = [...proxy.matchAll(/"\/api\/(\w+)\/oasis\/(\w+)\/(\w*)"/g)]
      .filter(([, m]) => m !== "mcm")
      .map(([, m, obj, action]) => `${m}/${obj}/${action}`.toLowerCase());
    const modules = MODULES.flatMap((m) => (/login-only: \[([^\]]*)\]/.exec(yml(m))?.[1] ?? "").split(",").map((s) => s.trim()).filter(Boolean));
    expect(portal.length).toBeGreaterThan(0);
    expect(modules.sort()).toEqual(portal.sort());
  });
});
