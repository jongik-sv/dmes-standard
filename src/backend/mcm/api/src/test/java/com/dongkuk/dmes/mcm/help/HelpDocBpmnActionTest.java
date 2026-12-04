package com.dongkuk.dmes.mcm.help;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.oasis.CactusRequestConverter;
import com.dongkuk.dmes.cactus.web.request.CactusRequest;
import com.dongkuk.dmes.mcm.help.dto.HelpDocRequest;
import com.dongkuk.dmes.mcm.help.service.HelpDocService;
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
 * {@code services/roleManagement/helpDoc.bpmn} 의 OASIS 계약(설계 2026-12-04-help-docs §5) — 스프링 없이 XML 만 파싱한다.
 * 동작 이름이 곧 권한이라 분기는 read·readIt 두 개뿐이다. 요청 본문이 DTO 로 옮겨지는 실제 경로와 application.yml 묶기도 고정한다.
 */
class HelpDocBpmnActionTest {

    private static final String BPMN = "http://www.omg.org/spec/BPMN/20100524/MODEL";
    private static final String CAMUNDA = "http://camunda.org/schema/1.0/bpmn";
    private static final String DTO = "com.dongkuk.dmes.mcm.help.dto.HelpDocRequest";
    private static final ObjectMapper JSON = new ObjectMapper();

    @Test
    void helpDoc_은_read_readIt_두_분기이고_서비스_메서드와_대응한다() throws Exception {
        Document doc = parse("services/roleManagement/helpDoc.bpmn");

        assertEquals("helpDoc", processId(doc));
        Element gateway = (Element) doc.getElementsByTagNameNS(BPMN, "exclusiveGateway").item(0);
        assertEquals("actionGateway", gateway.getAttribute("id"));
        assertEquals("action", properties(gateway).get("input"), "게이트웨이는 params.action 으로 분기");

        Map<String, Element> byAction = tasksByAction(doc);
        assertEquals(List.of("read", "readIt"), List.copyOf(byAction.keySet()));
        assertEquals(2, doc.getElementsByTagNameNS(BPMN, "serviceTask").getLength());
        for (Map.Entry<String, Element> e : byAction.entrySet()) {
            Element task = e.getValue();
            Map<String, String> props = properties(task);
            assertEquals("helpDocService", task.getAttributeNS(CAMUNDA, "class"), e.getKey());
            assertEquals("result", props.get("output"), e.getKey() + " output (§6-C-2)");
            assertFalse(props.containsKey("grid"), e.getKey() + " grid 속성 금지 (§6-C-1)");
            assertEquals(e.getKey(), props.get("method"), "method 이름 = action");
            assertEquals(DTO, props.get("dto"), e.getKey() + " dto");
            Method m = method(HelpDocService.class, e.getKey());
            assertEquals(1, m.getParameterCount(), e.getKey() + " 는 dto 하나");
            assertEquals(DTO, m.getParameterTypes()[0].getName(), e.getKey() + " 첫 파라미터 = dto");
            assertEquals(Map.class, m.getReturnType(), e.getKey() + " 는 Map 을 돌려준다(data.result)");
        }
        assertEquals(0, doc.getElementsByTagNameNS(BPMN, "conditionExpression").getLength());

        assertEquals("helpDocService", HelpDocService.class.getAnnotation(Service.class).value());
        assertFalse(HelpDocService.class.isAnnotationPresent(Transactional.class), "@Transactional 금지 (§6-B-1)");
        for (Method m : HelpDocService.class.getDeclaredMethods()) {
            assertFalse(m.isAnnotationPresent(Transactional.class), m.getName());
        }
    }

    /** 본문 JSON → CactusRequest → 변환기 → OASIS DTO 변환(Gson) 실제 경로. ref 의 특수 글자는 그대로 온다. */
    @Test
    void 본문의_kind_ref_q_가_그대로_도착한다() throws Exception {
        HelpDocRequest dto = toDto(Map.of("kind", "section", "ref", "mdm:dme/ruleEdit/user-operator#조건-값~2"));
        assertEquals("section", dto.getKind());
        assertEquals("mdm:dme/ruleEdit/user-operator#조건-값~2", dto.getRef());
        assertNull(dto.getQ());
        assertEquals("여러 값 <b>&'", toDto(Map.of("kind", "find", "q", "여러 값 <b>&'")).getQ());
    }

    @Test
    void 본문_action_으로_read_경로에서_readIt_을_실행할_수_없다() {
        assertThrows(BusinessException.class, () -> new CactusRequestConverter()
                .convert(new CactusRequest(null, new HashMap<>(Map.of("action", "readIt")), null), "read"));
    }

    @Test
    void application_yml_은_기본이_빈_폴더이고_환경변수로_채운다() throws Exception {
        assertEquals("", bind(Map.of()).getDir());
        assertTrue(bind(Map.of()).isScoreTestQuestions());
        HelpProperties on = bind(Map.of("HELP_DIR", "/work/help", "HELP_SCORE_TEST_QUESTIONS", "false"));
        assertEquals("/work/help", on.getDir());
        assertFalse(on.isScoreTestQuestions());
    }

    private static HelpProperties bind(Map<String, Object> env) throws Exception {
        StandardEnvironment environment = new StandardEnvironment();
        environment.getPropertySources().remove(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME);
        environment.getPropertySources().addFirst(new MapPropertySource("test-env", env));
        new YamlPropertySourceLoader().load("application", new ClassPathResource("application.yml"))
                .forEach(environment.getPropertySources()::addLast);
        return Binder.get(environment).bind("dmes.help", HelpProperties.class).get();
    }

    private static HelpDocRequest toDto(Map<String, Object> params) throws Exception {
        CactusRequest request = JSON.readValue(JSON.writeValueAsString(Map.of("params", params)), CactusRequest.class);
        Map<String, TypedObject> inputs = new CactusRequestConverter().convert(request, "read");
        Map<String, Object> flat = inputs.entrySet().stream()
                .collect(Collectors.toMap(Map.Entry::getKey, e -> e.getValue().getObject()));
        return ObjectUtil.convertMapToObject(flat, HelpDocRequest.class);
    }

    // ── helpers: AiPanelBpmnActionTest 와 같다 ──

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
        try (InputStream in = HelpDocBpmnActionTest.class.getClassLoader().getResourceAsStream(path)) {
            assertNotNull(in, path + " 가 클래스패스에 없다");
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            return factory.newDocumentBuilder().parse(in);
        }
    }
}
