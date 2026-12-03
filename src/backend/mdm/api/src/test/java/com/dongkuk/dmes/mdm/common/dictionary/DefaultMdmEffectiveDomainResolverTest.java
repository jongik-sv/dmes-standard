package com.dongkuk.dmes.mdm.common.dictionary;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import com.dongkuk.dmes.mdm.contract.dictionary.MdmDomainDraft;
import com.dongkuk.dmes.mdm.contract.dictionary.MdmDomainKind;
import com.dongkuk.dmes.mdm.contract.dictionary.MdmEffectiveDomain;
import com.dongkuk.dmes.mdm.contract.dictionary.MdmEffectiveDomainResolver;
import com.dongkuk.dmes.mdm.dma.domainMng.dto.DomainMngSearchRequest;
import com.dongkuk.dmes.mdm.dma.domainMng.service.DomainMngService;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

/** design.md §4.2 — 계약 구현 resolve = 목록 조립값(세 자리가 같은 답, 불변 I3), resolveDraft 는 저장 없이 초안을 얹는다. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK)
@ActiveProfiles("local")
class DefaultMdmEffectiveDomainResolverTest extends AbstractMdmSharedDbTest {

    @Autowired
    MdmEffectiveDomainResolver resolver;
    @Autowired
    DomainMngService service;
    @Autowired
    JdbcTemplate jdbc;

    private void tree() {
        if (jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_DOMAIN", Integer.class) > 0) {
            return;
        }
        String ins = "INSERT INTO TB_MDM_DOMAIN (DOMAIN_ID, DOMAIN_NAME, STD_NAME, PARENT_DOMAIN_ID, DOMAIN_KIND, DATA_TYPE, "
                + "STD_RULE, STD_AST, BIZ_RULE, BIZ_AST, CHG_SEQ, VER) VALUES (?,?,?,?,?,?,?,?,?,?,0,0)";
        jdbc.update(ins, 1, "두께", "THK", null, "TEXT", "STRING", "STR_LENGTH(value) > 0",
                "{\"type\":\"INFIX_OPERATOR\",\"value\":\">\",\"params\":[{\"type\":\"FUNCTION\",\"value\":\"STR_LENGTH\",\"params\":[{\"type\":\"VARIABLE_OR_CONSTANT\",\"value\":\"value\"}]},{\"type\":\"NUMBER_LITERAL\",\"value\":\"0\"}]}",
                null, null);
        jdbc.update(ins, 2, "코일 두께", "COIL_THK", 1, "TEXT", "STRING", null, null,
                "value != REF_COL", "{\"type\":\"INFIX_OPERATOR\",\"value\":\"!=\",\"params\":[{\"type\":\"VARIABLE_OR_CONSTANT\",\"value\":\"value\"},{\"type\":\"VARIABLE_OR_CONSTANT\",\"value\":\"REF_COL\"}]}");
    }

    @Test
    @SuppressWarnings("unchecked")
    void resolve_는_목록의_유효값과_같다() {
        tree();
        List<Map<String, Object>> rows = (List<Map<String, Object>>) service.search(new DomainMngSearchRequest()).get("domains");
        assertEquals(2, rows.size());
        for (Map<String, Object> row : rows) {
            MdmEffectiveDomain r = resolver.resolve(((Number) row.get("DOMAIN_ID")).longValue());
            assertEquals(row.get("EFF_STD_EXPR"), r.effectiveStdExpr(), row.toString());
            assertEquals(row.get("EFF_STD_AST"), r.effectiveStdAstJson(), row.toString());
            assertEquals(row.get("EFF_BIZ_EXPR"), r.effectiveBizExpr(), row.toString());
            assertEquals(row.get("BIZ_REQUIRED_VARS"), r.bizRequiredVars(), row.toString());
        }
        MdmEffectiveDomain coil = resolver.resolve(2L);
        assertEquals("STR_LENGTH(value) > 0", coil.effectiveStdExpr());
        assertEquals(List.of("REF_COL"), coil.bizRequiredVars());
    }

    @Test
    void resolveDraft_는_저장하지_않고_초안을_얹는다() {
        tree();
        MdmEffectiveDomain draft = resolver.resolveDraft(
                new MdmDomainDraft(null, 1L, MdmDomainKind.TEXT, "STR_LENGTH(value) <= 8", null, null));
        assertEquals("(STR_LENGTH(value) > 0) && (STR_LENGTH(value) <= 8)", draft.effectiveStdExpr());
        assertNull(draft.effectiveBizExpr());
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_DOMAIN", Integer.class));
    }
}
