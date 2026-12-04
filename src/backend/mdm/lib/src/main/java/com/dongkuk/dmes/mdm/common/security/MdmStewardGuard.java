package com.dongkuk.dmes.mdm.common.security;

import com.dongkuk.dmes.mdm.common.support.MdmErrors;
import com.dongkuk.dmes.mdm.contract.common.MdmErrorCode;
import com.dongkuk.dmes.mdm.contract.security.MdmRoles;
import org.springframework.stereotype.Component;

/**
 * 담당자 쓰기 가드(TSK-06-02, 공용 부품 D-076). BFF 액션 권한(1차)과 별도로 서비스가 요청 역할을 직접 본다.
 * SYSADMIN·MDM_STD_ADMIN 만으로는 거부한다 — {@link MdmStdAdminGuard} 와 같은 모양이다.
 */
@Component
public class MdmStewardGuard {

    private final MdmCurrentUser currentUser;

    public MdmStewardGuard(MdmCurrentUser currentUser) {
        this.currentUser = currentUser;
    }

    public void requireSteward() {
        if (!isSteward()) {
            throw MdmErrors.of(MdmErrorCode.STEWARD_ROLE_REQUIRED);
        }
    }

    /**
     * 요청 사용자가 담당자 역할인가 — 공통 확정({@code VersionStateService.confirm})의 역할 전제를 미리 보아, 확정하지 못할 때 앞서 쓴 등록을
     * 되돌리지 않고 DRAFT 로 남기는 데 쓴다(새 마루 코드 팝업, D-168).
     */
    public boolean isSteward() {
        return currentUser.roleIds().contains(MdmRoles.STEWARD);
    }
}
