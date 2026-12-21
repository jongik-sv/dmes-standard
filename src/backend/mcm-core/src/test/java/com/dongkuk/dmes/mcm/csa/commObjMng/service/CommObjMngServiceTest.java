package com.dongkuk.dmes.mcm.csa.commObjMng.service;

import com.dongkuk.dmes.mcm.common.event.RoleChangedEvent;
import com.dongkuk.dmes.mcm.csa.commObjMng.dto.CommObjMngObjRequest;
import com.dongkuk.dmes.mcm.csa.commObjMng.dto.CommObjMngSearchRequest;
import com.dongkuk.dmes.mcm.csa.commObjMng.support.CommSecMngJpaTestBase;
import com.dongkuk.dmes.mcm.entity.SecMenu;
import com.dongkuk.dmes.mcm.entity.SecObj;
import com.dongkuk.dmes.mcm.entity.SecRolePerm;
import com.dongkuk.dmes.mcm.entity.SecRolePermId;
import com.dongkuk.dmes.mcm.repository.SecMenuRepository;
import com.dongkuk.dmes.mcm.repository.SecObjRepository;
import com.dongkuk.dmes.mcm.repository.SecRolePermRepository;
import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** {@link CommObjMngService} 시험 — 오브젝트 조회·저장·삭제 검사·이벤트·퍼미션 모델 v2 새 action. */
class CommObjMngServiceTest extends CommSecMngJpaTestBase {

    @Autowired CommObjMngService service;
    @Autowired SecObjRepository secObjRepository;
    @Autowired SecRolePermRepository secRolePermRepository;
    @Autowired SecMenuRepository secMenuRepository;

    @Test
    void searchCmObj_returnsObjectRowWithId() {
        fx.obj("csa::commObjMng", "Y");

        CommObjMngSearchRequest req = new CommObjMngSearchRequest();
        req.setEdtOBJECTID("commObjMng");
        Map<String, Object> out = inTx(() -> service.searchCmObj(req));

        List<Map<String, Object>> rows = grid(out, "ds_main");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("OBJECT_ID", "csa::commObjMng")
                .containsEntry("ID", "commObjMng")
                .containsEntry("USE_TP", "Y");
    }

    @Test
    void searchCmObj_returnsAllowedValuesAndCounts() {
        fx.obj("csa::a", "Y", "search,save", "pop1");
        fx.obj("csa::b", "Y");
        fx.role("R1", "Y");
        fx.role("R2", "Y");
        fx.rolePerm("R1", "csa::a", "search", null);
        fx.rolePerm("R2", "csa::a", "save", null);
        fx.folder("mcm", null, "1");
        fx.folder("F1", "mcm", "1");
        fx.menu("M1", "F1", "csa::a");
        fx.menu("M2", "F1", "csa::a");

        Map<String, Object> out = inTx(() -> service.searchCmObj(new CommObjMngSearchRequest()));

        Map<String, Map<String, Object>> byId = byObjectId(grid(out, "ds_main"));
        assertThat(byId.get("csa::a")).containsEntry("BTN_PERM", "search,save")
                .containsEntry("POPUP_PERM", "pop1")
                .containsEntry("MENU_CNT", 2)
                .containsEntry("MENU_SETS", "WEB 2")
                .containsEntry("PERM_CNT", 2L);
        assertThat(byId.get("csa::b")).containsEntry("MENU_CNT", 0).containsEntry("MENU_SETS", "").containsEntry("PERM_CNT", 0L);
    }

