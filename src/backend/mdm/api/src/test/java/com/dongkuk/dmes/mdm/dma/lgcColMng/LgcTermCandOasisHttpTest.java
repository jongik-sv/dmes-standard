package com.dongkuk.dmes.mdm.dma.lgcColMng;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import com.dongkuk.dmes.mdm.contract.common.MdmErrorCode;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

/**
 * 기존 컬럼 관리({@code lgcColMng}) P2 「② 용어 대상」 — BPMN 까지 태우는 HTTP 시험(복제 PDB, {@link LgcColMngOasisHttpTest} 와 같은 방식).
 *
 * <p>분해가 모르는 낱말을 용어 대상으로 모으고, 확인·등록·별칭·반려·되돌리기·합성어가 용어 사전을 바꾼 뒤 걸린 기존 컬럼만 다시 분해하는지
 * 본다. 유추(LLM)는 시작하지 않는다(진행 보기와 권한만).
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = "cactus.security.client-key=" + LgcColMngOasisHttpTest.TEST_CLIENT_KEY)
@ActiveProfiles("local")
class LgcTermCandOasisHttpTest extends AbstractMdmSharedDbTest {

    private static final String STD_ADMIN = "MDM_STD_ADMIN";
    private static final String STEWARD = "MDM_STEWARD";

    @LocalServerPort
    int port;

    @Autowired
    DataSource dataSource;

    private final HttpClient client = HttpClient.newHttpClient();
    private final ObjectMapper json = new ObjectMapper();
    private JdbcTemplate jdbc;

    @BeforeEach
    void seed() {
        jdbc = new JdbcTemplate(dataSource);
        for (String t : new String[] {"TB_MDM_MIG_RUN", "TB_MDM_COL_MAP_RULE", "TB_MDM_TBL_MAP", "TB_MDM_TERM_CAND_SRC",
                "TB_MDM_TERM_CAND", "TB_MDM_TERM_REF", "TB_MDM_LGC_COL", "TB_MDM_LGC_LOAD", "TB_MDM_COLUMN_SYSTEM",
                "TB_MDM_COLUMN", "TB_MDM_TERM"}) {
            jdbc.update("DELETE FROM " + t);
        }
        insertTerm("코일", "COIL");
        insertTerm("두께", "THK");
        insertTerm("출고", "SHIP");
        insertTerm("수량", "QTY");
    }

    /** 어디까지 확인했는지 알 수 있게 컬럼명 순(2026-12-23) — 행이 많은 컬럼이 앞에 오지 않는다. */
    @Test
    void 기존_컬럼_목록과_근거_표는_컬럼명_순이다() throws Exception {
        load(row("A", "TB_A", "SHIP_DEV", "출고 편차"), row("A", "TB_B", "SHIP_DEV", "출고 편차"),
                row("A", "TB_A", "COIL_DEV", "코일 편차"));

        JsonNode rows = result(post("search", STEWARD, json.createObjectNode())).path("rows");
        assertEquals("COIL_DEV", rows.get(0).path("columnName").asText(), rows.toString());
        assertEquals("SHIP_DEV", rows.get(1).path("columnName").asText());

        long candId = result(post("candSearch", STEWARD, json.createObjectNode())).path("rows").get(0).path("candId").asLong();
        JsonNode g = result(post("candView", STEWARD, json.createObjectNode().put("candId", candId))).path("sourceGroups");
        assertEquals("COIL_DEV", g.get(0).path("columnName").asText(), g.toString());
        assertEquals("SHIP_DEV", g.get(1).path("columnName").asText());
        assertEquals(2, g.get(1).path("rowCnt").asInt());
    }

    // ── 모으기·목록·상세 ─────────────────────────────────────────────

    @Test
    void C1_분해가_모르는_낱말을_모으고_목록과_상세와_다시_모으기가_같은_대상을_낸다() throws Exception {
        load(row("A", "TB_A", "COIL_DEV", "코일 편차"), row("A", "TB_B", "COIL_DEV", "코일 편차"), row("A", "TB_A", "COIL_THK", "코일 두께"),
                row("A", "TB_A", "COIL_NO", "코일 12"));

        assertEquals(1, count("TB_MDM_TERM_CAND"), "편차만 — 숫자 낱말은 모으지 않는다");
        assertEquals(2, count("TB_MDM_TERM_CAND_SRC"));

        JsonNode list = result(post("candSearch", STEWARD, json.createObjectNode()));
        assertEquals(1, list.path("totalCount").asInt(), list.toString());
        JsonNode r = list.path("rows").get(0);
        assertEquals("편차", r.path("word").asText());
        assertEquals("NEW", r.path("stat").asText());
        assertEquals(2, r.path("srcRowCnt").asInt());
        assertEquals(1, r.path("srcColCnt").asInt());
        // 옛 약어(코일 = COIL 고정점 뒤 편차 자리 조각)·주변 말(앞 토큰과 이은 설명 글)
        assertEquals("DEV", r.path("abbrHint").asText(), r.toString());
        assertEquals(2, r.path("abbrHintRows").asInt());
        assertEquals("ALIGNED", r.path("abbrHintKind").asText());
        assertEquals("코일 편차", r.path("wordContext").asText());
        assertEquals(1, list.path("counts").path("NEW").asInt());
        assertEquals(1, list.path("progress").path("unknownLeft").asInt(), list.path("progress").toString());
        assertEquals(3, list.path("progress").path("colsBlocked").asInt(), "용어 대기 행 — 편차 2행 + 숫자만 남은 「코일 12」");
        assertEquals(2, list.path("progress").path("descsBlocked").asInt());

        long candId = r.path("candId").asLong();
        JsonNode view = result(post("candView", STEWARD, json.createObjectNode().put("candId", candId)));
        assertEquals("편차", view.path("cand").path("word").asText());
        assertEquals(2, view.path("sources").size());
        assertEquals("A", view.path("sources").get(0).path("owner").asText());
        assertTrue(view.path("sources").get(0).has("srcSys"), view.path("sources").toString());
        assertEquals("코일 편차", view.path("sources").get(0).path("cleanCmt").asText());
        // 근거 표 묶음 — (기존 컬럼명, 설명)마다 사용 테이블·시스템·행 수
        JsonNode g = view.path("sourceGroups");
        assertEquals(1, g.size(), g.toString());
        assertEquals("COIL_DEV", g.get(0).path("columnName").asText());
        assertEquals("코일 편차", g.get(0).path("comment").asText());
        assertEquals(2, g.get(0).path("rowCnt").asInt());
        assertEquals("TB_A", g.get(0).path("tables").get(0).path("tableName").asText());
        assertEquals("TB_B", g.get(0).path("tables").get(1).path("tableName").asText());
        assertEquals("A", g.get(0).path("tables").get(0).path("owner").asText());
        assertTrue(g.get(0).path("srcSys").isArray());
        assertEquals("[3,5]", g.get(0).path("wordAt").toString(), "「코일 편차」 안 편차 자리");
        assertEquals("[1]", g.get(0).path("hintAt").toString(), "COIL_DEV 의 둘째 조각이 편차 자리");
        assertEquals("ALIGNED", g.get(0).path("hintKind").asText());
        JsonNode hints = view.path("abbrHints");
        assertEquals(1, hints.size(), hints.toString());
        assertEquals("DEV", hints.get(0).path("abbr").asText());
        assertEquals(2, hints.get(0).path("rows").asInt());
        assertEquals("[\"COIL_DEV\"]", hints.get(0).path("samples").toString());
        assertEquals("ALIGNED", hints.get(0).path("kind").asText());
        assertEquals("코일 편차", view.path("wordContext").asText());
        assertTrue(view.path("kure").isArray(), "인코더가 꺼져도 배열: " + view.path("kure"));
        assertEquals("ACTION", view.path("checks").get(0).path("code").asText(), "조치가 없으면 ACTION 하나");

        // 기존 컬럼 탭 — 낱말에 용어 대상 ID·상태
        JsonNode sim = result(post("tokenSim", STEWARD, json.createObjectNode().put("columnName", "COIL_DEV")));
        JsonNode dev = sim.path("tokens").get(1);
        assertEquals(candId, dev.path("candId").asLong(), sim.toString());
        assertEquals("NEW", dev.path("candStat").asText());
        assertTrue(sim.path("tokens").get(0).path("candId").isNull());
        JsonNode colView = result(post("view", STEWARD, json.createObjectNode().put("columnName", "COIL_DEV")));
        assertEquals(candId, colView.path("candWords").get(0).path("candId").asLong(), colView.path("candWords").toString());
        assertEquals("N", colView.path("regTarget").asText());

        // 다시 모으기(restart) — 열린 대상의 연결을 지우고 다시 잇는다. JSON 조건이 같은 행을 찾는다
        JsonNode c = result(post("candCollect", STD_ADMIN, json.createObjectNode().put("chunkSize", 1).put("restart", true)));
        assertEquals(1, c.path("processed").asInt(), c.toString());
        assertFalse(c.path("done").asBoolean(true));
        JsonNode c2 = result(post("candCollect", STD_ADMIN, json.createObjectNode().put("chunkSize", 1)));
        assertTrue(c2.path("done").asBoolean(false), c2.toString());
        assertEquals(0, c2.path("newCands").asInt());
        assertEquals(2, count("TB_MDM_TERM_CAND_SRC"));
        assertTrue(result(post("candCollect", STD_ADMIN, json.createObjectNode())).path("done").asBoolean(false));
    }

    @Test
    void C2_담당자는_확정_값만_저장하고_모으기_등록_유추_시작은_MDM016() throws Exception {
        load(row("A", "TB_A", "COIL_DEV", "코일 편차"));
        long candId = candIdOf("편차");

        for (String action : new String[] {"candCollect", "candRegister", "candReject", "candAdd", "inferStart"}) {
            JsonNode body = post(action, STEWARD, json.createObjectNode().put("candId", candId).set("candIds", ids(candId)));
            assertFalse(body.path("meta").path("success").asBoolean(true), action + " " + body);
            assertTrue(body.path("meta").path("message").asText().startsWith(MdmErrorCode.STD_ADMIN_ROLE_REQUIRED.defaultMessage()),
                    action + " " + body);
        }
        JsonNode saved = result(post("candSave", STEWARD, saveParams(candId, fix("NEW_TERM").put("termName", "편차").put("engAbbr", "dev"))));
        assertEquals("CONFIRMED", saved.path("stat").asText());
        assertEquals("DEV", saved.path("fix").path("engAbbr").asText());
        assertTrue(saved.path("checks").toString().contains("DEFINITION"), "정의 없음은 막는 검사로 보인다");
        JsonNode st = result(post("inferStatus", STEWARD, json.createObjectNode()));
        assertTrue(st.has("enabled") && st.has("running"), st.toString());
    }

    @Test
    void C2b_담당자도_사람_힌트를_저장하고_지우며_목록_상세에_보이고_등록_끝_대상은_건너뛴다() throws Exception {
        load(row("A", "TB_A", "COIL_ANN", "코일 소둔"), row("A", "TB_A", "COIL_DEV", "코일 편차"));
        long ann = candIdOf("소둔");
        long dev = candIdOf("편차");

        JsonNode saved = result(post("candHint", STEWARD,
                json.createObjectNode().put("hint", "  ANN 은 소둔(Annealing) 약어  ").set("candIds", ids(ann, dev))));
        assertEquals(2, saved.path("changed").asInt(), saved.toString());
        assertEquals("ANN 은 소둔(Annealing) 약어", jdbc.queryForObject("SELECT HINT FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, ann));

        JsonNode view = result(post("candView", STEWARD, json.createObjectNode().put("candId", ann)));
        assertEquals("ANN 은 소둔(Annealing) 약어", view.path("cand").path("hint").asText());
        JsonNode list = result(post("candSearch", STEWARD, json.createObjectNode()));
        for (JsonNode r : list.path("rows")) {
            assertTrue(r.path("hasHint").asBoolean(false), r.toString());
        }

        // 한 쪽 행 수 — 2,000 까지 그대로, 넘으면 MDM021
        assertEquals(2000, result(post("candSearch", STEWARD, json.createObjectNode().put("pageSize", 2000))).path("pageSize").asInt());
        JsonNode tooBig = post("candSearch", STEWARD, json.createObjectNode().put("pageSize", 2001));
        assertFalse(tooBig.path("meta").path("success").asBoolean(true), tooBig.toString());
        assertTrue(tooBig.toString().contains("2000"), tooBig.toString());

        // 빈 값은 지운다
        JsonNode cleared = result(post("candHint", STEWARD, json.createObjectNode().put("candId", dev).put("hint", "   ")));
        assertEquals(1, cleared.path("changed").asInt());
        assertTrue(cleared.path("hint").isNull());
        assertNull(jdbc.queryForObject("SELECT HINT FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, dev));

        // 1,000자 넘으면 MDM021
        JsonNode tooLong = post("candHint", STEWARD, json.createObjectNode().put("candId", dev).put("hint", "가".repeat(1001)));
        assertFalse(tooLong.path("meta").path("success").asBoolean(true), tooLong.toString());

        // 등록 끝 대상은 건너뛴다
        jdbc.update("UPDATE TB_MDM_TERM_CAND SET CAND_STAT = 'REGISTERED' WHERE CAND_ID = ?", dev);
        JsonNode skipped = result(post("candHint", STEWARD, json.createObjectNode().put("candId", dev).put("hint", "x")));
        assertEquals(0, skipped.path("changed").asInt());
        assertEquals(1, skipped.path("skipped").asInt());
    }

    @Test
    void C2d_담당자가_옛_약어를_정하면_목록_첫_단서가_되고_비우면_계산_값으로_돌아간다() throws Exception {
        insertTerm("입고", "IB");
        insertTerm("소모", "CSM");
        load(row("A", "TB_A", "WHS_CNT", "입고 개수"), row("A", "TB_A", "CSM_CNT", "소모 개수"));
        long cnt = candIdOf("개수");

        JsonNode saved = result(post("candHint", STEWARD, json.createObjectNode().put("candId", cnt).put("target", "oldAbbr").put("oldAbbr", " cnt ")));
        assertEquals(1, saved.path("changed").asInt(), saved.toString());
        assertEquals("CNT", saved.path("oldAbbr").asText());
        assertNull(jdbc.queryForObject("SELECT HINT FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, cnt), "힌트는 그대로");
        JsonNode row = rowOf(result(post("candSearch", STEWARD, json.createObjectNode())), "개수");
        assertEquals("CNT", row.path("abbrHint").asText(), row.toString());
        assertEquals("MANUAL", row.path("abbrHintKind").asText());
        assertEquals("CNT", result(post("candView", STEWARD, json.createObjectNode().put("candId", cnt))).path("cand").path("oldAbbr").asText());

        // 낱말 찾기 — 약어로도 찾는다: 사람 옛 약어(CNT). 같은 컬럼의 다른 조각(WHS)·조각 일부(WH)로는 안 잡힌다
        assertEquals(cnt, rowOf(result(post("candSearch", STEWARD, json.createObjectNode().put("keyword", "cnt"))), "개수").path("candId").asLong());
        assertEquals(0, result(post("candSearch", STEWARD, json.createObjectNode().put("keyword", "WHS"))).path("rows").size());
        assertEquals(0, result(post("candSearch", STEWARD, json.createObjectNode().put("keyword", "WH"))).path("rows").size());

        // KURE — 낱말이 별칭인 등록 용어(수 ALIASES ["개수"])는 점수와 상관없이 맨 위(같은 말)
        jdbc.update("INSERT INTO TB_MDM_TERM (TERM_NAME, SENSE_NO, DEFINITION, ENG_ABBR, ALIASES, VER) VALUES ('수', 1, '수 정의', 'CNT', '[\"횟수\",\"개수\"]', 0)");
        JsonNode k0 = result(post("candView", STEWARD, json.createObjectNode().put("candId", cnt))).path("kure").path(0);
        assertEquals("수", k0.path("termName").asText(), k0.toString());
        assertEquals("ALIAS", k0.path("sameBy").asText());
        assertEquals("별칭", k0.path("reason").asText());

        // 영문·숫자·_ 밖은 막는다
        JsonNode bad = post("candHint", STEWARD, json.createObjectNode().put("candId", cnt).put("target", "oldAbbr").put("oldAbbr", "개수"));
        assertFalse(bad.path("meta").path("success").asBoolean(true), bad.toString());

        // 비우면 계산 값
        result(post("candHint", STEWARD, json.createObjectNode().put("candId", cnt).put("target", "oldAbbr").put("oldAbbr", "")));
        JsonNode back = rowOf(result(post("candSearch", STEWARD, json.createObjectNode())), "개수");
        assertTrue(back.path("oldAbbr").isNull(), back.toString());
        assertTrue(!"MANUAL".equals(back.path("abbrHintKind").asText()), back.toString());

        // 계산한 옛 약어로도 찾는다 — 상태별 수도 같은 조건이다. 같은 컬럼의 다른 조각은 안 잡힌다
        JsonNode byCalc = result(post("candSearch", STEWARD, json.createObjectNode().put("keyword", "CNT")));
        assertEquals(cnt, rowOf(byCalc, "개수").path("candId").asLong());
        assertEquals(byCalc.path("rows").size(), byCalc.path("counts").path("ALL").asInt());
        assertEquals(0, result(post("candSearch", STEWARD, json.createObjectNode().put("keyword", "WHS"))).path("rows").size());
    }

    @Test
    void C2e_용어를_나중에_등록하면_근거_다시_계산으로_옛_약어가_바로잡히고_보던_대상은_남는다() throws Exception {
        load(row("A", "TB_A", "BOTTOM_LEAK", "하부누유"));
        long whole = candIdOf("하부누유");
        insertTerm("하부", "BOT");
        ObjectNode p = json.createObjectNode();
        p.putArray("candIds").add(whole);
        assertFalse(post("split", STEWARD, p).path("meta").path("success").asBoolean(true), "표준 관리자만");
        JsonNode r = result(post("split", STD_ADMIN, p));
        assertEquals(1, r.path("processed").asInt(), r.toString());
        assertEquals(0, r.path("orphansRemoved").asInt());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", Integer.class, whole), "보던 대상은 남는다");
        JsonNode leak = rowOf(result(post("candSearch", STEWARD, json.createObjectNode())), "누유");
        assertEquals("LEAK", leak.path("abbrHint").asText(), leak.toString());
        assertEquals("ALIGNED", leak.path("abbrHintKind").asText());
    }

    @Test
    void C2f_직접_맞추기는_같은_행_모두에_저장되고_다시_분해해도_남으며_지우면_자동으로_돌아간다() throws Exception {
        insertTerm("코드", "CD");
        load(row("A", "TB_A", "EBS_CD", "엠보싱무늬코드"), row("A", "TB_B", "EBS_CD", "엠보싱무늬코드"), row("A", "TB_C", "EBS_CD2", "엠보싱무늬코드"));
        long whole = candIdOf("엠보싱무늬");
        JsonNode g0 = groupOf(whole, "EBS_CD");
        assertFalse(g0.path("aligned").asBoolean(true));
        assertEquals("엠보싱무늬", g0.path("parts").get(0).path("surface").asText(), g0.toString());
        assertEquals("CD", g0.path("parts").get(1).path("abbr").asText());
        assertEquals("[1]", g0.path("parts").get(1).path("at").toString());
        long rowId = g0.path("tables").get(0).path("lgcColId").asLong();

        // 이은 글이 설명과 다르거나, 조각이 겹치거나, 없는 조각이면 막는다
        for (String bad : new String[] {"[{\"surface\":\"무늬\",\"at\":[0]}]",
                "[{\"surface\":\"엠보싱\",\"at\":[0]},{\"surface\":\"무늬\",\"at\":[0]},{\"surface\":\"코드\",\"at\":[1]}]",
                "[{\"surface\":\"엠보싱무늬코드\",\"at\":[5]}]"}) {
            JsonNode b = post("candHint", STEWARD, align(whole, rowId, true, bad));
            assertFalse(b.path("meta").path("success").asBoolean(true), b.toString());
        }

        String parts = "[{\"surface\":\"엠보싱\",\"at\":[]},{\"surface\":\"무늬\",\"at\":[0]},{\"surface\":\"코드\",\"at\":[1]}]";
        JsonNode saved = result(post("candHint", STEWARD, align(whole, rowId, true, parts)));
        assertEquals(2, saved.path("changed").asInt(), saved.toString());
        assertEquals(1, saved.path("left").asInt(), "컬럼명이 다른 EBS_CD2 행은 그대로");
        long word = candIdOf("무늬");
        checkManual(word, 2);
        // 전체 다시 분해·고른 대상 다시 계산 뒤에도 남는다
        for (int i = 0; i < 5; i++) {
            if (result(post("split", STD_ADMIN, json.createObjectNode().put("restart", i == 0))).path("done").asBoolean(false)) {
                break;
            }
        }
        checkManual(word, 2);
        ObjectNode p = json.createObjectNode();
        p.putArray("candIds").add(word);
        result(post("split", STD_ADMIN, p));
        checkManual(word, 2);

        // 이 행만 지우기 — 그 행만 자동으로 돌아간다
        assertEquals(1, result(post("candHint", STEWARD, align(word, rowId, false, "[]"))).path("changed").asInt());
        checkManual(word, 1);
        // 설명을 고치면 직접 맞춤은 쓰지 않는다
        jdbc.update("UPDATE TB_MDM_LGC_COL SET CLEAN_CMT = '무늬 코드'");
        result(post("split", STD_ADMIN, p));
        assertFalse(groupOf(word, "EBS_CD").path("aligned").asBoolean(true));
    }

    private void checkManual(long candId, int rows) throws Exception {
        JsonNode view = result(post("candView", STEWARD, json.createObjectNode().put("candId", candId)));
        JsonNode h = view.path("abbrHints").get(0);
        assertEquals("EBS", h.path("abbr").asText(), view.path("abbrHints").toString());
        assertEquals("MANUAL", h.path("kind").asText());
        assertEquals(rows, h.path("rows").asInt());
        JsonNode g = groupOf(candId, "EBS_CD");
        assertTrue(g.path("aligned").asBoolean(false), g.toString());
        assertEquals("[0]", g.path("hintAt").toString());
        assertEquals("엠보싱", g.path("parts").get(0).path("surface").asText());
        JsonNode row = rowOf(result(post("candSearch", STEWARD, json.createObjectNode())), "무늬");
        assertEquals("MANUAL", row.path("abbrHintKind").asText(), row.toString());
    }

    private JsonNode groupOf(long candId, String columnName) throws Exception {
        for (JsonNode g : result(post("candView", STEWARD, json.createObjectNode().put("candId", candId))).path("sourceGroups")) {
            if (columnName.equals(g.path("columnName").asText())) {
                return g;
            }
        }
        throw new AssertionError("근거 묶음 없음: " + columnName);
    }

    private ObjectNode align(long candId, long rowId, boolean same, String parts) throws Exception {
        ObjectNode p = json.createObjectNode().put("candId", candId).put("target", "align").put("sameRows", same);
        p.putArray("lgcColIds").add(rowId);
        p.set("align", json.readTree(parts));
        return p;
    }

    @Test
    void C2e_낱말을_찾으면_새로_등록해야_하는지_판정을_함께_준다() throws Exception {
        insertTerm("시험", "TST");
        jdbc.update("UPDATE TB_MDM_TERM SET SYSTEMS = '[\"MES 1차\"]', ALIASES = '[\"테스트\"]' WHERE TERM_NAME = '시험'");
        load(row("A", "TB_A", "COIL_DEV", "코일 편차"));

        // 이미 등록된 용어 — 목록은 비고 용어를 알려 준다
        JsonNode term = result(post("candSearch", STEWARD, json.createObjectNode().put("keyword", "시험")));
        assertEquals(0, term.path("rows").size());
        JsonNode info = term.path("keywordInfo");
        assertEquals("TERM", info.path("verdict").asText(), info.toString());
        assertEquals("시험", info.path("terms").path(0).path("termName").asText());
        assertEquals("TST", info.path("terms").path(0).path("abbr").asText());
        assertEquals("NAME", info.path("terms").path(0).path("sameBy").asText());
        assertEquals("MES 1차", info.path("terms").path(0).path("systems").path(0).asText());
        // 별칭·약어로 찾아도 그 용어
        assertEquals("ALIAS", keywordInfo("테스트").path("terms").path(0).path("sameBy").asText());
        assertEquals("ABBR", keywordInfo("tst").path("terms").path(0).path("sameBy").asText());

        // 등록된 용어로 모두 잘리는 말
        JsonNode covered = keywordInfo("시험수량");
        assertEquals("COVERED", covered.path("verdict").asText(), covered.toString());
        assertEquals("TST", covered.path("parts").path(0).path("engAbbr").asText());
        assertEquals("QTY", covered.path("parts").path(1).path("engAbbr").asText());

        // 용어 대상에 있는 말 — 상태 조건에 안 맞아 목록이 비어도 대상을 알려 준다
        JsonNode cand = result(post("candSearch", STEWARD, json.createObjectNode().put("keyword", "편차").put("stat", "HOLD"))).path("keywordInfo");
        assertEquals("CAND", cand.path("verdict").asText(), cand.toString());
        assertEquals("NEW", cand.path("candStat").asText());

        // 어디에도 없는 말 — 영문 낱말은 쪼개 맞추지 않는다
        assertEquals("NEW", keywordInfo("곡률").path("verdict").asText());
        assertEquals("NEW", keywordInfo("COILTHK").path("verdict").asText());

        // 등록된 용어도 함께 준다(수정 불가 행) — 일부 글자로도, 전체·등록 끝 조건의 첫 쪽만
        assertEquals("시험", result(post("candSearch", STEWARD, json.createObjectNode().put("keyword", "시"))).path("terms").path(0).path("termName").asText());
        jdbc.update("UPDATE TB_MDM_TERM SET DEFINITION = '품질 확인', PART_TERM_IDS = (SELECT '[' || TERM_ID || ']' FROM TB_MDM_TERM WHERE TERM_NAME = '수량') WHERE TERM_NAME = '시험'");
        JsonNode reg = result(post("candSearch", STEWARD, json.createObjectNode().put("keyword", "시험").put("stat", "REGISTERED"))).path("terms");
        assertEquals(1, reg.size());
        // 오른쪽 읽기 전용 상세에 쓸 용어 관리 항목
        assertEquals("품질 확인", reg.path(0).path("definition").asText(), reg.toString());
        assertEquals("테스트", reg.path(0).path("aliases").path(0).asText());
        assertEquals("MES 1차", reg.path(0).path("systems").path(0).asText());
        assertEquals("수량 (QTY)", reg.path(0).path("partNames").path(0).asText());
        assertTrue(reg.path(0).has("senseNo") && reg.path(0).has("context") && reg.path(0).has("synonyms") && reg.path(0).has("stdBasis"));
        assertEquals(0, result(post("candSearch", STEWARD, json.createObjectNode().put("keyword", "시험").put("stat", "NEW"))).path("terms").size());
        assertEquals(0, result(post("candSearch", STEWARD, json.createObjectNode().put("keyword", "시험").put("page", 2))).path("terms").size());
        assertEquals(0, result(post("candSearch", STEWARD, json.createObjectNode())).path("terms").size());

        // 검색어가 없으면 판정도 없다
        assertTrue(result(post("candSearch", STEWARD, json.createObjectNode())).path("keywordInfo").isNull());
    }

    private JsonNode keywordInfo(String keyword) throws Exception {
        return result(post("candSearch", STEWARD, json.createObjectNode().put("keyword", keyword))).path("keywordInfo");
    }

    private static JsonNode rowOf(JsonNode list, String word) {
        for (JsonNode r : list.path("rows")) {
            if (word.equals(r.path("word").asText())) {
                return r;
            }
        }
        throw new AssertionError("no row " + word + " in " + list);
    }

    @Test
    void C2c_사전_용어_찾기는_용어명_약어_영문명_별칭_동의어에서_대소문자_무시로_찾고_대표_용어_이름을_붙인다() throws Exception {
        jdbc.update("INSERT INTO TB_MDM_TERM (TERM_NAME, SENSE_NO, DEFINITION, ENG_NAME, ENG_ABBR, ALIASES, SYNONYMS, VER)"
                + " VALUES ('발주', 1, '발주 정의', 'Purchase Order', 'PORD', '[\"구매주문\"]', '[\"PO\"]', 0)");
        long po = termId("발주");

        JsonNode bySyn = result(post("termLookup", STEWARD, json.createObjectNode().put("keyword", "po")));
        assertEquals(po, bySyn.path("rows").get(0).path("termId").asLong(), bySyn.toString());
        assertEquals("PORD", bySyn.path("rows").get(0).path("engAbbr").asText());
        for (String k : new String[] {"발주", "pord", "purchase", "구매"}) {
            JsonNode r = result(post("termLookup", STEWARD, json.createObjectNode().put("keyword", k)));
            assertTrue(r.path("rows").toString().contains("\"termId\":" + po), k + " " + r);
        }
        // 같은 약어가 먼저 — 「QTY」 는 수량
        JsonNode exact = result(post("termLookup", STEWARD, json.createObjectNode().put("keyword", "qty")));
        assertEquals("수량", exact.path("rows").get(0).path("termName").asText());
        assertEquals(0, result(post("termLookup", STEWARD, json.createObjectNode().put("keyword", " "))).path("rows").size());
        assertEquals(0, result(post("termLookup", STEWARD, json.createObjectNode().put("keyword", "%"))).path("rows").size(), "% 는 글자 그대로");
        assertEquals(1, result(post("termLookup", STEWARD, json.createObjectNode().put("keyword", "o").put("limit", 1))).path("rows").size());

        // 확정 값 대표 용어가 KURE 밖이어도 다시 열면 이름으로 보인다
        load(row("A", "TB_A", "COIL_PO", "코일 PO오더"));
        long cand = jdbc.queryForObject("SELECT MIN(CAND_ID) FROM TB_MDM_TERM_CAND", Long.class);
        result(post("candSave", STEWARD, saveParams(cand, fix("SYNONYM").put("repTermId", po))));
        JsonNode view = result(post("candView", STEWARD, json.createObjectNode().put("candId", cand)));
        assertEquals("발주 (PORD)", view.path("fix").path("repTermName").asText(), view.path("fix").toString());
    }

    // ── 등록 ─────────────────────────────────────────────────────────

    @Test
    void C3_새_용어_등록은_대상마다_따로_하고_걸린_컬럼만_다시_분해한다() throws Exception {
        load(row("A", "TB_A", "COIL_DEV", "코일 편차"), row("A", "TB_A", "COIL_GAP", "코일 간극"));
        long dev = candIdOf("편차");
        long gap = candIdOf("간극");
        post("candSave", STD_ADMIN, saveParams(dev, fix("NEW_TERM").put("termName", "편차").put("engAbbr", "DEV")
                .put("definition", "기준과 차이")));
        post("candSave", STD_ADMIN, saveParams(gap, fix("NEW_TERM").put("termName", "간극").put("engAbbr", "GAP")));

        JsonNode r = result(post("candRegister", STD_ADMIN, json.createObjectNode().set("candIds", ids(dev, gap))));
        assertEquals(1, r.path("okCount").asInt(), r.toString());
        assertEquals(1, r.path("failCount").asInt());
        JsonNode ok = r.path("results").get(0);
        assertTrue(ok.path("ok").asBoolean(false));
        assertEquals(1, ok.path("resplit").asInt());
        JsonNode fail = r.path("results").get(1);
        assertFalse(fail.path("ok").asBoolean(true));
        assertTrue(fail.path("message").asText().contains("정의"), fail.toString());
        assertEquals("MDM021", fail.path("code").asText());

        assertEquals("REGISTERED", candStat(dev));
        assertEquals(ok.path("termId").asLong(), jdbc.queryForObject("SELECT TERM_ID FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", Long.class, dev));
        assertEquals("CONFIRMED", candStat(gap), "실패한 대상은 그대로");
        assertEquals("SPLIT", statOf("COIL_DEV"));
        assertEquals("COIL_DEV", jdbc.queryForObject("SELECT PROP_PHYS FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'COIL_DEV'", String.class));
        assertEquals("TERM_WAIT", statOf("COIL_GAP"));

        JsonNode again = result(post("candRegister", STD_ADMIN, json.createObjectNode().set("candIds", ids(dev))));
        assertEquals(1, again.path("failCount").asInt(), "등록 끝은 다시 등록하지 않는다");
    }

    @Test
    void C4_동의어_등록은_대표_용어_동의어로_넣는다() throws Exception {
        load(row("A", "TB_A", "COIL_THK", "코일 두게"));
        long cand = candIdOf("두게");
        long thk = termId("두께");
        post("candSave", STD_ADMIN, saveParams(cand, fix("SYNONYM").put("repTermId", thk)));

        JsonNode r = result(post("candRegister", STD_ADMIN, json.createObjectNode().set("candIds", ids(cand))));
        assertEquals(1, r.path("okCount").asInt(), r.toString());
        assertTrue(jdbc.queryForObject("SELECT SYNONYMS FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, thk).contains("두게"));
        assertEquals("REGISTERED", candStat(cand));
        assertEquals(thk, jdbc.queryForObject("SELECT TERM_ID FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", Long.class, cand));
    }

    @Test
    void C4b_새_용어는_별칭_동의어를_같이_넣고_영문_낱말은_동의어로_간다() throws Exception {
        load(row("A", "TB_A", "COIL_ANN", "코일 ANN"));
        long cand = candIdOf("ANN");
        ObjectNode f = fix("NEW_TERM").put("termName", "소둔").put("engAbbr", "ANN").put("definition", "금속을 가열 후 천천히 식히는 열처리");
        f.putArray("aliases").add("어닐링").add("코일");
        f.putArray("synonyms").add("Annealing");
        JsonNode saved = result(post("candSave", STD_ADMIN, saveParams(cand, f)));
        assertEquals("[\"어닐링\",\"코일\"]", saved.path("fix").path("aliases").toString());
        JsonNode clash = null;
        for (JsonNode c : saved.path("checks")) {
            if ("ALIAS_CLASH".equals(c.path("code").asText())) {
                clash = c;
            }
        }
        assertTrue(clash != null && !clash.path("ok").asBoolean(true) && "WARN".equals(clash.path("level").asText()), saved.toString());

        ((ArrayNode) f.get("aliases")).remove(1);
        result(post("candSave", STD_ADMIN, saveParams(cand, f)));
        JsonNode view = result(post("candView", STEWARD, json.createObjectNode().put("candId", cand)));
        assertEquals("[\"Annealing\"]", view.path("fix").path("synonyms").toString(), view.path("fix").toString());

        JsonNode r = result(post("candRegister", STD_ADMIN, json.createObjectNode().set("candIds", ids(cand))));
        assertEquals(1, r.path("okCount").asInt(), r.toString());
        JsonNode one = r.path("results").get(0);
        assertEquals("[\"어닐링\"]", one.path("aliases").toString(), one.toString());
        assertEquals("[\"ANN\",\"Annealing\"]", one.path("synonyms").toString(), "영문 낱말은 동의어 앞에");
        long term = termId("소둔");
        String aliases = jdbc.queryForObject("SELECT ALIASES FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, term);
        String synonyms = jdbc.queryForObject("SELECT SYNONYMS FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, term);
        assertTrue(aliases.contains("어닐링") && !aliases.contains("ANN"), aliases);
        assertTrue(synonyms.contains("ANN") && synonyms.contains("Annealing"), synonyms);
        assertEquals("SPLIT", statOf("COIL_ANN"), "동의어로 넣은 낱말을 다시 분해가 찾는다");
    }

    @Test
    void C4c_별칭_조치는_다른_별칭_동의어도_대표_용어에_더한다() throws Exception {
        load(row("A", "TB_A", "COIL_THK", "코일 두게"));
        long cand = candIdOf("두게");
        long thk = termId("두께");
        ObjectNode f = fix("ALIAS").put("repTermId", thk);
        f.putArray("aliases").add("두깨").add("두께");
        f.putArray("synonyms").add("Thickness");
        result(post("candSave", STD_ADMIN, saveParams(cand, f)));

        JsonNode r = result(post("candRegister", STD_ADMIN, json.createObjectNode().set("candIds", ids(cand))));
        assertEquals(1, r.path("okCount").asInt(), r.toString());
        String aliases = jdbc.queryForObject("SELECT ALIASES FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, thk);
        String synonyms = jdbc.queryForObject("SELECT SYNONYMS FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, thk);
        assertTrue(aliases.contains("두게") && aliases.contains("두깨"), aliases);
        assertTrue(synonyms.contains("Thickness"), synonyms);
        assertEquals("REGISTERED", candStat(cand));
    }

    @Test
    void C5_별칭_바로_등록과_등록_취소() throws Exception {
        load(row("A", "TB_A", "COIL_THK", "코일 두꼐"));
        long cand = candIdOf("두꼐");
        long thk = termId("두께");

        JsonNode q = result(post("candAliasQuick", STD_ADMIN, json.createObjectNode().put("candId", cand).put("termId", thk)));
        assertEquals(1, q.path("resplit").asInt(), q.toString());
        assertEquals("REGISTERED", candStat(cand));
        assertTrue(jdbc.queryForObject("SELECT ALIASES FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, thk).contains("두꼐"));
        assertEquals("SPLIT", statOf("COIL_THK"));
        JsonNode fix = json.readTree(jdbc.queryForObject("SELECT FIX_JSON FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, cand));
        assertEquals("ALIAS", fix.path("action").asText());
        assertEquals(thk, fix.path("repTermId").asLong());

        JsonNode c = result(post("candAliasCancel", STD_ADMIN, json.createObjectNode().put("candId", cand)));
        assertEquals("NEW", c.path("stat").asText(), c.toString());
        String aliases = jdbc.queryForObject("SELECT ALIASES FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, thk);
        assertTrue(aliases == null || !aliases.contains("두꼐"), aliases);
        assertEquals("TERM_WAIT", statOf("COIL_THK"));
        assertNull(jdbc.queryForObject("SELECT FIX_JSON FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, cand));

        JsonNode refused = post("candAliasCancel", STD_ADMIN, json.createObjectNode().put("candId", cand));
        assertFalse(refused.path("meta").path("success").asBoolean(true), "등록 끝이 아니면 취소할 것이 없다");
    }

    // ── 보류·반려·되돌리기·직접 넣기 ─────────────────────────────────

    @Test
    void C6_반려하면_낱말을_빼고_다시_분해하며_되돌리면_다시_대상이_된다() throws Exception {
        load(row("A", "TB_A", "COIL_THK", "코일 두께 참조용"), row("A", "TB_A", "COIL_DEV", "코일 편차"));
        long junk = candIdOf("참조용");
        long dev = candIdOf("편차");

        JsonNode rj = result(post("candReject", STD_ADMIN, json.createObjectNode().set("candIds", ids(junk))));
        assertEquals(1, rj.path("changed").asInt());
        assertEquals(1, rj.path("resplit").asInt());
        assertEquals("REJECTED", candStat(junk));
        assertEquals("SPLIT", statOf("COIL_THK"), "반려 낱말을 뺀 「코일 두께」로 분해");
        assertEquals("코일 두께 참조용", jdbc.queryForObject("SELECT CLEAN_CMT FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'COIL_THK'",
                String.class), "다듬은 설명은 그대로");

        JsonNode hold = result(post("candHold", STD_ADMIN, json.createObjectNode().put("memo", "나중에").set("candIds", ids(dev))));
        assertEquals(1, hold.path("changed").asInt());
        assertEquals("HOLD", candStat(dev));

        JsonNode rel = result(post("candRelease", STD_ADMIN, json.createObjectNode().set("candIds", ids(junk, dev))));
        assertEquals(2, rel.path("changed").asInt(), rel.toString());
        assertEquals("NEW", candStat(junk));
        assertEquals("NEW", candStat(dev));
        assertEquals("TERM_WAIT", statOf("COIL_THK"));

        // 직접 넣기 — 새 낱말 1개, 고른 행에 잇는다
        JsonNode add = result(post("candAdd", STD_ADMIN, json.createObjectNode()
                .<ObjectNode>set("words", json.createArrayNode().add("코일두께").add("편차"))
                .set("lgcColIds", json.createArrayNode().add(lgcId("TB_A", "COIL_THK")))));
        assertEquals(1, add.path("added").asInt(), add.toString());
        assertEquals(2, add.path("linked").asInt());
        assertEquals(2, add.path("candIds").size());
    }

    // ── 참고 사전·합성어 ─────────────────────────────────────────────

    @Test
    void C7_참고_사전은_출처별로_바꿔_넣고_상세가_단어와_유의어로_찾는다() throws Exception {
        load(row("A", "TB_A", "COIL_DEV", "코일 편차"));
        ObjectNode p1 = json.createObjectNode().put("srcName", "제미나이").put("first", true).put("last", false);
        p1.putArray("rows").addObject().put("한글 단어명", "편차").put("영문 풀네임", "Deviation").put("표준 약어", "DEV")
                .put("분류어 여부", "N");
        JsonNode r1 = result(post("refUpload", STD_ADMIN, p1));
        assertEquals(1, r1.path("inserted").asInt(), r1.toString());
        ObjectNode p2 = json.createObjectNode().put("srcName", "제미나이").put("first", false).put("last", true);
        ArrayNode rows = p2.putArray("rows");
        rows.addObject().put("한글 단어명", "차이").put("금지어 / 유의어", "편차, 오차");
        rows.addObject().put("영문 풀네임", "no word");
        JsonNode r2 = result(post("refUpload", STD_ADMIN, p2));
        assertEquals(1, r2.path("skipped").asInt());
        assertEquals(2, r2.path("total").asInt());
        assertTrue(r2.path("done").asBoolean(false));

        JsonNode view = result(post("candView", STEWARD, json.createObjectNode().put("candId", candIdOf("편차"))));
        assertEquals(2, view.path("refs").size(), view.path("refs").toString());

        JsonNode again = result(post("refUpload", STD_ADMIN, p1));
        assertEquals(2, again.path("deleted").asInt(), "첫 묶음이 그 출처 행을 지운다");
        assertEquals(1, again.path("total").asInt());
    }

    @Test
    void C8_추천_합성어를_계산하고_직접_추가하면_구성_용어로_저장해_다시_분해한다() throws Exception {
        load(row("A", "TB_A", "SHIP_QTY", "출하분"), row("A", "TB_B", "SHIP_QTY", "출하분"), row("A", "TB_C", "SHIP_QTY2", "출하분"));

        JsonNode s = result(post("compoundSuggest", STD_ADMIN, json.createObjectNode()));
        JsonNode r = s.path("rows").get(0);
        assertEquals("출하분", r.path("word").asText(), s.toString());
        assertEquals("SHIP_QTY", r.path("abbrGroup").asText());
        assertEquals(3, r.path("hitRows").asInt());
        assertEquals(2, r.path("parts").size());

        JsonNode add = result(post("compoundAdd", STD_ADMIN, json.createObjectNode().put("termName", "출하분").put("abbrGroup", "SHIP_QTY")));
        assertEquals("SHIP_QTY", add.path("abbr").asText(), add.toString());
        assertEquals(3, add.path("resplit").asInt());
        long termId = add.path("termId").asLong();
        assertEquals("SHIP_QTY", jdbc.queryForObject("SELECT ENG_ABBR FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, termId));
        assertEquals("REGISTERED", candStat(candIdOf("출하분")));
        assertEquals("SPLIT", statOf("SHIP_QTY"));
    }

    // ── 기존 컬럼 탭 — 맵핑 상태 ─────────────────────────────────────

    @Test
    void C9_목록은_묶음별_맵핑_상태를_싣고_맵핑_상태로_거른다() throws Exception {
        load(row("A", "TB_A", "COIL_THK", "코일 두께"), row("A", "TB_B", "COIL_THK", "코일 두께"), row("A", "TB_A", "COIL_DEV", "코일 편차"));
        long col = insertColumn("코일 두께", "COIL_THK");
        ObjectNode mp = json.createObjectNode();
        mp.putArray("lgcColIds").add(lgcId("TB_A", "COIL_THK"));
        mp.putObject("target").put("colId", col);
        result(post("mapSave", STD_ADMIN, mp));

        JsonNode all = result(post("search", STEWARD, json.createObjectNode()));
        for (JsonNode g : all.path("rows")) {
            if ("COIL_THK".equals(g.path("columnName").asText())) {
                assertEquals("DRAFT", g.path("mapStat").asText(), g.toString());
                assertTrue(g.has("tokens"));
            } else {
                assertTrue(g.path("mapStat").isNull(), g.toString());
            }
        }
        JsonNode draft = result(post("search", STEWARD, json.createObjectNode().put("mapStat", "DRAFT")));
        assertEquals(1, draft.path("rows").size(), draft.toString());
        JsonNode unmapped = result(post("search", STEWARD, json.createObjectNode().put("mapStat", "UNMAPPED")));
        assertEquals("COIL_DEV", unmapped.path("rows").get(0).path("columnName").asText());
        assertEquals(1, unmapped.path("rows").size());
        assertEquals(0, result(post("search", STEWARD, json.createObjectNode().put("mapStat", "MIXED"))).path("rows").size());
    }

    // ── helpers ─────────────────────────────────────────────────────────

    // ── 덩어리 나누기(2026-12-21) ────────────────────────────────────

    @Test
    void C10_붙여_쓴_덩어리는_덮지_못한_조각만_모으고_빈_대상은_정리하며_사람이_넣은_대상은_남긴다() throws Exception {
        insertTerm("구분", "DIV");
        insertTerm("전면", "FRNT");
        load(row("A", "TB_A", "RESIN_DIV", "수지구분전면1"), row("A", "TB_A", "DGR_QTY", "탈지약품보급량"));

        assertEquals("수지", jdbc.queryForObject("SELECT WORD FROM TB_MDM_TERM_CAND WHERE WORD LIKE '수지%'", String.class),
                "덮인 조각(구분·전면)이 있으면 덮지 못한 조각만 — 숫자 1 은 무시");
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC WHERE LGC_COL_ID = ?", Integer.class,
                lgcId("TB_A", "RESIN_DIV")));
        candIdOf("탈지약품보급량"); // 덮인 조각이 없으면 덩어리 그대로
        assertEquals("TERM_WAIT", statOf("RESIN_DIV"), "분해 결과는 그대로(덩어리 통째로 모름)");

        // 빈 대상 정리 — 손대지 않은 옛 덩어리만 지운다
        jdbc.update("INSERT INTO TB_MDM_TERM_CAND (WORD, CAND_STAT, VER) VALUES ('수지구분전면1', 'NEW', 0)");
        jdbc.update("INSERT INTO TB_MDM_TERM_CAND (WORD, CAND_STAT, HINT, VER) VALUES ('힌트덩어리', 'NEW', '뜻', 0)");
        result(post("candAdd", STD_ADMIN, json.createObjectNode().set("words", json.createArrayNode().add("직접넣음"))));
        JsonNode c = result(post("candCollect", STD_ADMIN, json.createObjectNode().put("restart", true)));
        assertTrue(c.path("done").asBoolean(false), c.toString());
        assertEquals(1, c.path("orphansRemoved").asInt(), c.toString());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND WHERE WORD = '수지구분전면1'", Integer.class));
        candIdOf("힌트덩어리");
        candIdOf("직접넣음");
        assertEquals("Y", jdbc.queryForObject("SELECT MANUAL_YN FROM TB_MDM_TERM_CAND WHERE WORD = '직접넣음'", String.class));
    }

    @Test
    void C11_나누기_미리_보기는_제안_조각과_조각_종류를_주고_조각이_낱말과_다르면_MDM021() throws Exception {
        load(row("A", "TB_A", "DGR_QTY", "코일 탈지약품보급량"));
        long chunk = candIdOf("탈지약품보급량");
        insertTerm("보급량", "SPLY_QTY");

        // 미리 보기 — 조각이 없으면 제안(사전 최장 일치), 조각마다 사전·대상·숫자
        JsonNode sug = result(post("candSplit", STEWARD, json.createObjectNode().put("candId", chunk).put("dryRun", true)));
        assertEquals("탈지약품", sug.path("parts").get(0).path("part").asText(), sug.toString());
        assertEquals("NEW", sug.path("parts").get(0).path("kind").asText());
        assertEquals("TERM", sug.path("parts").get(1).path("kind").asText());
        assertEquals("SPLY_QTY", sug.path("parts").get(1).path("engAbbr").asText());
        JsonNode view = result(post("candView", STEWARD, json.createObjectNode().put("candId", chunk)));
        assertEquals("탈지약품", view.path("suggestParts").get(0).asText(), view.path("suggestParts").toString());

        // 이은 글자가 낱말과 다르면 MDM021
        JsonNode bad = post("candSplit", STEWARD, json.createObjectNode().put("candId", chunk)
                .set("parts", json.createArrayNode().add("탈지").add("약품")));
        assertFalse(bad.path("meta").path("success").asBoolean(true), bad.toString());
        assertEquals("NEW", candStat(chunk));

        // 낱말에 없는 숫자 조각도 이은 글자가 달라 막는다. 조각 하나는 막는다
        assertFalse(post("candSplit", STEWARD, json.createObjectNode().put("candId", chunk)
                .set("parts", json.createArrayNode().add("탈지약품").add("보급량").add("2"))).path("meta").path("success").asBoolean(true));
        assertFalse(post("candSplit", STEWARD, json.createObjectNode().put("candId", chunk)
                .set("parts", json.createArrayNode().add("탈지약품보급량"))).path("meta").path("success").asBoolean(true));
        assertEquals("NEW", candStat(chunk), "검증에서 막혀 그대로");
        assertEquals(1, count("TB_MDM_TERM_CAND"), "미리 보기·막힌 요청은 대상을 만들지 않는다");
    }

    @Test
    void C12_나눔은_분해_규칙이_되고_되돌리기로_풀린다() throws Exception {
        load(row("A", "TB_A", "DGR_QTY", "코일 탈지약품보급량"), row("A", "TB_B", "DGR_QTY2", "탈지약품보급량 두께"));
        long chunk = candIdOf("탈지약품보급량");
        insertTerm("보급량", "SPLY_QTY");

        JsonNode r = result(post("candSplit", STEWARD, json.createObjectNode().put("candId", chunk)
                .set("parts", json.createArrayNode().add("탈지").add("약품").add("보급량"))));
        assertEquals("SPLIT", r.path("stat").asText(), r.toString());
        assertEquals(2, r.path("newCands").asInt());
        assertEquals(2, r.path("resplit").asInt());
        assertEquals("SPLIT", candStat(chunk));
        long degrease = candIdOf("탈지");
        long chem = candIdOf("약품");
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?", Integer.class, degrease));
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?", Integer.class, chem));
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?", Integer.class, chunk),
                "나눈 덩어리의 연결은 남긴다(되돌릴 때 다시 분해할 행)");
        String split = jdbc.queryForObject("SELECT SPLIT_JSON FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'DGR_QTY'", String.class);
        assertTrue(split.contains("\"보급량\""), "규칙대로 조각을 나눠 분해: " + split);
        assertEquals("코일 탈지약품보급량", jdbc.queryForObject("SELECT CLEAN_CMT FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'DGR_QTY'",
                String.class), "다듬은 설명은 그대로");
        JsonNode list = result(post("candSearch", STEWARD, json.createObjectNode().put("stat", "SPLIT")));
        assertEquals(1, list.path("totalCount").asInt(), list.toString());
        assertEquals(1, list.path("counts").path("SPLIT").asInt());
        JsonNode view = result(post("candView", STEWARD, json.createObjectNode().put("candId", chunk)));
        assertEquals("탈지", view.path("suggestParts").get(0).asText(), "나눔이면 나눈 조각");
        assertEquals(0, view.path("checks").size());

        // 나눈 덩어리는 다시 나누거나 확인 저장할 수 없다
        assertFalse(post("candSplit", STEWARD, json.createObjectNode().put("candId", chunk)
                .set("parts", json.createArrayNode().add("탈지약품").add("보급량"))).path("meta").path("success").asBoolean(true));

        // 다른 분해(용어 대조 처음부터)도 규칙을 쓴다
        result(post("split", STD_ADMIN, json.createObjectNode().put("restart", true)));
        assertTrue(jdbc.queryForObject("SELECT SPLIT_JSON FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'DGR_QTY2'", String.class)
                .contains("\"보급량\""));

        // 되돌리기(편집) — 그 전 상태, 확정 값 원래대로, 걸린 행 다시 분해. 사람이 정한 조각 대상은 남는다
        JsonNode rel = result(post("candRelease", STD_ADMIN, json.createObjectNode().set("candIds", ids(chunk))));
        assertEquals(1, rel.path("changed").asInt(), rel.toString());
        assertEquals(2, rel.path("resplit").asInt());
        assertEquals("NEW", candStat(chunk));
        assertNull(jdbc.queryForObject("SELECT FIX_JSON FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, chunk));
        assertFalse(jdbc.queryForObject("SELECT SPLIT_JSON FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'DGR_QTY'", String.class)
                .contains("\"탈지\""), "규칙이 풀려 다시 덩어리 기준");
        candIdOf("탈지");
        candIdOf("약품");
    }

    @Test
    void C13_낱말_바꾸기는_누를_누계량으로_바꿔_소모_누계량으로_다시_자르고_빈_옛_대상을_지운다() throws Exception {
        insertTerm("소모", "CNSM");
        insertTerm("계량", "MEA");
        insertTerm("입고", "RCV");
        load(row("A", "TB_A", "CNSM_QTY", "코일 소모누계량"), row("A", "TB_B", "RCV_QTY", "입고누계량 두께"));
        long nu = candIdOf("누");
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?", Integer.class, nu));

        // 미리 보기(담당자) — 덩어리마다 지금 자름·바꾼 뒤 자름, 낱말 검사가 걸려도 막지 않고 problem
        JsonNode dry = result(post("candRename", STEWARD, json.createObjectNode().put("candId", nu).put("dryRun", true)
                .set("newWords", json.createArrayNode().add("누계량"))));
        assertTrue(dry.path("problem").isNull(), dry.toString());
        JsonNode somo = null;
        for (JsonNode c : dry.path("chunks")) {
            if ("소모누계량".equals(c.path("chunk").asText())) {
                somo = c;
            }
        }
        assertTrue(somo != null, dry.toString());
        assertEquals("[\"소모\",\"누\",\"계량\"]", somo.path("before").toString());
        assertEquals("[\"소모\",\"누계량\"]", somo.path("after").toString());
        assertEquals(0, somo.path("afterUnknown").size());
        JsonNode dryBad = result(post("candRename", STEWARD, json.createObjectNode().put("candId", nu).put("dryRun", true)
                .set("newWords", json.createArrayNode().add("량"))));
        assertTrue(dryBad.path("problem").asText().contains("겹치는"), dryBad.toString());

        // 걸린 설명에 없는 말은 MDM021, 아무것도 바꾸지 않는다
        JsonNode bad = post("candRename", STEWARD, json.createObjectNode().put("candId", nu)
                .set("newWords", json.createArrayNode().add("누계율")));
        assertFalse(bad.path("meta").path("success").asBoolean(true), bad.toString());
        assertEquals("NEW", candStat(nu));

        // 바꾸기(담당자) — 새 대상(사람이 넣음)·두 행 옮김·옛 대상 지움
        JsonNode r = result(post("candRename", STEWARD, json.createObjectNode().put("candId", nu)
                .set("newWords", json.createArrayNode().add("누계량"))));
        assertEquals(1, r.path("created").asInt(), r.toString());
        assertEquals(2, r.path("linked").asInt());
        assertEquals(2, r.path("resplit").asInt());
        assertTrue(r.path("oldRemoved").asBoolean(false));
        assertEquals(0, r.path("oldLeft").asInt());
        long acc = candIdOf("누계량");
        assertEquals(acc, r.path("candIds").get(0).asLong());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND WHERE WORD = '누'", Integer.class));
        assertEquals("Y", jdbc.queryForObject("SELECT MANUAL_YN FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, acc));
        String split = jdbc.queryForObject("SELECT SPLIT_JSON FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'CNSM_QTY'", String.class);
        assertTrue(split.contains("\"누계량\"") && split.contains("CANDIDATE"), split);
        assertEquals("TERM_WAIT", statOf("CNSM_QTY"), "등록 전 낱말(***) — 용어 대기로 남는다");

        // 다시 분해(처음부터)·다시 모으기(처음부터) 뒤에도 소모|누계량, 누는 다시 생기지 않는다
        result(post("split", STD_ADMIN, json.createObjectNode().put("restart", true)));
        JsonNode col = result(post("candCollect", STD_ADMIN, json.createObjectNode().put("restart", true)));
        assertTrue(col.path("done").asBoolean(false), col.toString());
        assertEquals(0, col.path("stuck").asInt(), col.toString());
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?", Integer.class, acc));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND WHERE WORD = '누'", Integer.class));

        // 등록 끝 대상은 바꿀 수 없다
        jdbc.update("UPDATE TB_MDM_TERM_CAND SET CAND_STAT = 'REGISTERED' WHERE CAND_ID = ?", acc);
        assertFalse(post("candRename", STEWARD, json.createObjectNode().put("candId", acc)
                .set("newWords", json.createArrayNode().add("소모누계량"))).path("meta").path("success").asBoolean(true));
    }

    @Test
    void C13b_옛_대상은_남은_행이_있으면_그대로고_손댔으면_걸린_행이_없어도_남는다() throws Exception {
        insertTerm("소모", "CNSM");
        insertTerm("계량", "MEA");
        insertTerm("적재", "LOAD");
        load(row("A", "TB_A", "CNSM_QTY", "코일 소모누계량"), row("A", "TB_B", "NU_LOAD", "코일 누적재"));
        long nu = candIdOf("누");
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?", Integer.class, nu));

        // 두 낱말(누계/량) — 소모누계량 행만 옮기고, 누적재 행은 「누」 에 남는다
        JsonNode r = result(post("candRename", STEWARD, json.createObjectNode().put("candId", nu)
                .set("newWords", json.createArrayNode().add("누계/량"))));
        assertEquals(2, r.path("created").asInt(), r.toString());
        assertEquals(1, r.path("resplit").asInt());
        assertEquals(1, r.path("oldLeft").asInt());
        assertFalse(r.path("oldRemoved").asBoolean(true));
        String split = jdbc.queryForObject("SELECT SPLIT_JSON FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'CNSM_QTY'", String.class);
        assertTrue(split.contains("\"누계\"") && split.contains("\"량\""), split);
        assertEquals(lgcId("TB_B", "NU_LOAD"), jdbc.queryForObject("SELECT LGC_COL_ID FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?",
                Long.class, nu));

        // 힌트가 있는 옛 대상은 걸린 행이 없어지면 힌트를 새 낱말로 옮기고 지운다(2026-12-22)
        jdbc.update("UPDATE TB_MDM_TERM_CAND SET HINT = '누적' WHERE CAND_ID = ?", nu);
        JsonNode r2 = result(post("candRename", STEWARD, json.createObjectNode().put("candId", nu)
                .set("newWords", json.createArrayNode().add("누적"))));
        assertEquals(0, r2.path("oldLeft").asInt(), r2.toString());
        assertTrue(r2.path("carried").asBoolean(false), r2.toString());
        assertTrue(r2.path("oldRemoved").asBoolean(false), "값을 옮긴 옛 대상은 지운다");
        long nujeok = candIdOf("누적");
        assertEquals(nujeok, r2.path("carriedTo").asLong());
        assertEquals("누적", jdbc.queryForObject("SELECT HINT FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, nujeok));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND WHERE WORD = '누'", Integer.class));
    }

    @Test
    void C13c_낱말_바꾸기는_옛_대상의_유추_값_확정_값_힌트_상태를_새_낱말로_옮기고_옛_대상을_지운다() throws Exception {
        insertTerm("사", "CMP");
        load(row("A", "TB_A", "COIL_USER", "코일 사용자"), row("A", "TB_B", "USER_THK", "사용자 두께"));
        long yong = candIdOf("용자");
        jdbc.update("UPDATE TB_MDM_TERM_CAND SET MANUAL_YN = 'Y', AI_JSON = ?, HINT = '사용자 로 낱말을 정하자.' WHERE CAND_ID = ?",
                "{\"word\":\"용자\",\"action\":\"NEW_TERM\",\"termName\":\"사용자\",\"engAbbr\":\"USER\"}", yong);
        result(post("candSave", STEWARD, saveParams(yong, fix("NEW_TERM").put("termName", "사용자").put("engAbbr", "USER")
                .put("engName", "USER").put("definition", "시스템을 쓰는 사람"))));
        assertEquals("CONFIRMED", candStat(yong));

        // 미리 보기 — 값을 옮기고 옛 낱말을 지운다고 알린다
        JsonNode dry = result(post("candRename", STEWARD, json.createObjectNode().put("candId", yong).put("dryRun", true)
                .set("newWords", json.createArrayNode().add("사용자"))));
        assertTrue(dry.path("carry").asBoolean(false), dry.toString());
        assertTrue(dry.path("oldRemove").asBoolean(false), dry.toString());
        assertEquals(0, dry.path("oldLeft").asInt());
        assertEquals("사용자", dry.path("carryTo").asText());
        assertEquals("유추 값·확정 값·힌트를 새 낱말 「사용자」로 옮깁니다. 옛 낱말 「용자」는 지웁니다.", dry.path("carryNote").asText());
        assertEquals("CONFIRMED", candStat(yong), "미리 보기는 쓰지 않는다");

        JsonNode r = result(post("candRename", STEWARD, json.createObjectNode().put("candId", yong)
                .set("newWords", json.createArrayNode().add("사용자"))));
        long user = candIdOf("사용자");
        assertTrue(r.path("carried").asBoolean(false), r.toString());
        assertEquals(user, r.path("carriedTo").asLong());
        assertEquals("[\"유추 값\",\"확정 값\",\"힌트\"]", r.path("carriedFields").toString());
        assertFalse(r.path("newKept").asBoolean(true));
        assertTrue(r.path("oldRemoved").asBoolean(false));
        assertEquals("유추 값·확정 값·힌트를 새 낱말 「사용자」로 옮겼습니다. 옛 낱말 「용자」는 지웠습니다.", r.path("carryNote").asText());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND WHERE WORD = '용자'", Integer.class));
        assertEquals("CONFIRMED", candStat(user));
        String fixJson = jdbc.queryForObject("SELECT FIX_JSON FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, user);
        assertTrue(fixJson.contains("\"termName\":\"사용자\"") && fixJson.contains("USER"), fixJson);
        assertTrue(jdbc.queryForObject("SELECT AI_JSON FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, user).contains("USER"));
        assertEquals("사용자 로 낱말을 정하자.", jdbc.queryForObject("SELECT HINT FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, user));
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?", Integer.class, user));

        // 확인함 일괄 등록 — 옮긴 새 낱말이 사용자(USER)로 등록되고, 「용자」 는 별칭에 들지 않는다
        JsonNode reg = result(post("candRegister", STD_ADMIN, json.createObjectNode().set("candIds", ids(user))));
        assertEquals(1, reg.path("okCount").asInt(), reg.toString());
        String aliases = jdbc.queryForObject("SELECT ALIASES FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, termId("사용자"));
        assertTrue(aliases == null || !aliases.contains("용자"), "조각 낱말은 별칭에 없다: " + aliases);
        assertEquals("SPLIT", statOf("COIL_USER"));
    }

    @Test
    void C13d_일부_바꾸기는_값을_새_낱말에_복사하고_옛_대상을_그대로_둔다() throws Exception {
        insertTerm("사", "CMP");
        load(row("A", "TB_A", "COIL_USER", "코일 사용자"), row("A", "TB_B", "YONG_THK", "용자 두께"));
        long yong = candIdOf("용자");
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?", Integer.class, yong));
        result(post("candSave", STEWARD, saveParams(yong, fix("NEW_TERM").put("termName", "사용자").put("engAbbr", "USER")
                .put("definition", "시스템을 쓰는 사람"))));

        JsonNode dry = result(post("candRename", STEWARD, json.createObjectNode().put("candId", yong).put("dryRun", true)
                .set("newWords", json.createArrayNode().add("사용자"))));
        assertTrue(dry.path("carry").asBoolean(false), dry.toString());
        assertFalse(dry.path("oldRemove").asBoolean(true));
        assertEquals(1, dry.path("oldLeft").asInt());
        assertEquals("확정 값을 새 낱말 「사용자」에 복사합니다. 「용자」는 남은 1행에 그대로 둡니다.", dry.path("carryNote").asText());

        JsonNode r = result(post("candRename", STEWARD, json.createObjectNode().put("candId", yong)
                .set("newWords", json.createArrayNode().add("사용자"))));
        long user = candIdOf("사용자");
        assertTrue(r.path("carried").asBoolean(false), r.toString());
        assertFalse(r.path("oldRemoved").asBoolean(true));
        assertEquals(1, r.path("oldLeft").asInt());
        assertEquals("CONFIRMED", candStat(yong), "옛 대상은 그대로");
        assertTrue(jdbc.queryForObject("SELECT FIX_JSON FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, yong).contains("사용자"));
        assertEquals("CONFIRMED", candStat(user));
        assertTrue(jdbc.queryForObject("SELECT FIX_JSON FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, user).contains("USER"));
    }

    @Test
    void C13e_새_낱말_대상에_값이_있으면_그_값을_두고_옛_대상은_남긴다() throws Exception {
        insertTerm("사", "CMP");
        load(row("A", "TB_A", "COIL_USER", "코일 사용자"));
        long yong = candIdOf("용자");
        result(post("candSave", STEWARD, saveParams(yong, fix("NEW_TERM").put("termName", "사용자").put("engAbbr", "USER")
                .put("definition", "시스템을 쓰는 사람"))));
        long user = result(post("candAdd", STD_ADMIN, json.createObjectNode().set("words", json.createArrayNode().add("사용자"))))
                .path("candIds").get(0).asLong();
        // 새 대상은 유추 값만 둔다 — 확인함으로 저장하면 확인함 가안 약어(2026-12-22)로 행이 이미 「사용자」 로 잘려 옛 대상에 걸린 행이 없다
        jdbc.update("UPDATE TB_MDM_TERM_CAND SET AI_JSON = ?, CAND_STAT = 'INFERRED' WHERE CAND_ID = ?",
                "{\"word\":\"사용자\",\"action\":\"NEW_TERM\",\"termName\":\"사용자\",\"engAbbr\":\"USR\"}", user);

        JsonNode dry = result(post("candRename", STEWARD, json.createObjectNode().put("candId", yong).put("dryRun", true)
                .set("newWords", json.createArrayNode().add("사용자"))));
        assertFalse(dry.path("carry").asBoolean(true), dry.toString());
        assertTrue(dry.path("newKept").asBoolean(false), dry.toString());
        assertFalse(dry.path("oldRemove").asBoolean(true));

        JsonNode r = result(post("candRename", STEWARD, json.createObjectNode().put("candId", yong)
                .set("newWords", json.createArrayNode().add("사용자"))));
        assertFalse(r.path("carried").asBoolean(true), r.toString());
        assertTrue(r.path("newKept").asBoolean(false));
        assertFalse(r.path("oldRemoved").asBoolean(true));
        assertTrue(r.path("carryNote").asText().contains("그 값을 뒀습니다"), r.toString());
        assertTrue(jdbc.queryForObject("SELECT AI_JSON FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, user).contains("USR"),
                "새 대상 값은 그대로");
        assertEquals("CONFIRMED", candStat(yong), "옛 값은 섞지 않고 옛 대상에 남는다");
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?", Integer.class, yong));
    }

    @Test
    void C16_확인함_값은_가안_약어로_미리_자르고_이어진_같은_약어는_한_번만_쓰되_용어_대기로_둔다() throws Exception {
        insertTerm("번호", "NO");
        load(row("A", "TB_A", "ANN_BASE_NO", "ANN 소둔 번호"));
        long sodun = candIdOf("소둔");
        long ann = candIdOf("ANN");
        result(post("candSave", STEWARD, saveParams(sodun, fix("NEW_TERM").put("termName", "소둔").put("engAbbr", "ANN")
                .put("definition", "열처리"))));
        JsonNode r = result(post("candSave", STEWARD, saveParams(ann, fix("ALIAS").put("termName", "소둔"))));
        assertTrue(r.path("resplit").asInt(0) > 0, r.toString());
        assertEquals("ANN_NO", jdbc.queryForObject("SELECT PROP_PHYS FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'ANN_BASE_NO'", String.class),
                "ANN(별칭 → 소둔 ANN)·소둔(ANN) 이어진 ANN 은 한 번");
        assertEquals("TERM_WAIT", jdbc.queryForObject("SELECT PROC_STAT FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'ANN_BASE_NO'", String.class),
                "사전 용어가 아니라 분해 끝이 아니다");
        // 확인함을 보류하면 가안 약어가 빠진다 — 별칭 ANN 도 대표(소둔) 약어를 잃는다
        result(post("candHold", STD_ADMIN, json.createObjectNode().set("candIds", ids(sodun))));
        assertEquals("***_***_NO", jdbc.queryForObject("SELECT PROP_PHYS FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'ANN_BASE_NO'", String.class));
    }

    @Test
    void C16b_합성어의_구성_용어가_확인함이면_저장되고_등록은_구성_용어부터_한다() throws Exception {
        insertTerm("방법", "MTH");
        load(row("A", "TB_A", "DCS_CLS", "결정 구분자"), row("A", "TB_B", "WGT_DCS_MTH", "결정법 구분자"));
        result(post("candAdd", STD_ADMIN, json.createObjectNode().set("words", json.createArrayNode().add("결정").add("결정법"))));
        long part = candIdOf("결정");
        long comp = candIdOf("결정법");
        result(post("candSave", STEWARD, saveParams(part, fix("NEW_TERM").put("termName", "결정").put("engAbbr", "DCS")
                .put("definition", "정함"))));
        JsonNode saved = result(post("candSave", STEWARD, saveParams(comp, fix("COMPOUND").put("termName", "결정법")
                .put("engAbbr", "DCS_MTH").put("partAbbrs", "DCS_MTH"))));
        assertTrue(saved.path("checks").toString().contains("등록 전"), saved.path("checks").toString());
        // 합성어만 등록하면 구성 용어를 먼저 등록하라고 한다
        JsonNode alone = result(post("candRegister", STD_ADMIN, json.createObjectNode().set("candIds", ids(comp))));
        assertEquals(0, alone.path("okCount").asInt(), alone.toString());
        assertTrue(alone.path("results").path(0).path("message").asText().contains("먼저 등록"), alone.toString());
        // 함께 고르면 합성어를 앞에 줘도 구성 용어부터 등록한다
        JsonNode r = result(post("candRegister", STD_ADMIN, json.createObjectNode().set("candIds", ids(comp, part))));
        assertEquals(2, r.path("okCount").asInt(), r.toString());
        assertEquals("DCS_MTH", jdbc.queryForObject("SELECT ENG_ABBR FROM TB_MDM_TERM WHERE TERM_NAME = '결정법'", String.class));
    }

    @Test
    void C16c_확인함_대상을_대표로_별칭을_잇고_등록은_대표부터_하며_겹침은_겹쳐도_등록으로만_넘긴다() throws Exception {
        insertTerm("번호", "NO");
        load(row("A", "TB_A", "ANN_BASE_NO", "ANN 소둔 번호"), row("A", "TB_B", "HT_NO", "가열처리 번호"));
        long sodun = candIdOf("소둔");
        long ann = candIdOf("ANN");
        long heat = candIdOf("가열처리");
        result(post("candSave", STEWARD, saveParams(sodun, fix("NEW_TERM").put("termName", "소둔").put("engAbbr", "ANN")
                .put("definition", "열처리"))));
        // KURE 행 [별칭으로 등록] — 대표가 확인함 대상이면 사전은 그대로, 낱말 대상은 확인함(별칭, repCandId)
        JsonNode q = result(post("candAliasQuick", STD_ADMIN, json.createObjectNode().put("candId", ann).put("repCandId", sodun)));
        assertEquals("CONFIRMED", q.path("stat").asText(), q.toString());
        assertEquals("CONFIRMED", candStat(ann));
        assertEquals("ANN_NO", jdbc.queryForObject("SELECT PROP_PHYS FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'ANN_BASE_NO'", String.class));
        JsonNode view = result(post("candView", STEWARD, json.createObjectNode().put("candId", ann)));
        assertEquals("소둔 (ANN)", view.path("fix").path("repCandName").asText(), view.path("fix").toString());
        assertTrue(view.path("checks").toString().contains("등록 전"), view.path("checks").toString());
        // 대표를 보류하면 대표 약어를 잃고, 되돌리면 다시 얻는다
        result(post("candHold", STD_ADMIN, json.createObjectNode().set("candIds", ids(sodun))));
        assertEquals("***_***_NO", jdbc.queryForObject("SELECT PROP_PHYS FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'ANN_BASE_NO'", String.class));
        result(post("candRelease", STD_ADMIN, json.createObjectNode().set("candIds", ids(sodun))));
        assertEquals("ANN_NO", jdbc.queryForObject("SELECT PROP_PHYS FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'ANN_BASE_NO'", String.class));
        // 등록 취소 — 열린 대상으로 돌아간다
        result(post("candAliasCancel", STD_ADMIN, json.createObjectNode().put("candId", ann)));
        assertNotEquals("CONFIRMED", candStat(ann));
        result(post("candAliasQuick", STD_ADMIN, json.createObjectNode().put("candId", ann).put("repCandId", sodun)));

        // 겹침 — 가열처리 = ANN 은 확인함 소둔과 약어가 같다. 저장은 되고 경고만
        JsonNode saved = result(post("candSave", STEWARD, saveParams(heat, fix("NEW_TERM").put("termName", "가열처리").put("engAbbr", "ANN")
                .put("definition", "가열"))));
        assertTrue(saved.path("checks").toString().contains("ABBR_PEER"), saved.path("checks").toString());

        // 둘 다 확인함이라 서로 겹침 — 소둔·가열처리는 멈추고(DUP), 별칭 ANN 은 대표가 등록 전이라 못 한다
        JsonNode r = result(post("candRegister", STD_ADMIN, json.createObjectNode().set("candIds", ids(ann, heat, sodun))));
        assertEquals(0, r.path("okCount").asInt(), r.toString());
        for (JsonNode one : r.path("results")) {
            long id = one.path("candId").asLong();
            if (id == ann) {
                assertTrue(one.path("message").asText().contains("먼저 등록"), one.toString());
            } else {
                assertEquals("DUP", one.path("code").asText(), one.toString());
                assertTrue(one.path("message").asText().contains("ANN"), one.toString());
            }
        }
        // [겹쳐도 등록] — 대표만 먼저 등록해도 별칭의 대표 검사는 통과하고(사전 용어명), 따로 등록된다
        ObjectNode force = json.createObjectNode().put("force", true);
        force.set("candIds", ids(sodun));
        assertEquals(1, result(post("candRegister", STD_ADMIN, force)).path("okCount").asInt());
        JsonNode annView = result(post("candView", STEWARD, json.createObjectNode().put("candId", ann)));
        for (JsonNode c : annView.path("checks")) {
            assertTrue(c.path("ok").asBoolean(true) || !"REP_TERM".equals(c.path("code").asText()), annView.path("checks").toString());
        }
        assertEquals("ANN_NO", jdbc.queryForObject("SELECT PROP_PHYS FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'ANN_BASE_NO'", String.class));
        r = result(post("candRegister", STD_ADMIN, json.createObjectNode().set("candIds", ids(ann))));
        assertEquals(1, r.path("okCount").asInt(), r.toString());
        assertEquals("REGISTERED", candStat(ann));
        String aliases = jdbc.queryForObject("SELECT ALIASES FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, termId("소둔"));
        assertTrue(aliases.contains("ANN"), aliases);
        // 이제 가열처리는 사전 용어 소둔과 약어가 같다 — 겹침으로 멈추고 [겹쳐도 등록] 으로만 넘긴다
        JsonNode one = result(post("candRegister", STD_ADMIN, json.createObjectNode().set("candIds", ids(heat)))).path("results").get(0);
        assertEquals("DUP", one.path("code").asText(), one.toString());
        assertTrue(one.path("message").asText().contains("용어 「소둔」"), one.toString());
        ObjectNode force2 = json.createObjectNode().put("force", true);
        force2.set("candIds", ids(heat));
        assertEquals(1, result(post("candRegister", STD_ADMIN, force2)).path("okCount").asInt());
    }

    @Test
    void C14c_낱말이_사람이_넣은_별칭의_일부면_별칭에_넣지_않고_안내한다() throws Exception {
        insertTerm("사", "CMP");
        load(row("A", "TB_A", "COIL_USER", "코일 사용자"));
        long yong = candIdOf("용자");
        ObjectNode f = fix("NEW_TERM").put("termName", "회원").put("engAbbr", "MBR").put("definition", "가입한 사람");
        f.putArray("aliases").add("사용자");
        result(post("candSave", STEWARD, saveParams(yong, f)));
        JsonNode one = result(post("candRegister", STD_ADMIN, json.createObjectNode().set("candIds", ids(yong)))).path("results").get(0);
        assertTrue(one.path("ok").asBoolean(false), one.toString());
        assertEquals("낱말 「용자」는 별칭 「사용자」 일부라 별칭에 넣지 않았습니다.", one.path("wordFragment").asText(), one.toString());
        assertEquals("[\"사용자\"]", one.path("aliases").toString());
        String aliases = jdbc.queryForObject("SELECT ALIASES FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, termId("회원"));
        assertTrue(aliases.contains("사용자") && !aliases.contains("\"용자\""), aliases);
    }

    @Test
    void C14_긴_용어명_등록은_용어명이_든_행만_옮기고_낱말은_남은_행에_열린_대상으로_남는다() throws Exception {
        insertTerm("처리", "PROC");
        insertTerm("횟수", "FREQ");
        insertTerm("포장", "PACK");
        insertTerm("중량", "WGT");
        load(row("A", "TB_A", "COIL_RPROC_CNT", "코일재처리횟수"), row("A", "TB_B", "PACK_WGT", "포장재중량"));
        long jae = candIdOf("재");
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?", Integer.class, jae));

        JsonNode saved = result(post("candSave", STEWARD, saveParams(jae, fix("NEW_TERM").put("termName", "재처리").put("engAbbr", "RPROC")
                .put("definition", "다시 처리함"))));
        boolean warned = false;
        for (JsonNode c : saved.path("checks")) {
            if ("WORD_IN_TERM".equals(c.path("code").asText())) {
                warned = "WARN".equals(c.path("level").asText()) && c.path("message").asText().contains("「재」 는 나머지 행에 남습니다");
            }
        }
        assertTrue(warned, saved.path("checks").toString());
        JsonNode view = result(post("candView", STEWARD, json.createObjectNode().put("candId", jae)));
        assertTrue(view.path("checks").toString().contains("WORD_IN_TERM"), view.path("checks").toString());

        JsonNode r = result(post("candRegister", STD_ADMIN, json.createObjectNode().set("candIds", ids(jae))));
        assertEquals(1, r.path("okCount").asInt(), r.toString());
        JsonNode one = r.path("results").get(0);
        assertEquals("NEW", one.path("stat").asText(), one.toString());
        assertEquals(1, one.path("wordLeft").asInt());
        assertTrue(one.path("message").asText().contains("「재」 는 남은 1행에 대상으로 남음"), one.toString());
        assertTrue(one.path("warnings").toString().contains("재처리"), one.toString());
        assertEquals(1, one.path("resplit").asInt());

        long term = termId("재처리");
        String aliases = jdbc.queryForObject("SELECT ALIASES FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, term);
        assertTrue(aliases == null || !aliases.contains("\"재\""), "낱말을 별칭으로 넣지 않는다: " + aliases);
        // 재처리 행은 분해 끝, 포장재 행은 「재」 에 남는다
        assertEquals("SPLIT", statOf("COIL_RPROC_CNT"));
        assertEquals("TERM_WAIT", statOf("PACK_WGT"));
        assertEquals("NEW", candStat(jae));
        assertNull(jdbc.queryForObject("SELECT FIX_JSON FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, jae));
        assertNull(jdbc.queryForObject("SELECT TERM_ID FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", Long.class, jae));
        assertEquals(lgcId("TB_B", "PACK_WGT"), jdbc.queryForObject("SELECT LGC_COL_ID FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?",
                Long.class, jae));
    }

    @Test
    void C14b_긴_용어명이_걸린_행을_모두_덮으면_낱말은_등록_끝이다() throws Exception {
        insertTerm("처리", "PROC");
        insertTerm("횟수", "FREQ");
        load(row("A", "TB_A", "COIL_RPROC_CNT", "코일재처리횟수"));
        long jae = candIdOf("재");
        result(post("candSave", STEWARD, saveParams(jae, fix("NEW_TERM").put("termName", "재처리").put("engAbbr", "RPROC")
                .put("definition", "다시 처리함"))));
        JsonNode one = result(post("candRegister", STD_ADMIN, json.createObjectNode().set("candIds", ids(jae)))).path("results").get(0);
        assertEquals("REGISTERED", one.path("stat").asText(), one.toString());
        assertEquals(0, one.path("wordLeft").asInt());
        assertEquals("REGISTERED", candStat(jae));
        assertEquals(termId("재처리"), jdbc.queryForObject("SELECT TERM_ID FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", Long.class, jae));
        assertEquals("SPLIT", statOf("COIL_RPROC_CNT"));
    }

    @Test
    void C15_낱말로_자르기는_사전에_없는_낱말을_사람이_넣은_대상으로_두고_모든_설명에서_자른다() throws Exception {
        insertTerm("폭", "WTH");
        insertTerm("복수", "MULT");
        load(row("A", "TB_A", "ORD_QTY", "주문량"), row("A", "TB_A", "MULT_ORD", "복수주문"),
                row("A", "TB_B", "ORD_CNV_WTH", "주문환산폭"), row("A", "TB_B", "ORD_CNV_THK", "주문환산두께"),
                row("A", "TB_C", "COIL_THK", "코일 두께"));
        assertEquals("TERM_WAIT", statOf("MULT_ORD"));

        // 미리 보기(담당자) — 쓰지 않고 행 수·설명 미리 보기
        JsonNode dry = result(post("wordCut", STEWARD, json.createObjectNode().put("word", "주문").put("dryRun", true)));
        assertFalse(dry.path("term").asBoolean(true), dry.toString());
        assertEquals(4, dry.path("rows").asInt());
        assertEquals(4, dry.path("sample").size());
        JsonNode wth = null;
        for (JsonNode m : dry.path("sample")) {
            if ("주문환산폭".equals(m.path("cleanCmt").asText())) {
                wth = m;
            }
        }
        assertTrue(wth != null, dry.toString());
        assertEquals("[\"주문환산\",\"폭\"]", wth.path("before").toString());
        assertEquals("[\"주문\",\"환산\",\"폭\"]", wth.path("after").toString());
        // 「주문」 은 복수주문의 덮지 못한 조각으로 이미 자동 대상이다 — 미리 보기는 사람이 넣음 표시를 하지 않는다
        assertEquals(candIdOf("주문"), dry.path("candId").asLong());
        assertEquals("N", jdbc.queryForObject("SELECT MANUAL_YN FROM TB_MDM_TERM_CAND WHERE WORD = '주문'", String.class));
        candIdOf("주문량"); // 덮인 조각이 없던 덩어리 — 자르기 뒤 빈 대상으로 지워진다

        // 자르기 — 사람이 넣은 대상, 네 행 모두 다시 분해, 남은 조각(량·환산)은 모르는 낱말로 모인다
        JsonNode r = result(post("wordCut", STEWARD, json.createObjectNode().put("word", "주문")));
        assertEquals(4, r.path("resplit").asInt(), r.toString());
        long ord = candIdOf("주문");
        assertEquals(ord, r.path("candId").asLong());
        assertEquals("Y", jdbc.queryForObject("SELECT MANUAL_YN FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, ord));
        assertEquals(4, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?", Integer.class, ord));
        candIdOf("환산");
        candIdOf("량");
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND WHERE WORD IN ('주문량', '주문환산')", Integer.class),
                "걸린 행이 없어진 옛 자동 대상은 지운다");
        assertTrue(r.path("orphansRemoved").asInt() >= 2, r.toString());
        assertEquals("***_***_WTH", jdbc.queryForObject("SELECT PROP_PHYS FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'ORD_CNV_WTH'", String.class));
        assertEquals("MULT_***", jdbc.queryForObject("SELECT PROP_PHYS FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'MULT_ORD'", String.class));
        assertEquals("TERM_WAIT", statOf("ORD_QTY"), "등록 전 낱말(***) — 용어 대기");
        assertEquals("SPLIT", statOf("COIL_THK"), "낱말이 없는 행은 그대로");

        // 낱말이 든 행이 없으면 MDM021
        assertFalse(post("wordCut", STEWARD, json.createObjectNode().put("word", "없는말")).path("meta").path("success").asBoolean(true));
    }

    @Test
    void C15c_합치기_취소는_사람이_합친_낱말을_빼고_다시_분해한다() throws Exception {
        insertTerm("요청", "REQ");
        insertTerm("일", "DY");
        load(row("A", "TB_A", "REQ_DY", "요청일"), row("A", "TB_A", "REQ_NO", "요청 번호"));
        assertEquals("SPLIT", statOf("REQ_DY"));
        // 잘못 합침 — 「요청일」 이 사람이 넣은 대상이 되어 행이 용어 대기로
        result(post("wordCut", STEWARD, json.createObjectNode().put("word", "요청일")));
        long merged = candIdOf("요청일");
        assertEquals("TERM_WAIT", statOf("REQ_DY"));
        JsonNode view = result(post("candView", STEWARD, json.createObjectNode().put("candId", merged)));
        assertTrue(view.path("cand").path("manual").asBoolean(false), view.path("cand").toString());

        // 미리 보기 — 쓰지 않는다
        JsonNode dry = result(post("wordCut", STEWARD, json.createObjectNode().put("word", "요청일").put("undo", true).put("dryRun", true)));
        assertEquals(1, dry.path("rows").asInt(), dry.toString());
        assertEquals("[\"요청\",\"일\"]", dry.path("sample").get(0).path("after").toString());
        assertEquals("TERM_WAIT", statOf("REQ_DY"));

        // 취소 — 대상이 없어지고 행은 다시 요청 + 일
        JsonNode r = result(post("wordCut", STEWARD, json.createObjectNode().put("word", "요청일").put("undo", true)));
        assertEquals(1, r.path("resplit").asInt(), r.toString());
        assertTrue(r.path("removed").asBoolean(false), r.toString());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND WHERE WORD = '요청일'", Integer.class));
        assertEquals("SPLIT", statOf("REQ_DY"));
        assertEquals("REQ_DY", jdbc.queryForObject("SELECT PROP_PHYS FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'REQ_DY'", String.class));

        // 사람이 넣지 않은 낱말·없는 낱말은 MDM021
        assertFalse(post("wordCut", STEWARD, json.createObjectNode().put("word", "요청일").put("undo", true)).path("meta").path("success")
                .asBoolean(true));
    }

    @Test
    void C15d_잘못_자른_낱말을_나눠_둔_나눔도_합치기_취소로_바로_푼다() throws Exception {
        insertTerm("사용", "USE");
        insertTerm("유무", "YN");
        load(row("A", "TB_A", "SPM_USE_YN", "SPM 사용유무"), row("A", "TB_A", "TEL_USE_YN", "전화번호사용유무"));
        // 잘못 자름(용유무) → 나눔(용 / 유무)
        result(post("wordCut", STEWARD, json.createObjectNode().put("word", "용유무")));
        long cut = candIdOf("용유무");
        result(post("candSplit", STEWARD, json.createObjectNode().put("candId", cut).set("parts", json.createArrayNode().add("용").add("유무"))));
        assertEquals("SPLIT", candStat(cut));
        // 지우기는 나눔이라 막힌다 — 합치기 취소는 바로 된다
        JsonNode r = result(post("wordCut", STEWARD, json.createObjectNode().put("word", "용유무").put("undo", true)));
        assertTrue(r.path("removed").asBoolean(false), r.toString());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND WHERE WORD = '용유무'", Integer.class));
        assertEquals("USE_YN", jdbc.queryForObject("SELECT PROP_PHYS FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'SPM_USE_YN'", String.class).replaceFirst("^\\*\\*\\*_", ""));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND WHERE WORD = '용'", Integer.class), "나눔 조각 대상도 남지 않는다");
    }

    @Test
    void C15b_사전_용어로_자르기는_대상을_만들지_않고_낱말이_든_행만_다시_분해한다() throws Exception {
        load(row("A", "TB_A", "SHIP_QTY", "출고수량"), row("A", "TB_A", "COIL_X", "코일 기타"));
        JsonNode dry = result(post("wordCut", STEWARD, json.createObjectNode().put("word", "출고").put("dryRun", true)));
        assertTrue(dry.path("term").asBoolean(false), dry.toString());
        assertEquals(1, dry.path("rows").asInt());
        JsonNode r = result(post("wordCut", STEWARD, json.createObjectNode().put("word", "출고")));
        assertEquals(1, r.path("resplit").asInt(), r.toString());
        assertTrue(r.path("candId").isNull());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND WHERE WORD = '출고'", Integer.class));
        assertEquals("SHIP_QTY", jdbc.queryForObject("SELECT PROP_PHYS FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'SHIP_QTY'", String.class));
    }

    @Test
    void C16_설명_고치기에서_띄어_쓰면_덩어리마다_용어_대상으로_모은다() throws Exception {
        insertTerm("코드", "CD");
        load(row("A", "TB_A", "BF_ORD_CLR_PST_CD", "전주문칼라후처리코드"));
        assertEquals(List.of("전주문칼라후처리"), linkedWords("BF_ORD_CLR_PST_CD"));
        long id = lgcId("TB_A", "BF_ORD_CLR_PST_CD");
        ObjectNode p = json.createObjectNode().put("cleanCmt", "전주문 칼라 후처리 코드");
        p.putArray("ids").add(id);
        JsonNode r = result(post("editClean", STD_ADMIN, p));
        assertEquals(3, r.path("newCands").asInt(), r.toString());
        // 코드는 사전 용어라 모으지 않는다. 옛 덩어리 연결은 지워진다
        assertEquals(List.of("전주문", "칼라", "후처리"), linkedWords("BF_ORD_CLR_PST_CD"));
        assertEquals("***_***_***_CD", jdbc.queryForObject("SELECT PROP_PHYS FROM TB_MDM_LGC_COL WHERE LGC_COL_ID = ?", String.class, id));
    }

    @Test
    void C16b_띄어_쓴_덩어리도_사전_낱말로_자르면_남은_한_글자만_모은다() throws Exception {
        // 주문·처리가 사전에 있으면 덩어리 조각 자르기가 전|주문·후|처리 로 자른다 — 「전주문」·「후처리」로 모으려면 낱말 바꾸기(전 → 전주문)
        insertTerm("코드", "CD");
        insertTerm("주문", "ORD");
        insertTerm("처리", "PROC");
        load(row("A", "TB_A", "BF_ORD_CLR_PST_CD", "전주문 칼라 후처리 코드"));
        assertEquals(List.of("전", "칼라", "후"), linkedWords("BF_ORD_CLR_PST_CD"));
        long jeon = candIdOf("전");
        JsonNode r = result(post("candRename", STEWARD, json.createObjectNode().put("candId", jeon).set("newWords",
                json.createArrayNode().add("전주문"))));
        assertEquals(1, r.path("resplit").asInt(), r.toString());
        assertEquals(List.of("전주문", "칼라", "후"), linkedWords("BF_ORD_CLR_PST_CD"));
    }

    @Test
    void C17_LLM_나누기_제안은_창_처음_조각이_되고_확인_뒤_등록하면_나눔이다() throws Exception {
        insertTerm("코드", "CD");
        load(row("A", "TB_A", "BF_ORD_CLR_PST_CD", "전주문칼라후처리코드"));
        long cand = candIdOf("전주문칼라후처리");
        jdbc.update("UPDATE TB_MDM_TERM_CAND SET CAND_STAT = 'INFERRED', AI_JSON = ? WHERE CAND_ID = ?", """
                {"word":"전주문칼라후처리","action":"SPLIT","termName":null,"engAbbr":null,"aliases":[],"synonyms":[],"partAbbrs":[],
                 "parts":["전주문","칼라","후처리"],"partNotes":[{"word":"전주문","known":false},{"word":"칼라","known":false},{"word":"후처리","known":false}],
                 "confidence":"M","reason":"붙여 씀","checks":[]}""", cand);
        JsonNode v = result(post("candView", STEWARD, json.createObjectNode().put("candId", cand)));
        assertEquals("[\"전주문\",\"칼라\",\"후처리\"]", v.path("suggestParts").toString());
        assertEquals("SPLIT_PARTS", v.path("checks").get(0).path("code").asText(), v.path("checks").toString());

        // 이은 글자가 다른 조각으로 확인 저장하면 막는다
        ObjectNode bad = fix("SPLIT");
        bad.putArray("parts").add("전주문").add("색상");
        assertFalse(post("candSave", STEWARD, saveParams(cand, bad)).path("meta").path("success").asBoolean(true));
        // 유추 값 그대로 확인 → 등록 = 나눔
        JsonNode saved = result(post("candSave", STEWARD, json.createObjectNode().put("candId", cand).put("accept", true)));
        assertEquals("CONFIRMED", saved.path("stat").asText());
        assertEquals("[\"전주문\",\"칼라\",\"후처리\"]", saved.path("fix").path("parts").toString());
        JsonNode reg = result(post("candRegister", STD_ADMIN, json.createObjectNode().set("candIds", ids(cand))));
        JsonNode row = reg.path("results").get(0);
        assertTrue(row.path("ok").asBoolean(false), reg.toString());
        assertEquals("SPLIT", row.path("stat").asText());
        assertEquals("SPLIT", candStat(cand));
        assertEquals(List.of("전주문", "전주문칼라후처리", "칼라", "후처리"), linkedWords("BF_ORD_CLR_PST_CD"));
        assertEquals("***_***_***_CD", jdbc.queryForObject("SELECT PROP_PHYS FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'BF_ORD_CLR_PST_CD'",
                String.class));
    }

    @Test
    void C18_설명_띄어쓰기_제안은_담당자도_부르고_빈_글은_막고_LLM_이_꺼져_있으면_LLM_DISABLED() throws Exception {
        JsonNode empty = post("cleanSuggest", STEWARD, json.createObjectNode().put("text", "  "));
        assertFalse(empty.path("meta").path("success").asBoolean(true), empty.toString());
        boolean enabled = result(post("inferStatus", STEWARD, json.createObjectNode())).path("enabled").asBoolean(false);
        JsonNode r = post("cleanSuggest", STEWARD, json.createObjectNode().put("text", "전주문칼라후처리코드"));
        if (enabled) {
            assertTrue(r.path("meta").path("success").asBoolean(false), r.toString());
            assertTrue(List.of("RUNNING", "DONE", "FAILED").contains(result(r).path("status").asText()), r.toString());
        } else {
            assertFalse(r.path("meta").path("success").asBoolean(true), r.toString());
            assertTrue(r.toString().contains("LLM_DISABLED"), r.toString());
        }
    }

    /** 기존 컬럼에 걸린 용어 대상 낱말(글자 순). */
    private List<String> linkedWords(String column) {
        return jdbc.queryForList("""
                SELECT C.WORD FROM TB_MDM_TERM_CAND C
                JOIN TB_MDM_TERM_CAND_SRC S ON S.CAND_ID = C.CAND_ID
                JOIN TB_MDM_LGC_COL L ON L.LGC_COL_ID = S.LGC_COL_ID
                WHERE L.COLUMN_NAME = ? ORDER BY C.WORD""", String.class, column);
    }

    private void load(ObjectNode... rows) throws Exception {
        ObjectNode p = json.createObjectNode().put("fileName", "조회결과.xlsx").put("last", true);
        ArrayNode arr = p.putArray("rows");
        for (ObjectNode r : rows) {
            arr.add(r);
        }
        result(post("upload", STD_ADMIN, p));
        for (String action : new String[] {"clean", "split"}) {
            for (int i = 0; i < 10; i++) {
                JsonNode b = result(post(action, STD_ADMIN, json.createObjectNode().put("chunkSize", 500)));
                if (b.path("done").asBoolean(false)) {
                    break;
                }
            }
        }
    }

    private ObjectNode row(String owner, String table, String column, String comments) {
        return json.createObjectNode().put("OWNER", owner).put("TABLE_NAME", table).put("COLUMN_NAME", column).put("COMMENTS", comments);
    }

    @Test
    void C19_삭제는_걸린_행이_없고_등록_끝_나눔이_아닌_대상만_지우고_제외_행_연결도_지우며_나머지는_까닭을_준다() throws Exception {
        load(row("A", "TB_A", "COIL_DEV", "코일 편차"), row("A", "TB_A", "COIL_GAP", "코일 간격"), row("A", "TB_A", "COIL_RSN", "코일 수지"),
                row("A", "TB_A", "COIL_SPL", "코일 측면"));
        long dev = candIdOf("편차");
        long gap = candIdOf("간격");
        long rsn = candIdOf("수지");
        long spl = candIdOf("측면");
        long manual = result(post("candAdd", STD_ADMIN, json.createObjectNode().set("words", json.createArrayNode().add("잔량"))))
                .path("candIds").get(0).asLong();
        // 반려 대상도 걸린 행이 제외 행뿐이면 지운다(제외 행 연결도 같이)
        result(post("candReject", STD_ADMIN, json.createObjectNode().set("candIds", ids(gap))));
        ObjectNode excl = json.createObjectNode();
        excl.putArray("columnNames").add("COIL_GAP");
        result(post("exclude", STD_ADMIN, excl));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?", Integer.class, gap));
        jdbc.update("UPDATE TB_MDM_TERM_CAND SET CAND_STAT = 'REGISTERED' WHERE CAND_ID = ?", rsn);
        jdbc.update("UPDATE TB_MDM_TERM_CAND SET CAND_STAT = 'SPLIT' WHERE CAND_ID = ?", spl);

        // 담당자는 못 한다(편집)
        assertFalse(post("candDelete", STEWARD, json.createObjectNode().set("candIds", ids(manual))).path("meta").path("success")
                .asBoolean(true));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", Integer.class, manual));

        JsonNode r = result(post("candDelete", STD_ADMIN, json.createObjectNode().set("candIds", ids(manual, gap, dev, rsn, spl, 999999999L))));
        assertEquals(2, r.path("deletedCount").asInt(), r.toString());
        assertEquals(4, r.path("skippedCount").asInt());
        assertEquals("잔량", r.path("deleted").get(0).path("word").asText());
        assertEquals("간격", r.path("deleted").get(1).path("word").asText());
        JsonNode sk = r.path("skipped");
        assertEquals("걸린 행 1", sk.get(0).path("reason").asText(), sk.toString());
        assertEquals("편차", sk.get(0).path("word").asText());
        assertEquals("등록 끝", sk.get(1).path("reason").asText());
        assertEquals("나눔", sk.get(2).path("reason").asText());
        assertEquals("없음", sk.get(3).path("reason").asText());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND WHERE CAND_ID IN (?, ?)", Integer.class, manual, gap));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?", Integer.class, gap), "제외 행 연결도 지운다");
        assertEquals("NEW", candStat(dev));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC WHERE CAND_ID = ?", Integer.class, dev));
        assertEquals("REGISTERED", candStat(rsn));
        assertEquals("SPLIT", candStat(spl));
    }

    private ObjectNode fix(String action) {
        return json.createObjectNode().put("action", action);
    }

    private ObjectNode saveParams(long candId, ObjectNode fix) {
        ObjectNode p = json.createObjectNode().put("candId", candId);
        p.set("fix", fix);
        return p;
    }

    private ArrayNode ids(long... ids) {
        ArrayNode a = json.createArrayNode();
        for (long id : ids) {
            a.add(id);
        }
        return a;
    }

    private long candIdOf(String word) {
        return jdbc.queryForObject("SELECT CAND_ID FROM TB_MDM_TERM_CAND WHERE WORD = ?", Long.class, word);
    }

    private String candStat(long candId) {
        return jdbc.queryForObject("SELECT CAND_STAT FROM TB_MDM_TERM_CAND WHERE CAND_ID = ?", String.class, candId);
    }

    private long termId(String name) {
        return jdbc.queryForObject("SELECT TERM_ID FROM TB_MDM_TERM WHERE TERM_NAME = ?", Long.class, name);
    }

    private long lgcId(String table, String column) {
        return jdbc.queryForObject("SELECT LGC_COL_ID FROM TB_MDM_LGC_COL WHERE TABLE_NAME = ? AND COLUMN_NAME = ?", Long.class,
                table, column);
    }

    private String statOf(String column) {
        return jdbc.queryForObject("SELECT MIN(PROC_STAT) FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = ?", String.class, column);
    }

    private long insertColumn(String name, String phys) {
        jdbc.update("INSERT INTO TB_MDM_COLUMN (COLUMN_NAME, PHYS_NAME) VALUES (?, ?)", name, phys);
        return jdbc.queryForObject("SELECT COLUMN_ID FROM TB_MDM_COLUMN WHERE PHYS_NAME = ?", Long.class, phys);
    }

    private JsonNode result(JsonNode body) {
        assertTrue(body.path("meta").path("success").asBoolean(false), body.toString());
        return body.path("data").path("result");
    }

    private JsonNode post(String action, String role, ObjectNode params) throws IOException, InterruptedException {
        ObjectNode body = json.createObjectNode();
        body.putObject("meta").put("menuId", "lgcColMng");
        body.set("params", params);
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create("http://127.0.0.1:" + port + "/oasis/lgcColMng/" + action))
                .header("Content-Type", "application/json")
                .header("X-Client-Key", effectiveClientKey())
                .header("X-Authenticated-User", role.equals(STD_ADMIN) ? "stdadmin" : "steward")
                .header("X-Authenticated-Role", role)
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
                .build();
        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
        assertEquals(200, response.statusCode(), response.body());
        return json.readTree(response.body());
    }

    private int count(String table) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class);
    }

    private void insertTerm(String name, String abbr) {
        jdbc.update("INSERT INTO TB_MDM_TERM (TERM_NAME, SENSE_NO, DEFINITION, ENG_ABBR, VER) VALUES (?, 1, ?, ?, 0)",
                name, name + " 정의", abbr);
    }

    private static String effectiveClientKey() {
        String env = System.getenv("BACKEND_CLIENT_KEY");
        return (env != null && !env.isBlank()) ? env : LgcColMngOasisHttpTest.TEST_CLIENT_KEY;
    }
}
