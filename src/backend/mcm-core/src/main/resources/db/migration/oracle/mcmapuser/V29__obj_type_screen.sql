-- ============================================================
-- V29: 메뉴 화면 오브젝트 유형 코드 'WEB' → 'SCREEN'
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경:
--   2026-11-28 메뉴 셋 시안 결정 61(D1) — V28 이 정한 메뉴 화면 코드 'WEB' 이 메뉴 셋(TB_MCM_SEC_MENU.MENU_TP WEB·MOBIL)과
--   이름이 겹친다. 한 오브젝트가 WEB·MOBIL 두 셋에 놓일 수 있게 되면서 「WEB 오브젝트」가 셋인지 유형인지 헷갈리므로
--   오브젝트 유형(TB_MCM_SEC_OBJ.OBJECT_TYPE)의 메뉴 화면 코드를 'SCREEN' 으로 바꾼다. 화면 이름 「메뉴 화면」은 그대로다.
--   POPUP·SUB·WIDGET 은 그대로다. 앱(mcm-core entity.SecObjType)은 옛 값 'WEB' 도 SCREEN 으로 읽는다.
--   MENU_TP 값은 바꾸지 않는다. 칸 이름·길이·순서는 그대로라 재배치는 없다. 다시 실행해도 같은 결과다.
--
--   1) 기본값을 'SCREEN' 으로 둔다(칸을 빼고 넣는 INSERT 용. 앱은 늘 값을 넣는다).
--   2) 'WEB' 행을 'SCREEN' 으로 바꾼다.
-- ============================================================

alter table TB_MCM_SEC_OBJ modify (OBJECT_TYPE default 'SCREEN');

UPDATE TB_MCM_SEC_OBJ
   SET OBJECT_TYPE = 'SCREEN'
 WHERE OBJECT_TYPE = 'WEB';
