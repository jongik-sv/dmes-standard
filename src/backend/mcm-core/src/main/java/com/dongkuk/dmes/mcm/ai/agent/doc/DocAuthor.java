package com.dongkuk.dmes.mcm.ai.agent.doc;

import com.dongkuk.dmes.mcm.ai.agent.AgentLlm;
import com.dongkuk.dmes.mcm.ai.agent.report.ReportWriter;
import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.help.load.HelpStore;
import com.dongkuk.dmes.mcm.help.model.HelpAudience;
import com.dongkuk.dmes.mcm.help.model.HelpDocument;
import com.dongkuk.dmes.mcm.help.model.HelpFolder;
import com.dongkuk.dmes.mcm.help.model.HelpSection;
import com.dongkuk.dmes.mcm.job.def.CronSpec;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmMessage;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmReply;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * 요청 한 문장 → 보고서 구성(설계 2026-12-23-ai-scheduled-tasks §12.2). 예약을 등록할 때, 사용자가 화면 앞에 있을 때만 돈다.
 * <ol>
 *   <li>기본 프롬프트를 쓰고, 사용자에게 할당된 맞춤 레포트 가운데 자료를 고른다.</li>
 *   <li>자료를 거르고 묶는 방법과 쪽 구성을 만든다. 서버가 실제로 조회해 보고, 오류가 있으면 고칠 것만 돌려준다.</li>
 * </ol>
 * 업무 기준은 맞춤 레포트를 만든 사람이 정한 그대로다. 모델은 조회문을 쓰지도 보지도 않고, 자료의 이름·설명·조건·열과 도움말만 받는다.
 * <b>조회 결과의 값은 보내지 않는다</b> — 오류 문구도 행 수와 열 이름까지만 적는다.
 */
public class DocAuthor {

    /**
     * @param prompt  사용자가 고친 기본 프롬프트. 비면 AI 가 쓴다
     * @param extra   추가 프롬프트
     * @param pageId  요청할 때 열려 있던 화면
     * @param repeats 되풀이 주기(「매월 1일 07:00」). 한 번만 실행하면 null
     * @param keep    양식 고정 — 쪽·차트·표를 그대로 둘 지금 구성. 새로 구성하면 null
     */
    public record Ask(String request, String prompt, String extra, String pageId, String repeats, DocPlan keep) {}

    public record Draft(DocPlan plan, String prompt) {}

    static final int MAX_ATTEMPTS = 8;
    static final int MAX_ADJUST = 4;
    /** 글 다듬기만 남았으면 이만큼 고친 뒤 받아들인다 — 어긴 문장은 보고서에서 빠진다. */
    static final int MAX_POLISH = 3;
    /** 쓸 수 있는 구성을 만든 뒤 고치다가 이만큼 망가지면 멈춘다. */
    static final int MAX_BROKEN = 2;
    private static final String ASK_IT = "보고서는 IT 담당자가 확인해 등록한 맞춤 레포트의 자료로만 만듭니다. IT 담당자에게 필요한 맞춤 레포트의 등록과 할당을 요청하세요";
    static final String NO_SOURCE = "요청에 맞는 자료가 없습니다. " + ASK_IT;
    static final int MAX_SOURCES = 4;
    private static final int MAX_NAMES = 5;
    private static final Pattern DATE_WORD = Pattern.compile("\\s*\\((?:today|yesterday|yearStart|(?:month|prevMonth)(?:Start|End))(?:\\s*[~,]\\s*\\w+)?\\)");
    static final int MAX_SECTIONS = 6;
    static final int SECTION_CHARS = 6_000;
    static final int HELP_CHARS = 24_000;
    static final int MAX_PROMPT = 4_000;
    private static final int MAX_PROBLEMS = 12;
    private static final int MAX_SCREENS = 2;

    private static final Pattern NAMED_PERIOD = Pattern.compile("\\d{4}\\s*[년.-]|(?<!\\d)\\d{1,2}\\s*(?:월|분기)(?!\\s*(?:간|동안))");
    private static final Pattern NAME_TAIL = Pattern.compile("(관리|조회|현황|등록|화면|샘플)$");
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Logger log = LoggerFactory.getLogger(DocAuthor.class);

    private final AgentLlm llm;
    private final DocQueries queries;
    private final HelpStore help;

