/*
 * 작성자: p4-engine
 * 작성일: 2026-12-01
 * 내용: 팀 기본 권한(commTeamStdMng) · 작업대 searchUserTeams 조회 — 팀 · 소속 · 팀 표준 · 그룹 화면 · 인사 이벤트 읽기(native, 읽기 전용)
 */
package com.dongkuk.dmes.mcm.csa.commTeamStdMng.repository;

import com.dongkuk.dmes.mcm.dept.DeptLookup;
import com.dongkuk.dmes.mcm.dept.DeptUnavailableException;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 줄 모양만 돌려주고 셈 · 판정은 서비스가 한다. 살아 있는 소속 판정 = {@code SecUserTeamRepository.LIVE} 와 같다
 * (시작 ≤ now, 종료 없음 · 종료 ≥ now · 종료 = 오늘 0시). now 는 KST 를 넘긴다(4단계 A7).
 * IN 목록은 500개씩 끊는다(Oracle 1,000 한도).
 */
@Repository
public class CommTeamStdMngQueryRepository {

    private static final String S = "MCMAPUSER.";
    static final int CHUNK = 500;
    private static final String LIVE = " t.START_ACTIVE_DATE <= :now AND (t.END_ACTIVE_DATE IS NULL OR t.END_ACTIVE_DATE >= :now"
            + " OR t.END_ACTIVE_DATE = :today) ";

    @PersistenceContext(unitName = "default")
    private EntityManager entityManager;

    /** 부서 기준 정보 = 부서 마루 코드 DEPT(2026-12-14, 옛 TB_MCM_DEPT_INFO 대체). */
    private DeptLookup deptLookup;

    @Autowired(required = false)
    public void setDeptLookup(DeptLookup deptLookup) {
        this.deptLookup = deptLookup;
    }

    /** 소속 줄 + 사람 이름 · 인사 상태. live = 그 줄이 지금 살아 있는가. */
    public record TeamRow(String userTeamId, String userId, String userNm, String hrSt, String deptCd, String teamTp,
                          LocalDateTime start, LocalDateTime end, String rsn, boolean live) {
    }

    /** 개인 소속 한 줄(USER_MAPPING) + 그룹 이름. */
    public record PersonalRow(String userId, String roleGroupId, String roleGroupNm, LocalDateTime start, LocalDateTime end) {
    }

    /** 역할 그룹 한 줄 + 든 역할 이름(쉼표). */
    public record GroupRow(String roleGroupId, String roleGroupNm, String useTp, List<String> roleIds, List<String> roleNms) {
    }

    /** 인사 이벤트 한 줄(TB_MCM_SEC_HR_EVT). */
    public record HrEvtRow(String evtId, String evtTp, String evtDt, String orderNo, String userId, String userNm, String deptCd) {
    }

    /**
     * 부서 기준 정보 전체: DEPT_CD → DEPT_NM(이름 없으면 빈 글). 부서 마루 코드 DEPT 지금 적용 버전의 항목이다.
     * 키에 없는 팀 = 「부서 기준 정보에 없음」(NOMASTER). MDM 을 읽을 수 없으면 {@link DeptUnavailableException} —
     * 빈 맵으로 바꾸면 모든 팀이 NOMASTER 로 보이므로 실패로 닫는다.
     */
    public Map<String, String> deptNames() {
        if (deptLookup == null) {
            throw new DeptUnavailableException(new IllegalStateException("DeptLookup 빈이 없다"));
        }
        return deptLookup.snapshot().names();
    }

    /** {@link #deptNames()} 와 같되 이름 표시 전용 — MDM 을 읽을 수 없거나 빈이 없으면 빈 맵(화면은 코드를 보인다). */
    public Map<String, String> deptNamesOrEmpty() {
        return deptLookup == null ? Map.of() : deptLookup.snapshotOrEmpty().names();
    }

