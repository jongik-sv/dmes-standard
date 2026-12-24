package com.dongkuk.dmes.mcm.ai.panel;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import com.dongkuk.dmes.mcm.ai.panel.service.AiPanelPrompt;
import com.dongkuk.dmes.mcm.ai.panel.service.AiFeedbackStore;
import com.dongkuk.dmes.mcm.ai.panel.service.AiPanelService;
import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.widget.chat.WidgetChatConfig;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmClient;
import com.dongkuk.dmes.mcm.widget.chat.llm.OpenAiCompatibleLlmClient;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.client.RestClient;

/** {@link AiPanelConfig}·{@link AiPanelProperties} — LlmClient 빈이 늘지 않는지, 설정 묶기, 공급자 고르기. */
class AiPanelConfigTest {

    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withUserConfiguration(WidgetChatConfig.class, AiPanelConfig.class)
            .withBean(AiPanelService.class)
            .withBean(SecurityIdentity.class, () -> mock(SecurityIdentity.class))
            .withBean(PlatformTransactionManager.class, () -> mock(PlatformTransactionManager.class))
            .withBean(AiFeedbackStore.class, () -> mock(AiFeedbackStore.class));

    @Test
    @DisplayName("LlmClient 빈은 여전히 widgetLlmClient 하나(WidgetChatService 가 형으로 주입받는다)")
    void noSecondLlmClientBean() {
        runner.withPropertyValues("dmes.ai-panel.enabled=true", "dmes.ai-panel.base-url=http://ai.local/v1",
                "dmes.ai-panel.model=m", "dmes.ai-panel.allowed-users=*").run(ctx -> {
                    assertThat(ctx).hasNotFailed().hasSingleBean(AiPanelService.class);
                    assertThat(ctx.getBeanNamesForType(LlmClient.class)).containsExactly("widgetLlmClient");
                });
    }

    @Test
    @DisplayName("기본은 꺼짐·아무도 못 씀·4096토큰·60초·하루 500번·생각 칸 보냄(180초·8192토큰)·그림 끔")
    void defaults() {
        runner.run(ctx -> {
            AiPanelProperties p = ctx.getBean(AiPanelProperties.class);
            assertThat(p.isEnabled()).isFalse();
            assertThat(p.getAllowedUsers()).isEmpty();
            assertThat(p.getMaxTokens()).isEqualTo(4096);
            assertThat(p.getTimeoutSec()).isEqualTo(60);
            assertThat(p.getDailyLimit()).isEqualTo(500);
            assertThat(p.isThinkingParam()).isTrue();
            assertThat(p.getThinkingTimeoutSec()).isEqualTo(180);
            assertThat(p.getThinkingMaxTokens()).isEqualTo(8192);
            assertThat(p.isImageInput()).isFalse();
            assertThat(p.getThinkingStyle()).isEqualTo("chat-template");
        });
    }

    @Test
    @DisplayName("thinking-style 은 glm 으로 바꿀 수 있고, 만든 공급자가 glm 식 칸을 보낸다")
    void thinkingStyleGlm() {
        runner.withPropertyValues("dmes.ai-panel.thinking-style=glm").run(ctx ->
                assertThat(ctx.getBean(AiPanelProperties.class).getThinkingStyle()).isEqualTo("glm"));
        AiPanelProperties p = new AiPanelProperties();
        p.setEnabled(true);
        p.setBaseUrl("http://ai.local/v1");
        p.setModel("m");
        p.setThinkingStyle("glm");
        RestClient.Builder b = RestClient.builder();
        org.springframework.test.web.client.MockRestServiceServer server =
                org.springframework.test.web.client.MockRestServiceServer.bindTo(b).build();
        server.expect(org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath("$.thinking.type").value("disabled"))
                .andRespond(org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess(
                        "{\"choices\":[{\"message\":{\"role\":\"assistant\",\"content\":\"ok\"},\"finish_reason\":\"stop\"}]}",
                        org.springframework.http.MediaType.APPLICATION_JSON));
        AiPanelConfig.createClient(p, b, 10).chat("", java.util.List.of(com.dongkuk.dmes.mcm.widget.chat.llm.LlmMessage.user("q")),
                java.util.List.of(), new com.dongkuk.dmes.mcm.widget.chat.llm.LlmOptions(false));
        server.verify();
    }

