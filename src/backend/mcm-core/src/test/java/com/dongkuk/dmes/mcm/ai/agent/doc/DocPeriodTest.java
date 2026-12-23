package com.dongkuk.dmes.mcm.ai.agent.doc;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** 요청에 짚은 기간을 읽는 규칙. 조회와 견주는 것은 DocDeskOraTest 가 본다. */
class DocPeriodTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 23);

    @ParameterizedTest
    @CsvSource({"11월 폐기소모 현황, 2026-11-01~2026-11-30", "12월 소모, 2026-12-01~2026-12-31", "2025년 3월 소모, 2025-03-01~2025-03-31", "9~11월 소모, 2026-09-01~2026-11-30",
            "9월부터 11월까지, 2026-09-01~2026-11-30", "3분기 실적, 2026-07-01~2026-09-30", "지난달 소모, 2026-11-01~2026-11-30", "이번 달 소모, 2026-12-01~2026-12-31",
            "- 기간: 2026-11-01~2026-11-15, 2026-11-01~2026-11-15", "2026-11-01~11-30 소모, 2026-11-01~2026-11-30", "2026.10 소모, 2026-10-01~2026-10-31", "11월 소모를 12월 25일 7시에 만들어줘, 2026-11-01~2026-11-30"})
    void named(String text, String span) {
        assertThat(DocPeriod.named(text, TODAY)).hasToString(span);
    }

    @ParameterizedTest
    @CsvSource({"최근 3개월 추이", "재고 현황", "매월 1일 07:00", "12월 25일에 만들어줘", "품목 100개"})
    void notNamed(String text) {
        assertThat(DocPeriod.named(text, TODAY)).isNull();
    }

    @ParameterizedTest
    @CsvSource({"2026년 11월 부재료 현황, 지난달 부재료 현황", "11월은 {{a.B}}원입니다, 지난달은 {{a.B}}원입니다", "12월 소모, 이번 달 소모", "기간은 2026-11-01부터 2026-11-30까지, 기간은 지난달 1일부터 지난달 말일까지",
            "11월 1일~11월 30일, 지난달 1일~지난달 말일", "2026-11-01 ~ 11-30, 지난달 1일 ~ 지난달 말일", "2026.11.01~11.30 소모, 지난달 1일~지난달 말일 소모", "2026-11-01 ~ 11-15, 지난달 1일 ~ 2026-11-15", "2025년 11월 소모, 2025년 11월 소모", "9~11월 소모, 9~11월 소모", "9월 ~ 11월 소모, 9월 ~ 11월 소모", "10월 소모, 10월 소모", "11월 15일 소모, 11월 15일 소모", "2026-11 소모, 지난달 소모", "상위 11개, 상위 11개"})
    void relative(String text, String to) {
        assertThat(DocPeriod.relative(text, TODAY)).isEqualTo(to);
    }

    @ParameterizedTest
    @CsvSource({"지난달 소모, true", "이번 달 소모, true", "11월 소모, false", "10월 대비 지난달 소모, false", "재고 현황, false"})
    void saidRelative(String text, boolean yes) {
        assertThat(DocPeriod.saidRelative(text)).isEqualTo(yes);
    }

    @ParameterizedTest
    @CsvSource({"2026-11-01, prevMonthStart", "2026-11-30, prevMonthEnd", "2026-12-01, monthStart", "2026-12-31, monthEnd", "2026-11-15, 2026-11-15", "폐기소모, 폐기소모", "prevMonthStart, prevMonthStart"})
    void relativeValue(String value, String to) {
        assertThat(DocPeriod.relativeValue(value, TODAY)).isEqualTo(to);
    }

    @Test
    @DisplayName("1월에 말한 11월은 지난해 11월이다")
    void lastYear() {
        assertThat(DocPeriod.named("11월 소모", LocalDate.of(2027, 1, 5))).hasToString("2026-11-01~2026-11-30");
    }
}
