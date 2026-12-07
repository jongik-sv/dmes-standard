/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-02
 * 내용: commRoleMng 비슷함 · 정리 action(searchRoleCheck · searchRoleRank · searchRoleMap · checkRolePerms · saveCleanState · applyRoleClean)
 *       — 5단계 계약 §3.2 · §3.3 · §3.4
 */
package com.dongkuk.dmes.mcm.csa.commRoleMng.service;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermAiRules;
import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermApplyService;
import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermChangeValidator;
import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermImpactService;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity.Pair;
import com.dongkuk.dmes.mcm.csa.commRoleMng.dto.CommRoleMngCleanRequest;
import com.dongkuk.dmes.mcm.csa.commRoleMng.query.CommRoleMngQuery;
import com.dongkuk.dmes.mcm.entity.SecObj;
import com.dongkuk.dmes.mcm.entity.SecRole;
import com.dongkuk.dmes.mcm.entity.SecRoleClean;
import com.dongkuk.dmes.mcm.repository.CommPermQueryRepository;
import com.dongkuk.dmes.mcm.repository.SecObjRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleCleanRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleRepository;
import com.dongkuk.dmes.mcm.security.perm.MenuNode;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.PermTokens;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

import static com.dongkuk.dmes.mcm.common.util.McmValues.strOf;

/**
 * 역할 관리 비슷함 · 정리 조회. Spring bean {@code commRoleMngCleanService} → BPMN {@code commRoleMng.bpmn} 분기.
 *
 * <p>비슷함 계산은 모두 {@link RoleSimilarity}(core)가 한다. 그래프 = 지금 DB 값({@code loadAll()} 한 번, 초안 없음).
 * 받은 사람 · 그룹 수 = {@link CommPermQueryRepository#userCntByRole()} · {@link CommPermQueryRepository#groupCntByRole()}
 * (역할 목록 USER_CNT · GROUP_CNT 와 같은 값). 폴더 규칙 = 작업대 보고서 「폴더 여러 곳」과 같다(대표 메뉴의 최하위 폴더).
 *
 * <p>가이드 §6-B: Service 에 {@code @Transactional} 금지 — 트랜잭션은 BPMN process {@code tx} property 로.
 */
@Service("commRoleMngCleanService")
public class CommRoleMngCleanService {

    static final String BAD_ROW = "PERM_BAD_ROW";
    static final String NO_ROLE = "PERM_NO_ROLE";
    static final String NO_OBJ = "PERM_NO_OBJ";
    static final String SYSADMIN = "PERM_SYSADMIN";
    static final String CLEAN_REASON = "PERM_CLEAN_REASON";
    static final String CLEAN_NOT_TODO = "PERM_CLEAN_NOT_TODO";
    static final String CLEAN_BAD_ST = "PERM_CLEAN_BAD_ST";
    static final String BAD_VALUE = "PERM_BAD_VALUE";
    /** applyRoleClean 미리보기 영향 줄 최대 수(작업대 impact 와 같음). */
    static final int PREVIEW_ROWS = 200;

    /** 「사용자 없음」 칩에서 빼는 새 역할 나이(일) — 작업대 보고서와 같다. */
    static final int NO_USER_MIN_AGE_DAYS = 30;
    static final int RANK_DEFAULT = 20, RANK_MAX = 200;
    static final int MAP_DEFAULT = 40, MAP_MIN = 2, MAP_MAX = 80;
    /** checkRolePerms 줄 최대 수 · rank 줄 수. */
    static final int CHECK_ROWS_MAX = 200, CHECK_RANK = 5;

    static final ZoneId KST = ZoneId.of("Asia/Seoul");
    private static final DateTimeFormatter AT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private final ObjectProvider<PermGraphLoader> loaders;
    private final CommPermQueryRepository permQuery;
    private final CommRoleMngQuery roleMngQuery;
    private final SecRoleRepository roleRepository;
    private final SecRoleCleanRepository cleanRepository;
    private final SecObjRepository objRepository;
    private final ObjectProvider<PermApplyService> appliers;
    private final ObjectProvider<PermImpactService> impacts;
    private final SecurityIdentity identity;
    private final Clock clock = Clock.system(KST);

    public CommRoleMngCleanService(ObjectProvider<PermGraphLoader> loaders, CommPermQueryRepository permQuery,
                                   CommRoleMngQuery roleMngQuery, SecRoleRepository roleRepository,
                                   SecRoleCleanRepository cleanRepository, SecObjRepository objRepository,
                                   ObjectProvider<PermApplyService> appliers, ObjectProvider<PermImpactService> impacts,
                                   SecurityIdentity identity) {
        this.loaders = loaders;
        this.permQuery = permQuery;
        this.roleMngQuery = roleMngQuery;
        this.roleRepository = roleRepository;
        this.cleanRepository = cleanRepository;
        this.objRepository = objRepository;
        this.appliers = appliers;
        this.impacts = impacts;
        this.identity = identity;
    }

