package com.dongkuk.dmes.cactus.mdm;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import com.dongkuk.dmes.mdm.engine.code.CodeResolver;
import com.dongkuk.dmes.mdm.engine.code.CodeResolver.CodeListEntry;
import com.dongkuk.dmes.mdm.engine.code.DefaultCodeResolver;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeItemRow;

/**
 * 업무 모듈이 마루 코드 목록을 읽는 창구 — 콤보(/lov/master)와 맞춤 레포트·위젯 조건(codeGroup)이 쓴다(2026-12-05, TB_SEC_CODE_* 대체).
 * 정의는 {@link MdmMetaService}(로컬 캐시, 없으면 MDM)에서 꺼내고, 소속·순서 해석은 엔진 {@link DefaultCodeResolver} 가 한다
 * ({@link MdmMetaController} 의 허용 코드와 같은 규칙). 따로 보관하지 않는다 — 캐시는 {@link MdmMetaCache} 하나다.
 *
 * <p>받을 수 없으면 {@link MdmUnavailableException} 을 그대로 던진다. 빈 목록으로 바꿀지(콤보) 실패로 닫을지(조건 값 확인)는 호출자가 정한다.
 * 해석 기준 시각은 지금(KST 벽시계)이다.
 */
public class MdmMasterCodes {

    private static final String DEPRECATED = "DEPRECATED";
    private static final String ROOT = "ROOT";

    private final CodeLookup codes;
    private final CodeResolver resolver;
    private final Clock clock;

    public MdmMasterCodes(MdmMetaService service, Clock clock) {
        this(new MdmDefinitionLookup(service), clock);
    }

    private MdmMasterCodes(MdmDefinitionLookup lookup, Clock clock) {
        this(lookup, new DefaultCodeResolver(lookup, lookup), clock); // 소속은 본문 색인(D-154), off 면 전 이력으로 계산
    }

    /** 시험용 — 목차 조회와 해석기를 대역으로 준다. */
    public MdmMasterCodes(CodeLookup codes, CodeResolver resolver, Clock clock) {
        this.codes = Objects.requireNonNull(codes, "codes");
        this.resolver = Objects.requireNonNull(resolver, "resolver");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    /**
     * 지금 쓰는 버전의 코드 목록(SEQ → 코드 순). 카테고리가 비었거나 {@code ROOT} 면 BASE 로 본다. 없는 코드·DEPRECATED·적용 버전 없음은 빈 목록.
     */
    public List<CodeListEntry> list(String maruCodeId, String cateId) {
        if (maruCodeId == null || maruCodeId.isBlank()) {
            return List.of();
        }
        return resolver.codeList(maruCodeId.trim(), cate(cateId), now());
    }

    /**
     * {@link #list} 에 항목 속성을 붙인 목록 — 콤보(/lov/master)가 속성(예: 공지 분류 배지 색 ATTR01)을 함께 주려고 쓴다(2026-12-15).
     * 순서·소속은 {@link #list} 와 같다. 속성은 같은 시각에 고른 버전의 본문 행({@code codeAt})에서 읽고, 값이 있는 칸만 {@code ATTR01}~{@code ATTR10}
     * 이름으로 싣는다. 본문은 {@link MdmMetaCache} 에서 꺼내므로 따로 보관하지 않는다.
     */
    public List<Item> items(String maruCodeId, String cateId) {
        if (maruCodeId == null || maruCodeId.isBlank()) {
            return List.of();
        }
        String id = maruCodeId.trim();
        LocalDateTime t = now(); // 목록과 버전을 같은 시각으로 고른다 — 적용 경계에서 서로 다른 버전을 읽지 않게
        List<CodeListEntry> entries = resolver.codeList(id, cate(cateId), t);
        if (entries.isEmpty()) {
            return List.of();
        }
        Map<String, List<String>> attrsByCode = attrsAt(id, resolver.selectVersion(id, t));
        return entries.stream()
                .map(e -> new Item(e.code(), e.name(), e.alterName(), e.seq(), attrMap(attrsByCode.get(e.code()))))
                .toList();
    }

    /** 고른 버전에 유효한({@code fromVer <= ver < toVer}) 항목의 attr01~attr10. 버전이 없으면 빈 맵. */
    private Map<String, List<String>> attrsAt(String id, Optional<BigDecimal> ver) {
        if (ver.isEmpty()) {
            return Map.of();
        }
        BigDecimal v = ver.get();
        Map<String, List<String>> out = new HashMap<>();
        codes.codeAt(id, v).ifPresent(rows -> {
            for (CodeItemRow i : rows.items()) {
                if (i.fromVer().compareTo(v) <= 0 && v.compareTo(i.toVer()) < 0 && i.attrs() != null) {
                    out.putIfAbsent(i.code(), i.attrs());
                }
            }
        });
        return out;
    }

    /** attr 목록 → {@code ATTR01} 이름 맵(값이 있는 칸만, 번호 순). */
    static Map<String, String> attrMap(List<String> attrs) {
        if (attrs == null || attrs.isEmpty()) {
            return Map.of();
        }
        Map<String, String> out = new LinkedHashMap<>();
        for (int n = 0; n < attrs.size(); n++) {
            String v = attrs.get(n);
            if (v != null && !v.isBlank()) {
                out.put(String.format(Locale.ROOT, "ATTR%02d", n + 1), v);
            }
        }
        return out.isEmpty() ? Map.of() : Collections.unmodifiableMap(out);
    }

    /** {@link #items} 한 줄 — 코드·이름·다른 이름·순서와 값이 있는 속성 칸({@code ATTR01} → 값). */
    public record Item(String code, String name, String alterName, Integer seq, Map<String, String> attrs) {}

    /** 코드가 있고, DEPRECATED 가 아니고, 지금 적용할 RELEASED 버전이 있는가 — 조건 정의를 저장할 때 확인한다. */
    public boolean usable(String maruCodeId) {
        if (maruCodeId == null || maruCodeId.isBlank()) {
            return false;
        }
        String id = maruCodeId.trim();
        boolean live = codes.code(id).filter(r -> r.header() == null || !DEPRECATED.equals(r.header().status())).isPresent();
        return live && resolver.selectVersion(id, now()).isPresent();
    }

    static String cate(String cateId) {
        if (cateId == null || cateId.isBlank() || ROOT.equals(cateId.trim().toUpperCase(Locale.ROOT))) {
            return null; // 해석기가 BASE 로 본다
        }
        return cateId.trim();
    }

    private LocalDateTime now() {
        return LocalDateTime.ofInstant(clock.instant(), MdmDefinitionLookup.KST);
    }
}
