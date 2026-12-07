package com.dongkuk.dmes.mcm.init.seed;

/**
 * mcm 메뉴 트리(TB_MCM_SEC_MENU / TB_MCM_SEC_MENU_FLD)와 부서 LoV(TB_MCM_DEPT_INFO) 시드 (2026-10-04 DataInitializer 분할).
 */
public final class McmMenuSeeder extends SeedSupport {

    public McmMenuSeeder(SeedSupport support) {
        super(support);
    }

    /**
     * 권한관리 그룹 폴더(2026-12-03 사용자 요청 — 시스템관리의 메뉴·권한 화면을 따로 뺀다). 공통관리(mcm) 아래 시스템관리(csa) 다음.
     * 기존 DB 는 Flyway mcmapuser {@code V38__perm_menu_folder} 가 같은 폴더를 만들고 화면을 옮긴다(사용자 관리는 {@code V39__user_menu_back} 이 시스템관리로 되돌린다).
     */
    static final String PERM_FOLDER = "cmc";

    /**
     * 화면 코드 경로의 그룹(FE 페이지 등록부 키 {@code csa/<화면>}, 즐겨찾기 FULL_ID). 메뉴 폴더와 따로 간다 —
     * 메뉴는 권한관리로 옮겨도 경로는 csa 로 둔다. OBJECT FORM_URL 이 이 값을 고정한다({@link #pinFormUrl(String)}).
     */
    static final String CODE_GROUP = "csa";

    /**
     * TB_MCM_SEC_MENU 시드 — 메뉴 트리 csa 화면 leaf (화면 leaf 만). 멱등 (복합 PK MENU_ID + MENU_SEQ).
     *
     * <p>SecUserService.getMyMenus / getMyMenusTree 가 본 시드를 읽어 myMenus / myMenusTree 응답을 만든다.
     * 본 시드가 없으면 myMenus 가 빈 배열을 반환하여 FE 사이드바 메뉴가 표시되지 않는다.
     *
     * <p>구조 (2026-06-02 R3 P1 round 3 — 데이터 구조 분리 / 사용자 결정):
     * <ul>
     *   <li><b>TB_MCM_SEC_MENU 에는 화면 (leaf) 만 보관.</b> 모듈/그룹 폴더 (mcm / csa)
     *       2 row 는 {@code TB_MCM_SEC_MENU_FLD} 가 owner — 본 테이블에 INSERT ✗.</li>
     *   <li>권한관리 leaf 6 (PARENT_MENU_ID="cmc", 2026-12-03 시스템관리 csa 에서 이동): commObjMng / commMenuMng / commRoleMng /
     *       commRoleGrpMng / commPermMng / commUserRoleCopy. 화면 코드 경로는 csa/&lt;화면&gt; 그대로다.</li>
     *   <li>시스템관리 leaf (PARENT_MENU_ID="csa"): commUserMng(2026-12-03 사용자 결정 — 시스템관리에 둔다)</li>
     *   <li>2026-10-16 — 옛 마스터코드·업무기준 프로그램(cma 2·cme 1·cmb 4 화면, cmz 팝업 5, csa commSyncMng)과
     *       그 폴더(cma·cme·cmb·cmz)는 걷어냈다(후속은 mdm). 이미 적재된 DB 의 행은 Flyway mcmapuser V17 이 지운다.</li>
     * </ul>
     *
     * <p>표시 순서는 같은 부모(PARENT_MENU_ID) 안의 MENU_SEQ 로 정한다(숫자 비교, 같으면 MENU_ID).
     * 2026-11-27 — 트리 위치를 7자리로 적던 FULL_SEQ 컬럼은 없앴다.
     *
     * <p>OBJECT_ID 는 TB_MCM_SEC_OBJ 의 OBJECT_ID (=화면식별자) 와 1:1 매칭 — 권한 chain (SecUser → SecUserMapping →
     * SecRoleGroupMapping → SecRoleMapping.OBJECT_ID) 검증용. 모든 leaf row 는 OBJECT_ID 보유.
     *
     * <p>정정 처리 (round 3 — 직전 worker 가 SEC_MENU 에 잘못 적재한 모듈/그룹 4 row 제거):
     * <ol>
     *   <li>legacy {@code grp-cma}/{@code grp-csa}/{@code grp-cme} 와 신규 {@code mcm}/{@code cma}/{@code csa}/
     *       {@code cme} 폴더 row 가 SEC_MENU 에 잔존하면 DELETE. SEC_MENU_FLD 만 폴더 owner.</li>
     *   <li>csa leaf 의 PARENT_MENU_ID 를 csa 로 멱등 정정 ({@link #applyR3ParentMenuIds()}).</li>
     * </ol>
     */
    public void seedMcmSecMenu() {
        // R3 P1 round 3 — SEC_MENU 의 폴더 row (모듈/그룹) 정리:
        //  - swapLegacyGrpMenuIds: SEC_MENU_FLD 의 legacy grp-* swap (FLD owner 정합 보장)
        //  - cleanupLegacyFolderRowsInSecMenu: SEC_MENU 의 폴더 row (mcm/cma/csa/cme + grp-*) DELETE
        //  자식 FK (leaf 의 PARENT_MENU_ID='cma'/'csa'/'cme' 등) 는 SEC_MENU 내부 참조이며 외래키 제약이 ✗
        //  (entity 미선언) → 부모 row DELETE 가능. 자식 leaf 는 그대로 유지.
        swapLegacyGrpMenuIds();
        cleanupLegacyFolderRowsInSecMenu();

        // 메뉴·권한 화면 leaf 6 — PARENT_MENU_ID = 권한관리(cmc, 2026-12-03 시스템관리에서 이동). 사용자 관리만 시스템관리(csa)에 둔다. 순서는 MENU_SEQ, 같으면 MENU_ID 다.
        insertMcmSecMenuIfAbsent("commObjMng",        "001", "OBJECT 관리",            PERM_FOLDER, "commObjMng");
        insertMcmSecMenuIfAbsent("commMenuMng",       "001", "메뉴 관리",              PERM_FOLDER, "commMenuMng");
        insertMcmSecMenuIfAbsent("commRoleMng",       "001", "역할 관리",              PERM_FOLDER, "commRoleMng");
        insertMcmSecMenuIfAbsent("commRoleGrpMng",    "001", "역할 그룹 관리",         PERM_FOLDER, "commRoleGrpMng");
        insertMcmSecMenuIfAbsent("commUserMng",       "001", "사용자 관리",            "csa", "commUserMng");
        insertMcmSecMenuIfAbsent("commPermMng",       "001", "PERMISSION 관리",        PERM_FOLDER, "commPermMng");
        // 2026-12-02 — 팀 기본 권한(4단계)이 대신하므로 메뉴를 내린다. 화면·오브젝트·퍼미션은 그대로.
        //   이번 기동에서 행을 새로 넣을 때만 USE_TP='N' 으로 한다(새 DB). 기존 DB 는 V36 이 한 번 내렸고,
        //   관리자가 메뉴 관리에서 다시 켠 값은 부팅마다 되돌리지 않는다.
        boolean roleCopyMenuExists = ((Number) nq("SELECT COUNT(*) FROM MCMAPUSER.TB_MCM_SEC_MENU WHERE MENU_ID = :m")
                .setParameter("m", "commUserRoleCopy").getSingleResult()).intValue() > 0;
        insertMcmSecMenuIfAbsent("commUserRoleCopy",  "001", "사용자 권한 일괄 등록",  PERM_FOLDER, "commUserRoleCopy");
        if (!roleCopyMenuExists) {
            ensureMenuUseTp("commUserRoleCopy", "N");
        }

        // 화면 코드 경로를 csa/<화면> 으로 고정한다 — 메뉴 위치(cmc)로 경로가 만들어지지 않게(MenuFinalizer 보다 먼저).
        for (String objId : new String[]{"commObjMng", "commMenuMng", "commRoleMng", "commRoleGrpMng",
                "commPermMng", "commUserRoleCopy"}) {
            pinFormUrl(objId);
        }

        // 잔존 DB 에서 leaf 의 부모가 틀어진 행을 바로잡는다(멱등).
        int updatedParent = applyR3ParentMenuIds();
        log.info("[DataInitializer] SEC_MENU UPDATE — leaf PARENT_MENU_ID rows={}", updatedParent);
    }

