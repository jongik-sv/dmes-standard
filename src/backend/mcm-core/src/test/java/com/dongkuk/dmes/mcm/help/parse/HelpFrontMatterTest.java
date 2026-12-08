package com.dongkuk.dmes.mcm.help.parse;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.dongkuk.dmes.mcm.help.model.HelpContact;
import com.dongkuk.dmes.mcm.help.model.HelpType;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class HelpFrontMatterTest {

    @Test
    void 값은_모두_글자로_읽는다() {
        HelpFrontMatter f = HelpFrontMatter.parse("---\n이름: 2026-12-04\n찾는 말: [ON, yes, 10]\n낱말: {무관: \"조건: 없음\"}\n---\n글");
        assertThat(f.required("이름")).isEqualTo("2026-12-04");
        assertThat(f.texts("찾는 말")).containsExactly("ON", "yes", "10");
        assertThat(f.mapTexts("낱말")).containsExactly("무관", "조건: 없음");
        assertThat(f.body()).isEqualTo("글");
    }

    @Test
    void 머리_정보가_없으면_본문만() {
        assertThat(HelpFrontMatter.parse("# 글\n---\n").body()).isEqualTo("# 글\n---\n");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "---\n이름: 가\n본문", // 닫히지 않음
            "---\n이름: [가\n---\n", // YAML 오류
            "---\n이름: 가\n이름: 나\n---\n", // 중복
            "---\n이름: !!java.net.URL [\"http://localhost\"]\n---\n", // 형 지정
            "---\n- 가\n---\n", // 맵이 아님
            "---\n이름: 가\n---\n", // 설명·화면 없음
            "---\n화면: m:a\n이름: {가: 나}\n설명: 다\n---\n", // 글자가 아님
            "---\n화면: m:a\n이름: 가\n설명: 나\n시험 질문: [다]\n---\n", // 줄 모양
    })
    void 잘못된_머리_정보는_거절한다(String raw) {
        assertThatThrownBy(() -> HelpDocParser.parse(HelpType.SCREEN, "a", "user", raw)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void 담당자는_user_md_에서만_읽고_이름_전화_없는_줄은_뺀다() {
        String raw = "---\n화면: m:a\n이름: 가\n설명: 나\n담당자:\n  - {이름: 홍길동(샘플), 부서: 정보기술팀, 전화: \"1001\", 메일: sample@example.com}\n"
                + "  - {이름: 전화없음}\n  - {이름: 둘째(샘플), 전화: 1002}\n---\n# 가\n";
        HelpDocParser.Parsed p = HelpDocParser.parse(HelpType.SCREEN, "a", "user", raw);
        assertThat(p.contacts()).containsExactly(new HelpContact("홍길동(샘플)", "정보기술팀", "1001", "sample@example.com"),
                new HelpContact("둘째(샘플)", null, "1002", null));
        assertThat(HelpDocParser.parse(HelpType.SCREEN, "a", "user-more", raw.replace("화면: m:a\n", "")).contacts()).isEmpty();
        assertThat(HelpDocParser.parse(HelpType.SCREEN, "a", "user", "---\n화면: m:a\n이름: 가\n설명: 나\n담당자: []\n---\n").contacts()).isEmpty();
        assertThatThrownBy(() -> HelpDocParser.parse(HelpType.SCREEN, "a", "user", "---\n화면: m:a\n이름: 가\n설명: 나\n담당자: 홍길동\n---\n"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void 담당자_원문은_키별로_읽고_빈_목록은_뺀다() {
        assertThat(HelpDocParser.contactBook("---\n기본:\n  - {이름: 가(샘플), 전화: \"1001\"}\nmdm: []\nmls:\n  - {이름: 나(샘플), 전화: \"3001\"}\n---\n# 담당자\n"))
                .containsOnlyKeys("기본", "mls")
                .containsEntry("mls", List.of(new HelpContact("나(샘플)", null, "3001", null)));
    }

    @Test
    void 시험_질문과_화면들을_읽는다() {
        HelpDocParser.Parsed p = HelpDocParser.parse(HelpType.FLOW, "flow:a", "user",
                "---\r\n이름: 가\r\n설명: 나\r\n화면들: [x, y]\r\n시험 질문:\r\n  - {질문: \"무엇?\", 절: \"다\"}\r\n---\r\n## 다\r\n");
        assertThat(p.flowScreens()).containsExactly("x", "y");
        assertThat(p.document().questions()).isEqualTo(List.of("무엇?"));
        assertThat(p.document().sections()).hasSize(1);
    }
}
