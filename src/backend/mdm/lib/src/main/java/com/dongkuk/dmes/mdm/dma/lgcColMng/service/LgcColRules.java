package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 기존 컬럼 관리의 순수 규칙(DB 없음) — 원천 시스템·테이블 묶음·제외 후보·타입 글자·상태 순서(설계 §5.1·§6).
 */
public final class LgcColRules {

    /** 처리 상태(설계 §6). */
    public static final String NEW = "NEW";
    public static final String TERM_WAIT = "TERM_WAIT";
    public static final String SPLIT = "SPLIT";
    public static final String NAMED = "NAMED";
    public static final String RULED = "RULED";
    public static final String MIGRATED = "MIGRATED";
    public static final String HOLD = "HOLD";
    public static final String EXCLUDED = "EXCLUDED";
    /** 상태 탭의 「상태 섞임」 — 상태 코드가 아니라 묶음 조건이다. */
    public static final String MIXED = "MIXED";
    /** 용어 대기 중 남은 낱말이 모두 확인함(저장)이라 등록만 하면 되는 수 — 상태별 수의 덧붙임 키(2026-12-22). */
    public static final String TERM_WAIT_SAVED = "TERM_WAIT_SAVED";

    /** 묶음 상태 순서 — 작을수록 덜 된 상태. 보류는 사람 판단이 필요해 가장 앞, 제외는 모두 제외일 때만 묶음 상태가 된다. */
    public static final List<String> STATE_ORDER = List.of(HOLD, NEW, TERM_WAIT, SPLIT, NAMED, RULED, MIGRATED, EXCLUDED);

    /**
     * 분해 배치·사람 손질(editClean)이 상태를 다시 정해도 되는 상태. 이름 확정 이후는 맵핑이 걸려 있어 상태를 바꾸지 않는다(분해 칸만
     * 바뀐다). 맵핑은 {@code mapCancel} 로만 푼다.
     */
    public static final List<String> SPLITTABLE = List.of(NEW, TERM_WAIT, SPLIT);

    /** 원본에 없어 제외한 행의 사유(설계 §5.1). */
    public static final String MISSING_REASON = "원본에 없음";

    private static final Pattern TYPE_WITH_SIZE = Pattern.compile("^\\s*([A-Za-z0-9_ ]+?)\\s*\\(\\s*(\\d+)\\s*(?:(?:,\\s*(-?\\d+))|\\s*(?:BYTE|CHAR))?\\s*\\)\\s*(.*)$");

    private LgcColRules() {
    }

    /**
     * DMES 자기 스키마(2026-12-21 — MCMAPUSER·MDMAPUSER 컬럼도 사전 이름으로 맞추려고 이관 대상에 올린다). APSAPUSER 는 기존 APS 와
     * 앞 글자가 같아 넣지 않는다.
     */
    public static final java.util.Set<String> DMES_OWNERS =
            java.util.Set.of("MCMAPUSER", "MDMAPUSER", "MLSAPUSER", "MQCAPUSER", "MPPAPUSER", "MPNAPUSER", "MCAAPUSER");

    /** OWNER 로 원천 시스템을 정한다 — DMES 스키마 → DMES, MESAPUSER → MES, APSUSER → APS, 모르면 ETC. */
    public static String srcSysOf(String owner) {
        String o = owner == null ? "" : owner.trim().toUpperCase(Locale.ROOT);
        if (DMES_OWNERS.contains(o)) {
            return "DMES";
        }
        if (o.startsWith("MES")) {
            return "MES";
        }
        if (o.startsWith("APS")) {
            return "APS";
        }
        return "ETC";
    }

    private static final Pattern SRC_SYS_NAME = Pattern.compile("[0-9A-Z가-힣_-]{1,10}");

