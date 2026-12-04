package com.dongkuk.dmes.mcm.widget.chat.llm;

import java.util.Set;

/**
 * 질문에 붙인 그림 한 장. {@link #toString()} 은 그림 내용을 보이지 않는다(로그·예외에 새지 않게).
 *
 * @param mediaType {@link #MEDIA_TYPES} 가운데 하나
 * @param base64    그림 내용(base64, {@code data:…,} 머리 없이)
 */
public record LlmImage(String mediaType, String base64) {

    /** 두 공급자가 모두 받는 형식. */
    public static final Set<String> MEDIA_TYPES = Set.of("image/png", "image/jpeg", "image/webp", "image/gif");

    public LlmImage {
        if (mediaType == null || !MEDIA_TYPES.contains(mediaType)) {
            throw new IllegalArgumentException("지원하지 않는 그림 형식입니다");
        }
        if (base64 == null || base64.isBlank()) throw new IllegalArgumentException("그림 내용이 비어 있습니다");
    }

    String dataUrl() {
        return "data:" + mediaType + ";base64," + base64;
    }

    @Override
    public String toString() {
        return "LlmImage{mediaType=" + mediaType + ", base64=(" + base64.length() + "자)}";
    }
}
