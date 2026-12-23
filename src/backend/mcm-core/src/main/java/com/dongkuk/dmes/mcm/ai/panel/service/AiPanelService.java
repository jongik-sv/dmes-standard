package com.dongkuk.dmes.mcm.ai.panel.service;

import com.dongkuk.dmes.mcm.ai.agent.run.AgentWorker;
import com.dongkuk.dmes.mcm.ai.panel.AiPanelConfig;
import com.dongkuk.dmes.mcm.ai.panel.AiPanelProperties;
import com.dongkuk.dmes.mcm.ai.panel.dto.AiPanelRequest;
import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmClient;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmConnectException;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmException;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmImage;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmMessage;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmOptions;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmReply;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmTimeoutException;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmTool;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmToolCall;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmToolResult;
import com.dongkuk.dmes.mcm.widget.common.WidgetUserQuota;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 포털 AI 채팅창 — OASIS {@code aiPanel}(설계 2026-12-03-ai-chat-panel §7). action info·step·feedback.
 * <ul>
 *   <li>step 은 상태 없는 호출이다. 브라우저가 이번까지의 대화 전체를 보내면 AI 를 <b>한 번</b> 부르고 글 또는 도구 호출을 돌려준다.
 *       도구 실행과 반복은 브라우저가 한다. 시스템 지시문과 도구 정의는 서버가 붙인다({@link AiPanelPrompt}).</li>
 *   <li>「이번 질문」 = 마지막 user 메시지 다음부터. AI 호출 수와 생각 규칙은 이 범위만 본다 — 앞에는 지난 질문의 코드와 결과도 올 수 있다.</li>
 *   <li>생각: 사용자가 켰거나 이번 질문의 {@code run_code} 결과가 끝에서부터 연달아 2번 이상 오류면 켠다. 기본 끔. 생각 글은 돌려주지 않는다.</li>
 *   <li>그림: {@code image-input} 이 켜져 있을 때 이번 질문(마지막 user)에만. 로그에는 장수만 남긴다.</li>
 *   <li>실제 허용은 {@code allowed-users} 로 본다(경로는 AUTH_ONLY). 하루 한도는 AI 를 부르기 직전에 1 센다 — 거절된 요청은 세지 않는다.</li>
 *   <li>질문·코드·데이터는 로그와 오류 문구에 남기지 않는다(오류 문구는 전역 처리기가 로그로 찍는다).</li>
 * </ul>
 * <b>트랜잭션</b>: {@code WidgetChatService} 와 같은 이유로 바깥(OASIS txBiz)을 {@code NOT_SUPPORTED} 로 내려놓고 돈다 — AI 를 기다리는 동안
 * DB 트랜잭션을 잡지 않는다. step 은 DB 를 쓰지 않는다. feedback 만 만족도 한 행을 넣는다({@link AiFeedbackStore}, 바깥 트랜잭션 안). 이 클래스에는 {@code @Transactional} 을 붙이지 않는다(BackEnd 표준 §6-B-1).
 */
@Service("aiPanelService")
public class AiPanelService {

    private static final Logger log = LoggerFactory.getLogger(AiPanelService.class);

    /** 그림을 뺀 본문 상한. */
    static final int BODY_MAX_BYTES = 200 * 1024;
    /** 그림을 넣은 본문 상한 — 1MB 그림 3장(base64)과 본문. */
    static final int BODY_WITH_IMAGES_MAX_BYTES = 4608 * 1024;
    static final int IMAGES_MAX = 3;
    /** 그림 한 장(base64 를 푼 크기). */
    static final int IMAGE_MAX_BYTES = 1024 * 1024;
    static final int QUESTION_MAX = 2000;
    static final int TOOL_RESULT_MAX = 8000;
    /** 질문 하나의 AI 호출 상한. */
    static final int MAX_CALLS_PER_TURN = 16;
    static final int DEFAULT_DAILY_LIMIT = 500;
    static final int MAX_QUOTA_USERS = 10_000;
    /** 생각을 켜는 연속 run_code 오류 수. */
    static final int THINKING_AFTER_FAILURES = 2;
    private static final int NAME_MAX = 100;
    /** 만족도 아쉬운 점 상한(글자). */
    static final int FEEDBACK_COMMENT_MAX = 500;
    /** 만족도와 함께 남기는 대화 JSON 상한(글자) — 브라우저가 이 안으로 줄여 보낸다. */
    static final int FEEDBACK_CONV_MAX = 1024 * 1024;
    /** 이 점수 이하면 대화 전체를 남긴다. */
    static final int FEEDBACK_KEEP_CONV_MAX_SCORE = 3;
    static final Set<String> FEEDBACK_SOURCES = Set.of("ASKED", "USER");

