/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: PermApplyStore 의 Oracle 구현 — 초안·범위 행 SELECT FOR UPDATE WAIT 5(native), 삭제 native DELETE, 넣기·바꾸기 JPA
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.repository;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermApplyService;
import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermApplyStore;
import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermDraftFingerprint;
import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermTeamLookup;
import com.dongkuk.dmes.mcm.entity.SecDeptRoleGroup;
import com.dongkuk.dmes.mcm.entity.SecPermHis;
import com.dongkuk.dmes.mcm.entity.SecPermHisDtl;
import com.dongkuk.dmes.mcm.entity.SecRole;
import com.dongkuk.dmes.mcm.entity.SecRoleGroup;
import com.dongkuk.dmes.mcm.entity.SecRoleGroupMapping;
import com.dongkuk.dmes.mcm.entity.SecRolePerm;
import com.dongkuk.dmes.mcm.entity.SecRolePermId;
import com.dongkuk.dmes.mcm.entity.SecUserMapping;
import com.dongkuk.dmes.mcm.entity.SecUserTeam;
import com.dongkuk.dmes.mcm.repository.SecPermHisRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecRolePermRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.security.perm.UserGroupPeriod;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Repository;

import java.sql.SQLException;
import java.sql.SQLIntegrityConstraintViolationException;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Supplier;

/**
 * 잠금 SQL = 종류마다 {@code SELECT 키 FROM 표 WHERE 키 IN (:ids) ORDER BY 키 FOR UPDATE WAIT 5}, 500개씩 끊는다(Oracle IN 1,000 한도).
 * 종류 순서 = 키 정렬 순(dept → group → object → role → user). 같은 키를 건드린 두 적용은 같은 순서로 기다리므로 교착 없이 줄을 선다.
 *
 * <p><b>팀 범위({@code dept:팀})</b> — 막는 경합: 같은 팀의 팀 표준(TB_MCM_SEC_DEPT_ROLEGROUP)을 바꾸는 두 적용이 동시에 지문 비교(XV-002)를
 * 통과하면, 먼저 커밋한 쪽의 변경을 늦은 쪽이 모른 채 덮는다(늦은 쪽은 PERM_CONFLICT 를 받아야 한다). 그래서 지문 비교 전에 팀마다 한 행을 잠근다.
 * 옛 잠금 행은 부서 표 TB_MCM_DEPT_INFO 의 그 부서 행이었다. 부서 원장이 MDM 마루 코드 DEPT 로 옮겨 가며(2026-12-14) 그 표를 지웠고,
 * DEPT_ROLEGROUP 행은 팀 표준이 아직 없는 팀(첫 ADD)에 없어 잠글 수 없다. 그래서 잠금 전용 표 {@code TB_MCM_SEC_TEAM_LOCK}(팀 코드 한 칸,
 * mcmapuser V48)을 쓴다. 잠그기 전에 그 팀의 행이 없으면 같은 트랜잭션에서 넣는다({@link #ensureTeamLockRows}). 넣은 행은 커밋 전까지 그
 * 트랜잭션이 쥐고 있으므로 그것으로 잠금이 된다. 두 적용이 같은 새 팀을 동시에 처음 넣으면 늦은 쪽의 INSERT 가 앞 트랜잭션이 끝날 때까지
 * 기다렸다가(이 대기에는 WAIT 5 가 걸리지 않는다 — 적용은 짧은 한 트랜잭션이다) ORA-00001 을 받고 {@code PERM_BUSY} 로 끝난다(다시 하면 된다).
 * 앞 트랜잭션이 롤백하면 늦은 쪽의 INSERT 가 그대로 성공한다. 행은 지우지 않는다(팀 하나에 한 행, MDM 에 없는 팀이면 검사에서 거절되어 롤백된다).
 * DBMS_LOCK 은 운영 계정에 권한이 없을 수 있어 쓰지 않는다.
 *
 * <p>사람 범위는 설계 §2.5 7번대로 TB_MCM_SEC_USER 행을 잠근다. 알려진 한계(BPMN설계서 §4.3 S10-2): 그 행을 갱신하는
 * 다른 경로(로그인 시각 등)는 적용이 끝날 때까지 기다린다. 적용은 짧은 한 트랜잭션이라 기본안 그대로 둔다.
 *
 * <p>삽입은 {@link EntityManager#persist}(키를 정해 넣는 엔티티라 {@code save} 의 merge 조회를 피한다), 바꾸기는 관리 엔티티,
 * 삭제는 native DELETE(지운 행 수로 no-op 판정 — 찾은 뒤 지우는 사이의 경합과 두 번 조회를 없앤다).
 *
 * <p>오류 변환({@link #translate}): ORA-30006(WAIT 초과)·ORA-00060(교착)·ORA-00054 = {@code PERM_BUSY},
 * ORA-00001·02291·02292 = {@link DataIntegrityViolationException}.
 */
