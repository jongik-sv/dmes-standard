package com.dongkuk.dmes.mcm.domain.security.controller;

import com.dongkuk.dmes.cactus.common.ApiResponse;
import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.common.ErrorCode;
import com.dongkuk.dmes.cactus.security.auth.AuthService;
import com.dongkuk.dmes.cactus.security.auth.PasswordEncoder;
import com.dongkuk.dmes.cactus.security.auth.LoginRequest;
import com.dongkuk.dmes.cactus.security.auth.RefreshRequest;
import com.dongkuk.dmes.cactus.security.auth.SecUser;
import com.dongkuk.dmes.cactus.security.auth.SecUserRepository;
import com.dongkuk.dmes.mcm.audit.entity.LoginLog;
import com.dongkuk.dmes.mcm.audit.entity.RevokedToken;
import com.dongkuk.dmes.mcm.audit.repository.LoginLogRepository;
import com.dongkuk.dmes.mcm.audit.repository.RevokedTokenRepository;
import com.dongkuk.dmes.mcm.domain.security.service.McmSecUserRepository;
import com.dongkuk.dmes.mcm.entity.SecUserPwdHis;
import com.dongkuk.dmes.mcm.repository.SecUserPwdHisRepository;
import com.dongkuk.dmes.mcm.security.account.McmAccount;
import com.dongkuk.dmes.mcm.security.endpoint.UserPermCache;
import com.dongkuk.dmes.mcm.security.password.PasswordPolicyEvaluator;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import javax.crypto.SecretKey;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * 프론트엔드 전용 인증 엔드포인트.
 * cactus-core 의 default AuthController 와 별도로 /api/auth/* 경로 제공.
 *
 * <p>갭 #14 (로그인 이력) — login/refresh/logout 시 mcm-core 의 LoginLogRepository 에 기록.
 * cactus-core AuthService 에 hook 을 추가하지 않고 컨트롤러 레벨에서 처리하여 cactus 비변경.
 */
@RestController
@RequestMapping("/api/auth")
public class McmAuthController {

    private final AuthService authService;
    private final LoginLogRepository loginLogRepository;
    private final SecUserRepository secUserRepository;
    private final PasswordPolicyEvaluator passwordPolicyEvaluator;
    private final RevokedTokenRepository revokedTokenRepository;
    private final UserPermCache userPermCache;
    private final SecretKey jwtSigningKey;
    private final PasswordEncoder passwordEncoder;
    private final McmSecUserRepository mcmSecUserRepository;
    private final SecUserPwdHisRepository pwdHisRepository;

    public McmAuthController(AuthService authService,
                             LoginLogRepository loginLogRepository,
                             SecUserRepository secUserRepository,
                             PasswordPolicyEvaluator passwordPolicyEvaluator,
                             RevokedTokenRepository revokedTokenRepository,
                             UserPermCache userPermCache,
                             PasswordEncoder passwordEncoder,
                             McmSecUserRepository mcmSecUserRepository,
                             SecUserPwdHisRepository pwdHisRepository,
                             @Value("${cactus.jwt.secret}") String jwtSecret) {
        this.authService = authService;
        this.loginLogRepository = loginLogRepository;
        this.secUserRepository = secUserRepository;
        this.passwordPolicyEvaluator = passwordPolicyEvaluator;
        this.revokedTokenRepository = revokedTokenRepository;
        this.userPermCache = userPermCache;
        this.passwordEncoder = passwordEncoder;
        this.mcmSecUserRepository = mcmSecUserRepository;
        this.pwdHisRepository = pwdHisRepository;
        this.jwtSigningKey = Keys.hmacShaKeyFor(Decoders.BASE64.decode(jwtSecret));
    }

