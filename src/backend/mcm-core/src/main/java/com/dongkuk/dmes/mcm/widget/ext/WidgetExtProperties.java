package com.dongkuk.dmes.mcm.widget.ext;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 환율 외부 정보 설정 — yml prefix {@code dmes.widget.ext}(스펙 2026-10-02-widget-admin-generic §8).
 * 날씨는 위젯이 직접 부르지 않고 수집 작업 값만 읽으므로(2026-10-09-weather-collect-design) 설정이 없다.
 *
 * <pre>{@code
 * dmes:
 *   widget:
 *     ext:
 *       enabled: true                 # false 면 외부 호출 없이 DB·캐시 값만(망 분리 환경)
 *       exchange:
 *         provider: frankfurter       # frankfurter(기본) · koreaexim(키가 있을 때만)
 *         frankfurter-base-url: https://api.frankfurter.dev/v1
 *         koreaexim-key: ""
 *         koreaexim-base-url: https://oapi.koreaexim.go.kr/site/program/financial/exchangeJSON
 *         user-fetch-limit: 10        # 사용자별 외부 호출을 일으키는 요청 수 상한(구간마다)
 *         user-fetch-window-sec: 600  # 위 상한의 구간(초)
 *         retry-after-fail-sec: 600   # 실패·빈 결과·오늘 값 없음 뒤 같은 통화·날짜를 다시 묻기까지(초)
 *         mdm-schema: MDMAPUSER       # 환율 위젯이 읽는 MDM 환율 마스터(TB_MDM_DATA_ITEM)의 스키마
 * }</pre>
 * 키 값은 로그에 남기지 않는다.
 */
@ConfigurationProperties(prefix = "dmes.widget.ext")
public class WidgetExtProperties {

    /** false 면 외부 HTTP 를 부르지 않는다. */
    private boolean enabled = true;

    private final Exchange exchange = new Exchange();

    private final Meeting meeting = new Meeting();

    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public Exchange getExchange() { return exchange; }
    public Meeting getMeeting() { return meeting; }

    /**
     * 최근 회의 위젯(또박또박 회의 API, 2026-12-15). <b>시험판</b> — 서버의 공용 토큰 하나로 정해 둔 프로젝트의 회의만 보인다.
     *
     * <p>TODO(회의 위젯 ②안): 사용자마다 자기 회의를 보게 바꾼다. 또박또박에서 그 회의의 협업자로 등록된 사용자만 보이게 하고,
     * 공용 토큰·{@link #projectId} 고정을 없앤다. {@link MeetingService} 머리 주석 참고.
     */
    public static class Meeting {

        /** 또박또박 주소(https 주소). 비우거나 토큰이 없으면 위젯은 「설정되지 않음」으로 답한다. */
        private String baseUrl = "";

        /** 또박또박 API 토큰(ddbk_…). 환경변수로만 넣는다. 로그·toString 에 남기지 않는다. */
        private String token = "";

        /** 보여 줄 또박또박 프로젝트 ID. 0 이하면 「설정되지 않음」. */
        private long projectId;

        /**
         * 자체 서명 인증서를 믿을 때 그 인증서의 SHA-256 지문(콜론·공백 무시, 대소문자 무시). 값이 있으면 이 지문의 인증서만 믿고
         * 주소 이름 검사는 하지 않는다(지문이 서버를 가린다). 비우면 JVM 기본 신뢰 저장소로 검사한다.
         */
        private String certSha256 = "";

        /** 목록 건수(기본 20, 1~50). */
        private int limit = 20;

        /** 목록·요약을 메모리에 두는 시간(초, 기본 120). 0 이하면 기본값. */
        private int cacheSec = 120;

        public String getBaseUrl() { return baseUrl; }
        public void setBaseUrl(String baseUrl) { this.baseUrl = baseUrl; }
        public String getToken() { return token; }
        public void setToken(String token) { this.token = token; }
        public long getProjectId() { return projectId; }
        public void setProjectId(long projectId) { this.projectId = projectId; }
        public String getCertSha256() { return certSha256; }
        public void setCertSha256(String certSha256) { this.certSha256 = certSha256; }
        public int getLimit() { return limit; }
        public void setLimit(int limit) { this.limit = limit; }
        public int getCacheSec() { return cacheSec; }
        public void setCacheSec(int cacheSec) { this.cacheSec = cacheSec; }

