package com.dongkuk.dmes.mdm.dma.columnMng.service;

import com.dongkuk.dmes.mdm.common.engine.MdmCodeLookupAvailability;
import com.dongkuk.dmes.mdm.entity.MdmCode;
import com.dongkuk.dmes.mdm.repository.MdmCodeRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import kr.dongkuk.maru.mdm.engine.spi.CodeLookup;
import kr.dongkuk.maru.mdm.engine.spi.CodeLookup.CodeRows;
import org.springframework.beans.factory.annotation.Autowired;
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

    private final MdmCodeRepository codeRepository;

    @Autowired
    public ColumnCodeRef(MdmCodeLookupAvailability availability, MdmCodeRepository codeRepository) {
        this.availability = availability;
        this.codeRepository = codeRepository;
    }

    /** 코드 저장소 없이 만든다(검사만 쓰는 단위 시험용). {@link #codeLen} 은 늘 비어 있다. */
    public ColumnCodeRef(MdmCodeLookupAvailability availability) {
        this(availability, null);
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
     */
    public Optional<Integer> codeLen(String maruCodeId) {
        if (codeRepository == null || maruCodeId == null) {
            return Optional.empty();
        }
        return codeRepository.findById(maruCodeId).map(MdmCode::getCodeLen);
    }
}
