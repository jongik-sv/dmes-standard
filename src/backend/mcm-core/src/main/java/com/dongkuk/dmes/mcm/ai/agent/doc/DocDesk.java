package com.dongkuk.dmes.mcm.ai.agent.doc;

import com.dongkuk.dmes.mcm.ai.agent.run.AgentAccess;
import com.dongkuk.dmes.mcm.ai.agent.store.AgentRunStore;
import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.security.service.ScreenVisibility;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 예약 화면·AI 도우미와 보고서 구성 사이의 창구 — 권한·하루 한도를 보고 구성을 만들며, 저장할 구성을 다시 검사한다.
 * AI 를 기다리는 동안(수십 초) DB 연결을 쥐지 않도록 OASIS 가 연 트랜잭션을 내려놓고 돈다({@code AiPanelService} 와 같은 이유).
 */
public class DocDesk {

    static final int MAX_CALLS_PER_DAY = 200;
    static final int MAX_REQUEST = 500;
    static final int MAX_EXTRA = 2_000;

    private final DocAuthor author;
    private final AgentAccess access;
    private final AgentRunStore runs;
    private final ScreenVisibility screens;
    private final TransactionTemplate outside;
    /** 지금 구성하는 사용자 — 한 사람이 동시에 여러 번 시키지 못하게. */
    private final Set<String> working = ConcurrentHashMap.newKeySet();

    public DocDesk(DocAuthor author, AgentAccess access, AgentRunStore runs, ScreenVisibility screens, PlatformTransactionManager transactionManager) {
        this.author = author;
        this.access = access;
        this.runs = runs;
        this.screens = screens;
        this.outside = new TransactionTemplate(transactionManager);
        this.outside.setPropagationBehavior(TransactionDefinition.PROPAGATION_NOT_SUPPORTED);
    }

    /** AI 가 구성하는 보고서를 이 사용자가 만들 수 없는 이유. 되면 빈 값. */
    public Optional<String> deny(String userId) {
        if (!author.available()) return Optional.of("AI 도우미가 꺼져 있어 보고서를 구성할 수 없습니다");
        return access.denyRun(userId, List.of());
    }

    /** 요청 → 기본 프롬프트·구성. 저장하지 않는다. */
    public Map<String, Object> draft(String userId, DocAuthor.Ask ask) {
        if (blank(ask.request()) && blank(ask.prompt())) throw invalid("어떤 보고서를 만들지 요청을 입력해 주세요");
        if (length(ask.request()) > MAX_REQUEST) throw invalid("요청은 " + MAX_REQUEST + "자까지입니다");
        checkPrompts(ask.prompt(), ask.extra());
        deny(userId).ifPresent(reason -> {
            throw new BusinessException(ErrorCode.ACCESS_DENIED, reason);
        });
        if (runs.draftCallsToday(userId) >= MAX_CALLS_PER_DAY) throw invalid("오늘 쓸 수 있는 보고서 구성 횟수를 모두 썼습니다. 내일 다시 시도하세요");
        boolean itHelp = access.canReadItHelp(userId);
        ScreenVisibility.Scope scope = screens.scopeOf(userId);
        if (!working.add(userId)) throw invalid("보고서를 이미 구성하고 있습니다. 끝난 뒤 다시 시도하세요");
        try {
            DocAuthor.Draft d = outside.execute(s -> author.draft(new DocAuthor.Ask(blank(ask.request()) ? "프롬프트에 따라 보고서를 만든다" : ask.request().strip(),
                            ask.prompt(), ask.extra(), ask.pageId(), ask.repeats(), ask.keep()), scope::includes, itHelp,
                    call -> runs.usage(userId, AgentRunStore.REF_DRAFT, author.model(), call.usage() == null ? null : call.usage().inputTokens(),
                            call.usage() == null ? null : call.usage().outputTokens(), call.elapsedMs(), call.ok())));
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("title", d.plan().title());
            out.put("promptTxt", d.prompt());
            out.put("planJson", d.plan().toJson());
            out.putAll(view(d.plan()));
            return out;
        } finally {
            working.remove(userId);
        }
    }

    /** 화면이 보낸 구성을 검사한다 — 브라우저를 거쳐 온 값이라 모양과, 이 사용자가 그 자료를 모두 쓸 수 있는지를 다시 본다. */
    public DocPlan verified(String userId, String planJson) {
        if (blank(planJson)) throw invalid("[AI로 구성]을 눌러 보고서를 구성해 주세요");
        DocPlan plan;
        try {
            plan = DocPlan.parse(planJson);
        } catch (DocPlan.Invalid e) {
            throw invalid("보고서 구성이 잘못되었습니다. 다시 구성해 주세요");
        }
        access.denyRun(userId, DocSources.reportIds(plan)).ifPresent(reason -> {
            throw new BusinessException(ErrorCode.ACCESS_DENIED, reason);
        });
        return plan;
    }

    public static void checkPrompts(String prompt, String extra) {
        if (length(prompt) > DocAuthor.MAX_PROMPT) throw invalid("기본 프롬프트는 " + DocAuthor.MAX_PROMPT + "자까지입니다");
        if (length(extra) > MAX_EXTRA) throw invalid("추가 프롬프트는 " + MAX_EXTRA + "자까지입니다");
    }

    /** 화면에 보일 쪽 목록, 사용 자료, 조건에 고정된 날짜. 저장된 구성을 읽을 수 없으면 빈 목록이다. */
    public Map<String, Object> view(String planJson) {
        try {
            return view(DocPlan.parse(planJson));
        } catch (DocPlan.Invalid e) {
            return Map.of("outline", List.of(), "tables", List.of(), "fixedDates", List.of());
        }
    }

    public Map<String, Object> view(DocPlan plan) {
        return Map.of("outline", plan.outline(), "tables", access.reportNames(DocSources.reportIds(plan)), "fixedDates", plan.fixedDates());
    }

    private static int length(String s) {
        return s == null ? 0 : s.strip().length();
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }

    private static BusinessException invalid(String message) {
        return new BusinessException(ErrorCode.INVALID_VALUE, message);
    }
}
