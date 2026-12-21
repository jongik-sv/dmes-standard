package com.dongkuk.dmes.mdm.dmc.codeRegPop.service;

import static com.dongkuk.dmes.mdm.common.support.MdmErrors.invalid;
import static com.dongkuk.dmes.mdm.common.support.MdmStrings.trimToNull;

import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeConfirmReport;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodePicker;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeRegistrar;
import com.dongkuk.dmes.mdm.common.security.MdmCurrentUser;
import com.dongkuk.dmes.mdm.common.security.MdmStewardGuard;
import com.dongkuk.dmes.mdm.common.version.VersionNumbers;
import com.dongkuk.dmes.mdm.contract.mastercode.MasterCodeConventions;
import com.dongkuk.dmes.mdm.contract.version.ConfirmCommand;
import com.dongkuk.dmes.mdm.contract.version.ConfirmResult;
import com.dongkuk.dmes.mdm.contract.version.VersionRef;
import com.dongkuk.dmes.mdm.contract.version.VersionStateService;
import com.dongkuk.dmes.mdm.contract.version.VersionTarget;
import com.dongkuk.dmes.mdm.dmc.codeItemEdit.dto.CodeItemSaveRequest;
import com.dongkuk.dmes.mdm.dmc.codeItemEdit.service.CodeItemEditService;
import com.dongkuk.dmes.mdm.dmc.codeRegPop.dto.CodeRegPopRegRequest;
import com.dongkuk.dmes.mdm.dmc.codeRegPop.dto.CodeRegPopSearchRequest;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * 새 마루 코드 팝업({@code codeRegPop}) OASIS 진입 서비스(D-168). 컬럼 사전에서 맞는 마루 코드가 없을 때 연다 — 메뉴 leaf 없음.
 *
 * <ul>
 *   <li>{@code search} — 비슷한 마루 코드(ID·이름 부분 일치).</li>
 *   <li>{@code reg} — 머리(원천 MDM·계층 0) + v1.000 DRAFT(등록자 선점) + BASE + 코드값 + 코드 길이를 한 액션에서 쓴다. 코드값 쓰기는
 *       코드 행 편집과 같은 {@link CodeItemEditService#save} 다(같은 검사).</li>
 *   <li>{@code confirm} — {@code reg} 뒤 확정 검사를 먼저 돌려(쓰지 않음) 거부·경고가 0 건일 때만 확정한다(적용 시작 = 지금). 하나라도
 *       있거나 확정 역할이 없으면 DRAFT 로 남기고 결과를 돌려준다 — 공통 확정이 던지면 같은 트랜잭션의 등록까지 되돌아가기 때문이다.</li>
 * </ul>
 *
 * <p>권한은 BFF 가 이 팝업의 OBJECT_ID × 동작으로 본다. 이 서비스는 역할로 막지 않는다(권한은 나중에 다시 정의, D-168). 확정 자체는 공통
 * {@link VersionStateService#confirm} 규칙(담당자·DRAFT 소유자)을 그대로 따른다 — 알려진 한계(D-168 Known limit).
 * {@code @Transactional} 을 붙이지 않는다 — 트랜잭션은 OASIS action 이 건다.
 */
@Service("codeRegPopService")
public class CodeRegPopService {

    private static final Logger log = LoggerFactory.getLogger(CodeRegPopService.class);

    static final int SIMILAR_LIMIT = 10;

    /** confirm 결과 — 확정했는가, 아니면 왜 DRAFT 로 남겼는가. */
    public enum Outcome { CONFIRMED, CHECK_FAILED, NOT_CONFIRMER, DRAFT }

    private final MasterCodeRegistrar registrar;
    private final MasterCodePicker picker;
    private final MasterCodeConfirmReport confirmReport;
    private final CodeItemEditService items;
    private final VersionStateService versionState;
    private final MdmStewardGuard stewardGuard;
    private final MdmCurrentUser currentUser;
    private final Clock clock;

    public CodeRegPopService(MasterCodeRegistrar registrar, MasterCodePicker picker, MasterCodeConfirmReport confirmReport,
                             CodeItemEditService items, VersionStateService versionState, MdmStewardGuard stewardGuard,
                             MdmCurrentUser currentUser, Clock clock) {
        this.registrar = registrar;
        this.picker = picker;
        this.confirmReport = confirmReport;
        this.items = items;
        this.versionState = versionState;
        this.stewardGuard = stewardGuard;
        this.currentUser = currentUser;
        this.clock = clock;
    }

    // ── action: search ────────────────────────────────────────────────────

    public Map<String, Object> search(CodeRegPopSearchRequest request) {
        List<String> keywords = new ArrayList<>();
        if (request != null) {
            String id = trimToNull(request.getMaruCodeId());
            keywords.add(id);
            // 밑줄로 이은 ID 는 마지막 조각으로도 찾는다(SURF_DFCT_GRD → GRD)
            if (id != null && id.contains("_")) {
                keywords.add(id.substring(id.lastIndexOf('_') + 1));
            }
            keywords.add(trimToNull(request.getMaruCodeName()));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("similar", picker.find(keywords, SIMILAR_LIMIT));
        return out;
    }

    // ── action: reg ───────────────────────────────────────────────────────

    public Map<String, Object> reg(CodeRegPopRegRequest request, List<Map<String, Object>> items) {
        Registered r = register(request, items);
        return result(r, Outcome.DRAFT, null, null);
    }

    // ── action: confirm ───────────────────────────────────────────────────

    public Map<String, Object> confirm(CodeRegPopRegRequest request, List<Map<String, Object>> items) {
        Registered r = register(request, items);
        if (!stewardGuard.isSteward()) {
            return result(r, Outcome.NOT_CONFIRMER, null, null);
        }
        LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
        MasterCodeConfirmReport.Report report = confirmReport.report(r.ref(), now, null, currentUser.userId(), now);
        if (report.rejectedCount() > 0 || report.warnedCount() > 0) {
            log.info("[codeRegPop] confirm — {} DRAFT 로 남김 (거부 {} · 경고 {})", r.ref(), report.rejectedCount(),
                    report.warnedCount());
            return result(r, Outcome.CHECK_FAILED, report, null);
        }
        ConfirmResult confirmed = versionState.confirm(new ConfirmCommand(r.ref(), r.rowVersion(), now,
                currentUser.userId(), false));
        log.info("[codeRegPop] confirm — {} applyFrom={}", r.ref(), now);
        return result(new Registered(r.maruCodeId(), r.maruCodeName(), r.codeLen(), confirmed.rowVersion()),
                Outcome.CONFIRMED, report, now);
    }

    // ── 공통 ──

    private record Registered(String maruCodeId, String maruCodeName, int codeLen, long rowVersion) {
        VersionRef ref() {
            return new VersionRef(VersionTarget.MASTER_CODE, maruCodeId, MasterCodeConventions.FIRST_VER);
        }
    }

    /** 코드값 검사(비었는지·중복·길이) → 머리·DRAFT·BASE → 코드값 저장(코드 행 편집과 같은 검사). */
    private Registered register(CodeRegPopRegRequest request, List<Map<String, Object>> rows) {
        if (request == null) {
            throw invalid("등록할 값이 없습니다");
        }
        List<Map<String, Object>> given = rows == null ? List.of() : rows;
        if (given.isEmpty()) {
            throw invalid("코드값을 한 개 이상 넣으세요");
        }
        int longest = 0;
        Set<String> seen = new HashSet<>();
        List<Map<String, Object>> added = new ArrayList<>(given.size());
        int seq = 0;
        for (Map<String, Object> row : given) {
            Object raw = row.get("code");
            String code = raw == null ? null : raw.toString();
            if (code == null || code.isEmpty()) {
                throw invalid("코드값이 빈 행이 있습니다");
            }
            if (!seen.add(code)) {
                throw invalid("코드값 '" + code + "' 이(가) 두 번 있습니다");
            }
            longest = Math.max(longest, code.length());
            seq++;
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("rowStatus", "ADDED");
            m.put("code", code);
            m.put("name", row.get("name"));
            m.put("alterName", row.get("alterName"));
            m.put("seq", row.get("seq") == null || row.get("seq").toString().isBlank() ? seq : row.get("seq"));
            added.add(m);
        }
        int codeLen = request.getCodeLen() == null ? longest : request.getCodeLen();
        if (codeLen < longest) {
            throw invalid("코드 길이 " + codeLen + " 이(가) 가장 긴 코드값 " + longest + "자보다 짧습니다");
        }

        MasterCodeRegistrar.Registered reg = registrar.register(request.getMaruCodeId(), request.getMaruCodeName(),
                request.getDescription(), 0, null, codeLen, null);
        CodeItemSaveRequest save = new CodeItemSaveRequest();
        save.setMaruCodeId(reg.maruCodeId());
        save.setVer(reg.ver());
        save.setRowVersion(reg.rowVersion());
        Map<String, Object> saved = items.save(save, added, List.of(), List.of());
        long rowVersion = ((Number) saved.get("rowVersion")).longValue();
        log.info("[codeRegPop] reg — id={} items={} codeLen={}", reg.maruCodeId(), added.size(), codeLen);
        return new Registered(reg.maruCodeId(), trimToNull(request.getMaruCodeName()), codeLen, rowVersion);
    }

    private Map<String, Object> result(Registered r, Outcome outcome, MasterCodeConfirmReport.Report report,
                                       LocalDateTime applyFrom) {
        Map<String, Object> code = new LinkedHashMap<>();
        code.put("maruCodeId", r.maruCodeId());
        code.put("maruCodeName", r.maruCodeName());
        code.put("ver", MasterCodeConventions.FIRST_VER.toPlainString());
        code.put("verLabel", VersionNumbers.label(MasterCodeConventions.FIRST_VER));
        code.put("rowVersion", r.rowVersion());
        code.put("codeLen", r.codeLen());
        code.put("pending", outcome != Outcome.CONFIRMED);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("code", code);
        out.put("outcome", outcome.name());
        out.put("applyFrom", applyFrom == null ? null : applyFrom.toString().replace('T', ' '));
        out.put("checks", report == null ? null : Map.of("rows", report.rows(),
                "rejectedCount", report.rejectedCount(), "warnedCount", report.warnedCount()));
        return out;
    }
}
