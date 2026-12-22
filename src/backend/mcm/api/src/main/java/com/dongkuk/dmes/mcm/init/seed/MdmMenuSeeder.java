package com.dongkuk.dmes.mcm.init.seed;

import com.dongkuk.dmes.mcm.entity.SecObjType;

/**
 * mcm 이 mdm(마루 MDM) 모듈용으로 넣는 메뉴·OBJECT·역할·권한 시드 (2026-10-04 DataInitializer 분할).
 *
 * <p>대상 테이블은 모두 mcm 소유 TB_MCM_SEC_* 이다(mdm 스키마에는 쓰지 않는다). 메뉴 캐시 관리(csa/mdmCacheMng)와
 * mdm metaFeed OBJECT 를 넣는 {@link #seedMdmCacheMenus()} 도 여기 둔다.
 *
 * <p>mdm {@code MdmOasisActionVocabularyTest} 가 {@code readActions}·{@code editActions}·{@code confirmActions}·
 * {@code matrix} 선언, 모든 {@code seedMdmObjectRbac(...)} 호출, metaFeed OBJECT·layoutConfirm 메뉴 시드를 이 파일에서
 * 문자열로 읽는다. 선언 모양을 바꾸면 그 시험도 함께 고친다.
 */
public final class MdmMenuSeeder extends SeedSupport {

    public MdmMenuSeeder(SeedSupport support) {
        super(support);
    }

    /**
     * 2026-10-02 — MDM 캐시 관리(spec docs/superpowers/specs/2026-10-02-mdm-meta-cache-design.md §5.5·§6).
     *
     * <p>mdmCacheMng — 포털(mcm) 화면 OBJECT + csa 메뉴 leaf. 화면이 부르는 업무 모듈
     * /api/{m}/mdmMeta/* 는 AUTH_ONLY(proxy.ts·EndpointPermissionFilter)이고 관리 action 은 각 모듈 컨트롤러가 SYSADMIN 을 다시 본다.
     *
     * <p>metaFeed — 화면의 삭제·재등록은 MDM OASIS /api/mdm/oasis/metaFeed/save 다. BFF 권한키 mdm/metafeed/save 를 위해 OBJECT(SYSTEM_CODE=mdm)를
     * 둔다(없으면 SYSADMIN 도 403). 업무 그룹 권한(seedMdmObjectRbac)은 주지 않는다 — 강제 기록은 SYSADMIN 만이고 MDM 서비스가
     * MDM027 로 다시 막는다. 메뉴는 없다(화면이 아니다). 모두 멱등.
     */
    public void seedMdmCacheMenus() {
        insertMcmSecObjIfAbsent("mdmCacheMng", "MDM 캐시 관리", "mcm");
        insertMcmSecMenuIfAbsent("mdmCacheMng", "001", "MDM 캐시 관리", "csa", "mdmCacheMng");
        insertMcmSecObjIfAbsent("metaFeed", "MDM 메타 제공", "mdm", SecObjType.SUB);
        // 조업 계산기 위젯(2026-10-06) — BFF 권한키 mdm/rulecalc/{view,execute} 용 OBJECT. 인증만(AUTH_ONLY)이라 메뉴·그룹 RBAC 은 없다.
        insertMcmSecObjIfAbsent("ruleCalc", "조업 계산기", "mdm", SecObjType.WIDGET);
        log.info("[DataInitializer] MDM 캐시 관리 시드 — OBJECT 2(mdmCacheMng=mcm, metaFeed=mdm) + 메뉴 leaf 1(csa/mdmCacheMng)");
    }

