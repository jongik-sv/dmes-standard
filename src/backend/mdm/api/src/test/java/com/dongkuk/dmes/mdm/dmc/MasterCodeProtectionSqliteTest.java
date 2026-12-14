package com.dongkuk.dmes.mdm.dmc;

import static com.dongkuk.dmes.mdm.dmc.MasterCodeSeeds.OPEN;
import static com.dongkuk.dmes.mdm.dmc.MasterCodeSeeds.OPEN_END;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.security.context.UserContextHolder;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeFixtures;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeProtection;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeTestConfig;
import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import com.dongkuk.dmes.mdm.contract.common.MdmErrorCode;
import com.dongkuk.dmes.mdm.contract.security.MdmRoles;
import com.dongkuk.dmes.mdm.dma.DmaTestSupport.MutableCurrentUser;
import com.dongkuk.dmes.mdm.dmc.codeConfirm.dto.CodeConfirmRequest;
import com.dongkuk.dmes.mdm.dmc.codeConfirm.dto.CodeConfirmValidateRequest;
import com.dongkuk.dmes.mdm.dmc.codeConfirm.dto.CodeConfirmViewRequest;
import com.dongkuk.dmes.mdm.dmc.codeConfirm.service.CodeConfirmService;
import com.dongkuk.dmes.mdm.dmc.codeEdit.dto.CodeDeprecateRequest;
import com.dongkuk.dmes.mdm.dmc.codeEdit.dto.CodeDraftRequest;
import com.dongkuk.dmes.mdm.dmc.codeEdit.dto.CodeEditView;
import com.dongkuk.dmes.mdm.dmc.codeEdit.dto.CodeEditViewRequest;
import com.dongkuk.dmes.mdm.dmc.codeEdit.dto.CodeVersionRow;
import com.dongkuk.dmes.mdm.dmc.codeEdit.service.CodeEditService;
import com.dongkuk.dmes.mdm.dmc.codeItemEdit.dto.CodeItemRevertRequest;
import com.dongkuk.dmes.mdm.dmc.codeItemEdit.dto.CodeItemSaveRequest;
import com.dongkuk.dmes.mdm.dmc.codeItemEdit.dto.CodeItemViewRequest;
import com.dongkuk.dmes.mdm.dmc.codeItemEdit.service.CodeItemEditService;
import com.dongkuk.dmes.mdm.dmc.codeMng.dto.CodeMngRow;
import com.dongkuk.dmes.mdm.dmc.codeMng.dto.CodeMngSearchRequest;
import com.dongkuk.dmes.mdm.dmc.codeMng.service.CodeMngService;
import com.dongkuk.oasis.audit.AuditHolder;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * V16 보호 코드·고정 값(2026-12-14 사용자 결정) — 업무 모듈이 쓰는 마루 코드를 화면에서 지우거나 끝내지 못하게 하는 서버 가드.
 *
 * <ul>
 *   <li>P: 보호 코드(PROTECT_YN = 'Y')는 삭제·폐기·하나뿐인 확정 버전의 확정 취소를 거부한다. 화면 플래그도 끈다.</li>
 *   <li>F: 고정 값(TB_MDM_CODE_FIXED)은 코드 편집 저장·되돌리기에서 뺄 수 없고, 확정 검사 9항이 한 번 더 막는다. 이름은 바꿀 수 있다.</li>
 * </ul>
 *
 * <p>시계는 {@link MasterCodeTestConfig#SAMPLE_DAY}(2026-09-03)다. 기본 시드 {@code PCD}: 1.000 RELEASED(2026-01-01 적용, 행 A·B),
 * 고정 값 A.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK)
@ActiveProfiles("local")
@Import(MasterCodeTestConfig.class)
class MasterCodeProtectionSqliteTest extends AbstractMdmSharedDbTest {

    private static final String ID = "PCD";
    private static final String PAST = "2026-01-01 00:00:00";
    private static final String FUTURE = "2099-01-01 00:00:00";

    @Autowired
    CodeEditService codeEditService;
    @Autowired
    CodeItemEditService codeItemEditService;
    @Autowired
    CodeConfirmService codeConfirmService;
    @Autowired
    CodeMngService codeMngService;
    @Autowired
    MutableCurrentUser currentUser;
    @Autowired
    DataSource dataSource;
    @Autowired
    PlatformTransactionManager transactionManager;

    private JdbcTemplate jdbc;
    private TransactionTemplate tx;
    private MasterCodeFixtures fx;

    @BeforeEach
    void setUp() {
        jdbc = new JdbcTemplate(dataSource);
        tx = new TransactionTemplate(transactionManager);
        fx = new MasterCodeFixtures(jdbc);
        fx.clear();
        currentUser.set("kim", Set.of(MdmRoles.STEWARD));
        AuditHolder.remove();
        UserContextHolder.clear();
    }