    static final String FINISH_STOP = "stop";
    static final String FINISH_TOOL = "tool";
    static final String FINISH_TRUNCATED = "truncated";

    static final String NOT_ALLOWED_MESSAGE = "AI 채팅창을 사용할 수 없습니다.";
    static final String UNREACHABLE_MESSAGE = "AI 서버에 연결할 수 없습니다.";
    static final String TIMEOUT_MESSAGE = "AI 서버의 응답이 늦습니다. 다시 시도해 주세요.";
    static final String EMPTY_MESSAGE = "AI 가 답을 주지 않았습니다. 다시 시도해 주세요.";
    private static final String BAD_REQUEST_MESSAGE = "대화 내용의 형식이 올바르지 않습니다.";

    private static final String THINK_START = "<think>";
    private static final String THINK_END = "</think>";
    /** data URL 머리 → 형식. */
    private static final Map<String, String> IMAGE_HEADS = Map.of("data:image/png;base64", "image/png",
            "data:image/jpeg;base64", "image/jpeg", "data:image/webp;base64", "image/webp");
    private static final Set<String> TRUNCATED_STOPS = Set.of("max_tokens", "length");
    private static final Pattern TURN_ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");
    private static final Pattern PAGE_ID = Pattern.compile("[A-Za-z0-9_:/.-]{0,100}");
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {};

    private final AiPanelProperties props;
    private final SecurityIdentity securityIdentity;
    /** 이 서비스만 쓰는 공급자. 꺼져 있거나 설정이 모자라면 null. */
    private final LlmClient llmClient;
    /** 생각을 켠 호출용(시간·토큰 한도가 다르다). 없으면 {@link #llmClient}. */
    private final LlmClient thinkingClient;
    private final TransactionTemplate outsideTx;
    private final AiFeedbackStore feedbackStore;
    private final Clock clock;
    private final int dailyLimit;
    private final boolean everyone;
    /** AI 예약이 도는 서버인가 — 그때만 등록 도구(make_schedule)를 준다. 사용자별 권한은 도구가 부르는 aiAgentJob 이 본다. */
    private final boolean schedulable;
    private final Set<String> allowedUsers = new HashSet<>();
    /** 사용자 → 오늘(서울 날짜 epochDay) AI 호출 수. */
    private final WidgetUserQuota quota = new WidgetUserQuota(MAX_QUOTA_USERS);

    @Autowired
    public AiPanelService(AiPanelProperties props, SecurityIdentity securityIdentity, PlatformTransactionManager transactionManager,
                          AiFeedbackStore feedbackStore, ObjectProvider<AgentWorker> agentWorker) {
        this(props, securityIdentity, transactionManager, AiPanelConfig.createClient(props),
                AiPanelConfig.createThinkingClient(props), Clock.system(ZoneId.of("Asia/Seoul")), feedbackStore, agentWorker.getIfAvailable() != null);
    }

