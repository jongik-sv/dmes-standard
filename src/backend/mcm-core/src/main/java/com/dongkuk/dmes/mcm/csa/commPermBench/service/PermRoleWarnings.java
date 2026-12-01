/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 초안의 역할 경고(NAME_WORD)와 화면 폴더 조회 — impact·apply 공용(계약 phase2-contract.md §3.5).
 *       폴더 2곳 이상 경고(FOLDER_MULTI)·역할 종류(기본·추가)는 2026-12-01 사용자 결정으로 없앴다 — 폴더는 운영 참고일 뿐이다.
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.repository.CommPermQueryRepository;
import com.dongkuk.dmes.mcm.security.perm.MenuNode;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** 막지 않는 경고를 만든다. 적용 때 사유를 요구할지는 부르는 쪽이 정한다. */
@Component
public class PermRoleWarnings {

    static final String NAME_WORD = "NAME_WORD";

    private final CommPermQueryRepository permQuery;

    public PermRoleWarnings(CommPermQueryRepository permQuery) {
        this.permQuery = permQuery;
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
     * 대상 = 초안의 ROLE KEY1 역할(처음 나온 순서, SYSADMIN 제외).
     * NAME_WORD = 초안이 준 roleNm 이 {@link RoleNameRules#check} 에 걸림. DETAIL = 걸린 말(쉼표).
     * before·after 는 부르는 쪽과 모양을 맞추려 받는다(지금은 쓰지 않는다).
     */
    List<Warn> check(PermGraph before, PermGraph after, List<PermChange> changes) {
        Map<String, List<String>> nameHits = new LinkedHashMap<>();
        for (PermChange c : changes) {
            if (!PermChange.ROLE.equals(c.tp()) || SysadminGuard.isSysadminRoleId(c.key1()) || nameHits.containsKey(c.key1())) {
                continue;
            }
            List<String> hits = RoleNameRules.check(c.attr("roleNm"));
            if (!hits.isEmpty()) {
                nameHits.put(c.key1(), hits);
            }
        }
        List<Warn> out = new ArrayList<>();
        nameHits.forEach((role, hits) -> out.add(new Warn(role, NAME_WORD, String.join(",", hits))));
        return out;
    }
}
