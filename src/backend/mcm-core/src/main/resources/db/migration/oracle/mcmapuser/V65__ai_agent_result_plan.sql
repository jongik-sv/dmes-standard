-- ============================================================
-- V65: AI 예약 — 결과에 그때 쓴 요청·프롬프트·구성을 함께 저장, 담당자 변경 동작(ownerSearch·changeOwner)
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
-- 설계: docs/superpowers/specs/2026-12-23-ai-scheduled-tasks-design.md §12
--
-- 배경 (사용자 결정 2026-12-23):
--   한 번만 실행해 결과를 확인한 뒤, 괜찮으면 같은 내용을 반복 예약으로 등록한다.
--   예약은 실행한 뒤에 바뀌거나 지워질 수 있으므로, 사용자가 본 결과를 만든 구성을 결과에 남긴다.
--   앞서 만든 결과는 비어 있다(그 결과에서 등록할 때는 예약의 지금 구성을 쓴다).
--   업무 인수인계 때 예약의 담당자를 바꿀 수 있게 한다.
--
-- 롤백: alter table TB_MCM_AGENT_RESULT drop (REQ_TXT, PROMPT_TXT, ADD_PROMPT_TXT, PLAN_JSON);
-- ============================================================

alter table TB_MCM_AGENT_RESULT add (
    REQ_TXT varchar2(500 char),
    PROMPT_TXT clob,
    ADD_PROMPT_TXT varchar2(2000 char),
    PLAN_JSON clob
);

-- 칸 순서 — MODEL_NM 뒤, VER·감사 앞(V64 와 같은 방식).
alter table TB_MCM_AGENT_RESULT modify (VER invisible, C_USR_ID invisible, C_AT invisible, C_SVC_ID invisible, C_PGM_ID invisible, U_USR_ID invisible, U_AT invisible, U_SVC_ID invisible, U_PGM_ID invisible);
alter table TB_MCM_AGENT_RESULT modify (VER visible);
alter table TB_MCM_AGENT_RESULT modify (C_USR_ID visible);
alter table TB_MCM_AGENT_RESULT modify (C_AT visible);
alter table TB_MCM_AGENT_RESULT modify (C_SVC_ID visible);
alter table TB_MCM_AGENT_RESULT modify (C_PGM_ID visible);
alter table TB_MCM_AGENT_RESULT modify (U_USR_ID visible);
alter table TB_MCM_AGENT_RESULT modify (U_AT visible);
alter table TB_MCM_AGENT_RESULT modify (U_SVC_ID visible);
alter table TB_MCM_AGENT_RESULT modify (U_PGM_ID visible);

COMMENT ON COLUMN TB_MCM_AGENT_RESULT.REQ_TXT IS '이 결과를 만든 요청(AI 가 구성한 보고서)';
COMMENT ON COLUMN TB_MCM_AGENT_RESULT.PROMPT_TXT IS '이 결과를 만든 기본 프롬프트';
COMMENT ON COLUMN TB_MCM_AGENT_RESULT.ADD_PROMPT_TXT IS '이 결과를 만든 추가 프롬프트';
COMMENT ON COLUMN TB_MCM_AGENT_RESULT.PLAN_JSON IS '이 결과를 만든 보고서 구성(JSON: 조회문·쪽·차트). 자료의 값은 없다';

-- 오브젝트 허용 값에 담당자 변경 동작을 더한다. 역할에는 주지 않는다(담당자가 정한다). 새 DB 는 시더(ObjPermCatalog)가 넣으므로 행이 없을 수 있다.
UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',changeOwner,ownerSearch',
       U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_SVC_ID = 'V65', U_PGM_ID = 'V65'
 WHERE OBJECT_ID = 'aiAgentJob'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || BTN_PERM || ',', ',changeOwner,') = 0;
COMMIT;
