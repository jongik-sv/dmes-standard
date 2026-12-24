-- ============================================================
-- V64: AI 예약 — AI 가 구성하는 보고서(기본 프롬프트·추가 프롬프트·구성), 동작 draft
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
-- 설계: docs/superpowers/specs/2026-12-23-ai-scheduled-tasks-design.md §12
--
-- 배경 (사용자 결정 2026-12-23):
--   정해진 양식의 조회 자료가 아니라, 요청에 맞게 AI 가 자료를 고르고 가공해 엑셀·PPT 보고서를 만든다.
--   등록할 때 AI 가 기본 프롬프트와 구성(조회문·쪽·차트)을 만들고, 사용자가 프롬프트를 고치거나 더할 수 있다.
--   실행할 때는 저장된 구성으로 서버가 조회하고 값을 채운다. 양식 RPT_ID='AI_DOC' 인 예약만 세 칸을 쓴다.
--
-- 롤백: alter table TB_MCM_AGENT_JOB drop (PROMPT_TXT, ADD_PROMPT_TXT, PLAN_JSON);
-- ============================================================

alter table TB_MCM_AGENT_JOB add (
    PROMPT_TXT clob,
    ADD_PROMPT_TXT varchar2(2000 char),
    PLAN_JSON clob
);

-- 칸 순서 — REQ_TXT 뒤, VER·감사 앞(V45 와 같은 방식: 뒤 칸을 감췄다 다시 보이게 한다).
alter table TB_MCM_AGENT_JOB modify (VER invisible, C_USR_ID invisible, C_AT invisible, C_SVC_ID invisible, C_PGM_ID invisible, U_USR_ID invisible, U_AT invisible, U_SVC_ID invisible, U_PGM_ID invisible);
alter table TB_MCM_AGENT_JOB modify (VER visible);
alter table TB_MCM_AGENT_JOB modify (C_USR_ID visible);
alter table TB_MCM_AGENT_JOB modify (C_AT visible);
alter table TB_MCM_AGENT_JOB modify (C_SVC_ID visible);
alter table TB_MCM_AGENT_JOB modify (C_PGM_ID visible);
alter table TB_MCM_AGENT_JOB modify (U_USR_ID visible);
alter table TB_MCM_AGENT_JOB modify (U_AT visible);
alter table TB_MCM_AGENT_JOB modify (U_SVC_ID visible);
alter table TB_MCM_AGENT_JOB modify (U_PGM_ID visible);

COMMENT ON COLUMN TB_MCM_AGENT_JOB.PROMPT_TXT IS 'AI 가 구성하는 보고서의 기본 프롬프트(AI 가 쓰고 사용자가 고친다)';
COMMENT ON COLUMN TB_MCM_AGENT_JOB.ADD_PROMPT_TXT IS '추가 프롬프트(사용자 입력)';
COMMENT ON COLUMN TB_MCM_AGENT_JOB.PLAN_JSON IS '보고서 구성(JSON: 조회문·쪽·차트). 자료의 값은 없다';

-- 오브젝트 허용 값에 draft 를 더한다. 새 DB 는 시더(ObjPermCatalog)가 넣으므로 행이 없을 수 있다.
UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',draft',
       U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_SVC_ID = 'V64', U_PGM_ID = 'V64'
 WHERE OBJECT_ID = 'aiAgentJob'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || BTN_PERM || ',', ',draft,') = 0;
COMMIT;
