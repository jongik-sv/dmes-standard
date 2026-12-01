package com.dongkuk.dmes.mcm.security.perm;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 허용 경로.
 *
 * <p>작성자: @jongik-sv
 * <p>작성일: 2026-11-27
 * <p>내용: 사용자가 오브젝트 권한을 얻은 그룹→역할 경로 한 줄.
 * via = 그 그룹을 받은 길(개인 소속 · 팀 표준, 2026-12-01 4단계). 계산기({@link PermResolver})는 비워 두고
 * {@link PermExplainService} 가 채운다. 비어 있으면 길을 모른다(옛 호출).
 */
public record ExplainPath(String roleGroupId, String roleId, List<String> btnPerm, List<String> popupPerm, List<Via> via) {

    /**
     * 그룹을 받은 길 하나. kind = {@link PermGraph#VIA_PERSONAL} · {@link PermGraph#VIA_TEAM}.
     * 팀이면 deptCd · deptNm(없으면 null) · teamTp(MAIN · SUB · PREV) · end(소속 종료일, 없으면 null).
     * label = 화면 글 — 「개인 소속」 · 「팀 {팀 이름} 표준(주)」 · 「팀 {팀 이름} 표준(이전 ~MM/DD)」.
     */
    public record Via(String kind, String deptCd, String deptNm, String teamTp, LocalDateTime end, String label) {
    }

    public ExplainPath {
        btnPerm = btnPerm == null ? List.of() : List.copyOf(btnPerm);
        popupPerm = popupPerm == null ? List.of() : List.copyOf(popupPerm);
        via = via == null ? List.of() : List.copyOf(via);
    }

    /** 길 없이(옛 4칸 호출). */
    public ExplainPath(String roleGroupId, String roleId, List<String> btnPerm, List<String> popupPerm) {
        this(roleGroupId, roleId, btnPerm, popupPerm, List.of());
    }

    /** 길만 바꾼 사본. */
    public ExplainPath withVia(List<Via> v) {
        return new ExplainPath(roleGroupId, roleId, btnPerm, popupPerm, v);
    }
}
