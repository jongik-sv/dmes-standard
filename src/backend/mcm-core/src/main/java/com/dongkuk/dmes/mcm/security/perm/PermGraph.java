package com.dongkuk.dmes.mcm.security.perm;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 권한 그래프.
 *
 * <p>작성자: @jongik-sv
 * <p>작성일: 2026-11-27
 * <p>내용: 사람→그룹→역할→오브젝트 권한 전체를 담는 불변 값. 계산은 {@link PermResolver} 가 맡는다.
 * rolePerms 는 roleId → (objectId → {@link RolePerm}).
 *
 * <p>사람→그룹은 두 길로 온다(2026-12-01, 4단계 계약 §1.2 · §3.2):
 * <ul>
 *   <li>{@code personalGroups} = 개인 소속(USER_MAPPING, 지금 유효한 줄만)</li>
 *   <li>{@code userTeams} = 사람 → 살아 있는 팀 소속 줄({@link TeamLink}). 로더가 살아 있는 줄만, 인사 제외(LEAVE · RETIRED)
 *       사람은 빼고 싣는다</li>
 *   <li>{@code deptGroups} = 팀 → 팀 표준 그룹(DEPT_ROLEGROUP)</li>
 * </ul>
 * {@code userGroups} = 계산 결과 = 개인 ∪ (팀 소속의 팀 표준). 생성자가 언제나 다시 계산한다 — 넘긴 userGroups 는
 * personalGroups 가 null 일 때만 개인 소속으로 쓴다. 그래서 옛 7칸 생성자 = 「개인 소속만, 팀 없음」이고, 기존 소비자
 * ({@code userGroups()})는 그대로 합친 값을 본다. 초안 미리보기는 길을 나눈 채로 바꾼다({@link #applyChanges}).
 */
public record PermGraph(
        Map<String, Set<String>> userGroups,
        Map<String, Set<String>> groupRoles,
        Map<String, RoleMeta> roles,
        Map<String, GroupMeta> groups,
        Map<String, ObjMeta> objects,
        Map<String, Map<String, RolePerm>> rolePerms,
        List<MenuNode> menus,
        Map<String, Set<String>> personalGroups,
        Map<String, List<TeamLink>> userTeams,
        Map<String, Set<String>> deptGroups) {

    /** 그룹을 받은 길 — 개인 소속. */
    public static final String VIA_PERSONAL = "PERSONAL";
    /** 그룹을 받은 길 — 팀 표준. */
    public static final String VIA_TEAM = "TEAM";

    /** 팀 소속 시각 판정 시계(A7). {@code security.service.UserTeamPeriod.KST} 와 같다. */
    private static final ZoneId KST = ZoneId.of("Asia/Seoul");

    /**
     * 사람의 팀 소속 한 줄(TB_MCM_SEC_USER_TEAM). userTeamId = {@code USER_TEAM} 변경의 key1.
     * teamTp = MAIN · SUB · PREV. start · end = 소속 기간(end null = 상시, 자정이면 그날 끝까지).
     */
    public record TeamLink(String userTeamId, String deptCd, String teamTp, LocalDateTime start, LocalDateTime end) {
    }

    /** 그룹을 받은 길 하나. kind = {@link #VIA_PERSONAL} 이면 team = null. */
    public record Via(String kind, TeamLink team) {
    }

    public PermGraph {
        if (personalGroups == null) {
            personalGroups = userGroups;
        }
        personalGroups = copySets(personalGroups);
        userTeams = copyTeams(userTeams);
        deptGroups = copySets(deptGroups);
        userGroups = union(personalGroups, userTeams, deptGroups);
        groupRoles = copySets(groupRoles);
        roles = copyMap(roles);
        groups = copyMap(groups);
        objects = copyMap(objects);
        rolePerms = copyPerms(rolePerms);
        menus = menus == null ? List.of() : List.copyOf(menus);
    }

    /** 개인 소속만 있는 그래프(팀 없음) — 4단계 전 모양 그대로. userGroups = 개인 소속. */
    public PermGraph(Map<String, Set<String>> userGroups,
                     Map<String, Set<String>> groupRoles,
                     Map<String, RoleMeta> roles,
                     Map<String, GroupMeta> groups,
                     Map<String, ObjMeta> objects,
                     Map<String, Map<String, RolePerm>> rolePerms,
                     List<MenuNode> menus) {
        this(userGroups, groupRoles, roles, groups, objects, rolePerms, menus, null, null, null);
    }

    /** 길을 나눠 만든다 — userGroups 는 개인 ∪ 팀 표준으로 계산된다. */
    public static PermGraph of(Map<String, Set<String>> personalGroups,
                               Map<String, List<TeamLink>> userTeams,
                               Map<String, Set<String>> deptGroups,
                               Map<String, Set<String>> groupRoles,
                               Map<String, RoleMeta> roles,
                               Map<String, GroupMeta> groups,
                               Map<String, ObjMeta> objects,
                               Map<String, Map<String, RolePerm>> rolePerms,
                               List<MenuNode> menus) {
        return new PermGraph(null, groupRoles, roles, groups, objects, rolePerms, menus,
                personalGroups == null ? Map.of() : personalGroups, userTeams, deptGroups);
    }

    // ── 사람 · 팀 하나 보기 ───────────────────────────────────────────

    /** 사람이 받는 그룹(개인 ∪ 팀 표준). 없으면 빈 집합. */
    public Set<String> userGroups(String userId) {
        return userGroups.getOrDefault(userId, Set.of());
    }

    /** 사람의 개인 소속 그룹. */
    public Set<String> personalGroups(String userId) {
        return personalGroups.getOrDefault(userId, Set.of());
    }

    /** 사람의 살아 있는 팀 소속 줄. */
    public List<TeamLink> userTeams(String userId) {
        return userTeams.getOrDefault(userId, List.of());
    }

    /** 팀의 팀 표준 그룹. */
    public Set<String> deptGroups(String deptCd) {
        return deptGroups.getOrDefault(deptCd, Set.of());
    }

    /** 사람이 그룹을 받은 길 전부(개인 먼저, 그다음 팀 소속 줄 순서). 받지 않으면 빈 목록. */
    public List<Via> via(String userId, String groupId) {
        List<Via> out = new ArrayList<>();
        if (personalGroups(userId).contains(groupId)) {
            out.add(new Via(VIA_PERSONAL, null));
        }
        for (TeamLink t : userTeams(userId)) {
            if (deptGroups(t.deptCd()).contains(groupId)) {
                out.add(new Via(VIA_TEAM, t));
            }
        }
        return out;
    }

    /**
     * 변경 목록을 목록 순서대로 적용한 새 그래프를 돌려준다(순수 함수, 원본 불변).
     * USER_GRP·GRP_ROLE 은 ADD/DEL, ROLE_OBJ 는 ADD·UPD = 덮어쓰기(btn·popup 은 PermTokens.parse), DEL = 제거.
     * USER_GRP ADD·UPD 는 기간(attrs startDate·endDate)이 지금 유효하면 링크를 두고 아니면 뺀다.
     * UPD 는 종료일만 바꾸므로 시작일은 보지 않고, endDate 가 없거나 빈 글이면 상시다.
     * ROLE ADD = 쓰는 역할 메타 추가, ROLE UPD = useTp 만 교체, ROLEGROUP ADD = 쓰는 그룹 메타 추가,
     * ROLEGROUP UPD = useTp 만 교체(이름·목적·종류는 그래프 밖).
     * 사용 안 함 그룹은 역할을 주지 않으므로 ROLEGROUP UPD useTp=N 은 그 그룹 사람의 권한을 줄인다.
     * 없는 것의 DEL 은 아무 일도 안 한다. 알 수 없는 tp·op 는 무시한다. dataPerm 은 기존 값을 유지한다.
     *
     * <p>팀(2026-12-01, 4단계 계약 §3.2): USER_GRP 는 개인 소속에만 반영한다 — 같은 그룹을 팀 표준으로도 받으면 DEL 뒤에도 남는다.
     * DEPT_GRP ADD/DEL(key1=DEPT_CD, key2=ROLE_GROUP_ID) = 팀 표준 줄 추가 · 삭제(그 팀 소속 사람 모두에게 퍼진다).
     * USER_TEAM UPD(key1=USER_TEAM_ID, attrs endDate yyyy-MM-dd) = 그 소속 줄 종료일 교체, 지금(KST) 살아 있지 않으면 줄을 뺀다.
     * 끝나면 userGroups 를 다시 계산한다.
     */
    public PermGraph applyChanges(List<PermChange> changes) {
        Map<String, Set<String>> ug = mutableSets(personalGroups);
        Map<String, List<TeamLink>> ut = mutableTeams(userTeams);
        Map<String, Set<String>> dg = mutableSets(deptGroups);
        Map<String, Set<String>> gr = mutableSets(groupRoles);
        Map<String, Map<String, RolePerm>> rp = new LinkedHashMap<>();
        rolePerms.forEach((k, v) -> rp.put(k, new LinkedHashMap<>(v)));
        Map<String, RoleMeta> rm = new LinkedHashMap<>(roles);
        Map<String, GroupMeta> gm = new LinkedHashMap<>(groups);
        LocalDateTime now = LocalDateTime.now();

        if (changes != null) {
            for (PermChange c : changes) {
                if (c == null || c.tp() == null || c.op() == null) {
                    continue;
                }
                boolean add = PermChange.ADD.equals(c.op());
                boolean del = PermChange.DEL.equals(c.op());
                switch (c.tp()) {
                    case PermChange.USER_GRP -> userGroupChange(ug, c, now);
                    case PermChange.DEPT_GRP -> linkChange(dg, c, add, del);
                    case PermChange.USER_TEAM -> {
                        if (PermChange.UPD.equals(c.op())) {
                            teamEndChange(ut, c);
                        }
                    }
                    case PermChange.GRP_ROLE -> linkChange(gr, c, add, del);
                    case PermChange.ROLE_OBJ -> {
                        if (del) {
                            Map<String, RolePerm> m = rp.get(c.key1());
                            if (m != null) {
                                m.remove(c.key2());
                                if (m.isEmpty()) {
                                    rp.remove(c.key1());
                                }
                            }
                        } else if (add || PermChange.UPD.equals(c.op())) {
                            Map<String, RolePerm> m = rp.computeIfAbsent(c.key1(), k -> new LinkedHashMap<>());
                            RolePerm old = m.get(c.key2());
                            String ai = c.attr(PermChange.ATTR_AI_PERM);
                            m.put(c.key2(), new RolePerm(c.key1(), c.key2(),
                                    PermTokens.parse(c.btnPerm()), PermTokens.parse(c.popupPerm()),
                                    ai == null ? null : PermTokens.parse(ai),
                                    old == null ? null : old.dataPerm()));
                        }
                    }
                    case PermChange.ROLE -> {
                        if (add) {
                            rm.put(c.key1(), new RoleMeta(c.key1(), "Y", null, null));
                        } else if (PermChange.UPD.equals(c.op())) {
                            RoleMeta old = rm.get(c.key1());
                            String useTp = c.attr("useTp");
                            if (old != null && useTp != null) {
                                rm.put(c.key1(), new RoleMeta(old.roleId(), useTp,
                                        old.startActiveDate(), old.endActiveDate()));
                            }
                        }
                    }
                    case PermChange.ROLEGROUP -> {
                        if (add) {
                            gm.put(c.key1(), new GroupMeta(c.key1(), "Y", null, null));
                        } else if (PermChange.UPD.equals(c.op())) {
                            GroupMeta old = gm.get(c.key1());
                            String useTp = c.attr("useTp");
                            if (old != null && useTp != null) {
                                gm.put(c.key1(), new GroupMeta(old.roleGroupId(), useTp,
                                        old.startActiveDate(), old.endActiveDate()));
                            }
                        }
                    }
                    default -> { }
                }
            }
        }
        return new PermGraph(null, gr, rm, gm, objects, rp, menus, ug, ut, dg);
    }

    /** USER_TEAM UPD — 그 줄의 종료일을 바꾸고, 지금(KST) 살아 있지 않으면 뺀다. endDate 가 없거나 틀리면 그대로 둔다. */
    private static void teamEndChange(Map<String, List<TeamLink>> ut, PermChange c) {
        LocalDateTime end = dayStart(c.attr("endDate"));
        if (end == null || c.key1() == null) {
            return;
        }
        LocalDateTime now = LocalDateTime.now(KST);
        for (Map.Entry<String, List<TeamLink>> e : ut.entrySet()) {
            List<TeamLink> links = e.getValue();
            for (int i = 0; i < links.size(); i++) {
                TeamLink t = links.get(i);
                if (!c.key1().equals(t.userTeamId())) {
                    continue;
                }
                if (UserGroupPeriod.active(t.start(), end, now)) {
                    links.set(i, new TeamLink(t.userTeamId(), t.deptCd(), t.teamTp(), t.start(), end));
                } else {
                    links.remove(i);
                    if (links.isEmpty()) {
                        ut.remove(e.getKey());
                    }
                }
                return;
            }
        }
    }

    private static void userGroupChange(Map<String, Set<String>> map, PermChange c, LocalDateTime now) {
        boolean add = PermChange.ADD.equals(c.op());
        if (!add && !PermChange.UPD.equals(c.op())) {
            linkChange(map, c, false, PermChange.DEL.equals(c.op()));
            return;
        }
        LocalDateTime start = add ? dayStart(c.attr("startDate")) : null;
        boolean active = UserGroupPeriod.active(start, dayStart(c.attr("endDate")), now);
        linkChange(map, c, active, !active);
    }

    /** yyyy-MM-dd → 그날 0시. 없거나 형식이 틀리면 null(제한 없음) — 형식 검사는 저장 검사의 몫이다. */
    private static LocalDateTime dayStart(String date) {
        if (date == null || date.isBlank()) {
            return null;
        }
        try {
            return LocalDate.parse(date.trim()).atStartOfDay();
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    private static void linkChange(Map<String, Set<String>> map, PermChange c, boolean add, boolean del) {
        if (add) {
            map.computeIfAbsent(c.key1(), k -> new LinkedHashSet<>()).add(c.key2());
        } else if (del) {
            Set<String> s = map.get(c.key1());
            if (s != null) {
                s.remove(c.key2());
                if (s.isEmpty()) {
                    map.remove(c.key1());
                }
            }
        }
    }

    private static Map<String, Set<String>> mutableSets(Map<String, Set<String>> src) {
        Map<String, Set<String>> out = new LinkedHashMap<>();
        src.forEach((k, v) -> out.put(k, new LinkedHashSet<>(v)));
        return out;
    }

    private static Map<String, List<TeamLink>> mutableTeams(Map<String, List<TeamLink>> src) {
        Map<String, List<TeamLink>> out = new LinkedHashMap<>();
        src.forEach((k, v) -> out.put(k, new ArrayList<>(v)));
        return out;
    }

    private static Map<String, List<TeamLink>> copyTeams(Map<String, List<TeamLink>> src) {
        if (src == null || src.isEmpty()) {
            return Map.of();
        }
        Map<String, List<TeamLink>> out = new LinkedHashMap<>();
        src.forEach((k, v) -> {
            if (v != null && !v.isEmpty()) {
                out.put(k, List.copyOf(v));
            }
        });
        return Collections.unmodifiableMap(out);
    }

    /** 개인 ∪ 팀 표준. 팀이나 팀 표준이 없으면 개인 소속 맵을 그대로 쓴다(복사 없음). */
    private static Map<String, Set<String>> union(Map<String, Set<String>> personal,
                                                  Map<String, List<TeamLink>> teams,
                                                  Map<String, Set<String>> depts) {
        if (teams.isEmpty() || depts.isEmpty()) {
            return personal;
        }
        Map<String, Set<String>> out = new LinkedHashMap<>();
        personal.forEach((u, gs) -> out.put(u, new LinkedHashSet<>(gs)));
        teams.forEach((u, links) -> {
            for (TeamLink t : links) {
                Set<String> gs = depts.get(t.deptCd());
                if (gs != null && !gs.isEmpty()) {
                    out.computeIfAbsent(u, k -> new LinkedHashSet<>()).addAll(gs);
                }
            }
        });
        Map<String, Set<String>> frozen = new LinkedHashMap<>();
        out.forEach((u, gs) -> frozen.put(u, Collections.unmodifiableSet(gs)));
        return Collections.unmodifiableMap(frozen);
    }

    private static Map<String, Set<String>> copySets(Map<String, Set<String>> src) {
        if (src == null) {
            return Map.of();
        }
        Map<String, Set<String>> out = new LinkedHashMap<>();
        src.forEach((k, v) -> out.put(k, v == null ? Set.of() : Collections.unmodifiableSet(new LinkedHashSet<>(v))));
        return Collections.unmodifiableMap(out);
    }

    /** 넣은 순서를 지키는 불변 사본(설명·영향 결과 순서가 실행마다 같도록). */
    private static <V> Map<String, V> copyMap(Map<String, V> src) {
        return src == null ? Map.of() : Collections.unmodifiableMap(new LinkedHashMap<>(src));
    }

    private static Map<String, Map<String, RolePerm>> copyPerms(Map<String, Map<String, RolePerm>> src) {
        if (src == null) {
            return Map.of();
        }
        Map<String, Map<String, RolePerm>> out = new LinkedHashMap<>();
        src.forEach((k, v) -> out.put(k, v == null ? Map.of() : Collections.unmodifiableMap(new LinkedHashMap<>(v))));
        return Collections.unmodifiableMap(out);
    }
}
