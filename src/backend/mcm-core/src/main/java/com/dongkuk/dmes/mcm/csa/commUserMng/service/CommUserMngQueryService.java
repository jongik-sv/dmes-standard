/*
 * 내용: commUserMng 조회 action 6개 — searchCmUser / searchUserRoleGrp / searchRoleGrp / commonUserDept / searchDeptLov / searchActiveUserLov.
 *       BPMN 진입점은 퍼사드 {@link CommUserMngService}(빈 commUserMngService)이고 이 클래스는 본문만 갖는다.
 */
package com.dongkuk.dmes.mcm.csa.commUserMng.service;

import com.dongkuk.dmes.mcm.csa.commUserMng.dto.CommUserMngDeptRequest;
import com.dongkuk.dmes.mcm.csa.commUserMng.dto.CommUserMngSearchDeptLovRequest;
import com.dongkuk.dmes.mcm.csa.commUserMng.dto.CommUserMngSearchRequest;
import com.dongkuk.dmes.mcm.csa.commUserMng.dto.CommUserMngSearchUserLovRequest;
import com.dongkuk.dmes.mcm.csa.commUserMng.dto.CommUserMngUserIdRequest;
import com.dongkuk.dmes.mcm.entity.DeptInfo;
import com.dongkuk.dmes.mcm.entity.SecUser;
import com.dongkuk.dmes.mcm.repository.DeptInfoRepository;
import com.dongkuk.dmes.mcm.repository.SecUserRepository;
import com.dongkuk.dmes.mcm.entity.SecUserHis;
import com.dongkuk.dmes.mcm.entity.SecUserPwd;
import com.dongkuk.dmes.mcm.repository.SecUserPwdRepository;
import com.dongkuk.dmes.mcm.security.account.AccountState;
import com.dongkuk.dmes.mcm.security.account.UserOwnershipClient;
import org.springframework.beans.factory.ObjectProvider;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * commUserMng 조회 — 사용자 그리드·보유/추가 가능 역할그룹·부서 팝업·부서 LoV.
 *
 * <p>BPMN 이 직접 부르지 않는다. {@link CommUserMngService} 퍼사드가 같은 이름의 메서드로 위임한다.
 * {@code @Transactional} 을 붙이지 않는다 — OASIS {@code SpringTransactionHandler} 가 BPMN 프로세스 단위로 감싼다.
 */
@Service("commUserMngQueryService")
public class CommUserMngQueryService {

    private static final ZoneId KST = ZoneId.of("Asia/Seoul");
    private static final DateTimeFormatter LOCK_AT_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    private final SecUserRepository secUserRepository;
    private final DeptInfoRepository deptInfoRepository;
    private final SecUserPwdRepository secUserPwdRepository;
    private final ObjectProvider<UserOwnershipClient> ownershipClient;

    @PersistenceContext(unitName = "default")
    private EntityManager entityManager;

    public CommUserMngQueryService(SecUserRepository secUserRepository,
                                   DeptInfoRepository deptInfoRepository,
                                   SecUserPwdRepository secUserPwdRepository,
                                   ObjectProvider<UserOwnershipClient> ownershipClient) {
        this.secUserRepository = secUserRepository;
        this.deptInfoRepository = deptInfoRepository;
        this.secUserPwdRepository = secUserPwdRepository;
        this.ownershipClient = ownershipClient;
    }

