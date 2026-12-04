package com.dongkuk.dmes.mcm.widget.chat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import com.dongkuk.dmes.mcm.widget.chat.llm.LlmImage;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmMessage;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** {@link LlmMessage}·{@link LlmImage} — 그림 칸과 그림 내용이 글자로 새지 않는지. */
class LlmMessageTest {

    @Test
    @DisplayName("그림 없는 만들기는 그대로이고 그림은 빈 목록이다")
    void withoutImages() {
        assertThat(LlmMessage.user("q")).isEqualTo(new LlmMessage(LlmMessage.USER, "q", List.of(), List.of(), null));
        assertThat(LlmMessage.user("q").images()).isEmpty();
        assertThat(LlmMessage.user("q", null)).isEqualTo(LlmMessage.user("q"));
        assertThat(LlmMessage.assistant("a").images()).isEmpty();
        assertThat(LlmMessage.toolResults(List.of()).images()).isEmpty();
    }

    @Test
    @DisplayName("toString 은 그림 내용을 보이지 않는다")
    void toStringHidesImage() {
        LlmImage image = new LlmImage("image/png", "QUJDREVGRw==");
        LlmMessage message = LlmMessage.user("q", List.of(image));
        assertThat(message.images()).containsExactly(image);
        assertThat(image.toString()).contains("image/png", "12자").doesNotContain("QUJDREVGRw");
        assertThat(message.toString()).contains("image/png").doesNotContain("QUJDREVGRw");
    }

    @Test
    @DisplayName("모르는 형식·빈 내용은 받지 않고, 오류에 내용이 없다")
    void rejectsBadImage() {
        assertThatIllegalArgumentException().isThrownBy(() -> new LlmImage("image/svg+xml", "QUJDREVGRw=="))
                .withMessageNotContaining("QUJDREVGRw");
        assertThatIllegalArgumentException().isThrownBy(() -> new LlmImage(null, "QQ=="));
        assertThatIllegalArgumentException().isThrownBy(() -> new LlmImage("image/png", " "));
        assertThatIllegalArgumentException().isThrownBy(() -> new LlmImage("image/png", null));
    }
}
