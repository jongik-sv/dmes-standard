package com.dongkuk.dmes.mcm.security.perm;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 권한 변경 한 줄.
 *
 * <p>작성자: @jongik-sv
 * <p>작성일: 2026-11-27
 * <p>내용: 작업대 초안의 변경 단위. JSON 친화를 위해 필드는 모두 String 이다.
 * <ul>
 *   <li>USER_GRP: key1=userId, key2=groupId</li>
 *   <li>GRP_ROLE: key1=groupId, key2=roleId</li>
 *   <li>ROLE_OBJ: key1=roleId, key2=objectId, btnPerm·popupPerm = 쉼표 구분 코드, attrs aiPerm = AI 권한({@link #ATTR_AI_PERM})</li>
 *   <li>ROLE: key1=roleId, key2="", 값은 attrs(roleNm·roleDesc·roleKindTp·exceptRsn·useTp)</li>
 *   <li>ROLEGROUP: key1=groupId, key2="", 값은 attrs(roleGroupNm·roleGroupDesc, UPD 는 useTp 도). UPD 는 보낸 칸만 바꾼다</li>
 *   <li>DEPT_GRP: key1=deptCd, key2=groupId(팀 표준, ADD · DEL)</li>
 *   <li>USER_TEAM: key1=userTeamId, key2="", UPD 만 — attrs endDate(yyyy-MM-dd)</li>
 * </ul>
 * USER_GRP 의 기간은 attrs(startDate·endDate·periodRsn, yyyy-MM-dd)로 싣는다.
 *
 * <p>ROLE UPD 가 합치기·나누기로 역할을 없애면 attrs {@code retireTp}({@link #RETIRE_MERGE}·{@link #RETIRE_SPLIT})와
 * {@code intoRoleIds}(대신 들어가는 역할 ID, 쉼표 목록)를 {@code useTp=N} 과 함께 싣는다(계약 phase3 §3.3).
 */
public record PermChange(String tp, String key1, String key2, String op,
                         String btnPerm, String popupPerm, Map<String, String> attrs) {
    public static final String USER_GRP = "USER_GRP";
    public static final String GRP_ROLE = "GRP_ROLE";
    public static final String ROLE_OBJ = "ROLE_OBJ";
    public static final String ADD = "ADD";
    public static final String DEL = "DEL";
    public static final String UPD = "UPD";
    public static final String ROLE = "ROLE";
    public static final String ROLEGROUP = "ROLEGROUP";
    /** 팀 표준 줄: key1=DEPT_CD, key2=ROLE_GROUP_ID, ADD · DEL(4단계 계약 §3.5 — 적용은 E4). */
    public static final String DEPT_GRP = "DEPT_GRP";
    /** 팀 소속 줄: key1=USER_TEAM_ID, UPD 만(attrs endDate, PREV 종료일 당기기 — 적용은 E4). */
    public static final String USER_TEAM = "USER_TEAM";
    /** ROLE UPD attrs retireTp — 합치기·나누기. */
    public static final String RETIRE_MERGE = "MERGE";
    public static final String RETIRE_SPLIT = "SPLIT";
    /**
     * ROLE_OBJ ADD·UPD attrs — AI 권한(쉼표 구분 action 코드, D48). 키가 없으면 처음 값 = btnPerm ∪ popupPerm,
     * 빈 글자면 AI 는 못 누른다. 값은 그 줄의 btnPerm ∪ popupPerm 안만 남긴다.
     */
    public static final String ATTR_AI_PERM = "aiPerm";
    /** 소속 종료일을 둘 수 있는 가장 먼 개월 수(오늘 기준). */
    public static final int MAX_PERIOD_MONTHS = 3;

    /** key2 null 은 "" 로, attrs null 은 빈 맵으로 바꾼다. attrs 는 넣은 순서를 지키는 불변 사본이며 null 값은 버린다. */
    public PermChange {
        key2 = key2 == null ? "" : key2;
        if (attrs == null || attrs.isEmpty()) {
            attrs = Map.of();
        } else {
            Map<String, String> copy = new LinkedHashMap<>(attrs);
            copy.values().removeIf(v -> v == null);
            attrs = Collections.unmodifiableMap(copy);
        }
    }

    /** 기존 6칸 호출 그대로 — attrs 는 비어 있다. */
    public PermChange(String tp, String key1, String key2, String op, String btnPerm, String popupPerm) {
        this(tp, key1, key2, op, btnPerm, popupPerm, Map.of());
    }

    /** attrs 값 하나. 없으면 null. */
    public String attr(String k) {
        return attrs.get(k);
    }

    /** USER_GRP / GRP_ROLE 추가·삭제용. */
    public static PermChange link(String tp, String key1, String key2, String op) {
        return new PermChange(tp, key1, key2, op, null, null);
    }

    /** ROLE_OBJ 추가·수정·삭제용. */
    public static PermChange roleObj(String roleId, String objectId, String op, String btnPerm, String popupPerm) {
        return new PermChange(ROLE_OBJ, roleId, objectId, op, btnPerm, popupPerm);
    }
}
