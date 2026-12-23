-- ============================================================
-- V54: 마루 MDM 「기존 컬럼 관리」(lgcColMng) 사람 맵핑·등록 대상·의미 유사도 동작 7개 권한
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
-- 설계: docs/superpowers/specs/2026-12-21-legacy-column-migration-design.md §10·§12.2
--       docs/mdm/screens/lgcColMng/lgcColMng_기능설계서.md §6·§7.3
--
-- 배경(2026-12-21 사용자):
--   「기존 컬럼 관리에서 사람이 바꿔서 맵핑을 등록할 수 있어야」·「컬럼 등록 대상으로 등록하고 대상을 보면서 한번에 작업」·
--   「분해한 용어들이 임베딩 모델로 각각 유사도가 보이면」 — BPMN 에 동작 7개가 생겼다. 동작 이름이 곧 권한이다.
--     조회(담당자 포함): dictSearch(사전 컬럼 찾기)·tokenSim(분해 낱말 의미 유사도)·targetSearch(등록 대상 목록)
--     편집(표준 관리자): targetAdd·targetRemove(등록 대상 넣기·빼기)·mapSaveBatch(맵핑 여러 건)·mapCancel(맵핑 해제)
--   새 DB 는 기동 시더(MdmMenuSeeder.seedMdmLgcColMngMenu)가 넣는다. V53 을 이미 적용한 DB 에는 이 파일이 더한다.
--   V53 은 적용된 이력이라 고치지 않는다.
--   1) 오브젝트 허용 값(BTN_PERM): V53 값 그대로면 카탈로그 값(ObjPermCatalog, 38개 정렬)으로 바꾼다. 관리자가 고친 값이면
--      빠진 동작만 뒤에 더한다.
--   2) 역할 퍼미션(BTN_PERM·AI_PERM): V53 처음 값 그대로면 시더와 같은 값(조회 → 확인 저장 → 편집 → LLM 순서)으로 바꾼다.
--      관리자가 고친 값이면 mapSearch 를 가진 역할에 조회 동작 3개, mapSave 를 가진 역할에 편집 동작 4개를 뒤에 더한다
--      (V24__user_lifecycle 과 같은 방식). 그 동작이 이미 있으면 건너뛴다. AI 권한도 따로 같은 규칙이다.
--
-- 새 DB 의 Flyway 시점에는 lgcColMng 행이 없다. 그때 모든 문장은 0행이다.
-- 스키마 변경 없음. 재실행: DML 만 있다. 이미 바꾼 행은 조건에서 빠진다.
-- ============================================================

-- ── 1) 오브젝트 허용 값 ────────────────────────────────────
UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = 'boundaryStart,cancelAlias,candHold,candRegister,candReject,candSave,candSearch,candView,clean,'
       || 'compoundSuggest,dictSearch,domainDraft,editClean,exclude,groupSame,hold,inferStart,inferStatus,'
       || 'inferStop,mapCancel,mapSave,mapSaveBatch,mapSearch,numCancel,numReplace,refUpload,registerAlias,'
       || 'release,search,split,tables,targetAdd,targetRemove,targetSearch,tokenSim,upload,uploadType,view',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V54', U_PGM_ID = 'V54'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM = 'boundaryStart,cancelAlias,candHold,candRegister,candReject,candSave,candSearch,candView,clean,'
       || 'compoundSuggest,domainDraft,editClean,exclude,groupSame,hold,inferStart,inferStatus,inferStop,'
       || 'mapSave,mapSearch,numCancel,numReplace,refUpload,registerAlias,release,search,split,tables,upload,'
       || 'uploadType,view';

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',dictSearch,mapCancel,mapSaveBatch,targetAdd,targetRemove,targetSearch,tokenSim',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V54', U_PGM_ID = 'V54'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || BTN_PERM || ',', ',dictSearch,') = 0;

