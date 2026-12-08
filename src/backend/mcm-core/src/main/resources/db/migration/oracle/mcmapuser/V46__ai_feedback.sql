-- ============================================================
-- V46: AI 도우미 만족도 표(TB_MCM_AI_FEEDBACK)
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
--
-- 배경 (사용자 결정 2026-12-08, 설계 docs/superpowers/specs/2026-12-08-ai-feedback-design.md):
--   - AI 도우미가 일을 한 답 가운데 가끔(설정 비율, 기본 5번에 1번꼴·한 대화 한 번) 만족도 1~5 를 받는다(5 가 가장 좋음).
--   - 점수는 모두 남긴다(통계). 1~3 점이면 대화 전체(CONV_JSON: 보인 대화 + AI 가 부른 도구·코드·결과)도 남겨 문제를 분석한다.
--   - 사용자는 묻지 않아도 아무 답에서나 「의견」으로 점수를 줄 수 있다(SOURCE='USER'). 물어서 받은 점수는 SOURCE='ASKED'.
--   - 4~5 점은 CONV_JSON 을 비운다. 사용자가 점수를 누르지 않으면 아무것도 남기지 않는다.
--   - 보관 기간은 정하지 않았다(자동 삭제 없음). 정해지면 정리 작업을 따로 둔다.
--   - 넣기만 하는 표라 엔티티·VER 이 없다. 감사 칸은 다른 MCM 표와 같게 둔다.
create table TB_MCM_AI_FEEDBACK (
    FEEDBACK_ID varchar2(36 char) not null,
    USER_ID varchar2(50 char) not null,
    SCORE number(1,0) not null,
    SOURCE varchar2(10 char) not null,
    PAGE_ID varchar2(200 char),
    TURN_ID varchar2(64 char),
    MODEL_NM varchar2(200 char),
    QUESTION varchar2(2000 char),
    COMMENT_TXT varchar2(500 char),
    CONV_JSON clob,
    C_USR_ID varchar2(100 char),
    C_AT timestamp(6),
    C_SVC_ID varchar2(100 char),
    C_PGM_ID varchar2(100 char),
    U_USR_ID varchar2(100 char),
    U_AT timestamp(6),
    U_SVC_ID varchar2(100 char),
    U_PGM_ID varchar2(100 char),
    constraint PK_TB_MCM_AI_FEEDBACK primary key (FEEDBACK_ID),
    constraint CK_TB_MCM_AI_FEEDBACK_SCORE check (SCORE between 1 and 5),
    constraint CK_TB_MCM_AI_FEEDBACK_SOURCE check (SOURCE in ('ASKED','USER'))
);
create index IX_TB_MCM_AI_FEEDBACK_01 on TB_MCM_AI_FEEDBACK (C_AT);
create index IX_TB_MCM_AI_FEEDBACK_02 on TB_MCM_AI_FEEDBACK (SCORE, C_AT);

COMMENT ON TABLE TB_MCM_AI_FEEDBACK IS 'AI 도우미 만족도(1~5, 1~3 점은 대화 전체 보관)';
COMMENT ON COLUMN TB_MCM_AI_FEEDBACK.FEEDBACK_ID IS '만족도 ID(UUID)';
COMMENT ON COLUMN TB_MCM_AI_FEEDBACK.USER_ID IS '점수를 준 사용자 ID(인증 컨텍스트)';
COMMENT ON COLUMN TB_MCM_AI_FEEDBACK.SCORE IS '만족도 1~5(5 가 가장 좋음)';
COMMENT ON COLUMN TB_MCM_AI_FEEDBACK.SOURCE IS '받은 경로(ASKED=가끔 물어서, USER=사용자가 「의견」을 눌러서)';
COMMENT ON COLUMN TB_MCM_AI_FEEDBACK.PAGE_ID IS '질문할 때 대상 화면 pageId';
COMMENT ON COLUMN TB_MCM_AI_FEEDBACK.TURN_ID IS '점수를 준 답의 질문 ID(로그 turnId 와 같음)';
COMMENT ON COLUMN TB_MCM_AI_FEEDBACK.MODEL_NM IS 'AI 모델 이름';
COMMENT ON COLUMN TB_MCM_AI_FEEDBACK.QUESTION IS '그 답을 낸 질문(앞 2000자)';
COMMENT ON COLUMN TB_MCM_AI_FEEDBACK.COMMENT_TXT IS '아쉬운 점(1~3 점, 선택)';
COMMENT ON COLUMN TB_MCM_AI_FEEDBACK.CONV_JSON IS '대화 전체 JSON(1~3 점만): 보인 대화 + AI 도구 호출·코드·결과';
