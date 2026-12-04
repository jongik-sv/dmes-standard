-- ============================================================
-- V42: 컬럼 사전의 새 도메인·새 마루 코드 팝업(domainRegPop·codeRegPop) 등록, 처음 권한 배정
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
-- 설계: docs/mdm/decisions.md D-168
--
-- 배경:
--   컬럼 사전(columnMng) 상세에서 맞는 도메인·마루 코드가 없을 때 바로 만드는 팝업 두 개가 생겼다. 메뉴 leaf 없이 오브젝트·권한만
--   둔다(termRegPop 과 같은 모양). 동작 이름이 곧 권한이다 — domainRegPop = search·reg, codeRegPop = search·reg·confirm.
--   새 DB 는 기동 시더(MdmMenuSeeder)가 넣는다. 이미 채운 DB(개발계·운영)에는 이 파일이 같은 행을 넣는다. 시더와 같은 값이라
--   어느 쪽이 먼저여도 중복이 생기지 않는다.
--   1) 오브젝트 두 줄(OBJECT_TYPE = POPUP, BTN_PERM = 카탈로그 값). 이미 있으면 건너뛴다.
--   2) SYSADMIN × PERM_ALL 옛 매핑(V35·V40 과 같은 방식. SYSADMIN 은 퍼미션 행 없이 계산한다 D13).
--   3) 처음 배정 — 역할 이름은 적지 않고 지금 가진 권한에서 이어받는다(권한은 나중에 다시 정한다, D-168).
--      컬럼 사전에 save 가 있는 역할 → 두 팝업 search,reg. 컬럼 사전을 보기만 하는 역할 → 두 팝업 search.
--      코드 확정(codeConfirm)에 confirm 이 있는 역할 → codeRegPop search,reg,confirm.
--      팝업 퍼미션이 한 줄도 없을 때만 넣는다 — 다시 돌려도 관리자가 뺀 배정을 되살리지 않는다.
--
-- 새 DB 의 Flyway 시점에는 columnMng 오브젝트가 아직 없다. 그때 1)~3) 은 아무 것도 넣지 않고 시더가 맡는다.
-- 스키마 변경 없음. 재실행: DML 만 있다. 이미 있는 행은 조건에서 빠진다.
-- ============================================================

-- ── 1) 오브젝트 ────────────────────────────────────────────
INSERT INTO TB_MCM_SEC_OBJ
       (OBJECT_ID, OBJECT_NM, SYSTEM_CODE, OBJECT_TYPE, USE_TP, ACCESS_TP, START_ACTIVE_DATE, END_ACTIVE_DATE,
        BTN_PERM, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT 'domainRegPop', N'새 도메인 등록', 'mdm', 'POPUP', 'Y', N'내부', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59',
       'reg,search',
       'FLYWAY', SYSTIMESTAMP, 'V42', 'V42', 'FLYWAY', SYSTIMESTAMP, 'V42', 'V42', 0
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'columnMng')
   AND NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'domainRegPop');

INSERT INTO TB_MCM_SEC_OBJ
       (OBJECT_ID, OBJECT_NM, SYSTEM_CODE, OBJECT_TYPE, USE_TP, ACCESS_TP, START_ACTIVE_DATE, END_ACTIVE_DATE,
        BTN_PERM, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT 'codeRegPop', N'새 마루 코드 등록', 'mdm', 'POPUP', 'Y', N'내부', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59',
       'confirm,reg,search',
       'FLYWAY', SYSTIMESTAMP, 'V42', 'V42', 'FLYWAY', SYSTIMESTAMP, 'V42', 'V42', 0
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'columnMng')
   AND NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'codeRegPop');

-- ── 2) SYSADMIN 옛 매핑 ────────────────────────────────────
INSERT INTO TB_MCM_SEC_ROLE_MAPPING
       (ROLE_ID, OBJECT_ID, PERMISSION_ID, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT 'SYSADMIN', O.OBJECT_ID, 'PERM_ALL',
       'FLYWAY', SYSTIMESTAMP, 'V42', 'V42', 'FLYWAY', SYSTIMESTAMP, 'V42', 'V42', 0
  FROM TB_MCM_SEC_OBJ O
 WHERE O.OBJECT_ID IN ('domainRegPop', 'codeRegPop')
   AND EXISTS (SELECT 1 FROM TB_MCM_SEC_ROLE WHERE ROLE_ID = 'SYSADMIN')
   AND NOT EXISTS (SELECT 1
                     FROM TB_MCM_SEC_ROLE_MAPPING M
                    WHERE M.ROLE_ID = 'SYSADMIN'
                      AND M.OBJECT_ID = O.OBJECT_ID
                      AND M.PERMISSION_ID = 'PERM_ALL');

-- ── 3) 처음 배정 ───────────────────────────────────────────
-- domainRegPop: 컬럼 사전 퍼미션을 그대로 이어받는다(save → search,reg / 그 밖 → search)
INSERT INTO TB_MCM_SEC_ROLE_PERM
       (ROLE_ID, OBJECT_ID, BTN_PERM, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT P.ROLE_ID, 'domainRegPop',
       CASE WHEN INSTR(',' || P.BTN_PERM || ',', ',save,') > 0 THEN 'search,reg' ELSE 'search' END,
       'FLYWAY', SYSTIMESTAMP, 'V42', 'V42', 'FLYWAY', SYSTIMESTAMP, 'V42', 'V42', 0
  FROM TB_MCM_SEC_ROLE_PERM P
 WHERE P.OBJECT_ID = 'columnMng'
   AND UPPER(P.ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND EXISTS (SELECT 1 FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'domainRegPop')
   AND NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_ROLE_PERM WHERE OBJECT_ID = 'domainRegPop');

-- codeRegPop: 코드 확정 confirm → search,reg,confirm / 컬럼 사전 save → search,reg / 컬럼 사전만 → search
INSERT INTO TB_MCM_SEC_ROLE_PERM
       (ROLE_ID, OBJECT_ID, BTN_PERM, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT R.ROLE_ID, 'codeRegPop',
       CASE WHEN R.CAN_CONFIRM > 0 THEN 'search,reg,confirm'
            WHEN R.CAN_SAVE > 0 THEN 'search,reg'
            ELSE 'search' END,
       'FLYWAY', SYSTIMESTAMP, 'V42', 'V42', 'FLYWAY', SYSTIMESTAMP, 'V42', 'V42', 0
  FROM (SELECT P.ROLE_ID
             , MAX(CASE WHEN P.OBJECT_ID = 'codeConfirm'
                         AND INSTR(',' || P.BTN_PERM || ',', ',confirm,') > 0 THEN 1 ELSE 0 END) AS CAN_CONFIRM
             , MAX(CASE WHEN P.OBJECT_ID = 'columnMng'
                         AND INSTR(',' || P.BTN_PERM || ',', ',save,') > 0 THEN 1 ELSE 0 END) AS CAN_SAVE
             , MAX(CASE WHEN P.OBJECT_ID = 'columnMng' THEN 1 ELSE 0 END) AS CAN_SEE
          FROM TB_MCM_SEC_ROLE_PERM P
         WHERE P.OBJECT_ID IN ('columnMng', 'codeConfirm')
           AND UPPER(P.ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
         GROUP BY P.ROLE_ID) R
 WHERE (R.CAN_SEE > 0 OR R.CAN_CONFIRM > 0)
   AND EXISTS (SELECT 1 FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'codeRegPop')
   AND NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_ROLE_PERM WHERE OBJECT_ID = 'codeRegPop');
