package com.dongkuk.dmes.cactus.mdm;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.cactus.web.inbound.Lov;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import com.dongkuk.dmes.mdm.engine.code.CodeResolver;
import com.dongkuk.dmes.mdm.engine.code.CodeResolver.CodeListEntry;
import com.dongkuk.dmes.mdm.engine.code.DefaultCodeResolver;
import com.dongkuk.dmes.mdm.engine.spi.CodeEffLookup;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeCateRow;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeHeader;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeItemRow;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeRows;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeVersionRow;
import org.junit.jupiter.api.Test;

/** 마루 코드 목록 창구와 콤보 제공자 — 목차는 대역, 해석은 엔진 {@link DefaultCodeResolver} 그대로(2026-12-05 TB_SEC_CODE_* 대체). */
class MdmMasterCodesTest {

    private static final BigDecimal V1 = new BigDecimal("1.000");
    private static final BigDecimal OPEN = new BigDecimal("9999");
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-12-05T03:00:00Z"), ZoneOffset.UTC);

    /** 코드 ID → 목차·본문 행. 받을 수 없음을 흉내 내려면 {@link #down} 을 켠다. */
    private static final class FakeCodes implements CodeLookup, CodeEffLookup {
        final Map<String, CodeRows> rows = new HashMap<>();
        boolean down;

        @Override
        public Optional<CodeRows> code(String id) {
            if (down) throw new MdmUnavailableException("MDM 코드 정의를 받을 수 없습니다: CODE [" + id + "]");
            return Optional.ofNullable(rows.get(id));
        }

        @Override
        public Optional<Set<String>> codes(String id, BigDecimal ver, String cateId) {
            return Optional.empty(); // 해석기가 행으로 계산한다
        }
    }

    private static CodeItemRow item(String code, String name, int seq) {
        return new CodeItemRow(code, V1, OPEN, name, null, seq, Arrays.asList(new String[5]), Arrays.asList(new String[10]));
    }

    /** 속성 칸(attr01~)을 앞에서부터 채운 항목. */
    private static CodeItemRow item(String code, String name, int seq, String alterName, BigDecimal from, BigDecimal to, String... attrs) {
        String[] a = new String[10];
        System.arraycopy(attrs, 0, a, 0, attrs.length);
        return new CodeItemRow(code, from, to, name, alterName, seq, Arrays.asList(new String[5]), Arrays.asList(a));
    }

    private static CodeRows code(String id, String status, List<CodeVersionRow> versions, CodeItemRow... items) {
        List<CodeCateRow> cates = new ArrayList<>();
        cates.add(new CodeCateRow("BASE", V1, OPEN, "REGEX", ".*", "CODE"));
        cates.add(new CodeCateRow("ODD", V1, OPEN, "REGEX", "^(PROD|LOGI)$", "CODE"));
        return new CodeRows(new CodeHeader(id, status), versions, List.of(items), cates, List.of());
    }

    private static List<CodeVersionRow> released() {
        return List.of(new CodeVersionRow(V1, "RELEASED", LocalDateTime.of(2026, 1, 1, 0, 0), LocalDateTime.of(9999, 12, 31, 0, 0)));
    }

    private final FakeCodes fake = new FakeCodes();
    private final MdmMasterCodes codes = new MdmMasterCodes(fake, new DefaultCodeResolver(fake, fake), CLOCK);

    {
        fake.rows.put("WIDGET_CTG", code("WIDGET_CTG", "INUSE", released(),
                item("TOOL", "도구", 50), item("COMMON", "공통", 10), item("PROD", "생산", 20), item("LOGI", "물류", 40)));
    }

    @Test
    void 목록은_SEQ_순서이고_ROOT_와_빈_카테고리는_BASE_다() {
        List<String> base = List.of("COMMON", "PROD", "LOGI", "TOOL");
        assertThat(codes.list("WIDGET_CTG", null)).extracting(CodeListEntry::code).containsExactlyElementsOf(base);
        assertThat(codes.list("WIDGET_CTG", "ROOT")).extracting(CodeListEntry::code).containsExactlyElementsOf(base);
        assertThat(codes.list("WIDGET_CTG", "root")).extracting(CodeListEntry::code).containsExactlyElementsOf(base);
        assertThat(codes.list(" WIDGET_CTG ", " ")).extracting(CodeListEntry::code).containsExactlyElementsOf(base);
        assertThat(codes.list("WIDGET_CTG", "ODD")).extracting(CodeListEntry::code).containsExactly("PROD", "LOGI");
    }

    @Test
    void 없는_코드_DEPRECATED_빈_ID_는_빈_목록이다() {
        fake.rows.put("OLD", code("OLD", "DEPRECATED", released(), item("A", "가", 1)));
        assertThat(codes.list("NOPE", null)).isEmpty();
        assertThat(codes.list("OLD", null)).isEmpty();
        assertThat(codes.list(null, null)).isEmpty();
        assertThat(codes.list(" ", null)).isEmpty();
    }

    @Test
    void 쓸_수_있는_코드는_있고_DEPRECATED_가_아니고_적용_버전이_있는_것이다() {
        fake.rows.put("OLD", code("OLD", "DEPRECATED", released(), item("A", "가", 1)));
        fake.rows.put("DRAFT_ONLY", code("DRAFT_ONLY", "CREATED",
                List.of(new CodeVersionRow(V1, "DRAFT", null, null)), item("A", "가", 1)));
        assertThat(codes.usable("WIDGET_CTG")).isTrue();
        assertThat(codes.usable("OLD")).isFalse();
        assertThat(codes.usable("DRAFT_ONLY")).isFalse();
        assertThat(codes.usable("NOPE")).isFalse();
        assertThat(codes.usable(null)).isFalse();
        assertThat(codes.usable("")).isFalse();
    }

