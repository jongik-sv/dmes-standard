-- ============================================================
-- V40: 도움말 화면(helpDoc) 등록, 화면 권한을 가진 역할에 사용자 도움말(read) 처음 배정
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
-- 설계: docs/superpowers/specs/2026-12-04-help-docs-design.md §6
--
-- 배경:
--   새 화면 「도움말」(csa/helpDoc)이 생겼다. 동작은 read(사용자 문서)와 readIt(IT 문서) 둘이고, 동작 이름이 곧 권한이다.
--   새 DB 는 기동 시더(McmMenuSeeder.seedHelpDocMenu · grantHelpDocRead)가 넣는다. 이미 채운 DB(개발계·운영)에는 이 파일이
--   같은 행을 넣는다. 시더와 같은 값이라 어느 쪽이 먼저여도 중복이 생기지 않는다.
--   1) 오브젝트 helpDoc 한 줄(메뉴 화면, FORM_URL = csa/helpDoc, BTN_PERM = read,readIt). 이미 있으면 건너뛴다.
--   2) 메뉴 leaf 한 줄: 시스템관리(csa) 아래 「도움말」. 이미 있으면 건너뛴다.
--   3) SYSADMIN × PERM_ALL 옛 매핑 한 줄(V35 와 같은 방식. SYSADMIN 은 퍼미션 행 없이 계산한다 D13).
--   4) 처음 배정: 지금 메뉴 화면 퍼미션을 가진 사용 중(USE_TP=Y) 역할마다 helpDoc.read 한 줄. 역할 이름은 적지 않고 조회한다.
--      지금은 화면을 볼 수 있으면 도움말도 보이므로, 배정이 없으면 배포한 날 도움말이 사라진다. 그 뒤에는 권한 작업대에서 뺀다.
--      helpDoc 퍼미션이 한 줄도 없을 때만 넣는다 — 다시 돌려도 관리자가 일부 역할에서 뺀 배정을 되살리지 않는다
--      (모든 역할에서 뺀 뒤 손으로 다시 돌리면 처음 배정을 다시 한다).
--      readIt 은 아무 역할에도 넣지 않는다(정하기 전에는 SYSADMIN 만 본다).
--   PERM_ALL 어휘(read · readIt)는 기동 시더의 ensurePermAllActions 가 덧붙인다.
--
-- 새 DB 의 Flyway 시점에는 csa 폴더 행이 아직 없다. 그때 1)~4) 는 아무 것도 넣지 않고 시더가 맡는다.
-- 스키마 변경 없음. 재실행: DML 만 있다. 이미 있는 행은 조건에서 빠진다.
-- ============================================================

-- ── 1) 오브젝트 ────────────────────────────────────────────
INSERT INTO TB_MCM_SEC_OBJ
       (OBJECT_ID, OBJECT_NM, SYSTEM_CODE, OBJECT_TYPE, USE_TP, ACCESS_TP, FORM_URL, START_ACTIVE_DATE, END_ACTIVE_DATE,
        BTN_PERM, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT 'helpDoc', N'도움말', 'mcm', 'SCREEN', 'Y', N'내부', 'csa/helpDoc', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59',
       'read,readIt',
       'FLYWAY', SYSTIMESTAMP, 'V40', 'V40', 'FLYWAY', SYSTIMESTAMP, 'V40', 'V40', 0
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU_FLD WHERE MENU_ID = 'csa')
   AND NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'helpDoc');

-- ── 2) 메뉴 leaf (시스템관리 아래) ─────────────────────────
INSERT INTO TB_MCM_SEC_MENU
       (MENU_ID, MENU_SEQ, MENU_NM, MENU_TP, OBJECT_ID, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE, MENU_VIEW_YN, PARENT_MENU_ID,
        C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT 'helpDoc', '00000001', N'도움말', 'WEB', 'helpDoc', 'Y', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59', 'Y', 'csa',
       'FLYWAY', SYSTIMESTAMP, 'V40', 'V40', 'FLYWAY', SYSTIMESTAMP, 'V40', 'V40', 0
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU_FLD WHERE MENU_ID = 'csa')
   AND NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU WHERE MENU_ID = 'helpDoc');

-- ── 3) SYSADMIN 옛 매핑 ────────────────────────────────────
INSERT INTO TB_MCM_SEC_ROLE_MAPPING
       (ROLE_ID, OBJECT_ID, PERMISSION_ID, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT 'SYSADMIN', 'helpDoc', 'PERM_ALL',
       'FLYWAY', SYSTIMESTAMP, 'V40', 'V40', 'FLYWAY', SYSTIMESTAMP, 'V40', 'V40', 0
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'helpDoc')
   AND NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_ROLE_MAPPING
                    WHERE ROLE_ID = 'SYSADMIN' AND OBJECT_ID = 'helpDoc' AND PERMISSION_ID = 'PERM_ALL');

-- ── 4) 처음 배정 helpDoc.read ──────────────────────────────
INSERT INTO TB_MCM_SEC_ROLE_PERM
       (ROLE_ID, OBJECT_ID, BTN_PERM, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT R.ROLE_ID, 'helpDoc', 'read',
       'FLYWAY', SYSTIMESTAMP, 'V40', 'V40', 'FLYWAY', SYSTIMESTAMP, 'V40', 'V40', 0
  FROM TB_MCM_SEC_ROLE R
 WHERE R.USE_TP = 'Y'
   AND UPPER(R.ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND EXISTS (SELECT 1
                 FROM TB_MCM_SEC_ROLE_PERM P
                    , TB_MCM_SEC_OBJ O
                WHERE P.ROLE_ID = R.ROLE_ID
                  AND O.OBJECT_ID = P.OBJECT_ID
                  AND O.OBJECT_TYPE = 'SCREEN')
   AND EXISTS (SELECT 1 FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'helpDoc')
   AND NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_ROLE_PERM WHERE OBJECT_ID = 'helpDoc');

COMMIT;
