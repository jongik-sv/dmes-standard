package com.dongkuk.dmes.mcm.job.agent;

import com.dongkuk.dmes.cactus.oasis.OasisServiceCatalog;
import com.dongkuk.dmes.mcm.job.JobModule;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.beans.factory.ObjectProvider;

/**
 * 이 모듈 앱에 있는 서비스인지 알려 준다. 예약 작업 관리가 저장하기 전에 묻는다 — 없는 서비스를 저장하면 실행할 때마다 실패한다.
 * 응답: 200 {@code {found, actions}}. actions 가 비어 있으면 동작 이름을 알 수 없는 서비스다.
 */
public class JobServiceLookup {

    /** 찾을 서비스. */
    public record Query(String module, String serviceId) {}

    private final JobModule appModule;
    private final ObjectProvider<OasisServiceCatalog> catalog;

    public JobServiceLookup(JobModule appModule, ObjectProvider<OasisServiceCatalog> catalog) {
        this.appModule = appModule;
        this.catalog = catalog;
    }

    public AcceptResult find(Query q) {
        if (q == null || q.serviceId() == null || q.serviceId().isBlank()) return AcceptResult.of(400, "JOB_BAD_REQUEST");
        if (!appModule.name().equalsIgnoreCase(q.module())) return AcceptResult.of(400, "JOB_MODULE_MISMATCH");
        OasisServiceCatalog services = catalog.getIfAvailable();
        if (services == null) return AcceptResult.of(404, "JOB_AGENT_UNAVAILABLE");
        Optional<List<String>> actions = services.actions(q.serviceId());
        return new AcceptResult(200, Map.of("found", actions.isPresent(), "actions", actions.orElse(List.of())));
    }
}