    /** 올릴 때 적은 원천 시스템 이름(2026-12-22) — 앞뒤 빈칸을 떼고 대문자로. 비면 null(OWNER 로 정함). 모양이 틀리면 예외. */
    public static String srcSysName(String name) {
        String n = name == null ? "" : name.trim().toUpperCase(Locale.ROOT);
        if (n.isEmpty()) {
            return null;
        }
        if (!SRC_SYS_NAME.matcher(n).matches()) {
            throw new IllegalArgumentException("원천 시스템 이름은 한글·영문·숫자·_·- 로 10자까지 입력하세요: " + n);
        }
        return n;
    }

    /** 테이블 묶음 — {@code TB_M47_WK_ACT} → {@code M47}. TB_ 로 시작하지 않으면 첫 조각. 30자까지. */
    public static String tblGrpOf(String tableName) {
        String t = tableName == null ? "" : tableName.trim().toUpperCase(Locale.ROOT);
        if (t.isEmpty()) {
            return null;
        }
        String[] parts = t.split("_");
        String grp = parts.length > 1 && "TB".equals(parts[0]) && !parts[1].isEmpty() ? parts[1] : parts[0];
        if (grp.isEmpty()) {
            return null;
        }
        return grp.length() > 30 ? grp.substring(0, 30) : grp;
    }

    /** 제외 후보 — 테이블명에 {@code LOG_}·{@code TMP_}·{@code _BAK}·{@code TEST} 가 있으면(설계 §6). 표시만 한다. */
    public static boolean exclCand(String tableName) {
        String t = tableName == null ? "" : tableName.toUpperCase(Locale.ROOT);
        return t.contains("LOG_") || t.contains("TMP_") || t.contains("_BAK") || t.contains("TEST");
    }

    /** 묶음 상태 순서(덜 된 상태가 작다). 모르는 코드는 맨 뒤. */
    public static int rank(String state) {
        int i = STATE_ORDER.indexOf(state);
        return i < 0 ? STATE_ORDER.size() : i;
    }

    /** 분해 결과로 정하는 상태 — 모르는 낱말(가안)이 있으면 용어 대기, 없으면 분해 끝. */
    public static String splitState(boolean placeholder) {
        return placeholder ? TERM_WAIT : SPLIT;
    }

    /** 보류·제외를 되돌릴 때의 상태 — 분해가 끝나 있으면 그 결과로, 아니면 미처리. */
    public static String releasedState(boolean splitDone, boolean hasSplit, boolean placeholder) {
        return splitDone && hasSplit ? splitState(placeholder) : NEW;
    }

    /**
     * 보류·제외를 되돌릴 때의 상태(맵핑 포함) — 확정된 맵핑 규칙이 있으면 규칙 확정, 맵핑이 있으면 이름 확정, 없으면
     * {@link #releasedState(boolean, boolean, boolean)}. {@code LgcColWriter#release} SQL 과 같은 규칙이다.
     */
    public static String releasedState(boolean mapped, boolean confirmed, boolean splitDone, boolean hasSplit, boolean placeholder) {
        if (confirmed) {
            return RULED;
        }
        return mapped ? NAMED : releasedState(splitDone, hasSplit, placeholder);
    }

    /** 타입 글자 — {@code VARCHAR2(20)}·{@code NUMBER(10,2)}·{@code DATE}. 타입이 없으면 null. */
    public static String typeText(String dataType, Integer len, Integer scale) {
        if (dataType == null || dataType.isBlank()) {
            return null;
        }
        if (len == null) {
            return dataType;
        }
        return dataType + "(" + len + (scale == null ? "" : "," + scale) + ")";
    }

    /** 파싱한 타입. */
    public record ParsedType(String dataType, Integer len, Integer scale) {
    }