@Repository
public class PermApplyRepository implements PermApplyStore {

    private static final String S = "MCMAPUSER.";
    /** 잠금 대기 초. */
    static final int LOCK_WAIT_SEC = 5;
    private static final ZoneId KST = ZoneId.of("Asia/Seoul");

    /** 팀 범위 잠금 전용 표(mcmapuser V48) — 위 클래스 주석의 「팀 범위」. */
    static final String TEAM_LOCK_TABLE = "TB_MCM_SEC_TEAM_LOCK";

    /** 잠금 키 접두 → (표, 키 칸). */
    private static final Map<String, String[]> LOCK_TABLES = new LinkedHashMap<>();

    static {
        LOCK_TABLES.put(PermDraftFingerprint.DEPT, new String[]{TEAM_LOCK_TABLE, "DEPT_CD"});
        LOCK_TABLES.put(PermDraftFingerprint.GROUP, new String[]{"TB_MCM_SEC_ROLEGROUP", "ROLE_GROUP_ID"});
        LOCK_TABLES.put(PermApplyService.OBJECT, new String[]{"TB_MCM_SEC_OBJ", "OBJECT_ID"});
        LOCK_TABLES.put(PermDraftFingerprint.ROLE, new String[]{"TB_MCM_SEC_ROLE", "ROLE_ID"});
        LOCK_TABLES.put(PermDraftFingerprint.USER, new String[]{"TB_MCM_SEC_USER", "USER_ID"});
    }

    @PersistenceContext(unitName = "default")
    private EntityManager entityManager;

    private final SecUserMappingRepository userGroups;
    private final SecRoleGroupMappingRepository groupRoles;
    private final SecRolePermRepository rolePerms;
    private final SecPermHisRepository history;

    public PermApplyRepository(SecUserMappingRepository userGroups, SecRoleGroupMappingRepository groupRoles,
                               SecRolePermRepository rolePerms, SecPermHisRepository history) {
        this.userGroups = userGroups;
        this.groupRoles = groupRoles;
        this.rolePerms = rolePerms;
        this.history = history;
    }

    // ── 잠금 ──

    @Override
    public void lockDraft(String ownerUserId) {
        run(() -> entityManager.createNativeQuery("SELECT OWNER_USER_ID FROM " + S + "TB_MCM_SEC_PERM_DRAFT "
                        + "WHERE OWNER_USER_ID = :owner FOR UPDATE WAIT " + LOCK_WAIT_SEC)
                .setParameter("owner", ownerUserId)
                .getResultList());
    }

    @Override
    public Set<String> lockScopes(Collection<String> keys) {
        // 키 정렬 순서대로 종류별 묶음(TreeSet → group, object, role, user)
        Map<String, List<String>> byKind = new LinkedHashMap<>();
        for (String k : new TreeSet<>(keys)) {
            for (String prefix : LOCK_TABLES.keySet()) {
                if (k.startsWith(prefix)) {
                    byKind.computeIfAbsent(prefix, p -> new ArrayList<>()).add(k.substring(prefix.length()));
                    break;
                }
            }
        }
        Set<String> locked = new LinkedHashSet<>();
        byKind.forEach((prefix, ids) -> {
            String[] t = LOCK_TABLES.get(prefix);
            if (PermDraftFingerprint.DEPT.equals(prefix)) {
                ensureTeamLockRows(ids);
            }
            for (List<String> chunk : PermScopeRowRepository.chunks(ids)) {
                List<?> rows = run(() -> entityManager.createNativeQuery("SELECT " + t[1] + " FROM " + S + t[0]
                                + " WHERE " + t[1] + " IN (:ids) ORDER BY " + t[1] + " FOR UPDATE WAIT " + LOCK_WAIT_SEC)
                        .setParameter("ids", chunk)
                        .getResultList());
                for (Object r : rows) {
                    locked.add(prefix + r);
                }
            }
        });
        return locked;
    }

