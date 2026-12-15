package com.dongkuk.dmes.mdm.common.mastercode;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeRefCheck.Verdict;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeCateRow;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeHeader;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeRows;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeVersionRow;
import org.junit.jupiter.api.Test;

/** D-162 컬럼의 마루 코드 참조 — 카테고리 유효성(RELEASED 버전 V 에서 from_ver <= V < to_ver). */
class MasterCodeRefCheckTest {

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


    @Test
    void RELEASED_버전에서_유효한_카테고리만_통과한다() {
        assertEquals(Verdict.VALID, MasterCodeRefCheck.judge(LOOKUP, "PROC_CD", "ACTIVE"));
        assertEquals(Verdict.VALID, MasterCodeRefCheck.judge(LOOKUP, "PROC_CD", "FUTURE"), "적용 전 RELEASED 도 포함");
        assertEquals(Verdict.INVALID_CATEGORY, MasterCodeRefCheck.judge(LOOKUP, "PROC_CD", "CANCELLED_ONLY"));
        assertEquals(Verdict.INVALID_CATEGORY, MasterCodeRefCheck.judge(LOOKUP, "PROC_CD", "DRAFT_ONLY"));
        assertEquals(Verdict.INVALID_CATEGORY, MasterCodeRefCheck.judge(LOOKUP, "PROC_CD", "CLOSED"), "to_ver 는 배타");
        assertEquals(Verdict.INVALID_CATEGORY, MasterCodeRefCheck.judge(LOOKUP, "PROC_CD", "NONE"));
    }

    @Test
    void BASE_는_RELEASED_버전이_있으면_유효하고_없는_코드는_무효() {
        assertEquals(Verdict.VALID, MasterCodeRefCheck.judge(LOOKUP, "PROC_CD", "BASE"));
        assertEquals(Verdict.VALID, MasterCodeRefCheck.judge(LOOKUP, "PROC_CD", null));
        assertEquals(Verdict.INVALID_CODE, MasterCodeRefCheck.judge(LOOKUP, "NO_CODE", "BASE"));
    }

    /** 팝업으로 막 만든 코드 — v1.000 DRAFT + BASE 만 있다(D-168). */
    static final CodeLookup DRAFT_ONLY = id -> switch (id) {
        case "NEW_CD" -> Optional.of(new CodeRows(new CodeHeader("NEW_CD", "CREATED"),
                List.of(new CodeVersionRow(v("1"), "DRAFT", null, null)), List.of(),
                List.of(new CodeCateRow("BASE", v("1"), v("9999"), "ALL", null, "CODE")), List.of()));
        case "EMPTY_CD" -> Optional.of(new CodeRows(new CodeHeader("EMPTY_CD", "CREATED"),
                List.of(new CodeVersionRow(v("1"), "CANCELLED", null, null)), List.of(), List.of(), List.of()));
        default -> LOOKUP.code(id);
    };

    @Test
    void 컬럼은_DRAFT_만_있는_코드를_BASE_로_확정_대기_연결한다() {
        assertEquals(Verdict.PENDING, MasterCodeRefCheck.judgeForColumn(DRAFT_ONLY, "NEW_CD", null));
        assertEquals(Verdict.PENDING, MasterCodeRefCheck.judgeForColumn(DRAFT_ONLY, "NEW_CD", "BASE"));
        assertEquals(Verdict.INVALID_CATEGORY, MasterCodeRefCheck.judgeForColumn(DRAFT_ONLY, "NEW_CD", "OTHER"));
        assertEquals(Verdict.INVALID_CODE, MasterCodeRefCheck.judgeForColumn(DRAFT_ONLY, "EMPTY_CD", null), "DRAFT 도 없으면 무효");
        assertEquals(Verdict.INVALID_CODE, MasterCodeRefCheck.judgeForColumn(DRAFT_ONLY, "NO_CODE", null));
        assertEquals(Verdict.INVALID_CODE, MasterCodeRefCheck.judge(DRAFT_ONLY, "NEW_CD", null), "룰 쪽 판정은 그대로 RELEASED 요구");
    }

    @Test
    void 확정된_코드는_컬럼_판정도_기존과_같다() {
        assertEquals(Verdict.VALID, MasterCodeRefCheck.judgeForColumn(DRAFT_ONLY, "PROC_CD", "ACTIVE"));
        assertEquals(Verdict.INVALID_CATEGORY, MasterCodeRefCheck.judgeForColumn(DRAFT_ONLY, "PROC_CD", "DRAFT_ONLY"));
    }

}
