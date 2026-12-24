/**
 * BFF → BE 공통 프록시 헬퍼.
 *
 * Phase 7 신규 BFF 라우트(`/api/{module}/{query|service|lov}/...`) 6 종이 공유한다.
 * 기존 `/api/{module}/rest/[...path]/route.ts` 와 동일한 인증/환경변수 정책을 따른다.
 *
 * 정책 요약:
 *  - 환경변수 `${MODULE}_WAS_URL` 가 있으면 모듈 WAS 직접 호출 (개발).
 *    그 경우 path prefix 없음.
 *  - 없으면 `BACKEND_API_URL` (Nginx 게이트웨이) 로 fallback.
 *    Nginx 가 `/{moduleId}/...` prefix 로 모듈 라우팅하므로 prefix 를 붙인다.
 *  - 인증 헤더 4 종: `Authorization: Bearer ...`, `X-Client-Key`,
 *    `X-Authenticated-User`, `X-Authenticated-Role`.
 *  - 401 → JSON 에러 응답.
 *  - request/response body 는 Web Stream으로 전달하며 BFF가 payload 전체를 복제하지 않는다.
 *  - endpoint 종류별 timeout, client disconnect abort, 204 본문 없음.
 */
import { getToken } from "next-auth/jwt";
import { NextRequest, NextResponse } from "next/server";
import { hasAnyRole } from "@dk-oasis/shared/auth-rbac-policy";
import { sessionCookieName } from "@/lib/auth/session-cookie";
import { getUserRoles, resolveRoles } from "@/lib/auth/api-permission-cache";
import { forwardedForHeader } from "./forwarded-for";
import { isBlockedBackendPath, isUnsafeApiPath } from "./path-guard";

const BACKEND_API_URL = process.env.BACKEND_API_URL ?? "http://localhost:8080";
const BACKEND_CLIENT_KEY = process.env.BACKEND_CLIENT_KEY;

/**
 * 모듈에 보낼 키 — `${MODULE}_CLIENT_KEY` 가 있으면 그것, 없으면 BACKEND_CLIENT_KEY.
 * BACKEND_CLIENT_KEY 를 가진 쪽은 아무 사용자로나 DMES 백엔드를 부를 수 있다. 저장소 밖 서버(MMS)에는 따로 정한 키를 준다.
 */
function clientKeyOf(moduleId: string): string | undefined {
  return process.env[`${moduleId.toUpperCase()}_CLIENT_KEY`]?.trim() || BACKEND_CLIENT_KEY;
}

const AUTH_SECRET = process.env.AUTH_SECRET;

const BACKEND_UNAVAILABLE_MESSAGE =
  "백엔드 서버와 연결할 수 없습니다. 서버 실행 상태 또는 네트워크를 확인한 뒤 다시 시도해 주세요.";
const BACKEND_TIMEOUT_MESSAGE = "백엔드 응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.";
const SCENARIO_FINALIZE_ROLES = ["ADMIN", "PLANNER"] as const;
const DEFAULT_TIMEOUT_MS = 2 * 60 * 1000;
const EXPORT_TIMEOUT_MS = 5 * 60 * 1000;
const LONG_RUNNING_TIMEOUT_MS = 30 * 60 * 1000;

/** 미디어 위젯 올리기(POST) — 동영상 최대 100MB(스펙 2026-10-02-widget-admin-generic §4.3). */
const MEDIA_UPLOAD_PATH = /\/commWidgetMng\/upload(?:\/|$)/;
/** 미디어 위젯 파일 내려받기(GET·HEAD) — 동영상 구간 스트림. */
const MEDIA_FILE_PATH = /\/widgetMedia\/file\//;
/** 미디어 관리 서버(MMS)의 올리기(POST)와 원본 내려받기(GET·HEAD) — 파일 하나 최대 100MB. */
const MMS_UPLOAD_PATH = /^\/api\/mms\/files$/;
const MMS_ORIGINAL_PATH = /^\/api\/mms\/files\/[0-9a-f]{32}\/original$/;
/** AI 예약의 보고서 구성(설계 2026-12-23-ai-scheduled-tasks §12). */
const REPORT_DRAFT_PATH = /\/aiAgentJob\/draft$/;
/** ERD 실시간 반영 SSE(GET, 단계 1 S15) — 화면을 연 동안 이어지는 스트림. */
const ERD_STREAM_PATH = /\/erd\/stream\/[^/]+$/;
/**
 * SSE 타이머 상한 24시간. 타이머는 응답 스트림이 끝날 때까지 돈다. Node setTimeout 은 2^31-1ms(약 24.8일)를 넘는 값(Infinity 포함)을
 * 1ms 로 줄여 바로 끊으므로 유한값을 쓴다. 24시간에 끊기면 화면이 sinceRev 로 다시 붙는다.
 */
