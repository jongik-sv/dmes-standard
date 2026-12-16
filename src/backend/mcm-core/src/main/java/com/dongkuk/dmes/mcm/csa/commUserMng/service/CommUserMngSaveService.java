/*
 * 내용: commUserMng 저장 action — saveCmUser(regCmUser·deleteCmUser 위임 포함) / reRegCmUser /
 *       saveUserRoleGrp / saveUserRoleGrpCopy. BPMN 진입점은 퍼사드 {@link CommUserMngService}(빈 commUserMngService).
 */
package com.dongkuk.dmes.mcm.csa.commUserMng.service;

import com.dongkuk.dmes.mcm.common.code.MasterCodeCheck;
import com.dongkuk.dmes.mcm.common.code.MasterCodeLookup;
import com.dongkuk.dmes.mcm.common.event.RoleChangedEvent;
import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.csa.commPerm.MembershipGrants;
import com.dongkuk.dmes.mcm.csa.commPerm.PermHistoryWriter;
import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.csa.commUserMng.dto.CommUserMngRoleCopyRequest;
import com.dongkuk.dmes.mcm.dept.DeptLookup;
import com.dongkuk.dmes.mcm.entity.SecPermHisDtl;
import com.dongkuk.dmes.mcm.entity.SecUser;
import com.dongkuk.dmes.mcm.entity.SecUserHis;
import com.dongkuk.dmes.mcm.entity.SecUserMapping;
import com.dongkuk.dmes.mcm.entity.SecUserRollHis;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserHisRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserRepository;
import com.dongkuk.dmes.mcm.repository.SecUserRollHisRepository;
import com.dongkuk.dmes.mcm.security.account.AccountState;
import com.dongkuk.dmes.mcm.security.service.UserTeamPeriod;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import static com.dongkuk.dmes.mcm.common.util.McmValues.parseLocalDateTime;
import static com.dongkuk.dmes.mcm.common.util.McmValues.strOf;

/**
 * commUserMng 저장 — 사용자 통합 저장·계정 재생성·역할그룹 추가/삭제·역할그룹 복사.
 *
 * <p>BPMN 이 직접 부르지 않는다. {@link CommUserMngService} 퍼사드가 위임한다({@code regCmUser}·{@code deleteCmUser} 는
 * 퍼사드에서 {@link #saveCmUser(List)} 로 위임).
 * {@code @Transactional} 을 붙이지 않는다 — OASIS {@code SpringTransactionHandler} 가 BPMN 프로세스 단위로 감싼다.
 *
 * <p>로그 범주는 분할 전과 같게 {@code CommUserMngService} 로거를 쓴다.
 */
@Service("commUserMngSaveService")
public class CommUserMngSaveService {

    private static final Logger log = LoggerFactory.getLogger(CommUserMngService.class);

    /**
     * As-Is xfdl:863 행추가 default {@code "99991231"} 8자 (ST-002) → As-Is Mapper insertCommUser:90~95
     * `#{START_ACTIVE_DATE}` / `#{END_ACTIVE_DATE}` 직접 바인딩 (TO_DATE 변환 ✗) → Oracle DATE 자동 변환 시
     * 시분초 = 00:00:00. AsIs DB 저장 결과 = {@code 9999-12-31 00:00:00}.
     *
     * <p>2026-06-02 iter#3 — 사용자 검수 J-011 결과 23:59:59 → **00:00:00 정정** (AsIs 1:1 정합).
     * 모든 START_ACTIVE_DATE / END_ACTIVE_DATE 도 yyyy-MM-dd 입력값 → atStartOfDay (00:00:00).
     */
    private static final LocalDateTime END_OF_TIME =
            LocalDateTime.of(9999, 12, 31, 0, 0, 0);

    private static final DateTimeFormatter YYYYMMDD = DateTimeFormatter.ofPattern("yyyyMMdd");

    private final SecUserRepository secUserRepository;
    private final SecUserMappingRepository secUserMappingRepository;
    private final SecUserHisRepository secUserHisRepository;
    private final SecUserRollHisRepository secUserRollHisRepository;
    private final SecRoleGroupMappingRepository secRoleGroupMappingRepository;
    private final ApplicationEventPublisher eventPublisher;
    private final CommUserMngPwdWriter pwdWriter;
    private final SysadminGuard sysadminGuard;
    private final CommUserMngHisWriter hisWriter;
    private final UserLifecycleCore lifecycle;
    private final UserTeamSync teamSync;
    private final DeptLookup deptLookup;
    private final PermHistoryWriter historyWriter;

    /** 내부/외부 구분 마루 코드 ID(MDM V18). */
    static final String IN_OUT_CODE = "IN_OUT_EMP_TP";

    /** 내부/외부 구분(IN_OUT_EMP_TP) 저장 검사 — 없으면 구분이 있는 행은 저장할 수 없다(실패 닫힘). */
    private MasterCodeLookup masterCodeLookup;

    /** 본인 계정 삭제·끄기·기한 지난 날짜 막기(perm-crudfix c5 a). */
    static final String SELF_ACCOUNT_MSG = "본인 계정은 삭제하거나 끌 수 없습니다";

    @PersistenceContext(unitName = "default")
    private EntityManager entityManager;