    @PostMapping("/login")
    public ApiResponse<?> login(@RequestBody LoginRequest request, HttpServletRequest httpRequest) {
        try {
            // 가변 복사본 — permKeys / passwordExpired 등 응답 메타를 단일 map 에 누적.
            // 2026-10-07 oracle-1007 — 로컬 SQLite 잠금 교착 재시도(SqliteBusyRetry)는 Oracle 전환으로 archive 했다.
            Map<String, Object> result = new LinkedHashMap<>(authService.login(request));
            recordLoginEvent(request.userId(), "LOGIN_SUCCESS", httpRequest);

            // RBAC-PATH-CONVENTION §5.2 — 로그인 직후 PermKey 캐시 빌드 (eager).
            // 이후 요청은 EndpointPermissionFilter 가 O(1) lookup. 실패해도 lazy 재로드 가능하므로 swallow.
            try {
                userPermCache.loadAndCache(request.userId());
            } catch (Exception ignore) {
                // 캐시 빌드 실패가 로그인 자체를 막지 않게.
            }

            // BFF RBAC (방식 T) — 로그인 응답에 권한키 배열 적재. FE 가 NextAuth token.perms 로 저장하고
            // BFF proxy.ts 가 URL→키 멤버십 검증에 사용. SYSADMIN 은 ["*"]. 실패해도 로그인 막지 않음.
            try {
                result.put("permKeys", userPermCache.toKeyStrings(request.userId()));
            } catch (Exception ignore) {
                // permKeys 빌드 실패는 BE EndpointPermissionFilter 백스톱이 커버.
            }

            // 갭 #9 — 비밀번호 사용 기간은 2026-11-28 부터 McmAuthService.login 이 토큰 전에 판정한다
            // (만료 = PASSWORD_EXPIRED, 7일 안 = 응답 passwordExpiresInDays). 여기서 더 붙이지 않는다.
            return ApiResponse.ok(result);
        } catch (BusinessException ex) {
            recordLoginEvent(request.userId(), "LOGIN_FAIL", httpRequest);
            throw ex;
        }
    }

    @PostMapping("/refresh")
    public ApiResponse<?> refresh(@RequestBody RefreshRequest request) {
        Map<String, Object> result = authService.refresh(request.refreshToken());
        return ApiResponse.ok(result);
    }

