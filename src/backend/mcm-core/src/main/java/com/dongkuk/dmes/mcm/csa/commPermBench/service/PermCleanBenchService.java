/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: commPermBench 역할 합치기·나누기 계획 조회(searchMergePlan·searchSplitPlan) — 계약 phase3-contract.md §3.2
 * 수정: 2026-12-02 @jongik-sv — groups 줄에 ROLE_GROUP_NM 칸 더함(역할 관리 나누기 창, 5단계)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.CommPermBenchMergePlanRequest;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.CommPermBenchSplitPlanRequest;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleCleanPlan;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleCleanPlan.SplitTp;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity;
import com.dongkuk.dmes.mcm.entity.SecRole;
import com.dongkuk.dmes.mcm.entity.SecRoleGroup;
import com.dongkuk.dmes.mcm.repository.CommPermQueryRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleRepository;
import com.dongkuk.dmes.mcm.security.perm.MenuNode;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.function.Supplier;

/**
 * 역할 합치기·나누기 계획 조회(보기 전용). Spring bean {@code commPermBenchCleanService} → BPMN {@code camunda:class}.
 *
 * <p>계획 계산은 모두 {@link RoleCleanPlan}(core)이 한다 — 이 클래스는 그래프를 읽고, 대상 역할을 검사하고, 이름을 붙여
 * 결과를 응답 칸으로 옮길 뿐이다. 그래프 = 지금 DB 값({@code loadAll()}, 초안 없음).
 * 막힘({@code BLOCK_CD})·DATA_PERM 은 오류가 아니라 summary 로 돌려준다.
 *
 * <p>가이드 §6-B: Service 에 {@code @Transactional} 금지 — 트랜잭션은 BPMN process {@code tx} property 로.
 */
@Service("commPermBenchCleanService")
public class PermCleanBenchService {

    private final ObjectProvider<PermGraphLoader> loaders;
    private final SecRoleRepository roleRepository;
    private final CommPermQueryRepository permQuery;
    private final PermImpactNames names;
    private final SysadminGuard sysadminGuard;

    public PermCleanBenchService(ObjectProvider<PermGraphLoader> loaders, SecRoleRepository roleRepository,
                                 CommPermQueryRepository permQuery, PermImpactNames names, SysadminGuard sysadminGuard) {
        this.loaders = loaders;
        this.roleRepository = roleRepository;
        this.permQuery = permQuery;
        this.names = names;
        this.sysadminGuard = sysadminGuard;
    }

    /** 그룹 이름(groups 줄 ROLE_GROUP_NM, 5단계 역할 관리 나누기 창). 없으면 이름 칸 = null. */
    private SecRoleGroupRepository groupRepository;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void setGroupRepository(SecRoleGroupRepository groupRepository) {
        this.groupRepository = groupRepository;
    }

