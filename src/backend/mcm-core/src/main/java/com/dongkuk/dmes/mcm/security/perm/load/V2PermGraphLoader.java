package com.dongkuk.dmes.mcm.security.perm.load;

import com.dongkuk.dmes.mcm.security.perm.ObjMeta;
import com.dongkuk.dmes.mcm.security.perm.PermTokens;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/**
 * 권한 그래프 로더 — 퍼미션 = TB_MCM_SEC_ROLE_PERM(AI_PERM 포함, V45), 오브젝트 허용 값 = TB_MCM_SEC_OBJ.BTN_PERM·POPUP_PERM.
 *
 * <p>작성자: @jongik-sv
 * <p>작성일: 2026-11-27
 * <p>내용: 범위 규칙은 {@link AbstractPermGraphLoader}. 옛 표로 되돌리는 설정({@code mcm.security.perm-model})은 V52 와 함께 없앴다.
 */
@Component
public class V2PermGraphLoader extends AbstractPermGraphLoader {

    @Override
    protected Map<String, Map<String, RolePerm>> loadRolePerms(Set<String> roleIds) {
        Map<String, Map<String, RolePerm>> out = new LinkedHashMap<>();
        for (Object[] r : rows("SELECT ROLE_ID, OBJECT_ID, BTN_PERM, POPUP_PERM, AI_PERM, DATA_PERM FROM " + S + "TB_MCM_SEC_ROLE_PERM"
                + (roleIds == null ? "" : " WHERE ROLE_ID IN (:ids)") + " ORDER BY ROLE_ID, OBJECT_ID", roleIds)) {
            String roleId = str(r[0]);
            String objectId = str(r[1]);
            out.computeIfAbsent(roleId, k -> new LinkedHashMap<>()).put(objectId, new RolePerm(roleId, objectId,
                    PermTokens.parse(str(r[2])), PermTokens.parse(str(r[3])),
                    PermTokens.parse(str(r[4])) /* AI_PERM NULL = 빈 목록 = AI 못 누름(D48) */, str(r[5])));
        }
        return out;
    }

    @Override
    protected Map<String, ObjMeta> loadObjects() {
        Map<String, ObjMeta> out = new LinkedHashMap<>();
        for (Object[] r : rows("SELECT OBJECT_ID, SYSTEM_CODE, USE_TP, BTN_PERM, POPUP_PERM, START_ACTIVE_DATE, END_ACTIVE_DATE FROM "
                + S + "TB_MCM_SEC_OBJ ORDER BY OBJECT_ID", null)) {
            out.put(str(r[0]), new ObjMeta(str(r[0]), blankToNull(r[1]), str(r[2]),
                    PermTokens.parse(str(r[3])), PermTokens.parse(str(r[4])), ldt(r[5]), ldt(r[6])));
        }
        return out;
    }
}
