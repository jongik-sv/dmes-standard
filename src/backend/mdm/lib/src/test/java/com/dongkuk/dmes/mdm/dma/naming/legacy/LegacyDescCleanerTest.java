package com.dongkuk.dmes.mdm.dma.naming.legacy;

import static com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.RULE_BRACKET;
import static com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.RULE_BRACKET_NUMBER;
import static com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.RULE_BRACKET_UNWRAP;
import static com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.RULE_BROKEN;
import static com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.RULE_CAMEL;
import static com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.RULE_CODE_LIST;
import static com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.RULE_DIGIT;
import static com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.RULE_EDGE;
import static com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.RULE_FIRST_LINE;
import static com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.RULE_HANGUL_LATIN;
import static com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.RULE_HASH_NUMBER;
import static com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.RULE_SLASH_ABBR;
import static com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.RULE_SPACE;
import static com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.RULE_TAG;
import static com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.RULE_UNDERSCORE;
import static org.junit.jupiter.api.Assertions.assertEquals;

import com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner.CleanResult;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * 기존 컬럼 설명 다듬기(이관 설계 §7.1). 사례는 docs/조회결과_20261221_112206.xlsx(기존 컬럼 19,214행)의 실제 설명이다.
 */
class LegacyDescCleanerTest {

    static Stream<Arguments> realCases() {
        return Stream.of(
                // 바꿀 것 없음
                Arguments.of("이상유무", "이상유무", List.of()),
                Arguments.of("탈지약품보급량", "탈지약품보급량", List.of()),
                Arguments.of("소재/칼라/전환", "소재/칼라/전환", List.of()),
                // 1. 괄호
                Arguments.of("가동율(%)", "가동율", List.of(RULE_BRACKET)),
                Arguments.of("셋업시간[분]", "셋업시간", List.of(RULE_BRACKET)),
                Arguments.of("SPARE 6 (NUMBER)", "SPARE 6", List.of(RULE_BRACKET)),
                Arguments.of("예약품타입(P:제품, M:소재)", "예약품타입", List.of(RULE_BRACKET)),
                Arguments.of("3급 생산량(2013.09.19 개정)", "3급 생산량", List.of(RULE_BRACKET)),
                Arguments.of("Roll판정경도(HL)CTR2", "Roll 판정경도 CTR 2",
                        List.of(RULE_BRACKET, RULE_HANGUL_LATIN, RULE_DIGIT)),
                Arguments.of("CLEAR_OVEN_TEMP(1)", "CLEAR OVEN TEMP 1", List.of(RULE_BRACKET_NUMBER, RULE_UNDERSCORE)),
                Arguments.of("FINISH_OVEN_RC Fan(5) Setting Value", "FINISH OVEN RC Fan 5 Setting Value",
                        List.of(RULE_BRACKET_NUMBER, RULE_UNDERSCORE)),
                Arguments.of("이송가능코일종류V/H/C/M(세로/가로/일반/혼합)", "이송가능코일종류 V/H/C/M",
                        List.of(RULE_BRACKET, RULE_HANGUL_LATIN)),
                // 2. #숫자 → 번호숫자
                Arguments.of("#3 RPM", "번호3 RPM", List.of(RULE_HASH_NUMBER)),
                Arguments.of("#1 사용길이(m)", "번호1 사용길이", List.of(RULE_BRACKET, RULE_HASH_NUMBER)),
                Arguments.of("TENSION LEVELLER FLT#3 INTERMESH", "TENSION LEVELLER FLT 번호3 INTERMESH",
                        List.of(RULE_HASH_NUMBER)),
                Arguments.of("LAMINA #1PRESS ROLL PRESSURE_D", "LAMINA 번호1 PRESS ROLL PRESSURE D",
                        List.of(RULE_HASH_NUMBER, RULE_UNDERSCORE)),
                // 3. 끝 꼬리표 — 영문 + 숫자만 꼬리표다. _DS·_CS·_PH 는 밑줄 띄우기다.
                Arguments.of("SPM사용여부_L2", "SPM 사용여부 L2", List.of(RULE_TAG, RULE_HANGUL_LATIN)),
                Arguments.of("인산염PH_L2", "인산염 PH L2", List.of(RULE_TAG, RULE_HANGUL_LATIN)),
                Arguments.of("CoaterBot색상코드3_L2", "Coater Bot 색상코드3 L2",
                        List.of(RULE_TAG, RULE_CAMEL, RULE_HANGUL_LATIN)),
                Arguments.of("FINISH_TOP_APPLICATOR_NIP_DS", "FINISH TOP APPLICATOR NIP DS", List.of(RULE_UNDERSCORE)),
                Arguments.of("재질실적HR_30T_CS", "재질실적 HR 30 T CS",
                        List.of(RULE_UNDERSCORE, RULE_HANGUL_LATIN, RULE_DIGIT)),
                Arguments.of("시험NF_PH", "시험 NF PH", List.of(RULE_UNDERSCORE, RULE_HANGUL_LATIN)),
                // 4. 영문 낱말 분리
                Arguments.of("터치업발송_전화번호", "터치업발송 전화번호", List.of(RULE_UNDERSCORE)),
                Arguments.of("CHEMICAL_TOP_PICKUP_ROLL_SPEED", "CHEMICAL TOP PICKUP ROLL SPEED", List.of(RULE_UNDERSCORE)),
                Arguments.of("탈지ALK", "탈지 ALK", List.of(RULE_HANGUL_LATIN)),
                Arguments.of("ANN소둔Base번호", "ANN 소둔 Base 번호", List.of(RULE_HANGUL_LATIN)),
                Arguments.of("StdEntryXRaySet1_L2", "Std Entry X Ray Set 1 L2", List.of(RULE_TAG, RULE_CAMEL, RULE_DIGIT)),
                Arguments.of("PrimaryCoaterNIPPressA_L2", "Primary Coater NIP Press A L2", List.of(RULE_TAG, RULE_CAMEL)),
                Arguments.of("Channel3Vip13CosInfoPot2_L2", "Channel 3 Vip 13 Cos Info Pot 2 L2",
                        List.of(RULE_TAG, RULE_CAMEL, RULE_DIGIT)),
                Arguments.of("No1AlkaliConcentration_L2", "No 1 Alkali Concentration L2",
                        List.of(RULE_TAG, RULE_CAMEL, RULE_DIGIT)),
                Arguments.of("Std2OvenZoneRCFanRPM1_L2", "Std 2 Oven Zone RC Fan RPM 1 L2",
                        List.of(RULE_TAG, RULE_CAMEL, RULE_DIGIT)),
                Arguments.of("1CoaterBACK주속비APR", "1 Coater BACK 주속비 APR",
                        List.of(RULE_CAMEL, RULE_HANGUL_LATIN, RULE_DIGIT)),
                Arguments.of("물성실적색차전면DeltaACS값", "물성실적색차전면 Delta ACS 값", List.of(RULE_CAMEL, RULE_HANGUL_LATIN)),
                Arguments.of("Top06%길이_L2", "Top 06%길이 L2", List.of(RULE_TAG, RULE_DIGIT)),
                Arguments.of("원판 Ra D/S", "원판 Ra DS", List.of(RULE_SLASH_ABBR)),
                Arguments.of("수신 I/F SEQ", "수신 IF SEQ", List.of(RULE_SLASH_ABBR)),
                Arguments.of("기본T/H", "기본 TH", List.of(RULE_SLASH_ABBR, RULE_HANGUL_LATIN)),
                // 공백·기호·깨진 글자·여러 줄·코드 목록
                Arguments.of("\tRecord상태구분", "Record 상태구분", List.of(RULE_HANGUL_LATIN, RULE_SPACE)),
                Arguments.of("검사자ID, ", "검사자 ID", List.of(RULE_HANGUL_LATIN, RULE_SPACE, RULE_EDGE)),
                Arguments.of("송장No.", "송장 No", List.of(RULE_HANGUL_LATIN, RULE_EDGE)),
                Arguments.of("DA(+) %", "DA", List.of(RULE_BRACKET, RULE_EDGE)),
                Arguments.of("MES \uFFFD\uFFFD\uFFFD\uFFFD \uFFFD\uFFFDù\uFFFDȣ", "MES", List.of(RULE_BROKEN)),
                Arguments.of("\uFFFD\uFFFD\uFFFD\uFFFD", "", List.of(RULE_BROKEN)),
                Arguments.of("설비코드 \n인쇄기 : PR, \n검단기 : IS, \n임프린팅기 IM, ", "설비코드",
                        List.of(RULE_FIRST_LINE, RULE_SPACE)),
                Arguments.of("구분  T:강제종결  X:전환종결  D:삭제(MO 없음)", "구분",
                        List.of(RULE_BRACKET, RULE_CODE_LIST, RULE_SPACE)),
                Arguments.of("구분E:ERP,M:MES,A:APS(수동),P:APS(자동)", "구분", List.of(RULE_BRACKET, RULE_CODE_LIST)));
    }

