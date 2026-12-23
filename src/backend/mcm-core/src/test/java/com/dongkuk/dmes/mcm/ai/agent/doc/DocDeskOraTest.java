package com.dongkuk.dmes.mcm.ai.agent.doc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.mcm.ai.agent.AgentLlm;
import com.dongkuk.dmes.mcm.ai.agent.run.AgentAccess;
import com.dongkuk.dmes.mcm.ai.agent.store.AgentRunStore;
import com.dongkuk.dmes.mcm.help.load.HelpStore;
import com.dongkuk.dmes.mcm.help.model.HelpLibrary;
import com.dongkuk.dmes.mcm.security.service.ScreenVisibility;
import com.dongkuk.dmes.mcm.job.def.CronSpec;
import com.dongkuk.dmes.mcm.userq.UserQueryOraConfig;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryAssignRepository;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryDefRepository;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryStore;
import com.dongkuk.dmes.mcm.userq.service.UserQueryService;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmClient;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmMessage;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmReply;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmUsage;
import com.dongkuk.dmes.mcm.widget.query.WidgetQueryDataSource;
import com.dongkuk.dmes.mcm.widget.query.WidgetQueryExecutor;
import com.dongkuk.dmes.mcm.widget.common.WidgetUserContext;
import com.dongkuk.dmes.mcm.widget.common.WidgetUserContextResolver;
import com.dongkuk.dmes.mcm.widget.def.repository.WidgetDefRepository;
import java.time.YearMonth;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;

/** 보고서 구성 — 할당된 맞춤 레포트만 쓰는지, AI 답을 실제로 조회해 보고 고치게 하는 흐름, 모델에 자료의 값과 조회문이 가지 않는지. */
@SpringJUnitConfig(UserQueryOraConfig.class)
class DocDeskOraTest {

    private static final String PICK = "{\"title\":\"사용자 현황\",\"prompt\":\"- 목적: 사용자 수를 본다\",\"sources\":[\"report/DOC_USER\",\"report/DOC_OTHER\"],\"sections\":[]}";
    private static final String FIT = "{\"subjects\":[{\"word\":\"사용자\",\"sources\":[\"report/DOC_USER\"]}]}";
    private static final String SECRET = "비밀이름";
    private static final String CNT = "{\"key\":\"USER_CNT\",\"label\":\"사용자\",\"fmt\":\"int\",\"agg\":\"count\"}";

    @Autowired DataSource dataSource;
    @Autowired JdbcTemplate jdbc;
    @Autowired PlatformTransactionManager txManager;
    @Autowired UserQueryDefRepository defs;
    @Autowired UserQueryAssignRepository assigns;
    @Autowired UserQueryStore queryStore;

    private DocDesk desk;
    private String deny;
    private final Deque<String> replies = new ArrayDeque<>();
    private final List<String> sent = new ArrayList<>();

