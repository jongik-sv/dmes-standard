package com.dongkuk.dmes.mcm.adapter;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.cactus.mdm.MdmMasterCodes;
import com.dongkuk.dmes.cactus.mdm.MdmUnavailableException;
import java.util.List;
import com.dongkuk.dmes.mdm.engine.code.CodeResolver.CodeListEntry;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;

/** 마루 코드 칸 저장 값 확인 — 항목·값 판정, 형식 틀림은 묻지 않음, 장애·꺼짐은 실패 닫힘(던짐). */
class MdmMasterCodeLookupTest {

    private final MdmMasterCodes codes = mock(MdmMasterCodes.class);

    private static MdmMasterCodeLookup lookupOf(MdmMasterCodes codes) {
        StaticListableBeanFactory beans = new StaticListableBeanFactory();
        if (codes != null) beans.addBean("mdmMasterCodes", codes);
        return new MdmMasterCodeLookup(beans.getBeanProvider(MdmMasterCodes.class));
    }

    @Test
    void 항목은_마루_코드의_BASE_목록_코드다() {
        when(codes.list("WIDGET_CTG", null)).thenReturn(List.of(
                new CodeListEntry("COMMON", "공통", null, 10), new CodeListEntry("PROD", "생산", null, 20)));
        assertThat(lookupOf(codes).items("WIDGET_CTG")).containsExactlyInAnyOrder("COMMON", "PROD");
    }

    @Test
    void 값은_항목에_있을_때만_올바르다() {
        when(codes.list("WIDGET_CTG", null)).thenReturn(List.of(new CodeListEntry("PROD", "생산", null, 20)));
        when(codes.list("NONE", null)).thenReturn(List.of());
        MdmMasterCodeLookup lookup = lookupOf(codes);
        assertThat(lookup.isValid("WIDGET_CTG", "PROD")).isTrue();
        assertThat(lookup.isValid("WIDGET_CTG", "XXX")).isFalse();
        assertThat(lookup.isValid("NONE", "PROD")).isFalse();
    }

    @Test
    void 형식이_틀린_코드_ID_나_빈_값은_MDM_에_묻지_않는다() {
        MdmMasterCodeLookup lookup = lookupOf(codes);
        String tooLong = "X".repeat(MdmMasterCodeLookup.MAX_ID_LEN + 1);
        assertThat(lookup.items(null)).isEmpty();
        assertThat(lookup.items(" ")).isEmpty();
        assertThat(lookup.items(tooLong)).isEmpty();
        assertThat(lookup.isValid(tooLong, "PROD")).isFalse();
        assertThat(lookup.isValid("WIDGET_CTG", null)).isFalse();
        assertThat(lookup.isValid("WIDGET_CTG", " ")).isFalse();
        verifyNoInteractions(codes);
    }

    @Test
    void MDM_을_받을_수_없으면_던진다_false_나_빈_집합으로_바꾸지_않는다() {
        when(codes.list(any(), any())).thenThrow(new MdmUnavailableException("down"));
        MdmMasterCodeLookup lookup = lookupOf(codes);
        assertThatThrownBy(() -> lookup.items("WIDGET_CTG")).isInstanceOf(MdmUnavailableException.class);
        assertThatThrownBy(() -> lookup.isValid("WIDGET_CTG", "PROD")).isInstanceOf(MdmUnavailableException.class);
    }

    @Test
    void MDM_캐시가_꺼져_있으면_던진다() {
        MdmMasterCodeLookup lookup = lookupOf(null);
        assertThatThrownBy(() -> lookup.items("WIDGET_CTG")).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> lookup.isValid("WIDGET_CTG", "PROD")).isInstanceOf(IllegalStateException.class);
    }
}
