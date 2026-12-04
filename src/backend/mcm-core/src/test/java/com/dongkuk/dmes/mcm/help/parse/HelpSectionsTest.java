package com.dongkuk.dmes.mcm.help.parse;

import static org.assertj.core.api.Assertions.assertThat;

import com.dongkuk.dmes.mcm.help.model.HelpSection;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

/** 절·절 주소 — 생성기(JS)와 같은 시험 자료 {@code scripts/help/fixtures/sections.json} 을 저장소에서 읽는다. */
class HelpSectionsTest {

    /** 작업 디렉터리 = src/backend/mcm-core. */
    private static final Path FIXTURE = Path.of("../../../scripts/help/fixtures/sections.json");

    static Stream<JsonNode> cases() throws IOException {
        return StreamSupport.stream(new ObjectMapper().readTree(Files.readString(FIXTURE)).spliterator(), false);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("cases")
    void 공통_시험_자료와_같다(JsonNode c) {
        List<String> expected = new ArrayList<>();
        c.get("sections").forEach(s -> expected.add(s.get("title").asText() + "|" + s.get("slug").asText() + "|" + s.get("level").asInt()));
        List<HelpSection> actual = HelpSections.parse(HelpFrontMatter.parse(HelpText.normalize(c.get("markdown").asText())).body());

        assertThat(actual.stream().map(s -> s.title() + "|" + s.slug() + "|" + s.level()).toList())
                .as(c.get("name").asText()).isEqualTo(expected);
        // 아래 절이 없는 절은 text 가 그 절의 글과 같다.
        for (int i = 0; i < actual.size(); i++) {
            boolean leaf = i + 1 == actual.size() || actual.get(i + 1).level() <= actual.get(i).level() || "개요".equals(actual.get(i).slug());
            if (leaf) assertThat(actual.get(i).text()).hasSize(c.get("sections").get(i).get("ownLength").asInt());
        }
    }

    @Test
    void 절은_아래_절까지_담는다() {
        List<HelpSection> sections = HelpSections.parse("## 가\n글\n### 나\n글2\n## 다\n");
        assertThat(sections.get(0).text()).isEqualTo("## 가\n글\n### 나\n글2");
        assertThat(sections.get(1).text()).isEqualTo("### 나\n글2");
    }
}
