package com.dongkuk.dmes.mdm.common.mastercode;

import com.dongkuk.dmes.mdm.entity.MdmCode;
import com.dongkuk.dmes.mdm.repository.MdmCodeRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeRows;
import org.springframework.stereotype.Component;

/**
 * 마루 코드 참조(D-162) 판정 — 컬럼({@code REF_KIND='CODE'}, 컬럼 관리)과 룰 변수({@code REF_CODE_ID}, 룰 열 설정)의 저장 검사가 같이 쓴다.
 * 마루 코드가 있고 RELEASED 버전이 하나라도 있어야 하며, 카테고리는 RELEASED 버전 V(CANCELLED·DRAFT 제외) 중 하나라도
 * {@code from_ver <= V < to_ver} 인 카테고리 행이 있으면 유효하다. {@code BASE}(또는 빈 카테고리)는 RELEASED 버전이 있으면 유효하다.
 *
 * <p>컬럼만 「확정 대기」(D-168)를 더 받는다 — {@link #checkForColumn}. RELEASED 버전이 아직 없고 DRAFT 가 있는 코드(컬럼 화면 팝업으로
 * 막 만든 코드)는 카테고리가 비었거나 {@code BASE} 이면 {@link Verdict#PENDING} 이다. 룰 변수는 지금처럼 RELEASED 를 요구한다({@link #check}).
 *
 * <p>원장은 검사 안에서 만든 원장 조회({@link MdmCodeLookup})로 늘 직접 읽는다 — {@code CodeLookup} 빈 유무와 상관없이 판정한다(D-162 인계
 * §4 항 2, 빈은 등록하지 않는다 D7·D-077).
 */
@Component
public class MasterCodeRefCheck {

    /** 컬럼 {@code REF_KIND} 의 마루 코드 참조. */
    public static final String KIND = "CODE";
    private static final String RELEASED = "RELEASED";
    private static final String DRAFT = "DRAFT";
    private static final String BASE = "BASE";

    /** {@code PENDING} = 확정 대기(RELEASED 없음 + DRAFT 있음) — {@link #checkForColumn} 만 돌려준다(D-168). */
    public enum Verdict { VALID, PENDING, INVALID_CODE, INVALID_CATEGORY }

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

    /**
     * 컬럼 저장 검사(D-168) — {@link #check} 와 같되, RELEASED 버전이 없고 DRAFT 가 있으면 카테고리가 비었거나 {@code BASE} 일 때
     * {@link Verdict#PENDING} 이다(그 밖의 카테고리는 {@link Verdict#INVALID_CATEGORY}). DRAFT 도 없으면 {@link Verdict#INVALID_CODE}.
     */
    public Verdict checkForColumn(String maruCodeId, String cateId) {
        return judgeForColumn(new MdmCodeLookup(ledger), maruCodeId, cateId);
    }

    static Verdict judgeForColumn(CodeLookup lookup, String maruCodeId, String cateId) {
        Verdict strict = judge(lookup, maruCodeId, cateId);
        if (strict != Verdict.INVALID_CODE) {
            return strict;
        }
        Optional<CodeRows> rows = lookup.code(maruCodeId);
        if (rows.isEmpty() || rows.get().versions().stream().noneMatch(v -> DRAFT.equals(v.status()))) {
            return Verdict.INVALID_CODE;
        }
        return cateId == null || cateId.isBlank() || BASE.equals(cateId) ? Verdict.PENDING : Verdict.INVALID_CATEGORY;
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

    /**
     * 확정 대기 코드(D-168) — 주어진 ID 중 버전 행이 있고 그중 RELEASED 가 하나도 없는 코드(원장에 없는 ID 는 빠진다). 메타 피드·레이아웃·ERD 확정이 이 코드를 가리키는
     * 컬럼을 내보내지 않는 데 쓴다. 값을 저장하지 않고 읽을 때 판정하므로 코드가 확정되면 저절로 풀린다. 한 문장으로 읽는다.
     */
    public java.util.Set<String> pendingCodes(java.util.Collection<String> maruCodeIds) {
        List<String> ids = maruCodeIds == null ? List.of()
                : maruCodeIds.stream().filter(id -> id != null && !id.isBlank()).map(String::trim).distinct().toList();
        java.util.Set<String> out = new java.util.TreeSet<>();
        if (ids.isEmpty()) {
            return out;
        }
        ledger.versions(ids).forEach((id, vers) -> {
            if (!vers.isEmpty() && vers.stream().noneMatch(v -> RELEASED.equals(v.status()))) {
                out.add(id);
            }
        });
        return out;
    }

    /** 코드 컬럼의 물리 길이 = {@code TB_MDM_CODE.CODE_LEN}. 없으면 비어 있다(호출자가 요청 길이를 쓴다). */
    public Optional<Integer> codeLen(String maruCodeId) {
        if (maruCodeId == null) {
            return Optional.empty();
        }
        return codeRepository.findById(maruCodeId).map(MdmCode::getCodeLen);
    }
}
