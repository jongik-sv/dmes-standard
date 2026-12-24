package com.dongkuk.dmes.mcm.ai.agent.doc;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 보고서가 쓸 수 있는 <b>검증된 조회</b> 하나의 정의(설계 2026-12-23-ai-scheduled-tasks §12.3) — 이름·설명·조회 조건·열.
 * 업무 기준(조회문)은 이 조회를 만든 사람이 정한 것이고, AI 에게는 조회문을 주지 않는다.
 *
 * @param id     {@code report/맞춤 레포트 ID}
 * @param fields 사용자에게 보이는 열. 출력 정의가 없는 조회면 비어 있고, 조회한 결과의 열을 쓴다
 */
record DocSource(String id, String name, String description, List<Param> params, List<Field> fields) {

    /**
     * 조회 조건.
     *
     * @param type    text·number·date·select·multi·daterange
     * @param toName  기간의 끝 조건 이름(daterange 만)
     * @param options 고를 수 있는 값 → 표시 이름. 정해진 값이 없으면 빈 목록
     */
    record Param(String name, String label, String type, boolean required, String defaultValue, String toName, String toDefault, Integer maxSpanDays,
                 Map<String, String> options) {

        boolean date() {
            return "date".equals(type) || "daterange".equals(type);
        }

        /** 표시 이름을 적었으면 값으로 바꾼다. */
        private String value(String said) {
            return options.containsKey(said) ? said : options.entrySet().stream().filter(o -> o.getValue().equals(said)).map(Map.Entry::getKey).findFirst().orElse(said);
        }

        private String value(String said, LocalDate today) {
            LocalDate day = date() ? DocPivot.day(said, today) : null;
            return day == null ? value(said) : day.toString();
        }

        /** 값을 주지 않으면 늘 같은 기간을 조회하는 조건인가. */
        boolean fixedDefault() {
            return date() && DocPivot.date(defaultValue) != null;
        }
    }

    /** @param codeGroup 코드 값을 이름으로 보이는 열의 마스터 코드. 아니면 null @param sum 조회 화면이 합계 줄에 보이는 열인지 */
    record Field(String key, String label, String codeGroup, boolean sum) {}

    /** 이 조건 이름이 가리키는 정의. 기간은 시작·끝 이름 모두 같은 정의다. 없으면 null. */
    Param param(String name) {
        return params.stream().filter(p -> p.name().equals(name) || name.equals(p.toName())).findFirst().orElse(null);
    }

    /**
     * 구성에 적힌 조건 값을 조회에 넘길 값으로 바꾼다. 날짜 조건의 상대 날짜({@code prevMonthStart}, {@code -7d})는 오늘을 기준으로 푼다.
     *
     * @return 조건 이름 → 글자 또는 글자 목록
     */
    Map<String, Object> resolve(Map<String, List<String>> given, LocalDate today) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map.Entry<String, List<String>> e : given.entrySet()) {
            Param p = param(e.getKey());
            if (p == null) throw DocPivot.invalid("「" + name + "」 에 없는 조회 조건입니다: " + e.getKey() + ". 쓸 수 있는 조건: " + paramNames());
            if ("multi".equals(p.type())) out.put(e.getKey(), e.getValue().stream().map(p::value).toList());
            else if (p.toName() != null && e.getKey().equals(p.name()) && e.getValue().size() == 2) {
                out.put(p.name(), p.value(e.getValue().get(0), today));
                out.put(p.toName(), p.value(e.getValue().get(1), today));
            } else out.put(e.getKey(), p.value(e.getValue().isEmpty() ? "" : e.getValue().get(0), today));
        }
        return out;
    }

    private String paramNames() {
        List<String> out = new ArrayList<>();
        for (Param p : params) {
            out.add(p.name());
            if (p.toName() != null) out.add(p.toName());
        }
        return out.isEmpty() ? "(없음)" : String.join(", ", out);
    }

    /** 실제로 쓴 조회 조건 — 「배차등록일 2026-11-01~2026-11-24, 상태 전체」. 사용자가 같은 조건으로 조회해 견주어 본다. */
    String conditions(Map<String, Object> values, LocalDate today) {
        List<String> out = new ArrayList<>();
        for (Param p : params) {
            String from = shown(p, values.containsKey(p.name()) ? values.get(p.name()) : p.defaultValue(), today);
            String text = p.toName() == null ? from : from + "~" + shown(p, values.containsKey(p.toName()) ? values.get(p.toName()) : p.toDefault(), today);
            out.add(p.label() + " " + (text.isEmpty() || "~".equals(text) ? "전체" : text));
        }
        return out.isEmpty() ? "없음" : String.join(", ", out);
    }

    private static String shown(Param p, Object value, LocalDate today) {
        if (value instanceof List<?> many) return String.join("·", many.stream().map(v -> p.options().getOrDefault(String.valueOf(v), String.valueOf(v))).toList());
        String v = value == null ? "" : String.valueOf(value).strip();
        LocalDate day = p.date() ? DocPivot.day(v, today) : null;
        return day != null ? day.toString() : p.options().getOrDefault(v, v);
    }

    /** AI 에게 줄 설명. 자료의 값은 없다. @param kinds 열 → 숫자·날짜·글자(서로 다른 값의 수). 조회해 보지 못했으면 빈 맵 */
    String describe(List<Field> shown, Map<String, String> kinds) {
        StringBuilder sb = new StringBuilder("source: ").append(id).append("\n이름: ").append(name).append('\n');
        if (!description.isBlank()) sb.append("설명: ").append(description).append('\n');
        sb.append("조회 조건:").append(params.isEmpty() ? " 없음\n" : "\n");
        for (Param p : params) {
            sb.append("  ").append(p.name()).append(p.toName() == null ? "" : ", " + p.toName()).append(" | ").append(p.label()).append(" | ").append(kind(p));
            if (p.required()) sb.append(" | 필수");
            if (p.defaultValue() != null) sb.append(" | 기본값 ").append(p.defaultValue()).append(p.toDefault() == null ? "" : "~" + p.toDefault());
            if (p.maxSpanDays() != null) sb.append(" | 최대 ").append(p.maxSpanDays()).append("일");
            if (!p.options().isEmpty()) {
                sb.append(" | 값: ").append(String.join(", ", p.options().entrySet().stream().map(o -> o.getKey().equals(o.getValue()) ? o.getKey() : o.getKey() + "=" + o.getValue()).toList()));
            }
            sb.append('\n');
        }
        sb.append("열:\n");
        for (Field f : shown) sb.append("  ").append(f.key()).append(" | ").append(f.label()).append(kinds.containsKey(f.key()) ? " | " + kinds.get(f.key()) : "").append('\n');
        return sb.toString();
    }

    private static String kind(Param p) {
        return switch (p.type()) {
            case "daterange" -> "기간(시작, 끝)";
            case "date" -> "날짜";
            case "number" -> "숫자";
            case "multi" -> "여러 개 선택";
            case "select" -> "하나 선택";
            default -> "글자";
        };
    }

    static String upper(String key) {
        return key.toUpperCase(Locale.ROOT);
    }

    /** 이 열들만 남긴다 — 출력 정의가 있으면 그 밖의 열은 조회 화면에도 보이지 않는다. */
    List<Field> fieldsOf(Set<String> columns) {
        if (!fields.isEmpty()) return fields.stream().filter(f -> columns.contains(f.key())).toList();
        return columns.stream().map(c -> new Field(c, c, null, false)).toList();
    }
}