    public DocAuthor(AgentLlm llm, DocQueries queries, HelpStore help) {
        this.llm = llm;
        this.queries = queries;
        this.help = help;
    }

    public boolean available() {
        return llm.available();
    }

    public String model() {
        return llm.model();
    }

    /** @param visible 사용자가 볼 수 있는 화면(OBJECT_ID)인지 — 볼 수 없는 화면의 도움말은 모델에 주지 않는다 @param itHelp IT 담당자 도움말도 참고할지 */
    public Draft draft(Ask ask, Predicate<String> visible, boolean itHelp, ReportWriter.CallListener listener) {
        if (ask.keep() != null) return adjust(ask, listener);
        long startedAt = System.nanoTime();
        Map<String, String> sections = sections(ask, visible, itHelp);
        List<DocSources.Head> heads = queries.sources().mine();
        if (heads.isEmpty()) throw refused(NO_SOURCE);
        DocSources.Session session = queries.open();
        // 요청한 대상을 다루는 자료만 고르게 한다. 다른 자료는 목록에 보이지 않으므로 대신 쓸 수 없다.
        List<DocFit.Subject> subjects = fit(ask, heads, session, listener);
        Set<String> known = new LinkedHashSet<>(subjects.stream().flatMap(s -> s.sources().stream()).toList());
        heads = heads.stream().filter(h -> known.contains(h.id())).toList();
        JsonNode pick = pick(ask, heads, known, sections, listener);
        Set<String> chosen = new LinkedHashSet<>(strings(pick.path("sources")).stream().filter(known::contains).distinct().limit(MAX_SOURCES).toList());
        if (chosen.isEmpty()) throw refused(pick.path("error").isTextual() ? pick.path("error").asText().strip() + " " + NO_SOURCE : NO_SOURCE);
        for (DocFit.Subject s : subjects) if (s.sources().stream().noneMatch(chosen::contains)) chosen.add(s.sources().get(0));
        String written = plain(pick.path("prompt").asText(""));
        // 되풀이하는 예약인데 프롬프트에 짚은 달이 있으면, AI 가 기간만 바꿔 쓴 프롬프트로 바꾼다.
        boolean rewritten = ask.repeats() != null && !blank(ask.prompt()) && !blank(written) && NAMED_PERIOD.matcher(ask.prompt()).find();
        String prompt = blank(ask.prompt()) || rewritten ? written : ask.prompt().strip();

        StringBuilder user = new StringBuilder(when(ask)).append("[요청]\n").append(ask.request()).append("\n\n[프롬프트]\n").append(prompt).append('\n');
        if (!blank(ask.extra())) user.append("\n[추가 프롬프트 — 위 프롬프트와 다르면 이것을 따른다]\n").append(ask.extra().strip()).append('\n');
        user.append("\n[자료]\n").append(describe(chosen, session)).append("\n[도움말]\n").append(helpText(sections, strings(pick.path("sections"))));

        DocPlan plan = plan(user.toString(), session, ask, numbersIn(ask.request(), prompt, ask.extra(), String.valueOf(LocalDate.now(CronSpec.ZONE).getYear())), String.join(" ", ask.request(), prompt, ask.extra() == null ? "" : ask.extra()), listener);
        log.info("[aiAgent] 보고서 구성 끝 queries={} pages={} ms={}", plan.queries().size(), plan.pages().size(), (System.nanoTime() - startedAt) / 1_000_000L);
        return new Draft(plan, follows(ask, session) || plan.rolls() ? DocPeriod.relative(prompt, session.today()) : prompt);
    }

    /** 자료의 이름·조건·열. 기본 조건으로 한 번 조회해 열의 종류를 함께 적는다 — 조회하지 못하면 종류 없이 적는다. */
    private static String describe(Collection<String> ids, DocSources.Session session) {
        StringBuilder sb = new StringBuilder();
        for (String id : ids) {
            DocSource source = session.source(id);
            try {
                DocSources.Fetched data = session.fetch(id, Map.of());
                sb.append(source.describe(data.fields(), DocPivot.kinds(data))).append("기본 조건으로 조회한 행 수: ").append(data.rows().size()).append('\n');
            } catch (BusinessException e) {
                sb.append(source.describe(source.fields(), Map.of())).append("기본 조건으로는 조회하지 못했습니다: ").append(e.getMessage()).append('\n');
            }
            sb.append('\n');
        }
        return sb.toString();
    }