const STREAM_TIMEOUT_MS = 24 * 60 * 60 * 1000;

export function backendTimeoutMs(method: string, backendPath: string): number {
  if (method === "GET" && ERD_STREAM_PATH.test(backendPath)) {
    return STREAM_TIMEOUT_MS;
  }
  if (
    /(?:\/export(?:\/|$)|\/download(?:\/|$))/.test(backendPath)
  ) {
    return EXPORT_TIMEOUT_MS;
  }
  // AI 예약의 보고서 구성 — AI 가 조회문을 쓰고 서버가 시험해 고치게 하므로 2분을 넘을 수 있다.
  if (method === "POST" && REPORT_DRAFT_PATH.test(backendPath)) {
    return EXPORT_TIMEOUT_MS;
  }
  // 미디어 위젯 — 타이머는 본문 올리기·응답 스트림이 끝날 때까지 돈다. 느린 회선의 100MB 동영상 올리기나
  // 긴 구간 스트림이 기본 2분에 끊기지 않게 export 와 같은 5분을 준다.
  if (
    (method === "POST" && (MEDIA_UPLOAD_PATH.test(backendPath) || MMS_UPLOAD_PATH.test(backendPath))) ||
    ((method === "GET" || method === "HEAD") && (MEDIA_FILE_PATH.test(backendPath) || MMS_ORIGINAL_PATH.test(backendPath)))
  ) {
    return EXPORT_TIMEOUT_MS;
  }
  if (
    method !== "GET" &&
    /(?:\/planning-runs|\/scheduling-runs|\/simulations|\/recalculate-all|\/optimize)(?:\/|$)/.test(
      backendPath,
    )
  ) {
    return LONG_RUNNING_TIMEOUT_MS;
  }
  return DEFAULT_TIMEOUT_MS;
}

export interface BackendBase {
  baseUrl: string;
  modulePathPrefix: string;
}

/**
 * 원 요청에서 BE 로 그대로 넘기는 헤더(소문자).
 *  - content-type: 본문 형식. multipart 는 경계 문자열(boundary)이 여기 들어 있어 빠지면 본문을 못 읽는다.
 *  - range·if-range: 미디어 위젯 동영상·이미지의 구간 요청(스펙 2026-10-02-widget-admin-generic §5.1).
 * 쿠키·Authorization 은 넘기지 않는다 — 사용자 컨텍스트는 X-Authenticated-* 헤더로만 간다.
 */
const FORWARDED_REQUEST_HEADERS = ["content-type", "range", "if-range"] as const;

/**
 * BE 응답에서 브라우저로 돌려주는 헤더(소문자). 구간 응답(206)의 content-range·accept-ranges 와
 * 형식 추측 금지(x-content-type-options)는 미디어 위젯 내려받기(§5.1)에 필요하다.
 */
const PASSED_RESPONSE_HEADERS = [
  "content-type",
  "content-disposition",
  "cache-control",
  "etag",
  "last-modified",
  "content-language",
  "content-range",
  "accept-ranges",
  "x-content-type-options",
] as const;

/** 원 요청 헤더 중 BE 로 넘길 것만 고른다(값이 있는 것만). */
export function pickRequestHeaders(source: Headers): Record<string, string> {
  const picked: Record<string, string> = {};
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = source.get(name);
    if (value) picked[name] = value;
  }
  return picked;
}

