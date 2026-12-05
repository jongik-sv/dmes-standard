package com.dongkuk.dmes.cactus.mdm;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import kr.dongkuk.maru.mdm.engine.code.CodeResolver;
import kr.dongkuk.maru.mdm.engine.code.CodeResolver.CodeListEntry;
import kr.dongkuk.maru.mdm.engine.code.DefaultCodeResolver;
import kr.dongkuk.maru.mdm.engine.spi.CodeLookup;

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
