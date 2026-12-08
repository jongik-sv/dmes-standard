package com.dongkuk.dmes.mcm.ai.panel.service;

import java.sql.Timestamp;
import java.sql.Types;
import javax.sql.DataSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** {@link AiFeedbackStore} 의 JDBC 구현 — 기본 DataSource(MCMAPUSER) 에 넣는다. 감사 칸은 사용자·시각·서비스(aiPanel)·화면 ID 로 채운다. */
@Component
public class JdbcAiFeedbackStore implements AiFeedbackStore {

    private static final String SVC_ID = "aiPanel";
    private static final String INSERT = """
            INSERT INTO TB_MCM_AI_FEEDBACK
                   (FEEDBACK_ID, USER_ID, SCORE, SOURCE, PAGE_ID, TURN_ID, MODEL_NM, QUESTION, COMMENT_TXT, CONV_JSON,
                    C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """;
    private static final int[] TYPES = {Types.VARCHAR, Types.VARCHAR, Types.INTEGER, Types.VARCHAR, Types.VARCHAR, Types.VARCHAR,
            Types.VARCHAR, Types.VARCHAR, Types.VARCHAR, Types.CLOB, Types.VARCHAR, Types.TIMESTAMP, Types.VARCHAR, Types.VARCHAR,
            Types.VARCHAR, Types.TIMESTAMP, Types.VARCHAR, Types.VARCHAR};

    private final JdbcTemplate jdbc;

    public JdbcAiFeedbackStore(DataSource dataSource) {
        this.jdbc = new JdbcTemplate(dataSource);
    }

    @Override
    public void insert(Row r) {
        // null 바인드는 형을 명시한다(JobDefStore 와 같은 이유 — Oracle 드라이버가 형 없는 null 에서 죽는다).
        Timestamp at = Timestamp.valueOf(r.at());
        String pgm = r.pageId() == null ? SVC_ID : r.pageId();
        jdbc.update(INSERT, new Object[]{r.feedbackId(), r.userId(), r.score(), r.source(), r.pageId(), r.turnId(), r.modelNm(),
                r.question(), r.commentTxt(), r.convJson(), r.userId(), at, SVC_ID, pgm, r.userId(), at, SVC_ID, pgm}, TYPES);
    }
}
