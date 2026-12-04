package com.dongkuk.dmes.mdm.dmc.codeRegPop;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.security.context.UserContextHolder;
import com.dongkuk.dmes.mdm.common.mastercode.PendingCodeColumns;
import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import com.dongkuk.dmes.mdm.dma.DmaTestSupport;
import com.dongkuk.dmes.mdm.dma.DmaTestSupport.MutableCurrentUser;
import com.dongkuk.dmes.mdm.dma.columnMng.dto.ColumnMngSearchRequest;
import com.dongkuk.dmes.mdm.dma.columnMng.service.ColumnMngService;
import com.dongkuk.dmes.mdm.dmc.MasterCodeSeeds;
import com.dongkuk.dmes.mdm.dmc.codeEdit.dto.CodeDraftRequest;
import com.dongkuk.dmes.mdm.dmc.codeEdit.service.CodeEditService;
import com.dongkuk.dmes.mdm.dmc.codeRegPop.dto.CodeRegPopRegRequest;
import com.dongkuk.dmes.mdm.dmc.codeRegPop.dto.CodeRegPopSearchRequest;
import com.dongkuk.dmes.mdm.dmc.codeRegPop.service.CodeRegPopService;
import com.dongkuk.dmes.mdm.feed.metaFeed.service.MetaFeedDictionary;
import com.dongkuk.oasis.audit.AuditHolder;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * D-168 새 마루 코드 팝업 — 등록(DRAFT)·바로 확정·확정 못 하면 DRAFT 로 남김·확정 대기 컬럼의 내보내기 차단. 서비스에는 {@code @Transactional}
 * 이 없으므로 운영 경로(OASIS action 트랜잭션)처럼 {@link TransactionTemplate} 으로 감싼다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK)
@ActiveProfiles("local")
@Import(DmaTestSupport.Config.class)
class CodeRegPopServiceSqliteTest extends AbstractMdmSharedDbTest {

    private static final String PHYS = "SURF_DFCT_GRD";

    @Autowired
    CodeRegPopService service;
    @Autowired
    CodeEditService codeEdit;
    @Autowired
    ColumnMngService columnMng;
    @Autowired
    PendingCodeColumns pendingColumns;
    @Autowired
    MetaFeedDictionary feed;
    @Autowired
    MutableCurrentUser currentUser;
    @Autowired
    DataSource dataSource;
    @Autowired
    PlatformTransactionManager transactionManager;

    private JdbcTemplate jdbc;
    private TransactionTemplate tx;

    @BeforeEach
    void setUp() {
        jdbc = new JdbcTemplate(dataSource);
        tx = new TransactionTemplate(transactionManager);
        jdbc.update("DELETE FROM TB_MDM_COLUMN WHERE PHYS_NAME = ?", PHYS);
        new MasterCodeSeeds(jdbc).clear();
        currentUser.set("adm1", Set.of("MDM_STD_ADMIN"));
        AuditHolder.remove();
        UserContextHolder.clear();
    }

    private <T> T inTx(Supplier<T> call) {
        return tx.execute(s -> call.get());
    }

    private static CodeRegPopRegRequest req(Integer codeLen) {
        CodeRegPopRegRequest r = new CodeRegPopRegRequest();
        r.setMaruCodeId(PHYS);
        r.setMaruCodeName("표면 결함 등급");
        r.setCodeLen(codeLen);
        return r;
    }

    private static List<Map<String, Object>> items(String... codes) {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (String c : codes) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("code", c);
            m.put("name", "이름 " + c);
            rows.add(m);
        }
        return rows;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> code(Map<String, Object> result) {
        return (Map<String, Object>) result.get("code");
    }

