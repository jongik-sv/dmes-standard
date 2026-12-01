/*
 * 작성자: p4-engine
 * 작성일: 2026-12-01
 * 내용: 팀 기본 권한(commTeamStdMng) 5 action — 팀 목록 · 팀 표준 · 소속 · 인사 반영 내역 조회, 팀 표준 저장(적용 엔진 DEPT_GRP 위임)
 */
package com.dongkuk.dmes.mcm.csa.commTeamStdMng.service;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermApplyService;
import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermImpactCalculator;
import com.dongkuk.dmes.mcm.csa.commTeamStdMng.dto.CommTeamStdMngDeptRequest;
import com.dongkuk.dmes.mcm.csa.commTeamStdMng.dto.CommTeamStdMngSaveTeamStdRequest;
import com.dongkuk.dmes.mcm.csa.commTeamStdMng.dto.CommTeamStdMngSearchHrApplyHistRequest;
import com.dongkuk.dmes.mcm.csa.commTeamStdMng.dto.CommTeamStdMngSearchTeamsRequest;
import com.dongkuk.dmes.mcm.csa.commTeamStdMng.repository.CommTeamStdMngQueryRepository;
import com.dongkuk.dmes.mcm.csa.commTeamStdMng.repository.CommTeamStdMngQueryRepository.GroupRow;
import com.dongkuk.dmes.mcm.csa.commTeamStdMng.repository.CommTeamStdMngQueryRepository.HrEvtRow;
import com.dongkuk.dmes.mcm.csa.commTeamStdMng.repository.CommTeamStdMngQueryRepository.PersonalRow;
import com.dongkuk.dmes.mcm.csa.commTeamStdMng.repository.CommTeamStdMngQueryRepository.TeamRow;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.service.UserTeamPeriod;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

/**
 * bean {@code commTeamStdMngService}, BPMN {@code commTeamStdMng}(4단계 계약 §3.6, 설계 docs/mcm/design/commTeamStdMng/).
 *
 * <ul>
 *   <li>조회 4개 = {@link CommTeamStdMngQueryRepository} 줄을 모아 센다. 「살아 있는 소속」 = KST 지금(A7),
 *       인사 제외(LEAVE · RETIRED)는 받는 그룹 · 화면 · 겹침 셈에서 뺀다(A6)</li>
 *   <li>받는 화면 수 = 그룹들의 사용 중 역할 퍼미션 오브젝트(사용 중) 수 — 버튼 값은 보지 않는다</li>
 *   <li>saveTeamStd = {@code DEPT_GRP} ADD · DEL 변경 목록으로 {@link PermApplyService#applyChanges}(초안 없음),
 *       {@code PREVIEW_YN=Y} 이면 {@link PermApplyService#previewChanges} 로 영향만(설계 Q-002). 검사 · 잠금 · 이력 · 이벤트는 엔진이 한다</li>
 * </ul>
 * 이 서비스는 소속 표에 쓰지 않는다(D47). {@code @Transactional} 없음 — 트랜잭션은 BPMN process tx=txBiz.
 */
@Service("commTeamStdMngService")
public class CommTeamStdMngService {

    static final String VALIDATION = "VALIDATION_ERROR";
    static final String BAD_VALUE = "PERM_BAD_VALUE";
    static final String MAIN = "MAIN";
    static final String SUB = "SUB";
    static final String PREV = "PREV";
    /** 곧 끝남 · 최근 발령 기준 일수. */
    static final int SOON_DAYS = 7;
    /** 사유 최소 길이(설계 V-001). */
    static final int MEMO_MIN = 5;
    /** 인사 반영 내역 기본 기간(오늘 - 30일 ~ 오늘). */
    static final int HIST_DAYS = 30;

    private static final DateTimeFormatter DT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final DateTimeFormatter YMD = DateTimeFormatter.ofPattern("yyyyMMdd");
    private static final DateTimeFormatter MD = DateTimeFormatter.ofPattern("MM/dd");
    private static final ObjectMapper JSON = new ObjectMapper();

    private final CommTeamStdMngQueryRepository query;
    private final PermApplyService apply;
    private final SysadminGuard guard;

    public CommTeamStdMngService(CommTeamStdMngQueryRepository query, PermApplyService apply, SysadminGuard guard) {
        this.query = query;
        this.apply = apply;
        this.guard = guard;
    }

    // ────────────────────────────────────────────────────────────────
    // searchTeams
    // ────────────────────────────────────────────────────────────────

