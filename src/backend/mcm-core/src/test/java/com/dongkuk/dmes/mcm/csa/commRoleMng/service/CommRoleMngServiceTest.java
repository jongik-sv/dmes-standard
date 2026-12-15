/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-27
 * 내용: CommRoleMngService 시험 — 퍼미션 모델 v2(TB_MCM_SEC_ROLE_PERM) 집계·저장·조회
 */
package com.dongkuk.dmes.mcm.csa.commRoleMng.service;

import com.dongkuk.dmes.mcm.common.event.RoleChangedEvent;
import com.dongkuk.dmes.mcm.csa.commObjMng.support.CommSecMngJpaTestBase;
import com.dongkuk.dmes.mcm.csa.commRoleGrpMng.service.GuardUsers;
import com.dongkuk.dmes.mcm.csa.commRoleMng.dto.CommRoleMngRoleRequest;
import com.dongkuk.dmes.mcm.csa.commRoleMng.dto.CommRoleMngSearchRequest;
import com.dongkuk.dmes.mcm.csa.commRoleMng.dto.CommRoleMngSearchRoleMapRequest;
import com.dongkuk.dmes.mcm.csa.commObjMng.support.CommSecMngJpaTestConfig;
import com.dongkuk.dmes.mcm.entity.SecPermHis;
import com.dongkuk.dmes.mcm.entity.SecPermHisDtl;
import com.dongkuk.dmes.mcm.entity.SecRolePerm;
import com.dongkuk.dmes.mcm.entity.SecRolePermId;
import com.dongkuk.dmes.mcm.repository.SecPermHisDtlRepository;
import com.dongkuk.dmes.mcm.repository.SecPermHisRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecRolePermRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleRepository;
import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** {@link CommRoleMngService} 시험 — 역할 집계·저장 이벤트·삭제 검사·퍼미션 조회/저장·폴더 오브젝트·lov. */
class CommRoleMngServiceTest extends CommSecMngJpaTestBase {

    @Autowired GuardUsers guardUsers;

    @org.junit.jupiter.api.BeforeEach
    void clearGuardUsers() {
        guardUsers.clear();
    }

    @org.junit.jupiter.api.AfterEach
    void dropGuardUsers() {
        guardUsers.clear();
    }

    @Autowired CommRoleMngService service;
    @Autowired SecRolePermRepository rolePermRepo;
    @Autowired SecRoleMappingRepository legacyMappingRepo;
    @Autowired SecRoleRepository roleRepo;
    @Autowired SecPermHisRepository hisRepo;
    @Autowired SecPermHisDtlRepository hisDtlRepo;

    // ── search ──

    @Test
    void searchCmRole_addsCounts_sysadminMinusOne_overlappingGroupsCountedOnce() {
        fx.role("R1", "Y");
        fx.role("R2", "Y");
        fx.role("SYSADMIN", "Y");
        fx.obj("csa::a", "Y", "search,save", null);
        fx.group("G1", "Y");
        fx.group("G2", "Y");
        fx.groupRole("G1", "R1");
        fx.groupRole("G2", "R1");
        fx.userGroup("U1", "G1");
        fx.userGroup("U1", "G2"); // 두 그룹에 겹치는 사람
        fx.userGroup("U2", "G1");
        fx.rolePerm("R1", "csa::a", "search", null);

        Map<String, Object> out = inTx(() -> service.searchCmRole(new CommRoleMngSearchRequest()));

        Map<String, Map<String, Object>> byId = byKey(grid(out, "ds_main"), "ROLE_ID");
        assertThat(byId.get("R1")).containsEntry("GROUP_CNT", 2L).containsEntry("USER_CNT", 2L).containsEntry("PERM_CNT", 1L)
                .containsKey("ROLE_GROUP_ID").containsEntry("ID", "R1");
        assertThat(byId.get("R2")).containsEntry("GROUP_CNT", 0L).containsEntry("USER_CNT", 0L).containsEntry("PERM_CNT", 0L);
        assertThat(byId.get("SYSADMIN")).containsEntry("PERM_CNT", -1L);
    }

    // ── save ──