    /** 살아 있는 소속 줄 전체(deptCd null) 또는 한 팀. 정렬 = DEPT_CD, USER_ID, 시작. */
    @SuppressWarnings("unchecked")
    public List<TeamRow> liveTeams(String deptCd, LocalDateTime now) {
        String sql = TEAM_SELECT + " WHERE" + LIVE + (deptCd == null ? "" : " AND t.DEPT_CD = :dept")
                + " ORDER BY t.DEPT_CD, t.USER_ID, t.START_ACTIVE_DATE, t.USER_TEAM_ID";
        var q = entityManager.createNativeQuery(sql)
                .setParameter("now", now)
                .setParameter("today", now.toLocalDate().atStartOfDay());
        if (deptCd != null) {
            q.setParameter("dept", deptCd);
        }
        List<TeamRow> out = new ArrayList<>();
        for (Object[] r : (List<Object[]>) q.getResultList()) {
            out.add(teamRow(r, true));
        }
        return out;
    }

    /** 사람들의 소속 줄 전체(끝난 줄 포함) — 작업대 searchUserTeams. live 는 now 기준으로 채운다. */
    @SuppressWarnings("unchecked")
    public List<TeamRow> teamsOfUsers(Collection<String> userIds, LocalDateTime now) {
        List<TeamRow> out = new ArrayList<>();
        for (List<String> ids : chunks(userIds)) {
            String sql = TEAM_SELECT + " WHERE t.USER_ID IN (:ids) ORDER BY t.USER_ID, t.START_ACTIVE_DATE, t.USER_TEAM_ID";
            for (Object[] r : (List<Object[]>) entityManager.createNativeQuery(sql).setParameter("ids", ids).getResultList()) {
                TeamRow t = teamRow(r, false);
                out.add(new TeamRow(t.userTeamId(), t.userId(), t.userNm(), t.hrSt(), t.deptCd(), t.teamTp(), t.start(),
                        t.end(), t.rsn(), live(t.start(), t.end(), now)));
            }
        }
        return out;
    }

    private static final String TEAM_SELECT = "SELECT t.USER_TEAM_ID, t.USER_ID, u.USER_NM, u.HR_ST, t.DEPT_CD, t.TEAM_TP,"
            + " t.START_ACTIVE_DATE, t.END_ACTIVE_DATE, t.RSN FROM " + S + "TB_MCM_SEC_USER_TEAM t"
            + " LEFT JOIN " + S + "TB_MCM_SEC_USER u ON u.USER_ID = t.USER_ID";

    private static TeamRow teamRow(Object[] r, boolean live) {
        return new TeamRow(str(r[0]), str(r[1]), str(r[2]), str(r[3]), str(r[4]), str(r[5]), time(r[6]), time(r[7]),
                str(r[8]), live);
    }

    /** UserGroupPeriod.active 와 같은 규칙(종료가 자정이면 그날 끝까지). */
    public static boolean live(LocalDateTime start, LocalDateTime end, LocalDateTime now) {
        if (start != null && start.isAfter(now)) {
            return false;
        }
        if (end == null) {
            return true;
        }
        boolean midnight = end.toLocalTime().equals(java.time.LocalTime.MIDNIGHT);
        return !now.isAfter(end) || (midnight && now.isBefore(end.plusDays(1)));
    }

    /** 팀 표준 전체: DEPT_CD → 그룹 ID(정렬). */
    @SuppressWarnings("unchecked")
    public Map<String, Set<String>> deptGroups() {
        Map<String, Set<String>> out = new LinkedHashMap<>();
        for (Object[] r : (List<Object[]>) entityManager.createNativeQuery("SELECT DEPT_CD, ROLE_GROUP_ID FROM " + S
                + "TB_MCM_SEC_DEPT_ROLEGROUP ORDER BY DEPT_CD, ROLE_GROUP_ID").getResultList()) {
            out.computeIfAbsent(str(r[0]), k -> new LinkedHashSet<>()).add(str(r[1]));
        }
        return out;
    }

