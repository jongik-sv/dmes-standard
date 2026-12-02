package com.dongkuk.dmes.mdm.dma.columnMng.service;

import com.dongkuk.dmes.mdm.common.engine.MdmCodeLookupAvailability;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import kr.dongkuk.maru.mdm.engine.spi.CodeLookup;
import kr.dongkuk.maru.mdm.engine.spi.CodeLookup.CodeRows;
import org.springframework.stereotype.Component;

/**
 * 컬럼의 마루 코드 참조(D-162, {@code REF_KIND='CODE'}) 검사. 마루 코드가 있고, 카테고리가 RELEASED 버전에서 유효한지 본다.
 * RELEASED 버전 V(CANCELLED·DRAFT 제외) 중 하나라도 {@code from_ver <= V < to_ver} 인 카테고리 행이 있으면 유효. {@code BASE}(또는
 * 빈 카테고리)는 RELEASED 버전이 하나라도 있으면 유효. 서버 {@link CodeLookup} 이 없으면 판정 불가라 저장을 막지 않는다.
 */
@Component
public class ColumnCodeRef {

    public static final String KIND = "CODE";
    private static final String RELEASED = "RELEASED";
    private static final String BASE = "BASE";

    public enum Verdict { VALID, INVALID_CODE, INVALID_CATEGORY, UNAVAILABLE }

    private final MdmCodeLookupAvailability availability;

    public ColumnCodeRef(MdmCodeLookupAvailability availability) {
        this.availability = availability;
    }

    public Verdict check(String maruCodeId, String cateId) {
        Optional<CodeLookup> lookup = availability.lookup();
        if (lookup.isEmpty()) {
            return Verdict.UNAVAILABLE;
        }
        Optional<CodeRows> rows = lookup.get().code(maruCodeId);
        if (rows.isEmpty()) {
            return Verdict.INVALID_CODE;
        }
        List<BigDecimal> released = rows.get().versions().stream()
                .filter(v -> RELEASED.equals(v.status())).map(CodeLookup.CodeVersionRow::ver).toList();
        if (released.isEmpty()) {
            return Verdict.INVALID_CODE;
        }
        if (cateId == null || cateId.isBlank() || BASE.equals(cateId)) {
            return Verdict.VALID;
        }
        boolean valid = rows.get().categories().stream()
                .filter(c -> cateId.equals(c.cateId()))
                .anyMatch(c -> released.stream().anyMatch(v -> c.fromVer().compareTo(v) <= 0 && v.compareTo(c.toVer()) < 0));
        return valid ? Verdict.VALID : Verdict.INVALID_CATEGORY;
    }

    /**
     * 코드 컬럼의 물리 길이 = {@code TB_MDM_CODE.CODE_LEN}. 없으면 비어 있다(호출자가 요청 길이를 쓴다).
     * TODO(D-162 CODE_LEN) — win144 엔티티·마이그레이션 커밋이 오면 여기서 마루 코드의 CODE_LEN 을 읽는다.
     */
    public Optional<Integer> codeLen(String maruCodeId) {
        return Optional.empty();
    }
}