    /**
     * R3 P1 round 3 (2026-06-02) — TB_MCM_SEC_MENU 에서 폴더 (모듈/그룹) row 제거.
     *
     * <p>사용자 결정: 메인 그리드 조회 시 메뉴 폴더 표시 ✗. TB_MCM_SEC_MENU 는 화면 (leaf) 만 보관.
     * 모듈/그룹 폴더는 TB_MCM_SEC_MENU_FLD 가 owner.
     *
     * <p>처리 대상 (잔존 DB only — 신규 클린 DB 무영향):
     * <ul>
     *   <li>legacy R3 P1 시드: {@code mcm} / {@code cma} / {@code csa} / {@code cme} (PARENT_MENU_ID IS NULL or 'mcm')</li>
     *   <li>legacy cycle 1 시드: {@code grp-cma} / {@code grp-csa} / {@code grp-cme}</li>
     * </ul>
     *
     * <p>자식 leaf row (PARENT_MENU_ID='cma'/'csa'/'cme') 는 entity 미선언 = FK 제약 ✗ 라 부모 폴더 row DELETE
     * 가능. 자식 leaf 는 그대로 유지하며 PARENT_MENU_ID 값만 SEC_MENU_FLD.MENU_ID 를 참조하는 의미가 된다.
     */
    private void cleanupLegacyFolderRowsInSecMenu() {
        String[] folderIds = {"mcm", "cma", "csa", "cme", "grp-cma", "grp-csa", "grp-cme"};
        int totalDeleted = 0;
        for (String id : folderIds) {
            int del = nq(
                    "DELETE FROM MCMAPUSER.TB_MCM_SEC_MENU WHERE MENU_ID = :m")
                    .setParameter("m", id).executeUpdate();
            if (del > 0) {
                log.info("[DataInitializer] R3 round3 — SEC_MENU 폴더 row DELETE MENU_ID={} rows={}", id, del);
                totalDeleted += del;
            }
        }
        if (totalDeleted > 0) {
            log.info("[DataInitializer] R3 round3 — SEC_MENU 폴더 row 총 DELETE rows={} (폴더 owner=SEC_MENU_FLD 만)", totalDeleted);
        }
    }

