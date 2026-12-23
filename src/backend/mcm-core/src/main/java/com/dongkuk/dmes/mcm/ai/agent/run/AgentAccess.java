package com.dongkuk.dmes.mcm.ai.agent.run;

import com.dongkuk.dmes.mcm.entity.SecUser;
import com.dongkuk.dmes.mcm.repository.SecUserRepository;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.PermResolver;
import com.dongkuk.dmes.mcm.userq.entity.UserQueryDef;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryAssignRepository;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryDefRepository;
import com.dongkuk.dmes.mcm.widget.query.QueryParams;
import com.dongkuk.dmes.mcm.widget.query.SqlGuard;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * AI 예약의 권한 판정(설계 2026-12-23-ai-scheduled-tasks §5). 서버 안의 호출은 {@code EndpointPermissionFilter} 를 지나지 않으므로 여기서 직접 본다.
 * 등록할 때와 실행할 때 같은 판정을 쓰고, 캐시({@code UserPermCache}, 10분)를 거치지 않고 DB 에서 다시 읽는다 — 빠진 권한으로 한 번이라도 실행하지 않게.
 */
public class AgentAccess {

    public static final String OBJECT_ID = "aiAgentJob";
    static final String ACTION_SAVE = "save";
    static final String ACTION_SEARCH_ALL = "searchAll";
    static final String QUERY_OBJECT_ID = "userQuery";
    static final String ACTION_RUN = "run";

    private final SecUserRepository users;
    private final PermGraphLoader graphs;
    private final PermResolver resolver;
    private final UserQueryDefRepository defs;
    private final UserQueryAssignRepository assigns;
    private final Clock clock;

    public AgentAccess(SecUserRepository users, PermGraphLoader graphs, PermResolver resolver, UserQueryDefRepository defs, UserQueryAssignRepository assigns,
                       Clock clock) {
        this.users = users;
        this.graphs = graphs;
        this.resolver = resolver;
        this.defs = defs;
        this.assigns = assigns;
        this.clock = clock;
    }

    /** 이 사용자가 이 레포트를 예약 실행할 수 있는지. 못 하면 이유(사용자에게 보여도 되는 글), 되면 빈 값. */
    public Optional<String> denyRun(String userId, String queryId) {
        return denyRun(userId, List.of(queryId));
    }

    /** AI 가 구성하는 보고서는 자료를 여러 개 쓴다 — 하나라도 쓸 수 없으면 그 이유. 자료를 아직 고르지 않았으면(빈 목록) 기능 권한만 본다. */
    public Optional<String> denyRun(String userId, Collection<String> queryIds) {
        if (!activeUser(userId)) return Optional.of("사용 중인 사용자가 아닙니다");
        PermGraph g = graphs.loadForUsers(Set.of(userId));
        if (!has(resolver.actionsOf(g, userId), OBJECT_ID, ACTION_SAVE)) return Optional.of("AI 예약 권한이 없습니다");
        if (!has(resolver.actionsOf(g, userId), QUERY_OBJECT_ID, ACTION_RUN)) return Optional.of("맞춤 레포트 조회 권한이 없습니다");
        if (!has(resolver.aiActionsOf(g, userId), QUERY_OBJECT_ID, ACTION_RUN)) return Optional.of("맞춤 레포트 조회의 AI 권한이 없습니다");
        for (String queryId : queryIds) {
            Optional<UserQueryDef> def = defs.findById(queryId);
            if (def.isEmpty() || !def.get().isInUse()) return Optional.of("맞춤 레포트가 사용 중이 아닙니다");
            if (!assigns.existsByQueryIdAndUserId(queryId, userId)) return Optional.of("맞춤 레포트가 할당되어 있지 않습니다");
        }
        return Optional.empty();
    }

    /** IT 담당자 도움말을 볼 수 있는지 — 볼 수 있을 때만 그 글을 보고서 구성의 참고 자료로 쓴다. */
    public boolean canReadItHelp(String userId) {
        return activeUser(userId) && has(resolver.actionsOf(graphs.loadForUsers(Set.of(userId)), userId), "helpDoc", "readIt");
    }

    /** 이 사용자가 이 레포트로 만든 결과를 볼 수 있는지 — 결과를 열 때마다 본다. 전달받은 뒤 권한이 빠졌으면 볼 수 없다. */
    public boolean canRead(String userId, String queryId) {
        return canRead(userId, List.of(queryId));
    }

    public boolean canRead(String userId, Collection<String> queryIds) {
        if (!activeUser(userId)) return false;
        PermGraph g = graphs.loadForUsers(Set.of(userId));
        return has(resolver.actionsOf(g, userId), QUERY_OBJECT_ID, ACTION_RUN) && queryIds.stream().allMatch(q -> assigns.existsByQueryIdAndUserId(q, userId));
    }

    /** 화면에 보일 레포트 이름. */
    public List<String> reportNames(Collection<String> queryIds) {
        return queryIds.stream().map(q -> defs.findById(q).map(UserQueryDef::getQueryNm).orElse("(삭제된 맞춤 레포트)")).toList();
    }

    /** 모든 담당자의 예약을 관리하는 사용자인지(전체 예약 조회 권한). */
    public boolean isManager(String userId) {
        return activeUser(userId) && has(resolver.actionsOf(graphs.loadForUsers(Set.of(userId)), userId), OBJECT_ID, ACTION_SEARCH_ALL);
    }

    /** 레포트 SQL 이 이 시스템 변수 가운데 하나라도 쓰는지. SQL 을 해석할 수 없으면 쓰는 것으로 본다. */
    public boolean usesVariables(String queryId, Set<String> variables) {
        UserQueryDef def = defs.findById(queryId).orElse(null);
        if (def == null) return true;
        try {
            Set<String> declared = QueryParams.names(QueryParams.fromDefsJson(def.getParamsJson()));
            return SqlGuard.checkDeclared(def.getSqlText(), declared).variables().stream().anyMatch(variables::contains);
        } catch (RuntimeException e) {
            return true;
        }
    }

    private boolean activeUser(String userId) {
        if (userId == null || userId.isBlank()) return false;
        SecUser u = users.findById(userId).orElse(null);
        if (u == null || !"Y".equals(u.getUseTp())) return false;
        LocalDateTime now = LocalDateTime.now(clock);
        return (u.getStartActiveDate() == null || !u.getStartActiveDate().isAfter(now))
                && (u.getEndActiveDate() == null || !u.getEndActiveDate().isBefore(now));
    }

    private static boolean has(Map<String, Set<String>> actions, String objectId, String action) {
        return actions.getOrDefault(objectId, Set.of()).contains(action);
    }
}