    /**
     * 타입 파일 값 → 타입·길이·소수. {@code DATA_TYPE} 이 {@code VARCHAR2(20 BYTE)}·{@code NUMBER(10,2)} 처럼 괄호를 품으면 거기서 읽고,
     * 없으면 따로 온 길이(또는 숫자 전체 자리수)·소수 칸을 쓴다. 날짜·LOB 처럼 길이가 뜻 없는 타입은 따로 온 길이를 버린다.
     */
    public static ParsedType parseType(String raw, Object length, Object precision, Object scale) {
        String t = raw == null ? "" : raw.trim().toUpperCase(Locale.ROOT);
        if (t.isEmpty()) {
            return new ParsedType(null, null, null);
        }
        Matcher m = TYPE_WITH_SIZE.matcher(t);
        if (m.matches()) {
            String base = (m.group(1).trim() + " " + m.group(4).trim()).trim();
            return new ParsedType(cut(base, 30), Integer.valueOf(m.group(2)), m.group(3) == null ? null : Integer.valueOf(m.group(3)));
        }
        String base = cut(t, 30);
        if (lengthless(base)) {
            return new ParsedType(base, null, null);
        }
        Integer len = intOf(base.startsWith("NUMBER") || base.startsWith("FLOAT") ? firstNonNull(precision, length) : firstNonNull(length, precision));
        Integer sc = base.startsWith("NUMBER") ? intOf(scale) : null;
        if (base.startsWith("NUMBER") && len == null) {
            sc = null;
        }
        return new ParsedType(base, len, sc);
    }

    private static boolean lengthless(String base) {
        return base.equals("DATE") || base.startsWith("TIMESTAMP") || base.endsWith("LOB") || base.equals("LONG")
                || base.startsWith("INTERVAL") || base.equals("XMLTYPE") || base.equals("ROWID");
    }

    private static Object firstNonNull(Object a, Object b) {
        return a != null && !String.valueOf(a).isBlank() ? a : b;
    }

    /** NULLABLE 값 → {@code Y}·{@code N}. 모르면 null. */
    public static String nullYn(Object v) {
        String s = str(v);
        if (s == null) {
            return null;
        }
        return switch (s.toUpperCase(Locale.ROOT)) {
            case "Y", "YES", "TRUE", "1", "NULL" -> "Y";
            case "N", "NO", "FALSE", "0", "NOT NULL" -> "N";
            default -> null;
        };
    }

    /** 앞뒤 빈칸을 지운 글자. 비면 null. */
    public static String str(Object v) {
        if (v == null) {
            return null;
        }
        String s = v instanceof BigDecimal b ? b.stripTrailingZeros().toPlainString() : String.valueOf(v);
        s = s.trim();
        return s.isEmpty() ? null : s;
    }

    /** 정수 — 숫자 글자(1.0 같은 엑셀 숫자 포함)도 읽는다. 읽지 못하면 null. */
    public static Integer intOf(Object v) {
        String s = str(v);
        if (s == null) {
            return null;
        }
        try {
            return new BigDecimal(s).intValueExact();
        } catch (NumberFormatException | ArithmeticException e) {
            return null;
        }
    }

    /** 글자 수 상한으로 자른다. */
    public static String cut(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }

    /** UTF-8 바이트 상한으로 자른다(VARCHAR2 BYTE 칸). 글자 중간에서 자르지 않는다. */
    public static String cutBytes(String s, int maxBytes) {
        if (s == null) {
            return null;
        }
        int bytes = 0;
        for (int i = 0; i < s.length(); ) {
            int cp = s.codePointAt(i);
            int n = cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
            if (bytes + n > maxBytes) {
                return s.substring(0, i);
            }
            bytes += n;
            i += Character.charCount(cp);
        }
        return s;
    }

    /** LIKE 검색어 — {@code %}·{@code _}·{@code \} 를 글자 그대로 찾도록 {@code \} 로 막고 대문자로 바꿔 앞뒤에 {@code %} 를 붙인다. */
    public static String likeUpper(String keyword) {
        String k = keyword.trim().toUpperCase(Locale.ROOT)
                .replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
        return "%" + k + "%";
    }
}