    /** 2026-11-28 메뉴 셋 시안 — 목록 「메뉴」 칸은 셋별 놓인 곳 수(WEB 먼저, NULL 은 WEB), 상세 메뉴 표는 셋 순·빈 셋은 WEB. */
    @Test
    void searchCmObj_menuCountPerSet_andObjMenuSetFirst() {
        fx.obj("csa::a", "Y");
        fx.folder("mcm", null, "1");
        fx.folder("F1", "mcm", "1");
        fx.folder("F2", "mcm", "2");
        fx.menu("M1", "F1", "csa::a");
        SecMenu nullSet = fx.menu("M2", "F2", "csa::a");
        nullSet.setMenuTp(null);
        secMenuRepository.save(nullSet);
        SecMenu mobile = fx.menu("A_MOB", "F1", "csa::a");
        mobile.setMenuTp("MOBIL");
        secMenuRepository.save(mobile);

        Map<String, Object> out = inTx(() -> service.searchCmObj(new CommObjMngSearchRequest()));
        assertThat(byObjectId(grid(out, "ds_main")).get("csa::a"))
                .containsEntry("MENU_CNT", 3).containsEntry("MENU_SETS", "WEB 2 · MOBIL 1");

        CommObjMngObjRequest req = new CommObjMngObjRequest();
        req.setObjectId("csa::a");
        List<Map<String, Object>> menus = grid(inTx(() -> service.searchObjMenu(req)), "menus");
        assertThat(menus).extracting(r -> r.get("MENU_ID")).containsExactly("M1", "M2", "A_MOB");
        assertThat(menus).extracting(r -> r.get("MENU_TP")).containsExactly("WEB", "WEB", "MOBIL");
        assertThat(menus).extracting(r -> r.get("MENU_PATH")).containsExactly("폴더 mcm › 폴더 F1", "폴더 mcm › 폴더 F2", "폴더 mcm › 폴더 F1");
    }

    @Test
    void searchCmObj_filtersByMenuFolderSubtree() {
        fx.obj("csa::a", "Y");
        fx.obj("csa::b", "Y");
        fx.obj("csa::c", "Y");
        fx.folder("mcm", null, "1");
        fx.folder("F1", "mcm", "1");
        fx.folder("F2", "mcm", "2");
        fx.menu("M1", "F1", "csa::a");
        fx.menu("M2", "F2", "csa::b");
        fx.menu("M3", "F2", "csa::a"); // a 는 두 폴더에 걸친다 — 하나라도 맞으면 포함

        assertThat(searchIds("")).containsExactlyInAnyOrder("csa::a", "csa::b", "csa::c");
        assertThat(searchIds(null)).containsExactlyInAnyOrder("csa::a", "csa::b", "csa::c");
        assertThat(searchIds("F1")).containsExactly("csa::a");
        assertThat(searchIds("F2")).containsExactlyInAnyOrder("csa::a", "csa::b");
        assertThat(searchIds("mcm")).containsExactlyInAnyOrder("csa::a", "csa::b");
    }

    /** 2026-12-19 — 조회조건 「퍼미션」: N = 퍼미션 행이 없는 오브젝트만, Y = 있는 것만, 비면 전체. */
    @Test
    void searchCmObj_filtersByPermissionPresence() {
        fx.obj("csa::a", "Y");
        fx.obj("csa::b", "Y");
        fx.obj("csa::c", "N");
        fx.role("R1", "Y");
        fx.rolePerm("R1", "csa::a", "search", null);

        assertThat(searchIdsByPerm("N")).containsExactlyInAnyOrder("csa::b", "csa::c");
        assertThat(searchIdsByPerm("Y")).containsExactly("csa::a");
        assertThat(searchIdsByPerm("")).containsExactlyInAnyOrder("csa::a", "csa::b", "csa::c");
        assertThat(searchIdsByPerm(null)).containsExactlyInAnyOrder("csa::a", "csa::b", "csa::c");
        List<Map<String, Object>> rows = grid(inTx(() -> service.searchCmObj(permReq("N"))), "ds_main");
        assertThat(rows).allSatisfy(r -> assertThat(r).containsEntry("PERM_CNT", 0L));
    }

    private static CommObjMngSearchRequest permReq(String permYn) {
        CommObjMngSearchRequest req = new CommObjMngSearchRequest();
        req.setCboPERMYN(permYn);
        return req;
    }

    private List<Object> searchIdsByPerm(String permYn) {
        return grid(inTx(() -> service.searchCmObj(permReq(permYn))), "ds_main").stream().map(r -> r.get("OBJECT_ID")).toList();
    }