    /**
     * mdm(마루 MDM) 메뉴 그룹 트리·RBAC 시드(TSK-01-01 샘플 화면 + TSK-01-03 메뉴 그룹·역할·화면 권한).
     *
     * <ul>
     *   <li>폴더 6: mdm(모듈 루트) + 그룹 5개 dma 용어·도메인 / dmb 레이아웃 / dmc 마스터코드 / dmd 마스터데이터 /
     *       dme 업무기준 — TB_MCM_SEC_MENU_FLD. 이름은 MdmScreenGroup·screens/README §2·m-mdm MDM_GROUPS 와 글자까지
     *       같다(TSK-01-03). leaf 가 없는 폴더는 사이드바에 나오지 않고, 화면 Task 가 leaf 를 붙이면 보인다.</li>
     *   <li>OBJECT 1: mdmSample — TB_MCM_SEC_OBJ (SYSTEM_CODE='mdm' = FE moduleId,
     *       m-mcm PORTAL_MODULE_CONFIG 의 mdm 로더로 라우팅).</li>
     *   <li>메뉴 leaf 1: parent='dma' — TB_MCM_SEC_MENU. componentPath = 'dma/mdmSample'.</li>
     *   <li>RBAC: {@link #seedMdmRbac()}(역할 2·역할 그룹 2) +
     *       {@link #seedMdmObjectRbac(String, String)}(그룹 × 역할 매트릭스, ADR-0003 D5).</li>
     * </ul>
     *
     * <p>시험 사용자는 시드하지 않는다(TSK-01-03 D10) — E2E 는 격리 DB 에 픽스처(e2e/fixtures/mdm-rbac-users.sql)로 넣는다.
     *
     * <p>TSK-01-02 D2 — TSK-01-01 이 옛 그룹으로 시드한 기존 DB 는 시드 전에 {@link #migrateMdmSampleGroupToDma()}
     * 가 UPDATE 로 이행한다(insert-if-absent 시드와 조회 때 계산되는 componentPath 때문에 리터럴만 바꾸면 기존 DB 에서
     * 화면이 열리지 않는다).
     *
     * <p>순서: 모듈 루트 mdm 의 MENU_SEQ='00000005'(analog='00000004' 다음), 그룹·화면은 폴더 안 MENU_SEQ 로 정한다.
     * 화면이 쓰는 동작 이름은 ObjPermCatalog(BPMN 에서 생성, scripts/perm/gen-obj-perm.mjs)에 둔다.
     */
    public void seedMdmMenus() {
        // ── 기존 DB 이행 — 반드시 dma 폴더 INSERT 보다 먼저(옛 폴더 행을 이름과 함께 옮긴다) ──
        migrateMdmSampleGroupToDma();

        // ── 폴더 (FLD) — root mdm(모듈 5) + group dma(용어·도메인) ──
        insertMpnFld("mdm", "00000005", "마루 MDM", null);
        insertMpnFld("dma", "00000100", "용어·도메인", "mdm");
        // ── TSK-01-03 — 나머지 메뉴 그룹 4개(MdmScreenGroup·screens/README §2 와 같은 이름) ──
        insertMpnFld("dmb", "00000200", "레이아웃",     "mdm");
        insertMpnFld("dmc", "00000300", "마스터 코드",  "mdm");
        insertMpnFld("dmd", "00000400", "마스터 데이터", "mdm");
        insertMpnFld("dme", "00000500", "업무기준",     "mdm");

        // ── OBJECT — SYSTEM_CODE='mdm' 이 FE moduleId 가 된다 ──
        insertMcmSecObjIfAbsent("mdmSample", "MDM 샘플", "mdm");
        // TSK-04-02 — 단위 마스터·용어 관리(mdm 최초의 실제 OASIS 서비스 화면, mdmSample 선례 패턴).
        insertMcmSecObjIfAbsent("unitMng", "단위 마스터", "mdm");
        insertMcmSecObjIfAbsent("termMng", "용어 관리", "mdm");

        // ── 메뉴 leaf (parent=dma) — componentPath = 'dma/mdmSample' ──
        insertMcmSecMenuIfAbsent("mdmSample", "001", "MDM 샘플", "dma", "mdmSample");
        insertMcmSecMenuIfAbsent("unitMng", "002", "단위 마스터", "dma", "unitMng");
        insertMcmSecMenuIfAbsent("termMng", "003", "용어 관리", "dma", "termMng");

        // ── TSK-01-03 — MDM 역할과 화면별 매트릭스 ──
        seedMdmRbac();
        seedMdmObjectRbac("mdmSample", "dma");
        seedMdmObjectRbac("unitMng", "dma");
        seedMdmObjectRbac("termMng", "dma");
        log.info("[DataInitializer] MDM 메뉴 시드 — 폴더 6 + OBJECT 3 + 메뉴 leaf 3 + RBAC(MDM 역할 2)");

        seedMdmDomainMngMenu();
        seedMdmCodeItemEditMenu();
        seedMdmCodeCateEditObject();
        seedMdmCodeConfirmMenu();

        // ── TSK-04-04 — 컬럼 사전(columnMng) + 용어 인라인 등록 팝업(termRegPop). 팝업은 메뉴 leaf 없이 OBJECT·권한만
        //    둔다(screens/README §3·§5 — 버튼·API 권한은 역할 매핑에서 오고 메뉴를 보지 않는다, design.md F14·F15).
        insertMcmSecObjIfAbsent("columnMng", "컬럼 사전", "mdm");
        insertMcmSecObjIfAbsent("termRegPop", "용어 인라인 등록", "mdm", SecObjType.POPUP);
        insertMcmSecMenuIfAbsent("columnMng", "004", "컬럼 사전", "dma", "columnMng");
        for (String objectId : new String[]{"columnMng", "termRegPop"}) {
            seedMdmObjectRbac(objectId, "dma");
        }
        log.info("[DataInitializer] TSK-04-04 MDM 컬럼 사전 시드 — OBJECT 2 + 메뉴 leaf 1 + RBAC(MDM 역할 4)");
        seedMdmInlineRegPopups();
        seedMdmLayoutMenus();
        seedMdmLayoutConfirmMenu();
        log.info("[DataInitializer] TSK-05-02 MDM 레이아웃 메뉴 시드 — headerMng·layoutMng");

        // ── TSK-06-02 — 마스터 코드 조회·등록(codeMng) + 마스터 코드 수정(codeEdit), 폴더 dmc. DRAFT 소유권 액션
        //    (lock·unlock·handover) 권한은 여기서 더하지 않는다 — TSK-08-02 몫(D-075).
        //    D-101(2026-09-28): codeEdit 는 codeMng 화면에 합쳐 메뉴 leaf 가 없다. 합친 화면이 codeEdit 서비스를
        //    그대로 부르므로 OBJECT·권한은 남긴다(메뉴 없는 OBJECT 도 권한 키를 받는다 — dataCsvUploadPop 과 같다).
        insertMcmSecObjIfAbsent("codeMng", "마스터 코드", "mdm");
        insertMcmSecObjIfAbsent("codeEdit", "마스터 코드 수정", "mdm", SecObjType.SUB);
        insertMcmSecMenuIfAbsent("codeMng", "001", "마스터 코드", "dmc", "codeMng");
        removeMergedMdmCodeMenus();
        for (String objectId : new String[]{"codeMng", "codeEdit"}) {
            seedMdmObjectRbac(objectId, "dmc");
        }
        log.info("[DataInitializer] TSK-06-02 MDM 마스터 코드 시드 — OBJECT 2 + 메뉴 leaf 1 + RBAC(MDM 역할 4)");
        seedMdmDataMngMenus();
        seedMdmDataItemMenus();
        seedMdmDataCsvUploadPopObject();
        seedMdmRuleMenus();
        seedMdmRuleConfirmMenu();
        seedMdmRuleSetMenus();
        seedMdmRuleSetConfirmMenu();
        seedMdmErdObject();
        seedMdmLgcColMngMenu();
    }

