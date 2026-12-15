-- ============================================================
-- V49: 마루 코드·마루 데이터 메뉴·오브젝트 이름을 마스터 코드·마스터 데이터로
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경:
--   2026-12-15 사용자 요청 — 메뉴의 「마루 코드」 화면 이름과 화면 안 용어를 「마스터 코드」로 바꾼다.
--   새 DB 는 기동 시더(MdmMenuSeeder)가 새 이름으로 넣는다. 시더는 행이 없을 때만 넣으므로 이미 채운 DB(개발계·운영)는
--   이 파일이 이름을 바꾼다.
--   - 메뉴 leaf codeMng: 마루 코드 → 마스터 코드
--   - 오브젝트 codeMng: 마루 코드 → 마스터 코드, codeEdit: 마루 코드 수정 → 마스터 코드 수정,
--     codeRegPop: 새 마루 코드 등록 → 새 마스터 코드 등록
--   2026-12-15 사용자 결정(추가) — MDM 메뉴 폴더 이름과 「마루 데이터」도 바꾼다.
--   - 메뉴 폴더 dmc: 마스터코드 → 마스터 코드 (TB_MCM_SEC_MENU_FLD 는 변경 이력 칸이 없어 이름만 바꾼다)
--   - 메뉴 leaf dataMng: 마루 데이터 → 마스터 데이터
--   - 오브젝트 dataMng: 마루 데이터 → 마스터 데이터, dataEdit: 마루 데이터 수정 → 마스터 데이터 수정
--   관리자가 이미 다른 이름으로 바꾼 행은 건드리지 않는다(옛 이름과 같을 때만 바꾼다).
--
-- 스키마 변경 없음. 재실행: DML 만 있다. 이미 바뀐 행은 조건에서 빠진다.
-- ============================================================

UPDATE TB_MCM_SEC_MENU
   SET MENU_NM  = N'마스터 코드',
       U_USR_ID = 'FLYWAY',
       U_AT     = SYSTIMESTAMP,
       U_SVC_ID = 'V49',
       U_PGM_ID = 'V49'
 WHERE MENU_ID = 'codeMng'
   AND MENU_NM = N'마루 코드';

UPDATE TB_MCM_SEC_OBJ
   SET OBJECT_NM = N'마스터 코드',
       U_USR_ID  = 'FLYWAY',
       U_AT      = SYSTIMESTAMP,
       U_SVC_ID  = 'V49',
       U_PGM_ID  = 'V49'
 WHERE OBJECT_ID = 'codeMng'
   AND OBJECT_NM = N'마루 코드';

UPDATE TB_MCM_SEC_OBJ
   SET OBJECT_NM = N'마스터 코드 수정',
       U_USR_ID  = 'FLYWAY',
       U_AT      = SYSTIMESTAMP,
       U_SVC_ID  = 'V49',
       U_PGM_ID  = 'V49'
 WHERE OBJECT_ID = 'codeEdit'
   AND OBJECT_NM = N'마루 코드 수정';

UPDATE TB_MCM_SEC_OBJ
   SET OBJECT_NM = N'새 마스터 코드 등록',
       U_USR_ID  = 'FLYWAY',
       U_AT      = SYSTIMESTAMP,
       U_SVC_ID  = 'V49',
       U_PGM_ID  = 'V49'
 WHERE OBJECT_ID = 'codeRegPop'
   AND OBJECT_NM = N'새 마루 코드 등록';

-- ── 메뉴 폴더 dmc ─────────────────────────────────────────
UPDATE TB_MCM_SEC_MENU_FLD
   SET MENU_NM = N'마스터 코드'
 WHERE MENU_ID = 'dmc'
   AND MENU_NM = N'마스터코드';

-- ── 마루 데이터 → 마스터 데이터 ──────────────────────────────
UPDATE TB_MCM_SEC_MENU
   SET MENU_NM  = N'마스터 데이터',
       U_USR_ID = 'FLYWAY',
       U_AT     = SYSTIMESTAMP,
       U_SVC_ID = 'V49',
       U_PGM_ID = 'V49'
 WHERE MENU_ID = 'dataMng'
   AND MENU_NM = N'마루 데이터';

UPDATE TB_MCM_SEC_OBJ
   SET OBJECT_NM = N'마스터 데이터',
       U_USR_ID  = 'FLYWAY',
       U_AT      = SYSTIMESTAMP,
       U_SVC_ID  = 'V49',
       U_PGM_ID  = 'V49'
 WHERE OBJECT_ID = 'dataMng'
   AND OBJECT_NM = N'마루 데이터';

UPDATE TB_MCM_SEC_OBJ
   SET OBJECT_NM = N'마스터 데이터 수정',
       U_USR_ID  = 'FLYWAY',
       U_AT      = SYSTIMESTAMP,
       U_SVC_ID  = 'V49',
       U_PGM_ID  = 'V49'
 WHERE OBJECT_ID = 'dataEdit'
   AND OBJECT_NM = N'마루 데이터 수정';
