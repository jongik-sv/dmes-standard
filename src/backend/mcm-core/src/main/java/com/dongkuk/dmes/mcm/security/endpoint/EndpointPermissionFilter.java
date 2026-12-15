package com.dongkuk.dmes.mcm.security.endpoint;

import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.UriUtils;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 사용자가 요청 URL 에 대한 PERM 을 가지는지 검증한다.
 *
 * <p>매칭 정책 (Phase R2 — legacy resolver 폐기 후):
 * <ul>
 *   <li>URL 이 {@link PermKey#parseUrl(String)} 으로 파싱 가능 ({@code /api/{module}/{objId}/{action}}
 *       3-segment 또는 {@code /api/{module}/{serviceId}/{objId}/{action}} 4-segment) 이면
 *       {@link UserPermCache} 에서 O(1) lookup. 매칭 시 통과, 아니면 403. 3-segment(serviceId "")는 캐시가 만드는
 *       OASIS 키 {@code (module, "oasis", objId, action)} 로도 찾는다 — BFF parseRbacKey 와 같은 키 공간(2026-10-03).</li>
 *   <li>그 외 URL (예: actuator, login, 4 segment 미달 URL) 은 통과 — RBAC 매칭 대상 ✗
 *       (transition 기간 동안 mpn/mpp/mqc legacy URL 도 UNMATCHED 통과).</li>
 * </ul>
 *
 * <p>servlet context 자동 등록을 막기 위해 사이트는
 * {@code FilterRegistrationBean<EndpointPermissionFilter>} 를 등록하고
 * {@code setEnabled(false)} 로 막은 뒤, SecurityFilterChain 에 직접 추가한다.
 *
 * <p>정책:
 * <ul>
 *   <li>미인증 요청은 통과 (앞단 인증 필터가 처리).</li>
 *   <li>SYSADMIN 도 PermKey 멤버십으로 판정 (2026-07-30 순수 RBAC 전환). 브레이크글라스
 *       {@code mcm.security.sysadmin-freepass=true} 시에만 舊 전면 통과.</li>
 *   <li>PermKey 추출 가능 URL — cache 에 있으면 통과, 없으면 403.</li>
 *   <li>PermKey 추출 불가 URL — 통과 (RBAC 대상 ✗). 단 cactus 직접 실행 경로({@code /service}·{@code /query}·{@code /lov/query}·
 *       {@code /lov/service})는 인증·브레이크글라스보다 먼저 403 (2026-10-07, {@link #isDirectRoute(String)}).</li>
 * </ul>
 */
@Component
public class EndpointPermissionFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(EndpointPermissionFilter.class);

    private final UserPermCache userPermCache;
    private final SecurityIdentity securityIdentity;
    /** 자기 시스템 모듈 코드 — BFF→BE `/oasis/...`(module 세그먼트 없음) 파싱 시 module 기본값. */
    private final String oasisServiceGroup;
    /** SYSADMIN 브레이크글라스 — true 시 舊 전면통과 복원 (기본 false = 순수 RBAC, 2026-07-30). */
    private final boolean sysadminFreepass;

    public EndpointPermissionFilter(UserPermCache userPermCache,
                                    SecurityIdentity securityIdentity,
                                    @Value("${cactus.oasis.service-group:mcm}") String oasisServiceGroup,
                                    @Value("${mcm.security.sysadmin-freepass:false}") boolean sysadminFreepass) {
        this.userPermCache = userPermCache;
        this.securityIdentity = securityIdentity;
        this.oasisServiceGroup = oasisServiceGroup;
        this.sysadminFreepass = sysadminFreepass;
        if (sysadminFreepass) {
            log.warn("[EndpointPermissionFilter] SYSADMIN freepass 활성(브레이크글라스) — 순수 RBAC 미적용 상태");
        }
    }

    /**
     * AUTH_ONLY OASIS 서비스 — 본인 데이터(메뉴/권한/즐겨찾기/기본 화면)라 RBAC 면제(인증만).
     * BFF {@code proxy.ts} 의 AUTH_ONLY_API_PREFIXES 와 동기화 (objId/action 소문자 prefix).
     * 미면제 시 비-SYSADMIN 의 메뉴/버튼 로딩이 403 으로 깨진다(secUser/secFavorite 는 grant 대상 아님).
     */
    private static final List<String> AUTH_ONLY_OBJ_ACTION_PREFIXES = List.of(
            "secuser/mymenus",          // myMenus, myMenusTree
            "secuser/mypermissions",
            "secuser/mybuttonendpoints",
            "secfavorite/search",
            "secfavorite/toggle",
            "secfavorite/addfolder",    // 사이드바 즐겨찾기 그룹 추가
            "secfavorite/deletefolder", // 사이드바 즐겨찾기 그룹 삭제
            "secfavorite/reorder",      // 사이드바 즐겨찾기 끌어 놓기 순서 저장 — 본인 행만 (2026-10-12)
            "secstartpgm/search",       // 포털 기본 화면 조회
            "secstartpgm/toggle",       // 탭 우클릭 기본 화면 등록/해제
            "secstartpgm/reorder",      // 사이드바 기본 화면 끌어 놓기 순서 저장 — 본인 행만 (2026-10-12)
            "secwidget/",               // 포털 홈 위젯 탭·배치(search/saveTab/deleteTab/reorderTabs/resetHome) — 본인 데이터 (2026-10-02)
            "secsrchdflt/",             // 조회 칸 사용자 기본값(search/savePage/resetPage) — 본인 데이터 (2026-10-07). BFF proxy.ts 와 동기화
            // 위젯 B·C·D 사용자용(스펙 2026-10-02-widget-admin-generic §5.1) — 관리자용 commWidgetMng 은 RBAC.
            "widgetdef/list",           // 위젯 정의 목록 + 부서 기준 「홈」 기본 배치
            "widgetdata/run",           // 쿼리 위젯 실행 — defId 만 받는다(요청 SQL 실행 금지)
            "widgetext/",               // 환율·날씨(서버 대리 호출·캐시)
            "widgetchat/",              // AI 챗봇(history/send/reset) — 본인 대화
            "aipanel/",                 // 포털 AI 채팅창(info/step) — 실제 허용은 AiPanelService 가 allowed-users 로 본다 (2026-12-03). BFF proxy.ts 와 동기화
            "widgetmemo/",              // 메모장 위젯 개인 메모(load/save) — 본인 메모 (스펙 §17.3, 2026-10-03)
            // 미디어 파일 내려받기(REST GET /api/mcm/widgetMedia/file/{fileId})는 4-segment 라 이 목록으로 맞출 수 없다 —
            // 메서드까지 보는 isAuthOnlyMediaFile 이 따로 판정한다.
            "ntfnotification/",        // 포털 알림 (list/unreadCount/markRead/markAllRead) — 본인 데이터
            // 조업 계산기 위젯(MDM ruleCalc, 2026-10-06) — RELEASED 룰의 입력 정의(view)·계산(execute). 룰 ID 는 위젯 정의 설정이 정한다. BFF proxy.ts 와 동기화.
            "rulecalc/view",
            "rulecalc/execute",
            "rulecalc/search",          // 룰·세트 ID 찾기(편집기용) — 읽기 전용, 2026-10-06
            "noticeboard/search",       // 포털 홈 공지 목록(mcm, 10-07 mls 에서 이전) — 서비스가 현재 사용자 역할로 게시 대상을 거른다 (2026-10-02)
            "screenusage/record",       // 포털 화면 사용 구간 기록 — 로그인 사용자 전원, 사용자·부서는 서버가 인증 정보로 채운다 (2026-10-02)
            // MDM 메타 캐시(2026-10-02, spec 2026-10-02-mdm-meta-cache-design §5.5) — cactus /api/{module}/mdmMeta/*. 3-segment 라 권한 데이터로
            // 맞출 수 없다(serviceId ""). 화면 메타는 로그인 사용자, 관리 action 은 MdmMetaController 가 SYSADMIN 을 다시 본다. BFF proxy.ts 와 동기화.
            "mdmmeta/"
    );

    static boolean isAuthOnly(PermKey k) {
        String oa = k.objId() + "/" + k.action(); // PermKey 필드는 이미 소문자
        for (String prefix : AUTH_ONLY_OBJ_ACTION_PREFIXES) {
            if (oa.startsWith(prefix)) return true;
        }
        return false;
    }

    /**
     * 미디어 위젯 파일 내려받기 REST — 로그인 사용자 누구나(스펙 2026-10-02-widget-admin-generic §5.1).
     * GET·HEAD 이고 URI 전체가 {@code /api/mcm/widgetMedia/file/{fileId}} 일 때만. fileId 는 서버가 만든 32자 소문자
     * 16진수({@code WidgetMediaStorage})라 그 밖 모양({@code ..}·{@code %2F}·{@code ;} 등)은 일반 RBAC 판정으로 간다.
     * BFF {@code proxy.ts} 의 authOnlyReadPatterns 와 동기화.
     */
    private static final Pattern AUTH_ONLY_MEDIA_FILE_URI =
            Pattern.compile("^/api/mcm/widgetMedia/file/[0-9a-f]{32}$");

    static boolean isAuthOnlyMediaFile(String method, String uri) {
        return ("GET".equals(method) || "HEAD".equals(method))
                && uri != null
                && AUTH_ONLY_MEDIA_FILE_URI.matcher(uri).matches();
    }

    /**
     * cactus 직접 실행 경로 — {@code /service/{serviceId}}·{@code /query/service/{serviceId}}·{@code /lov/service/{serviceId}}
     * (요청이 고른 BPMN 을 고정 action 으로 실행)와 {@code /query/{queryId}}·{@code /lov/query/{queryId}}(매퍼 statement 실행).
     * 앞에 운영 게이트웨이 모듈 접두({@code /{module}})가 붙을 수 있다. {@code /oasis/...} 는 serviceId 가 query·service 여도 제외.
     *
     * <p>PermKey 를 뽑지 못해 예전엔 "RBAC 대상 아님" 으로 통과했다(2026-10-07 보안 지적 — 로그인만 한 사용자가
     * {@code POST /service/codeEdit} 로 화면 권한 없이 execute). cactus-core 는 이 컨트롤러들을 기본으로 끄고
     * ({@code cactus.inbound.service-routes}·{@code query-routes}), 이 필터는 켜진 경우에도 권한·브레이크글라스와 무관하게 403.
     * 경로를 켜는 회차에서 이 자리를 권한키 판정으로 바꾼다(query-route 설계 §4 S2 — {@code /query/{objId}.{action}} →
     * {@code PermKey(module, "oasis", objId, action)}). BFF {@code proxy.ts} 의 denyPatterns 와 동기화.
     */
    private static final Pattern DIRECT_ROUTE_URI =
            Pattern.compile("^(?:/(?!oasis/)[^/]+)?/(?:service|query|lov/query|lov/service)(?:/.*)?$");

    /**
     * 원 경로와 디코드한 경로 중 하나라도 직접 실행 경로면 true. Spring MVC 는 조각을 디코드해 매핑하므로
     * {@code /%73ervice/codeEdit} 도 {@code /service/{serviceId}} 로 간다. 디코드할 수 없는 경로도 true(fail-closed).
     */
    static boolean isDirectRoute(String path) {
        if (path == null) return false;
        if (DIRECT_ROUTE_URI.matcher(path).matches()) return true;
        if (path.indexOf('%') < 0) return false;
        try {
            return DIRECT_ROUTE_URI.matcher(UriUtils.decode(path, StandardCharsets.UTF_8)).matches();
        } catch (IllegalArgumentException e) {
            return true;
        }
    }

    /** {@link UserPermCache} 가 만드는 권한키의 serviceId. */
    private static final String OASIS_SERVICE_ID = "oasis";

    /**
     * 3-segment 컨벤션 URL({@code /api/{module}/{objId}/{action}}, serviceId "")이 볼 권한키 — OASIS 와 같은
     * {@code PermKey(module, "oasis", objId, action)}. {@link UserPermCache} 는 "oasis" 키만 만들고 BFF {@code parseRbacKey}
     * 도 3-segment 를 같은 {@code module/objId/action} 키로 본다. 예: 미디어 올리기 REST
     * {@code POST /api/mcm/commWidgetMng/upload} → 위젯관리 화면의 {@code upload} 권한키. 그 밖 키는 null.
     */
    static PermKey oasisKeyForConvention(PermKey k) {
        if (!k.serviceId().isEmpty()) return null;
        return new PermKey(k.moduleId(), OASIS_SERVICE_ID, k.objId(), k.action());
    }

    /**
     * 문맥 경로를 뺀 경로의 권한키. 원래 URI 를 쓰면 문맥 경로가 있는 배포(WildFly {@code /mcm})에서 {@code /mcm/api/…}·
     * {@code /mcm/mcm/oasis/…} 의 키를 뽑지 못해 검사 없이 통과한다(2026-12-15 권한관리 검토 M2).
     * Spring MVC 는 조각을 디코드해 매핑하므로 {@code /%6fasis/…} 처럼 원래 글자로 못 뽑으면 디코드한 경로로 한 번 더 본다
     * (디코드할 수 없는 경로는 {@link #isDirectRoute} 가 먼저 막는다).
     */
    private PermKey permKeyOf(String path) {
        PermKey key = parsePath(path);
        if (key != null || path.indexOf('%') < 0) return key;
        return parsePath(UriUtils.decode(path, StandardCharsets.UTF_8));
    }

    private PermKey parsePath(String path) {
        PermKey key = PermKey.parseUrl(path);
        return key != null ? key : PermKey.parseBackendOasisUrl(path, oasisServiceGroup);
    }

    /**
     * ASYNC dispatch (예: Servlet 3.0+ 비동기 요청, OASIS BPMN executor 의 내부 dispatch) 시에는
     * 본 필터를 다시 실행하지 않는다. 본 필터가 chain 의 후미에 위치 (revokedToken 뒤) 한 상태에서
     * 후속 필터 또는 비즈니스 로직이 ASYNC re-dispatch 를 트리거하면 동일 chain 이 재진입되어
     * {@code EndpointPermissionFilter.doFilterInternal} 의 무한 재귀 → StackOverflowError 가 발생.
     * 인증/권한 검증은 최초 진입 시 1회면 충분하다.
     */
    @Override
    protected boolean shouldNotFilterAsyncDispatch() {
        return true;
    }

    /**
     * ERROR dispatch (예: {@code sendError} 후 컨테이너가 /error 로 재전달) 시에도 본 필터를 건너뛴다.
     * 본 필터 자신이 {@code sendError(SC_FORBIDDEN)} 으로 응답하면 컨테이너가 /error 페이지로
     * 재전달하면서 같은 SecurityFilterChain 을 다시 통과 → 재귀 위험.
     */
    @Override
    protected boolean shouldNotFilterErrorDispatch() {
        return true;
    }

    /** 같은 request 가 어떤 dispatch type 으로든 재진입할 때 본 filter 로직 중복 실행 차단. */
    private static final String ATTR_GUARD = "MCM_ENDPOINT_PERMISSION_FILTER_DONE";

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                     HttpServletResponse response,
                                     FilterChain filterChain) throws ServletException, IOException {
        if (Boolean.TRUE.equals(request.getAttribute(ATTR_GUARD))) {
            filterChain.doFilter(request, response);
            return;
        }
        request.setAttribute(ATTR_GUARD, Boolean.TRUE);

        // cactus 직접 실행 경로 — 인증·브레이크글라스·AUTH_ONLY 보다 먼저 거부(PermKey 로 판정할 수 없는 경로라 기본 거부).
        String path = request.getRequestURI().substring(request.getContextPath().length());
        if (isDirectRoute(path)) {
            log.info("[EndpointPermissionFilter] denied direct route uri={}", request.getRequestURI());
            response.sendError(HttpServletResponse.SC_FORBIDDEN, "Endpoint permission denied");
            return;
        }

        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean authenticated = auth != null && auth.isAuthenticated()
                && !"anonymousUser".equals(String.valueOf(auth.getPrincipal()));
        if (!authenticated) {
            filterChain.doFilter(request, response);
            return;
        }

        // 브레이크글라스 시에만 SYSADMIN 전면 통과 — 평시 SYSADMIN 도 아래 PermKey 멤버십 판정(백필 데이터 기반).
        if (sysadminFreepass
                && (securityIdentity.hasAuthority("ROLE_SYSADMIN")
                    || securityIdentity.hasAuthority("SYSADMIN"))) {
            filterChain.doFilter(request, response);
            return;
        }

        String uri = request.getRequestURI();
        String userId = securityIdentity.currentUserId();

        // AUTH_ONLY REST — 미디어 파일 내려받기(GET·HEAD + 정확한 모양만). PermKey 로는 4-segment 라 판정할 수 없다.
        if (isAuthOnlyMediaFile(request.getMethod(), path)) {
            filterChain.doFilter(request, response);
            return;
        }

        // PermKey 추출 — FE 컨벤션(/api/{module}/{objId}/{action}) 또는
        // BFF→BE OASIS 실제 경로(/oasis/{serviceId}/{action}, /{module}/oasis/{serviceId}/{action}).
        PermKey requested = permKeyOf(path);
        if (requested == null) {
            // RBAC 대상 ✗ (PermKey 추출 불가) — 통과
            filterChain.doFilter(request, response);
            return;
        }

        // AUTH_ONLY — 본인 데이터(IDOR 보호) OASIS 서비스는 RBAC 면제(인증만).
        if (isAuthOnly(requested)) {
            filterChain.doFilter(request, response);
            return;
        }

        Set<PermKey> userPerms = userPermCache.getPermissions(userId);
        PermKey conventionAsOasis = oasisKeyForConvention(requested);
        if (userPerms.contains(requested)
                || (conventionAsOasis != null && userPerms.contains(conventionAsOasis))) {
            filterChain.doFilter(request, response);
            return;
        }

        log.info("[EndpointPermissionFilter] denied user={} uri={} permKey={}",
                userId, uri, requested);
        response.sendError(HttpServletResponse.SC_FORBIDDEN, "Endpoint permission denied");
    }
}