    @Test
    void saveCmRole_useTpChange_publishesRoleChangedEvent_insertDoesNot() {
        fx.role("R1", "Y");

        inTx(() -> service.saveCmRole(List.of(
                row("rowStatus", "updated", "ROLE_ID", "R1", "ROLE_NM", "역할 R1", "USE_TP", "N"),
                row("rowStatus", "inserted", "ROLE_ID", "R_NEW", "ROLE_NM", "새 역할", "USE_TP", "Y"))));

        assertThat(roleRepo.findById("R1")).get().extracting(r -> r.getUseTp()).isEqualTo("N");
        assertThat(roleRepo.existsById("R_NEW")).isTrue();
        assertThat(events.roleEvents()).extracting(RoleChangedEvent::getRoleIds).containsExactly(Set.of("R1"));
    }

    @Test
    void saveCmRole_newRowWithExistingOrRepeatedRoleId_rejected_nothingWritten() {
        fx.role("R1", "Y");

        // 2026-11-28 m11 — ROLE_ID = 입력값 그대로(접두 없음). 있는 ROLE_ID 로 새 줄을 넣으면 덮어쓰지 않고 거절한다.
        assertThatThrownBy(() -> inTx(() -> service.saveCmRole(List.of(
                row("rowStatus", "inserted", "ROLE_ID", "R_OK", "ROLE_NM", "새 역할", "USE_TP", "Y"),
                row("rowStatus", "inserted", "ROLE_ID", "R1", "ROLE_NM", "덮어쓰기", "USE_TP", "N")))))
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("ROLE_DUP: R1");
        // 한 번에 같은 ROLE_ID 새 줄 두 개도 거절
        assertThatThrownBy(() -> inTx(() -> service.saveCmRole(List.of(
                row("rowStatus", "inserted", "ROLE_ID", "R_TWIN", "ROLE_NM", "가", "USE_TP", "Y"),
                row("rowStatus", "inserted", "ROLE_ID", "R_TWIN", "ROLE_NM", "나", "USE_TP", "Y")))))
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("ROLE_DUP: R_TWIN");

        assertThat(roleRepo.existsById("R_OK")).isFalse();
        assertThat(roleRepo.existsById("R_TWIN")).isFalse();
        assertThat(roleRepo.findById("R1")).get().extracting(r -> r.getUseTp()).isEqualTo("Y");
        assertThat(roleRepo.findById("R1")).get().extracting(r -> r.getRoleNm()).isNotEqualTo("덮어쓰기");
    }

    @Test
    void saveCmRole_blankRoleNm_rejected_nothingWritten() {
        fx.role("R1", "Y");

        // 맞는 줄이 앞에 있어도 하나라도 역할명이 비면 아무것도 쓰지 않는다(z2fix2 d)
        assertThatThrownBy(() -> inTx(() -> service.saveCmRole(List.of(
                row("rowStatus", "inserted", "ROLE_ID", "R_OK", "ROLE_NM", "새 역할", "USE_TP", "Y"),
                row("rowStatus", "inserted", "ROLE_ID", "R_NEW", "ROLE_NM", "  ", "USE_TP", "Y")))))
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("ROLE_NM_REQUIRED: ").hasMessageContaining("R_NEW");
        assertThatThrownBy(() -> inTx(() -> service.saveCmRole(List.of(
                row("rowStatus", "updated", "ROLE_ID", "R1", "USE_TP", "N")))))
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("ROLE_NM_REQUIRED: ");

        assertThat(roleRepo.existsById("R_OK")).isFalse();
        assertThat(roleRepo.existsById("R_NEW")).isFalse();
        assertThat(roleRepo.findById("R1")).get().extracting(r -> r.getUseTp()).isEqualTo("Y");
        assertThat(events.roleEvents()).isEmpty();
    }

    @Test
    void saveCmRole_existingRoleRename_updatesSameRoleId_noNewRow() {
        fx.role("role_MN_MPP_WORK_VIEW", "Y");
        long before = roleRepo.count();

        // 검색 줄 ID = ROLE_ID 전체를 그대로 실어 보내도 ROLE_ID 를 다시 합성하지 않는다(z2fix2 c)
        inTx(() -> service.saveCmRole(List.of(
                row("rowStatus", "updated", "ROLE_ID", "role_MN_MPP_WORK_VIEW", "ID", "role_MN_MPP_WORK_VIEW",
                        "MENU_ID", "MN_MPP", "ROLE_NM", "작업 조회(새 이름)", "USE_TP", "Y"))));

        assertThat(roleRepo.count()).isEqualTo(before);
        assertThat(roleRepo.findById("role_MN_MPP_WORK_VIEW")).get().extracting(r -> r.getRoleNm()).isEqualTo("작업 조회(새 이름)");
        assertThat(roleRepo.existsById("role_MN_MPP_role_MN_MPP_WORK_VIEW")).isFalse();
    }