    /** 1.000 RELEASED(과거 적용) 행 A·B, BASE. */
    private void seedReleased() {
        fx.seedCode(ID, "보호 시험", "MDM", 0);
        fx.seedVersion(ID, "1.000", "RELEASED", "kim", PAST, OPEN_END, 0);
        fx.seedItem(ID, "A", "1.000", OPEN, "에이", null, 1, null);
        fx.seedItem(ID, "B", "1.000", OPEN, "비", null, 2, null);
        fx.seedCate(ID, "BASE", "1.000", OPEN, "전체", "REGEX", ".*", "CODE");
    }

    // ── P 보호 코드 ──

    @Test
    void P1_보호_코드는_폐기를_거부하고_플래그를_끈다() {
        seedReleased();
        fx.protect(ID);

        CodeEditView view = codeEditService.view(viewReq());
        assertTrue(view.getFlags().isProtectedCode());
        assertTrue(view.getHeader().isProtectedCode());
        assertFalse(view.getFlags().isCanDeprecate(), "보호 코드는 [폐기] 를 그리지 않는다");

        BusinessException e = assertMdm(MdmErrorCode.TRANSITION_NOT_ALLOWED, () -> tx.execute(s -> codeEditService.deprecate(deprecateReq())));
        assertTrue(e.getMessage().contains(MasterCodeProtection.DEPRECATE_REJECTED), e.getMessage());
        assertEquals("INUSE", jdbc.queryForObject("SELECT STATUS FROM TB_MDM_CODE WHERE MARU_CODE_ID = ?", String.class, ID));

        jdbc.update("UPDATE TB_MDM_CODE SET PROTECT_YN = 'N' WHERE MARU_CODE_ID = ?", ID);
        assertTrue(codeEditService.view(viewReq()).getFlags().isCanDeprecate(), "보호를 풀면 폐기할 수 있다(대조)");
    }

    @Test
    void P2_확정된_적_없는_보호_코드도_삭제를_거부한다() {
        fx.seedCode(ID, "보호 시험", "MDM", 0);
        fx.seedVersion(ID, "1.000", "DRAFT", "kim", null, null, 0);
        fx.protect(ID);

        CodeEditView view = codeEditService.view(viewReq());
        assertTrue(view.getFlags().isNeverReleased());
        assertFalse(view.getFlags().isCanDeleteCode(), "보호 코드는 [삭제] 를 그리지 않는다");

        CodeDraftRequest r = new CodeDraftRequest();
        r.setMaruCodeId(ID);
        r.setTarget(CodeDraftRequest.TARGET_CODE);
        r.setAuditVer(0L);
        BusinessException e = assertMdm(MdmErrorCode.TRANSITION_NOT_ALLOWED, () -> tx.execute(s -> codeEditService.delete(r)));
        assertTrue(e.getMessage().contains(MasterCodeProtection.DELETE_REJECTED), e.getMessage());
        assertEquals(1, count("TB_MDM_CODE"));
    }

    @Test
    void P3_보호_코드의_하나뿐인_확정_버전은_확정_취소를_거부한다() {
        fx.seedCode(ID, "보호 시험", "MDM", 0);
        fx.seedVersion(ID, "1.000", "RELEASED", "kim", FUTURE, OPEN_END, 2);
        fx.seedItem(ID, "A", "1.000", OPEN, "에이", null, 1, null);
        fx.seedCate(ID, "BASE", "1.000", OPEN, "전체", "REGEX", ".*", "CODE");
        fx.protect(ID);

        assertFalse(versionRow("1.000").isCancelConfirmable(), "하나뿐인 확정 버전은 [확정 취소] 를 그리지 않는다");
        BusinessException e = assertMdm(MdmErrorCode.TRANSITION_NOT_ALLOWED,
                () -> tx.execute(s -> codeEditService.delete(cancelReq("1.000", 2L))));
        assertTrue(e.getMessage().contains(MasterCodeProtection.CANCEL_REJECTED), e.getMessage());
        assertEquals("RELEASED", verStatus("1.000"), "거부하면 취소 전체가 되돌아간다");

        jdbc.update("UPDATE TB_MDM_CODE SET PROTECT_YN = 'N' WHERE MARU_CODE_ID = ?", ID);
        assertTrue(versionRow("1.000").isCancelConfirmable(), "보호가 아니면 취소할 수 있다(대조)");
        tx.execute(s -> codeEditService.delete(cancelReq("1.000", 2L)));
        assertEquals("DRAFT", verStatus("1.000"));
    }