    /**
     * R3 P1 round 3 (2026-06-02) — 잔존 grp- 접두 row 처리.
     *
     * <p>대상 테이블 정합 (round 3 — 데이터 구조 분리):
     * <ul>
     *   <li><b>TB_MCM_SEC_MENU_FLD</b> (폴더 owner): legacy grp-cma/grp-csa/grp-cme 를 신규 cma/csa/cme 로 swap.
     *       PARENT_MENU_ID FK 도 동시 swap.</li>
     *   <li><b>TB_MCM_SEC_MENU</b> (화면 leaf owner): 폴더 row 는 본 테이블에 존재 ✗ 가 정합 —
     *       PARENT_MENU_ID 의 legacy 값만 신규로 swap. 폴더 row 자체 (grp-* / mcm / cma / csa / cme) 는
     *       {@link #cleanupLegacyFolderRowsInSecMenu()} 가 DELETE.</li>
     * </ul>
     *
     * <p>FK 순서: 자식 PARENT_MENU_ID 먼저 swap → 부모 PK swap (FLD 만). PK 충돌 시 legacy DELETE.
     */
    private void swapLegacyGrpMenuIds() {
        // 2026-10-16 — grp-cma·grp-cme 는 뺐다. 옛 그룹 cma·cme 를 걷어냈으므로 되살리지 않는다(cleanupLegacyFolderRowsInSecMenu 가 지운다).
        String[] legacy = {"grp-csa"};
        String[] target = {"csa"};
        for (int i = 0; i < legacy.length; i++) {
            String oldId = legacy[i];
            String newId = target[i];
            // (a) TB_MCM_SEC_MENU 자식 PARENT_MENU_ID swap (leaf 의 부모 참조만 정정 — 폴더 row 자체는 cleanup 가 DELETE)
            int childMenu = nq(
                    "UPDATE MCMAPUSER.TB_MCM_SEC_MENU SET PARENT_MENU_ID = :n WHERE PARENT_MENU_ID = :o")
                    .setParameter("o", oldId).setParameter("n", newId).executeUpdate();
            // (b) TB_MCM_SEC_MENU_FLD 자식 PARENT_MENU_ID swap (폴더 children)
            int childFld = nq(
                    "UPDATE MCMAPUSER.TB_MCM_SEC_MENU_FLD SET PARENT_MENU_ID = :n WHERE PARENT_MENU_ID = :o")
                    .setParameter("o", oldId).setParameter("n", newId).executeUpdate();
            // (c) TB_MCM_SEC_MENU_FLD 폴더 row 자체 PK swap (신규 PK 존재 시 legacy DELETE)
            Number newExistsFld = (Number) nq(
                    "SELECT COUNT(*) FROM MCMAPUSER.TB_MCM_SEC_MENU_FLD WHERE MENU_ID = :n")
                    .setParameter("n", newId).getSingleResult();
            if (newExistsFld != null && newExistsFld.intValue() > 0) {
                int delFld = nq(
                        "DELETE FROM MCMAPUSER.TB_MCM_SEC_MENU_FLD WHERE MENU_ID = :o")
                        .setParameter("o", oldId).executeUpdate();
                if (delFld > 0) {
                    log.info("[DataInitializer] R3 round3 grp- legacy delete (신규 PK 충돌) — MENU_FLD MENU_ID={} rows={}", oldId, delFld);
                }
            } else {
                int updFld = nq(
                        "UPDATE MCMAPUSER.TB_MCM_SEC_MENU_FLD SET MENU_ID = :n WHERE MENU_ID = :o")
                        .setParameter("o", oldId).setParameter("n", newId).executeUpdate();
                if (updFld > 0) {
                    log.info("[DataInitializer] R3 round3 grp- legacy swap — MENU_FLD MENU_ID {}→{} rows={}", oldId, newId, updFld);
                }
            }
            if (childMenu > 0 || childFld > 0) {
                log.info("[DataInitializer] R3 round3 grp- child PARENT_MENU_ID swap — MENU={} MENU_FLD={} ({}→{})",
                        childMenu, childFld, oldId, newId);
            }
        }
    }

