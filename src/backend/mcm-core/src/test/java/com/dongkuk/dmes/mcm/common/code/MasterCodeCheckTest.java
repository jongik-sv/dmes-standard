package com.dongkuk.dmes.mcm.common.code;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import org.junit.jupiter.api.Test;

/** {@link MasterCodeCheck} — 빈 값 통과, 항목 통과, 없는 값 거절, 장애·포트 없음은 「확인할 수 없음」으로 거절. */
class MasterCodeCheckTest {

    private final FakeMasterCodeLookup lookup = new FakeMasterCodeLookup().with("WIDGET_CTG", "PROD", "QUAL");

    @Test
    void 빈_값은_검사하지_않는다_포트가_없거나_장애여도() {
        assertThatCode(() -> MasterCodeCheck.require(null, "WIDGET_CTG", "위젯 분류", null)).doesNotThrowAnyException();
        assertThatCode(() -> MasterCodeCheck.require(null, "WIDGET_CTG", "위젯 분류", " ")).doesNotThrowAnyException();
        assertThatCode(() -> MasterCodeCheck.require(new FakeMasterCodeLookup().down(), "WIDGET_CTG", "위젯 분류", null))
                .doesNotThrowAnyException();
    }

    @Test
    void 항목에_있는_값은_통과한다() {
        assertThatCode(() -> MasterCodeCheck.require(lookup, "WIDGET_CTG", "위젯 분류", "PROD")).doesNotThrowAnyException();
    }

    @Test
    void 없는_값은_INVALID_VALUE_로_거절한다() {
        assertThatThrownBy(() -> MasterCodeCheck.require(lookup, "WIDGET_CTG", "위젯 분류", "XXX"))
                .isInstanceOfSatisfying(BusinessException.class,
                        e -> org.assertj.core.api.Assertions.assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_VALUE))
                .hasMessageContaining("위젯 분류 코드가 올바르지 않습니다: XXX");
    }

    @Test
    void 장애는_없는_값이_아니라_확인할_수_없음으로_거절한다() {
        assertThatThrownBy(() -> MasterCodeCheck.require(new FakeMasterCodeLookup().down(), "WIDGET_CTG", "위젯 분류", "PROD"))
                .isInstanceOfSatisfying(BusinessException.class,
                        e -> org.assertj.core.api.Assertions.assertThat(e.getErrorCode()).isEqualTo(ErrorCode.BUSINESS_ERROR))
                .hasMessageContaining(MasterCodeCheck.MSG_UNAVAILABLE);
    }

    @Test
    void 포트가_없으면_확인할_수_없음으로_거절한다() {
        assertThatThrownBy(() -> MasterCodeCheck.require(null, "WIDGET_CTG", "위젯 분류", "PROD"))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining(MasterCodeCheck.MSG_UNAVAILABLE);
    }
}