    /** 팀 목록(teams) + 할 일 요약(summary, 거르기와 상관없이 모든 팀). BPMN output="result". */
    public Map<String, Object> searchTeams(CommTeamStdMngSearchTeamsRequest request) {
        String keyword = trim(request == null ? null : request.getKEYWORD()).toUpperCase(Locale.ROOT);
        String st = trim(request == null ? null : request.getST()).toLowerCase(Locale.ROOT);
        LocalDateTime now = UserTeamPeriod.now();
        Map<String, String> names = query.deptNames();
        Map<String, Set<String>> std = query.deptGroups();
        Map<String, GroupRow> groups = query.groups();
        Map<String, Set<String>> screens = query.groupScreens();
        List<TeamRow> live = query.liveTeams(null, now);
        Map<String, List<TeamRow>> byDept = new TreeMap<>();
        Set<String> userIds = new LinkedHashSet<>();
        for (TeamRow t : live) {
            byDept.computeIfAbsent(t.deptCd(), k -> new ArrayList<>()).add(t);
            userIds.add(t.userId());
        }
        Map<String, List<PersonalRow>> personal = personalByUser(userIds, now);

        Set<String> depts = new TreeSet<>(byDept.keySet());
        depts.addAll(std.keySet());
        List<Map<String, Object>> teams = new ArrayList<>();
        int nobaseTeams = 0;
        int nobaseMembers = 0;
        int dupAll = 0;
        int nomaster = 0;
        Set<String> soonUsers = new HashSet<>();
        LocalDate soonLimit = now.toLocalDate().plusDays(SOON_DAYS);
        for (String dept : depts) {
            List<TeamRow> rows = byDept.getOrDefault(dept, List.of());
            Set<String> stdGroups = std.getOrDefault(dept, Set.of());
            int main = 0;
            int sub = 0;
            int prev = 0;
            int leave = 0;
            int dup = 0;
            Set<String> members = new HashSet<>();
            for (TeamRow t : rows) {
                members.add(t.userId());
                switch (t.teamTp()) {
                    case MAIN -> main++;
                    case SUB -> sub++;
                    case PREV -> {
                        prev++;
                        if (t.end() != null && !t.end().toLocalDate().isAfter(soonLimit)) {
                            soonUsers.add(t.userId());
                        }
                    }
                    default -> { }
                }
                if (UserTeamPeriod.hrExcluded(t.hrSt())) {
                    leave++;
                    continue;
                }
                dup += overlap(personal.getOrDefault(t.userId(), List.of()), stdGroups).size();
            }
            boolean master = names.containsKey(dept);
            String stCd = !master ? "NOMASTER" : stdGroups.isEmpty() ? "NOBASE" : dup > 0 ? "DUP" : "OK";
            if (!master) {
                nomaster++;
            }
            if (master && stdGroups.isEmpty()) {
                nobaseTeams++;
                nobaseMembers += members.size();
            }
            dupAll += dup;
            if (!matches(st, stCd) || !keywordMatches(keyword, dept, names.get(dept))) {
                continue;
            }
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("DEPT_CD", dept);
            r.put("DEPT_NM", names.get(dept));
            r.put("MAIN_CNT", main);
            r.put("SUB_CNT", sub);
            r.put("PREV_CNT", prev);
            r.put("STD_GRP_CNT", stdGroups.size());
            r.put("STD_GRP_NMS", groupNames(stdGroups, groups));
            r.put("SCREEN_CNT", stdGroups.isEmpty() ? null : screensOf(stdGroups, screens).size());
            r.put("LEAVE_CNT", leave);
            r.put("DUP_CNT", dup);
            r.put("ST_CD", stCd);
            teams.add(r);
        }
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("NOBASE_TEAM_CNT", nobaseTeams);
        summary.put("NOBASE_MEMBER_CNT", nobaseMembers);
        summary.put("DUP_CNT", dupAll);
        summary.put("PREV_SOON_CNT", soonUsers.size());
        summary.put("NOMASTER_CNT", nomaster);
        summary.put("RECENT_HR_CNT", query.doneHrEventCount(now.toLocalDate().minusDays(SOON_DAYS).format(YMD)));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("teams", teams);
        out.put("summary", List.of(summary));
        return out;
    }

