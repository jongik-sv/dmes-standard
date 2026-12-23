package com.dongkuk.dmes.mcm.widget.chat.llm;

import com.dongkuk.dmes.mcm.widget.chat.WidgetLlmProperties;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.net.SocketTimeoutException;
import java.net.http.HttpConnectTimeoutException;
import java.net.http.HttpTimeoutException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

/**
 * OpenAI 호환 Chat Completions 공급자(스펙 §9.1, {@code provider=openai}) — 사내 Ollama·vLLM 등.
 * <ul>
 *   <li>{@code POST {base-url}/chat/completions}, 키가 있을 때만 {@code Authorization: Bearer}.</li>
 *   <li>본문 {@code model·max_tokens·messages(system 먼저)·tools([{type:function, function:{name,description,parameters}}])}.</li>
 *   <li>도구 호출은 {@code choices[0].message.tool_calls}(arguments 는 JSON 문자열), 결과는 호출마다 {@code role=tool·tool_call_id} 메시지.</li>
 *   <li>{@link LlmOptions#thinking()} 을 줄 때만 {@code chat_template_kwargs.enable_thinking} 을 더한다 — 이 칸을 모르는 서버에 보내지 않는다.
 *       {@code Settings.thinkingStyle=glm} 이면 대신 최상위 {@code thinking:{type:enabled|disabled}}(z.ai GLM 식)를 보낸다.</li>
 *   <li>그림이 붙은 질문만 content 를 조각 배열({@code text}, {@code image_url} data URL)로 보낸다. 없으면 글자 그대로.</li>
 *   <li>arguments 가 깨졌으면 원문을 {@link LlmToolCall#invalidArguments()} 에 남기고 입력은 빈 값으로 둔다.</li>
 * </ul>
 * 오류는 {@link LlmException}(HTTP 상태만), 읽기 시간 초과는 {@link LlmTimeoutException}. 키·프롬프트는 예외·로그에 넣지 않는다.
 */
public class OpenAiCompatibleLlmClient implements LlmClient {

    private static final String PROVIDER = "openai";

    private final RestClient http;
    private final String model;
    private final int maxTokens;
    private final String apiKey;
    private final boolean glmThinking;

    /**
     * 설정 종류(위젯 챗봇·AI 채팅창)와 무관한 연결 설정. {@link #toString()} 은 키를 보이지 않는다.
     *
     * @param baseUrl   서버 주소(끝 {@code /} 는 뗀다)
     * @param model     모델 이름
     * @param apiKey    키(빈 값이면 Authorization 헤더를 보내지 않는다)
     * @param maxTokens 답 최대 토큰(0 이하면 1024)
     * @param thinkingStyle 생각 켬·끔 칸 모양 — {@code chat-template}(기본, vLLM 식 chat_template_kwargs) 또는 {@code glm}(최상위 thinking.type)
     */
    public record Settings(String baseUrl, String model, String apiKey, int maxTokens, String thinkingStyle) {

        public static final String STYLE_CHAT_TEMPLATE = "chat-template";
        public static final String STYLE_GLM = "glm";

        public Settings(String baseUrl, String model, String apiKey, int maxTokens) {
            this(baseUrl, model, apiKey, maxTokens, STYLE_CHAT_TEMPLATE);
        }

        public Settings {
            baseUrl = baseUrl == null ? "" : LlmJson.trimSlash(baseUrl);
            model = model == null ? "" : model.trim();
            apiKey = apiKey == null ? "" : apiKey.trim();
            maxTokens = maxTokens > 0 ? maxTokens : 1024;
            thinkingStyle = thinkingStyle != null && STYLE_GLM.equalsIgnoreCase(thinkingStyle.trim()) ? STYLE_GLM : STYLE_CHAT_TEMPLATE;
        }

        @Override
        public String toString() {
            return "Settings{baseUrl=" + baseUrl + ", model=" + model
                    + ", apiKey=" + (apiKey.isEmpty() ? "(없음)" : "(설정됨)") + ", maxTokens=" + maxTokens + "}";
        }
    }