/** BE 응답 헤더 중 브라우저로 돌려줄 것만 고른다. Content-Type 이 없으면 JSON 으로 둔다. */
export function pickResponseHeaders(source: Headers): Headers {
  const picked = new Headers();
  for (const name of PASSED_RESPONSE_HEADERS) {
    const value = source.get(name);
    if (value) picked.set(name, value);
  }
  if (!picked.has("content-type")) {
    picked.set("content-type", "application/json; charset=utf-8");
  }
  return picked;
}

/**
 * 모듈 ID → BFF→BE base URL 결정.
 * - 개발: `${MODULE.toUpperCase()}_WAS_URL` 가 있으면 직접 모듈 WAS 호출 (prefix 없음)
 * - 운영: `BACKEND_API_URL` 단일 fallback. path 에 `/{moduleId}` prefix 강제.
 */
export function resolveBackendBase(moduleId: string): BackendBase {
  const envKey = `${moduleId.toUpperCase()}_WAS_URL`;
  const wasUrl = process.env[envKey];
  if (wasUrl && wasUrl.trim()) {
    return { baseUrl: wasUrl.trim(), modulePathPrefix: "" };
  }
  return { baseUrl: BACKEND_API_URL, modulePathPrefix: `/${moduleId}` };
}

/**
 * 호출을 받을 서버. `/api/mms/…` 는 어느 화면이 부르든 미디어 관리 서버(MMS)로 보낸다 — 화면은 자기 모듈의 권한키로 부르고
 * (`/api/mqc/rest/photoMng/search/api/mms/files` → 권한 mqc/photomng/search), 부를 수 있는 경로는 rest-routes.ts 가 정한다.
 */
export function backendModuleOf(moduleId: string, backendPath: string): string {
  return backendPath.startsWith("/api/mms/") ? "mms" : moduleId;
}

function isAbortError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "name" in error
    ? (error as { name?: unknown }).name === "AbortError"
    : false;
}

function backendConnectionErrorResponse(error: unknown): NextResponse {
  const timeout = isAbortError(error);
  const code = timeout ? "BACKEND_TIMEOUT" : "BACKEND_UNAVAILABLE";
  const message = timeout ? BACKEND_TIMEOUT_MESSAGE : BACKEND_UNAVAILABLE_MESSAGE;
  const detail = error instanceof Error ? error.message : String(error);

  console.error(`[BFF] ${code}: ${detail}`);
  return NextResponse.json(
    {
      success: false,
      error: { code, message },
    },
    { status: timeout ? 504 : 502 }
  );
}

/**
 * Upstream body를 한 chunk씩 전달한다. downstream 취소 시 reader와 fetch controller를 함께
 * 취소하고, 정상 종료/오류에서도 timeout/listener 정리를 정확히 한 번 수행한다.
 */
export function streamBackendResponse(
  upstream: ReadableStream<Uint8Array>,
  controller: AbortController,
  cleanup: () => void,
): ReadableStream<Uint8Array> {
  const reader = upstream.getReader();
  let closed = false;
  const closeOnce = () => {
    if (closed) return;
    closed = true;
    cleanup();
  };
  return new ReadableStream<Uint8Array>({
    async pull(target) {
      try {
        const result = await reader.read();
        if (result.done) {
          target.close();
          closeOnce();
          return;
        }
        target.enqueue(result.value);
      } catch (error) {
        target.error(error);
        closeOnce();
      }
    },
    async cancel(reason) {
      controller.abort(reason);
      try {
        await reader.cancel(reason);
      } finally {
        closeOnce();
      }
    },
  });
}

/**
 * 공통 BE 프록시 실행 함수.
 *
 * @param req       원본 NextRequest
 * @param moduleId  URL path 의 `{module}` 부분
 * @param backendPath  BE 엔드포인트 path (선행 `/` 포함). 예: `/query/{queryId}`,
 *                     `/lov/master/{code}/{group}`
 * @param options.body 원 요청 본문 대신 보낼 스트림 — 미디어 올리기 라우트가 바이트를 세는 스트림으로 감싸 넘긴다.
 */
