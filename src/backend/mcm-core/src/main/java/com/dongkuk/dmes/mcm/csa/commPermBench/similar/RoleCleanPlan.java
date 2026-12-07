/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 역할 합치기·나누기 계획 core(순수 계산, PermGraph 입력, Spring·DB 안 씀) — 계약 phase3-contract.md §3.1
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.similar;

import com.dongkuk.dmes.mcm.security.perm.GroupMeta;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermTokens;
import com.dongkuk.dmes.mcm.security.perm.RoleMeta;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;

import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.function.IntFunction;
import java.util.function.Predicate;

/**
 * 역할 합치기(A 남김·B 없앰)·나누기(X 를 부분 역할로) 계획과 없앤 역할 검사.
 *
 * <ul>
 *   <li>낱개 = {@link RoleSimilarity#tokens}. 사람의 권한 = 사용 중 그룹의 사용 중 역할 낱개 합집합.</li>
 *   <li>역할·그룹 이름은 그래프에 없다. 이름 제안은 호출자가 준 이름(없으면 역할 ID)을 쓴다.</li>
 *   <li>여러 역할 비교는 {@link RoleSimilarity.Index} 하나로 한다(전체 쌍 금지).</li>
 *   <li>계획이 안 맞는 입력(역할 없음·비교 대상 아님·keep=retire)은 {@link IllegalArgumentException}("role:R").</li>
 * </ul>
 */
public final class RoleCleanPlan {
    /** 가정값. 폴더별이 이보다 많으면 SPLIT_TOO_MANY. */
    public static final int SPLIT_MAX_PARTS = 10;
    public static final int ROLE_ID_MAX = 30;

    public enum SplitTp { FOLDER, SCREEN, READEDIT, PLUS }

    private static final String SEP = "|";
    /** 조회 이름 규칙(PermTokens.readPreset) 밖이지만 조회 쪽으로 보는 값. RoleSimilarity.READ_EXTRA 와 같음. */
    private static final Set<String> READ_EXTRA = Set.of("excel", "print", "export", "download");

    private RoleCleanPlan() {
    }

    // ------------------------------------------------------------------ 조회/편집 분류

    /**
     * 낱개(또는 값 하나)가 조회 쪽인가. 화면 등록 낱개("OBJ|-|", 값 없음)는 false.
     * RoleSimilarity.readEditSplit 의 분류와 같은 규칙이며, 같음은 RoleCleanPlanTest 가 확인한다.
     */
    public static boolean isReadToken(String token) {
        if (token == null) {
            return false;
        }
        String v = token.substring(token.lastIndexOf(SEP) + 1);
        return !v.isEmpty() && (READ_EXTRA.contains(v) || !PermTokens.readPreset(List.of(v)).isEmpty());
    }

    // ------------------------------------------------------------------ 합치기

    public record MergePlan(String keep, String retire, List<String> groupIds, List<String> groupsHaveKeep,
            List<OnlyItem> onlyRetire, int keepOnlyGainUserCnt, boolean dataPerm) {
    }

    /**
     * 화면 하나에서 B 에만 있는 낱개. add = 「A 에 더함」 때 새로 얻는 사람(A 받는 사람 중 다른 역할로 이미 가진 사람 제외),
     * drop = 「버림」 때 잃는 사람(B 받는 사람 중 A·다른 역할로 못 받는 사람). 수는 사람 단위.
     */
    public record OnlyItem(String objectId, List<String> btn, List<String> popup, boolean register,
            int addGainUserCnt, int dropLoseUserCnt) {
    }

