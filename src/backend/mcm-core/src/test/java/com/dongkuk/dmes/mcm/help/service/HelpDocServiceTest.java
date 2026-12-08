package com.dongkuk.dmes.mcm.help.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.help.HelpProperties;
import com.dongkuk.dmes.mcm.help.dto.HelpDocRequest;
import com.dongkuk.dmes.mcm.help.load.HelpStore;
import com.dongkuk.dmes.mcm.security.service.ScreenVisibility;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.LoggerFactory;

/** {@link HelpDocService} — 화면 권한·독자 구분·응답 모양(DB 없음, 설계 2026-12-04-help-docs §5·§6·§12). */
class HelpDocServiceTest {

    private static final Set<String> ALL = Set.of("ruleEdit", "ruleMng", "jobSchedMng");

    private final SecurityIdentity identity = mock(SecurityIdentity.class);
    private final ScreenVisibility visibility = mock(ScreenVisibility.class);
    private final HelpProperties props = new HelpProperties();
    private final HelpDocService service = new HelpDocService(new HelpStore(props), props, visibility, identity);

    @BeforeEach
    void login() {
        when(identity.currentUserId()).thenReturn("u1");
        screens(ALL);
    }

    private void screens(Set<String> objectIds) {
        when(visibility.scopeOf("u1")).thenReturn(new ScreenVisibility.Scope(false, objectIds));
    }

    private static HelpDocRequest req(String kind, String ref, String q) {
        HelpDocRequest r = new HelpDocRequest();
        r.setKind(kind);
        r.setRef(ref);
        r.setQ(q);
        return r;
    }

    private Map<String, Object> read(String kind, String ref) {
        return service.read(req(kind, ref, null));
    }

