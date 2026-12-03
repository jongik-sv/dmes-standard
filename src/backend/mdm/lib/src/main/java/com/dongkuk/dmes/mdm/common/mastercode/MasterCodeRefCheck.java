package com.dongkuk.dmes.mdm.common.mastercode;

import com.dongkuk.dmes.mdm.entity.MdmCode;
import com.dongkuk.dmes.mdm.repository.MdmCodeRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import kr.dongkuk.maru.mdm.engine.spi.CodeLookup;
import kr.dongkuk.maru.mdm.engine.spi.CodeLookup.CodeRows;
import org.springframework.stereotype.Component;

/**
 * 마루 코드 참조(D-162) 판정 — 컬럼({@code REF_KIND='CODE'}, 컬럼 관리)과 룰 변수({@code REF_CODE_ID}, 룰 열 설정)의 저장 검사가 같이 쓴다.
 * 마루 코드가 있고 RELEASED 버전이 하나라도 있어야 하며, 카테고리는 RELEASED 버전 V(CANCELLED·DRAFT 제외) 중 하나라도
 * {@code from_ver <= V < to_ver} 인 카테고리 행이 있으면 유효하다. {@code BASE}(또는 빈 카테고리)는 RELEASED 버전이 있으면 유효하다.
 *
 * <p>원장은 검사 안에서 만든 원장 조회({@link MdmCodeLookup})로 늘 직접 읽는다 — {@code CodeLookup} 빈 유무와 상관없이 판정한다(D-162 인계
 * §4 항 2, 빈은 등록하지 않는다 D7·D-077).
 */
@Component
public class MasterCodeRefCheck {

    /** 컬럼 {@code REF_KIND} 의 마루 코드 참조. */
    public static final String KIND = "CODE";
    private static final String RELEASED = "RELEASED";
    private static final String BASE = "BASE";

    public enum Verdict { VALID, INVALID_CODE, INVALID_CATEGORY }

    private final MasterCodeLedgerQueries ledger;
    private final MdmCodeRepository codeRepository;

    public MasterCodeRefCheck(MasterCodeLedgerQueries ledger, MdmCodeRepository codeRepository) {
        this.ledger = ledger;
        this.codeRepository = codeRepository;
    }

    /** 원장을 직접 읽어 판정한다. */
    public Verdict check(String maruCodeId, String cateId) {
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
        if (maruCodeId == null) {
            return Optional.empty();
        }
        return codeRepository.findById(maruCodeId).map(MdmCode::getCodeLen);
    }
}
