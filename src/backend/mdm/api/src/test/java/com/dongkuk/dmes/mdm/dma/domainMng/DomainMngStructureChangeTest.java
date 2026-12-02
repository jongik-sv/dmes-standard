package com.dongkuk.dmes.mdm.dma.domainMng;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.mdm.dma.domainMng.dto.DomainDraftRequest;
import com.dongkuk.dmes.mdm.dma.domainMng.dto.DomainMngViewRequest;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

/**
 * D-159 — local 프로필(application-local.yml)은 {@code mdm.domain.structure-change-allowed=true} 다. 실제 설정 바인딩으로
 * 최상위 도메인의 구조 변경이 저장되고(W07 경고), 하위 도메인이 있으면 S07 로 거부되는지 본다. 운영 규칙(S01)은
 * {@link DomainMngRejectConditionTest}.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK)
@ActiveProfiles("local")
class DomainMngStructureChangeTest extends DomainMngApiSupport {

    @BeforeEach
    void setUp() {
        fixtures();
    }

    private DomainDraftRequest edit(Long id, String std, String kind, String type, String unit) {
        return req(r -> {
            r.setDomainId(id);
            r.setVer(ver(id));
            r.setStdName(std);
            r.setDomainName("도메인 " + std);
            r.setDomainKind(kind);
            r.setDataType(type);
            r.setUnitCode(unit);
        });
    }

    @Test
    void view_는_구조_변경_허용을_알린다() {
        Long id = saveOk(req(r -> { }));
        DomainMngViewRequest v = new DomainMngViewRequest();
        v.setDomainId(id);
        assertEquals(Boolean.TRUE, service.view(v).get("structureChangeAllowed"));
    }

    @Test
    void 하위가_없는_최상위는_종류_타입_단위를_바꿔_저장한다() {
        String std = uniq("SC");
        Long id = saveOk(req(r -> {
            r.setStdName(std);
            r.setDomainKind("QTY");
            r.setDataType("NUMBER");
            r.setUnitCode("mm");
        }));
        DomainDraftRequest change = edit(id, std, "TEXT", "STRING", null);
        Map<String, Object> validated = service.validate(change, List.of(), List.of());
        assertEquals(Boolean.TRUE, validated.get("ok"), String.valueOf(validated.get("issues")));
        assertTrue(issueCodes(validated).contains("W07"), String.valueOf(validated.get("issues")));
        assertFalse(issueCodes(validated).contains("S01"));
        service.save(change, List.of(), List.of());
        Map<String, Object> row = row(id);
        assertEquals("TEXT", row.get("DOMAIN_KIND"));
        assertEquals("STRING", row.get("DATA_TYPE"));
    }

    @Test
    void 하위가_있으면_S07_로_거부한다() {
        String std = uniq("SP");
        Long parent = saveOk(req(r -> {
            r.setStdName(std);
            r.setDomainKind("QTY");
            r.setDataType("NUMBER");
            r.setUnitCode("mm");
        }));
        saveOk(req(r -> {
            r.setParentDomainId(parent);
            r.setDomainKind("QTY");
            r.setDataType("NUMBER");
        }));
        assertRejected("S07", edit(parent, std, "QTY", "NUMBER", "ton"));
    }
}
