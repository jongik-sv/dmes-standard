/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: PermApplyService 단위 시험 — 메모리 가짜 DB(연결·퍼미션·이력·초안)와 실제 계산기(DefaultPermResolver·DefaultImpactCalculator), Oracle 없음
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.event.RoleChangedEvent;
import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.CommPermBenchApplyRequest;
import com.dongkuk.dmes.mcm.entity.SecPermDraft;
import com.dongkuk.dmes.mcm.entity.SecPermHis;
import com.dongkuk.dmes.mcm.entity.SecPermHisDtl;
import com.dongkuk.dmes.mcm.repository.SecPermDraftRepository;
import com.dongkuk.dmes.mcm.security.perm.GroupMeta;
import com.dongkuk.dmes.mcm.security.perm.ImpactCalculator;
import com.dongkuk.dmes.mcm.security.perm.ObjMeta;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.PermResolver;
import com.dongkuk.dmes.mcm.security.perm.PermTokens;
import com.dongkuk.dmes.mcm.security.perm.RoleMeta;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;
import com.dongkuk.dmes.mcm.security.perm.UserGroupPeriod;
import com.dongkuk.dmes.mcm.security.perm.impl.DefaultImpactCalculator;
import com.dongkuk.dmes.mcm.security.perm.impl.DefaultPermResolver;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.lang.reflect.Proxy;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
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
import java.util.TreeMap;
import java.util.TreeSet;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PermApplyServiceTest {

    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-11-27T01:02:03.456Z"), ZoneId.of("Asia/Seoul"));
    private static final ObjectMapper JSON = new ObjectMapper();

    // ────────────────────────────────────────────────────────────────
    // 메모리 DB
    // ────────────────────────────────────────────────────────────────

    private final Set<String> users = new TreeSet<>(Set.of("u1", "u2", "u3", "admin1"));
    private final Set<String> groups = new TreeSet<>(Set.of("G1", "G2"));
    private final Set<String> roles = new TreeSet<>(Set.of("R1", "R2", "SYSADMIN"));
    private final Map<String, ObjMeta> objects = new LinkedHashMap<>();
    private final Map<String, Set<String>> userGroups = new TreeMap<>();
    private final Map<String, Set<String>> groupRoles = new TreeMap<>();
    /** 키 = ROLE|OBJECT, 값 = [BTN, POPUP, DATA, AI]. AI 칸이 없는 줄(3칸)은 V45 처럼 BTN+POPUP 으로 본다({@link #aiOf}). */
    private final Map<String, String[]> rolePerms = new TreeMap<>();

    /** 줄의 AI 값 — 4번째 칸, 없으면 V45 복사 값(BTN+POPUP). */
    private static String aiOf(String[] v) {
        return v.length > 3 ? v[3] : com.dongkuk.dmes.mcm.entity.SecRolePerm.defaultAiPerm(v[0], v[1]);
    }
    private final Map<String, SecPermDraft> draftRows = new LinkedHashMap<>();
    private final List<SecPermHis> hisRows = new ArrayList<>();
    private final List<SecPermHisDtl> dtlRows = new ArrayList<>();
    /** 호출 기록 — 순서 검사용(lockDraft·lockScopes·exists·write·flush). */
    private final List<String> calls = new ArrayList<>();
    private final List<Object> events = new ArrayList<>();
    /** 키 = ROLE_ID. 행이 없는 {@link #roles} 원소는 처음 읽을 때 기본값. */
    private final Map<String, PermApplyStore.RoleRow> roleRows = new TreeMap<>();
    /** 키 = ROLE_GROUP_ID. 행이 없는 {@link #groups} 원소는 처음 읽을 때 기본값(이름 = ID, 사용). */
    private final Map<String, PermApplyStore.GroupRow> groupRows = new TreeMap<>();
    /** 키 = USER|GROUP. 없으면 상시. */
    private final Map<String, UserGroupPeriod> periods = new TreeMap<>();

    /** 팀 표준(팀 → 그룹). */
    private final Map<String, Set<String>> deptGroups = new TreeMap<>();
    /** 사람-팀 소속 줄(키 = USER_TEAM_ID). */
    private final Map<String, PermTeamLookup.TeamRow> teamRows = new TreeMap<>();

    private final PermTeamLookup teamLookup = new PermTeamLookup() {
        @Override public Set<String> existingDepts(Collection<String> ids) {
            Set<String> out = new LinkedHashSet<>(ids);
            out.retainAll(Set.of("D1", "D2"));
            return out;
        }
        @Override public Set<String> usedGroups(Collection<String> ids) {
            Set<String> out = new LinkedHashSet<>(ids);
            out.retainAll(groups);
            return out;
        }
        @Override public Set<String> groupsInTeamStd(Collection<String> ids) {
            Set<String> out = new LinkedHashSet<>();
            deptGroups.values().forEach(gs -> gs.stream().filter(ids::contains).forEach(out::add));
            return out;
        }
        @Override public Map<String, TeamRow> userTeams(Collection<String> ids) {
            Map<String, TeamRow> out = new LinkedHashMap<>();
            ids.forEach(id -> { if (teamRows.containsKey(id)) out.put(id, teamRows.get(id)); });
            return out;
        }
    };

    private String user = "admin1";
    private boolean sysadminUser = false;

    private final SecurityIdentity identity = new SecurityIdentity() {
        @Override public String currentUserId() { return user; }
        @Override public boolean hasAuthority(String authority) { return false; }
    };

    private final SecPermDraftRepository drafts = (SecPermDraftRepository) Proxy.newProxyInstance(
            getClass().getClassLoader(), new Class<?>[]{SecPermDraftRepository.class}, (p, m, a) -> switch (m.getName()) {
                case "findById" -> Optional.ofNullable(draftRows.get((String) a[0]));
                case "existsById" -> draftRows.containsKey((String) a[0]);
                case "delete" -> { draftRows.remove(((SecPermDraft) a[0]).getOwnerUserId()); calls.add("deleteDraft"); yield null; }
                default -> throw new UnsupportedOperationException(m.getName());
            });

    /** 다음 flush·이력 넣기에서 제약 위반을 낸다(시험 주입). */
    private boolean failFlush = false;
    private boolean failHistory = false;

    private final PermApplyStore store = new PermApplyStore() {
        @Override public void lockDraft(String owner) { calls.add("lockDraft:" + owner); }
        @Override public Set<String> lockScopes(Collection<String> keys) {
            calls.add("lockScopes:" + String.join(",", keys));
            Set<String> out = new LinkedHashSet<>();
            for (String k : keys) {
                String id = k.substring(k.indexOf(':') + 1);
                if (k.startsWith("user:") && users.contains(id) || k.startsWith("group:") && groups.contains(id)
                        || k.startsWith("role:") && roles.contains(id)) {
                    out.add(k);
                }
            }
            return out;
        }
        @Override public void insertRoleGroup(String g, String nm, String desc) { calls.add("write"); calls.add("newGroup:" + g); groups.add(g); }
        @Override public Optional<GroupRow> findRoleGroup(String g) {
            return groups.contains(g) ? Optional.of(groupRows.getOrDefault(g, new GroupRow(g, null, "Y"))) : Optional.empty();
        }
        @Override public boolean updateRoleGroup(String g, Map<String, String> attrs) {
            if (!groups.contains(g)) return false;
            calls.add("write");
            groupRows.put(g, findRoleGroup(g).orElseThrow().patched(attrs));
            return true;
        }
        @Override public Optional<RoleRow> findRole(String r) {
            return roles.contains(r) ? Optional.of(roleRows.getOrDefault(r, new RoleRow(r, null, "B", "Y", null))) : Optional.empty();
        }
        @Override public void insertRole(String r, String nm, String desc, String kind, String except) {
            calls.add("write");
            calls.add("newRole:" + r);
            roles.add(r);
            roleRows.put(r, new RoleRow(nm, desc, kind, "Y", except));
        }
        @Override public boolean updateRole(String r, Map<String, String> attrs) {
            if (!roles.contains(r)) return false;
            calls.add("write");
            roleRows.put(r, findRole(r).orElseThrow().patched(attrs));
            return true;
        }
        @Override public Optional<UserGroupPeriod> findUserGroup(String u, String g) {
            if (!userGroups.getOrDefault(u, Set.of()).contains(g)) return Optional.empty();
            return Optional.of(periods.getOrDefault(u + "|" + g, new UserGroupPeriod(u, g, null, null, null)));
        }
        @Override public void insertUserGroup(String u, String g, LocalDateTime start, LocalDateTime end, String rsn) {
            calls.add("write");
            userGroups.computeIfAbsent(u, k -> new TreeSet<>()).add(g);
            periods.put(u + "|" + g, new UserGroupPeriod(u, g, start, end, rsn));
        }
        @Override public boolean updateUserGroupPeriod(String u, String g, LocalDateTime end, String rsn) {
            Optional<UserGroupPeriod> old = findUserGroup(u, g);
            old.ifPresent(o -> overwriteUserGroupPeriod(u, g, o.start(), end, rsn));
            return old.isPresent();
        }
        @Override public boolean overwriteUserGroupPeriod(String u, String g, LocalDateTime start, LocalDateTime end, String rsn) {
            if (findUserGroup(u, g).isEmpty()) return false;
            calls.add("write");
            periods.put(u + "|" + g, new UserGroupPeriod(u, g, start, end, rsn));
            return true;
        }
        @Override public boolean deleteUserGroup(String u, String g) {
            boolean gone = userGroups.getOrDefault(u, new TreeSet<>()).remove(g);
            if (gone) calls.add("write");
            return gone;
        }
        @Override public boolean groupRoleExists(String g, String r) { return groupRoles.getOrDefault(g, Set.of()).contains(r); }
        @Override public void insertGroupRole(String g, String r) { calls.add("write"); groupRoles.computeIfAbsent(g, k -> new TreeSet<>()).add(r); }
        @Override public boolean deleteGroupRole(String g, String r) {
            boolean gone = groupRoles.getOrDefault(g, new TreeSet<>()).remove(r);
            if (gone) calls.add("write");
            return gone;
        }
        @Override public Optional<PermRow> findRolePerm(String r, String o) {
            String[] v = rolePerms.get(r + "|" + o);
            return v == null ? Optional.empty() : Optional.of(new PermRow(v[0], v[1], aiOf(v), v[2]));
        }
        @Override public void insertRolePerm(String r, String o, String btn, String popup, String ai) {
            calls.add("write");
            if (rolePerms.containsKey(r + "|" + o)) throw new IllegalStateException("PK 중복");
            rolePerms.put(r + "|" + o, new String[]{btn, popup, null, ai});
        }
        @Override public void updateRolePerm(String r, String o, String btn, String popup, String ai) {
            calls.add("write");
            String[] v = rolePerms.get(r + "|" + o);
            rolePerms.put(r + "|" + o, new String[]{btn, popup, v[2], ai});
        }
        @Override public Optional<PermRow> deleteRolePerm(String r, String o) {
            String[] v = rolePerms.remove(r + "|" + o);
            if (v == null) return Optional.empty();
            calls.add("write");
            return Optional.of(new PermRow(v[0], v[1], aiOf(v), v[2]));
        }
        @Override public boolean deptGroupExists(String d, String g) { return deptGroups.getOrDefault(d, Set.of()).contains(g); }
        @Override public void insertDeptGroup(String d, String g) { calls.add("write"); deptGroups.computeIfAbsent(d, k -> new TreeSet<>()).add(g); }
        @Override public boolean deleteDeptGroup(String d, String g) {
            boolean gone = deptGroups.getOrDefault(d, new TreeSet<>()).remove(g);
            if (gone) calls.add("write");
            return gone;
        }
        @Override public Optional<PermTeamLookup.TeamRow> findUserTeam(String id) { return Optional.ofNullable(teamRows.get(id)); }
        @Override public boolean updateUserTeamEnd(String id, LocalDateTime end, String rsn) {
            PermTeamLookup.TeamRow t = teamRows.get(id);
            if (t == null) return false;
            calls.add("write");
            teamRows.put(id, new PermTeamLookup.TeamRow(t.userTeamId(), t.userId(), t.deptCd(), t.teamTp(), t.start(), end, rsn));
            return true;
        }
        @Override public boolean applyIdExists(String id) { return hisRows.stream().anyMatch(h -> h.getApplyId().equals(id)); }
        @Override public void insertHistory(SecPermHis header, List<SecPermHisDtl> rows) {
            calls.add("history");
            if (failHistory) throw new org.springframework.dao.DataIntegrityViolationException("ORA-00001 PK_TB_MCM_SEC_PERM_HIS");
            hisRows.add(header);
            dtlRows.addAll(rows);
        }
        @Override public void flush() {
            calls.add("flush");
            if (failFlush) throw new org.springframework.dao.DataIntegrityViolationException("ORA-00001 PK_TB_MCM_SEC_USER_MAPPING");
        }
    };

    /** 지문이 읽는 지금 행 — 메모리 DB 에서 바로 만든다(쓰면 지문이 바뀐다). */
    private final PermScopeRowSource scopeRows = keys -> {
        Map<String, List<String>> out = new LinkedHashMap<>();
        for (String k : keys) {
            List<String> lines = new ArrayList<>();
            String id = k.substring(k.indexOf(':') + 1);
            if (k.startsWith("user:")) {
                userGroups.getOrDefault(id, Set.of()).forEach(g -> lines.add(g + periods.getOrDefault(id + "|" + g,
                        new UserGroupPeriod(id, g, null, null, null))));
            } else if (k.startsWith("group:")) {
                lines.addAll(groupRoles.getOrDefault(id, Set.of()));
            } else if (k.startsWith("role:")) {
                rolePerms.forEach((pk, v) -> {
                    if (pk.startsWith(id + "|")) lines.add(pk + "|" + v[0] + "|" + v[1] + "|" + v[2]);
                });
            }
            out.put(k, lines);
        }
        return out;
    };

    private final PermChangeLookup lookup = new PermChangeLookup() {
        @Override public Map<String, ObjAllowed> objectAllowed(Collection<String> ids) {
            Map<String, ObjAllowed> out = new LinkedHashMap<>();
            for (String id : ids) {
                ObjMeta o = objects.get(id);
                if (o != null) out.put(id, new ObjAllowed(o.btnPerm(), o.popupPerm()));
            }
            return out;
        }
        @Override public Map<String, Set<String>> rolesOfGroups(Collection<String> ids) {
            Map<String, Set<String>> out = new LinkedHashMap<>();
            ids.forEach(g -> out.put(g, Set.copyOf(groupRoles.getOrDefault(g, Set.of()))));
            return out;
        }
        @Override public Set<String> existing(Target kind, Collection<String> ids) {
            calls.add("exists:" + kind);
            Set<String> all = switch (kind) {
                case USER -> users;
                case GROUP -> groups;
                case ROLE -> roles;
            };
            Set<String> out = new LinkedHashSet<>(ids);
            out.retainAll(all);
            return out;
        }
        @Override public boolean currentUserIsSysadmin() { return sysadminUser; }
    };

    /** 메모리 DB → 그래프(사용·유효 기간 모두 열림). */
    private final PermGraphLoader loader = new PermGraphLoader() {
        @Override public PermGraph loadForUsers(Set<String> ids) { return loadAll(); }
        @Override public PermGraph loadAll() {
            calls.add("loadAll");
            Map<String, Set<String>> ug = new LinkedHashMap<>();
            userGroups.forEach((k, v) -> ug.put(k, new LinkedHashSet<>(v)));
            Map<String, Set<String>> gr = new LinkedHashMap<>();
            groupRoles.forEach((k, v) -> gr.put(k, new LinkedHashSet<>(v)));
            Map<String, RoleMeta> rm = new LinkedHashMap<>();
            roles.forEach(r -> rm.put(r, new RoleMeta(r, "Y", null, null)));
            Map<String, GroupMeta> gm = new LinkedHashMap<>();
            groups.forEach(g -> gm.put(g, new GroupMeta(g, groupRows.containsKey(g) ? groupRows.get(g).useTp() : "Y", null, null)));
            Map<String, Map<String, RolePerm>> rp = new LinkedHashMap<>();
            rolePerms.forEach((pk, v) -> {
                String[] ro = pk.split("\\|");
                rp.computeIfAbsent(ro[0], k -> new LinkedHashMap<>()).put(ro[1],
                        new RolePerm(ro[0], ro[1], PermTokens.parse(v[0]), PermTokens.parse(v[1]), PermTokens.parse(aiOf(v)), v[2]));
            });
            // 팀 소속 = 종료가 없거나 오늘 이후인 줄(로더의 살아 있음 판정 흉내)
            Map<String, List<PermGraph.TeamLink>> ut = new LinkedHashMap<>();
            LocalDate today = LocalDate.now(ZoneId.of("Asia/Seoul"));
            teamRows.values().forEach(t -> {
                if (t.end() == null || !t.end().toLocalDate().isBefore(today)) {
                    ut.computeIfAbsent(t.userId(), k -> new ArrayList<>())
                            .add(new PermGraph.TeamLink(t.userTeamId(), t.deptCd(), t.teamTp(), t.start(), t.end()));
                }
            });
            Map<String, Set<String>> dg = new LinkedHashMap<>();
            deptGroups.forEach((k, v) -> dg.put(k, new LinkedHashSet<>(v)));
            lastLoaded = PermGraph.of(ug, ut, dg, gr, rm, gm, new LinkedHashMap<>(objects), rp, List.of());
            return lastLoaded;
        }
    };

    /** 마지막으로 loadAll 이 돌려준 그래프. */
    private PermGraph lastLoaded;

    private PermDraftFingerprint fp;
    private PermApplyService svc;

    /** 활성이 아닌 사람(SYSADMIN 사슬이 있어도 보유자에서 뺀다 — 기간 지난 계정 흉내). */
    private final Set<String> inactiveUsers = new TreeSet<>();

    /** 메모리 DB 의 SYSADMIN 보유자 판정(잠금·flush 없음) — 운영 SysadminGuard 의 SQL 판정을 흉내 낸다. */
    private final SysadminGuard guard = new SysadminGuard(provider(SecurityIdentity.class, identity), CLOCK) {
        @Override protected int lockSysadminRows() { return 1; }
        @Override protected void flush() { }
        @Override protected java.util.NavigableMap<LocalDate, Boolean> emptyTimeline() { return new java.util.TreeMap<>(); }
        @Override public Set<String> activeHolders() {
            Set<String> out = new TreeSet<>();
            userGroups.forEach((u, gs) -> {
                if (inactiveUsers.contains(u)) return;
                for (String g : gs) {
                    if (groupRows.containsKey(g) && !"Y".equals(groupRows.get(g).useTp())) continue; // 사용 안 함 그룹
                    if (groupRoles.getOrDefault(g, Set.of()).contains("SYSADMIN")) out.add(u);
                }
            });
            return out;
        }
        @Override public Set<String> holdersOn(LocalDate day) {
            Set<String> out = activeHolders();
            out.removeIf(u -> userGroups.get(u).stream()
                    .filter(g -> groupRoles.getOrDefault(g, Set.of()).contains("SYSADMIN"))
                    .allMatch(g -> {
                        UserGroupPeriod p = periods.get(u + "|" + g);
                        return p != null && !UserGroupPeriod.active(p.start(), p.end(), day.atStartOfDay());
                    }));
            return out;
        }
    };

    private static <T> ObjectProvider<T> provider(Class<T> type, T bean) {
        DefaultListableBeanFactory bf = new DefaultListableBeanFactory();
        if (bean != null) bf.registerSingleton("b", bean);
        return bf.getBeanProvider(type);
    }

    private PermApplyService service(PermGraphLoader l) {
        return service(l, events::add);
    }

    private PermApplyService service(PermGraphLoader l, org.springframework.context.ApplicationEventPublisher publisher) {
        PermApplyService s = new PermApplyService(drafts, store, new PermChangeValidator(lookup, teamLookup), fp,
                provider(PermGraphLoader.class, l), provider(PermResolver.class, new DefaultPermResolver(CLOCK)),
                provider(ImpactCalculator.class, new DefaultImpactCalculator(CLOCK)), identity, publisher, CLOCK, guard);
        s.simCheck = (g, c) -> {
            calls.add("simCheck");
            simGraphs.add(g);
            return simResult != null ? simResult : RoleSimilarity.checkDraft(g, c);
        };
        return s;
    }

    /** 비슷함 판정 대체. null(기본) = 실제 core. */
    private List<RoleSimilarity.Check> simResult = null;
    private final List<PermGraph> simGraphs = new ArrayList<>();

    private static RoleSimilarity.Check simCheck(String role, RoleSimilarity.Verdict v, String reason, String sim, double same) {
        return new RoleSimilarity.Check(role, v, reason,
                new RoleSimilarity.Pair(role, sim, same, same, same, same, 10, 1, 0), null);
    }

    @BeforeEach
    void setUp() {
        objects.put("O1", new ObjMeta("O1", "mcm", "Y", List.of("find", "save", "delete"), List.of("pop1"), null, null));
        objects.put("O2", new ObjMeta("O2", "mcm", "Y", List.of("find", "save"), List.of(), null, null));
        userGroups.put("u1", new TreeSet<>(Set.of("G1")));
        userGroups.put("u2", new TreeSet<>(Set.of("G1")));
        userGroups.put("u3", new TreeSet<>(Set.of("G2")));
        groupRoles.put("G1", new TreeSet<>(Set.of("R1")));
        groupRoles.put("G2", new TreeSet<>(Set.of("R2")));
        rolePerms.put("R1|O1", new String[]{"find,save", null, "D1"});
        rolePerms.put("R2|O2", new String[]{"find", null, null});
        fp = new PermDraftFingerprint(scopeRows);
        svc = service(loader);
    }

    // ────────────────────────────────────────────────────────────────
    // 도우미
    // ────────────────────────────────────────────────────────────────

    /** saveDraft 와 같은 모양으로 초안을 둔다(기준 지문 = 지금 값). 검사는 하지 않는다 — 저장 뒤 상태가 바뀐 경우를 흉내 낸다. */
    private void draft(PermChange... changes) throws Exception {
        List<PermChange> list = List.of(changes);
        SecPermDraft d = new SecPermDraft(user);
        d.setDraftJson(JSON.writeValueAsString(list));
        d.setBaseFpJson(PermDraftFingerprint.toJson(fp.extend(Map.of(), PermDraftFingerprint.scopeKeys(list))));
        d.setChangeCnt(list.size());
        draftRows.put(user, d);
    }

    private static CommPermBenchApplyRequest req(String confirmLoss, String memo) {
        CommPermBenchApplyRequest r = new CommPermBenchApplyRequest();
        r.setConfirmLoss(confirmLoss);
        r.setMemo(memo);
        return r;
    }

    private static PermChange upd(String role, String obj, String btn, String popup) {
        return PermChange.roleObj(role, obj, PermChange.UPD, btn, popup);
    }

    private static PermChange link(String tp, String k1, String k2, String op) {
        return PermChange.link(tp, k1, k2, op);
    }

    private void assertNothingWritten() {
        assertThat(calls).doesNotContain("write", "history", "deleteDraft");
        assertThat(hisRows).isEmpty();
        assertThat(events).isEmpty();
        assertThat(draftRows).containsKey(user);
    }

    private static String code(Throwable t) {
        return t.getMessage().substring(0, t.getMessage().indexOf(':'));
    }

    // ────────────────────────────────────────────────────────────────
    // 성공
    // ────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("성공: ROLE_OBJ UPD — DATA_PERM 유지, 이력 머리·줄, 초안 삭제, 결과 한 줄, roleIds = KEY1")
    void applyRoleObjUpd() throws Exception {
        draft(upd("R1", "O1", "find,delete", ""));
        List<Map<String, Object>> out = svc.apply(req("Y", "  분기 정리  "));

        assertThat(rolePerms.get("R1|O1")).containsExactly("find,delete", null, "D1", "find,delete");
        assertThat(out).hasSize(1);
        assertThat((String) out.get(0).get("APPLY_ID")).matches("PA20261127100203456\\d{3}");
        assertThat(out.get(0)).containsEntry("CHANGE_CNT", 1);

        SecPermHis h = hisRows.get(0);
        assertThat(h.getApplyId()).isEqualTo(out.get(0).get("APPLY_ID"));
        assertThat(h.getApplyUserId()).isEqualTo("admin1");
        assertThat(h.getApplyAt()).isEqualTo(LocalDateTime.of(2026, 11, 27, 10, 2, 3, 456_000_000));
        assertThat(h.getChangeCnt()).isEqualTo(1);
        assertThat(h.getGainUserCnt()).isEqualTo(2); // u1·u2 가 delete 를 얻고
        assertThat(h.getLoseUserCnt()).isEqualTo(2); // save 를 잃는다
        assertThat(h.getApplyMemo()).isEqualTo("분기 정리");

        assertThat(dtlRows).singleElement().satisfies(d -> {
            assertThat(d.getApplyId()).isEqualTo(h.getApplyId());
            assertThat(d.getSeqNo()).isEqualTo(1);
            assertThat(d.getTargetTp()).isEqualTo("ROLE_OBJ");
            assertThat(d.getKey1()).isEqualTo("R1");
            assertThat(d.getKey2()).isEqualTo("O1");
            assertThat(d.getOpTp()).isEqualTo("UPD");
            assertThat(d.getBeforeVal()).isEqualTo("BTN=find,save|POPUP=|AI=find,save");
            assertThat(d.getAfterVal()).isEqualTo("BTN=find,delete|POPUP=|AI=find,delete");
        });
        assertThat(draftRows).doesNotContainKey("admin1");
        assertThat(events).singleElement().isInstanceOfSatisfying(RoleChangedEvent.class,
                e -> assertThat(e.getRoleIds()).containsExactly("R1"));
    }

    @Test
    @DisplayName("순서: 초안 잠금 → 범위 잠금(그룹·역할·사람 정렬) → 존재 확인 → 그래프 → 쓰기 → 이력 → 초안 삭제 → flush")
    void order() throws Exception {
        draft(link(PermChange.USER_GRP, "u3", "G1", PermChange.ADD), upd("R2", "O2", "find,save", ""),
                link(PermChange.GRP_ROLE, "G2", "R1", PermChange.ADD));
        svc.apply(req("N", null));

        assertThat(calls.get(0)).isEqualTo("lockDraft:admin1");
        assertThat(calls.get(1)).isEqualTo("lockScopes:group:G1,group:G2,object:O2,role:R1,role:R2,user:u3");
        int firstExists = calls.indexOf("exists:USER");
        int load = calls.indexOf("loadAll");
        int write = calls.indexOf("write");
        int history = calls.indexOf("history");
        int del = calls.indexOf("deleteDraft");
        int flush = calls.lastIndexOf("flush");
        assertThat(firstExists).isGreaterThan(1);
        assertThat(load).isGreaterThan(firstExists);
        assertThat(write).isGreaterThan(load);
        assertThat(history).isGreaterThan(calls.lastIndexOf("write"));
        assertThat(del).isGreaterThan(history);
        assertThat(flush).isGreaterThan(del);
    }

    @Test
    @DisplayName("USER_GRP·GRP_ROLE 이력 값 = N→Y·Y→N, roleIds = GRP_ROLE KEY2 ∪ USER_GRP 그룹의 역할(전·후)")
    void links() throws Exception {
        groups.add("G3");
        draft(link(PermChange.USER_GRP, "u3", "G1", PermChange.ADD),
                link(PermChange.GRP_ROLE, "G2", "R2", PermChange.DEL),
                link(PermChange.USER_GRP, "u1", "G3", PermChange.ADD),
                link(PermChange.GRP_ROLE, "G3", "R2", PermChange.ADD));
        svc.apply(req("Y", null)); // u3 이 R2(O2 find)를 잃는다

        assertThat(userGroups.get("u3")).containsExactlyInAnyOrder("G1", "G2");
        assertThat(groupRoles.get("G2")).isEmpty();
        assertThat(dtlRows).extracting(SecPermHisDtl::getSeqNo, SecPermHisDtl::getTargetTp, SecPermHisDtl::getKey1,
                SecPermHisDtl::getKey2, SecPermHisDtl::getOpTp, SecPermHisDtl::getBeforeVal, SecPermHisDtl::getAfterVal)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple(1, "USER_GRP", "u3", "G1", "ADD", "N", "Y"),
                        org.assertj.core.groups.Tuple.tuple(2, "USER_GRP", "u1", "G3", "ADD", "N", "Y"), // 종류 순으로 쓴다
                        org.assertj.core.groups.Tuple.tuple(3, "GRP_ROLE", "G2", "R2", "DEL", "Y", "N"),
                        org.assertj.core.groups.Tuple.tuple(4, "GRP_ROLE", "G3", "R2", "ADD", "N", "Y"));
        // G1 의 역할 R1(USER_GRP), G2 에서 뺀 R2(GRP_ROLE), G3 는 전에는 역할이 없고 후에 R2(USER_GRP after)
        assertThat(((RoleChangedEvent) events.get(0)).getRoleIds()).containsExactlyInAnyOrder("R1", "R2");
    }

    @Test
    @DisplayName("ROLE_OBJ: 없는 행 ADD = 넣기(이력 ADD, 전 null), 있는 행 DEL = 지우기(이력 DEL, 후 null)")
    void roleObjAddDel() throws Exception {
        draft(PermChange.roleObj("R2", "O1", PermChange.ADD, "save,find", "pop1"),
                PermChange.roleObj("R1", "O1", PermChange.DEL, null, null));
        svc.apply(req("Y", null));

        assertThat(rolePerms.get("R2|O1")).containsExactly("save,find", "pop1", null, "save,find,pop1");
        assertThat(rolePerms).doesNotContainKey("R1|O1");
        assertThat(dtlRows).extracting(SecPermHisDtl::getOpTp, SecPermHisDtl::getBeforeVal, SecPermHisDtl::getAfterVal)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("ADD", null, "BTN=save,find|POPUP=pop1|AI=save,find,pop1"),
                        org.assertj.core.groups.Tuple.tuple("DEL", "BTN=find,save|POPUP=|AI=find,save", null));
        assertThat(((RoleChangedEvent) events.get(0)).getRoleIds()).containsExactly("R1", "R2");
    }

    @Test
    @DisplayName("ROLE_OBJ ADD 인데 행이 이미 있고 값이 다르면 = BTN·POPUP 갱신(DATA 유지), 이력 OP_TP 는 실제로 한 일 UPD")
    void roleObjAddOnExisting() throws Exception {
        draft(PermChange.roleObj("R1", "O1", PermChange.ADD, "find,save,delete", ""));
        svc.apply(req("N", null));
        assertThat(rolePerms.get("R1|O1")).containsExactly("find,save,delete", null, "D1", "find,save,delete");
        assertThat(dtlRows).singleElement().extracting(SecPermHisDtl::getOpTp).isEqualTo("UPD");
    }

    @Test
    @DisplayName("AI_PERM(D48): attrs aiPerm 이 AI 칸에 쓰이고 줄 밖 값은 버림, 빈 글 = NULL, 이력 값에 |AI=")
    void roleObjAiPerm() throws Exception {
        draft(new PermChange(PermChange.ROLE_OBJ, "R2", "O1", PermChange.ADD, "find,save", "pop1",
                        Map.of(PermChange.ATTR_AI_PERM, "save,delete,pop1")),   // delete = 그 줄 BTN 밖
                new PermChange(PermChange.ROLE_OBJ, "R2", "O2", PermChange.UPD, "find", "",
                        Map.of(PermChange.ATTR_AI_PERM, "")));
        simResult = List.of(); // 비슷함 점검은 다른 시험이 본다
        svc.apply(req("Y", null));

        assertThat(rolePerms.get("R2|O1")).containsExactly("find,save", "pop1", null, "save,pop1");
        assertThat(rolePerms.get("R2|O2")).containsExactly("find", null, null, null);
        assertThat(dtlRows).extracting(d -> d.getKey2() + "/" + d.getOpTp() + "/" + d.getBeforeVal() + "/" + d.getAfterVal())
                .containsExactly("O1/ADD/null/BTN=find,save|POPUP=pop1|AI=save,pop1",
                        "O2/UPD/BTN=find|POPUP=|AI=find/BTN=find|POPUP=|AI=");
    }

    @Test
    @DisplayName("AI_PERM: BTN·POPUP 이 같아도 AI 만 바뀌면 UPD(이력 남음), attrs 없으면 처음 값 BTN ∪ POPUP 으로 되돌림")
    void roleObjAiOnlyChange() throws Exception {
        rolePerms.put("R1|O1", new String[]{"find,save", null, "D1", "find"});
        draft(upd("R1", "O1", "find,save", ""));                      // AI 칸 없음 = 처음 값
        svc.apply(req("Y", null));
        assertThat(rolePerms.get("R1|O1")).containsExactly("find,save", null, "D1", "find,save");
        assertThat(dtlRows).singleElement().satisfies(d -> {
            assertThat(d.getOpTp()).isEqualTo("UPD");
            assertThat(d.getBeforeVal()).isEqualTo("BTN=find,save|POPUP=|AI=find");
            assertThat(d.getAfterVal()).isEqualTo("BTN=find,save|POPUP=|AI=find,save");
        });

        dtlRows.clear();
        draft(new PermChange(PermChange.ROLE_OBJ, "R1", "O1", PermChange.UPD, "find,save", "",
                Map.of(PermChange.ATTR_AI_PERM, "save,find")));               // 같은 집합 = no-op
        svc.apply(req("Y", null));
        assertThat(dtlRows).isEmpty();
    }

    @Test
    @DisplayName("no-op(이미 있는 ADD·없는 DEL·같은 값 UPD) = 쓰기·이력 줄 없음, 머리는 CHANGE_CNT 0 으로 남고 초안 삭제, 이벤트 없음")
    void noOps() throws Exception {
        draft(link(PermChange.USER_GRP, "u1", "G1", PermChange.ADD),
                link(PermChange.USER_GRP, "u3", "G1", PermChange.DEL),
                link(PermChange.GRP_ROLE, "G1", "R2", PermChange.DEL),
                upd("R1", "O1", "save,find", ""), // 순서만 다른 같은 값
                PermChange.roleObj("R2", "O1", PermChange.DEL, null, null));
        List<Map<String, Object>> out = svc.apply(req("N", null));

        assertThat(calls).doesNotContain("write");
        assertThat(dtlRows).isEmpty();
        assertThat(hisRows).singleElement().satisfies(h -> {
            assertThat(h.getChangeCnt()).isZero();
            assertThat(h.getLoseUserCnt()).isZero();
        });
        assertThat(out.get(0)).containsEntry("CHANGE_CNT", 0);
        assertThat(draftRows).isEmpty();
        assertThat(events).isEmpty();
        assertThat(rolePerms.get("R1|O1")).containsExactly("find,save", null, "D1");
    }

    // ────────────────────────────────────────────────────────────────
    // 실패 — 모두 쓰기 없음·초안 유지
    // ────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("V-005: 초안 없음·빈 초안 = VALIDATION_ERROR")
    void noDraft() throws Exception {
        assertThatThrownBy(() -> svc.apply(req("Y", null))).isInstanceOf(BusinessException.class)
                .hasMessage("VALIDATION_ERROR: 적용할 초안이 없습니다.");
        draft();
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessageStartingWith("VALIDATION_ERROR: ");
        assertThat(hisRows).isEmpty();
    }

    @Test
    @DisplayName("V-006: 메모 1,001자 = VALIDATION_ERROR, 1,000자는 통과")
    void memoLength() throws Exception {
        draft(upd("R2", "O2", "find,save", ""));
        assertThatThrownBy(() -> svc.apply(req("Y", "가".repeat(1001))))
                .hasMessage("VALIDATION_ERROR: 메모는 1,000자 이하로 입력하세요.");
        assertNothingWritten();
        svc.apply(req("Y", "가".repeat(1000)));
        assertThat(hisRows.get(0).getApplyMemo()).hasSize(1000);
    }

    @Test
    @DisplayName("XV-002: 저장 뒤 다른 경로가 범위를 바꾸면 PERM_CONFLICT: 충돌 범위 키(정렬)")
    void conflict() throws Exception {
        draft(upd("R1", "O1", "find", ""), link(PermChange.USER_GRP, "u3", "G1", PermChange.ADD),
                link(PermChange.GRP_ROLE, "G2", "R1", PermChange.ADD));
        rolePerms.put("R1|O1", new String[]{"find,save,delete", null, "D1"}); // 옛 화면이 바꿈
        userGroups.get("u3").add("G1");                                    // 다른 관리자가 적용
        assertThatThrownBy(() -> svc.apply(req("Y", null))).isInstanceOf(BusinessException.class)
                .hasMessage("PERM_CONFLICT: role:R1,user:u3");
        assertNothingWritten();
    }

    @Test
    @DisplayName("유사 BLOCK = PERM_SIM_SAME: 역할=비슷한 역할(정렬), 잃는 사람 확인보다 먼저, 쓰기 없음, 그래프 한 번")
    void simBlock() throws Exception {
        draft(upd("R1", "O1", "find", ""));
        simResult = List.of(simCheck("R1", RoleSimilarity.Verdict.BLOCK, "SAME", "R2", 100.0),
                simCheck("R0", RoleSimilarity.Verdict.BLOCK, "SAME", "R9", 100.0));
        assertThatThrownBy(() -> svc.apply(req("N", null))).isInstanceOf(BusinessException.class)
                .hasMessage("PERM_SIM_SAME: R0=R9,R1=R2");
        assertThat(calls.stream().filter("loadAll"::equals)).hasSize(1);
        assertThat(calls.indexOf("simCheck")).isGreaterThan(calls.indexOf("loadAll"));
        int lockAt = -1;
        for (int i = 0; i < calls.size(); i++) if (calls.get(i).startsWith("lockScopes:")) lockAt = i;
        assertThat(lockAt).isNotNegative();
        assertThat(calls.indexOf("loadAll")).isGreaterThan(lockAt);
        assertThat(simGraphs).singleElement().isSameAs(lastLoaded);
        assertNothingWritten();

        // BLOCK 과 WARN 이 같이 있으면 BLOCK
        simResult = List.of(simCheck("R1", RoleSimilarity.Verdict.BLOCK, "SAME", "R2", 100.0),
                simCheck("R3", RoleSimilarity.Verdict.WARN, "NEAR", "R2", 91.0));
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessage("PERM_SIM_SAME: R1=R2");
    }

    @Test
    @DisplayName("유사 WARN: 사유 5자 미만 = PERM_SIM_REASON, 5자 이상 = 메모 앞 [유사] …, 합계 1,000자 초과 = VALIDATION_ERROR")
    void simWarnReason() throws Exception {
        draft(upd("R2", "O2", "find,save", ""));
        simResult = List.of(simCheck("R2", RoleSimilarity.Verdict.WARN, "NEAR", "R1", 92.0));
        assertThatThrownBy(() -> svc.apply(req("Y", "메모"))).hasMessage("PERM_SIM_REASON: R2");
        CommPermBenchApplyRequest shortReason = req("Y", "메모");
        shortReason.setSimReason(" 짧은사 ");
        assertThatThrownBy(() -> svc.apply(shortReason)).hasMessage("PERM_SIM_REASON: R2");
        CommPermBenchApplyRequest tooLong = req("Y", "가".repeat(990));
        tooLong.setSimReason("현장 요청 분리");
        assertThatThrownBy(() -> svc.apply(tooLong)).hasMessageStartingWith("VALIDATION_ERROR: ");
        assertNothingWritten();

        CommPermBenchApplyRequest ok = req("Y", "분기 정리");
        ok.setSimReason("현장 요청 분리");
        svc.apply(ok);
        assertThat(hisRows.get(0).getApplyMemo()).isEqualTo("[유사] R2≈R1 92.0% · 사유: 현장 요청 분리 · 메모: 분기 정리");
    }

    @Test
    @DisplayName("유사 WARN 사유 부족이 잃는 사람 확인보다 먼저, PLUS·여러 WARN 메모 = 기준 역할·포함률, 역할 순")
    void simWarnOrderAndPlus() throws Exception {
        draft(upd("R1", "O1", "find", ""));   // u1·u2 가 save 를 잃는다
        simResult = List.of(
                new RoleSimilarity.Check("R1", RoleSimilarity.Verdict.WARN, "PLUS",
                        new RoleSimilarity.Pair("R1", "R9", 60.0, 70.0, 60.0, 100.0, 6, 4, 0),
                        new RoleSimilarity.Plus("R1", "R2", 97.5, List.of("O2"), List.of())),
                simCheck("R0", RoleSimilarity.Verdict.WARN, "NEAR", "R2", 90.0));
        assertThatThrownBy(() -> svc.apply(req("N", null))).hasMessage("PERM_SIM_REASON: R0,R1");
        CommPermBenchApplyRequest r = req("Y", null);
        r.setSimReason("현장 요청 분리");
        svc.apply(r);
        assertThat(hisRows.get(0).getApplyMemo()).isEqualTo("[유사] R0≈R2 90.0%, R1≈R2 97.5% · 사유: 현장 요청 분리");
    }

    @Test
    @DisplayName("유사 OK = 사유 없이 적용, 메모 그대로(사유는 버린다)")
    void simOk() throws Exception {
        draft(upd("R2", "O2", "find,save", ""));
        simResult = List.of(new RoleSimilarity.Check("R2", RoleSimilarity.Verdict.OK, "NONE", null, null));
        CommPermBenchApplyRequest r = req("Y", "분기 정리");
        r.setSimReason("쓰지 않는 사유");
        svc.apply(r);
        assertThat(hisRows.get(0).getApplyMemo()).isEqualTo("분기 정리");
        assertThat(calls).contains("simCheck");
    }

    @Test
    @DisplayName("역할이 여러 폴더 화면을 가져도 사유를 묻지 않는다(폴더 규칙은 운영 참고 — 2026-12-01 사용자 결정)")
    void multiFolderNoReason() throws Exception {
        draft(PermChange.roleObj("R1", "O2", PermChange.ADD, "find", ""));
        simResult = List.of();
        svc.apply(req("Y", "메모"));
        assertThat(hisRows.get(0).getApplyMemo()).isEqualTo("메모");
    }

    @Test
    @DisplayName("유사 경고와 같은 권한 그룹이 함께면 사유 하나로 [유사] … · [예외] G=H · 사유: …")
    void similarAndSameGroupMemo() {
        assertThat(PermApplyService.simMemo(List.of(simCheck("R2", RoleSimilarity.Verdict.WARN, "NEAR", "R1", 92.0)),
                Map.of("GN", "GN=G1"), "현장 요청 분리", null))
                .isEqualTo("[유사] R2≈R1 92.0% · [예외] GN=G1 · 사유: 현장 요청 분리");
        assertThatThrownBy(() -> PermApplyService.simMemo(List.of(), Map.of("GN", "GN=G1"), "짧음", null))
                .hasMessage("PERM_SIM_REASON: GN");
    }

    @Test
    @DisplayName("예외(권한이 같은 새 그룹): 사유 없으면 PERM_SIM_REASON 이고 쓰기 없음, 사유를 넣으면 메모 앞 [예외] 새=기존")
    void sameGroupException() throws Exception {
        draft(new PermChange(PermChange.ROLEGROUP, "G9", "", PermChange.ADD, null, null, Map.of("roleGroupNm", "새 그룹")),
                link(PermChange.GRP_ROLE, "G9", "R1", PermChange.ADD));
        simResult = List.of();
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessage("PERM_SIM_REASON: G9");
        assertNothingWritten();
        CommPermBenchApplyRequest r = req("Y", null);
        r.setSimReason("담당 조직을 나눔");
        svc.apply(r);
        assertThat(hisRows.get(0).getApplyMemo()).isEqualTo("[예외] G9=G1 · 사유: 담당 조직을 나눔");
    }

    @Test
    @DisplayName("XV-001: 잃는 사람이 있고 confirmLoss≠Y 이면 PERM_NEED_CONFIRM: {잃는 사람 수}")
    void needConfirm() throws Exception {
        draft(upd("R1", "O1", "find", ""));
        assertThatThrownBy(() -> svc.apply(req("N", null))).hasMessage("PERM_NEED_CONFIRM: 2");
        assertThatThrownBy(() -> svc.apply(req(null, null))).hasMessage("PERM_NEED_CONFIRM: 2");
        assertNothingWritten();
        svc.apply(req("y", null)); // 대소문자 무시
        assertThat(rolePerms.get("R1|O1")[0]).isEqualTo("find");
    }

    @Test
    @DisplayName("V-001: 저장 뒤 BTN 이 빈 ROLE_OBJ = PERM_EMPTY_BTN")
    void emptyBtn() throws Exception {
        draft(upd("R1", "O1", "", "pop1"));
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessage("PERM_EMPTY_BTN: R1/O1");
        assertNothingWritten();
    }

    @Test
    @DisplayName("V-002: 저장 뒤 오브젝트 허용 값이 줄면 PERM_NOT_IN_OBJ — 잠근 뒤 지금 오브젝트로 판정")
    void notInObj() throws Exception {
        draft(upd("R1", "O1", "find,delete", ""));
        objects.put("O1", new ObjMeta("O1", "mcm", "Y", List.of("find", "save"), List.of("pop1"), null, null));
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessage("PERM_NOT_IN_OBJ: R1/O1/delete");
        assertNothingWritten();
    }

    @Test
    @DisplayName("XV-003: 저장 뒤 대상이 사라지면 NOT_FOUND — 범위 잠금 뒤에 판정")
    void targetGone() throws Exception {
        draft(link(PermChange.USER_GRP, "u3", "G1", PermChange.ADD));
        users.remove("u3");
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessage("NOT_FOUND: 변경 대상이 없습니다: user:u3");
        assertThat(calls.indexOf("lockScopes:group:G1,user:u3")).isLessThan(calls.indexOf("exists:USER"));
        assertNothingWritten();
    }

    @Test
    @DisplayName("V-008·V-003: 중복 변경 = PERM_BAD_VALUE, SYSADMIN 퍼미션 편집 = PERM_FORBIDDEN")
    void badValueAndForbidden() throws Exception {
        draft(upd("R1", "O1", "find", ""), upd("R1", "O1", "save", ""));
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessageStartingWith("PERM_BAD_VALUE: ");
        draft(upd("SYSADMIN", "O1", "find", ""));
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessageStartingWith("PERM_FORBIDDEN: ");
        assertNothingWritten();
    }

    @Test
    @DisplayName("BTN 1,000자 초과 = PERM_BAD_VALUE(DB 오류 대신)")
    void btnTooLong() throws Exception {
        StringBuilder sb = new StringBuilder();
        List<String> codes = new ArrayList<>();
        for (int i = 0; sb.length() <= 1000; i++) {
            String c = "c" + i;
            codes.add(c);
            sb.append(c).append(',');
        }
        objects.put("O1", new ObjMeta("O1", "mcm", "Y", codes, List.of(), null, null));
        draft(upd("R1", "O1", String.join(",", codes), ""));
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessageStartingWith("PERM_BAD_VALUE: 버튼·팝업 값은 1,000자");
        assertNothingWritten();
    }

    @Test
    @DisplayName("로그인 없음 = PERM_NO_USER, 그래프 로더 빈 없음 = PERM_NOT_READY(쓰기 없음)")
    void noUserNotReady() throws Exception {
        draft(upd("R2", "O2", "find,save", ""));
        assertThatThrownBy(() -> service(null).apply(req("Y", null))).hasMessageStartingWith("PERM_NOT_READY: ");
        assertNothingWritten();
        user = null;
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessageStartingWith("PERM_NO_USER: ");
    }

    // ────────────────────────────────────────────────────────────────
    // 이벤트 시점·값 형식
    // ────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("트랜잭션 동기화가 켜져 있으면 RoleChangedEvent 는 afterCommit 에서만 발행된다(롤백이면 없음)")
    void eventAfterCommit() throws Exception {
        draft(upd("R2", "O2", "find,save", ""));
        TransactionSynchronizationManager.initSynchronization();
        try {
            svc.apply(req("N", null));
            assertThat(events).isEmpty();
            List<TransactionSynchronization> syncs = TransactionSynchronizationManager.getSynchronizations();
            assertThat(syncs).hasSize(1);
            syncs.forEach(s -> s.afterCompletion(TransactionSynchronization.STATUS_ROLLED_BACK));
            assertThat(events).isEmpty();
            syncs.forEach(TransactionSynchronization::afterCommit);
            assertThat(events).singleElement().isInstanceOfSatisfying(RoleChangedEvent.class,
                    e -> assertThat(e.getRoleIds()).containsExactly("R2"));
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    @DisplayName("ROLE_OBJ 이력 값: 정리된 목록, 2,000자 넘으면 자름, APPLY_ID 는 이미 있으면 다음 일련")
    void formats() throws Exception {
        assertThat(PermApplyService.permVal(" a , b,a", null, "b")).isEqualTo("BTN=a,b|POPUP=|AI=b");
        assertThat(PermApplyService.permVal("a", null, null)).isEqualTo("BTN=a|POPUP=|AI=");
        String v = PermApplyService.permVal("x".repeat(1000), "y".repeat(1000), null);
        assertThat(v).hasSize(2000).endsWith("…");

        LocalDateTime at = LocalDateTime.of(2026, 11, 27, 10, 2, 3, 456_000_000);
        String first = svc.newApplyId(at);
        assertThat(first).hasSize(22).startsWith("PA20261127100203456");
        SecPermHis h = new SecPermHis();
        h.setApplyId(first);
        hisRows.add(h);
        String second = svc.newApplyId(at);
        assertThat(second).isNotEqualTo(first).hasSize(22);
    }

    // ────────────────────────────────────────────────────────────────
    // 리뷰 반영(M1·S1·S3·S5·N1·N4)
    // ────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("S5: 변경의 범위가 기준 지문에 없으면 PERM_DRAFT_CORRUPT(키 목록) — 잠그기 전에 거절")
    void unbasedScope() throws Exception {
        draft(upd("R1", "O1", "find", ""), link(PermChange.USER_GRP, "u3", "G1", PermChange.ADD));
        draftRows.get(user).setBaseFpJson(PermDraftFingerprint.toJson(Map.of("user:u3", "x")));
        assertThatThrownBy(() -> svc.apply(req("Y", null)))
                .hasMessageStartingWith("PERM_DRAFT_CORRUPT: 기준 지문에 없는 범위가 있습니다 (role:R1)");
        assertThat(calls).noneMatch(c -> c.startsWith("lockScopes"));
        assertNothingWritten();
    }

    @Test
    @DisplayName("M1: 잠금 전용 키(USER_GRP group:KEY2·GRP_ROLE role:KEY2·ROLE_OBJ ADD·UPD object:KEY2)를 잠그되 지문 비교에는 쓰지 않는다")
    void lockOnlyKeys() throws Exception {
        assertThat(PermApplyService.lockOnlyKeys(List.of(
                link(PermChange.USER_GRP, "u1", "G9", PermChange.DEL),
                link(PermChange.GRP_ROLE, "G1", "R9", PermChange.ADD),
                upd("R1", "O9", "find", ""),
                PermChange.roleObj("R1", "O8", PermChange.DEL, null, null))))
                .containsExactly("group:G9", "object:O9", "role:R9");

        // 저장 뒤 G1 의 역할이 바뀌어도(group:G1 은 잠금 전용) 충돌이 아니다
        draft(link(PermChange.USER_GRP, "u3", "G1", PermChange.ADD));
        groupRoles.get("G1").add("R2");
        svc.apply(req("N", null));
        assertThat(calls).contains("lockScopes:group:G1,user:u3");
        assertThat(userGroups.get("u3")).contains("G1");
    }

    @Test
    @DisplayName("M1: 저장 뒤 다른 관리자가 그룹에 SYSADMIN 을 붙였으면(잠금으로 기다린 뒤 보이는 상태) 그 그룹에 사람 넣기 = PERM_FORBIDDEN")
    void sysadminAddedMeanwhile() throws Exception {
        draft(link(PermChange.USER_GRP, "u3", "G1", PermChange.ADD));
        groupRoles.get("G1").add("SYSADMIN");
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessageStartingWith("PERM_FORBIDDEN: G1 ");
        assertNothingWritten();
    }

    @Test
    @DisplayName("c5 c: 본인(admin1)의 마지막 SYSADMIN 그룹 해제 = PERM_SELF_LOCKOUT, 아무것도 안 쓰고 초안 남음")
    void selfSysadminRemoval_rejected() throws Exception {
        groupRoles.put("G9", new TreeSet<>(Set.of("SYSADMIN")));
        userGroups.put("admin1", new TreeSet<>(Set.of("G9")));
        userGroups.get("u3").add("G9"); // 다른 보유자가 있어도 본인 해제는 막는다
        sysadminUser = true;
        draft(link(PermChange.USER_GRP, "admin1", "G9", PermChange.DEL));

        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessageStartingWith("PERM_SELF_LOCKOUT: ");
        assertThat(hisRows).isEmpty();
        assertThat(events).isEmpty();
        assertThat(draftRows).containsKey(user);
    }

    @Test
    @DisplayName("c5 c: 적용 뒤 활성 SYSADMIN 보유자 0명 = PERM_LAST_SYSADMIN, 이력·이벤트 없음, 초안 남음")
    void lastSysadminRemoval_rejected() throws Exception {
        groupRoles.put("G9", new TreeSet<>(Set.of("SYSADMIN")));
        userGroups.put("admin1", new TreeSet<>(Set.of("G9")));
        inactiveUsers.add("admin1"); // 본인은 사슬만 있고 활성 보유자는 아니다
        userGroups.get("u3").add("G9");
        sysadminUser = true;
        draft(link(PermChange.USER_GRP, "u3", "G9", PermChange.DEL));

        assertThatThrownBy(() -> svc.apply(req("Y", null)))
                .hasMessageStartingWith("PERM_LAST_SYSADMIN: ").satisfies(e -> assertThat(e.getMessage()).doesNotContain("u3"));
        assertThat(hisRows).isEmpty();
        assertThat(events).isEmpty();
        assertThat(draftRows).containsKey(user);
    }

    @Test
    @DisplayName("c5 c: 다른 보유자가 남으면 SYSADMIN 그룹 해제 적용됨")
    void sysadminRemoval_othersRemain_applied() throws Exception {
        groupRoles.put("G9", new TreeSet<>(Set.of("SYSADMIN")));
        userGroups.put("admin1", new TreeSet<>(Set.of("G9")));
        userGroups.get("u3").add("G9");
        sysadminUser = true;
        draft(link(PermChange.USER_GRP, "u3", "G9", PermChange.DEL));

        svc.apply(req("Y", null));
        assertThat(userGroups.get("u3")).doesNotContain("G9");
        assertThat(draftRows).doesNotContainKey(user);
    }

    @Test
    @DisplayName("S3: 쓰기 flush 제약 위반(잠그지 않는 옛 화면과 같은 키) = PERM_CONFLICT: 범위, 이력·이벤트 없음")
    void writeConstraintConflict() throws Exception {
        draft(link(PermChange.USER_GRP, "u3", "G1", PermChange.ADD), upd("R2", "O2", "find,save", ""));
        failFlush = true;
        assertThatThrownBy(() -> svc.apply(req("Y", null))).isInstanceOf(BusinessException.class)
                .hasMessage("PERM_CONFLICT: role:R2,user:u3");
        assertThat(hisRows).isEmpty();
        assertThat(events).isEmpty();
        assertThat(draftRows).containsKey(user);
    }

    @Test
    @DisplayName("S1: 이력 머리 PK 위반(다른 노드와 같은 APPLY_ID) = PERM_BUSY")
    void historyCollisionBusy() throws Exception {
        draft(upd("R2", "O2", "find,save", ""));
        failHistory = true;
        assertThatThrownBy(() -> svc.apply(req("Y", null)))
                .hasMessage("PERM_BUSY: 다른 적용과 겹쳤습니다. 다시 시도해 주세요");
        assertThat(events).isEmpty();
        assertThat(draftRows).containsKey(user);
    }

    @Test
    @DisplayName("N1: 실제 트랜잭션은 있는데 동기화가 꺼져 있으면 커밋 전에 발행하지 않는다(경고만)")
    void noSyncNoPublish() throws Exception {
        draft(upd("R2", "O2", "find,save", ""));
        TransactionSynchronizationManager.setActualTransactionActive(true);
        try {
            svc.apply(req("N", null));
        } finally {
            TransactionSynchronizationManager.setActualTransactionActive(false);
        }
        assertThat(hisRows).hasSize(1);
        assertThat(events).isEmpty();
    }

    @Test
    @DisplayName("N1: afterCommit 에서 발행해도 MenuCatalog 식 @TransactionalEventListener(AFTER_COMPLETION)와 @EventListener 가 커밋 뒤 돈다")
    void afterCompletionListenersRun() throws Exception {
        try (org.springframework.context.annotation.AnnotationConfigApplicationContext ctx =
                     new org.springframework.context.annotation.AnnotationConfigApplicationContext(TxEventConfig.class)) {
            TxEventListeners l = ctx.getBean(TxEventListeners.class);
            PermApplyService s = service(loader, ctx);
            draft(upd("R2", "O2", "find,save", ""));
            new org.springframework.transaction.support.TransactionTemplate(
                    ctx.getBean(org.springframework.transaction.PlatformTransactionManager.class)).executeWithoutResult(st -> {
                s.apply(req("N", null));
                assertThat(l.got).as("커밋 전").isEmpty();
            });
            assertThat(l.got).containsExactlyInAnyOrder("plain:[R2]", "afterCompletion:[R2]");
        }
    }

    @Test
    @DisplayName("N4: 이력 값 자르기는 코드 포인트 기준(서로게이트 쌍을 가르지 않는다)")
    void truncateByCodePoint() {
        String emoji = new String(Character.toChars(0x1F600));
        String v = PermApplyService.permVal(emoji.repeat(1000), emoji.repeat(1000), null);
        assertThat(v.codePointCount(0, v.length())).isEqualTo(2000);
        assertThat(v).endsWith("…");
        assertThat(Character.isHighSurrogate(v.charAt(v.length() - 2))).isFalse();
    }

    // ────────────────────────────────────────────────────────────────
    // 새 역할·그룹, 소속 기간(2단계 §3.3)
    // ────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("새 그룹·역할: 초안 순서와 관계없이 그룹 → 역할 → 연결 → 퍼미션 순으로 쓰고, 이력 값·이벤트 roleIds 에 새 역할")
    void newRoleAndGroup() throws Exception {
        draft(PermChange.roleObj("R9", "O1", PermChange.ADD, "find", ""),
                link(PermChange.GRP_ROLE, "G9", "R9", PermChange.ADD),
                link(PermChange.USER_GRP, "u3", "G9", PermChange.ADD),
                new PermChange(PermChange.ROLE, "R9", "", PermChange.ADD, null, null,
                        Map.of("roleNm", "새 역할", "roleDesc", "조회 전용으로 새로 만든 역할", "exceptRsn", "")),
                new PermChange(PermChange.ROLEGROUP, "G9", "", PermChange.ADD, null, null, Map.of("roleGroupNm", "새 그룹")));
        simResult = List.of(); // 비슷함 점검은 다른 시험이 본다
        List<Map<String, Object>> out = svc.apply(req("Y", null));

        assertThat(out.get(0)).containsEntry("CHANGE_CNT", 5);
        assertThat(calls.indexOf("newGroup:G9")).isLessThan(calls.indexOf("newRole:R9"));
        assertThat(roleRows.get("R9")).isEqualTo(new PermApplyStore.RoleRow("새 역할", "조회 전용으로 새로 만든 역할", "B", "Y", null));
        assertThat(dtlRows).extracting(d -> d.getTargetTp() + "/" + d.getOpTp() + "/" + d.getBeforeVal() + "/" + d.getAfterVal())
                .containsExactly("ROLEGROUP/ADD/null/NM=새 그룹|DESC=",
                        "ROLE/ADD/null/NM=새 역할|DESC=조회 전용으로 새로 만든 역할|KIND=B|USE=Y|EXC=",
                        "USER_GRP/ADD/N/Y", "GRP_ROLE/ADD/N/Y", "ROLE_OBJ/ADD/null/BTN=find|POPUP=|AI=find");
        assertThat(((RoleChangedEvent) events.get(0)).getRoleIds()).containsExactly("R9");
    }

    @Test
    @DisplayName("ROLEGROUP UPD: 사용 안 함 = 잃는 사람 확인, 보낸 칸만 쓰고 이력 NM|DESC|USE 전·후, roleIds = 그 그룹 역할, 같은 값 = no-op")
    void roleGroupUpd() throws Exception {
        PermChange off = new PermChange(PermChange.ROLEGROUP, "G1", "", PermChange.UPD, null, null,
                Map.of("roleGroupNm", "생산 그룹", "useTp", "N"));
        draft(off);
        assertThatThrownBy(() -> svc.apply(req("N", null))).hasMessage("PERM_NEED_CONFIRM: 2");
        assertNothingWritten();

        List<Map<String, Object>> out = svc.apply(req("Y", null));
        assertThat(out.get(0)).containsEntry("CHANGE_CNT", 1);
        assertThat(groupRows.get("G1")).isEqualTo(new PermApplyStore.GroupRow("생산 그룹", null, "N"));
        assertThat(hisRows.get(0).getLoseUserCnt()).isEqualTo(2);
        assertThat(dtlRows).extracting(d -> d.getTargetTp() + "/" + d.getKey1() + "/" + d.getOpTp() + "/" + d.getBeforeVal() + "/" + d.getAfterVal())
                .containsExactly("ROLEGROUP/G1/UPD/NM=G1|DESC=|USE=Y/NM=생산 그룹|DESC=|USE=N");
        assertThat(((RoleChangedEvent) events.get(0)).getRoleIds()).containsExactly("R1");

        // 같은 값 = no-op(이력 줄 없음, 이벤트 없음)
        draft(off);
        assertThat(svc.apply(req("Y", null)).get(0)).containsEntry("CHANGE_CNT", 0);
        assertThat(dtlRows).hasSize(1);
        assertThat(events).hasSize(1);

        // 이름·설명만 = 잃는 사람 없음, 이력 USE 그대로
        draft(new PermChange(PermChange.ROLEGROUP, "G2", "", PermChange.UPD, null, null, Map.of("roleGroupDesc", "출하 담당")));
        svc.apply(req(null, null));
        assertThat(dtlRows.get(1).getBeforeVal()).isEqualTo("NM=G2|DESC=|USE=Y");
        assertThat(dtlRows.get(1).getAfterVal()).isEqualTo("NM=G2|DESC=출하 담당|USE=Y");
    }

    @Test
    @DisplayName("ROLEGROUP UPD: 없는 그룹 = NOT_FOUND, SYSADMIN 그룹 사용 안 함 = PERM_FORBIDDEN(SYSADMIN 도), 민감 그룹 이름 변경은 SYSADMIN 만")
    void roleGroupUpdGuards() throws Exception {
        draft(new PermChange(PermChange.ROLEGROUP, "G9", "", PermChange.UPD, null, null, Map.of("useTp", "N")));
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessage("NOT_FOUND: 변경 대상이 없습니다: group:G9");
        assertNothingWritten();

        groupRoles.get("G2").add("SYSADMIN");
        userGroups.put("admin1", new TreeSet<>(Set.of("G2")));
        sysadminUser = true;
        draft(new PermChange(PermChange.ROLEGROUP, "G2", "", PermChange.UPD, null, null, Map.of("useTp", "N")));
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessageStartingWith("PERM_FORBIDDEN: group:G2 ");
        assertNothingWritten();

        sysadminUser = false;
        draft(new PermChange(PermChange.ROLEGROUP, "G2", "", PermChange.UPD, null, null, Map.of("roleGroupNm", "관리자")));
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessageStartingWith("PERM_FORBIDDEN: G2 ");
        assertNothingWritten();
        sysadminUser = true;
        svc.apply(req("Y", null));
        assertThat(groupRows.get("G2").roleGroupNm()).isEqualTo("관리자");
    }

    @Test
    @DisplayName("ROLEGROUP 의 useTp 변경은 SYSADMIN 보유자를 줄일 수 있는 변경으로 본다(이름·설명만은 아니다)")
    void roleGroupUseTpMayReduceSysadmin() {
        LocalDate today = LocalDate.now();
        assertThat(PermApplyService.mayReduceSysadmin(List.of(new PermChange(PermChange.ROLEGROUP, "G1", "", PermChange.UPD,
                null, null, Map.of("useTp", "N"))), today)).isTrue();
        assertThat(PermApplyService.mayReduceSysadmin(List.of(new PermChange(PermChange.ROLEGROUP, "G1", "", PermChange.UPD,
                null, null, Map.of("roleGroupNm", "x"))), today)).isFalse();
    }

    @Test
    @DisplayName("소속 기간: 있는 행 ADD = 덮어쓰기(이력 UPD), UPD 빈 종료일 = 상시, 같은 값 = no-op")
    void userGroupPeriods() throws Exception {
        LocalDate end = LocalDate.now().plusDays(10);
        draft(new PermChange(PermChange.USER_GRP, "u1", "G1", PermChange.ADD, null, null,
                Map.of("endDate", end.toString(), "periodRsn", "팀 이동")));
        svc.apply(req("Y", null));
        assertThat(periods.get("u1|G1").end()).isEqualTo(end.atStartOfDay());

        PermChange back = new PermChange(PermChange.USER_GRP, "u1", "G1", PermChange.UPD, null, null,
                Map.of("endDate", "", "periodRsn", "이동 취소"));
        draft(back);
        svc.apply(req("Y", null));
        assertThat(periods.get("u1|G1").end()).isNull();

        draft(back);
        assertThat(svc.apply(req("Y", null)).get(0)).containsEntry("CHANGE_CNT", 0);

        assertThat(dtlRows).extracting(d -> d.getOpTp() + "/" + d.getBeforeVal() + "/" + d.getAfterVal())
                .containsExactly("UPD/START=|END=|RSN=/START=|END=" + end + "|RSN=팀 이동",
                        "UPD/START=|END=" + end + "|RSN=팀 이동/START=|END=|RSN=이동 취소");
    }

    @Test
    @DisplayName("소속 기간: 시작일만 바꾼 덮어쓰기도 이력 전·후가 다르고, 새 소속 이력에 시작일이 남는다")
    void userGroupStartInHistory() throws Exception {
        String today = LocalDate.now().toString();
        draft(new PermChange(PermChange.USER_GRP, "u1", "G1", PermChange.ADD, null, null, Map.of("startDate", today)),
                new PermChange(PermChange.USER_GRP, "u3", "G1", PermChange.ADD, null, null, Map.of("startDate", today)));
        svc.apply(req("Y", null));

        assertThat(dtlRows).extracting(d -> d.getOpTp() + "/" + d.getBeforeVal() + "/" + d.getAfterVal())
                .containsExactly("UPD/START=|END=|RSN=/START=" + today + "|END=|RSN=",
                        "ADD/N/Y|START=" + today + "|END=|RSN=");
    }

    // ────────────────────────────────────────────────────────────────
    // 합치기·나누기로 없앤 역할
    // ────────────────────────────────────────────────────────────────

    private static PermChange retire(String role, String retireTp, String into) {
        return new PermChange(PermChange.ROLE, role, "", PermChange.UPD, null, null,
                Map.of("useTp", "N", "retireTp", retireTp, "intoRoleIds", into));
    }

    private static PermChange newRole(String id) {
        return new PermChange(PermChange.ROLE, id, "", PermChange.ADD, null, null,
                Map.of("roleNm", "나눈 역할", "roleDesc", "R2 를 나눠 새로 만든 역할"));
    }

    @Test
    @DisplayName("나누기 적용: 권한이 그대로면 쓰고 ROLE 이력 후 값에 RETIRE=SPLIT>R3")
    void splitApplied() throws Exception {
        simResult = List.of();
        draft(newRole("R3"), PermChange.roleObj("R3", "O2", PermChange.ADD, "find", ""),
                link(PermChange.GRP_ROLE, "G2", "R2", PermChange.DEL), link(PermChange.GRP_ROLE, "G2", "R3", PermChange.ADD),
                retire("R2", "SPLIT", "R3"));
        svc.apply(req("N", null));

        assertThat(dtlRows).filteredOn(d -> "ROLE".equals(d.getTargetTp()) && "UPD".equals(d.getOpTp()))
                .extracting(SecPermHisDtl::getAfterVal)
                .containsExactly("NM=R2|DESC=|KIND=B|USE=N|EXC=|RETIRE=SPLIT>R3");
    }

    @Test
    @DisplayName("나누기에서 잃는 사람 = PERM_SPLIT_LOSS(confirmLoss=Y 로도 안 됨), 유사 BLOCK 이 먼저")
    void splitLoss() throws Exception {
        simResult = List.of();
        draft(newRole("R3"), link(PermChange.GRP_ROLE, "G2", "R2", PermChange.DEL),
                link(PermChange.GRP_ROLE, "G2", "R3", PermChange.ADD), retire("R2", "SPLIT", "R3"));
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessage("PERM_SPLIT_LOSS: role:R2");
        assertNothingWritten();

        simResult = List.of(simCheck("R3", RoleSimilarity.Verdict.BLOCK, "SAME", "R1", 100));
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessage("PERM_SIM_SAME: R3=R1");
    }

    @Test
    @DisplayName("없앤 역할: 그룹이 남음·대신 역할 빠짐·DATA_PERM = PERM_BAD_VALUE, retireTp 없는 사용 안 함은 잃는 사람 확인만")
    void retireRejected() throws Exception {
        simResult = List.of();
        draft(retire("R2", "MERGE", "R1"));
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessage("PERM_BAD_VALUE: role:R2 group");

        draft(link(PermChange.GRP_ROLE, "G2", "R2", PermChange.DEL), retire("R2", "MERGE", "R1"));
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessage("PERM_BAD_VALUE: role:R2 into");

        draft(link(PermChange.GRP_ROLE, "G1", "R1", PermChange.DEL), link(PermChange.GRP_ROLE, "G1", "R2", PermChange.ADD),
                retire("R1", "MERGE", "R2"));
        assertThatThrownBy(() -> svc.apply(req("Y", null))).hasMessage("PERM_BAD_VALUE: role:R1 dataPerm");
        assertNothingWritten();

        draft(new PermChange(PermChange.ROLE, "R2", "", PermChange.UPD, null, null, Map.of("useTp", "N")));
        assertThatThrownBy(() -> svc.apply(req("N", null))).hasMessage("PERM_NEED_CONFIRM: 1");
        assertThat(svc.apply(req("Y", null)).get(0)).containsEntry("CHANGE_CNT", 1);
    }

    @Test
    @DisplayName("없앤 역할의 대신 역할은 GRP_ROLE 줄이 없어도 잠근다")
    void retireLocksIntoRoles() {
        assertThat(PermApplyService.lockOnlyKeys(List.of(retire("R2", "SPLIT", "R3, R4"))))
                .containsExactly("role:R3", "role:R4");
        assertThat(PermApplyService.locksSysadminRole(List.of(retire("R2", "MERGE", "SYSADMIN")))).isTrue();
    }

    @Test
    @DisplayName("이중 방어: 검사를 지나쳐도 마지막 SYSADMIN 소속에 종료일 = 그 다음 날 0명이라 PERM_LAST_SYSADMIN")
    void lastSysadminEndDateRejected() throws Exception {
        groupRoles.put("G9", new TreeSet<>(Set.of("SYSADMIN")));
        userGroups.get("u3").add("G9");
        PermChangeValidator open = new PermChangeValidator(lookup) {
            @Override public void check(List<PermChange> changes, Mode mode) { }
        };
        PermApplyService s = new PermApplyService(drafts, store, open, fp, provider(PermGraphLoader.class, loader),
                provider(PermResolver.class, new DefaultPermResolver(CLOCK)),
                provider(ImpactCalculator.class, new DefaultImpactCalculator(CLOCK)), identity, events::add, CLOCK, guard);
        draft(new PermChange(PermChange.USER_GRP, "u3", "G9", PermChange.UPD, null, null,
                Map.of("endDate", "2026-12-31", "periodRsn", "교대")));

        assertThatThrownBy(() -> s.apply(req("Y", null))).hasMessageStartingWith("PERM_LAST_SYSADMIN: 2026-12-31 ");
        assertThat(hisRows).isEmpty();
        assertThat(events).isEmpty();
    }

    /** 커밋만 흉내 내는 트랜잭션 관리자(동기화는 Spring 이 실제로 돌린다). */
    static class FakeTxManager extends org.springframework.transaction.support.AbstractPlatformTransactionManager {
        @Override protected Object doGetTransaction() { return new Object(); }
        @Override protected void doBegin(Object tx, org.springframework.transaction.TransactionDefinition def) { }
        @Override protected void doCommit(org.springframework.transaction.support.DefaultTransactionStatus st) { }
        @Override protected void doRollback(org.springframework.transaction.support.DefaultTransactionStatus st) { }
    }

    static class TxEventListeners {
        final List<String> got = new java.util.concurrent.CopyOnWriteArrayList<>();

        @org.springframework.context.event.EventListener
        public void plain(RoleChangedEvent e) { got.add("plain:" + e.getRoleIds()); }

        @org.springframework.transaction.event.TransactionalEventListener(
                phase = org.springframework.transaction.event.TransactionPhase.AFTER_COMPLETION, fallbackExecution = true)
        public void afterCompletion(RoleChangedEvent e) { got.add("afterCompletion:" + e.getRoleIds()); }
    }

    @org.springframework.context.annotation.Configuration
    @org.springframework.transaction.annotation.EnableTransactionManagement
    static class TxEventConfig {
        @org.springframework.context.annotation.Bean
        org.springframework.transaction.PlatformTransactionManager transactionManager() { return new FakeTxManager(); }

        @org.springframework.context.annotation.Bean
        TxEventListeners txEventListeners() { return new TxEventListeners(); }
    }

    // ────────────────────────────────────────────────────────────────
    // 팀(4단계 계약 §3.5)
    // ────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("팀: DEPT_GRP ADD 초안 적용 — dept 잠금 · 팀 표준 쓰기(USER_GRP 앞) · 이력 N→Y · 팀 사람만 GAIN · roleIds = 그룹 역할")
    void applyDeptGroupAdd() throws Exception {
        teamRows.put("UT1", new PermTeamLookup.TeamRow("UT1", "u3", "D1", "MAIN", LocalDateTime.of(2026, 1, 1, 0, 0), null, null));
        draft(link(PermChange.DEPT_GRP, "D1", "G1", PermChange.ADD), link(PermChange.USER_GRP, "u2", "G2", PermChange.ADD));
        svc.apply(req("Y", null));

        assertThat(deptGroups.get("D1")).containsExactly("G1");
        assertThat(calls.stream().filter(c -> c.startsWith("lockScopes:")).findFirst().orElseThrow())
                .startsWith("lockScopes:dept:D1,group:G1");
        assertThat(dtlRows).extracting(SecPermHisDtl::getTargetTp).containsExactly("DEPT_GRP", "USER_GRP");
        assertThat(dtlRows.get(0).getBeforeVal()).isEqualTo("N");
        assertThat(dtlRows.get(0).getAfterVal()).isEqualTo("Y");
        assertThat(hisRows.get(0).getGainUserCnt()).isEqualTo(2); // u3(팀) · u2(개인)
        assertThat(((RoleChangedEvent) events.get(0)).getRoleIds()).containsExactlyInAnyOrder("R1", "R2");
    }

    @Test
    @DisplayName("팀: 초안 없이 applyChanges — DEPT_GRP DEL 로 잃는 사람 = PERM_NEED_CONFIRM, 확인 뒤 적용 · 초안 그대로")
    void applyChangesDirect() {
        deptGroups.put("D1", new TreeSet<>(Set.of("G2")));
        teamRows.put("UT1", new PermTeamLookup.TeamRow("UT1", "u1", "D1", "MAIN", LocalDateTime.of(2026, 1, 1, 0, 0), null, null));
        List<PermChange> del = List.of(link(PermChange.DEPT_GRP, "D1", "G2", PermChange.DEL));

        PermImpactCalculator.Result preview = svc.previewChanges(del, 100);
        assertThat(preview.loseUserCnt()).isEqualTo(1);
        assertThat(preview.candidates()).containsExactly("u1");
        assertThat(calls).doesNotContain("write");

        assertThatThrownBy(() -> svc.applyChanges(del, "팀 정리", false)).hasMessage("PERM_NEED_CONFIRM: 1");
        List<Map<String, Object>> out = svc.applyChanges(del, "팀 정리", true);
        assertThat(out).hasSize(1);
        assertThat(deptGroups.get("D1")).isEmpty();
        assertThat(hisRows.get(0).getApplyMemo()).isEqualTo("팀 정리");
        assertThat(calls).doesNotContain("deleteDraft");
        assertThat(((RoleChangedEvent) events.get(0)).getRoleIds()).containsExactly("R2");
    }

    @Test
    @DisplayName("역할 관리: applyChanges(simReason) — WARN 사유 없음 = PERM_SIM_REASON, 사유 = 메모 앞 [유사], 메모와 같은 글은 한 번만")
    void applyChangesSimReason() {
        List<PermChange> upd = List.of(upd("R2", "O2", "find,save", ""));
        simResult = List.of(simCheck("R2", RoleSimilarity.Verdict.WARN, "NEAR", "R1", 92.0));
        assertThatThrownBy(() -> svc.applyChanges(upd, "현장 요청 분리", null, true)).hasMessage("PERM_SIM_REASON: R2");
        assertThat(calls).doesNotContain("write");
        assertThat(hisRows).isEmpty();

        svc.applyChanges(upd, "현장 요청 분리", " 현장 요청 분리 ", true);
        assertThat(hisRows.get(0).getApplyMemo()).isEqualTo("[유사] R2≈R1 92.0% · 사유: 현장 요청 분리");
    }

    @Test
    @DisplayName("checkChanges — APPLY 검사만(쓰기 없음), 빈 목록 = 통과")
    void checkChangesOnly() {
        svc.checkChanges(List.of());
        assertThatThrownBy(() -> svc.checkChanges(List.of(PermChange.roleObj("R1", "O1", PermChange.UPD, "x".repeat(1001), ""))))
                .hasMessageStartingWith("PERM_");
        assertThat(calls).doesNotContain("write");
    }

    @Test
    @DisplayName("팀: 빈 그룹 DEPT_GRP ADD = 쓰고 이력은 남기되 역할이 없어 이벤트를 내지 않는다")
    void deptGroupEmptyGroupNoEvent() {
        groups.add("G_EMPTY");
        svc.applyChanges(List.of(link(PermChange.DEPT_GRP, "D2", "G_EMPTY", PermChange.ADD)), "빈 그룹", false);
        assertThat(deptGroups.get("D2")).containsExactly("G_EMPTY");
        assertThat(dtlRows).hasSize(1);
        assertThat(events).isEmpty();
    }

    @Test
    @DisplayName("팀: USER_TEAM UPD(바로 끝내기) — user 잠금 · 종료일 · 사유 쓰기 · 이력 END · RSN · roleIds = 팀 표준 역할")
    void applyUserTeamEnd() {
        deptGroups.put("D2", new TreeSet<>(Set.of("G2")));
        LocalDateTime end = LocalDate.now(ZoneId.of("Asia/Seoul")).plusDays(20).atStartOfDay();
        teamRows.put("UT9", new PermTeamLookup.TeamRow("UT9", "u1", "D2", "PREV", LocalDateTime.of(2026, 1, 1, 0, 0), end, "발령"));
        String yesterday = LocalDate.now(ZoneId.of("Asia/Seoul")).minusDays(1).toString();
        PermChange c = new PermChange(PermChange.USER_TEAM, "UT9", "", PermChange.UPD, null, null,
                Map.of("endDate", yesterday, "periodRsn", "새 팀 적응 끝"));

        svc.applyChanges(List.of(c), "바로 끝내기", true);

        assertThat(teamRows.get("UT9").end()).isEqualTo(LocalDate.parse(yesterday).atStartOfDay());
        assertThat(teamRows.get("UT9").rsn()).isEqualTo("바로 끝내기: 새 팀 적응 끝");
        assertThat(calls.stream().filter(x -> x.startsWith("lockScopes:")).findFirst().orElseThrow()).contains("user:u1");
        assertThat(dtlRows.get(0).getTargetTp()).isEqualTo("USER_TEAM");
        assertThat(dtlRows.get(0).getBeforeVal()).isEqualTo("END=" + end.toLocalDate() + "|RSN=발령");
        assertThat(dtlRows.get(0).getAfterVal()).isEqualTo("END=" + yesterday + "|RSN=바로 끝내기: 새 팀 적응 끝");
        assertThat(hisRows.get(0).getLoseUserCnt()).isEqualTo(1);
        assertThat(((RoleChangedEvent) events.get(0)).getRoleIds()).containsExactly("R2");
    }
}
