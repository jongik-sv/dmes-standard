/*
 * 작성자: @junhwan-park
 * 작성일: 2026-06-01
 * 내용: commUserRoleCopy OASIS BPMN serviceTask entry point — 3 action (W7)
 *       searchUserList / search / save
 */
package com.dongkuk.dmes.mcm.csa.commUserRoleCopy.service;

import com.dongkuk.dmes.mcm.common.event.RoleChangedEvent;
import com.dongkuk.dmes.mcm.csa.commPerm.MembershipGrants;
import com.dongkuk.dmes.mcm.csa.commPerm.PermHistoryWriter;
import com.dongkuk.dmes.mcm.csa.commUserRoleCopy.dto.CommUserRoleCopySaveRequest;
import com.dongkuk.dmes.mcm.csa.commUserRoleCopy.dto.CommUserRoleCopySearchRequest;
import com.dongkuk.dmes.mcm.dept.DeptLookup;
import com.dongkuk.dmes.mcm.dept.Depts;
import com.dongkuk.dmes.mcm.entity.SecPermHisDtl;
import com.dongkuk.dmes.mcm.entity.SecUserMapping;
import com.dongkuk.dmes.mcm.entity.SecUserRollHis;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserRollHisRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import static com.dongkuk.dmes.mcm.common.util.McmValues.strOf;
import static com.dongkuk.dmes.mcm.common.util.McmValues.blankToNull;

/**
 * commUserRoleCopy — OASIS BPMN serviceTask entry point (W7 / csa 9 화면 7번째).
 *
 * <p>Spring bean name {@code commUserRoleCopyService} → BPMN {@code <camunda:class>commUserRoleCopyService</camunda:class>}.
 *
 * <p>BPMN action 3 (As-Is 3 → To-Be 3 — 분석 §1 / §8.3 / BPMN설계서):
 * <ol>
 *   <li>{@code searchUserList} → {@link #searchUserList()} — 전체 사용자 List 조회 (selectUserList xml:7~19, ds_userFrom)</li>
 *   <li>{@code search}         → {@link #search(CommUserRoleCopySearchRequest)} — Copy 대상 사용자 + 보유 RoleGroup
 *       (selectCopyUserMap xml:21~27 + selectCopyRoleGroupList xml:29~37 chain, ds_copyUser + ds_copyRolegrp)</li>
 *   <li>{@code save}           → {@link #save(CommUserRoleCopySaveRequest, List)} — RoleGroup 일괄 복사 + 권한부여 이력
 *       (As-Is SaveRoleGroupCopy.java 본문 흡수 — 외곽 루프 + selectRoleMergeObject + saveAll 이력 + mergeCommonCopyRoleGrp)</li>
 * </ol>
 *
 * <p>가이드 §6-B (트랜잭션 / Proxy 안티패턴) — 본 Service 에 {@code @Transactional} ✗.
 * OASIS executor {@code SpringTransactionHandler} 가 BPMN process 단위로 자동 wrap (단일 UserTask 트랜잭션 등가).
 *
 * <p>본 화면 자체 Entity / Repository 신설 ✗ — 모두 commUserMng (W5) 정본 재사용 (정책 #11):
 * <ul>
 *   <li>{@code SecUserMapping}·{@code SecUserMappingRepository} (W5 owner) / {@code MembershipGrants} 재사용</li>
 *   <li>{@code SecUserRollHis} (W5 owner) / {@code SecUserRollHisRepository#save} 재사용</li>
 *   <li>SecUser (W5 owner) — EntityManager native query 직접 (W6 패턴 정합). 부서 이름 = 부서 마루 코드 DEPT(DeptLookup)</li>
 * </ul>
 *
 * <p>To-Be 정책 (분석 §11 + Q-001~Q-006 해소 2026-05-31):
 * <ul>
 *   <li>#1 / Q-001 — As-Is 외부 namespace {@code CommUserMngMapper.selectRoleMergeObject} 결함 정정 →
 *       본 화면 namespace 정본 → JPA ({@code MembershipGrants#activeMappingsToCopy}, 지금 유효한 소속만 D26)</li>
 *   <li>#2 / Q-004 — As-Is EAI scalar subquery (EAIUSER.IF_GW01MMFSHD01/02) 폐기 →
 *       DMES 자체 부서 이름(2026-12-14 부터 MDM 부서 마루 코드 DEPT — 옛 TB_MCM_DEPT_INFO 조인 대체)</li>
 *   <li>#3 / Q-003 — BPMN save flow 후속 task 미연결 = As-Is 의도된 분리 (FE 콜백 재조회 패턴) 보존</li>
 *   <li>#5 — Q-005 RESP_GBN='A' 추가 / Q-008 WORKS_CODE='P' Permission 하드코딩 보존</li>
 *   <li>#6 / Q-002 / Q-006 — As-Is 외부 namespace {@code TB_MCM_SEC_USER_ROLL_HIS_Mapper.mergePK} 폐기 →
 *       JPA Entity {@code SecUserRollHis.saveAll} 흡수 (5 컬럼 복합 PK upsert 의 mergePK 동작 등가)</li>
 *   <li>#11 — Entity / Repository 자체 신설 ✗ — W5 owner 재사용</li>
 * </ul>
 *
 * <p>BPMN definition: {@code services/csa/commUserRoleCopy/commUserRoleCopy.bpmn}.
 */
