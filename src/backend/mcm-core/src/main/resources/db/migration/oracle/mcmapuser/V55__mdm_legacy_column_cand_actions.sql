-- ============================================================
-- V55: 마루 MDM 「기존 컬럼 관리」(lgcColMng) 「② 용어 대상」 동작 권한 — 6개 더하기·2개 이름 바꾸기·진행 보기를 조회로
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
-- 설계: docs/superpowers/specs/2026-12-21-legacy-column-migration-design.md §8·§12.2
--       docs/mdm/screens/lgcColMng/lgcColMng_기능설계서.md §6·§7.3
--
-- 배경: P2(용어 대상) 구현에서 BPMN 동작이 정해졌다. 동작 이름이 곧 권한이다.
--   더함(편집, 표준 관리자): candRelease(보류·반려 되돌리기)·candCollect(용어 대상 모으기)·candAdd(용어 대상 직접 넣기)·
--                          compoundAdd(합성어 직접 추가)
--   이름 바꿈(편집):        registerAlias → candAliasQuick(별칭으로 바로 등록), cancelAlias → candAliasCancel(별칭 등록 취소)
--                          — 옛 이름은 BPMN 에도 화면에도 없다
--   옮김:                   inferStatus(유추 진행 보기)를 LLM 실행에서 조회로 — 담당자도 진행을 본다
--   새 DB 는 기동 시더(MdmMenuSeeder.seedMdmLgcColMngMenu)가 넣는다. V53·V54 를 이미 적용한 DB 에는 이 파일이 바꾼다.
--   1) 오브젝트 허용 값(BTN_PERM): V54 값 그대로면 카탈로그 값(ObjPermCatalog, 42개 정렬)으로 바꾼다. 관리자가 고친 값이면
--      옛 이름 2개를 새 이름으로 바꾸고 빠진 동작을 뒤에 더한다.
--   2) 역할 퍼미션(BTN_PERM·AI_PERM): V54 값 그대로면 시더와 같은 값(조회 → 확인 저장 → 편집 → LLM 순서)으로 바꾼다.
--      관리자가 고친 값이면 옛 이름 2개를 새 이름으로 바꾸고, mapSave 를 가진 역할에 편집 동작 4개, candSearch 를 가진 역할에
--      inferStatus 를 뒤에 더한다. 그 동작이 이미 있으면 건너뛴다. AI 권한도 따로 같은 규칙이다.
--
-- 새 DB 의 Flyway 시점에는 lgcColMng 행이 없다. 그때 모든 문장은 0행이다.
-- 스키마 변경 없음. 재실행: DML 만 있다. 이미 바꾼 행은 조건에서 빠진다.
-- ============================================================

-- ── 1) 오브젝트 허용 값 ────────────────────────────────────
UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = 'boundaryStart,candAdd,candAliasCancel,candAliasQuick,candCollect,candHold,candRegister,candReject,'
       || 'candRelease,candSave,candSearch,candView,clean,compoundAdd,compoundSuggest,dictSearch,domainDraft,'
       || 'editClean,exclude,groupSame,hold,inferStart,inferStatus,inferStop,mapCancel,mapSave,mapSaveBatch,'
       || 'mapSearch,numCancel,numReplace,refUpload,release,search,split,tables,targetAdd,targetRemove,'
       || 'targetSearch,tokenSim,upload,uploadType,view',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V55', U_PGM_ID = 'V55'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM = 'boundaryStart,cancelAlias,candHold,candRegister,candReject,candSave,candSearch,candView,clean,'
       || 'compoundSuggest,dictSearch,domainDraft,editClean,exclude,groupSame,hold,inferStart,inferStatus,'
       || 'inferStop,mapCancel,mapSave,mapSaveBatch,mapSearch,numCancel,numReplace,refUpload,registerAlias,'
       || 'release,search,split,tables,targetAdd,targetRemove,targetSearch,tokenSim,upload,uploadType,view';

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = TRIM(BOTH ',' FROM REPLACE(REPLACE(',' || BTN_PERM || ',', ',registerAlias,', ',candAliasQuick,'),
                                          ',cancelAlias,', ',candAliasCancel,')),
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V55', U_PGM_ID = 'V55'
 WHERE OBJECT_ID = 'lgcColMng'
   AND (INSTR(',' || BTN_PERM || ',', ',registerAlias,') > 0 OR INSTR(',' || BTN_PERM || ',', ',cancelAlias,') > 0);

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',candAdd,candCollect,candRelease,compoundAdd',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V55', U_PGM_ID = 'V55'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || BTN_PERM || ',', ',candCollect,') = 0;

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',candAliasCancel,candAliasQuick',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V55', U_PGM_ID = 'V55'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || BTN_PERM || ',', ',candAliasQuick,') = 0;

