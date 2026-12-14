package com.dongkuk.dmes.mcm.common.code;

import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

/** 시험용 마루 코드 포트 — 메모리의 코드 ID → 항목. {@link #down()} 이면 MDM 장애처럼 던진다. */
public final class FakeMasterCodeLookup implements MasterCodeLookup {

    private final Map<String, Set<String>> codes = new HashMap<>();
    private boolean down;

    /** 코드 하나의 항목을 둔다(이미 있으면 바꾼다). */
    public FakeMasterCodeLookup with(String codeId, String... items) {
        codes.put(codeId, new LinkedHashSet<>(Set.of(items)));
        return this;
    }

    /** 이후 호출을 MDM 장애처럼 던진다. */
    public FakeMasterCodeLookup down() {
        this.down = true;
        return this;
    }

    @Override
    public boolean isValid(String codeId, String value) {
        return items(codeId).contains(value);
    }

    @Override
    public Set<String> items(String codeId) {
        if (down) throw new IllegalStateException("MDM down (fake)");
        return Set.copyOf(codes.getOrDefault(codeId, Set.of()));
    }
}
