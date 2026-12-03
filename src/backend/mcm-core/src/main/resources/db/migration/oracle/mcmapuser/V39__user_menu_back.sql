-- ============================================================
-- V39: 사용자 관리(commUserMng) 메뉴를 권한관리(cmc)에서 시스템관리(csa)로 되돌림
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경:
--   V38 이 메뉴·권한 화면 9개를 권한관리(cmc)로 옮겼다. 2026-12-03 사용자 결정 — 사용자 관리는 시스템관리에 둔다.
--   V38 은 머지됐으므로 고치지 않고 이 파일로 되돌린다. 화면 코드 경로(FORM_URL = csa/commUserMng)는 그대로다.
--   새 DB 는 기동 시더(McmMenuSeeder)가 처음부터 csa 에 넣는다. Flyway 시점에는 메뉴 행이 없어 아무 것도 하지 않는다.
--
-- 스키마 변경 없음. 재실행: DML 만 있다. 이미 맞는 행은 조건에서 빠진다.
-- ============================================================

UPDATE TB_MCM_SEC_MENU
   SET PARENT_MENU_ID = 'csa', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V39', U_SVC_ID = 'V39'
 WHERE OBJECT_ID = 'commUserMng'
   AND PARENT_MENU_ID = 'cmc'
   AND EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU_FLD WHERE MENU_ID = 'csa');