    @Test
    void saveCmObj_insertStoresNormalizedTokens_noSysadminLegacyMapping_publishesSysadminRoleEvent() {
        Map<String, Object> out = inTx(() -> service.saveCmObj(List.of(
                objRow("inserted", "csa::new", "Y", " search , save,search", "pop1", "d1"))));

        assertThat(out).containsEntry("cnt_merge", 1);
        SecObj saved = secObjRepository.findById("csa::new").orElseThrow();
        assertThat(saved.getBtnPerm()).isEqualTo("search,save");
        assertThat(saved.getPopupPerm()).isEqualTo("pop1");
        assertThat(saved.getDataPerm()).isEqualTo("d1");
        assertThat(grid(out, "impacts")).isEmpty();
        assertThat(grid(out, "ds_main")).extracting(r -> r.get("BTN_PERM")).contains("search,save");
        // D13 — SYSADMIN 자동 퍼미션 행 없음
        assertThat(secRolePermRepository.countByObjectId("csa::new")).isZero();
        // D30·D13 — 새 오브젝트는 SYSADMIN 효과 퍼미션을 바꾼다 → 퍼미션 행 없이도 RoleChangedEvent(SYSADMIN)
        assertThat(events.roleEvents()).hasSize(1);
        assertThat(roleIdsOfEvents()).containsExactly("SYSADMIN");
    }