    // ────────────────────────────────────────────────────────────────
    // action: searchCmUser — 메인 사용자 그리드 조회 + ds_mainAll 후속 chain
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code searchCmUser} 본문. As-Is {@code selectCommUser} (xml:7~40) + {@code selectCommUserAll}
     * (xml:42~46) BPMN Task_searchCmUser → Task_0970821 chain 통합.
     *
     * <p>처리:
     * <ol>
     *   <li>{@link SecUserRepository#searchByFilter(String, String, String)} — 본 18 컬럼 검색</li>
     *   <li>각 row 의 DEPT_NM 부착 — distinct DEPT_CD 를 DeptInfoRepository.findAllById 1회로 조회 (정책 #2 / T-008)</li>
     *   <li>{@link SecUserRepository#findAllUserIdEmpNo()} — ds_mainAll 적재 (V-004 / V-006 중복 검증용)</li>
     *   <li>{@code ds_main} + {@code ds_mainAll} 두 grid 반환</li>
     * </ol>
     */
    public Map<String, Object> searchCmUser(CommUserMngSearchRequest request) {
        String detailId = request != null ? request.getDetailUSERID() : null;
        if (detailId != null && !detailId.isBlank()) return searchCmUserDetail(detailId.trim());
        String pUserKey = request != null ? request.getEdtUSERID() : null;
        String pUseTp   = request != null ? request.getCboUSETP()  : null;
        String pInOut   = request != null ? request.getCboINOUTEMPTP() : null;

        List<SecUser> rows = secUserRepository.searchByFilter(pUserKey, pUseTp, pInOut);

        // 2026-11-28 — 상태·관리 구분·비밀번호 미변경 거르기(상태 계산은 AccountState.of 한 곳)
        LocalDate today = LocalDate.now(KST);
        AccountState wantSt = AccountState.parse(request != null ? request.getCboUSERST() : null);
        String wantManage = request != null ? request.getCboMANAGETP() : null;
        boolean onlyTemp = request != null && "Y".equals(request.getChkPWDTEMP());
        boolean onlyOrphan = request != null && "Y".equals(request.getChkORPHAN());
        // 2026-11-29 — 비밀번호 행 전체(암호문 포함)를 사람 수만큼 읽지 않고 「임시 비밀번호(마지막 변경일 빈칸)」 사람만 SQL 로 고른다.
        Set<String> tempPwd = tempPwdUserIds();
        List<SecUser> kept = new ArrayList<>(rows.size());
        for (SecUser u : rows) {
            AccountState st = stateOf(u, today);
            if (wantSt != null && st != wantSt) continue;
            if ("HR".equals(wantManage) && "O".equals(u.getInOutEmpTp())) continue;
            if ("MANUAL".equals(wantManage) && !"O".equals(u.getInOutEmpTp())) continue;
            if (onlyTemp && !tempPwd.contains(u.getUserId())) continue;
            if (onlyOrphan && st != AccountState.RETIRED) continue;
            kept.add(u);
        }
        rows = kept;

        Map<String, String> deptNmCache = deptNamesOf(rows);
        Map<String, LocalDateTime> lastLogin = lastLoginOf(rows);
        Map<String, String> reasonOf = latestReasonOf(rows, today);
        Map<String, Long> ownedOf = new HashMap<>();
        String ownedError = onlyOrphan ? ownedCountsOf(rows, ownedOf) : null;

        List<Map<String, Object>> outRows = new ArrayList<>(rows.size());
        for (SecUser u : rows) {
            if (onlyOrphan && ownedError == null && ownedOf.getOrDefault(u.getUserId(), 0L) <= 0) continue;
            Map<String, Object> r = toListRow(u, deptNmCache.get(u.getDeptCd()));
            addListStateColumns(r, u, today, tempPwd.contains(u.getUserId()), lastLogin.get(u.getUserId()), reasonOf.get(u.getUserId()));
            if (onlyOrphan) r.put("OWNED_CNT", ownedError == null ? ownedOf.getOrDefault(u.getUserId(), 0L) : null);
            outRows.add(r);
        }

        // ds_mainAll (V-004 / V-006 전체 사용자 중복 검증용 USER_ID / USER_EMP_NO 만)
        List<Map<String, Object>> outAllRows = new ArrayList<>();
        for (Object[] row : secUserRepository.findAllUserIdEmpNo()) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("USER_ID", row[0]);
            r.put("USER_EMP_NO", row[1]);
            outAllRows.add(r);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ds_main", outRows);
        out.put("ds_mainAll", outAllRows);
        if (ownedError != null) out.put("OWNED_ERROR", ownedError);
        return out;
    }

    /**
     * 상세 한 건 (2026-11-29) — 목록이 빼는 칸(SSO_ID·사용자분류·전화·모바일·그룹 1~3·임시 비밀번호 만료·마지막 변경일)까지 모든 칸.
     * 응답 {@code ds_detail} = 0건(없는 사용자) 또는 1건. 칸은 목록 칸을 모두 포함한다.
     */
    Map<String, Object> searchCmUserDetail(String userId) {
        List<Map<String, Object>> out = new ArrayList<>(1);
        SecUser u = secUserRepository.findById(userId).orElse(null);
        if (u != null) {
            LocalDate today = LocalDate.now(KST);
            List<SecUser> one = List.of(u);
            Map<String, Object> r = toMainRow(u, deptNamesOf(one).get(u.getDeptCd()));
            addStateColumns(r, u, today, secUserPwdRepository.findById(userId).orElse(null),
                    lastLoginOf(one).get(userId), latestReasonOf(one, today).get(userId));
            out.add(r);
        }
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("ds_detail", out);
        return res;
    }

    /** 임시 비밀번호 상태(마지막 변경일 빈칸)인 사용자 ID — 비밀번호 표에서 USER_ID 하나만 읽는다(암호문·전체 행 ✗). */
    @SuppressWarnings("unchecked")
    private Set<String> tempPwdUserIds() {
        List<Object> ids = entityManager.createNativeQuery(
                "SELECT P.USER_ID FROM MCMAPUSER.TB_MCM_SEC_USER_PWD P WHERE P.LAST_PWD_CHNG_DATE IS NULL")
                .getResultList();
        Set<String> out = new java.util.HashSet<>(ids.size() * 2);
        for (Object id : ids) if (id != null) out.add(String.valueOf(id));
        return out;
    }

    /**
     * 목록 행 (2026-11-29, 1000명 조회 가볍게) — 그리드가 보이는 칸과 행 동작·거르기·저장 검사가 쓰는 칸만.
     * 빠진 칸(SSO_ID·USER_CATEGORY_CD·TEL_NO·MOBILE_TEL_NO·GROUP_ID1~3)은 상세({@link #searchCmUserDetail})가 낸다.
     */
    private static Map<String, Object> toListRow(SecUser u, String deptNm) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("USER_ID", u.getUserId());
        row.put("USER_EMP_NO", u.getUserEmpNo());
        row.put("USER_NM", u.getUserNm());
        row.put("START_ACTIVE_DATE", u.getStartActiveDate());
        row.put("END_ACTIVE_DATE", u.getEndActiveDate());
        row.put("DEPT_CD", u.getDeptCd());
        row.put("USE_TP", u.getUseTp());
        row.put("EMAIL", u.getEmail());
        row.put("IN_OUT_EMP_TP", u.getInOutEmpTp());
        row.put("DEPT_NM", deptNm);
        return row;
    }

    /** 목록 상태 칸 — {@link #addStateColumns} 에서 상세 전용(TEMP_PWD_EXP·LAST_PWD_CHNG_DATE)을 뺀 것. */
    private static void addListStateColumns(Map<String, Object> r, SecUser u, LocalDate today, boolean tempPwd,
                                            LocalDateTime lastLogin, String hisReason) {
        AccountState st = stateOf(u, today);
        r.put("USER_ST", st.name());
        r.put("USER_ST_NM", st.label());
        r.put("ST_RSN", reasonText(st, u, hisReason));
        r.put("LOCK_YN", "Y".equals(u.getLockYn()) ? "Y" : "N");
        r.put("HR_ST", u.getHrSt());
        r.put("MANAGE_TP", "O".equals(u.getInOutEmpTp()) ? "MANUAL" : "HR");
        r.put("PWD_TEMP_YN", tempPwd ? "Y" : "N");
        r.put("PWD_EXPIRY_EXEMPT_YN", "Y".equals(u.getPwdExpiryExemptYn()) ? "Y" : "N");
        r.put("LAST_LOGIN_AT", lastLogin);
    }

    // ────────────────────────────────────────────────────────────────
    // 2026-11-28 — 계정 상태 칸(시안 「사용자 비활성화·퇴직 처리」)
    // ────────────────────────────────────────────────────────────────

    static AccountState stateOf(SecUser u, LocalDate today) {
        return AccountState.of(u.getUseTp(), u.getStartActiveDate(), u.getEndActiveDate(), u.getHrSt(), u.getLockYn(), today);
    }

    /**
     * 상태 칸 — USER_ST(코드)·USER_ST_NM(이름)·ST_RSN(사유)·LOCK_YN·HR_ST·MANAGE_TP(HR·MANUAL)·PWD_TEMP_YN(비밀번호 미변경)·
     * TEMP_PWD_EXP·LAST_PWD_CHNG_DATE·PWD_EXPIRY_EXEMPT_YN·LAST_LOGIN_AT.
     */
    private static void addStateColumns(Map<String, Object> r, SecUser u, LocalDate today, SecUserPwd p,
                                        LocalDateTime lastLogin, String hisReason) {
        AccountState st = stateOf(u, today);
        r.put("USER_ST", st.name());
        r.put("USER_ST_NM", st.label());
        r.put("ST_RSN", reasonText(st, u, hisReason));
        r.put("LOCK_YN", "Y".equals(u.getLockYn()) ? "Y" : "N");
        r.put("HR_ST", u.getHrSt());
        r.put("MANAGE_TP", "O".equals(u.getInOutEmpTp()) ? "MANUAL" : "HR");
        r.put("PWD_TEMP_YN", p != null && p.getLastPwdChngDate() == null ? "Y" : "N");
        r.put("TEMP_PWD_EXP", p == null ? null : p.getTempPwdExpirationDate());
        r.put("LAST_PWD_CHNG_DATE", p == null ? null : p.getLastPwdChngDate());
        r.put("PWD_EXPIRY_EXEMPT_YN", "Y".equals(u.getPwdExpiryExemptYn()) ? "Y" : "N");
        r.put("LAST_LOGIN_AT", lastLogin);
    }

    private static String reasonText(AccountState st, SecUser u, String hisReason) {
        return switch (st) {
            case LOCKED -> "비밀번호 실패 잠금" + (u.getLockAt() == null ? "" : " · " + u.getLockAt().format(LOCK_AT_FMT));
            case EXPIRED -> u.getEndActiveDate() != null && u.getEndActiveDate().toLocalDate().isBefore(LocalDate.now(KST))
                    ? "사용 기간 끝 · " + u.getEndActiveDate().toLocalDate()
                    : "사용 시작 전";
            case SUSPENDED, RETIRED -> hisReason != null ? hisReason
                    : (AccountState.HR_LEAVE.equals(u.getHrSt()) ? "휴직(ERP 인사)" : null);
            default -> null;
        };
    }

    /** 마지막 로그인 일시(로그인 이력 TB_MCM_SEC_LOGIN_LOG 의 LOGIN_SUCCESS) — D13 「오래 안 쓴 외부 계정」 찾기. */
    @SuppressWarnings("unchecked")
    private Map<String, LocalDateTime> lastLoginOf(List<SecUser> rows) {
        Map<String, LocalDateTime> out = new HashMap<>();
        if (rows.isEmpty()) return out;
        List<String> ids = rows.stream().map(SecUser::getUserId).toList();
        try {
            for (int i = 0; i < ids.size(); i += 900) {
                List<Object[]> res = entityManager.createQuery(
                        "SELECT l.userId, MAX(l.occurredAt) FROM LoginLog l "
                                + "WHERE l.eventType = 'LOGIN_SUCCESS' AND l.userId IN :ids GROUP BY l.userId")
                        .setParameter("ids", ids.subList(i, Math.min(ids.size(), i + 900)))
                        .getResultList();
                for (Object[] r : res) {
                    if (r[0] != null && r[1] instanceof java.time.Instant at) {
                        out.put(String.valueOf(r[0]), LocalDateTime.ofInstant(at, KST));
                    }
                }
            }
        } catch (RuntimeException ex) {
            // 로그인 이력을 못 읽어도 목록은 보여 준다(칸만 빈다)
            org.slf4j.LoggerFactory.getLogger(CommUserMngQueryService.class)
                    .warn("[commUserMng.searchCmUser] 마지막 로그인 일시를 읽지 못했다: {}", ex.getMessage());
        }
        return out;
    }

    /** 비활성·퇴직 사유 — 그 사람의 가장 최근 비활성(S)·퇴직(R) 이력의 DESCRIPTION. */
    @SuppressWarnings("unchecked")
    private Map<String, String> latestReasonOf(List<SecUser> rows, LocalDate today) {
        Map<String, String> out = new HashMap<>();
        List<String> ids = rows.stream()
                .filter(u -> { AccountState st = stateOf(u, today); return st == AccountState.SUSPENDED || st == AccountState.RETIRED; })
                .map(SecUser::getUserId).toList();
        for (int i = 0; i < ids.size(); i += 900) {
            List<SecUserHis> his = entityManager.createQuery(
                    "SELECT h FROM SecUserHis h WHERE h.userId IN :ids AND h.procType IN ('S','R') "
                            + "ORDER BY h.activeDt DESC, h.hisSeq DESC", SecUserHis.class)
                    .setParameter("ids", ids.subList(i, Math.min(ids.size(), i + 900)))
                    .getResultList();
            for (SecUserHis h : his) {
                out.putIfAbsent(h.getUserId(), h.getDescription() == null ? null
                        : h.getDescription() + " · " + h.getActiveDt().substring(0, 4) + "-" + h.getActiveDt().substring(4, 6)
                        + "-" + h.getActiveDt().substring(6, 8));
            }
        }
        return out;
    }

    /** 퇴직자의 MDM 담당 데이터 건수(사람별 합). 실패하면 오류 문구를 돌려준다. */
    private String ownedCountsOf(List<SecUser> rows, Map<String, Long> into) {
        if (rows.isEmpty()) return null;
        UserOwnershipClient client = ownershipClient.getIfAvailable();
        if (client == null) return "MDM 연결 설정이 없어 담당 데이터를 셀 수 없습니다";
        try {
            List<UserOwnershipClient.Person> people = rows.stream()
                    .map(u -> new UserOwnershipClient.Person(u.getUserId(), u.getUserEmpNo())).toList();
            for (UserOwnershipClient.Owned o : client.summary(people)) {
                into.merge(o.userId(), o.cnt(), Long::sum);
            }
            return null;
        } catch (UserOwnershipClient.UnavailableException ex) {
            return "MDM 담당 데이터를 읽지 못했습니다";
        }
    }

    /**
     * 조회 행들이 쓰는 부서코드의 부서명 — distinct DEPT_CD 를 모아 {@code findAllById} 1회로 읽는다.
     *
     * <p>의미(이전 findById 루프와 같다):
     * <ul>
     *   <li>null·공백 부서코드는 조회 대상에서 뺀다 → DEPT_NM null.</li>
     *   <li>없는 부서는 맵에 없다 → DEPT_NM null.</li>
     *   <li>USE_TP 를 거르지 않는다 → 비활성 부서도 이름이 붙는다({@code searchByDeptKey} 와 다르다).</li>
     *   <li>키는 DB 가 돌려준 DEPT_CD 그대로다(정확 일치). 행 순서는 호출측이 {@code rows} 순서로 만든다.</li>
     *   <li>알려진 차이 — MSSQL 의 대소문자·뒤 공백 무시 비교에서만 생긴다: 사용자 DEPT_CD 가 부서 마스터와 대소문자·뒤 공백만
     *       다르면 전(요청 키로 부착)에는 이름이 붙었고 지금은 null 이다. Oracle·PostgreSQL·SQLite·H2 에서는 같다(perf-mcm.md P1).</li>
     *   <li>전제 — distinct 부서코드 수 ≲ 2000(MSSQL 바인드 파라미터 한도 2100). Oracle 의 IN 1000 한도는 Hibernate dialect 가 나눈다.</li>
     * </ul>
     */
    private Map<String, String> deptNamesOf(List<SecUser> rows) {
        Set<String> deptCds = new LinkedHashSet<>();
        for (SecUser u : rows) {
            String deptCd = u.getDeptCd();
            if (deptCd != null && !deptCd.isBlank()) {
                deptCds.add(deptCd);
            }
        }
        Map<String, String> deptNms = new HashMap<>();
        if (deptCds.isEmpty()) return deptNms;
        for (DeptInfo d : deptInfoRepository.findAllById(deptCds)) {
            deptNms.put(d.getDeptCd(), d.getDeptNm());
        }
        return deptNms;
    }

    /**
     * As-Is {@code selectCommUser} (xml:7~40) 응답 row 조립 — 19 컬럼 (SecUser 18 + DEPT_NM scalar).
     *
     * <p>응답 컬럼명 (SNAKE_CASE) 은 As-Is dataset 컬럼명 (분석 §3.8 DS-001) 보존.
     */
    private Map<String, Object> toMainRow(SecUser u, String deptNm) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("USER_ID", u.getUserId());
        row.put("USER_EMP_NO", u.getUserEmpNo());
        row.put("SSO_ID", u.getSsoId());
        row.put("USER_NM", u.getUserNm());
        row.put("START_ACTIVE_DATE", u.getStartActiveDate());
        row.put("END_ACTIVE_DATE", u.getEndActiveDate());
        row.put("DEPT_CD", u.getDeptCd());
        row.put("USER_CATEGORY_CD", u.getUserCategoryCd());
        row.put("USE_TP", u.getUseTp());
        row.put("EMAIL", u.getEmail());
        row.put("TEL_NO", u.getTelNo());
        row.put("MOBILE_TEL_NO", u.getMobileTelNo());
        row.put("IN_OUT_EMP_TP", u.getInOutEmpTp());
        row.put("GROUP_ID1", u.getGroupId1());
        row.put("GROUP_ID2", u.getGroupId2());
        row.put("GROUP_ID3", u.getGroupId3());
        row.put("DEPT_NM", deptNm); // 정책 #2 — DeptInfo 별도 조회 부착 (As-Is EAI scalar subquery 대체)
        return row;
    }

    // ────────────────────────────────────────────────────────────────
    // action: searchUserRoleGrp — 선택 사용자의 보유 역할그룹 조회
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code searchUserRoleGrp} 본문. As-Is {@code selectCommUserRoleGrp} (xml:152~161).
     *
     * <p>TB_MCM_SEC_USER_MAPPING A JOIN TB_MCM_SEC_ROLEGROUP B ON A.ROLE_GROUP_ID=B.ROLE_GROUP_ID
     * WHERE A.USER_ID = #{USER_ID}.
     *
     * <p>응답: {@code ds_userRolegrp} (As-Is dataset 이름 보존 / 분석 §3.8 DS-002).
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> searchUserRoleGrp(CommUserMngUserIdRequest request) {
        String userId = request != null ? request.getUSER_ID() : null;
        List<Map<String, Object>> outRows = new ArrayList<>();
        if (userId != null && !userId.isBlank()) {
            String sql =
                    "SELECT A.ROLE_GROUP_ID, B.ROLE_GROUP_NM, A.USER_ID " +
                    "  FROM MCMAPUSER.TB_MCM_SEC_USER_MAPPING A " +
                    "  JOIN MCMAPUSER.TB_MCM_SEC_ROLEGROUP B ON A.ROLE_GROUP_ID = B.ROLE_GROUP_ID " +
                    " WHERE A.USER_ID = :userId " +
                    " ORDER BY A.ROLE_GROUP_ID";
            List<Object[]> rows = entityManager.createNativeQuery(sql)
                    .setParameter("userId", userId)
                    .getResultList();
            for (Object[] row : rows) {
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("ROLE_GROUP_ID", row[0]);
                r.put("ROLE_GROUP_NM", row[1]);
                r.put("USER_ID", row[2]);
                outRows.add(r);
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ds_userRolegrp", outRows);
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // action: searchRoleGrp — 추가 가능 역할그룹 조회 (활성 + 사용자 미보유)
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code searchRoleGrp} 본문. As-Is {@code selectCommRoleGrpList} (xml:182~194).
     *
     * <p>TB_MCM_SEC_ROLEGROUP WHERE USE_TP='Y' AND today BETWEEN START_ACTIVE_DATE AND COALESCE(END_ACTIVE_DATE, today+100)
     * AND NOT EXISTS (TB_MCM_SEC_USER_MAPPING B WHERE B.USER_ID = #{USER_ID} AND B.ROLE_GROUP_ID = A.ROLE_GROUP_ID).
     *
     * <p>응답: {@code ds_rolegrpList} (As-Is dataset 이름 보존 / 분석 §3.8 DS-003).
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> searchRoleGrp(CommUserMngUserIdRequest request) {
        String userId = request != null ? request.getUSER_ID() : null;
        // Oracle 단일화(oracle-1007) — 방언 분기 없이 Oracle·H2 공통 ANSI 형(LOCALTIMESTAMP·COALESCE·INTERVAL)을 쓴다.
        // CURRENT_TIMESTAMP 가 아니라 LOCALTIMESTAMP 인 까닭: Oracle COALESCE 는 인자 형이 같아야 한다(NVL 과 달리 암묵 변환을
        // 기대할 수 없다). END_ACTIVE_DATE 는 TIMESTAMP(6) 인데 CURRENT_TIMESTAMP 는 TIMESTAMP WITH TIME ZONE 이라 ORA-00932 위험이
        // 있다. LOCALTIMESTAMP 는 세션 시간대(Asia/Seoul) 기준 TIMESTAMP 라 형이 맞는다.
        // (방언에 없는 함수가 섞이면 조회가 통째로 실패하고, OASIS 가 이를 HTTP 200 + meta.success=false 로 돌려줘
        //  역할그룹 목록이 조용히 빈 채로 보인다 — 2026-08-07 SQLite 사례)
        String now = "LOCALTIMESTAMP";
        // INTERVAL '100' DAY 는 기본 앞자리 정밀도가 2라 ORA-01873 — 세 자리를 쓰려면 DAY(3) 을 적는다(2026-10-07 Oracle 26ai 실측).
        String endDefault = "COALESCE(A.END_ACTIVE_DATE, LOCALTIMESTAMP + INTERVAL '100' DAY(3))";
        String sql =
                "SELECT A.ROLE_GROUP_ID, A.ROLE_GROUP_NM " +
                "  FROM MCMAPUSER.TB_MCM_SEC_ROLEGROUP A " +
                " WHERE A.USE_TP = 'Y' " +
                "   AND " + now + " BETWEEN A.START_ACTIVE_DATE AND " + endDefault + " " +
                "   AND NOT EXISTS (SELECT 'X' FROM MCMAPUSER.TB_MCM_SEC_USER_MAPPING B " +
                "                    WHERE B.USER_ID = :userId AND B.ROLE_GROUP_ID = A.ROLE_GROUP_ID) " +
                " ORDER BY A.ROLE_GROUP_ID";
        List<Object[]> rows = entityManager.createNativeQuery(sql)
                .setParameter("userId", userId == null ? "" : userId)
                .getResultList();
        List<Map<String, Object>> outRows = new ArrayList<>(rows.size());
        for (Object[] row : rows) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("ROLE_GROUP_ID", row[0]);
            r.put("ROLE_GROUP_NM", row[1]);
            outRows.add(r);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ds_rolegrpList", outRows);
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // action: commonUserDept — 부서 팝업 조회
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code commonUserDept} 본문. As-Is {@code selectCommDept} (xml:251~263 To-Be 갱신).
     *
     * <p>정책 #2 / Q-002 해소 — EAI 폐기, DMES 자체 {@code TB_MCM_DEPT_INFO} 단독 조회.
     *
     * <p>응답: {@code ds_userDept} (As-Is dataset 이름 보존 / 분석 §3.9 FX-006 commonDynamic 정합).
     */
    public Map<String, Object> commonUserDept(CommUserMngDeptRequest request) {
        String pDeptKey = request != null ? request.getEdt_DEPT_CD() : null;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ds_userDept", deptRows(deptInfoRepository.searchByDeptKey(pDeptKey)));
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // action: searchDeptLov — Detail 부서 LoV 모달 (2026-06-04 신설 / 사용자 결정)
    // 직접 타이핑 ✗ → 검색 버튼 + LoV 모달 그리드 (DEPT_CD/DEPT_NM) → 선택 시 자동 세트
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code searchDeptLov} 본문 (2026-06-04 신설 / 사용자 결정).
     *
     * <p>Detail 영역 부서코드를 직접 타이핑하지 않고 검색 모달로 선택.
     * 모달 그리드: DEPT_CD / DEPT_NM (TB_MCM_DEPT_INFO 조회).
     *
     * <p>처리: {@link DeptInfoRepository#searchByDeptKey(String)} 재사용 — keyword 를
     * DEPT_CD prefix LIKE 또는 DEPT_NM 부분 LIKE (UPPER) 로 검색 (USE_TP='Y' 강제).
     *
     * <p>응답: {@code ds_deptLov} key 의 {@code List<Map>} (2 컬럼 DEPT_CD / DEPT_NM).
     *
     * <p>참고 패턴: commRoleMng round-3 {@code searchObjectLov} (분석 §5 P-001 / Q-016).
     */
    public Map<String, Object> searchDeptLov(CommUserMngSearchDeptLovRequest request) {
        String keyword = request != null ? request.getKeyword() : null;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ds_deptLov", deptRows(deptInfoRepository.searchByDeptKey(keyword)));
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // action: searchActiveUserLov — 받을 사람 고르기(2026-11-28, 퇴직 처리·담당 데이터 인계 팝업)
    // ────────────────────────────────────────────────────────────────

    /** 받을 사람 후보 상한. 넘으면 {@code LOV_TRUNCATED=Y} — 검색어를 더 적게 한다. */
    static final int ACTIVE_USER_LOV_LIMIT = 200;

    /**
     * action {@code searchActiveUserLov} 본문 — 인계를 받을 수 있는 사람(상태 활성·잠금)만 고른다.
     * 서버의 퇴직·인계도 받을 사람이 활성·잠금인지 다시 검사한다({@link UserLifecycleCore#retire}).
     *
     * <p>조건은 {@link AccountState#of} 가 활성·잠금을 내는 칸 조합과 같다: {@code USE_TP='Y'}, 인사 상태가 휴직·퇴직이 아님,
     * 사용 시작일이 내일 0시 전, 유효 기한일이 없거나 오늘 0시 이후. 날짜 경계는 파라미터 쪽에서 계산한다(칼럼에 함수를 씌우지 않는다).
     * 검색어는 {@link SecUserRepository#searchByKeyAndFilter} 와 같은 세 칸 {@code UPPER(..) LIKE} 앞 일치다(함수 기반 인덱스 대상).
     * 결과를 {@link AccountState#of} 로 한 번 더 거른 뒤 상한을 적용한다. {@code ds_mainAll} 은 싣지 않는다.
     *
     * <p>응답: {@code ds_userLov}(USER_ID·USER_NM·USER_EMP_NO·DEPT_CD·DEPT_NM·USER_ST·USER_ST_NM, USER_ID 순)·{@code LOV_TRUNCATED}(Y·N).
     */
    public Map<String, Object> searchActiveUserLov(CommUserMngSearchUserLovRequest request) {
        String keyword = request != null && request.getKeyword() != null ? request.getKeyword().trim() : "";
        LocalDate today = LocalDate.now(KST);
        String jpql = "SELECT u FROM McmSecUser u "
                + "WHERE u.useTp = 'Y' "
                + "  AND (u.hrSt IS NULL OR u.hrSt NOT IN ('" + AccountState.HR_LEAVE + "', '" + AccountState.HR_RETIRED + "')) "
                + "  AND (u.startActiveDate IS NULL OR u.startActiveDate < :tomorrow) "
                + "  AND (u.endActiveDate IS NULL OR u.endActiveDate >= :today) "
                + (keyword.isEmpty() ? "" :
                "  AND (UPPER(u.userId) LIKE UPPER(CONCAT(:k, '%')) "
                        + "       OR UPPER(u.userEmpNo) LIKE UPPER(CONCAT(:k, '%')) "
                        + "       OR UPPER(u.userNm) LIKE UPPER(CONCAT(:k, '%'))) ")
                + "ORDER BY u.userId";
        var query = entityManager.createQuery(jpql, SecUser.class)
                .setParameter("tomorrow", today.plusDays(1).atStartOfDay())
                .setParameter("today", today.atStartOfDay())
                .setMaxResults(ACTIVE_USER_LOV_LIMIT + 1);
        if (!keyword.isEmpty()) query.setParameter("k", keyword);

        List<SecUser> found = new ArrayList<>();
        for (SecUser u : query.getResultList()) {
            AccountState st = stateOf(u, today);
            if (st == AccountState.ACTIVE || st == AccountState.LOCKED) found.add(u);
        }
        boolean truncated = found.size() > ACTIVE_USER_LOV_LIMIT;
        List<SecUser> rows = truncated ? found.subList(0, ACTIVE_USER_LOV_LIMIT) : found;

        Map<String, String> deptNm = deptNamesOf(rows);
        List<Map<String, Object>> outRows = new ArrayList<>(rows.size());
        for (SecUser u : rows) {
            AccountState st = stateOf(u, today);
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("USER_ID", u.getUserId());
            r.put("USER_NM", u.getUserNm());
            r.put("USER_EMP_NO", u.getUserEmpNo());
            r.put("DEPT_CD", u.getDeptCd());
            r.put("DEPT_NM", deptNm.get(u.getDeptCd()));
            r.put("USER_ST", st.name());
            r.put("USER_ST_NM", st.label());
            outRows.add(r);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ds_userLov", outRows);
        out.put("LOV_TRUNCATED", truncated ? "Y" : "N");
        return out;
    }

    /** 부서 팝업·LoV 공통 행 — DEPT_CD / DEPT_NM 2 컬럼, 저장소가 돌려준 순서 그대로. */
    private static List<Map<String, Object>> deptRows(List<DeptInfo> rows) {
        List<Map<String, Object>> outRows = new ArrayList<>(rows.size());
        for (DeptInfo d : rows) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("DEPT_CD", d.getDeptCd());
            r.put("DEPT_NM", d.getDeptNm());
            outRows.add(r);
        }
        return outRows;
    }
}
