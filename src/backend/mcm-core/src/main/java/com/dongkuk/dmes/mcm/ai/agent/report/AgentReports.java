package com.dongkuk.dmes.mcm.ai.agent.report;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** 등록된 보고서 양식. 같은 ID 가 둘이면 기동을 멈춘다. */
public class AgentReports {

    private final Map<String, AgentReport> byId = new LinkedHashMap<>();

    public AgentReports(List<AgentReport> reports) {
        for (AgentReport r : reports) {
            if (byId.putIfAbsent(r.id(), r) != null) throw new IllegalStateException("보고서 양식 ID 가 겹칩니다: " + r.id());
        }
    }

    public Optional<AgentReport> find(String id) {
        return Optional.ofNullable(id == null ? null : byId.get(id));
    }

    public Collection<AgentReport> all() {
        return byId.values();
    }
}
