/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: 범위 지문(D22)용 현재 행 읽기 — 사람·그룹·역할 범위의 연결·퍼미션 행(native, 읽기 전용)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.repository;

import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermDraftFingerprint;
import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermScopeRowSource;
import com.dongkuk.dmes.mcm.entity.SecRolePerm;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** {@link PermScopeRowSource} 의 Oracle 구현. IN 목록은 500개씩 끊어 부른다(Oracle 1,000 한도). */
@Repository
public class PermScopeRowRepository implements PermScopeRowSource {

    private static final String S = "MCMAPUSER.";
    /** IN 목록 한 번에 담는 최대 개수(Oracle 한도 1,000 아래). */
    static final int CHUNK = 500;

    @PersistenceContext(unitName = "default")
    private EntityManager entityManager;

    @Override
    public Map<String, List<String>> rowsOf(Collection<String> scopeKeys) {
        Map<String, List<String>> out = new LinkedHashMap<>();
        List<String> users = new ArrayList<>();
        List<String> groups = new ArrayList<>();
        List<String> roles = new ArrayList<>();
        List<String> depts = new ArrayList<>();
        for (String k : scopeKeys) {
            out.put(k, new ArrayList<>());
            if (k.startsWith(PermDraftFingerprint.USER)) {
                users.add(k.substring(PermDraftFingerprint.USER.length()));
            } else if (k.startsWith(PermDraftFingerprint.GROUP)) {
                groups.add(k.substring(PermDraftFingerprint.GROUP.length()));
            } else if (k.startsWith(PermDraftFingerprint.ROLE)) {
                roles.add(k.substring(PermDraftFingerprint.ROLE.length()));
            } else if (k.startsWith(PermDraftFingerprint.DEPT)) {
                depts.add(k.substring(PermDraftFingerprint.DEPT.length()));
            }
        }
        // 팀 범위 한 줄 = 팀 표준 그룹 ID(4단계 계약 §3.5)
        for (List<String> ids : chunks(depts)) {
            for (Object[] r : query("SELECT DEPT_CD, ROLE_GROUP_ID FROM " + S
                    + "TB_MCM_SEC_DEPT_ROLEGROUP WHERE DEPT_CD IN (:ids)", ids)) {
                put(out, PermDraftFingerprint.DEPT + str(r[0]), str(r[1]));
            }
        }
        for (List<String> ids : chunks(users)) {
            for (Object[] r : query("SELECT USER_ID, ROLE_GROUP_ID, START_ACTIVE_DATE, END_ACTIVE_DATE, PERIOD_RSN FROM " + S
                    + "TB_MCM_SEC_USER_MAPPING WHERE USER_ID IN (:ids)", ids)) {
                put(out, PermDraftFingerprint.USER + str(r[0]), userLine(str(r[1]), str(r[2]), str(r[3]), str(r[4])));
            }
        }
        for (List<String> ids : chunks(groups)) {
            for (Object[] r : query("SELECT ROLE_GROUP_ID, ROLE_ID FROM " + S
                    + "TB_MCM_SEC_ROLEGROUP_MAPPING WHERE ROLE_GROUP_ID IN (:ids)", ids)) {
                put(out, PermDraftFingerprint.GROUP + str(r[0]), str(r[1]));
            }
            for (Object[] r : query("SELECT ROLE_GROUP_ID, ROLE_GROUP_NM, ROLE_GROUP_DESC, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE FROM "
                    + S + "TB_MCM_SEC_ROLEGROUP WHERE ROLE_GROUP_ID IN (:ids)", ids)) {
                put(out, PermDraftFingerprint.GROUP + str(r[0]),
                        masterLine("GROUP", str(r[1]), str(r[2]), str(r[3]), str(r[4]), str(r[5])));
            }
        }
        for (List<String> ids : chunks(roles)) {
            for (Object[] r : query("SELECT ROLE_ID, OBJECT_ID, BTN_PERM, POPUP_PERM, DATA_PERM, AI_PERM FROM " + S
                    + "TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID IN (:ids)", ids)) {
                put(out, PermDraftFingerprint.ROLE + str(r[0]), roleLine(str(r[1]), str(r[2]), str(r[3]), str(r[4]), str(r[5])));
            }
            for (Object[] r : query("SELECT ROLE_ID, ROLE_NM, ROLE_DESC, ROLE_KIND_TP, USE_TP, EXCEPT_RSN FROM " + S
                    + "TB_MCM_SEC_ROLE WHERE ROLE_ID IN (:ids)", ids)) {
                put(out, PermDraftFingerprint.ROLE + str(r[0]),
                        masterLine("ROLE", str(r[1]), str(r[2]), str(r[3]), str(r[4]), str(r[5])));
            }
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private List<Object[]> query(String sql, List<String> ids) {
        return entityManager.createNativeQuery(sql).setParameter("ids", ids).getResultList();
    }

    private static void put(Map<String, List<String>> out, String key, String line) {
        out.computeIfAbsent(key, k -> new ArrayList<>()).add(line);
    }

    /** 역할 범위 한 줄 = OBJECT_ID US BTN US POPUP US DATA (값은 저장된 글자 그대로 — 순서만 다른 같은 값은 다른 지문, 허용한 오탐). */
    static String roleLine(String objectId, String btn, String popup, String data) {
        char sep = PermScopeRowSource.FIELD_SEP;
        return objectId + sep + btn + sep + popup + sep + data;
    }

    /**
     * AI 권한(D48)까지 본 역할 범위 한 줄. AI 가 처음 값(V45 복사 값 = BTN,POPUP)과 같으면 {@link #roleLine(String, String, String, String)}
     * 그대로 — D48 전에 저장한 초안의 기준 지문이 어긋나지 않는다. 다르면 끝에 {@code US AI} 를 붙인다(AI 만 바뀐 것도 충돌로 잡는다).
     */
    static String roleLine(String objectId, String btn, String popup, String data, String ai) {
        String line = roleLine(objectId, btn, popup, data);
        String first = SecRolePerm.defaultAiPerm(btn, popup);
        return ai.equals(first == null ? "" : first) ? line : line + PermScopeRowSource.FIELD_SEP + ai;
    }

    /** 사람 범위 한 줄. 상시(시작·종료·사유가 모두 빔)는 그룹 ID 그대로 — 기간이 없던 때의 지문과 같게 둔다. */
    static String userLine(String groupId, String start, String end, String rsn) {
        if (start.isEmpty() && end.isEmpty() && rsn.isEmpty()) {
            return groupId;
        }
        char sep = PermScopeRowSource.FIELD_SEP;
        return groupId + sep + start + sep + end + sep + rsn;
    }

    /** 역할·그룹 행 한 줄 = US 종류 US 값… — 맨 앞 US 로 연결·퍼미션 줄과 겹치지 않는다. */
    static String masterLine(String kind, String... values) {
        char sep = PermScopeRowSource.FIELD_SEP;
        return sep + kind + sep + String.join(String.valueOf(sep), values);
    }

    static <T> List<List<T>> chunks(List<T> all) {
        List<List<T>> out = new ArrayList<>();
        for (int i = 0; i < all.size(); i += CHUNK) {
            out.add(all.subList(i, Math.min(all.size(), i + CHUNK)));
        }
        return out;
    }

    /** 드라이버가 문자열이 아닌 형을 줘도 문자열로 바꾼다. null = 빈 문자열. */
    private static String str(Object o) {
        return o == null ? "" : o.toString();
    }
}
