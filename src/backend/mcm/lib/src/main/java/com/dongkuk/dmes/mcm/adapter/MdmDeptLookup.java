package com.dongkuk.dmes.mcm.adapter;

import com.dongkuk.dmes.cactus.mdm.MdmDefinitionLookup;
import com.dongkuk.dmes.cactus.mdm.MdmMasterCodes;
import com.dongkuk.dmes.mcm.dept.DeptLookup;
import com.dongkuk.dmes.mcm.dept.DeptUnavailableException;
import com.dongkuk.dmes.mcm.dept.Depts;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import com.dongkuk.dmes.mdm.engine.code.CodeResolver.CodeListEntry;
import com.dongkuk.dmes.mdm.engine.code.DefaultCodeResolver;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeItemRow;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeRows;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

/**
 * 부서 조회({@link DeptLookup})를 MDM 마스터 코드 {@code DEPT} 로 구현한다(2026-12-14, 옛 TB_MCM_DEPT_INFO 대체).
 *
 * <ul>
 *   <li>목록·순서·이름·영문 이름: {@link MdmMasterCodes#list}(지금 적용 버전, BASE 카테고리, SEQ → 코드 순) — 콤보(/lov/master)와 같은 규칙.</li>
 *   <li>상위 부서(ATTR01): 목록이 주지 않으므로 지금 적용 버전의 항목 행({@link MdmDefinitionLookup#codeAt})에서 꺼낸다.
 *       버전 고르기는 {@link MdmMasterCodes} 와 같은 엔진 해석기({@link DefaultCodeResolver})가 한다.</li>
 * </ul>
 * 따로 보관하지 않는다 — 캐시는 MDM 메타 캐시 하나다. 없는 코드·DEPRECATED·적용 버전 없음은 빈 목록이다.
 *
 * <p>MDM 을 받을 수 없거나 MDM 캐시가 꺼져 있으면({@code cactus.mdm.enabled=false}) {@link DeptUnavailableException} 을 던진다.
 * 빈 목록으로 바꿀지는 호출자가 고른다({@link DeptLookup#snapshotOrEmpty()}).
 */
@Service
public class MdmDeptLookup implements DeptLookup {

    private static final Logger log = LoggerFactory.getLogger(MdmDeptLookup.class);
    /** ATTR01 = 상위 부서(V17 ATTR01_NAME '상위 부서'). */
    static final int UPPER_ATTR_INDEX = 0;

    private final ObjectProvider<MdmMasterCodes> codes;
    private final ObjectProvider<MdmDefinitionLookup> definitions;
    private final Clock clock;

    @Autowired
    public MdmDeptLookup(ObjectProvider<MdmMasterCodes> codes, ObjectProvider<MdmDefinitionLookup> definitions) {
        this(codes, definitions, Clock.systemUTC());
    }

    MdmDeptLookup(ObjectProvider<MdmMasterCodes> codes, ObjectProvider<MdmDefinitionLookup> definitions, Clock clock) {
        this.codes = codes;
        this.definitions = definitions;
        this.clock = clock;
    }

    @Override
    public Depts snapshot() {
        MdmMasterCodes c = codes.getIfAvailable();
        MdmDefinitionLookup d = definitions.getIfAvailable();
        if (c == null) {
            throw new DeptUnavailableException(new IllegalStateException("MDM 캐시가 꺼져 있다(cactus.mdm.enabled=false)"));
        }
        try {
            List<CodeListEntry> entries = c.list(CODE_ID, null);
            if (entries.isEmpty()) {
                return Depts.EMPTY;
            }
            Map<String, String> uppers = d == null ? Map.of() : upperCodes(d); // 정의 조회 빈이 없으면 상위 부서 없이 준다
            List<Depts.Dept> out = new ArrayList<>(entries.size());
            for (CodeListEntry e : entries) {
                out.add(new Depts.Dept(e.code(), e.name(), blankToNull(e.alterName()), uppers.get(e.code())));
            }
            return new Depts(out);
        } catch (DeptUnavailableException e) {
            throw e;
        } catch (RuntimeException e) {
            log.warn("[MdmDeptLookup] 부서 마스터 코드 {} 를 읽을 수 없다: {}", CODE_ID, e.toString());
            throw new DeptUnavailableException(e);
        }
    }

    /** 지금 적용 버전 항목의 코드 → ATTR01(상위 부서). 버전이 없으면 빈 맵. */
    private Map<String, String> upperCodes(MdmDefinitionLookup d) {
        Map<String, String> out = new HashMap<>();
        LocalDateTime now = LocalDateTime.ofInstant(clock.instant(), MdmDefinitionLookup.KST);
        Optional<BigDecimal> ver = new DefaultCodeResolver(d, d).selectVersion(CODE_ID, now);
        if (ver.isEmpty()) {
            return out;
        }
        Optional<CodeRows> rows = d.codeAt(CODE_ID, ver.get());
        if (rows.isEmpty() || rows.get().items() == null) {
            return out;
        }
        BigDecimal v = ver.get();
        for (CodeItemRow i : rows.get().items()) {
            if (i.fromVer() != null && i.fromVer().compareTo(v) > 0) continue;
            if (i.toVer() != null && i.toVer().compareTo(v) <= 0) continue;
            List<String> attrs = i.attrs();
            String upper = attrs == null || attrs.size() <= UPPER_ATTR_INDEX ? null : blankToNull(attrs.get(UPPER_ATTR_INDEX));
            if (upper != null) out.put(i.code(), upper);
        }
        return out;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