    private Map<String, Object> readIt(String kind, String ref) {
        return service.readIt(req(kind, ref, null));
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> list(Map<String, Object> result, String key) {
        return (List<Map<String, Object>>) result.get(key);
    }

    private static List<Object> refs(Map<String, Object> result) {
        return list(result, "items").stream().map(i -> i.get("ref")).toList();
    }

    private static void assertNotFound(Map<String, Object> result) {
        assertThat(result).containsExactlyInAnyOrderEntriesOf(Map.of("found", false, "message", HelpDocService.NOT_FOUND_MESSAGE));
    }

    // ── 목록 ──

    @Test
    void index_read_는_폴더마다_하나_readIt_은_문서마다_하나() {
        Map<String, Object> user = read("index", null);
        assertThat(user.get("found")).isEqualTo(true);
        assertThat(refs(user)).containsExactly("jobSchedMng", "ruleEdit", "ruleMng", "widget:rule-calc", "flow:rule-make");
        assertThat(list(user, "items").get(1)).containsEntry("objectId", "ruleEdit").containsEntry("pageId", "mdm:dme/ruleEdit")
                .containsEntry("name", "룰 화면").containsEntry("group", "마루 MDM").containsEntry("type", "screen")
                .containsEntry("keywords", List.of("의사결정표", "조건", "여러 값", "ON"));
        assertThat(list(user, "items").get(3)).containsEntry("objectId", null).containsEntry("pageId", null).containsEntry("type", "widget");

        assertThat(refs(readIt("index", null))).containsExactly("jobSchedMng/it", "jobSchedMng/it-ops", "jobSchedMng/it.gen");
    }

    // ── 권한 ──

    @Test
    void 화면_권한이_없으면_그_화면의_문서가_어디에도_없다() {
        screens(Set.of("ruleMng"));
        assertThat(refs(read("index", null))).containsExactly("ruleMng", "widget:rule-calc", "flow:rule-make");
        assertThat(refs(service.read(req("find", null, "의사결정표")))).doesNotContain("ruleEdit");
        assertThat(refs(service.read(req("find", null, "정규식")))).isEmpty();
        for (String ref : List.of("ruleEdit", "mdm:dme/ruleEdit", "ruleEdit/user-operator", "ruleEdit#저장")) {
            assertNotFound(read("card", ref));
            assertNotFound(read("section", ref));
            assertNotFound(read("doc", ref));
        }
        assertThat(refs(readIt("index", null))).isEmpty();
        assertNotFound(readIt("doc", "jobSchedMng/it"));
        assertNotFound(readIt("card", "jobSchedMng"));
        assertThat(refs(service.readIt(req("find", null, "처리기")))).isEmpty();
    }

    @Test
    void 화면_권한이_하나도_없으면_위젯만() {
        screens(Set.of());
        assertThat(refs(read("index", null))).containsExactly("widget:rule-calc");
        assertNotFound(read("doc", "flow:rule-make"));
        assertThat(read("doc", "widget:rule-calc")).containsEntry("found", true);
    }

    @Test
    void 업무_흐름은_화면_하나_이상이면_보인다() {
        screens(Set.of("ruleEdit"));
        assertThat(read("doc", "flow:rule-make")).containsEntry("found", true);
        screens(Set.of("jobSchedMng"));
        assertNotFound(read("doc", "flow:rule-make"));
    }

    @Test
    void 비상_통과는_모두_보인다() {
        when(visibility.scopeOf("u1")).thenReturn(new ScreenVisibility.Scope(true, Set.of()));
        assertThat(refs(read("index", null))).hasSize(5);
        assertThat(refs(readIt("index", null))).hasSize(3);
    }

    @Test
    void read_는_IT_문서를_readIt_은_사용자_문서를_주지_않는다() {
        for (String ref : List.of("jobSchedMng/it", "jobSchedMng/it-ops", "jobSchedMng/it.gen", "jobSchedMng/it#처리기-만들기")) {
            assertNotFound(read("doc", ref));
            assertNotFound(read("section", ref));
            assertNotFound(read("card", ref));
        }
        for (String ref : List.of("jobSchedMng/user", "ruleEdit", "ruleEdit/user-operator", "widget:rule-calc", "flow:rule-make")) {
            assertNotFound(readIt("doc", ref));
            assertNotFound(readIt("section", ref));
            assertNotFound(readIt("card", ref));
        }
        assertThat(read("doc", "jobSchedMng").toString()).doesNotContain("비밀 문장", "/it");
        assertThat(refs(service.read(req("find", null, "처리기")))).isEmpty();
    }

    @Test
    void 로그인하지_않으면_거절한다() {
        when(identity.currentUserId()).thenReturn(" ");
        assertThatThrownBy(() -> read("index", null)).isInstanceOf(BusinessException.class)
                .extracting(e -> ((BusinessException) e).getErrorCode()).isEqualTo(ErrorCode.AUTH_FAILED);
    }

    // ── 하나 읽기 ──

    @Test
    void card_는_생성_카드이고_없으면_만든다() {
        assertThat(read("card", "ruleEdit/user-operator")).containsEntry("ref", "ruleEdit").containsEntry("name", "룰 화면")
                .containsEntry("pageId", "mdm:dme/ruleEdit")
                .containsEntry("text", "# 룰 화면 (mdm:dme/ruleEdit)\n하는 일: 룰의 의사결정표를 고치고 시험합니다");
        assertThat((String) read("card", "ruleMng").get("text")).contains("룰을 찾고 등록합니다", "룰 등록하기 → ruleMng#룰-등록하기");
        assertThat(readIt("card", "jobSchedMng")).containsEntry("ref", "jobSchedMng/it").hasEntrySatisfying("text",
                t -> assertThat((String) t).startsWith("# 예약 작업 관리 소스·서비스·권한").contains("TB_MCM_JOB_DEF"));
    }

    @Test
    void section_은_아래_절까지_준다() {
        assertThat(read("section", "mdm:dme/ruleEdit#연산자-한눈에-보기")).containsEntry("found", true)
                .containsEntry("ref", "ruleEdit#연산자-한눈에-보기").containsEntry("name", "룰 화면").containsEntry("title", "연산자 한눈에 보기")
                .containsEntry("next", null)
                .containsEntry("text", "## 연산자 한눈에 보기\n\n`=` 과 `<>` 를 씁니다.\n\n### 여러 값\n\n쉼표로 나눕니다.");
        assertNotFound(read("section", "ruleEdit#연산자-한눈에-보기~2"));
        assertThat((String) read("section", "ruleEdit").get("text")).contains("앞 글입니다.", "저장합니다.");
    }

    @Test
    void doc_은_본문과_같은_폴더의_문서와_절을_준다() {
        Map<String, Object> doc = read("doc", "ruleEdit");
        assertThat((String) doc.get("text")).startsWith("# 룰 화면").doesNotContain("찾는 말");
        assertThat(list(doc, "docs")).extracting(d -> d.get("ref")).containsExactly("ruleEdit", "ruleEdit/user-operator");
        assertThat(list(doc, "sections")).extracting(s -> s.get("ref") + "|" + s.get("level")).containsExactly("ruleEdit#개요|2",
                "ruleEdit#연산자-한눈에-보기|2", "ruleEdit#여러-값|3", "ruleEdit#저장|2");
        assertThat(list(readIt("doc", "jobSchedMng"), "docs")).extracting(d -> d.get("ref"))
                .containsExactly("jobSchedMng/it", "jobSchedMng/it-ops", "jobSchedMng/it.gen");
    }

    @Test
    void 담당자는_화면_모듈_기본_순서로_찾는다() {
        // 화면 user.md 의 「담당자」
        assertThat(list(read("doc", "ruleEdit"), "contacts")).containsExactly(Map.of("name", "화면(샘플)", "dept", "룰팀", "phone", "내선 2002"));
        assertThat(list(read("card", "ruleEdit"), "contacts")).extracting(c -> c.get("phone")).containsExactly("내선 2002");
        // contacts.md 의 mdm
        assertThat(list(read("doc", "ruleMng"), "contacts"))
                .containsExactly(Map.of("name", "기준(샘플)", "dept", "MDM 운영팀", "phone", "2001", "mail", "sample@example.com"));
        // mcm 은 contacts.md 에 없어 「기본」. IT 문서도 같은 폴더의 담당자를 준다
        assertThat(list(readIt("doc", "jobSchedMng"), "contacts")).containsExactly(Map.of("name", "기본(샘플)", "phone", "1001"));
        // 위젯·업무 흐름은 모듈이 없어 「기본」
        assertThat(list(read("doc", "widget:rule-calc"), "contacts")).extracting(c -> c.get("name")).containsExactly("기본(샘플)");
        assertThat(list(read("doc", "flow:rule-make"), "contacts")).extracting(c -> c.get("name")).containsExactly("기본(샘플)");
    }

    @ParameterizedTest
    @ValueSource(strings = {"../ruleEdit", "/ruleEdit", "ruleEdit%2Fuser", "ruleEdit/../jobSchedMng", "C:\\help", "없음"})
    void 경로_모양의_주소는_없음(String ref) {
        for (String kind : List.of("card", "section", "doc")) {
            assertNotFound(read(kind, ref));
            assertNotFound(readIt(kind, ref));
        }
    }

    @Test
    void ref_가_없으면_없음() {
        assertNotFound(read("doc", null));
    }

    // ── 찾기·검사·로그 ──

    @Test
    void find_는_맞은_절을_함께_준다() {
        Map<String, Object> found = service.read(req("find", null, "정규식"));
        assertThat(found).containsEntry("found", true);
        assertThat(list(found, "items").get(0)).containsEntry("ref", "ruleEdit").containsEntry("pageId", "mdm:dme/ruleEdit")
                .containsEntry("hit", Map.of("ref", "ruleEdit/user-operator#정규식", "title", "정규식"));
        assertThat(list(service.read(req("find", null, "의사결정표")), "items").get(0)).containsEntry("hit", null);
        assertThat(service.read(req("find", null, "점심 뭐 먹지"))).containsEntry("found", false)
                .containsEntry("message", HelpDocService.NOT_FOUND_MESSAGE).containsEntry("items", List.of());
        assertThat(refs(service.readIt(req("find", null, "예약 작업 테이블"))).get(0)).isEqualTo("jobSchedMng/it.gen");
    }

    @Test
    void 잘못된_kind_와_찾을_말은_거절한다() {
        for (HelpDocRequest bad : new HelpDocRequest[] {null, req(null, null, null), req("INDEX", null, null), req("raw", "ruleEdit", null),
                req("find", null, " "), req("find", null, "가".repeat(201))}) {
            assertThatThrownBy(() -> service.read(bad)).isInstanceOf(BusinessException.class);
        }
        assertThat(service.read(req("find", null, "룰" + " ".repeat(199)))).containsEntry("found", true);
    }

    @Test
    void 찾는_말과_없는_주소는_로그에_남기지_않는다() {
        Logger logger = (Logger) LoggerFactory.getLogger(HelpDocService.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            service.read(req("find", null, "의사결정표 비밀질문"));
            service.read(req("doc", "비밀주소", null));
            service.read(req("doc", "ruleEdit", null));
        } finally {
            logger.detachAppender(appender);
        }
        assertThat(appender.list).extracting(ILoggingEvent::getFormattedMessage).containsExactly(
                "[helpDoc] read userId=u1 kind=find ref=- count=1",
                "[helpDoc] read userId=u1 kind=doc ref=- count=0",
                "[helpDoc] read userId=u1 kind=doc ref=ruleEdit count=1");
    }
}
