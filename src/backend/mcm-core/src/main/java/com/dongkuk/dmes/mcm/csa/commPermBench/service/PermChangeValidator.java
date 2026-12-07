/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: 초안 변경 검사 — 구조(V-004)·중복(V-008)·SYSADMIN(V-003·V-009)·새 ID 중복·역할·그룹 값·소속 기간·빈 BTN(V-001)·오브젝트 허용 값(V-002). saveDraft(b2)·apply(b4) 공용
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermChangeLookup.ObjAllowed;
import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermChangeLookup.Target;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermResolver;
import com.dongkuk.dmes.mcm.security.perm.PermTokens;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 오류 = {@link BusinessException} 메시지 {@code CODE: 상세}.
 * <ul>
 *   <li>{@link #parse}: 요청 행 → {@link PermChange}(V-004 구조·정리). {@code PERM_BAD_VALUE}</li>
 *   <li>{@link #check(List, Mode)}: 변경 목록 검사. 순서 = V-008 중복(PERM_BAD_VALUE) → (APPLY 만) XV-003 대상 없음(NOT_FOUND)
 *       → V-003·V-009 SYSADMIN(PERM_FORBIDDEN) → 새 역할·그룹 ID 중복(PERM_DUP_ID) → 역할·그룹 값(PERM_BAD_VALUE)
 *       → 소속 기간(PERM_PERIOD) → V-001 빈 BTN(PERM_EMPTY_BTN) → V-002 허용 값 밖(PERM_NOT_IN_OBJ).
 *       APPLY 의 XV-003 은 같은 요청의 ROLE ADD·ROLEGROUP ADD 키를 「있음」으로 본다(ROLE UPD·ROLEGROUP UPD 대상은 DB 에 있어야 한다).</li>
 *   <li>{@link #validate} = parse + check(SAVE) — saveDraft 용.</li>
 * </ul>
 *
 * <p><b>b4(apply) 계약</b>: 저장된 초안을 {@code PermDraftService.parseChanges} 로 읽어 {@code check(changes, Mode.APPLY)} 를 부른다.
 * 기능설계서 검증 순서(V-004 → V-008 → XV-003 → V-003 → V-009 → V-001 → V-002)와 같다. 두 모드의 차이는 하나다 —
 * 대상(사람·그룹·역할·오브젝트)이 DB 에 없을 때 SAVE 는 오브젝트만 {@code PERM_BAD_VALUE}(ROLE_OBJ ADD·UPD 의 값 검사에 필요해서),
 * APPLY 는 모두 {@code NOT_FOUND: 변경 대상이 없습니다: {키}}(키 = {@code user:ID}·{@code group:ID}·{@code role:ID}·{@code object:ID}, 정렬 순서 첫 건).
 * 이미 있는 ADD·없는 DEL 은 오류가 아니다(no-op). DEL 은 지울 것이 사라져도 되므로 존재 확인을 하지 않는다 —
 * 단 ROLE_OBJ DEL 의 역할은 존재해야 한다(키 1 은 항상 확인).
 * 오류 코드 {@code NOT_FOUND} 는 ErrorCode 에 404 항목이 없어 {@code INVALID_VALUE}(400)로 던지고 메시지 앞 코드로 구분한다.
 */
@Component
public class PermChangeValidator {

    /** 검사 모드. */
    public enum Mode { SAVE, APPLY }

    static final String NOT_FOUND = "NOT_FOUND";
    static final String BAD_VALUE = "PERM_BAD_VALUE";
    static final String FORBIDDEN = "PERM_FORBIDDEN";
    static final String EMPTY_BTN = "PERM_EMPTY_BTN";
    static final String NOT_IN_OBJ = "PERM_NOT_IN_OBJ";

    static final String DUP_ID = "PERM_DUP_ID";
    static final String PERIOD = "PERM_PERIOD";

    /** 새 역할 목적(ROLE_DESC) 최소 글자 수(D6). */
    static final int DESC_MIN = 10;
    // 칸 길이(V1 baseline, char 단위)
    private static final int ID_MAX = 30;
    private static final int NM_MAX = 100;
    private static final int DESC_MAX = 300;

    private static final Set<String> TPS = Set.of(PermChange.USER_GRP, PermChange.GRP_ROLE, PermChange.ROLE_OBJ,
            PermChange.ROLE, PermChange.ROLEGROUP, PermChange.DEPT_GRP, PermChange.USER_TEAM);
    private static final Set<String> OPS = Set.of(PermChange.ADD, PermChange.DEL, PermChange.UPD);

    private static final Pattern DATE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");

    /** 「바로 끝내기」 종료일 사유를 소속 줄 RSN 에 넣을 때 붙이는 머리. RSN 칸 300자 안에 들게 사유 길이를 줄인다. */
    public static final String TEAM_END_RSN_PREFIX = "바로 끝내기: ";
    /** 팀 소속 시각 판정 시계(4단계 A7). */
    private static final java.time.ZoneId KST = java.time.ZoneId.of("Asia/Seoul");

    private final PermChangeLookup lookup;
    private final PermTeamLookup teams;

    /** 팀 자료 없는 구성(기존 시험용) — 팀 검사는 {@link PermTeamLookup#NONE} 으로 한다. */
    public PermChangeValidator(PermChangeLookup lookup) {
        this(lookup, PermTeamLookup.NONE);
    }

    @org.springframework.beans.factory.annotation.Autowired
    public PermChangeValidator(PermChangeLookup lookup, PermTeamLookup teams) {
        this.lookup = lookup;
        this.teams = teams;
    }

    public List<PermChange> validate(List<Map<String, Object>> rows) {
        List<PermChange> changes = parse(rows);
        check(changes, Mode.SAVE);
        return changes;
    }

    /**
     * 요청 행 → PermChange. TP·OP 는 trim·대문자, 요청 행 키는 대소문자 무시. ROLE_OBJ ADD·UPD 의 BTN·POPUP 은 쉼표 목록을
     * {@link PermTokens} 로 정리하고, 링크 변경과 ROLE_OBJ DEL 의 BTN·POPUP 은 버린다. ROLE_OBJ ADD·UPD 의 AI_PERM 은
     * attrs {@code aiPerm} 으로 싣는다({@link #aiAttrs} — 줄 밖 값은 버림).
     * 허용 OP = USER_GRP ADD·DEL·UPD, GRP_ROLE ADD·DEL, ROLE_OBJ 전부, ROLE ADD·UPD, ROLEGROUP ADD·UPD.
     * ROLE·ROLEGROUP 은 KEY2 가 비어야 하고 나머지는 채워야 한다. 평평한 칸은 {@link #attrs} 가 모은다.
     */
    public static List<PermChange> parse(List<Map<String, Object>> rows) {
        List<PermChange> out = new ArrayList<>();
        if (rows == null) {
            return out;
        }
        int line = 0;
        for (Map<String, Object> raw : rows) {
            line++;
            if (raw == null) {
                throw bad(line, "빈 행");
            }
            Map<String, Object> r = upperKeys(raw);
            String tp = text(r.get("TP")).toUpperCase(Locale.ROOT);
            String op = text(r.get("OP")).toUpperCase(Locale.ROOT);
            String key1 = text(r.get("KEY1"));
            String key2 = text(r.get("KEY2"));
            if (!TPS.contains(tp)) {
                throw bad(line, "TP 는 USER_GRP, GRP_ROLE, ROLE_OBJ, ROLE, ROLEGROUP, DEPT_GRP, USER_TEAM 중 하나여야 합니다 (" + tp + ")");
            }
            if (!OPS.contains(op)) {
                throw bad(line, "OP 는 ADD, DEL, UPD 중 하나여야 합니다 (" + op + ")");
            }
            // KEY2 가 비는 종류 — 역할 · 그룹 정보, 팀 소속 줄(KEY1 = USER_TEAM_ID)
            boolean master = PermChange.ROLE.equals(tp) || PermChange.ROLEGROUP.equals(tp) || PermChange.USER_TEAM.equals(tp);
            if (key1.isEmpty() || (!master && key2.isEmpty())) {
                throw bad(line, "KEY1, KEY2 는 비어 있을 수 없습니다");
            }
            if (master && !key2.isEmpty()) {
                throw bad(line, tp + " 의 KEY2 는 비어 있어야 합니다");
            }
            if ((PermChange.GRP_ROLE.equals(tp) || PermChange.DEPT_GRP.equals(tp)) && PermChange.UPD.equals(op)) {
                throw bad(line, tp + " 는 ADD, DEL 만 쓸 수 있습니다");
            }
            if (PermChange.ROLE.equals(tp) && PermChange.DEL.equals(op)) {
                throw bad(line, tp + " 는 ADD, UPD 만 쓸 수 있습니다");
            }
            if (PermChange.ROLEGROUP.equals(tp) && PermChange.DEL.equals(op)) {
                throw bad(line, tp + " 는 ADD, UPD 만 쓸 수 있습니다");
            }
            if (PermChange.USER_TEAM.equals(tp) && !PermChange.UPD.equals(op)) {
                throw bad(line, tp + " 는 UPD 만 쓸 수 있습니다");
            }
            if (!PermChange.ROLE_OBJ.equals(tp)) {
                out.add(new PermChange(tp, key1, key2, op, null, null, attrs(tp, op, r)));
            } else if (PermChange.DEL.equals(op)) {
                out.add(PermChange.roleObj(key1, key2, op, null, null));
            } else {
                List<String> btn = PermTokens.parse(text(r.get("BTN_PERM")));
                List<String> popup = PermTokens.parse(text(r.get("POPUP_PERM")));
                out.add(new PermChange(tp, key1, key2, op, PermTokens.join(btn), PermTokens.join(popup), aiAttrs(r, btn, popup)));
            }
        }
        return out;
    }

    /**
     * 요청 행의 평평한 칸 → attrs(camelCase). 그 TP·OP 가 쓰는 칸만 읽는다. 없는 칸·null = 보내지 않음.
     * 빈 글은 버리되, 빈 글에 뜻이 있는 칸은 남긴다 — USER_GRP UPD endDate(상시로 되돌림),
     * ROLE UPD exceptRsn(지움)·roleNm·roleDesc(값 검사에서 거절), ROLEGROUP UPD roleGroupNm·roleGroupDesc(값 검사에서 거절).
     */
    private static Map<String, String> attrs(String tp, String op, Map<String, Object> r) {
        boolean upd = PermChange.UPD.equals(op);
        Map<String, String> out = new LinkedHashMap<>();
        switch (tp) {
            case PermChange.ROLE -> {
                put(out, r, "ROLE_NM", "roleNm", upd);
                put(out, r, "ROLE_DESC", "roleDesc", upd);
                put(out, r, "ROLE_KIND_TP", "roleKindTp", false);
                put(out, r, "EXCEPT_RSN", "exceptRsn", upd);
                if (upd) {
                    put(out, r, "USE_TP", "useTp", false);
                    put(out, r, "RETIRE_TP", "retireTp", false);
                    put(out, r, "INTO_ROLE_IDS", "intoRoleIds", false);
                }
            }
            case PermChange.ROLEGROUP -> {
                put(out, r, "ROLE_GROUP_NM", "roleGroupNm", upd);
                put(out, r, "ROLE_GROUP_DESC", "roleGroupDesc", upd);
                if (upd) {
                    put(out, r, "USE_TP", "useTp", false);
                }
            }
            case PermChange.USER_TEAM -> {
                put(out, r, "END_DATE", "endDate", false);
                put(out, r, "PERIOD_RSN", "periodRsn", false);
            }
            case PermChange.USER_GRP -> {
                if (!PermChange.DEL.equals(op)) {
                    if (!upd) {
                        put(out, r, "START_DATE", "startDate", false);
                    }
                    put(out, r, "END_DATE", "endDate", upd);
                    put(out, r, "PERIOD_RSN", "periodRsn", false);
                }
            }
            default -> { }
        }
        return out;
    }

    /**
     * ROLE_OBJ ADD·UPD 의 AI 권한(D48) — 칸 {@code AI_PERM}. 없거나 null = attrs 없음(처음 값 BTN ∪ POPUP),
     * 빈 글 = 없음(""), 그 밖 = 그 줄의 BTN ∪ POPUP 밖 값을 버린 목록. 밖 값은 오류가 아니다(버튼을 끄면 AI 도 꺼진다).
     */
    private static Map<String, String> aiAttrs(Map<String, Object> r, List<String> btn, List<String> popup) {
        Object raw = r.get("AI_PERM");
        if (raw == null) {
            return Map.of();
        }
        return Map.of(PermChange.ATTR_AI_PERM,
                PermTokens.join(PermAiRules.keepWithin(PermTokens.parse(text(raw)), btn, popup)));
    }

    private static void put(Map<String, String> out, Map<String, Object> r, String column, String key, boolean keepBlank) {
        Object raw = r.get(column);
        if (raw == null) {
            return;
        }
        String value = text(raw);
        if (keepBlank || !value.isEmpty()) {
            out.put(key, value);
        }
    }

    /** 변경 목록 검사(이미 정리된 PermChange). */
    public void check(List<PermChange> changes, Mode mode) {
        if (changes == null || changes.isEmpty()) {
            return;
        }
        checkDuplicates(changes);
        if (mode == Mode.APPLY) {
            checkTargetsExist(changes);
        }
        checkSysadmin(changes);
        checkSysadminPeriod(changes);
        checkSysadminGrantToDatedGroup(changes);
        checkTeamStd(changes);
        checkNewIds(changes);
        checkMasterValues(changes);
        checkPeriods(changes);
        checkUserTeams(changes, mode);
        checkRoleObjValues(changes);
    }

    // ── 팀(4단계 계약 §3.5) ──

    /**
     * 팀 표준 검사. ① DEPT_GRP ADD 그룹은 사용 중이어야 한다(PERM_BAD_VALUE). ② 민감한 그룹(SYSADMIN 역할 · SYSADMIN 전용 오브젝트
     * 역할이 든 그룹, DB ∪ 이 요청의 GRP_ROLE ADD)은 팀 표준에 넣을 수 없다. ③ 거꾸로 팀 표준에 쓰인 그룹(DB ∪ 이 요청의 DEPT_GRP ADD)에
     * 민감한 역할을 GRP_ROLE ADD 할 수 없다. ④ 팀 표준에 쓰인 그룹의 역할에는 SYSADMIN 전용 오브젝트 퍼미션을 ROLE_OBJ ADD·UPD 할 수 없다.
     * ②·③ 의 「민감한 역할」 에는 이 요청이 그런 퍼미션을 주는 역할도 넣는다. ②·③·④ = {@code PERM_TEAM_STD_SENSITIVE}
     * (SysadminGuard.requireTeamStdAllowed 와 같은 문구). 같은 요청의 DEL 은 빼지 않는다(보수적).
     */
    private void checkTeamStd(List<PermChange> changes) {
        Set<String> stdAdds = new LinkedHashSet<>();
        Set<String> grantGroups = new LinkedHashSet<>();
        Set<String> objGrantRoles = new LinkedHashSet<>(); // 이 요청이 SYSADMIN 전용 오브젝트 퍼미션을 주는 역할
        for (PermChange c : changes) {
            if (PermChange.ROLE_OBJ.equals(c.tp()) && !PermChange.DEL.equals(c.op())
                    && SysadminGuard.isSysadminOnlyObject(c.key2())) {
                objGrantRoles.add(c.key1());
            }
            if (PermChange.DEPT_GRP.equals(c.tp()) && PermChange.ADD.equals(c.op())) {
                stdAdds.add(c.key2());
            }
            if (PermChange.GRP_ROLE.equals(c.tp()) && PermChange.ADD.equals(c.op())) {
                grantGroups.add(c.key1());
            }
        }
        if (stdAdds.isEmpty() && grantGroups.isEmpty() && objGrantRoles.isEmpty()) {
            return;
        }
        Set<String> objRoles = new java.util.TreeSet<>(String.CASE_INSENSITIVE_ORDER);
        objRoles.addAll(lookup.rolesWithSysadminOnlyObjects());
        objRoles.addAll(objGrantRoles);
        if (!stdAdds.isEmpty()) {
            Set<String> used = teams.usedGroups(stdAdds);
            for (String g : stdAdds) {
                require(used.contains(g), "group:" + g, "useTp");
            }
            Map<String, Set<String>> roles = lookup.rolesOfGroups(stdAdds);
            Set<String> bad = new java.util.TreeSet<>();
            for (String g : stdAdds) {
                Set<String> rs = new HashSet<>(roles.getOrDefault(g, Set.of()));
                for (PermChange c : changes) {
                    if (PermChange.GRP_ROLE.equals(c.tp()) && PermChange.ADD.equals(c.op()) && g.equals(c.key1())) {
                        rs.add(c.key2());
                    }
                }
                if (SysadminGuard.isSensitiveGroup(rs, objRoles)) {
                    bad.add(g);
                }
            }
            if (!bad.isEmpty()) {
                throw teamStdSensitive(bad);
            }
        }
        Set<String> sensitiveGrants = new LinkedHashSet<>();
        for (PermChange c : changes) {
            if (PermChange.GRP_ROLE.equals(c.tp()) && PermChange.ADD.equals(c.op())
                    && SysadminGuard.isSensitiveRole(c.key2(), objRoles)) {
                sensitiveGrants.add(c.key1());
            }
        }
        Set<String> inStd = new java.util.TreeSet<>();
        if (!sensitiveGrants.isEmpty()) {
            inStd.addAll(teams.groupsInTeamStd(sensitiveGrants));
            for (String g : sensitiveGrants) {
                if (stdAdds.contains(g)) {
                    inStd.add(g);
                }
            }
        }
        if (!objGrantRoles.isEmpty()) {
            inStd.addAll(teams.teamStdGroupsOfRoles(objGrantRoles));
        }
        if (!inStd.isEmpty()) {
            throw teamStdSensitive(inStd);
        }
    }

    private static BusinessException teamStdSensitive(Set<String> groups) {
        return new BusinessException(ErrorCode.BUSINESS_ERROR, SysadminGuard.PERM_TEAM_STD_SENSITIVE + ": "
                + SysadminGuard.TEAM_STD_SENSITIVE_MSG + " (" + String.join(", ", new java.util.TreeSet<>(groups)) + ")");
    }

    /**
     * USER_TEAM UPD(「바로 끝내기」): 줄이 있어야 하고(APPLY = NOT_FOUND, SAVE = PERM_BAD_VALUE) TEAM_TP = PREV(PERM_BAD_VALUE),
     * endDate 필수 · 형식 · 오늘(KST) - 1일 ≤ 새 종료일 ≤ 지금 종료일, periodRsn 필수(PERM_PERIOD).
     */
    private void checkUserTeams(List<PermChange> changes, Mode mode) {
        List<PermChange> ups = changes.stream().filter(c -> PermChange.USER_TEAM.equals(c.tp())).toList();
        if (ups.isEmpty()) {
            return;
        }
        LocalDate today = LocalDate.now(KST);
        int rsnMax = DESC_MAX - TEAM_END_RSN_PREFIX.length();
        for (PermChange c : ups) {
            String target = "team:" + c.key1();
            LocalDate end = date(c.attr("endDate"), target);
            String reason = c.attr("periodRsn");
            period(end != null, target);
            period(reason != null && !reason.isEmpty() && fits(reason, rsnMax), target);
            period(!end.isBefore(today.minusDays(1)), target);
        }
        Set<String> ids = new LinkedHashSet<>();
        ups.forEach(c -> ids.add(c.key1()));
        Map<String, PermTeamLookup.TeamRow> rows = teams.userTeams(ids);
        for (PermChange c : ups) {
            String target = "team:" + c.key1();
            PermTeamLookup.TeamRow row = rows.get(c.key1());
            if (row == null) {
                if (mode == Mode.APPLY) {
                    throw new BusinessException(ErrorCode.INVALID_VALUE, NOT_FOUND + ": 변경 대상이 없습니다: " + target);
                }
                throw new BusinessException(ErrorCode.INVALID_VALUE, BAD_VALUE + ": " + target + " 없는 소속 줄입니다");
            }
            require("PREV".equals(row.teamTp()), target, "teamTp");
            LocalDate end = LocalDate.parse(c.attr("endDate"));
            period(row.end() == null || !end.isAfter(row.end().toLocalDate()), target);
        }
    }

    // 시스템관리자 역할을 가진 그룹(이 요청의 GRP_ROLE 을 반영한 뒤)의 소속에는 기간(시작일·종료일)을 둘 수 없다 — 시스템관리자 본인도.
    // 미래 시작일이나 종료일 때문에 관리자가 없는 때가 생길 수 있는데, 적용 때의 「마지막 관리자」 검사는 그때를 보지 못한다.
    private void checkSysadminPeriod(List<PermChange> changes) {
        List<PermChange> dated = changes.stream()
                .filter(c -> PermChange.USER_GRP.equals(c.tp()) && !PermChange.DEL.equals(c.op())
                        && (filled(c.attr("startDate"), 1, Integer.MAX_VALUE) || filled(c.attr("endDate"), 1, Integer.MAX_VALUE)))
                .toList();
        if (dated.isEmpty()) {
            return;
        }
        Set<String> groups = new LinkedHashSet<>();
        dated.forEach(c -> groups.add(c.key2()));
        Map<String, Set<String>> current = lookup.rolesOfGroups(groups);
        for (PermChange c : dated) {
            Set<String> roles = new HashSet<>(current.getOrDefault(c.key2(), Set.of()));
            for (PermChange link : changes) {
                if (PermChange.GRP_ROLE.equals(link.tp()) && link.key1().equals(c.key2())) {
                    if (PermChange.DEL.equals(link.op())) {
                        roles.remove(link.key2());
                    } else {
                        roles.add(link.key2());
                    }
                }
            }
            if (roles.stream().anyMatch(SysadminGuard::isSysadminRoleId)) {
                throw new BusinessException(ErrorCode.ACCESS_DENIED, FORBIDDEN + ": user:" + c.key1() + ",group:" + c.key2()
                        + " 시스템관리자 소속은 기한을 둘 수 없습니다");
            }
        }
    }

    // 위와 반대 방향: 기한 있는 소속이 이미 있는 그룹에는 SYSADMIN 역할을 붙일 수 없다. 「있음」 = DB 소속에 이 요청의
    // USER_GRP 를 반영한 뒤(DEL = 없어짐, ADD = 기간을 덮어씀, UPD = 종료일만 바꿈). 끝난 소속도 줄이 남아 있으면 센다.
    private void checkSysadminGrantToDatedGroup(List<PermChange> changes) {
        Set<String> groups = new LinkedHashSet<>();
        for (PermChange c : changes) {
            if (PermChange.GRP_ROLE.equals(c.tp()) && PermChange.ADD.equals(c.op())
                    && SysadminGuard.isSysadminRoleId(c.key2())) {
                groups.add(c.key1());
            }
        }
        if (groups.isEmpty()) {
            return;
        }
        List<PermChangeLookup.DatedMember> current = lookup.datedMembers(groups);
        for (String group : groups) {
            Map<String, PermChangeLookup.DatedMember> members = new LinkedHashMap<>();
            for (PermChangeLookup.DatedMember m : current) {
                if (group.equals(m.roleGroupId())) {
                    members.put(m.userId(), m);
                }
            }
            for (PermChange c : changes) {
                if (!PermChange.USER_GRP.equals(c.tp()) || !group.equals(c.key2())) {
                    continue;
                }
                PermChangeLookup.DatedMember old = members.remove(c.key1());
                if (PermChange.DEL.equals(c.op())) {
                    continue;
                }
                boolean start = PermChange.UPD.equals(c.op())
                        ? old != null && old.hasStart()
                        : filled(c.attr("startDate"), 1, Integer.MAX_VALUE);
                boolean end = filled(c.attr("endDate"), 1, Integer.MAX_VALUE);
                if (start || end) {
                    members.put(c.key1(), new PermChangeLookup.DatedMember(c.key1(), group, start, end));
                }
            }
            if (!members.isEmpty()) {
                throw new BusinessException(ErrorCode.ACCESS_DENIED,
                        FORBIDDEN + ": group:" + group + " 기한 있는 소속이 있는 그룹에는 시스템관리자 역할을 줄 수 없습니다");
            }
        }
    }

    // 새 역할·그룹 ID 가 DB 나 같은 요청에 대소문자만 달라도 있으면 거절
    private void checkNewIds(List<PermChange> changes) {
        checkNewIds(changes, PermChange.ROLE, Target.ROLE, "role:");
        checkNewIds(changes, PermChange.ROLEGROUP, Target.GROUP, "group:");
    }

    private void checkNewIds(List<PermChange> changes, String tp, Target kind, String prefix) {
        List<String> ids = changes.stream()
                .filter(c -> tp.equals(c.tp()) && PermChange.ADD.equals(c.op()))
                .map(PermChange::key1)
                .toList();
        if (ids.isEmpty()) {
            return;
        }
        Set<String> taken = lookup.takenIds(kind, ids);
        Set<String> seen = new HashSet<>();
        for (String id : ids) {
            if (!seen.add(id.toUpperCase(Locale.ROOT)) || taken.contains(id)) {
                throw new BusinessException(ErrorCode.INVALID_VALUE, DUP_ID + ": " + prefix + id);
            }
        }
    }

    // D6 목적·이름·종류·ID 규칙·칸 길이
    private static void checkMasterValues(List<PermChange> changes) {
        for (PermChange c : changes) {
            boolean add = PermChange.ADD.equals(c.op());
            if (PermChange.ROLE.equals(c.tp())) {
                String target = "role:" + c.key1();
                if (add) {
                    require(c.key1().codePointCount(0, c.key1().length()) <= ID_MAX, target, "roleId");
                } else {
                    require(!c.attrs().isEmpty(), target, "attrs");
                }
                if (add || c.attr("roleNm") != null) {
                    require(filled(c.attr("roleNm"), 1, NM_MAX), target, "roleNm");
                }
                if (add || c.attr("roleDesc") != null) {
                    require(filled(c.attr("roleDesc"), DESC_MIN, DESC_MAX), target, "roleDesc");
                }
                require(oneOf(c.attr("roleKindTp"), "B", "A"), target, "roleKindTp");
                require(oneOf(c.attr("useTp"), "Y", "N"), target, "useTp");
                require(fits(c.attr("exceptRsn"), DESC_MAX), target, "exceptRsn");
                require(retireOk(c), target, "retireTp");
            } else if (PermChange.ROLEGROUP.equals(c.tp())) {
                // ADD = 이름 필수·설명 선택. UPD = 보낸 칸만(ROLE UPD 와 같다) — 이름·설명 빈 글은 거절, useTp 는 Y·N
                String target = "group:" + c.key1();
                if (add) {
                    require(c.key1().codePointCount(0, c.key1().length()) <= ID_MAX, target, "roleGroupId");
                    require(filled(c.attr("roleGroupNm"), 1, NM_MAX), target, "roleGroupNm");
                    require(fits(c.attr("roleGroupDesc"), DESC_MAX), target, "roleGroupDesc");
                } else {
                    require(!c.attrs().isEmpty(), target, "attrs");
                    if (c.attr("roleGroupNm") != null) {
                        require(filled(c.attr("roleGroupNm"), 1, NM_MAX), target, "roleGroupNm");
                    }
                    if (c.attr("roleGroupDesc") != null) {
                        require(filled(c.attr("roleGroupDesc"), 1, DESC_MAX), target, "roleGroupDesc");
                    }
                    require(oneOf(c.attr("useTp"), "Y", "N"), target, "useTp");
                }
            }
        }
    }

    /** retireTp 가 있으면 ROLE UPD·MERGE|SPLIT·useTp=N·intoRoleIds 1개 이상(자기 자신 없음). 없으면 통과. */
    private static boolean retireOk(PermChange c) {
        String tp = c.attr("retireTp");
        if (tp == null) {
            return true;
        }
        List<String> into = intoRoleIds(c);
        return PermChange.UPD.equals(c.op())
                && (PermChange.RETIRE_MERGE.equals(tp) || PermChange.RETIRE_SPLIT.equals(tp))
                && "N".equals(c.attr("useTp")) && !into.isEmpty() && !into.contains(c.key1());
    }

    /** attrs intoRoleIds 를 trim 한 목록(빈 마디 제외). apply 잠금 키·이력 값도 쓴다. */
    static List<String> intoRoleIds(PermChange c) {
        String csv = c.attr("intoRoleIds");
        if (csv == null) {
            return List.of();
        }
        return Arrays.stream(csv.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    private static void require(boolean ok, String target, String field) {
        if (!ok) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, BAD_VALUE + ": " + target + " " + field);
        }
    }

    private static boolean filled(String value, int min, int max) {
        return value != null && value.codePointCount(0, value.length()) >= min && fits(value, max);
    }

    private static boolean fits(String value, int max) {
        return value == null || value.codePointCount(0, value.length()) <= max;
    }

    private static boolean oneOf(String value, String a, String b) {
        return value == null || a.equals(value) || b.equals(value);
    }

    // D26 ⑦ 소속 기간: 종료일 = 오늘 ~ +MAX_PERIOD_MONTHS, 종료일을 두거나 바꾸면 사유 필수
    private static void checkPeriods(List<PermChange> changes) {
        LocalDate today = LocalDate.now();
        LocalDate max = today.plusMonths(PermChange.MAX_PERIOD_MONTHS);
        for (PermChange c : changes) {
            if (!PermChange.USER_GRP.equals(c.tp()) || PermChange.DEL.equals(c.op())) {
                continue;
            }
            String target = "user:" + c.key1() + ",group:" + c.key2();
            boolean upd = PermChange.UPD.equals(c.op());
            String endText = c.attr("endDate");
            // UPD 의 endDate 없음 = 빈 글 = 상시로 되돌림(그래프 계산과 같은 뜻). 형식이 틀리면 그래프가 「제한 없음」으로 보므로 두 모드 모두 거절
            LocalDate start = date(c.attr("startDate"), target);
            LocalDate end = date(endText, target);
            String reason = c.attr("periodRsn");
            period(!(upd || end != null) || (reason != null && !reason.isEmpty()), target);
            period(fits(reason, DESC_MAX), target);
            if (end != null) {
                period(!end.isBefore(today) && !end.isAfter(max), target);
                period(start == null || !start.isAfter(end), target);
            }
        }
    }

    private static LocalDate date(String value, String target) {
        if (value == null || value.isEmpty()) {
            return null;
        }
        period(DATE.matcher(value).matches(), target); // LocalDate.parse 는 +10000 년 같은 표기도 받는다
        try {
            return LocalDate.parse(value);
        } catch (DateTimeParseException e) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, PERIOD + ": " + target);
        }
    }

    private static void period(boolean ok, String target) {
        if (!ok) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, PERIOD + ": " + target);
        }
    }

    // V-008
    private static void checkDuplicates(List<PermChange> changes) {
        Set<String> seen = new HashSet<>();
        for (PermChange c : changes) {
            if (!seen.add(c.tp() + "|" + c.key1() + "|" + c.key2())) {
                throw new BusinessException(ErrorCode.INVALID_VALUE,
                        BAD_VALUE + ": 같은 변경이 두 번 들어 있습니다 (" + c.tp() + "/" + c.key1() + "/" + c.key2() + ")");
            }
        }
    }

    // XV-003 (APPLY)
    private void checkTargetsExist(List<PermChange> changes) {
        Set<String> users = new LinkedHashSet<>();
        Set<String> groups = new LinkedHashSet<>();
        Set<String> roles = new LinkedHashSet<>();
        Set<String> objects = new LinkedHashSet<>();
        Set<String> depts = new LinkedHashSet<>();
        Set<String> newRoles = new HashSet<>();
        Set<String> newGroups = new HashSet<>();
        for (PermChange c : changes) {
            boolean del = PermChange.DEL.equals(c.op());
            switch (c.tp()) {
                case PermChange.ROLE -> {
                    if (PermChange.ADD.equals(c.op())) {
                        newRoles.add(c.key1());
                    } else {
                        roles.add(c.key1());
                    }
                }
                case PermChange.ROLEGROUP -> {
                    if (PermChange.ADD.equals(c.op())) {
                        newGroups.add(c.key1());
                    } else {
                        groups.add(c.key1());
                    }
                }
                case PermChange.USER_GRP -> {
                    if (!del) {
                        users.add(c.key1());
                        groups.add(c.key2());
                    }
                }
                case PermChange.GRP_ROLE -> {
                    if (!del) {
                        groups.add(c.key1());
                        roles.add(c.key2());
                    }
                }
                case PermChange.ROLE_OBJ -> {
                    roles.add(c.key1());
                    if (!del) {
                        objects.add(c.key2());
                    }
                }
                case PermChange.DEPT_GRP -> {
                    depts.add(c.key1());
                    if (!del) {
                        groups.add(c.key2());
                    }
                }
                default -> { }
            }
        }
        // 같은 요청이 만드는 역할·그룹은 DB 에 없어도 있는 것으로 본다
        groups.removeAll(newGroups);
        roles.removeAll(newRoles);
        List<String> missing = new ArrayList<>();
        missing(missing, "user:", users, lookup.existing(Target.USER, users));
        missing(missing, "group:", groups, lookup.existing(Target.GROUP, groups));
        missing(missing, "role:", roles, lookup.existing(Target.ROLE, roles));
        missing(missing, "object:", objects, objects.isEmpty() ? Set.of() : lookup.objectAllowed(objects).keySet());
        missing(missing, "dept:", depts, depts.isEmpty() ? Set.of() : teams.existingDepts(depts));
        if (!missing.isEmpty()) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, NOT_FOUND + ": 변경 대상이 없습니다: " + missing.get(0));
        }
    }

    private static void missing(List<String> out, String prefix, Set<String> wanted, Set<String> found) {
        for (String id : wanted) {
            if (!found.contains(id)) {
                out.add(prefix + id);
            }
        }
    }

    // V-003 · V-009
    private void checkSysadmin(List<PermChange> changes) {
        // 이 요청이 SYSADMIN 을 그룹에 붙이는 경우도 「SYSADMIN 을 가진 그룹」으로 본다(보수적 — DEL 은 빼지 않는다)
        // m19 — SYSADMIN 전용 오브젝트(dbViewer 등) 퍼미션을 가진 역할도 SYSADMIN 과 같이 다룬다(민감한 역할).
        boolean anyLink = false;
        for (PermChange c : changes) {
            if (PermChange.GRP_ROLE.equals(c.tp()) || PermChange.USER_GRP.equals(c.tp())
                    || ((PermChange.ROLE.equals(c.tp()) || PermChange.ROLEGROUP.equals(c.tp()))
                    && PermChange.UPD.equals(c.op()))) anyLink = true;
        }
        Set<String> objRoles = anyLink ? lookup.rolesWithSysadminOnlyObjects() : Set.of();
        java.util.function.Predicate<String> sensitiveRole = r -> isSysadmin(r) || (r != null && objRoles.contains(r));
        // 같은 요청이 SYSADMIN 전용 오브젝트를 주는 역할 — 아직 DB 에 없어도 정보 변경은 막는다
        Set<String> becomingSensitive = new HashSet<>();
        for (PermChange c : changes) {
            if (PermChange.ROLE_OBJ.equals(c.tp()) && !PermChange.DEL.equals(c.op())
                    && SysadminGuard.isSysadminOnlyObject(c.key2())) {
                becomingSensitive.add(c.key1());
            }
        }
        Set<String> groupsWithSysadmin = new HashSet<>();
        // ROLEGROUP UPD 의 「사용 안 함」 거절용 — SYSADMIN 역할(별칭 포함) 자체가 든 그룹(DB ∪ 이 요청의 GRP_ROLE ADD, DEL 은 빼지 않는다)
        Set<String> groupsWithSysadminRole = new HashSet<>();
        List<String> userGrpGroups = new ArrayList<>();
        for (PermChange c : changes) {
            if (PermChange.GRP_ROLE.equals(c.tp()) && sensitiveRole.test(c.key2()) && PermChange.ADD.equals(c.op())) {
                groupsWithSysadmin.add(c.key1());
                if (SysadminGuard.isSysadminRoleId(c.key2())) {
                    groupsWithSysadminRole.add(c.key1());
                }
            }
            if (PermChange.USER_GRP.equals(c.tp())) {
                userGrpGroups.add(c.key2());
            }
            if (PermChange.ROLEGROUP.equals(c.tp()) && PermChange.UPD.equals(c.op())) {
                userGrpGroups.add(c.key1());
            }
        }
        Set<String> toLookup = new LinkedHashSet<>(userGrpGroups);
        toLookup.removeAll(groupsWithSysadminRole);
        if (!toLookup.isEmpty()) {
            lookup.rolesOfGroups(toLookup).forEach((g, roles) -> {
                if (roles != null && roles.stream().anyMatch(sensitiveRole)) {
                    groupsWithSysadmin.add(g);
                }
                if (roles != null && roles.stream().anyMatch(SysadminGuard::isSysadminRoleId)) {
                    groupsWithSysadminRole.add(g);
                }
            });
        }

        Boolean sysadminUser = null;
        for (PermChange c : changes) {
            boolean involves;
            String who;
            switch (c.tp()) {
                case PermChange.GRP_ROLE -> {
                    involves = sensitiveRole.test(c.key2());
                    who = c.key2();
                }
                case PermChange.ROLE_OBJ -> {
                    // m19 — SYSADMIN 전용 오브젝트 퍼미션을 주고 빼는 일도 SYSADMIN 만
                    involves = isSysadmin(c.key1()) || com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard.isSysadminOnlyObject(c.key2());
                    who = isSysadmin(c.key1()) ? c.key1() : c.key2();
                    if (isSysadmin(c.key1()) && !PermChange.DEL.equals(c.op())) {
                        // V-003: SYSADMIN 은 퍼미션 행이 없다(D13) — 값 편집은 누구도 못 한다
                        throw new BusinessException(ErrorCode.ACCESS_DENIED,
                                FORBIDDEN + ": " + who + " 시스템 관리자 역할의 퍼미션은 바꿀 수 없습니다");
                    }
                }
                case PermChange.USER_GRP -> {
                    involves = groupsWithSysadmin.contains(c.key2());
                    who = c.key2();
                }
                case PermChange.ROLE -> {
                    // 시스템 관리자 ID 로 새 역할 만들기, 시스템 관리자·민감 역할의 정보 변경(USE_TP 포함)은 누구도 못 한다
                    boolean upd = PermChange.UPD.equals(c.op());
                    if (SysadminGuard.isSysadminRoleId(c.key1())
                            || (upd && (objRoles.contains(c.key1()) || becomingSensitive.contains(c.key1())))) {
                        throw new BusinessException(ErrorCode.ACCESS_DENIED, FORBIDDEN + ": role:" + c.key1());
                    }
                    involves = false;
                    who = null;
                }
                case PermChange.ROLEGROUP -> {
                    // SYSADMIN 역할이 든 그룹을 「사용 안 함」으로 바꾸기는 누구도 못 한다(ROLE UPD 의 SYSADMIN 과 같다 —
                    // 사용 안 함 그룹은 역할을 주지 않는다, PermEvaluator.groupActive). 민감한 그룹의 다른 정보 변경은 SYSADMIN 만
                    boolean upd = PermChange.UPD.equals(c.op());
                    if (upd && "N".equals(c.attr("useTp")) && groupsWithSysadminRole.contains(c.key1())) {
                        throw new BusinessException(ErrorCode.ACCESS_DENIED, FORBIDDEN + ": group:" + c.key1()
                                + " 시스템관리자 역할이 든 그룹은 사용 안 함으로 바꿀 수 없습니다");
                    }
                    involves = upd && groupsWithSysadmin.contains(c.key1());
                    who = c.key1();
                }
                default -> {
                    involves = false;
                    who = null;
                }
            }
            if (!involves) {
                continue;
            }
            if (sysadminUser == null) {
                sysadminUser = lookup.currentUserIsSysadmin();
            }
            if (!sysadminUser) {
                throw new BusinessException(ErrorCode.ACCESS_DENIED,
                        FORBIDDEN + ": " + who + " 시스템 관리자 권한이 걸린 변경은 시스템 관리자만 할 수 있습니다");
            }
        }
    }

    // V-001 · V-002
    private void checkRoleObjValues(List<PermChange> changes) {
        List<PermChange> edits = new ArrayList<>();
        for (PermChange c : changes) {
            if (PermChange.ROLE_OBJ.equals(c.tp()) && !PermChange.DEL.equals(c.op())) {
                edits.add(c);
            }
        }
        if (edits.isEmpty()) {
            return;
        }
        for (PermChange c : edits) {
            if (PermTokens.parse(c.btnPerm()).isEmpty()) {
                throw new BusinessException(ErrorCode.INVALID_VALUE, EMPTY_BTN + ": " + c.key1() + "/" + c.key2());
            }
        }
        Set<String> objectIds = new LinkedHashSet<>();
        edits.forEach(c -> objectIds.add(c.key2()));
        Map<String, ObjAllowed> allowed = lookup.objectAllowed(objectIds);
        for (PermChange c : edits) {
            ObjAllowed a = allowed.get(c.key2());
            if (a == null) {
                throw new BusinessException(ErrorCode.INVALID_VALUE, BAD_VALUE + ": 없는 오브젝트입니다 (" + c.key2() + ")");
            }
            List<String> extra = new ArrayList<>(PermTokens.notIn(PermTokens.parse(c.btnPerm()), a.btnPerm()));
            extra.addAll(PermTokens.notIn(PermTokens.parse(c.popupPerm()), a.popupPerm()));
            if (!extra.isEmpty()) {
                throw new BusinessException(ErrorCode.INVALID_VALUE,
                        NOT_IN_OBJ + ": " + c.key1() + "/" + c.key2() + "/" + PermTokens.join(extra));
            }
        }
    }

    static boolean isSysadmin(String roleId) {
        return PermResolver.SYSADMIN_ROLE.equals(roleId) || ("ROLE_" + PermResolver.SYSADMIN_ROLE).equals(roleId);
    }

    private static BusinessException bad(int line, String detail) {
        return new BusinessException(ErrorCode.INVALID_VALUE,
                BAD_VALUE + ": 초안 변경 값이 올바르지 않습니다 (" + line + "번째 줄: " + detail + ")");
    }

    private static Map<String, Object> upperKeys(Map<String, Object> raw) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (Map.Entry<String, Object> e : raw.entrySet()) {
            if (e.getKey() != null) {
                m.putIfAbsent(e.getKey().toUpperCase(Locale.ROOT), e.getValue());
            }
        }
        return m;
    }

    private static String text(Object o) {
        return o == null ? "" : o.toString().trim();
    }
}
