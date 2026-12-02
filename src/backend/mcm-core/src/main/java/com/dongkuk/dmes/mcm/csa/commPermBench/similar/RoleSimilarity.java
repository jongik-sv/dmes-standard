/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 역할 비슷함 계산 core(순수 계산, PermGraph 입력, Spring·DB 안 씀) — 계약 phase1-contract.md §3
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.similar;

import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.security.perm.GroupMeta;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermTokens;
import com.dongkuk.dmes.mcm.security.perm.RoleMeta;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;

import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

/**
 * 역할 비슷함 계산. 기준값은 모두 가정값(D8·D16·D29).
 *
 * <ul>
 *   <li>낱개 = {@link #tokens}. samePct = 겹침 ÷ 합집합, screenPct = 화면 겹침 ÷ 화면 합집합,
 *       aInBPct = 겹침 ÷ A 낱개, bInAPct = 겹침 ÷ B 낱개. 모두 소수 1자리 반올림.</li>
 *   <li>후보 쌍은 낱개 역색인(낱개 → 역할)으로만 찾는다. 낱개를 하나도 같이 갖지 않은 쌍은 보지 않는다.</li>
 *   <li>비교 대상 = {@link #comparable} 인 역할. 유효 판정 규칙 = PermEvaluator.active 와 같다.</li>
 * </ul>
 */
public final class RoleSimilarity {
    public static final double BLOCK_PCT = 100.0, WARN_PCT = 90.0, CONTAIN_PCT = 90.0, PLUS_CONTAIN_PCT = 95.0;
    public static final int WARN_DIFF_MAX = 2, PLUS_SCREEN_MAX = 3;

    private static final String SEP = "|";
    /** 조회 이름 규칙(PermTokens.readPreset) 밖이지만 조회 쪽으로 보는 값(D20 「조회·엑셀·인쇄 = ①」). */
    private static final Set<String> READ_EXTRA = Set.of("excel", "print", "export", "download");

    private RoleSimilarity() {
    }

    // ------------------------------------------------------------------ 낱개

    /** 낱개 "OBJ|B|tok" · "OBJ|P|tok" · "OBJ|-|"(값 없이 화면만 등록한 줄도 하나). DATA_PERM 제외. */
    public static Set<String> tokens(Map<String, RolePerm> perms) {
        Set<String> out = new TreeSet<>();
        if (perms == null) {
            return out;
        }
        perms.forEach((obj, p) -> {
            if (obj == null) {
                return;
            }
            out.add(obj + SEP + "-" + SEP);
            if (p == null) {
                return;
            }
            for (String t : p.btnPerm()) {
                out.add(obj + SEP + "B" + SEP + t);
            }
            for (String t : p.popupPerm()) {
                out.add(obj + SEP + "P" + SEP + t);
            }
        });
        return out;
    }

    public static Set<String> screens(Map<String, RolePerm> perms) {
        Set<String> out = new TreeSet<>();
        if (perms != null) {
            for (String obj : perms.keySet()) {
                if (obj != null) {
                    out.add(obj);
                }
            }
        }
        return out;
    }

    /** USE_TP=Y, 유효 기간 안, !SysadminGuard.isSysadminRoleId. 역할 메타가 없으면 유효로 본다(PermEvaluator 와 같음). */
    public static boolean comparable(PermGraph g, String roleId) {
        if (roleId == null || SysadminGuard.isSysadminRoleId(roleId)) {
            return false;
        }
        RoleMeta r = g.roles().get(roleId);
        return r == null || active(r.useTp(), r.startActiveDate(), r.endActiveDate(), LocalDateTime.now());
    }

    // ------------------------------------------------------------------ 쌍

    /** pct 는 소수 1자리 반올림. */
    public record Pair(String roleA, String roleB, double samePct, double screenPct,
            double aInBPct, double bInAPct, int common, int onlyA, int onlyB) {
    }

    public static Pair pair(PermGraph g, String a, String b) {
        Set<String> ta = tokens(g.rolePerms().get(a));
        Set<String> tb = tokens(g.rolePerms().get(b));
        int common = intersectCount(ta, tb);
        int sc = intersectCount(screens(g.rolePerms().get(a)), screens(g.rolePerms().get(b)));
        return makePair(a, b, ta.size(), tb.size(), common,
                screens(g.rolePerms().get(a)).size(), screens(g.rolePerms().get(b)).size(), sc);
    }