    /**
     * R3 P1 round 3 (2026-06-02) — TB_MCM_SEC_MENU 의 그룹 leaf PARENT_MENU_ID 를 멱등 정정한다.
     *
     * <p>잔존 DB 에서 부모가 자기 자신이나 다른 값으로 잘못 시드된 행을 목표 폴더(csa, 메뉴·권한 화면은 2026-12-03 부터 cmc)로 되돌린다. 폴더 행은
     * SEC_MENU_FLD 가 owner 라 대상이 아니다. 2026-11-27 — 같은 UPDATE 가 함께 쓰던 FULL_SEQ 는 컬럼과 함께 뺐다.
     *
     * <p>{@code SeedSupport.ensureMenuParent} 와 같이 이 배열도 부모를 덮어쓴다. 두 곳의 목표 부모가 어긋나면
     * 부팅마다 값이 왕복하므로 함께 고친다.
     *
     * @return UPDATE 영향 행 수 합산 (정보용)
     */
    private int applyR3ParentMenuIds() {
        // {menuId, parentMenuId}
        String[][] rows = {
            {"commObjMng",            PERM_FOLDER},
            {"commMenuMng",           PERM_FOLDER},
            {"commRoleMng",           PERM_FOLDER},
            {"commRoleGrpMng",        PERM_FOLDER},
            {"commUserMng",           "csa"},
            {"commPermMng",           PERM_FOLDER},
            {"commUserRoleCopy",      PERM_FOLDER},
            {"mdmCacheMng",               "csa"},   // 2026-10-02 MDM 캐시 관리
            {"searchDefaultsSample",      "csa"},   // 2026-10-07 조회 기본값 샘플(local 전용 시드) — 행이 있는 DB 에서만 적용된다
            {"jobSchedMng",               "csa"},   // 2026-10-09 예약 작업 관리
        };
        int total = 0;
        for (String[] r : rows) {
            // 2026-06-05 — PK = MENU_ID 단독이므로 MENU_ID 로 단건 매칭한다.
            int n = nq(
                    "UPDATE MCMAPUSER.TB_MCM_SEC_MENU SET PARENT_MENU_ID = :p " +
                    "WHERE MENU_ID = :m")
                    .setParameter("p", r[1])
                    .setParameter("m", r[0])
                    .executeUpdate();
            total += n;
        }
        return total;
    }

    /**
     * TB_MCM_SEC_MENU_FLD 시드 — 메뉴 폴더 트리 2 row (mcm root + 업무 group csa).
     *
     * <p>commMenuMng 분석리포트 §9.3 정합 — 본 4 컬럼 (MENU_ID PK / MENU_SEQ 정렬 / MENU_NM / PARENT_MENU_ID).
     * As-Is 의도는 폴더 (디렉토리) 트리만 보유 → leaf 화면 행은 별도 매핑 (TB_MCM_SEC_MENU). 본 시드는
     * mcm root 1 + 업무 group 1 (csa) = 2 row 적재. 2026-10-16 — 옛 그룹 cma·cme·cmb·cmz 는 걷어냈다(Flyway mcmapuser V17).
     *
     * <p>SecMenuNativeRepository.searchMenuFld 의 CTE WITH RECURSIVE 가:
     * <ul>
     *   <li>anchor = PARENT_MENU_ID IS NULL → mcm 1 row (LEV=0)</li>
     *   <li>recursive = child.PARENT_MENU_ID = parent.MENU_ID → group 1 row (LEV=1)</li>
     * </ul>
     *
     * <p>MENU_VIEW_YN 은 값을 두지 않으며 NULL 은 표시로 취급된다.
     *
     * <p>insertIfAbsent 가드로 멱등 (이미 시드된 row 가 있으면 skip).
     */
    public void seedMcmSecMenuFld() {
        // TB_MCM_SEC_MENU_FLD 는 entity 미보유 + audit listener 미적용 — DDL 본 4 컬럼만 INSERT (audit 9 컬럼은
        // 본 stub DDL 의 컬럼 list 에 없음. W1 commObjMng 가 적재한 4 컬럼 stub + W2 가 ALTER 로 MENU_SEQ 만 ADD).
        // 추후 본 테이블을 entity 화 / audit 통합 시 audit fragment 적재 필요.

        // Root 1 — mcm (PARENT_MENU_ID = NULL)
        // MENU_SEQ='00000002' — 공정계획(mpn=00000001) 다음 순서. 폴더 정렬은 MENU_SEQ 기준(2026-06-10).
        insertIfAbsent(
                "TB_MCM_SEC_MENU_FLD", "MENU_ID", "mcm",
                "INSERT INTO MCMAPUSER.TB_MCM_SEC_MENU_FLD " +
                "(MENU_ID, MENU_SEQ, MENU_NM, PARENT_MENU_ID) " +
                "VALUES ('mcm', '00000002', N'공통관리', NULL)");

        // Group — csa (PARENT_MENU_ID = 'mcm') — 2026-06-02 R3 P1 grp- 접두 제거.
        // 잔존 grp-* row 는 swapLegacyGrpMenuIds() 가 신규 토큰으로 swap (FK 동시).
        insertIfAbsent(
                "TB_MCM_SEC_MENU_FLD", "MENU_ID", "csa",
                "INSERT INTO MCMAPUSER.TB_MCM_SEC_MENU_FLD " +
                "(MENU_ID, MENU_SEQ, MENU_NM, PARENT_MENU_ID) " +
                "VALUES ('csa', '00000200', N'시스템관리', 'mcm')");

        // Group — 권한관리(cmc, 2026-12-03) — 시스템관리 다음 순서. 기존 DB 는 Flyway mcmapuser V38 이 같은 행을 넣는다.
        insertIfAbsent(
                "TB_MCM_SEC_MENU_FLD", "MENU_ID", PERM_FOLDER,
                "INSERT INTO MCMAPUSER.TB_MCM_SEC_MENU_FLD " +
                "(MENU_ID, MENU_SEQ, MENU_NM, PARENT_MENU_ID, USE_TP, MENU_VIEW_YN) " +
                "VALUES ('" + PERM_FOLDER + "', '00000300', N'권한관리', 'mcm', 'Y', 'Y')");
    }