    /** 2026-12-04 — 새 행의 OBJECT ID 가 이미 있으면 덮어쓰지 않고 거절한다. 같은 묶음의 다른 행도 쓰지 않는다. */
    @Test
    void saveCmObj_insertExistingObjectId_rejected_writesNothing() {
        fx.obj("csa::dup", "Y", "search", null);

        // 트랜잭션 없이 부른다 — 첫 행이 남지 않아야 "모두 검사한 뒤 쓴다" 가 증명된다
        assertThatThrownBy(() -> service.saveCmObj(List.of(
                objRow("inserted", "csa::first", "Y", "search", null, null),
                objRow("inserted", "csa::dup", "N", "save", null, null))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("이미 있는 OBJECT ID 입니다: csa::dup");

        SecObj kept = secObjRepository.findById("csa::dup").orElseThrow();
        assertThat(kept.getUseTp()).isEqualTo("Y");
        assertThat(kept.getBtnPerm()).isEqualTo("search");
        assertThat(secObjRepository.existsById("csa::first")).isFalse();
        assertThat(events.roleEvents()).isEmpty();
        assertThat(events.menuEvents()).isEmpty();
    }

    @Test
    void saveCmObj_sameNewObjectIdTwiceInOneSave_rejected() {
        assertThatThrownBy(() -> service.saveCmObj(List.of(
                objRow("inserted", "csa::twin", "Y", null, null, null),
                objRow("inserted", "csa::twin", "Y", null, null, null))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("이미 있는 OBJECT ID 입니다: csa::twin");

        assertThat(secObjRepository.existsById("csa::twin")).isFalse();
    }

    @Test
    void saveCmObj_tooLongTokensRejected() {
        String longValue = "a".repeat(1001);
        assertThatThrownBy(() -> inTx(() -> service.saveCmObj(List.of(
                objRow("inserted", "csa::long", "Y", longValue, null, null)))))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    void saveCmObj_tooLongOnSecondRow_writesNothing() {
        // 트랜잭션 없이 부른다 — 저장소 save 가 저마다 바로 커밋되므로, 첫 행이 남지 않아야 "모두 검증한 뒤 쓴다" 가 증명된다
        String longValue = "a".repeat(1001);
        assertThatThrownBy(() -> service.saveCmObj(List.of(
                objRow("inserted", "csa::first", "Y", "search", null, null),
                objRow("inserted", "csa::long", "Y", longValue, null, null))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("PERM_TOO_LONG");

        assertThat(secObjRepository.existsById("csa::first")).isFalse();
        assertThat(secObjRepository.existsById("csa::long")).isFalse();
        assertThat(events.roleEvents()).isEmpty();
        assertThat(events.menuEvents()).isEmpty();
    }

    @Test
    void saveCmObj_removedBtnAndPopupTokensReportImpacts_permRowsKept() {
        fx.obj("csa::a", "Y", "search,save,delete", "p1,p2");
        fx.role("R1", "Y");
        fx.role("R2", "Y");
        fx.role("R3", "Y");
        fx.rolePerm("R1", "csa::a", "search,save", "p1");
        fx.rolePerm("R2", "csa::a", "save", null);
        fx.rolePerm("R3", "csa::a", "search", null);
        fx.group("G1", "Y");
        fx.groupRole("G1", "R1");
        fx.groupRole("G1", "R2");
        fx.userGroup("u1", "G1");
        fx.userGroup("u2", "G1");

        // save, delete 와 p1 을 뺀다
        Map<String, Object> out = inTx(() -> service.saveCmObj(List.of(
                objRow("updated", "csa::a", "Y", "search", "p2", null))));

        List<Map<String, Object>> impacts = grid(out, "impacts");
        // delete 는 쓰는 직무가 없어 줄이 없다
        assertThat(impacts).hasSize(2);
        Map<String, Object> btn = impactOf(impacts, "BTN", "save");
        assertThat(btn).containsEntry("OBJECT_ID", "csa::a").containsEntry("PERM_CNT", 2L).containsEntry("USER_CNT", 2L);
        Map<String, Object> popup = impactOf(impacts, "POPUP", "p1");
        assertThat(popup).containsEntry("PERM_CNT", 1L).containsEntry("USER_CNT", 2L);
        // D15 — 퍼미션 행은 그대로
        assertThat(secRolePermRepository.findByObjectId("csa::a")).hasSize(3);
        assertThat(secRolePermRepository.findById(new SecRolePermId("R1", "csa::a")).orElseThrow().getBtnPerm())
                .isEqualTo("search,save");
        assertThat(roleIdsOfEvents()).containsExactlyInAnyOrder("SYSADMIN", "R1", "R2", "R3");
        assertThat(secObjRepository.findById("csa::a").orElseThrow().getBtnPerm()).isEqualTo("search");
    }

    @Test
    void saveCmObj_useTpYToNReportsAllPerms() {
        fx.obj("csa::a", "Y", "search", null);
        fx.role("R1", "Y");
        fx.role("R2", "Y");
        fx.rolePerm("R1", "csa::a", "search", null);
        fx.rolePerm("R2", "csa::a", "search", null);
        fx.group("G1", "Y");
        fx.groupRole("G1", "R1");
        fx.userGroup("u1", "G1");

        Map<String, Object> out = inTx(() -> service.saveCmObj(List.of(
                objRow("updated", "csa::a", "N", "search", null, null))));

        List<Map<String, Object>> impacts = grid(out, "impacts");
        assertThat(impacts).hasSize(1);
        assertThat(impacts.get(0)).containsEntry("KIND", "USE_TP").containsEntry("CODE", "N")
                .containsEntry("PERM_CNT", 2L).containsEntry("USER_CNT", 1L);
        assertThat(roleIdsOfEvents()).containsExactlyInAnyOrder("SYSADMIN", "R1", "R2");
    }

    @Test
    void saveCmObj_useTpChangeWithoutPermRows_publishesSysadminRoleEvent() {
        fx.obj("csa::a", "Y", "search", null);

        Map<String, Object> out = inTx(() -> service.saveCmObj(List.of(
                objRow("updated", "csa::a", "N", "search", null, null))));

        // 퍼미션 행이 없어 영향 줄은 없지만 SYSADMIN 효과 퍼미션은 바뀐다(D13)
        assertThat(grid(out, "impacts")).isEmpty();
        assertThat(events.roleEvents()).hasSize(1);
        assertThat(roleIdsOfEvents()).containsExactly("SYSADMIN");
    }

    @Test
    void saveCmObj_systemCodeChange_publishesRoleEventWithoutImpacts() {
        fx.obj("csa::a", "Y", "search", null);
        fx.role("R1", "Y");
        fx.rolePerm("R1", "csa::a", "search", null);

        Map<String, Object> row = new java.util.HashMap<>(objRow("updated", "csa::a", "Y", "search", null, null));
        row.put("SYSTEM_CODE", "mcs");
        Map<String, Object> out = inTx(() -> service.saveCmObj(List.of(row)));

        // SYSTEM_CODE = 실행 키 접두(D26) → 그 오브젝트를 가진 직무와 SYSADMIN 캐시를 비운다. 영향 줄은 없다
        assertThat(grid(out, "impacts")).isEmpty();
        assertThat(roleIdsOfEvents()).containsExactlyInAnyOrder("SYSADMIN", "R1");
        assertThat(secObjRepository.findById("csa::a").orElseThrow().getSystemCode()).isEqualTo("mcs");
    }

    @Test
    void saveCmObj_activeDateChange_publishesRoleEvent() {
        fx.obj("csa::a", "Y", "search", null);

        Map<String, Object> row = new java.util.HashMap<>(objRow("updated", "csa::a", "Y", "search", null, null));
        row.put("END_ACTIVE_DATE", "20301231");
        Map<String, Object> out = inTx(() -> service.saveCmObj(List.of(row)));

        assertThat(grid(out, "impacts")).isEmpty();
        assertThat(roleIdsOfEvents()).containsExactly("SYSADMIN");
    }

    @Test
    void saveCmObj_deleteFreeObject_publishesSysadminRoleEvent() {
        fx.obj("csa::free", "Y");

        Map<String, Object> out = inTx(() -> service.saveCmObj(List.of(
                row("rowStatus", "deleted", "OBJECT_ID", "csa::free"))));

        assertThat(out).containsEntry("cnt_merge", 1);
        assertThat(secObjRepository.existsById("csa::free")).isFalse();
        assertThat(events.roleEvents()).hasSize(1);
        assertThat(roleIdsOfEvents()).containsExactly("SYSADMIN");
    }

    @Test
    void saveCmObj_unchangedValuesPublishNoRoleEvent() {
        fx.obj("csa::a", "Y", "search", null);
        fx.role("R1", "Y");
        fx.rolePerm("R1", "csa::a", "search", null);

        Map<String, Object> out = inTx(() -> service.saveCmObj(List.of(
                objRow("updated", "csa::a", "Y", "search", null, null))));

        assertThat(grid(out, "impacts")).isEmpty();
        assertThat(events.roleEvents()).isEmpty();
    }

    @Test
    void saveCmObj_deleteBlockedByNewPermission() {
        fx.obj("csa::a", "Y", "search", null);
        fx.role("R1", "Y");
        fx.rolePerm("R1", "csa::a", "search", null);

        // 2026-11-26 — 막힌 삭제는 건너뛰지 않고 업무 예외로 저장 전체를 실패시킨다(쓰는 곳 수를 알린다).
        assertThatThrownBy(() -> inTx(() -> service.saveCmObj(List.of(
                row("rowStatus", "deleted", "OBJECT_ID", "csa::a")))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("csa::a").hasMessageContaining("퍼미션 1건");
        assertThat(secObjRepository.existsById("csa::a")).isTrue();
        assertThat(events.roleEvents()).isEmpty();
    }

    @Test
    void saveCmObj_deleteBlockedByMenuOrPerm_failsWholeSave_andDeletesWhenFree() {
        fx.obj("csa::menu", "Y");
        fx.menu("M1", null, "csa::menu");
        fx.obj("csa::perm", "Y");
        fx.role("R1", "Y");
        fx.rolePerm("R1", "csa::perm", "search", null);
        fx.obj("csa::free", "Y");

        // 2026-11-26 — 막힌 삭제가 하나라도 있으면 업무 예외로 저장 전체가 실패한다(같은 묶음의 free 삭제도 되돌린다).
        assertThatThrownBy(() -> inTx(() -> service.saveCmObj(List.of(
                row("rowStatus", "deleted", "OBJECT_ID", "csa::free"),
                row("rowStatus", "deleted", "OBJECT_ID", "csa::menu")))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("csa::menu").hasMessageContaining("메뉴 1건");
        assertThatThrownBy(() -> inTx(() -> service.saveCmObj(List.of(
                row("rowStatus", "deleted", "OBJECT_ID", "csa::perm")))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("퍼미션 1건");
        assertThat(secObjRepository.existsById("csa::menu")).isTrue();
        assertThat(secObjRepository.existsById("csa::perm")).isTrue();
        assertThat(secObjRepository.existsById("csa::free")).isTrue();
        assertThat(events.roleEvents()).isEmpty();

        Map<String, Object> out = inTx(() -> service.saveCmObj(List.of(
                row("rowStatus", "deleted", "OBJECT_ID", "csa::free"))));

        assertThat(out).containsEntry("cnt_merge", 1);
        assertThat(secObjRepository.existsById("csa::free")).isFalse();
        assertThat(roleIdsOfEvents()).contains("SYSADMIN");
    }

    @Test
    void searchObjPerm_returnsEffectiveValuesAndUserCounts() {
        fx.obj("csa::a", "Y", "search,save", "p1");
        fx.role("R1", "Y");
        fx.role("R2", "N");
        fx.rolePerm("R1", "csa::a", "save,zzz,search", "p1,p2");
        fx.rolePerm("R2", "csa::a", "search", null);
        fx.group("G1", "Y");
        fx.group("G2", "Y");
        fx.groupRole("G1", "R1");
        fx.groupRole("G2", "R1");
        fx.groupRole("G2", "R2");
        fx.userGroup("u1", "G1");
        fx.userGroup("u1", "G2");
        fx.userGroup("u2", "G2");

        CommObjMngObjRequest req = new CommObjMngObjRequest();
        req.setObjectId("csa::a");
        Map<String, Object> out = inTx(() -> service.searchObjPerm(req));

        List<Map<String, Object>> perms = grid(out, "perms");
        assertThat(perms).extracting(r -> r.get("ROLE_ID")).containsExactly("R1", "R2");
        assertThat(perms.get(0)).containsEntry("ROLE_NM", "역할 R1").containsEntry("ROLE_USE_TP", "Y")
                .containsEntry("BTN_PERM", "save,zzz,search").containsEntry("POPUP_PERM", "p1,p2")
                .containsEntry("EFF_BTN_PERM", "save,search").containsEntry("EFF_POPUP_PERM", "p1")
                .containsEntry("USER_CNT", 2L);
        assertThat(perms.get(1)).containsEntry("ROLE_USE_TP", "N").containsEntry("EFF_BTN_PERM", "search")
                .containsEntry("EFF_POPUP_PERM", "").containsEntry("USER_CNT", 0L); // 사용 안 함 역할 = 주는 권한 없음 → 0명
        assertThat(perms.get(1).get("DATA_PERM")).isNull();
        // 겹침 제외 — u1·u2 두 사람
        assertThat(out).containsEntry("USER_CNT", 2L);
    }

    @Test
    void searchObjPerm_noPermsGivesEmptyGridAndZero() {
        fx.obj("csa::a", "Y", "search", null);

        CommObjMngObjRequest req = new CommObjMngObjRequest();
        req.setObjectId("csa::a");
        Map<String, Object> out = inTx(() -> service.searchObjPerm(req));

        assertThat(grid(out, "perms")).isEmpty();
        assertThat(out).containsEntry("USER_CNT", 0L);
    }

    @Test
    void searchObjMenu_listsMenusWithFolderPath() {
        fx.obj("csa::a", "Y");
        fx.obj("csa::other", "Y");
        fx.folder("mcm", null, "1");
        fx.folder("F1", "mcm", "1");
        fx.menu("M2", "F1", "csa::a");
        fx.menu("M1", "mcm", "csa::a");
        fx.menu("M9", "F1", "csa::other");

        CommObjMngObjRequest req = new CommObjMngObjRequest();
        req.setObjectId("csa::a");
        Map<String, Object> out = inTx(() -> service.searchObjMenu(req));

        List<Map<String, Object>> menus = grid(out, "menus");
        assertThat(menus).extracting(r -> r.get("MENU_ID")).containsExactly("M1", "M2");
        assertThat(menus.get(1)).containsEntry("MENU_NM", "메뉴 M2").containsEntry("PARENT_MENU_ID", "F1")
                .containsEntry("MENU_PATH", "폴더 mcm › 폴더 F1").containsEntry("MENU_TP", "WEB")
                .containsEntry("MENU_VIEW_YN", "Y").containsEntry("USE_TP", "Y");
        assertThat(menus.get(0)).containsEntry("MENU_PATH", "폴더 mcm");
    }

    // ── helpers ──

    private List<String> searchIds(String folderId) {
        CommObjMngSearchRequest req = new CommObjMngSearchRequest();
        req.setMenuFolderId(folderId);
        Map<String, Object> out = inTx(() -> service.searchCmObj(req));
        return grid(out, "ds_main").stream().map(r -> (String) r.get("OBJECT_ID")).toList();
    }

    private static Map<String, Map<String, Object>> byObjectId(List<Map<String, Object>> rows) {
        Map<String, Map<String, Object>> out = new java.util.HashMap<>();
        for (Map<String, Object> r : rows) out.put((String) r.get("OBJECT_ID"), r);
        return out;
    }

    // ── 2026-11-28 오브젝트 유형(SCREEN·POPUP·SUB·WIDGET, V29 에서 WEB → SCREEN) ──────────────────────────────

    @Test
    void saveCmObj_objectTypeNormalizedToCode_blankAndLegacyWebIsScreen() {
        Map<String, Object> popup = new java.util.HashMap<>(objRow("inserted", "csa::pop", "Y", null, null, null));
        popup.put("OBJECT_TYPE", " popup ");
        Map<String, Object> blank = new java.util.HashMap<>(objRow("inserted", "csa::blank", "Y", null, null, null));
        blank.put("OBJECT_TYPE", "");
        Map<String, Object> legacy = new java.util.HashMap<>(objRow("inserted", "csa::perm", "Y", null, null, null));
        legacy.put("OBJECT_TYPE", "web");
        Map<String, Object> sub = new java.util.HashMap<>(objRow("inserted", "csa::sub", "Y", null, null, null));
        sub.put("OBJECT_TYPE", "sub");

        inTx(() -> service.saveCmObj(List.of(popup, blank, legacy, sub)));

        assertThat(secObjRepository.findById("csa::pop").orElseThrow().getObjectType()).isEqualTo("POPUP");
        assertThat(secObjRepository.findById("csa::blank").orElseThrow().getObjectType()).isEqualTo("SCREEN");
        assertThat(secObjRepository.findById("csa::perm").orElseThrow().getObjectType()).isEqualTo("SCREEN");
        assertThat(secObjRepository.findById("csa::sub").orElseThrow().getObjectType()).isEqualTo("SUB");
    }

    @Test
    void saveCmObj_unknownObjectTypeRejected_writesNothing() {
        Map<String, Object> bad = new java.util.HashMap<>(objRow("inserted", "csa::bad", "Y", null, null, null));
        bad.put("OBJECT_TYPE", "FORM");

        assertThatThrownBy(() -> service.saveCmObj(List.of(
                objRow("inserted", "csa::first", "Y", null, null, null), bad)))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("SCREEN(메뉴 화면)·POPUP(팝업)·SUB(화면 안 기능)·WIDGET(도구 위젯)")
                .hasMessageContaining("csa::bad");

        assertThat(secObjRepository.existsById("csa::first")).isFalse();
        assertThat(secObjRepository.existsById("csa::bad")).isFalse();
    }

    @Test
    void saveCmObj_placedObjectCannotBecomePopupWidgetOrSub() {
        fx.obj("csa::a", "Y");
        fx.folder("mcm", null, "1");
        fx.folder("F1", "mcm", "1");
        fx.menu("M1", "F1", "csa::a");
        Map<String, Object> row = new java.util.HashMap<>(objRow("updated", "csa::a", "Y", null, null, null));
        row.put("OBJECT_TYPE", "WIDGET");

        assertThatThrownBy(() -> inTx(() -> service.saveCmObj(List.of(row))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining(com.dongkuk.dmes.mcm.entity.SecObjType.NOT_PLACEABLE_MESSAGE)
                .hasMessageContaining("csa::a");

        Map<String, Object> toSub = new java.util.HashMap<>(objRow("updated", "csa::a", "Y", null, null, null));
        toSub.put("OBJECT_TYPE", "SUB");
        assertThatThrownBy(() -> inTx(() -> service.saveCmObj(List.of(toSub))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("화면 안 기능(SUB)")
                .hasMessageContaining("csa::a");
    }

    @Test
    void saveCmObj_updateWithoutObjectTypeKeepsStoredType() {
        fx.obj("csa::p", "Y");
        inTx(() -> {
            SecObj o = secObjRepository.findById("csa::p").orElseThrow();
            o.setObjectType("POPUP");
            return secObjRepository.save(o);
        });

        inTx(() -> service.saveCmObj(List.of(objRow("updated", "csa::p", "Y", null, null, null))));

        assertThat(secObjRepository.findById("csa::p").orElseThrow().getObjectType()).isEqualTo("POPUP");
    }

    private static Map<String, Object> objRow(String status, String objectId, String useTp,
                                              String btn, String popup, String data) {
        return row("rowStatus", status, "OBJECT_ID", objectId, "OBJECT_NM", "오브젝트 " + objectId,
                "SYSTEM_CODE", "mcm", "USE_TP", useTp, "BTN_PERM", btn, "POPUP_PERM", popup, "DATA_PERM", data);
    }

    private static Map<String, Object> impactOf(List<Map<String, Object>> impacts, String kind, String code) {
        return impacts.stream()
                .filter(m -> kind.equals(m.get("KIND")) && code.equals(m.get("CODE")))
                .findFirst().orElseThrow(() -> new AssertionError("impact not found: " + kind + "/" + code));
    }

    private Set<String> roleIdsOfEvents() {
        Set<String> ids = new HashSet<>();
        for (RoleChangedEvent e : events.roleEvents()) ids.addAll(e.getRoleIds());
        return ids;
    }
}