    /** 역색인 사용, 전체 쌍 계산 안 함. samePct 가 가장 큰 비교 대상 역할(같으면 screenPct, roleId 순). */
    public static Optional<Pair> nearest(PermGraph g, String roleId) {
        return nearest(g, new Index(g), roleId);
    }

    /** {@link #nearest(PermGraph, String)} — 만들어 둔 색인을 다시 쓴다(여러 번 부를 때). */
    public static Optional<Pair> nearest(PermGraph g, Index idx, String roleId) {
        return candidates(g, idx, roleId).stream().max(BEST);
    }

    /** 재사용 색인. g 가 바뀌면 새로 만든다. */
    public static Index index(PermGraph g) {
        return new Index(g);
    }

    /** samePct 또는 max(aInBPct, bInAPct) >= minPct 인 쌍(비교 대상끼리). roleA &lt; roleB, roleA·roleB 순 정렬. */
    public static List<Pair> pairsAtLeast(PermGraph g, double minPct) {
        return pairsAtLeast(g, new Index(g), minPct);
    }

    /** {@link #pairsAtLeast(PermGraph, double)} — 만들어 둔 색인을 다시 쓴다. 쌍 객체는 기준을 넘은 것만 만든다. */
    public static List<Pair> pairsAtLeast(PermGraph g, Index idx, double minPct) {
        List<Pair> out = new ArrayList<>();
        int n = idx.roles.size();
        for (int a = 0; a < n; a++) {
            int[] tc = idx.count(idx.tokPost, idx.roleTok[a]);
            int[] sc = null;
            int na = idx.roleTok[a].length;
            for (int b = a + 1; b < n; b++) {
                int common = tc[b];
                if (common == 0) {
                    continue;
                }
                int nb = idx.roleTok[b].length;
                if (raw(common, na + nb - common) >= minPct || raw(common, Math.min(na, nb)) >= minPct) {
                    if (sc == null) {
                        sc = idx.count(idx.scrPost, idx.roleScr[a]);
                    }
                    out.add(makePair(idx.roles.get(a), idx.roles.get(b), na, nb, common,
                            idx.roleScr[a].length, idx.roleScr[b].length, sc[b]));
                }
            }
        }
        out.sort(Comparator.comparing(Pair::roleA).thenComparing(Pair::roleB));
        return out;
    }

    /**
     * 표준 「조회 ⊂ 편집」 쌍인가(R5). 화면 100% 같고, 큰 역할에만 있는 낱개가 모두 편집용(조회 이름 규칙·엑셀·인쇄 밖 값)이면 true.
     * 포함 목록에서 이 쌍을 뺄 때 쓴다.
     */
    public static boolean readEditSplit(PermGraph g, Pair p) {
        if (!screens(g.rolePerms().get(p.roleA())).equals(screens(g.rolePerms().get(p.roleB())))
                || (p.onlyA() > 0 && p.onlyB() > 0) || (p.onlyA() == 0 && p.onlyB() == 0)) {
            return false;
        }
        String big = p.onlyA() > 0 ? p.roleA() : p.roleB();
        String small = big.equals(p.roleA()) ? p.roleB() : p.roleA();
        Set<String> extra = new TreeSet<>(tokens(g.rolePerms().get(big)));
        extra.removeAll(tokens(g.rolePerms().get(small)));
        for (String t : extra) {
            String v = t.substring(t.lastIndexOf(SEP) + 1);
            if (v.isEmpty() || READ_EXTRA.contains(v) || !PermTokens.readPreset(List.of(v)).isEmpty()) {
                return false;
            }
        }
        return true;
    }

    // ------------------------------------------------------------------ 기존 + 조금

    /** alt = 줘도 roleId 보다 권한이 늘지 않는 역할. */
    public record Plus(String roleId, String baseRoleId, double baseInRolePct,
            List<String> addedObjectIds, List<String> altRoleIds) {
    }