    /**
     * OBJECT 의 화면 코드 경로(FORM_URL)를 {@code csa/<화면>} 으로 고정한다 — 비었거나 {@code /} 가 없을 때만(멱등, 화면에서 바꾼 값은 둔다).
     * 시드는 OBJECT 를 FORM_URL 없이 넣고 {@code MenuFinalizer.backfillObjectFormUrl} 이 메뉴 위치로 채우는데, 권한관리(cmc)로 옮긴
     * 화면은 그러면 {@code cmc/<화면>} 이 되어 FE 페이지 등록부 키와 어긋난다. Flyway V38 1) 과 같은 조건이다.
     */
    private void pinFormUrl(String objectId) {
        nq("UPDATE MCMAPUSER.TB_MCM_SEC_OBJ SET FORM_URL = :u " +
           "WHERE OBJECT_ID = :o AND (TRIM(FORM_URL) IS NULL OR INSTR(FORM_URL, '/') = 0) " +
           "AND NVL(ACCESS_TP, '-') <> N'외부'")
                .setParameter("u", CODE_GROUP + "/" + objectId)
                .setParameter("o", objectId)
                .executeUpdate();
    }

    /**
     * {@code TB_MCM_SEC_MENU} 의 1글자 코드 컬럼에서 빈 문자열을 제거한다 (2026-08-07).
     *
     * <p><b>왜 필요한가</b> — {@code SecMenuNativeRepository} 는 native query 결과를 {@code List<Object[]>}
     * 로 받는데, Hibernate 6 는 컬럼 길이가 1인 VARCHAR 를 {@code Character} 로 추론한다. 값이 {@code ''}
     * 이면 {@code CharacterJavaType.wrap} 이
     * {@code CoercionException: value does not contain a character: ''} 를 던져 <b>행 한 건 때문에
     * commMenuMng 화면의 조회·저장 전체가 실패</b>한다. OASIS 는 이를 HTTP 200 + {@code meta.success=false}
     * 로 돌려주므로 화면에서는 "아무 일도 안 일어나는" 것처럼 보인다.
     *
     * <p>{@code ''} 는 Y/N·WEB 같은 코드값이 들어가야 할 자리에 잘못 들어간 값이므로 기본값으로 승격한다.
     * 유입 경로(구 시드·수동 저장 등)와 무관하게 매 부팅 멱등 보정한다.
     *
     * <p>2026-10-07 oracle-1007 — Oracle 은 {@code ''} 를 NULL 로 다뤄 {@code LTRIM(RTRIM(c)) = ''} 가 늘 거짓이다. 공백만 든
     * 값({@code ' '})을 놓치지 않게 {@code LTRIM(RTRIM(c)) IS NULL} 하나로 NULL·빈 값·공백을 함께 본다.
     */
    public void normalizeSecMenuCharColumns() {
        int n = 0;
        n += nq("UPDATE MCMAPUSER.TB_MCM_SEC_MENU SET USE_TP = 'Y' "
              + " WHERE LTRIM(RTRIM(USE_TP)) IS NULL").executeUpdate();
        n += nq("UPDATE MCMAPUSER.TB_MCM_SEC_MENU SET MENU_VIEW_YN = 'Y' "
              + " WHERE LTRIM(RTRIM(MENU_VIEW_YN)) IS NULL").executeUpdate();
        n += nq("UPDATE MCMAPUSER.TB_MCM_SEC_MENU SET MENU_TP = 'WEB' "
              + " WHERE LTRIM(RTRIM(MENU_TP)) IS NULL").executeUpdate();
        if (n > 0) {
            log.info("[DataInitializer] SEC_MENU 코드컬럼 빈 문자열 정규화 — {} 행 보정 (Character 변환 오류 예방)", n);
        }
    }