    /**
     * 기존 컬럼 관리(lgcColMng) — 2026-12-21 기존 컬럼 이관 설계 §12.2, 기능설계서 §1.2·§6·§7.3. 이미 채운 DB 는 mcm-core Flyway
     * V53__mdm_legacy_column_screen 이 같은 행을 넣고, V54__mdm_legacy_column_map_actions 가 뒤에 생긴 동작 7개(dictSearch·tokenSim·
     * targetSearch·targetAdd·targetRemove·mapSaveBatch·mapCancel)를, V55__mdm_legacy_column_cand_actions 가 용어 대상 동작(candRelease·
     * candCollect·candAdd·compoundAdd·candAliasQuick·candAliasCancel, registerAlias·cancelAlias 이름 바꿈, inferStatus 를 조회로)을,
     * V56__mdm_legacy_column_hint_lookup 이 사람 힌트(candHint, 확인 저장)·사전 용어 찾기(termLookup, 조회)를, V57__mdm_legacy_column_cand_split 이 덩어리 나누기(candSplit, 확인 저장)를, V58__mdm_legacy_column_cand_rename 이 낱말 바꾸기(candRename)·낱말로 자르기(wordCut, 확인 저장)를, V59__mdm_legacy_column_clean_suggest 가
     * 설명 띄어쓰기 제안(cleanSuggest, 조회 — LLM 을 쓰지만 쓰기가 없고 담당자도 설명을 고친다)을, V60__mdm_legacy_column_cand_delete 가
     * 용어 대상 삭제(candDelete, 편집 — 표준 관리자)를 더한다
     * (시더와 같은 값이라 어느 쪽이 먼저여도 중복이 없다).
     *
     * <p>메뉴는 용어·도메인(dma) 아래 컬럼 사전 바로 다음이다. 형제 순서는 MENU_SEQ(숫자) → MENU_ID 라서 컬럼 사전과 같은 004 를 주면
     * columnMng 다음·erdEdit(005) 앞에 놓인다.
     *
     * <p>그룹 매트릭스(seedMdmObjectRbac)는 쓰지 않는다. 이 화면의 동작(upload·clean·split …)은 MDM 공통 동작 16개 밖이라 매트릭스 값과
     * 화면 허용 값(ObjPermCatalog)이 겹치는 것은 search·view 뿐이다. 역할마다 동작 목록을 바로 준다(기능설계서 §6.1 권한 → §7.3 역할).
     * colMapRule(변환 규칙·이관)은 P4 에 따로 등록한다.
     */
    private void seedMdmLgcColMngMenu() {
        String objectId = "lgcColMng";
        insertMcmSecObjIfAbsent(objectId, "기존 컬럼 관리", "mdm");
        insertMcmSecMenuIfAbsent(objectId, "004", "기존 컬럼 관리", "dma", objectId);
        // 조회 — 담당자 포함
        String viewActions = "search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,termLookup,"
                + "cleanSuggest";
        // 확인 저장 — 조회 이상(담당자도, B-102·B-103·사람 힌트 B-110)
        String confirmSaveActions = "candSave,candHint,candSplit,candRename,wordCut";
        // 편집 — 표준 관리자
        // (변수 이름을 그룹 매트릭스의 editActions 와 다르게 둔다 — MdmOasisActionVocabularyTest 가 그 선언을 문자열로 찾는다)
        String lgcEditActions = "upload,uploadType,clean,split,editClean,hold,exclude,release,targetAdd,targetRemove,"
                + "candRegister,candHold,candReject,candRelease,candCollect,candAdd,refUpload,compoundSuggest,compoundAdd,"
                + "candAliasQuick,candAliasCancel,mapSave,mapSaveBatch,mapCancel,groupSame,domainDraft,numReplace,numCancel,candDelete";
        // LLM 실행 — 표준 관리자(사용량 때문에 편집과 따로 둔다). 진행 보기(inferStatus)는 조회다
        String llmActions = "boundaryStart,inferStart,inferStop";
        ensureRolePerm("MDM_STD_ADMIN", objectId,
                viewActions + "," + confirmSaveActions + "," + lgcEditActions + "," + llmActions, null);
        ensureRolePerm("MDM_STEWARD", objectId, viewActions + "," + confirmSaveActions, null);
        log.info("[DataInitializer] 기존 컬럼 관리(lgcColMng) 시드 — OBJECT 1 + 메뉴 leaf 1 + 역할 퍼미션 2");
    }

    /** ERD 설계(erdEdit) — 단계 0 의 OBJECT·권한에, 단계 1 에서 화면과 함께 메뉴 leaf(dma 폴더, 계획 S11)를 더했다. */
    private void seedMdmErdObject() {
        String objectId = "erdEdit";
        insertMcmSecObjIfAbsent(objectId, "ERD 설계", "mdm");
        // 메뉴 leaf — componentPath 'dma/erdEdit'(FE pages/dma/erdEdit/page.tsx). MENU_SEQ 005 는 dma 에서 비어 있다.
        insertMcmSecMenuIfAbsent("erdEdit", "005", "ERD 설계", "dma", "erdEdit");
        // 메뉴(단계 1)는 어느 폴더에 놓이든, 잠금·확정은 담당자(MDM_STEWARD)가 해야 하므로 CONFIRM 을 주는 dmb 매트릭스를 쓴다.
        // (dma 는 담당자에 READ 만 줘 잠금·확정 주체가 없다.) 시험(MdmOasisActionVocabularyTest)이 리터럴 인자를 읽는다.
        seedMdmObjectRbac("erdEdit", "dmb");
        log.info("[DataInitializer] ERD 설계(erdEdit) 시드 — OBJECT 1 + 메뉴 leaf 1 + RBAC(MDM 역할 2)");
    }

