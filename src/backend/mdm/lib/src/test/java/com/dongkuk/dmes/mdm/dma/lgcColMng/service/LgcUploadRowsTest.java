package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.cactus.common.BusinessException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** 올린 행 정리 — XV-001(머리 줄)·XV-002(빈 키 건너뜀)·XV-003(같은 키는 뒤 행). */
class LgcUploadRowsTest {

    private static Map<String, Object> row(String owner, String table, String column, String comments) {
        Map<String, Object> m = new HashMap<>();
        if (owner != null) {
            m.put("OWNER", owner);
        }
        if (table != null) {
            m.put("table_name", table);
        }
        if (column != null) {
            m.put(" COLUMN_NAME ", column);
        }
        if (comments != null) {
            m.put("COMMENTS", comments);
        }
        return m;
    }

    @Test
    void XV001_머리_줄에_키_칸이_없으면_막는다() {
        BusinessException e = assertThrows(BusinessException.class,
                () -> LgcUploadRows.columns(List.of("OWNER", "TABLE_NAME", "COMMENTS"), List.of(row("A", "T", "C", "x"))));
        assertTrue(e.getMessage().contains(LgcUploadRows.HEADER_MESSAGE), e.getMessage());
    }

    @Test
    void 머리_줄이_없으면_행_키로_판단한다() {
        assertThrows(BusinessException.class, () -> LgcUploadRows.columns(null, List.of(Map.of("OWNER", "A", "X", "1"))));
        LgcUploadRows.Batch b = LgcUploadRows.columns(null, List.of(row("A", "T", "C", null)));
        assertEquals(1, b.rows().size());
    }

    @Test
    void XV002_빈_키_행은_건너뛰고_XV003_같은_키는_뒤_행을_쓴다() {
        LgcUploadRows.Batch b = LgcUploadRows.columns(List.of("OWNER", "TABLE_NAME", "COLUMN_NAME", "COMMENTS"), List.of(
                row("mesapuser", "tb_a", "col1", "앞"),
                row("MESAPUSER", " ", "COL2", "빈 테이블"),
                row("MESAPUSER", "TB_A", "COL1", "뒤"),
                row("MESAPUSER", "TB_A", "COL3", null)));
        assertEquals(4, b.read());
        assertEquals(1, b.skipped());
        assertEquals(1, b.duplicated());
        assertEquals(2, b.rows().size());
        LgcUploadRows.Row col1 = b.rows().stream().filter(r -> r.key().columnName().equals("COL1")).findFirst().orElseThrow();
        assertEquals(new LgcUploadRows.Key("MESAPUSER", "TB_A", "COL1"), col1.key());
        assertEquals("뒤", col1.get("COMMENTS"));
    }

    @Test
    void 빈_묶음은_머리_줄_검사를_하지_않는다() {
        LgcUploadRows.Batch b = LgcUploadRows.columns(null, List.of());
        assertEquals(0, b.read());
    }

    @Test
    void 타입_파일은_DATA_TYPE_머리가_필요하다() {
        BusinessException e = assertThrows(BusinessException.class,
                () -> LgcUploadRows.types(List.of("OWNER", "TABLE_NAME", "COLUMN_NAME"), List.of(row("A", "T", "C", null))));
        assertTrue(e.getMessage().contains(LgcUploadRows.TYPE_HEADER_MESSAGE), e.getMessage());
    }
}
