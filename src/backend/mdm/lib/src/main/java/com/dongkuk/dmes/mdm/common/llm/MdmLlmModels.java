package com.dongkuk.dmes.mdm.common.llm;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/**
 * 고를 수 있는 LLM 모델 목록(설계 §9.1, 2026-12-21 모델 고르기). 기본 모델, {@code model-choices}(기본과 같은 주소·키), {@code profiles}(다른
 * 주소) 순서다. 모델마다 창구({@link MdmLlm})는 처음 고를 때 만들어 두고 다시 쓴다 — <b>{@code LlmClient} 를 빈으로 내놓지 않는다</b>.
 *
 * <p>화면에 보내는 값은 {@link Choice}(ID·이름·모델 이름·기본 여부)뿐이다. 주소·키는 나가지 않는다.
 */
public final class MdmLlmModels {

    /** 화면에 보이는 모델 하나. {@code id} 로 고른다. */
    public record Choice(String id, String label, String model, boolean isDefault) {
    }

    private record Spec(Choice choice, Supplier<MdmLlm> factory) {
    }

    private final Map<String, Spec> specs;
    private final String defaultId;
    private final Map<String, MdmLlm> cache = new ConcurrentHashMap<>();

    private MdmLlmModels(Map<String, Spec> specs, String defaultId) {
        this.specs = specs;
        this.defaultId = defaultId;
    }

    /** 창구 하나뿐인 목록(꺼진 창구면 빈 목록). 시험·기본 생성자용. */
    public static MdmLlmModels single(MdmLlm llm) {
        Builder b = new Builder();
        if (llm != null && llm.enabled()) {
            b.add(llm.model(), llm.model(), llm.model(), () -> llm);
        }
        return b.build();
    }

    /** 이미 만든 창구들(ID → 창구, 순서대로, 첫 것이 기본). 꺼진 창구는 뺀다. 시험용. */
    public static MdmLlmModels of(Map<String, MdmLlm> llms) {
        Builder b = new Builder();
        llms.forEach((id, llm) -> {
            if (llm != null && llm.enabled()) {
                b.add(id, llm.model(), llm.model(), () -> llm);
            }
        });
        return b.build();
    }

    /** 고를 모델이 하나라도 있는지. */
    public boolean enabled() {
        return !specs.isEmpty();
    }

    /** 기본 모델 ID. 모델이 없으면 null. */
    public String defaultId() {
        return defaultId;
    }

    /** 고를 수 있는 모델(설정 순서). */
    public List<Choice> choices() {
        return specs.values().stream().map(Spec::choice).toList();
    }

    /** ID 가 목록에 있는지. 빈 ID 는 기본으로 본다. */
    public boolean has(String id) {
        return resolveId(id) != null;
    }

    /** 빈 ID 면 기본 ID, 목록에 없는 ID 면 null. */
    public String resolveId(String id) {
        if (id == null || id.isBlank()) {
            return defaultId;
        }
        return specs.containsKey(id.trim()) ? id.trim() : null;
    }

    /** 고른 모델의 창구 — 처음이면 만들어 둔다. 없는 ID 면 null. */
    public MdmLlm get(String id) {
        String key = resolveId(id);
        if (key == null) {
            return null;
        }
        return cache.computeIfAbsent(key, k -> specs.get(k).factory().get());
    }

    /** 고른 모델 하나({@link Choice}). 없는 ID 면 null. */
    public Choice choice(String id) {
        String key = resolveId(id);
        return key == null ? null : specs.get(key).choice();
    }

    /** 목록 만들기 — 먼저 넣은 것이 기본이다. 같은 ID 는 처음 것만 둔다. */
    static final class Builder {

        private final Map<String, Spec> specs = new LinkedHashMap<>();
        private final List<String> skipped = new ArrayList<>();

        boolean add(String id, String label, String model, Supplier<MdmLlm> factory) {
            if (id == null || id.isBlank() || specs.containsKey(id)) {
                skipped.add(id);
                return false;
            }
            String label2 = label == null || label.isBlank() ? id : label;
            specs.put(id, new Spec(new Choice(id, label2, model, specs.isEmpty()), factory));
            return true;
        }

        List<String> skipped() {
            return skipped;
        }

        MdmLlmModels build() {
            String def = specs.isEmpty() ? null : specs.keySet().iterator().next();
            return new MdmLlmModels(new LinkedHashMap<>(specs), def);
        }
    }
}
