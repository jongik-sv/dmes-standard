package com.dongkuk.dmes.mdm.dmc.codeMng.service;

import static com.dongkuk.dmes.mdm.common.support.MdmStrings.trimToNull;
import static com.dongkuk.dmes.mdm.common.support.MdmErrors.invalid;

import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeLedgerQueries;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeLedgerQueries.Header;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeModules;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeRegistrar;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeVersionSummary;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeVersionSummary.Summary;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeVersionSummary.VerRow;
import com.dongkuk.dmes.mdm.common.security.MdmStewardGuard;
import com.dongkuk.dmes.mdm.dmc.codeMng.dto.CodeMngRow;
import com.dongkuk.dmes.mdm.dmc.codeMng.dto.CodeMngSearchRequest;
import com.dongkuk.dmes.mdm.dmc.codeMng.dto.CodeMngSearchResult;
import com.dongkuk.dmes.mdm.dmc.codeMng.dto.CodeRegRequest;
import com.dongkuk.dmes.mdm.dmc.codeMng.dto.CodeRegResult;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * 마루 코드 조회·등록({@code codeMng}) OASIS 진입 서비스 — TSK-06-02 design.md §6.7.
 *
 * <p>정본: {@code docs/mdm/screens/codeMng/codeMng_기능설계서.md}. BPMN {@code services/dmc/codeMng.bpmn} 의
 * {@code actionGateway} 2 분기와 1:1 이다: {@code search→search}, {@code reg→register}.
 *
 * <p><b>{@code @Transactional} 을 붙이지 않는다(MUST)</b> — CGLIB 프록시가 파라미터명을 지워 OASIS 바인딩이
 * {@code ParameterName must not be null} 로 죽는다. 트랜잭션은 OASIS 프로세스가 건다 — 등록의 세 INSERT 는 그 한
 * 트랜잭션에서 함께 커밋되거나 함께 롤백된다(I7).
 */
@Service("codeMngService")
public class CodeMngService {

    private static final Logger log = LoggerFactory.getLogger(CodeMngService.class);

    private final MasterCodeLedgerQueries ledger;
    private final MasterCodeRegistrar registrar;
    private final MdmStewardGuard stewardGuard;
    private final Clock clock;

    public CodeMngService(MasterCodeLedgerQueries ledger, MasterCodeRegistrar registrar, MdmStewardGuard stewardGuard,
                          Clock clock) {
        this.ledger = ledger;
        this.registrar = registrar;
        this.stewardGuard = stewardGuard;
        this.clock = clock;
    }

    // ────────────────────────────────────────────────────────────────
    // action: search — 조회는 쓰지 않는다(I18)
    // ────────────────────────────────────────────────────────────────

    public CodeMngSearchResult search(CodeMngSearchRequest request) {
        String keyword = request == null ? null : trimToNull(request.getKeyword());
        String status = request == null ? null : trimToNull(request.getStatus());
        String protectYn = request == null ? null : trimToNull(request.getProtectYn());
        String moduleCd = request == null ? null : trimToNull(request.getModuleCd());
        LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);

        List<Header> headers = ledger.headers(keyword).stream()
                .filter(h -> protectYn == null || "Y".equals(protectYn) == h.protectedCode())
                .filter(h -> moduleCd == null || MasterCodeModules.contains(h.moduleCds(), moduleCd))
                .toList();
        Map<String, List<VerRow>> versions = ledger.versions(headers.stream().map(Header::maruCodeId).toList());
        List<CodeMngRow> rows = new ArrayList<>();
        for (Header h : headers) {
            Summary s = MasterCodeVersionSummary.summarize(versions.getOrDefault(h.maruCodeId(), List.of()), h.status(), now);
            if (status != null && !status.equals(s.effectiveStatus())) {
                continue;
            }
            CodeMngRow row = new CodeMngRow();
            row.setMaruCodeId(h.maruCodeId());
            row.setMaruCodeName(h.maruCodeName());
            row.setSourceKind(h.sourceKind());
            row.setStatus(s.effectiveStatus());
            row.setStoredStatus(h.status());
            row.setCurrentVer(s.currentVer() == null ? null : s.currentVer().toPlainString());
            row.setCurrentVerLabel(s.currentVerLabel());
            row.setPending(s.pending());
            row.setUnappliedLabel(s.unappliedLabel());
            row.setUnappliedCount(s.unapplied().size());
            row.setProtectedCode(h.protectedCode());
            row.setModuleCds(h.moduleCds());
            rows.add(row);
        }
        CodeMngSearchResult result = new CodeMngSearchResult();
        result.setRows(rows);
        result.setTotalCount(rows.size());
        log.info("[codeMng] search — keyword={} status={} protectYn={} moduleCd={} rows={}", keyword, status, protectYn, moduleCd,
                rows.size());
        return result;
    }

    // ────────────────────────────────────────────────────────────────
    // action: reg — 코드(CREATED) + VER 1.000 DRAFT(등록자 선점) + BASE 를 한 액션에서(I7)
    // ────────────────────────────────────────────────────────────────

    public CodeRegResult register(CodeRegRequest request) {
        stewardGuard.requireSteward(); // I12
        if (request == null) {
            throw invalid("등록할 값이 없습니다");
        }
        MasterCodeRegistrar.Registered r = registrar.register(request.getMaruCodeId(), request.getMaruCodeName(),
                request.getDescription(), request.getLvlCnt(), request.getSourceKind(), null, request.getModuleCds());
        CodeRegResult result = new CodeRegResult();
        result.setMaruCodeId(r.maruCodeId());
        result.setVer(r.ver());
        result.setRowVersion(r.rowVersion());
        result.setOwnerId(r.ownerId());
        log.info("[codeMng] reg — id={} owner={}", r.maruCodeId(), r.ownerId());
        return result;
    }
}
