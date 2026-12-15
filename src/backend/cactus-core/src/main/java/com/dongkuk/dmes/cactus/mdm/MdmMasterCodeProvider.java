package com.dongkuk.dmes.cactus.mdm;

import com.dongkuk.dmes.cactus.web.inbound.Lov;
import com.dongkuk.dmes.cactus.web.inbound.MasterCodeProvider;
import java.util.List;
import java.util.Objects;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * 콤보 코드 목록({@code /lov/master/{code}[/{group}]})을 MDM 마루 코드에서 준다(2026-12-05). {@code code} 는 마루 코드 ID,
 * {@code group} 은 카테고리 ID 다({@code ROOT}·빈 값은 BASE). 옛 {@code TB_SEC_CODE_ITEM} 기반 기본 구현을 대신했고, 그 구현은 표와 함께 지웠다.
 *
 * <p>항목마다 다른 이름과 값이 있는 속성 칸({@code ATTR01}~{@code ATTR10})을 함께 싣는다(2026-12-15 — 예: 공지 분류 배지 색 NOTICE_CTG ATTR01).
 *
 * <p>코드는 화면의 부가 정보라 MDM 을 받을 수 없으면 경고를 남기고 빈 목록을 준다(화면은 다음 마운트에 다시 묻는다).
 * 따로 보관하지 않는다({@code @Cacheable} 금지) — {@link MdmMetaCache} 가 캐시이고, MDM 변경은 폴러·신호가 무효화한다.
 */
public class MdmMasterCodeProvider implements MasterCodeProvider {

    private static final Logger log = LoggerFactory.getLogger(MdmMasterCodeProvider.class);

    private final MdmMasterCodes codes;

    public MdmMasterCodeProvider(MdmMasterCodes codes) {
        this.codes = Objects.requireNonNull(codes, "codes");
    }

    @Override
    public List<Lov> findMasterCodeLov(String code, String group) {
        if (code == null || code.isBlank()) {
            return List.of();
        }
        try {
            return codes.items(code, group).stream()
                    .map(e -> new Lov(code, e.code(), e.name() == null ? e.code() : e.name(), e.alterName(), e.attrs()))
                    .toList();
        } catch (MdmUnavailableException e) {
            log.warn("[lov.master] MDM 코드를 받을 수 없어 빈 목록을 준다 — code={} group={}: {}", code, group, e.getMessage());
        } catch (RuntimeException e) {
            log.warn("[lov.master] MDM 코드 목록을 풀지 못해 빈 목록을 준다 — code={} group={}", code, group, e);
        }
        return List.of();
    }
}