-- ── 2) 역할 퍼미션 — V53 처음 값 그대로인 행 ───────────────
UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,candSave,upload,'
       || 'uploadType,clean,split,editClean,hold,exclude,release,targetAdd,targetRemove,candRegister,candHold,'
       || 'candReject,refUpload,compoundSuggest,registerAlias,cancelAlias,mapSave,mapSaveBatch,mapCancel,'
       || 'groupSame,domainDraft,numReplace,numCancel,boundaryStart,inferStart,inferStatus,inferStop',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V54', U_PGM_ID = 'V54'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM = 'search,tables,view,candSearch,candView,mapSearch,candSave,upload,uploadType,clean,split,editClean,'
       || 'hold,exclude,release,candRegister,candHold,candReject,refUpload,compoundSuggest,registerAlias,'
       || 'cancelAlias,mapSave,groupSame,domainDraft,numReplace,numCancel,boundaryStart,inferStart,inferStatus,'
       || 'inferStop';

UPDATE TB_MCM_SEC_ROLE_PERM
   SET AI_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,candSave,upload,'
       || 'uploadType,clean,split,editClean,hold,exclude,release,targetAdd,targetRemove,candRegister,candHold,'
       || 'candReject,refUpload,compoundSuggest,registerAlias,cancelAlias,mapSave,mapSaveBatch,mapCancel,'
       || 'groupSame,domainDraft,numReplace,numCancel,boundaryStart,inferStart,inferStatus,inferStop',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V54', U_PGM_ID = 'V54'
 WHERE OBJECT_ID = 'lgcColMng'
   AND AI_PERM = 'search,tables,view,candSearch,candView,mapSearch,candSave,upload,uploadType,clean,split,editClean,'
       || 'hold,exclude,release,candRegister,candHold,candReject,refUpload,compoundSuggest,registerAlias,'
       || 'cancelAlias,mapSave,groupSame,domainDraft,numReplace,numCancel,boundaryStart,inferStart,inferStatus,'
       || 'inferStop';

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,candSave',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V54', U_PGM_ID = 'V54'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM = 'search,tables,view,candSearch,candView,mapSearch,candSave';

UPDATE TB_MCM_SEC_ROLE_PERM
   SET AI_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,candSave',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V54', U_PGM_ID = 'V54'
 WHERE OBJECT_ID = 'lgcColMng'
   AND AI_PERM = 'search,tables,view,candSearch,candView,mapSearch,candSave';

-- ── 3) 역할 퍼미션 — 관리자가 고친 행 ──────────────────────
-- 조회(mapSearch)를 가진 역할 → 조회 동작 3개
UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',dictSearch,tokenSim,targetSearch',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V54', U_PGM_ID = 'V54'
 WHERE OBJECT_ID = 'lgcColMng'
   AND INSTR(',' || BTN_PERM || ',', ',mapSearch,') > 0
   AND INSTR(',' || BTN_PERM || ',', ',dictSearch,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET AI_PERM = AI_PERM || ',dictSearch,tokenSim,targetSearch',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V54', U_PGM_ID = 'V54'
 WHERE OBJECT_ID = 'lgcColMng'
   AND INSTR(',' || AI_PERM || ',', ',mapSearch,') > 0
   AND INSTR(',' || AI_PERM || ',', ',dictSearch,') = 0;

-- 편집(mapSave)을 가진 역할 → 편집 동작 4개
UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',targetAdd,targetRemove,mapSaveBatch,mapCancel',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V54', U_PGM_ID = 'V54'
 WHERE OBJECT_ID = 'lgcColMng'
   AND INSTR(',' || BTN_PERM || ',', ',mapSave,') > 0
   AND INSTR(',' || BTN_PERM || ',', ',mapCancel,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET AI_PERM = AI_PERM || ',targetAdd,targetRemove,mapSaveBatch,mapCancel',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V54', U_PGM_ID = 'V54'
 WHERE OBJECT_ID = 'lgcColMng'
   AND INSTR(',' || AI_PERM || ',', ',mapSave,') > 0
   AND INSTR(',' || AI_PERM || ',', ',mapCancel,') = 0;

COMMIT;