    // ────────────────────────────────────────────────────────────────
    // searchRoleCheck — 목록 칸 · 띠
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code searchRoleCheck}. 출력 {@code checks}(SYSADMIN 제외 모든 역할, ROLE_ID 순) · {@code summary}(한 줄).
     * 칩 · 정리 상태 규칙 = 계약 §3.2. 그래프 · 색인 한 번.
     */
    public Map<String, Object> searchRoleCheck(CommRoleMngCleanRequest request) {
        Ctx c = new Ctx(loadGraph());
        List<Row> rows = c.all();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("checks", rows.stream().map(Row::values).toList());
        out.put("summary", List.of(c.summary(rows)));
        return out;
    }

    /** 한 역할의 판정 줄(searchRoleCheck 칸) + 계산에 쓴 값. */
    record Row(Map<String, Object> values, String cleanSt, boolean doneInQtr) {
    }

    /** 한 번의 조회가 쓰는 그래프 · 색인 · 집계. */
    final class Ctx {
        final PermGraph g;
        final RoleSimilarity.Index idx;
        final List<String> roleIds;
        final Map<String, Long> userCnt;
        final Map<String, Long> groupCnt;
        final Map<String, SecRole> metas = new HashMap<>();
        final Folders folders;
        final Map<String, Integer> folderCnt;
        final Map<String, Pair> inc;
        final Map<String, SecRoleClean> cleans = new HashMap<>();
        final LocalDateTime now;

        Ctx(PermGraph g) {
            this.g = g;
            this.idx = RoleSimilarity.index(g);
            this.roleIds = g.roles().keySet().stream()
                    .filter(Objects::nonNull).filter(r -> !SysadminGuard.isSysadminRoleId(r)).sorted().toList();
            this.userCnt = permQuery.userCntByRole();
            this.groupCnt = permQuery.groupCntByRole();
            roleRepository.findAll().forEach(r -> metas.put(r.getRoleId(), r));
            this.folders = folders(g);
            this.folderCnt = RoleSimilarity.folderCnt(g, folders.ofObject());
            this.inc = containBySmall(g, idx);
            cleanRepository.findByTargetTp(SecRoleClean.TP_ROLE).forEach(x -> cleans.put(x.getTargetId(), x));
            this.now = LocalDateTime.now(clock.withZone(KST));
        }

        List<Row> all() {
            List<Row> rows = new ArrayList<>(roleIds.size());
            for (String r : roleIds) {
                rows.add(check(r));
            }
            return rows;
        }

        long users(String roleId) {
            return userCnt.getOrDefault(roleId, 0L);
        }

        long groups(String roleId) {
            return groupCnt.getOrDefault(roleId, 0L);
        }

        Row check(String roleId) {
            boolean cmp = RoleSimilarity.comparable(g, roleId);
            List<Pair> rank = RoleSimilarity.rank(g, idx, roleId);
            Pair same = rank.stream().filter(CommRoleMngCleanService::identical).findFirst().orElse(null);
            Pair sim = same != null ? same : rank.isEmpty() ? null : rank.get(0);

            List<String> chips = new ArrayList<>();
            RoleSimilarity.Plus plus = null;
            Pair incPair = null;
            if (cmp) {
                if (same != null) {
                    chips.add("SAME");
                } else if (sim != null && rawSame(sim) >= RoleSimilarity.WARN_PCT) {
                    chips.add("NEAR");
                }
                if (same == null) {
                    List<RoleSimilarity.Plus> ps = RoleSimilarity.plusOf(g, idx, roleId);
                    if (!ps.isEmpty()) {
                        plus = ps.get(0);
                        chips.add("PLUS");
                    }
                }
                if (chips.isEmpty()) {
                    incPair = inc.get(roleId);
                    if (incPair != null) {
                        chips.add("INC");
                    }
                }
                if (users(roleId) == 0 && oldEnough(roleId)) {
                    chips.add("NOUSE");
                }
                if (folderCnt.getOrDefault(roleId, 0) >= 2) {
                    chips.add("FOLD");
                }
            }
            boolean todoChip = chips.stream().anyMatch(x -> !"FOLD".equals(x));

            SecRoleClean clean = cleans.get(roleId);
            String st;
            boolean stale = false;
            if (!cmp) {
                st = clean != null && SecRoleClean.ST_DONE.equals(clean.getCleanSt()) ? "DONE" : "NONE";
            } else if (clean != null && SecRoleClean.ST_KEEP.equals(clean.getCleanSt())) {
                boolean fpSame = Objects.equals(clean.getPermFp(), RoleCleanRules.permFp(g.rolePerms().get(roleId)));
                st = fpSame ? "KEEP" : "TODO";
                stale = !fpSame;
            } else {
                st = todoChip ? "TODO" : "NONE";
            }
            boolean doneInQtr = clean != null && inQuarter(clean.getProcAt())
                    && (SecRoleClean.ST_DONE.equals(clean.getCleanSt()) || "KEEP".equals(st));

            Map<String, Object> m = new LinkedHashMap<>();
            m.put("ROLE_ID", roleId);
            m.put("SIM_ROLE_ID", sim == null ? null : sim.roleB());
            m.put("SAME_PCT", sim == null ? null : sim.samePct());
            m.put("SCREEN_PCT", sim == null ? null : sim.screenPct());
            m.put("IN_PCT", sim == null ? null : sim.aInBPct());
            m.put("CHIPS", String.join(",", chips));
            m.put("PLUS_BASE_ROLE_ID", plus == null ? null : plus.baseRoleId());
            m.put("PLUS_OBJECT_IDS", plus == null ? null : String.join(",", plus.addedObjectIds()));
            m.put("INC_ROLE_ID", incPair == null ? null : incPair.roleB());
            m.put("INC_PCT", incPair == null ? null : incPair.aInBPct());
            m.put("FOLDER_CNT", folderCnt.getOrDefault(roleId, 0));
            m.put("FOLDER_NMS", String.join(",", folders.pathsOfRole(g, roleId)));
            m.put("USER_CNT", users(roleId));
            m.put("GROUP_CNT", groups(roleId));
            m.put("CLEAN_ST", st);
            m.put("STALE_YN", stale ? "Y" : "N");
            m.put("CLEAN_RSN", clean == null ? null : clean.getCleanRsn());
            m.put("CLEAN_USER_ID", clean == null ? null : clean.getProcUserId());
            m.put("CLEAN_AT", clean == null || clean.getProcAt() == null ? null : AT.format(clean.getProcAt()));
            return new Row(m, st, doneInQtr);
        }

        Map<String, Object> summary(List<Row> rows) {
            int todo = (int) rows.stream().filter(r -> "TODO".equals(r.cleanSt())).count();
            int done = (int) rows.stream().filter(Row::doneInQtr).count();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("TODO_CNT", todo);
            m.put("QTR", RoleCleanRules.quarter(now));
            m.put("QTR_DONE_CNT", done);
            m.put("QTR_PCT", RoleCleanRules.progressPct(todo, done));
            m.put("WARN_PCT", (int) RoleSimilarity.WARN_PCT);
            m.put("PLUS_SCREEN_MAX", RoleSimilarity.PLUS_SCREEN_MAX);
            m.put("NO_USER_MIN_AGE_DAYS", NO_USER_MIN_AGE_DAYS);
            return m;
        }

        private boolean oldEnough(String roleId) {
            SecRole meta = metas.get(roleId);
            Instant created = meta == null ? null : meta.getCreatedAt();
            return created == null || !created.isAfter(clock.instant().minus(Duration.ofDays(NO_USER_MIN_AGE_DAYS)));
        }

        private boolean inQuarter(LocalDateTime at) {
            return at != null && !at.isBefore(RoleCleanRules.quarterStart(now)) && at.isBefore(RoleCleanRules.quarterEnd(now));
        }
    }

    /**
     * 「대부분 포함」 — 작은 쪽 역할 → 큰 쪽과의 쌍(roleA = 작은 쪽). 작업대 보고서 contains 와 같은 규칙:
     * 포함률 ≥ {@value RoleSimilarity#CONTAIN_PCT}, 같음 아님, 표준 「조회 ⊂ 편집」 쌍 제외. 여럿이면 포함률 → 일치율 큰 순 → 큰 쪽 ID.
     */
    static Map<String, Pair> containBySmall(PermGraph g, RoleSimilarity.Index idx) {
        Comparator<Pair> better = Comparator.comparingDouble(Pair::aInBPct).thenComparingDouble(Pair::samePct)
                .thenComparing(Pair::roleB, Comparator.reverseOrder());
        Map<String, Pair> out = new HashMap<>();
        for (Pair p : RoleSimilarity.pairsAtLeast(g, idx, RoleSimilarity.CONTAIN_PCT)) {
            Pair s = p.onlyB() < p.onlyA() ? flip(p) : p;
            if (raw(s.common(), s.common() + s.onlyA()) < RoleSimilarity.CONTAIN_PCT || identical(s)
                    || RoleSimilarity.readEditSplit(g, p)) {
                continue;
            }
            out.merge(s.roleA(), s, (a, b) -> better.compare(a, b) >= 0 ? a : b);
        }
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // searchRoleRank — 한 역할 대 전체
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code searchRoleRank}. 입력 roleId(필수) · limit(기본 20, 1-200). 출력 {@code rank} · {@code summary}.
     * roleId 빔 = PERM_BAD_ROW, 없는 역할 = PERM_NO_ROLE, SYSADMIN = 빈 rank.
     */
    public Map<String, Object> searchRoleRank(CommRoleMngCleanRequest request) {
        String roleId = trimToNull(request == null ? null : request.getRoleId());
        if (roleId == null) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, BAD_ROW + ": roleId 가 비었습니다");
        }
        int limit = clamp(request.getLimit(), RANK_DEFAULT, 1, RANK_MAX);
        Map<String, Object> out = new LinkedHashMap<>();
        if (SysadminGuard.isSysadminRoleId(roleId)) {
            out.put("rank", List.of());
            out.put("summary", List.of(row("ROLE_ID", roleId, "TOTAL_CNT", 0, "SHOWN_CNT", 0)));
            return out;
        }
        PermGraph g = loadGraph();
        if (!g.roles().containsKey(roleId)) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, NO_ROLE + ": 없는 역할입니다 (" + roleId + ")");
        }
        RoleSimilarity.Index idx = RoleSimilarity.index(g);
        List<Pair> rank = RoleSimilarity.rank(g, idx, roleId);
        List<Pair> shown = rank.size() > limit ? rank.subList(0, limit) : rank;
        Counts counts = new Counts();
        out.put("rank", shown.stream().map(counts::rankRow).toList());
        out.put("summary", List.of(row("ROLE_ID", roleId, "TOTAL_CNT", rank.size(), "SHOWN_CNT", shown.size())));
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // searchRoleMap — 중복 지도
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code searchRoleMap}. 입력 folderId(선택) · limit(기본 40, 2-80). 대상 = 낱개가 있는 비교 대상 역할
     * (folderId 가 있으면 그 폴더 · 아래 폴더 화면을 하나라도 가진 역할). 넘으면 가장 비슷한 상대 일치율(MAX_PCT) 큰 순 → ROLE_ID 로 자른다.
     * 출력 {@code roles}(ROLE_ID 순 = ORD) · {@code cells}(아래 삼각형, SAME_PCT &gt; 0 만) · {@code summary}.
     */
    public Map<String, Object> searchRoleMap(CommRoleMngCleanRequest request) {
        String folderId = trimToNull(request == null ? null : request.getFolderId());
        int limit = clamp(request == null ? null : request.getLimit(), MAP_DEFAULT, MAP_MIN, MAP_MAX);
        PermGraph g = loadGraph();
        RoleSimilarity.Index idx = RoleSimilarity.index(g);
        Set<String> folderObjs = null;
        if (folderId != null) {
            folderObjs = new HashSet<>();
            for (Map<String, Object> o : roleMngQuery.folderObjects(folderId)) {
                folderObjs.add(strOf(o.get("OBJECT_ID")));
            }
        }
        Map<String, List<Pair>> ranks = new HashMap<>();
        Map<String, Double> maxPct = new HashMap<>();
        List<String> picked = new ArrayList<>();
        for (String r : new TreeSet<>(g.roles().keySet())) {
            if (r == null || !RoleSimilarity.comparable(g, r)) {
                continue;
            }
            Set<String> screens = RoleSimilarity.screens(g.rolePerms().get(r));
            if (screens.isEmpty() || (folderObjs != null && screens.stream().noneMatch(folderObjs::contains))) {
                continue;
            }
            List<Pair> rank = RoleSimilarity.rank(g, idx, r);
            ranks.put(r, rank);
            maxPct.put(r, rank.isEmpty() ? 0.0 : rank.get(0).samePct());
            picked.add(r);
        }
        int total = picked.size();
        List<String> shown = picked;
        if (total > limit) {
            shown = picked.stream()
                    .sorted(Comparator.comparingDouble((String r) -> maxPct.get(r)).reversed().thenComparing(r -> r))
                    .limit(limit).sorted().toList();
        }
        Map<String, Integer> ord = new HashMap<>();
        List<Map<String, Object>> roles = new ArrayList<>(shown.size());
        for (String r : shown) {
            ord.put(r, ord.size());
            roles.add(row("ROLE_ID", r, "ORD", ord.get(r), "MAX_PCT", maxPct.get(r)));
        }
        List<Map<String, Object>> cells = new ArrayList<>();
        for (String a : shown) {
            int oa = ord.get(a);
            ranks.get(a).stream()
                    .filter(p -> ord.containsKey(p.roleB()) && ord.get(p.roleB()) < oa && p.samePct() > 0)
                    .sorted(Comparator.comparingInt(p -> ord.get(p.roleB())))
                    .forEach(p -> cells.add(row("ROLE_A", a, "ROLE_B", p.roleB(), "SAME_PCT", p.samePct())));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("roles", roles);
        out.put("cells", cells);
        out.put("summary", List.of(row("TOTAL_CNT", total, "SHOWN_CNT", shown.size(), "CUT_YN", total > shown.size() ? "Y" : "N")));
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // checkRolePerms — 만들기 전 · 저장 전 확인(읽기 전용)
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code checkRolePerms}. 입력 roleId(선택, 새 역할이면 빔) + grids {@code perms}(OBJECT_ID · BTN_PERM · POPUP_PERM, 저장 전 퍼미션 전부).
     * 판정 = {@link RoleSimilarity#checkPerms}(saveCmRoleMap 과 같음). 출력 {@code summary}(한 줄) · {@code rank}(앞 5줄).
     * 오류: 줄 200개 초과 · OBJECT_ID 빔 · 같은 OBJECT_ID 두 줄 = PERM_BAD_ROW, 없는 오브젝트 = PERM_NO_OBJ, SYSADMIN = PERM_SYSADMIN.
     */
    public Map<String, Object> checkRolePerms(CommRoleMngCleanRequest request, List<Map<String, Object>> perms) {
        String roleId = trimToNull(request == null ? null : request.getRoleId());
        if (roleId != null && SysadminGuard.isSysadminRoleId(roleId)) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, SYSADMIN + ": " + roleId + " 역할은 퍼미션 없이 모든 권한을 가집니다");
        }
        List<Map<String, Object>> rows = perms == null ? List.of() : perms.stream().filter(Objects::nonNull).toList();
        if (rows.size() > CHECK_ROWS_MAX) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, BAD_ROW + ": 퍼미션 줄은 " + CHECK_ROWS_MAX + "개까지입니다");
        }
        Map<String, RolePerm> set = new TreeMap<>();
        for (Map<String, Object> r : rows) {
            String obj = trimToNull(strOf(r.get("OBJECT_ID")));
            if (obj == null) {
                throw new BusinessException(ErrorCode.BUSINESS_ERROR, BAD_ROW + ": OBJECT_ID 가 비었습니다");
            }
            if (set.containsKey(obj)) {
                throw new BusinessException(ErrorCode.BUSINESS_ERROR, BAD_ROW + ": 같은 OBJECT_ID 가 두 번 왔습니다 (" + obj + ")");
            }
            set.put(obj, new RolePerm(roleId, obj, PermTokens.parse(strOf(r.get("BTN_PERM"))),
                    PermTokens.parse(strOf(r.get("POPUP_PERM"))), null));
        }
        if (!set.isEmpty()) {
            Set<String> found = new HashSet<>();
            for (SecObj o : objRepository.findAllById(set.keySet())) {
                found.add(o.getObjectId());
            }
            for (String obj : set.keySet()) {
                if (!found.contains(obj)) {
                    throw new BusinessException(ErrorCode.BUSINESS_ERROR, NO_OBJ + ": " + obj + " 오브젝트가 없습니다");
                }
            }
        }
        PermGraph g = loadGraph();
        RoleSimilarity.PermsCheck c = RoleSimilarity.checkPerms(g, roleId, set);
        Folders folders = folders(g);
        Set<String> fs = new HashSet<>();
        for (String obj : set.keySet()) {
            String f = folders.ofObject().get(obj);
            if (f != null) {
                fs.add(f);
            }
        }
        Pair best = c.best();
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("VERDICT", c.verdict().name());
        s.put("REASON_CD", c.reasonCd());
        s.put("NEED_REASON_YN", c.needReason() ? "Y" : "N");
        s.put("BEST_ROLE_ID", best == null ? null : best.roleB());
        s.put("BEST_PCT", best == null ? null : best.samePct());
        s.put("SUBSET_ROLE_ID", c.subset() == null ? null : c.subset().roleB());
        s.put("DIFF_CNT", best == null ? null : c.diffCnt());
        s.put("PLUS_BASE_ROLE_ID", c.plus() == null ? null : c.plus().baseRoleId());
        s.put("PLUS_OBJECT_IDS", c.plus() == null ? null : String.join(",", c.plus().addedObjectIds()));
        s.put("FOLDER_CNT", fs.size());
        Counts counts = new Counts();
        List<Pair> top = c.rank().size() > CHECK_RANK ? c.rank().subList(0, CHECK_RANK) : c.rank();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("summary", List.of(s));
        out.put("rank", top.stream().map(counts::rankRow).toList());
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // 도우미
    // ────────────────────────────────────────────────────────────────

    /** rank 줄 — 받은 사람 · 그룹 수는 처음 쓸 때 한 번 읽는다. */
    private final class Counts {
        private Map<String, Long> users;
        private Map<String, Long> groups;

        Map<String, Object> rankRow(Pair p) {
            if (users == null) {
                users = permQuery.userCntByRole();
                groups = permQuery.groupCntByRole();
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("ROLE_ID", p.roleB());
            m.put("SAME_PCT", p.samePct());
            m.put("SCREEN_PCT", p.screenPct());
            m.put("IN_PCT", p.aInBPct());
            m.put("OTHER_IN_PCT", p.bInAPct());
            m.put("COMMON_CNT", p.common());
            m.put("ONLY_A_CNT", p.onlyA());
            m.put("ONLY_B_CNT", p.onlyB());
            m.put("USER_CNT", users.getOrDefault(p.roleB(), 0L));
            m.put("GROUP_CNT", groups.getOrDefault(p.roleB(), 0L));
            return m;
        }
    }

    /** OBJECT_ID → 최하위 메뉴 폴더, 폴더 ID → 경로. 작업대 PermSimBenchService · PermCleanBenchService 와 같은 규칙. */
    record Folders(Map<String, String> ofObject, Map<String, String> paths) {
        /** 역할 화면이 걸친 폴더 경로(글자 순). */
        List<String> pathsOfRole(PermGraph g, String roleId) {
            Set<String> out = new TreeSet<>();
            for (String obj : RoleSimilarity.screens(g.rolePerms().get(roleId))) {
                String f = ofObject.get(obj);
                if (f != null) {
                    out.add(paths.getOrDefault(f, f));
                }
            }
            return List.copyOf(out);
        }
    }

    Folders folders(PermGraph g) {
        Map<String, String> paths = new HashMap<>();
        for (Map<String, Object> f : permQuery.folderLov()) {
            Object path = f.get("MENU_PATH");
            paths.put(String.valueOf(f.get("MENU_ID")), path == null ? null : path.toString());
        }
        Map<String, String> parents = new HashMap<>();
        for (MenuNode m : g.menus()) {
            if (m.objectId() != null && m.parentMenuId() != null) {
                parents.put(m.menuId(), m.parentMenuId());
            }
        }
        Map<String, String> ofObject = new HashMap<>();
        permQuery.objMenus().forEach((obj, menu) -> {
            String id = menu.folderId();
            Set<String> seen = new HashSet<>();
            while (id != null && !paths.containsKey(id) && seen.add(id)) {
                id = parents.get(id);
            }
            if (id != null && paths.containsKey(id)) {
                ofObject.put(obj, id);
            }
        });
        return new Folders(ofObject, paths);
    }

    PermGraph loadGraph() {
        PermGraphLoader loader = loaders.getIfAvailable();
        if (loader == null) {
            throw new BusinessException(ErrorCode.SERVICE_EXECUTION_ERROR,
                    "PERM_NOT_READY: 권한 그래프 로더(PermGraphLoader)가 아직 등록되지 않았습니다");
        }
        return loader.loadAll();
    }

    static boolean identical(Pair p) {
        return p.onlyA() + p.onlyB() == 0;
    }

    /** 반올림 전 일치율. 기준값 비교는 이것으로 한다. */
    static double rawSame(Pair p) {
        return raw(p.common(), p.common() + p.onlyA() + p.onlyB());
    }

    private static double raw(int num, int den) {
        return den <= 0 ? 0.0 : num * 100.0 / den;
    }

    private static Pair flip(Pair p) {
        return new Pair(p.roleB(), p.roleA(), p.samePct(), p.screenPct(), p.bInAPct(), p.aInBPct(),
                p.common(), p.onlyB(), p.onlyA());
    }

    static int clamp(Integer v, int dflt, int min, int max) {
        if (v == null) {
            return dflt;
        }
        return Math.max(min, Math.min(max, v));
    }

    static String trimToNull(String s) {
        if (s == null) {
            return null;
        }
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }

    static Map<String, Object> row(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }
    // ────────────────────────────────────────────────────────────────
    // saveCleanState — 그대로 둠 · 되돌리기
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code saveCleanState}. 입력 roleId · state(KEEP | UNDO) · reason(KEEP 필수 5-1,000자).
     * KEEP = 지금 할 일(TODO)인 역할만, 행 넣기 또는 덮기(지금 지문 · 나 · 지금 KST). UNDO = KEEP 행 지움.
     * 출력 {@code checks}(그 역할 한 줄) · {@code summary}(searchRoleCheck 와 같음).
     */
    public Map<String, Object> saveCleanState(CommRoleMngCleanRequest request) {
        String roleId = trimToNull(request == null ? null : request.getRoleId());
        String state = trimToNull(request == null ? null : request.getState());
        if (roleId == null) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, BAD_ROW + ": roleId 가 비었습니다");
        }
        if (!"KEEP".equals(state) && !"UNDO".equals(state)) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, BAD_ROW + ": state 는 KEEP 또는 UNDO 입니다 (" + state + ")");
        }
        if (SysadminGuard.isSysadminRoleId(roleId)) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, SYSADMIN + ": " + roleId + " 역할은 정리 대상이 아닙니다");
        }
        PermGraph g = loadGraph();
        if (!g.roles().containsKey(roleId)) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, NO_ROLE + ": 없는 역할입니다 (" + roleId + ")");
        }
        SecRoleClean.PK pk = new SecRoleClean.PK(SecRoleClean.TP_ROLE, roleId);
        SecRoleClean row = cleanRepository.findById(pk).orElse(null);
        if ("KEEP".equals(state)) {
            String reason = request.getReason() == null ? null : request.getReason().trim();
            if (!RoleCleanRules.reasonOk(reason)) {
                throw new BusinessException(ErrorCode.BUSINESS_ERROR, CLEAN_REASON + ": 사유는 5자 이상 1,000자 이하로 입력하세요");
            }
            if (!"TODO".equals(new Ctx(g).check(roleId).cleanSt())) {
                throw new BusinessException(ErrorCode.BUSINESS_ERROR, CLEAN_NOT_TODO + ": " + roleId + " 역할은 지금 할 일이 아닙니다");
            }
            if (row == null) {
                row = new SecRoleClean(SecRoleClean.TP_ROLE, roleId);
            }
            row.setCleanSt(SecRoleClean.ST_KEEP);
            row.setPermFp(RoleCleanRules.permFp(g.rolePerms().get(roleId)));
            row.setCleanRsn(reason);
            row.setApplyId(null);
            row.setProcUserId(currentUser());
            row.setProcAt(LocalDateTime.now(clock));
            cleanRepository.saveAndFlush(row);
        } else {
            if (row == null || !SecRoleClean.ST_KEEP.equals(row.getCleanSt())) {
                throw new BusinessException(ErrorCode.BUSINESS_ERROR,
                        CLEAN_BAD_ST + ": " + roleId + " 역할은 그대로 둠 상태가 아닙니다");
            }
            cleanRepository.delete(row);
            cleanRepository.flush();
        }
        Ctx c = new Ctx(g);
        List<Row> rows = c.all();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("checks", rows.stream().filter(x -> roleId.equals(x.values().get("ROLE_ID"))).map(Row::values).toList());
        out.put("summary", List.of(c.summary(rows)));
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // applyRoleClean — 합치기 · 나누기 · 사용 안 함
    // ────────────────────────────────────────────────────────────────

    /**
     * action {@code applyRoleClean}. 입력 kind(MERGE | SPLIT | OFF) · targetRoleId · reason(5-1,000자) · previewYn · confirmLoss
     * + grids {@code changes}(작업대 PermChangeRow 칸). 계약 §3.4.
     * previewYn Y = 검사(APPLY 모드) + 작업대 impact 와 같은 묶음(summary · impacts 200줄 · similar · retire …), 저장 없음.
     * 그 밖 = 적용 엔진 {@link PermApplyService#applyChanges(List, String, String, boolean)}(사유 = 메모 = 비슷함 사유) 뒤
     * useTp N 으로 끈 역할마다 정리 상태 DONE 행. 출력 {@code result}(APPLY_ID · CHANGE_CNT).
     */
    public Map<String, Object> applyRoleClean(CommRoleMngCleanRequest request, List<Map<String, Object>> changes) {
        String kind = trimToNull(request == null ? null : request.getKind());
        if (!List.of("MERGE", "SPLIT", "OFF").contains(kind == null ? "" : kind)) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, BAD_VALUE + ": kind 는 MERGE, SPLIT, OFF 중 하나입니다 (" + kind + ")");
        }
        String target = trimToNull(request.getTargetRoleId());
        if (target == null) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, BAD_VALUE + ": targetRoleId 가 비었습니다");
        }
        if (SysadminGuard.isSysadminRoleId(target)) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, SYSADMIN + ": " + target + " 역할은 정리할 수 없습니다");
        }
        String reason = request.getReason() == null ? null : request.getReason().trim();
        if (!RoleCleanRules.reasonOk(reason)) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, CLEAN_REASON + ": 사유는 5자 이상 1,000자 이하로 입력하세요");
        }
        List<PermChange> list = PermChangeValidator.parse(changes);
        checkKinds(list, kind);
        checkShape(list, kind, target);
        if (list.stream().anyMatch(CommRoleMngCleanService::roleObjWithoutAi)) {
            list = withAi(list, target, loadGraph());
        }

        PermApplyService applier = appliers.getIfAvailable();
        if (applier == null) {
            throw new BusinessException(ErrorCode.SERVICE_EXECUTION_ERROR, "PERM_NOT_READY: 적용 서비스가 등록되지 않았습니다");
        }
        if ("Y".equalsIgnoreCase(trimToNull(request.getPreviewYn()))) {
            PermImpactService impact = impacts.getIfAvailable();
            if (impact == null) {
                throw new BusinessException(ErrorCode.SERVICE_EXECUTION_ERROR, "PERM_NOT_READY: 영향 계산 서비스가 등록되지 않았습니다");
            }
            applier.checkChanges(list);
            return impact.preview(list, PREVIEW_ROWS);
        }
        List<Map<String, Object>> result = applier.applyChanges(list, reason, reason,
                "Y".equalsIgnoreCase(trimToNull(request.getConfirmLoss())));
        String applyId = result.isEmpty() ? null : strOf(result.get(0).get("APPLY_ID"));
        markDone(list, reason, applyId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("result", result);
        return out;
    }

    private static boolean roleObjWithoutAi(PermChange c) {
        return PermChange.ROLE_OBJ.equals(c.tp()) && !PermChange.DEL.equals(c.op())
                && c.attr(PermChange.ATTR_AI_PERM) == null;
    }

    /**
     * AI 권한(D48)을 보내지 않은 ROLE_OBJ 줄에 AI 값을 채운다 — 이 화면은 AI 칸을 보내지 않는다.
     * 값의 출처 = 그 줄 역할의 지금 행 + 정리 대상 역할(target)의 같은 화면 행.
     * AI = 줄의 BTN ∪ POPUP 중 (출처 AI 에 있던 값 ∪ 출처 어디에도 없던 새 값). 합치기 = A ∪ B 의 AI, 나누기 = X 의 AI 중 그 조각 안 값.
     * 출처 행이 없으면 그대로 둔다(처음 값 BTN ∪ POPUP).
     */
    static List<PermChange> withAi(List<PermChange> list, String target, PermGraph g) {
        List<PermChange> out = new ArrayList<>(list.size());
        for (PermChange c : list) {
            if (!roleObjWithoutAi(c)) {
                out.add(c);
                continue;
            }
            List<RolePerm> src = new ArrayList<>();
            RolePerm own = g.rolePerms().getOrDefault(c.key1(), Map.of()).get(c.key2());
            if (own != null) src.add(own);
            RolePerm from = c.key1().equals(target) ? null : g.rolePerms().getOrDefault(target, Map.of()).get(c.key2());
            if (from != null) src.add(from);
            if (src.isEmpty()) {
                out.add(c);
                continue;
            }
            Set<String> srcAi = new HashSet<>();
            Set<String> srcVals = new HashSet<>();
            for (RolePerm p : src) {
                srcAi.addAll(p.aiPerm());
                srcVals.addAll(p.btnPerm());
                srcVals.addAll(p.popupPerm());
            }
            List<String> ai = new ArrayList<>();
            for (String t : PermAiRules.allowed(PermTokens.parse(c.btnPerm()), PermTokens.parse(c.popupPerm()))) {
                if (srcAi.contains(t) || !srcVals.contains(t)) ai.add(t);
            }
            Map<String, String> attrs = new LinkedHashMap<>(c.attrs());
            attrs.put(PermChange.ATTR_AI_PERM, PermTokens.join(ai));
            out.add(new PermChange(c.tp(), c.key1(), c.key2(), c.op(), c.btnPerm(), c.popupPerm(), attrs));
        }
        return out;
    }

    /** 허용 변경 = ROLE ADD(SPLIT 만) · ROLE UPD · ROLE_OBJ ADD/UPD · GRP_ROLE ADD/DEL. */
    static void checkKinds(List<PermChange> list, String kind) {
        if (list.isEmpty()) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, BAD_VALUE + ": changes 가 비었습니다");
        }
        for (PermChange c : list) {
            boolean ok = switch (c.tp()) {
                case PermChange.ROLE -> PermChange.UPD.equals(c.op()) || (PermChange.ADD.equals(c.op()) && "SPLIT".equals(kind));
                case PermChange.ROLE_OBJ -> PermChange.ADD.equals(c.op()) || PermChange.UPD.equals(c.op());
                case PermChange.GRP_ROLE -> PermChange.ADD.equals(c.op()) || PermChange.DEL.equals(c.op());
                default -> false;
            };
            if (!ok) {
                throw new BusinessException(ErrorCode.BUSINESS_ERROR,
                        BAD_VALUE + ": changes — " + kind + " 에 쓸 수 없는 변경입니다 (" + c.tp() + " " + c.op() + " " + c.key1() + ")");
            }
        }
    }

    /** kind 맞춤 — 대상 역할의 ROLE UPD 한 줄이 kind 모양이어야 한다(계약 §3.4). */
    static void checkShape(List<PermChange> list, String kind, String target) {
        List<PermChange> upd = list.stream()
                .filter(c -> PermChange.ROLE.equals(c.tp()) && PermChange.UPD.equals(c.op()) && target.equals(c.key1()))
                .toList();
        boolean ok = upd.size() == 1;
        if (ok) {
            PermChange u = upd.get(0);
            int into = intoRoleIds(u).size();
            ok = switch (kind) {
                case "MERGE" -> "N".equals(u.attr("useTp")) && PermChange.RETIRE_MERGE.equals(u.attr("retireTp")) && into == 1;
                case "SPLIT" -> PermChange.RETIRE_SPLIT.equals(u.attr("retireTp")) && into >= 2;
                default -> list.size() == 1 && "N".equals(u.attr("useTp")) && u.attr("retireTp") == null;
            };
        }
        if (!ok) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR,
                    BAD_VALUE + ": kind — " + target + " 역할의 " + kind + " 변경 모양이 아닙니다");
        }
    }

    private static List<String> intoRoleIds(PermChange c) {
        String csv = c.attr("intoRoleIds");
        List<String> out = new ArrayList<>();
        if (csv != null) {
            for (String s : csv.split(",")) {
                if (!s.isBlank()) {
                    out.add(s.trim());
                }
            }
        }
        return out;
    }

    /** 끈 역할(ROLE UPD useTp N)마다 DONE 행 넣기 · 덮기. 지문 = 적용 뒤 그 역할 퍼미션. 같은 트랜잭션. */
    private void markDone(List<PermChange> list, String reason, String applyId) {
        Set<String> off = new TreeSet<>();
        for (PermChange c : list) {
            if (PermChange.ROLE.equals(c.tp()) && PermChange.UPD.equals(c.op()) && "N".equals(c.attr("useTp"))) {
                off.add(c.key1());
            }
        }
        if (off.isEmpty()) {
            return;
        }
        PermGraph g = loadGraph();
        String user = currentUser();
        LocalDateTime now = LocalDateTime.now(clock);
        for (String roleId : off) {
            SecRoleClean row = cleanRepository.findById(new SecRoleClean.PK(SecRoleClean.TP_ROLE, roleId))
                    .orElseGet(() -> new SecRoleClean(SecRoleClean.TP_ROLE, roleId));
            row.setCleanSt(SecRoleClean.ST_DONE);
            row.setPermFp(RoleCleanRules.permFp(g.rolePerms().get(roleId)));
            row.setCleanRsn(reason);
            row.setApplyId(applyId);
            row.setProcUserId(user);
            row.setProcAt(now);
            cleanRepository.save(row);
        }
        cleanRepository.flush();
    }

    private String currentUser() {
        String user = identity.currentUserId();
        if (user == null || user.isBlank()) {
            throw new BusinessException(ErrorCode.ACCESS_DENIED, "PERM_NO_USER: 로그인한 사용자를 알 수 없습니다");
        }
        return user;
    }
}
