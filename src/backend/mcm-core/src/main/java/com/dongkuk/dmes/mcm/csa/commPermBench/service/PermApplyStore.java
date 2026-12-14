/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: commPermBench apply(b4)가 DB 를 잠그고 쓰는 이음매 — 초안·범위 행 잠금·연결/퍼미션 쓰기·이력
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.entity.SecPermHis;
import com.dongkuk.dmes.mcm.entity.SecPermHisDtl;
import com.dongkuk.dmes.mcm.security.perm.UserGroupPeriod;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * 적용(apply)이 쓰는 DB 읽기·쓰기. 구현 = {@code repository.PermApplyRepository}(native 잠금·삭제 + JPA 넣기·바꾸기), 시험 = 메모리 가짜.
 *
 * <p>모든 호출은 OASIS process 의 한 트랜잭션(txBiz) 안에서 일어난다. 잠금은 커밋·롤백까지 유지된다.
 * 옛 표 {@code TB_MCM_SEC_PERM}·{@code TB_MCM_SEC_ROLE_MAPPING} 은 쓰지 않는다(D10).
 *
 * <p>오류 약속(구현이 지킨다): 잠금 대기 5초 초과(ORA-30006)·교착(ORA-00060) = {@code BusinessException("PERM_BUSY: …")},
 * 제약 위반(ORA-00001·02291·02292) = {@link org.springframework.dao.DataIntegrityViolationException}.
 */
public interface PermApplyStore {

    /** 퍼미션 한 행의 값(TB_MCM_SEC_ROLE_PERM). null 칸은 null 그대로. aiPerm = AI_PERM(D48, NULL = AI 못 누름). */
    record PermRow(String btnPerm, String popupPerm, String aiPerm, String dataPerm) {
    }

    /** 내 초안 행(TB_MCM_SEC_PERM_DRAFT)을 {@code SELECT … FOR UPDATE WAIT 5} 로 잠근다. 행이 없으면 아무것도 잠그지 않는다. */
    void lockDraft(String ownerUserId);

    /**
     * 잠금 키의 행을 {@code SELECT … FOR UPDATE WAIT 5} 로 잠근다. 키 = {@code dept:}(TB_MCM_SEC_TEAM_LOCK, 없으면 넣고 잠근다)·
     * {@code group:}(TB_MCM_SEC_ROLEGROUP)·{@code object:}(TB_MCM_SEC_OBJ)·
     * {@code role:}(TB_MCM_SEC_ROLE)·{@code user:}(TB_MCM_SEC_USER). 순서 = 키 정렬 순(종류 → 키) — 두 관리자가 같은 순서로 잠가 교착을 피한다.
     *
     * @return 잠근(= 지금 있는) 키
     */
    Set<String> lockScopes(Collection<String> keys);

    /**
     * 역할 한 행 가운데 초안이 바꿀 수 있는 칸(TB_MCM_SEC_ROLE). null 칸은 null 그대로.
     * {@link #patched} 가 「보낸 칸만 바꾼다」의 정본이다 — 서비스(바뀐 것이 있는지·이력 값)와 저장소(쓰기)가 같이 쓴다.
     */
    record RoleRow(String roleNm, String roleDesc, String roleKindTp, String useTp, String exceptRsn) {
        /** attrs(roleNm·roleDesc·roleKindTp·useTp·exceptRsn) 가운데 있는 키만 바꾼 행. exceptRsn 빈 글 = null(지움). */
        public RoleRow patched(Map<String, String> attrs) {
            String except = attrs.getOrDefault("exceptRsn", exceptRsn);
            return new RoleRow(attrs.getOrDefault("roleNm", roleNm), attrs.getOrDefault("roleDesc", roleDesc),
                    attrs.getOrDefault("roleKindTp", roleKindTp), attrs.getOrDefault("useTp", useTp),
                    except == null || except.isEmpty() ? null : except);
        }
    }

    /**
     * 역할 그룹 한 행 가운데 초안이 바꿀 수 있는 칸(TB_MCM_SEC_ROLEGROUP). null 칸은 null 그대로.
     * {@link #patched} 가 「보낸 칸만 바꾼다」의 정본이다 — 서비스(바뀐 것이 있는지·이력 값)와 저장소(쓰기)가 같이 쓴다.
     */
    record GroupRow(String roleGroupNm, String roleGroupDesc, String useTp) {
        /** attrs(roleGroupNm·roleGroupDesc·useTp) 가운데 있는 키만 바꾼 행. */
        public GroupRow patched(Map<String, String> attrs) {
            return new GroupRow(attrs.getOrDefault("roleGroupNm", roleGroupNm),
                    attrs.getOrDefault("roleGroupDesc", roleGroupDesc), attrs.getOrDefault("useTp", useTp));
        }
    }

    // ── ROLEGROUP (TB_MCM_SEC_ROLEGROUP) ──

    /** 새 역할 그룹. USE_TP='Y', START_ACTIVE_DATE=지금. 이미 있는 ID 는 {@link #flush} 에서 제약 위반. */
    void insertRoleGroup(String roleGroupId, String roleGroupNm, String roleGroupDesc);