    /** ST 거르기: all(빈 값) · todo(NOMASTER · NOBASE) · nobase · dup · nomaster. 모르는 값 = 전체. */
    static boolean matches(String st, String stCd) {
        return switch (st) {
            case "todo" -> "NOMASTER".equals(stCd) || "NOBASE".equals(stCd);
            case "nobase" -> "NOBASE".equals(stCd);
            case "dup" -> "DUP".equals(stCd);
            case "nomaster" -> "NOMASTER".equals(stCd);
            default -> true;
        };
    }

    private static boolean keywordMatches(String keyword, String dept, String name) {
        return keyword.isEmpty() || dept.toUpperCase(Locale.ROOT).contains(keyword)
                || (name != null && name.toUpperCase(Locale.ROOT).contains(keyword));
    }

    // ────────────────────────────────────────────────────────────────
    // searchTeamStd
    // ────────────────────────────────────────────────────────────────

    /**
     * 팀 표준 그룹 줄 + 고를 수 있는 그룹(사용 중 그룹 전체). BPMN output="stdGroups".
     * DISABLED_RSN = SYSADMIN(SYSADMIN 역할이 든 그룹) · SENSITIVE(SYSADMIN 전용 오브젝트 역할이 든 그룹). 팀 표준 줄은 사용 안 함이어도 보인다.
     */
    public List<Map<String, Object>> searchTeamStd(CommTeamStdMngDeptRequest request) {
        String dept = requireDept(request == null ? null : request.getDEPT_CD());
        Map<String, Set<String>> std = query.deptGroups();
        Map<String, String> names = query.deptNames();
        Map<String, GroupRow> groups = query.groups();
        Map<String, Set<String>> screens = query.groupScreens();
        Set<String> withObj = guard.rolesWithSysadminOnlyObjects();
        Set<String> mine = std.getOrDefault(dept, Set.of());
        Set<String> base = screensOf(mine, screens);
        List<Map<String, Object>> selected = new ArrayList<>();
        List<Map<String, Object>> others = new ArrayList<>();
        for (GroupRow g : groups.values()) {
            boolean sel = mine.contains(g.roleGroupId());
            if (!sel && !"Y".equals(g.useTp())) {
                continue;
            }
            Set<String> own = screens.getOrDefault(g.roleGroupId(), Set.of());
            int fresh = 0;
            for (String o : own) {
                if (!base.contains(o)) {
                    fresh++;
                }
            }
            List<String> otherTeams = new ArrayList<>();
            std.forEach((d, gs) -> {
                if (!d.equals(dept) && gs.contains(g.roleGroupId())) {
                    String nm = names.get(d);
                    otherTeams.add(nm == null || nm.isEmpty() ? d : nm);
                }
            });
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("ROLE_GROUP_ID", g.roleGroupId());
            r.put("ROLE_GROUP_NM", g.roleGroupNm());
            r.put("SELECTED_YN", sel ? "Y" : "N");
            r.put("DISABLED_RSN", disabledRsn(g, withObj));
            r.put("ROLE_NMS", String.join(",", g.roleNms()));
            r.put("SCREEN_CNT", own.size());
            r.put("NEW_SCREEN_CNT", sel ? 0 : fresh);
            r.put("OTHER_TEAM_NMS", otherTeams.isEmpty() ? null : String.join(",", otherTeams));
            (sel ? selected : others).add(r);
        }
        selected.addAll(others);
        return selected;
    }

    static String disabledRsn(GroupRow g, Set<String> withObj) {
        if (g.roleIds().stream().anyMatch(SysadminGuard::isSysadminRoleId)) {
            return "SYSADMIN";
        }
        return SysadminGuard.isSensitiveGroup(g.roleIds(), withObj) ? "SENSITIVE" : null;
    }

    // ────────────────────────────────────────────────────────────────
    // searchTeamMembers
    // ────────────────────────────────────────────────────────────────