    CommUserMngSaveService(SecUserRepository secUserRepository,
                           SecUserMappingRepository secUserMappingRepository,
                           SecUserHisRepository secUserHisRepository,
                           SecUserRollHisRepository secUserRollHisRepository,
                           SecRoleGroupMappingRepository secRoleGroupMappingRepository,
                           ApplicationEventPublisher eventPublisher,
                           CommUserMngPwdWriter pwdWriter,
                           SysadminGuard sysadminGuard,
                           CommUserMngHisWriter hisWriter,
                           UserLifecycleCore lifecycle,
                           UserTeamSync teamSync,
                           DeptLookup deptLookup,
                           PermHistoryWriter historyWriter) {
        this.secUserRepository = secUserRepository;
        this.secUserMappingRepository = secUserMappingRepository;
        this.secUserHisRepository = secUserHisRepository;
        this.secUserRollHisRepository = secUserRollHisRepository;
        this.secRoleGroupMappingRepository = secRoleGroupMappingRepository;
        this.eventPublisher = eventPublisher;
        this.pwdWriter = pwdWriter;
        this.sysadminGuard = sysadminGuard;
        this.hisWriter = hisWriter;
        this.lifecycle = lifecycle;
        this.teamSync = teamSync;
        this.deptLookup = deptLookup;
        this.historyWriter = historyWriter;
    }

    @Autowired(required = false)
    public void setMasterCodeLookup(MasterCodeLookup masterCodeLookup) {
        this.masterCodeLookup = masterCodeLookup;
    }

    /**
     * 내부/외부 구분이 마루 코드 IN_OUT_EMP_TP 의 값인지 본다(2026-12-15). 빈 값은 통과한다(필수 검사는 화면이 한다).
     * MDM 을 읽을 수 없으면 저장하지 않는다({@link MasterCodeCheck}). 인사 연동(HR)·계정 재생성은 이 검사를 거치지 않는다.
     */
    private void requireInOutInMaster(String inOutEmpTp) {
        MasterCodeCheck.require(masterCodeLookup, IN_OUT_CODE, "내부 외부 구분", blankToNull(inOutEmpTp));
    }

    /** 부서 마루 코드 DEPT 에 없는 부서로 저장하려 할 때의 문구 앞부분. */
    static final String DEPT_NOT_IN_MASTER_MSG = "부서 기준 정보(MDM 마스터코드 DEPT)에 없는 부서입니다";

