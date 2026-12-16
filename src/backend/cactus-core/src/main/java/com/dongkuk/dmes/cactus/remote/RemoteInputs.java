package com.dongkuk.dmes.cactus.remote;

import com.dongkuk.dmes.cactus.oasis.CactusRequestConverter;
import com.dongkuk.oasis.TypedObject;
import com.dongkuk.oasis.context.ExecutableContext;
import com.dongkuk.oasis.executors.CactusLoopItemView;
import com.dongkuk.oasis.expression.property.PropertyExpression;
import com.dongkuk.oasis.expression.property.PropertyParser;
import com.dongkuk.oasis.expression.property.PropertyUtil;
import com.dongkuk.oasis.model.Property;
import com.dongkuk.oasis.model.PropertyNames;
import com.dongkuk.oasis.model.activity.SubServiceCallTask;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.temporal.Temporal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;

/**
 * 원격 callActivity 의 입력을 모아 요청의 {@code params}·{@code grids} 로 나눈다.
 *
 * <p>모으는 순서는 로컬 callActivity 와 같다: {@code input} 속성 → 반복 항목 → ioMapping. 대상 BPMN 의 process 레벨 {@code input} 선언은 다른
 * 서버에 있어 볼 수 없으므로 빠진다 — 필요한 값은 모두 callActivity 의 {@code input} 에 적는다.
 *
 * <p>{@code List<Map>} 과 빈 목록은 grids, 나머지는 params 로 보낸다. 날짜·시각은 ISO 문자열이 된다. DTO 처럼 JSON 으로 주고받을 때 형이
 * 사라지는 값은 보내지 않고 오류를 낸다. 값이 null 인 항목은 키째 뺀다.
 */
final class RemoteInputs {

    private final Map<String, Object> params = new LinkedHashMap<>();
    private final Map<String, List<Map<String, Object>>> grids = new LinkedHashMap<>();

    private RemoteInputs() {
    }

    static RemoteInputs collect(SubServiceCallTask task, ExecutableContext context) {
        Map<String, TypedObject> collected = new LinkedHashMap<>();
        Property input = task.getProperty(PropertyNames.INPUT_KEY);
        if (input != null) {
            for (PropertyExpression expression : PropertyParser.parse(input)) {
                String key = expression.getValue(String.class);
                TypedObject value = context.get(key);
                if (value == null) {
                    value = collected.get(key);
                }
                if (value == null) {
                    throw new NoSuchElementException(String.format("[%s] is not present in the context.", key));
                }
                collected.put(expression.getAlias(String.class), PropertyUtil.access(value, expression.getAccessors()));
            }
        }
        CactusLoopItemView.itemsOf(context).forEach((key, value) -> {
            if (key != null && key.indexOf(':') < 0) {   // "item:형이름" 꼴 별칭은 형 변환용 사본이다
                collected.put(key, value);
            }
        });
        collected.putAll(task.inputs().export());
        collected.remove(CactusRequestConverter.ACTION_KEY);   // action 은 URL 로만 보낸다. 본문에 있으면 대상 모듈이 E002 로 거절한다

        RemoteInputs result = new RemoteInputs();
        collected.forEach((key, value) -> {
            if (value != null && value.getObject() != null) {   // 화면 요청과 같은 규칙 — 요청 변환기가 params 의 null 을 거절한다
                result.add(key, value.getObject());
            }
        });
        return result;
    }

    Map<String, Object> params() {
        return params;
    }

    Map<String, List<Map<String, Object>>> grids() {
        return grids;
    }

    @SuppressWarnings("unchecked")
    private void add(String key, Object raw) {
        Object value = plain(key, raw);
        if (value instanceof List<?> list && list.stream().allMatch(Map.class::isInstance)) {
            grids.put(key, (List<Map<String, Object>>) list);
        } else {
            params.put(key, value);
        }
    }

    private static Object plain(String key, Object v) {
        if (v == null || v instanceof String || v instanceof Number || v instanceof Boolean) {
            return v;
        }
        if (v instanceof TypedObject t) {   // 앞 callActivity 결과(SubProcessResult)의 값
            return plain(key, t.getObject());
        }
        if (v instanceof Character || v instanceof Temporal) {
            return v.toString();
        }
        if (v instanceof Enum<?> e) {
            return e.name();
        }
        if (v instanceof java.sql.Timestamp t) {
            return t.toLocalDateTime().toString();
        }
        if (v instanceof java.sql.Date d) {
            return d.toLocalDate().toString();
        }
        if (v instanceof java.sql.Time t) {
            return t.toLocalTime().toString();
        }
        if (v instanceof java.util.Date d) {
            return LocalDateTime.ofInstant(d.toInstant(), ZoneId.systemDefault()).toString();
        }
        if (v instanceof Map<?, ?> m) {
            Map<String, Object> out = new LinkedHashMap<>();
            m.forEach((k, item) -> out.put(String.valueOf(k), plain(key + "." + k, item)));
            return out;
        }
        if (v instanceof Collection<?> c) {
            List<Object> out = new ArrayList<>(c.size());
            c.forEach(item -> out.add(plain(key + "[]", item)));
            return out;
        }
        throw new IllegalArgumentException(String.format(
                "다른 BE 로 보낼 수 없는 값입니다: [%s] 형 %s. 단일 값·Map·List<Map> 만 보낼 수 있습니다", key, v.getClass().getName()));
    }
}
