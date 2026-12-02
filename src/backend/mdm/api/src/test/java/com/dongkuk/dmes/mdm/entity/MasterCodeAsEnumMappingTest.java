package com.dongkuk.dmes.mdm.entity;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import com.dongkuk.dmes.mdm.repository.MdmCodeRepository;
import com.dongkuk.dmes.mdm.repository.MdmColumnRepository;
import com.dongkuk.dmes.mdm.repository.MdmDomainRepository;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

/** D-162 V14 — CODE_LEN·REF_KIND='CODE'·룰 변수 REF_CODE_ID/REF_CATE_ID 엔티티 매핑과 도메인 CODE 열 제거를 Oracle 에서 확인한다. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK)
@ActiveProfiles("local")
class MasterCodeAsEnumMappingTest extends AbstractMdmSharedDbTest {

    @Autowired
    MdmCodeRepository codeRepository;
    @Autowired
    MdmColumnRepository columnRepository;
    @Autowired
    MdmDomainRepository domainRepository;
    @Autowired
    JdbcTemplate jdbc;

    @Test
    void 코드_길이와_코드_참조_칸이_저장되고_다시_읽힌다() {
        MdmCode code = new MdmCode("ENUM_CD", "열거 코드", "MDM");
        code.setCodeLen(6);
        codeRepository.saveAndFlush(code);
        assertEquals(6, codeRepository.findById("ENUM_CD").orElseThrow().getCodeLen());

        MdmColumn col = new MdmColumn("코드 컬럼", "ENUM_COL", null);
        col.setRefKind("CODE");
        col.setRefTarget("ENUM_CD");
        col.setRefCateId("BASE");
        columnRepository.saveAndFlush(col);
        MdmColumn read = columnRepository.findById(col.getColumnId()).orElseThrow();
        assertEquals("CODE", read.getRefKind());
        assertEquals("ENUM_CD", read.getRefTarget());

        jdbc.update("INSERT INTO TB_MDM_RULE (MARU_RULE_ID, MARU_RULE_NAME, RULE_KIND, SOURCE_KIND) VALUES ('ENUM_RULE', '룰', 'DECISION', 'MDM')");
        jdbc.update("INSERT INTO TB_MDM_RULE_VER (MARU_RULE_ID, VER, HIT_POLICY) VALUES ('ENUM_RULE', 1, 'FIRST')");
        MdmRuleVar v = new MdmRuleVar("ENUM_RULE", new BigDecimal("1"), 1, "COND", 1);
        v.setDispType("Equal");
        v.setRefCodeId("ENUM_CD");
        v.setRefCateId("BASE");
        jdbc.update("INSERT INTO TB_MDM_RULE_VAR (MARU_RULE_ID, VER, VAR_ID, VAR_KIND, DISP_TYPE, REF_CODE_ID, REF_CATE_ID, SEQ) "
                + "VALUES ('ENUM_RULE', 1, 1, 'COND', 'Equal', ?, ?, 1)", v.getRefCodeId(), v.getRefCateId());
        assertEquals("ENUM_CD", jdbc.queryForObject("SELECT REF_CODE_ID FROM TB_MDM_RULE_VAR WHERE MARU_RULE_ID='ENUM_RULE'", String.class));
    }

    @Test
    void 도메인은_코드_열_없이_저장된다() {
        MdmDomain d = domainRepository.saveAndFlush(new MdmDomain("수량", "수량", "QTY", "NUMBER"));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM USER_TAB_COLUMNS WHERE TABLE_NAME='TB_MDM_DOMAIN' AND COLUMN_NAME IN ('MARU_CODE_ID','CATE_ID')", Integer.class));
        assertEquals("QTY", domainRepository.findById(d.getDomainId()).orElseThrow().getDomainKind());
    }
}