    /** 고른 팀의 살아 있는 소속 줄. 정렬 = MAIN · SUB · PREV, USER_ID. BPMN output="members". */
    public List<Map<String, Object>> searchTeamMembers(CommTeamStdMngDeptRequest request) {
        String dept = requireDept(request == null ? null : request.getDEPT_CD());
        LocalDateTime now = UserTeamPeriod.now();
        boolean master = query.deptNames().containsKey(dept);
        Map<String, Set<String>> std = query.deptGroups();
        Map<String, GroupRow> groups = query.groups();
        Map<String, Set<String>> screens = query.groupScreens();
        List<TeamRow> rows = new ArrayList<>(query.liveTeams(dept, now));
        rows.sort(Comparator.comparingInt((TeamRow t) -> tpOrder(t.teamTp())).thenComparing(TeamRow::userId));
        Set<String> userIds = new LinkedHashSet<>();
        rows.forEach(t -> userIds.add(t.userId()));
        Map<String, List<PersonalRow>> personal = personalByUser(userIds, now);
        // 사람마다 다른 팀 소속도 받는 그룹에 든다 — 화면 수는 그 사람이 받는 그룹 전체로 센다
        Map<String, Set<String>> teamGroupsOfUser = new LinkedHashMap<>();
        for (TeamRow t : query.liveTeams(null, now)) {
            if (userIds.contains(t.userId())) {
                teamGroupsOfUser.computeIfAbsent(t.userId(), k -> new LinkedHashSet<>())
                        .addAll(std.getOrDefault(t.deptCd(), Set.of()));
            }
        }
        Set<String> stdGroups = std.getOrDefault(dept, Set.of());
        LocalDate soonLimit = now.toLocalDate().plusDays(SOON_DAYS);
        List<Map<String, Object>> out = new ArrayList<>();
        for (TeamRow t : rows) {
            boolean excluded = UserTeamPeriod.hrExcluded(t.hrSt());
            List<PersonalRow> mine = personal.getOrDefault(t.userId(), List.of());
            Set<String> dupGroups = excluded ? Set.of() : overlap(mine, stdGroups);
            List<Map<String, Object>> personalJson = new ArrayList<>();
            Set<String> received = new LinkedHashSet<>();
            for (PersonalRow p : mine) {
                received.add(p.roleGroupId());
                Map<String, Object> j = new LinkedHashMap<>();
                j.put("groupId", p.roleGroupId());
                j.put("groupNm", p.roleGroupNm());
                j.put("endDate", p.end() == null ? null : p.end().toLocalDate().toString());
                j.put("overlapYn", dupGroups.contains(p.roleGroupId()) ? "Y" : "N");
                personalJson.add(j);
            }
            if (!excluded) {
                received.addAll(teamGroupsOfUser.getOrDefault(t.userId(), Set.of()));
            }
            String stCd;
            if (excluded) {
                stCd = "LEAVE";
            } else if (!master) {
                stCd = "NOMASTER";
            } else if (MAIN.equals(t.teamTp()) && stdGroups.isEmpty()) {
                stCd = "NOBASE";
            } else if (PREV.equals(t.teamTp()) && t.end() != null && !t.end().toLocalDate().isAfter(soonLimit)) {
                stCd = "SOON";
            } else if (PREV.equals(t.teamTp())) {
                stCd = "PREV";
            } else {
                stCd = "OK";
            }
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("USER_ID", t.userId());
            r.put("USER_NM", t.userNm());
            r.put("TEAM_TP", t.teamTp());
            r.put("START_ACTIVE_DATE", fmt(t.start()));
            r.put("END_ACTIVE_DATE", fmt(t.end()));
            r.put("HR_ST", t.hrSt());
            r.put("STD_GRP_NMS", groupNames(stdGroups, groups));
            r.put("PERSONAL_GRPS_JSON", json(personalJson));
            r.put("DUP_CNT", dupGroups.size());
            r.put("SCREEN_CNT", screensOf(received, screens).size());
            r.put("ST_CD", stCd);
            out.add(r);
        }
        return out;
    }

    private static int tpOrder(String tp) {
        return switch (tp == null ? "" : tp) {
            case MAIN -> 0;
            case SUB -> 1;
            case PREV -> 2;
            default -> 3;
        };
    }

    // ────────────────────────────────────────────────────────────────
    // searchHrApplyHist
    // ────────────────────────────────────────────────────────────────

