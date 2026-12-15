/*
 * 작성자: @junhwan-park
 * 작성일: 2026-06-01
 * 내용: commRoleGrpMng OASIS BPMN serviceTask entry point — 6 action (W4)
 *       searchCmRoleGrp / saveCmRoleGrp / searchCmRoleGrpMap / saveCmRoleGrpMap / searchCmRole / searchCmRoleGrpMenu
 */
package com.dongkuk.dmes.mcm.csa.commRoleGrpMng.service;

import com.dongkuk.dmes.mcm.common.event.RoleChangedEvent;
import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.csa.commRoleGrpMng.dto.CommRoleGrpMngSearchMapRequest;
import com.dongkuk.dmes.mcm.csa.commRoleGrpMng.dto.CommRoleGrpMngSearchRequest;
import com.dongkuk.dmes.mcm.csa.commPerm.GroupUsageQuery;
import com.dongkuk.dmes.mcm.csa.commPerm.PermHistoryWriter;
import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleCleanPlan;
import com.dongkuk.dmes.mcm.entity.SecPermHisDtl;
import com.dongkuk.dmes.mcm.entity.SecRoleGroup;
import com.dongkuk.dmes.mcm.entity.SecRoleGroupMapping;
import com.dongkuk.dmes.mcm.repository.CommPermQueryRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingNativeRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import static com.dongkuk.dmes.mcm.common.util.McmValues.strOf;
import static com.dongkuk.dmes.mcm.common.util.McmValues.parseLocalDateTime;

/**
 * commRoleGrpMng — OASIS BPMN serviceTask entry point (W4 / csa 9 화면 4번째).
 *
 * <p>Spring bean name {@code commRoleGrpMngService} → BPMN {@code <camunda:class>commRoleGrpMngService</camunda:class>}.
 *
 * <p>BPMN action 6 (As-Is 7 → To-Be 6 — 분석 §1 / §8 / BPMN §1.1):
 * <ol>
 *   <li>{@code searchCmRoleGrp}     → {@link #searchCmRoleGrp(CommRoleGrpMngSearchRequest)} — 역할 그룹 메인 그리드 조회</li>
 *   <li>{@code saveCmRoleGrp}       → {@link #saveCmRoleGrp(List)} — 역할 그룹 일괄 저장 (status 분기 inserted/updated/deleted) + NOT EXISTS 검증</li>
 *   <li>{@code searchCmRoleGrpMap}  → {@link #searchCmRoleGrpMap(CommRoleGrpMngSearchMapRequest)} — 선택 역할 그룹의 현재 매핑 역할 조회 (2-table JOIN + PARENT_ROLE_ID)</li>
 *   <li>{@code saveCmRoleGrpMap}    → {@link #saveCmRoleGrpMap(List)} — 매핑 일괄 저장 (INSERT/DELETE — UPDATE ✗ / 더미 DUAL 폐기)</li>
 *   <li>{@code searchCmRole}        → {@link #searchCmRole(CommRoleGrpMngSearchMapRequest)} — 미매핑 전체 역할 조회 (NOT EXISTS)</li>
 *   <li>{@code searchCmRoleGrpMenu} → {@link #searchCmRoleGrpMenu(CommRoleGrpMngSearchMapRequest)} — 매핑 역할이 보유한 메뉴 트리 조회 (CTE)</li>
 * </ol>
 *
 * <p>To-Be 제거된 As-Is action (정책 #1):
 * <ul>
 *   <li>~~{@code lov}~~ — As-Is BIZ SYSTEM 콤보 LoV — BIZ SYSTEM 콤보 폐기로 함께 폐기 (분석 §12 / BPMN §2.1)</li>
 * </ul>
 *
 * <p>가이드 §6-B (트랜잭션 / Proxy 안티패턴) — 본 Service 에 {@code @Transactional} ✗.
 * OASIS executor {@code SpringTransactionHandler} 가 BPMN process 단위로 자동 wrap.
 *
 * <p>가이드 §6-A-1 (Entity 본 컬럼만) — selectCommRoleGrp 의 USER_ID scalar subquery / selectCommRoleGrpMap 2-table JOIN /
 * selectCommRole NOT EXISTS / selectMenuObjTree 5-table CTE 는 모두 read-only →
 * {@link SecRoleGroupMappingNativeRepository} + {@link SecRoleGroupRepository} native query 어댑터 + Service 후처리로 처리.
 * Entity {@link SecRoleGroup} / {@link SecRoleGroupMapping} 는 save / delete 트랜잭션에만 사용.
 *
 * <p>audit 9 컬럼 (C_USR_ID / C_AT / C_SVC_ID / C_PGM_ID / U_USR_ID / U_AT / U_SVC_ID / U_PGM_ID / VER) 은
 * mcm-core {@code McmAuditListener} 가 JPA PrePersist / PreUpdate 콜백으로 자동 채움 — service body 미설정.
 *
 * <p>BPMN definition: {@code services/csa/commRoleGrpMng/commRoleGrpMng.bpmn}.
 */