    /**
     * 팀 잠금 행이 없으면 넣는다(같은 트랜잭션). 이미 있으면 아무것도 하지 않는다 — 있는지는 잠그지 않고 읽으므로 다른 적용이 쥔 행에서
     * 기다리지 않고, 기다림은 뒤따르는 {@code FOR UPDATE WAIT 5} 가 맡는다. 다른 적용이 같은 팀 행을 막 넣고 아직 커밋하지 않았으면 INSERT 가
     * 그 끝을 기다리고, 커밋했으면 ORA-00001 → {@code PERM_BUSY}.
     */
    private void ensureTeamLockRows(List<String> deptCds) {
        for (String d : deptCds) {
            try {
                entityManager.createNativeQuery("INSERT INTO " + S + TEAM_LOCK_TABLE + " (DEPT_CD) SELECT :d FROM DUAL "
                                + "WHERE NOT EXISTS (SELECT 1 FROM " + S + TEAM_LOCK_TABLE + " WHERE DEPT_CD = :d)")
                        .setParameter("d", d)
                        .executeUpdate();
            } catch (RuntimeException e) {
                RuntimeException t = translate(e);
                if (t instanceof DataIntegrityViolationException) {
                    throw new BusinessException(ErrorCode.BUSINESS_ERROR, "PERM_BUSY: 다른 적용이 진행 중입니다");
                }
                throw t;
            }
        }
    }

    // ── ROLEGROUP ──

    @Override
    public void insertRoleGroup(String roleGroupId, String roleGroupNm, String roleGroupDesc) {
        SecRoleGroup g = new SecRoleGroup();
        g.setRoleGroupId(roleGroupId);
        g.setRoleGroupNm(roleGroupNm);
        g.setRoleGroupDesc(roleGroupDesc);
        g.setUseTp("Y");
        g.setStartActiveDate(LocalDateTime.now(KST));
        entityManager.persist(g);
    }

    @Override
    public Optional<GroupRow> findRoleGroup(String roleGroupId) {
        return run(() -> Optional.ofNullable(entityManager.find(SecRoleGroup.class, roleGroupId))
                .map(PermApplyRepository::groupRow));
    }

    @Override
    public boolean updateRoleGroup(String roleGroupId, Map<String, String> attrs) {
        SecRoleGroup g = run(() -> entityManager.find(SecRoleGroup.class, roleGroupId));
        if (g == null) {
            return false;
        }
        GroupRow next = groupRow(g).patched(attrs); // 관리 엔티티라 flush 때 UPDATE
        g.setRoleGroupNm(next.roleGroupNm());
        g.setRoleGroupDesc(next.roleGroupDesc());
        g.setUseTp(next.useTp());
        return true;
    }

    private static GroupRow groupRow(SecRoleGroup g) {
        return new GroupRow(g.getRoleGroupNm(), g.getRoleGroupDesc(), g.getUseTp());
    }

    // ── ROLE ──

    @Override
    public Optional<RoleRow> findRole(String roleId) {
        return run(() -> Optional.ofNullable(entityManager.find(SecRole.class, roleId)).map(PermApplyRepository::roleRow));
    }

    @Override
    public void insertRole(String roleId, String roleNm, String roleDesc, String roleKindTp, String exceptRsn) {
        SecRole r = new SecRole();
        r.setRoleId(roleId);
        r.setRoleNm(roleNm);
        r.setRoleDesc(roleDesc);
        r.setRoleKindTp(roleKindTp);
        r.setExceptRsn(exceptRsn);
        r.setUseTp("Y");
        r.setStartActiveDate(LocalDateTime.now(KST));
        entityManager.persist(r);
    }

