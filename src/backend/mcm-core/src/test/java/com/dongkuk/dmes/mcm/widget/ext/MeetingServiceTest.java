package com.dongkuk.dmes.mcm.widget.ext;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.widget.ext.dto.WidgetExtMeetingRequest;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;

class MeetingServiceTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final Map<String, String> answers = new HashMap<>();
    private final List<String> calls = new ArrayList<>();
    private boolean fail;
    private final AtomicLong now = new AtomicLong(1_000_000);

    private MeetingService.Fetcher fetcher() {
        return path -> {
            calls.add(path);
            if (fail) throw new WidgetExtException("회의 API 요청 실패: HTTP 500");
            String body = answers.get(path);
            try {
                return body == null ? null : JSON.readTree(body);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        };
    }

    private MeetingService service() {
        WidgetExtProperties.Meeting cfg = new WidgetExtProperties.Meeting();
        cfg.setBaseUrl("https://ddobak");
        cfg.setToken("ddbk_x");
        cfg.setProjectId(37);
        cfg.setLimit(5);
        return new MeetingService(cfg, fetcher(), now::get);
    }

    private static final String LIST = "/api/ext/v1/meetings?project_id=37&page=1&per_page=5";

    private void givenList() {
        answers.put(LIST, """
                {"meetings":[{"id":313,"title":"등외품","status":"completed","created_at":"2026-12-11T03:29:21Z"},
                             {"id":312,"title":"보고 리뷰","status":"recording","created_at":"2026-12-09T23:04:22Z"}],
                 "meta":{"page":1}}""");
    }

    private static WidgetExtMeetingRequest req(Object id) {
        WidgetExtMeetingRequest r = new WidgetExtMeetingRequest();
        r.setMeetingId(id);
        return r;
    }

    @Test
    void 설정이_없으면_disabled() {
        WidgetExtProperties.Meeting cfg = new WidgetExtProperties.Meeting();
        assertThat(MeetingService.configured(cfg)).isFalse();
        MeetingService s = new MeetingService(cfg, null, now::get);
        assertThat(s.meetings()).containsEntry("disabled", true);
        assertThat(s.meetingSummary(req(1))).containsEntry("disabled", true);
    }

    @Test
    @SuppressWarnings("unchecked")
    void 목록은_프로젝트로_묻고_서울_시각으로_바꾸고_캐시한다() {
        givenList();
        MeetingService s = service();
        List<?> list = (List<?>) s.meetings().get("list");
        assertThat(list).hasSize(2);
        assertThat((Map<Object, Object>) list.get(0)).containsEntry("id", 313L).containsEntry("title", "등외품")
                .containsEntry("createdAt", "2026-12-11 12:29");
        s.meetings();
        assertThat(calls).containsExactly(LIST);
        now.addAndGet(121_000);
        s.meetings();
        assertThat(calls).hasSize(2);
    }

    @Test
    void 호출_실패면_지난_목록에_stale_없으면_unavailable() {
        MeetingService s = service();
        fail = true;
        assertThat(s.meetings()).containsEntry("unavailable", true);
        fail = false;
        givenList();
        s.meetings();
        now.addAndGet(200_000);
        fail = true;
        Map<String, Object> r = s.meetings();
        assertThat(r).containsEntry("stale", true);
        assertThat((List<?>) r.get("list")).hasSize(2);
    }

    @Test
    void 요약은_근거_표시를_지우고_목록에_없는_회의는_받지_않는다() {
        givenList();
        answers.put("/api/ext/v1/meetings/313/summary", """
                {"summary":{"summary_type":"final","notes_markdown":"# 제목\\n\\n- 진행 확정. ⟦t:382570/s:화자 7⟧\\n"}}""");
        MeetingService s = service();
        Map<String, Object> r = s.meetingSummary(req("313"));
        assertThat(r).containsEntry("title", "등외품").containsEntry("summaryType", "final")
                .containsEntry("markdown", "# 제목\n\n- 진행 확정.\n");
        assertThat(s.meetingSummary(req(999.0))).containsEntry("notFound", true);
        assertThat(calls).doesNotContain("/api/ext/v1/meetings/999/summary");
    }

    @Test
    void 요약이_없으면_empty() {
        givenList();
        MeetingService s = service();
        assertThat(s.meetingSummary(req(312))).containsEntry("empty", true).containsEntry("markdown", "");
    }

    @Test
    void 잘못된_번호는_거부() {
        MeetingService s = service();
        assertThatThrownBy(() -> s.meetingSummary(req("1 OR 1=1"))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> s.meetingSummary(req(null))).isInstanceOf(BusinessException.class);
    }

    @Test
    void 지문은_콜론을_빼고_소문자_64자() {
        assertThat(MeetingHttp.normalizeFingerprint("AB:CD:" + "00:".repeat(29) + "EF"))
                .isEqualTo("abcd" + "00".repeat(29) + "ef");
        assertThatThrownBy(() -> MeetingHttp.normalizeFingerprint("abc")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void 설정_문자열에_토큰을_넣지_않는다() {
        WidgetExtProperties.Meeting cfg = new WidgetExtProperties.Meeting();
        cfg.setToken("ddbk_secret");
        assertThat(cfg.toString()).doesNotContain("ddbk_secret").contains("설정됨");
    }

    @Test
    void 실제_목록_JsonNode_모양() throws Exception {
        JsonNode n = JSON.readTree("{\"meetings\":[{\"id\":\"x\"}]}");
        assertThat(n.path("meetings").get(0).path("id").canConvertToLong()).isFalse();
    }
}