    /**
     * roleId(B) = 기존 역할 A + 화면 N개 인가. A = 비교 대상, A 낱개의 95% 이상이 B 안, B 에만 있는 화면 1~3개.
     * alt = 비교 대상 C 중 C ⊆ B 이고 (B − A) ⊆ C 인 역할(A + C 를 주면 B 와 같은 권한을 받고 B 보다 늘지 않음).
     * alt 는 A 가 B 안에 100% 들어 있을 때만 찾는다.
     * 정렬 = B 와 겹친 낱개 많은 순(진짜 기존 역할 먼저), baseInRolePct 큰 순, 추가 화면 적은 순, baseRoleId 순.
     */
    public static List<Plus> plusOf(PermGraph g, String roleId) {
        return plusOf(g, new Index(g), roleId);
    }

    public static List<Plus> plusAll(PermGraph g) {
        return plusAll(g, new Index(g));
    }

    /** {@link #plusAll(PermGraph)} — 만들어 둔 색인을 다시 쓴다. */
    public static List<Plus> plusAll(PermGraph g, Index idx) {
        List<Plus> out = new ArrayList<>();
        for (String r : idx.roles) {
            out.addAll(plusOf(g, idx, r));
        }
        return out;
    }

    /** {@link #plusOf(PermGraph, String)} — 만들어 둔 색인을 다시 쓴다. */
    public static List<Plus> plusOf(PermGraph g, Index idx, String roleId) {
        Set<String> tb = idx.tokensOf.containsKey(roleId) ? idx.tokensOf.get(roleId) : tokens(g.rolePerms().get(roleId));
        Set<String> sb = idx.screensOf.containsKey(roleId) ? idx.screensOf.get(roleId) : screens(g.rolePerms().get(roleId));
        List<Plus> out = new ArrayList<>();
        if (tb.isEmpty()) {
            return out;
        }
        int self = idx.roleIdx.getOrDefault(roleId, -1);
        int[] tc = idx.count(idx.tokPost, self >= 0 ? idx.roleTok[self] : idx.ids(tb, idx.tokId));
        Map<String, Integer> counts = new HashMap<>();
        for (int r = 0; r < tc.length; r++) {
            if (r == self || tc[r] == 0) {
                continue;
            }
            String a = idx.roles.get(r);
            Set<String> ta = idx.tokensOf.get(a);
            if (raw(tc[r], ta.size()) < PLUS_CONTAIN_PCT) {
                continue;
            }
            double inPct = pct(tc[r], ta.size());
            Set<String> added = new TreeSet<>(sb);
            added.removeAll(idx.screensOf.get(a));
            if (added.isEmpty() || added.size() > PLUS_SCREEN_MAX) {
                continue;
            }
            Set<String> rest = new TreeSet<>(tb);
            rest.removeAll(ta);
            // A 가 B 밖 낱개를 가지면 A + C 는 언제나 B 보다 크다 → 대안 없음
            List<String> alt = tc[r] == ta.size() ? altRoles(idx, roleId, a, tb, rest) : List.of();
            counts.put(a, tc[r]);
            out.add(new Plus(roleId, a, inPct, List.copyOf(added), alt));
        }
        out.sort(Comparator.comparingInt((Plus p) -> counts.get(p.baseRoleId())).reversed()
                .thenComparing(Comparator.comparingDouble(Plus::baseInRolePct).reversed())
                .thenComparingInt(p -> p.addedObjectIds().size())
                .thenComparing(Plus::baseRoleId));
        return out;
    }

    private static List<String> altRoles(Index idx, String roleId, String base, Set<String> tb, Set<String> rest) {
        if (rest.isEmpty()) {
            return List.of();
        }
        String first = rest.iterator().next();
        List<String> out = new ArrayList<>();
        Integer fid = idx.tokId.get(first);
        for (int ci : fid == null ? new int[0] : idx.tokPost[fid]) {
            String c = idx.roles.get(ci);
            if (c.equals(roleId) || c.equals(base)) {
                continue;
            }
            Set<String> tc = idx.tokensOf.get(c);
            if (tb.containsAll(tc) && tc.containsAll(rest)) {
                out.add(c);
            }
        }
        out.sort(Comparator.naturalOrder());
        return out;
    }