    @BeforeEach
    void setUp() {
        clean();
        for (String id : List.of("DOC_USER", "DOC_OTHER")) {
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_USRQ_DEF (QUERY_ID, QUERY_NM, QUERY_DESC, SQL_TEXT, PARAMS_JSON, COLUMNS_JSON, MAX_ROW_CNT, USE_YN) VALUES (?, ?, '사용자 한 명이 한 행', ?, ?, ?, 100, 'Y')",
                    id, "사용자 목록 " + id, "SELECT 'docA' AS USER_ID, '" + SECRET + "' AS USER_NM, 3 AS LOGIN_CNT, 'x' AS HIDDEN_COL FROM DUAL WHERE :fromDt < :toDt AND (:state IS NULL OR :state = 'USE')",
                    "[{\"name\":\"fromDt\",\"label\":\"등록일\",\"type\":\"daterange\",\"toName\":\"toDt\",\"required\":true,\"default\":\"2026-11-01\",\"toDefault\":\"2026-11-30\"},{\"name\":\"state\",\"label\":\"상태\",\"type\":\"select\",\"options\":[{\"value\":\"USE\",\"label\":\"사용중\"},{\"value\":\"STOP\",\"label\":\"중지됨\"}]}]",
                    "[{\"field\":\"USER_ID\",\"header\":\"사번\"},{\"field\":\"USER_NM\",\"header\":\"이름\"},{\"field\":\"LOGIN_CNT\",\"header\":\"접속 횟수\",\"format\":\"number\",\"sum\":true}]");
        }
        jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_USRQ_ASSIGN (QUERY_ID, USER_ID) VALUES ('DOC_USER', 'docA')");
        WidgetUserContextResolver identity = mock(WidgetUserContextResolver.class);
        when(identity.current()).thenReturn(new WidgetUserContext("docA", "docA", "D100", "생산팀", List.of("D100")));
        DocQueries queries = new DocQueries(new DocSources(new UserQueryService(defs, assigns, queryStore,
                new WidgetQueryExecutor(mock(WidgetDefRepository.class), identity, WidgetQueryDataSource.shared(dataSource)), identity), null));
        LlmClient llm = (system, messages, tools) -> {
            for (LlmMessage m : messages) sent.add(m.toString());
            return new LlmReply(replies.pop(), List.of(), "end_turn", null, new LlmUsage(11L, 7L));
        };
        HelpStore help = mock(HelpStore.class);
        HelpLibrary library = mock(HelpLibrary.class);
        when(help.library()).thenReturn(library);
        when(library.folders()).thenReturn(List.of());
        AgentAccess access = mock(AgentAccess.class);
        when(access.denyRun(anyString(), anyCollection())).thenAnswer(i -> Optional.ofNullable(Set.of("DOC_USER").containsAll(i.getArgument(1)) ? deny : "맞춤 레포트가 할당되어 있지 않습니다"));
        when(access.reportNames(anyCollection())).thenReturn(List.of("사용자 목록"));
        ScreenVisibility screens = mock(ScreenVisibility.class);
        when(screens.scopeOf(anyString())).thenReturn(new ScreenVisibility.Scope(false, Set.of()));
        desk = new DocDesk(new DocAuthor(new AgentLlm(llm, "m", null), queries, help), access, new AgentRunStore(dataSource, "MCMAPUSER"), screens, txManager);
    }

    @AfterEach
    void clean() {
        jdbc.update("DELETE FROM MCMAPUSER.TB_MCM_AI_USAGE WHERE USER_ID = 'docA'");
        for (String t : List.of("TB_MCM_USRQ_ASSIGN", "TB_MCM_USRQ_DEF")) jdbc.update("DELETE FROM MCMAPUSER." + t + " WHERE QUERY_ID LIKE 'DOC!_%' ESCAPE '!'");
    }

    /** 대상 확인과 자료 고르기의 답. */
    private void pick() {
        replies.add(FIT);
        replies.add(PICK);
    }

    /** @param query 조회의 source·params·where @param columns 결과 열 */
    private static String plan(String query, String columns, String text) {
        return "{\"title\":\"사용자 현황\",\"queries\":[{\"id\":\"total\",\"title\":\"합계\"," + query + ",\"columns\":[" + columns + "]}],"
                + "\"pages\":[{\"title\":\"요약\",\"blocks\":[{\"type\":\"text\",\"items\":[\"" + text + "\"]}]}]}";
    }

    private static final String USER = "\"source\":\"report/DOC_USER\"";
    private static final String LAST_MONTH = "\"params\":{\"fromDt\":\"prevMonthStart\",\"toDt\":\"prevMonthEnd\"}";
    /** 시험이 도는 날의 지난달. 요청에 짚는 달로 쓴다. */
    private static final YearMonth LAST = YearMonth.now(CronSpec.ZONE).minusMonths(1);
    private static final String MONTH = LAST.getMonthValue() + "월";
    private static final String NAMED = LAST.getYear() + "년 " + MONTH;
    private static final String FIXED = "\"params\":{\"fromDt\":\"" + LAST.atDay(1) + "\",\"toDt\":\"" + LAST.atEndOfMonth() + "\"}";
    private static final String TEXT = "사용자는 {{total.USER_CNT}}명입니다.";

    private Map<String, Object> draft() {
        return draft(null, null);
    }

    private Map<String, Object> draft(String prompt, String repeats) {
        return desk.draft("docA", new DocAuthor.Ask("사용자 수를 보고서로 만들어줘", prompt, null, null, repeats, null));
    }

    private Map<String, Object> keep(String planJson, String repeats) {
        return desk.draft("docA", new DocAuthor.Ask(MONTH + " 사용자 수를 보고서로 만들어줘", "- 기간: " + NAMED, null, null, repeats, DocPlan.parse(planJson)));
    }

    @Test
    @DisplayName("양식 고정 — 쪽·차트·표·열은 그대로 두고 기간과 글만 바꾼다. 지난달로 고정한 날짜와 글은 서버가 상대 날짜로 바꾸고, 자리·숫자·조회를 새로 만들거나 바꿀 수 없는 날짜가 남으면 고치게 한다")
    void keepForm() {
        String before = plan(USER + "," + FIXED, CNT, MONTH + " 사용자는 {{total.USER_CNT}}명입니다.");
        String good = "{\"prompt\":\"- 기간: 지난달\",\"title\":\"지난달 사용자 현황\",\"queries\":[{\"id\":\"total\"," + LAST_MONTH + ",\"columns\":[]}],"
                + "\"texts\":[{\"from\":\"지난달 사용자는 {{total.USER_CNT}}명입니다.\",\"to\":\"지난달 1일부터 말일까지 사용자는 {{total.USER_CNT}}명입니다.\"}]}";
        replies.add(FIT);
        replies.add("{\"queries\":[{\"id\":\"extra\"}],\"texts\":[{\"from\":\"지난달 사용자는 {{total.USER_CNT}}명입니다.\",\"to\":\"지난달 1일부터 사용자는 77명입니다.\"},{\"from\":\"없는 글\",\"to\":\"글\"}]}");
        replies.add(good);
        Map<String, Object> out = keep(before, "매월 1일 07:00");
        assertThat(replies).isEmpty();
        assertThat(out).containsEntry("title", "지난달 사용자 현황").containsEntry("promptTxt", "- 기간: 지난달").containsEntry("fixedDates", List.of()).containsEntry("outline", List.of("요약: 설명"));
        DocPlan a = DocPlan.parse(before);
        DocPlan b = DocPlan.parse((String) out.get("planJson"));
        assertThat(b.queries().get(0).columns()).isEqualTo(a.queries().get(0).columns());
        assertThat(b.queries().get(0).params()).isEqualTo(Map.of("fromDt", List.of("prevMonthStart"), "toDt", List.of("prevMonthEnd")));
        assertThat(b.pages().get(0).blocks().get(0).texts()).containsExactly("지난달 1일부터 말일까지 사용자는 {{total.USER_CNT}}명입니다.");
        assertThat(String.join("\n", sent)).contains("새 조회를 만들 수 없습니다").contains("자리}} 는 바꿀 수 없습니다").contains("숫자를 새로 쓸 수 없습니다").contains("지금 구성에 없는 글입니다").doesNotContain(SECRET);

        replies.add(FIT);
        replies.add("{}");
        out = keep(before, "매월 1일 07:00");
        b = DocPlan.parse((String) out.get("planJson"));
        assertThat(out).as("AI 가 아무것도 바꾸지 않아도 서버가 지난달로 옮긴다").containsEntry("promptTxt", "- 기간: 지난달").containsEntry("fixedDates", List.of());
        assertThat(b.queries().get(0).params()).isEqualTo(Map.of("fromDt", List.of("prevMonthStart"), "toDt", List.of("prevMonthEnd")));
        assertThat(b.pages().get(0).blocks().get(0).texts()).containsExactly("지난달 사용자는 {{total.USER_CNT}}명입니다.");

        replies.add(FIT);
        replies.add("{}");
        assertThat(keep(before, null)).as("바꿀 것이 없으면 그대로다").containsEntry("planJson", a.toJson()).containsEntry("promptTxt", "- 기간: " + NAMED);
        replies.add(FIT);
        replies.add("{\"error\":\"부서별 표가 더 있어야 합니다.\"}");
        assertThatThrownBy(() -> keep(before, null)).hasMessageContaining("부서별 표가 더 있어야 합니다").hasMessageContaining("「양식 고정」을 해제");
        replies.add(FIT);
        for (int i = 0; i < 4; i++) replies.add("{}");
        String middle = before.replace(LAST.atEndOfMonth().toString(), LAST.atDay(10).toString());
        assertThatThrownBy(() -> keep(middle, "매일 07:00")).as("10일은 옮길 상대 날짜가 없다").hasMessageContaining("기간과 조건을 바꾸지 못했습니다");
        assertThat(String.join("\n", sent)).contains("고정한 날짜가 남았습니다: " + LAST.atDay(10));
        assertThat(replies).isEmpty();
    }

    @Test
    @DisplayName("오늘과 실행 주기를 두 단계에 모두 알린다. 짚은 달이 든 프롬프트는 되풀이할 때만 AI 가 고쳐 쓴 것으로 바꾸고, 되풀이하는데 날짜가 고정되면 고치게 한다")
    void period() {
        String mine = "- 기간: " + NAMED;
        pick();
        replies.add(plan(USER + "," + FIXED, CNT, TEXT));
        assertThat(draft(mine, null)).containsEntry("promptTxt", mine).containsEntry("fixedDates", List.of(LAST.atDay(1).toString(), LAST.atEndOfMonth().toString()));
        assertThat(sent).hasSize(3).filteredOn(m -> !m.contains("[자료 목록]") || m.contains("[오늘]")).hasSize(2).allMatch(m -> m.contains("[오늘]") && m.contains("[실행]") && m.contains("한 번") && !m.contains("되풀이 —"));

        sent.clear();
        pick();
        replies.add(plan(USER, CNT, TEXT));
        replies.add("{\"queries\":[{\"id\":\"total\"," + USER + "," + LAST_MONTH + ",\"columns\":[" + CNT + "]}]}");
        assertThat(draft(mine, "매월 1일 07:00")).containsEntry("promptTxt", "- 목적: 사용자 수를 본다").containsEntry("fixedDates", List.of());
        assertThat(sent).anyMatch(m -> m.contains("되풀이 — 매월 1일 07:00")).anyMatch(m -> m.contains("fromDt 의 기본값이 고정된 날짜입니다"));

        pick();
        replies.add(plan(USER + "," + LAST_MONTH, CNT, TEXT));
        assertThat(draft("- 최근 3개월 추이", "매일 07:00")).as("짚은 달이 없으면 사용자가 쓴 프롬프트를 그대로 둔다").containsEntry("promptTxt", "- 최근 3개월 추이");

        pick();
        replies.add(plan(USER + "," + LAST_MONTH, CNT, TEXT).replace("\"title\":\"사용자 현황\"", "\"title\":\"" + NAMED + " 사용자\""));
        assertThat(ask("사용자 현황")).as("한 번이어도 상대 날짜로 조회하면 글도 지난달이다. 이 결과를 반복으로 등록해도 글과 기간이 맞는다").containsEntry("title", "지난달 사용자");

        pick();
        replies.add(plan(USER + "," + FIXED, CNT, TEXT));
        assertThat(ask("지난달 사용자 현황")).as("지난달이라고 말했으면 AI 가 날짜를 고정해도 상대 날짜로 옮긴다").containsEntry("fixedDates", List.of());
    }

    @Test
    @DisplayName("짚은 달과 다른 기간을 조회하면 고칠 때까지 받아들이지 않는다. 다른 달과 비교하는 요청이면 짚은 달을 조회하는 곳이 있으면 된다")
    void wrongPeriod() {
        String thisMonth = "\"params\":{\"fromDt\":\"monthStart\",\"toDt\":\"monthEnd\"}";
        pick();
        replies.add(plan(USER + "," + thisMonth, CNT, TEXT));
        replies.add(plan(USER + "," + FIXED, CNT, TEXT));
        assertThat(ask(MONTH + " 사용자 현황")).containsEntry("fixedDates", List.of(LAST.atDay(1).toString(), LAST.atEndOfMonth().toString()));
        assertThat(String.join("\n", sent)).contains("요청한 기간은 " + LAST.atDay(1) + "~" + LAST.atEndOfMonth() + " 인데 " + LAST.plusMonths(1).atDay(1));
        assertThat(replies).isEmpty();

        pick();
        for (int i = 0; i < 8; i++) replies.add(plan(USER + "," + thisMonth, CNT, TEXT));
        assertThatThrownBy(() -> ask(MONTH + " 사용자 현황")).hasMessageContaining("구성하지 못했습니다");

        String both = plan(USER + "," + FIXED, CNT, TEXT).replace("}],\"pages\"", "},{\"id\":\"now\",\"title\":\"이번 달\"," + USER + "," + thisMonth + ",\"columns\":[" + CNT + "]}],\"pages\"");
        replies.clear();
        pick();
        replies.add(both);
        assertThat(ask(MONTH + "과 이번 달 사용자 비교")).containsEntry("title", "사용자 현황");
        assertThat(replies).isEmpty();
    }

    @Test
    @DisplayName("요청한 대상의 자료가 없으면 비슷한 자료로 만들지 않는다. AI 가 맞다고 해도 자료 정의에 그 말이 없으면 받지 않고, 하나라도 빠지면 무엇이 없는지 알린다")
    void wrongSubject() {
        replies.add("{\"subjects\":[{\"word\":\"출하\",\"sources\":[]}]}");
        assertThatThrownBy(() -> ask("지난달 출하 실적을 거래처별로 만들어줘")).hasMessageContaining("「출하」 자료가 없습니다").hasMessageContaining("등록과 할당을 요청하세요").hasMessageContaining("지금 사용할 수 있는 자료: 사용자 목록 DOC_USER");
        replies.add("{\"subjects\":[{\"word\":\"출하 실적\",\"sources\":[\"report/DOC_USER\"]}]}");
        assertThatThrownBy(() -> ask("지난달 출하 실적을 거래처별로 만들어줘")).as("AI 가 맞다고 우겨도").hasMessageContaining("「출하 실적」 자료가 없습니다");
        replies.add("{\"subjects\":[{\"word\":\"사용자\",\"sources\":[\"report/DOC_USER\"]},{\"word\":\"메뉴\",\"sources\":[\"report/DOC_OTHER\"]}]}");
        assertThatThrownBy(() -> ask("사용자와 메뉴 현황")).as("하나라도 없으면").hasMessageContaining("「메뉴」 자료가 없습니다");
        for (String bad : List.of("{\"subjects\":[{\"word\":\"진행현황\",\"sources\":[\"report/DOC_USER\"]}]}", "{\"subjects\":[{\"word\":\"사용자\",\"sources\":[\"report/DOC_USER\"]}]}")) replies.add(bad);
        assertThatThrownBy(() -> ask("컬럼 진행현황을 만들어줘")).as("요청에 없는 말이나 흔한 말은 대상이 아니다").hasMessageContaining("무엇에 대한 보고서인지 알 수 없습니다");
        replies.add("{\"subjects\":[{\"word\":\"사용자\",\"sources\":[]}]}");
        replies.add(PICK);
        replies.add(plan(USER, CNT, TEXT));
        assertThat(ask("사용자 현황")).as("이름에 그대로 있으면 AI 가 놓쳐도 쓴다").containsEntry("title", "사용자 현황");
        assertThat(replies).isEmpty();

        replies.add("{\"subjects\":[{\"word\":\"출하\",\"sources\":[]}]}");
        assertThatThrownBy(() -> desk.draft("docA", new DocAuthor.Ask("출하 현황", null, null, null, null, DocPlan.parse(plan(USER, CNT, TEXT))))).as("양식을 고정해도 대상이 바뀌면 거절한다").hasMessageContaining("「출하」");
    }

    @Test
    @DisplayName("요청에 짚은 조건 값으로 거르지 않으면 고치게 한다. 양식을 고정하고 기간만 바꾸면 나머지 조건은 그대로 남고, 글에 다른 달이 남으면 고치게 한다")
    void condition() {
        String stop = USER + ",\"params\":{\"state\":\"사용중\",\"fromDt\":\"" + LAST.atDay(1) + "\",\"toDt\":\"" + LAST.atEndOfMonth() + "\"}";
        pick();
        replies.add(plan(USER + "," + FIXED, CNT, TEXT));
        replies.add(plan(stop, CNT, TEXT).replace("\"title\":\"사용자 현황\"", "\"title\":\"" + MONTH + " 사용자\""));
        Map<String, Object> out = ask(MONTH + " 사용중 사용자 현황");
        assertThat(String.join("\n", sent)).contains("「사용중」 이(가) 있는데 그 값으로 거르는 조회가 없습니다");
        assertThat(replies).isEmpty();

        replies.add(FIT);
        String other = LAST.minusMonths(1).getMonthValue() + "월 사용자";
        String period = "\"queries\":[{\"id\":\"total\"," + LAST_MONTH + "}]";
        replies.add("{" + period + "}");
        replies.add("{\"title\":\"지난달 사용자\",\"prompt\":\"- 기간: 지난달 1일(prevMonthStart) ~ 말일(prevMonthEnd)\"," + period + "}");
        Map<String, Object> kept = desk.draft("docA", new DocAuthor.Ask(MONTH + " 사용중 사용자 현황", null, null, null, "매월 1일 07:00", DocPlan.parse(((String) out.get("planJson")).replace(MONTH + " 사용자", other))));
        assertThat(DocPlan.parse((String) kept.get("planJson")).queries().get(0).params()).containsEntry("state", List.of("사용중")).containsEntry("fromDt", List.of("prevMonthStart"));
        assertThat(kept).containsEntry("title", "지난달 사용자").containsEntry("promptTxt", "- 기간: 지난달 1일 ~ 말일");
        assertThat(String.join("\n", sent)).contains("title 에 정해진 달이 남았습니다. 「지난달」 처럼 바꾸세요: " + other);
        assertThat(replies).isEmpty();
    }

    private Map<String, Object> ask(String request) {
        return desk.draft("docA", new DocAuthor.Ask(request, null, null, null, null, null));
    }

    @Test
    @DisplayName("조회 오류를 돌려줘 고치게 하고, 고친 조회만 합쳐 끝낸다. 모델에는 자료의 값도, 조회문도, 할당되지 않은 레포트도, 화면에 없는 열도 가지 않는다")
    void repair() {
        pick();
        replies.add(plan(USER, "{\"key\":\"HIDDEN_COL\"}", TEXT.replace("USER_CNT", "HIDDEN_COL")));
        replies.add("{\"queries\":[{\"id\":\"total\"," + USER + ",\"where\":[{\"col\":\"USER_ID\",\"value\":\"docA\"}],\"columns\":[" + CNT + "]}],\"pages\":[{\"title\":\"요약\",\"blocks\":[{\"type\":\"text\",\"items\":[\"" + TEXT + "\"]}]}]}");
        Map<String, Object> out = draft();
        assertThat(out).containsEntry("title", "사용자 현황").containsEntry("promptTxt", "- 목적: 사용자 수를 본다").containsEntry("outline", List.of("요약: 설명")).containsEntry("tables", List.of("사용자 목록"));
        assertThat((String) out.get("planJson")).contains("\"USER_ID\"").doesNotContain("HIDDEN_COL");
        String all = String.join("\n", sent);
        assertThat(all).contains("없는 열입니다: HIDDEN_COL. 쓸 수 있는 열: USER_ID, USER_NM, LOGIN_CNT").contains("LOGIN_CNT | 접속 횟수 | 숫자").contains("fromDt, toDt | 등록일")
                .doesNotContain(SECRET).doesNotContain("SELECT").doesNotContain("DOC_OTHER");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM MCMAPUSER.TB_MCM_AI_USAGE WHERE USER_ID = 'docA' AND REF_ID = 'DRAFT'", Integer.class)).isEqualTo(4);
        assertThat(desk.verified("docA", (String) out.get("planJson")).title()).isEqualTo("사용자 현황");
    }

    @Test
    @DisplayName("글의 규칙만 어기면 세 번까지 고치게 한 뒤, 어긴 문장을 빼고 받아들인다. 같은 지적이 그대로 남으면 더 시키지 않는다")
    void polish() {
        pick();
        for (int i = 0; i < 4; i++) replies.add(plan(USER, CNT, TEXT + "\",\"모두 7" + i + "명입니다."));
        assertThat((String) draft().get("planJson")).contains("{{total.USER_CNT}}명").doesNotContain("모두 7");
        assertThat(replies).isEmpty();

        pick();
        for (int i = 0; i < 2; i++) replies.add(plan(USER, CNT, TEXT + "\",\"모두 77명입니다."));
        assertThat((String) draft().get("planJson")).doesNotContain("77명");
        assertThat(replies).isEmpty();
    }

    @Test
    @DisplayName("다듬다가 두 번 망가지면 앞서 만든 쓸 수 있는 구성을 쓴다")
    void keepBest() {
        pick();
        replies.add(plan(USER, CNT, TEXT + "\",\"모두 77명입니다."));
        replies.add("고쳤습니다");
        replies.add("고쳤습니다");
        assertThat((String) draft().get("planJson")).contains("{{total.USER_CNT}}명").doesNotContain("77명");
        assertThat(replies).isEmpty();
    }

    @Test
    @DisplayName("예약이라는 말에 걸려 거절하면 한 번 더 고르게 한다")
    void retryPick() {
        replies.add(FIT);
        replies.add("{\"error\":\"예약은 제가 할 수 없습니다\"}");
        replies.add(PICK);
        replies.add(plan(USER, CNT, TEXT));
        assertThat(draft()).containsEntry("title", "사용자 현황");
        assertThat(String.join("\n", sent)).contains("예약과 실행은 시스템이 합니다");
    }

    @Test
    @DisplayName("권한이 없거나 맞는 자료가 없으면 IT 담당자에게 등록을 요청하게 하고, 계속 틀리면 여덟 번에서 멈춘다. 브라우저가 고친 구성도 다시 막는다")
    void refused() {
        deny = "AI 예약 권한이 없습니다";
        assertThatThrownBy(this::draft).hasMessageContaining("AI 예약 권한이 없습니다");
        deny = null;
        replies.add(FIT);
        for (int i = 0; i < 2; i++) replies.add("{\"sources\":[\"report/DOC_OTHER\"]}");
        assertThatThrownBy(this::draft).as("할당되지 않은 자료를 골랐다").hasMessageContaining("등록과 할당을 요청하세요");
        pick();
        for (int i = 0; i < 8; i++) replies.add(plan("\"source\":\"report/DOC_OTHER\"", CNT, TEXT));
        assertThatThrownBy(this::draft).hasMessageContaining("구성하지 못했습니다");
        assertThat(replies).isEmpty();
        assertThatThrownBy(() -> desk.verified("docA", plan("\"source\":\"report/DOC_OTHER\"", CNT, TEXT))).hasMessageContaining("할당되어 있지 않습니다");
        assertThatThrownBy(() -> desk.verified("docA", plan(USER + ",\"sql\":\"SELECT 1 FROM DUAL\"", CNT, TEXT))).hasMessageContaining("다시 구성해 주세요");

        jdbc.update("DELETE FROM MCMAPUSER.TB_MCM_USRQ_ASSIGN WHERE USER_ID = 'docA'");
        assertThatThrownBy(this::draft).as("할당된 맞춤 레포트가 없으면 AI 를 부르지 않는다").hasMessageContaining("등록과 할당을 요청하세요");
    }
}