    /**
     * PATCH /api/auth/change-password — 본인 비밀번호 변경.
     *
     * <p>프런트 계약: {@code m-mcm/app/api/auth/password/route.ts} 의 PATCH 가 이 경로로
     * 프록시하고, {@code shared/auth/PasswordChangeModal} 가
     * {@code {email, currentPassword, newPassword, confirmPassword}} 를 보낸다.
     * 화면은 로그인 폼의 "비밀번호 변경" 링크에서 호출하므로 JWT 를 갖고 있지 않다 —
     * 그래서 {@code /api/auth/**} permitAll 에 머물고, 신원 확인은 "기존 비밀번호" 로만 한다.
     *
     * <p>IDOR 방지를 위해 body 의 userId 를 신뢰하지 않는다. 존재하는 계정인지 먼저 대조하고,
     * 실제 변경은 그 계정의 저장된 해시와 {@code currentPassword} 가 일치할 때만 수행한다.
     * 계정 없음/잠김/기존 비밀번호 불일치를 구분하지 않고 같은 401 을 돌려줘야 계정 존재 여부가
     * 새지 않는다.
     *
     * <p>응답 형식 주의 — 실패 사유는 {@link ApiResponse} 의 최상위 {@code message} /
     * {@code errorCode} 에 실린다. BFF route.ts 가 이를 {@code error:{code,message}} 로
     * 변환해 화면에 전달한다.
     */
    @PatchMapping("/change-password")
    public ResponseEntity<?> changePassword(@RequestBody Map<String, Object> request, HttpServletRequest httpRequest) {
        String userId = asString(request.get("email"));
        String currentPassword = asString(request.get("currentPassword"));
        String newPassword = asString(request.get("newPassword"));
        String confirmPassword = asString(request.get("confirmPassword"));

        if (userId == null || userId.isBlank()) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, "아이디를 입력해주세요.");
        }
        if (currentPassword == null || currentPassword.isBlank()) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, "기존 비밀번호를 입력해주세요.");
        }
        if (newPassword == null || newPassword.isBlank()) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, "새 비밀번호를 입력해주세요.");
        }
        if (confirmPassword != null && !confirmPassword.equals(newPassword)) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, "새 비밀번호가 일치하지 않습니다.");
        }
        if (currentPassword.equals(newPassword)) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, "새 비밀번호는 기존 비밀번호와 달라야 합니다.");
        }

        McmAccount acc = mcmSecUserRepository.findAccount(userId).orElse(null);
        // 잠금·비활성·퇴직·기한 밖은 계정 존재 여부가 새지 않게 「기존 비밀번호 불일치」와 같은 401 로 돌려준다.
        // 임시 비밀번호 만료만 따로 알린다 — 기존(임시) 비밀번호가 맞은 사람에게만 보인다.
        boolean passwordOk = acc != null && acc.userEncPwd() != null
                && passwordEncoder.matches(currentPassword, acc.userEncPwd());
        boolean accountUsable = passwordOk
                && !acc.locked()
                && !acc.state(LocalDate.now()).cutsSession();
        if (!accountUsable) {
            if (acc != null) recordLoginEvent(userId, "LOGIN_FAIL", httpRequest);
            throw new BusinessException(ErrorCode.AUTH_FAILED, "기존 비밀번호가 올바르지 않습니다.");
        }
        if (acc.tempPassword() && acc.tempPwdExpirationDate() != null
                && java.time.LocalDateTime.now().isAfter(acc.tempPwdExpirationDate())) {
            throw new BusinessException(ErrorCode.TEMP_PASSWORD_EXPIRED);
        }

        // 갭 #9 — 정책 검증(최소 길이 · 영문/숫자 · 임시 비밀번호 금지 · 최근 N개 재사용 금지). PasswordPolicyEvaluator 는 mcm-core
        // BusinessException 을 던지는데 전역 핸들러는 cactus 쪽만 잡으므로(그러면 500 으로 새고
        // 사유가 S999 로 뭉개진다) 메시지를 물려받아 cactus 예외로 다시 던진다.
        try {
            passwordPolicyEvaluator.validate(newPassword, userId);
        } catch (com.dongkuk.dmes.mcm.common.exception.BusinessException ex) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, ex.getMessage());
        }

        // McmSecUserRepository 는 JpaRepository#save 가 미구현 stub 이라 네이티브 UPDATE 로 쓴다.
        // 반영 0 이면 PWD 행이 없던 계정이므로 INSERT 로 이어 붙인다. 마지막 변경일 = 지금, 임시 만료일 = 빈칸.
        String hashed = passwordEncoder.encode(newPassword);
        if (mcmSecUserRepository.updatePassword(userId, hashed) == 0) {
            mcmSecUserRepository.insertPassword(userId, hashed);
        }
        // 비밀번호 이력 — 재사용 금지 비교와 변경 시각·접속 IP 기록(시안 「남는 위험」)
        try {
            pwdHisRepository.save(new SecUserPwdHis(userId, java.time.LocalDateTime.now(), hashed,
                    SecUserPwdHis.TP_SELF, httpRequest != null ? httpRequest.getRemoteAddr() : null));
        } catch (RuntimeException ex) {
            // 이력 실패가 변경을 되돌리지 않게 한다 — 다음 변경의 재사용 비교에서 이번 값만 빠진다
            org.slf4j.LoggerFactory.getLogger(McmAuthController.class)
                    .warn("[change-password] 비밀번호 이력을 남기지 못했다 — user={} : {}", userId, ex.getMessage());
        }

        try { userPermCache.invalidate(userId); } catch (Exception ignore) {}

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("userId", userId);
        out.put("changed", true);
        return ResponseEntity.ok(ApiResponse.ok(out));
    }

    /**
     * 로그아웃. BFF(NextAuth signOut 이벤트)가 사용자 BE 토큰을 Authorization 에 실어 부른다(2026-12-10 연결).
     *
     * <p>사용자 ID 는 서명을 확인한 토큰의 sub 를 먼저 쓴다. 이 경로는 인증 필터를 건너뛰므로 본문 userId 만
     * 믿으면 남의 LOGOUT 이력을 만들거나 권한 캐시를 비울 수 있다. 세션(30일)이 BE 토큰(8시간)보다 길어
     * 로그아웃 때 토큰이 만료돼 있는 일이 흔하다 — 만료 토큰도 서명은 확인됐으므로 sub 를 쓰고, 회수는 하지 않는다
     * (만료 토큰은 이미 거절된다). 토큰이 없거나 서명이 틀리면 아무것도 남기지 않는다 — 본문 userId 는 쓰지 않는다
     * (BFF 는 항상 토큰을 싣는다. 본문 userId 만으로 LOGOUT 이력이 남던 구멍을 실측으로 확인해 막았다).
     */
    @PostMapping("/logout")
    public ApiResponse<?> logout(@RequestBody(required = false) Map<String, Object> request,
                                 HttpServletRequest httpRequest) {
        LogoutToken logoutToken = readLogoutToken(httpRequest);
        String userId = logoutToken != null ? logoutToken.claims().getSubject() : null;
        if (userId != null) {
            authService.logout(userId);
            recordLoginEvent(userId, "LOGOUT", httpRequest);
            try { userPermCache.invalidate(userId); } catch (Exception ignore) {}
        }

        // 갭 #12 — 아직 유효한 access 토큰의 jti 를 RevokedToken 에 적재
        if (logoutToken != null && !logoutToken.expired()) {
            revokeAccessToken(userId, logoutToken.claims());
        }

        return ApiResponse.ok(Map.of("ok", true));
    }

    /** 로그아웃 요청의 Bearer 토큰. 서명이 확인된 것만 담는다. expired = 만료됐지만 서명은 맞음. */
    record LogoutToken(Claims claims, boolean expired) {}

    /** Authorization 헤더의 Bearer 토큰을 서명 확인해 읽는다. 없거나 서명이 틀리면 null. */
    LogoutToken readLogoutToken(HttpServletRequest httpRequest) {
        String header = httpRequest != null ? httpRequest.getHeader("Authorization") : null;
        if (header == null || !header.startsWith("Bearer ")) return null;
        String token = header.substring(7);
        try {
            Claims claims = Jwts.parser()
                    .verifyWith(jwtSigningKey)
                    .build()
                    .parseSignedClaims(token)
                    .getPayload();
            return new LogoutToken(claims, false);
        } catch (ExpiredJwtException e) {
            // jjwt 는 서명을 확인한 뒤 만료를 검사하므로 여기 claims 는 믿을 수 있다.
            return new LogoutToken(e.getClaims(), true);
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * 토큰 jti / exp 를 RevokedToken 에 적재. 이후 같은 jti 의 요청은 RevokedTokenFilter 가 401 처리.
     * 실패 시 swallow (로그아웃 자체를 막지 않음).
     */
    private void revokeAccessToken(String userId, Claims claims) {
        try {
            String jti = claims.getId();
            Instant exp = claims.getExpiration() != null ? claims.getExpiration().toInstant() : null;
            if (jti == null || jti.isBlank()) return;

            if (revokedTokenRepository.findById(jti).isEmpty()) {
                RevokedToken rt = new RevokedToken();
                rt.setJti(jti);
                rt.setUserId(userId);
                rt.setRevokedAt(Instant.now());
                rt.setExpiresAt(exp);
                revokedTokenRepository.save(rt);
            }
        } catch (Exception ignore) {
            // 회수 실패가 로그아웃을 막지 않도록 swallow
        }
    }

    /**
     * 요청 파라미터를 문자열로 정규화. 숫자·boolean 이 섞여 온 채로 비교하지 않도록 한 곳에서 처리한다.
     */
    private static String asString(Object value) {
        if (value == null) return null;
        String s = String.valueOf(value);
        return s.isEmpty() ? null : s;
    }

    private void recordLoginEvent(String userId, String eventType, HttpServletRequest httpRequest) {
        try {
            LoginLog log = new LoginLog();
            log.setLogId(UUID.randomUUID().toString());
            log.setUserId(userId);
            log.setEventType(eventType);
            log.setClientIp(httpRequest != null ? httpRequest.getRemoteAddr() : null);
            log.setUserAgent(httpRequest != null ? httpRequest.getHeader("User-Agent") : null);
            log.setOccurredAt(Instant.now());
            loginLogRepository.save(log);
        } catch (Exception ignore) {
            // 감사 로그 실패가 인증 흐름을 막지 않도록
        }
    }
}