    /** 팀들의 팀 표준(DEPT_CD → 그룹 ID). */
    @SuppressWarnings("unchecked")
    public Map<String, Set<String>> deptGroupsOf(Collection<String> deptCds) {
        Map<String, Set<String>> out = new LinkedHashMap<>();
        for (List<String> ids : chunks(deptCds)) {
            for (Object[] r : (List<Object[]>) entityManager.createNativeQuery("SELECT DEPT_CD, ROLE_GROUP_ID FROM " + S
                    + "TB_MCM_SEC_DEPT_ROLEGROUP WHERE DEPT_CD IN (:ids) ORDER BY DEPT_CD, ROLE_GROUP_ID")
                    .setParameter("ids", ids).getResultList()) {
                out.computeIfAbsent(str(r[0]), k -> new LinkedHashSet<>()).add(str(r[1]));
            }
        }
        return out;
    }

    /** 역할 그룹 전체 + 든 역할(이름 순). */
    @SuppressWarnings("unchecked")
    public Map<String, GroupRow> groups() {
        Map<String, GroupRow> out = new LinkedHashMap<>();
        for (Object[] r : (List<Object[]>) entityManager.createNativeQuery("SELECT g.ROLE_GROUP_ID, g.ROLE_GROUP_NM, g.USE_TP,"
                + " gm.ROLE_ID, r.ROLE_NM FROM " + S + "TB_MCM_SEC_ROLEGROUP g"
                + " LEFT JOIN " + S + "TB_MCM_SEC_ROLEGROUP_MAPPING gm ON gm.ROLE_GROUP_ID = g.ROLE_GROUP_ID"
                + " LEFT JOIN " + S + "TB_MCM_SEC_ROLE r ON r.ROLE_ID = gm.ROLE_ID"
                + " ORDER BY g.ROLE_GROUP_ID, r.ROLE_NM, gm.ROLE_ID").getResultList()) {
            GroupRow g = out.computeIfAbsent(str(r[0]),
                    k -> new GroupRow(k, str(r[1]), str(r[2]), new ArrayList<>(), new ArrayList<>()));
            if (r[3] != null) {
                g.roleIds().add(str(r[3]));
                g.roleNms().add(r[4] == null ? str(r[3]) : str(r[4]));
            }
        }
        return out;
    }

    /** 그룹 → 받는 화면(사용 중 역할의 퍼미션 오브젝트, 사용 중 오브젝트). */
    @SuppressWarnings("unchecked")
    public Map<String, Set<String>> groupScreens() {
        Map<String, Set<String>> out = new LinkedHashMap<>();
        for (Object[] r : (List<Object[]>) entityManager.createNativeQuery("SELECT DISTINCT gm.ROLE_GROUP_ID, rp.OBJECT_ID FROM "
                + S + "TB_MCM_SEC_ROLEGROUP_MAPPING gm"
                + " JOIN " + S + "TB_MCM_SEC_ROLE r ON r.ROLE_ID = gm.ROLE_ID AND r.USE_TP = 'Y'"
                + " JOIN " + S + "TB_MCM_SEC_ROLE_PERM rp ON rp.ROLE_ID = gm.ROLE_ID"
                + " JOIN " + S + "TB_MCM_SEC_OBJ o ON o.OBJECT_ID = rp.OBJECT_ID AND o.USE_TP = 'Y'").getResultList()) {
            out.computeIfAbsent(str(r[0]), k -> new LinkedHashSet<>()).add(str(r[1]));
        }
        return out;
    }