    /** 역할 ID 칸 길이(V1, char 단위). */
    private static final int ROLE_ID_MAX = 30;

    /**
     * 「더한 화면만 가진 추가 역할」의 제안 ID = {@code <BASE>_ADD}, 이미 있으면 {@code _ADD2}·{@code _ADD3}…
     * 「있음」 = 그래프의 역할 메타·퍼미션·그룹 연결에 대소문자 무시로 같은 ID. 30자를 넘으면 빈 글.
     */
    public static String suggestAddonId(PermGraph g, String baseRoleId) {
        Set<String> taken = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
        g.roles().keySet().stream().filter(java.util.Objects::nonNull).forEach(taken::add);
        g.rolePerms().keySet().stream().filter(java.util.Objects::nonNull).forEach(taken::add);
        g.groupRoles().values().forEach(rs -> rs.stream().filter(java.util.Objects::nonNull).forEach(taken::add));
        for (int n = 1; ; n++) {
            String id = baseRoleId + "_ADD" + (n == 1 ? "" : n);
            if (id.codePointCount(0, id.length()) > ROLE_ID_MAX) {
                return "";
            }
            if (!taken.contains(id)) {
                return id;
            }
        }
    }

    // ------------------------------------------------------------------ 초안 점검

    public enum Verdict { OK, WARN, BLOCK }

    /** reasonCd = SAME|NEAR|DIFF_SMALL|PLUS|NONE. */
    public record Check(String roleId, Verdict verdict, String reasonCd, Pair best, Plus plus) {
    }

    /**
     * 검사 대상 = changes 의 ROLE_OBJ KEY1 역할(처음 나온 순서). 비교 = before.applyChanges(changes) 기준.
     * 판정: 차이 0(samePct=100) → BLOCK(SAME), ≥90 → WARN(NEAR), 차이(onlyA+onlyB) ≤2 → WARN(DIFF_SMALL),
     * 기존 역할 + 화면 조금 → WARN(PLUS), 그 밖 OK(NONE). SYSADMIN 역할은 검사 안 함(OK NONE).
     */
    public static List<Check> checkDraft(PermGraph before, List<PermChange> changes) {
        Set<String> targets = new LinkedHashSet<>();
        if (changes != null) {
            for (PermChange c : changes) {
                if (c != null && PermChange.ROLE_OBJ.equals(c.tp()) && c.key1() != null) {
                    targets.add(c.key1());
                }
            }
        }
        List<Check> out = new ArrayList<>();
        if (targets.isEmpty()) {
            return out;
        }
        PermGraph after = before.applyChanges(changes);
        Index idx = new Index(after);
        for (String r : targets) {
            if (SysadminGuard.isSysadminRoleId(r)) {
                out.add(new Check(r, Verdict.OK, "NONE", null, null));
                continue;
            }
            List<Pair> cands = candidates(after, idx, r);
            Pair best = cands.stream().max(BEST).orElse(null);
            if (best != null && best.onlyA() + best.onlyB() == 0) {
                out.add(new Check(r, Verdict.BLOCK, "SAME", best, null));
                continue;
            }
            if (best != null && raw(best.common(), best.common() + best.onlyA() + best.onlyB()) >= WARN_PCT) {
                out.add(new Check(r, Verdict.WARN, "NEAR", best, null));
                continue;
            }
            Pair small = cands.stream()
                    .filter(p -> p.onlyA() + p.onlyB() <= WARN_DIFF_MAX)
                    .min(Comparator.comparingInt((Pair p) -> p.onlyA() + p.onlyB()).thenComparing(BEST.reversed()))
                    .orElse(null);
            if (small != null) {
                out.add(new Check(r, Verdict.WARN, "DIFF_SMALL", small, null));
                continue;
            }
            List<Plus> plus = plusOf(after, idx, r);
            if (!plus.isEmpty()) {
                Plus p = plus.get(0);
                Pair bp = cands.stream().filter(c -> c.roleB().equals(p.baseRoleId())).findFirst().orElse(best);
                out.add(new Check(r, Verdict.WARN, "PLUS", bp, p));
                continue;
            }
            out.add(new Check(r, Verdict.OK, "NONE", best, null));
        }
        return out;
    }

