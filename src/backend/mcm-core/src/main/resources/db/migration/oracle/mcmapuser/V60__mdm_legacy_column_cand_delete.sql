-- ============================================================
-- V60: 마루 MDM 「기존 컬럼 관리」(lgcColMng) 「② 용어 대상」 동작 권한 — 용어 대상 삭제(candDelete) 더하기
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
-- 설계: docs/mdm/screens/lgcColMng/lgcColMng_기능설계서.md §6·§7.3
--
-- 배경(2026-12-22): 탭 ② 상세 [삭제]·목록 [선택 삭제 n] — 걸린 행(제외 행 뺌)이 없고 등록 끝·나눔이 아닌 용어 대상을 지운다(candDelete).
--   동작 이름이 곧 권한이다. candDelete 는 편집(표준 관리자) 묶음이다 — candReject 와 같은 자리(편집 묶음 끝).
--   새 DB 는 기동 시더(MdmMenuSeeder.seedMdmLgcColMngMenu)가 넣는다. V59 까지 적용한 DB 에는 이 파일이 바꾼다.
--   1) 오브젝트 허용 값(BTN_PERM): V59 값 그대로면 카탈로그 값(ObjPermCatalog, 49개 정렬)으로 바꾼다. 관리자가 고친 값이면 뒤에 더한다.
--   2) 역할 퍼미션(BTN_PERM·AI_PERM): V59 표준 관리자 값 그대로면 시더와 같은 값(편집 묶음 끝 numCancel 뒤)으로 바꾼다.
--      관리자가 고친 값이면 candReject 를 가진 역할에 candDelete 를 뒤에 더한다. 이미 있으면 건너뛴다. AI 권한도 같은 규칙이다.
--      담당자(조회·확인 저장)에는 더하지 않는다.
--
-- 새 DB 의 Flyway 시점에는 lgcColMng 행이 없다. 그때 모든 문장은 0행이다.
-- 스키마 변경 없음. 재실행: DML 만 있다. 이미 바꾼 행은 조건에서 빠진다.
-- ============================================================

-- ── 1) 오브젝트 허용 값 ────────────────────────────────────
UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = 'boundaryStart,candAdd,candAliasCancel,candAliasQuick,candCollect,candDelete,candHint,candHold,'
       || 'candRegister,candReject,candRelease,candRename,candSave,candSearch,candSplit,candView,clean,cleanSuggest,'
       || 'compoundAdd,compoundSuggest,dictSearch,domainDraft,editClean,exclude,groupSame,hold,inferStart,'
       || 'inferStatus,inferStop,mapCancel,mapSave,mapSaveBatch,mapSearch,numCancel,numReplace,refUpload,'
       || 'release,search,split,tables,targetAdd,targetRemove,targetSearch,termLookup,tokenSim,upload,'
       || 'uploadType,view,wordCut',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V60', U_PGM_ID = 'V60'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM = 'boundaryStart,candAdd,candAliasCancel,candAliasQuick,candCollect,candHint,candHold,candRegister,'
       || 'candReject,candRelease,candRename,candSave,candSearch,candSplit,candView,clean,cleanSuggest,'
       || 'compoundAdd,compoundSuggest,dictSearch,domainDraft,editClean,exclude,groupSame,hold,inferStart,'
       || 'inferStatus,inferStop,mapCancel,mapSave,mapSaveBatch,mapSearch,numCancel,numReplace,refUpload,'
       || 'release,search,split,tables,targetAdd,targetRemove,targetSearch,termLookup,tokenSim,upload,'
       || 'uploadType,view,wordCut';

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',candDelete',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V60', U_PGM_ID = 'V60'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || BTN_PERM || ',', ',candDelete,') = 0;

-- ── 2) 역할 퍼미션 — V59 값 그대로인 표준 관리자 행 ─────────
UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'termLookup,cleanSuggest,candSave,candHint,candSplit,candRename,wordCut,upload,uploadType,clean,split,'
       || 'editClean,hold,exclude,release,targetAdd,targetRemove,candRegister,candHold,candReject,candRelease,'
       || 'candCollect,candAdd,refUpload,compoundSuggest,compoundAdd,candAliasQuick,candAliasCancel,mapSave,'
       || 'mapSaveBatch,mapCancel,groupSame,domainDraft,numReplace,numCancel,candDelete,boundaryStart,inferStart,'
       || 'inferStop',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V60', U_PGM_ID = 'V60'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'termLookup,cleanSuggest,candSave,candHint,candSplit,candRename,wordCut,upload,uploadType,clean,split,'
       || 'editClean,hold,exclude,release,targetAdd,targetRemove,candRegister,candHold,candReject,candRelease,'
       || 'candCollect,candAdd,refUpload,compoundSuggest,compoundAdd,candAliasQuick,candAliasCancel,mapSave,'
       || 'mapSaveBatch,mapCancel,groupSame,domainDraft,numReplace,numCancel,boundaryStart,inferStart,inferStop';

UPDATE TB_MCM_SEC_ROLE_PERM
   SET AI_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'termLookup,cleanSuggest,candSave,candHint,candSplit,candRename,wordCut,upload,uploadType,clean,split,'
       || 'editClean,hold,exclude,release,targetAdd,targetRemove,candRegister,candHold,candReject,candRelease,'
       || 'candCollect,candAdd,refUpload,compoundSuggest,compoundAdd,candAliasQuick,candAliasCancel,mapSave,'
       || 'mapSaveBatch,mapCancel,groupSame,domainDraft,numReplace,numCancel,candDelete,boundaryStart,inferStart,'
       || 'inferStop',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V60', U_PGM_ID = 'V60'
 WHERE OBJECT_ID = 'lgcColMng'
   AND AI_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'termLookup,cleanSuggest,candSave,candHint,candSplit,candRename,wordCut,upload,uploadType,clean,split,'
       || 'editClean,hold,exclude,release,targetAdd,targetRemove,candRegister,candHold,candReject,candRelease,'
       || 'candCollect,candAdd,refUpload,compoundSuggest,compoundAdd,candAliasQuick,candAliasCancel,mapSave,'
       || 'mapSaveBatch,mapCancel,groupSame,domainDraft,numReplace,numCancel,boundaryStart,inferStart,inferStop';

-- ── 3) 역할 퍼미션 — 관리자가 고친 행 ──────────────────────
-- 반려(candReject, 편집)를 가진 역할 → 용어 대상 삭제
UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',candDelete',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V60', U_PGM_ID = 'V60'
 WHERE OBJECT_ID = 'lgcColMng'
   AND INSTR(',' || BTN_PERM || ',', ',candReject,') > 0
   AND INSTR(',' || BTN_PERM || ',', ',candDelete,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET AI_PERM = AI_PERM || ',candDelete',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V60', U_PGM_ID = 'V60'
 WHERE OBJECT_ID = 'lgcColMng'
   AND INSTR(',' || AI_PERM || ',', ',candReject,') > 0
   AND INSTR(',' || AI_PERM || ',', ',candDelete,') = 0;

COMMIT;
