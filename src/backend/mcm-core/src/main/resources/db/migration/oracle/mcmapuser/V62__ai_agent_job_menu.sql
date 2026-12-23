-- ============================================================
-- V62: AI 예약 화면(aiAgentJob) 등록
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
-- 설계: docs/superpowers/specs/2026-12-23-ai-scheduled-tasks-design.md §5.2·§8.2
--
-- 배경:
--   새 화면 「AI 예약」(cmq/aiAgentJob)이 생겼다. 새 DB 는 기동 시더(ModuleMenuSeeder.seedUserQueryMenus)가 넣고,
--   이미 채운 DB(개발계·운영)에는 이 파일이 같은 행을 넣는다. 시더와 같은 값이라 어느 쪽이 먼저여도 중복이 생기지 않는다.
--   역할 퍼미션은 넣지 않는다. 처음에는 SYSADMIN 만 쓰고(퍼미션 행 없이 계산), 운영자가 권한 관리에서 역할마다 준다.
--
-- 새 DB 의 Flyway 시점에는 cmq 폴더 행이 아직 없다. 그때 이 파일은 아무 것도 넣지 않는다.
-- 스키마 변경 없음. 재실행: DML 만 있다. 이미 있는 행은 조건에서 빠진다.
-- ============================================================

INSERT INTO TB_MCM_SEC_OBJ
       (OBJECT_ID, OBJECT_NM, SYSTEM_CODE, OBJECT_TYPE, USE_TP, ACCESS_TP, FORM_URL, START_ACTIVE_DATE, END_ACTIVE_DATE,
        BTN_PERM, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT 'aiAgentJob', N'AI 예약', 'mcm', 'SCREEN', 'Y', N'내부', 'cmq/aiAgentJob', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59',
       'delete,get,preview,reports,result,resultList,runNow,save,search,searchAll,setUse,stopAll',
       'FLYWAY', SYSTIMESTAMP, 'V62', 'V62', 'FLYWAY', SYSTIMESTAMP, 'V62', 'V62', 0
FROM   DUAL
WHERE  EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU_FLD WHERE MENU_ID = 'cmq')
AND    NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'aiAgentJob');

INSERT INTO TB_MCM_SEC_MENU
       (MENU_ID, MENU_SEQ, MENU_NM, MENU_TP, OBJECT_ID, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE, MENU_VIEW_YN, PARENT_MENU_ID,
        C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT 'aiAgentJob', '00000003', N'AI 예약', 'WEB', 'aiAgentJob', 'Y', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59', 'Y', 'cmq',
       'FLYWAY', SYSTIMESTAMP, 'V62', 'V62', 'FLYWAY', SYSTIMESTAMP, 'V62', 'V62', 0
FROM   DUAL
WHERE  EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU_FLD WHERE MENU_ID = 'cmq')
AND    NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU WHERE MENU_ID = 'aiAgentJob');

COMMIT;
