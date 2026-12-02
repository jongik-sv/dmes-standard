package com.dongkuk.dmes.mdm.common.mastercode;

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
 * 마루 코드 참조(D-162) 판정 — 컬럼({@code REF_KIND='CODE'}, 컬럼 관리)과 룰 변수({@code REF_CODE_ID}, 룰 열 설정)가 같이 쓴다.
 * 마루 코드가 있고 RELEASED 버전이 하나라도 있어야 하며, 카테고리는 RELEASED 버전 V(CANCELLED·DRAFT 제외) 중 하나라도
 * {@code from_ver <= V < to_ver} 인 카테고리 행이 있으면 유효하다. {@code BASE}(또는 빈 카테고리)는 RELEASED 버전이 있으면 유효하다.
 *
 * <p>원장을 읽는 길은 둘이다. {@link #check} 는 서버 {@link CodeLookup} 빈({@link MdmCodeLookupAvailability})이 있을 때만 판정하고 없으면
 * {@link Verdict#UNAVAILABLE}(컬럼 관리는 막지 않는다 — 원래 동작). {@link #checkLedger} 는 원장 조회({@link MdmCodeLookup})를 검사 안에서
 * 만들어 늘 판정한다(빈으로 등록하지 않는다, D7·D-077) — 룰 열 설정 저장이 쓴다.
 */
@Component
public class MasterCodeRefCheck {

    /** 컬럼 {@code REF_KIND} 의 마루 코드 참조. */
    public static final String KIND = "CODE";
    private static final String RELEASED = "RELEASED";
    private static final String BASE = "BASE";

    public enum Verdict { VALID, INVALID_CODE, INVALID_CATEGORY, UNAVAILABLE }

    private final MdmCodeLookupAvailability availability;
    private final MasterCodeLedgerQueries ledger;
    private final MdmCodeRepository codeRepository;

    @Autowired
    public MasterCodeRefCheck(MdmCodeLookupAvailability availability, MasterCodeLedgerQueries ledger, MdmCodeRepository codeRepository) {
        this.availability = availability;
        this.ledger = ledger;
        this.codeRepository = codeRepository;
    }

    /** 원장·코드 저장소 없이 만든다(검사만 쓰는 단위 시험용). {@link #checkLedger} 는 쓸 수 없고 {@link #codeLen} 은 늘 비어 있다. */
    public MasterCodeRefCheck(MdmCodeLookupAvailability availability) {
        this(availability, null, null);
    }

    /** 서버 {@link CodeLookup} 빈으로 판정한다. 빈이 없으면 {@link Verdict#UNAVAILABLE}. */
    public Verdict check(String maruCodeId, String cateId) {
        Optional<CodeLookup> lookup = availability.lookup();
        return lookup.isEmpty() ? Verdict.UNAVAILABLE : judge(lookup.get(), maruCodeId, cateId);
    }

    /** 원장을 직접 읽어 판정한다(UNAVAILABLE 이 없다). */
    public Verdict checkLedger(String maruCodeId, String cateId) {
        if (ledger == null) {
            throw new IllegalStateException("원장 조회 없이 만든 판정기");
        }
        return judge(new MdmCodeLookup(ledger), maruCodeId, cateId);
    }

    static Verdict judge(CodeLookup lookup, String maruCodeId, String cateId) {
        Optional<CodeRows> rows = lookup.code(maruCodeId);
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

    /** 코드 컬럼의 물리 길이 = {@code TB_MDM_CODE.CODE_LEN}. 없으면 비어 있다(호출자가 요청 길이를 쓴다). */
    public Optional<Integer> codeLen(String maruCodeId) {
        if (codeRepository == null || maruCodeId == null) {
            return Optional.empty();
        }
        return codeRepository.findById(maruCodeId).map(MdmCode::getCodeLen);
    }
}
