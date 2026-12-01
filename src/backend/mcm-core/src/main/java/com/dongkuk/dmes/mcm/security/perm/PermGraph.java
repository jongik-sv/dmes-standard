package com.dongkuk.dmes.mcm.security.perm;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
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
 */
public record PermGraph(
        Map<String, Set<String>> userGroups,
        Map<String, Set<String>> groupRoles,
        Map<String, RoleMeta> roles,
        Map<String, GroupMeta> groups,
        Map<String, ObjMeta> objects,
        Map<String, Map<String, RolePerm>> rolePerms,
        List<MenuNode> menus) {

    public PermGraph {
        userGroups = copySets(userGroups);
        groupRoles = copySets(groupRoles);
        roles = copyMap(roles);
        groups = copyMap(groups);
        objects = copyMap(objects);
        rolePerms = copyPerms(rolePerms);
        menus = menus == null ? List.of() : List.copyOf(menus);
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
     */
    public PermGraph applyChanges(List<PermChange> changes) {
        Map<String, Set<String>> ug = mutableSets(userGroups);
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
                            m.put(c.key2(), new RolePerm(c.key1(), c.key2(),
                                    PermTokens.parse(c.btnPerm()), PermTokens.parse(c.popupPerm()),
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
        return new PermGraph(ug, gr, rm, gm, objects, rp, menus);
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

    private static Map<String, Set<String>> copySets(Map<String, Set<String>> src) {
        if (src == null) {
            return Map.of();
        }
        Map<String, Set<String>> out = new LinkedHashMap<>();
        src.forEach((k, v) -> out.put(k, v == null ? Set.of() : java.util.Collections.unmodifiableSet(new LinkedHashSet<>(v))));
        return java.util.Collections.unmodifiableMap(out);
    }

    /** 넣은 순서를 지키는 불변 사본(설명·영향 결과 순서가 실행마다 같도록). */
    private static <V> Map<String, V> copyMap(Map<String, V> src) {
        return src == null ? Map.of() : java.util.Collections.unmodifiableMap(new LinkedHashMap<>(src));
    }

    private static Map<String, Map<String, RolePerm>> copyPerms(Map<String, Map<String, RolePerm>> src) {
        if (src == null) {
            return Map.of();
        }
        Map<String, Map<String, RolePerm>> out = new LinkedHashMap<>();
        src.forEach((k, v) -> out.put(k, v == null ? Map.of() : java.util.Collections.unmodifiableMap(new LinkedHashMap<>(v))));
        return java.util.Collections.unmodifiableMap(out);
    }
}
