package com.dongkuk.dmes.mdm.common.llm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.ConfigurationPropertySources;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.env.SystemEnvironmentPropertySource;

/** mdm LLM 창구 설정(설계 §9.1) — 실제 서버는 부르지 않는다. */
class MdmLlmConfigTest {

    @Test
    void 꺼져_있으면_꺼진_창구() {
        MdmLlm llm = MdmLlmConfig.create(new MdmLlmProperties());
        assertFalse(llm.enabled());
        assertNull(llm.model());
        assertThrows(IllegalStateException.class, () -> llm.complete("s", "u"));
    }

    @Test
    void 켜도_주소나_모델이_비면_꺼진_창구() {
        MdmLlmProperties p = props();
        p.setModel(" ");
        assertFalse(MdmLlmConfig.create(p).enabled());
        MdmLlmProperties q = props();
        q.setBaseUrl("");
        assertFalse(MdmLlmConfig.create(q).enabled());
    }

    @Test
    void 켜고_주소_모델이_있으면_켜진_창구() {
        MdmLlmProperties p = props();
        p.setBatchSize(0);
        MdmLlm llm = MdmLlmConfig.create(p);
        assertTrue(llm.enabled());
        assertEquals("m1", llm.model());
        assertEquals(5, llm.batchSize(), "0 이하면 5");
        assertTrue(llm.noThinking());
    }

    @Test
    void 기본값과_키_숨김() {
        MdmLlmProperties p = new MdmLlmProperties();
        assertEquals(120, p.getTimeoutSec());
        assertEquals(8192, p.getMaxTokens());
        assertEquals(5, p.getBatchSize());
        p.setApiKey("secret-value");
        assertFalse(p.toString().contains("secret-value"));
    }

    // ── 모델 고르기 ─────────────────────────────────────────────

    @Test
    void 모델_목록은_기본_다음_model_choices_다음_profiles_이고_기본과_같은_이름은_뺀다() {
        MdmLlmProperties p = props();
        p.setModelChoices(" m2 , m1, ,m3");
        p.setProfiles(List.of(profile("inhouse", "사내 모델", "http://10.0.0.1/v1", "qwen", "k1"),
                profile("m2", "겹침", "http://x/v1", "y", ""), profile("", "빈 ID", "http://x/v1", "z", ""),
                profile("noUrl", "", "", "z", "")));
        MdmLlm def = MdmLlmConfig.create(p);
        MdmLlmModels models = MdmLlmConfig.models(p, def);

        assertTrue(models.enabled());
        assertEquals("m1", models.defaultId());
        assertEquals(List.of("m1", "m2", "m3", "inhouse"), models.choices().stream().map(MdmLlmModels.Choice::id).toList());
        MdmLlmModels.Choice inhouse = models.choice("inhouse");
        assertEquals("사내 모델", inhouse.label());
        assertEquals("qwen", inhouse.model());
        assertFalse(inhouse.isDefault());
        assertTrue(models.choice("m1").isDefault());
        assertEquals("m3", models.choice("m3").label(), "이름이 없으면 ID");
        // 화면에 나가는 값에 주소·키가 없다
        assertFalse(models.choices().toString().contains("10.0.0.1"));
        assertFalse(models.choices().toString().contains("k1"));
    }

    @Test
    void 창구는_처음_고를_때_만들고_다시_쓴다_기본은_기본_빈() {
        MdmLlmProperties p = props();
        p.setModelChoices("m2");
        p.setBatchSize(3);
        MdmLlm def = MdmLlmConfig.create(p);
        MdmLlmModels models = MdmLlmConfig.models(p, def);

        assertSame(def, models.get(null), "빈 ID 는 기본");
        assertSame(def, models.get("m1"));
        MdmLlm m2 = models.get("m2");
        assertEquals("m2", m2.model());
        assertEquals(3, m2.batchSize());
        assertSame(m2, models.get("m2"), "한 번 만든 창구를 다시 쓴다");
        assertNull(models.get("nope"));
        assertNull(models.resolveId("nope"));
        assertEquals("m1", models.resolveId(" "));
    }