    /** keep = A(남김), retire = B(없앰). 둘 다 comparable 이어야 함. */
    public static MergePlan merge(PermGraph g, String keep, String retire) {
        if (keep == null || keep.equals(retire) || !RoleSimilarity.comparable(g, keep)
                || !RoleSimilarity.comparable(g, retire)) {
            throw new IllegalArgumentException("role:" + (keep == null || keep.equals(retire) ? keep : retire));
        }
        View before = new View(g);
        List<String> groups = before.groupsOf(retire);
        List<String> haveKeep = new ArrayList<>();
        List<PermChange> hypo = new ArrayList<>();
        for (String grp : groups) {
            boolean has = g.groupRoles().getOrDefault(grp, Set.of()).contains(keep);
            if (has) {
                haveKeep.add(grp);
            }
            hypo.add(PermChange.link(PermChange.GRP_ROLE, grp, retire, PermChange.DEL));
            if (!has) {
                hypo.add(PermChange.link(PermChange.GRP_ROLE, grp, keep, PermChange.ADD));
            }
        }
        hypo.add(new PermChange(PermChange.ROLE, retire, "", PermChange.UPD, null, null, Map.of("useTp", "N")));
        View after = new View(g.applyChanges(hypo));

        Set<String> retireUsers = RoleSimilarity.usersOf(g, retire);
        int keepOnlyGain = 0;
        for (String u : retireUsers) {
            if (!before.userTokens(u).containsAll(after.userTokens(u))) {
                keepOnlyGain++;
            }
        }
        Set<String> keepUsers = RoleSimilarity.usersOf(g, keep);
        Map<String, RolePerm> pa = g.rolePerms().getOrDefault(keep, Map.of());
        List<OnlyItem> items = new ArrayList<>();
        for (Map.Entry<String, RolePerm> e : new TreeMap<>(g.rolePerms().getOrDefault(retire, Map.of())).entrySet()) {
            RolePerm pb = e.getValue();
            RolePerm a = pa.get(e.getKey());
            boolean register = a == null;
            List<String> btn = minus(pb.btnPerm(), a == null ? List.of() : a.btnPerm());
            List<String> popup = minus(pb.popupPerm(), a == null ? List.of() : a.popupPerm());
            if (!register && btn.isEmpty() && popup.isEmpty()) {
                continue;
            }
            Set<String> itemTok = tokensOfItem(e.getKey(), register, btn, popup);
            int add = 0;
            for (String u : keepUsers) {
                if (!before.userTokens(u).containsAll(itemTok)) {
                    add++;
                }
            }
            int drop = 0;
            for (String u : retireUsers) {
                if (!after.userTokens(u).containsAll(itemTok)) {
                    drop++;
                }
            }
            items.add(new OnlyItem(e.getKey(), btn, popup, register, add, drop));
        }
        return new MergePlan(keep, retire, groups, haveKeep, items, keepOnlyGain,
                hasDataPerm(g.rolePerms().get(keep)) || hasDataPerm(g.rolePerms().get(retire)));
    }

    // ------------------------------------------------------------------ 나누기

    public record SplitPlan(String roleId, SplitTp tp, List<String> groupIds, int userCnt,
            List<Part> parts, List<String> lostTokens, boolean dataPerm, String blockCd) {
    }

    /**
     * reuseRoleId = tokens 가 100% 같은 comparable 역할(SYSADMIN·X 제외).
     * standardRoleId = 그래프에 역할 이름이 없어 이 계산은 항상 null. 이름 기준 표준 역할 후보는 P3 가 DB 이름으로 채운다.
     */
    public record Part(String suggestId, String suggestNm, String roleKindTp, String folderId,
            Map<String, RolePerm> perms, String reuseRoleId, String standardRoleId) {
    }

    /** {@link #split(PermGraph, String, String, SplitTp, Map, Map, Map)} 에서 이름을 역할 ID 로 쓴다. */
    public static SplitPlan split(PermGraph g, String roleId, SplitTp tp,
            Map<String, String> folderOf, Map<String, String> folderNm, Map<String, Integer> screenToPart) {
        return split(g, roleId, roleId, tp, folderOf, folderNm, screenToPart);
    }