    @Test
    void P4_적용_중인_버전이_남으면_보호_코드도_뒤_버전을_확정_취소할_수_있다() {
        seedReleased();
        jdbc.update("UPDATE TB_MDM_CODE_VER SET APPLY_TO = TIMESTAMP '2099-01-01 00:00:00' WHERE MARU_CODE_ID = ?", ID);
        fx.seedVersion(ID, "1.001", "RELEASED", "kim", FUTURE, OPEN_END, 2);
        fx.protect(ID);

        assertTrue(versionRow("1.001").isCancelConfirmable());
        tx.execute(s -> codeEditService.delete(cancelReq("1.001", 2L)));
        assertEquals("DRAFT", verStatus("1.001"));
        assertEquals("RELEASED", verStatus("1.000"), "직전 버전 구간이 다시 열린다");
    }

    @Test
    void P5_목록_행과_확정_화면_머리에_보호_표시와_고정_값을_싣는다() {
        seedReleased();
        fx.seedCode("OTHER", "보통 코드", "MDM", 0);
        fx.protect(ID);
        fx.fixed(ID, "A");

        Map<String, Boolean> flags = new LinkedHashMap<>();
        for (CodeMngRow row : codeMngService.search(new CodeMngSearchRequest()).getRows()) {
            flags.put(row.getMaruCodeId(), row.isProtectedCode());
        }
        assertEquals(Map.of("OTHER", false, ID, true), flags);
        assertEquals(List.of("A"), codeEditService.view(viewReq()).getHeader().getFixedCodes());
    }

    // ── F 고정 값 ──

    /** 1.000 RELEASED(A·B) + 1.001 DRAFT(kim, rv 3), 고정 값 A. */
    private void seedDraftWithFixedA() {
        seedReleased();
        fx.seedVersion(ID, "1.001", "DRAFT", "kim", null, null, 3);
        fx.fixed(ID, "A");
    }

    @Test
    void F1_고정_값을_빼는_저장은_거부하고_이름_바꾸기와_다른_값_빼기는_받는다() {
        seedDraftWithFixedA();

        BusinessException e = assertMdm(MdmErrorCode.CODE_SAVE_REJECTED,
                () -> codeItemEditService.save(saveReq(3L), List.of(deleted("A")), List.of(), List.of()));
        assertEquals("FIXED_CODE_REMOVED", e.getErrors().get(1).code(), e.getMessage());
        assertEquals(3L, fx.rowVersion(ID, "1.001"), "거부된 저장은 ROW_VERSION 을 건드리지 않는다");

        Map<String, Object> validated = codeItemEditService.validate(saveReq(null), List.of(deleted("A")), List.of(), List.of());
        assertEquals(List.of("FIXED_CODE_REMOVED"), codes(validated.get("issues")));

        codeItemEditService.save(saveReq(3L), List.of(changed("A", "새 에이"), deleted("B")), List.of(), List.of());
        assertEquals(4L, fx.rowVersion(ID, "1.001"));
    }