    /** 사람들의 지금 유효한 개인 소속(USER_MAPPING) + 그룹 이름. */
    @SuppressWarnings("unchecked")
    public List<PersonalRow> personalOf(Collection<String> userIds, LocalDateTime now) {
        List<PersonalRow> out = new ArrayList<>();
        for (List<String> ids : chunks(userIds)) {
            for (Object[] r : (List<Object[]>) entityManager.createNativeQuery("SELECT m.USER_ID, m.ROLE_GROUP_ID, g.ROLE_GROUP_NM,"
                    + " m.START_ACTIVE_DATE, m.END_ACTIVE_DATE FROM " + S + "TB_MCM_SEC_USER_MAPPING m"
                    + " LEFT JOIN " + S + "TB_MCM_SEC_ROLEGROUP g ON g.ROLE_GROUP_ID = m.ROLE_GROUP_ID"
                    + " WHERE m.USER_ID IN (:ids) ORDER BY m.USER_ID, m.ROLE_GROUP_ID")
                    .setParameter("ids", ids).getResultList()) {
                PersonalRow p = new PersonalRow(str(r[0]), str(r[1]), str(r[2]), time(r[3]), time(r[4]));
                if (live(p.start(), p.end(), now)) {
                    out.add(p);
                }
            }
        }
        return out;
    }

    /** 사람들의 인사 상태(USER_ID → HR_ST, NULL 은 키만 두고 null). */
    @SuppressWarnings("unchecked")
    public Map<String, String> hrStOf(Collection<String> userIds) {
        Map<String, String> out = new LinkedHashMap<>();
        for (List<String> ids : chunks(userIds)) {
            for (Object[] r : (List<Object[]>) entityManager.createNativeQuery("SELECT USER_ID, HR_ST FROM " + S
                    + "TB_MCM_SEC_USER WHERE USER_ID IN (:ids)").setParameter("ids", ids).getResultList()) {
                out.put(str(r[0]), str(r[1]));
            }
        }
        return out;
    }

    /** 처리 끝난(DONE) 인사 이벤트, 발령일 from~to(yyyyMMdd, 양 끝 포함), 발령일 내림차순. */
    @SuppressWarnings("unchecked")
    public List<HrEvtRow> doneHrEvents(String fromDt, String toDt) {
        List<HrEvtRow> out = new ArrayList<>();
        for (Object[] r : (List<Object[]>) entityManager.createNativeQuery("SELECT e.EVT_ID, e.EVT_TP, e.EVT_DT, e.ORDER_NO,"
                + " e.USER_ID, NVL(u.USER_NM, e.USER_NM), e.DEPT_CD FROM " + S + "TB_MCM_SEC_HR_EVT e"
                + " LEFT JOIN " + S + "TB_MCM_SEC_USER u ON u.USER_ID = e.USER_ID"
                + " WHERE e.PROC_ST = 'DONE' AND e.EVT_DT BETWEEN :f AND :t AND e.EVT_TP <> 'INFO'"
                + " ORDER BY e.EVT_DT DESC, e.EVT_ID DESC")
                .setParameter("f", fromDt).setParameter("t", toDt).getResultList()) {
            out.add(new HrEvtRow(str(r[0]), str(r[1]), str(r[2]), str(r[3]), str(r[4]), str(r[5]), str(r[6])));
        }
        return out;
    }

    /** 최근 처리한 인사 이벤트 수(발령일 ≥ fromDt). */
    public int doneHrEventCount(String fromDt) {
        Object n = entityManager.createNativeQuery("SELECT COUNT(*) FROM " + S + "TB_MCM_SEC_HR_EVT WHERE PROC_ST = 'DONE'"
                + " AND EVT_DT >= :f AND EVT_TP <> 'INFO'").setParameter("f", fromDt).getSingleResult();
        return n == null ? 0 : ((Number) n).intValue();
    }

    private static <T> List<List<T>> chunks(Collection<T> all) {
        List<T> list = new ArrayList<>(new LinkedHashSet<>(all == null ? List.of() : all));
        List<List<T>> out = new ArrayList<>();
        for (int i = 0; i < list.size(); i += CHUNK) {
            out.add(list.subList(i, Math.min(list.size(), i + CHUNK)));
        }
        return out;
    }

    static LocalDateTime time(Object o) {
        if (o == null) {
            return null;
        }
        if (o instanceof LocalDateTime t) {
            return t;
        }
        if (o instanceof Timestamp t) {
            return t.toLocalDateTime();
        }
        return Timestamp.valueOf(o.toString()).toLocalDateTime();
    }

    private static String str(Object o) {
        return o == null ? null : o.toString();
    }
}