    @Test
    void searchCmRole_idIsWholeRoleId() {
        fx.role("role_MN_MPP_WORK_VIEW", "Y");

        Map<String, Object> out = inTx(() -> service.searchCmRole(new CommRoleMngSearchRequest()));

        // 옛 「마지막 _ 이후」(VIEW) 가 아니라 ROLE_ID 전체(z2fix2 c)
        assertThat(byKey(grid(out, "ds_main"), "ROLE_ID").get("role_MN_MPP_WORK_VIEW")).containsEntry("ID", "role_MN_MPP_WORK_VIEW");
    }

    @Test
    void saveCmRole_delete_inUse_rejectedWithCounts_nothingWritten() {
        // perm-crudfix c4 — 옛 동작(조용히 건너뜀 「역할 0건 저장」) 대신 ROLE_IN_USE 로 거절. 앞의 맞는 줄도 쓰지 않는다
        fx.role("R0", "Y");
        fx.role("R1", "Y");
        fx.obj("csa::a", "Y", "search", null);
        fx.obj("csa::b", "Y", "search", null);
        fx.rolePerm("R1", "csa::a", "search", null);
        fx.rolePerm("R1", "csa::b", "search", null);
        fx.group("G1", "Y");
        fx.groupRole("G1", "R1");

        assertThatThrownBy(() -> inTx(() -> service.saveCmRole(List.of(
                row("rowStatus", "updated", "ROLE_ID", "R0", "ROLE_NM", "고친 이름", "USE_TP", "Y"),
                row("rowStatus", "deleted", "ROLE_ID", "R1")))))
                .isInstanceOf(BusinessException.class)
                .hasMessage("ROLE_IN_USE: R1 퍼미션 2건·그룹 1개에서 쓰는 역할이라 지울 수 없습니다");
        assertThat(roleRepo.existsById("R1")).isTrue();
        assertThat(roleRepo.findById("R0")).get().extracting(r -> r.getRoleNm()).isNotEqualTo("고친 이름");
        assertThat(events.roleEvents()).isEmpty();
    }

    @Test
    void saveCmRole_deleteSysadmin_rejectedEvenUnused() {
        fx.role("SYSADMIN", "Y");

        assertThatThrownBy(() -> inTx(() -> service.saveCmRole(List.of(row("rowStatus", "deleted", "ROLE_ID", "SYSADMIN")))))
                .hasMessageStartingWith("ROLE_IN_USE: SYSADMIN ");
        assertThat(roleRepo.existsById("SYSADMIN")).isTrue();
    }

    @Test
    void saveCmRole_sysadminUseTpN_lastHolder_rejected_otherwiseAllowedWithoutHolders() {
        fx.role("SYSADMIN", "Y");
        fx.group("G_SYS", "Y");
        fx.groupRole("G_SYS", "SYSADMIN");
        guardUsers.user("GUARD_U1");
        fx.userGroup("GUARD_U1", "G_SYS");

        assertThatThrownBy(() -> inTx(() -> service.saveCmRole(List.of(
                row("rowStatus", "updated", "ROLE_ID", "SYSADMIN", "ROLE_NM", "시스템관리자", "USE_TP", "N")))))
                .hasMessageStartingWith("LAST_SYSADMIN: ");
        assertThat(roleRepo.findById("SYSADMIN")).get().extracting(r -> r.getUseTp()).isEqualTo("Y");

        // 「inserted」 줄로 있는 SYSADMIN 을 덮어 끄는 길은 막힌다(리뷰 HIGH). 2026-11-28 m11 부터는 새 줄 ROLE_ID 중복 검사가 먼저 거절한다.
        assertThatThrownBy(() -> inTx(() -> service.saveCmRole(List.of(
                row("rowStatus", "inserted", "ROLE_ID", "SYSADMIN", "ROLE_NM", "시스템관리자", "USE_TP", "N")))))
                .hasMessageStartingWith("ROLE_DUP: ");
        assertThat(roleRepo.findById("SYSADMIN")).get().extracting(r -> r.getUseTp()).isEqualTo("Y");
    }

