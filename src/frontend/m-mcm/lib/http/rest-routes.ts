/**
 * REST 신경로(`/api/{module}/rest/{objId}/{action}/{backendPath}`) 허용 목록 — 서버 전용(proxy.ts).
 *
 * <p>권한은 앞의 `{module}/{objId}/{action}` 으로 보는데 BE 로는 뒤의 backendPath 만 간다. 둘을 묶지 않으면 권한 하나로 그 모듈의
 * 모든 REST 컨트롤러를 부를 수 있다 — 로그 조회 권한(`analog/logViewer/search`)으로 DB 조회(`/db/query`)까지 닿았다(2026-12-15).
 * 그래서 권한키마다 부를 수 있는 메서드·backendPath 를 여기 적고, 적지 않은 것은 권한이 있어도 403 이다.
 *
 * <p>새 REST 호출을 만들면 여기 한 줄을 더한다. 빠뜨리면 tests/http/rest-routes.test.ts 가 호출부를 찾아 실패한다.
 * 받는 모듈(mcm 제외)도 같은 권한을 한 번 더 본다 — 그 모듈 application.yml 의 permission-check.routes 에도 적는다(backend-permission-sync.test.ts).
 * `/api/mms/` 로 시작하는 경로는 이 저장소 밖의 미디어 관리 서버(MMS)로 간다(be-proxy.ts backendModuleOf). MMS 는 화면 권한을 모르므로
 * 여기 적은 것이 유일한 경계다. 모듈 application.yml 에는 적지 않는다.
 * 패턴은 경로 전체를 `^…$` 로 고정하고, 변하는 자리는 받을 글자를 되도록 좁게, 넓어도 한 조각(`[^/]+`)까지만 적는다
 * (인코딩된 `/`·`..` 은 path-guard.ts 가 먼저 400 으로 막는다).
 */
export interface RestRoute {
  methods: readonly string[];
  path: RegExp;
}

const READ = ["GET", "HEAD"] as const;

/** 권한키(소문자) → 부를 수 있는 BE 경로. */
export const REST_ROUTES: Readonly<Record<string, readonly RestRoute[]>> = {
  // 로그 조회(m-analog log-viewer-api.ts) — MetaApiController · LogSearchController
  "analog/logviewer/search": [
    { methods: READ, path: /^\/api\/meta$/ },
    { methods: READ, path: /^\/log\/range\/time(?:\/tree|\/download)?$/ },
    { methods: READ, path: /^\/log\/refresh$/ },
  ],
  // DB 조회(m-analog db-viewer-api.ts) — DbViewerController
  "analog/dbviewer/query": [
    { methods: READ, path: /^\/db\/(?:tables|columns)$/ },
    { methods: ["POST"], path: /^\/db\/(?:query|lob)$/ },
  ],
  // ERD 편집 실시간 반영(m-mdm useErdStream.ts) — ErdStreamController. 모델 ID 는 사용자가 적는 글자라 한글도 올 수 있다(인코딩된 한 조각)
  "mdm/erdedit/view": [{ methods: READ, path: /^\/api\/mdm\/erd\/stream\/[^/]+$/ }],
  // 미디어 위젯 올리기(widget-types/media/upload.ts) — WidgetMediaController
  "mcm/commwidgetmng/upload": [{ methods: ["POST"], path: /^\/api\/mcm\/commWidgetMng\/upload$/ }],
  // 미디어 위젯 내려받기(widget-types/media/media.ts) — 권한은 proxy.ts authOnlyReadPatterns(로그인만)
  "mcm/widgetmedia/file": [{ methods: READ, path: /^\/api\/mcm\/widgetMedia\/file\/[0-9a-f]{32}$/ }],
  // 사진 관리(m-mqc pages/qca/photoMng) — 미디어 관리 서버(MMS). 올리기(POST /api/mms/files)는 전용 라우트가 같은 목록으로 확인한다
  "mqc/photomng/search": [
    { methods: READ, path: /^\/api\/mms\/(?:purposes|tags|folders)$/ },
    { methods: READ, path: /^\/api\/mms\/files(?:\/(?:groups|folders))?$/ },
    // ZIP 은 만들면서 내려보낸다. HEAD 는 사진을 모두 읽고 버리므로 받지 않는다
    { methods: ["GET"], path: /^\/api\/mms\/files\/zip$/ },
    // 코일 번호에 쓸 수 있는 글자는 MES 가 정한다(인코딩된 한 조각)
    { methods: READ, path: /^\/api\/mms\/coils\/(?:last|[^/]+\/history)$/ },
    { methods: READ, path: /^\/api\/mms\/files\/[0-9a-f]{32}(?:\/(?:original|thumbnail|history|tag-history))?$/ },
  ],
  "mqc/photomng/save": [
    { methods: ["POST"], path: /^\/api\/mms\/(?:files|files\/tags|tags|folders|coil-links)$/ },
    { methods: ["POST"], path: /^\/api\/mms\/folders\/[0-9a-f]{32}\/files$/ },
    { methods: ["PATCH"], path: /^\/api\/mms\/(?:files|folders)\/[0-9a-f]{32}$/ },
  ],
  "mqc/photomng/delete": [
    { methods: ["DELETE"], path: /^\/api\/mms\/(?:files|folders|coil-links)\/[0-9a-f]{32}$/ },
    { methods: ["POST"], path: /^\/api\/mms\/files\/[0-9a-f]{32}\/restore$/ },
  ],
};

/**
 * REST 신경로 호출인데 허용 목록에 없으면 참(REST 신경로가 아니면 거짓).
 * 모듈·objId·action 은 권한키와 같은 방법(조각 디코드 · 소문자)으로 읽고, backendPath 는 온 그대로 비교한다 —
 * 빈 조각(`//`)이나 고정된 자리의 인코딩된 글자는 패턴에 맞지 않아 막힌다.
 *
 * @param pathname 조회 문자열을 뗀 원래 경로
 */
export function isUnlistedRestCall(method: string, pathname: string): boolean {
  const m = /^\/api\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)(\/.*)$/.exec(pathname);
  if (!m) return false;
  let head: string[];
  try {
    head = m.slice(1, 5).map((s) => decodeURIComponent(s));
  } catch {
    return true;
  }
  if (head[1] !== "rest") return false;
  const routes = REST_ROUTES[`${head[0]}/${head[2]}/${head[3]}`.toLowerCase()];
  return !routes?.some((r) => r.methods.includes(method.toUpperCase()) && r.path.test(m[5]));
}
