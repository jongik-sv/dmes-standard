package com.dongkuk.dmes.mcm.security.service;

import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.entity.SecMenu;
import com.dongkuk.dmes.mcm.entity.SecObj;
import com.dongkuk.dmes.mcm.menu.MenuCatalog;
import com.dongkuk.dmes.mcm.repository.SecMenuFldLovRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.PermResolver;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * {@link SecUserService} 의 메뉴·버튼 거르기 규칙. 볼 수 있는 오브젝트·동작은 판정기({@link PermResolver})가 준다 — 여기서는 mock 이다.
 *
 * <ul>
 *   <li>메뉴 = SEC_MENU USE_TP='Y' 이고 볼 수 있는 오브젝트인 것.</li>
 *   <li>숨김 메뉴(MENU_VIEW_YN='N') 는 빼지 않고 {@code hiddenYn='Y'} 로 내려 준다.</li>
 *   <li>폴더 = USE_TP='N' 이면 빼고, 보이는 leaf 의 조상만 남긴다.</li>
 *   <li>버튼 objId 는 대소문자를 그대로 둔다(권한키와 다름).</li>
 *   <li>비상 통과(freepass=true): 메뉴는 권한 문자열이나 DB 역할이 SYSADMIN 이면 전체, 버튼은 권한 문자열이 있을 때만 와일드카드 1줄.</li>
 * </ul>
 */
class SecUserServiceMenuRuleTest {

    private final SecUserMappingRepository userMapping = mock(SecUserMappingRepository.class);
    private final SecRoleGroupMappingRepository groupMapping = mock(SecRoleGroupMappingRepository.class);
    private final MenuCatalog menuCatalog = mock(MenuCatalog.class);
    private final SecMenuFldLovRepository fldRepo = mock(SecMenuFldLovRepository.class);
    private final SecurityIdentity identity = mock(SecurityIdentity.class);
    private final PermGraphLoader loader = mock(PermGraphLoader.class);
    private final PermResolver resolver = mock(PermResolver.class);

    private SecUserService service(boolean freepass) {
        return new SecUserService(menuCatalog, fldRepo, identity, freepass, loader, resolver,
                new ScreenVisibility(identity, EffectiveMemberships.personalOnly(userMapping), groupMapping, freepass, loader, resolver));
    }

    @BeforeEach
    void login() {
        when(identity.requireUserId()).thenReturn("u1");
        when(userMapping.findByUserId("u1")).thenReturn(MembershipRows.permanent("u1", "G1"));
        role("R1");
        visible();
        when(fldRepo.findAllForMyMenus()).thenReturn(List.of(fld("cic", null, "Y")));
    }

    private void role(String roleId) {
        when(groupMapping.findRoleIdsByRoleGroupIdIn(List.of("G1"))).thenReturn(List.of(roleId));
    }

    private void visible(String... objectIds) {
        when(resolver.visibleObjects(any(), any())).thenReturn(Set.of(objectIds));
    }

    private static SecMenu menu(String menuId, String parent, String objectId, String useTp, String viewYn, String seq) {
        SecMenu m = new SecMenu();
        m.setMenuId(menuId);
        m.setParentMenuId(parent);
        m.setObjectId(objectId);
        m.setUseTp(useTp);
        m.setMenuViewYn(viewYn);
        m.setMenuSeq(seq);
        return m;
    }

