package com.dongkuk.dmes.mdm.common.mastercode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.mdm.contract.common.MdmCheckIssue;
import com.dongkuk.dmes.mdm.contract.common.MdmErrorCode;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** V16 보호 코드·고정 값 순수 규칙. */
class MasterCodeProtectionTest {

    @Test
    void 빠진_고정_값만_입력_순서대로_돌려준다() {
        assertEquals(List.of("URGENT", "N"), MasterCodeProtection.missingFixed(List.of("URGENT", "Y", "N"), Set.of("Y", "I")));
        assertEquals(List.of(), MasterCodeProtection.missingFixed(List.of(), Set.of("Y")));
        assertEquals(List.of(), MasterCodeProtection.missingFixed(null, Set.of()));
        assertEquals(List.of(), MasterCodeProtection.missingFixed(List.of("Y"), Set.of("Y")));
    }

    @Test
    void 빠진_고정_값마다_FIXED_CODE_REMOVED_이슈_한_건() {
        List<MdmCheckIssue> issues = MasterCodeProtection.fixedIssues(List.of("A", "B"), List.of("B"));
        assertEquals(1, issues.size());
        MdmCheckIssue issue = issues.get(0);
        assertEquals(MasterCodeItemIssueCode.FIXED_CODE_REMOVED.name(), issue.code());
        assertEquals("A", issue.itemKey());
        assertEquals("code", issue.field());
        assertEquals(MasterCodeProtection.FIXED_REMOVED, issue.message());
    }

    @Test
    void 보호_거부는_MDM009_와_문구를_싣는다() {
        BusinessException e = MasterCodeProtection.rejected(MasterCodeProtection.DELETE_REJECTED);
        assertEquals(MdmErrorCode.TRANSITION_NOT_ALLOWED.code(), e.getErrors().get(0).code());
        assertTrue(e.getMessage().endsWith(MasterCodeProtection.DELETE_REJECTED), e.getMessage());
    }
}