    @Test
    @DisplayName("allowed-users 는 쉼표 글자열로 받는다. 빈 글자열이면 빈 목록")
    void allowedUsersBinding() {
        runner.withPropertyValues("dmes.ai-panel.allowed-users=u1, u2").run(ctx ->
                assertThat(ctx.getBean(AiPanelProperties.class).getAllowedUsers()).containsExactly("u1", "u2"));
        runner.withPropertyValues("dmes.ai-panel.allowed-users=").run(ctx ->
                assertThat(ctx.getBean(AiPanelProperties.class).getAllowedUsers()).isEmpty());
        runner.withPropertyValues("dmes.ai-panel.allowed-users=*").run(ctx ->
                assertThat(ctx.getBean(AiPanelProperties.class).getAllowedUsers()).containsExactly("*"));
    }

    @Test
    @DisplayName("주소·모델이 있으면 OpenAI 호환 공급자, 하나라도 없거나 꺼져 있으면 없음(null)")
    void createClient() {
        AiPanelProperties p = new AiPanelProperties();
        p.setEnabled(true);
        assertThat(AiPanelConfig.createClient(p, RestClient.builder(), 10)).isNull();
        p.setBaseUrl("http://ai.local/v1");
        assertThat(AiPanelConfig.createClient(p, RestClient.builder(), 10)).isNull();
        p.setModel(" ");
        assertThat(AiPanelConfig.createClient(p, RestClient.builder(), 10)).isNull();
        p.setModel("m");
        assertThat(AiPanelConfig.createClient(p, RestClient.builder(), 10)).isInstanceOf(OpenAiCompatibleLlmClient.class);
        p.setEnabled(false);
        assertThat(AiPanelConfig.createClient(p, RestClient.builder(), 10)).isNull();
    }

    @Test
    @DisplayName("toString 은 키를 보이지 않는다")
    void hidesApiKey() {
        AiPanelProperties p = new AiPanelProperties();
        p.setApiKey("sk-secret");
        assertThat(p.toString()).doesNotContain("sk-secret").contains("(설정됨)");
    }

    @Test
    @DisplayName("지시문은 늘 같고(날짜·사용자 없음) 도구 이름·함수·저장 안내를 담는다. 도구 정의 JSON 의 칸 순서도 고정이다")
    void promptIsFixed() throws Exception {
        assertThat(AiPanelPrompt.SYSTEM).contains("menu_cli", "run_code", "screen.open", "screen.setCond", "screen.search",
                "screen.rows", "screen.sort", "screen.moveColumns", "screen.moveRows", "screen.doubleClickRow", "screen.checkRows", "screen.fillCell", "변화 없음", "저장", "limited",
                "help find <말>", "help card <화면>", "help read <화면>#<절>", "[도움말: 이름 > 절]",
                "<<<FOLLOWUPS>>>[\"질문1\",\"질문2\",\"질문3\"]", "<<<FOLLOWUPS>>>[]", "그림",
                AiPanelPrompt.SCREEN_MARKER.strip()).doesNotContain("2026", "menu help");
        assertThat(AiPanelPrompt.TOOLS.get(0).inputSchema().toString())
                .contains("menu list", "menu find", "menu open", "help find", "help card", "help read").doesNotContain("menu help");
        assertThat(new ObjectMapper().writeValueAsString(AiPanelPrompt.TOOLS.get(1).inputSchema()))
                .startsWith("{\"type\":\"object\",\"properties\":{\"code\":{\"type\":\"string\"").endsWith("\"required\":[\"code\"]}");
        // show_ui 의 ui 는 글이 아니라 배열이다(사내 모델이 JSON 글의 괄호를 빠뜨린다).
        assertThat(new ObjectMapper().writeValueAsString(AiPanelPrompt.TOOLS.get(2).inputSchema()))
                .startsWith("{\"type\":\"object\",\"properties\":{\"ui\":{\"type\":\"array\"").endsWith("\"required\":[\"ui\"]}");
        assertThat(AiPanelPrompt.TOOLS).extracting(t -> t.name()).containsExactly("menu_cli", "run_code", "show_ui");
        assertThat(AiPanelPrompt.SYSTEM).contains("[show_ui]", "dmes-chat/v1", "단추로 저장하지 않는다", "다른 도구와 같은 답에서 부르지 않는다", "고친 이야기는 답에 쓰지 않는다", "PickList", "FormCard", "ResultTable");
    }