    private static Map<String, Object> fld(String menuId, String parent, String useTp) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("MENU_ID", menuId);
        m.put("PARENT_MENU_ID", parent);
        m.put("USE_TP", useTp);
        m.put("MENU_VIEW_YN", "Y");
        return m;
    }

    private void catalog(SecMenu... menus) {
        when(menuCatalog.snapshot()).thenReturn(MenuCatalog.Snapshot.of(List.of(menus), List.<SecObj>of()));
    }

    private static List<Object> menuIds(List<Map<String, Object>> rows) {
        return rows.stream().map(r -> r.get("menuId")).toList();
    }

    @Test
    @DisplayName("메뉴: 볼 수 있는 오브젝트만, 메뉴 USE_TP=N 은 뺀다")
    void menus_visibleObjectAndMenuUseTp() {
        catalog(menu("m1", "cic", "objA", "Y", "Y", "001"),
                menu("m2", "cic", "objMenuOff", "N", "Y", "002"),
                menu("m3", "cic", "objNoPerm", "Y", "Y", "003"));
        visible("objA", "objMenuOff");

        assertThat(menuIds(service(false).getMyMenus(null))).containsExactly("cic", "m1");
    }

    @Test
    @DisplayName("메뉴: 숨김(MENU_VIEW_YN=N) 은 빼지 않고 hiddenYn=Y 로 내린다")
    void menus_hiddenKeptWithFlag() {
        catalog(menu("m1", "cic", "objA", "Y", "N", "001"));
        visible("objA");

        Map<String, Object> leaf = service(false).getMyMenus(null).stream()
                .filter(r -> "m1".equals(r.get("menuId"))).findFirst().orElseThrow();
        assertThat(leaf.get("hiddenYn")).isEqualTo("Y");
    }

    @Test
    @DisplayName("폴더: USE_TP=N 은 빼고, 보이는 leaf 가 없는 폴더도 뺀다")
    void folders_useTpAndAncestorOnly() {
        catalog(menu("m1", "cic", "objA", "Y", "Y", "001"), menu("m2", "cma", "objB", "Y", "Y", "002"));
        visible("objA", "objB");
        when(fldRepo.findAllForMyMenus()).thenReturn(List.of(
                fld("MOD", null, "Y"), fld("cic", "MOD", "Y"), fld("cma", "MOD", "N"), fld("cia", "MOD", "Y")));

        assertThat(menuIds(service(false).getMyMenus(null)))
                .contains("MOD", "cic", "m1", "m2").doesNotContain("cma", "cia");
    }

    @Test
    @DisplayName("메뉴: 볼 수 있는 오브젝트가 없으면 leaf 도 폴더도 없다")
    void menus_nothingVisible_empty() {
        catalog(menu("m1", "cic", "objA", "Y", "Y", "001"));

        assertThat(service(false).getMyMenus(null)).isEmpty();
    }

    @Test
    @DisplayName("메뉴: freepass=true + DB 역할 SYSADMIN → USE_TP=Y 메뉴 전체(권한 문자열 없어도), 권한을 읽지 않는다")
    void menus_freepassSysadmin_all() {
        role("SYSADMIN");
        catalog(menu("m1", "cic", "objA", "Y", "Y", "001"), menu("m2", "cic", "objB", "Y", "Y", "002"),
                menu("m3", "cic", "objC", "N", "Y", "003"));

        assertThat(menuIds(service(true).getMyMenus(null))).containsExactly("cic", "m1", "m2");
        verifyNoInteractions(loader, resolver);
    }

    @Test
    @DisplayName("버튼: objId 대소문자 그대로, endpoint·httpMethod = *")
    void buttons_rowShape() {
        when(resolver.actionsOf(any(), any())).thenReturn(Map.of("commObjMng", new LinkedHashSet<>(List.of("search", "save"))));

        List<Map<String, Object>> rows = service(false).getMyButtonEndpoints(null);

        assertThat(rows).extracting(r -> r.get("objId") + "/" + r.get("action"))
                .containsExactly("commObjMng/search", "commObjMng/save");
        assertThat(rows).allSatisfy(r ->
                assertThat(r).containsEntry("endpoint", "*").containsEntry("httpMethod", "*").containsEntry("aiYn", "N"));
    }

    @Test
    @DisplayName("버튼: freepass=true 는 권한(ROLE_SYSADMIN·SYSADMIN) 이 있을 때만 와일드카드 1줄")
    void buttons_freepass_byAuthority() {
        when(identity.hasAuthority("SYSADMIN")).thenReturn(true);

        List<Map<String, Object>> rows = service(true).getMyButtonEndpoints(null);

        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("objId", "*").containsEntry("action", "*").containsEntry("aiYn", "Y");
    }

    @Test
    @DisplayName("버튼: 권한 문자열 없이 DB 역할만 SYSADMIN 이거나 freepass=false 면 받은 권한 그대로(메뉴와 다름)")
    void buttons_noWildcard() {
        role("SYSADMIN");
        when(resolver.actionsOf(any(), any())).thenReturn(Map.of("objA", Set.of("search")));

        assertThat(service(true).getMyButtonEndpoints(null)).extracting(r -> r.get("objId")).containsExactly("objA");
        when(identity.hasAuthority("SYSADMIN")).thenReturn(true);
        assertThat(service(false).getMyButtonEndpoints(null)).extracting(r -> r.get("objId")).containsExactly("objA");
    }
}
