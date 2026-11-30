package com.dongkuk.dmes.mcm.security.service;

import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.entity.MenuSet;
import com.dongkuk.dmes.mcm.entity.SecMenu;
import com.dongkuk.dmes.mcm.entity.SecObj;
import com.dongkuk.dmes.mcm.entity.SecRoleMapping;
import com.dongkuk.dmes.mcm.menu.MenuCatalog;
import com.dongkuk.dmes.mcm.repository.SecMenuFldLovRepository;
import com.dongkuk.dmes.mcm.repository.SecPermRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/**
 * 2026-11-28 m22 — 웹 포털 내 메뉴는 웹 메뉴 셋(MENU_TP = WEB, NULL 도 WEB) 행만 내린다.
 *
 * <p>자료: 오브젝트 objA 가 WEB 폴더(webGrp)·MOBIL 폴더(mobGrp) 에 하나씩 놓이고, objN 은 MENU_TP NULL 로 webGrp 에,
 * objM 은 MOBIL 행으로만 mobOnly 폴더에 놓인다. mobGrp·mobOnly 는 MOBIL 화면만 든 폴더다.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class SecUserServiceMenuSetTest {

    @Mock SecUserMappingRepository userMapping;
    @Mock SecRoleGroupMappingRepository groupMapping;
    @Mock SecRoleMappingRepository roleMapping;
    @Mock SecPermRepository permRepo;
    @Mock MenuCatalog menuCatalog;
    @Mock SecMenuFldLovRepository fldRepo;
    @Mock SecurityIdentity identity;

    private SecUserService service(boolean freepass) {
        return new SecUserService(userMapping, groupMapping, roleMapping, permRepo,
                menuCatalog, fldRepo, identity, freepass);
    }

    private static SecMenu menu(String menuId, String parent, String objectId, String menuTp, String seq) {
        SecMenu m = new SecMenu();
        m.setMenuId(menuId);
        m.setParentMenuId(parent);
        m.setObjectId(objectId);
        m.setMenuTp(menuTp);
        m.setUseTp("Y");
        m.setMenuViewYn("Y");
        m.setMenuSeq(seq);
        return m;
    }

    private static SecObj obj(String objectId) {
        SecObj o = new SecObj();
        o.setObjectId(objectId);
        o.setSystemCode("mcm");
        o.setUseTp("Y");
        return o;
    }

    private static Map<String, Object> fld(String menuId, String parent) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("MENU_ID", menuId);
        m.put("PARENT_MENU_ID", parent);
        m.put("USE_TP", "Y");
        m.put("MENU_VIEW_YN", "Y");
        return m;
    }

    private static SecRoleMapping rm(String objectId) {
        SecRoleMapping m = new SecRoleMapping();
        m.setRoleId("R1");
        m.setObjectId(objectId);
        m.setPermissionId("P1");
        return m;
    }

    private static List<Object> menuIds(List<Map<String, Object>> rows) {
        return rows.stream().map(r -> r.get("menuId")).toList();
    }

    @BeforeEach
    void fixture() {
        when(identity.requireUserId()).thenReturn("u1");
        when(identity.currentUserId()).thenReturn("u1");
        when(userMapping.findByUserId("u1")).thenReturn(MembershipRows.permanent("u1", "G1"));
        when(groupMapping.findRoleIdsByRoleGroupIdIn(List.of("G1"))).thenReturn(List.of("R1"));
        when(menuCatalog.snapshot()).thenReturn(MenuCatalog.Snapshot.of(
                List.of(menu("objA_WEB", "webGrp", "objA", "WEB", "001"),
                        menu("objA_MOBIL", "mobGrp", "objA", "MOBIL", "001"),
                        menu("objN", "webGrp", "objN", null, "002"),
                        menu("objM_MOBIL", "mobOnly", "objM", "MOBIL", "001")),
                List.of(obj("objA"), obj("objN"), obj("objM"))));
        when(roleMapping.findByRoleIdIn(any())).thenReturn(List.of(rm("objA"), rm("objN"), rm("objM")));
        when(fldRepo.findAllForMyMenus()).thenReturn(List.of(
                fld("MOD", null), fld("webGrp", "MOD"), fld("mobGrp", "MOD"), fld("mobOnly", "MOD")));
    }

    @Test
    @DisplayName("웹 내 메뉴: WEB 행과 MENU_TP NULL 행만, MOBIL 화면만 든 폴더는 숨긴다")
    void webMenus_onlyWebRows_hideMobilOnlyFolders() {
        List<Object> ids = menuIds(service(false).getMyMenus(null));

        assertThat(ids).containsExactlyInAnyOrder("MOD", "webGrp", "objA_WEB", "objN");
    }

    @Test
    @DisplayName("웹 내 메뉴 트리: 같은 규칙 — 모듈 아래 webGrp 하나, 그 아래 WEB·NULL 화면 둘")
    @SuppressWarnings("unchecked")
    void webMenusTree_sameRule() {
        List<Map<String, Object>> roots = service(false).getMyMenusTree(null);

        assertThat(menuIds(roots)).containsExactly("MOD");
        List<Map<String, Object>> groups = (List<Map<String, Object>>) roots.get(0).get("items");
        assertThat(menuIds(groups)).containsExactly("webGrp");
        assertThat(menuIds((List<Map<String, Object>>) groups.get(0).get("items"))).containsExactly("objA_WEB", "objN");
    }

    @Test
    @DisplayName("SYSADMIN 특례(전체 메뉴)도 웹 셋만 — MOBIL 행·MOBIL 폴더는 나오지 않는다")
    void sysadminFreepass_stillWebOnly() {
        when(identity.hasAuthority("ROLE_SYSADMIN")).thenReturn(true);

        List<Object> ids = menuIds(service(true).getMyMenus(null));

        assertThat(ids).containsExactlyInAnyOrder("MOD", "webGrp", "objA_WEB", "objN");
    }

    @Test
    @DisplayName("메뉴 셋을 넘기면 그 셋 — MOBIL 은 MOBIL 행과 그 폴더만, NULL 행은 빠진다")
    void mobilSet_parameter() {
        List<Object> ids = menuIds(service(false).getMyMenus(null, MenuSet.MOBIL));

        assertThat(ids).containsExactlyInAnyOrder("MOD", "mobGrp", "mobOnly", "objA_MOBIL", "objM_MOBIL");
    }
}
