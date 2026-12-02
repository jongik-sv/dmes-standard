package com.dongkuk.dmes.mdm.dma.columnMng.service;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.dongkuk.dmes.mdm.common.engine.MdmCodeLookupAvailability;
import com.dongkuk.dmes.mdm.dma.columnMng.service.ColumnCodeRef.Verdict;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import kr.dongkuk.maru.mdm.engine.spi.CodeLookup;
import kr.dongkuk.maru.mdm.engine.spi.CodeLookup.CodeCateRow;
import kr.dongkuk.maru.mdm.engine.spi.CodeLookup.CodeHeader;
import kr.dongkuk.maru.mdm.engine.spi.CodeLookup.CodeRows;
import kr.dongkuk.maru.mdm.engine.spi.CodeLookup.CodeVersionRow;
import org.junit.jupiter.api.Test;

/** D-162 컬럼의 마루 코드 참조 — 카테고리 유효성(RELEASED 버전 V 에서 from_ver <= V < to_ver). */
class ColumnCodeRefTest {

    private static BigDecimal v(String s) {
        return new BigDecimal(s).setScale(3);
    }

    private static final LocalDateTime OPEN = LocalDateTime.of(9999, 12, 31, 0, 0);

    static final CodeLookup LOOKUP = id -> !"PROC_CD".equals(id) ? Optional.empty() : Optional.of(new CodeRows(
            new CodeHeader("PROC_CD", "INUSE"),
            List.of(new CodeVersionRow(v("1"), "RELEASED", LocalDateTime.of(2020, 1, 1, 0, 0), LocalDateTime.of(2099, 1, 1, 0, 0)),
                    new CodeVersionRow(v("2"), "RELEASED", LocalDateTime.of(2099, 1, 1, 0, 0), OPEN),
                    new CodeVersionRow(v("3"), "CANCELLED", null, null),
                    new CodeVersionRow(v("4"), "DRAFT", null, null)),
            List.of(),
            List.of(new CodeCateRow("ACTIVE", v("1"), v("2"), "REGEX", ".*", "CODE"),
                    new CodeCateRow("FUTURE", v("2"), v("9999"), "REGEX", ".*", "CODE"),
                    new CodeCateRow("CANCELLED_ONLY", v("3"), v("4"), "REGEX", ".*", "CODE"),
                    new CodeCateRow("DRAFT_ONLY", v("4"), v("9999"), "REGEX", ".*", "CODE"),
                    new CodeCateRow("CLOSED", v("0.5"), v("1"), "REGEX", ".*", "CODE")),
            List.of()));

    private final ColumnCodeRef validator = new ColumnCodeRef(MdmCodeLookupAvailability.of(LOOKUP));

    @Test
    void RELEASED_버전에서_유효한_카테고리만_통과한다() {
        assertEquals(Verdict.VALID, validator.check("PROC_CD", "ACTIVE"));
        assertEquals(Verdict.VALID, validator.check("PROC_CD", "FUTURE"), "적용 전 RELEASED 도 포함");
        assertEquals(Verdict.INVALID_CATEGORY, validator.check("PROC_CD", "CANCELLED_ONLY"));
        assertEquals(Verdict.INVALID_CATEGORY, validator.check("PROC_CD", "DRAFT_ONLY"));
        assertEquals(Verdict.INVALID_CATEGORY, validator.check("PROC_CD", "CLOSED"), "to_ver 는 배타");
        assertEquals(Verdict.INVALID_CATEGORY, validator.check("PROC_CD", "NONE"));
    }

    @Test
    void BASE_는_RELEASED_버전이_있으면_유효하고_없는_코드는_무효() {
        assertEquals(Verdict.VALID, validator.check("PROC_CD", "BASE"));
        assertEquals(Verdict.VALID, validator.check("PROC_CD", null));
        assertEquals(Verdict.INVALID_CODE, validator.check("NO_CODE", "BASE"));
    }

    @Test
    void 코드_원장이_없으면_판정_불가다() {
        assertEquals(Verdict.UNAVAILABLE,
                new ColumnCodeRef(MdmCodeLookupAvailability.of(null)).check("PROC_CD", "ACTIVE"));
    }

    @Test
    void CODE_LEN_은_엔티티가_오기_전까지_비어_있다() {
        assertEquals(Optional.empty(), validator.codeLen("PROC_CD")); // TODO(D-162 CODE_LEN)
    }
}