    @Override
    public boolean updateRole(String roleId, Map<String, String> attrs) {
        SecRole r = run(() -> entityManager.find(SecRole.class, roleId));
        if (r == null) {
            return false;
        }
        RoleRow next = roleRow(r).patched(attrs); // 관리 엔티티라 flush 때 UPDATE
        r.setRoleNm(next.roleNm());
        r.setRoleDesc(next.roleDesc());
        r.setRoleKindTp(next.roleKindTp());
        r.setUseTp(next.useTp());
        r.setExceptRsn(next.exceptRsn());
        return true;
    }

    private static RoleRow roleRow(SecRole r) {
        return new RoleRow(r.getRoleNm(), r.getRoleDesc(), r.getRoleKindTp(), r.getUseTp(), r.getExceptRsn());
    }

    // ── USER_GRP ──

    @Override
    public Optional<UserGroupPeriod> findUserGroup(String userId, String roleGroupId) {
        return run(() -> userGroups.findById(new SecUserMapping.PK(userId, roleGroupId))
                .map(m -> new UserGroupPeriod(userId, roleGroupId, m.getStartActiveDate(), m.getEndActiveDate(),
                        m.getPeriodRsn())));
    }

    @Override
    public void insertUserGroup(String userId, String roleGroupId, LocalDateTime start, LocalDateTime end, String rsn) {
        SecUserMapping m = new SecUserMapping();
        m.setUserId(userId);
        m.setRoleGroupId(roleGroupId);
        m.setStartActiveDate(start);
        m.setEndActiveDate(end);
        m.setPeriodRsn(rsn);
        entityManager.persist(m);
    }

    @Override
    public boolean updateUserGroupPeriod(String userId, String roleGroupId, LocalDateTime end, String rsn) {
        SecUserMapping m = run(() -> entityManager.find(SecUserMapping.class, new SecUserMapping.PK(userId, roleGroupId)));
        if (m == null) {
            return false;
        }
        m.setEndActiveDate(end);
        m.setPeriodRsn(rsn);
        return true;
    }

    @Override
    public boolean overwriteUserGroupPeriod(String userId, String roleGroupId, LocalDateTime start, LocalDateTime end,
                                            String rsn) {
        if (!updateUserGroupPeriod(userId, roleGroupId, end, rsn)) {
            return false;
        }
        run(() -> entityManager.find(SecUserMapping.class, new SecUserMapping.PK(userId, roleGroupId)))
                .setStartActiveDate(start);
        return true;
    }

    @Override
    public boolean deleteUserGroup(String userId, String roleGroupId) {
        return run(() -> entityManager.createNativeQuery("DELETE FROM " + S + "TB_MCM_SEC_USER_MAPPING "
                        + "WHERE USER_ID = :u AND ROLE_GROUP_ID = :g")
                .setParameter("u", userId).setParameter("g", roleGroupId)
                .executeUpdate()) > 0;
    }

    // ── 만료 소속 정리(D26, 예약 작업 mcm.permMembershipPurge) ──

    /**
     * END_ACTIVE_DATE 가 cutoff 전인 소속 줄을 {@code FOR UPDATE SKIP LOCKED} 로 읽어 잠근다(커밋·롤백까지).
     * 다른 트랜잭션이 잠근 줄은 빠진다. 시작일은 보지 않는다. 순서 = USER_ID, ROLE_GROUP_ID.
     */
    @SuppressWarnings("unchecked")
    public List<UserGroupPeriod> lockEndedUserGroups(LocalDateTime cutoff) {
        List<SecUserMapping> rows = run(() -> entityManager.createNativeQuery("SELECT * FROM " + S + "TB_MCM_SEC_USER_MAPPING "
                        + "WHERE END_ACTIVE_DATE < :cutoff ORDER BY USER_ID, ROLE_GROUP_ID FOR UPDATE SKIP LOCKED",
                        SecUserMapping.class)
                .setParameter("cutoff", cutoff)
                .getResultList());
        return rows.stream()
                .map(m -> new UserGroupPeriod(m.getUserId(), m.getRoleGroupId(), m.getStartActiveDate(), m.getEndActiveDate(),
                        m.getPeriodRsn()))
                .toList();
    }