    /**
     * @param builder 요청 팩토리(시간 제한)가 이미 걸린 빌더 — 이 생성자는 팩토리를 건드리지 않는다.
     * @param props   base-url·model 필수(없으면 {@code WidgetChatConfig} 가 가짜로 대신한다)
     */
    public OpenAiCompatibleLlmClient(RestClient.Builder builder, WidgetLlmProperties props) {
        this(builder, new Settings(props.getBaseUrl(), props.getModel(), props.getApiKey(), props.getMaxTokens()));
    }

    /**
     * @param builder  요청 팩토리(시간 제한)가 이미 걸린 빌더 — 이 생성자는 팩토리를 건드리지 않는다.
     * @param settings 연결 설정
     */
    public OpenAiCompatibleLlmClient(RestClient.Builder builder, Settings settings) {
        this.http = builder.baseUrl(settings.baseUrl()).build();
        this.model = settings.model();
        this.maxTokens = settings.maxTokens();
        this.apiKey = settings.apiKey();
        this.glmThinking = Settings.STYLE_GLM.equals(settings.thinkingStyle());
    }

    @Override
    public LlmReply chat(String systemPrompt, List<LlmMessage> messages, List<LlmTool> tools) {
        return chat(systemPrompt, messages, tools, null);
    }

    @Override
    public LlmReply chat(String systemPrompt, List<LlmMessage> messages, List<LlmTool> tools, LlmOptions options) {
        ObjectNode request = requestBody(systemPrompt, messages, tools);
        if (options != null && options.thinking() != null) {
            boolean on = options.thinking().booleanValue();
            if (glmThinking) request.putObject("thinking").put("type", on ? "enabled" : "disabled");
            else request.putObject("chat_template_kwargs").put("enable_thinking", on);
        }
        String body = LlmJson.write(request);
        String response;
        try {
            RestClient.RequestBodySpec spec = http.post().uri("/chat/completions")
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON);
            if (!apiKey.isEmpty()) spec = spec.header(HttpHeaders.AUTHORIZATION, "Bearer " + apiKey);
            response = spec.body(body).retrieve().body(String.class);
        } catch (RestClientResponseException e) {
            throw new LlmException(PROVIDER + " HTTP " + e.getStatusCode().value());
        } catch (RestClientException e) {
            if (isReadTimeout(e)) throw new LlmTimeoutException(PROVIDER + " 시간 초과");
            String kind = PROVIDER + " 호출 실패(" + e.getClass().getSimpleName() + ")";
            throw e instanceof ResourceAccessException ? new LlmConnectException(kind) : new LlmException(kind);
        }
        return parse(response);
    }

    private static boolean isReadTimeout(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof HttpConnectTimeoutException) return false;
            if (t instanceof HttpTimeoutException || t instanceof SocketTimeoutException) return true;
        }
        return false;
    }

    private ObjectNode requestBody(String systemPrompt, List<LlmMessage> messages, List<LlmTool> tools) {
        ObjectNode body = LlmJson.MAPPER.createObjectNode();
        body.put("model", model);
        body.put("max_tokens", maxTokens);
        ArrayNode out = body.putArray("messages");
        if (!LlmJson.blank(systemPrompt)) out.addObject().put("role", "system").put("content", systemPrompt);
        for (LlmMessage m : messages) {
            switch (m.role()) {
                case LlmMessage.ASSISTANT -> out.add(assistantMessage(m));
                case LlmMessage.TOOL -> {
                    for (LlmToolResult r : m.toolResults()) {
                        out.addObject().put("role", "tool").put("tool_call_id", r.toolCallId()).put("content", r.content());
                    }
                }
                default -> out.add(userMessage(m));
            }
        }
        if (tools != null && !tools.isEmpty()) {
            ArrayNode arr = body.putArray("tools");
            for (LlmTool t : tools) {
                ObjectNode fn = arr.addObject().put("type", "function").putObject("function");
                fn.put("name", t.name());
                fn.put("description", t.description());
                fn.set("parameters", LlmJson.MAPPER.valueToTree(t.inputSchema()));
            }
        }
        return body;
    }

    private static ObjectNode userMessage(LlmMessage m) {
        ObjectNode msg = LlmJson.MAPPER.createObjectNode();
        msg.put("role", "user");
        if (m.images().isEmpty()) {
            msg.put("content", m.text());
            return msg;
        }
        ArrayNode content = msg.putArray("content");
        if (!m.text().isEmpty()) content.addObject().put("type", "text").put("text", m.text());
        for (LlmImage image : m.images()) {
            content.addObject().put("type", "image_url").putObject("image_url").put("url", image.dataUrl());
        }
        return msg;
    }

    /**
     * assistant 차례는 늘 다시 짠다 — 받은 message 원본(reasoning_content·annotations 같은 출력 전용 칸)을 입력으로 되돌리면
     * 일부 호환 서버가 400 을 낸다. (Anthropic 은 thinking 서명 때문에 원본을 되돌리지만 여기는 그런 요구가 없다.)
     */
    private static ObjectNode assistantMessage(LlmMessage m) {
        ObjectNode msg = LlmJson.MAPPER.createObjectNode();
        msg.put("role", "assistant");
        if (m.toolCalls().isEmpty()) {
            msg.put("content", m.text());
            return msg;
        }
        if (m.text().isEmpty()) msg.putNull("content");
        else msg.put("content", m.text());
        ArrayNode calls = msg.putArray("tool_calls");
        for (LlmToolCall c : m.toolCalls()) {
            ObjectNode call = calls.addObject();
            call.put("id", c.id());
            call.put("type", "function");
            ObjectNode fn = call.putObject("function");
            fn.put("name", c.name());
            fn.put("arguments", LlmJson.write(c.input()));
        }
        return msg;
    }

    private static LlmReply parse(String response) {
        JsonNode root = LlmJson.read(response, PROVIDER);
        JsonNode choice = root.path("choices").path(0);
        JsonNode message = choice.path("message");
        if (!message.isObject()) {
            throw new LlmException(PROVIDER + " 응답에 choices[0].message 가 없습니다" + (root.has("error") ? "(오류 응답)" : ""));
        }
        String text = message.hasNonNull("content") ? message.get("content").asText("") : "";
        List<LlmToolCall> calls = new ArrayList<>();
        JsonNode toolCalls = message.path("tool_calls");
        if (toolCalls.isArray()) {
            int i = 0;
            for (JsonNode tc : toolCalls) {
                i++;
                JsonNode fn = tc.path("function");
                String id = tc.path("id").asText("");
                if (id.isBlank()) id = "call_" + i; // 일부 호환 서버는 id 를 주지 않는다 — 만들어 쓴다
                calls.add(toolCall(id, fn.path("name").asText(), fn.path("arguments")));
            }
        }
        String stop = choice.hasNonNull("finish_reason") ? choice.get("finish_reason").asText() : null;
        // 원본 message 는 되돌리지 않는다(assistantMessage 참고).
        return new LlmReply(text, calls, stop, null, usage(root.path("usage")));
    }

    /** 응답의 {@code usage} — 주지 않는 서버도 있다(null). */
    private static LlmUsage usage(JsonNode u) {
        if (!u.isObject()) return null;
        Long in = u.path("prompt_tokens").isNumber() ? u.get("prompt_tokens").longValue() : null;
        Long out = u.path("completion_tokens").isNumber() ? u.get("completion_tokens").longValue() : null;
        return in == null && out == null ? null : new LlmUsage(in, out);
    }

    /** arguments 는 JSON 문자열이거나(표준) 객체다(일부 호환 서버). 없으면 빈 입력, 그 밖이거나 깨졌으면 원문을 남긴다. */
    private static LlmToolCall toolCall(String id, String name, JsonNode args) {
        if (args.isObject()) return new LlmToolCall(id, name, LlmJson.toMap(args));
        if (args.isMissingNode() || args.isNull()) return new LlmToolCall(id, name, Map.of());
        String raw = args.isTextual() ? args.asText() : args.toString();
        Map<String, Object> input = args.isTextual() ? LlmJson.parseObjectOrNull(raw) : null;
        return input == null ? new LlmToolCall(id, name, Map.of(), raw) : new LlmToolCall(id, name, input);
    }
}