    @Test
    void saveCmRole_delete_withoutReferences_deletesAndPublishes() {
        fx.role("R1", "Y");

        inTx(() -> service.saveCmRole(List.of(row("rowStatus", "deleted", "ROLE_ID", "R1"))));

        assertThat(roleRepo.existsById("R1")).isFalse();
        assertThat(events.roleEvents()).extracting(RoleChangedEvent::getRoleIds).containsExactly(Set.of("R1"));
    }

    // ── searchRoleGroups ──

    @Test
    void searchRoleGroups_returnsGroupsAndDistinctUserCount() {
        fx.role("R1", "Y");
        fx.group("G1", "Y");
        fx.group("G2", "N");
        fx.groupRole("G1", "R1");
        fx.groupRole("G2", "R1");
        fx.userGroup("U1", "G1");
        fx.userGroup("U2", "G1");
        fx.userGroup("U3", "G2"); // 사용 안 함 그룹 — 사람 수에서 빠진다

        Map<String, Object> out = inTx(() -> service.searchRoleGroups(roleReq("R1", null)));

        List<Map<String, Object>> groups = grid(out, "groups");
        assertThat(groups).extracting(g -> g.get("ROLE_GROUP_ID")).containsExactly("G1", "G2");
        assertThat(groups.get(0)).containsKeys("ROLE_GROUP_NM", "USE_TP").containsEntry("USER_CNT", 2L);
        assertThat(out).containsEntry("USER_CNT", 2L);
    }

    // ── searchCmRoleMap ──

    @Test
    void searchCmRoleMap_returnsPermColumns_sortedByMenuTree_noMenuLast() {
        menuTree();
        fx.obj("csa::c", "Y", "search", null); // 메뉴 없음
        fx.role("R1", "Y");
        fx.rolePerm("R1", "csa::c", "search", null);
        fx.rolePerm("R1", "csa::b", "save", null);
        fx.rolePerm("R1", "csa::a", "search,save", "pop");
        fx.menu("MA2", "F2", "csa::a"); // 2026-11-28 메뉴 셋 시안 D10 — 한 화면 두 자리, 대표는 트리 앞(F1) 그대로

        CommRoleMngSearchRoleMapRequest req = new CommRoleMngSearchRoleMapRequest();
        req.setRoleId("R1");
        Map<String, Object> out = inTx(() -> service.searchCmRoleMap(req));

        List<Map<String, Object>> perms = grid(out, "perms");
        assertThat(perms).extracting(p -> p.get("OBJECT_ID")).containsExactly("csa::a", "csa::b", "csa::c");
        assertThat(perms.get(0)).containsOnlyKeys("ROLE_ID", "OBJECT_ID", "OBJECT_NM", "MENU_FOLDER_ID", "MENU_PATH", "MENU_NM", "MENU_CNT",
                        "OBJ_BTN_PERM", "OBJ_POPUP_PERM", "OBJ_READ_PERM", "BTN_PERM", "POPUP_PERM", "AI_PERM", "DATA_PERM")
                .containsEntry("ROLE_ID", "R1")
                .containsEntry("MENU_CNT", 2)
                .containsEntry("MENU_FOLDER_ID", "F1")
                .containsEntry("MENU_PATH", "폴더 M1 › 폴더 F1")
                .containsEntry("MENU_NM", "메뉴 MA")
                .containsEntry("OBJ_BTN_PERM", "search,save,listLov")
                .containsEntry("OBJ_READ_PERM", "search,listLov")
                .containsEntry("BTN_PERM", "search,save")
                .containsEntry("POPUP_PERM", "pop");
        assertThat(perms.get(1)).containsEntry("MENU_CNT", 1);
        assertThat(perms.get(2)).containsEntry("MENU_FOLDER_ID", null).containsEntry("MENU_PATH", null).containsEntry("MENU_CNT", 0);
        assertThat(out).doesNotContainKey("ds_roleMap");
    }

    @Test
    void searchCmRoleMap_acceptsLegacyRoleIdKey() {
        fx.obj("csa::a", "Y", "search", null);
        fx.role("R1", "Y");
        fx.rolePerm("R1", "csa::a", "search", null);

        CommRoleMngSearchRoleMapRequest req = new CommRoleMngSearchRoleMapRequest();
        req.setROLE_ID("R1");
        Map<String, Object> out = inTx(() -> service.searchCmRoleMap(req));

        assertThat(grid(out, "perms")).hasSize(1);
    }

    // ── saveCmRoleMap ──