    // ── 양식 고정 ────────────────────────────────────────────────────

    /** 지금 구성의 쪽·차트·표를 그대로 두고 기간·조건과 글만 고친다. */
    private Draft adjust(Ask ask, ReportWriter.CallListener listener) {
        DocSources.Session session = queries.open();
        boolean follows = follows(ask, session);
        DocPlan keep = follows ? ask.keep().relative(session.today()) : ask.keep();
        String prompt = ask.prompt() == null ? "" : follows ? DocPeriod.relative(ask.prompt().strip(), session.today()) : ask.prompt().strip();
        Set<String> mine = new LinkedHashSet<>(keep.queries().stream().map(DocPlan.Query::source).toList());
        for (DocFit.Subject s : fit(ask, queries.sources().mine(), session, listener)) {
            if (s.sources().stream().noneMatch(mine::contains)) throw refused("양식을 고정한 채로는 만들 수 없습니다. 지금 양식에는 「" + s.word() + "」 자료가 없습니다. 「양식 고정」을 해제하고 다시 구성하세요");
        }
        StringBuilder user = new StringBuilder(when(ask)).append("[요청]\n").append(ask.request()).append("\n\n[기본 프롬프트]\n").append(blank(prompt) ? "(없음)" : prompt).append('\n');
        if (!blank(ask.extra())) user.append("\n[추가 프롬프트]\n").append(ask.extra().strip()).append('\n');
        user.append("\n[지금 구성]\n").append(keep.toJson()).append("\n\n[자료]\n").append(describe(keep.queries().stream().map(DocPlan.Query::source).distinct().toList(), session));
        Set<String> said = numbersIn(ask.request(), prompt, ask.extra(), String.valueOf(LocalDate.now(CronSpec.ZONE).getYear()));
        List<LlmMessage> messages = new ArrayList<>(List.of(LlmMessage.user(user.toString())));
        for (int attempt = 1; attempt <= MAX_ADJUST; attempt++) {
            String text = chat(DocPrompts.ADJUST, messages, listener);
            JsonNode node = object(text);
            if (node != null && node.path("error").isTextual() && node.size() == 1) {
                throw refused("양식을 고정한 채로는 만들 수 없습니다. " + node.path("error").asText().strip() + " 「양식 고정」을 해제하고 다시 구성하세요");
            }
            List<String> problems = new ArrayList<>();
            if (node == null) problems.add("JSON 형식이 아닙니다");
            else {
                try {
                    DocPlan next = DocPlan.parse(keep.adjusted(node, said));
                    if (follows || next.rolls()) next = next.relative(session.today());
                    for (DocPlan.Query q : next.queries()) {
                        try {
                            queries.table(q, session);
                        } catch (BusinessException e) {
                            problems.add(q.id() + ": " + e.getMessage());
                        }
                    }
                    if (ask.repeats() != null) {
                        problems.addAll(fixed(next, session));
                        problems.addAll(DocPeriod.dated(next, session.today(), periodTexts(ask)));
                    }
                    if (problems.isEmpty()) problems.addAll(DocPeriod.problems(next, session, ask.repeats() != null, periodTexts(ask)));
                    if (problems.isEmpty()) problems.addAll(DocFit.unfiltered(next, session, own(ask)));
                    if (problems.isEmpty()) {
                        String written = plain(node.path("prompt").asText(""));
                        if (follows || next.rolls()) written = DocPeriod.relative(written, session.today());
                        log.info("[aiAgent] 양식을 고정하고 조건만 고쳤습니다 시도={}", attempt);
                        return new Draft(next, blank(written) ? prompt : written);
                    }
                } catch (DocPlan.Invalid e) {
                    problems.addAll(e.problems());
                }
            }
            log.debug("[aiAgent] 양식 고정 고칠 것 {}", problems);
            messages.add(LlmMessage.assistant(blank(text) ? "(빈 답)" : text));
            messages.add(LlmMessage.user("아래를 고쳐 바꿀 것 전체를 JSON 으로 다시 쓰세요.\n- " + String.join("\n- ", problems.stream().limit(MAX_PROBLEMS).toList())));
        }
        throw new BusinessException(ErrorCode.BUSINESS_ERROR, "양식을 고정한 채로 기간과 조건을 바꾸지 못했습니다. 「양식 고정」을 해제하고 다시 구성하세요");
    }

