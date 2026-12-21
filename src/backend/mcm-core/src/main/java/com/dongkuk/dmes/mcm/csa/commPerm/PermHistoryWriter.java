/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-15
 * 내용: 권한 이력 쓰기 — 권한 작업대 밖에서 권한을 바꾸는 저장(역할·역할 그룹·퍼미션·사용자 관리, 권한 일괄 등록, 인사 연동)이 같이 쓴다
 */
package com.dongkuk.dmes.mcm.csa.commPerm;

import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermApplyService;
import com.dongkuk.dmes.mcm.entity.SecPermHis;
import com.dongkuk.dmes.mcm.entity.SecPermHisDtl;
import com.dongkuk.dmes.mcm.entity.SecRole;
import com.dongkuk.dmes.mcm.entity.SecRoleGroup;
import com.dongkuk.dmes.mcm.entity.SecRolePerm;
import com.dongkuk.dmes.mcm.entity.SecUserMapping;
import com.dongkuk.dmes.mcm.entity.SecUserTeam;
import com.dongkuk.dmes.mcm.repository.SecPermHisDtlRepository;
import com.dongkuk.dmes.mcm.repository.SecPermHisRepository;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermTokens;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Objects;

/**
 * 권한 이력({@code TB_MCM_SEC_PERM_HIS} · {@code _DTL}) 쓰기. 권한 작업대 [이력]의 「권한 이력」 창에서 조회한다.
 * 권한 표를 쓰는 프로그램은 작업대 적용({@code PermApplyService})을 거치거나 이 클래스로 이력을 남긴다.
 *
 * <p>저장 한 번 = 머리 한 줄 + 실제로 바뀐 것마다 한 줄. 저장과 같은 트랜잭션에서 쓰므로 저장이 되돌아가면 이력도 남지 않는다.
 * 얻는·잃는 사람 수는 세지 않고 {@link #NOT_COUNTED} 로 적는다(화면은 「-」).
 */
@Component
public class PermHistoryWriter {

    /** 사람 수를 세지 않은 저장 — 0명과 구분한다. */
    public static final int NOT_COUNTED = -1;

    /** 로그인 사용자가 없는 호출(서버 안 호출)의 적용자. */
    static final String SYSTEM_USER = "SYSTEM";

    private static final ZoneId KST = ZoneId.of("Asia/Seoul");
    private static final DateTimeFormatter DATE_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private final SecPermHisRepository headers;
    private final SecPermHisDtlRepository details;
    private final SecurityIdentity identity;

    public PermHistoryWriter(SecPermHisRepository headers, SecPermHisDtlRepository details, SecurityIdentity identity) {
        this.headers = headers;
        this.details = details;
        this.identity = identity;
    }

    /** 이력 한 줄. APPLY_ID·SEQ_NO 는 {@link #write} 가 채운다. 전 값이 없으면 ADD, 뒤 값이 없으면 DEL, 그 밖은 UPD. 값이 같으면 null. */
    public static SecPermHisDtl row(String targetTp, String key1, String key2, String beforeVal, String afterVal) {
        if (Objects.equals(beforeVal, afterVal)) return null;
        return row(targetTp, key1, key2,
                beforeVal == null ? PermChange.ADD : afterVal == null ? PermChange.DEL : PermChange.UPD, beforeVal, afterVal);
    }

    /** 그룹 ↔ 역할 연결 한 줄. 값은 작업대 적용과 같다(N → Y = 연결, Y → N = 뺌). */
    public static SecPermHisDtl groupRoleRow(String roleGroupId, String roleId, boolean linked) {
        return row(PermChange.GRP_ROLE, roleGroupId, roleId, linked ? PermChange.ADD : PermChange.DEL,
                linked ? PermApplyService.LINK_OFF : PermApplyService.LINK_ON,
                linked ? PermApplyService.LINK_ON : PermApplyService.LINK_OFF);
    }

    /** 사람 ↔ 그룹 소속을 새로 준 줄. 값은 작업대 적용과 같다(N → Y, 기간·사유가 있으면 {@code Y|START=…|END=…|RSN=…}). */
    public static SecPermHisDtl userGroupAdded(SecUserMapping m) {
        return row(PermChange.USER_GRP, m.getUserId(), m.getRoleGroupId(), PermChange.ADD, PermApplyService.LINK_OFF, linkVal(m));
    }

    /** 끝난 소속의 기간·사유를 덮어쓴 줄. beforePeriod = 덮어쓰기 전에 읽은 {@link #periodVal}. */
    public static SecPermHisDtl userGroupChanged(SecUserMapping m, String beforePeriod) {
        return row(PermChange.USER_GRP, m.getUserId(), m.getRoleGroupId(), beforePeriod, periodVal(m));
    }

    /** 사람 ↔ 그룹 소속을 뺀 줄. 지우기 전 줄을 준다. */
    public static SecPermHisDtl userGroupRemoved(SecUserMapping m) {
        return row(PermChange.USER_GRP, m.getUserId(), m.getRoleGroupId(), PermChange.DEL, linkVal(m), PermApplyService.LINK_OFF);
    }