    @Test
    void reg_는_머리_DRAFT_BASE_코드값과_가장_긴_코드값_길이를_쓴다() {
        Map<String, Object> r = inTx(() -> service.reg(req(null), items("A", "BB", "C")));

        assertEquals("DRAFT", r.get("outcome"));
        assertEquals(Boolean.TRUE, code(r).get("pending"));
        assertEquals(2, ((Number) jdbc.queryForObject("SELECT CODE_LEN FROM TB_MDM_CODE WHERE MARU_CODE_ID = ?",
                Number.class, PHYS)).intValue());
        assertEquals("DRAFT", jdbc.queryForObject("SELECT STATUS FROM TB_MDM_CODE_VER WHERE MARU_CODE_ID = ?", String.class, PHYS));
        assertEquals("adm1", jdbc.queryForObject("SELECT OWNER_ID FROM TB_MDM_CODE_VER WHERE MARU_CODE_ID = ?", String.class, PHYS));
        assertEquals(3, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_CODE_ITEM WHERE MARU_CODE_ID = ?", Integer.class, PHYS));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_CODE_CATE WHERE MARU_CODE_ID = ? AND CATE_ID = 'BASE'",
                Integer.class, PHYS));
    }

    @Test
    void 코드_길이가_가장_긴_코드값보다_짧으면_아무것도_쓰지_않는다() {
        assertThrows(BusinessException.class, () -> inTx(() -> service.reg(req(1), items("A", "BB"))));
        assertThrows(BusinessException.class, () -> inTx(() -> service.reg(req(null), items("A", "A"))));
        assertThrows(BusinessException.class, () -> inTx(() -> service.reg(req(null), List.of())));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_CODE WHERE MARU_CODE_ID = ?", Integer.class, PHYS));
    }

    @Test
    void 담당자의_confirm_은_검사를_통과하면_바로_확정한다() {
        currentUser.set("stw1", Set.of("MDM_STEWARD"));
        Map<String, Object> r = inTx(() -> service.confirm(req(null), items("A", "B", "C", "D")));

        assertEquals("CONFIRMED", r.get("outcome"), () -> String.valueOf(r.get("checks")));
        assertEquals(Boolean.FALSE, code(r).get("pending"));
        assertNotNull(r.get("applyFrom"));
        assertEquals("RELEASED", jdbc.queryForObject("SELECT STATUS FROM TB_MDM_CODE_VER WHERE MARU_CODE_ID = ?", String.class, PHYS));
    }

    @Test
    void 확정_역할이_없으면_confirm_도_DRAFT_로_남긴다() {
        Map<String, Object> r = inTx(() -> service.confirm(req(null), items("A")));

        assertEquals("NOT_CONFIRMER", r.get("outcome"));
        assertEquals("DRAFT", jdbc.queryForObject("SELECT STATUS FROM TB_MDM_CODE_VER WHERE MARU_CODE_ID = ?", String.class, PHYS));
    }

    @Test
    @SuppressWarnings("unchecked")
    void search_는_ID_꼬리로도_비슷한_코드를_찾는다() {
        inTx(() -> service.reg(req(null), items("A")));
        CodeRegPopSearchRequest q = new CodeRegPopSearchRequest();
        q.setMaruCodeId("PLATE_DFCT_GRD");
        List<Map<String, Object>> rows = (List<Map<String, Object>>) service.search(q).get("similar");
        Map<String, Object> hit = rows.stream().filter(m -> PHYS.equals(m.get("maruCodeId"))).findFirst().orElseThrow();
        assertEquals(Boolean.TRUE, hit.get("pending"));
        assertEquals(List.of("A"), hit.get("sampleCodes"));
    }

    @Test
    void 확정_대기_코드를_가리키는_컬럼은_내보내지_않고_마지막_DRAFT_도_지울_수_없다() {
        Map<String, Object> r = inTx(() -> service.reg(req(null), items("A", "B")));
        jdbc.update("INSERT INTO TB_MDM_COLUMN (COLUMN_NAME, PHYS_NAME, DATA_TYPE, LENGTH, REF_KIND, REF_TARGET) "
                + "VALUES (?, ?, 'STRING', 1, 'CODE', ?)", "표면 결함 등급", PHYS, PHYS);

        assertEquals(List.of(PHYS), pendingColumns.find(List.of(PHYS.toLowerCase())).stream().map(c -> c.getPhysName()).toList());
        assertTrue(feed.columns(List.of(PHYS)).found().isEmpty(), "메타 피드에서 빠진다");

        CodeDraftRequest del = new CodeDraftRequest();
        del.setMaruCodeId(PHYS);
        del.setVer("1.000");
        del.setRowVersion(((Number) code(r).get("rowVersion")).longValue());
        currentUser.set("adm1", Set.of("MDM_STEWARD"));
        BusinessException e = assertThrows(BusinessException.class, () -> inTx(() -> codeEdit.delete(del)));
        assertTrue(e.getMessage().contains("확정 대기") || String.valueOf(e.getErrors()).contains("확정 대기"), e::getMessage);

        jdbc.update("UPDATE TB_MDM_CODE_VER SET STATUS = 'RELEASED', APPLY_FROM = SYSTIMESTAMP - 1, "
                + "APPLY_TO = TIMESTAMP '9999-12-31 00:00:00' WHERE MARU_CODE_ID = ?", PHYS);
        assertTrue(pendingColumns.find(List.of(PHYS)).isEmpty(), "확정되면 저절로 풀린다");
        assertFalse(feed.columns(List.of(PHYS)).found().isEmpty());
    }

    @Test
    @SuppressWarnings("unchecked")
    void 컬럼_화면_찾기는_확정_대기_코드를_찾고_BASE_카테고리만_준다() {
        inTx(() -> service.reg(req(null), items("A", "B")));
        ColumnMngSearchRequest q = new ColumnMngSearchRequest();
        q.setTarget("CODE");
        q.setKeyword("surf_dfct");
        List<Map<String, Object>> rows = (List<Map<String, Object>>) columnMng.search(q).get("rows");
        assertEquals(List.of(PHYS), rows.stream().map(m -> m.get("maruCodeId")).toList());
        assertEquals(Boolean.TRUE, rows.get(0).get("pending"));

        ColumnMngSearchRequest c = new ColumnMngSearchRequest();
        c.setTarget("CODE_CATE");
        c.setMaruCodeId(PHYS);
        List<Map<String, Object>> cates = (List<Map<String, Object>>) columnMng.search(c).get("rows");
        assertEquals(List.of("BASE"), cates.stream().map(m -> m.get("cateId")).toList());

        // [찾기] 를 빈 칸으로 열면 키워드 없이 앞 몇 건을 받는다
        ColumnMngSearchRequest blank = new ColumnMngSearchRequest();
        blank.setTarget("CODE");
        blank.setKeyword("");
        List<Map<String, Object>> all = (List<Map<String, Object>>) columnMng.search(blank).get("rows");
        assertTrue(all.stream().anyMatch(m -> PHYS.equals(m.get("maruCodeId"))), all::toString);

        ColumnMngSearchRequest bad = new ColumnMngSearchRequest();
        bad.setTarget("NOPE");
        assertThrows(BusinessException.class, () -> columnMng.search(bad));
    }
}