    /** 사용자가 직접 쓴 말. 프롬프트는 AI 가 쓴 것일 수 있어 넣지 않는다. */
    private static String own(Ask ask) {
        return ask.request() + " " + (ask.extra() == null ? "" : ask.extra());
    }

    /** 사용자에게 보일 프롬프트 — 상대 날짜의 영어 이름은 뺀다. */
    private static String plain(String prompt) {
        return cut(DATE_WORD.matcher(prompt.strip()).replaceAll(""), MAX_PROMPT);
    }

    /** 기간을 견줄 글. AI 가 방금 쓴 프롬프트는 틀릴 수 있으므로 넣지 않는다. */
    private static List<String> periodTexts(Ask ask) {
        return Stream.of(ask.extra(), ask.prompt(), ask.request()).filter(t -> !blank(t)).toList();
    }

    /** 이번 달·지난달을 상대 날짜로 옮길지 — 되풀이하거나, 사용자가 「지난달」 이라고 말했을 때. */
    private static boolean follows(Ask ask, DocSources.Session session) {
        return DocPeriod.saidRelative(own(ask)) || ask.repeats() != null && DocPeriod.follows(session.today(), periodTexts(ask));
    }

    /** 되풀이하는데 늘 같은 기간을 조회하게 되는 곳. */
    private static List<String> fixed(DocPlan plan, DocSources.Session session) {
        List<String> out = new ArrayList<>();
        if (!plan.fixedDates().isEmpty()) out.add("되풀이하는 보고서인데 조건에 고정한 날짜가 남았습니다: " + String.join(", ", plan.fixedDates()) + ". 상대 날짜(prevMonthStart 등)로 바꾸세요");
        for (DocPlan.Query q : plan.queries()) {
            for (DocSource.Param p : session.source(q.source()).params()) {
                if (p.fixedDefault() && !q.params().containsKey(p.name())) out.add(q.id() + ": 조회 조건 " + p.name() + " 의 기본값이 고정된 날짜입니다. params 에 상대 날짜를 적으세요");
            }
        }
        return out;
    }

    // ── 0단계 ────────────────────────────────────────────────────────

    /** 요청한 대상마다 그것을 다루는 자료. 하나라도 없으면 만들지 않는다 — 비슷한 자료로 만든 보고서는 틀린 줄 알기 어렵다. */
    private List<DocFit.Subject> fit(Ask ask, List<DocSources.Head> heads, DocSources.Session session, ReportWriter.CallListener listener) {
        StringBuilder user = new StringBuilder("[요청]\n").append(ask.request()).append('\n');
        if (!blank(ask.extra())) user.append("\n[추가 프롬프트]\n").append(ask.extra().strip()).append('\n');
        user.append("\n[자료 목록]\n");
        for (DocSources.Head h : heads) user.append(h.id()).append(" | ").append(h.name()).append(" | ").append(h.description()).append('\n');
        List<LlmMessage> messages = new ArrayList<>(List.of(LlmMessage.user(user.toString())));
        List<DocFit.Subject> found = List.of();
        for (int attempt = 1; attempt <= 2 && found.isEmpty(); attempt++) {
            String text = chat(DocPrompts.FIT, messages, listener);
            found = DocFit.subjects(object(text), own(ask), heads, session);
            messages.add(LlmMessage.assistant(blank(text) ? "(빈 답)" : text));
            messages.add(LlmMessage.user("word 에는 보고서의 대상을 요청에 적힌 글자 그대로 쓰세요. JSON 하나만 다시 쓰세요."));
        }
        log.debug("[aiAgent] 요청한 대상 {}", found);
        String names = " 지금 사용할 수 있는 자료: " + String.join(", ", heads.stream().limit(MAX_NAMES).map(DocSources.Head::name).toList()) + (heads.size() > MAX_NAMES ? " 외 " + (heads.size() - MAX_NAMES) + "개" : "");
        if (found.isEmpty()) throw refused("무엇에 대한 보고서인지 알 수 없습니다. 「요청」 에 자료 이름을 넣어 다시 시도하세요." + names);
        List<String> missing = found.stream().filter(s -> s.sources().isEmpty()).map(s -> "「" + s.word() + "」").toList();
        if (!missing.isEmpty()) throw refused(String.join(", ", missing) + " 자료가 없습니다. " + ASK_IT + "." + names);
        return found;
    }

