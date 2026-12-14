package com.dongkuk.dmes.mdm.common.mastercode;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.mdm.common.support.MdmErrors;
import com.dongkuk.dmes.mdm.contract.common.MdmCheckIssue;
import com.dongkuk.dmes.mdm.contract.common.MdmErrorCode;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * 보호 코드·고정 값 규칙(V16, 2026-12-14 사용자 결정) — 순수 규칙(Spring·DB 없음). 사실(보호 여부·고정 값)은
 * {@link MasterCodeLedgerQueries} 가 읽고, 판정 문구는 여기 한 곳에 둔다.
 *
 * <ul>
 *   <li>보호 코드(TB_MDM_CODE.PROTECT_YN = 'Y'): 삭제·폐기·하나뿐인 확정 버전의 확정 취소를 거부한다. 업무 모듈의
 *       {@code MdmMasterCodes.list} 가 빈 목록을 돌려 콤보·저장 검사가 멈추지 않게 한다.</li>
 *   <li>고정 값(TB_MDM_CODE_FIXED): 새 버전에서 이름을 바꾸거나 다른 값을 더할 수는 있지만 빼지는 못한다. 코드 편집 저장·되돌리기에서
 *       거부하고({@link MasterCodeItemIssueCode#FIXED_CODE_REMOVED}), 확정 검사 9항에서 한 번 더 거부한다.</li>
 * </ul>
 *
 * <p>두 값 모두 Flyway 파일로만 바뀐다. 화면·서비스에는 바꾸는 곳이 없다.
 */
public final class MasterCodeProtection {

    public static final String DELETE_REJECTED = "보호 코드라 삭제할 수 없습니다";
    public static final String DEPRECATE_REJECTED = "보호 코드라 폐기할 수 없습니다";
    public static final String CANCEL_REJECTED =
            "보호 코드라 하나뿐인 확정 버전은 확정 취소할 수 없습니다. 새 버전을 만들어 고치세요";
    public static final String FIXED_REMOVED = "고정 값이라 뺄 수 없습니다(이름은 바꿀 수 있습니다)";

    private MasterCodeProtection() {
    }

    /** 보호 코드 거부(MDM009) — 문구는 위 상수 중 하나. */
    public static BusinessException rejected(String message) {
        return MdmErrors.of(MdmErrorCode.TRANSITION_NOT_ALLOWED, message, List.of());
    }

    /** {@code codesAfter} 에 없는 고정 값(입력 순서 유지). 고정 값이 없으면 빈 목록. */
    public static List<String> missingFixed(Collection<String> fixed, Collection<String> codesAfter) {
        if (fixed == null || fixed.isEmpty()) {
            return List.of();
        }
        Set<String> after = new HashSet<>(codesAfter);
        List<String> missing = new ArrayList<>();
        for (String code : fixed) {
            if (!after.contains(code)) {
                missing.add(code);
            }
        }
        return missing;
    }

    /** 빠진 고정 값마다 이슈 한 건(itemKey = 코드 값, field = code). */
    public static List<MdmCheckIssue> fixedIssues(Collection<String> fixed, Collection<String> codesAfter) {
        List<MdmCheckIssue> issues = new ArrayList<>();
        for (String code : missingFixed(fixed, codesAfter)) {
            issues.add(new MdmCheckIssue(MasterCodeItemIssueCode.FIXED_CODE_REMOVED.name(), FIXED_REMOVED, "code", code));
        }
        return issues;
    }
}
