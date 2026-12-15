package com.dongkuk.dmes.mcm.widget.ext;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.widget.ext.dto.WidgetExtMeetingRequest;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.LongSupplier;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

/**
 * 최근 회의 위젯 — OASIS {@code widgetExt} 의 {@code meetings}·{@code meetingSummary}(AUTH_ONLY, 2026-12-15).
 * 또박또박 회의 API 를 서버가 대신 불러 목록과 요약(마크다운)을 돌려준다. 토큰은 브라우저로 가지 않는다.
 *
 * <p><b>시험판(①안)</b> — 서버 설정의 공용 토큰 하나({@code dmes.widget.ext.meeting.token})로 정해 둔 프로젝트
 * ({@code project-id})의 최근 회의를 로그인한 모든 사용자에게 똑같이 보인다. 요약은 그 목록에 있는 회의만 내준다
 * (다른 프로젝트·개인 회의 ID 를 넣어도 받지 않는다).
 *
 * <p>TODO(회의 위젯 ②안 — 사용자별 협업자 기준으로 바꿀 것): 원래 안은 사용자마다 자기 회의를 보는 것이다.
 * 또박또박에서 그 회의의 <b>협업자로 등록된 사용자만</b> 그 회의를 보게 한다. 바꿀 때 할 일:
 * <ol>
 *   <li>공용 토큰·프로젝트 고정을 없앤다. 현재 사용자(인증 컨텍스트)를 또박또박 사용자와 맞추는 방법을 정한다
 *       (사용자별 토큰 등록, 또는 또박또박이 사번으로 협업자 회의를 돌려주는 API).</li>
 *   <li>캐시를 사용자별로 나눈다(지금은 모두가 같은 목록이라 하나만 둔다).</li>
 *   <li>요약 허용 판정을 「공용 목록에 있음」 에서 「그 사용자가 협업자」 로 바꾼다.</li>
 * </ol>
 *
 * <p>응답 모양:
 * <ul>
 *   <li>{@code meetings} → {@code {list: [{id, title, status, createdAt}]}} (+ {@code stale}: 호출 실패로 지난 목록,
 *       {@code unavailable}: 호출 실패에 지난 목록도 없음, {@code disabled}: 설정 없음).</li>
 *   <li>{@code meetingSummary} → {@code {id, title, summaryType, markdown}} (+ {@code empty}: 요약 없음,
 *       {@code notFound}: 목록에 없는 회의, {@code unavailable}·{@code disabled}).</li>
 * </ul>
 * {@code @Transactional} 을 붙이지 않는다.
 */
@Service("widgetMeetingService")
public class MeetingService {

    private static final Logger log = LoggerFactory.getLogger(MeetingService.class);

    /** 또박또박 요약의 근거 표시(⟦t:382570/s:화자 7⟧) — 위젯에는 보이지 않게 지운다. */
    static final Pattern CITATION = Pattern.compile("[ \\t]*⟦[^⟧]*⟧");
    static final int LIMIT_MAX = 50;
    static final int SUMMARY_CACHE_MAX = 50;
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final DateTimeFormatter LOCAL = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    /** 또박또박 GET. 404 면 null, 그 밖의 실패는 {@link WidgetExtException}. */
    interface Fetcher {
        JsonNode get(String pathAndQuery);
    }

    private final WidgetExtProperties.Meeting cfg;
    private final Fetcher fetcher;
    private final LongSupplier nowMillis;