    /**
     * 처리 끝난 인사 이벤트(DONE, INFO 빼고) + 반영 글 + 알림. DEPT_CD 가 있으면 그 팀이 옛 팀 · 새 팀인 것만. BPMN output="hrHist".
     * 옛 팀(FROM_DEPT_CD) = MOVE 때 그 사람의 PREV 줄 가운데 종료가 발령일 ~ 발령일 + 1개월 인 다른 팀(계약 §3.3 규칙으로 만든 줄).
     * 기간 기본 = 오늘 - 30일 ~ 오늘(yyyyMMdd).
     */
    public List<Map<String, Object>> searchHrApplyHist(CommTeamStdMngSearchHrApplyHistRequest request) {
        LocalDate today = UserTeamPeriod.now().toLocalDate();
        String dept = trim(request == null ? null : request.getDEPT_CD());
        String from = ymd(request == null ? null : request.getFROM_DT(), today.minusDays(HIST_DAYS));
        String to = ymd(request == null ? null : request.getTO_DT(), today);
        List<HrEvtRow> events = query.doneHrEvents(from, to);
        if (events.isEmpty()) {
            return List.of();
        }
        Map<String, String> names = query.deptNames();
        Map<String, Set<String>> std = query.deptGroups();
        Set<String> userIds = new LinkedHashSet<>();
        events.forEach(e -> { if (e.userId() != null) userIds.add(e.userId()); });
        Map<String, List<TeamRow>> teamsOfUser = new LinkedHashMap<>();
        for (TeamRow t : query.teamsOfUsers(userIds, UserTeamPeriod.now())) {
            teamsOfUser.computeIfAbsent(t.userId(), k -> new ArrayList<>()).add(t);
        }
        List<Map<String, Object>> out = new ArrayList<>();
        for (HrEvtRow e : events) {
            LocalDate evtDay = LocalDate.parse(e.evtDt(), YMD);
            String toDept = e.deptCd();
            String fromDept = null;
            LocalDateTime prevEnd = null;
            if ("MOVE".equals(e.evtTp())) {
                for (TeamRow t : teamsOfUser.getOrDefault(e.userId(), List.of())) {
                    if (PREV.equals(t.teamTp()) && t.end() != null && !t.deptCd().equals(toDept)
                            && !t.end().toLocalDate().isBefore(evtDay) && !t.end().toLocalDate().isAfter(evtDay.plusMonths(1))) {
                        fromDept = t.deptCd();
                        prevEnd = t.end();
                    }
                }
            }
            if (!dept.isEmpty() && !dept.equals(toDept) && !dept.equals(fromDept)) {
                continue;
            }
            String desc = switch (e.evtTp()) {
                case "MOVE" -> "주 팀 " + deptLabel(toDept, names)
                        + (fromDept == null ? "" : " · 이전 팀 " + deptLabel(fromDept, names) + " ~" + prevEnd.format(MD));
                case "HIRE" -> "주 팀 " + deptLabel(toDept, names);
                case "LEAVE" -> "휴직 → 계산 제외";
                case "RETURN" -> "복직 → 계산 포함";
                case "RETIRE" -> "소속 종료";
                default -> null;
            };
            String alert = "NONE";
            if (("MOVE".equals(e.evtTp()) || "HIRE".equals(e.evtTp())) && toDept != null) {
                if (!names.containsKey(toDept)) {
                    alert = "NOMASTER";
                } else if (std.getOrDefault(toDept, Set.of()).isEmpty()) {
                    alert = "NOBASE";
                }
            }
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("EVT_DT", e.evtDt());
            r.put("EVT_TP", e.evtTp());
            r.put("ORDER_NO", e.orderNo());
            r.put("USER_ID", e.userId());
            r.put("USER_NM", e.userNm());
            r.put("FROM_DEPT_CD", fromDept);
            r.put("TO_DEPT_CD", toDept);
            r.put("APPLY_DESC", desc);
            r.put("ALERT_CD", alert);
            out.add(r);
        }
        return out;
    }

    private static String deptLabel(String dept, Map<String, String> names) {
        if (dept == null) {
            return "-";
        }
        String nm = names.get(dept);
        return nm == null || nm.isEmpty() ? dept : nm;
    }