    @Test
    void profile_생각_칸은_비면_기본_값() {
        MdmLlmProperties p = props();
        p.setThinkingParam(true);
        MdmLlmProperties.Profile pr = profile("x", "", "http://x/v1", "xm", "");
        pr.setThinkingParam(false);
        p.setProfiles(List.of(pr, profile("y", "", "http://y/v1", "ym", "")));
        MdmLlmModels models = MdmLlmConfig.models(p, MdmLlmConfig.create(p));
        assertFalse(models.get("x").noThinking());
        assertTrue(models.get("y").noThinking());
        assertTrue(pr.toString().contains("(없음)"));
    }

    @Test
    void 꺼져_있으면_빈_목록_기본이_없으면_profile_만() {
        assertFalse(MdmLlmConfig.models(new MdmLlmProperties(), MdmLlm.disabled()).enabled());

        MdmLlmProperties p = props();
        p.setBaseUrl("");
        p.setModelChoices("m2");
        p.setProfiles(List.of(profile("inhouse", "", "http://10.0.0.1/v1", "qwen", "")));
        MdmLlmModels models = MdmLlmConfig.models(p, MdmLlmConfig.create(p));
        assertEquals(List.of("inhouse"), models.choices().stream().map(MdmLlmModels.Choice::id).toList(), "기본 주소가 없으면 model-choices 도 없다");
        assertEquals("inhouse", models.defaultId());
        assertTrue(models.choice("inhouse").isDefault());

        MdmLlmProperties q = props();
        q.setApiKey("secret-value");
        q.setProfiles(List.of(profile("a", "", "http://a/v1", "am", "profile-secret")));
        assertFalse(q.toString().contains("profile-secret"));
        assertTrue(q.toString().contains("modelChoices="));
    }

    @Test
    void 문서의_환경_변수_이름으로_profiles_가_묶인다() {
        Map<String, Object> env = new HashMap<>();
        env.put("MDM_LLM_MODEL_CHOICES", "m2,m3");
        env.put("MDM_LLM_PROFILES_0_ID", "inhouse");
        env.put("MDM_LLM_PROFILES_0_LABEL", "사내 모델");
        env.put("MDM_LLM_PROFILES_0_BASE_URL", "http://10.0.0.1/v1");
        env.put("MDM_LLM_PROFILES_0_MODEL", "qwen");
        env.put("MDM_LLM_PROFILES_0_API_KEY", "k1");
        env.put("MDM_LLM_PROFILES_0_THINKING_PARAM", "false");
        env.put("MDM_LLM_PROFILES_0_THINKING_STYLE", "glm");
        env.put("MDM_LLM_PROFILES_1_ID", "second");
        env.put("MDM_LLM_PROFILES_1_BASE_URL", "http://y/v1");
        env.put("MDM_LLM_PROFILES_1_MODEL", "ym");
        Binder binder = new Binder(ConfigurationPropertySources.from(
                new SystemEnvironmentPropertySource(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME, env)));
        MdmLlmProperties p = binder.bind("mdm.llm", MdmLlmProperties.class).get();

        assertEquals("m2,m3", p.getModelChoices());
        assertEquals(2, p.getProfiles().size());
        MdmLlmProperties.Profile pr = p.getProfiles().get(0);
        assertEquals("inhouse", pr.getId());
        assertEquals("사내 모델", pr.getLabel());
        assertEquals("http://10.0.0.1/v1", pr.getBaseUrl());
        assertEquals("qwen", pr.getModel());
        assertEquals("k1", pr.getApiKey());
        assertEquals(Boolean.FALSE, pr.getThinkingParam());
        assertEquals("glm", pr.getThinkingStyle());
        assertEquals("second", p.getProfiles().get(1).getId());
        assertEquals("ym", p.getProfiles().get(1).getModel());
    }

    private static MdmLlmProperties.Profile profile(String id, String label, String url, String model, String key) {
        MdmLlmProperties.Profile p = new MdmLlmProperties.Profile();
        p.setId(id);
        p.setLabel(label);
        p.setBaseUrl(url);
        p.setModel(model);
        p.setApiKey(key);
        return p;
    }

    private static MdmLlmProperties props() {
        MdmLlmProperties p = new MdmLlmProperties();
        p.setEnabled(true);
        p.setBaseUrl("http://127.0.0.1:9/v1");
        p.setModel("m1");
        return p;
    }
}
