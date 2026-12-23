package com.dongkuk.dmes.mcm.ai.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.dongkuk.dmes.mcm.ai.agent.service.ScheduleSpec;
import java.time.LocalDateTime;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** AI 예약의 일정 — 구조화한 입력으로만 crontab 식을 만들고, 저장된 식에서 같은 입력을 되돌린다. */
class ScheduleSpecTest {

    private static void check(ScheduleSpec s, String cron, String text) {
        assertThat(s.cron().expression()).isEqualTo(cron);
        assertThat(s.describe()).isEqualTo(text);
        assertThat(ScheduleSpec.fromCron(cron)).isEqualTo(s);
    }

    @Test
    @DisplayName("매일·평일·매주·매월을 식으로 바꾸고 되돌린다")
    void roundTrip() {
        check(ScheduleSpec.of("DAILY", null, null, "07:00"), "0 7 * * *", "매일 07:00");
        check(ScheduleSpec.of("weekday", null, null, "18:30"), "30 18 * * 1-5", "평일 18:30");
        check(ScheduleSpec.of("WEEKLY", "3, 1,1", null, "07:05"), "5 7 * * 1,3", "매주 월·수 07:05");
        check(ScheduleSpec.of("WEEKLY", "7", null, "00:00"), "0 0 * * 7", "매주 일 00:00");
        check(ScheduleSpec.of("MONTHLY", null, 1, "09:00"), "0 9 1 * *", "매월 1일 09:00");
    }

    @Test
    @DisplayName("요일은 1=월, 7=일이다")
    void dayOfWeek() {
        LocalDateTime wed = LocalDateTime.of(2026, 12, 23, 12, 0);
        assertThat(ScheduleSpec.of("WEEKLY", "1", null, "07:00").cron().next(wed)).isEqualTo(LocalDateTime.of(2026, 12, 28, 7, 0));
        assertThat(ScheduleSpec.of("WEEKLY", "7", null, "07:00").cron().next(wed)).isEqualTo(LocalDateTime.of(2026, 12, 27, 7, 0));
        assertThat(ScheduleSpec.of("WEEKDAY", null, null, "07:00").cron().next(wed.plusDays(2))).isEqualTo(LocalDateTime.of(2026, 12, 28, 7, 0));
    }

    @Test
    @DisplayName("잘못된 값은 안내와 함께 거절한다. 1시간보다 잦은 식과 「한 번」 의 식은 되돌리지 않는다")
    void invalid() {
        assertThatThrownBy(() -> ScheduleSpec.of("DAILY", null, null, "7시")).hasMessageContaining("HH:mm");
        assertThatThrownBy(() -> ScheduleSpec.of("DAILY", null, null, "24:00")).hasMessageContaining("HH:mm");
        assertThatThrownBy(() -> ScheduleSpec.of("HOURLY", null, null, "07:00")).hasMessageContaining("한 번·매일·평일");
        assertThatThrownBy(() -> ScheduleSpec.of("WEEKLY", "", null, "07:00")).hasMessageContaining("요일");
        assertThatThrownBy(() -> ScheduleSpec.of("WEEKLY", "8", null, "07:00")).hasMessageContaining("요일");
        assertThatThrownBy(() -> ScheduleSpec.of("MONTHLY", null, 31, "07:00")).hasMessageContaining("1~28");
        for (String c : new String[]{"* * * * *", "*/5 7 * * *", "0,30 7 * * *", "0 7 1 1 *", "엉뚱", null}) assertThat(ScheduleSpec.fromCron(c)).as(String.valueOf(c)).isNull();
    }

    @Test
    @DisplayName("직접 설정 — crontab 식을 그대로 쓰고, 1시간보다 잦거나 날짜 하나로 고정한 식은 거절한다")
    void direct() {
        ScheduleSpec s = ScheduleSpec.of("CRON", null, null, null, null, " 0  9,14 * * 1-5 ");
        assertThat(s.cron().expression()).isEqualTo("0 9,14 * * 1-5");
        assertThat(s.timeText()).isNull();
        assertThat(s.describe()).isNotBlank();
        assertThat(ScheduleSpec.fromCron("0 9,14 * * 1-5")).isEqualTo(s);
        assertThat(ScheduleSpec.fromCron("0 7 31 * *").repeatTp()).as("매월은 28일까지라 직접 설정이다").isEqualTo("CRON");
        assertThat(ScheduleSpec.fromCron(ScheduleSpec.of("CRON", null, null, null, null, "0 7 * * *").cron().expression()).repeatTp()).isEqualTo("DAILY");
        assertThat(ScheduleSpec.of("CRON", null, null, null, null, "0 * * * *").describe()).isEqualTo("매시 정각");
        assertThatThrownBy(() -> ScheduleSpec.of("CRON", null, null, null, null, "*/30 * * * *")).hasMessageContaining("60분 이상");
        assertThatThrownBy(() -> ScheduleSpec.of("CRON", null, null, null, null, "0 7 24 12 *")).hasMessageContaining("「한 번」");
        assertThatThrownBy(() -> ScheduleSpec.of("CRON", null, null, null, null, null)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> ScheduleSpec.of("CRON", null, null, null, null, "0 25 * * *")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("한 번 — 일·월을 고정한 식이고, 연도는 다음 실행 시각에서 되돌린다")
    void once() {
        LocalDateTime now = LocalDateTime.of(2026, 12, 23, 19, 40);
        ScheduleSpec s = ScheduleSpec.of("ONCE", null, null, "19:55", "2026-12-23", null);
        assertThat(s.cron().expression()).isEqualTo("55 19 23 12 *");
        assertThat(s.cron().fixedDate()).isTrue();
        assertThat(s.describe()).isEqualTo("한 번 2026-12-23(수) 19:55");
        assertThat(s.firstRun(now)).isEqualTo(LocalDateTime.of(2026, 12, 23, 19, 55));
        assertThat(ScheduleSpec.fromCron("55 19 23 12 *", LocalDateTime.of(2026, 12, 23, 19, 55))).isEqualTo(s);
        assertThat(ScheduleSpec.fromCron("55 19 23 12 *")).isNull();
        assertThat(ScheduleSpec.fromCron("55 19 23 12 *", null)).isNull();
        assertThat(ScheduleSpec.fromCron("0 9 1 * *", now)).isEqualTo(ScheduleSpec.of("MONTHLY", null, 1, "09:00"));
        assertThat(ScheduleSpec.of("MONTHLY", null, 1, "09:00").cron().fixedDate()).isFalse();
    }

    @Test
    @DisplayName("한 번 — 지난 시각·1년 넘는 날짜·없는 날짜는 거절한다(그대로 두면 다음 해에 실행된다)")
    void onceInvalid() {
        LocalDateTime now = LocalDateTime.of(2026, 12, 23, 19, 55, 30);
        assertThatThrownBy(() -> ScheduleSpec.of("ONCE", null, null, "19:55", "2026-12-23", null).firstRun(now)).hasMessageContaining("지났습니다");
        assertThatThrownBy(() -> ScheduleSpec.of("ONCE", null, null, "07:00", "2028-01-03", null).firstRun(now)).hasMessageContaining("1년 안");
        assertThat(ScheduleSpec.of("ONCE", null, null, "07:00", "2027-01-03", null).firstRun(now)).isEqualTo(LocalDateTime.of(2027, 1, 3, 7, 0));
        for (String d : new String[]{null, "", "내일", "2026-02-30"}) {
            assertThatThrownBy(() -> ScheduleSpec.of("ONCE", null, null, "07:00", d, null)).as(String.valueOf(d)).hasMessageContaining("yyyy-MM-dd");
        }
    }
}