    private static String ymd(String value, LocalDate fallback) {
        String v = trim(value).replace("-", "");
        if (v.isEmpty()) {
            return fallback.format(YMD);
        }
        if (!v.matches("\\d{8}")) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, BAD_VALUE + ": 날짜는 yyyyMMdd 로 보내세요 (" + value + ")");
        }
        return v;
    }

    // ────────────────────────────────────────────────────────────────
    // saveTeamStd
    // ────────────────────────────────────────────────────────────────

    /**
     * 팀 표준 저장 — grids.add.rows · grids.del.rows(ROLE_GROUP_ID) → DEPT_GRP ADD · DEL. BPMN output="result".
     * PREVIEW_YN=Y = 저장 없이 {@code impact} 한 줄(GAIN_USER_CNT · LOSE_USER_CNT · SCREEN_CNT). 그 밖 = APPLY_MEMO 5자 이상 필수,
     * 적용 결과 {@code result} 한 줄(APPLY_ID · CHANGE_CNT). 오류 코드는 적용 엔진 그대로(NOT_FOUND · PERM_BAD_VALUE ·
     * PERM_TEAM_STD_SENSITIVE · PERM_NEED_CONFIRM · PERM_BUSY · VALIDATION_ERROR).
     */
    public Map<String, Object> saveTeamStd(CommTeamStdMngSaveTeamStdRequest request, List<Map<String, Object>> add,
                                           List<Map<String, Object>> del) {
        String dept = requireDept(request == null ? null : request.getDEPT_CD());
        List<PermChange> changes = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        collect(changes, seen, dept, add, PermChange.ADD);
        collect(changes, seen, dept, del, PermChange.DEL);
        if (changes.isEmpty()) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, VALIDATION + ": 바뀐 것이 없습니다.");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        if ("Y".equalsIgnoreCase(trim(request.getPREVIEW_YN()))) {
            PermImpactCalculator.Result impact = apply.previewChanges(changes, 0);
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("GAIN_USER_CNT", impact.gainUserCnt());
            r.put("LOSE_USER_CNT", impact.loseUserCnt());
            r.put("SCREEN_CNT", impact.screenCnt());
            out.put("result", List.of());
            out.put("impact", List.of(r));
            return out;
        }
        String memo = trim(request.getAPPLY_MEMO());
        if (memo.codePointCount(0, memo.length()) < MEMO_MIN) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, VALIDATION + ": 사유를 5자 이상 입력하세요.");
        }
        out.put("result", apply.applyChanges(changes, memo, "Y".equalsIgnoreCase(trim(request.getCONFIRM_LOSS()))));
        return out;
    }

    /** 그리드 줄 → DEPT_GRP 변경. ROLE_GROUP_ID 없음 · 같은 그룹 두 번(넣기 · 빼기 사이 포함) = PERM_BAD_VALUE(V-004). */
    private static void collect(List<PermChange> out, Set<String> seen, String dept, List<Map<String, Object>> rows, String op) {
        if (rows == null) {
            return;
        }
        for (Map<String, Object> row : rows) {
            Object raw = row == null ? null : row.get("ROLE_GROUP_ID");
            String group = raw == null ? "" : raw.toString().trim();
            if (group.isEmpty()) {
                throw new BusinessException(ErrorCode.INVALID_VALUE, BAD_VALUE + ": ROLE_GROUP_ID 가 비었습니다");
            }
            if (!seen.add(group)) {
                throw new BusinessException(ErrorCode.INVALID_VALUE, BAD_VALUE + ": 같은 그룹이 두 번 들어 있습니다: " + group);
            }
            out.add(PermChange.link(PermChange.DEPT_GRP, dept, group, op));
        }
    }

    // ────────────────────────────────────────────────────────────────
    // 도우미
    // ────────────────────────────────────────────────────────────────

    private Map<String, List<PersonalRow>> personalByUser(Set<String> userIds, LocalDateTime now) {
        Map<String, List<PersonalRow>> out = new LinkedHashMap<>();
        if (userIds.isEmpty()) {
            return out;
        }
        for (PersonalRow p : query.personalOf(userIds, now)) {
            out.computeIfAbsent(p.userId(), k -> new ArrayList<>()).add(p);
        }
        return out;
    }

    /** 개인 소속 가운데 팀 표준과 같은 그룹. */
    static Set<String> overlap(List<PersonalRow> personal, Set<String> stdGroups) {
        Set<String> out = new LinkedHashSet<>();
        for (PersonalRow p : personal) {
            if (stdGroups.contains(p.roleGroupId())) {
                out.add(p.roleGroupId());
            }
        }
        return out;
    }

    private static Set<String> screensOf(Set<String> groupIds, Map<String, Set<String>> screens) {
        Set<String> out = new HashSet<>();
        for (String g : groupIds) {
            out.addAll(screens.getOrDefault(g, Set.of()));
        }
        return out;
    }

    private static String groupNames(Set<String> groupIds, Map<String, GroupRow> groups) {
        if (groupIds.isEmpty()) {
            return null;
        }
        List<String> out = new ArrayList<>();
        for (String g : groupIds) {
            GroupRow row = groups.get(g);
            out.add(row == null || row.roleGroupNm() == null ? g : row.roleGroupNm());
        }
        return String.join(",", out);
    }

    private static String requireDept(String value) {
        String dept = trim(value);
        if (dept.isEmpty()) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, VALIDATION + ": DEPT_CD 가 비었습니다.");
        }
        return dept;
    }

    static String fmt(LocalDateTime t) {
        return t == null ? null : t.format(DT);
    }

    private static String json(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String trim(String s) {
        return s == null ? "" : s.trim();
    }
}
