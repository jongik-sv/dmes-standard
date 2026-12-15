package com.dongkuk.dmes.cactus.web.inbound;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 드롭다운/콤보박스 등에서 사용하는 List of Values 항목.
 *
 * <p>화면 표시용 {@code displayValue} 와 실제 저장용 {@code value} 의 쌍 + 분류 코드 {@code masterCode}.
 * dmes-film {@code Lov} 와 동일 구조.
 *
 * <p>마스터 코드 항목은 다른 이름 {@code alterName} 과 속성 {@code attrs}({@code ATTR01}~{@code ATTR10} 중 값이 있는 칸만)를 더 실을 수 있다
 * (2026-12-15, 공지 분류 배지 색 = NOTICE_CTG ATTR01). 둘 다 비면 JSON 에 싣지 않는다 — 옛 응답 모양 그대로다.
 */
public final class Lov {

    private final String masterCode;
    private final String value;
    private final String displayValue;
    private final String alterName;
    private final Map<String, String> attrs;

    public Lov(String value, String displayValue) {
        this(null, value, displayValue);
    }

    public Lov(String masterCode, String value, String displayValue) {
        this(masterCode, value, displayValue, null, null);
    }

    /**
     * @param alterName 다른 이름(영문 이름 등). 빈 값이면 싣지 않는다
     * @param attrs     속성 칸 이름({@code ATTR01} 등) → 값. 빈 값인 칸은 버린다. 넣은 순서를 지킨다
     */
    public Lov(String masterCode, String value, String displayValue, String alterName, Map<String, String> attrs) {
        this.masterCode = masterCode;
        this.value = value;
        this.displayValue = displayValue;
        this.alterName = alterName == null || alterName.isBlank() ? null : alterName;
        this.attrs = copyNonBlank(attrs);
    }

    private static Map<String, String> copyNonBlank(Map<String, String> attrs) {
        if (attrs == null || attrs.isEmpty()) {
            return Map.of();
        }
        Map<String, String> out = new LinkedHashMap<>();
        attrs.forEach((k, v) -> {
            if (k != null && v != null && !v.isBlank()) {
                out.put(k, v);
            }
        });
        return out.isEmpty() ? Map.of() : Collections.unmodifiableMap(out);
    }

    public String getMasterCode() {
        return masterCode;
    }

    public String getValue() {
        return value;
    }

    public String getDisplayValue() {
        return displayValue;
    }

    /** 다른 이름 — 없으면 null(JSON 에 싣지 않는다). */
    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public String getAlterName() {
        return alterName;
    }

    /** 속성 칸 이름 → 값(값이 있는 칸만). 없으면 빈 맵(JSON 에 싣지 않는다). */
    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public Map<String, String> getAttrs() {
        return attrs;
    }
}
