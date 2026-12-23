package com.dongkuk.dmes.mcm.ai.agent;

import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.ai.agent.report.AgentReport;
import com.dongkuk.dmes.mcm.ai.agent.report.AgentReports;
import com.dongkuk.dmes.mcm.ai.agent.report.DispatchSampleReport;
import com.dongkuk.dmes.mcm.ai.agent.report.JobRunDailyReport;
import com.dongkuk.dmes.mcm.ai.agent.report.ReportWriter;
import com.dongkuk.dmes.mcm.ai.agent.run.AgentAccess;
import com.dongkuk.dmes.mcm.ai.agent.run.AgentRunner;
import com.dongkuk.dmes.mcm.ai.agent.run.AgentWorker;
import com.dongkuk.dmes.mcm.ai.agent.service.AiAgentJobService;
import com.dongkuk.dmes.mcm.ai.agent.store.AgentRunStore;
import com.dongkuk.dmes.mcm.ai.agent.store.AiAgentJobStore;
import com.dongkuk.dmes.mcm.job.JobModule;
import com.dongkuk.dmes.mcm.job.JobProperties;
import com.dongkuk.dmes.mcm.job.agent.ScheduledJob;
import com.dongkuk.dmes.mcm.job.agent.SimpleScheduledJob;
import com.dongkuk.dmes.mcm.job.server.JobDispatchService;
import com.dongkuk.dmes.mcm.repository.SecUserRepository;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.PermResolver;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryAssignRepository;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryDefRepository;
import com.dongkuk.dmes.mcm.userq.service.UserQueryService;
import java.time.Clock;
import java.time.Duration;
import java.time.ZoneId;
import java.util.List;
import javax.sql.DataSource;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * AI 예약 빈(설계 2026-12-23-ai-scheduled-tasks). MCM 앱만 — 예약 판정({@code dmes.job.server.enabled})과 같은 조건이다.
 * 기능이 꺼져 있어도(기본) 저장소와 화면 서비스는 올려 지난 결과를 볼 수 있게 하고, 작업자만 {@code dmes.ai-agent.enabled=true} 일 때 올린다.
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(AiAgentProperties.class)
@ConditionalOnProperty(prefix = "dmes.job.server", name = "enabled", havingValue = "true")
public class AiAgentConfig {

    private static final int DEFAULT_KEEP_DAYS = 90;

    @Bean
    public AgentRunStore agentRunStore(ObjectProvider<DataSource> dataSource, JobProperties props) {
        return new AgentRunStore(dataSource.getObject(), props.getSchema());
    }

    @Bean
    public AgentReport jobRunDailyReport() {
        return new JobRunDailyReport();
    }

    @Bean
    public AgentReport dispatchSampleReport() {
        return new DispatchSampleReport();
    }

    @Bean
    public AgentReports agentReports(List<AgentReport> reports) {
        return new AgentReports(reports);
    }

    @Bean
    public AgentAccess agentAccess(SecUserRepository users, PermGraphLoader graphs, PermResolver resolver, UserQueryDefRepository defs,
                                   UserQueryAssignRepository assigns) {
        return new AgentAccess(users, graphs, resolver, defs, assigns, Clock.system(ZoneId.of("Asia/Seoul")));
    }

    @Bean
    @ConditionalOnProperty(prefix = "dmes.ai-agent", name = "enabled", havingValue = "true")
    public AgentWorker agentWorker(AgentRunStore store, AgentAccess access, AgentReports reports, UserQueryService queries, AiAgentProperties props) {
        return new AgentWorker(store, new AgentRunner(store, access, reports, queries, new ReportWriter(AgentLlm.of(props))), props.getWorkerThreads());
    }

    /** BPMN {@code aiAgentJob} 의 {@code camunda:class="aiAgentJobService"}. */
    @Bean
    public AiAgentJobService aiAgentJobService(ObjectProvider<DataSource> dataSource, JobProperties props, AgentRunStore runs, AgentAccess access,
                                               AgentReports reports, JobDispatchService dispatch, SecurityIdentity identity, AiAgentProperties agentProps) {
        return new AiAgentJobService(new AiAgentJobStore(dataSource.getObject(), props.getSchema()), runs, access, reports, dispatch, identity, agentProps.isEnabled());
    }

    /** 보관 기간이 지난 결과 삭제. */
    @Bean
    public ScheduledJob mcmAgentResultPurge(AgentRunStore store) {
        return new SimpleScheduledJob("mcm.agentResultPurge", JobModule.MCM, "AI 예약 결과 보관 삭제", "50 3 * * *", Duration.ofMinutes(30),
                ctx -> store.purge(Math.max(1, store.cfgInt(AgentRunStore.CFG_KEEP_DAYS, DEFAULT_KEEP_DAYS))));
    }
}