@Service("commRoleGrpMngService")
public class CommRoleGrpMngService {

    private static final Logger log = LoggerFactory.getLogger(CommRoleGrpMngService.class);

    /**
     * As-Is xfdl:718 행추가 default {@code "99991231"} 8자 (ST-002) — As-Is Mapper 의 직접 바인딩으로
     * Oracle DATE 자동 변환 시 시분초 = 00:00:00. AsIs DB 저장 결과 = {@code 9999-12-31 00:00:00}.
     *
     * <p>2026-06-02 iter#5 — W5 (commUserMng) 정본 패턴 정합: 23:59:59 → **00:00:00 정정** (AsIs 1:1 정합).
     * 모든 START_ACTIVE_DATE / END_ACTIVE_DATE 도 yyyy-MM-dd 입력값 → atStartOfDay (00:00:00).
     */
    private static final LocalDateTime END_OF_TIME =
            LocalDateTime.of(9999, 12, 31, 0, 0, 0);

    private final SecRoleGroupRepository secRoleGroupRepository;
    private final SecRoleGroupMappingRepository secRoleGroupMappingRepository;
    private final SecRoleGroupMappingNativeRepository secRoleGroupMappingNativeRepository;
    private final CommPermQueryRepository commPermQueryRepository;
    private final GroupUsageQuery groupUsageQuery;
    private final SysadminGuard sysadminGuard;
    private final SecUserMappingRepository secUserMappingRepository;

    private final ApplicationEventPublisher eventPublisher;
    private final PermHistoryWriter historyWriter;

    /** 이력 메모 — 어느 화면의 어느 저장인지. */
    static final String HIS_GROUP = "[역할 그룹 관리] 그룹 저장";
    static final String HIS_GROUP_ROLE = "[역할 그룹 관리] 그룹의 역할 저장";

    public CommRoleGrpMngService(SecRoleGroupRepository secRoleGroupRepository,
                                 SecRoleGroupMappingRepository secRoleGroupMappingRepository,
                                 SecRoleGroupMappingNativeRepository secRoleGroupMappingNativeRepository,
                                 CommPermQueryRepository commPermQueryRepository,
                                 GroupUsageQuery groupUsageQuery,
                                 SysadminGuard sysadminGuard,
                                 SecUserMappingRepository secUserMappingRepository,
                                 ApplicationEventPublisher eventPublisher,
                                 PermHistoryWriter historyWriter) {
        this.historyWriter = historyWriter;
        this.secRoleGroupRepository = secRoleGroupRepository;
        this.secRoleGroupMappingRepository = secRoleGroupMappingRepository;
        this.secRoleGroupMappingNativeRepository = secRoleGroupMappingNativeRepository;
        this.commPermQueryRepository = commPermQueryRepository;
        this.groupUsageQuery = groupUsageQuery;
        this.sysadminGuard = sysadminGuard;
        this.secUserMappingRepository = secUserMappingRepository;
        this.eventPublisher = eventPublisher;
    }

    /** 그룹 끄기·매핑 빼기가 마지막 시스템관리자를 없애면 거절(c5 d). 쓰기 전에 잠근다. */
    private SysadminGuard.Check beginSysadminCheck(boolean mayReduce) {
        return mayReduce ? sysadminGuard.begin(SysadminGuard.PERM_BUSY) : null;
    }

    private static void verifySysadmin(SysadminGuard.Check check) {
        if (check != null) {
            check.verify(SysadminGuard.LAST_SYSADMIN, SysadminGuard.LAST_MSG,
                    SysadminGuard.SELF_LOCKOUT, SysadminGuard.SELF_ROLE_MSG);
        }
    }

    /** 이번 저장이 SYSADMIN(별칭 포함) 역할을 그룹에 붙이는가. */
    private static boolean addsSysadminRole(List<Map<String, Object>> master) {
        if (master == null) return false;
        for (Map<String, Object> row : master) {
            if (row == null) continue;
            String s = statusOf(row);
            if (("inserted".equals(s) || "C".equals(s)) && SysadminGuard.isSysadminRoleId(strOf(row.get("ROLE_ID")))) {
                return true;
            }
        }
        return false;
    }

    /**
     * 기한(시작일·종료일) 있는 소속이 남아 있는 그룹에는 SYSADMIN 역할을 붙일 수 없다 — 권한 작업대 검사와 같은 규칙·같은 코드
     * (끝난 소속도 줄이 남아 있으면 센다). 시스템관리자 소속은 상시여야 「마지막 시스템관리자」 판정이 어긋나지 않는다.
     */
    private void requireNoDatedMember(String roleGroupId, String roleId) {
        if (!SysadminGuard.isSysadminRoleId(roleId)) return;
        if (secUserMappingRepository.findDatedByRoleGroupIdIn(List.of(roleGroupId)).isEmpty()) return;
        throw new BusinessException(ErrorCode.ACCESS_DENIED,
                "PERM_FORBIDDEN: group:" + roleGroupId + " 기한 있는 소속이 있는 그룹에는 시스템관리자 역할을 줄 수 없습니다");
    }