    /**
     * TSK-07-02 — 마루 데이터 조회·등록(dataMng)·수정(dataEdit)·카테고리 편집(dataCateEdit), 폴더 dmd. F2 가 예약한
     * MENU_SEQ 001~003. action(search·reg·view·save·delete·restore·compare)은 모두 기존 MDM 동작 목록 안에
     * 있다(D9). 순서는 폴더 안 MENU_SEQ 로 정한다.
     * D-104: dataEdit 는 dataMng 화면에 합쳐 메뉴 leaf 가 없다(dataCateEdit 는 dataItemMng 로 합침). 합친 화면이 두
     * 서비스를 그대로 부르므로 OBJECT·권한은 남기고, 이미 있는 메뉴 행은 {@link #removeMergedMdmDataMenus()} 가 지운다.
     */
    private void seedMdmDataMngMenus() {
        insertMcmSecObjIfAbsent("dataMng", "마스터 데이터", "mdm");
        insertMcmSecObjIfAbsent("dataEdit", "마스터 데이터 수정", "mdm", SecObjType.SUB);
        insertMcmSecObjIfAbsent("dataCateEdit", "카테고리 편집", "mdm", SecObjType.SUB);
        insertMcmSecMenuIfAbsent("dataMng", "001", "마스터 데이터", "dmd", "dataMng");
        removeMergedMdmDataMenus();
        for (String objectId : new String[]{"dataMng", "dataEdit", "dataCateEdit"}) {
            seedMdmObjectRbac(objectId, "dmd");
        }
        log.info("[DataInitializer] TSK-07-02 MDM 마스터 데이터 조회·등록·수정·카테고리 편집 시드 — OBJECT 3 + 메뉴 leaf 1 "
                + "+ RBAC(MDM 역할 6)");
    }

    /**
     * TSK-07-03 — 항목 편집(dmd/dataItemMng)·항목 이력(dmd/dataHistory). 부모 폴더 mdm·dmd 는 seedMdmMenus() 가 이미 멱등
     * 시드한다. OBJECT_ID = screenId = BPMN process id. action(view·search·reg·save·delete·restore)은 모두 MDM 동작 목록
     * 안에 있다(design.md D9). MENU_SEQ 001~003 은 TSK-07-02(dataMng·dataEdit·dataCateEdit) 몫으로 비워 둔다.
     * 순서는 폴더 안 MENU_SEQ 로 정한다.
     * D-104: dataHistory 는 dataItemMng 화면에 합쳐 메뉴 leaf 가 없다. OBJECT·권한은 남기고 이미 있는 메뉴 행은
     * {@link #removeMergedMdmDataMenus()} 가 지운다. 남는 메뉴 이름은 "항목 편집" 이며, 이미 시드된 DB 의
     * 옛 이름 "항목 관리" 는 {@code MENU_NM} 이 그 값 그대로일 때만 바로잡는다(commMenuMng 에서 바꾼 이름은 건드리지 않는다).
     */
    private void seedMdmDataItemMenus() {
        insertMcmSecObjIfAbsent("dataItemMng", "항목 관리", "mdm");
        insertMcmSecObjIfAbsent("dataHistory", "항목 이력", "mdm", SecObjType.SUB);
        insertMcmSecMenuIfAbsent("dataItemMng", "004", "항목 편집", "dmd", "dataItemMng");
        int renamed = nq("UPDATE MCMAPUSER.TB_MCM_SEC_MENU SET MENU_NM = :nn WHERE MENU_ID = 'dataItemMng' AND MENU_NM = :on")
                .setParameter("nn", "항목 편집").setParameter("on", "항목 관리").executeUpdate();
        if (renamed > 0) {
            log.info("[DataInitializer] D-104 — dataItemMng 메뉴 이름 보정 '항목 관리' → '항목 편집' rows={}", renamed);
        }
        for (String objectId : new String[]{"dataItemMng", "dataHistory"}) {
            seedMdmObjectRbac(objectId, "dmd");
        }
        log.info("[DataInitializer] TSK-07-03 MDM 항목 편집·이력 시드 — OBJECT 2 + 메뉴 leaf 1 + RBAC(MDM 역할 4)");
    }

    /**
     * D-104 — 마루 데이터 화면 5개를 2개로 합치며 없앤 메뉴 leaf(dataEdit·dataCateEdit·dataHistory)를 잔존 DB 에서
     * 지운다. 메뉴 행만 지운다. OBJECT·역할 매핑은 합친 화면이 세 서비스를 계속 부르므로 남긴다. 멱등(없으면 0행).
     */
    private void removeMergedMdmDataMenus() {
        for (String menuId : new String[]{"dataEdit", "dataCateEdit", "dataHistory"}) {
            // 즐겨찾기가 없앤 메뉴를 가리키면 목록에 이름 없는 행이 남으므로 메뉴보다 먼저 지운다.
            int fav = nq("DELETE FROM MCMAPUSER.TB_MCM_SEC_USER_FAVORITE WHERE MENU_ID = :m")
                    .setParameter("m", menuId).executeUpdate();
            if (fav > 0) {
                log.info("[DataInitializer] D-104 — 없앤 메뉴의 즐겨찾기 DELETE MENU_ID={} rows={}", menuId, fav);
            }
            int del = nq("DELETE FROM MCMAPUSER.TB_MCM_SEC_MENU WHERE MENU_ID = :m")
                    .setParameter("m", menuId).executeUpdate();
            if (del > 0) {
                log.info("[DataInitializer] D-104 — 합친 화면의 메뉴 leaf DELETE MENU_ID={} rows={}", menuId, del);
            }
        }
    }

    /**
     * TSK-07-04 — CSV 업로드({@code dataCsvUploadPop}). 독립 화면이 아니라 {@code dataItemMng} 화면이 여는 팝업이라
     * 메뉴 leaf 는 만들지 않는다(D2, TSK-04-04 {@code termRegPop} 선례와 같은 모양 — OBJECT·역할 매핑만 둔다).
     */
    private void seedMdmDataCsvUploadPopObject() {
        insertMcmSecObjIfAbsent("dataCsvUploadPop", "CSV 업로드", "mdm", SecObjType.POPUP);
        seedMdmObjectRbac("dataCsvUploadPop", "dmd");
        log.info("[DataInitializer] TSK-07-04 MDM CSV 업로드 팝업 시드 — OBJECT 1(메뉴 leaf 없음) + RBAC(MDM 역할 2)");
    }