    /**
     * roleId = X, roleNm = 이름 제안에 쓸 X 이름. SCREEN 은 screenToPart(objectId → 0|1|2, 2 = 둘 다)를 받고 나머지는 null.
     * folderOf = objMenus 대표 행 folderId.
     * blockCd 우선순위: SPLIT_TOO_MANY → ONE_PART(나눌 것 없음, 잃는 것 없을 때) → DATA_PERM → LOSS. 앞 둘은 parts 가 빈다.
     */
    public static SplitPlan split(PermGraph g, String roleId, String roleNm, SplitTp tp,
            Map<String, String> folderOf, Map<String, String> folderNm, Map<String, Integer> screenToPart) {
        Map<String, RolePerm> xp = g.rolePerms().get(roleId);
        if (xp == null || xp.isEmpty() || !RoleSimilarity.comparable(g, roleId)) {
            throw new IllegalArgumentException("role:" + roleId);
        }
        Map<String, String> fo = folderOf == null ? Map.of() : folderOf;
        Map<String, String> fn = folderNm == null ? Map.of() : folderNm;
        String xnm = roleNm == null || roleNm.isBlank() ? roleId : roleNm;
        Map<String, RolePerm> sorted = new TreeMap<>(xp);
        Set<String> xTok = RoleSimilarity.tokens(xp);
        List<String> groups = new View(g).groupsOf(roleId);
        int userCnt = RoleSimilarity.usersOf(g, roleId).size();
        boolean dataPerm = hasDataPerm(xp);
        RoleSimilarity.Index idx = RoleSimilarity.index(g);

        List<Draft> drafts = new ArrayList<>();
        switch (tp) {
            case FOLDER -> {
                Map<String, Map<String, RolePerm>> byFolder = new TreeMap<>(
                        java.util.Comparator.nullsLast(java.util.Comparator.<String>naturalOrder()));
                sorted.forEach((obj, p) -> byFolder.computeIfAbsent(fo.get(obj), k -> new TreeMap<>()).put(obj, p));
                if (byFolder.size() > SPLIT_MAX_PARTS) {
                    return blocked(roleId, tp, groups, userCnt, dataPerm, "SPLIT_TOO_MANY");
                }
                int n = 1;
                for (Map.Entry<String, Map<String, RolePerm>> e : byFolder.entrySet()) {
                    String nm = e.getKey() == null ? "폴더 없음" : fn.getOrDefault(e.getKey(), e.getKey());
                    drafts.add(new Draft(nm + " 담당", "B", e.getKey(), e.getValue(), null, null, null, n++, true));
                }
            }
            case SCREEN -> {
                Map<String, RolePerm> p0 = new TreeMap<>();
                Map<String, RolePerm> p1 = new TreeMap<>();
                sorted.forEach((obj, p) -> {
                    Integer to = screenToPart == null ? null : screenToPart.get(obj);
                    if (to != null && (to == 0 || to == 2)) {
                        p0.put(obj, p);
                    }
                    if (to != null && (to == 1 || to == 2)) {
                        p1.put(obj, p);
                    }
                });
                drafts.add(new Draft(xnm + " ①", "B", null, p0, null, null, null, 1, !p0.isEmpty()));
                drafts.add(new Draft(xnm + " ②", "B", null, p1, null, null, null, 2, !p1.isEmpty()));
            }
            case READEDIT -> {
                Map<String, RolePerm> view = subset(sorted, true);
                Map<String, RolePerm> edit = subset(sorted, false);
                drafts.add(new Draft(xnm + " 조회", "B", null, view, null, null, "VIEW", 0, hasValue(view)));
                drafts.add(new Draft(xnm + " 편집", "B", null, edit, null, null, "EDIT", 0, hasValue(edit)));
            }
            case PLUS -> {
                RoleSimilarity.Plus plus = null;
                for (RoleSimilarity.Plus p : RoleSimilarity.plusOf(g, idx, roleId)) {
                    if (xTok.containsAll(RoleSimilarity.tokens(g.rolePerms().get(p.baseRoleId())))) {
                        plus = p;
                        break;
                    }
                }
                if (plus == null) {
                    return blocked(roleId, tp, groups, userCnt, dataPerm, "ONE_PART");
                }
                String base = plus.baseRoleId();
                Map<String, RolePerm> baseUse = new TreeMap<>(g.rolePerms().get(base));
                drafts.add(new Draft(base, "B", null, baseUse, base, base, null, 0, true));
                if (!plus.altRoleIds().isEmpty()) {
                    String alt = plus.altRoleIds().get(0);
                    drafts.add(new Draft(alt, "A", null, new TreeMap<>(g.rolePerms().get(alt)), alt, alt, null, 0, true));
                } else {
                    Map<String, RolePerm> rest = remainder(sorted, g.rolePerms().get(base));
                    String first = rest.isEmpty() ? null : rest.keySet().iterator().next();
                    String fid = first == null ? null : fo.get(first);
                    String nm = fid == null ? xnm : fn.getOrDefault(fid, fid);
                    drafts.add(new Draft(nm + " 추가", "A", null, rest, null, RoleSimilarity.suggestAddonId(g, base), null, 0, !rest.isEmpty()));
                }
            }
        }

        Set<String> usedIds = usedIds(g);
        List<Part> parts = new ArrayList<>();
        Set<String> union = new TreeSet<>();
        int nonEmpty = 0;
        for (Draft d : drafts) {
            if (d.substantive) {
                nonEmpty++;
            }
            String id = d.forcedReuse != null ? d.fixedId : suggestId(roleId, tp, d, usedIds);
            Map<String, RolePerm> perms = rebrand(d.perms, id);
            Set<String> tk = RoleSimilarity.tokens(perms);
            union.addAll(tk);
            String reuse = d.forcedReuse != null ? d.forcedReuse : findEqual(idx, tk, roleId);
            parts.add(new Part(id, d.nm, d.kind, d.folderId != null || tp == SplitTp.FOLDER ? d.folderId
                    : commonFolder(perms, fo), perms, reuse, null));
        }
        Set<String> lost = new TreeSet<>(xTok);
        lost.removeAll(union);
        String block = null;
        if (nonEmpty < 2 && lost.isEmpty()) {
            return blocked(roleId, tp, groups, userCnt, dataPerm, "ONE_PART");
        } else if (dataPerm) {
            block = "DATA_PERM";
        } else if (!lost.isEmpty()) {
            block = "LOSS";
        }
        return new SplitPlan(roleId, tp, groups, userCnt, parts, List.copyOf(lost), dataPerm, block);
    }