export async function forwardToBackend(
  req: NextRequest,
  moduleId: string,
  backendPath: string,
  options: { body?: ReadableStream<Uint8Array> | null } = {},
): Promise<NextResponse> {
  const clientKey = clientKeyOf(moduleId);
  if (!clientKey) {
    console.error("[BFF] BACKEND_CLIENT_KEY 환경변수가 설정되지 않았습니다.");
    return NextResponse.json(
      { success: false, error: { code: "SERVER_ERROR", message: "서버 설정 오류입니다." } },
      { status: 500 }
    );
  }

  // BE 경로 모양 — 라우트 매처는 Next 가 정리하기 전 경로로 조각을 나눠, proxy 가 못 본 날 `..`·`.` 조각이 params 로 올 수 있다.
  // encodeURIComponent 는 `.` 를 인코딩하지 않아 그대로 붙이면 fetch 가 정리해 다른 BE 경로가 된다(lib/http/path-guard.ts).
  if (isUnsafeApiPath(backendPath)) {
    return NextResponse.json(
      { success: false, error: { code: "BAD_REQUEST", message: "허용되지 않는 경로 형식입니다." } },
      { status: 400 }
    );
  }

  // cactus 직접 실행 경로(/service·/query·/lov/query·/lov/service)·OASIS 실행 경로(/…/oasis/…) — 어느 라우트로 왔든 BE 로
  // 보내지 않는다(2026-10-07). REST 신경로 꼬리(`/api/{m}/rest/{objId}/{action}/service/x`·`…/oasis/{svc}/{act}`)는 proxy.ts 가
  // 화면 권한키 하나로 통과시키므로 여기서 막는다. OASIS 전용 라우트는 forwardToBackend 를 거치지 않는다.
  if (isBlockedBackendPath(backendPath)) {
    console.warn(`[BFF] 403 막힌 BE 경로 — module=${moduleId} ${req.method} ${backendPath}`);
    return NextResponse.json(
      { success: false, error: { code: "FORBIDDEN", message: "허용되지 않는 경로입니다." } },
      { status: 403 }
    );
  }

  // 쿠키 이름은 NextAuth 와 같은 함수로 정한다 — https 면 `__Secure-` 쿠키만 읽는다(lib/auth/session-cookie.ts).
  const token = await getToken({ req, secret: AUTH_SECRET, cookieName: sessionCookieName() });
  if (!token) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "인증이 필요합니다." } },
      { status: 401 }
    );
  }

  // 역할 = BFF 권한 캐시의 지금 받는 역할(perm-keys roles, 60초). 모르면(캐시 없음 + BE 실패 · 옛 BE) 쿠키 roles(S34).
  // 쿠키 roles 는 로그인 때 값이라 역할 그룹 소속이 끝나도 다시 로그인할 때까지 남는다.
  const cookieRoles = Array.isArray(token.roles)
    ? (token.roles as unknown[]).filter((r): r is string => typeof r === "string")
    : [];
  const freshRoles = typeof token.sub === "string" ? await getUserRoles(token.sub, { roles: cookieRoles }) : null;
  const tokenRoles = resolveRoles(freshRoles, cookieRoles);
  const isScenarioFinalize =
    req.method === "POST" &&
    moduleId.toLowerCase() === "mpn" &&
    /^\/api\/scenarios\/[^/]+\/finalize$/.test(backendPath);
  if (isScenarioFinalize && !hasAnyRole(tokenRoles, SCENARIO_FINALIZE_ROLES)) {
    return NextResponse.json(
      { success: false, error: { code: "FORBIDDEN", message: "시나리오 확정 권한이 없습니다." } },
      { status: 403 }
    );
  }

  const { baseUrl, modulePathPrefix } = resolveBackendBase(moduleId);
  const search = req.nextUrl.search ?? "";
  const url = `${baseUrl}${modulePathPrefix}${backendPath}${search}`;

  // BFF↔BE 는 shared secret(X-Client-Key) 신뢰 채널 — 사용자 JWT 는 더 이상 forward 하지 않는다.
  // 사용자 컨텍스트는 X-Authenticated-User / X-Authenticated-Role 헤더로만 전달.
  // BE 의 ClientKeyFilter 가 두 헤더를 받아 SecurityContext 에 사전 인증을 set 한다.
  const roles = tokenRoles
    .filter((role): role is string => typeof role === "string")
    .map((role) => role.trim().replace(/^ROLE_/i, "").toUpperCase())
    .filter(Boolean);
  // 캐시 역할을 알면 쿠키의 대표 역할(token.role)로 채우지 않는다 — 역할이 다 끝난 사람에게 옛 역할을 주지 않게.
  const fallbackRole =
    freshRoles === null && typeof token.role === "string"
      ? token.role.trim().replace(/^ROLE_/i, "").toUpperCase()
      : "";
  const roleHeader = roles.length > 0 ? roles.join(",") : fallbackRole;
  const headers: Record<string, string> = {
    ...pickRequestHeaders(req.headers),
    "X-Client-Key": clientKey,
    "X-Authenticated-User": (token.sub as string) ?? "",
    "X-Authenticated-Role": roleHeader,
  };
  // Content-Type 은 pickRequestHeaders 가 이미 넘긴다(대소문자가 다른 키를 또 넣으면 값이 겹친다).
  // XFF 는 TRUSTED_PROXY_HOPS 만큼 오른쪽에서 고른 주소 하나만(기본 0 = 넘기지 않음) — 클라이언트가 보낸 값으로 IP 를 위조하지 못하게.
  const forwardedFor = forwardedForHeader(req.headers);
  if (forwardedFor) {
    headers["X-Forwarded-For"] = forwardedFor;
  }

  const body =
    req.method !== "GET" && req.method !== "HEAD" ? (options.body ?? req.body) : undefined;

  // 일반 JSON은 2분, export/download·미디어 올리기/내려받기는 5분, 실제 장기 실행 mutation만 30분을 허용한다, ERD SSE 는 24시간.
  // 원 요청이 끊기면 같은 controller를 abort해 backend fetch에도 취소를 전파한다.
  const controller = new AbortController();
  const abortForClientDisconnect = () => controller.abort();
  req.signal.addEventListener("abort", abortForClientDisconnect, {
    once: true,
  });
  const timeout = setTimeout(
    () => controller.abort(),
    backendTimeoutMs(req.method, backendPath),
  );
  let responseStreamOwnsCleanup = false;
  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    clearTimeout(timeout);
    req.signal.removeEventListener("abort", abortForClientDisconnect);
  };
  try {
    const fetchInit: RequestInit & { duplex?: "half" } = {
      method: req.method,
      headers,
      body,
      signal: controller.signal,
    };
    if (body) {
      // Node.js fetch가 ReadableStream request body를 받을 때 필요한 명시 옵션.
      fetchInit.duplex = "half";
    }
    const res = await fetch(url, fetchInit);

    if (res.status === 204) {
      cleanup();
      return new NextResponse(null, { status: 204 });
    }

    const responseHeaders = pickResponseHeaders(res.headers);

    const responseBody = res.body
      ? streamBackendResponse(res.body, controller, cleanup)
      : null;
    responseStreamOwnsCleanup = responseBody !== null;
    if (!responseBody) cleanup();
    return new NextResponse(responseBody, {
      status: res.status,
      headers: responseHeaders,
    });
  } catch (error) {
    cleanup();
    return backendConnectionErrorResponse(error);
  } finally {
    if (!responseStreamOwnsCleanup) cleanup();
  }
}

/**
 * URL path 의 1 개 segment 를 안전하게 인코딩한다.
 * 빈 문자열 / undefined 는 빈 문자열로 처리한다.
 */
export function encodeSegment(seg: string | undefined): string {
  if (!seg) return "";
  return encodeURIComponent(seg);
}

/**
 * catch-all path segment 배열을 인코딩하여 `/`-join 한다.
 * 빈 배열 / undefined 는 빈 문자열을 반환한다.
 */
export function encodeSegments(segs: string[] | undefined): string {
  if (!segs || segs.length === 0) return "";
  return segs.map((s) => encodeURIComponent(s)).join("/");
}