    /**
     * TSK-08-02 — 업무기준(dme) 폴더의 룰 화면 두 개: 룰 조회·등록(dme/ruleMng)과 룰 화면(dme/ruleEdit). 기존 마스터관리·업무기준관리
     * 메뉴는 고치지 않고 dme 폴더 아래 새 leaf 로 등록한다. OBJECT_ID = screenId = BPMN process id(design I23·I24). action 은
     * ruleMng search·reg, ruleEdit search·view·save·delete·copy·lock·unlock·handover 이고 모두 MDM 동작 목록 안에 있다.
     * 순서는 폴더 안 MENU_SEQ 로 정한다.
     */
    private void seedMdmRuleMenus() {
        String[][] screens = {
                {"ruleMng",  "룰",      "001"},
                {"ruleEdit", "룰 화면", "002"},
        };
        for (String[] screen : screens) {
            String objectId = screen[0];
            insertMcmSecObjIfAbsent(objectId, screen[1], "mdm");
            insertMcmSecMenuIfAbsent(objectId, screen[2], screen[1], "dme", objectId);
            seedMdmObjectRbac(objectId, "dme");
        }
        log.info("[DataInitializer] TSK-08-02 MDM 룰 화면 시드 — OBJECT 2 + 메뉴 leaf 2(dme) + RBAC(MDM 역할 4)");
    }

    /**
     * TSK-08-05 — 룰 버전 확정(dme/ruleConfirm). 08-02·08-06 의 메뉴 배열은 고치지 않고 같은 dme 폴더 아래 새 leaf 로 등록한다
     * (design §6.9). MENU_SEQ 003 은 08-06 D12 가 이 Task 몫으로 비워 두었다. OBJECT_ID = screenId = BPMN process id.
     * action(search·view·validate·confirm)은 모두 기존 MDM 동작 목록 안에 있고, dme 매트릭스는 표준 관리자 READ(search·view)·
     * 담당자 CONFIRM(validate·confirm 포함)이다. 순서는 폴더 안 MENU_SEQ 로 정한다.
     */
    private void seedMdmRuleConfirmMenu() {
        insertMcmSecObjIfAbsent("ruleConfirm", "버전 확정", "mdm");
        insertMcmSecMenuIfAbsent("ruleConfirm", "003", "버전 확정", "dme", "ruleConfirm");
        seedMdmObjectRbac("ruleConfirm", "dme");
        log.info("[DataInitializer] TSK-08-05 MDM 룰 버전 확정 시드 — OBJECT 1 + 메뉴 leaf 1(dme) + RBAC(MDM 역할 2)");
    }

    /**
     * TSK-08-06 — 업무기준(dme) 폴더의 룰 세트 화면 두 개: 룰 세트 조회·등록(dme/ruleSetMng)과 룰 세트 편집(dme/ruleSetEdit). 08-02 의
     * seedMdmRuleMenus() 배열은 고치지 않고 같은 dme 폴더 아래 새 leaf 로 등록한다(design D12). OBJECT_ID = screenId = BPMN process id(I17·I18).
     * action 은 ruleSetMng search·reg, ruleSetEdit search·view·save·delete(폐기)·restore(되살리기)이고 모두 MDM 동작 목록 안에 있다.
     * 순서는 폴더 안 MENU_SEQ 로 정한다.
     */
    private void seedMdmRuleSetMenus() {
        String[][] screens = {
                {"ruleSetMng",  "룰 세트",      "004"},
                {"ruleSetEdit", "룰 세트 편집", "005"},
        };
        for (String[] screen : screens) {
            String objectId = screen[0];
            insertMcmSecObjIfAbsent(objectId, screen[1], "mdm");
            insertMcmSecMenuIfAbsent(objectId, screen[2], screen[1], "dme", objectId);
            seedMdmObjectRbac(objectId, "dme");
        }
        log.info("[DataInitializer] TSK-08-06 MDM 룰 세트 화면 시드 — OBJECT 2 + 메뉴 leaf 2(dme) + RBAC(MDM 역할 4)");
    }

    /**
     * D-144 2단계 — 룰 세트 확정(dme/ruleSetConfirm). 기존 메뉴 배열은 고치지 않고 같은 dme 폴더 아래 새 leaf 로 등록한다.
     * action(search·view·validate·confirm)은 기존 MDM 동작 목록 안에 있다(ruleConfirm 과 같다). 룰 세트 편집(ruleSetEdit)의 새 action
     * copy·lock·unlock·handover 도 이미 편집 동작 목록(editActions) 안에 있어 시드를 바꾸지 않는다. 순서는 폴더 안 MENU_SEQ 로 정한다.
     */
    private void seedMdmRuleSetConfirmMenu() {
        insertMcmSecObjIfAbsent("ruleSetConfirm", "룰 세트 확정", "mdm");
        insertMcmSecMenuIfAbsent("ruleSetConfirm", "006", "룰 세트 확정", "dme", "ruleSetConfirm");
        seedMdmObjectRbac("ruleSetConfirm", "dme");
        log.info("[DataInitializer] D-144 2단계 MDM 룰 세트 확정 시드 — OBJECT 1 + 메뉴 leaf 1(dme) + RBAC(MDM 역할 2)");
    }

