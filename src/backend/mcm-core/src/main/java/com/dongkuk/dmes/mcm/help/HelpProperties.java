package com.dongkuk.dmes.mcm.help;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 도움말 설정 — yml prefix {@code dmes.help}(설계 2026-12-04-help-docs §5.1·§5.2).
 *
 * <pre>{@code
 * dmes:
 *   help:
 *     dir:                        # 비우면 클래스패스 help/. 적으면 그 폴더에서 읽고 바뀐 파일을 다시 읽는다(로컬 개발용)
 *     score-test-questions: true  # 찾기에서 머리 정보 「시험 질문」 점수를 셀지(측정할 때 false)
 * }</pre>
 */
@ConfigurationProperties(prefix = "dmes.help")
public class HelpProperties {

    private String dir = "";

    private boolean scoreTestQuestions = true;

    public String getDir() { return dir; }
    public void setDir(String dir) { this.dir = dir == null ? "" : dir.trim(); }
    public boolean isScoreTestQuestions() { return scoreTestQuestions; }
    public void setScoreTestQuestions(boolean scoreTestQuestions) { this.scoreTestQuestions = scoreTestQuestions; }
}