    // ------------------------------------------------------------------ 없앤 역할 검사

    /** failCd = null | GROUP_LEFT | INTO_MISSING | LOSS | DATA_PERM. retireTp 는 attrs 값(없으면 null). */
    public record Retire(String roleId, String retireTp, List<String> intoRoleIds, int groupCnt,
            int gainUserCnt, int loseUserCnt, String failCd) {
    }

    /**
     * 적용 전·후 그래프로 없앤 역할(ROLE UPD useTp=N) 검사. 순서 = 변경 목록에서 처음 나온 역할 순.
     * 잃는/얻는 사람 = (적용 전 이 역할을 받던 사람 + 적용 후 대신 들어간 역할을 받는 사람) 중 권한 합집합이 줄거나 는 사람.
     * failCd 는 GROUP_LEFT → INTO_MISSING → LOSS(SPLIT 만, 이 역할이 주던 낱개가 그 사람에게서 사라질 때만) → DATA_PERM 순. INTO_MISSING·DATA_PERM 은 retireTp 가 있을 때만 본다.
     */
    public static List<Retire> checkRetire(PermGraph before, PermGraph after, List<PermChange> changes) {
        Map<String, PermChange> targets = new LinkedHashMap<>();
        if (changes != null) {
            for (PermChange c : changes) {
                if (c != null && PermChange.ROLE.equals(c.tp()) && PermChange.UPD.equals(c.op())
                        && "N".equals(c.attr("useTp")) && c.key1() != null) {
                    targets.putIfAbsent(c.key1(), c);
                }
            }
        }
        List<Retire> out = new ArrayList<>();
        if (targets.isEmpty()) {
            return out;
        }
        View vb = new View(before);
        View va = new View(after);
        for (Map.Entry<String, PermChange> e : targets.entrySet()) {
            String role = e.getKey();
            String retireTp = e.getValue().attr("retireTp");
            List<String> into = splitCsv(e.getValue().attr("intoRoleIds"));
            List<String> groupsBefore = vb.groupsOf(role);
            boolean groupLeft = !va.groupsOf(role).isEmpty();
            boolean intoMissing = false;
            if (retireTp != null) {
                intoMissing = into.isEmpty();
                for (String grp : groupsBefore) {
                    if (!after.groupRoles().getOrDefault(grp, Set.of()).containsAll(into)) {
                        intoMissing = true;
                    }
                }
            }
            Set<String> affected = new TreeSet<>(RoleSimilarity.usersOf(before, role));
            for (String r : into) {
                affected.addAll(RoleSimilarity.usersOf(after, r));
            }
            int gain = 0;
            int lose = 0;
            Set<String> xTok = vb.roleTokens(role);
            boolean xLoss = false;
            for (String u : RoleSimilarity.usersOf(before, role)) {
                Set<String> provided = new HashSet<>(xTok);
                provided.retainAll(vb.userTokens(u));
                if (!va.userTokens(u).containsAll(provided)) {
                    xLoss = true;
                }
            }
            for (String u : affected) {
                Set<String> b = vb.userTokens(u);
                Set<String> a = va.userTokens(u);
                if (!b.containsAll(a)) {
                    gain++;
                }
                if (!a.containsAll(b)) {
                    lose++;
                }
            }
            // 없애는 역할뿐 아니라 대신 들어가는 기존 역할(다시 쓰기·합치기의 남길 역할)에 DATA_PERM 이 있어도 막는다
            // — 그 역할을 새로 받는 사람이 데이터 권한까지 조용히 받지 않게. 초안의 새 역할은 before 에 줄이 없다.
            boolean dataPerm = retireTp != null
                    && (hasDataPerm(before.rolePerms().get(role))
                            || into.stream().anyMatch(r -> hasDataPerm(before.rolePerms().get(r))));
            String fail = null;
            if (groupLeft) {
                fail = "GROUP_LEFT";
            } else if (intoMissing) {
                fail = "INTO_MISSING";
            } else if ("SPLIT".equals(retireTp) && xLoss) {
                fail = "LOSS";
            } else if (dataPerm) {
                fail = "DATA_PERM";
            }
            out.add(new Retire(role, retireTp, into, groupsBefore.size(), gain, lose, fail));
        }
        return out;
    }

