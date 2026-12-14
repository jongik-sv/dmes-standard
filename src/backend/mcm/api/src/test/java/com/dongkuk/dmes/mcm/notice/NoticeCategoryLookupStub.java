package com.dongkuk.dmes.mcm.notice;

import com.dongkuk.dmes.mcm.common.code.MasterCodeLookup;
import java.util.Set;

/**
 * 공지 분류 마루 코드 {@code NOTICE_CTG} 대역(2026-12-15) — 운영은 mcm/lib {@code MdmMasterCodeLookup}(MDM).
 * V18 의 세 값에 MDM 에서 더한 값 하나({@code NEWS})를 둔다. {@link #down} 을 켜면 MDM 장애처럼 던진다.
 */
public final class NoticeCategoryLookupStub implements MasterCodeLookup {

    /** 화면 상수에 없는 값 — MDM 에서 더한 분류도 저장되는지 본다. */
    public static final String ADDED = "NEWS";

    private volatile boolean down;

    /** 켜면 이후 호출이 MDM 장애처럼 던진다. 시험이 끝나면 끈다. */
    public void down(boolean on) {
        this.down = on;
    }

    @Override
    public boolean isValid(String codeId, String value) {
        return items(codeId).contains(value);
    }

    @Override
    public Set<String> items(String codeId) {
        if (down) throw new IllegalStateException("MDM down (stub)");
        return "NOTICE_CTG".equals(codeId) ? Set.of("NORMAL", "MAINT", "URGENT", ADDED) : Set.of();
    }
}
