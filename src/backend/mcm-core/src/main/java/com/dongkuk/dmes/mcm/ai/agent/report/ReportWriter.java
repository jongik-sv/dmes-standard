package com.dongkuk.dmes.mcm.ai.agent.report;

import com.dongkuk.dmes.mcm.ai.agent.AgentLlm;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmMessage;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmReply;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmUsage;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * 보고서 문장 작성과 대조(설계 2026-12-23-ai-scheduled-tasks §6.2). AI 에게 값 목록만 주고 숫자 자리에는 {@code {{키}}} 를 쓰게 한다.
 * 답이 규칙을 어기면 이유를 붙여 한 번 더 부르고, 또 어기거나 호출에 실패하면 문장 없이 끝낸다. 도구는 주지 않는다.
 * 프롬프트와 답의 글은 로그에 남기지 않는다.
 */
public class ReportWriter {

    /** AI 호출 한 번의 기록(사용량 표에 남긴다). */
    public record Call(LlmUsage usage, long elapsedMs, boolean ok) {}

    /** 결과. {@code written=false} 면 문장이 없다. */
    public record Written(boolean written, List<String> summary, List<String> checks) {
        static final Written NONE = new Written(false, List.of(), List.of());
    }

    /** 호출할 때마다 알린다. */
    public interface CallListener {
        void onCall(Call call);
    }

    static final int MAX_ATTEMPTS = 2;
    static final int MAX_SUMMARY = 5;
    static final int MAX_CHECKS = 5;
    static final int MAX_SENTENCE = 300;

    static final String SYSTEM = """
            너는 생산 관리 시스템의 보고서 작성자다. 주어진 값 목록만 보고 한국어 보고서 문장을 쓴다.
            규칙:
            1. 답은 JSON 하나만 쓴다: {"summary":["문장"],"checks":["문장"]}
            2. summary 는 핵심 요약 1~3문장, checks 는 사람이 확인할 항목 0~3문장이다.
            3. 숫자, 날짜, 작업 이름은 직접 쓰지 않는다. 반드시 {{키}} 로 쓴다. 예: 실행은 모두 {{run_cnt}}입니다.
            4. 한 문장에는 한 가지 건수만 다룬다. 값 글자에 단위와 방향(증가·감소)이 이미 들어 있다. 단위를 덧붙이거나 증가·감소·초과·미달 같은 말을 직접 쓰지 않는다.
            5. 값 목록에 없는 사실, 원인, 전망을 쓰지 않는다. 두 배, 절반 같은 말로 수를 나타내지 않는다.
            6. 문장은 짧게 쓰고 ~입니다 로 끝낸다.
            """;

    private static final Logger log = LoggerFactory.getLogger(ReportWriter.class);
    private static final Pattern KEY = Pattern.compile("\\{\\{\\s*([A-Za-z0-9_]+)\\s*}}");
    private static final Pattern DIGIT = Pattern.compile("\\p{Nd}");
    private static final Pattern DIRECTION = Pattern.compile("증가|감소|초과|미달|늘었|늘어|줄었|줄어|상승|하락");
    private static final ObjectMapper JSON = new ObjectMapper();

    private final AgentLlm llm;

    public ReportWriter(AgentLlm llm) {
        this.llm = llm;
    }

    public String model() {
        return llm.model();
    }

