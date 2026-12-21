package com.dongkuk.dmes.mcm.init.seed;

import com.dongkuk.dmes.cactus.security.auth.PasswordEncoder;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;

/**
 * 코어 RBAC 시드 — admin 사용자·비밀번호, SYSADMIN 역할그룹·역할, mcm 화면 OBJECT, 오브젝트 허용 값
 * (2026-10-04 DataInitializer 분할, 분할 전 {@code seedMcmSecRbac} 앞부분).
 *
 * <p>SYSADMIN 은 퍼미션 행 없이 오브젝트 허용 값({@link #fillObjPermFromCatalog()})으로 계산한다(D13). 옛 묶음 표
 * TB_MCM_SEC_PERM·TB_MCM_SEC_ROLE_MAPPING 은 V52 가 지웠다.
 */
public final class CoreRbacSeeder extends SeedSupport {

    /** 시드 admin 의 EMAIL — 예시 도메인(RFC 2606). 사용자 관리 화면의 EMAIL 필수 검증을 통과시키는 용도다. */
    public static final String ADMIN_SEED_EMAIL = "admin@example.com";

    private final PasswordEncoder passwordEncoder;
    private final Environment environment;

    public CoreRbacSeeder(SeedSupport support, PasswordEncoder passwordEncoder, Environment environment) {
        super(support);
        this.passwordEncoder = passwordEncoder;
        this.environment = environment;
    }

