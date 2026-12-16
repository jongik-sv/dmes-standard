package com.dongkuk.dmes.cactus.remote;

import java.util.List;
import java.util.Map;

/** {@link RemoteCallActivityTest} 의 BPMN(cactus-remote-call/*.bpmn) 이 부르는 작업. */
public class RemoteCallTask {

    public record Dto(String a) {
    }

    public String nothing() {
        return null;
    }

    public int count(List<Map<String, Object>> list) {
        return list.size();
    }

    public String code(Map<String, Object> row) {
        return row.get("code") + "=" + row.get("qty");
    }

    public String echo(String plant, String action) {
        return plant + "/" + action;
    }

    public Dto dto() {
        return new Dto("x");
    }
}
