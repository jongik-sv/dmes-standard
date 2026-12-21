package com.dongkuk.dmes.mdm.common.mastercode;

import static com.dongkuk.dmes.mdm.common.support.MdmErrors.invalid;

import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 마스터 코드의 사용 모듈(TB_MDM_CODE.MODULE_CDS, V21) — 콤마로 이은 모듈 코드 문자열(예: {@code MCM,MPP})을 다루는 순수 규칙.
 *
 * <p>목록을 모듈로 묶어 조회하는 참조용 값이다(2026-12-15 사용자 결정). 권한·삭제 판정에 쓰지 않고, 마스터 코드 MODULE 에 있는
 * 값인지도 보지 않는다 — 글자 모양과 칸 길이만 본다.
 */
public final class MasterCodeModules {

    /** MODULE_CDS 칸 길이. */
    static final int MAX_LENGTH = 100;

    private static final Pattern CODE = Pattern.compile("[A-Z0-9_]{1,10}");

    private MasterCodeModules() {
    }

    /** 저장할 글자 — 공백·빈 칸·중복을 빼고 대문자로 맞춘다(입력 순서 유지). 남는 값이 없으면 null. */
    public static String normalize(String raw) {
        Set<String> codes = new LinkedHashSet<>(split(raw));
        for (String code : codes) {
            if (!CODE.matcher(code).matches()) {
                throw invalid("모듈 코드는 영문 대문자·숫자·_ 1~10자여야 합니다: " + code);
            }
        }
        String joined = String.join(",", codes);
        if (joined.length() > MAX_LENGTH) {
            throw invalid("모듈은 모두 합해 " + MAX_LENGTH + "자 이내여야 합니다");
        }
        return joined.isEmpty() ? null : joined;
    }

    /** 저장된 글자에 그 모듈이 있는가. 글자 일부가 아니라 모듈 코드 전체로 견준다. */
    public static boolean contains(String moduleCds, String moduleCd) {
        return moduleCd != null && split(moduleCds).contains(moduleCd.trim().toUpperCase(Locale.ROOT));
    }

    private static List<String> split(String raw) {
        if (raw == null) {
            return List.of();
        }
        return Arrays.stream(raw.split(","))
                .map(s -> s.trim().toUpperCase(Locale.ROOT))
                .filter(s -> !s.isEmpty())
                .toList();
    }
}