    // ------------------------------------------------------------------ 퍼미션 묶음 점검(역할 관리, 5단계 §3.2)

    /** 새 역할 자리 키. 색인·비교에만 쓴다(실제 역할 ID 와 겹치지 않음). */
    private static final String NEW_ROLE_KEY = "\u0000NEW_ROLE";

    /**
     * 퍼미션 묶음 점검 결과. reasonCd = EMPTY|SAME|SUBSET|NEAR|DIFF_SMALL|PLUS|NONE.
     * <ul>
     *   <li>best = 판정을 낸 쌍. SAME·NEAR·SUBSET·NONE = 가장 비슷한 쌍, DIFF_SMALL = 차이가 가장 적은 쌍, PLUS = 기존 역할과의 쌍</li>
     *   <li>subset = 이 낱개를 모두 가진 역할(같음 제외) 중 낱개가 가장 적은 쌍. 없으면 null</li>
     *   <li>plus = 「기존 역할 + 화면 조금」 첫 후보(PLUS 판정일 때만, 아니면 null)</li>
     *   <li>rank = 낱개를 같이 가진 비교 대상 역할 전부, samePct → screenPct 큰 순 → roleB 순</li>
     * </ul>
     * 쌍·plus 의 roleA·roleId = 점검한 역할 ID(새 역할이면 null).
     */
    public record PermsCheck(Verdict verdict, String reasonCd, boolean needReason, Pair best, Pair subset, Plus plus,
            List<Pair> rank) {
        /** best 와의 차이 낱개 수(onlyA + onlyB). best 가 없으면 0. */
        public int diffCnt() {
            return best == null ? 0 : best.onlyA() + best.onlyB();
        }
    }

    /**
     * 저장 전 퍼미션 묶음을 다른 비교 대상 역할과 견준다(역할 관리 checkRolePerms · saveCmRoleMap, 계약 §3.2 A1 · A2).
     * roleIdOrNull = 고치는 기존 역할(자기 자신과는 견주지 않음), 새 역할이면 null. perms = 저장 뒤 퍼미션 전부.
     * <ol>
     *   <li>낱개 0 → OK EMPTY</li>
     *   <li>차이 0 인 역할 있음 → BLOCK SAME</li>
     *   <li>다른 역할이 이 낱개를 모두 가짐(같음 아님) → WARN SUBSET(사유)</li>
     *   <li>가장 비슷한 역할 samePct ≥ 90 → WARN NEAR(사유)</li>
     *   <li>차이(onlyA + onlyB) ≤ 2 → WARN DIFF_SMALL(사유)</li>
     *   <li>기존 역할 + 화면 ≤ 3 → WARN PLUS(사유 없음)</li>
     *   <li>그 밖 → OK NONE</li>
     * </ol>
     * SYSADMIN 역할 = OK NONE(퍼미션 없이 계산). {@link #checkDraft} 와 같은 기준값·같은 비교 대상 규칙. 기준값 비교는 반올림 전 값.
     */
    public static PermsCheck checkPerms(PermGraph g, String roleIdOrNull, Map<String, RolePerm> perms) {
        if (tokens(perms).isEmpty()) {
            return new PermsCheck(Verdict.OK, "EMPTY", false, null, null, null, List.of());
        }
        if (roleIdOrNull != null && SysadminGuard.isSysadminRoleId(roleIdOrNull)) {
            return new PermsCheck(Verdict.OK, "NONE", false, null, null, null, List.of());
        }
        String self = roleIdOrNull == null ? NEW_ROLE_KEY : roleIdOrNull;
        Map<String, Map<String, RolePerm>> rp = new HashMap<>();
        g.rolePerms().forEach((k, v) -> {
            if (k != null) {
                rp.put(k, v);
            }
        });
        rp.put(self, perms);
        // 비슷함은 역할 메타(비교 대상 판정)와 퍼미션만 본다 — 사람·그룹·오브젝트는 싣지 않는다
        PermGraph after = new PermGraph(Map.of(), Map.of(), g.roles(), Map.of(), Map.of(), rp, List.of());
        Index idx = new Index(after);
        List<Pair> cands = candidates(after, idx, self);
        List<Pair> rank = cands.stream().sorted(BEST.reversed()).map(p -> relabel(p, roleIdOrNull)).toList();
        Pair best = rank.isEmpty() ? null : rank.get(0);

        Pair same = rank.stream().filter(p -> p.onlyA() + p.onlyB() == 0).findFirst().orElse(null);
        if (same != null) {
            return new PermsCheck(Verdict.BLOCK, "SAME", false, same, null, null, rank);
        }
        Pair subset = rank.stream().filter(p -> p.onlyA() == 0 && p.onlyB() > 0)
                .min(Comparator.comparingInt((Pair p) -> p.common() + p.onlyB()).thenComparing(Pair::roleB))
                .orElse(null);
        if (subset != null) {
            return new PermsCheck(Verdict.WARN, "SUBSET", true, best, subset, null, rank);
        }
        if (best != null && raw(best.common(), best.common() + best.onlyA() + best.onlyB()) >= WARN_PCT) {
            return new PermsCheck(Verdict.WARN, "NEAR", true, best, null, null, rank);
        }
        Pair small = rank.stream()
                .filter(p -> p.onlyA() + p.onlyB() <= WARN_DIFF_MAX)
                .min(Comparator.comparingInt((Pair p) -> p.onlyA() + p.onlyB()).thenComparing(BEST.reversed()))
                .orElse(null);
        if (small != null) {
            return new PermsCheck(Verdict.WARN, "DIFF_SMALL", true, small, null, null, rank);
        }
        List<Plus> plus = plusOf(after, idx, self);
        if (!plus.isEmpty()) {
            Plus p = plus.get(0);
            Pair bp = rank.stream().filter(c -> c.roleB().equals(p.baseRoleId())).findFirst().orElse(best);
            return new PermsCheck(Verdict.WARN, "PLUS", false, bp,
                    null, new Plus(roleIdOrNull, p.baseRoleId(), p.baseInRolePct(), p.addedObjectIds(), p.altRoleIds()), rank);
        }
        return new PermsCheck(Verdict.OK, "NONE", false, best, null, null, rank);
    }

