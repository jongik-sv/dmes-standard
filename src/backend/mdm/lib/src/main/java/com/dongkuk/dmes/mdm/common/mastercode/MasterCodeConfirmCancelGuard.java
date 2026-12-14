package com.dongkuk.dmes.mdm.common.mastercode;

import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeLedgerQueries.Header;
import com.dongkuk.dmes.mdm.contract.version.VersionConfirmCancelCheckSpi;
import com.dongkuk.dmes.mdm.contract.version.VersionRef;
import com.dongkuk.dmes.mdm.contract.version.VersionStatus;
import com.dongkuk.dmes.mdm.contract.version.VersionTarget;
import org.springframework.stereotype.Component;

/**
 * MASTER_CODE 확정 취소 검사(V16, 2026-12-14 보호 코드) — 보호 코드에서 확정 취소 뒤 RELEASED 버전이 하나도 남지 않으면 거부한다.
 *
 * <p>공통 엔진({@code DefaultVersionStateService.cancelConfirm})이 상태를 DRAFT 로 되돌리고 직전 RELEASED 의 구간을 다시 연 직후, 같은
 * 트랜잭션에서 부른다. 그래서 원장({@link MasterCodeLedgerQueries}, 네이티브 조회 전 flush)이 곧 "취소 뒤 상태" 다. 던지면 취소 전체가
 * 되돌아간다. 확정 취소는 미래 적용 RELEASED 만 대상이라(D8-1), 다른 RELEASED 가 남아 있으면 그 버전의 구간이 다시 열려 업무 모듈이
 * 계속 코드를 받는다. 하나뿐인 확정 버전을 되돌리면 적용 시각이 와도 쓸 버전이 없어 {@code MdmMasterCodes.list} 가 빈 목록이 된다.
 *
 * <p>화면 판정({@code CodeEditFlags}·버전 행 {@code cancelConfirmable})도 같은 조건으로 버튼을 끄지만, 정본은 이 검사다.
 */
@Component
public class MasterCodeConfirmCancelGuard implements VersionConfirmCancelCheckSpi {

    private final MasterCodeLedgerQueries ledger;

    public MasterCodeConfirmCancelGuard(MasterCodeLedgerQueries ledger) {
        this.ledger = ledger;
    }

    @Override
    public VersionTarget target() {
        return VersionTarget.MASTER_CODE;
    }

    @Override
    public void afterConfirmCancel(VersionRef cancelled) {
        boolean protectedCode = ledger.header(cancelled.objectId()).map(Header::protectedCode).orElse(false);
        if (!protectedCode) {
            return;
        }
        boolean releasedLeft = ledger.versions(cancelled.objectId()).stream()
                .anyMatch(v -> VersionStatus.RELEASED.name().equals(v.status()));
        if (!releasedLeft) {
            throw MasterCodeProtection.rejected(MasterCodeProtection.CANCEL_REJECTED);
        }
    }
}
