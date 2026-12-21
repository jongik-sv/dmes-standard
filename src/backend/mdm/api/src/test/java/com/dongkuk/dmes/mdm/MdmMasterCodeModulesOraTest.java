package com.dongkuk.dmes.mdm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

/**
 * V21 — 마스터 코드 사용 모듈 칸(TB_MDM_CODE.MODULE_CDS)과 처음 값(2026-12-15).
 *
 * <p>칸 순서는 {@link MdmColumnOrderOraTest} 가 모든 표를 함께 본다. 시험 하니스가 클래스마다 행을 지우므로 처음 값은 파일의
 * UPDATE 문장을 직접 실행해 본다({@link MdmMcmCodesSeedOraTest} 와 같은 까닭).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK)
@ActiveProfiles("local")
class MdmMasterCodeModulesOraTest extends AbstractMdmSharedDbTest {

    private static final String PGM = "V21__master_code_modules";
    private static final String IDS = "('DEPT', 'USE_YN', 'ZZ_OTHER')";

    private static String update;

    @Autowired
    JdbcTemplate jdbc;

    @BeforeAll
    static void readMigration() throws IOException {
        String sql = new ClassPathResource("db/migration/mdm/oracle/" + PGM + ".sql").getContentAsString(StandardCharsets.UTF_8);
        int from = sql.indexOf("\nUPDATE TB_MDM_CODE\n");
        assertTrue(from > 0, "UPDATE 문장이 없다");
        update = sql.substring(from, sql.indexOf(';', from)).strip();
    }

    @BeforeEach
    void clearCodes() {
        jdbc.update("DELETE FROM TB_MDM_CODE WHERE MARU_CODE_ID IN " + IDS);
    }

    private void insert(String id, String moduleCds) {
        jdbc.update("INSERT INTO TB_MDM_CODE (MARU_CODE_ID, MARU_CODE_NAME, STATUS, SOURCE_KIND, LVL_CNT, PROTECT_YN, MODULE_CDS, "
                + "LAST_CHG_SEQ, VER, C_USR_ID, C_AT, U_USR_ID, U_AT) VALUES (?, ?, 'CREATED', 'MDM', 0, 'N', ?, 0, 0, "
                + "'tester', SYSTIMESTAMP, 'tester', SYSTIMESTAMP)", id, id, moduleCds);
    }

    private String modules(String id) {
        return jdbc.queryForObject("SELECT MODULE_CDS FROM TB_MDM_CODE WHERE MARU_CODE_ID = ?", String.class, id);
    }

    @Test
    void flyway_V21_이_성공으로_남았다() {
        assertEquals(1, jdbc.queryForObject(
                "SELECT COUNT(*) FROM \"flyway_schema_history\" WHERE \"version\" = '21' AND \"success\" = 1", Integer.class));
    }

    @Test
    void MCM_코드만_채우고_이미_지정한_값과_다른_코드는_두고_다시_실행해도_같다() {
        insert("DEPT", null);
        insert("USE_YN", "MCM,MPP");
        insert("ZZ_OTHER", null);

        assertEquals(1, jdbc.update(update));
        assertEquals("MCM", modules("DEPT"));
        assertEquals("MCM,MPP", modules("USE_YN"));
        assertNull(modules("ZZ_OTHER"));

        assertEquals(0, jdbc.update(update), "다시 실행하면 바뀌는 행이 없다");
    }
}