    /**
     * 화면에서 고른 부서가 DEPT 에 있는지 본다(2026-12-14). 빈 부서(부서 비우기)는 통과한다.
     * MDM 을 읽을 수 없으면 {@link com.dongkuk.dmes.mcm.dept.DeptUnavailableException}(저장하지 않는다).
     * 인사 연동(HR)은 이 검사를 거치지 않는다 — DEPT 에 없는 코드도 그대로 받는다.
     */
    private void requireDeptInMaster(String deptCd) {
        if (deptCd == null || deptCd.isBlank()) return;
        if (!deptLookup.snapshot().exists(deptCd)) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, DEPT_NOT_IN_MASTER_MSG + ": " + deptCd);
        }
    }

    /** 마지막 시스템관리자·본인 SYSADMIN 해제 거절(c5 b) — {@link SysadminGuard.Check#verify}. */
    private static void verifySysadmin(SysadminGuard.Check check) {
        if (check != null) {
            check.verify(SysadminGuard.LAST_SYSADMIN, SysadminGuard.LAST_MSG,
                    SysadminGuard.SELF_LOCKOUT, SysadminGuard.SELF_ROLE_MSG);
        }
    }

    /** 이 줄들 중 status 가 하나라도 있나. */
    private static boolean anyStatus(List<Map<String, Object>> master, String... statuses) {
        if (master == null) return false;
        for (Map<String, Object> row : master) {
            if (row == null) continue;
            String s = resolveStatus(row);
            for (String want : statuses) {
                if (want.equals(s)) return true;
            }
        }
        return false;
    }

    /**
     * 본인 계정 잠금 막기(c5 a) — 로그인한 사용자의 줄이 삭제이거나, 수정으로 유효 기간이 오늘을 벗어나면
     * {@code SELF_LOCKOUT} 으로 거절한다(아무것도 쓰기 전). 수정 줄은 USE_TP 를 쓰지 않으므로(applyUpdate) 기간만 본다.
     */
    private void requireNotSelfLockout(List<Map<String, Object>> master) {
        String me = sysadminGuard.currentUserId();
        if (me == null || master == null) return;
        LocalDate today = sysadminGuard.today();
        for (Map<String, Object> row : master) {
            if (row == null) continue;
            String userId = strOf(row.get("USER_ID"));
            if (userId == null || !me.equalsIgnoreCase(userId.trim())) continue;
            String status = resolveStatus(row);
            boolean lock = "deleted".equals(status) || "D".equals(status);
            if ("updated".equals(status) || "U".equals(status)) {
                LocalDateTime end = parseLocalDateTime(row.get("END_ACTIVE_DATE"), null);
                LocalDateTime start = parseLocalDateTime(row.get("START_ACTIVE_DATE"), null);
                lock = (end != null && end.toLocalDate().isBefore(today))
                       || (start != null && start.toLocalDate().isAfter(today));
            }
            if (lock) {
                throw new BusinessException(ErrorCode.BUSINESS_ERROR, SysadminGuard.SELF_LOCKOUT + ": " + SELF_ACCOUNT_MSG);
            }
        }
    }

    /**
     * 사용자↔역할그룹 매핑이 바뀌면 그 그룹들이 품고 있는 역할 ID 로 {@link RoleChangedEvent} 를 발행한다.
     *
     * <p>2026-09-04 fix — 이 발행이 없어 {@code UserPermCache}(TTL 10분)가 그대로 남았고,
     * "역할그룹을 붙였는데 최대 10분간 403 / 뗐는데 계속 통과" 가 발생했다. 메뉴 트리는 DB 직독이라
     * 즉시 바뀌는데 API 만 막히는 비대칭 증상의 원인이기도 하다.
     */
    private void publishRoleChanged(Set<String> roleGroupIds) {
        if (roleGroupIds == null || roleGroupIds.isEmpty()) return;
        List<String> roleIds = secRoleGroupMappingRepository.findRoleIdsByRoleGroupIdIn(new ArrayList<>(roleGroupIds));
        if (roleIds == null || roleIds.isEmpty()) return;
        eventPublisher.publishEvent(new RoleChangedEvent(new LinkedHashSet<>(roleIds)));
    }

    // ────────────────────────────────────────────────────────────────
    // action: saveCmUser — 통합 저장 (inserted/updated/deleted 분기 / 2026-06-04 사용자 결정)
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code saveCmUser} 본문. 통합 저장 (2026-06-04 사용자 결정).
     *
     * <p>FE 의 단일 "저장" 버튼이 master rows 의 변경된 모든 row 를 일괄 전송.
     * 본 메서드가 row 별 {@code rowStatus} 를 보고 분기 처리:
     * <ul>
     *   <li>{@code "inserted"} / {@code "C"} → {@link #applyInsert(Map, Set)} (As-Is regCmUser — TB_MCM_SEC_USER + PWD + HIS)</li>
     *   <li>{@code "updated"}  / {@code "U"} → {@link #applyUpdate(Map, Set)} (As-Is saveCmUser — 12 컬럼 UPDATE)</li>
     *   <li>{@code "deleted"}  / {@code "D"} → {@link #applyDelete(Map)} (As-Is deleteCmUser — 논리삭제 + HIS)</li>
     * </ul>
     *
     * <p>정보처리의뢰서 (INF_REQ_NO / DESCRIPTION) 정책 제거 (2026-06-04 사용자 결정).
     * 본 메서드 내부 helper 가 row 인입 시 null 로 강제 — 이력 (USER_HIS) 의 두 컬럼은 null 적재.
     *
     * <p>응답: {@code cnt_save} = inserted + updated + deleted 처리 row 수 합산.
     */
    public Map<String, Object> saveCmUser(List<Map<String, Object>> master) {
        requireNotSelfLockout(master);
        // c5 b — 삭제·기간 수정은 SYSADMIN 보유자를 줄일 수 있다. 쓰기 전에 잠그고 저장 뒤 다시 본다.
        SysadminGuard.Check sysadminCheck = anyStatus(master, "updated", "U", "deleted", "D")
                ? sysadminGuard.begin(SysadminGuard.PERM_BUSY) : null;
        int cnt = 0;
        Set<String> newEmpNos = new LinkedHashSet<>(); // 이번에 새로 넣거나 바꾼 사번(중복 확인 대상)
        List<LocalDate> sysadminEnds = new ArrayList<>(); // SYSADMIN 보유자에게 넣은 미래 기한일(D15)
        if (master != null) {
            for (Map<String, Object> row : master) {
                if (row == null) continue;
                String status = resolveStatus(row);
                String userId = strOf(row.get("USER_ID"));
                if (userId == null || userId.isBlank()) {
                    log.warn("[commUserMng.saveCmUser] USER_ID null — skip row (status={})", status);
                    continue;
                }
                if (sysadminCheck != null && ("updated".equals(status) || "U".equals(status))
                        && containsIgnoreCase(sysadminCheck.before(), userId)) {
                    LocalDateTime end = parseLocalDateTime(row.get("END_ACTIVE_DATE"), null);
                    if (end != null) sysadminEnds.add(end.toLocalDate());
                }
                if ("inserted".equals(status) || "C".equals(status)) {
                    if (applyInsert(row, newEmpNos)) cnt++;
                } else if ("updated".equals(status) || "U".equals(status)) {
                    if (applyUpdate(row, newEmpNos)) cnt++;
                } else if ("deleted".equals(status) || "D".equals(status)) {
                    if (applyDelete(row)) cnt++;
                } else {
                    log.debug("[commUserMng.saveCmUser] skip unknown status={} userId={}", status, userId);
                }
            }
        }
        requireEmpNoUnique(newEmpNos);
        verifySysadmin(sysadminCheck);
        if (sysadminCheck != null) sysadminGuard.verifyFutureEnd(sysadminEnds, SysadminGuard.LAST_SYSADMIN);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("cnt_save", cnt);
        return out;
    }

    /**
     * 사번 중복 거절(2026-12-15). 모든 줄을 쓴 뒤에 보므로 같이 저장한 줄끼리의 중복도 잡고, 두 사람의 사번을 한 번에 맞바꾸는 저장은 통과한다.
     * 거절하면 저장 전체가 되돌아간다. 퇴직자의 사번도 쓰는 중으로 본다 — 인사 연동이 사번으로 계정을 찾고, 둘 이상이면 처리하지 못한다.
     * 사번을 바꾸지 않은 줄은 보지 않는다 — 전부터 겹쳐 있던 사람도 다른 칸은 고칠 수 있어야 한다.
     */
    private void requireEmpNoUnique(Set<String> empNos) {
        for (String empNo : empNos) {
            List<String> users = secUserRepository.findUserIdsByEmpNoKey(empNo);
            if (users.size() > 1) {
                throw new BusinessException(ErrorCode.DUPLICATE_DATA,
                        "사번이 중복되었습니다: " + empNo + " (사용자ID " + String.join(", ", users) + ")");
            }
        }
    }

    /** 사번 비교 값 — 앞뒤 공백·대소문자를 무시한다. 빈 사번은 null(중복으로 보지 않는다). */
    private static String empNoKey(String empNo) {
        String v = blankToNull(empNo);
        return v == null ? null : v.toUpperCase(Locale.ROOT);
    }

    private static boolean containsIgnoreCase(Set<String> ids, String id) {
        for (String s : ids) {
            if (s.equalsIgnoreCase(id.trim())) return true;
        }
        return false;
    }

    /**
     * inserted 분기 — As-Is regCmUser 로직 흡수 (insertCommUser + mergeCommonPwdInit + TB_MCM_SEC_USER_HIS).
     * INF_REQ_NO / DESCRIPTION 은 null 로 적재 (정책 제거).
     */
    private boolean applyInsert(Map<String, Object> row, Set<String> newEmpNos) {
        String userId = strOf(row.get("USER_ID"));
        String userEmpNo = strOf(row.get("USER_EMP_NO"));
        if (secUserRepository.existsById(userId)) {
            log.warn("[commUserMng.saveCmUser/insert] blocked — duplicate USER_ID={} (silent skip)", userId);
            return false;
        }
        requireDeptInMaster(strOf(row.get("DEPT_CD")));
        requireInOutInMaster(strOf(row.get("IN_OUT_EMP_TP")));
        SecUser u = new SecUser();
        u.setUserId(userId);
        u.setUserEmpNo(userEmpNo);
        u.setSsoId(strOf(row.get("SSO_ID")));
        u.setUserNm(strOf(row.get("USER_NM")));
        u.setStartActiveDate(parseLocalDateTime(row.get("START_ACTIVE_DATE"), LocalDateTime.now()));
        u.setEndActiveDate(parseLocalDateTime(row.get("END_ACTIVE_DATE"), END_OF_TIME));
        u.setDeptCd(strOf(row.get("DEPT_CD")));
        u.setUserCategoryCd(strOf(row.get("USER_CATEGORY_CD")));
        u.setUseTp("Y"); // 계정 생성 default Y 강제 (java:52)
        u.setEmail(strOf(row.get("EMAIL")));
        u.setTelNo(strOf(row.get("TEL_NO")));
        u.setMobileTelNo(strOf(row.get("MOBILE_TEL_NO")));
        u.setInOutEmpTp(strOf(row.get("IN_OUT_EMP_TP")));
        u.setGroupId1(strOf(row.get("GROUP_ID1")));
        u.setGroupId2(strOf(row.get("GROUP_ID2")));
        u.setGroupId3(strOf(row.get("GROUP_ID3")));
        // V24 — 잠금 없음, 인사 상태 비움(인사 연동이 사번으로 이으면 ACTIVE), 사용 기간 제외는 행 값(기본 N)
        u.setLockYn("N");
        u.setLockCnt(0L);
        u.setPwdFailCount(0L);
        u.setPwdExpiryExemptYn(yn(row.get("PWD_EXPIRY_EXEMPT_YN")));
        secUserRepository.save(u);
        if (empNoKey(userEmpNo) != null) newEmpNos.add(empNoKey(userEmpNo));

        // 임시 비밀번호(D9) — 마지막 변경일 빈칸, 신규 계정은 7일 뒤 23:59:59 까지(D10)
        pwdWriter.resetToInitial(userId, userEmpNo, true);
        // 부서가 있으면 주 팀 소속(오늘부터)을 넣는다(D46)
        teamSync.ensureMain(userId, u.getDeptCd(), LocalDate.now(UserTeamPeriod.KST), null, "사용자 등록");

        // TB_MCM_SEC_USER_HIS — INF_REQ_NO / DESCRIPTION null
        saveUserHis(userId, currentYyyymmdd(), "C", "M",
                strOf(row.get("USER_NM")), null, null);
        return true;
    }

    /** updated 분기 — As-Is updateCommUser (xml:110~128) 12 컬럼 UPDATE. */
    private boolean applyUpdate(Map<String, Object> row, Set<String> newEmpNos) {
        String userId = strOf(row.get("USER_ID"));
        SecUser entity = secUserRepository.findById(userId).orElse(null);
        if (entity == null) {
            log.warn("[commUserMng.saveCmUser/update] skip — USER_ID={} not found", userId);
            return false;
        }
        // 부서를 바꿀 때만 DEPT 에 있는지 본다 — DEPT 에 없는 부서(인사 연동이 넣은 코드)를 가진 사람도 다른 칸은 고칠 수 있다
        String deptAfter = strOf(row.get("DEPT_CD"));
        if (!Objects.equals(blankToNull(entity.getDeptCd()), blankToNull(deptAfter))) {
            requireDeptInMaster(deptAfter);
        }
        // 내부/외부 구분도 바꿀 때만 본다 — 저장된 값을 그대로 두는 수정은 MDM 장애에 묶이지 않는다
        String inOutAfter = strOf(row.get("IN_OUT_EMP_TP"));
        if (!Objects.equals(blankToNull(entity.getInOutEmpTp()), blankToNull(inOutAfter))) {
            requireInOutInMaster(inOutAfter);
        }
        String empNoAfter = empNoKey(strOf(row.get("USER_EMP_NO")));
        if (empNoAfter != null && !empNoAfter.equals(empNoKey(entity.getUserEmpNo()))) newEmpNos.add(empNoAfter);
        entity.setUserEmpNo(strOf(row.get("USER_EMP_NO")));
        entity.setUserNm(strOf(row.get("USER_NM")));
        entity.setStartActiveDate(parseLocalDateTime(row.get("START_ACTIVE_DATE"), entity.getStartActiveDate()));
        entity.setEndActiveDate(parseLocalDateTime(row.get("END_ACTIVE_DATE"), entity.getEndActiveDate()));
        String deptBefore = entity.getDeptCd();
        entity.setDeptCd(strOf(row.get("DEPT_CD")));
        entity.setEmail(strOf(row.get("EMAIL")));
        entity.setInOutEmpTp(strOf(row.get("IN_OUT_EMP_TP")));
        // 2026-11-29 — 목록은 이 칸들을 내지 않는다(상세에서 채운다). 실려 오지 않은 칸은 저장된 값을 지킨다(빈 값으로 지우지 않는다).
        if (row.containsKey("SSO_ID")) entity.setSsoId(strOf(row.get("SSO_ID")));
        if (row.containsKey("USER_CATEGORY_CD")) entity.setUserCategoryCd(strOf(row.get("USER_CATEGORY_CD")));
        if (row.containsKey("TEL_NO")) entity.setTelNo(strOf(row.get("TEL_NO")));
        if (row.containsKey("MOBILE_TEL_NO")) entity.setMobileTelNo(strOf(row.get("MOBILE_TEL_NO")));
        if (row.containsKey("GROUP_ID1")) entity.setGroupId1(strOf(row.get("GROUP_ID1")));
        if (row.containsKey("GROUP_ID2")) entity.setGroupId2(strOf(row.get("GROUP_ID2")));
        if (row.containsKey("GROUP_ID3")) entity.setGroupId3(strOf(row.get("GROUP_ID3")));
        if (row.containsKey("PWD_EXPIRY_EXEMPT_YN")) {
            entity.setPwdExpiryExemptYn(yn(row.get("PWD_EXPIRY_EXEMPT_YN")));
        }
        secUserRepository.save(entity);
        // 부서를 바꿔 저장하면 발령(MOVE)과 같은 규칙, 발령일 = 오늘. 부서를 비우면 옛 주 팀만 이전 팀이 된다.
        // 부서가 그대로여도 이어지는 주 팀 줄이 없으면 채운다
        if (row.containsKey("DEPT_CD") && lifecycle.stateOf(entity) != AccountState.RETIRED) {
            if (!Objects.equals(blankToNull(deptBefore), blankToNull(entity.getDeptCd()))) {
                teamSync.move(entity.getUserId(), entity.getDeptCd(), LocalDate.now(UserTeamPeriod.KST), null,
                        "사용자 화면 부서 변경");
            } else {
                ensureMainTeam(entity, "사용자 저장");
            }
        }
        return true;
    }

    /** 인사 휴직 · 퇴직이 아니면(HR_ST 비었거나 ACTIVE) 부서의 주 팀 소속(오늘부터)을 채운다. 이미 있으면 그대로. */
    private void ensureMainTeam(SecUser u, String rsn) {
        if (u.getHrSt() != null && !AccountState.HR_ACTIVE.equals(u.getHrSt())) return;
        teamSync.ensureMain(u.getUserId(), u.getDeptCd(), LocalDate.now(UserTeamPeriod.KST), null, rsn);
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    /** Y/N 칸 — 'Y' 만 Y, 나머지(빈칸 포함)는 N. */
    private static String yn(Object v) {
        return "Y".equalsIgnoreCase(strOf(v)) ? "Y" : "N";
    }

    /**
     * deleted 분기 — As-Is deleteCmUser 로직 흡수 (논리삭제 END_ACTIVE_DATE + TB_MCM_SEC_USER_HIS).
     *
     * <p><b>2026-06-04 fix — 계정삭제 동작 점검 (사용자 명시 #3):</b> row 의 {@code END_ACTIVE_DATE} 가
     * "9999-12-31" sentinel (rowAdd default / 활성 사용자의 미지정 값) 이면 today 로 강제 정정.
     * 이전 구현은 9999-12-31 을 그대로 SET 해서 실제 마감이 일어나지 않았음 (계정삭제 무동작 원인).
     *
     * <p><b>2026-09-04 fix — {@code USE_TP='N'} 동시 SET (사용자 결정):</b> 종전에는 END_ACTIVE_DATE 만
     * 마감해서 삭제한 계정이 기본 필터({@code USE_TP='Y'}) 목록에 계속 "사용 여부 Yes" 로 남았고,
     * "계정 재생성" 버튼(FE {@code USE_TP === "Y"} 면 비활성)이 영영 열리지 않았다.
     * 되돌리는 경로는 {@link #reRegCmUser}(→ {@code updateReRegUser(…, "Y")}) 가 이미 담당한다.
     */
    private boolean applyDelete(Map<String, Object> row) {
        // 2026-11-28 (시안 「사용자 비활성화·퇴직 처리」) — 계정 삭제 = 퇴직 처리. 유효 기한일 오늘 + USE_TP='N',
        // 역할그룹 회수, 사용자 쿼리 배정 해제, 이력 R(사유 「계정 삭제」). 담당 데이터는 「인계 대기」로 남는다(D4).
        // 행의 END_ACTIVE_DATE 는 더 쓰지 않는다(퇴직일 = 처리한 날).
        String userId = strOf(row.get("USER_ID"));
        SecUser u = secUserRepository.findById(userId).orElse(null);
        if (u == null) {
            log.warn("[commUserMng.saveCmUser/delete] skip — USER_ID={} not found", userId);
            return false;
        }
        if (lifecycle.stateOf(u) == AccountState.RETIRED) {
            log.info("[commUserMng.saveCmUser/delete] skip — USER_ID={} 이미 퇴직", userId);
            return false;
        }
        lifecycle.retire(u, "계정 삭제", false, null);
        return true;
    }

    // ────────────────────────────────────────────────────────────────
    // action: reRegCmUser — 계정 재생성 (updateReRegUser + mergeCommonPwdInit + HIS)
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code reRegCmUser} 본문. As-Is ReRegCommUserMng.java (ds_main.get(0) 단건 처리).
     *
     * <p>처리:
     * <ol>
     *   <li>updateReRegUser — START_ACTIVE_DATE=today / END_ACTIVE_DATE=9999-12-31 / USE_TP=Y</li>
     *   <li>updateReRegUserCnt < 1 → UserException ("사용자 정보 업데이트에 실패했습니다.")</li>
     *   <li>역할그룹 회수·잠금 해제(D7 — 역할 없이 새로 시작, 2026-11-28)</li>
     *   <li>부서가 있고 HR_ST 가 비었거나 ACTIVE 면 주 팀 소속(오늘부터)</li>
     *   <li>mergeCommonPwdInit (bcrypt 임시 비밀번호 + bcrypt(USER_ID+USER_EMP_NO)) — 마지막 변경일 빈칸, 7일 기한</li>
     *   <li>TB_MCM_SEC_USER_HIS insert — PROC_TYPE='C', PROC_CASE='M'</li>
     * </ol>
     */
    public Map<String, Object> reRegCmUser(List<Map<String, Object>> master) {
        int cnt = 0;
        if (master != null && !master.isEmpty()) {
            Map<String, Object> row = master.get(0);
            String userId = strOf(row.get("USER_ID"));
            String userEmpNo = strOf(row.get("USER_EMP_NO"));
            if (userId == null || userId.isBlank()) {
                log.warn("[commUserMng.reRegCmUser] USER_ID null — skip");
            } else {
                SecUser existing = secUserRepository.findById(userId).orElse(null);
                if (existing != null && AccountState.HR_RETIRED.equals(existing.getHrSt())) {
                    // 퇴직은 인사가 이긴다 — 재입사는 ERP 입사 정보로 처리한다(연동 규칙)
                    throw new BusinessException(ErrorCode.BUSINESS_ERROR,
                            "HR_RETIRED: ERP 인사에서 퇴직한 사람입니다. 재입사는 인사 입사 정보로 처리합니다");
                }
                LocalDateTime startDt = LocalDate.now().atStartOfDay();
                int affected = secUserRepository.updateReRegUser(userId, startDt, END_OF_TIME, "Y");
                if (affected < 1) {
                    // As-Is UserException — 본 미적용 시 silent log + cnt 0 (오아시스 layer 가 응답 envelope 처리)
                    log.error("[commUserMng.reRegCmUser] 사용자 정보 업데이트에 실패했습니다. USER_ID={}", userId);
                } else {
                    // D7 — 역할그룹 없이 새로 시작한다(퇴직 때 회수했지만 그 전에 삭제한 계정은 남아 있을 수 있다).
                    // 잠금도 푼다. 비밀번호는 임시(신규와 같이 7일).
                    lifecycle.revokeRoleGroups(userId, "계정 재생성 — 역할 없이 시작");
                    secUserRepository.clearLock(userId);
                    pwdWriter.resetToInitial(userId, userEmpNo, true);
                    // 팀 표준은 부서에서 계산한다(D46) — 「역할 없이 시작」(D7)은 개인 역할그룹에만 해당한다
                    if (existing != null) ensureMainTeam(existing, "계정 재생성");
                    // 2026-06-04 — INF_REQ_NO / DESCRIPTION 정책 제거. null 적재.
                    saveUserHis(userId, currentYyyymmdd(), "C", "M",
                            strOf(row.get("USER_NM")), null, null);
                    cnt = 1;
                }
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("cnt_save", cnt);
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // action: saveUserRoleGrp — 역할그룹 추가/삭제 + 이력
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code saveUserRoleGrp} 본문. As-Is BPMN SaveRoleGroupHis → Task_saveUserRoleGrp 통합.
     *
     * <p>입력: {@code master} = ds_userRolegrp:U (변경 행만).
     *
     * <p>status 분기 (As-Is SaveRoleGroupHis.java + CommonMultiSaveTask 통합):
     * <ul>
     *   <li>"inserted" / "C" → 상시 소속 {@link MembershipGrants#grant} + TB_MCM_SEC_USER_ROLL_HIS
     *       (RESP_GBN='A', 끝난 줄을 덮어쓰면 'U'). 시작 전(예정) 줄이 있어 그대로 둔 것
     *       ({@link MembershipGrants.Grant#PLANNED})은 권한이 생기지 않았으므로 이력을 남기지 않고 건너뜀으로 센다</li>
     *   <li>"deleted"  / "D" → DELETE + TB_MCM_SEC_USER_ROLL_HIS (RESP_GBN='D')</li>
     * </ul>
     *
     * <p>실제로 바뀐 소속은 권한 이력({@link PermHistoryWriter})에도 저장 한 번에 한 건 남긴다.
     *
     * <p>반환: {@code cnt_save}(처리한 줄 수). 건너뛴 줄이 있으면 {@code cnt_skip}(건너뛴 줄 수)·{@code skip_msg} 도 싣는다.
     */
    public Map<String, Object> saveUserRoleGrp(List<Map<String, Object>> master) {
        int cnt = 0;
        List<String> skipped = new ArrayList<>(); // 예정 소속이 있어 건너뛴 역할 그룹
        Set<String> touchedRoleGroupIds = new LinkedHashSet<>(); // 캐시 무효화 대상
        List<SecPermHisDtl> his = new ArrayList<>(); // 권한 이력 줄
        // m19 — 시스템관리자·SYSADMIN 전용 화면 권한이 든 그룹을 붙이고 떼는 일은 SYSADMIN 만(잠금 전에 거절)
        requireSysadminForGroups(groupsOf(master));
        // c5 b — 그룹 빼기(SYSADMIN 그룹 포함)가 마지막 시스템관리자·본인 SYSADMIN 을 없애면 거절
        SysadminGuard.Check sysadminCheck = anyStatus(master, "deleted", "D")
                ? sysadminGuard.begin(SysadminGuard.PERM_BUSY) : null;
        if (master != null) {
            String today = currentYyyymmdd();
            for (Map<String, Object> row : master) {
                if (row == null) continue;
                String status = resolveStatus(row);
                String userId = strOf(row.get("USER_ID"));
                String roleGroupId = strOf(row.get("ROLE_GROUP_ID"));
                if (userId == null || userId.isBlank() || roleGroupId == null || roleGroupId.isBlank()) {
                    log.warn("[commUserMng.saveUserRoleGrp] PK null — skip (status={} USER_ID={} ROLE_GROUP_ID={})",
                            status, userId, roleGroupId);
                    continue;
                }
                SecUserMapping.PK pk = new SecUserMapping.PK(userId, roleGroupId);

                if ("inserted".equals(status) || "C".equals(status)) {
                    // 상시 소속을 준다. 끝난 줄이 남아 있으면 상시로 덮어쓴다(이력 U). 시작 전(예정) 줄은 그대로 둔다.
                    MembershipGrants.Grant grant = MembershipGrants.grant(secUserMappingRepository, userId, roleGroupId,
                            null, null, null, LocalDateTime.now(), his);
                    if (grant == MembershipGrants.Grant.PLANNED) {
                        skipped.add(roleGroupId); // 「추가」 이력을 남기면 지금 권한을 준 것처럼 보인다
                        continue;
                    }
                    // 2026-06-04 — INF_REQ_NO / DESCRIPTION 정책 제거. null 적재.
                    saveUserRollHis(today, "P", userId, roleGroupId, respGbn(grant),
                            strOf(row.get("ROLE_GROUP_NM")), null, null);
                    touchedRoleGroupIds.add(roleGroupId);
                    cnt++;
                } else if ("deleted".equals(status) || "D".equals(status)) {
                    SecUserMapping gone = secUserMappingRepository.findById(pk).orElse(null);
                    if (gone != null) {
                        his.add(PermHistoryWriter.userGroupRemoved(gone));
                        secUserMappingRepository.delete(gone);
                    }
                    saveUserRollHis(today, "P", userId, roleGroupId, "D",
                            strOf(row.get("ROLE_GROUP_NM")), null, null);
                    touchedRoleGroupIds.add(roleGroupId);
                    cnt++;
                } else {
                    log.debug("[commUserMng.saveUserRoleGrp] skip status={}", status);
                }
            }
        }
        verifySysadmin(sysadminCheck);
        historyWriter.write(UserLifecycleCore.HIS_MEMO + "역할 그룹 저장", his);
        publishRoleChanged(touchedRoleGroupIds);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("cnt_save", cnt);
        if (!skipped.isEmpty()) {
            out.put("cnt_skip", skipped.size());
            out.put("skip_msg", "시작 전(예정) 소속이 있어 바꾸지 않았습니다: " + String.join(", ", skipped));
        }
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // action: saveUserRoleGrpCopy — 역할그룹 복사 (USER_ID_COPY → USER_ID, 비보유분만)
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code saveUserRoleGrpCopy} 본문. As-Is SaveRoleGroupCopyHis → Task_0v3mxy0 통합.
     *
     * <p>처리:
     * <ol>
     *   <li>selectRoleMergeObject — USER_ID_COPY 의 지금 유효한 ROLE_GROUP 중 USER_ID 에 없거나 끝난 것만
     *       ({@link MembershipGrants#activeMappingsToCopy})</li>
     *   <li>mergeCommonCopyRoleGrp 등가 — {@link MembershipGrants#grant} (원본의 소속 기간·사유, 시스템관리자 그룹은 상시)</li>
     *   <li>각 row 별 TB_MCM_SEC_USER_ROLL_HIS save (WORKS_CODE='P', RESP_GBN='A', 끝난 줄을 덮어쓰면 'U')</li>
     * </ol>
     */
    public Map<String, Object> saveUserRoleGrpCopy(CommUserMngRoleCopyRequest request) {
        int cnt = 0;
        if (request != null
            && request.getUSER_ID() != null && !request.getUSER_ID().isBlank()
            && request.getUSER_ID_COPY() != null && !request.getUSER_ID_COPY().isBlank()) {
            String userId = request.getUSER_ID();
            String userIdCopy = request.getUSER_ID_COPY();
            String today = currentYyyymmdd();
            LocalDateTime now = LocalDateTime.now();
            List<SecUserMapping> sources =
                    MembershipGrants.activeMappingsToCopy(secUserMappingRepository, userId, userIdCopy, now);
            List<String> roleGroupIds = sources.stream().map(SecUserMapping::getRoleGroupId).toList();
            // m19 — 복사할 그룹에 시스템관리자 권한이 들어 있으면 SYSADMIN 만
            requireSysadminForGroups(roleGroupIds);
            List<SecPermHisDtl> his = new ArrayList<>(); // 권한 이력 줄
            for (SecUserMapping source : sources) {
                String roleGroupId = source.getRoleGroupId();
                // ROLE_GROUP_NM — scalar subquery 결과 (xml:271~273) — 단건 lookup
                String roleGroupNm = lookupRoleGroupNm(roleGroupId);
                // TB_MCM_SEC_USER_MAPPING upsert (mergeCommonCopyRoleGrp 등가). 원본의 기간·사유를 그대로 넣는다 —
                // 시스템관리자 그룹은 기간 없이(상시). 대상의 끝난 줄은 덮어쓴다(이력 U).
                boolean permanent = sysadminGuard.isSysadminGroup(roleGroupId);
                MembershipGrants.Grant grant = MembershipGrants.grant(secUserMappingRepository, userId, roleGroupId,
                        permanent ? null : source.getStartActiveDate(),
                        permanent ? null : source.getEndActiveDate(),
                        permanent ? null : source.getPeriodRsn(), now, his);
                // 2026-06-04 — INF_REQ_NO / DESCRIPTION 정책 제거. null 적재.
                //   DTO 필드는 호환 유지 (FE 미전송 → null) — request.getINF_REQ_NO() / getDESCRIPTION() 무시.
                saveUserRollHis(today, "P", userId, roleGroupId, respGbn(grant), roleGroupNm, null, null);
                cnt++;
            }
            historyWriter.write(UserLifecycleCore.HIS_MEMO + "역할 그룹 복사 — 원본 " + userIdCopy, his);
            publishRoleChanged(new LinkedHashSet<>(roleGroupIds));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("cnt_save", cnt);
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // helpers
    // ────────────────────────────────────────────────────────────────

    /** TB_MCM_SEC_USER_HIS — {@link CommUserMngHisWriter#userHisOn}(V24 순번). */
    private void saveUserHis(String userId, String activeDt, String procType, String procCase,
                             String userNm, String infReqNo, String description) {
        hisWriter.userHisOn(userId, activeDt, procType, procCase, userNm, infReqNo, description);
    }

    /** 권한부여 이력 RESP_GBN — 끝난 줄을 덮어쓴 것만 'U', 그 밖은 지금처럼 'A'. */
    private static String respGbn(MembershipGrants.Grant grant) {
        return grant == MembershipGrants.Grant.REPLACED ? "U" : "A";
    }

    /** TB_MCM_SEC_USER_ROLL_HIS — {@link CommUserMngHisWriter#rollHis}. */
    private void saveUserRollHis(String opSumupDt, String worksCode, String userId, String roleGroupId,
                                 String respGbn, String roleGroupNm, String infReqNo, String description) {
        hisWriter.rollHis(opSumupDt, worksCode, userId, roleGroupId, respGbn, roleGroupNm, infReqNo, description);
    }

    /** ROLE_GROUP_NM 단건 lookup — saveUserRoleGrpCopy 의 ROLL_HIS 적재 보조. */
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

    /** rowStatus 우선, fallback !nativeeditor_status (As-Is Nexacro 시스템 컬럼). */
    /** 행들의 ROLE_GROUP_ID(빈 값 제외). */
    private static List<String> groupsOf(List<Map<String, Object>> master) {
        List<String> out = new ArrayList<>();
        if (master == null) return out;
        for (Map<String, Object> row : master) {
            String g = row == null ? null : strOf(row.get("ROLE_GROUP_ID"));
            if (g != null && !g.isBlank()) out.add(g.trim());
        }
        return out;
    }

    /** 민감한 그룹(SYSADMIN 역할·SYSADMIN 전용 오브젝트 퍼미션이 든 그룹)이 있으면 SYSADMIN 만(m19, {@link SysadminGuard#sensitiveGroups}). */
    private void requireSysadminForGroups(java.util.Collection<String> groupIds) {
        if (groupIds == null || groupIds.isEmpty()) return;
        if (sysadminGuard.currentUserId() == null) return;
        if (!sysadminGuard.sensitiveGroups(groupIds).isEmpty()) {
            sysadminGuard.requireSysadmin();
        }
    }

    static String resolveStatus(Map<String, Object> row) {
        String status = strOf(row.get("rowStatus"));
        if (status == null || status.isBlank()) {
            status = strOf(row.get("!nativeeditor_status"));
        }
        return status;
    }

    private static String currentYyyymmdd() {
        return LocalDate.now().format(YYYYMMDD);
    }
}