-- ── 2) 역할 퍼미션 — V54 값 그대로인 행 ───────────────────
UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'candSave,upload,uploadType,clean,split,editClean,hold,exclude,release,targetAdd,targetRemove,'
       || 'candRegister,candHold,candReject,candRelease,candCollect,candAdd,refUpload,compoundSuggest,'
       || 'compoundAdd,candAliasQuick,candAliasCancel,mapSave,mapSaveBatch,mapCancel,groupSame,domainDraft,'
       || 'numReplace,numCancel,boundaryStart,inferStart,inferStop',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V55', U_PGM_ID = 'V55'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,candSave,upload,'
       || 'uploadType,clean,split,editClean,hold,exclude,release,targetAdd,targetRemove,candRegister,candHold,'
       || 'candReject,refUpload,compoundSuggest,registerAlias,cancelAlias,mapSave,mapSaveBatch,mapCancel,'
       || 'groupSame,domainDraft,numReplace,numCancel,boundaryStart,inferStart,inferStatus,inferStop';

UPDATE TB_MCM_SEC_ROLE_PERM
   SET AI_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'candSave,upload,uploadType,clean,split,editClean,hold,exclude,release,targetAdd,targetRemove,'
       || 'candRegister,candHold,candReject,candRelease,candCollect,candAdd,refUpload,compoundSuggest,'
       || 'compoundAdd,candAliasQuick,candAliasCancel,mapSave,mapSaveBatch,mapCancel,groupSame,domainDraft,'
       || 'numReplace,numCancel,boundaryStart,inferStart,inferStop',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V55', U_PGM_ID = 'V55'
 WHERE OBJECT_ID = 'lgcColMng'
   AND AI_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,candSave,upload,'
       || 'uploadType,clean,split,editClean,hold,exclude,release,targetAdd,targetRemove,candRegister,candHold,'
       || 'candReject,refUpload,compoundSuggest,registerAlias,cancelAlias,mapSave,mapSaveBatch,mapCancel,'
       || 'groupSame,domainDraft,numReplace,numCancel,boundaryStart,inferStart,inferStatus,inferStop';

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'candSave',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V55', U_PGM_ID = 'V55'
 WHERE OBJECT_ID = 'lgcColMng'
   AND BTN_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,candSave';

UPDATE TB_MCM_SEC_ROLE_PERM
   SET AI_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,'
       || 'candSave',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V55', U_PGM_ID = 'V55'
 WHERE OBJECT_ID = 'lgcColMng'
   AND AI_PERM = 'search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,candSave';

-- ── 3) 역할 퍼미션 — 관리자가 고친 행 ──────────────────────
-- 옛 이름 → 새 이름
UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = TRIM(BOTH ',' FROM REPLACE(REPLACE(',' || BTN_PERM || ',', ',registerAlias,', ',candAliasQuick,'),
                                          ',cancelAlias,', ',candAliasCancel,')),
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V55', U_PGM_ID = 'V55'
 WHERE OBJECT_ID = 'lgcColMng'
   AND (INSTR(',' || BTN_PERM || ',', ',registerAlias,') > 0 OR INSTR(',' || BTN_PERM || ',', ',cancelAlias,') > 0);

UPDATE TB_MCM_SEC_ROLE_PERM
   SET AI_PERM = TRIM(BOTH ',' FROM REPLACE(REPLACE(',' || AI_PERM || ',', ',registerAlias,', ',candAliasQuick,'),
                                          ',cancelAlias,', ',candAliasCancel,')),
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V55', U_PGM_ID = 'V55'
 WHERE OBJECT_ID = 'lgcColMng'
   AND (INSTR(',' || AI_PERM || ',', ',registerAlias,') > 0 OR INSTR(',' || AI_PERM || ',', ',cancelAlias,') > 0);

-- 편집(mapSave)을 가진 역할 → 편집 동작 4개
UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',candRelease,candCollect,candAdd,compoundAdd',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V55', U_PGM_ID = 'V55'
 WHERE OBJECT_ID = 'lgcColMng'
   AND INSTR(',' || BTN_PERM || ',', ',mapSave,') > 0
   AND INSTR(',' || BTN_PERM || ',', ',candCollect,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET AI_PERM = AI_PERM || ',candRelease,candCollect,candAdd,compoundAdd',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V55', U_PGM_ID = 'V55'
 WHERE OBJECT_ID = 'lgcColMng'
   AND INSTR(',' || AI_PERM || ',', ',mapSave,') > 0
   AND INSTR(',' || AI_PERM || ',', ',candCollect,') = 0;

-- 조회(candSearch)를 가진 역할 → 유추 진행 보기
UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',inferStatus',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V55', U_PGM_ID = 'V55'
 WHERE OBJECT_ID = 'lgcColMng'
   AND INSTR(',' || BTN_PERM || ',', ',candSearch,') > 0
   AND INSTR(',' || BTN_PERM || ',', ',inferStatus,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET AI_PERM = AI_PERM || ',inferStatus',
       U_USR_ID = 'FLYWAY', U_AT = SYSTIMESTAMP, U_SVC_ID = 'V55', U_PGM_ID = 'V55'
 WHERE OBJECT_ID = 'lgcColMng'
   AND INSTR(',' || AI_PERM || ',', ',candSearch,') > 0
   AND INSTR(',' || AI_PERM || ',', ',inferStatus,') = 0;

COMMIT;
