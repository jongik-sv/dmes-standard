package com.dongkuk.dmes.mdm.common.mastercode;

import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeLedgerQueries.Header;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeVersionSummary.Summary;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeVersionSummary.VerRow;
import com.dongkuk.dmes.mdm.contract.mastercode.MasterCodeSegmentService;
import com.dongkuk.dmes.mdm.contract.version.MaruObjectStatus;
import com.dongkuk.dmes.mdm.contract.version.VersionRef;
import com.dongkuk.dmes.mdm.contract.version.VersionStatus;
import com.dongkuk.dmes.mdm.contract.version.VersionTarget;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import org.springframework.stereotype.Component;

/**
 * 마루 코드 고르기(D-168) — 컬럼 상세의 마루 코드 칸 찾기·카테고리 콤보와 새 마루 코드 팝업의 「비슷한 코드」가 같이 쓴다. 읽기만 한다.
 *
 * <p>행 = ID·이름·상태·현재 버전·확정 대기 여부·코드값 앞 몇 개. 코드값은 현재 RELEASED 버전, 없으면 가장 높은 DRAFT 버전의 모습이다.
 */
@Component
public class MasterCodePicker {

    /** 코드값 미리보기 개수. */
    static final int SAMPLE = 5;
    private static final String BASE = "BASE";

    private final MasterCodeLedgerQueries ledger;
    private final MasterCodeSegmentService segments;
    private final Clock clock;

    public MasterCodePicker(MasterCodeLedgerQueries ledger, MasterCodeSegmentService segments, Clock clock) {
        this.ledger = ledger;
        this.segments = segments;
        this.clock = clock;
    }

    /** 키워드마다 ID·이름 부분 일치(대소문자 무시)의 합집합(키워드가 모두 비면 전체) — 키워드 순, 그 안은 ID 순, 최대 {@code limit} 건. 폐기된 코드는 빠진다. */
    public List<Map<String, Object>> find(List<String> keywords, int limit) {
        Map<String, Header> found = new LinkedHashMap<>();
        List<String> given = keywords.stream().filter(kw -> kw != null && !kw.isBlank()).map(String::trim).toList();
        // 키워드가 하나도 없으면 전체에서 앞 limit 건(찾기 칸을 눌러 열었을 때)
        for (String kw : given.isEmpty() ? java.util.Collections.<String>singletonList(null) : given) {
            for (Header h : ledger.headers(kw)) {
                if (found.size() >= limit) {
                    break;
                }
                found.putIfAbsent(h.maruCodeId(), h);
            }
        }
        Map<String, List<VerRow>> versions = ledger.versions(found.keySet());
        LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Header h : found.values()) {
            List<VerRow> vers = versions.getOrDefault(h.maruCodeId(), List.of());
            Summary s = MasterCodeVersionSummary.summarize(vers, h.status(), now);
            if (MaruObjectStatus.DEPRECATED.name().equals(s.effectiveStatus())) {
                continue;
            }
            Optional<BigDecimal> shown = shownVer(vers, s);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("maruCodeId", h.maruCodeId());
            row.put("maruCodeName", h.maruCodeName());
            row.put("status", s.effectiveStatus());
            row.put("currentVerLabel", s.currentVerLabel());
            row.put("pending", pending(vers));
            row.put("sampleCodes", shown.map(v -> segments.viewAt(ref(h.maruCodeId(), v)).items().stream()
                    .limit(SAMPLE).map(i -> i.code()).toList()).orElse(List.of()));
            rows.add(row);
        }
        return rows;
    }

    /**
     * 컬럼이 고를 수 있는 카테고리 — RELEASED 버전 중 하나라도에서 유효한 카테고리(컬럼 저장 검사 {@link MasterCodeRefCheck} 와 같은 판정).
     * 확정 대기 코드면 BASE 만. ID 순, BASE 가 앞.
     */
    public List<Map<String, Object>> categories(String maruCodeId) {
        List<VerRow> vers = ledger.versions(maruCodeId);
        List<BigDecimal> released = vers.stream().filter(v -> VersionStatus.RELEASED.name().equals(v.status()))
                .map(VerRow::ver).toList();
        Map<String, String> names = new TreeMap<>(Comparator.comparing((String id) -> !BASE.equals(id))
                .thenComparing(Comparator.naturalOrder()));
        if (released.isEmpty()) {
            if (pending(vers)) {
                names.put(BASE, "전체");
            }
        } else {
            for (BigDecimal v : released) {
                segments.viewAt(ref(maruCodeId, v)).categories()
                        .forEach(c -> names.putIfAbsent(c.definition().cateId(), c.definition().cateName()));
            }
        }
        List<Map<String, Object>> out = new ArrayList<>();
        names.forEach((id, name) -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("cateId", id);
            m.put("cateName", name);
            out.add(m);
        });
        return out;
    }

    /** RELEASED 가 없고 DRAFT 가 있다 — 컬럼에는 「확정 대기」로 연결된다(D-168). */
    static boolean pending(List<VerRow> vers) {
        return vers.stream().noneMatch(v -> VersionStatus.RELEASED.name().equals(v.status()))
                && vers.stream().anyMatch(v -> VersionStatus.DRAFT.name().equals(v.status()));
    }

    private static Optional<BigDecimal> shownVer(List<VerRow> vers, Summary s) {
        if (s.currentVer() != null) {
            return Optional.of(s.currentVer());
        }
        return vers.stream().filter(v -> VersionStatus.DRAFT.name().equals(v.status()))
                .map(VerRow::ver).max(Comparator.naturalOrder());
    }

    private static VersionRef ref(String id, BigDecimal ver) {
        return new VersionRef(VersionTarget.MASTER_CODE, id, ver);
    }
}