    @ParameterizedTest(name = "{0} → {1}")
    @MethodSource("realCases")
    void 실제_설명을_다듬는다(String raw, String cleaned, List<String> rules) {
        assertEquals(new CleanResult(cleaned, rules), LegacyDescCleaner.clean(raw));
    }

    @Test
    void null과_빈_설명은_빈_문자열이다() {
        assertEquals(new CleanResult("", List.of()), LegacyDescCleaner.clean(null));
        assertEquals(new CleanResult("", List.of()), LegacyDescCleaner.clean(""));
        assertEquals(new CleanResult("", List.of()), LegacyDescCleaner.clean(" \t\n"));
    }

    @Test
    void 설명_전체가_괄호_안이면_괄호_글자만_뺀다() {
        assertEquals(new CleanResult("참고 값", List.of(RULE_BRACKET_UNWRAP)), LegacyDescCleaner.clean("(참고 값)"));
    }

    @Test
    void 닫히지_않은_괄호는_끝까지_빼고_짝_없는_닫는_괄호는_빈칸이다() {
        assertEquals(new CleanResult("검사일자", List.of(RULE_BRACKET)), LegacyDescCleaner.clean("검사일자(YYYYMMDD"));
        assertEquals(new CleanResult("코일 두께", List.of(RULE_BRACKET)), LegacyDescCleaner.clean("코일)두께"));
    }

    @Test
    void 겹친_괄호는_바깥_괄호까지_통째로_뺀다() {
        assertEquals(new CleanResult("배부코드", List.of(RULE_BRACKET)),
                LegacyDescCleaner.clean("배부코드(1:자동(반별),2:자동(월별),3:수동)"));
    }

    @Test
    void 분해_엔진의_따옴표와_숫자_자리는_앞뒤_기호로_보지_않는다() {
        assertEquals("\"수요가코드\"", LegacyDescCleaner.clean("\"수요가코드\"").cleaned());
        assertEquals("{N}번 방향", LegacyDescCleaner.clean("{N}번 방향").cleaned());
    }
}
