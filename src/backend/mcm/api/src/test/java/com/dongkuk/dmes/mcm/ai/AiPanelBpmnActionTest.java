package com.dongkuk.dmes.mcm.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.oasis.CactusRequestConverter;
import com.dongkuk.dmes.cactus.web.request.CactusRequest;
import com.dongkuk.dmes.mcm.ai.panel.AiPanelProperties;
import com.dongkuk.dmes.mcm.ai.panel.dto.AiPanelRequest;
import com.dongkuk.dmes.mcm.ai.panel.service.AiPanelService;
import com.dongkuk.oasis.TypedObject;
import com.dongkuk.oasis.utils.ObjectUtil;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.InputStream;
import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * {@code services/roleManagement/aiPanel.bpmn} 의 OASIS 계약(설계 2026-12-03-ai-chat-panel §7) — 스프링 없이 XML 만 파싱한다.
 * 세 action(info·step·feedback) 모두 dto(params) 하나를 받고 output=result(Map). 요청 본문이 DTO 로 옮겨지는 실제 경로와 application.yml 묶기도 고정한다.
 */
class AiPanelBpmnActionTest {

    private static final String BPMN = "http://www.omg.org/spec/BPMN/20100524/MODEL";
    private static final String CAMUNDA = "http://camunda.org/schema/1.0/bpmn";
    private static final String DTO = "com.dongkuk.dmes.mcm.ai.panel.dto.AiPanelRequest";
    private static final ObjectMapper JSON = new ObjectMapper();

    @Test
    void aiPanel_은_세_분기이고_서비스_메서드와_대응한다() throws Exception {
        Document doc = parse("services/roleManagement/aiPanel.bpmn");

        assertEquals("aiPanel", processId(doc));
        Element gateway = (Element) doc.getElementsByTagNameNS(BPMN, "exclusiveGateway").item(0);
        assertEquals("actionGateway", gateway.getAttribute("id"));
        assertEquals("action", properties(gateway).get("input"), "게이트웨이는 params.action 으로 분기");

        Map<String, Element> byAction = tasksByAction(doc);
        assertEquals(List.of("feedback", "info", "step"), List.copyOf(byAction.keySet()));
        assertEquals(3, doc.getElementsByTagNameNS(BPMN, "serviceTask").getLength());
        for (Map.Entry<String, Element> e : byAction.entrySet()) {
            Element task = e.getValue();
            Map<String, String> props = properties(task);
            assertEquals("aiPanelService", task.getAttributeNS(CAMUNDA, "class"), e.getKey());
            assertEquals("result", props.get("output"), e.getKey() + " output (§6-C-2)");
            assertFalse(props.containsKey("grid"), e.getKey() + " grid 속성 금지 (§6-C-1)");
            assertEquals(e.getKey(), props.get("method"), "method 이름 = action");
            assertEquals(DTO, props.get("dto"), e.getKey() + " dto");
            Method m = method(AiPanelService.class, e.getKey());
            assertEquals(1, m.getParameterCount(), e.getKey() + " 는 dto 하나");
            assertEquals(DTO, m.getParameterTypes()[0].getName(), e.getKey() + " 첫 파라미터 = dto");
            assertEquals(Map.class, m.getReturnType(), e.getKey() + " 는 Map 을 돌려준다(data.result)");
        }
        assertEquals(0, doc.getElementsByTagNameNS(BPMN, "conditionExpression").getLength());

        assertEquals("aiPanelService", AiPanelService.class.getAnnotation(Service.class).value());
        assertFalse(AiPanelService.class.isAnnotationPresent(Transactional.class), "@Transactional 금지 (§6-B-1)");
        for (Method m : AiPanelService.class.getDeclaredMethods()) {
            assertFalse(m.isAnnotationPresent(Transactional.class), m.getName());
        }
    }

    /** 본문 JSON → CactusRequest → 변환기 → OASIS DTO 변환(Gson) 실제 경로. messagesJson 은 배열 JSON 을 담은 글자열 그대로 온다. */
    @Test
    void step_본문의_messagesJson_은_글자열_원문으로_stepNo_는_정수로_도착한다() throws Exception {
        String messages = "[{\"role\":\"user\",\"text\":\"11월 <b>&'\\n조회\"}]";
        AiPanelRequest dto = toDto(Map.of("turnId", "t-1", "stepNo", 1, "messagesJson", messages));
        assertEquals("t-1", dto.getTurnId());
        assertEquals(1, dto.getStepNo());
        assertEquals(messages, dto.getMessagesJson());
        assertNull(dto.getPageId(), "pageId 는 없어도 된다(null 로 보내면 변환기가 거절하므로 키를 뺀다)");
    }

    /** 그림은 messagesJson 안의 긴 data URL 이다 — 4MB 글자열과 켬·끔 칸이 그대로 도착한다. */
    @Test
    void step_본문의_thinking_과_그림이_든_긴_messagesJson_이_그대로_도착한다() throws Exception {
        String messages = "[{\"role\":\"user\",\"text\":\"q\",\"images\":[\"data:image/png;base64," + "AB+/".repeat(1024 * 1024) + "==\"]}]";
        AiPanelRequest dto = toDto(Map.of("turnId", "t-1", "stepNo", 0, "thinking", true, "messagesJson", messages));
        assertTrue(dto.getThinking());
        assertTrue(messages.equals(dto.getMessagesJson()), "글자열 그대로");
        assertNull(toDto(Map.of("turnId", "t-1")).getThinking());
    }