    @Test
    void F2_조회_행에_고정_표시와_머리에_고정_값을_싣는다() {
        seedDraftWithFixedA();
        fx.protect(ID);

        CodeItemViewRequest r = new CodeItemViewRequest();
        r.setMaruCodeId(ID);
        r.setVer("1.001");
        Map<String, Object> view = codeItemEditService.view(r);
        @SuppressWarnings("unchecked")
        Map<String, Object> header = (Map<String, Object>) view.get("header");
        assertEquals(true, header.get("protectedCode"));
        assertEquals(List.of("A"), header.get("fixedCodes"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) view.get("rows");
        Map<String, Object> fixedByCode = new LinkedHashMap<>();
        rows.forEach(m -> fixedByCode.put((String) m.get("code"), m.get("fixed")));
        assertEquals(Map.of("A", true, "B", false), fixedByCode);
    }

    @Test
    void F3_이_DRAFT_에서_넣은_고정_값_행은_되돌리기로_빼지_못한다() {
        seedReleased();
        fx.seedVersion(ID, "1.001", "DRAFT", "kim", null, null, 3);
        fx.seedItem(ID, "N", "1.001", OPEN, "새 값", null, 3, null);
        fx.fixed(ID, "N");

        CodeItemRevertRequest r = new CodeItemRevertRequest();
        r.setMaruCodeId(ID);
        r.setVer("1.001");
        r.setRowVersion(3L);
        r.setCode("N");
        BusinessException e = assertMdm(MdmErrorCode.CODE_SAVE_REJECTED, () -> tx.execute(s -> codeItemEditService.revert(r)));
        assertEquals("FIXED_CODE_REMOVED", e.getErrors().get(1).code(), e.getMessage());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_CODE_ITEM WHERE MARU_CODE_ID = ? AND CODE = 'N'",
                Integer.class, ID), "거부하면 되돌리기 쓰기도 되돌아간다");
    }

    @Test
    void F4_확정_검사_9항이_빠진_고정_값을_거부한다() {
        seedReleased();
        fx.seedVersion(ID, "1.001", "DRAFT", "kim", null, null, 3);
        // V16 전에 만든 DRAFT 처럼 고정 값 B 가 이미 닫혀 있다(저장 검사를 거치지 않은 행)
        jdbc.update("UPDATE TB_MDM_CODE_ITEM SET TO_VER = 1.001 WHERE MARU_CODE_ID = ? AND CODE = 'B'", ID);
        fx.fixed(ID, "B");
        fx.protect(ID);

        CodeConfirmViewRequest cv = new CodeConfirmViewRequest();
        cv.setMaruCodeId(ID);
        cv.setVer("1.001");
        @SuppressWarnings("unchecked")
        Map<String, Object> confirmHeader = (Map<String, Object>) codeConfirmService.view(cv).get("header");
        assertEquals(true, confirmHeader.get("protectedCode"), "확정 화면 「보호」 배지");
        assertEquals(List.of("B"), confirmHeader.get("fixedCodes"));

        CodeConfirmValidateRequest v = new CodeConfirmValidateRequest();
        v.setMaruCodeId(ID);
        v.setVer("1.001");
        v.setApplyFrom("2026-10-01 00:00:00");
        Map<String, Object> checked = tx.execute(s -> codeConfirmService.validate(v));
        assertTrue(((Number) checked.get("rejectedCount")).intValue() >= 1);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) checked.get("rows");
        Map<String, Object> nine = rows.stream().filter(m -> "9".equals(m.get("no"))).findFirst().orElseThrow();
        assertEquals("REJECTED", nine.get("status"));

        CodeConfirmRequest c = new CodeConfirmRequest();
        c.setMaruCodeId(ID);
        c.setVer("1.001");
        c.setRowVersion(3L);
        c.setApplyFrom("2026-10-01 00:00:00");
        c.setWarningsAcknowledged(true);
        assertMdm(MdmErrorCode.CONFIRM_CHECK_FAILED, () -> tx.execute(s -> codeConfirmService.confirm(c)));
        assertEquals("DRAFT", verStatus("1.001"));
    }

    // ── 도우미 ──

    private static BusinessException assertMdm(MdmErrorCode expected, Supplier<?> call) {
        BusinessException e = assertThrows(BusinessException.class, call::get);
        assertEquals(expected.code(), e.getErrors().get(0).code(), e.getMessage());
        assertTrue(e.getMessage().startsWith(expected.defaultMessage()), e.getMessage());
        return e;
    }

    private CodeEditViewRequest viewReq() {
        CodeEditViewRequest r = new CodeEditViewRequest();
        r.setMaruCodeId(ID);
        return r;
    }

    private CodeDeprecateRequest deprecateReq() {
        CodeDeprecateRequest r = new CodeDeprecateRequest();
        r.setMaruCodeId(ID);
        r.setAuditVer(0L);
        return r;
    }

    private CodeDraftRequest cancelReq(String ver, long rowVersion) {
        CodeDraftRequest r = new CodeDraftRequest();
        r.setMaruCodeId(ID);
        r.setVer(ver);
        r.setRowVersion(rowVersion);
        r.setTarget(CodeDraftRequest.TARGET_CONFIRM);
        return r;
    }

    private CodeVersionRow versionRow(String ver) {
        return codeEditService.view(viewReq()).getVersions().stream().filter(v -> v.getVer().equals(ver)).findFirst()
                .orElseThrow();
    }

    private CodeItemSaveRequest saveReq(Long rowVersion) {
        CodeItemSaveRequest r = new CodeItemSaveRequest();
        r.setMaruCodeId(ID);
        r.setVer("1.001");
        r.setRowVersion(rowVersion);
        return r;
    }

    private static Map<String, Object> deleted(String code) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("rowStatus", "DELETED");
        m.put("code", code);
        return m;
    }

    private static Map<String, Object> changed(String code, String name) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("rowStatus", "CHANGED");
        m.put("code", code);
        m.put("name", name);
        m.put("seq", 1);
        return m;
    }

    @SuppressWarnings("unchecked")
    private static List<String> codes(Object issues) {
        return ((List<Map<String, Object>>) issues).stream().map(m -> (String) m.get("code")).toList();
    }

    private String verStatus(String ver) {
        return jdbc.queryForObject("SELECT STATUS FROM TB_MDM_CODE_VER WHERE MARU_CODE_ID = ? AND VER = ?", String.class,
                ID, new java.math.BigDecimal(ver));
    }

    private int count(String table) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + table + " WHERE MARU_CODE_ID = ?", Integer.class, ID);
    }
}
