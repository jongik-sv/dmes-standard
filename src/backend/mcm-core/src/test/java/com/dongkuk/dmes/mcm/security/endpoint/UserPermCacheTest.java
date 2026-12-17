package com.dongkuk.dmes.mcm.security.endpoint;

import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.security.perm.GroupMeta;
import com.dongkuk.dmes.mcm.security.perm.ObjMeta;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.PermTokens;
import com.dongkuk.dmes.mcm.security.perm.RoleMeta;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;
import com.dongkuk.dmes.mcm.security.perm.impl.DefaultPermResolver;
import com.dongkuk.dmes.mcm.security.service.EffectiveMemberships;
import com.dongkuk.dmes.mcm.security.service.MembershipRows;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * {@link UserPermCache#toKeyStrings(String)} 단위 시험 — BFF 권한키 모양과 비상 통과(freepass).
 *
 * <p>키 = {@code lower(SYSTEM_CODE ?: "mcm")/lower(OBJECT_ID)/lower(action)}, 정렬·중복 제거, serviceId 는 뺀다.
 * 역할·그룹·오브젝트의 사용 여부·기간을 거르는 규칙은 {@code RuntimeV2SwitchTest}·{@code DefaultPermResolverTest} 가 본다.
 */
class UserPermCacheTest {

    private final SecUserMappingRepository userMapping = mock(SecUserMappingRepository.class);
    private final SecRoleGroupMappingRepository groupMapping = mock(SecRoleGroupMappingRepository.class);
    private final PermGraphLoader loader = mock(PermGraphLoader.class);

    private UserPermCache cache(boolean sysadminFreepass) {
        return new UserPermCache(userMapping, groupMapping, sysadminFreepass, loader, new DefaultPermResolver(),
                EffectiveMemberships.personalOnly(userMapping));
    }

    /** 오브젝트 tcErrorList(mcm)·MdmObj(SYSTEM_CODE 없음)·itemMng(" MDM "). 역할 R1 = 세 오브젝트 일부, 역할 없는 그룹 G_EMPTY. */
    @BeforeEach
    void fixture() {
        PermGraph graph = new PermGraph(
                Map.of("u1", Set.of("G1", "G2"), "admin", Set.of("G_ADM"), "u_empty", Set.of("G_EMPTY")),
                Map.of("G1", Set.of("R1"), "G2", Set.of("R1"), "G_ADM", Set.of("SYSADMIN"), "G_EMPTY", Set.of()),
                Map.of("R1", new RoleMeta("R1", "Y", null, null), "SYSADMIN", new RoleMeta("SYSADMIN", "Y", null, null)),
                Map.of("G1", group("G1"), "G2", group("G2"), "G_ADM", group("G_ADM"), "G_EMPTY", group("G_EMPTY")),
                Map.of("tcErrorList", obj("tcErrorList", "mcm", "search,searchDetail", "openPopup"),
                        "MdmObj", obj("MdmObj", null, "search,save", null),
                        "itemMng", obj("itemMng", " MDM ", "search", null)),
                Map.of("R1", Map.of(
                        "tcErrorList", perm("tcErrorList", "searchDetail, search ,,search", "openPopup"),
                        "itemMng", perm("itemMng", "search", null),
                        "ghostObj", perm("ghostObj", "search", null))),
                List.of());
        when(loader.loadForUsers(any())).thenReturn(graph);
        member("u1", "G1", "R1");
        member("admin", "G_ADM", "SYSADMIN");
    }

    private static GroupMeta group(String id) { return new GroupMeta(id, "Y", null, null); }

    private static ObjMeta obj(String id, String systemCode, String btn, String popup) {
        return new ObjMeta(id, systemCode, "Y", PermTokens.parse(btn), PermTokens.parse(popup), null, null);
    }

    private static RolePerm perm(String objectId, String btn, String popup) {
        return new RolePerm("R1", objectId, PermTokens.parse(btn), PermTokens.parse(popup), null);
    }

    private void member(String userId, String groupId, String roleId) {
        when(userMapping.findByUserId(userId)).thenReturn(MembershipRows.permanent(userId, groupId));
        when(groupMapping.findRoleIdsByRoleGroupIdIn(List.of(groupId))).thenReturn(List.of(roleId));
    }

    @Test
    @DisplayName("일반 사용자 — module/objId/action 소문자·정렬, 두 그룹이 같은 역할을 주어도 한 번씩, 없는 오브젝트 줄은 건너뛴다")
    void normalKeys() {
        assertThat(cache(false).toKeyStrings("u1")).containsExactly(
                "mcm/tcerrorlist/openpopup", "mcm/tcerrorlist/search", "mcm/tcerrorlist/searchdetail", "mdm/itemmng/search");
    }

    @Test
    @DisplayName("SYSADMIN 기본(freepass=false) — 와일드카드 대신 실제 키, SYSTEM_CODE 가 없으면 mcm")
    void sysadminRealKeysByDefault() {
        assertThat(cache(false).toKeyStrings("admin")).containsExactly(
                "mcm/mdmobj/save", "mcm/mdmobj/search",
                "mcm/tcerrorlist/openpopup", "mcm/tcerrorlist/search", "mcm/tcerrorlist/searchdetail",
                "mdm/itemmng/search");
    }

    @Test
    @DisplayName("비상 통과(freepass=true) — SYSADMIN·ROLE_SYSADMIN 이면 [\"*\"], 권한을 읽지 않는다")
    void freepassWildcard() {
        member("admin2", "G_ADM2", "ROLE_SYSADMIN");

        assertThat(cache(true).toKeyStrings("admin")).containsExactly("*");
        assertThat(cache(true).toKeyStrings("admin2")).containsExactly("*");
        verifyNoInteractions(loader);
    }

    @Test
    @DisplayName("비상 통과라도 SYSADMIN 이 아니면 받은 권한 그대로")
    void freepassNonSysadmin() {
        assertThat(cache(true).toKeyStrings("u1")).isEqualTo(cache(false).toKeyStrings("u1")).isNotEmpty();
    }

    @Test
    @DisplayName("그룹이 없거나 그룹에 역할이 없으면 빈 목록")
    void emptyUser() {
        assertThat(cache(false).toKeyStrings("ghost")).isEmpty();
        assertThat(cache(false).toKeyStrings("u_empty")).isEmpty();
        verify(loader).loadForUsers(Set.of("ghost"));
    }

    @Test
    @DisplayName("빈 userId → 빈 목록, 아무것도 읽지 않는다")
    void blankUser() {
        assertThat(cache(false).toKeyStrings(" ")).isEmpty();
        assertThat(cache(false).toKeyStrings(null)).isEmpty();
        verifyNoInteractions(loader);
    }
}
