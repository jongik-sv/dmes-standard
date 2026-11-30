/*
 * 작성자: role-dedup-p1
 * 작성일: 2026-11-30
 * 내용: commPermBench searchObjRoles — 이 화면(오브젝트)을 가진 역할 목록, SYSADMIN 맨 위 (역할 중복 방지 item 7)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.csa.commObjMng.query.CommObjMngQuery;
import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.CommPermBenchSearchObjRolesRequest;
import com.dongkuk.dmes.mcm.entity.SecObj;
import com.dongkuk.dmes.mcm.entity.SecRole;
import com.dongkuk.dmes.mcm.repository.CommPermQueryRepository;
import com.dongkuk.dmes.mcm.repository.SecObjRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleRepository;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/**
 * commPermBench {@code searchObjRoles} action — bean {@code commPermBenchObjRolesService}, BPMN output {@code roles}.
 *
 * <p>칸: ROLE_ID · ROLE_NM · ROLE_USE_TP · BTN_PERM · POPUP_PERM · SYSADMIN_YN (phase1-contract.md §3).
 * 직무 퍼미션 줄은 {@link CommObjMngQuery#rolePermsOfObject} 를 그대로 쓴다(정렬 ROLE_ID).
 * SYSADMIN 은 퍼미션 행 없이 모든 허용 값을 가진다(D13) — 역할 표에 있으면 맨 위 별도 줄로 두고,
 * 값은 오브젝트 허용 값(TB_MCM_SEC_OBJ.BTN_PERM·POPUP_PERM)이다(결정 R4).
 */
@Service("commPermBenchObjRolesService")
public class PermObjRolesService {

    static final String BAD_VALUE = "PERM_BAD_VALUE";

    private final CommObjMngQuery objQuery;
    private final SecObjRepository objRepository;
    private final SecRoleRepository roleRepository;

    public PermObjRolesService(CommObjMngQuery objQuery, SecObjRepository objRepository, SecRoleRepository roleRepository) {
        this.objQuery = objQuery;
        this.objRepository = objRepository;
        this.roleRepository = roleRepository;
    }

    /** 이 화면을 가진 역할 — grid roles(BPMN output="roles"). */
    public List<Map<String, Object>> searchObjRoles(CommPermBenchSearchObjRolesRequest request) {
        String objectId = request == null || request.getObjectId() == null ? "" : request.getObjectId().trim();
        if (objectId.isEmpty()) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, BAD_VALUE + ": objectId 가 비었습니다");
        }
        SecObj obj = objRepository.findById(objectId).orElse(null);
        if (obj == null) {
            // 없는 화면에 「SYSADMIN 이 가짐」 줄을 만들지 않는다
            throw new BusinessException(ErrorCode.INVALID_VALUE, BAD_VALUE + ": 없는 오브젝트입니다: " + objectId);
        }
        List<Map<String, Object>> sys = new ArrayList<>();
        Set<String> sysSeen = new HashSet<>();
        for (String sysId : new TreeSet<>(CommPermQueryRepository.SYSADMIN_ROLE_IDS)) {
            SecRole role = roleRepository.findById(sysId).orElse(null);
            if (role == null) continue;
            sysSeen.add(role.getRoleId().trim().toUpperCase());
            sys.add(row(role.getRoleId(), role.getRoleNm(), role.getUseTp(), obj.getBtnPerm(), obj.getPopupPerm(), "Y"));
        }
        List<Map<String, Object>> others = new ArrayList<>();
        for (Map<String, Object> r : objQuery.rolePermsOfObject(objectId)) {
            String roleId = (String) r.get("ROLE_ID");
            if (SysadminGuard.isSysadminRoleId(roleId)) {
                // D13 — SYSADMIN 은 모든 허용 값. ID 대소문자가 달라 위에서 못 찾은 줄도 SYSADMIN 줄로 둔다
                if (sysSeen.add(roleId.trim().toUpperCase())) {
                    sys.add(row(roleId, (String) r.get("ROLE_NM"), (String) r.get("ROLE_USE_TP"), obj.getBtnPerm(), obj.getPopupPerm(), "Y"));
                }
                continue;
            }
            others.add(row(roleId, (String) r.get("ROLE_NM"), (String) r.get("ROLE_USE_TP"),
                    (String) r.get("BTN_PERM"), (String) r.get("POPUP_PERM"), "N"));
        }
        sys.addAll(others);
        return sys;
    }

    private static Map<String, Object> row(String roleId, String roleNm, String useTp, String btn, String popup, String sysYn) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ROLE_ID", roleId);
        m.put("ROLE_NM", roleNm);
        m.put("ROLE_USE_TP", useTp);
        m.put("BTN_PERM", btn);
        m.put("POPUP_PERM", popup);
        m.put("SYSADMIN_YN", sysYn);
        return m;
    }
}
