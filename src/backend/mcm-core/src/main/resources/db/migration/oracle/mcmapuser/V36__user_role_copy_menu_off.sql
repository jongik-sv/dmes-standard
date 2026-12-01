-- ============================================================
-- V36: 「사용자 권한 일괄 등록」(commUserRoleCopy) 메뉴를 사용 안 함으로 내린다
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경:
--   사용자 결정(2026-12-02): 4단계 팀 기본 권한(commTeamStdMng)이 이 화면을 대신한다.
--   화면·서비스·BPMN·오브젝트·퍼미션 행은 그대로 둔다. 사용 통계를 지켜본 뒤 나중에 지운다.
--   메뉴 leaf 한 줄(MENU_ID = commUserRoleCopy)의 USE_TP 만 'N' 으로 바꾼다.
--   권한 판정은 메뉴 줄이 USE_TP='Y' 이어야 화면을 보이는 것으로 본다(DefaultPermResolver).
--
-- 새 DB 는 Flyway 시점에 메뉴 행이 아직 없다(0행, 무해). 기동 시더(McmMenuSeeder)가 행을 넣은 뒤 같은 값으로 맞춘다.
-- 스키마 변경 없음. 재실행: 이미 'N' 이면 조건에서 빠진다.
-- ============================================================

UPDATE TB_MCM_SEC_MENU
   SET USE_TP = 'N'
 WHERE MENU_ID = 'commUserRoleCopy'
   AND (USE_TP IS NULL OR USE_TP <> 'N')
