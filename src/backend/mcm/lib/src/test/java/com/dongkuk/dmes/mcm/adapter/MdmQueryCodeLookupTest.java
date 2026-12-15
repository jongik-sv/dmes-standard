package com.dongkuk.dmes.mcm.adapter;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.cactus.mdm.MdmMasterCodes;
import com.dongkuk.dmes.cactus.mdm.MdmUnavailableException;
import com.dongkuk.dmes.mcm.widget.query.QueryCodeLookup;
import java.util.List;
import com.dongkuk.dmes.mdm.engine.code.CodeResolver.CodeListEntry;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;

/** 맞춤 레포트·위젯 조건 codeGroup 을 MDM 마루 코드로 확인 — 목록·존재 판정, 장애·꺼짐은 실패 닫힘(던짐). */
class MdmQueryCodeLookupTest {

    private final MdmMasterCodes codes = mock(MdmMasterCodes.class);

    private static MdmQueryCodeLookup lookupOf(MdmMasterCodes codes) {
        StaticListableBeanFactory beans = new StaticListableBeanFactory();
        if (codes != null) beans.addBean("mdmMasterCodes", codes);
        return new MdmQueryCodeLookup(beans.getBeanProvider(MdmMasterCodes.class));
    }

    @Test
    void 항목은_마루_코드의_BASE_목록_코드다() {
        when(codes.list("USRQ_CTG", null)).thenReturn(List.of(
                new CodeListEntry("PROD", "생산", null, 10), new CodeListEntry("ETC", "기타", null, 90)));
        assertThat(lookupOf(codes).items("USRQ_CTG")).containsExactlyInAnyOrder("PROD", "ETC");
    }

    @Test
    void 그룹_존재는_쓸_수_있는_마루_코드인지로_본다() {
        when(codes.usable("USRQ_CTG")).thenReturn(true);
        when(codes.usable("OLD")).thenReturn(false);
        MdmQueryCodeLookup lookup = lookupOf(codes);
        assertThat(lookup.groupExists("USRQ_CTG")).isTrue();
        assertThat(lookup.groupExists("OLD")).isFalse();
    }

    @Test
    void 형식이_틀린_그룹은_MDM_에_묻지_않는다() {
        MdmQueryCodeLookup lookup = lookupOf(codes);
        String tooLong = "X".repeat(MdmQueryCodeLookup.MAX_ID_LEN + 1);
        assertThat(lookup.items(null)).isEmpty();
        assertThat(lookup.items(" ")).isEmpty();
        assertThat(lookup.items(tooLong)).isEmpty();
        assertThat(lookup.groupExists(null)).isFalse();
        assertThat(lookup.groupExists(tooLong)).isFalse();
        verifyNoInteractions(codes);
    }

    @Test
    void MDM_을_받을_수_없으면_던진다_빈_집합이나_없는_그룹으로_바꾸지_않는다() {
        when(codes.list(any(), any())).thenThrow(new MdmUnavailableException("down"));
        when(codes.usable(any())).thenThrow(new MdmUnavailableException("down"));
        MdmQueryCodeLookup lookup = lookupOf(codes);
        assertThatThrownBy(() -> lookup.items("USRQ_CTG")).isInstanceOf(MdmUnavailableException.class);
        assertThatThrownBy(() -> lookup.groupExists("USRQ_CTG")).isInstanceOf(MdmUnavailableException.class);
    }

    @Test
    void MDM_캐시가_꺼져_있으면_던진다() {
        MdmQueryCodeLookup lookup = lookupOf(null);
        assertThatThrownBy(() -> lookup.items("USRQ_CTG")).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> lookup.groupExists("USRQ_CTG")).isInstanceOf(IllegalStateException.class);
    }
}