    @Test
    void saveCmRoleMap_mergeAndDelete_normalizes_publishes_noLegacyWrite() {
        fx.role("R1", "Y");
        fx.obj("csa::a", "Y", "search,save,delete", "pop1,pop2");
        fx.obj("csa::b", "Y", "search", null);
        fx.obj("csa::c", "Y", "search", null);
        fx.rolePerm("R1", "csa::b", "search", null);  // 갱신 대상
        fx.rolePerm("R1", "csa::c", "search", null);  // 삭제 대상

        Map<String, Object> out = inTx(() -> service.saveCmRoleMap(roleReq("R1", null), List.of(
                permRow("R1", "csa::a", " search , save,search", "pop2", " d1 ,d1", "MERGE"),
                permRow("R1", "csa::b", "search", "", "D9", "MERGE"),
                permRow("R1", "csa::c", "", "", "", "DEL"),
                permRow("R1", "csa::zz", "", "", "", "DEL")))); // 없는 줄 DEL = 건너뜀

        assertThat(out).containsEntry("cnt_merge", 2).containsEntry("cnt_delete", 1);
        SecRolePerm a = rolePermRepo.findById(new SecRolePermId("R1", "csa::a")).orElseThrow();
        assertThat(a.getBtnPerm()).isEqualTo("search,save");
        assertThat(a.getPopupPerm()).isEqualTo("pop2");
        assertThat(a.getDataPerm()).isEqualTo("d1");
        assertThat(rolePermRepo.findById(new SecRolePermId("R1", "csa::b")).orElseThrow().getDataPerm()).isEqualTo("D9");
        assertThat(rolePermRepo.existsById(new SecRolePermId("R1", "csa::c"))).isFalse();
        assertThat(legacyMappingRepo.count()).isZero();
        assertThat(events.roleEvents()).extracting(RoleChangedEvent::getRoleIds).containsExactly(Set.of("R1"));
    }

    @Test
    void saveCmRoleMap_aiPerm_newRowDefault_existingFollows_sentValueWins() {
        fx.role("R1", "Y");
        fx.obj("csa::a", "Y", "search,save,delete", "pop1");
        fx.obj("csa::b", "Y", "search,save,delete", "pop1");
        fx.obj("csa::c", "Y", "search,save", null);
        SecRolePerm b = fx.rolePerm("R1", "csa::b", "search,save,delete", null);
        b.setAiPerm("search,delete");                       // 작업대에서 save 를 AI 에서 뺐다
        rolePermRepo.save(b);
        fx.rolePerm("R1", "csa::c", "search", null);

        Map<String, Object> cRow = permRow("R1", "csa::c", "search,save", "", "", "MERGE");
        cRow.put("AI_PERM", "save,delete");                   // 보낸 값 — 줄 밖 delete 는 버림
        inTx(() -> service.saveCmRoleMap(roleReq("R1", null), List.of(
                permRow("R1", "csa::a", "search", "pop1", "", "MERGE"),        // 새 줄 = BTN ∪ POPUP
                permRow("R1", "csa::b", "search,save", "pop1", "", "MERGE"),   // delete 끔·pop1 켬, save 는 계속 AI 밖
                cRow)));

        assertThat(rolePermRepo.findById(new SecRolePermId("R1", "csa::a")).orElseThrow().getAiPerm()).isEqualTo("search,pop1");
        assertThat(rolePermRepo.findById(new SecRolePermId("R1", "csa::b")).orElseThrow().getAiPerm()).isEqualTo("search,pop1");
        assertThat(rolePermRepo.findById(new SecRolePermId("R1", "csa::c")).orElseThrow().getAiPerm()).isEqualTo("save");
        // 조회 줄에 AI_PERM
        CommRoleMngSearchRoleMapRequest req = new CommRoleMngSearchRoleMapRequest();
        req.setRoleId("R1");
        List<Map<String, Object>> perms = grid(inTx(() -> service.searchCmRoleMap(req)), "perms");
        assertThat(byKey(perms, "OBJECT_ID").get("csa::b")).containsEntry("AI_PERM", "search,pop1");
    }

    // 거절 시험은 inTx 없이 부른다. 저장소 호출마다 바로 커밋되므로, 서비스가 검사 전에 앞 줄을 썼다면 DB 에 남는다
    // (= 「전부 검사 뒤 쓰기」를 실제로 확인한다). 맞는 줄을 앞에, 틀린 줄을 맨 뒤에 둔다.