    // ------------------------------------------------------------------ 내부

    /** 부분 하나의 초안. fixedId = PLUS 의 고정 제안(다시 쓰는 역할 ID 또는 새 추가 역할 ID), suffix = ID 꼬리(VIEW·EDIT), num = 번호 ID 시작. */
    private record Draft(String nm, String kind, String folderId, Map<String, RolePerm> perms,
            String forcedReuse, String fixedId, String suffix, int num, boolean substantive) {
    }

    private static SplitPlan blocked(String roleId, SplitTp tp, List<String> groups, int userCnt, boolean dataPerm,
            String blockCd) {
        return new SplitPlan(roleId, tp, groups, userCnt, List.of(), List.of(), dataPerm, blockCd);
    }

    private static String suggestId(String roleId, SplitTp tp, Draft d, Set<String> used) {
        String fixed = d.fixedId;
        if (fixed != null && fixed.isEmpty()) {
            return "";
        }
        IntFunction<String> cand;
        if (fixed != null) {
            cand = n -> n == 1 ? fixed : fixed + n;
        } else if (tp == SplitTp.READEDIT) {
            String s = d.suffix;
            cand = n -> roleId + "_" + s + (n == 1 ? "" : String.valueOf(n));
        } else {
            int start = d.num;
            cand = n -> roleId + "_" + (start + n - 1);
        }
        for (int n = 1; n < 100; n++) {
            String c = cand.apply(n);
            if (c.length() > ROLE_ID_MAX) {
                return "";
            }
            if (used.add(c.toUpperCase())) {
                return c;
            }
        }
        return "";
    }

