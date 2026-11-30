/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 초안의 역할 경고(NAME_WORD·FOLDER_MULTI)와 화면 폴더 조회 — impact·apply 공용(계약 phase2-contract.md §3.5)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity;
import com.dongkuk.dmes.mcm.entity.SecRole;
import com.dongkuk.dmes.mcm.repository.CommPermQueryRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleRepository;
import com.dongkuk.dmes.mcm.security.perm.MenuNode;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/** 막지 않는 경고를 만든다. 적용 때 사유를 요구할지는 부르는 쪽이 정한다. */
@Component
public class PermRoleWarnings {

    static final String NAME_WORD = "NAME_WORD";
    static final String FOLDER_MULTI = "FOLDER_MULTI";
    /** 추가 역할(A)이 이 화면 수 이하면 폴더 수를 보지 않는다(D30). */
    static final int ADDON_SCREEN_MAX = 5;

    private static final String KIND_ADDON = "A";
    private static final String FOLDER_SEP = " · ";

    private final CommPermQueryRepository permQuery;
    private final SecRoleRepository roles;

    public PermRoleWarnings(CommPermQueryRepository permQuery, SecRoleRepository roles) {
        this.permQuery = permQuery;
        this.roles = roles;
    }

    record Warn(String roleId, String warnCd, String detail) {
    }

    /** OBJECT_ID → 최하위 메뉴 폴더 ID, 폴더 ID → 폴더 이름·경로. */
    record Folders(Map<String, String> ofObject, Map<String, String> names, Map<String, String> paths) {
        String nameOf(String objectId) {
            String id = ofObject.get(objectId);
            return id == null ? null : names.getOrDefault(id, id);
        }
    }

    /**
     * 폴더 = 대표 메뉴 행({@code objMenus()}, WEB 우선)의 상위, 상위가 화면 메뉴면 폴더가 나올 때까지 올라간다
     * (1단계 보고서 {@code PermSimBenchService} 와 같은 규칙).
     */
    Folders folders(PermGraph g) {
        Map<String, String> names = new HashMap<>();
        Map<String, String> paths = new HashMap<>();
        for (Map<String, Object> f : permQuery.folderLov()) {
            Object nm = f.get("MENU_NM");
            String id = String.valueOf(f.get("MENU_ID"));
            names.put(id, nm == null ? id : nm.toString());
            Object path = f.get("MENU_PATH");
            paths.put(id, path == null ? names.get(id) : path.toString());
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
            while (id != null && !names.containsKey(id) && seen.add(id)) {
                id = parents.get(id);
            }
            if (id != null && names.containsKey(id)) {
                ofObject.put(obj, id);
            }
        });
        return new Folders(ofObject, names, paths);
    }

    /**
     * 대상 = 초안의 ROLE·ROLE_OBJ KEY1 역할(처음 나온 순서, SYSADMIN 제외). before = 적용 전, after = 초안을 적용한 그래프.
     * <ul>
     *   <li>NAME_WORD = 초안이 준 roleNm 이 {@link RoleNameRules#check} 에 걸림. DETAIL = 걸린 말(쉼표)</li>
     *   <li>FOLDER_MULTI = 사용 중 역할의 화면이 최하위 폴더 2곳 이상이고 예외 사유가 비었음. 추가 역할(A)이고
     *       화면 {@value #ADDON_SCREEN_MAX}개 이하면 제외. 새 역할(ROLE ADD)이거나 적용 전에 없던 폴더가 생길 때만 —
     *       이미 여러 폴더인 역할의 값만 바꾸는 초안은 경고하지 않는다(기존 위반은 정리 보고서 multiFolder).
     *       DETAIL = 폴더 경로(「 · 」, 1단계 multiFolder 와 같음)</li>
     * </ul>
     */
    List<Warn> check(PermGraph before, PermGraph after, List<PermChange> changes) {
        Set<String> targets = new LinkedHashSet<>();
        for (PermChange c : changes) {
            if ((PermChange.ROLE.equals(c.tp()) || PermChange.ROLE_OBJ.equals(c.tp()))
                    && !SysadminGuard.isSysadminRoleId(c.key1())) {
                targets.add(c.key1());
            }
        }
        List<Warn> out = new ArrayList<>();
        if (targets.isEmpty()) {
            return out;
        }
        Map<String, String> kind = new HashMap<>();
        Map<String, String> exceptRsn = new HashMap<>();
        for (SecRole r : roles.findAllById(targets)) {
            kind.put(r.getRoleId(), r.getRoleKindTp());
            exceptRsn.put(r.getRoleId(), r.getExceptRsn());
        }
        Map<String, List<String>> nameHits = new HashMap<>();
        Set<String> added = new HashSet<>();
        for (PermChange c : changes) {
            if (!PermChange.ROLE.equals(c.tp())) {
                continue;
            }
            if (PermChange.ADD.equals(c.op())) {
                added.add(c.key1());
            }
            if (c.attr("roleKindTp") != null) {
                kind.put(c.key1(), c.attr("roleKindTp"));
            }
            if (PermChange.ADD.equals(c.op()) || c.attrs().containsKey("exceptRsn")) {
                exceptRsn.put(c.key1(), c.attr("exceptRsn"));
            }
            List<String> hits = RoleNameRules.check(c.attr("roleNm"));
            if (!hits.isEmpty()) {
                nameHits.put(c.key1(), hits);
            }
        }
        Folders folders = null;
        for (String role : targets) {
            if (nameHits.containsKey(role)) {
                out.add(new Warn(role, NAME_WORD, String.join(",", nameHits.get(role))));
            }
            String rsn = exceptRsn.get(role);
            Set<String> screens = RoleSimilarity.screens(after.rolePerms().get(role));
            if ((rsn != null && !rsn.isBlank()) || screens.size() < 2 || !RoleSimilarity.comparable(after, role)
                    || (KIND_ADDON.equals(kind.get(role)) && screens.size() <= ADDON_SCREEN_MAX)) {
                continue;
            }
            if (folders == null) {
                folders = folders(after);
            }
            Set<String> ids = folderIds(folders, screens);
            if (ids.size() < 2 || (!added.contains(role)
                    && folderIds(folders, RoleSimilarity.screens(before.rolePerms().get(role))).containsAll(ids))) {
                continue;
            }
            Set<String> folderNames = new TreeSet<>();
            for (String id : ids) {
                folderNames.add(folders.paths().getOrDefault(id, id));
            }
            out.add(new Warn(role, FOLDER_MULTI, String.join(FOLDER_SEP, folderNames)));
        }
        return out;
    }

    private static Set<String> folderIds(Folders folders, Set<String> screens) {
        Set<String> out = new HashSet<>();
        for (String obj : screens) {
            String id = folders.ofObject().get(obj);
            if (id != null) {
                out.add(id);
            }
        }
        return out;
    }
}