    /** 만족도 — 점수는 정수로, 긴 대화 JSON 은 글자열 원문으로 도착한다. */
    @Test
    void feedback_본문의_점수와_대화가_그대로_도착한다() throws Exception {
        String conv = "{\"items\":[{\"kind\":\"user\",\"text\":\"<b>&'\\n\"}]," + "\"x\":\"" + "a".repeat(500_000) + "\"}";
        AiPanelRequest dto = toDto(Map.of("turnId", "t-1", "score", 2, "source", "USER", "question", "q", "commentTxt", "별로", "convJson", conv));
        assertEquals(2, dto.getScore());
        assertEquals("USER", dto.getSource());
        assertEquals("별로", dto.getCommentTxt());
        assertTrue(conv.equals(dto.getConvJson()), "글자열 그대로");
    }

    @Test
    void 본문_action_으로_info_경로에서_step_을_실행할_수_없다() {
        assertThrows(BusinessException.class, () -> new CactusRequestConverter()
                .convert(new CactusRequest(null, new HashMap<>(Map.of("action", "step")), null), "info"));
    }

    @Test
    void application_yml_은_기본_꺼짐이고_환경변수로_채운다() throws Exception {
        AiPanelProperties off = bind(Map.of());
        assertFalse(off.isEnabled());
        assertEquals(List.of(), off.getAllowedUsers());
        assertEquals("", off.getBaseUrl());
        assertEquals(4096, off.getMaxTokens());
        assertEquals(60, off.getTimeoutSec());
        assertEquals(500, off.getDailyLimit());
        assertTrue(off.isThinkingParam());
        assertEquals(180, off.getThinkingTimeoutSec());
        assertEquals(8192, off.getThinkingMaxTokens());
        assertFalse(off.isImageInput());
        assertTrue(bind(Map.of("AI_PANEL_IMAGE_INPUT", "true")).isImageInput());
        assertEquals(0.2, off.getFeedbackRate());
        assertEquals(0.0, bind(Map.of("AI_PANEL_FEEDBACK_RATE", "0")).getFeedbackRate());

        AiPanelProperties on = bind(Map.of("AI_PANEL_ENABLED", "true", "AI_PANEL_BASE_URL", "http://ai.local/v1",
                "AI_PANEL_MODEL", "m", "AI_PANEL_ALLOWED_USERS", "u1,u2"));
        assertTrue(on.isEnabled());
        assertEquals("http://ai.local/v1", on.getBaseUrl());
        assertEquals("m", on.getModel());
        assertEquals(List.of("u1", "u2"), on.getAllowedUsers());
        assertEquals(List.of("*"), bind(Map.of("AI_PANEL_ALLOWED_USERS", "*")).getAllowedUsers());
    }

    private static AiPanelProperties bind(Map<String, Object> env) throws Exception {
        StandardEnvironment environment = new StandardEnvironment();
        environment.getPropertySources().remove(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME);
        environment.getPropertySources().addFirst(new MapPropertySource("test-env", env));
        new YamlPropertySourceLoader().load("application", new ClassPathResource("application.yml"))
                .forEach(environment.getPropertySources()::addLast);
        return Binder.get(environment).bind("dmes.ai-panel", AiPanelProperties.class).get();
    }

    private static AiPanelRequest toDto(Map<String, Object> params) throws Exception {
        CactusRequest request = JSON.readValue(JSON.writeValueAsString(Map.of("params", params)), CactusRequest.class);
        Map<String, TypedObject> inputs = new CactusRequestConverter().convert(request, "step");
        Map<String, Object> flat = inputs.entrySet().stream()
                .collect(Collectors.toMap(Map.Entry::getKey, e -> e.getValue().getObject()));
        return ObjectUtil.convertMapToObject(flat, AiPanelRequest.class);
    }

    // ── helpers: WidgetChatBpmnActionTest 와 같다 ──

    private static Method method(Class<?> type, String name) {
        List<Method> found = Arrays.stream(type.getMethods()).filter(m -> m.getName().equals(name)).toList();
        assertEquals(1, found.size(), name + " 는 public 메서드 하나");
        return found.get(0);
    }

    private static String processId(Document doc) {
        Element process = (Element) doc.getElementsByTagNameNS(BPMN, "process").item(0);
        assertEquals("true", process.getAttribute("isExecutable"));
        return process.getAttribute("id");
    }

    private static Map<String, Element> tasksByAction(Document doc) {
        Map<String, Element> tasks = new HashMap<>();
        NodeList list = doc.getElementsByTagNameNS(BPMN, "serviceTask");
        for (int i = 0; i < list.getLength(); i++) {
            Element t = (Element) list.item(i);
            tasks.put(t.getAttribute("id"), t);
        }
        Map<String, Element> out = new TreeMap<>();
        NodeList flows = doc.getElementsByTagNameNS(BPMN, "sequenceFlow");
        for (int i = 0; i < flows.getLength(); i++) {
            Element flow = (Element) flows.item(i);
            if ("actionGateway".equals(flow.getAttribute("sourceRef"))) {
                Element target = tasks.get(flow.getAttribute("targetRef"));
                assertNotNull(target, flow.getAttribute("name") + " 분기의 대상이 serviceTask 가 아니다");
                out.put(flow.getAttribute("name"), target);
            }
        }
        assertTrue(!out.isEmpty(), "actionGateway 분기가 없다");
        return out;
    }

    private static Map<String, String> properties(Element element) {
        Map<String, String> props = new HashMap<>();
        NodeList list = element.getElementsByTagNameNS(CAMUNDA, "property");
        for (int i = 0; i < list.getLength(); i++) {
            Element p = (Element) list.item(i);
            props.put(p.getAttribute("name"), p.getAttribute("value"));
        }
        return props;
    }

    private static Document parse(String path) throws Exception {
        try (InputStream in = AiPanelBpmnActionTest.class.getClassLoader().getResourceAsStream(path)) {
            assertNotNull(in, path + " 가 클래스패스에 없다");
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            return factory.newDocumentBuilder().parse(in);
        }
    }
}