@Service("commUserRoleCopyService")
public class CommUserRoleCopyService {

    private static final Logger log = LoggerFactory.getLogger(CommUserRoleCopyService.class);

    /** 권한부여 이력 WORKS_CODE 하드코딩 (As-Is SaveRoleGroupCopy.java:57 / LV-001 Q-008 — Permission 추정). */
    private static final String WORKS_CODE_PERMISSION = "P";

    /** 권한부여 이력 RESP_GBN 하드코딩 (As-Is SaveRoleGroupCopy.java:60 / LV-002 Q-005 — A=Add 확정). */
    private static final String RESP_GBN_ADD = "A";

    /** 권한부여 이력 RESP_GBN — 대상의 끝난 소속 줄을 덮어쓴 경우. */
    private static final String RESP_GBN_UPD = "U";

    private static final DateTimeFormatter YYYYMMDD = DateTimeFormatter.ofPattern("yyyyMMdd");

    /**
     * 2026-06-04 사용자 명시 fix (a) — searchUserList 응답에서 Copy 대상 사용자(본인) 제외.
     * 권한 생성 대상자(target) 는 Copy 대상(source) 와 달라야 의미 있음 (자기 자신에게 자기 권한 복사는 no-op).
     * FE 가 edt_userIdCopy 로 검색한 USER_ID 또는 USER_EMP_NO 를 전달하면 본 메서드가 일치 row 를 제외.
     */

    private final SecUserMappingRepository secUserMappingRepository;
    private final SecUserRollHisRepository secUserRollHisRepository;

    @PersistenceContext(unitName = "default")
    private EntityManager entityManager;

    private final SecRoleGroupMappingRepository secRoleGroupMappingRepository;
    private final ApplicationEventPublisher eventPublisher;
    private final com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard sysadminGuard;
    private final PermHistoryWriter historyWriter;

    /** 부서 이름(부서 마루 코드 DEPT). 없는 구성(시험)·MDM 장애·DEPT 에 없는 부서는 코드 그대로. */
    private DeptLookup deptLookup;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setDeptLookup(DeptLookup deptLookup) {
        this.deptLookup = deptLookup;
    }

