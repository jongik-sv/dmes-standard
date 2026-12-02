-- ============================================================
-- V38: 권한관리 메뉴 폴더(cmc) 신설, 시스템관리(csa)의 메뉴·권한 화면 9개 이동
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경:
--   2026-12-03 사용자 요청 — 「시스템관리 안에 있는 메뉴/권한 관련된 기능은 따로 권한관리로 빼줘.」
--   공통관리(mcm) 아래에 새 그룹 폴더 「권한관리」(cmc)를 만들고 아래 화면 9개의 메뉴 leaf 를 옮긴다.
--     OBJECT 관리(commObjMng) · 메뉴 관리(commMenuMng) · 역할 관리(commRoleMng) · 역할 그룹 관리(commRoleGrpMng)
--     · 사용자 관리(commUserMng) · PERMISSION 관리(commPermMng) · 사용자 권한 일괄 등록(commUserRoleCopy)
--     · 권한 작업대(commPermBench) · 팀 기본 권한(commTeamStdMng)
--   위젯 관리 · 예약 작업 관리 · MDM 캐시 관리 · 화면 사용 통계 · 조회 기본값 샘플은 시스템관리에 남는다.
--
--   화면 코드 경로(componentPath, 예: csa/commMenuMng)는 OBJECT 의 FORM_URL 이 정한다(V22, mcm.menu.MenuCodePath).
--   FE 페이지 등록부 키·즐겨찾기 FULL_ID·화면 사용 통계 PAGE_ID 가 모두 csa/<화면> 이므로 경로는 바꾸지 않는다.
--   FORM_URL 이 비었으면 메뉴 위치로 경로를 만들므로, 메뉴를 옮기기 전에 FORM_URL 을 csa/<화면> 으로 고정한다.
--
--   새 DB 는 기동 시더(McmMenuSeeder)가 같은 폴더·부모·FORM_URL 을 넣는다. Flyway 시점에는 mcm 폴더 행이 아직 없어
--   2)·3) 은 아무 것도 하지 않는다. 시더와 같은 값이라 어느 쪽이 먼저여도 결과가 같다.
--
-- 스키마 변경 없음. 재실행: DML 만 있다. 이미 맞는 행은 조건에서 빠진다.
-- ============================================================

-- ── 1) FORM_URL 고정(메뉴 이동 전) ─────────────────────────
UPDATE TB_MCM_SEC_OBJ
   SET FORM_URL = 'csa/' || OBJECT_ID, VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V38', U_SVC_ID = 'V38'
 WHERE OBJECT_ID IN ('commObjMng', 'commMenuMng', 'commRoleMng', 'commRoleGrpMng', 'commUserMng', 'commPermMng',
                     'commUserRoleCopy', 'commPermBench', 'commTeamStdMng')
   AND (TRIM(FORM_URL) IS NULL OR INSTR(FORM_URL, '/') = 0)
   AND NVL(ACCESS_TP, '-') <> N'외부';

-- ── 2) 폴더 「권한관리」(cmc) ──────────────────────────────
INSERT INTO TB_MCM_SEC_MENU_FLD
       (MENU_ID, MENU_SEQ, MENU_NM, PARENT_MENU_ID, USE_TP, MENU_VIEW_YN)
SELECT 'cmc', '00000300', N'권한관리', 'mcm', 'Y', 'Y'
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU_FLD WHERE MENU_ID = 'mcm')
   AND NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU_FLD WHERE MENU_ID = 'cmc');

-- ── 3) 메뉴 leaf 이동(시스템관리 아래에 있는 것만) ──────────
UPDATE TB_MCM_SEC_MENU
   SET PARENT_MENU_ID = 'cmc', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V38', U_SVC_ID = 'V38'
 WHERE OBJECT_ID IN ('commObjMng', 'commMenuMng', 'commRoleMng', 'commRoleGrpMng', 'commUserMng', 'commPermMng',
                     'commUserRoleCopy', 'commPermBench', 'commTeamStdMng')
   AND PARENT_MENU_ID = 'csa'
   AND EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU_FLD WHERE MENU_ID = 'cmc');
