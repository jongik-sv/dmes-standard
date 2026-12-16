package com.dongkuk.dmes.mcm.csa.commUserMng.support;

import com.dongkuk.dmes.mcm.dept.FakeDeptLookup;
import com.dongkuk.dmes.mcm.entity.SecRoleGroup;
import com.dongkuk.dmes.mcm.entity.SecRoleGroupMapping;
import com.dongkuk.dmes.mcm.entity.SecUser;
import com.dongkuk.dmes.mcm.entity.SecUserMapping;
import com.dongkuk.dmes.mcm.entity.SecUserPwd;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupRepository;
import com.dongkuk.dmes.mcm.repository.SecUserHisRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserPwdRepository;
import com.dongkuk.dmes.mcm.repository.SecUserRepository;
import com.dongkuk.dmes.mcm.repository.SecUserRollHisRepository;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 특성 테스트 공통 데이터 준비·정리. 저장소의 표준 save 만 쓰므로 서비스 구현과 무관하다.
 * 저장은 저장소 호출마다 짧은 트랜잭션으로 끝나고, 테스트에서 다시 읽을 때도 새 영속성 컨텍스트로 읽힌다.
 */
@Component
public class CommUserMngFixtures {

    private final SecUserRepository secUserRepository;
    private final SecUserMappingRepository secUserMappingRepository;
    private final SecUserPwdRepository secUserPwdRepository;
    private final SecUserHisRepository secUserHisRepository;
    private final SecUserRollHisRepository secUserRollHisRepository;
    private final FakeDeptLookup deptLookup;
    private final SecRoleGroupRepository secRoleGroupRepository;
    private final SecRoleGroupMappingRepository secRoleGroupMappingRepository;

    @org.springframework.beans.factory.annotation.Autowired
    private com.dongkuk.dmes.mcm.repository.SecUserPwdHisRepository secUserPwdHisRepository;
    @org.springframework.beans.factory.annotation.Autowired
    private com.dongkuk.dmes.mcm.repository.SecHrEvtRepository secHrEvtRepository;
    @org.springframework.beans.factory.annotation.Autowired
    private com.dongkuk.dmes.mcm.userq.repository.UserQueryAssignRepository userQueryAssignRepository;
    @org.springframework.beans.factory.annotation.Autowired
    private com.dongkuk.dmes.mcm.repository.SecUserTeamRepository secUserTeamRepository;
    @org.springframework.beans.factory.annotation.Autowired
    private com.dongkuk.dmes.mcm.repository.SecDeptRoleGroupRepository secDeptRoleGroupRepository;
    @org.springframework.beans.factory.annotation.Autowired
    private com.dongkuk.dmes.mcm.repository.SecPermHisDtlRepository secPermHisDtlRepository;
    @org.springframework.beans.factory.annotation.Autowired
    private com.dongkuk.dmes.mcm.repository.SecPermHisRepository secPermHisRepository;

    public CommUserMngFixtures(SecUserRepository secUserRepository,
                               SecUserMappingRepository secUserMappingRepository,
                               SecUserPwdRepository secUserPwdRepository,
                               SecUserHisRepository secUserHisRepository,
                               SecUserRollHisRepository secUserRollHisRepository,
                               FakeDeptLookup deptLookup,
                               SecRoleGroupRepository secRoleGroupRepository,
                               SecRoleGroupMappingRepository secRoleGroupMappingRepository) {
        this.secUserRepository = secUserRepository;
        this.secUserMappingRepository = secUserMappingRepository;
        this.secUserPwdRepository = secUserPwdRepository;
        this.secUserHisRepository = secUserHisRepository;
        this.secUserRollHisRepository = secUserRollHisRepository;
        this.deptLookup = deptLookup;
        this.secRoleGroupRepository = secRoleGroupRepository;
        this.secRoleGroupMappingRepository = secRoleGroupMappingRepository;
    }

    /** 테스트가 건드리는 모든 테이블을 비운다. 컨텍스트가 테스트 클래스 사이에 공유되므로 매 테스트 앞에서 부른다. */
    public void clearAll() {
        // 2026-11-28 — 비밀번호 이력·인사 정보·사용자 쿼리 배정(퇴직 처리가 지운다)
        secUserPwdHisRepository.deleteAllInBatch();
        secHrEvtRepository.deleteAllInBatch();
        userQueryAssignRepository.deleteAllInBatch();
        secPermHisDtlRepository.deleteAllInBatch(); // 권한 이력 — 줄 먼저(HIS_DTL → HIS FK)
        secPermHisRepository.deleteAllInBatch();
        secUserTeamRepository.deleteAllInBatch();
        secDeptRoleGroupRepository.deleteAllInBatch();
        secUserMappingRepository.deleteAllInBatch();
        secUserRollHisRepository.deleteAllInBatch();
        secUserHisRepository.deleteAllInBatch();
        secUserPwdRepository.deleteAllInBatch();
        secUserRepository.deleteAllInBatch();
        deptLookup.clear();
        secRoleGroupMappingRepository.deleteAllInBatch();
        secRoleGroupRepository.deleteAllInBatch();
    }