    /**
     * TSK-01-03 D10 — MDM 역할 2종·역할 그룹 2종(1:1) 시드(ADR-0003 D5).
     *
     * <p>역할 ID 는 {@code ROLE_} 접두 없이 넣는다(JWT 역할 클레임이 "ROLE_" + ROLE_ID). 사용자는 역할 그룹을 거쳐서만
     * 역할을 받으므로 역할 그룹을 함께 둔다. 화면별 권한은 {@link #seedMdmObjectRbac(String, String)} 이 넣는다.
     */
    private void seedMdmRbac() {
        // TB_MCM_SEC_ROLE — 표준 관리자·담당자
        insertIfAbsent(
                "TB_MCM_SEC_ROLE", "ROLE_ID", "MDM_STD_ADMIN",
                "INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE " +
                "(ROLE_ID, ROLE_NM, ROLE_DESC, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                "VALUES ('MDM_STD_ADMIN', N'표준 관리자', N'용어·도메인·레이아웃 등록·수정(ADR-0003 D5)', 'Y', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");
        insertIfAbsent(
                "TB_MCM_SEC_ROLE", "ROLE_ID", "MDM_STEWARD",
                "INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE " +
                "(ROLE_ID, ROLE_NM, ROLE_DESC, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                "VALUES ('MDM_STEWARD', N'담당자', N'마스터코드·마스터데이터·업무기준 편집과 버전 확정(ADR-0003 D5)', 'Y', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");

        // TB_MCM_SEC_ROLEGROUP — 역할 그룹 1:1
        insertIfAbsent(
                "TB_MCM_SEC_ROLEGROUP", "ROLE_GROUP_ID", "ROLE_GROUP_MDM_STD_ADMIN",
                "INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLEGROUP " +
                "(ROLE_GROUP_ID, ROLE_GROUP_NM, ROLE_GROUP_DESC, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                "VALUES ('ROLE_GROUP_MDM_STD_ADMIN', N'MDM 표준 관리자 그룹', N'MDM 표준 관리자 역할 그룹', 'Y', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");
        insertIfAbsent(
                "TB_MCM_SEC_ROLEGROUP", "ROLE_GROUP_ID", "ROLE_GROUP_MDM_STEWARD",
                "INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLEGROUP " +
                "(ROLE_GROUP_ID, ROLE_GROUP_NM, ROLE_GROUP_DESC, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                "VALUES ('ROLE_GROUP_MDM_STEWARD', N'MDM 담당자 그룹', N'MDM 담당자 역할 그룹', 'Y', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");

        // TB_MCM_SEC_ROLEGROUP_MAPPING — (그룹, 역할)
        for (String roleId : new String[]{"MDM_STD_ADMIN", "MDM_STEWARD"}) {
            String groupId = "ROLE_GROUP_" + roleId;
            insertIfAbsentComposite(
                    "TB_MCM_SEC_ROLEGROUP_MAPPING",
                    new String[]{"ROLE_GROUP_ID", "ROLE_ID"},
                    new String[]{groupId,         roleId},
                    "INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLEGROUP_MAPPING (ROLE_GROUP_ID, ROLE_ID" + AUDIT_COLS + ") " +
                    "VALUES ('" + groupId + "', '" + roleId + "'" + AUDIT_VALS + ")");
        }
    }

    /**
     * D-168 — 컬럼 사전의 새 도메인(domainRegPop)·새 마스터 코드(codeRegPop) 팝업. 메뉴 leaf 없이 OBJECT·권한만 둔다(termRegPop 과 같은
     * 모양). 처음 배정: 새 도메인은 dma 매트릭스(컬럼 사전과 같다), 새 마스터 코드는 dmb 매트릭스(표준 관리자 등록, 담당자 등록·확정).
     * 권한은 나중에 다시 정한다 — 서비스는 역할을 보지 않고 이 OBJECT × 동작만 본다. 기존 DB 는 Flyway V42 가 같은 값을 넣는다.
     */
    private void seedMdmInlineRegPopups() {
        insertMcmSecObjIfAbsent("domainRegPop", "새 도메인 등록", "mdm", SecObjType.POPUP);
        insertMcmSecObjIfAbsent("codeRegPop", "새 마스터 코드 등록", "mdm", SecObjType.POPUP);
        seedMdmObjectRbac("domainRegPop", "dma");
        seedMdmObjectRbac("codeRegPop", "dmb");
        log.info("[DataInitializer] D-168 MDM 인라인 등록 팝업 시드 — OBJECT 2 + RBAC(MDM 역할 4)");
    }

    /**
     * TSK-01-03 D10 — MDM 화면 OBJECT 하나에 그룹 × 역할 매트릭스(ADR-0003 D5)를 퍼미션 행(TB_MCM_SEC_ROLE_PERM)으로 넣는다.
     *
     * <p>화면 Task 는 OBJECT·leaf 시드 뒤 이 메서드를 한 줄 부른다(TSK-01-03 D10). SYSADMIN 은 여기 없다 — 퍼미션 행 없이 오브젝트
     * 허용 값으로 계산한다(D13). 매트릭스와 동작 목록은 mdm 계약 MdmPermissions.MATRIX·*_ACTIONS 와 같다. 이 모듈은 mdm lib 을
     * 의존하지 않아 문자열로 적고, mdm MdmOasisActionVocabularyTest 가 아래 선언을 문자열로 읽어 대조한다.
     *
     * @param objectId  TB_MCM_SEC_OBJ.OBJECT_ID(= screenId)
     * @param groupCode 메뉴 그룹 코드 dma~dme. 모르는 값이면 기동 실패
     */
    private void seedMdmObjectRbac(String objectId, String groupCode) {
        // READ ⊂ EDIT ⊂ CONFIRM (MdmPermissions.*_ACTIONS 와 같은 순서).
        // TSK-08-02 D4 — DRAFT 소유권 액션 lock·unlock·handover 는 EDIT 부터(restore 뒤).
        String readActions = "search,view,export,compare";
        String editActions = readActions + ",save,delete,reg,import,validate,execute,copy,restore,lock,unlock,handover";
        String confirmActions = editActions + ",confirm";
        java.util.Map<String, java.util.Map<String, String>> matrix = java.util.Map.of(
                "dma", java.util.Map.of("MDM_STD_ADMIN", editActions, "MDM_STEWARD", readActions),
                "dmb", java.util.Map.of("MDM_STD_ADMIN", editActions, "MDM_STEWARD", confirmActions),
                "dmc", java.util.Map.of("MDM_STD_ADMIN", readActions, "MDM_STEWARD", confirmActions),
                "dmd", java.util.Map.of("MDM_STD_ADMIN", readActions, "MDM_STEWARD", editActions),
                "dme", java.util.Map.of("MDM_STD_ADMIN", readActions, "MDM_STEWARD", confirmActions));
        java.util.Map<String, String> byRole = matrix.get(groupCode);
        if (byRole == null) {
            throw new IllegalStateException("[DataInitializer] 알 수 없는 MDM 메뉴 그룹: " + groupCode);
        }
        for (String roleId : new String[]{"MDM_STD_ADMIN", "MDM_STEWARD"}) {
            ensureRolePerm(roleId, objectId, byRole.get(roleId), null);
        }
    }

    // TSK-01-02 D2 — TSK-01-01 이 옛 그룹 mdt 로 시드한 기존 DB 를 dma 로 옮긴다.
    // UPDATE 만 쓴다(DELETE 없음). 새 DB 에서는 영향 행 0 이라 아무 일도 하지 않는다(멱등).
    // 순서: leaf 부모 → 자식 폴더 부모 → 폴더 PK·이름(dma 가 없을 때만) → 즐겨찾기 경로(FULL_ID = componentPath).
    // dma·mdt 가 둘 다 있으면 mdt 폴더 행은 남긴다 — 자식이 없어 사이드바에 보이지 않고, 삭제는 사용자 확인 대상이다.
    private void migrateMdmSampleGroupToDma() {
        int leaf = nq("UPDATE MCMAPUSER.TB_MCM_SEC_MENU SET PARENT_MENU_ID = 'dma' WHERE PARENT_MENU_ID = 'mdt'").executeUpdate();
        int childFld = nq("UPDATE MCMAPUSER.TB_MCM_SEC_MENU_FLD SET PARENT_MENU_ID = 'dma' WHERE PARENT_MENU_ID = 'mdt'").executeUpdate();
        Number dmaExists = (Number) nq("SELECT COUNT(*) FROM MCMAPUSER.TB_MCM_SEC_MENU_FLD WHERE MENU_ID = 'dma'").getSingleResult();
        int fld = 0;
        if (dmaExists == null || dmaExists.intValue() == 0) {
            fld = nq("UPDATE MCMAPUSER.TB_MCM_SEC_MENU_FLD SET MENU_ID = 'dma', MENU_NM = N'용어·도메인' WHERE MENU_ID = 'mdt'").executeUpdate();
        }
        int fav = nq("UPDATE MCMAPUSER.TB_MCM_SEC_USER_FAVORITE SET FULL_ID = 'dma/mdmSample' WHERE FULL_ID = 'mdt/mdmSample'").executeUpdate();
        if (leaf + childFld + fld + fav > 0) {
            log.info("[DataInitializer] MDM 샘플 그룹 이행 mdt → dma — leaf {} · 자식 폴더 {} · 폴더 {} · 즐겨찾기 {}행",
                    leaf, childFld, fld, fav);
        }
    }

    /**
     * TSK-04-03 — 도메인 관리 화면(dma/domainMng). 기존 마스터관리·업무기준관리 메뉴는 고치지 않고 dma 폴더 아래 새 leaf 로
     * 등록한다(design.md §3.9). 부모 폴더 mdm·dma 는 seedMdmMenus() 가 이미 멱등 시드한다. OBJECT_ID = screenId = BPMN
     * process id(불변 I17). action(search·view·validate·execute·save)은 모두 기존 MDM 동작 목록 안에 있다.
     * screens/README §3 순서는 unitMng·termMng·domainMng·columnMng 다. 실제 순서는 dma 안 MENU_SEQ 로 정한다.
     */
    private void seedMdmDomainMngMenu() {
        insertMcmSecObjIfAbsent("domainMng", "도메인 관리", "mdm");
        insertMcmSecMenuIfAbsent("domainMng", "001", "도메인 관리", "dma", "domainMng");
        seedMdmObjectRbac("domainMng", "dma");
    }

    /**
     * TSK-06-03 — 코드 편집 화면(dmc/codeItemEdit). 기존 마스터관리 메뉴는 고치지 않고 dmc 폴더 아래 새 leaf 로 등록한다
     * (design.md §3 커밋 C). 부모 폴더 mdm·dmc 는 seedMdmMenus() 가 이미 멱등 시드한다. OBJECT_ID = screenId = BPMN
     * process id. action(search·view·compare·validate·save·restore·execute)은 모두 기존 MDM 동작 목록 안에 있고, dmc 매트릭스는
     * 표준 관리자 READ·담당자 CONFIRM 이다. screens/README §3 순서(codeMng·codeItemEdit·codeConfirm,
     * D-101 로 codeEdit·codeCateEdit 메뉴 없음)의 둘째 자리다. 실제 순서는 dmc 안 MENU_SEQ 로 정한다.
     */
    private void seedMdmCodeItemEditMenu() {
        insertMcmSecObjIfAbsent("codeItemEdit", "코드 편집", "mdm");
        insertMcmSecMenuIfAbsent("codeItemEdit", "003", "코드 편집", "dmc", "codeItemEdit");
        seedMdmObjectRbac("codeItemEdit", "dmc");
    }

    /**
     * TSK-06-04 — 카테고리 편집(codeCateEdit) OBJECT·권한. OBJECT_ID = BPMN process id. action(search·view·compare·
     * validate·save·restore)은 모두 기존 MDM 동작 목록 안에 있고, dmc 매트릭스는 표준 관리자 READ·담당자 CONFIRM 이다.
     * D-101(2026-09-28): 화면은 코드 편집(codeItemEdit)의 카테고리 탭으로 합쳐 메뉴 leaf 가 없다. 그 탭이 codeCateEdit
     * 서비스를 그대로 부르므로 OBJECT·권한만 둔다. 이미 있는 메뉴 행은 {@link #removeMergedMdmCodeMenus()} 가 지운다.
     */
    private void seedMdmCodeCateEditObject() {
        insertMcmSecObjIfAbsent("codeCateEdit", "카테고리 편집", "mdm", SecObjType.SUB);
        seedMdmObjectRbac("codeCateEdit", "dmc");
    }

    /**
     * D-101(2026-09-28) — 마스터 코드 화면 4개를 2개로 합치며 없앤 메뉴 leaf(codeEdit·codeCateEdit)를 잔존 DB 에서 지운다.
     * 메뉴 행만 지운다. OBJECT·역할 매핑은 합친 화면이 두 서비스를 계속 부르므로 남긴다. 멱등(없으면 0행).
     */
    private void removeMergedMdmCodeMenus() {
        for (String menuId : new String[]{"codeEdit", "codeCateEdit"}) {
            // 즐겨찾기가 없앤 메뉴를 가리키면 목록에 이름 없는 행이 남으므로 메뉴보다 먼저 지운다.
            int fav = nq("DELETE FROM MCMAPUSER.TB_MCM_SEC_USER_FAVORITE WHERE MENU_ID = :m")
                    .setParameter("m", menuId).executeUpdate();
            if (fav > 0) {
                log.info("[DataInitializer] D-101 — 없앤 메뉴의 즐겨찾기 DELETE MENU_ID={} rows={}", menuId, fav);
            }
            int del = nq("DELETE FROM MCMAPUSER.TB_MCM_SEC_MENU WHERE MENU_ID = :m")
                    .setParameter("m", menuId).executeUpdate();
            if (del > 0) {
                log.info("[DataInitializer] D-101 — 합친 화면의 메뉴 leaf DELETE MENU_ID={} rows={}", menuId, del);
            }
        }
    }

    /**
     * TSK-06-05 — 버전 확정(dmc/codeConfirm). 기존 마스터관리 메뉴는 고치지 않고 dmc 폴더 아래 새 leaf 로 등록한다
     * (design.md §6.8). 부모 폴더 mdm·dmc 는 seedMdmMenus() 가 이미 멱등 시드한다. OBJECT_ID = screenId = BPMN process id.
     * action(search·view·validate·confirm)은 모두 기존 MDM 동작 목록 안에 있고, dmc 매트릭스는 표준 관리자 READ(search·view)·
     * 담당자 CONFIRM(validate·confirm 포함)이다. screens/README §3 순서의 셋째 자리(D-101)다.
     * 실제 순서는 dmc 안 MENU_SEQ 로 정한다.
     */
    private void seedMdmCodeConfirmMenu() {
        insertMcmSecObjIfAbsent("codeConfirm", "버전 확정", "mdm");
        insertMcmSecMenuIfAbsent("codeConfirm", "005", "버전 확정", "dmc", "codeConfirm");
        seedMdmObjectRbac("codeConfirm", "dmc");
    }

    /**
     * TSK-05-02 — 전문 헤더 정의(dmb/headerMng)·전문 레이아웃(dmb/layoutMng). 기존 마스터관리·업무기준관리 메뉴는 고치지 않고
     * 이미 시드된 dmb "레이아웃" 폴더 아래 새 leaf 로 등록한다. OBJECT_ID = screenId = BPMN process id. action(search·view·save)은
     * 모두 기존 MDM 동작 목록 안에 있다(design.md D8). 순서는 폴더 안 MENU_SEQ 로 정한다.
     */
    private void seedMdmLayoutMenus() {
        insertMcmSecObjIfAbsent("headerMng", "전문 헤더 정의", "mdm");
        insertMcmSecObjIfAbsent("layoutMng", "전문 레이아웃", "mdm");
        insertMcmSecMenuIfAbsent("headerMng", "001", "전문 헤더 정의", "dmb", "headerMng");
        insertMcmSecMenuIfAbsent("layoutMng", "002", "전문 레이아웃", "dmb", "layoutMng");
        for (String objectId : new String[]{"headerMng", "layoutMng"}) {
            seedMdmObjectRbac(objectId, "dmb");
        }
        log.info("[DataInitializer] TSK-05-02 MDM 레이아웃 시드 — OBJECT 2 + 메뉴 leaf 2 + RBAC(MDM 역할 4)");
    }

    /**
     * D-144 3단계 — 레이아웃 확정(dmb/layoutConfirm, 전문·헤더 공용). 05-02 의 seedMdmLayoutMenus() 배열은 고치지 않고 같은 dmb 폴더
     * 아래 새 leaf 로 등록한다. action(search·view·validate·confirm)은 기존 MDM 동작 목록 안에 있다. DMB 담당자는 CONFIRM 이다
     * (이미 READ 로 시드된 DB 는 {@link #ensureRolePerm} 이 빠진 동작만 덧붙인다).
     */
    private void seedMdmLayoutConfirmMenu() {
        insertMcmSecObjIfAbsent("layoutConfirm", "레이아웃 확정", "mdm");
        insertMcmSecMenuIfAbsent("layoutConfirm", "003", "레이아웃 확정", "dmb", "layoutConfirm");
        seedMdmObjectRbac("layoutConfirm", "dmb");
        // 이미 시드된 headerMng·layoutMng 에도 담당자 CONFIRM 동작을 더한다(빠진 동작만)
        seedMdmObjectRbac("headerMng", "dmb");
        seedMdmObjectRbac("layoutMng", "dmb");
        log.info("[DataInitializer] D-144 MDM 레이아웃 확정 시드 — OBJECT 1 + 메뉴 leaf 1(dmb) + RBAC, dmb 담당자 CONFIRM");
    }
}