    AiPanelService(AiPanelProperties props, SecurityIdentity securityIdentity, PlatformTransactionManager transactionManager,
                   LlmClient llmClient, LlmClient thinkingClient, Clock clock, AiFeedbackStore feedbackStore, boolean schedulable) {
        this.schedulable = schedulable;
        this.props = props;
        this.feedbackStore = feedbackStore;
        this.securityIdentity = securityIdentity;
        this.llmClient = llmClient;
        this.thinkingClient = thinkingClient == null ? llmClient : thinkingClient;
        this.clock = clock;
        this.dailyLimit = props.getDailyLimit() > 0 ? props.getDailyLimit() : DEFAULT_DAILY_LIMIT;
        for (String user : props.getAllowedUsers()) {
            if (user != null && !user.isBlank()) allowedUsers.add(user.trim());
        }
        this.everyone = allowedUsers.contains("*");
        TransactionTemplate outside = new TransactionTemplate(transactionManager);
        outside.setName("aiPanel");
        outside.setPropagationBehavior(TransactionDefinition.PROPAGATION_NOT_SUPPORTED);
        this.outsideTx = outside;
    }

    /** 이 사용자가 쓸 수 있는지 — {@code { enabled, modelLabel, remainingToday, thinkingSelectable, imageInput, feedbackRate }}. 못 쓰면 모두 거짓·빈 값·0. */
    public Map<String, Object> info(AiPanelRequest request) {
        String userId = requireUser();
        boolean usable = usable(userId);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("enabled", usable);
        result.put("modelLabel", usable ? props.getModel().trim() : "");
        result.put("remainingToday", usable ? remaining(userId) : 0);
        result.put("thinkingSelectable", usable && props.isThinkingParam());
        result.put("imageInput", usable && props.isImageInput());
        result.put("feedbackRate", usable ? props.getFeedbackRate() : 0.0);
        return result;
    }

    /**
     * 만족도 한 건을 남긴다(설계 2026-12-08-ai-feedback) — {@code { saved:true, conversationSaved }}.
     * 사용자는 인증 컨텍스트에서만 받는다. 1~3 점이면 아쉬운 점과 대화 전체(convJson)도 남기고, 4~5 점이면 둘 다 버린다.
     * 모델 이름은 서버 설정 값을 쓴다. AI 를 부르지 않으므로 하루 한도를 세지 않는다.
     */
    public Map<String, Object> feedback(AiPanelRequest request) {
        String userId = requireUser();
        if (!usable(userId)) throw new BusinessException(ErrorCode.ACCESS_DENIED, NOT_ALLOWED_MESSAGE);
        if (request == null) throw badRequest();
        if (request.getTurnId() == null || !TURN_ID.matcher(request.getTurnId()).matches()) throw invalid("turnId 가 올바르지 않습니다.");
        if (request.getPageId() != null && !PAGE_ID.matcher(request.getPageId()).matches()) throw invalid("pageId 가 올바르지 않습니다.");
        Integer score = request.getScore();
        if (score == null || score < 1 || score > 5) throw invalid("만족도는 1~5 사이여야 합니다.");
        String source = request.getSource();
        if (source == null || !FEEDBACK_SOURCES.contains(source)) throw invalid("만족도 경로가 올바르지 않습니다.");

        boolean keep = score <= FEEDBACK_KEEP_CONV_MAX_SCORE;
        String comment = keep ? blankToNull(request.getCommentTxt()) : null;
        if (comment != null && comment.length() > FEEDBACK_COMMENT_MAX) {
            throw invalid("아쉬운 점은 " + FEEDBACK_COMMENT_MAX + "자까지 쓸 수 있습니다.");
        }
        String conv = keep ? blankToNull(request.getConvJson()) : null;
        if (conv != null) {
            if (conv.length() > FEEDBACK_CONV_MAX) throw invalid("저장할 대화가 너무 큽니다.");
            try {
                if (!JSON.readTree(conv).isObject()) throw badRequest();
            } catch (JsonProcessingException e) {
                throw badRequest(); // 원인 예외는 본문 조각을 담고 있어 잇지 않는다
            }
        }
        String question = blankToNull(request.getQuestion());
        if (question != null && question.length() > QUESTION_MAX) question = question.substring(0, QUESTION_MAX);

        feedbackStore.insert(new AiFeedbackStore.Row(UUID.randomUUID().toString(), userId, score, source, request.getPageId(),
                request.getTurnId(), blankToNull(props.getModel()), question, comment, conv, LocalDateTime.now(clock)));
        log.info("[aiPanel] 만족도 userId={} turnId={} pageId={} score={} source={} conv={}", userId, request.getTurnId(),
                pageIdForLog(request), score, source, conv == null ? 0 : conv.length());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("saved", true);
        result.put("conversationSaved", conv != null);
        return result;
    }

