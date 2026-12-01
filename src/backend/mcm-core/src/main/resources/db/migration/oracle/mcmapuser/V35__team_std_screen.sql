-- ============================================================
-- V35: 팀 기본 권한 화면(commTeamStdMng) 등록, 권한 작업대 action 1개(searchUserTeams) 허용 값 추가
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
-- 계약: docs/perm-bench/role-copy-dedup/phase4-contract.md §3.6 · §1.6
--
-- 배경:
--   새 화면 「팀 기본 권한」(csa/commTeamStdMng)이 생겼다. 새 DB 는 기동 시더(McmMenuSeeder.seedTeamStdMenu)가 넣는다.
--   이미 채운 DB(개발계·운영)에는 이 파일이 같은 행을 넣는다. 시더와 같은 값이라 어느 쪽이 먼저여도 중복이 생기지 않는다.
--   1) 오브젝트 commTeamStdMng 한 줄(메뉴 화면, BTN_PERM = action 5개). 이미 있으면 건너뛴다.
--   2) 메뉴 leaf 한 줄: 시스템관리(csa) 아래 「팀 기본 권한」. 이미 있으면 건너뛴다.
--   3) SYSADMIN × PERM_ALL 옛 매핑 한 줄(권한 작업대와 같은 방식. SYSADMIN 은 퍼미션 행 없이 계산한다 D13).
--   4) 작업대(commPermBench)에 조회 action 1개가 생겼다: searchUserTeams(사람의 팀 소속). V32 와 같은 방식으로
--      오브젝트 허용 값 뒤에 토큰을 붙이고, 작업대 직무 퍼미션 중 searchBench 를 가진 줄에도 붙인다.
--      BTN_PERM 이 NULL 이면 시더 몫이라 건드리지 않는다. SYSADMIN 퍼미션 행은 없으므로 손대지 않는다.
--
-- 새 DB 의 Flyway 시점에는 csa 폴더 행이 아직 없다. 그때 1)~3) 은 아무 것도 넣지 않고 시더가 맡는다.
-- 스키마 변경 없음. 재실행: DML 만 있다. 이미 있는 행·토큰은 조건에서 빠진다.
-- ============================================================

-- ── 1) 오브젝트 ────────────────────────────────────────────
INSERT INTO TB_MCM_SEC_OBJ
       (OBJECT_ID, OBJECT_NM, SYSTEM_CODE, OBJECT_TYPE, USE_TP, ACCESS_TP, START_ACTIVE_DATE, END_ACTIVE_DATE,
        BTN_PERM, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT 'commTeamStdMng', N'팀 기본 권한', 'mcm', 'SCREEN', 'Y', N'내부', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59',
       'saveTeamStd,searchHrApplyHist,searchTeamMembers,searchTeamStd,searchTeams',
       'FLYWAY', SYSTIMESTAMP, 'V35', 'V35', 'FLYWAY', SYSTIMESTAMP, 'V35', 'V35', 0
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU_FLD WHERE MENU_ID = 'csa')
   AND NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'commTeamStdMng');

-- ── 2) 메뉴 leaf (시스템관리 아래) ─────────────────────────
INSERT INTO TB_MCM_SEC_MENU
       (MENU_ID, MENU_SEQ, MENU_NM, MENU_TP, OBJECT_ID, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE, MENU_VIEW_YN, PARENT_MENU_ID,
        C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT 'commTeamStdMng', '00000001', N'팀 기본 권한', 'WEB', 'commTeamStdMng', 'Y', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59', 'Y', 'csa',
       'FLYWAY', SYSTIMESTAMP, 'V35', 'V35', 'FLYWAY', SYSTIMESTAMP, 'V35', 'V35', 0
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU_FLD WHERE MENU_ID = 'csa')
   AND NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU WHERE MENU_ID = 'commTeamStdMng');

-- ── 3) SYSADMIN 옛 매핑 ────────────────────────────────────
INSERT INTO TB_MCM_SEC_ROLE_MAPPING
       (ROLE_ID, OBJECT_ID, PERMISSION_ID, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT 'SYSADMIN', 'commTeamStdMng', 'PERM_ALL',
       'FLYWAY', SYSTIMESTAMP, 'V35', 'V35', 'FLYWAY', SYSTIMESTAMP, 'V35', 'V35', 0
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'commTeamStdMng')
   AND NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_ROLE_MAPPING
                    WHERE ROLE_ID = 'SYSADMIN' AND OBJECT_ID = 'commTeamStdMng' AND PERMISSION_ID = 'PERM_ALL');

-- ── 4) 작업대 searchUserTeams 허용 값 ──────────────────────
UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',searchUserTeams', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V35', U_SVC_ID = 'V35'
 WHERE OBJECT_ID = 'commPermBench'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchUserTeams,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',searchUserTeams', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V35', U_SVC_ID = 'V35'
 WHERE OBJECT_ID = 'commPermBench'
   AND UPPER(ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchBench,') > 0
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchUserTeams,') = 0;

COMMIT;