    @Test
    void saveCmRoleMap_emptyBtn_rejected_nothingWritten() {
        fx.role("R1", "Y");
        fx.obj("csa::a", "Y", "search", null);
        fx.obj("csa::b", "Y", "search", null);

        assertThatThrownBy(() -> service.saveCmRoleMap(roleReq("R1", null), List.of(
                permRow("R1", "csa::a", "search", null, null, "MERGE"),   // 맞는 줄이 앞에 있어도
                permRow("R1", "csa::b", " , ", null, null, "MERGE"))))
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("PERM_EMPTY_BTN");

        assertThat(rolePermRepo.count()).isZero();
        assertThat(events.roleEvents()).isEmpty();
    }

    @Test
    void saveCmRoleMap_badOpTp_rejected_nothingWritten() {
        fx.role("R1", "Y");
        fx.obj("csa::a", "Y", "search", null);
        fx.obj("csa::b", "Y", "search", null);

        assertThatThrownBy(() -> service.saveCmRoleMap(roleReq("R1", null), List.of(
                permRow("R1", "csa::a", "search", null, null, "MERGE"),
                permRow("R1", "csa::b", "search", null, null, "UPSERT"))))
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("PERM_BAD_ROW").hasMessageContaining("UPSERT");

        assertThat(rolePermRepo.count()).isZero();
        assertThat(events.roleEvents()).isEmpty();
    }

    @Test
    void saveCmRoleMap_duplicatePk_rejected_nothingWritten() {
        fx.role("R1", "Y");
        fx.obj("csa::a", "Y", "search", null);

        // 공백을 지운 뒤 같은 PK 로 본다
        assertThatThrownBy(() -> service.saveCmRoleMap(roleReq(" R1 ", null), List.of(
                permRow("R1", "csa::a", "search", null, null, "MERGE"),
                permRow(" R1", "csa::a ", "", null, null, "DEL"))))
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("PERM_BAD_ROW");

        assertThat(rolePermRepo.count()).isZero();
        assertThat(events.roleEvents()).isEmpty();
    }

    @Test
    void saveCmRoleMap_unknownRole_rejected() {
        fx.obj("csa::a", "Y", "search", null);

        assertThatThrownBy(() -> service.saveCmRoleMap(roleReq("R_NONE", null), List.of(
                permRow("R_NONE", "csa::a", "search", null, null, "MERGE"))))
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("PERM_NO_ROLE");

        assertThat(rolePermRepo.count()).isZero();
        assertThat(events.roleEvents()).isEmpty();
    }

    @Test
    void saveCmRoleMap_valueOutsideObject_rejected() {
        fx.role("R1", "Y");
        fx.obj("csa::a", "Y", "search", "pop1");

        assertThatThrownBy(() -> inTx(() -> service.saveCmRoleMap(roleReq("R1", null), List.of(
                permRow("R1", "csa::a", "search", "pop1,popX", null, "MERGE")))))
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("PERM_NOT_IN_OBJ").hasMessageContaining("popX");
        assertThatThrownBy(() -> inTx(() -> service.saveCmRoleMap(roleReq("R1", null), List.of(
                permRow("R1", "csa::a", "search,save", null, null, "MERGE")))))
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("PERM_NOT_IN_OBJ").hasMessageContaining("save");
        assertThat(rolePermRepo.count()).isZero();
    }

    @Test
    void saveCmRoleMap_rowRoleMismatch_rejected() {
        fx.role("R1", "Y");
        fx.role("R2", "Y");
        fx.obj("csa::a", "Y", "search", null);

        assertThatThrownBy(() -> inTx(() -> service.saveCmRoleMap(roleReq("R1", null), List.of(
                permRow("R2", "csa::a", "search", null, null, "MERGE")))))
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("PERM_ROLE_MISMATCH");
        assertThat(rolePermRepo.count()).isZero();
    }

    @Test
    void saveCmRoleMap_sysadmin_rejected() {
        fx.role("SYSADMIN", "Y");
        fx.obj("csa::a", "Y", "search", null);

        assertThatThrownBy(() -> inTx(() -> service.saveCmRoleMap(roleReq("SYSADMIN", null), List.of(
                permRow("SYSADMIN", "csa::a", "search", null, null, "MERGE")))))
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("PERM_SYSADMIN");
        assertThat(rolePermRepo.count()).isZero();
    }

