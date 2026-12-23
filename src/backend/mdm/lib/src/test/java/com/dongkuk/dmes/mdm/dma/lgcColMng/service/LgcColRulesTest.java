package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

/** 기존 컬럼 관리 순수 규칙 — 원천 시스템·테이블 묶음·제외 후보·타입 읽기·상태 순서(설계 §5.1·§6). */
class LgcColRulesTest {

    @Test
    void OWNER_로_원천_시스템을_정한다() {
        assertEquals("MES", LgcColRules.srcSysOf("MESAPUSER"));
        assertEquals("APS", LgcColRules.srcSysOf("apsuser"));
        assertEquals("ETC", LgcColRules.srcSysOf("SCOTT"));
        assertEquals("DMES", LgcColRules.srcSysOf("MCMAPUSER"));
        assertEquals("DMES", LgcColRules.srcSysOf(" mdmapuser "));
        assertEquals("APS", LgcColRules.srcSysOf("APSAPUSER"));
        assertEquals("ETC", LgcColRules.srcSysOf(null));
    }

    @Test
    void 테이블_묶음은_TB_뒤_첫_조각이다() {
        assertEquals("M47", LgcColRules.tblGrpOf("TB_M47_WK_ACT_ECL"));
        assertEquals("APS", LgcColRules.tblGrpOf("tb_aps_adm_user"));
        assertEquals("LOG", LgcColRules.tblGrpOf("TB_LOG_X"));
        assertEquals("ABC", LgcColRules.tblGrpOf("ABC_DEF"));
        assertNull(LgcColRules.tblGrpOf(" "));
    }

    @Test
    void 제외_후보는_LOG_TMP_BAK_TEST_테이블이다() {
        assertTrue(LgcColRules.exclCand("TB_LOG_RUN"));
        assertTrue(LgcColRules.exclCand("TB_TMP_X"));
        assertTrue(LgcColRules.exclCand("TB_APS_CCL_PROC_TPH2_0829_BAK"));
        assertTrue(LgcColRules.exclCand("TB_M47_TEST_A"));
        assertFalse(LgcColRules.exclCand("TB_M47_WK_ACT"));
    }

    @Test
    void 타입_글자를_괄호에서_읽거나_따로_온_칸에서_읽는다() {
        assertEquals(new LgcColRules.ParsedType("VARCHAR2", 20, null), LgcColRules.parseType("varchar2(20 byte)", null, null, null));
        assertEquals(new LgcColRules.ParsedType("NUMBER", 10, 2), LgcColRules.parseType("NUMBER(10,2)", null, null, null));
        assertEquals(new LgcColRules.ParsedType("NUMBER", 12, 3), LgcColRules.parseType("NUMBER", "22", "12", "3"));
        assertEquals(new LgcColRules.ParsedType("VARCHAR2", 30, null), LgcColRules.parseType("VARCHAR2", "30", null, "0"));
        assertEquals(new LgcColRules.ParsedType("DATE", null, null), LgcColRules.parseType("DATE", "7", null, null));
        assertEquals(new LgcColRules.ParsedType("NUMBER", null, null), LgcColRules.parseType("NUMBER", null, null, "0"));
        assertEquals(new LgcColRules.ParsedType(null, null, null), LgcColRules.parseType(" ", "3", null, null));
        assertEquals(new LgcColRules.ParsedType("VARCHAR2", 8, null), LgcColRules.parseType("VARCHAR2", 8.0, null, null));
    }

    @Test
    void 타입_표시_글자() {
        assertEquals("VARCHAR2(20)", LgcColRules.typeText("VARCHAR2", 20, null));
        assertEquals("NUMBER(10,2)", LgcColRules.typeText("NUMBER", 10, 2));
        assertEquals("DATE", LgcColRules.typeText("DATE", null, null));
        assertNull(LgcColRules.typeText(null, 3, null));
    }

    @Test
    void 보류가_가장_덜_된_상태이고_제외가_가장_뒤다() {
        assertTrue(LgcColRules.rank("HOLD") < LgcColRules.rank("NEW"));
        assertTrue(LgcColRules.rank("NEW") < LgcColRules.rank("TERM_WAIT"));
        assertTrue(LgcColRules.rank("TERM_WAIT") < LgcColRules.rank("SPLIT"));
        assertTrue(LgcColRules.rank("MIGRATED") < LgcColRules.rank("EXCLUDED"));
    }

    @Test
    void 되돌리기_상태는_분해_결과를_따른다() {
        assertEquals("TERM_WAIT", LgcColRules.releasedState(true, true, true));
        assertEquals("SPLIT", LgcColRules.releasedState(true, true, false));
        assertEquals("NEW", LgcColRules.releasedState(false, true, false));
        assertEquals("NEW", LgcColRules.releasedState(true, false, false));
    }

    @Test
    void NULLABLE_값을_YN_으로() {
        assertEquals("Y", LgcColRules.nullYn("Y"));
        assertEquals("N", LgcColRules.nullYn("not null"));
        assertNull(LgcColRules.nullYn("?"));
    }

    @Test
    void 바이트_상한으로_글자_중간에서_자르지_않는다() {
        assertEquals("가나", LgcColRules.cutBytes("가나다", 7));
        assertEquals("ab", LgcColRules.cutBytes("ab", 7));
    }

    @Test
    void LIKE_검색어는_특수_글자를_막는다() {
        assertEquals("%A\\_B\\%%", LgcColRules.likeUpper(" a_b% "));
    }
}