    /** 그룹들이 가진 역할 ID(정리 뒤 {@code RoleChangedEvent} 용). */
    public Set<String> findRoleIdsOfGroups(Collection<String> roleGroupIds) {
        Set<String> out = new TreeSet<>();
        for (List<String> chunk : PermScopeRowRepository.chunks(new ArrayList<>(roleGroupIds))) {
            out.addAll(run(() -> groupRoles.findRoleIdsByRoleGroupIdIn(chunk)));
        }
        return out;
    }

    // ── GRP_ROLE ──

    @Override
    public boolean groupRoleExists(String roleGroupId, String roleId) {
        return run(() -> groupRoles.existsById(new SecRoleGroupMapping.PK(roleGroupId, roleId)));
    }

    @Override
    public void insertGroupRole(String roleGroupId, String roleId) {
        SecRoleGroupMapping m = new SecRoleGroupMapping();
        m.setRoleGroupId(roleGroupId);
        m.setRoleId(roleId);
        entityManager.persist(m);
    }

    @Override
    public boolean deleteGroupRole(String roleGroupId, String roleId) {
        return run(() -> entityManager.createNativeQuery("DELETE FROM " + S + "TB_MCM_SEC_ROLEGROUP_MAPPING "
                        + "WHERE ROLE_GROUP_ID = :g AND ROLE_ID = :r")
                .setParameter("g", roleGroupId).setParameter("r", roleId)
                .executeUpdate()) > 0;
    }

    // ── ROLE_OBJ ──

    @Override
    public Optional<PermRow> findRolePerm(String roleId, String objectId) {
        return run(() -> rolePerms.findById(new SecRolePermId(roleId, objectId))
                .map(p -> new PermRow(p.getBtnPerm(), p.getPopupPerm(), p.getAiPerm(), p.getDataPerm())));
    }

    @Override
    public void insertRolePerm(String roleId, String objectId, String btnPerm, String popupPerm, String aiPerm) {
        entityManager.persist(new SecRolePerm(roleId, objectId, btnPerm, popupPerm, aiPerm, null));
    }

    @Override
    public void updateRolePerm(String roleId, String objectId, String btnPerm, String popupPerm, String aiPerm) {
        SecRolePerm p = run(() -> rolePerms.findById(new SecRolePermId(roleId, objectId)))
                .orElseThrow(() -> new IllegalStateException("퍼미션 행이 없습니다: " + roleId + "/" + objectId));
        p.setBtnPerm(btnPerm);
        p.setPopupPerm(popupPerm);
        p.setAiPerm(aiPerm); // DATA_PERM 은 그대로(관리 엔티티라 flush 때 UPDATE)
    }

    @Override
    @SuppressWarnings("unchecked")
    public Optional<PermRow> deleteRolePerm(String roleId, String objectId) {
        // 역할 행이 잠겨 있으므로 읽은 값과 지운 행은 같다(잠그지 않는 옛 화면 저장은 클래스 주석 S10-1 한계)
        List<Object[]> before = run(() -> entityManager.createNativeQuery("SELECT BTN_PERM, POPUP_PERM, AI_PERM, DATA_PERM FROM " + S
                        + "TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = :r AND OBJECT_ID = :o")
                .setParameter("r", roleId).setParameter("o", objectId)
                .getResultList());
        int n = run(() -> entityManager.createNativeQuery("DELETE FROM " + S + "TB_MCM_SEC_ROLE_PERM "
                        + "WHERE ROLE_ID = :r AND OBJECT_ID = :o")
                .setParameter("r", roleId).setParameter("o", objectId)
                .executeUpdate());
        if (n == 0) {
            return Optional.empty();
        }
        Object[] v = before.isEmpty() ? new Object[4] : before.get(0);
        return Optional.of(new PermRow(str(v[0]), str(v[1]), str(v[2]), str(v[3])));
    }

    // ── DEPT_GRP ──

    @Override
    public boolean deptGroupExists(String deptCd, String roleGroupId) {
        return run(() -> entityManager.find(SecDeptRoleGroup.class, new SecDeptRoleGroup.PK(deptCd, roleGroupId)) != null);
    }