    // ── saveCmRoleMap 비슷함 검사(5단계 S1) ──

    @Test
    void saveCmRoleMap_sameAsOtherRole_blocked_nothingWritten() {
        fx.role("R1", "Y");
        fx.role("R2", "Y");
        fx.obj("csa::a", "Y", "search,save", null);
        fx.rolePerm("R1", "csa::a", "search,save", null);

        assertThatThrownBy(() -> service.saveCmRoleMap(roleReq("R2", null), List.of(
                permRow("R2", "csa::a", "save,search", null, null, "MERGE"))))
                .isInstanceOf(BusinessException.class).hasMessage("PERM_SIM_SAME: R2=R1");
        assertThat(rolePermRepo.findByRoleId("R2")).isEmpty();
        assertThat(hisRepo.count()).isZero();
    }

    @Test
    void saveCmRoleMap_subsetWithoutReason_blocked_withReason_writesHistory() {
        fx.role("BIG", "Y");
        fx.role("R2", "Y");
        fx.obj("csa::a", "Y", "search,save,delete", null);
        fx.obj("csa::b", "Y", "search", null);
        fx.rolePerm("BIG", "csa::a", "search,save,delete", null);
        fx.rolePerm("BIG", "csa::b", "search", null);
        fx.rolePerm("R2", "csa::b", "search", null);

        // R2 = {a: search} ∪ {b: search} ⊂ BIG → SUBSET, 사유 없음 = 막음
        assertThatThrownBy(() -> service.saveCmRoleMap(roleReq("R2", null), List.of(
                permRow("R2", "csa::a", "search", null, null, "MERGE"))))
                .isInstanceOf(BusinessException.class).hasMessage("PERM_SIM_REASON: R2");
        assertThat(rolePermRepo.findByRoleId("R2")).hasSize(1);

        CommRoleMngRoleRequest req = roleReq("R2", null);
        req.setSimReason("  조회 전용 역할로 따로 둠  ");
        CommSecMngJpaTestConfig.CURRENT_USER.set("admin1");
        Map<String, Object> out;
        try {
            out = inTx(() -> service.saveCmRoleMap(req, List.of(
                    permRow("R2", "csa::a", "search", null, null, "MERGE"),
                    permRow("R2", "csa::b", "search", null, null, "MERGE")))); // 값 같음 = 이력 줄 없음
        } finally {
            CommSecMngJpaTestConfig.CURRENT_USER.set(null);
        }

        assertThat(out).containsEntry("SIM_VERDICT", "WARN").containsEntry("SIM_REASON_CD", "SUBSET")
                .containsEntry("SIM_ROLE_ID", "BIG").containsKey("SIM_PCT");
        String applyId = (String) out.get("APPLY_ID");
        assertThat(applyId).startsWith("PA").hasSize(22);
        SecPermHis h = hisRepo.findById(applyId).orElseThrow();
        assertThat(h.getApplyUserId()).isEqualTo("admin1");
        assertThat(h.getApplyMemo()).isEqualTo("[포함] R2⊂BIG · 사유: 조회 전용 역할로 따로 둠");
        assertThat(h.getChangeCnt()).isEqualTo(1);
        List<SecPermHisDtl> rows = hisDtlRepo.findAll();
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).getTargetTp()).isEqualTo("ROLE_OBJ");
        assertThat(rows.get(0).getKey1()).isEqualTo("R2");
        assertThat(rows.get(0).getKey2()).isEqualTo("csa::a");
        assertThat(rows.get(0).getOpTp()).isEqualTo("ADD");
        assertThat(rows.get(0).getAfterVal()).isEqualTo("BTN=search|POPUP=|AI=search");
        assertThat(rolePermRepo.findByRoleId("R2")).hasSize(2);
    }

    @Test
    void saveCmRoleMap_tokensUnchanged_notChecked_historyForDataPerm() {
        fx.role("R1", "Y");
        fx.role("R2", "Y");
        fx.obj("csa::a", "Y", "search", null);
        fx.rolePerm("R1", "csa::a", "search", null);
        fx.rolePerm("R2", "csa::a", "search", null); // 이미 같은 두 역할(5단계 전 자료)

        Map<String, Object> out = inTx(() -> service.saveCmRoleMap(roleReq("R2", null), List.of(
                permRow("R2", "csa::a", "search", null, "D1", "MERGE")))); // DATA_PERM 만 고침

        assertThat(out).containsEntry("cnt_merge", 1).containsEntry("SIM_VERDICT", null);
        assertThat(rolePermRepo.findById(new SecRolePermId("R2", "csa::a")).orElseThrow().getDataPerm()).isEqualTo("D1");
        assertThat(hisRepo.findById((String) out.get("APPLY_ID")).orElseThrow().getApplyMemo()).isEqualTo("[역할 관리] 퍼미션 저장");
        assertThat(hisRepo.count()).isEqualTo(1);
    }

    // ── searchFolderObj ──

    @Test
    void searchFolderObj_subtreeObjects_hasPerm_sortedByMenuTree() {
        menuTree();
        fx.role("R1", "Y");
        fx.rolePerm("R1", "csa::a", "search", null);

        Map<String, Object> out = inTx(() -> service.searchFolderObj(roleReq("R1", "M1")));

        List<Map<String, Object>> objs = grid(out, "objs");
        assertThat(objs).extracting(o -> o.get("OBJECT_ID")).containsExactly("csa::a", "csa::b");
        assertThat(objs.get(0)).containsOnlyKeys("OBJECT_ID", "OBJECT_NM", "MENU_NM", "MENU_FOLDER_ID", "MENU_PATH",
                        "OBJ_BTN_PERM", "OBJ_POPUP_PERM", "OBJ_READ_PERM", "USE_TP", "HAS_PERM")
                .containsEntry("HAS_PERM", "Y")
                .containsEntry("MENU_NM", "메뉴 MA")
                .containsEntry("MENU_FOLDER_ID", "F1")
                .containsEntry("MENU_PATH", "폴더 M1 › 폴더 F1")
                .containsEntry("OBJ_READ_PERM", "search,listLov")
                .containsEntry("USE_TP", "Y");
        assertThat(objs.get(1)).containsEntry("HAS_PERM", "N");

        // 하위 폴더 하나만 고르면 그 폴더 오브젝트만
        assertThat(grid(inTx(() -> service.searchFolderObj(roleReq("R1", "F2"))), "objs"))
                .extracting(o -> o.get("OBJECT_ID")).containsExactly("csa::b");
        // 빈 폴더 = 빈 목록
        assertThat(grid(inTx(() -> service.searchFolderObj(roleReq("R1", ""))), "objs")).isEmpty();
    }

    // ── lov ──

    @Test
    void lov_returnsFolderMenus_withoutRoleMenuIdLov() {
        menuTree();

        Map<String, Object> out = inTx(() -> service.lov());

        assertThat(out).doesNotContainKey("ds_lovMenuId"); // 2026-11-28 m11 — 역할 MENU_ID 폐기
        List<Map<String, Object>> menus = grid(out, "menus");
        assertThat(menus).extracting(m -> m.get("MENU_ID")).containsExactly("M1", "F1", "F2");
        assertThat(menus.get(1)).containsEntry("MENU_PATH", "폴더 M1 › 폴더 F1").containsEntry("MENU_LV", 2);
    }

    // ── helpers ──

    /** 모듈 M1 ─ 폴더 F1(메뉴 MA → csa::a), F2(메뉴 MB → csa::b). */
    private void menuTree() {
        fx.folder("M1", null, "1");
        fx.folder("F1", "M1", "1");
        fx.folder("F2", "M1", "2");
        fx.obj("csa::a", "Y", "search,save,listLov", "pop");
        fx.obj("csa::b", "Y", "save", null);
        fx.menu("MB", "F2", "csa::b");
        fx.menu("MA", "F1", "csa::a");
    }

    private static CommRoleMngRoleRequest roleReq(String roleId, String menuFolderId) {
        CommRoleMngRoleRequest r = new CommRoleMngRoleRequest();
        r.setRoleId(roleId);
        r.setMenuFolderId(menuFolderId);
        return r;
    }

    private static Map<String, Object> permRow(String roleId, String objectId, String btn, String popup, String data, String opTp) {
        return row("ROLE_ID", roleId, "OBJECT_ID", objectId, "BTN_PERM", btn, "POPUP_PERM", popup, "DATA_PERM", data, "OP_TP", opTp);
    }

    private static Map<String, Map<String, Object>> byKey(List<Map<String, Object>> rows, String key) {
        return rows.stream().collect(Collectors.toMap(r -> String.valueOf(r.get(key)), Function.identity()));
    }
}
