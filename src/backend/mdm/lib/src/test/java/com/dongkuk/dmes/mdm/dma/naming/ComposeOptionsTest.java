package com.dongkuk.dmes.mdm.dma.naming;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.mdm.dma.naming.ComposeOptions.ExtraWord;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * 이관 전용 분해 선택(기존 컬럼 이관 설계 §7.2) — 큰 덩어리 먼저, 추가 낱말(등록 전 용어 대상).
 * 사전은 {@link NamingFixtures#defaultDictionary()} 다(원재료·원재·코일·소둔배치·두께·아이디·편성·오차).
 */
class ComposeOptionsTest {

    private static final ComposeOptions BIG = new ComposeOptions(true, Map.of());

    private final ColumnNameComposer composer = new ColumnNameComposer(NamingFixtures.defaultDictionary());

    private static ComposeOptions extras(boolean bigChunkFirst, Object... keyCandAbbr) {
        Map<String, ExtraWord> map = new LinkedHashMap<>();
        for (int i = 0; i < keyCandAbbr.length; i += 3) {
            map.put((String) keyCandAbbr[i], new ExtraWord((Long) keyCandAbbr[i + 1], (String) keyCandAbbr[i + 2]));
        }
        return new ComposeOptions(bigChunkFirst, map);
    }

    private static List<String> surfaces(NameComposition c) {
        return c.tokens().stream().map(NameToken::surface).toList();
    }

    private static List<TokenStatus> statuses(NameComposition c) {
        return c.tokens().stream().map(NameToken::status).toList();
    }

    @ParameterizedTest
    @ValueSource(strings = {"원재료 코일두께", "원재료 코일두께 편차", "원자재 두께", "\"코일두께\" 편성", "근접코일", "", "  코일-아이디 "})
    void 선택을_끄면_기존_분해와_같다(String input) {
        NameComposition plain = composer.forward(input);

        assertEquals(plain, composer.forward(input, ComposeOptions.NONE));
        assertEquals(plain, composer.forward(input, null));
        assertEquals(plain, composer.forward(input, new ComposeOptions(false, Map.of())));
    }

    @Test
    void 큰_덩어리_먼저_사전으로_다_덮으면_쪼갠다() {
        NameComposition c = composer.forward("원재료 코일두께", BIG);

        assertEquals(List.of("원재료", "코일", "두께"), surfaces(c));
        assertEquals("RMTL_COIL_THK", c.physName());
    }

    @Test
    void 큰_덩어리_먼저_다_덮지_못하면_덩어리_전체가_미등록_하나다() {
        NameComposition plain = composer.forward("원재료 코일두께편차");
        NameComposition big = composer.forward("원재료 코일두께편차", BIG);

        assertEquals(List.of("원재료", "코일", "두께", "편차"), surfaces(plain));
        assertEquals(List.of("원재료", "코일두께편차"), surfaces(big));
        assertEquals(List.of(TokenStatus.MATCHED, TokenStatus.UNKNOWN), statuses(big));
        assertEquals("RMTL_***", big.physName());
        assertEquals("원재료 코일두께편차", big.logicalName());
        assertTrue(big.placeholder());
        assertEquals(List.of(1, 2), big.tokens().stream().map(NameToken::seq).toList());
    }

    @Test
    void 큰_덩어리_먼저_숫자만_있는_조각은_덮지_못한_것으로_보지_않는다() {
        NameComposition c = composer.forward("코일두께3", BIG);

        assertEquals(List.of("코일", "두께", "3"), surfaces(c));
        assertEquals(List.of(TokenStatus.MATCHED, TokenStatus.MATCHED, TokenStatus.UNKNOWN), statuses(c));
    }

    @Test
    void 추가_낱말은_CANDIDATE_로_찾고_가안_약어를_쓴다() {
        ComposeOptions options = extras(false, "탈지", 10L, "dgr");
        NameComposition c = composer.forward("탈지코일 두께", options);

        assertEquals(List.of("탈지", "코일", "두께"), surfaces(c));
        NameToken first = c.tokens().get(0);
        assertEquals(TokenStatus.CANDIDATE, first.status());
        assertNull(first.selected());
        assertTrue(first.candidates().isEmpty());
        assertEquals("DGR", first.abbr());
        assertEquals("DGR_COIL_THK", c.physName());
        assertEquals("탈지 코일 두께", c.logicalName());
        assertFalse(c.placeholder());
        assertEquals(new ExtraWord(10L, "dgr"), options.extraWordOf(first));
        assertNull(options.extraWordOf(c.tokens().get(1)));
    }

    @Test
    void 약어_없는_추가_낱말은_자리_표시다() {
        NameComposition c = composer.forward("코일 탈지", extras(false, "탈지", 10L, null));

        assertEquals(TokenStatus.CANDIDATE, c.tokens().get(1).status());
        assertEquals("COIL_***", c.physName());
        assertTrue(c.placeholder());
    }

    @Test
    void 더_길게_맞는_추가_낱말이_짧은_사전_용어보다_먼저다() {
        NameComposition c = composer.forward("코일두께편차", extras(false, "두께편차", 11L, "THK_DEV"));

        assertEquals(List.of("코일", "두께편차"), surfaces(c));
        assertEquals(List.of(TokenStatus.MATCHED, TokenStatus.CANDIDATE), statuses(c));
        assertEquals("COIL_THK_DEV", c.physName());
    }

    @Test
    void 같은_말이면_사전_용어가_추가_낱말보다_먼저다() {
        NameComposition c = composer.forward("코일", extras(false, "코일", 12L, "CL"));

        assertEquals(TokenStatus.MATCHED, c.tokens().get(0).status());
        assertEquals("COIL", c.physName());
    }

    @Test
    void 큰_덩어리_먼저와_추가_낱말을_함께_쓴다() {
        NameComposition one = composer.forward("탈지약품", extras(true, "탈지", 10L, "DGR"));
        NameComposition both = composer.forward("탈지약품", extras(true, "탈지", 10L, "DGR", "약품", 13L, "CHM"));

        assertEquals(List.of("탈지약품"), surfaces(one));
        assertEquals(List.of(TokenStatus.UNKNOWN), statuses(one));
        assertEquals(List.of("탈지", "약품"), surfaces(both));
        assertEquals(List.of(TokenStatus.CANDIDATE, TokenStatus.CANDIDATE), statuses(both));
        assertEquals("DGR_CHM", both.physName());
    }

    @Test
    void 추가_낱말_키는_정규화하고_같은_키는_대상_ID가_작은_값이다() {
        Map<String, ExtraWord> map = new LinkedHashMap<>();
        map.put("Temp", new ExtraWord(20L, "TMP"));
        map.put("T E-M P", new ExtraWord(5L, "TEMP"));
        map.put("  ", new ExtraWord(1L, "X"));
        map.put("레벨{N}", new ExtraWord(2L, "LV{N}"));
        ComposeOptions options = new ComposeOptions(false, map);

        assertEquals(Map.of("TEMP", new ExtraWord(5L, "TEMP")), options.extraWords());
        NameComposition c = composer.forward("코일 temp", options);
        assertEquals(List.of(TokenStatus.MATCHED, TokenStatus.CANDIDATE), statuses(c));
        assertEquals("COIL_TEMP", c.physName());
        assertEquals("코일 temp", c.logicalName());
    }

    @Test
    void 따옴표로_묶은_말도_추가_낱말에서_찾는다() {
        NameComposition c = composer.forward("\"탈지\" 두께", extras(false, "탈지", 10L, "DGR"));

        assertEquals(List.of(TokenStatus.CANDIDATE, TokenStatus.MATCHED), statuses(c));
        assertEquals("DGR_THK", c.physName());
    }

    @Test
    void 영문_낱말_통째로_켜면_영문_덩어리를_쪼개지_않는다() {
        ComposeOptions mig = ComposeOptions.migration(Map.of());

        NameComposition c = composer.forward("COILX 두께", mig);
        assertEquals(List.of("COILX", "두께"), surfaces(c));
        assertEquals(TokenStatus.UNKNOWN, c.tokens().get(0).status());
        assertTrue(c.placeholder());
    }

    @Test
    void 영문_낱말_통째로_켜도_통째로_맞는_영문은_용어로_찾는다() {
        NameComposition c = composer.forward("COILID 두께", ComposeOptions.migration(Map.of()));

        assertEquals(List.of("COILID", "두께"), surfaces(c));
        assertFalse(c.placeholder());
    }

    @Test
    void 이관_선택은_영문_낱말_통째로만_켜고_큰_덩어리_먼저는_끈다() {
        ComposeOptions mig = ComposeOptions.migration(Map.of());

        assertFalse(mig.bigChunkFirst());
        assertTrue(mig.latinWholeWord());
        assertFalse(new ComposeOptions(true, Map.of()).latinWholeWord());
    }

    @Test
    void 이관_분해는_일부만_덮인_덩어리도_덮인_조각은_용어로_덮지_못한_조각만_미등록으로_자른다() {
        TermEntry group = NamingFixtures.term(211L, "그룹", "GRP", null, null, null);
        TermEntry seq = NamingFixtures.term(212L, "순서", "SEQ", null, null, "[\"일련\"]");
        TermEntry no = NamingFixtures.term(213L, "번호", "NO", null, null, null);
        ColumnNameComposer c = new ColumnNameComposer(TermDictionary.of(List.of(group, seq, no)));

        NameComposition n = c.forward("병합그룹일련번호", ComposeOptions.migration(Map.of()));
        assertEquals(List.of("병합", "그룹", "일련", "번호"), surfaces(n));
        assertEquals(List.of(TokenStatus.UNKNOWN, TokenStatus.MATCHED, TokenStatus.SYNONYM, TokenStatus.MATCHED), statuses(n));
        assertEquals("***_GRP_SEQ_NO", n.physName());
        assertEquals("병합 그룹 일련 번호", n.logicalName());
        assertTrue(n.placeholder());
        // 큰 덩어리 먼저(선택을 켜면)는 예전처럼 통째로 하나
        assertEquals(List.of("병합그룹일련번호"), surfaces(c.forward("병합그룹일련번호", new ComposeOptions(true, Map.of(), true))));
        // 컬럼 관리(선택 없음)와 같다
        assertEquals(surfaces(c.forward("병합그룹일련번호")), surfaces(n));
    }

    @Test
    void 이관_분해도_한_글자_미등록은_이웃_한_글자와_묶는다() {
        TermEntry root = NamingFixtures.term(221L, "근", "ROOT", null, null, null);
        ColumnNameComposer c = new ColumnNameComposer(TermDictionary.of(List.of(root, NamingFixtures.COIL)));

        assertEquals(List.of("근접", "코일"), surfaces(c.forward("근접코일", ComposeOptions.migration(Map.of()))));
    }
    @Test
    void 영문_낱말은_약어를_대소문자_무시로_찾는다() {
        ComposeOptions mig = ComposeOptions.migration(Map.of());

        for (String word : List.of("Coil", "coil", "COIL")) {
            NameComposition c = composer.forward(word + " 두께", mig);
            assertEquals(List.of(word, "두께"), surfaces(c));
            assertEquals(TokenStatus.MATCHED, c.tokens().get(0).status(), word);
            assertEquals("COIL_THK", c.physName(), word);
            assertFalse(c.placeholder(), word);
        }
    }

    @Test
    void 영문_낱말은_영문명도_대소문자_무시로_찾는다() {
        TermEntry speed = NamingFixtures.term(91L, "속도", "SPD", "Speed", null, null);
        ColumnNameComposer withSpeed = new ColumnNameComposer(TermDictionary.of(List.of(speed, NamingFixtures.THICKNESS)));

        NameComposition c = withSpeed.forward("SPEED 두께", ComposeOptions.migration(Map.of()));
        assertEquals(TokenStatus.MATCHED, c.tokens().get(0).status());
        assertEquals("SPD_THK", c.physName());
    }

    @Test
    void 영문_낱말_찾기는_이관_선택에서만_쓴다() {
        NameComposition c = composer.forward("Coil 두께", BIG);
        assertEquals(TokenStatus.UNKNOWN, c.tokens().get(0).status()); // 컬럼 사전 화면 분해는 약어로 찾지 않는다
    }

    @Test
    void 덩어리_조각은_큰_덩어리_먼저와_달리_사전_최장_일치로_자르고_숫자와_영문_낱말을_구분한다() {
        TermEntry gubun = NamingFixtures.term(81L, "구분", "DIV", null, null, null);
        TermEntry front = NamingFixtures.term(82L, "전면", "FRNT", null, null, null);
        ColumnNameComposer c = new ColumnNameComposer(TermDictionary.of(List.of(gubun, front, NamingFixtures.COIL)));

        // 분해는 큰 덩어리 먼저라 통째로 모름 — 조각은 수지(모름)·구분·전면·1(숫자)
        assertEquals(TokenStatus.UNKNOWN, c.forward("수지구분전면1", BIG).tokens().get(0).status());
        assertEquals(List.of(new ColumnNameComposer.ChunkPiece("수지", false, false), new ColumnNameComposer.ChunkPiece("구분", true, false),
                new ColumnNameComposer.ChunkPiece("전면", true, false), new ColumnNameComposer.ChunkPiece("1", false, true)),
                c.chunkPieces("수지구분전면1"));
        // 하나도 덮지 못하면 조각 하나(모르는 글자는 잇는다)
        assertEquals(List.of(new ColumnNameComposer.ChunkPiece("탈지약품보급량", false, false)), c.chunkPieces("탈지약품보급량"));
        // 영문자만이면 쪼개지 않는다 — 약어로 찾으면 덮임
        assertEquals(List.of(new ColumnNameComposer.ChunkPiece("Coil", true, false)), c.chunkPieces("Coil"));
        assertEquals(List.of(new ColumnNameComposer.ChunkPiece("Coater", false, false)), c.chunkPieces("Coater"));
        assertEquals(List.of(), c.chunkPieces(" "));
    }

    // ── 낱말 바꾸기(2026-12-21) — 「누」 → 누계량 ─────────────────────

    private static final TermEntry SOMO = NamingFixtures.term(201L, "소모", "CNSM", null, null, null);
    private static final TermEntry WEIGH = NamingFixtures.term(202L, "계량", "MEA", null, null, null);
    private static final TermEntry ADJUST = NamingFixtures.term(203L, "조정", "ADJ", null, null, null);

    private static Map<String, ExtraWord> words(String... ws) {
        Map<String, ExtraWord> m = new LinkedHashMap<>();
        for (int i = 0; i < ws.length; i++) {
            m.put(ws[i], new ExtraWord(300L + i, null));
        }
        return m;
    }

    @Test
    void 추가_낱말이_없으면_소모누계량은_소모_누_계량으로_잘린다() {
        ColumnNameComposer c = new ColumnNameComposer(TermDictionary.of(List.of(SOMO, WEIGH, ADJUST)));

        NameComposition n = c.forward("소모누계량 조정", ComposeOptions.migration(Map.of()));
        assertEquals(List.of("소모", "누", "계량", "조정"), surfaces(n));
        assertEquals(List.of(TokenStatus.MATCHED, TokenStatus.UNKNOWN, TokenStatus.MATCHED, TokenStatus.MATCHED), statuses(n));
        assertEquals(List.of("소모", "누", "계량"), c.chunkPieces("소모누계량").stream().map(ColumnNameComposer.ChunkPiece::surface).toList());
    }

    @Test
    void 추가_낱말_누계량은_같은_자리_누보다_길어_소모_누계량으로_자른다() {
        ColumnNameComposer c = new ColumnNameComposer(TermDictionary.of(List.of(SOMO, WEIGH, ADJUST)));

        NameComposition n = c.forward("소모누계량 조정", ComposeOptions.migration(words("누계량")));
        assertEquals(List.of("소모", "누계량", "조정"), surfaces(n));
        assertEquals(List.of(TokenStatus.MATCHED, TokenStatus.CANDIDATE, TokenStatus.MATCHED), statuses(n));
        assertEquals("CNSM_***_ADJ", n.physName()); // 약어 없는 추가 낱말 — *** 자리라 용어 대기로 남는다
        assertTrue(n.placeholder());
        assertEquals(List.of(new ColumnNameComposer.ChunkPiece("소모", true, false, false),
                        new ColumnNameComposer.ChunkPiece("누계량", true, false, true)),
                c.chunkPieces("소모누계량", new ComposeOptions(false, words("누계량"))));
    }

    @Test
    void 두_낱말_누계_량이면_소모_누계_량이다() {
        ColumnNameComposer c = new ColumnNameComposer(TermDictionary.of(List.of(SOMO, WEIGH)));

        NameComposition n = c.forward("소모누계량", ComposeOptions.migration(words("누계", "량")));
        assertEquals(List.of("소모", "누계", "량"), surfaces(n));
        assertEquals(List.of(TokenStatus.MATCHED, TokenStatus.CANDIDATE, TokenStatus.CANDIDATE), statuses(n));
    }

    @Test
    void 소모가_사전에_없으면_소모는_미등록_누계량은_추가_낱말이다() {
        ColumnNameComposer c = new ColumnNameComposer(TermDictionary.of(List.of(WEIGH)));

        NameComposition n = c.forward("소모누계량", ComposeOptions.migration(words("누계량")));
        assertEquals(List.of("소모", "누계량"), surfaces(n));
        assertEquals(List.of(TokenStatus.UNKNOWN, TokenStatus.CANDIDATE), statuses(n));
        // 큰 덩어리 먼저를 켜면 통째로 미등록
        assertEquals(List.of(TokenStatus.UNKNOWN), statuses(c.forward("소모누계량", new ComposeOptions(true, words("누계량"), true))));
        assertEquals(List.of(new ColumnNameComposer.ChunkPiece("소모", false, false, false),
                        new ColumnNameComposer.ChunkPiece("누계량", true, false, true)),
                c.chunkPieces("소모누계량", new ComposeOptions(false, words("누계량"))));
    }

    @Test
    void 사전에_긴_용어가_생기면_그_용어가_추가_낱말보다_먼저다() {
        TermEntry rework = NamingFixtures.term(204L, "재처리", "RPROC", null, null, null);
        TermEntry coil = NamingFixtures.term(205L, "코일", "COIL", null, null, null);
        ColumnNameComposer c = new ColumnNameComposer(TermDictionary.of(List.of(rework, coil)));

        // 「재」 가 추가 낱말이어도 재처리(3글자)가 더 길게 맞는다
        assertEquals(List.of("코일", "재처리"), surfaces(c.forward("코일재처리", ComposeOptions.migration(words("재")))));
    }
}
