package com.dongkuk.dmes.mcm.adapter;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.cactus.mdm.MdmDefinitionLookup;
import com.dongkuk.dmes.cactus.mdm.MdmMasterCodes;
import com.dongkuk.dmes.cactus.mdm.MdmUnavailableException;
import com.dongkuk.dmes.mcm.dept.DeptUnavailableException;
import com.dongkuk.dmes.mcm.dept.Depts;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import com.dongkuk.dmes.mdm.engine.code.CodeResolver.CodeListEntry;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeHeader;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeItemRow;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeRows;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeVersionRow;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;

/** 부서 = MDM 마루 코드 DEPT — 목록·이름·영문 이름·상위 부서(ATTR01), 장애·꺼짐은 DeptUnavailableException(실패 닫힘). */
class MdmDeptLookupTest {

    private static final BigDecimal V1 = new BigDecimal("1.000");
    private static final BigDecimal OPEN = new BigDecimal("9999.000");
    private static final Clock NOW = Clock.fixed(Instant.parse("2026-12-14T00:00:00Z"), ZoneOffset.UTC);

    private final MdmMasterCodes codes = mock(MdmMasterCodes.class);
    private final MdmDefinitionLookup defs = mock(MdmDefinitionLookup.class);

    private MdmDeptLookup lookupOf(MdmMasterCodes c, MdmDefinitionLookup d) {
        StaticListableBeanFactory beans = new StaticListableBeanFactory();
        if (c != null) beans.addBean("mdmMasterCodes", c);
        if (d != null) beans.addBean("mdmDefinitionLookup", d);
        return new MdmDeptLookup(beans.getBeanProvider(MdmMasterCodes.class), beans.getBeanProvider(MdmDefinitionLookup.class), NOW);
    }

    private static CodeItemRow item(String code, BigDecimal from, BigDecimal to, String upper) {
        List<String> attrs = new ArrayList<>(Arrays.asList(new String[10]));
        attrs.set(0, upper);
        return new CodeItemRow(code, from, to, code, null, 10, Arrays.asList(new String[5]), attrs);
    }

    private void deptRows(List<CodeItemRow> items) {
        CodeRows rows = new CodeRows(new CodeHeader("DEPT", "INUSE"),
                List.of(new CodeVersionRow(V1, "RELEASED", LocalDateTime.of(2026, 1, 1, 0, 0), LocalDateTime.of(9999, 12, 31, 0, 0))),
                items, List.of(), List.of());
        when(defs.code("DEPT")).thenReturn(Optional.of(rows));
        when(defs.codeAt("DEPT", V1)).thenReturn(Optional.of(rows));
    }

    @Test
    void 목록_순서_이름_영문_이름_상위_부서를_싣는다() {
        when(codes.list("DEPT", null)).thenReturn(List.of(
                new CodeListEntry("DEPT_001", "경영지원본부", "Management Support HQ", 10),
                new CodeListEntry("DEPT_002", "정보기술팀", " ", 20)));
        deptRows(List.of(item("DEPT_001", V1, OPEN, null), item("DEPT_002", V1, OPEN, "DEPT_001"),
                item("DEPT_002", new BigDecimal("0.000"), V1, "OLD"))); // 지난 버전 줄은 쓰지 않는다

        Depts d = lookupOf(codes, defs).snapshot();

        assertThat(d.all()).containsExactly(
                new Depts.Dept("DEPT_001", "경영지원본부", "Management Support HQ", null),
                new Depts.Dept("DEPT_002", "정보기술팀", null, "DEPT_001"));
        assertThat(d.chain("DEPT_002")).containsExactly("DEPT_002", "DEPT_001");
    }

    @Test
    void 정의_조회_빈이_없으면_상위_부서_없이_준다() {
        when(codes.list("DEPT", null)).thenReturn(List.of(new CodeListEntry("DEPT_002", "정보기술팀", null, 20)));
        assertThat(lookupOf(codes, null).snapshot().find("DEPT_002")).get()
                .extracting(Depts.Dept::upperCode).isNull();
    }

    @Test
    void 빈_목록이면_빈_부서다() {
        when(codes.list("DEPT", null)).thenReturn(List.of());
        assertThat(lookupOf(codes, defs).snapshot().all()).isEmpty();
    }

    @Test
    void MDM_을_받을_수_없으면_DeptUnavailableException_표시_전용은_빈_목록() {
        when(codes.list(any(), any())).thenThrow(new MdmUnavailableException("down"));
        MdmDeptLookup lookup = lookupOf(codes, defs);
        assertThatThrownBy(lookup::snapshot).isInstanceOf(DeptUnavailableException.class)
                .hasMessage(DeptUnavailableException.MESSAGE);
        assertThat(lookup.snapshotOrEmpty().all()).isEmpty();
    }

    @Test
    void MDM_캐시가_꺼져_있으면_DeptUnavailableException() {
        assertThatThrownBy(() -> lookupOf(null, null).snapshot()).isInstanceOf(DeptUnavailableException.class);
    }
}
