package com.dongkuk.dmes.cactus.remote;

import com.dongkuk.oasis.TypeReference;
import com.dongkuk.oasis.TypedObject;
import java.util.List;
import java.util.Map;

/** JSON 에서 읽은 값을 OASIS {@link TypedObject} 로 감싼다. null·Map·List 는 형을 따로 주지 않으면 {@link TypedObject} 가 예외를 던진다. */
public final class RemoteTypes {

    private RemoteTypes() {
    }

    public static TypedObject typed(Object value) {
        if (value == null) {
            return new TypedObject(null, String.class);
        }
        if (value instanceof Map) {
            return new TypedObject(value, new TypeReference<Map<String, Object>>() {
            });
        }
        if (value instanceof List) {
            return new TypedObject(value, new TypeReference<List<Object>>() {
            });
        }
        return new TypedObject(value);
    }
}
