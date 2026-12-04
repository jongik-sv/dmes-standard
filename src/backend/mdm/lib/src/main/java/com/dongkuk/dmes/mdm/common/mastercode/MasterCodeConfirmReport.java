package com.dongkuk.dmes.mdm.common.mastercode;

import com.dongkuk.dmes.mdm.common.support.MdmCheckIssueMaps;
import com.dongkuk.dmes.mdm.common.version.VersionSpiRegistry;
import com.dongkuk.dmes.mdm.contract.common.MdmCheckIssue;
import com.dongkuk.dmes.mdm.contract.mastercode.MasterCodeCheckItemResult;
import com.dongkuk.dmes.mdm.contract.mastercode.MasterCodeCheckStatus;
import com.dongkuk.dmes.mdm.contract.mastercode.MasterCodeConfirmCheckItem;
import com.dongkuk.dmes.mdm.contract.mastercode.MasterCodeConfirmCheckSpi;
import com.dongkuk.dmes.mdm.contract.version.ApplyFromOrderCheck;
import com.dongkuk.dmes.mdm.contract.version.ConfirmCheckRequest;
import com.dongkuk.dmes.mdm.contract.version.VersionConfirmCheckSpi;
import com.dongkuk.dmes.mdm.contract.version.VersionRef;
import com.dongkuk.dmes.mdm.contract.version.VersionTarget;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Component;

/**
 * 마루 코드 확정 검사 보고(검사 10행) — 쓰지 않는다. 코드 확정 화면({@code codeConfirm} validate)과 새 마루 코드 팝업
 * ({@code codeRegPop} confirm, D-168)이 같이 쓴다. 3항(APPLY_FROM_ORDER)은 SPI 가 위임(DELEGATED)하면 {@link ApplyFromOrderCheck} 로
 * 덮는다(D3, I21). SPI 는 호출 시점에 레지스트리에서 꺼낸다 — 생성자로 받으면 SPI 를 가짜로 바꾸는 시나리오 시험 컨텍스트가 기동하지 못한다.
 */
@Component
public class MasterCodeConfirmReport {

    /** 행마다 no·item·severity·status·issues. */
    public record Report(List<Map<String, Object>> rows, int rejectedCount, int warnedCount) {
    }

    private final VersionSpiRegistry spis;
    private final ApplyFromOrderCheck applyFromOrderCheck;

    public MasterCodeConfirmReport(VersionSpiRegistry spis, ApplyFromOrderCheck applyFromOrderCheck) {
        this.spis = spis;
        this.applyFromOrderCheck = applyFromOrderCheck;
    }

    public Report report(VersionRef ref, LocalDateTime applyFrom, LocalDateTime previousApplyFrom, String userId,
                         LocalDateTime now) {
        List<MasterCodeCheckItemResult> results = spi().report(new ConfirmCheckRequest(ref, applyFrom, previousApplyFrom,
                userId, now)).results();
        List<Map<String, Object>> rows = new ArrayList<>(results.size());
        int rejected = 0;
        int warned = 0;
        for (MasterCodeCheckItemResult r : results) {
            MasterCodeCheckStatus status = r.status();
            List<MdmCheckIssue> issues = r.issues();
            if (r.item() == MasterCodeConfirmCheckItem.APPLY_FROM_ORDER && status == MasterCodeCheckStatus.DELEGATED) {
                Optional<MdmCheckIssue> issue = applyFromOrderCheck.check(previousApplyFrom, applyFrom);
                status = issue.isPresent() ? MasterCodeCheckStatus.REJECTED : MasterCodeCheckStatus.PASSED;
                issues = issue.map(List::of).orElse(List.of());
            }
            rejected += status == MasterCodeCheckStatus.REJECTED ? 1 : 0;
            warned += status == MasterCodeCheckStatus.WARNED ? 1 : 0;
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("no", r.item().no());
            row.put("item", r.item().name());
            row.put("severity", r.item().severity().name());
            row.put("status", status.name());
            row.put("issues", issues.stream().map(MdmCheckIssueMaps::of).toList());
            rows.add(row);
        }
        return new Report(rows, rejected, warned);
    }

    /** 레지스트리의 MASTER_CODE 확정 검사 SPI(운영 {@code MasterCodeConfirmCheck}). 보고서·diff 가 없는 구현이면 설정 오류다. */
    public MasterCodeConfirmCheckSpi spi() {
        VersionConfirmCheckSpi spi = spis.confirmCheck(VersionTarget.MASTER_CODE);
        if (spi instanceof MasterCodeConfirmCheckSpi masterCode) {
            return masterCode;
        }
        throw new IllegalStateException("MASTER_CODE 확정 검사 SPI 가 MasterCodeConfirmCheckSpi 가 아닙니다: " + spi);
    }
}