    /**
     * 한 역할 대 전체 순위(역할 관리 searchRoleRank, 계약 §3.3). 역색인만 쓴다(전체 쌍 계산 없음).
     * 낱개를 같이 가진 비교 대상 역할(자기 제외)만, samePct → screenPct 큰 순 → roleB 순.
     */
    public static List<Pair> rank(PermGraph g, Index idx, String roleId) {
        if (roleId == null) {
            return List.of();
        }
        return candidates(g, idx, roleId).stream().sorted(BEST.reversed()).toList();
    }

    private static Pair relabel(Pair p, String roleA) {
        return new Pair(roleA, p.roleB(), p.samePct(), p.screenPct(), p.aInBPct(), p.bInAPct(),
                p.common(), p.onlyA(), p.onlyB());
    }

    // ------------------------------------------------------------------ 폴더·사람·그룹

    /** 역할 → 권한 화면이 걸친 폴더 수(폴더를 모르는 화면은 안 셈). rolePerms 가 있는 역할 전부, roleId 순. */
    public static Map<String, Integer> folderCnt(PermGraph g, Map<String, String> folderOfObject) {
        Map<String, Integer> out = new TreeMap<>();
        Map<String, String> fo = folderOfObject == null ? Map.of() : folderOfObject;
        g.rolePerms().forEach((role, perms) -> {
            if (role == null) {
                return;
            }
            Set<String> folders = new HashSet<>();
            for (String obj : perms.keySet()) {
                String f = obj == null ? null : fo.get(obj);
                if (f != null) {
                    folders.add(f);
                }
            }
            out.put(role, folders.size());
        });
        return out;
    }

