/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-15
 * 내용: 역할 관리·역할 그룹 관리·퍼미션 관리 저장이 변경 이력(TB_MCM_SEC_PERM_HIS·DTL)을 남기는지 시험
 */
package com.dongkuk.dmes.mcm.csa.commRoleMng.service;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.csa.commObjMng.support.CommSecMngJpaTestBase;
import com.dongkuk.dmes.mcm.csa.commObjMng.support.CommSecMngJpaTestConfig;
import com.dongkuk.dmes.mcm.csa.commPermMng.service.CommPermMngService;
import com.dongkuk.dmes.mcm.csa.commRoleGrpMng.service.CommRoleGrpMngService;
import com.dongkuk.dmes.mcm.csa.commRoleMng.dto.CommRoleMngRoleRequest;
import com.dongkuk.dmes.mcm.entity.SecPermHis;
import com.dongkuk.dmes.mcm.entity.SecPermHisDtl;
import com.dongkuk.dmes.mcm.repository.SecPermHisDtlRepository;
import com.dongkuk.dmes.mcm.repository.SecPermHisRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@DisplayName("권한 화면 저장 이력 — 역할 · 역할 그룹 · 퍼미션")
class PermScreenHistoryTest extends CommSecMngJpaTestBase {

    @Autowired CommRoleMngService roleService;
    @Autowired CommRoleGrpMngService groupService;
    @Autowired CommPermMngService permService;
    @Autowired SecPermHisRepository hisRepo;
    @Autowired SecPermHisDtlRepository dtlRepo;

    @AfterEach
    void logout() {
        CommSecMngJpaTestConfig.CURRENT_USER.set(null);
    }

    @Test
    @DisplayName("역할 — 새로 넣기·고치기·지우기를 한 이력에 남긴다. 바뀌지 않은 줄은 남기지 않는다")
    void role() {
        fx.role("R_UPD", "Y");
        fx.role("R_SAME", "Y");
        fx.role("R_DEL", "Y");

        inTx(() -> roleService.saveCmRole(List.of(
                role("inserted", "R_NEW", "새 역할", "Y"),
                role("updated", "R_UPD", "고친 이름", "N"),
                map("rowStatus", "updated", "ROLE_ID", "R_SAME", "ROLE_NM", "역할 R_SAME", "USE_TP", "Y"),
                map("rowStatus", "deleted", "ROLE_ID", "R_DEL"))));

        SecPermHis h = onlyHeader();
        assertThat(h.getApplyMemo()).isEqualTo("[역할 관리] 역할 저장");
        assertThat(h.getChangeCnt()).isEqualTo(3);
        // 사람 수는 세지 않는다 — 0명과 구분되는 값
        assertThat(h.getGainUserCnt()).isEqualTo(-1);
        assertThat(h.getLoseUserCnt()).isEqualTo(-1);

        List<SecPermHisDtl> rows = rows(h);
        assertThat(rows).extracting(d -> d.getTargetTp() + " " + d.getOpTp() + " " + d.getKey1())
                .containsExactly("ROLE ADD R_NEW", "ROLE UPD R_UPD", "ROLE DEL R_DEL");
        assertThat(rows.get(0).getBeforeVal()).isNull();
        assertThat(rows.get(0).getAfterVal()).isEqualTo("NM=새 역할|DESC=설명|USE=Y|START=2026-01-01|END=9999-12-31");
        assertThat(rows.get(1).getBeforeVal()).startsWith("NM=역할 R_UPD|").contains("|USE=Y|");
        assertThat(rows.get(1).getAfterVal()).isEqualTo("NM=고친 이름|DESC=설명|USE=N|START=2026-01-01|END=9999-12-31");
        assertThat(rows.get(2).getBeforeVal()).startsWith("NM=역할 R_DEL|");
        assertThat(rows.get(2).getAfterVal()).isNull();
    }

