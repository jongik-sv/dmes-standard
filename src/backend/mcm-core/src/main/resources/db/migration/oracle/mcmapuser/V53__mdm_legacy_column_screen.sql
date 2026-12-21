-- ============================================================
-- V53: 마루 MDM 「기존 컬럼 관리」(lgcColMng) 화면 등록 — 오브젝트·메뉴 leaf·역할 퍼미션
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
-- 설계: docs/superpowers/specs/2026-12-21-legacy-column-migration-design.md §12.2
--       docs/mdm/screens/lgcColMng/lgcColMng_기능설계서.md §1.2·§6·§7.3
--
-- 배경:
--   기존 MES·APS 컬럼을 올려 용어로 분해하고 컬럼 사전에 잇는 새 화면이 생겼다(dma/lgcColMng). 동작 이름이 곧 권한이다.
--   새 DB 는 기동 시더(MdmMenuSeeder.seedMdmLgcColMngMenu)가 넣는다. 이미 채운 DB(개발계·운영)에는 이 파일이 같은 행을 넣는다.
--   시더와 같은 값이라 어느 쪽이 먼저여도 중복이 생기지 않는다.
--   1) 오브젝트 한 줄(메뉴 화면, FORM_URL = dma/lgcColMng, BTN_PERM = 카탈로그 값 31개 — ObjPermCatalog 와 같은 정렬 순서).
--   2) 메뉴 leaf 한 줄: 용어·도메인(dma) 아래 「기존 컬럼 관리」. 형제 순서는 MENU_SEQ(숫자) → MENU_ID 라서 컬럼 사전(columnMng)과
--      같은 MENU_SEQ 를 주면 컬럼 사전 바로 다음에 놓인다. 컬럼 사전 행이 없으면 시더 값 00000004 를 쓴다.
--   3) 역할 퍼미션 두 줄(기능설계서 §6.1 권한 → §7.3 역할). AI 권한 처음 값 = BTN_PERM(V45·D48, 팝업 권한은 없다).
--      표준 관리자(MDM_STD_ADMIN) = 조회·확인 저장·편집·LLM 전부, 담당자(MDM_STEWARD) = 조회 + 확인 저장(candSave).
--      역할이 있고 그 역할의 lgcColMng 퍼미션 행이 없을 때만 넣는다 — 다시 돌려도 관리자가 고친 값을 덮지 않는다.
--   SYSADMIN 은 퍼미션 행 없이 계산한다(D13). 옛 매핑 표(TB_MCM_SEC_ROLE_MAPPING)는 V52 에서 지웠으므로 넣지 않는다.
--   변환 규칙·이관 화면(colMapRule)은 P4 에서 따로 등록한다.
--
-- 새 DB 의 Flyway 시점에는 dma 폴더 행이 아직 없다. 그때 1)~3) 은 아무 것도 넣지 않고 시더가 맡는다.
-- 스키마 변경 없음. 재실행: DML 만 있다. 이미 있는 행은 조건에서 빠진다.
-- ============================================================

-- ── 1) 오브젝트 ────────────────────────────────────────────
INSERT INTO TB_MCM_SEC_OBJ
       (OBJECT_ID, OBJECT_NM, SYSTEM_CODE, OBJECT_TYPE, USE_TP, ACCESS_TP, FORM_URL, START_ACTIVE_DATE, END_ACTIVE_DATE,
        BTN_PERM, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT 'lgcColMng', N'기존 컬럼 관리', 'mdm', 'SCREEN', 'Y', N'내부', 'dma/lgcColMng', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59',
       'boundaryStart,cancelAlias,candHold,candRegister,candReject,candSave,candSearch,candView,clean,compoundSuggest,'
       || 'domainDraft,editClean,exclude,groupSame,hold,inferStart,inferStatus,inferStop,mapSave,mapSearch,numCancel,'
       || 'numReplace,refUpload,registerAlias,release,search,split,tables,upload,uploadType,view',
       'FLYWAY', SYSTIMESTAMP, 'V53', 'V53', 'FLYWAY', SYSTIMESTAMP, 'V53', 'V53', 0
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU_FLD WHERE MENU_ID = 'dma')
   AND NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'lgcColMng');

-- ── 2) 메뉴 leaf (용어·도메인 아래, 컬럼 사전 다음) ────────
INSERT INTO TB_MCM_SEC_MENU
       (MENU_ID, MENU_SEQ, MENU_NM, MENU_TP, OBJECT_ID, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE, MENU_VIEW_YN, PARENT_MENU_ID,
        C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT 'lgcColMng',
       NVL((SELECT MAX(C.MENU_SEQ) FROM TB_MCM_SEC_MENU C WHERE C.MENU_ID = 'columnMng' AND C.PARENT_MENU_ID = 'dma'), '00000004'),
       N'기존 컬럼 관리', 'WEB', 'lgcColMng', 'Y', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59', 'Y', 'dma',
       'FLYWAY', SYSTIMESTAMP, 'V53', 'V53', 'FLYWAY', SYSTIMESTAMP, 'V53', 'V53', 0
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU_FLD WHERE MENU_ID = 'dma')
   AND EXISTS (SELECT 1 FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'lgcColMng')
   AND NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_MENU WHERE MENU_ID = 'lgcColMng');

-- ── 3) 역할 퍼미션 ─────────────────────────────────────────
-- 값의 순서는 시더와 같다: 조회 → 확인 저장 → 편집 → LLM.
INSERT INTO TB_MCM_SEC_ROLE_PERM
       (ROLE_ID, OBJECT_ID, BTN_PERM, AI_PERM, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER)
SELECT R.ROLE_ID, 'lgcColMng', V.BTN, V.BTN,
       'FLYWAY', SYSTIMESTAMP, 'V53', 'V53', 'FLYWAY', SYSTIMESTAMP, 'V53', 'V53', 0
  FROM TB_MCM_SEC_ROLE R
  JOIN (SELECT 'MDM_STD_ADMIN' AS ROLE_ID,
               'search,tables,view,candSearch,candView,mapSearch,candSave,'
               || 'upload,uploadType,clean,split,editClean,hold,exclude,release,'
               || 'candRegister,candHold,candReject,refUpload,compoundSuggest,registerAlias,cancelAlias,'
               || 'mapSave,groupSame,domainDraft,numReplace,numCancel,'
               || 'boundaryStart,inferStart,inferStatus,inferStop' AS BTN
          FROM DUAL
        UNION ALL
        SELECT 'MDM_STEWARD', 'search,tables,view,candSearch,candView,mapSearch,candSave' FROM DUAL) V
    ON V.ROLE_ID = R.ROLE_ID
 WHERE EXISTS (SELECT 1 FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'lgcColMng')
   AND NOT EXISTS (SELECT 1 FROM TB_MCM_SEC_ROLE_PERM P WHERE P.ROLE_ID = R.ROLE_ID AND P.OBJECT_ID = 'lgcColMng');

COMMIT;
