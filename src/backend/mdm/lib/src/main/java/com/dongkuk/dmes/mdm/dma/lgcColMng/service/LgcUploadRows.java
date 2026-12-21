package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcColRules.str;

import com.dongkuk.dmes.mdm.common.support.MdmErrors;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 올린 시트 행 묶음 정리(순수) — 머리 줄 검사(XV-001), 빈 키 행 건너뛰기(XV-002), 묶음 안 같은 키는 뒤 행 사용(XV-003)
 * (기능설계서 §8.1).
 */
public final class LgcUploadRows {

    static final List<String> KEY_HEADERS = List.of("OWNER", "TABLE_NAME", "COLUMN_NAME");
    static final String HEADER_MESSAGE = "엑셀 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME 이 있어야 합니다.";
    static final String TYPE_HEADER_MESSAGE = "타입 파일 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME, DATA_TYPE 이 있어야 합니다.";

    private LgcUploadRows() {
    }

    /** 행 키(대문자). */
    public record Key(String owner, String tableName, String columnName) {
    }

    /** 머리 줄 이름을 대문자로 맞춘 행 하나. */
    public record Row(Key key, Map<String, Object> values) {

        public Object get(String header) {
            return values.get(header);
        }
    }

    /** 정리 결과 — 읽은 행 수, 빈 값으로 건너뛴 수, 묶음 안 중복 수, 남은 행(키 순서는 처음 나온 순서). */
    public record Batch(int read, int skipped, int duplicated, List<Row> rows) {
    }

    /** 컬럼 목록 엑셀 — OWNER·TABLE_NAME·COLUMN_NAME 필수, COMMENTS 선택. */
    public static Batch columns(List<String> headers, List<Map<String, Object>> rows) {
        return normalize(headers, rows, KEY_HEADERS, HEADER_MESSAGE);
    }

    /** 타입 파일 — OWNER·TABLE_NAME·COLUMN_NAME·DATA_TYPE 필수. */
    public static Batch types(List<String> headers, List<Map<String, Object>> rows) {
        List<String> required = new ArrayList<>(KEY_HEADERS);
        required.add("DATA_TYPE");
        return normalize(headers, rows, required, TYPE_HEADER_MESSAGE);
    }

    private static Batch normalize(List<String> headers, List<Map<String, Object>> rows, List<String> required, String message) {
        List<Map<String, Object>> in = rows == null ? List.of() : rows;
        Set<String> seen = new LinkedHashSet<>();
        if (headers != null && !headers.isEmpty()) {
            headers.forEach(h -> {
                if (h != null) {
                    seen.add(h.trim().toUpperCase(Locale.ROOT));
                }
            });
        } else {
            // 시트 읽기는 빈 칸의 키를 빼므로 묶음 전체 키를 머리 줄로 본다
            in.forEach(r -> {
                if (r != null) {
                    r.keySet().forEach(k -> seen.add(k == null ? "" : k.trim().toUpperCase(Locale.ROOT)));
                }
            });
        }
        if (!in.isEmpty() && !seen.containsAll(required)) {
            throw MdmErrors.invalid(message);
        }
        int skipped = 0;
        int duplicated = 0;
        Map<Key, Row> byKey = new LinkedHashMap<>();
        for (Map<String, Object> raw : in) {
            Map<String, Object> values = upperKeys(raw);
            String owner = upper(values.get("OWNER"));
            String table = upper(values.get("TABLE_NAME"));
            String column = upper(values.get("COLUMN_NAME"));
            if (owner == null || table == null || column == null) {
                skipped++;
                continue;
            }
            Key key = new Key(owner, table, column);
            if (byKey.remove(key) != null) {
                duplicated++;
            }
            byKey.put(key, new Row(key, values));
        }
        return new Batch(in.size(), skipped, duplicated, List.copyOf(byKey.values()));
    }

    private static Map<String, Object> upperKeys(Map<String, Object> raw) {
        Map<String, Object> out = new HashMap<>();
        if (raw != null) {
            raw.forEach((k, v) -> out.put(k == null ? "" : k.trim().toUpperCase(Locale.ROOT), v));
        }
        return out;
    }

    private static String upper(Object v) {
        String s = str(v);
        return s == null ? null : s.toUpperCase(Locale.ROOT);
    }
}