    // ── 1단계 ────────────────────────────────────────────────────────

    private JsonNode pick(Ask ask, List<DocSources.Head> heads, Set<String> known, Map<String, String> sections, ReportWriter.CallListener listener) {
        StringBuilder user = new StringBuilder(when(ask)).append("[요청]\n").append(ask.request()).append('\n');
        if (!blank(ask.prompt())) user.append("\n[기본 프롬프트]\n").append(ask.prompt().strip()).append('\n');
        if (!blank(ask.extra())) user.append("\n[추가 프롬프트]\n").append(ask.extra().strip()).append('\n');
        user.append("\n[자료 목록]\n");
        for (DocSources.Head h : heads) user.append(h.id()).append(" | ").append(h.name()).append(" | ").append(h.description()).append('\n');
        user.append("\n[도움말 절 목록]\n");
        for (String ref : sections.keySet()) user.append(ref).append('\n');
        List<LlmMessage> messages = new ArrayList<>(List.of(LlmMessage.user(user.toString())));
        for (int attempt = 1; attempt <= 2; attempt++) {
            String text = chat(DocPrompts.PICK, messages, listener);
            JsonNode node = object(text);
            boolean refused = node != null && strings(node.path("sources")).stream().noneMatch(known::contains);
            if (node != null && (!refused || attempt == 2)) return node;
            messages.add(LlmMessage.assistant(blank(text) ? "(빈 답)" : text));
            // 예약이라는 말에 걸려 거절하거나 목록에 없는 이름을 고를 때가 있다 — 자료가 정말 없는지 한 번 더 보게 한다.
            messages.add(LlmMessage.user(refused ? "예약과 실행은 시스템이 합니다. 자료 목록을 다시 보고, 요청한 대상의 자료가 있으면 목록의 주소로 골라 JSON 전체를 쓰세요. 정말 없을 때만 error 로 답하세요."
                    : "JSON 하나만 다시 쓰세요. 요청에 맞는 자료가 목록에 없으면 {\"error\":\"어떤 자료가 없는지 한 문장\"} 으로 답하세요."));
            if (node == null) log.debug("[aiAgent] 자료 고르기 답이 JSON 이 아닙니다 {}", cut(text == null ? "" : text, 300));
        }
        // 자료가 없을 때 모델이 JSON 대신 말로 거절하기도 한다.
        throw refused(NO_SOURCE);
    }

    // ── 2단계 ────────────────────────────────────────────────────────

