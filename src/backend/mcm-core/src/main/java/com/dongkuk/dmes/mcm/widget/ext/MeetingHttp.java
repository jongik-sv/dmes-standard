package com.dongkuk.dmes.mcm.widget.ext;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.HexFormat;
import java.util.Locale;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * 또박또박 회의 API GET 호출 — {@code Authorization: Bearer <토큰>}, 연결 3초·읽기 5초.
 *
 * <p>사내 또박또박 서버는 자체 서명 인증서(주체가 IP, 대체 이름 없음)를 쓴다. JDK HttpClient 는 IP 주소의 이름 검사를 끌 수
 * 없어(전역 속성뿐) 연결마다 신뢰·이름 검사를 정할 수 있는 {@link HttpsURLConnection} 을 쓴다. {@code certSha256} 이 있으면
 * 서버 인증서(맨 앞 한 장)의 SHA-256 지문이 같을 때만 믿고 이름 검사는 건너뛴다(지문이 서버를 가린다). 없으면 JVM 기본 검사.
 *
 * <p>오류 메시지에 토큰·응답 본문을 넣지 않는다.
 */
class MeetingHttp implements MeetingService.Fetcher {

    static final int CONNECT_TIMEOUT_MS = 3_000;
    static final int READ_TIMEOUT_MS = 5_000;

    private static final ObjectMapper JSON = new ObjectMapper();

    private final String baseUrl;
    private final String token;
    private final SSLSocketFactory pinnedFactory;

    MeetingHttp(String baseUrl, String token, String certSha256) {
        this.baseUrl = stripSlash(baseUrl);
        this.token = token;
        this.pinnedFactory = certSha256 == null || certSha256.isBlank() ? null : pinnedFactory(normalizeFingerprint(certSha256));
    }

    @Override
    public JsonNode get(String pathAndQuery) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) URI.create(baseUrl + pathAndQuery).toURL().openConnection();
            if (conn instanceof HttpsURLConnection https && pinnedFactory != null) {
                https.setSSLSocketFactory(pinnedFactory);
                https.setHostnameVerifier((host, session) -> true);
            }
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("Authorization", "Bearer " + token);
            conn.setRequestProperty("Accept", "application/json");
            int code = conn.getResponseCode();
            if (code == 404) return null;
            if (code != 200) throw new WidgetExtException("회의 API 요청 실패: HTTP " + code);
            try (InputStream in = conn.getInputStream()) {
                return JSON.readTree(in);
            }
        } catch (WidgetExtException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            throw new WidgetExtException("회의 API 요청 실패: " + e.getClass().getSimpleName());
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    static String normalizeFingerprint(String raw) {
        String hex = raw.replaceAll("[:\\s]", "").toLowerCase(Locale.ROOT);
        if (!hex.matches("[0-9a-f]{64}")) {
            throw new IllegalArgumentException("dmes.widget.ext.meeting.cert-sha256 은 SHA-256 지문(16진 64자)이어야 합니다.");
        }
        return hex;
    }

    static String fingerprint(X509Certificate cert) throws CertificateException {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(cert.getEncoded()));
        } catch (GeneralSecurityException e) {
            throw new CertificateException("지문을 계산하지 못했습니다.");
        }
    }

    private static SSLSocketFactory pinnedFactory(String expected) {
        X509TrustManager pin = new X509TrustManager() {
            @Override
            public void checkClientTrusted(X509Certificate[] chain, String authType) throws CertificateException {
                throw new CertificateException("클라이언트 인증서는 받지 않습니다.");
            }

            @Override
            public void checkServerTrusted(X509Certificate[] chain, String authType) throws CertificateException {
                if (chain == null || chain.length == 0 || !expected.equals(fingerprint(chain[0]))) {
                    throw new CertificateException("회의 서버 인증서 지문이 설정과 다릅니다.");
                }
                chain[0].checkValidity();
            }

            @Override
            public X509Certificate[] getAcceptedIssuers() {
                return new X509Certificate[0];
            }
        };
        try {
            SSLContext ctx = SSLContext.getInstance("TLS");
            ctx.init(null, new TrustManager[] {pin}, null);
            return ctx.getSocketFactory();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("TLS 를 준비하지 못했습니다.", e);
        }
    }

    private static String stripSlash(String url) {
        String u = url == null ? "" : url.trim();
        while (u.endsWith("/")) u = u.substring(0, u.length() - 1);
        return u;
    }
}
