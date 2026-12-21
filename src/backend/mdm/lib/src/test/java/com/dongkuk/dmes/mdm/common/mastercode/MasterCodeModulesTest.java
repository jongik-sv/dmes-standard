package com.dongkuk.dmes.mdm.common.mastercode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.cactus.common.BusinessException;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

/** 사용 모듈(MODULE_CDS, V21) 글자 규칙. */
class MasterCodeModulesTest {

    @Test
    void 저장할_글자는_공백_빈_칸_중복을_빼고_대문자로_맞춘다() {
        assertEquals("MCM,MPP", MasterCodeModules.normalize(" mcm ,,MPP, MCM "));
        assertNull(MasterCodeModules.normalize(null));
        assertNull(MasterCodeModules.normalize(""));
        assertNull(MasterCodeModules.normalize(" , "));
    }

    @Test
    void 모듈_코드_모양과_칸_길이를_넘으면_거절한다() {
        assertThrows(BusinessException.class, () -> MasterCodeModules.normalize("MCM,생산"));
        assertThrows(BusinessException.class, () -> MasterCodeModules.normalize("ABCDEFGHIJK"));
        String tooLong = IntStream.range(0, 21).mapToObj(i -> "M" + (100 + i)).collect(Collectors.joining(","));
        assertThrows(BusinessException.class, () -> MasterCodeModules.normalize(tooLong));
    }

    @Test
    void 포함_여부는_모듈_코드_전체로_견준다() {
        assertTrue(MasterCodeModules.contains("MCM,MPP", "MPP"));
        assertTrue(MasterCodeModules.contains("MCM,MPP", "mcm"));
        assertFalse(MasterCodeModules.contains("MCM,MPPX", "MPP"));
        assertFalse(MasterCodeModules.contains(null, "MPP"));
        assertFalse(MasterCodeModules.contains("MCM", null));
    }
}
