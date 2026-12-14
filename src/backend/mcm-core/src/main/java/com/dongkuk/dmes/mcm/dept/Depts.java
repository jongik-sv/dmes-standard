package com.dongkuk.dmes.mcm.dept;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * 부서 목록 한 벌(한 시각의 스냅샷) — {@link DeptLookup#snapshot()} 이 준다. 목록이 작아(사내 부서 수) 찾기·거르기는 메모리에서 한다.
 * 한 요청 안에서 여러 번 찾을 때(행마다 이름 붙이기, 상위 부서 따라가기)는 스냅샷 하나를 받아 쓴다.
 *
 * <p>{@link #names()}·{@link #exists} 에는 DEPT 에 있는 코드만 있다. DEPT 에 없는 코드(예: 인사 연동이 넣은 코드)는 이름이 없고,
 * 보일 때는 {@link #nameOrCode} 로 코드를 그대로 보인다.
 */
public final class Depts {

    /** 부서 한 건. upperCode 는 상위 부서 코드(최상위는 null). */
    public record Dept(String code, String name, String nameEn, String upperCode) {}

    /** 빈 목록 — MDM 을 읽을 수 없을 때 이름 표시 전용. */
    public static final Depts EMPTY = new Depts(List.of());

    /** 상위 부서 따라가기 상한 — 잘못된 데이터(순환·너무 깊은 트리)에서도 끝나게. */
    public static final int MAX_DEPTH = 10;

    private final List<Dept> list;
    private final Map<String, Dept> byCode;

    /** list 는 보일 순서(SEQ → 코드 순) 그대로. 같은 코드가 두 번 있으면 앞의 것을 쓴다. */
    public Depts(List<Dept> list) {
        Map<String, Dept> map = new LinkedHashMap<>();
        for (Dept d : list) {
            if (d != null && d.code() != null) map.putIfAbsent(d.code(), d);
        }
        this.byCode = Collections.unmodifiableMap(map);
        this.list = List.copyOf(map.values());
    }

    /** 전체(보일 순서). */
    public List<Dept> all() {
        return list;
    }

    public Optional<Dept> find(String code) {
        return code == null ? Optional.empty() : Optional.ofNullable(byCode.get(code));
    }

    /** DEPT 에 있는 코드인가. */
    public boolean exists(String code) {
        return code != null && byCode.containsKey(code);
    }

    /** 코드 → 이름(DEPT 에 있는 코드만, 이름이 비면 빈 글). 보일 순서. */
    public Map<String, String> names() {
        Map<String, String> out = new LinkedHashMap<>();
        for (Dept d : list) out.put(d.code(), d.name() == null ? "" : d.name());
        return out;
    }

    /** 주어진 코드들의 이름(DEPT 에 있는 코드만). */
    public Map<String, String> names(Collection<String> codes) {
        Map<String, String> out = new LinkedHashMap<>();
        if (codes == null) return out;
        for (String c : codes) {
            Dept d = c == null ? null : byCode.get(c);
            if (d != null && d.name() != null) out.put(c, d.name());
        }
        return out;
    }

    /** 이름, 없으면(DEPT 에 없거나 이름이 비면) 코드 그대로. null 은 null. */
    public String nameOrCode(String code) {
        if (code == null) return null;
        Dept d = byCode.get(code);
        return d == null || d.name() == null || d.name().isBlank() ? code : d.name();
    }

    /** 이름, 없으면 null. */
    public String nameOrNull(String code) {
        Dept d = code == null ? null : byCode.get(code);
        return d == null || d.name() == null || d.name().isBlank() ? null : d.name();
    }

    /**
     * 부서 찾기 — keyword 가 비면 전체, 아니면 코드가 keyword 로 시작하거나 이름에 keyword 가 든 것(대소문자 무시).
     * 옛 부서 팝업 조회(DEPT_CD 앞부분 · DEPT_NM 포함 일치)와 같은 규칙이다. 보일 순서, 최대 limit 건(0 이하 = 제한 없음).
     */
    public List<Dept> search(String keyword, int limit) {
        String kw = keyword == null ? "" : keyword.trim().toUpperCase(Locale.ROOT);
        List<Dept> out = new ArrayList<>();
        for (Dept d : list) {
            if (!kw.isEmpty() && !upper(d.code()).startsWith(kw) && !upper(d.name()).contains(kw)) continue;
            out.add(d);
            if (limit > 0 && out.size() >= limit) break;
        }
        return out;
    }

    /** 부서 고르기 — 코드나 이름이 keyword 로 시작하는 것(대소문자 무시), 최대 limit 건. 비면 전체. */
    public List<Dept> searchPrefix(String keyword, int limit) {
        String kw = keyword == null ? "" : keyword.trim().toUpperCase(Locale.ROOT);
        List<Dept> out = new ArrayList<>();
        for (Dept d : list) {
            if (!kw.isEmpty() && !upper(d.code()).startsWith(kw) && !upper(d.name()).startsWith(kw)) continue;
            out.add(d);
            if (limit > 0 && out.size() >= limit) break;
        }
        return out;
    }

    /** 이름에 keyword 가 든 부서 코드(대소문자 무시) — 목록 조회의 「부서 이름」 조건을 코드 IN 조건으로 바꿀 때 쓴다. */
    public Set<String> codesWhoseNameContains(String keyword) {
        Set<String> out = new LinkedHashSet<>();
        if (keyword == null || keyword.isBlank()) return out;
        String kw = keyword.trim().toUpperCase(Locale.ROOT);
        for (Dept d : list) {
            if (upper(d.name()).contains(kw)) out.add(d.code());
        }
        return out;
    }

    /** code 부터 상위 부서를 따라 올라간 목록(자기 자신 포함). DEPT 에 없는 코드는 자기 자신만. 순환·{@link #MAX_DEPTH} 에서 멈춘다. */
    public List<String> chain(String code) {
        List<String> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        String cur = code;
        while (cur != null && !cur.isBlank() && seen.add(cur) && out.size() < MAX_DEPTH) {
            out.add(cur);
            Dept d = byCode.get(cur);
            cur = d == null ? null : d.upperCode();
        }
        return out;
    }

    /** 부서 고르기 응답 한 줄 {@code {deptCd, deptNm, upperDeptCd}} — 위젯 관리·공용 쿼리 관리 searchDepts 가 같은 모양을 쓴다. */
    public static List<Map<String, Object>> pickerRows(List<Dept> rows) {
        List<Map<String, Object>> out = new ArrayList<>(rows.size());
        for (Dept d : rows) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("deptCd", d.code());
            m.put("deptNm", d.name());
            m.put("upperDeptCd", d.upperCode());
            out.add(m);
        }
        return out;
    }

    private static String upper(String s) {
        return s == null ? "" : s.toUpperCase(Locale.ROOT);
    }
}
