package com.dongkuk.dmes.mcm.favorite.service;

import com.dongkuk.dmes.mcm.entity.MenuSet;
import com.dongkuk.dmes.mcm.entity.SecMenu;
import com.dongkuk.dmes.mcm.entity.SecObj;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 2026-11-28 m22 — 즐겨찾기·기본 화면의 pageId 매칭은 같은 화면이 여러 메뉴 셋에 놓였을 때 WEB 행을 먼저 고른다.
 */
class PortalPageMenuMatcherMenuSetTest {

    private static SecMenu menu(String menuId, String parent, String menuTp, String seq) {
        SecMenu m = new SecMenu();
        m.setMenuId(menuId);
        m.setParentMenuId(parent);
        m.setObjectId("objA");
        m.setMenuTp(menuTp);
        m.setUseTp("Y");
        m.setMenuSeq(seq);
        return m;
    }

    private static SecObj objA() {
        SecObj o = new SecObj();
        o.setObjectId("objA");
        o.setSystemCode("mcm");
        o.setUseTp("Y");
        o.setFormUrl("csa/objA");
        return o;
    }

    @Test
    @DisplayName("WEB 행이 MENU_SEQ 로 뒤에 있어도 WEB 행을 고른다")
    void webRowFirst() {
        SecMenu mobil = menu("objA_MOBIL", "mobGrp", "MOBIL", "001");
        SecMenu web = menu("objA_WEB", "webGrp", "WEB", "009");

        SecMenu hit = PortalPageMenuMatcher.findMenuByComponentPath(
                List.of(mobil, web), List.of(objA()), "mcm", "csa/objA");

        assertThat(hit).isSameAs(web);
    }

    @Test
    @DisplayName("MENU_TP NULL 행도 WEB 으로 본다")
    void nullCountsAsWeb() {
        SecMenu mobil = menu("objA_MOBIL", "mobGrp", "MOBIL", "001");
        SecMenu nul = menu("objA", "webGrp", null, "009");

        assertThat(PortalPageMenuMatcher.findMenuByComponentPath(
                List.of(mobil, nul), List.of(objA()), "mcm", "csa/objA")).isSameAs(nul);
    }

    @Test
    @DisplayName("MOBIL 셋을 넘기면 MOBIL 행을 먼저, 그 셋 행이 없으면 다른 셋 행")
    void preferredSetParameter_andFallback() {
        SecMenu mobil = menu("objA_MOBIL", "mobGrp", "MOBIL", "009");
        SecMenu web = menu("objA_WEB", "webGrp", "WEB", "001");

        assertThat(PortalPageMenuMatcher.findMenuByComponentPath(
                List.of(web, mobil), List.of(objA()), "mcm", "csa/objA", MenuSet.MOBIL)).isSameAs(mobil);
        assertThat(PortalPageMenuMatcher.findMenuByComponentPath(
                List.of(mobil), List.of(objA()), "mcm", "csa/objA")).isSameAs(mobil);
    }
}