    public Written write(String reportName, List<Fact> facts, CallListener listener) {
        if (!llm.available()) return Written.NONE;
        Map<String, String> values = new LinkedHashMap<>();
        for (Fact f : facts) values.put(f.key(), f.text());

        List<LlmMessage> messages = new ArrayList<>();
        messages.add(LlmMessage.user(prompt(reportName, facts)));
        for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            LlmReply reply;
            long startedAt = System.nanoTime();
            try {
                reply = llm.client().chat(SYSTEM, List.copyOf(messages), List.of(), llm.options());
            } catch (RuntimeException e) {
                listener.onCall(new Call(null, elapsedMs(startedAt), false));
                log.warn("[aiAgent] AI 호출 실패 시도={} 종류={}", attempt, e.getClass().getSimpleName());
                continue;
            }
            listener.onCall(new Call(reply.usage(), elapsedMs(startedAt), true));
            Checked checked = check(reply.text(), values);
            if (checked.error() == null) return checked.written();
            log.info("[aiAgent] 보고서 문장이 규칙에 맞지 않습니다 시도={} 이유={}", attempt, checked.error());
            messages.add(LlmMessage.assistant(reply.text().isBlank() ? "(빈 답)" : reply.text()));
            messages.add(LlmMessage.user("규칙에 맞지 않습니다: " + checked.error() + " 규칙을 지켜 JSON 만 다시 쓰세요."));
        }
        return Written.NONE;
    }

    private static String prompt(String reportName, List<Fact> facts) {
        StringBuilder sb = new StringBuilder("보고서: ").append(reportName).append("\n값 목록(키 | 이름 | 값):\n");
        for (Fact f : facts) {
            sb.append("{{").append(f.key()).append("}} | ").append(oneLine(f.label())).append(" | ").append(oneLine(f.text())).append('\n');
        }
        return sb.toString();
    }

    private static String oneLine(String s) {
        return s == null ? "" : s.replaceAll("[\\p{Cntrl}\\u2028\\u2029]+", " ");
    }

    record Checked(Written written, String error) {}

    /** 답을 검사하고 키를 값으로 바꾼다. 오류 문구에는 답의 글을 넣지 않는다(로그에 남는다). */
    static Checked check(String text, Map<String, String> values) {
        JsonNode root;
        try {
            root = JSON.readTree(stripFence(text));
        } catch (JsonProcessingException e) {
            return new Checked(null, "JSON 형식이 아닙니다.");
        }
        if (root == null || !root.isObject()) return new Checked(null, "JSON 객체가 아닙니다.");
        List<String> summary = new ArrayList<>();
        List<String> checks = new ArrayList<>();
        String error = read(root.path("summary"), "summary", 1, MAX_SUMMARY, values, summary);
        if (error == null) error = read(root.path("checks"), "checks", 0, MAX_CHECKS, values, checks);
        return error != null ? new Checked(null, error) : new Checked(new Written(true, List.copyOf(summary), List.copyOf(checks)), null);
    }

    private static String read(JsonNode node, String name, int min, int max, Map<String, String> values, List<String> out) {
        if (node.isMissingNode() || node.isNull()) return min == 0 ? null : name + " 이(가) 없습니다.";
        if (!node.isArray()) return name + " 은(는) 문장 배열이어야 합니다.";
        if (node.size() < min || node.size() > max) return name + " 의 문장 수는 " + min + "~" + max + " 이어야 합니다.";
        for (JsonNode n : node) {
            if (!n.isTextual() || n.asText().isBlank()) return name + " 에 글이 아닌 항목이 있습니다.";
            String raw = n.asText().strip();
            if (raw.length() > MAX_SENTENCE) return name + " 의 문장이 너무 깁니다.";
            String bare = KEY.matcher(raw).replaceAll("");
            if (DIGIT.matcher(bare).find()) return "숫자를 직접 썼습니다. {{키}} 로 쓰세요.";
            if (DIRECTION.matcher(bare).find()) return "증가·감소 같은 말을 직접 썼습니다. 값에 들어 있는 글자를 쓰세요.";
            if (bare.contains("{{") || bare.contains("}}")) return "키 모양이 잘못됐습니다.";
            Matcher m = KEY.matcher(raw);
            StringBuilder sb = new StringBuilder();
            while (m.find()) {
                String v = values.get(m.group(1));
                if (v == null) return "값 목록에 없는 키를 썼습니다.";
                m.appendReplacement(sb, Matcher.quoteReplacement(v));
            }
            m.appendTail(sb);
            out.add(sb.toString());
        }
        return null;
    }

    /** 모델이 붙인 코드 울타리와 앞뒤 말을 뗀다 — 첫 「{」 부터 마지막 「}」 까지. */
    private static String stripFence(String text) {
        int a = text.indexOf('{');
        int b = text.lastIndexOf('}');
        return a >= 0 && b > a ? text.substring(a, b + 1) : text;
    }

    private static long elapsedMs(long startedAt) {
        return (System.nanoTime() - startedAt) / 1_000_000L;
    }
}