    /** 그룹 거쳐 받는 사람(유효한 그룹만, 그룹 메타가 없으면 유효). userId 순. */
    public static Set<String> usersOf(PermGraph g, String roleId) {
        Set<String> groups = new HashSet<>();
        g.groupRoles().forEach((grp, roles) -> {
            if (roles.contains(roleId) && groupActive(g, grp)) {
                groups.add(grp);
            }
        });
        Set<String> out = new TreeSet<>();
        if (groups.isEmpty()) {
            return out;
        }
        g.userGroups().forEach((user, gs) -> {
            for (String x : gs) {
                if (groups.contains(x)) {
                    out.add(user);
                    break;
                }
            }
        });
        return out;
    }

    /** D19. */
    public record GroupPlus(String groupId, String baseGroupId, String addedRoleId) {
    }

    /** 그룹 G 의 역할 목록 = 기존 그룹 H 의 역할 목록 + 역할 하나. 유효한 그룹끼리, 빈 H 제외. groupId·baseGroupId 순. */
    public static List<GroupPlus> groupPlus(PermGraph g) {
        Map<Set<String>, List<String>> bySet = new HashMap<>();
        Map<String, Set<String>> sets = new TreeMap<>();
        g.groupRoles().forEach((grp, roles) -> {
            if (grp != null && !roles.isEmpty() && groupActive(g, grp)) {
                Set<String> s = new TreeSet<>();
                for (String x : roles) {
                    if (x != null) {
                        s.add(x);
                    }
                }
                sets.put(grp, s);
                bySet.computeIfAbsent(s, k -> new ArrayList<>()).add(grp);
            }
        });
        List<GroupPlus> out = new ArrayList<>();
        sets.forEach((grp, s) -> {
            if (s.size() < 2) {
                return;
            }
            for (String r : s) {
                Set<String> base = new TreeSet<>(s);
                base.remove(r);
                for (String h : bySet.getOrDefault(base, List.of())) {
                    out.add(new GroupPlus(grp, h, r));
                }
            }
        });
        out.sort(Comparator.comparing(GroupPlus::groupId).thenComparing(GroupPlus::baseGroupId));
        return out;
    }

    // ------------------------------------------------------------------ 내부

    private static final Comparator<Pair> BEST = Comparator.comparingDouble(Pair::samePct)
            .thenComparingDouble(Pair::screenPct)
            .thenComparing(Pair::roleB, Comparator.reverseOrder());

    /**
     * 비교 대상 역할의 낱개·화면과 역색인(낱개 → 역할, 화면 → 역할). 한 번 만들어 여러 번 쓴다.
     * 만든 뒤 바뀌지 않으므로 여러 스레드가 같이 읽어도 된다. 겹침 수는 정수 배열 누적으로 센다.
     */
    public static final class Index {
        final List<String> roles = new ArrayList<>();
        final Map<String, Integer> roleIdx = new HashMap<>();
        final Map<String, Set<String>> tokensOf = new HashMap<>();
        final Map<String, Set<String>> screensOf = new HashMap<>();
        final Map<String, Integer> tokId = new HashMap<>();
        final Map<String, Integer> scrId = new HashMap<>();
        /** 역할 번호 → 낱개 번호·화면 번호. */
        int[][] roleTok, roleScr;
        /** 낱개 번호·화면 번호 → 가진 역할 번호(오름차순). */
        int[][] tokPost, scrPost;

        Index(PermGraph g) {
            Map<String, Map<String, RolePerm>> sorted = new TreeMap<>();
            g.rolePerms().forEach((k, v) -> {
                if (k != null) {
                    sorted.put(k, v);
                }
            });
            sorted.forEach((role, perms) -> {
                if (!comparable(g, role)) {
                    return;
                }
                Set<String> t = tokens(perms);
                if (t.isEmpty()) {
                    return;
                }
                roleIdx.put(role, roles.size());
                roles.add(role);
                tokensOf.put(role, t);
                screensOf.put(role, screens(perms));
            });
            int n = roles.size();
            roleTok = new int[n][];
            roleScr = new int[n][];
            List<List<Integer>> tp = new ArrayList<>();
            List<List<Integer>> sp = new ArrayList<>();
            for (int r = 0; r < n; r++) {
                roleTok[r] = assign(tokensOf.get(roles.get(r)), tokId, tp, r);
                roleScr[r] = assign(screensOf.get(roles.get(r)), scrId, sp, r);
            }
            tokPost = toArrays(tp);
            scrPost = toArrays(sp);
        }