    /** 그룹 ID → 이름. 저장소가 없거나 ID 가 없으면 빈 Map. */
    private Map<String, String> groupNames(Collection<String> groupIds) {
        Map<String, String> out = new HashMap<>();
        if (groupRepository == null || groupIds == null || groupIds.isEmpty()) {
            return out;
        }
        for (SecRoleGroup g : groupRepository.findAllById(groupIds)) {
            out.put(g.getRoleGroupId(), g.getRoleGroupNm());
        }
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // searchMergePlan — BPMN output="result"
    // ────────────────────────────────────────────────────────────────

    /** 합치기 계획. {@code summary}(한 줄) · {@code groups}(없앨 역할을 가진 그룹) · {@code onlyRetire}(B 에만 있는 화면). */
    public Map<String, Object> searchMergePlan(CommPermBenchMergePlanRequest request) {
        String keep = require(request == null ? null : request.getKeepRoleId(), "keepRoleId");
        String retire = require(request == null ? null : request.getRetireRoleId(), "retireRoleId");
        forbidSensitive(keep, retire);
        if (keep.equals(retire)) {
            throw badRole(keep);
        }
        PermGraph g = loadGraph();
        requireRole(g, keep);
        requireRole(g, retire);
        RoleCleanPlan.MergePlan plan = plan(() -> RoleCleanPlan.merge(g, keep, retire));

        Set<String> haveKeep = new HashSet<>(plan.groupsHaveKeep());
        Set<String> objectIds = new TreeSet<>();
        plan.onlyRetire().forEach(i -> objectIds.add(i.objectId()));
        Map<String, String> objectNames = objectNames(objectIds);
        Folders folders = folders(g);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("summary", List.of(row("KEEP_ROLE_ID", plan.keep(), "RETIRE_ROLE_ID", plan.retire(),
                "GROUP_CNT", plan.groupIds().size(), "GROUP_HAVE_KEEP_CNT", plan.groupsHaveKeep().size(),
                "KEEP_ONLY_GAIN_USER_CNT", plan.keepOnlyGainUserCnt(), "DATA_PERM_YN", yn(plan.dataPerm()))));
        Map<String, String> groupNms = groupNames(plan.groupIds());
        out.put("groups", plan.groupIds().stream()
                .map(id -> row("ROLE_GROUP_ID", id, "HAS_KEEP_YN", yn(haveKeep.contains(id)), "ROLE_GROUP_NM", groupNms.get(id)))
                .toList());
        // AI_PERM(D48) = B 의 그 화면 AI 권한 전부 — 화면이 A 줄 AI 를 A ∪ B(그 줄 BTN ∪ POPUP 안)로 만든다
        Map<String, RolePerm> retirePerms = g.rolePerms().getOrDefault(retire, Map.of());
        out.put("onlyRetire", plan.onlyRetire().stream()
                .map(i -> row("OBJECT_ID", i.objectId(), "OBJECT_NM", objectNames.get(i.objectId()),
                        "FOLDER_PATH", folders.pathOfObject(i.objectId()),
                        "BTN_PERM", join(i.btn()), "POPUP_PERM", join(i.popup()),
                        "AI_PERM", retirePerms.containsKey(i.objectId()) ? join(retirePerms.get(i.objectId()).aiPerm()) : null,
                        "REGISTER_YN", yn(i.register()),
                        "ADD_GAIN_USER_CNT", i.addGainUserCnt(), "DROP_LOSE_USER_CNT", i.dropLoseUserCnt()))
                .toList());
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // searchSplitPlan — BPMN output="result"
    // ────────────────────────────────────────────────────────────────

    /**
     * 나누기 계획. {@code summary}(한 줄) · {@code parts} · {@code partPerms} · {@code screens}(X 의 화면 전부) · {@code groups}.
     * PART_NO 는 1부터.
     */
    public Map<String, Object> searchSplitPlan(CommPermBenchSplitPlanRequest request) {
        String roleId = require(request == null ? null : request.getRoleId(), "roleId");
        SplitTp tp = splitTp(roleId, require(request.getSplitTp(), "splitTp"));
        Map<String, Integer> screenParts = tp == SplitTp.SCREEN ? screenParts(roleId, request.getScreenParts()) : null;
        forbidSensitive(roleId);
        PermGraph g = loadGraph();
        requireRole(g, roleId);

        Map<String, SecRole> metas = new TreeMap<>();
        roleRepository.findAll().forEach(r -> metas.put(r.getRoleId(), r));
        Folders folders = folders(g);
        RoleCleanPlan.SplitPlan plan = plan(() -> RoleCleanPlan.split(g, roleId, roleName(metas, roleId), tp,
                folders.ofObject(), folders.names(), screenParts));

        Set<String> screenIds = new TreeSet<>(g.rolePerms().get(roleId).keySet());
        Set<String> objectIds = new TreeSet<>(screenIds);
        plan.parts().forEach(p -> objectIds.addAll(p.perms().keySet()));
        Map<String, String> objectNames = objectNames(objectIds);

        List<Map<String, Object>> parts = new ArrayList<>();
        List<Map<String, Object>> partPerms = new ArrayList<>();
        int no = 0;
        for (RoleCleanPlan.Part part : plan.parts()) {
            no++;
            String suggestId = part.suggestId() == null || part.suggestId().isEmpty() ? null : part.suggestId();
            // PLUS 의 「다시 씀」 부분은 core 이름이 역할 ID 다 — DB 역할 이름으로 바꾼다
            String suggestNm = suggestId != null && suggestId.equals(part.reuseRoleId())
                    ? roleName(metas, suggestId) : part.suggestNm();
            parts.add(row("PART_NO", no, "SUGGEST_ID", suggestId, "SUGGEST_NM", suggestNm,
                    "ROLE_KIND_TP", part.roleKindTp(), "FOLDER_ID", part.folderId(),
                    "FOLDER_PATH", folders.path(part.folderId()), "REUSE_ROLE_ID", part.reuseRoleId(),
                    "STANDARD_ROLE_ID", standardRoleId(g, metas, folders, roleId, part)));
            for (Map.Entry<String, RolePerm> e : new TreeMap<>(part.perms()).entrySet()) {
                partPerms.add(row("PART_NO", no, "OBJECT_ID", e.getKey(), "OBJECT_NM", objectNames.get(e.getKey()),
                        "BTN_PERM", join(e.getValue().btnPerm()), "POPUP_PERM", join(e.getValue().popupPerm()),
                        "AI_PERM", join(e.getValue().aiPerm())));
            }
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("summary", List.of(row("ROLE_ID", plan.roleId(), "SPLIT_TP", plan.tp().name(),
                "GROUP_CNT", plan.groupIds().size(), "USER_CNT", plan.userCnt(), "BLOCK_CD", plan.blockCd(),
                "DATA_PERM_YN", yn(plan.dataPerm()), "LOST_TOKENS", join(plan.lostTokens()))));
        out.put("parts", parts);
        out.put("partPerms", partPerms);
        out.put("screens", screenIds.stream()
                .map(id -> row("OBJECT_ID", id, "OBJECT_NM", objectNames.get(id),
                        "FOLDER_ID", folders.ofObject().get(id), "FOLDER_PATH", folders.pathOfObject(id)))
                .toList());
        Map<String, String> groupNms = groupNames(plan.groupIds());
        out.put("groups", plan.groupIds().stream()
                .map(id -> row("ROLE_GROUP_ID", id, "ROLE_GROUP_NM", groupNms.get(id))).toList());
        return out;
    }

    /**
     * 같은 폴더의 표준 역할 후보(D25, 참고만) — 이름이 「폴더명 조회」(부분 값이 모두 조회 쪽일 때) 또는 「폴더명 편집」인
     * 사용 중 역할. 나누는 역할 자신은 뺀다. 여럿이면 ID 가 작은 것, 없거나 부분이 한 폴더가 아니면 null.
     */
    private static String standardRoleId(PermGraph g, Map<String, SecRole> metas, Folders folders, String roleId,
                                         RoleCleanPlan.Part part) {
        String folderNm = part.folderId() == null ? null : folders.names().get(part.folderId());
        if (folderNm == null) {
            return null;
        }
        boolean viewOnly = part.perms().values().stream()
                .allMatch(p -> p.btnPerm().stream().allMatch(RoleCleanPlan::isReadToken));
        String wanted = folderNm.trim() + (viewOnly ? " 조회" : " 편집");
        return metas.values().stream()
                .filter(r -> r.getRoleNm() != null && wanted.equals(r.getRoleNm().trim()))
                .map(SecRole::getRoleId)
                .filter(id -> !id.equals(roleId) && RoleSimilarity.comparable(g, id))
                .findFirst().orElse(null);
    }

    private static String roleName(Map<String, SecRole> metas, String roleId) {
        SecRole r = metas.get(roleId);
        return r == null || r.getRoleNm() == null || r.getRoleNm().isBlank() ? roleId : r.getRoleNm();
    }

    // ────────────────────────────────────────────────────────────────
    // 폴더
    // ────────────────────────────────────────────────────────────────

    /** OBJECT_ID → 최하위 메뉴 폴더, 폴더 ID → 경로·이름. */
    private record Folders(Map<String, String> ofObject, Map<String, String> paths, Map<String, String> names) {
        String path(String folderId) {
            return folderId == null ? null : paths.get(folderId);
        }

        String pathOfObject(String objectId) {
            return path(ofObject.get(objectId));
        }
    }

    /** {@link PermSimBenchService} 의 폴더 규칙과 같다 — 보고서 「폴더 여러 곳」과 폴더별 나누기가 같은 폴더를 본다. */
    private Folders folders(PermGraph g) {
        Map<String, String> paths = new HashMap<>();
        Map<String, String> folderNames = new HashMap<>();
        for (Map<String, Object> f : permQuery.folderLov()) {
            String id = String.valueOf(f.get("MENU_ID"));
            paths.put(id, f.get("MENU_PATH") == null ? null : f.get("MENU_PATH").toString());
            if (f.get("MENU_NM") != null) {
                folderNames.put(id, f.get("MENU_NM").toString());
            }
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
        return new Folders(ofObject, paths, folderNames);
    }

    // ────────────────────────────────────────────────────────────────
    // 입력·검사·도우미
    // ────────────────────────────────────────────────────────────────

    private static String require(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE,
                    CommPermBenchService.REQUIRED + ": " + name + " 가 필요합니다");
        }
        return value.trim();
    }

    private static SplitTp splitTp(String roleId, String value) {
        for (SplitTp tp : SplitTp.values()) {
            if (tp.name().equals(value)) {
                return tp;
            }
        }
        throw new BusinessException(ErrorCode.INVALID_VALUE,
                CommPermBenchService.BAD_VALUE + ": role:" + roleId + " splitTp");
    }

    /** 「OBJ:0|1|2,…」 → 화면 → 부분. 비면 빈 지도(모든 화면이 아직 배치 전 = 잃는 값으로 돌아간다). */
    private static Map<String, Integer> screenParts(String roleId, String value) {
        Map<String, Integer> out = new HashMap<>();
        if (value == null || value.isBlank()) {
            return out;
        }
        for (String item : value.split(",")) {
            if (item.isBlank()) {
                continue;
            }
            int at = item.lastIndexOf(':');
            String obj = at < 0 ? "" : item.substring(0, at).trim();
            String part = at < 0 ? "" : item.substring(at + 1).trim();
            if (obj.isEmpty() || !(part.equals("0") || part.equals("1") || part.equals("2"))) {
                throw new BusinessException(ErrorCode.INVALID_VALUE,
                        CommPermBenchService.BAD_VALUE + ": role:" + roleId + " screenParts");
            }
            out.put(obj, Integer.valueOf(part));
        }
        return out;
    }

    /** SYSADMIN 과 SYSADMIN 전용 오브젝트 퍼미션을 가진 역할은 합치지도 나누지도 않는다. */
    private void forbidSensitive(String... roleIds) {
        Set<String> sensitive = sysadminGuard.sensitiveRoles(List.of(roleIds));
        if (!sensitive.isEmpty()) {
            throw new BusinessException(ErrorCode.ACCESS_DENIED,
                    PermChangeValidator.FORBIDDEN + ": role:" + sensitive.iterator().next());
        }
    }

    /**
     * 있는 역할이고 비교 대상(사용 중·기간 안)이어야 한다. core 도 비교 대상을 검사하지만 합치기에서는 남길 역할만 안 맞아도
     * 없앨 역할 ID 를 담아 던지므로, 어느 역할이 안 맞는지 여기서 먼저 가린다.
     */
    private static void requireRole(PermGraph g, String roleId) {
        if (!g.roles().containsKey(roleId) || !RoleSimilarity.comparable(g, roleId)) {
            throw badRole(roleId);
        }
    }

    private static BusinessException badRole(String roleId) {
        return new BusinessException(ErrorCode.INVALID_VALUE, CommPermBenchService.BAD_VALUE + ": role:" + roleId);
    }

    /** core 의 {@code IllegalArgumentException("role:R")}(비교 대상 아님·퍼미션 없음) → {@code PERM_BAD_VALUE: role:R}. */
    private static <T> T plan(Supplier<T> calc) {
        try {
            return calc.get();
        } catch (IllegalArgumentException e) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, CommPermBenchService.BAD_VALUE + ": " + e.getMessage());
        }
    }

    private PermGraph loadGraph() {
        PermGraphLoader loader = loaders.getIfAvailable();
        if (loader == null) {
            throw new BusinessException(ErrorCode.SERVICE_EXECUTION_ERROR,
                    PermBenchGraphSource.NOT_READY + ": 권한 그래프 로더(PermGraphLoader)가 아직 등록되지 않았습니다");
        }
        return loader.loadAll();
    }

    private Map<String, String> objectNames(Set<String> objectIds) {
        return objectIds.isEmpty() ? Map.of() : names.objectNames(objectIds);
    }

    private static String join(List<String> values) {
        return values == null || values.isEmpty() ? null : String.join(",", values);
    }

    private static String yn(boolean b) {
        return b ? "Y" : "N";
    }

    /** 칸 이름·값 짝을 넣은 순서대로 담은 응답 행. */
    private static Map<String, Object> row(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }
}