    private static String blankToNull(String value) {
        if (value == null) return null;
        String v = value.trim();
        return v.isEmpty() ? null : v;
    }

    /** AI 를 한 번 부른다 — {@code { text, toolCalls:[{id,name,input,invalid}], finish, thinking, remainingToday }}. */
    public Map<String, Object> step(AiPanelRequest request) {
        return outsideTx.execute(status -> stepOutsideTx(request));
    }

    private Map<String, Object> stepOutsideTx(AiPanelRequest request) {
        String userId = requireUser();
        if (!usable(userId)) throw new BusinessException(ErrorCode.ACCESS_DENIED, NOT_ALLOWED_MESSAGE);
        requireEnvelope(request);
        List<LlmMessage> messages = parseMessages(request.getMessagesJson(), props.isImageInput());
        List<LlmMessage> turn = currentTurn(messages);
        boolean thinking = props.isThinkingParam() && (Boolean.TRUE.equals(request.getThinking()) || needsThinking(turn));

        if (!quota.tryAcquire(userId, today(), dailyLimit)) {
            log.info("[aiPanel] 하루 AI 호출 상한 — userId={} turnId={}", userId, request.getTurnId());
            throw new BusinessException(ErrorCode.BUSINESS_ERROR,
                    "오늘 AI 채팅창 사용 한도(" + dailyLimit + "회)를 모두 썼습니다. 내일 다시 이용하세요.");
        }
        long startedAt = System.nanoTime();
        // 이번이 한 질문에서 부를 수 있는 마지막 AI 호출이면, 도구를 더 부르지 말고 한 일·못 한 일로 끝내라고 알린다.
        // 그래도 도구를 부르거나 빈 글을 주면 그대로 돌려준다 — 마지막 답은 한 일을 정확히 아는 브라우저가 맡는다(최종 검토 2 G6).
        // 그 뒤 요청은 parseMessages 가 상한으로 거절한다.
        boolean lastCall = turn.stream().filter(m -> LlmMessage.ASSISTANT.equals(m.role())).count() >= MAX_CALLS_PER_TURN - 1;
        String system = AiPanelPrompt.SYSTEM + (schedulable ? AiPanelPrompt.SCHEDULE_NOTE : "") + (lastCall ? AiPanelPrompt.LAST_CALL_NOTE : "");
        LlmReply reply = callLlm(userId, request, messages, thinking, startedAt, system);
        boolean truncated = reply.stopReason() != null && TRUNCATED_STOPS.contains(reply.stopReason());
        String finish = truncated ? FINISH_TRUNCATED : reply.hasToolCalls() ? FINISH_TOOL : FINISH_STOP;
        // 끊긴 답의 도구 호출은 인자가 덜 왔을 수 있어 돌려주지 않는다.
        List<Map<String, Object>> toolCalls = truncated ? List.of() : reply.toolCalls().stream().map(AiPanelService::view).toList();
        log.info("[aiPanel] step userId={} turnId={} stepNo={} pageId={} ms={} finish={} thinking={} images={} tools={} invalid={}",
                userId, request.getTurnId(), request.getStepNo(), pageIdForLog(request), elapsedMs(startedAt), finish, thinking,
                turn.get(0).images().size(),
                toolCalls.stream().map(c -> AiPanelPrompt.known((String) c.get("name")) ? c.get("name") : "?").toList(),
                toolCalls.stream().filter(c -> Boolean.TRUE.equals(c.get("invalid"))).count());
        String text = withoutThoughts(reply.text(), thinking);
        // 마지막 호출의 빈 답은 오류가 아니다 — 브라우저가 한 일·못 한 일로 답한다.
        if (!lastCall && FINISH_STOP.equals(finish) && text.isBlank()) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, EMPTY_MESSAGE);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("text", text);
        result.put("toolCalls", toolCalls);
        result.put("finish", finish);
        result.put("thinking", thinking);
        result.put("remainingToday", remaining(userId));
        return result;
    }

    private LlmReply callLlm(String userId, AiPanelRequest request, List<LlmMessage> messages, boolean thinking, long startedAt,
            String system) {
        try {
            LlmClient client = thinking ? thinkingClient : llmClient;
            LlmOptions options = props.isThinkingParam() ? new LlmOptions(thinking) : null;
            List<LlmTool> tools = schedulable ? AiPanelPrompt.TOOLS_WITH_SCHEDULE : AiPanelPrompt.TOOLS;
            try {
                return client.chat(system, messages, tools, options);
            } catch (LlmConnectException e) {
                // 연결이 드물게 끊긴다(실측 64번 중 2번, 21초 뒤). 답을 받지 못한 요청이라 한 번만 다시 보낸다.
                log.info("[aiPanel] AI 연결 실패 — 다시 보냄 userId={} turnId={} stepNo={} ms={}", userId, request.getTurnId(),
                        request.getStepNo(), elapsedMs(startedAt));
                return client.chat(system, messages, tools, options);
            }
        } catch (RuntimeException e) {
            log.warn("[aiPanel] AI 호출 실패 userId={} turnId={} stepNo={} pageId={} ms={} cause={}", userId, request.getTurnId(),
                    request.getStepNo(), pageIdForLog(request), elapsedMs(startedAt),
                    e instanceof LlmException ? e.getMessage() : e.getClass().getSimpleName());
            throw new BusinessException(ErrorCode.BUSINESS_ERROR,
                    e instanceof LlmTimeoutException ? TIMEOUT_MESSAGE : UNREACHABLE_MESSAGE);
        }
    }

    /** invalid = 인자를 읽지 못했거나 필수 인자가 비었다 — 브라우저는 실행하지 않고 오류 결과를 돌려준다. */
    private static Map<String, Object> view(LlmToolCall call) {
        String required = AiPanelPrompt.requiredArgument(call.name());
        Object value = required == null ? null : call.input().get(required);
        // show_ui 의 ui 는 배열로 정했지만 사내 모델이 JSON 글로 줄 때가 있다 — 빈 배열·빈 글만 막고 검사는 브라우저가 한다.
        boolean nonBlank = value instanceof String s && !s.isBlank();
        boolean missing = required != null && !(AiPanelPrompt.TOOL_UI.equals(call.name())
                ? nonBlank || value instanceof List<?> list && !list.isEmpty()
                : nonBlank);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", call.id());
        // 빈 이름은 다음 요청의 이름 검사를 통과하지 못하므로 바꿔 둔다(브라우저는 모르는 도구로 오류를 돌려준다).
        m.put("name", call.name() == null || call.name().isBlank() ? "unknown" : call.name());
        m.put("input", call.input());
        m.put("invalid", call.invalidArguments() != null || missing);
        return m;
    }

    // ── 요청 검사 ───────────────────────────────────────────────────────

    /** turnId·stepNo·pageId — 로그에 남기는 값이라 모양을 본다. */
    private static void requireEnvelope(AiPanelRequest request) {
        if (request == null || request.getTurnId() == null || !TURN_ID.matcher(request.getTurnId()).matches()) {
            throw invalid("turnId 가 올바르지 않습니다.");
        }
        Integer stepNo = request.getStepNo();
        if (stepNo == null || stepNo < 0 || stepNo > MAX_CALLS_PER_TURN) throw invalid("stepNo 가 올바르지 않습니다.");
        if (request.getPageId() != null && !PAGE_ID.matcher(request.getPageId()).matches()) {
            throw invalid("pageId 가 올바르지 않습니다.");
        }
    }

    /**
     * messagesJson → 공급자 중립 메시지. 역할은 user·assistant·tool 만, 마지막은 user 나 tool. 도구 호출이 있는 assistant 바로 다음은 그 호출
     * 모두에 하나씩 답하는 tool 이어야 한다(공급자가 짝이 없는 대화를 거절한다).
     */
    private static List<LlmMessage> parseMessages(String json, boolean imageInput) {
        if (json == null || json.isBlank()) throw new BusinessException(ErrorCode.REQUIRED_VALUE, "대화 내용이 없습니다.");
        int max = imageInput ? BODY_WITH_IMAGES_MAX_BYTES : BODY_MAX_BYTES;
        if (json.length() > max) throw tooLarge();
        int bytes = json.getBytes(StandardCharsets.UTF_8).length;
        if (bytes > max) throw tooLarge();
        JsonNode root;
        try {
            root = JSON.readTree(json);
        } catch (JsonProcessingException e) {
            throw badRequest(); // 원인 예외는 본문 조각을 담고 있어 잇지 않는다
        }
        if (!root.isArray() || root.isEmpty()) throw badRequest();
        if (bytes - imageChars(root) > BODY_MAX_BYTES) throw tooLarge();

        int lastUser = -1;
        for (int i = 0; i < root.size(); i++) {
            if (LlmMessage.USER.equals(root.get(i).path("role").asText(""))) lastUser = i;
        }
        List<LlmMessage> out = new ArrayList<>(root.size());
        Set<String> waiting = new HashSet<>(); // 아직 결과가 오지 않은 호출 ID
        for (int i = 0; i < root.size(); i++) {
            JsonNode node = root.get(i);
            if (!node.isObject()) throw badRequest();
            // 그림은 이번 질문에만 온다(지난 질문의 그림은 다시 보내지 않는다).
            if (node.hasNonNull("images") && !(imageInput && i == lastUser)) throw badRequest();
            String role = node.path("role").asText("");
            if (LlmMessage.TOOL.equals(role) == waiting.isEmpty()) throw badRequest();
            switch (role) {
                case LlmMessage.USER -> out.add(userMessage(node));
                case LlmMessage.ASSISTANT -> out.add(assistantMessage(node, waiting));
                case LlmMessage.TOOL -> out.add(toolMessage(node, waiting));
                default -> throw badRequest(); // system 포함
            }
        }
        if (LlmMessage.ASSISTANT.equals(out.get(out.size() - 1).role())) throw badRequest();
        long calls = currentTurn(out).stream().filter(m -> LlmMessage.ASSISTANT.equals(m.role())).count();
        if (calls >= MAX_CALLS_PER_TURN) {
            throw invalid("한 질문에 AI 를 " + MAX_CALLS_PER_TURN + "번까지 부를 수 있습니다. 질문을 나누어 다시 물어 주세요.");
        }
        return out;
    }

    private static LlmMessage userMessage(JsonNode node) {
        if (node.hasNonNull("toolCalls") || node.hasNonNull("toolResults")) throw badRequest();
        String text = text(node, "text", true);
        String question = beforeScreen(text);
        if (question.isBlank()) throw new BusinessException(ErrorCode.REQUIRED_VALUE, "질문을 입력해 주세요.");
        if (question.length() > QUESTION_MAX) throw invalid("질문은 " + QUESTION_MAX + "자까지 보낼 수 있습니다.");
        return LlmMessage.user(text, images(node));
    }

    /** 그림 자료의 글자 수 — 본문 상한에서 뺀다. 모양은 {@link #images} 가 본다. */
    private static int imageChars(JsonNode root) {
        int chars = 0;
        for (JsonNode node : root) {
            for (JsonNode image : node.path("images")) chars += image.asText("").length();
        }
        return chars;
    }

    private static List<LlmImage> images(JsonNode node) {
        JsonNode list = array(node, "images");
        if (list.size() > IMAGES_MAX) throw invalid("그림은 질문 하나에 " + IMAGES_MAX + "장까지 붙일 수 있습니다.");
        List<LlmImage> out = new ArrayList<>(list.size());
        for (JsonNode image : list) {
            if (!image.isTextual()) throw badImage();
            out.add(image(image.asText()));
        }
        return out;
    }

    /** data URL 하나 — 형식 이름·base64·내용의 첫 바이트가 서로 맞아야 한다. */
    private static LlmImage image(String url) {
        int comma = url.indexOf(',');
        String mediaType = comma < 0 ? null : IMAGE_HEADS.get(url.substring(0, comma));
        if (mediaType == null) throw badImage();
        String base64 = url.substring(comma + 1);
        if (base64.length() > (IMAGE_MAX_BYTES + 2) / 3 * 4) throw imageTooLarge();
        byte[] data;
        try {
            data = Base64.getDecoder().decode(base64);
        } catch (IllegalArgumentException e) {
            throw badImage(); // 원인 예외는 잇지 않는다
        }
        if (data.length > IMAGE_MAX_BYTES) throw imageTooLarge();
        // 해독기는 끝 = 가 없어도 받는다 — 다시 만들어 같은 것만 받는다.
        if (!startsAs(mediaType, data) || !Base64.getEncoder().encodeToString(data).equals(base64)) throw badImage();
        return new LlmImage(mediaType, base64);
    }

    private static boolean startsAs(String mediaType, byte[] data) {
        return switch (mediaType) {
            case "image/png" -> matches(data, 0, 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A);
            case "image/jpeg" -> matches(data, 0, 0xFF, 0xD8, 0xFF);
            case "image/webp" -> matches(data, 0, 'R', 'I', 'F', 'F') && matches(data, 8, 'W', 'E', 'B', 'P');
            default -> false;
        };
    }

    private static boolean matches(byte[] data, int at, int... expected) {
        if (data.length < at + expected.length) return false;
        for (int i = 0; i < expected.length; i++) {
            if ((data[at + i] & 0xFF) != expected[i]) return false;
        }
        return true;
    }

    private static LlmMessage assistantMessage(JsonNode node, Set<String> waiting) {
        if (node.hasNonNull("toolResults")) throw badRequest();
        List<LlmToolCall> calls = new ArrayList<>();
        for (JsonNode c : array(node, "toolCalls")) {
            String id = name(c, "id");
            JsonNode input = c.path("input");
            if (!input.isObject() && !input.isMissingNode() && !input.isNull()) throw badRequest();
            if (!waiting.add(id)) throw badRequest();
            calls.add(new LlmToolCall(id, name(c, "name"), input.isObject() ? JSON.convertValue(input, MAP) : Map.of()));
        }
        return new LlmMessage(LlmMessage.ASSISTANT, text(node, "text", false), calls, List.of(), null);
    }

    private static LlmMessage toolMessage(JsonNode node, Set<String> waiting) {
        if (node.hasNonNull("toolCalls")) throw badRequest();
        List<LlmToolResult> results = new ArrayList<>();
        for (JsonNode r : array(node, "toolResults")) {
            String content = text(r, "content", true);
            if (beforeScreen(content).length() > TOOL_RESULT_MAX) throw invalid("도구 결과는 " + TOOL_RESULT_MAX + "자까지 보낼 수 있습니다.");
            String id = name(r, "toolCallId");
            if (!waiting.remove(id)) throw badRequest();
            results.add(new LlmToolResult(id, content, r.path("error").asBoolean(false)));
        }
        if (!waiting.isEmpty()) throw badRequest();
        return LlmMessage.toolResults(results);
    }

    /** 마지막 user 메시지부터 끝까지 — 이번 질문. user 가 없으면 거절. */
    private static List<LlmMessage> currentTurn(List<LlmMessage> messages) {
        for (int i = messages.size() - 1; i >= 0; i--) {
            if (LlmMessage.USER.equals(messages.get(i).role())) return messages.subList(i, messages.size());
        }
        throw badRequest();
    }

    /** 이번 질문의 run_code 호출 순서로 보아 끝에서부터 연달아 2번 이상 오류인지. menu_cli 는 세지도 끊지도 않는다. */
    private static boolean needsThinking(List<LlmMessage> turn) {
        int failures = 0;
        List<LlmToolCall> calls = List.of();
        for (LlmMessage m : turn) {
            if (LlmMessage.ASSISTANT.equals(m.role())) calls = m.toolCalls();
            if (!LlmMessage.TOOL.equals(m.role())) continue;
            Map<String, Boolean> errors = new HashMap<>();
            for (LlmToolResult r : m.toolResults()) errors.put(r.toolCallId(), r.error());
            for (LlmToolCall c : calls) {
                if (AiPanelPrompt.TOOL_CODE.equals(c.name())) failures = errors.get(c.id()) ? failures + 1 : 0;
            }
        }
        return failures >= THINKING_AFTER_FAILURES;
    }

    /** 화면 설명 앞까지 — 글자 수 제한은 이 부분만 센다(전체는 본문 200KB 가 막는다). */
    private static String beforeScreen(String text) {
        int marker = text.indexOf(AiPanelPrompt.SCREEN_MARKER);
        return marker < 0 ? text : text.substring(0, marker);
    }

    /** 답 글 앞에 섞여 온 생각 글을 뺀다 — 대개 공급자가 다른 칸으로 주지만, 글에 넣어 주는 서버가 있다. */
    private static String withoutThoughts(String text, boolean thinking) {
        String t = text.stripLeading();
        int end = t.indexOf(THINK_END);
        if (t.startsWith(THINK_START)) return end < 0 ? "" : t.substring(end + THINK_END.length()).strip();
        // 여는 표시를 프롬프트가 넣는 모델은 닫는 표시만 온다.
        return thinking && end >= 0 && !t.contains(THINK_START) ? t.substring(end + THINK_END.length()).strip() : text;
    }

    private static JsonNode array(JsonNode node, String field) {
        JsonNode v = node.path(field);
        if (v.isMissingNode() || v.isNull()) return JSON.createArrayNode();
        if (!v.isArray()) throw badRequest();
        return v;
    }

    private static String text(JsonNode node, String field, boolean required) {
        JsonNode v = node.path(field);
        if (!required && (v.isMissingNode() || v.isNull())) return "";
        if (!v.isTextual()) throw badRequest();
        return v.asText();
    }

    private static String name(JsonNode node, String field) {
        String v = text(node, field, true);
        if (v.isBlank() || v.length() > NAME_MAX) throw badRequest();
        return v;
    }

    // ── helpers ─────────────────────────────────────────────────────────

    private boolean usable(String userId) {
        return props.isEnabled() && llmClient != null && (everyone || allowedUsers.contains(userId));
    }

    private int remaining(String userId) {
        return Math.max(0, dailyLimit - quota.used(userId, today()));
    }

    private long today() {
        return LocalDate.now(clock).toEpochDay();
    }

    private static long elapsedMs(long startedAt) {
        return (System.nanoTime() - startedAt) / 1_000_000;
    }

    private static String pageIdForLog(AiPanelRequest request) {
        return request.getPageId() == null ? "" : request.getPageId();
    }

    private String requireUser() {
        String userId = securityIdentity.currentUserId();
        if (userId == null || userId.isBlank()) {
            throw new BusinessException(ErrorCode.AUTH_FAILED, "인증 정보가 없습니다.");
        }
        return userId;
    }

    private static BusinessException invalid(String message) {
        return new BusinessException(ErrorCode.INVALID_VALUE, message);
    }

    private static BusinessException tooLarge() {
        return invalid("대화 내용이 너무 큽니다. 새 대화로 다시 시작해 주세요.");
    }

    private static BusinessException badImage() {
        return invalid("붙인 그림을 읽을 수 없습니다. PNG·JPG·WEBP 그림만 보낼 수 있습니다.");
    }

    private static BusinessException imageTooLarge() {
        return invalid("그림은 한 장에 1MB 까지 보낼 수 있습니다.");
    }

    private static BusinessException badRequest() {
        return invalid(BAD_REQUEST_MESSAGE);
    }
}