    private final Object lock = new Object();
    private List<Map<String, Object>> cachedList;
    private long cachedListAt;
    private final Map<Long, Cached> summaries = new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<Long, Cached> eldest) {
            return size() > SUMMARY_CACHE_MAX;
        }
    };

    private record Cached(Map<String, Object> value, long at) {}

    @Autowired
    public MeetingService(WidgetExtProperties props) {
        this(props.getMeeting(), configured(props.getMeeting())
                ? new MeetingHttp(props.getMeeting().getBaseUrl(), props.getMeeting().getToken(), props.getMeeting().getCertSha256())
                : null, System::currentTimeMillis);
    }

    MeetingService(WidgetExtProperties.Meeting cfg, Fetcher fetcher, LongSupplier nowMillis) {
        this.cfg = cfg;
        this.fetcher = fetcher;
        this.nowMillis = nowMillis;
    }

    static boolean configured(WidgetExtProperties.Meeting m) {
        return m != null && notBlank(m.getBaseUrl()) && notBlank(m.getToken()) && m.getProjectId() > 0;
    }

    /** 정해 둔 프로젝트의 최근 회의(만든 시각 최신순). */
    public Map<String, Object> meetings() {
        if (fetcher == null) return Map.of("list", List.of(), "disabled", true);
        Map<String, Object> out = new LinkedHashMap<>();
        synchronized (lock) {
            long now = nowMillis.getAsLong();
            if (cachedList != null && now - cachedListAt < cacheMillis()) {
                out.put("list", cachedList);
                return out;
            }
            try {
                cachedList = fetchList();
                cachedListAt = now;
                out.put("list", cachedList);
            } catch (WidgetExtException e) {
                log.warn("[widgetExt] 회의 목록을 받지 못했다: {}", e.getMessage());
                out.put("list", cachedList == null ? List.of() : cachedList);
                out.put(cachedList == null ? "unavailable" : "stale", true);
            }
        }
        return out;
    }

    /** 목록에 있는 회의 한 건의 요약(마크다운, 근거 표시 지움). */
    public Map<String, Object> meetingSummary(WidgetExtMeetingRequest request) {
        long id = parseId(request == null ? null : request.getMeetingId());
        if (fetcher == null) return Map.of("id", id, "disabled", true);
        Map<String, Object> row = findInList(id);
        if (row == null) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("id", id);
            out.put("notFound", true);
            return out;
        }
        long now = nowMillis.getAsLong();
        synchronized (lock) {
            Cached c = summaries.get(id);
            if (c != null && now - c.at() < cacheMillis()) return c.value();
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", id);
        out.put("title", row.get("title"));
        try {
            JsonNode res = fetcher.get("/api/ext/v1/meetings/" + id + "/summary");
            JsonNode s = res == null ? null : res.path("summary");
            String md = s == null ? "" : s.path("notes_markdown").asText("");
            out.put("summaryType", s == null ? null : s.path("summary_type").asText(null));
            out.put("markdown", stripCitations(md));
            if (md.isBlank()) out.put("empty", true);
        } catch (WidgetExtException e) {
            log.warn("[widgetExt] 회의 요약을 받지 못했다(id={}): {}", id, e.getMessage());
            synchronized (lock) {
                Cached c = summaries.get(id);
                if (c != null) {
                    Map<String, Object> stale = new LinkedHashMap<>(c.value());
                    stale.put("stale", true);
                    return stale;
                }
            }
            out.put("unavailable", true);
            return out;
        }
        synchronized (lock) {
            summaries.put(id, new Cached(out, now));
        }
        return out;
    }

    private List<Map<String, Object>> fetchList() {
        int limit = Math.max(1, Math.min(LIMIT_MAX, cfg.getLimit() <= 0 ? 20 : cfg.getLimit()));
        JsonNode res = fetcher.get("/api/ext/v1/meetings?project_id=" + cfg.getProjectId() + "&page=1&per_page=" + limit);
        if (res == null) throw new WidgetExtException("회의 목록이 없습니다(프로젝트 확인).");
        List<Map<String, Object>> list = new ArrayList<>();
        for (JsonNode m : res.path("meetings")) {
            if (!m.path("id").canConvertToLong()) continue;
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", m.path("id").asLong());
            row.put("title", m.path("title").asText(""));
            row.put("status", m.path("status").asText(""));
            row.put("createdAt", toLocal(m.path("created_at").asText("")));
            list.add(row);
        }
        return List.copyOf(list);
    }

    private Map<String, Object> findInList(long id) {
        Object list = meetings().get("list");
        if (!(list instanceof List<?> rows)) return null;
        for (Object o : rows) {
            if (o instanceof Map<?, ?> m && Long.valueOf(id).equals(m.get("id"))) {
                @SuppressWarnings("unchecked")
                Map<String, Object> row = (Map<String, Object>) m;
                return row;
            }
        }
        return null;
    }

    static String stripCitations(String md) {
        return md == null ? "" : CITATION.matcher(md).replaceAll("");
    }

    static String toLocal(String iso) {
        if (iso == null || iso.isBlank()) return "";
        try {
            return LOCAL.format(Instant.parse(iso).atZone(SEOUL));
        } catch (DateTimeParseException e) {
            return iso;
        }
    }

    static long parseId(Object raw) {
        String s = raw == null ? "" : raw.toString().trim();
        if (s.endsWith(".0")) s = s.substring(0, s.length() - 2); // Gson 숫자(171.0)
        if (!s.matches("[1-9][0-9]{0,17}")) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, "회의 번호가 올바르지 않습니다.");
        }
        return Long.parseLong(s);
    }

    private long cacheMillis() {
        return (cfg.getCacheSec() <= 0 ? 120L : cfg.getCacheSec()) * 1000L;
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }
}