    @Test
    @DisplayName("누가 — 로그인한 사용자를 적고, 사용자가 없는 호출은 SYSTEM 으로 적는다")
    void who() {
        CommSecMngJpaTestConfig.CURRENT_USER.set("admin1");
        inTx(() -> roleService.saveCmRole(List.of(role("inserted", "R1", "역할1", "Y"))));
        assertThat(onlyHeader().getApplyUserId()).isEqualTo("admin1");

        CommSecMngJpaTestConfig.CURRENT_USER.set(null);
        inTx(() -> roleService.saveCmRole(List.of(role("inserted", "R2", "역할2", "Y"))));
        assertThat(hisRepo.findAll()).extracting(SecPermHis::getApplyUserId).containsExactlyInAnyOrder("admin1", "SYSTEM");
    }

    @Test
    @DisplayName("역할의 퍼미션 — 비슷함 사유가 없어도 남기고, 데이터 권한만 바꿔도 남긴다")
    void rolePerm() {
        fx.role("R1", "Y");
        fx.obj("csa::a", "Y", "search,save", null);
        CommRoleMngRoleRequest req = new CommRoleMngRoleRequest();
        req.setRoleId("R1");

        Map<String, Object> out = inTx(() -> roleService.saveCmRoleMap(req, List.of(perm("R1", "csa::a", "search", null, "MERGE"))));
        SecPermHis h = onlyHeader();
        assertThat(out).containsEntry("APPLY_ID", h.getApplyId());
        assertThat(h.getApplyMemo()).isEqualTo("[역할 관리] 퍼미션 저장");
        assertThat(rows(h)).singleElement().satisfies(d -> {
            assertThat(d.getTargetTp()).isEqualTo("ROLE_OBJ");
            assertThat(d.getOpTp()).isEqualTo("ADD");
            assertThat(d.getAfterVal()).isEqualTo("BTN=search|POPUP=|AI=search");
        });

        hisClear();
        inTx(() -> roleService.saveCmRoleMap(req, List.of(perm("R1", "csa::a", "search", "D1", "MERGE"))));
        assertThat(rows(onlyHeader())).singleElement().satisfies(d -> {
            assertThat(d.getOpTp()).isEqualTo("UPD");
            assertThat(d.getBeforeVal()).isEqualTo("BTN=search|POPUP=|AI=search");
            assertThat(d.getAfterVal()).isEqualTo("BTN=search|POPUP=|AI=search|DATA=D1");
        });
    }

    @Test
    @DisplayName("퍼미션 관리 — 더하기·고치기·빼기를 남기고, 바뀐 것이 없으면 이력도 없다")
    void permScreen() {
        fx.role("R1", "Y");
        fx.obj("csa::a", "Y", "search,save", null);
        fx.obj("csa::b", "Y", "search", null);
        fx.obj("csa::c", "Y", "search", null);
        fx.rolePerm("R1", "csa::a", "search", null);
        fx.rolePerm("R1", "csa::b", "search", null);

        inTx(() -> permService.saveCmPerm(List.of(
                perm("R1", "csa::a", "search,save", null, "MERGE"),
                perm("R1", "csa::b", null, null, "DEL"),
                perm("R1", "csa::c", "search", null, "MERGE"))));

        SecPermHis h = onlyHeader();
        assertThat(h.getApplyMemo()).isEqualTo("[퍼미션 관리] 퍼미션 저장");
        assertThat(rows(h)).extracting(d -> d.getOpTp() + " " + d.getKey1() + "/" + d.getKey2())
                .containsExactly("UPD R1/csa::a", "ADD R1/csa::c", "DEL R1/csa::b");
        assertThat(rows(h).get(0).getBeforeVal()).startsWith("BTN=search|");
        assertThat(rows(h).get(0).getAfterVal()).startsWith("BTN=search,save|");

        hisClear();
        inTx(() -> permService.saveCmPerm(List.of(perm("R1", "csa::c", "search", null, "MERGE"),
                perm("R1", "csa::b", null, null, "DEL")))); // 같은 값 · 이미 없는 줄
        assertThat(hisRepo.count()).isZero();
    }

