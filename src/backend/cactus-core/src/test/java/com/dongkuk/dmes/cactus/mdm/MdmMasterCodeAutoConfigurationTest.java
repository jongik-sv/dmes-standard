package com.dongkuk.dmes.cactus.mdm;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import com.dongkuk.dmes.cactus.mastercode.MasterCodeItemRepository;
import com.dongkuk.dmes.cactus.web.inbound.DefaultMasterCodeProvider;
import com.dongkuk.dmes.cactus.web.inbound.InboundAutoConfiguration;
import com.dongkuk.dmes.cactus.web.inbound.Lov;
import com.dongkuk.dmes.cactus.web.inbound.MasterCodeProvider;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/**
 * 콤보 코드 제공자 선택(2026-12-05) — MDM 캐시를 켜면 MDM 마루 코드 제공자, 끄면 옛 TB_SEC_CODE_ITEM 기본 제공자.
 * 순서는 {@code MdmAutoConfiguration} 의 {@code before = InboundAutoConfiguration} 이 정한다. 이름 순으로도 mdm 이 web 보다 앞이라
 * 이 시험만으로는 그 지정을 지켜 주지 못한다 — 빈 구성 결과만 확인한다.
 */
class MdmMasterCodeAutoConfigurationTest {

    private static final String[] ON = {
            "cactus.mdm.enabled=true", "cactus.mdm.base-url=http://127.0.0.1:9", "cactus.mdm.connect-timeout=200ms", "cactus.mdm.client-key=k"};

    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(InboundAutoConfiguration.class, MdmAutoConfiguration.class))
            .withBean(MasterCodeItemRepository.class, () -> mock(MasterCodeItemRepository.class));

    @Test
    void MDM_캐시를_켜면_콤보는_MDM_마루_코드를_읽는다() {
        runner.withPropertyValues(ON).run(ctx -> {
            assertThat(ctx).hasSingleBean(MasterCodeProvider.class).hasSingleBean(MdmMasterCodes.class);
            assertThat(ctx.getBean(MasterCodeProvider.class)).isInstanceOf(MdmMasterCodeProvider.class);
        });
    }

    @Test
    void MDM_캐시를_끄면_옛_기본_제공자가_남는다() {
        runner.run(ctx -> {
            assertThat(ctx).hasSingleBean(MasterCodeProvider.class).doesNotHaveBean(MdmMasterCodes.class);
            assertThat(ctx.getBean(MasterCodeProvider.class)).isInstanceOf(DefaultMasterCodeProvider.class);
        });
    }

    @Test
    void 모듈이_자기_제공자를_두면_MDM_제공자는_물러난다() {
        MasterCodeProvider own = (code, group) -> List.of(new Lov(code, "A", "가"));
        runner.withPropertyValues(ON).withBean("ownProvider", MasterCodeProvider.class, () -> own).run(ctx ->
                assertThat(ctx.getBean(MasterCodeProvider.class)).isSameAs(own));
    }
}