    /**
     * 사람 ↔ 팀 소속 줄. KEY1 = 사용자, KEY2 = 부서 — 끝난 줄도 이력만 보고 누구의 어느 팀인지 안다
     * (작업대의 「바로 끝내기」는 KEY1 = USER_TEAM_ID 이고 KEY2 가 비어 있다). 새 줄이면 beforeVal = null, 바뀐 것이 없으면 null 을 돌려준다.
     */
    public static SecPermHisDtl userTeamRow(SecUserTeam t, String beforeVal) {
        return row(PermChange.USER_TEAM, t.getUserId(), t.getDeptCd(), beforeVal, teamVal(t));
    }

    /** 소속 기간 값 {@code START=2026-12-01|END=2027-02-28|RSN=…}(없는 날 = 빈 값). */
    public static String periodVal(SecUserMapping m) {
        return PermApplyService.clip("START=" + dateText(m.getStartActiveDate()) + "|END=" + dateText(m.getEndActiveDate())
                + "|RSN=" + text(m.getPeriodRsn()));
    }

    /** 팀 소속 값 {@code TP=MAIN|START=2026-12-01|END=|RSN=발령 …}. */
    public static String teamVal(SecUserTeam t) {
        return PermApplyService.clip("TP=" + text(t.getTeamTp()) + "|START=" + dateText(t.getStartActiveDate())
                + "|END=" + dateText(t.getEndActiveDate()) + "|RSN=" + text(t.getRsn()));
    }

    private static String linkVal(SecUserMapping m) {
        boolean permanent = m.getStartActiveDate() == null && m.getEndActiveDate() == null && m.getPeriodRsn() == null;
        return permanent ? PermApplyService.LINK_ON : PermApplyService.clip(PermApplyService.LINK_ON + "|" + periodVal(m));
    }

    private static SecPermHisDtl row(String targetTp, String key1, String key2, String opTp, String beforeVal, String afterVal) {
        SecPermHisDtl d = new SecPermHisDtl();
        d.setTargetTp(targetTp);
        d.setKey1(key1);
        d.setKey2(key2);
        d.setOpTp(opTp);
        d.setBeforeVal(beforeVal);
        d.setAfterVal(afterVal);
        return d;
    }

    /** 역할 값 {@code NM=…|DESC=…|USE=Y|START=2026-01-01|END=9999-12-31}. */
    public static String roleVal(SecRole r) {
        return masterVal(r.getRoleNm(), r.getRoleDesc(), r.getUseTp(), r.getStartActiveDate(), r.getEndActiveDate());
    }

    /** 역할 그룹 값 — {@link #roleVal} 과 같은 모양. */
    public static String groupVal(SecRoleGroup g) {
        return masterVal(g.getRoleGroupNm(), g.getRoleGroupDesc(), g.getUseTp(), g.getStartActiveDate(), g.getEndActiveDate());
    }

    private static String masterVal(String nm, String desc, String useTp, LocalDateTime start, LocalDateTime end) {
        return PermApplyService.clip("NM=" + text(nm) + "|DESC=" + text(desc) + "|USE=" + text(useTp)
                + "|START=" + dateText(start) + "|END=" + dateText(end));
    }

    /** 퍼미션 값 — {@link PermApplyService#permVal} 뒤에 데이터 권한이 있으면 {@code |DATA=…} 를 붙인다(작업대는 데이터 권한을 바꾸지 않는다). */
    public static String permVal(SecRolePerm p) {
        String v = PermApplyService.permVal(p.getBtnPerm(), p.getPopupPerm(), p.getAiPerm());
        String data = PermTokens.join(PermTokens.parse(p.getDataPerm()));
        return data.isEmpty() ? v : PermApplyService.clip(v + "|DATA=" + data);
    }

    /**
     * 이력을 쓴다. rows 의 null(바뀌지 않은 줄)은 버리고, 남은 줄이 없으면 아무것도 쓰지 않는다.
     *
     * @return APPLY_ID. 쓰지 않았으면 null
     */
    public String write(String memo, List<SecPermHisDtl> rows) {
        List<SecPermHisDtl> changed = rows.stream().filter(Objects::nonNull).toList();
        if (changed.isEmpty()) return null;

        String user = identity.currentUserId();
        LocalDateTime now = LocalDateTime.now(KST);
        String applyId = PermApplyService.nextApplyId(now, headers::existsById);
        SecPermHis h = new SecPermHis();
        h.setApplyId(applyId);
        h.setApplyUserId(user == null || user.isBlank() ? SYSTEM_USER : user);
        h.setApplyAt(now);
        h.setChangeCnt(changed.size());
        h.setGainUserCnt(NOT_COUNTED);
        h.setLoseUserCnt(NOT_COUNTED);
        h.setApplyMemo(memo);
        headers.saveAndFlush(h); // 머리 먼저(HIS_DTL → HIS FK)
        int seq = 0;
        for (SecPermHisDtl d : changed) {
            d.setApplyId(applyId);
            d.setSeqNo(++seq);
        }
        details.saveAll(changed);
        return applyId;
    }

    private static String text(String v) {
        return v == null ? "" : v;
    }

    /** 0시면 날짜만, 아니면 시각까지. */
    private static String dateText(LocalDateTime at) {
        if (at == null) return "";
        return at.toLocalTime().equals(LocalTime.MIDNIGHT) ? at.toLocalDate().toString() : at.format(DATE_TIME);
    }
}
