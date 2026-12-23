package com.dongkuk.dmes.mdm.dma.lgcColMng.infer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.mcm.widget.chat.llm.LlmClient;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmReply;
import com.dongkuk.dmes.mdm.common.llm.MdmLlm;
import com.dongkuk.dmes.mdm.common.llm.MdmLlmModels;
import com.dongkuk.dmes.mdm.dma.naming.TermDictionary;
import com.dongkuk.dmes.mdm.dma.naming.TermEntry;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;

/** 설명 띄어쓰기 제안(cleanSuggest) — 실행기에서 부르고, 같은 글로 다시 부르면 결과, 글자를 바꾼 제안은 실패. */
class LgcCleanSuggestServiceTest {

    @Test
    void 실행기에서_LLM_을_부르고_같은_글로_다시_부르면_결과를_돌려준다() throws Exception {
        List<String> users = new ArrayList<>();
        LlmClient client = (system, messages, tools) -> {
            users.add(messages.get(0).text());
            return new LlmReply("<think>음</think>```json\n{\"text\":\"전주문 칼라  후처리 코드\"}\n```", List.of(), "stop", null);
        };
        ExecutorService ex = Executors.newSingleThreadExecutor();
        LgcCleanSuggestService s = service(client, ex);
        Map<String, Object> first = s.suggest(req("전주문칼라후처리 코드"));
        assertEquals("RUNNING", first.get("status"));
        ex.shutdown();
        assertTrue(ex.awaitTermination(5, TimeUnit.SECONDS));
        Map<String, Object> done = s.suggest(req(" 전주문칼라후처리   코드 "));
        assertEquals("DONE", done.get("status"));
        assertEquals("전주문 칼라 후처리 코드", done.get("suggestion"));
        assertEquals("전주문칼라후처리 코드", done.get("text"));
        assertEquals(1, users.size(), "같은 글은 다시 부르지 않는다");
        assertTrue(users.get(0).contains("\"dictionaryWords\" : [ \"코드\" ]"), users.get(0));
    }

    @Test
    void 글자를_바꾼_제안은_실패() throws Exception {
        LlmClient client = (system, messages, tools) -> new LlmReply("{\"text\":\"전 주문 색상\"}", List.of(), "stop", null);
        ExecutorService ex = Executors.newSingleThreadExecutor();
        LgcCleanSuggestService s = service(client, ex);
        s.suggest(req("전주문칼라"));
        ex.shutdown();
        assertTrue(ex.awaitTermination(5, TimeUnit.SECONDS));
        Map<String, Object> r = s.suggest(req("전주문칼라"));
        assertEquals("FAILED", r.get("status"));
        assertTrue(((String) r.get("error")).contains("글자를 바꿨습니다"), r.toString());
        assertNull(r.get("suggestion"));
        // 다시 누르면(retry) 실패를 버리고 다시 넣는다 — 실행기가 닫혀 있으면 막힌다
        LgcCleanSuggestRequest again = req("전주문칼라");
        again.setRetry(true);
        assertThrows(RuntimeException.class, () -> s.suggest(again));
    }

    @Test
    void 답_읽기와_글자_비교() {
        assertEquals("전주문 칼라", LgcCleanSuggestService.parse("{\"text\":\" 전주문  칼라 \"}"));
        assertEquals("전주문 칼라", LgcCleanSuggestService.parse("전주문 칼라\n설명"));
        assertNull(LgcCleanSuggestService.parse("{\"x\":1}"));
        assertTrue(LgcCleanSuggestService.sameLetters("ab Cd", "AB cd"));
        assertTrue(!LgcCleanSuggestService.sameLetters("abcd", "abce"));
        TermDictionary dict = TermDictionary.of(List.of(new TermEntry(1L, "주문", 1, "", null, "Order", "ORD", "[]", "[]")));
        assertEquals(List.of("주문"), LgcCleanSuggestService.dictionaryWords(dict, "전주문칼라 주문량"));
    }

    @Test
    void 빈_글과_꺼진_LLM_은_막는다() {
        LgcCleanSuggestService off = new LgcCleanSuggestService(MdmLlmModels.single(MdmLlm.disabled()), repo(), Clock.systemUTC(),
                Executors.newSingleThreadExecutor());
        assertThrows(RuntimeException.class, () -> off.suggest(req("전주문")));
        LgcCleanSuggestService on = service((system, messages, tools) -> new LlmReply("{}", List.of(), "stop", null),
                Executors.newSingleThreadExecutor());
        assertThrows(RuntimeException.class, () -> on.suggest(req("  ")));
    }

    private static LgcCleanSuggestService service(LlmClient client, ExecutorService ex) {
        return new LgcCleanSuggestService(MdmLlmModels.single(new MdmLlm(client, "fake", 5, true)), repo(), Clock.systemUTC(), ex);
    }

    private static MdmTermRepository repo() {
        MdmTermRepository repo = mock(MdmTermRepository.class);
        com.dongkuk.dmes.mdm.entity.MdmTerm t = new com.dongkuk.dmes.mdm.entity.MdmTerm("코드", 1, "코드 정의");
        t.setEngAbbr("CD");
        when(repo.findAll()).thenReturn(List.of(t));
        return repo;
    }

    private static LgcCleanSuggestRequest req(String text) {
        LgcCleanSuggestRequest r = new LgcCleanSuggestRequest();
        r.setText(text);
        return r;
    }
}