        @Override
        public String toString() {
            return "Meeting{baseUrl=" + baseUrl + ", token=" + (token == null || token.isBlank() ? "없음" : "설정됨")
                    + ", projectId=" + projectId + ", certSha256=" + (certSha256 == null || certSha256.isBlank() ? "없음" : "설정됨")
                    + ", limit=" + limit + ", cacheSec=" + cacheSec + "}";
        }
    }

    /** 환율 제공자 설정. */
    public static class Exchange {

        /** {@code frankfurter}(기본) 또는 {@code koreaexim}. koreaexim 은 키가 있을 때만 쓴다. */
        private String provider = FrankfurterProvider.ID;

        private String frankfurterBaseUrl = "https://api.frankfurter.dev/v1";

        /** 한국수출입은행 인증키. 비면 koreaexim 을 고를 수 없다. */
        private String koreaeximKey = "";

        private String koreaeximBaseUrl = "https://oapi.koreaexim.go.kr/site/program/financial/exchangeJSON";

        /** 사용자별로 외부 호출을 일으키는 요청 수 상한(구간마다, 기본 10). DB 값만으로 답하는 요청은 세지 않는다. 0 이하면 기본값. */
        private int userFetchLimit = 10;

        /** {@link #userFetchLimit} 의 구간(초, 기본 600 = 10분). 0 이하면 기본값. */
        private int userFetchWindowSec = 600;

        /**
         * 같은 (제공자, 통화, 날짜)를 다시 묻기까지 기다리는 시간(초, 기본 600 = 10분) — 호출 실패·일부만 받음, 그리고 오늘 날짜 값이 아직
         * 없을 때(고시 전). 제공자가 답했는데 지난 날짜 값이 없으면(휴일) 그날은 끝까지 다시 묻지 않는다. 0 이하면 기본값.
         */
        private int retryAfterFailSec = 600;

        /**
         * 환율 위젯이 읽는 MDM 환율 마스터({@code TB_MDM_DATA_ITEM}, 마스터 {@code FX_RATE})의 스키마 이름(기본 {@code MDMAPUSER}).
         * 영문 대문자로 시작하는 대문자·숫자·밑줄 30자 이내여야 한다({@link FxMasterReader}).
         */
        private String mdmSchema = "MDMAPUSER";

        public String getProvider() { return provider; }
        public void setProvider(String provider) { this.provider = provider; }
        public String getFrankfurterBaseUrl() { return frankfurterBaseUrl; }
        public void setFrankfurterBaseUrl(String frankfurterBaseUrl) { this.frankfurterBaseUrl = frankfurterBaseUrl; }
        public String getKoreaeximKey() { return koreaeximKey; }
        public void setKoreaeximKey(String koreaeximKey) { this.koreaeximKey = koreaeximKey; }
        public String getKoreaeximBaseUrl() { return koreaeximBaseUrl; }
        public void setKoreaeximBaseUrl(String koreaeximBaseUrl) { this.koreaeximBaseUrl = koreaeximBaseUrl; }
        public int getUserFetchLimit() { return userFetchLimit; }
        public void setUserFetchLimit(int userFetchLimit) { this.userFetchLimit = userFetchLimit; }
        public int getUserFetchWindowSec() { return userFetchWindowSec; }
        public void setUserFetchWindowSec(int userFetchWindowSec) { this.userFetchWindowSec = userFetchWindowSec; }
        public int getRetryAfterFailSec() { return retryAfterFailSec; }
        public void setRetryAfterFailSec(int retryAfterFailSec) { this.retryAfterFailSec = retryAfterFailSec; }
        public String getMdmSchema() { return mdmSchema; }
        public void setMdmSchema(String mdmSchema) { this.mdmSchema = mdmSchema; }
    }
}