    @Test
    @DisplayName("역할 그룹 — 그룹 저장과 그룹의 역할 넣고 빼기를 남긴다")
    void group() {
        fx.role("R1", "Y");
        fx.role("R2", "Y");
        fx.group("G1", "Y");
        fx.groupRole("G1", "R1");

        inTx(() -> groupService.saveCmRoleGrp(List.of(
                group("inserted", "G_NEW", "새 그룹", "Y"),
                group("updated", "G1", "고친 그룹", "N"))));
        SecPermHis h = onlyHeader();
        assertThat(h.getApplyMemo()).isEqualTo("[역할 그룹 관리] 그룹 저장");
        assertThat(rows(h)).extracting(d -> d.getTargetTp() + " " + d.getOpTp() + " " + d.getKey1())
                .containsExactly("ROLEGROUP ADD G_NEW", "ROLEGROUP UPD G1");
        assertThat(rows(h).get(1).getAfterVal()).isEqualTo("NM=고친 그룹|DESC=설명|USE=N|START=2026-01-01|END=9999-12-31");

        hisClear();
        inTx(() -> groupService.saveCmRoleGrpMap(List.of(
                map("rowStatus", "inserted", "ROLE_GROUP_ID", "G1", "ROLE_ID", "R2"),
                map("rowStatus", "inserted", "ROLE_GROUP_ID", "G1", "ROLE_ID", "R1"), // 이미 있음
                map("rowStatus", "deleted", "ROLE_GROUP_ID", "G_NEW", "ROLE_ID", "R1")))); // 원래 없음
        h = onlyHeader();
        assertThat(h.getApplyMemo()).isEqualTo("[역할 그룹 관리] 그룹의 역할 저장");
        assertThat(rows(h)).singleElement().satisfies(d -> {
            assertThat(d.getTargetTp()).isEqualTo("GRP_ROLE");
            assertThat(d.getKey1()).isEqualTo("G1");
            assertThat(d.getKey2()).isEqualTo("R2");
            assertThat(d.getBeforeVal()).isEqualTo("N");
            assertThat(d.getAfterVal()).isEqualTo("Y");
        });

        hisClear();
        inTx(() -> groupService.saveCmRoleGrp(List.of(map("rowStatus", "deleted", "ROLE_GROUP_ID", "G_NEW"))));
        assertThat(rows(onlyHeader())).singleElement().satisfies(d -> {
            assertThat(d.getOpTp()).isEqualTo("DEL");
            assertThat(d.getBeforeVal()).startsWith("NM=새 그룹|");
        });
    }

    @Test
    @DisplayName("저장이 거절되면 이력도 남지 않는다")
    void rejected() {
        fx.role("R1", "Y");
        fx.obj("csa::a", "Y", "search", null);
        assertThatThrownBy(() -> inTx(() -> permService.saveCmPerm(List.of(
                perm("R1", "csa::a", "search", null, "MERGE"),
                perm("R1", "csa::none", "search", null, "MERGE"))))).isInstanceOf(BusinessException.class);
        assertThat(hisRepo.count()).isZero();
    }

    // ── 도우미 ──

    private SecPermHis onlyHeader() {
        List<SecPermHis> all = hisRepo.findAll();
        assertThat(all).hasSize(1);
        return all.get(0);
    }

    private List<SecPermHisDtl> rows(SecPermHis h) {
        return dtlRepo.findAll().stream().filter(d -> h.getApplyId().equals(d.getApplyId()))
                .sorted(Comparator.comparing(SecPermHisDtl::getSeqNo)).toList();
    }

    private void hisClear() {
        dtlRepo.deleteAll();
        hisRepo.deleteAll();
    }

    private static Map<String, Object> role(String status, String id, String nm, String use) {
        return map("rowStatus", status, "ROLE_ID", id, "ROLE_NM", nm, "ROLE_DESC", "설명", "USE_TP", use,
                "START_ACTIVE_DATE", "2026-01-01", "END_ACTIVE_DATE", "9999-12-31");
    }

    private static Map<String, Object> group(String status, String id, String nm, String use) {
        return map("rowStatus", status, "ROLE_GROUP_ID", id, "ROLE_GROUP_NM", nm, "ROLE_GROUP_DESC", "설명", "USE_TP", use,
                "START_ACTIVE_DATE", "2026-01-01", "END_ACTIVE_DATE", "9999-12-31");
    }

    private static Map<String, Object> perm(String roleId, String objectId, String btn, String data, String op) {
        return map("ROLE_ID", roleId, "OBJECT_ID", objectId, "BTN_PERM", btn, "DATA_PERM", data, "OP_TP", op);
    }

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }
}
