package com.dongkuk.dmes.mdm.dma.domainRegPop;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import com.dongkuk.dmes.mdm.dma.DmaTestSupport;
import com.dongkuk.dmes.mdm.dma.domainMng.dto.DomainDraftRequest;
import com.dongkuk.dmes.mdm.dma.domainMng.service.DomainMngService;
import com.dongkuk.dmes.mdm.dma.domainRegPop.dto.DomainRegPopSearchRequest;
import com.dongkuk.dmes.mdm.dma.domainRegPop.service.DomainRegPopService;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

/** D-168 새 도메인 팝업 — 비슷한 도메인·부모 추천, 도메인 관리와 같은 검사로 새 도메인 저장. 실제 Oracle, 서비스 빈 직접 호출. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK)
@ActiveProfiles("local")
@Import(DmaTestSupport.Config.class)
class DomainRegPopServiceSqliteTest extends AbstractMdmSharedDbTest {

    @Autowired
    DomainRegPopService service;
    @Autowired
    DomainMngService domainMng;
    @Autowired
    JdbcTemplate jdbc;

    private static int seq;
    private String rt;

    @BeforeEach
    void setUp() {
        DmaTestSupport.unitIfAbsent(jdbc, "%", "RATIO", "%");
        // 부모 후보 — 표준명 RTn(비율, 계량·숫자 5,2 %)
        rt = "RT" + (++seq) + System.nanoTime() % 100000;
        DomainDraftRequest parent = new DomainDraftRequest();
        parent.setDomainName("비율 " + rt);
        parent.setStdName(rt);
        parent.setDomainKind("QTY");
        parent.setDataType("NUMBER");
        parent.setLength(5);
        parent.setScale(2);
        parent.setUnitCode("%");
        domainMng.save(parent, List.of(), List.of());
    }

    private DomainRegPopSearchRequest search(String name, String std) {
        DomainRegPopSearchRequest q = new DomainRegPopSearchRequest();
        q.setDomainName(name);
        q.setStdName(std);
        return q;
    }

    @Test
    @SuppressWarnings("unchecked")
    void search_는_꼬리_약어와_같은_표준명의_도메인을_부모로_추천하고_비슷한_도메인에_싣는다() {
        Map<String, Object> out = service.search(search("편차율", "DEV_" + rt));

        Map<String, Object> parent = (Map<String, Object>) out.get("parent");
        assertEquals(rt, parent.get("stdName"));
        assertEquals("QTY", parent.get("domainKind"));
        assertEquals("%", parent.get("unitCode"));
        List<Map<String, Object>> similar = (List<Map<String, Object>>) out.get("similar");
        assertTrue(similar.stream().anyMatch(m -> rt.equals(m.get("stdName")) && "STD_TAIL".equals(m.get("reason"))),
                similar::toString);
        assertNull(service.search(search(null, "NOTHING_LIKE_THIS")).get("parent"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void reg_는_부모를_이은_새_도메인을_저장하고_유효_값을_돌려준다() {
        Long parentId = jdbc.queryForObject("SELECT DOMAIN_ID FROM TB_MDM_DOMAIN WHERE STD_NAME = ?", Long.class, rt);
        DomainDraftRequest r = new DomainDraftRequest();
        r.setDomainName("편차율 " + rt);
        r.setStdName("DEV_" + rt);
        r.setParentDomainId(parentId);
        r.setDomainKind("QTY");
        r.setDataType("NUMBER");
        r.setLength(5);
        r.setScale(2);

        Map<String, Object> domain = (Map<String, Object>) service.reg(r).get("domain");

        assertEquals("DEV_" + rt, domain.get("stdName"));
        assertEquals("%", domain.get("unitCode"), "단위는 부모에서");
        assertEquals(parentId, ((Number) domain.get("parentDomainId")).longValue());
    }

    @Test
    void reg_는_도메인_관리와_같은_검사로_거부하고_새_도메인만_받는다() {
        Long parentId = jdbc.queryForObject("SELECT DOMAIN_ID FROM TB_MDM_DOMAIN WHERE STD_NAME = ?", Long.class, rt);
        DomainDraftRequest wider = new DomainDraftRequest();
        wider.setDomainName("넓은 " + rt);
        wider.setStdName("WIDE_" + rt);
        wider.setParentDomainId(parentId);
        wider.setDomainKind("QTY");
        wider.setDataType("NUMBER");
        wider.setLength(9); // 부모 5 보다 넓다 — R06
        assertThrows(BusinessException.class, () -> service.reg(wider));

        DomainDraftRequest existing = new DomainDraftRequest();
        existing.setDomainId(parentId);
        assertThrows(BusinessException.class, () -> service.reg(existing));
    }
}