    @Test
    @DisplayName("지시문은 「이 화면 할 일」 단추의 [할 일 목록] 질문을 screen_tasks 작은 화면으로 답하게 한다(2026-12-18)")
    void systemPromptHasScreenTasks() {
        // 머리표·작은 화면 id 는 채팅창(screen-tasks.ts)과 같아야 한다.
        assertThat(AiPanelPrompt.SYSTEM).contains("아래 네 경우에는", "[할 일 목록]", "\"screen_tasks\"", "8개까지", "(막힘: 권한)·(막힘: AI 권한) 단추로만 되는 일은 뺀다",
                "「저장 전 확인」", "요청 문장을 직접 입력한 것으로 보고");
    }

    @Test
    @DisplayName("지시문은 도움말 따라 하기의 [따라 하기 확인]·[따라 하기 대신] 질문을 다룬다(2026-12-18)")
    void systemPromptHasHelpGuide() {
        // 머리표와 첫 말(통과·다시)은 채팅창(help-guide/guide-flow.ts)과 같아야 한다.
        assertThat(AiPanelPrompt.SYSTEM).contains("[따라 하기 확인]", "답 첫 말을 「통과」 또는 「다시」로", "값 넣기·단추 누르기·조회·화면 열기는 하지 않는다",
                "[따라 하기 대신]", "적힌 단계 하나만 한다");
    }

    @Test
    @DisplayName("지시문은 행을 트리 폴더로 옮기는 screen.dropRows 와 쓸 수 있는 그리드(dropTo)를 알린다")
    void promptMentionsDropRows() {
        assertThat(AiPanelPrompt.SYSTEM).contains("screen.dropRows(gridId, [행 키], 노드 id, treeId)", "dropTo", "저장 안 됨",
                "rowCount 는 실제로 옮긴 행 수다");
    }

    @Test
    @DisplayName("지시문은 서비스 ID·Action 을 묻지 않게 하고, 예약 도구는 반복을 말하지 않으면 한 번으로 등록하게 한다(2026-12-23)")
    void schedulePrompt() throws Exception {
        assertThat(AiPanelPrompt.SYSTEM).contains("서비스 ID·작업 ID·Action 같은 개발자용 값은 사용자에게 묻지 않고", "「예약 작업 관리」 화면으로 등록하지 않는다", "아직 예약할 수 없다고 바로 답하고");
        assertThat(AiPanelPrompt.SCHEDULE_NOTE).contains("엑셀·PPT 보고서", "양식이 미리 있어야 하는 것이 아니다", "되묻지 않는다", "afterMinutes 에 분으로", "되풀이한다는 말이 없으면 뺀다");
        assertThat(AiPanelPrompt.TOOLS_WITH_SCHEDULE).extracting(t -> t.name()).containsExactly("menu_cli", "run_code", "show_ui", AiPanelPrompt.TOOL_SCHEDULE);
        assertThat(new ObjectMapper().writeValueAsString(AiPanelPrompt.TOOLS_WITH_SCHEDULE.get(3).inputSchema()))
                .contains("[\"한 번\",\"매일\",\"평일\",\"매주\",\"매월\",\"직접 설정\"]", "\"date\"").doesNotContain("\"required\"");
    }
}