    Optional<GroupRow> findRoleGroup(String roleGroupId);

    /** 보낸 칸만 바꾼다({@link GroupRow#patched}). 기간 칸은 건드리지 않는다. 행이 없으면 false. */
    boolean updateRoleGroup(String roleGroupId, Map<String, String> attrs);

    // ── ROLE (TB_MCM_SEC_ROLE) ──

    Optional<RoleRow> findRole(String roleId);

    /** 새 역할. USE_TP='Y', START_ACTIVE_DATE=지금, PARENT_ROLE_ID·END_ACTIVE_DATE=null. */
    void insertRole(String roleId, String roleNm, String roleDesc, String roleKindTp, String exceptRsn);

    /** 보낸 칸만 바꾼다({@link RoleRow#patched}). 행이 없으면 false. */
    boolean updateRole(String roleId, Map<String, String> attrs);

    // ── USER_GRP (TB_MCM_SEC_USER_MAPPING) ──

    /** 연결 행 그대로(기간 밖 행도). 없으면 empty — 로더가 거른 그래프가 아니라 DB 행으로 판정한다. */
    Optional<UserGroupPeriod> findUserGroup(String userId, String roleGroupId);

    /** 상시 연결 넣기. */
    default void insertUserGroup(String userId, String roleGroupId) {
        insertUserGroup(userId, roleGroupId, null, null, null);
    }

    void insertUserGroup(String userId, String roleGroupId, LocalDateTime start, LocalDateTime end, String rsn);

    /** 종료일·사유만 바꾼다(시작일 유지). end null = 상시. 연결이 없으면 false. */
    boolean updateUserGroupPeriod(String userId, String roleGroupId, LocalDateTime end, String rsn);

    /** 시작·종료일·사유를 모두 덮어쓴다(끝난 소속을 다시 넣기). 연결이 없으면 false. */
    boolean overwriteUserGroupPeriod(String userId, String roleGroupId, LocalDateTime start, LocalDateTime end, String rsn);

    /** native DELETE. 지운 행이 있으면 true. */
    boolean deleteUserGroup(String userId, String roleGroupId);

    // ── GRP_ROLE (TB_MCM_SEC_ROLEGROUP_MAPPING) ──
    boolean groupRoleExists(String roleGroupId, String roleId);

    void insertGroupRole(String roleGroupId, String roleId);

    /** native DELETE. 지운 행이 있으면 true. */
    boolean deleteGroupRole(String roleGroupId, String roleId);

    // ── ROLE_OBJ (TB_MCM_SEC_ROLE_PERM) ──
    Optional<PermRow> findRolePerm(String roleId, String objectId);

    void insertRolePerm(String roleId, String objectId, String btnPerm, String popupPerm, String aiPerm);

    /** BTN·POPUP·AI 만 바꾼다. DATA_PERM 은 그대로 둔다(D21). */
    void updateRolePerm(String roleId, String objectId, String btnPerm, String popupPerm, String aiPerm);

    /** native DELETE. 지웠으면 지우기 직전의 값, 지운 행이 없으면 empty. */
    Optional<PermRow> deleteRolePerm(String roleId, String objectId);

    // ── DEPT_GRP (TB_MCM_SEC_DEPT_ROLEGROUP, 4단계 계약 §3.5) ──

    /** 팀 표준 줄이 있는가. */
    default boolean deptGroupExists(String deptCd, String roleGroupId) {
        throw new UnsupportedOperationException("deptGroupExists");
    }

    default void insertDeptGroup(String deptCd, String roleGroupId) {
        throw new UnsupportedOperationException("insertDeptGroup");
    }

    /** native DELETE. 지운 행이 있으면 true. */
    default boolean deleteDeptGroup(String deptCd, String roleGroupId) {
        throw new UnsupportedOperationException("deleteDeptGroup");
    }

    // ── USER_TEAM (TB_MCM_SEC_USER_TEAM) ──

    /** 소속 줄 그대로(기간 밖 줄도). 없으면 empty. */
    default Optional<PermTeamLookup.TeamRow> findUserTeam(String userTeamId) {
        throw new UnsupportedOperationException("findUserTeam");
    }

    /** 종료일 · 사유만 바꾼다. 줄이 없으면 false. */
    default boolean updateUserTeamEnd(String userTeamId, LocalDateTime end, String rsn) {
        throw new UnsupportedOperationException("updateUserTeamEnd");
    }

    // ── 이력 ──
    boolean applyIdExists(String applyId);

    /** 머리 한 줄과 줄들을 넣는다(머리 먼저 — HIS_DTL FK). 머리는 곧바로 flush 한다(PK 위반을 여기서 알린다). */
    void insertHistory(SecPermHis header, List<SecPermHisDtl> rows);

    /** 지금까지의 쓰기를 DB 로 보낸다 — 제약 위반을 적용 안에서 오류로 받고, 커밋 뒤 이벤트 전에 쓰기가 끝나게 한다. */
    void flush();
}