    /**
     * 사용자·역할·OBJECT 멱등 적재. 모든 INSERT 는 존재 검증 후 skip.
     */
    public void seedCoreRbac() {
        // TB_MCM_SEC_USER — admin
        // 2026-11-28 — EMAIL 을 함께 넣는다. 사용자 관리(commUserMng)는 EMAIL 이 필수라 비어 있으면 admin 행을 저장할 수 없다.
        //   값은 예시 도메인(RFC 2606)이다 — 실제 주소를 시드에 두지 않는다.
        insertIfAbsent(
                "TB_MCM_SEC_USER", "USER_ID", "admin",
                "INSERT INTO MCMAPUSER.TB_MCM_SEC_USER " +
                "(USER_ID, USER_NM, USER_EMP_NO, DEPT_CD, USE_TP, IN_OUT_EMP_TP, EMAIL, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                "VALUES ('admin', N'관리자', 'E0001', 'IT', 'Y', 'I', '" + ADMIN_SEED_EMAIL + "', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");

        // TB_MCM_SEC_USER_PWD — admin 비밀번호 (BCrypt). passwordEncoder 가 null 인 빈 환경에서는 skip.
        if (passwordEncoder != null) {
            insertIfAbsent(
                    "TB_MCM_SEC_USER_PWD", "USER_ID", "admin",
                    "INSERT INTO MCMAPUSER.TB_MCM_SEC_USER_PWD " +
                    "(USER_ID, USER_ENC_PWD, LAST_PWD_CHNG_DATE" + AUDIT_COLS + ") " +
                    "VALUES ('admin', '" + escapeSql(passwordEncoder.encode("admin123")) + "', SYSTIMESTAMP" + AUDIT_VALS + ")");
            // 2026-06-05 사용자 결정 — 매 부팅 시 admin 비밀번호 admin123 으로 강제 재설정.
            //   사유: DB hash 가 commUserMng 의 "비밀번호 초기화" 액션 / 수동 변경으로 어긋난 경우 dev 환경 복구 안전망.
            //   운영 환경(prod profile)에서는 본 강제 갱신을 분기로 차단할 수 있도록 후속 cycle 에서 조건 추가 검토.
            String adminHash = passwordEncoder.encode("admin123");
            int updated = nq(
                    "UPDATE MCMAPUSER.TB_MCM_SEC_USER_PWD " +
                    "   SET USER_ENC_PWD = :hash, LAST_PWD_CHNG_DATE = SYSTIMESTAMP, U_USR_ID = 'admin', U_AT = SYSTIMESTAMP " +
                    " WHERE USER_ID = 'admin'")
                    .setParameter("hash", adminHash)
                    .executeUpdate();
            log.info("[DataInitializer] admin password force-reset to 'admin123' (UPDATE rows={})", updated);
        }
        unlockLocalAdmin();
        fillLocalAdminEmail();
        seedAdminMainTeam();

        // TB_MCM_SEC_ROLEGROUP — ROLE_GROUP_SYSADMIN
        insertIfAbsent(
                "TB_MCM_SEC_ROLEGROUP", "ROLE_GROUP_ID", "ROLE_GROUP_SYSADMIN",
                "INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLEGROUP " +
                "(ROLE_GROUP_ID, ROLE_GROUP_NM, ROLE_GROUP_DESC, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                "VALUES ('ROLE_GROUP_SYSADMIN', N'시스템관리자 그룹', N'시스템 전체 관리 권한', 'Y', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");

        // TB_MCM_SEC_USER_MAPPING — (admin, ROLE_GROUP_SYSADMIN)
        insertIfAbsentComposite(
                "TB_MCM_SEC_USER_MAPPING",
                new String[]{"USER_ID", "ROLE_GROUP_ID"},
                new String[]{"admin",   "ROLE_GROUP_SYSADMIN"},
                "INSERT INTO MCMAPUSER.TB_MCM_SEC_USER_MAPPING (USER_ID, ROLE_GROUP_ID" + AUDIT_COLS + ") " +
                "VALUES ('admin', 'ROLE_GROUP_SYSADMIN'" + AUDIT_VALS + ")");

        // TB_MCM_SEC_ROLE — SYSADMIN
        // 2026-06-01 fix — RoleId 에서 "ROLE_" prefix 제거. McmAuthService.loadUserRoles 가 "ROLE_" + roleId 로
        // JWT claim 빌드 시 결과는 "ROLE_SYSADMIN" (Spring Security 표준). EndpointPermissionFilter /
        // SecUserService.filterMenusByRole 의 hasAuthority("ROLE_SYSADMIN") 검사와 정합.
        insertIfAbsent(
                "TB_MCM_SEC_ROLE", "ROLE_ID", "SYSADMIN",
                "INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE " +
                "(ROLE_ID, ROLE_NM, ROLE_DESC, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                "VALUES ('SYSADMIN', N'시스템관리자', N'전체 권한', 'Y', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");

        // 기존 잔존 "ROLE_SYSADMIN" row 가 있다면 swap UPDATE — 멱등성 (신규 클린 DB 무영향).
        // 외래키 (TB_MCM_SEC_ROLEGROUP_MAPPING.ROLE_ID) 도 동시 UPDATE.
        cleanupLegacyRoleSysadmin();

        // TB_MCM_SEC_ROLEGROUP_MAPPING — (ROLE_GROUP_SYSADMIN, SYSADMIN)
        insertIfAbsentComposite(
                "TB_MCM_SEC_ROLEGROUP_MAPPING",
                new String[]{"ROLE_GROUP_ID",       "ROLE_ID"},
                new String[]{"ROLE_GROUP_SYSADMIN", "SYSADMIN"},
                "INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLEGROUP_MAPPING (ROLE_GROUP_ID, ROLE_ID" + AUDIT_COLS + ") " +
                "VALUES ('ROLE_GROUP_SYSADMIN', 'SYSADMIN'" + AUDIT_VALS + ")");

        // TB_MCM_SEC_OBJ — csa 7 화면 OBJECT 시드 (W1~W9).
        //   2026-10-16 — 옛 마스터코드·업무기준 프로그램(cma 4·cme 1·cmb 7·csa commSyncMng)은 걷어냈다(후속은 mdm).
        //   이미 적재된 DB 의 행은 Flyway mcmapuser V17 이 지운다.
        insertMcmSecObjIfAbsent("commObjMng",          "OBJECT 관리",                  "mcm");
        insertMcmSecObjIfAbsent("commMenuMng",         "MENU 관리",                    "mcm");
        insertMcmSecObjIfAbsent("commRoleMng",         "역할 관리",            "mcm");
        insertMcmSecObjIfAbsent("commRoleGrpMng",      "역할 그룹 관리", "mcm");
        insertMcmSecObjIfAbsent("commUserMng",         "사용자 관리",      "mcm");
        insertMcmSecObjIfAbsent("commPermMng",         "PERMISSION 관리",              "mcm");
        insertMcmSecObjIfAbsent("commUserRoleCopy",    "사용자 권한 일괄 등록", "mcm");
    }

    /**
     * 2026-06-01 fix — 기존 잔존 "ROLE_SYSADMIN" RoleId 를 "SYSADMIN" 으로 swap.
     *
     * <p>cycle 1 시드는 RoleId="ROLE_SYSADMIN" 으로 적재되었고, McmAuthService.loadUserRoles 가
     * "ROLE_" + roleId 를 prefix 로 붙여 JWT claim 을 만들어 "ROLE_ROLE_SYSADMIN" 이라는 double prefix
     * authority 가 생성. 결과적으로 hasAuthority("ROLE_SYSADMIN") 검사가 false → SYSADMIN bypass 실패.
     *
     * <p>fix 정책: 시드 RoleId 를 "SYSADMIN" (prefix 없음) 으로 변경 + 기존 row 를 멱등 UPDATE.
     * 신규 클린 DB 에서는 UPDATE 영향 0 (행 미존재) → 무영향.
     *
     * <p>처리 순서 (FK 영향 회피):
     * <ol>
     *   <li>TB_MCM_SEC_ROLEGROUP_MAPPING.ROLE_ID 변경 (자식)</li>
     *   <li>TB_MCM_SEC_ROLE.ROLE_ID 변경 (부모)</li>
     * </ol>
     *
     * <p>SYSADMIN row 가 이미 시드되어 PK 충돌이 발생하지 않도록, 변경 전 SYSADMIN row 존재 시 ROLE_SYSADMIN row 만 삭제.
     */
    private void cleanupLegacyRoleSysadmin() {
        // SYSADMIN 신규 row 가 이미 존재하면, legacy ROLE_SYSADMIN row 들은 PK 충돌 회피를 위해 DELETE.
        Number sysadminExists = (Number) nq(
                "SELECT COUNT(*) FROM MCMAPUSER.TB_MCM_SEC_ROLE WHERE ROLE_ID = 'SYSADMIN'")
                .getSingleResult();
        Number legacyExists = (Number) nq(
                "SELECT COUNT(*) FROM MCMAPUSER.TB_MCM_SEC_ROLE WHERE ROLE_ID = 'ROLE_SYSADMIN'")
                .getSingleResult();
        if (legacyExists == null || legacyExists.intValue() == 0) {
            return; // 잔존 데이터 ✗ → 무영향
        }
        // 2026-11-27 perm-bench c4 — 퍼미션 모델 v2 행(TB_MCM_SEC_ROLE_PERM, FK → TB_MCM_SEC_ROLE, ON DELETE 없음)을 먼저 지운다.
        //   아래 두 갈래 모두 ROLE_SYSADMIN 역할 행을 지우거나 PK 를 바꾸므로 자식 행이 있으면 FK 오류로 기동이 멈춘다.
        //   SYSADMIN 은 퍼미션 행 없이 계산하므로(D13) 옮기지 않고 지운다.
        int dRp = nq(
                "DELETE FROM MCMAPUSER.TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = 'ROLE_SYSADMIN'")
                .executeUpdate();
        if (dRp > 0) {
            log.info("[DataInitializer] legacy ROLE_SYSADMIN 의 ROLE_PERM DELETE rows={}", dRp);
        }
        if (sysadminExists != null && sysadminExists.intValue() > 0) {
            // 충돌 회피 — legacy ROLE_SYSADMIN 자식 + 부모 DELETE (SYSADMIN 시드가 정본).
            int dRgm = nq(
                    "DELETE FROM MCMAPUSER.TB_MCM_SEC_ROLEGROUP_MAPPING WHERE ROLE_ID = 'ROLE_SYSADMIN'")
                    .executeUpdate();
            int dRole = nq(
                    "DELETE FROM MCMAPUSER.TB_MCM_SEC_ROLE WHERE ROLE_ID = 'ROLE_SYSADMIN'")
                    .executeUpdate();
            log.info("[DataInitializer] legacy ROLE_SYSADMIN cleanup (SYSADMIN 충돌) — RGM={} ROLE={}",
                    dRgm, dRole);
            return;
        }
        // SYSADMIN row 미존재 → 단순 UPDATE swap (자식 먼저).
        int uRgm = nq(
                "UPDATE MCMAPUSER.TB_MCM_SEC_ROLEGROUP_MAPPING SET ROLE_ID = 'SYSADMIN' " +
                "WHERE ROLE_ID = 'ROLE_SYSADMIN'")
                .executeUpdate();
        int uRole = nq(
                "UPDATE MCMAPUSER.TB_MCM_SEC_ROLE SET ROLE_ID = 'SYSADMIN' " +
                "WHERE ROLE_ID = 'ROLE_SYSADMIN'")
                .executeUpdate();
        log.info("[DataInitializer] legacy ROLE_SYSADMIN UPDATE swap — RGM={} ROLE={}",
                uRgm, uRole);
    }

    /**
     * admin 의 주 팀 소속(TB_MCM_SEC_USER_TEAM) — 새 DB 는 V34 가 돈 뒤에 admin 이 들어가 V34 의 처음 MAIN 행이 만들어지지 않는다.
     * admin 에게 부서가 있고 소속 줄이 하나도 없을 때만 넣는다(V34 가 이미 넣었거나 그 뒤 바뀐 DB 는 건드리지 않는다).
     * USER_TEAM_ID 는 고정값(시드 지문이 흔들리지 않게), 시작 = KST 오늘 0시(V34 와 같다).
     */
    private void seedAdminMainTeam() {
        nq("INSERT INTO MCMAPUSER.TB_MCM_SEC_USER_TEAM (USER_TEAM_ID, USER_ID, DEPT_CD, TEAM_TP, START_ACTIVE_DATE, RSN" + AUDIT_COLS + ") " +
           "SELECT 'UTSEEDADMIN', USER_ID, DEPT_CD, 'MAIN', CAST(TRUNC(SYSTIMESTAMP AT TIME ZONE 'Asia/Seoul') AS TIMESTAMP), N'처음 반영(시드)'" + AUDIT_VALS + " " +
           "  FROM MCMAPUSER.TB_MCM_SEC_USER " +
           " WHERE USER_ID = 'admin' AND DEPT_CD IS NOT NULL AND USE_TP = 'Y' AND (HR_ST IS NULL OR HR_ST = 'ACTIVE') " +
           "   AND NOT EXISTS (SELECT 1 FROM MCMAPUSER.TB_MCM_SEC_USER_TEAM T WHERE T.USER_ID = 'admin')")
                .executeUpdate();
    }

    /**
     * local 프로필(로컬 Oracle PDB, 프로필 미지정 폴백 포함) 부팅 때 admin 의 로그인 잠금을 푼다 — PWD_FAIL_COUNT=0, USE_TP='Y'.
     *
     * <p>로그인 실패가 최대 횟수에 닿으면 USE_TP='N' 으로 잠긴다(AuthService · McmSecUserRepository#lockUser). 위의 비밀번호
     * 강제 재설정만으로는 풀리지 않아, 공용 로컬 DB 에서 admin 이 한 번 잠기면 재기동해도 admin 으로 로그인하는 e2e 가 모두 막힌다.
     * admin 외 계정, local 이 아닌 프로필(dev·prod 등)은 건드리지 않는다. 이미 풀려 있으면 쓰지 않는다.
     *
     * @return 되돌린 행 수(0 또는 1)
     */
    public int unlockLocalAdmin() {
        if (!environment.acceptsProfiles(Profiles.of("local"))) {
            return 0;
        }
        int updated = nq(
                "UPDATE MCMAPUSER.TB_MCM_SEC_USER SET PWD_FAIL_COUNT = 0, USE_TP = 'Y', LOCK_YN = 'N', LOCK_CNT = 0, HR_ST = NULL " +
                " WHERE USER_ID = 'admin' " +
                "   AND (USE_TP IS NULL OR USE_TP <> 'Y' OR COALESCE(PWD_FAIL_COUNT, 0) <> 0 " +
                "        OR COALESCE(LOCK_YN, 'N') <> 'N' OR HR_ST IS NOT NULL)")
                .executeUpdate();
        if (updated > 0) {
            log.info("[DataInitializer] local — admin 로그인 잠금 해제 (PWD_FAIL_COUNT=0, USE_TP='Y', LOCK_YN='N', HR_ST 비움)");
        }
        return updated;
    }

    /**
     * local 프로필(프로필 미지정 폴백 포함) 부팅 때 EMAIL 이 빈 admin 행에 예시 EMAIL({@link #ADMIN_SEED_EMAIL})을 채운다.
     *
     * <p>EMAIL 없이 시드된 옛 DB 의 admin 은 사용자 관리(commUserMng)의 EMAIL 필수 검증에 막혀 저장할 수 없다. 새 DB 는 위 INSERT 가
     * EMAIL 을 넣는다. admin 외 계정, local 이 아닌 프로필(dev·prod 등)은 건드리지 않는다. EMAIL 이 이미 있으면 쓰지 않는다.
     *
     * @return 채운 행 수(0 또는 1)
     */
    public int fillLocalAdminEmail() {
        if (!environment.acceptsProfiles(Profiles.of("local"))) {
            return 0;
        }
        int updated = nq(
                "UPDATE MCMAPUSER.TB_MCM_SEC_USER SET EMAIL = :email " +
                " WHERE USER_ID = 'admin' AND TRIM(EMAIL) IS NULL")
                .setParameter("email", ADMIN_SEED_EMAIL)
                .executeUpdate();
        if (updated > 0) {
            log.info("[DataInitializer] local — admin EMAIL 이 비어 예시 주소로 채움 ({})", ADMIN_SEED_EMAIL);
        }
        return updated;
    }

    /**
     * 퍼미션 모델 v2 — 오브젝트 허용 값({@code TB_MCM_SEC_OBJ.BTN_PERM·POPUP_PERM})을 {@link ObjPermCatalog} 로 처음 채운다
     * (2026-11-27 perm-bench c4, decompose.md D12·D13).
     *
     * <p>모든 시드 단계가 OBJECT 를 넣은 뒤에 부른다(DataInitializer). 칸이 비었을 때만 쓴다 — V21 이 채운 값과 관리자가 오브젝트 관리
     * 화면에서 고친 값은 보존한다. 목록에 있지만 DB 에 없는 오브젝트는 UPDATE 0행이다. 값 = 카탈로그 ∪ 그 오브젝트의 새 퍼미션
     * 행 토큰(SYSADMIN 제외, D12 — V21 과 같은 규칙, 토큰 정렬).
     *
     * <p>SYSADMIN 은 퍼미션 행 없이 「모든 사용 오브젝트 × (BTN_PERM ∪ POPUP_PERM)」으로 계산한다(D13). 그래서 SYSADMIN 의 새
     * 퍼미션 행은 시드하지 않는다.
     *
     * @return 고친 칸 수
     */
    public int fillObjPermFromCatalog() {
        // D12 — 허용 값 = (그 오브젝트의 새 퍼미션 행 토큰, SYSADMIN 제외) ∪ 카탈로그 action. V21 과 같은 규칙·같은 정렬이다.
        //   퍼미션 토큰을 빼면 시드한 MDM 퍼미션이 오브젝트 허용 값 밖(⊆ 위반, D15)이 되어 계산에서 빠지고 다시 저장할 수 없다.
        java.util.Map<String, java.util.Set<String>> btn = new java.util.TreeMap<>();
        java.util.Map<String, java.util.Set<String>> popup = new java.util.TreeMap<>();
        for (String objectId : ObjPermCatalog.objectIds()) {
            appendCsv(btn.computeIfAbsent(objectId, k -> new java.util.TreeSet<>()), ObjPermCatalog.btnPerm(objectId));
            appendCsv(popup.computeIfAbsent(objectId, k -> new java.util.TreeSet<>()), ObjPermCatalog.popupPerm(objectId));
        }
        @SuppressWarnings("unchecked")
        java.util.List<Object[]> perms = nq(
                "SELECT OBJECT_ID, BTN_PERM, POPUP_PERM FROM MCMAPUSER.TB_MCM_SEC_ROLE_PERM " +
                "WHERE UPPER(ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')")
                .getResultList();
        for (Object[] p : perms) {
            String objectId = String.valueOf(p[0]);
            appendCsv(btn.computeIfAbsent(objectId, k -> new java.util.TreeSet<>()), p[1] == null ? null : p[1].toString());
            appendCsv(popup.computeIfAbsent(objectId, k -> new java.util.TreeSet<>()), p[2] == null ? null : p[2].toString());
        }
        int n = 0;
        for (java.util.Map.Entry<String, java.util.Set<String>> e : btn.entrySet()) {
            java.util.Set<String> pop = popup.getOrDefault(e.getKey(), java.util.Set.of());
            n += fillObjPermIfNull(e.getKey(), String.join(",", e.getValue()), String.join(",", pop));
        }
        log.info("[DataInitializer] OBJECT 허용 값 처음 채움(ObjPermCatalog {}개 + 퍼미션 토큰) — 칸 {}개", ObjPermCatalog.objectIds().size(), n);
        return n;
    }

    // ── 공통관리자·로그 분석자(2026-11-28 m19) ──────────────────────────────

    /** 공통관리자가 버튼 전부를 받는 MCM 공통 운영 화면. dbViewer(직접 DB 조회)는 SYSADMIN 전용이라 넣지 않는다. */
    static final java.util.List<String> COMM_ADMIN_OBJECTS = java.util.List.of(
            "commUserMng", "commUserRoleCopy", "commMenuMng", "commObjMng", "commRoleMng", "commRoleGrpMng",
            "commPermMng", "commPermBench", "commWidgetMng", "noticeMgmt", "jobSchedMng", "mdmCacheMng",
            "userQueryMng", "screenUsageStat", "logViewer");

    /** 로그 분석자 — 읽기만. 키 = OBJECT_ID, 값 = 버튼 토큰(카탈로그 안이어야 한다). */
    static final java.util.Map<String, String> LOG_ANALYST_PERMS = new java.util.LinkedHashMap<>();
    static {
        LOG_ANALYST_PERMS.put("logViewer", "search");
        LOG_ANALYST_PERMS.put("screenUsageStat", "overview,byScreen,byUser,byDept,history,unused,search,export");
        // 예약 작업 관리 조회만 — runNow·save·delete·setUse·collectData 는 주지 않는다
        LOG_ANALYST_PERMS.put("jobSchedMng", "search,list,get,history,handlers,cronPreview");
    }

    /**
     * 공통관리자(COMM_ADMIN)·로그 분석자(LOG_ANALYST) 역할과 1:1 역할 그룹, 그룹↔역할, 역할 퍼미션(TB_MCM_SEC_ROLE_PERM) 시드.
     * MDM 표준 관리자(MdmMenuSeeder.seedMdmRbac)와 같은 모양이고 모두 있으면 건너뛴다(관리자 수정 보존 — 퍼미션 행도 없을 때만 넣는다).
     *
     * <p>퍼미션 행(TB_MCM_SEC_ROLE_PERM)만 넣는다.
     * 공통관리자 버튼 = {@link ObjPermCatalog#btnPerm} 그대로(화면 허용 값 전부). 오브젝트 행이 없으면(그 화면 시드가 없는 배포) 그 줄은 건너뛴다.
     * 공통관리자는 SYSADMIN 이 아니다 — 시스템관리자 권한·SYSADMIN 전용 오브젝트를 주거나 SYSADMIN 계정을 바꾸는 일은
     * {@code SysadminGuard.requireSysadmin} 이 막는다. 모든 오브젝트 시드와 {@link #fillObjPermFromCatalog} 뒤에 부른다(퍼미션 행 FK = OBJECT).
     *
     * @return 넣은 퍼미션 행 수
     */
    public int seedCommonAdminRoles() {
        String[][] roles = {
                {"COMM_ADMIN", "공통관리자", "MCM 공통 운영 화면 전부(사용자·메뉴·오브젝트·역할·권한·위젯·공지·예약 작업·캐시·맞춤 레포트·통계·로그). DB 직접 조회와 시스템관리자 권한 변경은 제외"},
                {"LOG_ANALYST", "로그 분석자", "로그 조회·화면 사용 통계·예약 작업 조회(읽기만)"},
        };
        for (String[] r : roles) {
            insertIfAbsent(
                    "TB_MCM_SEC_ROLE", "ROLE_ID", r[0],
                    "INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE " +
                    "(ROLE_ID, ROLE_NM, ROLE_DESC, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                    "VALUES ('" + r[0] + "', N'" + escapeSql(r[1]) + "', N'" + escapeSql(r[2]) + "', 'Y', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");
            String groupId = "ROLE_GROUP_" + r[0];
            insertIfAbsent(
                    "TB_MCM_SEC_ROLEGROUP", "ROLE_GROUP_ID", groupId,
                    "INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLEGROUP " +
                    "(ROLE_GROUP_ID, ROLE_GROUP_NM, ROLE_GROUP_DESC, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE" + AUDIT_COLS + ") " +
                    "VALUES ('" + groupId + "', N'" + escapeSql(r[1]) + " 그룹', N'" + escapeSql(r[1]) + " 역할 그룹', 'Y', SYSTIMESTAMP, TIMESTAMP '9999-12-31 23:59:59'" + AUDIT_VALS + ")");
            insertIfAbsentComposite(
                    "TB_MCM_SEC_ROLEGROUP_MAPPING",
                    new String[]{"ROLE_GROUP_ID", "ROLE_ID"},
                    new String[]{groupId,         r[0]},
                    "INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLEGROUP_MAPPING (ROLE_GROUP_ID, ROLE_ID" + AUDIT_COLS + ") " +
                    "VALUES ('" + groupId + "', '" + r[0] + "'" + AUDIT_VALS + ")");
        }
        int n = 0;
        for (String obj : COMM_ADMIN_OBJECTS) {
            n += insertRolePermIfAbsent("COMM_ADMIN", obj, ObjPermCatalog.btnPerm(obj), ObjPermCatalog.popupPerm(obj));
        }
        for (java.util.Map.Entry<String, String> e : LOG_ANALYST_PERMS.entrySet()) {
            n += insertRolePermIfAbsent("LOG_ANALYST", e.getKey(), e.getValue(), null);
        }
        log.info("[DataInitializer] 공통관리자·로그 분석자 역할 시드 — 퍼미션 행 {}개 넣음", n);
        return n;
    }

    /**
     * 역할 퍼미션 1건 — 행이 없을 때만 넣는다(있으면 관리자가 고친 값이라 건너뛴다). 토큰은 카탈로그 안 것만 쓴다(밖이면 기동을 멈춘다 — 시드 오타).
     * 오브젝트 행이 없거나 버튼 토큰이 비면 넣지 않는다(D14).
     */
    private int insertRolePermIfAbsent(String roleId, String objectId, String btnCsv, String popupCsv) {
        java.util.List<String> btn = com.dongkuk.dmes.mcm.security.perm.PermTokens.parse(btnCsv);
        java.util.List<String> popup = com.dongkuk.dmes.mcm.security.perm.PermTokens.parse(popupCsv);
        java.util.List<String> extra = new java.util.ArrayList<>(com.dongkuk.dmes.mcm.security.perm.PermTokens.notIn(btn, com.dongkuk.dmes.mcm.security.perm.PermTokens.parse(ObjPermCatalog.btnPerm(objectId))));
        extra.addAll(com.dongkuk.dmes.mcm.security.perm.PermTokens.notIn(popup, com.dongkuk.dmes.mcm.security.perm.PermTokens.parse(ObjPermCatalog.popupPerm(objectId))));
        if (!extra.isEmpty()) {
            throw new IllegalStateException("[DataInitializer] 역할 퍼미션 시드 토큰이 화면 허용 값 밖이다 role=" + roleId
                    + " object=" + objectId + " tokens=" + extra);
        }
        if (btn.isEmpty()) {
            return 0;
        }
        Number obj = (Number) nq("SELECT COUNT(*) FROM MCMAPUSER.TB_MCM_SEC_OBJ WHERE OBJECT_ID = :o")
                .setParameter("o", objectId).getSingleResult();
        if (obj == null || obj.intValue() == 0) {
            log.info("[DataInitializer] ROLE_PERM 건너뜀 — 오브젝트 없음 role={} object={}", roleId, objectId);
            return 0;
        }
        Number has = (Number) nq("SELECT COUNT(*) FROM MCMAPUSER.TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = :r AND OBJECT_ID = :o")
                .setParameter("r", roleId).setParameter("o", objectId).getSingleResult();
        if (has != null && has.intValue() > 0) {
            return 0;
        }
        String popupLit = popup.isEmpty() ? "NULL"
                : "'" + escapeSql(com.dongkuk.dmes.mcm.security.perm.PermTokens.join(popup)) + "'";
        // AI 권한(D48) 처음 값 = BTN ∪ POPUP
        String aiLit = "'" + escapeSql(com.dongkuk.dmes.mcm.security.perm.PermTokens.join(
                com.dongkuk.dmes.mcm.csa.commPermBench.service.PermAiRules.allowed(btn, popup))) + "'";
        nq("INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM, POPUP_PERM, AI_PERM" + AUDIT_COLS + ") " +
           "VALUES ('" + escapeSql(roleId) + "', '" + escapeSql(objectId) + "', " +
           "'" + escapeSql(com.dongkuk.dmes.mcm.security.perm.PermTokens.join(btn)) + "', " + popupLit + ", " + aiLit + AUDIT_VALS + ")")
                .executeUpdate();
        log.info("[DataInitializer] SEED INSERT: TB_MCM_SEC_ROLE_PERM composite PK={}/{}", roleId, objectId);
        return 1;
    }
}