    private DocPlan plan(String user, DocSources.Session session, Ask ask, Set<String> saidNumbers, String said, ReportWriter.CallListener listener) {
        List<LlmMessage> messages = new ArrayList<>(List.of(LlmMessage.user(user)));
        String current = null;
        Checked best = null;
        int polished = 0;
        int broken = 0;
        List<String> before = List.of();
        for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            String text = chat(DocPrompts.PLAN, messages, listener);
            JsonNode node = object(text);
            Checked checked;
            if (node == null) checked = new Checked(null, null, List.of("JSON 형식이 아닙니다"), List.of());
            else {
                current = current == null ? node.toString() : DocPlan.merge(current, node.toString());
                checked = check(current, session, ask, saidNumbers, said);
            }
            boolean usable = checked.hard().isEmpty();
            if (usable && (best == null || checked.soft().size() <= best.soft().size())) best = checked;
            // 쓸 수 있는 구성이 이미 있으면 다듬다가 망가져도 그것을 쓴다.
            if (best != null && (usable ? checked.soft().isEmpty() || ++polished > MAX_POLISH : ++broken >= MAX_BROKEN)) break;
            List<String> all = new ArrayList<>(checked.hard());
            all.addAll(checked.soft());
            // 같은 지적이 그대로 남으면 더 시켜도 고치지 못한다.
            if (best != null && all.equals(before)) break;
            before = all;
            log.info("[aiAgent] 보고서 구성을 고칩니다 시도={} 오류={} 다듬기={}", attempt, checked.hard().size(), checked.soft().size());
            log.debug("[aiAgent] 고칠 것 {}", all);
            messages.add(LlmMessage.assistant(blank(text) ? "(빈 답)" : text));
            messages.add(LlmMessage.user("아래를 고치세요. " + (current == null ? "JSON 전체를 다시 쓰세요." : "고친 부분만 JSON 으로 답하세요.") + "\n- "
                    + String.join("\n- ", all.stream().limit(MAX_PROBLEMS).toList())));
        }
        if (best != null) return DocLint.clean(best.plan(), best.data(), saidNumbers, said);
        throw failed();
    }

    /** @param hard 고치지 않으면 보고서를 만들 수 없는 것 @param soft 그대로 두면 문장이 빠지거나 보기 나쁜 것 */
    record Checked(DocPlan plan, DocData data, List<String> hard, List<String> soft) {}

    Checked check(String json, DocSources.Session session, Ask ask, Set<String> saidNumbers, String said) {
        DocPlan plan;
        try {
            plan = DocPlan.parse(json);
            if (follows(ask, session) || plan.rolls()) plan = plan.relative(session.today());
        } catch (DocPlan.Invalid e) {
            return new Checked(null, null, e.problems(), List.of());
        }
        List<String> hard = new ArrayList<>();
        List<String> soft = new ArrayList<>();
        DocData data = new DocData();
        for (DocPlan.Query q : plan.queries()) {
            try {
                DocData.Table t = queries.table(q, session);
                data.put(t);
                if (t.rows().isEmpty()) soft.add(q.id() + ": 결과가 0행입니다. where 의 값이 맞는지 확인하세요. 요청한 기간이나 조건을 넓히지는 마세요. 그 기간에 자료가 없는 것이면 그대로 두세요");
            } catch (BusinessException e) {
                hard.add(q.id() + ": " + e.getMessage());
            }
        }
        boolean repeats = ask.repeats() != null;
        if (hard.isEmpty()) {
            hard.addAll(DocPeriod.problems(plan, session, repeats, periodTexts(ask)));
            hard.addAll(DocFit.unfiltered(plan, session, own(ask)));
            if (repeats) hard.addAll(DocPeriod.dated(plan, session.today(), periodTexts(ask)));
        }
        if (!hard.isEmpty()) return new Checked(plan, data, hard, List.of());
        if (repeats) soft.addAll(fixed(plan, session));
        soft.addAll(DocLint.problems(plan, data, saidNumbers, said));
        return new Checked(plan, data, hard, soft);
    }

    /** 「11월」 처럼 연도 없이 짚은 기간을 정하는 기준과, 그 기간을 고정할지(한 번) 실행하는 날에 맞출지(되풀이). */
    private static String when(Ask ask) {
        return "[오늘]\n" + LocalDate.now(CronSpec.ZONE) + "\n\n[실행]\n" + (ask.repeats() == null ? "한 번" : "되풀이 — " + ask.repeats()) + "\n\n";
    }

    private static Set<String> numbersIn(String... texts) {
        Set<String> out = new LinkedHashSet<>();
        for (String t : texts) {
            if (t == null) continue;
            Matcher m = Pattern.compile("\\d[\\d,.]*").matcher(t);
            while (m.find()) out.add(DocLint.digits(m.group()));
        }
        return out;
    }

    // ── 도움말 ───────────────────────────────────────────────────────

    /** 요청에 이름이 나온 화면의 도움말 절(주소·제목 → 글). 이름이 없고 「이 화면」이라고 했으면 열려 있던 화면. */
    private Map<String, String> sections(Ask ask, Predicate<String> visible, boolean itHelp) {
        String said = tight(ask.request() + " " + (ask.prompt() == null ? "" : ask.prompt()) + " " + (ask.extra() == null ? "" : ask.extra()));
        List<HelpFolder> all = help.library().folders().stream().filter(f -> f.objectId() != null && visible.test(f.objectId())).toList();
        List<HelpFolder> found = all.stream().filter(f -> mentioned(f, said)).sorted(Comparator.comparingInt((HelpFolder f) -> -name(f).length())).limit(MAX_SCREENS).toList();
        if (found.isEmpty() && ask.pageId() != null && said.matches(".*(이화면|현재화면|지금화면|여기).*")) {
            found = all.stream().filter(f -> ask.pageId().equals(f.pageId())).toList();
        }
        Map<String, String> out = new LinkedHashMap<>();
        for (HelpFolder f : found) {
            for (HelpAudience audience : itHelp ? List.of(HelpAudience.IT, HelpAudience.USER) : List.of(HelpAudience.USER)) {
                HelpDocument doc = f.main(audience);
                if (doc == null || doc.generated()) continue;
                for (HelpSection s : doc.sections()) out.put(doc.ref() + "#" + s.slug() + " | " + s.plainTitle(), s.text());
            }
        }
        return out;
    }

    private static boolean mentioned(HelpFolder f, String said) {
        String name = name(f);
        if (name.length() < 3) return false;
        String stem = NAME_TAIL.matcher(name).replaceAll("");
        return said.contains(name) || stem.length() >= 4 && said.contains(stem);
    }

    private static String name(HelpFolder f) {
        HelpDocument doc = f.main(HelpAudience.USER);
        return doc == null ? "" : tight(doc.name());
    }

    private static String helpText(Map<String, String> sections, List<String> refs) {
        StringBuilder sb = new StringBuilder();
        int count = 0;
        for (String ref : refs) {
            String key = sections.keySet().stream().filter(k -> k.equals(ref) || k.startsWith(ref + " |")).findFirst().orElse(null);
            if (key == null || sb.length() > HELP_CHARS || ++count > MAX_SECTIONS) continue;
            sb.append(cut(sections.get(key), SECTION_CHARS)).append("\n\n");
        }
        return sb.isEmpty() ? "(없음)" : cut(sb.toString(), HELP_CHARS);
    }

    // ── 모델 호출 ────────────────────────────────────────────────────

    private String chat(String system, List<LlmMessage> messages, ReportWriter.CallListener listener) {
        long startedAt = System.nanoTime();
        LlmReply reply;
        try {
            reply = llm.client().chat(system, List.copyOf(messages), List.of(), llm.options());
        } catch (RuntimeException e) {
            listener.onCall(new ReportWriter.Call(null, (System.nanoTime() - startedAt) / 1_000_000L, false));
            log.warn("[aiAgent] 보고서 구성 AI 호출 실패 종류={}", e.getClass().getSimpleName());
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, "AI 서버에 연결하지 못해 보고서를 구성하지 못했습니다. 잠시 뒤 다시 시도하세요");
        }
        listener.onCall(new ReportWriter.Call(reply.usage(), (System.nanoTime() - startedAt) / 1_000_000L, true));
        return reply.text();
    }

    /** 답에서 JSON 객체를 꺼낸다. 앞뒤 말과 코드 울타리는 버린다. 읽지 못하면 null. */
    static JsonNode object(String text) {
        if (text == null) return null;
        int a = text.indexOf('{');
        int b = text.lastIndexOf('}');
        if (a < 0 || b <= a) return null;
        String body = text.substring(a, b + 1);
        for (String candidate : body.startsWith("{{") ? List.of(body, body.substring(1), body.substring(1, body.length() - 1)) : List.of(body)) {
            try {
                JsonNode n = JSON.readTree(candidate);
                if (n != null && n.isObject()) return n;
            } catch (JsonProcessingException e) {
                // 다음 모양을 본다
            }
        }
        return null;
    }

    private static List<String> strings(JsonNode n) {
        List<String> out = new ArrayList<>();
        for (JsonNode x : n) if (x.isTextual()) out.add(x.asText().strip());
        return out;
    }

    private static String tight(String s) {
        return s.replaceAll("[\\s·()「」\\[\\]_-]+", "").toLowerCase(Locale.ROOT);
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }

    private static String cut(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max) + "…";
    }

    private static BusinessException refused(String message) {
        return new BusinessException(ErrorCode.BUSINESS_ERROR, cut(message, 300));
    }

    private static BusinessException failed() {
        return new BusinessException(ErrorCode.BUSINESS_ERROR, "보고서를 구성하지 못했습니다. 요청이나 추가 프롬프트를 조금 바꿔 다시 시도하세요");
    }
}
