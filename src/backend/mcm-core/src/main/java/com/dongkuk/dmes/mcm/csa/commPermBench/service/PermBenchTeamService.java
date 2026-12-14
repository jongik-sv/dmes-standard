/*
 * 작성자: p4-engine
 * 작성일: 2026-12-01
 * 내용: commPermBench searchUserTeams — 사람들의 팀 소속 줄 · 그 팀의 팀 표준 · 인사 상태(4단계 계약 §3.6, 작업대 사람 칸)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.CommPermBenchSearchUserTeamsRequest;
import com.dongkuk.dmes.mcm.csa.commTeamStdMng.repository.CommTeamStdMngQueryRepository;
import com.dongkuk.dmes.mcm.csa.commTeamStdMng.repository.CommTeamStdMngQueryRepository.TeamRow;
import com.dongkuk.dmes.mcm.security.service.UserTeamPeriod;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * bean {@code commPermBenchTeamService}, BPMN commPermBench output="result"(그리드 여럿 — FE 가 키를 펼친다).
 * <ul>
 *   <li>{@code teams} = USER_TEAM_ID · USER_ID · DEPT_CD · DEPT_NM · TEAM_TP · START_ACTIVE_DATE · END_ACTIVE_DATE
 *       ({@code yyyy-MM-dd HH:mm:ss} 또는 null) · RSN · LIVE_YN(KST 지금 살아 있는가). 끝난 줄도 준다. 정렬 = USER_ID, 시작</li>
 *   <li>{@code deptGroups} = DEPT_CD · ROLE_GROUP_ID(teams 에 나온 팀의 팀 표준)</li>
 *   <li>{@code users} = USER_ID · HR_ST(작업대 사용자 줄에 붙일 인사 상태 — 계약은 사용자 줄에 칸을 더한다고 했으나
 *       CommPermBenchQueryRepository 를 고치지 않고 여기서 준다)</li>
 * </ul>
 * 입력 userIds = 쉼표 목록(빈 마디 무시), 1,000명까지.
 */
@Service("commPermBenchTeamService")
public class PermBenchTeamService {

    static final String BAD_VALUE = "PERM_BAD_VALUE";
    static final int MAX_USERS = 1000;
    private static final DateTimeFormatter DT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private final CommTeamStdMngQueryRepository query;

    public PermBenchTeamService(CommTeamStdMngQueryRepository query) {
        this.query = query;
    }

    public Map<String, Object> searchUserTeams(CommPermBenchSearchUserTeamsRequest request) {
        String csv = request == null || request.getUserIds() == null ? "" : request.getUserIds();
        Set<String> userIds = new LinkedHashSet<>();
        Arrays.stream(csv.split(",")).map(String::trim).filter(s -> !s.isEmpty()).forEach(userIds::add);
        if (userIds.size() > MAX_USERS) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, BAD_VALUE + ": userIds 는 " + MAX_USERS + "명까지입니다");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        if (userIds.isEmpty()) {
            out.put("teams", List.of());
            out.put("deptGroups", List.of());
            out.put("users", List.of());
            return out;
        }
        LocalDateTime now = UserTeamPeriod.now();
        List<TeamRow> rows = query.teamsOfUsers(userIds, now);
        Map<String, String> names = query.deptNamesOrEmpty(); // 이름 표시 전용 — DEPT 에 없거나 MDM 장애면 DEPT_NM 은 null
        Set<String> depts = new LinkedHashSet<>();
        List<Map<String, Object>> teams = new ArrayList<>(rows.size());
        for (TeamRow t : rows) {
            depts.add(t.deptCd());
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("USER_TEAM_ID", t.userTeamId());
            r.put("USER_ID", t.userId());
            r.put("DEPT_CD", t.deptCd());
            r.put("DEPT_NM", names.get(t.deptCd()));
            r.put("TEAM_TP", t.teamTp());
            r.put("START_ACTIVE_DATE", t.start() == null ? null : t.start().format(DT));
            r.put("END_ACTIVE_DATE", t.end() == null ? null : t.end().format(DT));
            r.put("RSN", t.rsn());
            r.put("LIVE_YN", t.live() ? "Y" : "N");
            teams.add(r);
        }
        List<Map<String, Object>> deptGroups = new ArrayList<>();
        query.deptGroupsOf(depts).forEach((d, gs) -> gs.forEach(g -> {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("DEPT_CD", d);
            r.put("ROLE_GROUP_ID", g);
            deptGroups.add(r);
        }));
        List<Map<String, Object>> users = new ArrayList<>();
        query.hrStOf(userIds).forEach((u, st) -> {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("USER_ID", u);
            r.put("HR_ST", st);
            users.add(r);
        });
        out.put("teams", teams);
        out.put("deptGroups", deptGroups);
        out.put("users", users);
        return out;
    }
}