    /** 사용자 한 명. 나머지 컬럼은 {@link #user(SecUser)} 로 직접 채워 저장한다. */
    public SecUser user(String userId, String deptCd, LocalDateTime startActiveDate) {
        SecUser u = new SecUser();
        u.setUserId(userId);
        u.setUserEmpNo("E" + userId);
        u.setUserNm("이름" + userId);
        u.setDeptCd(deptCd);
        u.setStartActiveDate(startActiveDate);
        u.setEndActiveDate(LocalDateTime.of(9999, 12, 31, 0, 0));
        u.setUseTp("Y");
        u.setInOutEmpTp("I");
        return secUserRepository.save(u);
    }

    public SecUser user(SecUser u) {
        return secUserRepository.save(u);
    }

    /**
     * 부서 한 개 — MDM 마루 코드 DEPT 대역에 넣는다(2026-12-14, 옛 TB_MCM_DEPT_INFO 대체). 사용 안 함(useTp≠Y)은 넣지 않는다 —
     * MDM 에서 쓰지 않는 부서는 지금 적용 버전에 없는 항목이다.
     */
    public void dept(String deptCd, String deptNm, String useTp) {
        if ("Y".equals(useTp)) deptLookup.with(deptCd, deptNm);
    }

    /** 부서 대역(호출 수·장애 흉내). */
    public FakeDeptLookup depts() {
        return deptLookup;
    }

    public SecRoleGroup roleGroup(String roleGroupId, String roleGroupNm, String useTp,
                                  LocalDateTime start, LocalDateTime end) {
        SecRoleGroup g = new SecRoleGroup();
        g.setRoleGroupId(roleGroupId);
        g.setRoleGroupNm(roleGroupNm);
        g.setUseTp(useTp);
        g.setStartActiveDate(start);
        g.setEndActiveDate(end);
        return secRoleGroupRepository.save(g);
    }

    /** 사용자↔역할그룹 매핑 (TB_MCM_SEC_USER_MAPPING). */
    public void mapping(String userId, String... roleGroupIds) {
        for (String rg : roleGroupIds) {
            SecUserMapping m = new SecUserMapping();
            m.setUserId(userId);
            m.setRoleGroupId(rg);
            secUserMappingRepository.save(m);
        }
    }

    /** 역할그룹↔역할 매핑 (TB_MCM_SEC_ROLEGROUP_MAPPING) — RoleChangedEvent 의 역할 ID 원천. */
    public void roleGroupRoles(String roleGroupId, String... roleIds) {
        for (String roleId : roleIds) {
            SecRoleGroupMapping m = new SecRoleGroupMapping();
            m.setRoleGroupId(roleGroupId);
            m.setRoleId(roleId);
            secRoleGroupMappingRepository.save(m);
        }
    }

    public SecUserPwd pwd(String userId, String encPwd, String ssoPwd) {
        SecUserPwd p = new SecUserPwd();
        p.setUserId(userId);
        p.setUserEncPwd(encPwd);
        p.setUserSsoPwd(ssoPwd);
        return secUserPwdRepository.save(p);
    }

    /** 비밀번호 두 컬럼 밖의 네 컬럼(SALT·마지막 변경일·임시 비밀번호·임시 만료일)까지 채운 행. 초 단위 시각만 쓴다. */
    public SecUserPwd pwd(String userId, String encPwd, String ssoPwd,
                          String salt, LocalDateTime lastPwdChngDate,
                          String encTempPwd, LocalDateTime tempPwdExpirationDate) {
        SecUserPwd p = new SecUserPwd();
        p.setUserId(userId);
        p.setUserEncPwd(encPwd);
        p.setUserSsoPwd(ssoPwd);
        p.setSalt(salt);
        p.setLastPwdChngDate(lastPwdChngDate);
        p.setUserEncTempPwd(encTempPwd);
        p.setTempPwdExpirationDate(tempPwdExpirationDate);
        return secUserPwdRepository.save(p);
    }

    /** 사용자에게 남은 역할그룹 ID (정렬). */
    public List<String> roleGroupIdsOf(String userId) {
        return secUserMappingRepository.findAll().stream()
                .filter(m -> userId.equals(m.getUserId()))
                .map(SecUserMapping::getRoleGroupId)
                .sorted()
                .toList();
    }

    /** 키·값을 번갈아 받아 순서 있는 행 맵을 만든다. */
    public static Map<String, Object> row(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }
}
