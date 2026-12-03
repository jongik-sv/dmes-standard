package com.dongkuk.dmes.mdm.dmb.layoutMng;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import com.dongkuk.dmes.mdm.dmb.layout.LayoutColumnInfo;
import com.dongkuk.dmes.mdm.dmb.layout.LayoutDictionary;
import com.dongkuk.dmes.mdm.entity.MdmCode;
import com.dongkuk.dmes.mdm.entity.MdmColumn;
import com.dongkuk.dmes.mdm.entity.MdmDomain;
import com.dongkuk.dmes.mdm.repository.MdmCodeRepository;
import com.dongkuk.dmes.mdm.repository.MdmColumnRepository;
import com.dongkuk.dmes.mdm.repository.MdmDomainRepository;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

/** D-162 D1 — 레이아웃 항목의 타입은 컬럼 유효 타입에서 온다: 코드 참조 컬럼 = 문자 + CODE_LEN, 도메인 컬럼 = 최상위 도메인 DATA_TYPE. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK)
@ActiveProfiles("local")
class LayoutCodeRefColumnTest extends AbstractMdmSharedDbTest {

    @Autowired
    LayoutDictionary dictionary;
    @Autowired
    MdmCodeRepository codeRepository;
    @Autowired
    MdmColumnRepository columnRepository;
    @Autowired
    MdmDomainRepository domainRepository;

    @Test
    void 코드_참조_컬럼은_문자_타입에_CODE_LEN_길이다() {
        MdmCode code = new MdmCode("LAY_CD", "레이아웃 코드", "MDM");
        code.setCodeLen(4);
        codeRepository.saveAndFlush(code);
        MdmColumn col = new MdmColumn("코드 컬럼", "LAY_CD_COL", null);
        col.setRefKind("CODE");
        col.setRefTarget("LAY_CD");
        columnRepository.saveAndFlush(col);

        LayoutColumnInfo info = dictionary.byPhysNames(List.of("LAY_CD_COL")).get("LAY_CD_COL");
        assertEquals("STRING", info.dataType());
        assertEquals(4, info.length());
        assertNull(info.unitCode());
    }

    @Test
    void 도메인_컬럼은_최상위_도메인_DATA_TYPE_을_쓴다() {
        MdmDomain parent = new MdmDomain("수량", "수량", "QTY", "NUMBER");
        parent.setLength(9);
        parent.setScale(2);
        parent = domainRepository.saveAndFlush(parent);
        MdmDomain child = new MdmDomain("수량2", "수량2", "QTY", "NUMBER");
        child.setParentDomainId(parent.getDomainId());
        child = domainRepository.saveAndFlush(child);
        columnRepository.saveAndFlush(new MdmColumn("수량 컬럼", "LAY_QTY_COL", child.getDomainId()));

        LayoutColumnInfo info = dictionary.byPhysNames(List.of("LAY_QTY_COL")).get("LAY_QTY_COL");
        assertEquals("NUMBER", info.dataType());
        assertEquals(9, info.length());
    }
}
