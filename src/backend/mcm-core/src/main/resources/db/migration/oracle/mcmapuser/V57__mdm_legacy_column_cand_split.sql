-- ============================================================
-- V57: 마루 MDM 「기존 컬럼 관리」(lgcColMng) 「② 용어 대상」 동작 권한 — 덩어리 나누기(candSplit) 더하기
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
-- 설계: docs/superpowers/specs/2026-12-21-legacy-column-migration-design.md §8·§12.2
--       docs/mdm/screens/lgcColMng/lgcColMng_기능설계서.md §6·§7.3
--
-- 배경(2026-12-21): 붙여 쓴 덩어리 용어 대상(「수지구분전면1」)을 사람이 조각으로 나눈다(candSplit). 동작 이름이 곧 권한이다.
--   candSplit(확인 저장, 담당자도 — candSave 와 같은 묶음). 나눔 되돌리기는 기존 candRelease(편집)다.
--   새 DB 는 기동 시더(MdmMenuSeeder.seedMdmLgcColMngMenu)가 넣는다. V56 까지 적용한 DB 에는 이 파일이 바꾼다.
--   1) 오브젝트 허용 값(BTN_PERM): V56 값 그대로면 카탈로그 값(ObjPermCatalog, 45개 정렬)으로 바꾼다. 관리자가 고친 값이면 뒤에 더한다.
--   2) 역할 퍼미션(BTN_PERM·AI_PERM): V56 값 그대로면 시더와 같은 값(조회 → 확인 저장 → 편집 → LLM 순서)으로 바꾼다.
--      관리자가 고친 값이면 candSave 를 가진 역할에 candSplit 을 뒤에 더한다. 이미 있으면 건너뛴다. AI 권한도 같은 규칙이다.
--
-- 새 DB 의 Flyway 시점에는 lgcColMng 행이 없다. 그때 모든 문장은 0행이다.
-- 스키마 변경 없음. 재실행: DML 만 있다. 이미 바꾼 행은 조건에서 빠진다.
-- ============================================================

-- ── 1) 오브젝트 허용 값 ────────────────────────────────────
UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = 'boundaryStart,candAdd,candAliasCancel,candAliasQuick,candCollect,candHint,candHold,candRegister,'
       || 'candReject,candRelease,candSave,candSearch,candSplit,candView,clean,compoundAdd,compoundSuggest,'
       || 'dictSearch,domainDraft,editClean,exclude,groupSame,hold,inferStart,inferStatus,inferStop,mapCancel,'
       || 'mapSave,mapSaveBatch,mapSearch,numCancel,numReplace,refUpload,release,search,split,tables,targetAdd,'
       || 'targetRemove,targetSearch,termLookup,tokenSim,upload,uploadType,view',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V57', U_PGM_ID = 'V57'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM = 'boundaryStart,candAdd,candAliasCancel,candAliasQuick,candCollect,candHint,candHold,candRegister,'
       || 'candReject,candRelease,candSave,candSearch,candView,clean,compoundAdd,compoundSuggest,dictSearch,'
       || 'domainDraft,editClean,exclude,groupSame,hold,inferStart,inferStatus,inferStop,mapCancel,mapSave,'
       || 'mapSaveBatch,mapSearch,numCancel,numReplace,refUpload,release,search,split,tables,targetAdd,'
       || 'targetRemove,targetSearch,termLookup,tokenSim,upload,uploadType,view';

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',candSplit',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V57', U_PGM_ID = 'V57'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || BTN_PERM || ',', ',candSplit,') = 0;

-- ── 2) 역할 퍼미션 — V56 값 그대로인 행 ───────────────────
UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'termLookup,candSave,candHint,candSplit,upload,uploadType,clean,split,editClean,hold,exclude,release,'
       || 'targetAdd,targetRemove,candRegister,candHold,candReject,candRelease,candCollect,candAdd,refUpload,'
       || 'compoundSuggest,compoundAdd,candAliasQuick,candAliasCancel,mapSave,mapSaveBatch,mapCancel,groupSame,'
       || 'domainDraft,numReplace,numCancel,boundaryStart,inferStart,inferStop',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V57', U_PGM_ID = 'V57'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'termLookup,candSave,candHint,upload,uploadType,clean,split,editClean,hold,exclude,release,targetAdd,'
       || 'targetRemove,candRegister,candHold,candReject,candRelease,candCollect,candAdd,refUpload,'
       || 'compoundSuggest,compoundAdd,candAliasQuick,candAliasCancel,mapSave,mapSaveBatch,mapCancel,groupSame,'
       || 'domainDraft,numReplace,numCancel,boundaryStart,inferStart,inferStop';

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'termLookup,candSave,candHint,candSplit',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V57', U_PGM_ID = 'V57'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'termLookup,candSave,candHint';

UPDATE TB_MCM_SEC_ROLE_PERM
   SET AI_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'termLookup,candSave,candHint,candSplit,upload,uploadType,clean,split,editClean,hold,exclude,release,'
       || 'targetAdd,targetRemove,candRegister,candHold,candReject,candRelease,candCollect,candAdd,refUpload,'
       || 'compoundSuggest,compoundAdd,candAliasQuick,candAliasCancel,mapSave,mapSaveBatch,mapCancel,groupSame,'
       || 'domainDraft,numReplace,numCancel,boundaryStart,inferStart,inferStop',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V57', U_PGM_ID = 'V57'
 WHERE OBJECT_ID = 'lgcColMng'
   AND AI_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'termLookup,candSave,candHint,upload,uploadType,clean,split,editClean,hold,exclude,release,targetAdd,'
       || 'targetRemove,candRegister,candHold,candReject,candRelease,candCollect,candAdd,refUpload,'
       || 'compoundSuggest,compoundAdd,candAliasQuick,candAliasCancel,mapSave,mapSaveBatch,mapCancel,groupSame,'
       || 'domainDraft,numReplace,numCancel,boundaryStart,inferStart,inferStop';

UPDATE TB_MCM_SEC_ROLE_PERM
   SET AI_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'termLookup,candSave,candHint,candSplit',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V57', U_PGM_ID = 'V57'
 WHERE OBJECT_ID = 'lgcColMng'
   AND AI_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'termLookup,candSave,candHint';

-- ── 3) 역할 퍼미션 — 관리자가 고친 행 ──────────────────────
-- 확인 저장(candSave)을 가진 역할 → 덩어리 나누기
UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',candSplit',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V57', U_PGM_ID = 'V57'
 WHERE OBJECT_ID = 'lgcColMng'
   AND INSTR(',' || BTN_PERM || ',', ',candSave,') > 0
   AND INSTR(',' || BTN_PERM || ',', ',candSplit,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET AI_PERM = AI_PERM || ',candSplit',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V57', U_PGM_ID = 'V57'
 WHERE OBJECT_ID = 'lgcColMng'
   AND INSTR(',' || AI_PERM || ',', ',candSave,') > 0
   AND INSTR(',' || AI_PERM || ',', ',candSplit,') = 0;

COMMIT;
