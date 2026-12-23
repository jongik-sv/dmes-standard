package com.dongkuk.dmes.cactus.oasis;

import com.dongkuk.oasis.exceptions.ServiceNotFoundException;
import com.dongkuk.oasis.loader.ServiceDocumentLoader;
import java.io.StringReader;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;

/**
 * 이 앱에 있는 OASIS 서비스와 그 서비스의 동작(action) 이름을 알려 준다. 서비스를 실행하지 않는다.
 * {@link OasisAutoConfiguration#serviceStarter} 와 같은 로더로 읽으므로, 여기서 찾은 서비스는 실행할 때도 찾는다.
 */
public class OasisServiceCatalog {

    /** 동작 분기 게이트웨이의 입력 이름. */
    private static final String ACTION = "action";

    private final ServiceDocumentLoader loader;

    public OasisServiceCatalog(ServiceDocumentLoader loader) {
        this.loader = loader;
    }

    /**
     * 서비스의 동작 이름. 서비스가 없으면 비어 있다. 빈 목록은 「동작을 알 수 없음」이다 — action 으로 나누지 않거나 조건식으로 나누는 서비스다.
     *
     * @throws RuntimeException 문서를 읽지 못했다(없는 것과 다르다)
     */
    public Optional<List<String>> actions(String serviceId) {
        String document;
        try {
            document = loader.serviceDocument(serviceId);
        } catch (ServiceNotFoundException e) {
            return Optional.empty();
        }
        try {
            return Optional.of(parse(document));
        } catch (XMLStreamException e) {
            throw new IllegalStateException("서비스 문서를 해석하지 못했습니다: " + serviceId, e);
        }
    }

    private record Flow(String source, String name) {}

    private static List<String> parse(String document) throws XMLStreamException {
        XMLInputFactory factory = XMLInputFactory.newFactory();
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        Set<String> gateways = new HashSet<>();
        Set<String> conditional = new HashSet<>();
        List<Flow> flows = new ArrayList<>();
        String gateway = null;
        String source = null;
        XMLStreamReader reader = factory.createXMLStreamReader(new StringReader(document));
        try {
            while (reader.hasNext()) {
                int event = reader.next();
                if (event == XMLStreamConstants.END_ELEMENT) {
                    if ("exclusiveGateway".equals(reader.getLocalName())) gateway = null;
                    if ("sequenceFlow".equals(reader.getLocalName())) source = null;
                    continue;
                }
                if (event != XMLStreamConstants.START_ELEMENT) continue;
                switch (reader.getLocalName()) {
                    case "exclusiveGateway" -> gateway = reader.getAttributeValue(null, "id");
                    case "property" -> {
                        if (gateway != null && "input".equals(reader.getAttributeValue(null, "name")) && ACTION.equals(reader.getAttributeValue(null, "value"))) {
                            gateways.add(gateway);
                        }
                    }
                    case "sequenceFlow" -> {
                        source = reader.getAttributeValue(null, "sourceRef");
                        flows.add(new Flow(source, reader.getAttributeValue(null, "name")));
                    }
                    case "conditionExpression" -> {
                        if (source != null) conditional.add(source);
                    }
                    default -> { }
                }
            }
        } finally {
            reader.close();
        }
        Set<String> names = new TreeSet<>();
        for (Flow f : flows) {
            if (!gateways.contains(f.source())) continue;
            if (conditional.contains(f.source()) || f.name() == null || f.name().isBlank()) return List.of();
            names.add(f.name().strip());
        }
        return List.copyOf(names);
    }
}
