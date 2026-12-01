package com.dongkuk.dmes.mcm.security.endpoint;

import com.dongkuk.dmes.mcm.common.event.RoleChangedEvent;
import com.dongkuk.dmes.mcm.entity.SecObj;
import com.dongkuk.dmes.mcm.entity.SecPerm;
import com.dongkuk.dmes.mcm.entity.SecRoleMapping;
import com.dongkuk.dmes.mcm.repository.CommPermQueryRepository;
import com.dongkuk.dmes.mcm.repository.SecObjRepository;
import com.dongkuk.dmes.mcm.repository.SecPermRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.security.perm.GroupMeta;
import com.dongkuk.dmes.mcm.security.perm.ObjMeta;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.PermResolver;
import com.dongkuk.dmes.mcm.security.perm.RoleMeta;
import com.dongkuk.dmes.mcm.security.service.ActiveMemberships;
import com.dongkuk.dmes.mcm.security.service.EffectiveMemberships;
import com.dongkuk.dmes.mcm.security.service.UserTeamPeriod;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.time.Duration;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 사용자별 {@link PermKey} 집합을 캐시한다 — RBAC-PATH-CONVENTION 의 in-memory 캐시.
 *
 * <p>정책:
 * <ul>
 *   <li>Login 시점에 사용자의 RBAC chain 을 펼쳐서 {@code Set<PermKey>} 로 빌드.</li>
 *   <li>요청마다 {@code O(1)} lookup ({@code Set.contains}).</li>
 *   <li>TTL 10분. 만료 후 첫 요청 시 동기 재로드.</li>
 *   <li>소속 기간(D26): 지금 유효한 소속만 본다. 그 사람 소속이 TTL 안에 시작하거나 끝나면 그 시각에 만료한다.
 *       받는 그룹 = 개인 소속 ∪ 팀 표준({@link EffectiveMemberships}, D46) — 팀 소속 줄의 시작 · 종료도 만료 시각에 넣는다.
 *       v2 계산은 그 사람에게 걸린 역할 그룹·역할·오브젝트의 사용 기간도 같게 본다(옛 계산은 그 기간을 쓰지 않는다).</li>
 *   <li>{@link RoleChangedEvent} 시 전체 무효화 (단일 인스턴스 가정). 발행 즉시 한 번, 트랜잭션이 끝난 뒤 한 번 더 —
 *       커밋 전에 발행되면 그 사이 다른 요청이 옛 값을 다시 넣을 수 있다.</li>
 * </ul>
 *
 * <p>RBAC chain (W1~W9 신규 자산 기반 — Phase R2 재작성):
 * <pre>
 *   SecUser → SecUserMapping → SecRoleGroup → SecRoleGroupMapping → SecRole
 *          → SecRoleMapping → (OBJECT_ID, PERMISSION_ID) → SecObj + SecPerm
 * </pre>
 *
 * <p>PermKey 빌드:
 * <ul>
 *   <li>{@code moduleId} = {@link SecObj#getSystemCode() SecObj.SYSTEM_CODE} (소문자, null 이면 "mcm")</li>
 *   <li>{@code serviceId} = "oasis" (FE 가 4-segment URL {@code /api/{moduleId}/oasis/{objectId}/{action}} 호출 —
 *       2026-06-01 fix). 이전 정책 (빈 문자열 + 3-segment) 은 OASIS URL 패턴과 mismatch 로 매칭 실패.</li>
 *   <li>{@code objId} = {@link SecObj#getObjectId() SecObj.OBJECT_ID} (소문자)</li>
 *   <li>{@code action} = {@link SecPerm} 의 4 텍스트 필드 ({@code PERMISSION_COMMON} +
 *       {@code PERMISSION_CUSTOM} + {@code POPUP_BTN} + {@code PERMISSION_ACTION}) 콤마 분할 후
 *       trim + 빈 토큰 제거 — 각 토큰별 PermKey 1 행씩</li>
 * </ul>
 *
 * <p>다중 인스턴스 운영 시 Redis 로 교체 권장 — 본 구현은 단일 인스턴스 기준.
 */
@Component
public class UserPermCache {

    private static final Logger log = LoggerFactory.getLogger(UserPermCache.class);
    private static final long TTL_MS = 10L * 60L * 1000L;
    private static final String DEFAULT_MODULE_ID = "mcm";
    // 2026-06-01 fix — FE 가 OASIS URL `/api/mcm/oasis/{objectId}/{action}` 호출.
    // PermKey.parseUrl 결과 = (mcm, oasis, objectId, action) → 캐시 PermKey 의 serviceId 도 "oasis" 로 정합.
    private static final String OASIS_SERVICE_ID = "oasis";

    private final SecUserMappingRepository secUserMappingRepository;
    private final SecRoleGroupMappingRepository secRoleGroupMappingRepository;
    private final SecRoleMappingRepository secRoleMappingRepository;
    private final SecObjRepository secObjRepository;
    private final SecPermRepository secPermRepository;

    /** SYSADMIN 브레이크글라스 — true 시 toKeyStrings 가 舊 와일드카드 ["*"] 반환 (기본 false = 실키 열거, 2026-07-30). */
    private final boolean sysadminFreepass;

    private final Map<String, Entry> cache = new ConcurrentHashMap<>();
    /** perm-bench r3 — 사람 단위 빌드 잠금. */
    private final Map<String, Object> buildLocks = new ConcurrentHashMap<>();
    /** perm-bench r3 — 무효화 세대. 빌드 시작 뒤 바뀌면 그 결과를 캐시에 넣지 않는다. */
    private final AtomicLong generation = new AtomicLong();

    /** perm-bench r3 — v2 계산(그래프 + resolver). null 이면 옛 계산(legacy). */
    private final PermGraphLoader permGraphLoader;
    private final PermResolver permResolver;
    /** 받는 그룹(개인 ∪ 팀 표준). 옛 생성자 = 개인 소속만. */
    private final EffectiveMemberships memberships;

    /** 옛 계산(legacy) 전용 — 시험과 되돌림 경로. */
    public UserPermCache(SecUserMappingRepository secUserMappingRepository,
                         SecRoleGroupMappingRepository secRoleGroupMappingRepository,
                         SecRoleMappingRepository secRoleMappingRepository,
                         SecObjRepository secObjRepository,
                         SecPermRepository secPermRepository,
                         boolean sysadminFreepass) {
        this(secUserMappingRepository, secRoleGroupMappingRepository, secRoleMappingRepository, secObjRepository,
                secPermRepository, sysadminFreepass, "legacy", null, null);
    }

    /** perm-bench r3 — 팀 경로 없이(개인 소속만) v2 · legacy 를 고른다. 시험 경로. */
    public UserPermCache(SecUserMappingRepository secUserMappingRepository,
                         SecRoleGroupMappingRepository secRoleGroupMappingRepository,
                         SecRoleMappingRepository secRoleMappingRepository,
                         SecObjRepository secObjRepository,
                         SecPermRepository secPermRepository,
                         boolean sysadminFreepass,
                         String permModel,
                         PermGraphLoader permGraphLoader,
                         PermResolver permResolver) {
        this(secUserMappingRepository, secRoleGroupMappingRepository, secRoleMappingRepository, secObjRepository,
                secPermRepository, sysadminFreepass, permModel, permGraphLoader, permResolver,
                EffectiveMemberships.personalOnly(secUserMappingRepository));
    }

    /**
     * perm-bench r3 — {@code mcm.security.perm-model=v2}(기본)이면 PermGraphLoader + PermResolver 로 키를 만든다(D24).
     * 4단계 — 받는 그룹 = {@link EffectiveMemberships}(개인 ∪ 팀 표준).
     */
    @Autowired
    public UserPermCache(SecUserMappingRepository secUserMappingRepository,
                         SecRoleGroupMappingRepository secRoleGroupMappingRepository,
                         SecRoleMappingRepository secRoleMappingRepository,
                         SecObjRepository secObjRepository,
                         SecPermRepository secPermRepository,
                         @Value("${mcm.security.sysadmin-freepass:false}") boolean sysadminFreepass,
                         @Value("${mcm.security.perm-model:v2}") String permModel,
                         PermGraphLoader permGraphLoader,
                         PermResolver permResolver,
                         EffectiveMemberships memberships) {
        this.memberships = memberships != null ? memberships : EffectiveMemberships.personalOnly(secUserMappingRepository);
        boolean v2 = "v2".equalsIgnoreCase(permModel == null ? "" : permModel.trim());
        this.permGraphLoader = v2 ? permGraphLoader : null;
        this.permResolver = v2 ? permResolver : null;
        this.secUserMappingRepository = secUserMappingRepository;
        this.secRoleGroupMappingRepository = secRoleGroupMappingRepository;
        this.secRoleMappingRepository = secRoleMappingRepository;
        this.secObjRepository = secObjRepository;
        this.secPermRepository = secPermRepository;
        this.sysadminFreepass = sysadminFreepass;
    }

    /**
     * userId 의 PermKey 집합을 반환. 캐시 미스 또는 만료 시 동기 재로드.
     */
    public Set<PermKey> getPermissions(String userId) {
        if (userId == null || userId.isBlank()) return Set.of();
        Entry entry = cache.get(userId);
        if (entry != null && entry.expiresAt > System.currentTimeMillis()) {
            return entry.perms;
        }
        return loadAndCache(userId);
    }

    /** 명시적으로 사용자 캐시 빌드 — 로그인 직후 호출 권장. */
    public Set<PermKey> loadAndCache(String userId) {
        // perm-bench r3 — 사람 단위 잠금(v2 빌드는 오브젝트·메뉴 전체를 읽어 전역 잠금이면 로그인이 줄 선다).
        // 빌드 중 무효화가 지나가면 결과를 돌려주되 캐시에 넣지 않는다(옛 데이터가 TTL 동안 남지 않게).
        synchronized (buildLocks.computeIfAbsent(userId, k -> new Object())) {
            long gen = generation.get();
            // 만료는 빌드 전 시각 기준 — 빌드 중에 소속이 시작·종료해도 다음 조회가 다시 만든다
            long startedAt = System.currentTimeMillis();
            LocalDateTime now = LocalDateTime.now();
            // 소속(개인 · 팀) 바뀜은 KST 시계로 판정한다(A7) — 같은 시계의 지금과 빼야 수명이 맞다
            LocalDateTime kstNow = UserTeamPeriod.now();
            LocalDateTime membershipChange = memberships.nextChange(userId, kstNow).orElse(null);
            Built built = build(userId, now);
            Entry entry = new Entry(built.perms(),
                    startedAt + Math.min(lifeMillis(kstNow, membershipChange), lifeMillis(now, built.nextChange())));
            if (generation.get() == gen) {
                cache.put(userId, entry);
                // 확인과 넣기 사이에 무효화가 지나갔으면 도로 뺀다
                if (generation.get() != gen) cache.remove(userId, entry);
            }
            log.debug("[UserPermCache] user={} permKeys={}", userId, built.perms().size());
            return built.perms();
        }
    }

    /** 캐시 항목 수명(ms) = min(TTL, 소속·역할 그룹·역할·오브젝트 기간이 다음에 시작·종료하는 시각까지). */
    private static long lifeMillis(LocalDateTime now, LocalDateTime... nextChanges) {
        long life = TTL_MS;
        for (LocalDateTime next : nextChanges) {
            if (next != null) life = Math.min(life, Duration.between(now, next).toMillis());
        }
        return life;
    }

    /**
     * userId 의 PermKey 집합을 BFF 권한키 문자열 List 로 직렬화한다.
     *
     * <p>포맷 = {@code "module/objId/action"} (소문자 3-part, serviceId 드롭) —
     * BFF {@code proxy.ts.parseRbacKey} 산출 키와 1:1 정합. OASIS(4-seg)·컨벤션(3-seg)이
     * 동일 키 공간으로 합쳐지도록 {@code PermKey.serviceId("oasis")} 는 키에서 제외한다.
     *
     * <p>SYSADMIN 도 실키 열거가 기본 (2026-07-30 순수 RBAC 전환 — 백필 데이터 기반). 브레이크글라스
     * ({@code mcm.security.sysadmin-freepass=true}) 시에만 舊 와일드카드 {@code ["*"]} 반환.
     *
     * @return 정렬·중복제거된 권한키 List. roleGroup 미매핑/빈 권한이면 빈 List.
     */
    public List<String> toKeyStrings(String userId) {
        if (userId == null || userId.isBlank()) return List.of();
        if (sysadminFreepass && isSysadmin(userId)) return List.of("*");
        return getPermissions(userId).stream()
                .map(k -> k.moduleId() + "/" + k.objId() + "/" + k.action())
                .distinct()
                .sorted()
                .toList();
    }

    /** RBAC chain(roleId)에 SYSADMIN 이 포함되는지 — 브레이크글라스 게이트 판별용 (SecurityContext 불요, 로그인 시점 호출 가능). */
    private boolean isSysadmin(String userId) {
        List<String> roleGroupIds = ActiveMemberships.roleGroupIds(secUserMappingRepository, userId, LocalDateTime.now());
        if (roleGroupIds.isEmpty()) return false;
        List<String> roleIds = secRoleGroupMappingRepository.findRoleIdsByRoleGroupIdIn(roleGroupIds);
        return roleIds != null && (roleIds.contains("SYSADMIN") || roleIds.contains("ROLE_SYSADMIN"));
    }

    public void invalidate(String userId) {
        if (userId == null) return;
        generation.incrementAndGet();
        cache.remove(userId);
    }

    public void invalidateAll() {
        generation.incrementAndGet();
        int n = cache.size();
        cache.clear();
        log.info("[UserPermCache] 전체 무효화 — {} 사용자 캐시 제거", n);
    }

    /** 발행 즉시 — 커밋 뒤(afterCommit)에 발행하는 곳은 이것으로 끝난다. */
    @EventListener
    public void onRoleChanged(RoleChangedEvent event) {
        // 보수적으로 전체 무효화. 영향받는 user 만 필터링하려면 event 에 영향 user 목록 필드 필요.
        invalidateAll();
    }

    /** 트랜잭션 안에서 발행한 곳 — 끝난 뒤(커밋·롤백 모두) 한 번 더 비운다. 트랜잭션이 없으면 바로 비운다. */
    @TransactionalEventListener(classes = RoleChangedEvent.class,
            phase = TransactionPhase.AFTER_COMPLETION, fallbackExecution = true)
    public void onRoleChangedAfterCompletion(RoleChangedEvent event) {
        invalidateAll();
    }

    /**
     * 사용자 PermKey 집합을 DB 로부터 빌드 — W1~W9 신규 RBAC chain.
     *
     * <ol>
     *   <li>{@code userId} → {@code List<String> roleGroupIds} (SecUserMapping, 지금 유효한 소속만)</li>
     *   <li>{@code roleGroupIds} → {@code List<String> roleIds} (SecRoleGroupMapping)</li>
     *   <li>{@code roleIds} → {@code List<SecRoleMapping> mappings} (SecRoleMapping)</li>
     *   <li>mappings 의 OBJECT_ID + PERMISSION_ID 한 번에 findAllById 로 enrich (N+1 방지)</li>
     *   <li>각 mapping 별 PermKey 카르테시안 (SecObj × SecPerm action 토큰 N개)</li>
     * </ol>
     */
    private Built build(String userId, LocalDateTime now) {
        if (permGraphLoader != null && permResolver != null) return buildV2(userId, now);
        return new Built(buildLegacy(userId), null);
    }

    private Set<PermKey> buildLegacy(String userId) {
        // step 1: USER → ROLE_GROUP (지금 유효한 개인 소속 ∪ 팀 표준)
        List<String> roleGroupIds = List.copyOf(memberships.roleGroupIds(userId));
        if (roleGroupIds.isEmpty()) return Set.of();

        // step 2: ROLE_GROUP → ROLE
        List<String> roleIds = secRoleGroupMappingRepository.findRoleIdsByRoleGroupIdIn(roleGroupIds);
        if (roleIds == null || roleIds.isEmpty()) return Set.of();

        // step 3: ROLE → (OBJECT_ID, PERMISSION_ID)
        List<SecRoleMapping> mappings = secRoleMappingRepository.findByRoleIdIn(roleIds);
        if (mappings == null || mappings.isEmpty()) return Set.of();

        // step 4: OBJECT_ID / PERMISSION_ID 한 번에 enrich (N+1 방지)
        Set<String> objectIds = new LinkedHashSet<>();
        Set<String> permissionIds = new LinkedHashSet<>();
        for (SecRoleMapping rm : mappings) {
            if (rm.getObjectId() != null) objectIds.add(rm.getObjectId());
            if (rm.getPermissionId() != null) permissionIds.add(rm.getPermissionId());
        }
        if (objectIds.isEmpty() || permissionIds.isEmpty()) return Set.of();

        java.util.Map<String, SecObj> objById = new java.util.HashMap<>();
        for (SecObj obj : secObjRepository.findAllById(objectIds)) {
            objById.put(obj.getObjectId(), obj);
        }
        java.util.Map<String, SecPerm> permById = new java.util.HashMap<>();
        for (SecPerm perm : secPermRepository.findAllById(permissionIds)) {
            permById.put(perm.getPermissionId(), perm);
        }

        // step 5: PermKey 카르테시안 빌드
        Set<PermKey> result = new HashSet<>();
        for (SecRoleMapping rm : mappings) {
            String objectId = rm.getObjectId();
            String permissionId = rm.getPermissionId();
            if (objectId == null || permissionId == null) continue;

            SecObj obj = objById.get(objectId);
            SecPerm perm = permById.get(permissionId);
            if (obj == null || perm == null) continue;

            String systemCode = obj.getSystemCode();
            String moduleId = (systemCode == null || systemCode.isBlank())
                    ? DEFAULT_MODULE_ID : systemCode.trim().toLowerCase();
            String objIdLower = obj.getObjectId().trim().toLowerCase();

            for (String action : collectActions(perm)) {
                try {
                    // 2026-06-01 fix — FE OASIS URL `/api/{moduleId}/oasis/{objectId}/{action}` 와 정합.
                    // serviceId="oasis" 명시 — 이전 빈 문자열 / 3-segment 패턴은 OASIS URL 매칭 실패.
                    result.add(new PermKey(moduleId, OASIS_SERVICE_ID, objIdLower, action));
                } catch (IllegalArgumentException ignored) {
                    // action / objId 가 비어있으면 skip (PermKey 검증 위반)
                }
            }
        }
        return Collections.unmodifiableSet(result);
    }

    /**
     * perm-bench r3 — v2 키 빌드. 키 모양은 옛 빌드와 같다(D26):
     * {@code lower(trim(SYSTEM_CODE) ?: mcm)/lower(trim(OBJECT_ID))/action}.
     * action = resolver 효과({@code (perm.BTN ∩ obj.BTN) ∪ (perm.POPUP ∩ obj.POPUP)}, SYSADMIN = 허용 값 전부).
     */
    private Built buildV2(String userId, LocalDateTime now) {
        PermGraph graph = permGraphLoader.loadForUsers(Set.of(userId));
        Set<PermKey> result = new HashSet<>();
        for (Map.Entry<String, Set<String>> e : permResolver.actionsOf(graph, userId).entrySet()) {
            ObjMeta obj = graph.objects().get(e.getKey());
            String systemCode = obj == null ? null : obj.systemCode();
            String moduleId = (systemCode == null || systemCode.isBlank())
                    ? DEFAULT_MODULE_ID : systemCode.trim().toLowerCase();
            String objIdLower = e.getKey().trim().toLowerCase();
            for (String action : e.getValue()) {
                try {
                    result.add(new PermKey(moduleId, OASIS_SERVICE_ID, objIdLower, action));
                } catch (IllegalArgumentException ignored) {
                    // 빈 objId·action = skip (옛 빌드와 같음)
                }
            }
        }
        return new Built(Collections.unmodifiableSet(result), nextPeriodChange(graph, now));
    }

    /**
     * 그 사람 그래프의 역할 그룹·역할·오브젝트 사용 기간이 now 뒤 처음 바뀌는 시각(없으면 null). 아직 시작 전인 것도 그래프에 실려 있다.
     * 오브젝트는 그 사람 역할의 퍼미션에 있는 것만 보고, SYSADMIN 역할이 있으면 전부 본다.
     */
    private static LocalDateTime nextPeriodChange(PermGraph graph, LocalDateTime now) {
        LocalDateTime next = null;
        for (GroupMeta g : graph.groups().values()) {
            next = nextBySecond(next, g.startActiveDate(), g.endActiveDate(), now);
        }
        for (RoleMeta r : graph.roles().values()) {
            next = nextBySecond(next, r.startActiveDate(), r.endActiveDate(), now);
        }
        Set<String> objectIds = new HashSet<>();
        graph.rolePerms().values().forEach(m -> objectIds.addAll(m.keySet()));
        // 판정기와 같게 그룹의 역할 ID 로 본다(역할 행이 없어도 SYSADMIN 이다)
        if (graph.groupRoles().values().stream()
                .anyMatch(ids -> ids.stream().anyMatch(CommPermQueryRepository.SYSADMIN_ROLE_IDS::contains))) {
            objectIds.addAll(graph.objects().keySet());
        }
        for (String objectId : objectIds) {
            ObjMeta o = graph.objects().get(objectId);
            if (o != null) next = nextBySecond(next, o.startActiveDate(), o.endActiveDate(), now);
        }
        return next;
    }

    /**
     * 판정기({@code DefaultPermResolver})는 초 단위로 자른 지금으로 기간을 본다 — 경계도 초에 맞춘다. 시각에 소수 초가 있으면
     * 시작은 다음 정초부터 유효하고, 자정이 아닌 종료는 그 초가 다 지나야 무효다. 맞추지 않으면 경계 직후에 옛 값을 다시 담는다.
     */
    private static LocalDateTime nextBySecond(LocalDateTime best, LocalDateTime start, LocalDateTime end, LocalDateTime now) {
        LocalDateTime from = start == null || start.getNano() == 0
                ? start : start.truncatedTo(ChronoUnit.SECONDS).plusSeconds(1);
        LocalDateTime to = end == null || end.toLocalTime().equals(LocalTime.MIDNIGHT)
                ? end : end.truncatedTo(ChronoUnit.SECONDS).plusNanos(999_000_000); // 무효 = 이 값 + 1ms = 다음 정초
        return ActiveMemberships.nextChange(best, from, to, now);
    }

    /**
     * {@link SecPerm} 의 4 텍스트 필드를 콤마 분할하여 action 토큰 집합 빌드.
     * 빈 토큰은 제거, 중복은 LinkedHashSet 으로 단일화.
     */
    private static Set<String> collectActions(SecPerm perm) {
        Set<String> actions = new LinkedHashSet<>();
        addTokens(actions, perm.getPermissionCommon());
        addTokens(actions, perm.getPermissionCustom());
        addTokens(actions, perm.getPopupBtn());
        addTokens(actions, perm.getPermissionAction());
        return actions;
    }

    private static void addTokens(Set<String> sink, String csv) {
        if (csv == null || csv.isBlank()) return;
        for (String raw : csv.split(",")) {
            if (raw == null) continue;
            String t = raw.trim();
            if (!t.isEmpty()) sink.add(t);
        }
    }

    private record Entry(Set<PermKey> perms, long expiresAt) {}

    /** 계산 결과 — nextChange = 권한이 달라질 수 있는 다음 시각(소속 기간 제외, 없으면 null). */
    private record Built(Set<PermKey> perms, LocalDateTime nextChange) {}
}