        private static int[] assign(Set<String> keys, Map<String, Integer> ids, List<List<Integer>> post, int role) {
            int[] out = new int[keys.size()];
            int i = 0;
            for (String k : keys) {
                Integer id = ids.get(k);
                if (id == null) {
                    id = ids.size();
                    ids.put(k, id);
                    post.add(new ArrayList<>());
                }
                post.get(id).add(role);
                out[i++] = id;
            }
            return out;
        }

        private static int[][] toArrays(List<List<Integer>> post) {
            int[][] out = new int[post.size()][];
            for (int i = 0; i < out.length; i++) {
                out[i] = post.get(i).stream().mapToInt(Integer::intValue).toArray();
            }
            return out;
        }

        /** 색인에 없는 키는 버리고 번호만 모은다(색인 밖 역할의 낱개·화면용). */
        int[] ids(Set<String> keys, Map<String, Integer> idMap) {
            int[] tmp = new int[keys.size()];
            int n = 0;
            for (String k : keys) {
                Integer id = idMap.get(k);
                if (id != null) {
                    tmp[n++] = id;
                }
            }
            return java.util.Arrays.copyOf(tmp, n);
        }

        /** ids 를 가진 역할별 겹친 개수(역할 번호 순 배열). */
        int[] count(int[][] post, int[] ids) {
            int[] c = new int[roles.size()];
            for (int id : ids) {
                for (int r : post[id]) {
                    c[r]++;
                }
            }
            return c;
        }
    }

    /** roleId 와 낱개를 같이 가진 비교 대상 역할과의 쌍(roleA = roleId). roleB 는 roleId 순. */
    private static List<Pair> candidates(PermGraph g, Index idx, String roleId) {
        Map<String, RolePerm> perms = g.rolePerms().get(roleId);
        Set<String> ta = idx.tokensOf.containsKey(roleId) ? idx.tokensOf.get(roleId) : tokens(perms);
        Set<String> sa = idx.screensOf.containsKey(roleId) ? idx.screensOf.get(roleId) : screens(perms);
        List<Pair> out = new ArrayList<>();
        if (ta.isEmpty()) {
            return out;
        }
        int self = idx.roleIdx.getOrDefault(roleId, -1);
        int[] tc = idx.count(idx.tokPost, self >= 0 ? idx.roleTok[self] : idx.ids(ta, idx.tokId));
        int[] sc = idx.count(idx.scrPost, self >= 0 ? idx.roleScr[self] : idx.ids(sa, idx.scrId));
        for (int b = 0; b < tc.length; b++) {
            if (b != self && tc[b] > 0) {
                out.add(makePair(roleId, idx.roles.get(b), ta.size(), idx.roleTok[b].length, tc[b],
                        sa.size(), idx.roleScr[b].length, sc[b]));
            }
        }
        return out;
    }

    private static Pair makePair(String a, String b, int na, int nb, int common, int sna, int snb, int sc) {
        return new Pair(a, b, pct(common, na + nb - common), pct(sc, sna + snb - sc),
                pct(common, na), pct(common, nb), common, na - common, nb - common);
    }

    private static int intersectCount(Set<String> a, Set<String> b) {
        Set<String> small = a.size() <= b.size() ? a : b;
        Set<String> big = small == a ? b : a;
        int n = 0;
        for (String x : small) {
            if (big.contains(x)) {
                n++;
            }
        }
        return n;
    }

    /** 반올림 안 한 %. 기준값 비교는 이것으로 한다(99.95 가 100 으로 올라가 막히지 않게). */
    private static double raw(int num, int den) {
        return den <= 0 ? 0.0 : num * 100.0 / den;
    }

    private static double pct(int num, int den) {
        return den <= 0 ? 0.0 : Math.round(num * 1000.0 / den) / 10.0;
    }

    private static boolean groupActive(PermGraph g, String groupId) {
        GroupMeta m = g.groups().get(groupId);
        return m == null || active(m.useTp(), m.startActiveDate(), m.endActiveDate(), LocalDateTime.now());
    }

    /** PermEvaluator.active 와 같은 규칙(자정 끝 날짜 = 그날 끝까지). */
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
