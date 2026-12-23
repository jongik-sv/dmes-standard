package com.dongkuk.dmes.cactus.oasis;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.dongkuk.oasis.exceptions.ServiceLoadException;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 서비스가 있는지와 동작 이름 — 실행할 때와 같은 위치에서 읽는다. */
class OasisServiceCatalogTest {

    private static OasisServiceCatalog catalog() {
        OasisProperties props = new OasisProperties();
        props.setServicePath("/service-catalog");
        return new OasisAutoConfiguration().oasisServiceCatalog(props);
    }

    @Test
    @DisplayName("action 으로 나누는 서비스는 게이트웨이에서 나가는 선의 이름이 동작이다")
    void actions() {
        assertThat(catalog().actions("catalogAction")).hasValue(List.of("save", "search"));
    }

    @Test
    @DisplayName("없는 서비스는 비어 있다")
    void missing() {
        assertThat(catalog().actions("subMatDispatchInq")).isEmpty();
    }

    @Test
    @DisplayName("action 이 아닌 값이나 조건식으로 나누면 동작 이름을 모른다(빈 목록) — 서비스는 있다")
    void unknownActions() {
        assertThat(catalog().actions("catalogPlain")).hasValue(List.of());
        assertThat(catalog().actions("catalogCondition")).hasValue(List.of());
    }

    @Test
    @DisplayName("읽지 못한 것은 없는 것과 구분한다")
    void loadFailure() {
        OasisServiceCatalog broken = new OasisServiceCatalog(id -> { throw new ServiceLoadException("끊김", new java.io.IOException()); });
        assertThatThrownBy(() -> broken.actions("x")).isInstanceOf(ServiceLoadException.class);
        assertThatThrownBy(() -> new OasisServiceCatalog(id -> "<a>").actions("x")).isInstanceOf(IllegalStateException.class);
    }
}