    @Test
    void 받을_수_없으면_창구는_던지고_콤보_제공자는_빈_목록을_준다() {
        fake.down = true;
        assertThatThrownBy(() -> codes.list("WIDGET_CTG", null)).isInstanceOf(MdmUnavailableException.class);
        assertThatThrownBy(() -> codes.usable("WIDGET_CTG")).isInstanceOf(MdmUnavailableException.class);
        assertThat(new MdmMasterCodeProvider(codes).findMasterCodeLov("WIDGET_CTG", null)).isEmpty();
    }

    @Test
    void 콤보_제공자는_코드_이름을_LoV_로_바꾸고_이름이_없으면_코드를_쓴다() {
        fake.rows.put("NONAME", code("NONAME", "INUSE", released(), item("X1", null, 1)));
        MdmMasterCodeProvider provider = new MdmMasterCodeProvider(codes);

        List<Lov> rows = provider.findMasterCodeLov("WIDGET_CTG", "ROOT");
        assertThat(rows).extracting(Lov::getValue).containsExactly("COMMON", "PROD", "LOGI", "TOOL");
        assertThat(rows).extracting(Lov::getDisplayValue).containsExactly("공통", "생산", "물류", "도구");
        assertThat(rows).extracting(Lov::getMasterCode).containsOnly("WIDGET_CTG");
        assertThat(provider.findMasterCodeLov("NONAME", null)).extracting(Lov::getDisplayValue).containsExactly("X1");
        assertThat(provider.findMasterCodeLov("", null)).isEmpty();
    }

    @Test
    void 해석기_오류도_콤보는_빈_목록으로_막는다() {
        CodeResolver failing = mock(CodeResolver.class);
        when(failing.codeList(anyString(), any(), any())).thenThrow(new IllegalStateException("x"));
        assertThat(new MdmMasterCodeProvider(new MdmMasterCodes(fake, failing, CLOCK)).findMasterCodeLov("WIDGET_CTG", null)).isEmpty();
    }

    @Test
    void 항목_목록은_목록과_같은_순서에_값이_있는_속성_칸만_싣는다() {
        fake.rows.put("NOTICE_CTG", code("NOTICE_CTG", "INUSE", released(),
                item("URGENT", "긴급", 30, "Urgent", V1, OPEN, "danger"),
                item("NORMAL", "일반", 10, null, V1, OPEN, "neutral", " ", null, "x4"),
                item("MAINT", "점검", 20, null, V1, OPEN)));

        List<MdmMasterCodes.Item> items = codes.items("NOTICE_CTG", null);
        assertThat(items).extracting(MdmMasterCodes.Item::code).containsExactly("NORMAL", "MAINT", "URGENT");
        assertThat(items.get(0).attrs()).containsExactly(Map.entry("ATTR01", "neutral"), Map.entry("ATTR04", "x4"));
        assertThat(items.get(1).attrs()).isEmpty();
        assertThat(items.get(2).attrs()).containsExactly(Map.entry("ATTR01", "danger"));
        assertThat(items.get(2).alterName()).isEqualTo("Urgent");
        assertThat(codes.items("NOPE", null)).isEmpty();
        assertThat(codes.items(" ", null)).isEmpty();
    }

    @Test
    void 항목_속성은_지금_적용_버전의_행에서_읽는다() {
        BigDecimal v2 = new BigDecimal("2.000");
        List<CodeVersionRow> versions = List.of(
                new CodeVersionRow(V1, "RELEASED", LocalDateTime.of(2026, 1, 1, 0, 0), LocalDateTime.of(2026, 12, 1, 0, 0)),
                new CodeVersionRow(v2, "RELEASED", LocalDateTime.of(2026, 12, 1, 0, 0), LocalDateTime.of(9999, 12, 31, 0, 0)));
        fake.rows.put("NOTICE_CTG", code("NOTICE_CTG", "INUSE", versions,
                item("MAINT", "점검", 20, null, V1, v2, "neutral"),
                item("MAINT", "점검", 20, null, v2, OPEN, "warning")));

        assertThat(codes.items("NOTICE_CTG", null)).singleElement()
                .satisfies(i -> assertThat(i.attrs()).containsExactly(Map.entry("ATTR01", "warning")));
    }

    @Test
    void 콤보_제공자는_다른_이름과_속성을_LoV_에_싣는다() {
        fake.rows.put("NOTICE_CTG", code("NOTICE_CTG", "INUSE", released(),
                item("NORMAL", "일반", 10, null, V1, OPEN, "neutral"),
                item("URGENT", "긴급", 30, "Urgent", V1, OPEN, "danger")));

        List<Lov> rows = new MdmMasterCodeProvider(codes).findMasterCodeLov("NOTICE_CTG", "ROOT");
        assertThat(rows).extracting(Lov::getValue).containsExactly("NORMAL", "URGENT");
        assertThat(rows).extracting(Lov::getAttrs)
                .containsExactly(Map.of("ATTR01", "neutral"), Map.of("ATTR01", "danger"));
        assertThat(rows).extracting(Lov::getAlterName).containsExactly(null, "Urgent");
        // 속성이 없는 코드는 빈 맵 — JSON 에 싣지 않는다
        assertThat(new MdmMasterCodeProvider(codes).findMasterCodeLov("WIDGET_CTG", null))
                .allSatisfy(l -> assertThat(l.getAttrs()).isEmpty());
    }
}