    private static Set<String> usedIds(PermGraph g) {
        Set<String> used = new HashSet<>();
        g.roles().keySet().forEach(k -> used.add(k.toUpperCase()));
        g.rolePerms().keySet().forEach(k -> used.add(k.toUpperCase()));
        return used;
    }

    private static String findEqual(RoleSimilarity.Index idx, Set<String> tk, String exclude) {
        if (tk.isEmpty()) {
            return null;
        }
        Integer id = idx.tokId.get(tk.iterator().next());
        if (id == null) {
            return null;
        }
        for (int r : idx.tokPost[id]) {
            String role = idx.roles.get(r);
            if (!role.equals(exclude) && idx.tokensOf.get(role).equals(tk)) {
                return role;
            }
        }
        return null;
    }

    private static String commonFolder(Map<String, RolePerm> perms, Map<String, String> fo) {
        Set<String> f = new HashSet<>();
        for (String obj : perms.keySet()) {
            String x = fo.get(obj);
            f.add(x == null ? "" : x);
        }
        return f.size() == 1 && !f.contains("") ? f.iterator().next() : null;
    }

    /** 조회(view=true: 조회 낱개·팝업·화면 등록) 또는 편집(view=false: 그 밖 낱개·화면 등록) 쪽 값만 가진 사본. AI 는 그 사본 값 안만(D48). */
    private static Map<String, RolePerm> subset(Map<String, RolePerm> src, boolean view) {
        Map<String, RolePerm> out = new TreeMap<>();
        src.forEach((obj, p) -> {
            Predicate<String> keep = t -> isReadToken(obj + SEP + "B" + SEP + t) == view;
            List<String> btn = filter(p.btnPerm(), keep);
            List<String> popup = view ? p.popupPerm() : List.of();
            out.put(obj, new RolePerm(p.roleId(), obj, btn, popup, aiWithin(p.aiPerm(), btn, popup), null));
        });
        return out;
    }

    /** X 에서 base 가 이미 가진 낱개를 뺀 나머지(화면 등록 포함). */
    private static Map<String, RolePerm> remainder(Map<String, RolePerm> x, Map<String, RolePerm> base) {
        Map<String, RolePerm> out = new TreeMap<>();
        x.forEach((obj, p) -> {
            RolePerm a = base == null ? null : base.get(obj);
            List<String> btn = minus(p.btnPerm(), a == null ? List.of() : a.btnPerm());
            List<String> popup = minus(p.popupPerm(), a == null ? List.of() : a.popupPerm());
            if (a == null || !btn.isEmpty() || !popup.isEmpty()) {
                out.put(obj, new RolePerm(p.roleId(), obj, btn, popup, aiWithin(p.aiPerm(), btn, popup), null));
            }
        });
        return out;
    }

    /** 새 역할 ID 로 줄 사본을 만든다(DATA_PERM 은 새 줄에 못 싣는다, AI 는 이어받는다). */
    private static Map<String, RolePerm> rebrand(Map<String, RolePerm> src, String roleId) {
        Map<String, RolePerm> out = new TreeMap<>();
        src.forEach((obj, p) -> out.put(obj, new RolePerm(roleId, obj, p.btnPerm(), p.popupPerm(), p.aiPerm(), null)));
        return out;
    }

    /** AI 값 중 그 줄 BTN ∪ POPUP 안 값만(나누기 조각, D48). */
    private static List<String> aiWithin(List<String> ai, List<String> btn, List<String> popup) {
        List<String> out = new ArrayList<>();
        for (String t : ai) {
            if ((btn.contains(t) || popup.contains(t)) && !out.contains(t)) {
                out.add(t);
            }
        }
        return out;
    }