    /**
     * TB_MCM_DEPT_INFO 시드 — 부서 마스터 3 row (정책 #2 / Q-002 — EAI 폐기 대체).
     *
     * <p>commUserMng 화면 (W5) 의 부서 LoV 가 본 시드를 read → admin 사용자의 DEPT_CD='IT' 값과
     * 일치하는 부서가 없으면 화면 표기 부서명이 공란. 본 시드는 admin / commUserMng / commUserRoleCopy
     * 화면이 기본 LoV 로 표시할 최소 부서 3 행 (경영지원본부 / 정보기술팀 / 생산관리팀) 만 제공.
     *
     * <p>관련 화면:
     * <ul>
     *   <li>commUserMng — selectUserList JOIN DEPT_NM (정책 #2 Q-004)</li>
     *   <li>commUserRoleCopy — selectUserList JOIN DEPT_NM (정책 #2 Q-004)</li>
     * </ul>
     *
     * <p>{@code DEPT_001} (경영지원본부 — root) / {@code DEPT_002} (정보기술팀 — UPPER=DEPT_001) /
     * {@code DEPT_003} (생산관리팀 — UPPER=DEPT_001). admin 사용자의 DEPT_CD='IT' 와는 일치하지 않으나,
     * LoV 표기는 표시되며 admin DEPT_CD 의 별도 정정은 후속 운영 시드에서 처리.
     */
    public void seedMcmDeptInfo() {
        // DEPT_001 — 경영지원본부 (root, UPPER_DEPT_CD = NULL)
        insertIfAbsent(
                "TB_MCM_DEPT_INFO", "DEPT_CD", "DEPT_001",
                "INSERT INTO MCMAPUSER.TB_MCM_DEPT_INFO " +
                "(DEPT_CD, DEPT_NM, DEPT_NM_EN, UPPER_DEPT_CD, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                "VALUES ('DEPT_001', N'경영지원본부', 'Management Support HQ', NULL, 'Y', " +
                "SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");

        // DEPT_002 — 정보기술팀 (UPPER = DEPT_001)
        insertIfAbsent(
                "TB_MCM_DEPT_INFO", "DEPT_CD", "DEPT_002",
                "INSERT INTO MCMAPUSER.TB_MCM_DEPT_INFO " +
                "(DEPT_CD, DEPT_NM, DEPT_NM_EN, UPPER_DEPT_CD, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                "VALUES ('DEPT_002', N'정보기술팀', 'IT Team', 'DEPT_001', 'Y', " +
                "SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");

        // DEPT_003 — 생산관리팀 (UPPER = DEPT_001)
        insertIfAbsent(
                "TB_MCM_DEPT_INFO", "DEPT_CD", "DEPT_003",
                "INSERT INTO MCMAPUSER.TB_MCM_DEPT_INFO " +
                "(DEPT_CD, DEPT_NM, DEPT_NM_EN, UPPER_DEPT_CD, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                "VALUES ('DEPT_003', N'생산관리팀', 'Production Mgmt Team', 'DEPT_001', 'Y', " +
                "SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");

        // 2026-06-04 — 사용자 결정: Detail LoV 모달 확인을 위해 추가 부서 4 row 시드.
        // DEPT_004 ~ DEPT_007 — 인사팀 / 재무팀 / 영업1팀 / 영업2팀 / 품질관리팀.
        // UPPER_DEPT_CD = DEPT_001 (경영지원본부 산하 가정 — 후속 운영 조직개편 시 정정).

        // DEPT_004 — 인사팀
        insertIfAbsent(
                "TB_MCM_DEPT_INFO", "DEPT_CD", "DEPT_004",
                "INSERT INTO MCMAPUSER.TB_MCM_DEPT_INFO " +
                "(DEPT_CD, DEPT_NM, DEPT_NM_EN, UPPER_DEPT_CD, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                "VALUES ('DEPT_004', N'인사팀', 'HR Team', 'DEPT_001', 'Y', " +
                "SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");

        // DEPT_005 — 재무팀
        insertIfAbsent(
                "TB_MCM_DEPT_INFO", "DEPT_CD", "DEPT_005",
                "INSERT INTO MCMAPUSER.TB_MCM_DEPT_INFO " +
                "(DEPT_CD, DEPT_NM, DEPT_NM_EN, UPPER_DEPT_CD, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                "VALUES ('DEPT_005', N'재무팀', 'Finance Team', 'DEPT_001', 'Y', " +
                "SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");

        // DEPT_006 — 영업1팀
        insertIfAbsent(
                "TB_MCM_DEPT_INFO", "DEPT_CD", "DEPT_006",
                "INSERT INTO MCMAPUSER.TB_MCM_DEPT_INFO " +
                "(DEPT_CD, DEPT_NM, DEPT_NM_EN, UPPER_DEPT_CD, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                "VALUES ('DEPT_006', N'영업1팀', 'Sales Team 1', 'DEPT_001', 'Y', " +
                "SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");

        // DEPT_007 — 품질관리팀
        insertIfAbsent(
                "TB_MCM_DEPT_INFO", "DEPT_CD", "DEPT_007",
                "INSERT INTO MCMAPUSER.TB_MCM_DEPT_INFO " +
                "(DEPT_CD, DEPT_NM, DEPT_NM_EN, UPPER_DEPT_CD, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                "VALUES ('DEPT_007', N'품질관리팀', 'Quality Mgmt Team', 'DEPT_001', 'Y', " +
                "SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");
    }

    /**
     * 권한 작업대(commPermBench) 의 OASIS action — 오브젝트 허용 값 폴백(decompose.md 0.3절). {@link ObjPermCatalog} 에 commPermBench 가
     * 없을 때(생성기가 BPMN 을 아직 못 본 때)만 쓴다. 팝업 action 은 없다.
     */
    static final String PERM_BENCH_ACTIONS = String.join(",",
            "searchBench", "searchMenuTree", "explain", "searchRolePerm",
            "loadDraft", "saveDraft", "discardDraft", "impact", "apply",
            "searchHistory", "searchHistoryDtl",
            "searchObjRoles", "searchRoleSimilar", "searchRoleCompare",
            "searchMergePlan", "searchSplitPlan", "searchUserTeams");

    /**
     * 팀 기본 권한(commTeamStdMng) 의 OASIS action — 오브젝트 허용 값 폴백. {@link ObjPermCatalog} 에 commTeamStdMng 가
     * 없을 때(생성기가 BPMN 을 아직 못 본 때)만 쓴다. 팝업 action 은 없다.
     */
    static final String TEAM_STD_ACTIONS = String.join(",",
            "searchTeams", "searchTeamStd", "searchTeamMembers", "searchHrApplyHist", "saveTeamStd");

    /**
     * 권한 작업대(csa/commPermBench) 메뉴 시드 (2026-11-27, decompose.md D25) — OBJECT 1 + 메뉴 leaf 1 + SYSADMIN × PERM_ALL 옛 매핑 1.
     *
     * <p>메뉴 = 공통관리(mcm) › 권한관리(cmc) › 권한 작업대(2026-12-03 시스템관리에서 이동). componentPath={@code csa/commPermBench} 는 m-mcm 페이지 레지스트리 키와 같다.
     * 폴더 안 순서는 MENU_SEQ, 같으면 MENU_ID 다(2026-11-27 FULL_SEQ 삭제).
     *
     * <p>SYSADMIN 은 퍼미션 모델 v2 에서 퍼미션 행 없이 오브젝트 허용 값으로 계산한다(D13) — 그래서 새 TB_MCM_SEC_ROLE_PERM 행은 넣지 않고
     * 오브젝트 BTN_PERM 을 채운다. 옛 SYSADMIN × PERM_ALL 매핑은 legacy 되돌림과 런타임 전환(r3) 전 코드용으로 형제 화면과 같이 둔다(D10).
     * 모두 insert-if-absent·칸이 빌 때만 채움이라 재기동해도 중복 행이 생기지 않는다.
     */
    public void seedPermBenchMenu() {
        final String objId = "commPermBench";
        insertMcmSecObjIfAbsent(objId, "권한 작업대", "mcm");
        insertMcmSecMenuIfAbsent(objId, "001", "권한 작업대", PERM_FOLDER, objId);
        pinFormUrl(objId);
        insertIfAbsentComposite(
                "TB_MCM_SEC_ROLE_MAPPING",
                new String[]{"ROLE_ID",  "OBJECT_ID", "PERMISSION_ID"},
                new String[]{"SYSADMIN", objId,       "PERM_ALL"},
                "INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE_MAPPING (ROLE_ID, OBJECT_ID, PERMISSION_ID" + AUDIT_COLS + ") " +
                "VALUES ('SYSADMIN', '" + objId + "', 'PERM_ALL'" + AUDIT_VALS + ")");
        String btn = ObjPermCatalog.btnPerm(objId);
        fillObjPermIfNull(objId, btn != null ? btn : PERM_BENCH_ACTIONS, ObjPermCatalog.popupPerm(objId));
        log.info("[DataInitializer] 권한 작업대 메뉴 시드 — OBJECT 1(commPermBench) + 메뉴 leaf 1(cmc/commPermBench) + RBAC(SYSADMIN 옛 매핑 1)");
    }

    /**
     * 팀 기본 권한(csa/commTeamStdMng) 메뉴 시드 (2026-12-01, phase4-contract §3.6) — OBJECT 1 + 메뉴 leaf 1 + SYSADMIN × PERM_ALL 옛 매핑 1.
     *
     * <p>메뉴 = 공통관리(mcm) › 권한관리(cmc) › 팀 기본 권한(2026-12-03 시스템관리에서 이동). componentPath={@code csa/commTeamStdMng} 는 m-mcm 페이지 레지스트리 키와 같다.
     * 권한 작업대({@link #seedPermBenchMenu()})와 같은 방식이고 MENU_SEQ 도 같다(같으면 MENU_ID 순이라 작업대 다음에 놓인다).
     * 모두 insert-if-absent·칸이 빌 때만 채움이라 재기동해도 중복 행이 생기지 않는다. 기존 DB 는 Flyway {@code V35__team_std_screen} 이 같은 행을 넣는다.
     */
    public void seedTeamStdMenu() {
        final String objId = "commTeamStdMng";
        insertMcmSecObjIfAbsent(objId, "팀 기본 권한", "mcm");
        insertMcmSecMenuIfAbsent(objId, "001", "팀 기본 권한", PERM_FOLDER, objId);
        pinFormUrl(objId);
        insertIfAbsentComposite(
                "TB_MCM_SEC_ROLE_MAPPING",
                new String[]{"ROLE_ID",  "OBJECT_ID", "PERMISSION_ID"},
                new String[]{"SYSADMIN", objId,       "PERM_ALL"},
                "INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE_MAPPING (ROLE_ID, OBJECT_ID, PERMISSION_ID" + AUDIT_COLS + ") " +
                "VALUES ('SYSADMIN', '" + objId + "', 'PERM_ALL'" + AUDIT_VALS + ")");
        String btn = ObjPermCatalog.btnPerm(objId);
        fillObjPermIfNull(objId, btn != null ? btn : TEAM_STD_ACTIONS, ObjPermCatalog.popupPerm(objId));
        log.info("[DataInitializer] 팀 기본 권한 메뉴 시드 — OBJECT 1(commTeamStdMng) + 메뉴 leaf 1(cmc/commTeamStdMng) + RBAC(SYSADMIN 옛 매핑 1)");
    }

    /** 도움말(helpDoc) 의 OASIS action — 오브젝트 허용 값 폴백. {@link ObjPermCatalog} 에 helpDoc 이 없을 때(생성기가 BPMN 을 아직 못 본 때)만 쓴다. */
    static final String HELP_DOC_ACTIONS = "read,readIt";

    /**
     * 도움말(csa/helpDoc) 메뉴 시드 (2026-12-04, 설계 2026-12-04-help-docs §6) — OBJECT 1 + 메뉴 leaf 1 + SYSADMIN × PERM_ALL 옛 매핑 1.
     *
     * <p>메뉴 = 공통관리(mcm) › 시스템관리(csa) › 도움말. componentPath={@code csa/helpDoc} 는 m-mcm 페이지 레지스트리 키와 같다.
     * 동작 이름이 곧 권한이다(read 사용자 문서 · readIt IT 문서). AUTH_ONLY 목록에 넣지 않으므로 이 OBJECT 가 있어야 SYSADMIN 도 본다(D13).
     * 모두 insert-if-absent·칸이 빌 때만 채움이라 재기동해도 중복 행이 생기지 않는다. 기존 DB 는 Flyway {@code V40__help_doc_screen} 이 같은 행을 넣는다.
     *
     * @return 이번 기동에서 OBJECT 를 새로 넣었으면 true — 그때만 {@link #grantHelpDocRead()} 를 부른다
     */
    public boolean seedHelpDocMenu() {
        final String objId = "helpDoc";
        boolean objExists = ((Number) nq("SELECT COUNT(*) FROM MCMAPUSER.TB_MCM_SEC_OBJ WHERE OBJECT_ID = :o")
                .setParameter("o", objId).getSingleResult()).intValue() > 0;
        insertMcmSecObjIfAbsent(objId, "도움말", "mcm");
        insertMcmSecMenuIfAbsent(objId, "001", "도움말", "csa", objId);
        pinFormUrl(objId);
        insertIfAbsentComposite(
                "TB_MCM_SEC_ROLE_MAPPING",
                new String[]{"ROLE_ID",  "OBJECT_ID", "PERMISSION_ID"},
                new String[]{"SYSADMIN", objId,       "PERM_ALL"},
                "INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE_MAPPING (ROLE_ID, OBJECT_ID, PERMISSION_ID" + AUDIT_COLS + ") " +
                "VALUES ('SYSADMIN', '" + objId + "', 'PERM_ALL'" + AUDIT_VALS + ")");
        String btn = ObjPermCatalog.btnPerm(objId);
        fillObjPermIfNull(objId, btn != null ? btn : HELP_DOC_ACTIONS, ObjPermCatalog.popupPerm(objId));
        log.info("[DataInitializer] 도움말 메뉴 시드 — OBJECT 1(helpDoc) + 메뉴 leaf 1(csa/helpDoc) + RBAC(SYSADMIN 옛 매핑 1), 새 OBJECT={}", !objExists);
        return !objExists;
    }

    /**
     * 처음 배정 — 메뉴 화면 퍼미션을 가진 사용 중(USE_TP=Y) 역할마다 helpDoc.read 한 줄을 넣는다. 역할 이름은 적지 않고 조회한다.
     * Flyway {@code V40__help_doc_screen} 4) 와 같은 조건이다(helpDoc 퍼미션이 한 줄도 없을 때만). readIt 은 아무 역할에도 넣지 않고,
     * SYSADMIN 은 퍼미션 행 없이 계산하므로(D13) 넣지 않는다.
     *
     * <p>OBJECT 를 새로 넣은 기동에서 역할 퍼미션 시드가 모두 끝난 뒤 한 번만 부른다 — 관리자가 뺀 배정을 부팅마다 되살리지 않는다.
     *
     * @return 넣은 퍼미션 행 수
     */
    public int grantHelpDocRead() {
        int n = nq("INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM, AI_PERM" + AUDIT_COLS + ") " +
                "SELECT R.ROLE_ID, 'helpDoc', 'read', 'read'" + AUDIT_VALS + " " +
                "  FROM MCMAPUSER.TB_MCM_SEC_ROLE R " +
                " WHERE R.USE_TP = 'Y' " +
                "   AND UPPER(R.ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN') " +
                "   AND EXISTS (SELECT 1 FROM MCMAPUSER.TB_MCM_SEC_ROLE_PERM P, MCMAPUSER.TB_MCM_SEC_OBJ O " +
                "                WHERE P.ROLE_ID = R.ROLE_ID AND O.OBJECT_ID = P.OBJECT_ID AND O.OBJECT_TYPE = 'SCREEN') " +
                "   AND EXISTS (SELECT 1 FROM MCMAPUSER.TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'helpDoc') " +
                "   AND NOT EXISTS (SELECT 1 FROM MCMAPUSER.TB_MCM_SEC_ROLE_PERM WHERE OBJECT_ID = 'helpDoc')")
                .executeUpdate();
        log.info("[DataInitializer] 도움말 처음 배정 — helpDoc.read 역할 {}개", n);
        return n;
    }
}