    /**
     * 팀 표준에 쓰인 그룹에는 민감한 역할(SYSADMIN · SYSADMIN 전용 화면 권한)을 더할 수 없다(4단계 계약 §3.4).
     * 새 연결이 아직 DB 에 없으므로 그룹이 아니라 더하려는 역할로 판정한다.
     */
    private void requireNotSensitiveForTeamStd(String roleGroupId, String roleId) {
        if (sysadminGuard.sensitiveRoles(List.of(roleId)).isEmpty()) return;
        if (secRoleGroupRepository.countDeptRoleGroupByRoleGroupId(roleGroupId) == 0) return;
        throw new BusinessException(ErrorCode.BUSINESS_ERROR, SysadminGuard.PERM_TEAM_STD_SENSITIVE
                + ": 팀 표준에 쓰는 그룹에는 시스템관리자 · 민감 권한 역할을 더할 수 없습니다 (" + roleGroupId + ")");
    }

    /** 대소문자만 다른 그룹 ID 가 이미 있으면 거절(V33 유니크 인덱스에 걸리기 전에 — 권한 작업대와 같은 코드). */
    private void requireNoCaseVariant(String roleGroupId) {
        // searchByFilter 는 대소문자 무시 부분 일치라서 같은 ID 만 다시 거른다. 조회가 같은 요청의 앞 삽입을 먼저 내보낸다
        if (secRoleGroupRepository.searchByFilter(roleGroupId, null, null).stream()
                .anyMatch(g -> roleGroupId.equalsIgnoreCase(g.getRoleGroupId()))) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, "PERM_DUP_ID: group:" + roleGroupId);
        }
    }

    private static String statusOf(Map<String, Object> row) {
        String status = strOf(row.get("rowStatus"));
        return status == null || status.isBlank() ? strOf(row.get("!nativeeditor_status")) : status;
    }

    private static boolean anyStatus(List<Map<String, Object>> master, String... statuses) {
        if (master == null) return false;
        for (Map<String, Object> row : master) {
            if (row == null) continue;
            String s = statusOf(row);
            for (String want : statuses) {
                if (want.equals(s)) return true;
            }
        }
        return false;
    }

    // ────────────────────────────────────────────────────────────────
    // action: searchCmRoleGrp — 역할 그룹 메인 그리드 조회 (selectCommRoleGrp 매핑)
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code searchCmRoleGrp} 진입점. As-Is {@code selectCommRoleGrp} (xml:7~35) 변환.
     *
     * <p>처리:
     * <ol>
     *   <li>{@link SecRoleGroupRepository#searchByFilter(String, String, String)} — 본 6 컬럼 (To-Be 정책 #1 — BIZ_SYSTEM_CODE 제거) 검색</li>
     *   <li>각 row 에 USER_ID scalar subquery 부착 (xml:14~18 — V-101 행삭제 차단 검증용)</li>
     *   <li>{@code ds_main} key 의 List&lt;Map&gt; 반환 → cactus 가 {@code grids.ds_main.rows} 로 응답</li>
     * </ol>
     *
     * <p>응답 row 컬럼명 (SNAKE_CASE) 은 As-Is dataset 컬럼명 (분석 §3.8 DS-002) 보존 — FE 가 As-Is {@code ds_main} 의 컬럼명을 사용.
     */
    public Map<String, Object> searchCmRoleGrp(CommRoleGrpMngSearchRequest request) {
        String pRoleGroupId = request != null ? request.getEdtROLEGROUPID() : null;
        String pRoleGroupNm = request != null ? request.getEdtROLEGROUPNM() : null;
        String pUseTp       = request != null ? request.getCboUSETP()       : null;

        List<SecRoleGroup> rows = secRoleGroupRepository.searchByFilter(pRoleGroupId, pRoleGroupNm, pUseTp);
        List<Map<String, Object>> outRows = new ArrayList<>(rows.size());
        Map<String, GroupUsageQuery.Usage> usage = groupUsageQuery.byGroup();
        for (SecRoleGroup r : rows) {
            outRows.add(toSearchRow(r, usage));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ds_main", outRows);
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // action: saveCmRoleGrp — 역할 그룹 일괄 저장 (status 분기 inserted/updated/deleted)
    // BPMN: As-Is CommonMultiSaveTask 자동 분기 → To-Be Service for-loop 명시 분기 (W1·W2·W3 정본 패턴)
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code saveCmRoleGrp} 진입점. As-Is BPMN {@code CommonMultiSaveTask}
     * (insertSqlKey / updateSqlKey / deleteSqlKey 자동 분기) 의 row.{@code !nativeeditor_status} 분기를
     * To-Be Service for-loop 의 명시 분기로 변환 (W1·W2·W3 정본 패턴).
     *
     * <p>입력: {@code master} = {@code List<Map>} — As-Is xfdl 의 {@code ds_main:U} (변경 행만, rowStatus 포함).
     *
     * <p>status 분기:
     * <ul>
     *   <li>"inserted" / "C" → INSERT (JPA save() — PK 미존재 시 INSERT)
     *       <ul><li>PK 중복 검증 (Q-003 해소 — Service 책임 / 분석 §11.1 #15)</li></ul></li>
     *   <li>"updated"  / "U" → UPDATE (JPA save() — PK 존재 시 UPDATE)</li>
     *   <li>"deleted"  / "D" → DELETE (NOT EXISTS 이중 검증 후 deleteById)</li>
     * </ul>
     *
     * <p>NOT EXISTS 이중 검증 (deleteCommRoleGrp 의 server 차단 — xml:77~82 / V-101 + V-003 서버 재검증):
     * {@link SecRoleGroupRepository#countUserMappingByRoleGroupId(String)} == 0 AND
     * {@link SecRoleGroupRepository#countRoleGroupMappingByRoleGroupId(String)} == 0 일 때만 실제 삭제.
     * 위반 시 silent skip (As-Is 동작 보존 — W1·W2·W3 정본 패턴).
     * 단 팀 표준에 쓰는 그룹은 {@link BusinessException} 으로 거절한다(저장 전체 되돌림).
     *
     * <p>반환: {@code cnt_merge} (성공 행 수) + {@code ds_main} (재조회 결과 — As-Is fn_callBack saveCmRoleGrp 의 fn_search 자동 재호출 정합, xfdl:552).
     */
    public Map<String, Object> saveCmRoleGrp(List<Map<String, Object>> master) {
        int cnt = 0;
        // c5 d — 그룹 수정(USE_TP·기간)·삭제는 SYSADMIN 보유자를 줄일 수 있다. 쓰기 전에 잠그고 저장 뒤 다시 본다.
        // 「inserted」 도 본다 — 매핑만 남은(그룹 행 없는) 그룹 ID 로 꺼진 그룹을 새로 넣으면 보유자가 줄 수 있다
        // m19 — 시스템관리자 권한·SYSADMIN 전용 화면 권한이 든 그룹을 고치거나 지우는 일은 SYSADMIN 만(잠금 전에 거절)
        requireSysadminFor(colOf(master, "ROLE_GROUP_ID"), List.of());
        SysadminGuard.Check sysadminCheck = beginSysadminCheck(anyStatus(master, "updated", "U", "deleted", "D", "inserted", "C"));
        List<SecPermHisDtl> his = new ArrayList<>(); // 실제로 바뀐 그룹(이력용)
        Set<String> changedGroupIds = new LinkedHashSet<>(); // USE_TP·유효 기간이 바뀐 그룹(캐시 무효화 대상)
        if (master != null) {
            for (Map<String, Object> row : master) {
                if (row == null) continue;
                String status = strOf(row.get("rowStatus"));
                if (status == null || status.isBlank()) {
                    // As-Is Nexacro 시스템 컬럼 fallback (W1·W2·W3 정본 패턴)
                    status = strOf(row.get("!nativeeditor_status"));
                }
                String roleGroupId = strOf(row.get("ROLE_GROUP_ID"));
                if (roleGroupId == null || roleGroupId.isBlank()) {
                    log.warn("[commRoleGrpMng.saveCmRoleGrp] ROLE_GROUP_ID null — skip row (status={})", status);
                    continue;
                }

                if ("deleted".equals(status) || "D".equals(status)) {
                    // 팀 표준에 쓰는 그룹은 조용히 넘기지 않고 사유를 알린다(4단계 계약 §3.4)
                    long teamStdCnt = secRoleGroupRepository.countDeptRoleGroupByRoleGroupId(roleGroupId);
                    if (teamStdCnt > 0) {
                        throw new BusinessException(ErrorCode.BUSINESS_ERROR,
                                "팀 표준 " + teamStdCnt + "곳에서 쓰는 그룹이라 삭제할 수 없습니다 (" + roleGroupId + ")");
                    }
                    // NOT EXISTS 이중 검증 (xml:77~82 — V-101 / V-003 서버 재검증)
                    long userMapCnt = secRoleGroupRepository.countUserMappingByRoleGroupId(roleGroupId);
                    long grpMapCnt = secRoleGroupRepository.countRoleGroupMappingByRoleGroupId(roleGroupId);
                    if (userMapCnt > 0 || grpMapCnt > 0) {
                        log.warn("[commRoleGrpMng.saveCmRoleGrp] delete blocked — ROLE_GROUP_ID={} userMapping={} roleGroupMapping={} (silent skip)",
                                 roleGroupId, userMapCnt, grpMapCnt);
                        continue;
                    }
                    SecRoleGroup gone = secRoleGroupRepository.findById(roleGroupId).orElse(null);
                    if (gone != null) {
                        his.add(PermHistoryWriter.row(PermChange.ROLEGROUP, roleGroupId, null, PermHistoryWriter.groupVal(gone), null));
                        secRoleGroupRepository.deleteById(roleGroupId);
                        cnt++;
                    }
                } else if ("inserted".equals(status) || "C".equals(status)) {
                    // PK 중복 검증 (Q-003 해소 / 분석 §11.1 #15)
                    if (secRoleGroupRepository.existsById(roleGroupId)) {
                        log.warn("[commRoleGrpMng.saveCmRoleGrp] insert blocked — duplicate PK ROLE_GROUP_ID={} (silent skip)",
                                 roleGroupId);
                        continue;
                    }
                    // 새 ID 는 DB 칸 길이(30자)까지 — 넘으면 DB 오류 대신 안내 문구로 거절한다(권한 작업대와 같은 상한)
                    if (roleGroupId.codePointCount(0, roleGroupId.length()) > RoleCleanPlan.ROLE_ID_MAX) {
                        throw new BusinessException(ErrorCode.INVALID_VALUE, "ROLE_GROUP_ID_TOO_LONG: 역할 그룹 ID 는 "
                                + RoleCleanPlan.ROLE_ID_MAX + "자까지 입력할 수 있습니다 (" + roleGroupId + ")");
                    }
                    requireNoCaseVariant(roleGroupId);
                    SecRoleGroup entity = new SecRoleGroup();
                    entity.setRoleGroupId(roleGroupId);
                    entity.setRoleGroupNm(strOf(row.get("ROLE_GROUP_NM")));
                    entity.setRoleGroupDesc(strOf(row.get("ROLE_GROUP_DESC")));
                    entity.setUseTp(strOf(row.get("USE_TP")));
                    entity.setStartActiveDate(parseLocalDateTime(row.get("START_ACTIVE_DATE"), LocalDateTime.now()));
                    entity.setEndActiveDate(parseLocalDateTime(row.get("END_ACTIVE_DATE"), END_OF_TIME));
                    secRoleGroupRepository.save(entity);
                    his.add(PermHistoryWriter.row(PermChange.ROLEGROUP, roleGroupId, null, null, PermHistoryWriter.groupVal(entity)));
                    cnt++;
                } else if ("updated".equals(status) || "U".equals(status)) {
                    SecRoleGroup entity = secRoleGroupRepository.findById(roleGroupId).orElse(null);
                    if (entity == null) {
                        log.warn("[commRoleGrpMng.saveCmRoleGrp] update skip — ROLE_GROUP_ID={} not found", roleGroupId);
                        continue;
                    }
                    // 역할이 연결된 그룹도 이름·설명·사용 여부·기간을 고칠 수 있다(perm-crudfix c1 — As-Is V-003 화면 막기 없앰, 삭제는 위에서 그대로 막음).
                    String oldUseTp = entity.getUseTp();
                    LocalDateTime oldStart = entity.getStartActiveDate();
                    LocalDateTime oldEnd = entity.getEndActiveDate();
                    String beforeVal = PermHistoryWriter.groupVal(entity);
                    entity.setRoleGroupNm(strOf(row.get("ROLE_GROUP_NM")));
                    entity.setRoleGroupDesc(strOf(row.get("ROLE_GROUP_DESC")));
                    entity.setUseTp(strOf(row.get("USE_TP")));
                    entity.setStartActiveDate(parseLocalDateTime(row.get("START_ACTIVE_DATE"), entity.getStartActiveDate()));
                    entity.setEndActiveDate(parseLocalDateTime(row.get("END_ACTIVE_DATE"), entity.getEndActiveDate()));
                    secRoleGroupRepository.save(entity);
                    his.add(PermHistoryWriter.row(PermChange.ROLEGROUP, roleGroupId, null, beforeVal, PermHistoryWriter.groupVal(entity)));
                    cnt++;
                    if (!Objects.equals(oldUseTp, entity.getUseTp())
                        || !Objects.equals(oldStart, entity.getStartActiveDate())
                        || !Objects.equals(oldEnd, entity.getEndActiveDate())) {
                        changedGroupIds.add(roleGroupId);
                    }
                } else {
                    log.warn("[commRoleGrpMng.saveCmRoleGrp] unknown status={} — skip", status);
                }
            }
        }
        verifySysadmin(sysadminCheck);
        historyWriter.write(HIS_GROUP, his);
        // 그룹의 사용 여부·기간이 바뀌면 그 그룹이 가진 역할로 캐시를 비운다(역할이 연결된 그룹도 고칠 수 있게 된 뒤 필요 — c1)
        if (!changedGroupIds.isEmpty()) {
            List<String> roleIds = secRoleGroupMappingRepository.findRoleIdsByRoleGroupIdIn(new ArrayList<>(changedGroupIds));
            if (roleIds != null && !roleIds.isEmpty()) {
                eventPublisher.publishEvent(new RoleChangedEvent(new LinkedHashSet<>(roleIds)));
            }
        }
        // 저장 후 후속 search 재조회 (As-Is xfdl:552 fn_msgSuccessSave → fn_search() 재호출 정합)
        List<SecRoleGroup> rows = secRoleGroupRepository.findAll();
        List<Map<String, Object>> outRows = new ArrayList<>(rows.size());
        Map<String, GroupUsageQuery.Usage> usage = groupUsageQuery.byGroup();
        for (SecRoleGroup r : rows) {
            outRows.add(toSearchRow(r, usage));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("cnt_merge", cnt);
        out.put("ds_main", outRows);
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // action: searchCmRoleGrpMap — 선택 역할 그룹의 매핑 역할 조회 (2-table JOIN)
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code searchCmRoleGrpMap} 진입점. As-Is {@code selectCommRoleGrpMap} (xml:85~98) 호출.
     *
     * <p>응답: {@code ds_roleGrpMap} (As-Is dataset 이름 보존 / 분석 §3.8 DS-003).
     * 7 컬럼: ROLE_ID / ROLE_NM / USE_TP / START_ACTIVE_DATE / END_ACTIVE_DATE / ROLE_GROUP_ID /
     * PARENT_ROLE_ID (To-Be 추가 — Q-010 해소).
     */
    public Map<String, Object> searchCmRoleGrpMap(CommRoleGrpMngSearchMapRequest request) {
        String roleGroupId = request != null ? request.getROLE_GROUP_ID() : null;
        List<Map<String, Object>> rows = (roleGroupId == null || roleGroupId.isBlank())
                ? new ArrayList<>()
                : secRoleGroupMappingNativeRepository.searchCmRoleGrpMap(roleGroupId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ds_roleGrpMap", rows);
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // action: saveCmRoleGrpMap — 매핑 일괄 저장 (INSERT/DELETE 분기 — UPDATE ✗ / 더미 DUAL 폐기)
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code saveCmRoleGrpMap} 진입점. As-Is BPMN Task_0weig4p {@code CommonMultiSaveTask}
     * (insertSqlKey / ~~updateSqlKey (DUAL 더미)~~ / deleteSqlKey 자동 분기) 의 row.{@code !nativeeditor_status} 분기를
     * To-Be Service for-loop 의 명시 분기로 변환.
     *
     * <p>As-Is updateCommRoleGrpMap (xml:113~116) — SELECT 'X' FROM DUAL 더미 (실 동작 ✗) → To-Be 폐기.
     * ds_roleGrpMap rowType=4 행 자체가 발생하지 않으므로 status="updated" 분기 미정의.
     *
     * <p>입력: {@code master} = {@code List<Map>} — As-Is xfdl 의 {@code ds_roleGrpMap:U} (변경 행만, rowStatus 포함).
     *
     * <p>status 분기:
     * <ul>
     *   <li>"inserted" / "C" → INSERT (B-003 셔틀 추가 — JPA save() PK 미존재 시 INSERT)
     *       <ul><li>중복 PK 차단 — silent skip (W3 SecRoleMapping 정본 패턴)</li></ul></li>
     *   <li>"deleted"  / "D" → DELETE (B-002 셔틀 제외 — 복합 PK deleteById)</li>
     * </ul>
     *
     * <p>반환: {@code cnt_merge} (성공 행 수) + {@code ds_roleGrpMap} (재조회 결과 — As-Is xfdl:572~578 fn_msgSuccessSave →
     * 3 회 fn_run 재호출 (searchCmRoleGrpMap / searchCmRole / searchCmRoleGrpMenu) 정합).
     * 단 본 method 는 ds_roleGrpMap 만 반환 — ds_role / ds_menuTreeList 재조회는 FE 가 별도 action 호출 (As-Is 패턴).
     */
    public Map<String, Object> saveCmRoleGrpMap(List<Map<String, Object>> master) {
        int cnt = 0;
        int skipped = 0;                                  // 서버가 조용히 건너뛴 행 수 (FE 가 사유를 알 수 있게 응답에 실어 보낸다)
        List<SecPermHisDtl> his = new ArrayList<>(); // 실제로 넣거나 뺀 연결(이력용)
        Set<String> touchedRoleIds = new LinkedHashSet<>(); // 캐시 무효화 대상
        String lastRoleGroupId = null; // 후속 재조회용 ROLE_GROUP_ID 추출
        // c5 d — 그룹에서 역할(SYSADMIN 포함)을 빼면 보유자가 줄 수 있다
        // SYSADMIN 을 붙이는 저장도 잠근다 — 작업대의 보유자를 줄일 수 있는 기한 소속 적용과 줄 세운다(requireNoDatedMember).
        // 알려진 틈: 잠금을 안 잡는 저장(오늘 이전 시작만 있는 소속 추가·역할 복사)이 같은 때 겹치면 기한 소속이 남을 수 있다
        // m19 — 그룹에 SYSADMIN(별칭 포함)·SYSADMIN 전용 화면 권한을 가진 역할을 넣고 빼거나, 그런 역할이 든 그룹의 구성을 바꾸는 일은 SYSADMIN 만
        requireSysadminFor(colOf(master, "ROLE_GROUP_ID"), colOf(master, "ROLE_ID"));
        SysadminGuard.Check sysadminCheck =
                beginSysadminCheck(anyStatus(master, "deleted", "D") || addsSysadminRole(master));
        if (master != null) {
            for (Map<String, Object> row : master) {
                if (row == null) continue;
                String status = strOf(row.get("rowStatus"));
                if (status == null || status.isBlank()) {
                    status = strOf(row.get("!nativeeditor_status"));
                }
                String roleGroupId = strOf(row.get("ROLE_GROUP_ID"));
                String roleId = strOf(row.get("ROLE_ID"));
                if (roleGroupId == null || roleGroupId.isBlank()
                    || roleId == null || roleId.isBlank()) {
                    log.warn("[commRoleGrpMng.saveCmRoleGrpMap] PK null — skip row "
                           + "(status={} ROLE_GROUP_ID={} ROLE_ID={})",
                            status, roleGroupId, roleId);
                    skipped++;
                    continue;
                }
                lastRoleGroupId = roleGroupId;
                SecRoleGroupMapping.PK pk = new SecRoleGroupMapping.PK(roleGroupId, roleId);

                if ("deleted".equals(status) || "D".equals(status)) {
                    if (secRoleGroupMappingRepository.existsById(pk)) {
                        secRoleGroupMappingRepository.deleteById(pk);
                        his.add(PermHistoryWriter.groupRoleRow(roleGroupId, roleId, false));
                        cnt++;
                        touchedRoleIds.add(roleId);
                    } else {
                        skipped++;
                    }
                } else if ("inserted".equals(status) || "C".equals(status)) {
                    // 중복 PK 차단 (W3 SecRoleMapping 정본 패턴 — Service 레이어 책임)
                    if (secRoleGroupMappingRepository.existsById(pk)) {
                        log.warn("[commRoleGrpMng.saveCmRoleGrpMap] insert blocked — duplicate PK "
                               + "(ROLE_GROUP_ID={} ROLE_ID={}) silent skip",
                                roleGroupId, roleId);
                        skipped++;
                        continue;
                    }
                    requireNoDatedMember(roleGroupId, roleId);
                    requireNotSensitiveForTeamStd(roleGroupId, roleId);
                    SecRoleGroupMapping entity = new SecRoleGroupMapping();
                    entity.setRoleGroupId(roleGroupId);
                    entity.setRoleId(roleId);
                    secRoleGroupMappingRepository.save(entity);
                    his.add(PermHistoryWriter.groupRoleRow(roleGroupId, roleId, true));
                    cnt++;
                    touchedRoleIds.add(roleId);
                } else {
                    // updated / 기타 — As-Is updateCommRoleGrpMap 더미 DUAL 폐기 (W3 정본 패턴)
                    log.warn("[commRoleGrpMng.saveCmRoleGrpMap] unsupported status={} — skip (UPDATE 분기 폐기 / 더미 DUAL)", status);
                    skipped++;
                }
            }
        }
        verifySysadmin(sysadminCheck);
        historyWriter.write(HIS_GROUP_ROLE, his);
        // 2026-09-04 fix — 역할그룹↔역할 매핑이 바뀌면 UserPermCache(TTL 10분)를 즉시 비운다.
        // 이 이벤트가 없어 "그룹에 역할을 붙였는데 최대 10분간 403" 이 발생했다.
        if (!touchedRoleIds.isEmpty()) {
            eventPublisher.publishEvent(new RoleChangedEvent(touchedRoleIds));
        }
        // 후속 ds_roleGrpMap 재조회 (As-Is xfdl:577 — fn_run("searchCmRoleGrpMap") 자동 재호출 정합)
        List<Map<String, Object>> rows = (lastRoleGroupId == null || lastRoleGroupId.isBlank())
                ? new ArrayList<>()
                : secRoleGroupMappingNativeRepository.searchCmRoleGrpMap(lastRoleGroupId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("cnt_merge", cnt);
        out.put("cnt_skip", skipped);
        out.put("ds_roleGrpMap", rows);
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // action: searchCmRole — 미매핑 전체 역할 조회 (NOT EXISTS 후보 풀)
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code searchCmRole} 진입점. As-Is {@code selectCommRole} (xml:128~143) 호출.
     *
     * <p>응답: {@code ds_role} (As-Is dataset 이름 보존 / 분석 §3.8 DS-001).
     * 6 컬럼: ROLE_ID / ROLE_NM / USE_TP / START_ACTIVE_DATE / END_ACTIVE_DATE /
     * PARENT_ROLE_ID (To-Be 추가 — Q-010 해소).
     *
     * <p>WHERE USE_TP='Y' 하드코딩 + NOT EXISTS (현 ROLE_GROUP_ID 에 이미 매핑된 ROLE 제외).
     */
    public Map<String, Object> searchCmRole(CommRoleGrpMngSearchMapRequest request) {
        String roleGroupId = request != null ? request.getROLE_GROUP_ID() : null;
        List<Map<String, Object>> rows = secRoleGroupMappingNativeRepository.searchCmRole(roleGroupId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ds_role", rows);
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // action: searchCmRoleGrpMenu — 매핑 역할이 보유한 메뉴 트리 조회 (CTE 변환)
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code searchCmRoleGrpMenu} 진입점. As-Is {@code selectMenuObjTree} (xml:145~249) 호출.
     *
     * <p>응답: {@code ds_menuTreeList} (As-Is dataset 이름 보존 / 분석 §3.8 DS-004).
     * 8 컬럼: MENU_ID / MENU_SEQ / MENU_NM / LEV / PARENT_MENU_ID / ROW_SEQ / OBJECT_ID / MENU_VIEW_YN.
     *
     * <p>Oracle CTE + CONNECT BY → ANSI 재귀 WITH 변환. 원천 = 새 퍼미션 {@code TB_MCM_SEC_ROLE_PERM}
     * ({@link CommPermQueryRepository#roleGroupMenu}, perm-bench l4 — 옛 매핑 표를 더 읽지 않는다. SYSADMIN = 사용 중 오브젝트 전부).
     */
    public Map<String, Object> searchCmRoleGrpMenu(CommRoleGrpMngSearchMapRequest request) {
        String roleGroupId = request != null ? request.getROLE_GROUP_ID() : null;
        List<Map<String, Object>> rows = (roleGroupId == null || roleGroupId.isBlank())
                ? new ArrayList<>()
                : commPermQueryRepository.roleGroupMenu(roleGroupId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ds_menuTreeList", rows);
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // row mapping helpers — As-Is selectCommRoleGrp SELECT 결과 컬럼명 (SNAKE_CASE) 보존
    // ────────────────────────────────────────────────────────────────

    /**
     * As-Is {@code selectCommRoleGrp} (xml:7~35) 응답 row 조립 — 본 6 컬럼 (BIZ_SYSTEM_CODE 폐기) +
     * USER_ID (scalar subquery xml:14~18, V-101 행삭제 차단 검증용).
     *
     * <p>응답 컬럼명 (SNAKE_CASE) 은 As-Is dataset 컬럼명 (분석 §3.8 DS-002) 보존.
     */
    private Map<String, Object> toSearchRow(SecRoleGroup r, Map<String, GroupUsageQuery.Usage> usage) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("ROLE_GROUP_ID", r.getRoleGroupId());
        row.put("ROLE_GROUP_NM", r.getRoleGroupNm());
        row.put("ROLE_GROUP_DESC", r.getRoleGroupDesc());
        row.put("USE_TP", r.getUseTp());
        row.put("START_ACTIVE_DATE", r.getStartActiveDate());
        row.put("END_ACTIVE_DATE", r.getEndActiveDate());
        // USER_ID scalar subquery — As-Is xml:14~18 (V-101 / FE 행삭제 차단 검증용)
        row.put("USER_ID", secRoleGroupRepository.findOneUserIdByRoleGroupId(r.getRoleGroupId()));
        // perm-crudfix c1 — 받은 사람 수·연결된 역할 수(그룹을 끌 때 확인 창 「사용자 n명이 연결된 역할을 잃습니다」)
        GroupUsageQuery.Usage u = usage.getOrDefault(r.getRoleGroupId(), GroupUsageQuery.Usage.NONE);
        row.put("USER_CNT", u.userCnt());
        row.put("ROLE_CNT", u.roleCnt());
        return row;
    }


    // ── m19 SYSADMIN 만 할 수 있는 일 ─────────────────────────────

    /** 민감한 그룹·역할({@link SysadminGuard#sensitiveGroups}·{@link SysadminGuard#sensitiveRoles})이 하나라도 있으면 SYSADMIN 만. */
    private void requireSysadminFor(List<String> groupIds, List<String> roleIds) {
        if (sysadminGuard.currentUserId() == null) return;
        if (!sysadminGuard.sensitiveRoles(roleIds).isEmpty() || !sysadminGuard.sensitiveGroups(groupIds).isEmpty()) {
            sysadminGuard.requireSysadmin();
        }
    }

    /** 행들의 칸 값(빈 값 제외). */
    private static List<String> colOf(List<Map<String, Object>> master, String col) {
        List<String> out = new java.util.ArrayList<>();
        if (master == null) return out;
        for (Map<String, Object> row : master) {
            String v = row == null ? null : strOf(row.get(col));
            if (v != null && !v.isBlank()) out.add(v.trim());
        }
        return out;
    }
}
