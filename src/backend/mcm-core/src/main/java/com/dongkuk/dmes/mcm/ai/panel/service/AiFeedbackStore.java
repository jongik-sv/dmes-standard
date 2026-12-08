package com.dongkuk.dmes.mcm.ai.panel.service;

import java.time.LocalDateTime;

/** AI 도우미 만족도 한 건을 남긴다(TB_MCM_AI_FEEDBACK, 설계 2026-12-08-ai-feedback). 넣기만 한다. */
public interface AiFeedbackStore {

    void insert(Row row);

    /** 넣을 한 행. commentTxt·convJson 은 1~3 점일 때만 값이 있다. */
    record Row(String feedbackId, String userId, int score, String source, String pageId, String turnId, String modelNm,
               String question, String commentTxt, String convJson, LocalDateTime at) {}
}