    public CommUserRoleCopyService(SecUserMappingRepository secUserMappingRepository,
                                   SecUserRollHisRepository secUserRollHisRepository,
                                   SecRoleGroupMappingRepository secRoleGroupMappingRepository,
                                   ApplicationEventPublisher eventPublisher,
                                   com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard sysadminGuard,
                                   PermHistoryWriter historyWriter) {
        this.sysadminGuard = sysadminGuard;
        this.historyWriter = historyWriter;
        this.secUserMappingRepository = secUserMappingRepository;
        this.secUserRollHisRepository = secUserRollHisRepository;
        this.secRoleGroupMappingRepository = secRoleGroupMappingRepository;
        this.eventPublisher = eventPublisher;
    }

    // ────────────────────────────────────────────────────────────────
    // action: searchUserList — 전체 사용자 List 조회 (selectUserList xml:7~19)
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code searchUserList} 진입점. As-Is {@code selectUserList} (xml:7~19) 변환.
     *
     * <p>To-Be SQL (Q-004 해소 정책 #2 — EAI 폐기). 부서 이름은 2026-12-14 부터 MDM 부서 마루 코드 DEPT 에서 붙인다
     * (옛 TB_MCM_DEPT_INFO 조인 대체 — DEPT 에 없으면 코드 그대로). 정렬(부서 이름 → 이름)은 이름을 붙인 뒤 Java 에서 한다.
     * <pre>{@code
     * SELECT S.USER_ID, S.USER_EMP_NO, S.USER_NM, S.DEPT_CD
     *   FROM MCMAPUSER.TB_MCM_SEC_USER S
     *  WHERE S.END_ACTIVE_DATE > CURRENT_TIMESTAMP AND S.USE_TP = 'Y'
     *    AND (:pUserIdCopy IS NULL OR (S.USER_ID <> :pUserIdCopy AND S.USER_EMP_NO <> :pUserIdCopy))
     * }</pre>
     *
     * <p>2026-06-04 사용자 명시 fix (a) — {@code pUserIdCopy} 가 전달되면 본인(Copy 대상) row 를 응답에서 제외.
     * (USER_ID 또는 USER_EMP_NO 가 일치하는 경우 모두 제외 — search 와 동일 OR 조건).
     *
     * <p>응답: {@code ds_userFrom} (As-Is dataset 이름 보존 / 분석 §3.7 DS-003 / 5 컬럼 — CHK 는 클라이언트 only).
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> searchUserList(CommUserRoleCopySearchRequest request) {
        String pUserIdCopy = request != null ? request.getPUserIdCopy() : null;
        boolean excludeSelf = pUserIdCopy != null && !pUserIdCopy.isBlank();

        StringBuilder sql = new StringBuilder()
                .append("SELECT S.USER_ID, S.USER_EMP_NO, S.USER_NM, S.DEPT_CD ")
                .append("  FROM MCMAPUSER.TB_MCM_SEC_USER S ")
                // Oracle 단일화(oracle-1007) — 방언 분기 없이 ANSI CURRENT_TIMESTAMP 를 쓴다.
                .append(" WHERE S.END_ACTIVE_DATE > CURRENT_TIMESTAMP AND S.USE_TP = 'Y' ")
                // 2026-11-28 — 사람 고르는 팝업에서 퇴직자를 뺀다. ERP 퇴직(HR_ST='RETIRED')은 USE_TP 가 'Y' 로 남을 수 있다
                // (마지막 시스템관리자의 인사 퇴직 — 로그인만 막는다, D15)
                .append("   AND (S.HR_ST IS NULL OR S.HR_ST <> 'RETIRED') ");
        if (excludeSelf) {
            // 2026-06-04 fix (a) — Copy 대상(본인) 제외
            // 2026-09-04 fix — USER_EMP_NO 가 NULL 인 사용자까지 함께 사라지던 3값 논리 결함 수정.
            //   `NULL <> 'x'` 는 TRUE 가 아니라 UNKNOWN 이라 WHERE 가 그 행을 통째로 버린다
            //   (사번 미등록 사용자가 권한 복사 대상 목록에서 전부 증발).
            sql.append("   AND S.USER_ID <> :pUserIdCopy ")
               .append("   AND (S.USER_EMP_NO IS NULL OR S.USER_EMP_NO <> :pUserIdCopy) ");
        }

        var q = entityManager.createNativeQuery(sql.toString());
        if (excludeSelf) {
            q.setParameter("pUserIdCopy", pUserIdCopy);
        }
        List<Object[]> rows = q.getResultList();
        Depts depts = deptLookup == null || rows.isEmpty() ? Depts.EMPTY : deptLookup.snapshotOrEmpty();
        List<Map<String, Object>> outRows = new ArrayList<>(rows.size());
        for (Object[] row : rows) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("USER_ID", row[0]);
            r.put("USER_EMP_NO", row[1]);
            r.put("USER_NM", row[2]);
            r.put("DEPT_NM", depts.nameOrCode(row[3] == null ? null : row[3].toString()));
            outRows.add(r);
        }
        // 옛 ORDER BY D.DEPT_NM, S.USER_NM — 빈 값은 뒤(Oracle 오름차순 NULLS LAST 와 같다)
        Comparator<Object> nullsLast = Comparator.nullsLast(Comparator.comparing(Object::toString));
        outRows.sort(Comparator.<Map<String, Object>, Object>comparing(r -> r.get("DEPT_NM"), nullsLast)
                .thenComparing(r -> r.get("USER_NM"), nullsLast));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ds_userFrom", outRows);
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // action: search — Copy 대상 사용자 + 보유 RoleGroup 조회 (chain)
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code search} 진입점. As-Is {@code fn_search} (xfdl:299~314) 변환.
     *
     * <p>2 SQL chain:
     * <ol>
     *   <li>{@code selectCopyUserMap} (xml:21~27) — Copy 대상 사용자 1 명 조회 (USER_ID 또는 USER_EMP_NO OR)</li>
     *   <li>{@code selectCopyRoleGroupList} (xml:29~37) — Copy 대상이 보유한 RoleGroup List</li>
     * </ol>
     *
     * <p>응답: {@code ds_copyUser} + {@code ds_copyRolegrp} (As-Is dataset 이름 보존 / 분석 §3.7 DS-001, DS-002).
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> search(CommUserRoleCopySearchRequest request) {
        String pUserIdCopy = request != null ? request.getPUserIdCopy() : null;

        // 1) selectCopyUserMap — Copy 대상 사용자 (USER_ID 또는 USER_EMP_NO)
        List<Map<String, Object>> userOut = new ArrayList<>();
        if (pUserIdCopy != null && !pUserIdCopy.isBlank()) {
            String userSql =
                    "SELECT USER_ID, USER_EMP_NO, USER_NM " +
                    "  FROM MCMAPUSER.TB_MCM_SEC_USER " +
                    " WHERE USER_ID = :p OR USER_EMP_NO = :p";
            List<Object[]> userRows = entityManager.createNativeQuery(userSql)
                    .setParameter("p", pUserIdCopy)
                    .getResultList();
            for (Object[] row : userRows) {
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("USER_ID", row[0]);
                r.put("USER_EMP_NO", row[1]);
                r.put("USER_NM", row[2]);
                userOut.add(r);
            }
        }

        // 2) selectCopyRoleGroupList — Copy 대상의 보유 RoleGroup
        //    As-Is xml:29~37 — USER_ID = pUserIdCopy OR USER_ID = (SELECT USER_ID FROM TB_MCM_SEC_USER WHERE USER_EMP_NO = pUserIdCopy)
        //    + scalar subquery ROLE_GROUP_NM
        List<Map<String, Object>> rolegrpOut = new ArrayList<>();
        if (pUserIdCopy != null && !pUserIdCopy.isBlank()) {
            String rgSql =
                    "SELECT A.USER_ID, A.ROLE_GROUP_ID, " +
                    "       (SELECT R.ROLE_GROUP_NM FROM MCMAPUSER.TB_MCM_SEC_ROLEGROUP R " +
                    "         WHERE R.ROLE_GROUP_ID = A.ROLE_GROUP_ID) AS ROLE_GROUP_NM " +
                    "  FROM MCMAPUSER.TB_MCM_SEC_USER_MAPPING A " +
                    " WHERE A.USER_ID = :p " +
                    "    OR A.USER_ID = (SELECT U.USER_ID FROM MCMAPUSER.TB_MCM_SEC_USER U " +
                    "                     WHERE U.USER_EMP_NO = :p) " +
                    " ORDER BY A.ROLE_GROUP_ID";
            List<Object[]> rgRows = entityManager.createNativeQuery(rgSql)
                    .setParameter("p", pUserIdCopy)
                    .getResultList();
            for (Object[] row : rgRows) {
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("USER_ID", row[0]);
                r.put("ROLE_GROUP_ID", row[1]);
                r.put("ROLE_GROUP_NM", row[2]);
                rolegrpOut.add(r);
            }
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ds_copyUser", userOut);
        out.put("ds_copyRolegrp", rolegrpOut);
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // action: save — RoleGroup 일괄 복사 + 권한부여 이력 적재
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code save} 진입점. As-Is {@code SaveRoleGroupCopy.java:24~87} 본문 흡수 (Q-001/Q-002/Q-006 해소 적용).
     *
     * <p>처리 흐름 (N=ds_userTo 권한생성 대상자 수 / M=user 별 Copy 대상의 미보유 RoleGroup 수):
     * <pre>{@code
     * for user in ds_userTo (N건):
     *     sources = MembershipGrants.activeMappingsToCopy(user.USER_ID, pUserIdCopy, now)
     *                    // To-Be (Q-001 정책 #1) — As-Is 외부 namespace CommUserMngMapper 결함 정정 →
     *                    // 본 화면 정본 → JPA Repository. 지금 유효한 소속만(D26)
     *
     *     for source in sources (M건):
     *         grant = MembershipGrants.grant(user.USER_ID, source.roleGroupId, 원본 기간·사유, now)
     *             // As-Is xml:53~68 MERGE 의 To-Be. 시스템관리자 그룹은 상시. 끝난 줄은 덮어쓴다
     *         secUserRollHisRepository.save(new SecUserRollHis(
     *             OP_SUMUP_DT=today_yyyyMMdd, WORKS_CODE='P', user.USER_ID, roleGroupId,
     *             RESP_GBN=덮어씀 ? 'U' : 'A', roleGroupNm, pInfReqNo, pDescription))
     *             // To-Be (Q-002/Q-006 정책 #6) — As-Is 외부 namespace TB_MCM_SEC_USER_ROLL_HIS_Mapper.mergePK
     *             //   폐기 → JPA Entity SecUserRollHis save() 흡수 (mergePK 5 복합 PK upsert 등가)
     *
     *     cnt++ (사용자 단위)
     * }</pre>
     *
     * <p>응답: {@code cnt_save} (As-Is CommonDaoUtil.addDaoResultIntoContext java:79 등가).
     * BPMN flow save 분기는 EndEvent 직진 — FE 콜백이 별도 fn_searchUserList() 호출로 ds_userFrom 새로고침 (Q-003 보존).
     */
    public Map<String, Object> save(CommUserRoleCopySaveRequest request, List<Map<String, Object>> master) {
        int cnt = 0;
        String pUserIdCopy = request != null ? request.getPUserIdCopy() : null;
        // 2026-06-04 사용자 명시 — FE 가 정보처리의뢰서/처리사유 UI 폐기 후 빈 문자열("") 전달.
        //   빈 문자열을 null 로 정규화하여 SecUserRollHis 에 null 적재 (DB nullable 보존).
        String pInfReqNo   = blankToNull(request != null ? request.getPInfReqNo()    : null);
        String pDescription = blankToNull(request != null ? request.getPDescription() : null);

        if (pUserIdCopy == null || pUserIdCopy.isBlank()) {
            log.warn("[commUserRoleCopy.save] pUserIdCopy null/empty — skip");
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("cnt_save", 0);
            return out;
        }
        if (master == null || master.isEmpty()) {
            log.warn("[commUserRoleCopy.save] master(ds_userTo) empty — skip");
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("cnt_save", 0);
            return out;
        }

        String today = LocalDate.now().format(YYYYMMDD);
        LocalDateTime now = LocalDateTime.now(); // 소속 기간 판정 — 점검(m19)과 쓰기가 같은 때를 본다

        log.info("[commUserRoleCopy.save] start — pUserIdCopy=[{}], targets={}건",
                pUserIdCopy, master.size());

        Set<String> touchedRoleGroupIds = new LinkedHashSet<>(); // 캐시 무효화 대상
        List<SecPermHisDtl> his = new ArrayList<>(); // 권한 이력 줄 — 저장 한 번에 한 건

        // m19 — 복사로 붙을 그룹에 시스템관리자 권한·SYSADMIN 전용 화면 권한이 들어 있으면 SYSADMIN 만(쓰기 전에 거절)
        if (sysadminGuard.currentUserId() != null) {
            Set<String> toGive = new LinkedHashSet<>();
            for (Map<String, Object> row : master) {
                String uid = row == null ? null : strOf(row.get("USER_ID"));
                if (uid == null || uid.isBlank() || uid.equals(pUserIdCopy)) continue;
                MembershipGrants.activeMappingsToCopy(secUserMappingRepository, uid, pUserIdCopy, now)
                        .forEach(m -> toGive.add(m.getRoleGroupId()));
            }
            if (!sysadminGuard.sensitiveGroups(toGive).isEmpty()) {
                sysadminGuard.requireSysadmin();
            }
        }

        // 외곽 루프 — 권한 생성 대상자 (ds_userTo 행 N건)
        for (Map<String, Object> row : master) {
            if (row == null) continue;
            String userId = strOf(row.get("USER_ID"));
            if (userId == null || userId.isBlank()) {
                log.warn("[commUserRoleCopy.save] USER_ID null — skip row");
                continue;
            }
            // 2026-06-04 fix (b) — target == source 방지 가드 (fix (a) FE 본인 제외 보강용 BE 안전망).
            //   자기 자신에게 자기 권한 복사 시 NOT IN 결과 = 0 → no-op 이긴 하나 명시적으로 skip + 로그.
            if (userId.equals(pUserIdCopy)) {
                log.warn("[commUserRoleCopy.save] target=={} same as source — skip (no-op)", userId);
                continue;
            }

            // (a) selectRoleMergeObject — Copy 대상의 지금 유효한 RoleGroup 중 user 에 없거나 끝난 것 만
            //     To-Be (Q-001 정책 #1): 본 namespace 정본 → JPA (MembershipGrants#activeMappingsToCopy).
            List<SecUserMapping> sources =
                    MembershipGrants.activeMappingsToCopy(secUserMappingRepository, userId, pUserIdCopy, now);
            log.info("[commUserRoleCopy.save] target=[{}] — 신규 부여 ROLE_GROUP {}건", userId, sources.size());

            // (b) 내부 루프 — 새로 부여될 RoleGroup 별 권한부여 이력 적재 + 매핑 INSERT
            //     To-Be (Q-002/Q-006 정책 #6): 외부 Mapper TB_MCM_SEC_USER_ROLL_HIS_Mapper.mergePK 폐기 →
            //                                 SecUserRollHis save() (5 복합 PK upsert 등가)
            for (SecUserMapping source : sources) {
                String roleGroupId = source.getRoleGroupId();
                if (roleGroupId == null || roleGroupId.isBlank()) continue;
                String roleGroupNm = lookupRoleGroupNm(roleGroupId);

                // mergeCommonCopyRoleGrp (xml:53~68 MERGE) 등가. 원본의 기간·사유를 그대로 넣는다 —
                // 시스템관리자 그룹은 기간 없이(상시). 대상의 끝난 줄은 덮어쓴다.
                //   2026-06-04 round-5 — 종전 entityManager.persist 분기는 OASIS transaction 컨텍스트에서
                //   commit 안 됨 결함 발견 → JpaRepository.save() 를 쓴다(grant 안에서).
                boolean permanent = sysadminGuard.isSysadminGroup(roleGroupId);
                MembershipGrants.Grant grant = MembershipGrants.grant(secUserMappingRepository, userId, roleGroupId,
                        permanent ? null : source.getStartActiveDate(),
                        permanent ? null : source.getEndActiveDate(),
                        permanent ? null : source.getPeriodRsn(), now, his);
                log.info("[commUserRoleCopy.save] TB_MCM_SEC_USER_MAPPING {} (userId={}, roleGroupId={})",
                        grant, userId, roleGroupId);

                // 권한부여 이력 (TB_MCM_SEC_USER_ROLL_HIS)
                SecUserRollHis h = new SecUserRollHis();
                h.setOpSumupDt(today);
                h.setWorksCode(WORKS_CODE_PERMISSION);
                h.setUserId(userId);
                h.setRoleGroupId(roleGroupId);
                h.setRespGbn(grant == MembershipGrants.Grant.REPLACED ? RESP_GBN_UPD : RESP_GBN_ADD);
                h.setRoleGroupNm(roleGroupNm);
                h.setInfReqNo(pInfReqNo);
                h.setDescription(pDescription);
                secUserRollHisRepository.save(h);

                touchedRoleGroupIds.add(roleGroupId);
            }

            cnt++; // 사용자 단위 counter (As-Is SaveRoleGroupCopy.java:77 cnt++)
        }

        historyWriter.write("[사용자 권한 일괄 등록] 역할 그룹 복사 — 원본 " + pUserIdCopy, his);

        // 영속 컨텍스트 flush 로 INSERT/UPDATE 실제 발행 확인 (이후 트랜잭션 commit 단계에서 실패 시 명확한 예외).
        entityManager.flush();

        // 2026-09-04 fix — 사용자↔역할그룹 매핑이 바뀌면 UserPermCache(TTL 10분)를 즉시 비운다.
        // 이 발행이 없어 권한을 복사해도 최대 10분간 실제 API 호출이 403 이었다.
        if (!touchedRoleGroupIds.isEmpty()) {
            List<String> roleIds = secRoleGroupMappingRepository
                    .findRoleIdsByRoleGroupIdIn(new ArrayList<>(touchedRoleGroupIds));
            if (roleIds != null && !roleIds.isEmpty()) {
                eventPublisher.publishEvent(new RoleChangedEvent(new LinkedHashSet<>(roleIds)));
            }
        }
        log.info("[commUserRoleCopy.save] done — cnt_save={}", cnt);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("cnt_save", cnt);
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // helpers
    // ────────────────────────────────────────────────────────────────

    /**
     * ROLE_GROUP_NM 단건 lookup — ROLL_HIS 적재 보조 (W5 패턴 정합).
     * As-Is selectRoleMergeObject 의 scalar subquery (xml:43) 등가.
     */
    private String lookupRoleGroupNm(String roleGroupId) {
        if (roleGroupId == null || roleGroupId.isBlank()) return null;
        try {
            Object o = entityManager.createNativeQuery(
                    "SELECT ROLE_GROUP_NM FROM MCMAPUSER.TB_MCM_SEC_ROLEGROUP WHERE ROLE_GROUP_ID = :id")
                    .setParameter("id", roleGroupId)
                    .getSingleResult();
            return o == null ? null : String.valueOf(o);
        } catch (Exception e) {
            return null;
        }
    }

}