    @Override
    public void insertDeptGroup(String deptCd, String roleGroupId) {
        entityManager.persist(new SecDeptRoleGroup(deptCd, roleGroupId));
    }

    @Override
    public boolean deleteDeptGroup(String deptCd, String roleGroupId) {
        return run(() -> entityManager.createNativeQuery("DELETE FROM " + S + "TB_MCM_SEC_DEPT_ROLEGROUP "
                        + "WHERE DEPT_CD = :d AND ROLE_GROUP_ID = :g")
                .setParameter("d", deptCd).setParameter("g", roleGroupId)
                .executeUpdate()) > 0;
    }

    // ── USER_TEAM ──

    /**
     * native SELECT — 잠그기 전(잠금 키 user: 를 정할 때)에도 부르므로 엔티티를 영속 문맥에 올리지 않는다.
     * 관리 엔티티는 잠근 뒤 {@link #updateUserTeamEnd} 에서 처음 읽는다.
     */
    @Override
    @SuppressWarnings("unchecked")
    public Optional<PermTeamLookup.TeamRow> findUserTeam(String userTeamId) {
        List<Object[]> rows = run(() -> entityManager.createNativeQuery("SELECT USER_TEAM_ID, USER_ID, DEPT_CD, TEAM_TP, "
                        + "START_ACTIVE_DATE, END_ACTIVE_DATE, RSN FROM " + S + "TB_MCM_SEC_USER_TEAM WHERE USER_TEAM_ID = :id")
                .setParameter("id", userTeamId)
                .getResultList());
        if (rows.isEmpty()) {
            return Optional.empty();
        }
        Object[] r = rows.get(0);
        return Optional.of(new PermTeamLookup.TeamRow(str(r[0]), str(r[1]), str(r[2]), str(r[3]),
                PermTeamLookupRepository.time(r[4]), PermTeamLookupRepository.time(r[5]), str(r[6])));
    }

    @Override
    public boolean updateUserTeamEnd(String userTeamId, LocalDateTime end, String rsn) {
        SecUserTeam t = run(() -> entityManager.find(SecUserTeam.class, userTeamId));
        if (t == null) {
            return false;
        }
        t.setEndActiveDate(end); // 관리 엔티티라 flush 때 UPDATE
        t.setRsn(rsn);
        return true;
    }

    // ── 이력 ──

    @Override
    public boolean applyIdExists(String applyId) {
        return run(() -> history.existsById(applyId));
    }

    @Override
    public void insertHistory(SecPermHis header, List<SecPermHisDtl> rows) {
        run(() -> {
            entityManager.persist(header);
            entityManager.flush(); // 머리 PK 위반을 여기서 알린다(앞선 쓰기는 호출자가 이미 flush 했다). HIS_DTL → HIS FK 도 머리 먼저
            return null;
        });
        for (SecPermHisDtl d : rows) {
            entityManager.persist(d);
        }
    }

    @Override
    public void flush() {
        run(() -> {
            entityManager.flush();
            return null;
        });
    }

    // ── 오류 변환 ──

    private static <T> T run(Supplier<T> body) {
        try {
            return body.get();
        } catch (BusinessException | DataIntegrityViolationException e) {
            throw e;
        } catch (RuntimeException e) {
            throw translate(e);
        }
    }

    /** Oracle 오류 번호로 바꾼다. 해당 없으면 그대로. */
    static RuntimeException translate(RuntimeException e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof SQLException s) {
                int code = s.getErrorCode();
                if (code == 30006 || code == 60 || code == 54) {
                    return new BusinessException(ErrorCode.BUSINESS_ERROR, "PERM_BUSY: 다른 적용이 진행 중입니다");
                }
                if (code == 1 || code == 2291 || code == 2292 || s instanceof SQLIntegrityConstraintViolationException) {
                    return new DataIntegrityViolationException(s.getMessage(), e);
                }
            }
            if (t.getCause() == t) {
                break;
            }
        }
        return e;
    }

    private static String str(Object o) {
        return o == null ? null : o.toString();
    }
}
