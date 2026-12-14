package com.dongkuk.dmes.mdm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

/**
 * V18 — MCM 화면 상수 코드 6개(IN_OUT_EMP_TP·RETIRE_RSN·SUSPEND_RSN·NOTICE_CTG·USE_YN·MODULE)를 마루 코드로 옮기고 보호한다(2026-12-15).
 *
 * <p>시험 하니스는 JVM 당 한 번 Flyway 로 V18 까지 적용하지만 클래스마다 표의 행을 지운다. 그래서 이 시험은
 * ① Flyway 이력에 V18 이 성공으로 남았는지, ② 클래스패스의 V18 파일 문장을 직접 실행한 결과, ③ 다시 실행해도 행이 늘지 않는지,
 * ④ 손으로 먼저 만든 코드 머리는 항목을 넣지 않고 보호만 하는지를 본다({@link MdmFxMasterSeedOraTest} 와 같은 방식).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK)
@ActiveProfiles("local")
class MdmMcmCodesSeedOraTest extends AbstractMdmSharedDbTest {

    private static final String PGM = "V18__mcm_codes_to_master_code";
    private static final String IDS = "('IN_OUT_EMP_TP', 'RETIRE_RSN', 'SUSPEND_RSN', 'NOTICE_CTG', 'USE_YN', 'MODULE')";

    private static List<String> dml;

    @Autowired
    JdbcTemplate jdbc;

    @BeforeAll
    static void readMigration() throws IOException {
        String sql = new ClassPathResource("db/migration/mdm/oracle/" + PGM + ".sql").getContentAsString(StandardCharsets.UTF_8);
        List<String> out = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        for (String line : sql.split("\\R")) {
            String trimmed = line.strip();
            if (current.isEmpty() && (trimmed.isEmpty() || trimmed.startsWith("--"))) {
                continue;
            }
            current.append(line).append('\n');
            if (trimmed.endsWith(";")) {
                String statement = current.toString().strip();
                out.add(statement.substring(0, statement.length() - 1));
                current.setLength(0);
            }
        }
        assertTrue(current.isEmpty(), "끝나지 않은 문장: " + current);
        dml = List.copyOf(out);
    }

    /** 앞 시험이 남긴 여섯 코드의 행을 지운다(외래 키 순서). */
    @BeforeEach
    void clearCodes() {
        jdbc.update("DELETE FROM TB_MDM_CODE_FIXED WHERE MARU_CODE_ID IN " + IDS);
        jdbc.update("DELETE FROM TB_MDM_CODE_CATE_ITEM WHERE MARU_CODE_ID IN " + IDS);
        jdbc.update("DELETE FROM TB_MDM_CODE_ITEM WHERE MARU_CODE_ID IN " + IDS);
        jdbc.update("DELETE FROM TB_MDM_CODE_CATE WHERE MARU_CODE_ID IN " + IDS);
        jdbc.update("DELETE FROM TB_MDM_CODE_VER WHERE MARU_CODE_ID IN " + IDS);
        jdbc.update("DELETE FROM TB_MDM_CODE WHERE MARU_CODE_ID IN " + IDS);
        jdbc.update("DELETE FROM TB_MDM_META_REV WHERE C_PGM_ID = ?", PGM);
    }

    private void applySeed() {
        dml.forEach(jdbc::execute);
    }

    private int count(String sql, Object... args) {
        Integer n = jdbc.queryForObject(sql, Integer.class, args);
        return n == null ? 0 : n;
    }

    private List<String> items(String codeId) {
        return jdbc.queryForList("SELECT CODE FROM TB_MDM_CODE_ITEM WHERE MARU_CODE_ID = ? ORDER BY SEQ", String.class, codeId);
    }

    private List<String> fixed(String codeId) {
        return jdbc.queryForList("SELECT CODE FROM TB_MDM_CODE_FIXED WHERE MARU_CODE_ID = ? ORDER BY CODE", String.class, codeId);
    }

    @Test
    void flyway_V18_이_성공으로_남았다() {
        assertEquals(1, count("SELECT COUNT(*) FROM \"flyway_schema_history\" WHERE \"version\" = '18' AND \"success\" = 1"));
    }

    @Test
    void 여섯_코드_머리는_보호_코드이고_길이가_DB_칸과_같다() {
        applySeed();

        Map<String, Integer> codeLen = Map.of("IN_OUT_EMP_TP", 1, "RETIRE_RSN", 20, "SUSPEND_RSN", 20,
                "NOTICE_CTG", 10, "USE_YN", 1, "MODULE", 10);
        for (Map.Entry<String, Integer> e : codeLen.entrySet()) {
            Map<String, Object> row = jdbc.queryForMap("SELECT * FROM TB_MDM_CODE WHERE MARU_CODE_ID = ?", e.getKey());
            assertEquals("INUSE", row.get("STATUS"), e.getKey());
            assertEquals("MDM", row.get("SOURCE_KIND"), e.getKey());
            assertEquals("Y", row.get("PROTECT_YN"), e.getKey());
            assertEquals(e.getValue(), ((Number) row.get("CODE_LEN")).intValue(), e.getKey());
        }
        assertEquals("배지 색", jdbc.queryForObject("SELECT ATTR01_NAME FROM TB_MDM_CODE WHERE MARU_CODE_ID = 'NOTICE_CTG'", String.class));
        assertEquals(6, count("SELECT COUNT(*) FROM TB_MDM_CODE_VER WHERE MARU_CODE_ID IN " + IDS
                + " AND VER = 1 AND STATUS = 'RELEASED' AND VER_KIND = 'MAJOR'"));
        assertEquals(6, count("SELECT COUNT(*) FROM TB_MDM_CODE_CATE WHERE MARU_CODE_ID IN " + IDS
                + " AND CATE_ID = 'BASE' AND DEF_KIND = 'REGEX' AND DEF_EXPR = '.*' AND DEF_TARGET = 'CODE'"));
        assertEquals(6, count("SELECT COUNT(*) FROM TB_MDM_META_REV WHERE C_PGM_ID = ? AND TARGET_TYPE = 'CODE' AND CHANGE_KIND = 'SAVE'", PGM));
    }

    @Test
    void 항목과_이름() {
        applySeed();

        assertEquals(List.of("I", "O"), items("IN_OUT_EMP_TP"));
        assertEquals(List.of("RESIGN", "CONTRACT_END", "TRANSFER", "ETC"), items("RETIRE_RSN"));
        assertEquals(List.of("BIZ_TRIP", "SEC_CHECK", "VENDOR_REQ", "ETC"), items("SUSPEND_RSN"));
        assertEquals(List.of("NORMAL", "MAINT", "URGENT"), items("NOTICE_CTG"));
        assertEquals(List.of("Y", "N"), items("USE_YN"));
        assertEquals(List.of("MCM", "MDM", "MPP", "MLS", "MQC", "MPN"), items("MODULE"));

        assertEquals("미사용", jdbc.queryForObject("SELECT NAME FROM TB_MDM_CODE_ITEM WHERE MARU_CODE_ID = 'USE_YN' AND CODE = 'N'", String.class));
        assertEquals("타 법인 전출", jdbc.queryForObject("SELECT NAME FROM TB_MDM_CODE_ITEM WHERE MARU_CODE_ID = 'RETIRE_RSN' AND CODE = 'TRANSFER'", String.class));
        assertEquals(List.of("neutral", "warning", "danger"),
                jdbc.queryForList("SELECT ATTR01 FROM TB_MDM_CODE_ITEM WHERE MARU_CODE_ID = 'NOTICE_CTG' ORDER BY SEQ", String.class));
        assertEquals(0, count("SELECT COUNT(*) FROM TB_MDM_CODE_ITEM WHERE MARU_CODE_ID IN " + IDS
                + " AND (FROM_VER <> 1 OR TO_VER <> 9999)"));
    }

    @Test
    void 고정_값() {
        applySeed();

        assertEquals(List.of("I", "O"), fixed("IN_OUT_EMP_TP"));
        assertEquals(List.of("ETC"), fixed("RETIRE_RSN"));
        assertEquals(List.of("ETC"), fixed("SUSPEND_RSN"));
        assertEquals(List.of("NORMAL", "URGENT"), fixed("NOTICE_CTG"));
        assertEquals(List.of("N", "Y"), fixed("USE_YN"));
        assertEquals(List.of("MCM", "MDM", "MLS", "MPN", "MPP", "MQC"), fixed("MODULE"));
    }

    @Test
    void 다시_적용해도_행이_늘지_않고_고친_이름을_되돌리지_않는다() {
        applySeed();
        jdbc.update("UPDATE TB_MDM_CODE_ITEM SET NAME = '긴급 공지' WHERE MARU_CODE_ID = 'NOTICE_CTG' AND CODE = 'URGENT'");

        applySeed();

        assertEquals(6, count("SELECT COUNT(*) FROM TB_MDM_CODE WHERE MARU_CODE_ID IN " + IDS));
        assertEquals(21, count("SELECT COUNT(*) FROM TB_MDM_CODE_ITEM WHERE MARU_CODE_ID IN " + IDS));
        assertEquals(14, count("SELECT COUNT(*) FROM TB_MDM_CODE_FIXED WHERE MARU_CODE_ID IN " + IDS));
        assertEquals(6, count("SELECT COUNT(*) FROM TB_MDM_META_REV WHERE C_PGM_ID = ?", PGM));
        assertEquals("긴급 공지", jdbc.queryForObject("SELECT NAME FROM TB_MDM_CODE_ITEM WHERE MARU_CODE_ID = 'NOTICE_CTG' AND CODE = 'URGENT'", String.class));
    }

    @Test
    void 손으로_만든_코드_머리는_항목을_넣지_않고_보호만_한다() {
        // 사용자가 MDM 화면에서 USE_YN 을 먼저 만들었다고 하자 — 버전·항목 없이 머리만, 보호 아님.
        jdbc.update("INSERT INTO TB_MDM_CODE (MARU_CODE_ID, MARU_CODE_NAME, STATUS, SOURCE_KIND, LVL_CNT, PROTECT_YN, LAST_CHG_SEQ, VER, "
                + "C_USR_ID, C_AT, U_USR_ID, U_AT) VALUES ('USE_YN', '사용 구분', 'CREATED', 'MDM', 0, 'N', 0, 0, "
                + "'tester', SYSTIMESTAMP, 'tester', SYSTIMESTAMP)");

        applySeed();

        Map<String, Object> row = jdbc.queryForMap("SELECT * FROM TB_MDM_CODE WHERE MARU_CODE_ID = 'USE_YN'");
        assertEquals("Y", row.get("PROTECT_YN"));
        assertEquals("사용 구분", row.get("MARU_CODE_NAME"));
        assertEquals("tester", row.get("C_USR_ID"));
        assertEquals(PGM, row.get("U_PGM_ID"));
        assertEquals(0, count("SELECT COUNT(*) FROM TB_MDM_CODE_VER WHERE MARU_CODE_ID = 'USE_YN'"));
        assertEquals(List.of(), items("USE_YN"));
        // 확정 버전에 살아 있는 값이 없으니 고정 값도 넣지 않는다. 캐시 기록도 이 파일이 만든 다섯 코드만이다.
        assertEquals(List.of(), fixed("USE_YN"));
        assertEquals(5, count("SELECT COUNT(*) FROM TB_MDM_META_REV WHERE C_PGM_ID = ?", PGM));
    }
}