    private static boolean hasValue(Map<String, RolePerm> perms) {
        return perms.values().stream().anyMatch(p -> !p.btnPerm().isEmpty() || !p.popupPerm().isEmpty());
    }

    private static boolean hasDataPerm(Map<String, RolePerm> perms) {
        return perms != null && perms.values().stream()
                .anyMatch(p -> p != null && p.dataPerm() != null && !p.dataPerm().isBlank());
    }

    private static List<String> filter(List<String> src, Predicate<String> keep) {
        List<String> out = new ArrayList<>();
        for (String s : src) {
            if (keep.test(s)) {
                out.add(s);
            }
        }
        return out;
    }

    private static List<String> minus(List<String> a, List<String> b) {
        List<String> out = new ArrayList<>(a);
        out.removeAll(b);
        return out;
    }

    private static List<String> splitCsv(String s) {
        List<String> out = new ArrayList<>();
        if (s != null) {
            for (String x : s.split(",")) {
                if (!x.isBlank()) {
                    out.add(x.trim());
                }
            }
        }
        return out;
    }

    private static Set<String> tokensOfItem(String obj, boolean register, List<String> btn, List<String> popup) {
        Set<String> out = new TreeSet<>();
        if (register) {
            out.add(obj + SEP + "-" + SEP);
        }
        btn.forEach(t -> out.add(obj + SEP + "B" + SEP + t));
        popup.forEach(t -> out.add(obj + SEP + "P" + SEP + t));
        return out;
    }

    /** 그래프 하나의 사용 중 그룹·역할 기준 사람별 권한 낱개 합집합(캐시). */
    private static final class View {
        final PermGraph g;
        final LocalDateTime now = LocalDateTime.now();
        final Map<String, Set<String>> roleTok = new HashMap<>();
        final Map<String, Set<String>> userTok = new HashMap<>();

        View(PermGraph g) {
            this.g = g;
        }

        boolean groupActive(String grp) {
            GroupMeta m = g.groups().get(grp);
            return m == null || active(m.useTp(), m.startActiveDate(), m.endActiveDate(), now);
        }

        boolean roleActive(String role) {
            RoleMeta m = g.roles().get(role);
            return m == null || active(m.useTp(), m.startActiveDate(), m.endActiveDate(), now);
        }

        /** 이 역할을 가진 사용 중 그룹(그룹 ID 순). 역할 자체의 사용 여부는 안 본다. */
        List<String> groupsOf(String role) {
            Set<String> out = new TreeSet<>();
            g.groupRoles().forEach((grp, roles) -> {
                if (roles.contains(role) && groupActive(grp)) {
                    out.add(grp);
                }
            });
            return new ArrayList<>(out);
        }

        Set<String> roleTokens(String role) {
            return roleTok.computeIfAbsent(role, r -> RoleSimilarity.tokens(g.rolePerms().get(r)));
        }

        Set<String> userTokens(String user) {
            return userTok.computeIfAbsent(user, u -> {
                Set<String> out = new HashSet<>();
                for (String grp : g.userGroups().getOrDefault(u, Set.of())) {
                    if (!groupActive(grp)) {
                        continue;
                    }
                    for (String r : g.groupRoles().getOrDefault(grp, Set.of())) {
                        if (roleActive(r)) {
                            out.addAll(roleTokens(r));
                        }
                    }
                }
                return out;
            });
        }
    }

    /** RoleSimilarity.active 와 같은 규칙(자정 끝 날짜 = 그날 끝까지). 그 쪽이 private 이라 같은 규칙을 둔다. */
    private static boolean active(String useTp, LocalDateTime start, LocalDateTime end, LocalDateTime now) {
        if (!"Y".equals(useTp)) {
            return false;
        }
        if (start != null && now.isBefore(start)) {
            return false;
        }
        if (end == null) {
            return true;
        }
        if (end.toLocalTime().equals(LocalTime.MIDNIGHT)) {
            return now.isBefore(end.plusDays(1));
        }
        return !now.isAfter(end);
    }
}
