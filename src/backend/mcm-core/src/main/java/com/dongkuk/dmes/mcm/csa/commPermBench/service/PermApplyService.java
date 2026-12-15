/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: commPermBench apply action — 저장된 초안을 한 트랜잭션으로 적용(잠금·검사·지문·잃는 사람 확인·쓰기·이력·초안 삭제·커밋 뒤 RoleChangedEvent)
 * 수정: 2026-12-02 @jongik-sv — applyChanges simReason 인자 · checkChanges 공용(역할 관리 applyRoleClean, 5단계 S2)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.event.RoleChangedEvent;
import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.repository.CommPermQueryRepository;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.CommPermBenchApplyRequest;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.PermBenchResultRow;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.GroupSimilarity;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleCleanPlan;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity;
import com.dongkuk.dmes.mcm.entity.SecPermDraft;
import com.dongkuk.dmes.mcm.entity.SecPermHis;
import com.dongkuk.dmes.mcm.entity.SecPermHisDtl;
import com.dongkuk.dmes.mcm.entity.SecRole;
import com.dongkuk.dmes.mcm.repository.SecPermDraftRepository;
import com.dongkuk.dmes.mcm.security.perm.ImpactCalculator;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.PermResolver;
import com.dongkuk.dmes.mcm.security.perm.PermTokens;
import com.dongkuk.dmes.mcm.security.perm.UserGroupPeriod;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BiFunction;

/**
 * apply action. 응답 = grid {@code result} 한 줄(APPLY_ID·CHANGE_CNT), BPMN output="result".
 *
 * <p><b>순서</b>(BPMN설계서 §2.5, 기능설계서 검증 순서 V-005 → V-006 → V-004 → V-008 → XV-003 → V-003 → V-009 → V-001 → V-002 → XV-002 → XV-001):
 * <ol>
 *   <li>내 초안 행 잠금({@link PermApplyStore#lockDraft}, WAIT 5) → 초안 읽기. 변경 0건 = {@code VALIDATION_ERROR}(V-005)</li>
 *   <li>메모 1,000자 이하(V-006, {@code VALIDATION_ERROR}). 변경의 범위가 기준 지문에 없으면 {@code PERM_DRAFT_CORRUPT}</li>
 *   <li>잠금({@link PermApplyStore#lockScopes}, WAIT 5) — 키 하나의 TreeSet(종류·키 오름차순: dept → group → object → role → user).
 *       <ul>
 *         <li>지문 범위(기준 지문 키 = 변경 범위): USER_GRP → {@code user:KEY1}, GRP_ROLE → {@code group:KEY1}, ROLE_OBJ → {@code role:KEY1},
 *             ROLE → {@code role:KEY1}, ROLEGROUP → {@code group:KEY1}, DEPT_GRP → {@code dept:KEY1}(잠금 전용 표 TB_MCM_SEC_TEAM_LOCK —
 *             팀 표준이 아직 없는 팀도 잠근다. 이유는 PermApplyRepository 클래스 주석)</li>
 *         <li>잠금 전용 키(지문 비교에는 쓰지 않는다): USER_GRP · DEPT_GRP → {@code group:KEY2}, GRP_ROLE → {@code role:KEY2},
 *             USER_TEAM → {@code user:소속 줄의 USER_ID},
 *             ROLE UPD(retireTp) → {@code role:intoRoleIds}(없앤 역할 검사가 읽는 대신 역할), ROLE_OBJ ADD·UPD → {@code object:KEY2}(TB_MCM_SEC_OBJ). 검사(SYSADMIN 을 가진 그룹인가 V-009, 오브젝트 허용 값 V-002)가
 *             읽는 행을 다른 적용이 같은 때 바꾸지 못하게 한다 — 예: 다른 관리자가 그룹 G 에 SYSADMIN 을 붙이는 중이면
 *             G 에 사람을 넣는 적용은 기다렸다가 PERM_FORBIDDEN 을 받는다</li>
 *       </ul></li>
 *   <li>{@link PermChangeValidator#check}(APPLY) — 잠근 뒤라 XV-003(대상 없음)이 잠근 상태로 판정된다.
 *       PERM_BAD_VALUE·NOT_FOUND·PERM_FORBIDDEN·PERM_EMPTY_BTN·PERM_NOT_IN_OBJ. 이어서 BTN·POPUP 길이(1,000자) {@code PERM_BAD_VALUE}</li>
 *   <li>범위 지문 비교(기준 지문 키만) — 다르면 {@code PERM_CONFLICT: user:u1,role:R2}(XV-002)</li>
 *   <li>영향 다시 계산({@link PermImpactCalculator}, loadAll · 후보 = before ∪ after).
 *       이어서 같은 그래프로 비슷함 점검({@link RoleSimilarity#checkDraft} — 바뀐 역할 × 전체 역할만, 전체 쌍 계산 없음, 결정 R3):
 *       BLOCK ≥ 1 = {@code PERM_SIM_SAME: R1=S1,…} → 없앤 역할 검사({@link RoleCleanPlan#checkRetire}, retireTp 있는 ROLE UPD 만):
 *       잃는 사람 = {@code PERM_SPLIT_LOSS: role:R}, 그 밖 = {@code PERM_BAD_VALUE: role:R group|into|dataPerm} → WARN 인데 simReason 5자 미만 = {@code PERM_SIM_REASON: R1,…}
 *       → 메모 앞 {@code [유사] R≈S 92.0% · 사유: …} 를 붙인 합계 1,000자 초과 = {@code VALIDATION_ERROR}.
 *       예외(권한이 기존 그룹과 같은 새 그룹)도 같은 사유 칸을 요구하고
 *       {@code [예외] R, G=H} 로 적는다(둘 다 있으면 {@code [유사] … · [예외] … · 사유: …}).
 *       그 뒤 잃는 사람 ≥ 1 이고 confirmLoss ≠ Y 이면 {@code PERM_NEED_CONFIRM: {잃는 사람 수}}(XV-001, FE 가 수를 확인 창에 보인다)
 *       — 막힐 적용에 잃는 사람 확인을 먼저 묻지 않는다</li>
 *   <li>쓰기 — 초안 순서와 관계없이 ROLEGROUP → TB_MCM_SEC_ROLEGROUP, ROLE → TB_MCM_SEC_ROLE,
 *       DEPT_GRP → TB_MCM_SEC_DEPT_ROLEGROUP, USER_TEAM → TB_MCM_SEC_USER_TEAM(종료일 · 사유), USER_GRP → TB_MCM_SEC_USER_MAPPING,
 *       GRP_ROLE → TB_MCM_SEC_ROLEGROUP_MAPPING, ROLE_OBJ → TB_MCM_SEC_ROLE_PERM 순(같은 종류 안은 초안 순서) → flush.
 *       새 그룹·역할은 넣자마자 flush 한다(연결 FK 보다 먼저. 같은 ID 가 이미 있으면 {@code PERM_CONFLICT: group:G}·{@code role:R}).
 *       옛 TB_MCM_SEC_PERM·TB_MCM_SEC_ROLE_MAPPING 은 쓰지 않는다(D10). 제약 위반 = {@code PERM_CONFLICT: {범위}}.
 *       SYSADMIN 보유자 확인은 지금(0명·본인 해제)과, SYSADMIN 그룹 소속에 종료일을 쓴 경우 그 다음 날(0명)을 본다</li>
 *   <li>이력 머리 TB_MCM_SEC_PERM_HIS + 줄 TB_MCM_SEC_PERM_HIS_DTL(실제로 쓴 변경만). 머리 PK 위반 = {@code PERM_BUSY}</li>
 *   <li>초안 행 삭제 → flush</li>
 *   <li>커밋 뒤(afterCommit) {@link RoleChangedEvent} 발행(Q-023). 실패·롤백이면 발행하지 않는다</li>
 * </ol>
 * 어디서 실패해도 OASIS process 트랜잭션(txBiz)이 전부 되돌리고 초안은 남는다. 잠금 대기 5초 초과(ORA-30006)·교착(ORA-00060) =
 * {@code PERM_BUSY: 다른 적용이 진행 중입니다}.
 *
 * <p><b>알려진 한계</b>
 * <ul>
 *   <li>(S10-1) 옛 화면 저장은 범위 부모 행을 잠그지 않는다. 5번 지문 비교와 커밋 사이에 옛 화면이 같은 행을 저장하면
 *       감지하지 못하고 나중 쓰기가 이긴다(lost update). 같은 키를 동시에 넣는 경우만 제약 위반 → PERM_CONFLICT 로 잡힌다</li>
 *   <li>범위가 겹치지 않는 두 적용은 줄 세우지 않는다. 효과가 겹치면(예: 한 쪽은 그룹 G 의 역할을, 다른 쪽은 G 에 든 사람의
 *       그룹을 바꿈) 6번의 GAIN·LOSE 건수와 잃는 사람 확인은 각자의 적용 전 상태 기준이라 두 적용이 모두 끝난 상태와 다를 수 있다.
 *       권한 자체는 두 쓰기가 모두 반영된 상태가 정답이다(각 쓰기는 자기 범위만 고친다)</li>
 * </ul>
 *
 * <p><b>쓰기 규칙</b>(Q-032 — 아무 일도 없는 변경은 이력 줄도 없다):
 * <ul>
 *   <li>USER_GRP·GRP_ROLE ADD = 연결이 없을 때만 넣는다. DEL = native DELETE 의 지운 행 수로 판정(0 = no-op)</li>
 *   <li>USER_GRP ADD 인데 행이 이미 있으면(끝난 소속 포함, DB 행 기준) 시작·종료일이 같을 때 no-op, 다르면 시작·종료·사유를 덮어쓴다(이력 UPD).
 *       USER_GRP UPD = 종료일(없음·빈 글 = 상시)·사유만. 행이 없으면 {@code NOT_FOUND}, 값이 같으면 no-op</li>
 *   <li>ROLE ADD = 종류 기본 B, 예외 사유 빈 글 = null. ROLE UPD = 보낸 칸만, 바뀌는 것이 없으면 no-op.
 *       ROLEGROUP ADD = USE_TP Y. ROLEGROUP UPD = 보낸 칸(이름·설명·사용 여부)만, 기간은 그대로, 바뀌는 것이 없으면 no-op.
 *       행이 없으면 {@code NOT_FOUND}. 사용 안 함 그룹은 역할을 주지 않으므로 useTp=N 은 잃는 사람 확인·SYSADMIN 보유자 확인을 거친다</li>
 *   <li>ROLE_OBJ ADD·UPD = 행이 없으면 넣고(이력 OP_TP=ADD), 있으면 BTN·POPUP·AI 를 바꾸고 DATA_PERM 은 그대로(OP_TP=UPD).
 *       AI(D48) = attrs aiPerm(없으면 BTN ∪ POPUP), 그 줄 BTN ∪ POPUP 밖 값은 버리고 빈 목록은 NULL.
 *       값이 같으면(토큰 집합 비교) 아무 일도 없다. 영향 계산의 {@code PermGraph.applyChanges} 가 ADD·UPD 를 같은 upsert 로
 *       다루므로 쓰기도 같게 둔다. 이력의 OP_TP 는 요청 OP 가 아니라 실제로 한 일이다. UPD 는 편집한 값만 쓴다 — 오브젝트 밖 옛 값은 버려진다(Q-033)</li>
 *   <li>ROLE_OBJ DEL = native DELETE 의 지운 행 수로 판정(이력 전 값은 지우기 직전에 읽은 값)</li>
 * </ul>
 *
 * <p><b>이력 값 형식</b>(BPMN설계서 §4.5 기본안 확정, Q-017):
 * <ul>
 *   <li>APPLY_ID = {@code PA} + KST {@code yyyyMMddHHmmssSSS} + 일련 3자리(총 22자). 일련은 JVM 마다 임의 시작점에서 1씩 늘고
 *       이미 있으면 다음 수. 남은 위험: 여러 노드가 같은 밀리초에 같은 일련을 고르면 머리 PK 위반 → {@code PERM_BUSY}(다시 시도하면 된다).
 *       DB 시퀀스는 마이그레이션이 필요해 perm-core 결정 대기</li>
 *   <li>USER_GRP·GRP_ROLE: ADD = {@code N} → {@code Y}, DEL = {@code Y} → {@code N}(연결 있음 여부)</li>
 *   <li>USER_GRP 기간: ADD 에 시작·종료·사유 가운데 하나라도 있으면 후 값 {@code Y|START=…|END=…|RSN=…}. UPD(기간 덮어쓰기 포함)는 전·후
 *       {@code START=2026-12-01|END=2027-02-28|RSN=…}(없는 날 = 빈 값, 상시 = {@code END=})</li>
 *   <li>ROLE: {@code NM=…|DESC=…|KIND=B|USE=Y|EXC=…}(ADD 전 = null). retireTp 가 있는 UPD 후 값에는 {@code |RETIRE=SPLIT>R_1,R_2}. ROLEGROUP ADD 후 값 = {@code NM=…|DESC=…}(전 = null),
 *       ROLEGROUP UPD 전·후 = {@code NM=…|DESC=…|USE=Y}(없는 설명 = 빈 값). 2,000자 규칙은 ROLE_OBJ 와 같다</li>
 *   <li>ROLE_OBJ: {@code BTN=find,save|POPUP=lotPop|AI=find,lotPop}(정리된 쉼표 목록, 빈 칸은 {@code POPUP=}·{@code AI=}). 행이 없으면 null.
 *       D48 전에 쓴 이력에는 {@code |AI=} 가 없다.
 *       2,000자(코드 포인트)를 넘으면 앞 1,999자 + {@code …}</li>
 *   <li>KEY1·KEY2 = PermChange 의 key1·key2, SEQ_NO = 1부터 쓴 순서(종류 순, 같은 종류 안은 초안 순서)</li>
 *   <li>CHANGE_CNT = 실제로 쓴 줄 수(이력 줄 수). GAIN_USER_CNT·LOSE_USER_CNT = 6번의 다시 계산한 값</li>
 * </ul>
 * 쓴 줄이 0건이어도(모두 no-op) 머리 한 줄은 남기고 초안을 지운다 — 적용했다는 사실은 남긴다. 그때 이벤트는 내지 않는다.
 *
 * <p><b>이벤트 roleIds</b> = 쓴 ROLE·ROLE_OBJ 의 KEY1 ∪ 쓴 GRP_ROLE 의 KEY2 ∪ 쓴 USER_GRP 그룹·사용 여부를 바꾼 ROLEGROUP 그룹이 가진 역할
 * (적용 전 그래프 ∪ 적용 후 그래프).
 * USER_GRP 그룹에 역할이 하나도 없으면(전·후 모두) roleIds 가 빌 수 있다 — 그래도 발행한다: {@code UserPermCache} 는 roleIds 와
 * 무관하게 전체를 무효화한다(D30). BFF 리스너는 빈 roleIds 면 돌아가지만, 그때는 권한이 실제로 바뀌지 않았다.
 *
 * <p>가이드 §6-B: {@code @Transactional} 을 쓰지 않는다. 트랜잭션은 BPMN process {@code tx=txBiz}.
 */
@Service
public class PermApplyService {

    private static final Logger log = LoggerFactory.getLogger(PermApplyService.class);

    static final String VALIDATION = "VALIDATION_ERROR";
    static final String CONFLICT = "PERM_CONFLICT";
    static final String NEED_CONFIRM = "PERM_NEED_CONFIRM";
    static final String BUSY = "PERM_BUSY";
    static final String SIM_SAME = "PERM_SIM_SAME";
    static final String SIM_REASON = "PERM_SIM_REASON";
    static final String SPLIT_LOSS = "PERM_SPLIT_LOSS";
    /** simReason 최소 길이(코드 포인트). 역할 관리 saveCmRoleMap 도 쓴다(5단계 S1). */
    public static final int SIM_REASON_MIN = 5;
    static final String BAD_VALUE = PermChangeValidator.BAD_VALUE;

    /** 잠금 키 — 오브젝트(잠금 전용). 다른 접두는 {@link PermDraftFingerprint}. */
    public static final String OBJECT = "object:";

    /** 이력 머리 APPLY_MEMO 칸 길이. 역할 관리 saveCmRoleMap 도 쓴다(5단계 S1). */
    public static final int MEMO_MAX = 1000;
    static final int PERM_MAX = 1000;
    static final int VAL_MAX = 2000;
    /** TB_MCM_SEC_USER_TEAM.RSN 칸 길이. */
    static final int TEAM_RSN_MAX = 300;

    public static final String LINK_ON = "Y";
    public static final String LINK_OFF = "N";

    /** 쓰기 순서 — 연결·퍼미션이 가리키는 그룹·역할이 먼저. */
    private static final List<String> WRITE_ORDER = List.of(PermChange.ROLEGROUP, PermChange.ROLE, PermChange.DEPT_GRP,
            PermChange.USER_TEAM, PermChange.USER_GRP, PermChange.GRP_ROLE, PermChange.ROLE_OBJ);
    /** 팀 변경 종류(4단계 계약 §3.5). */
    private static final Set<String> TEAM_TPS = Set.of(PermChange.DEPT_GRP, PermChange.USER_TEAM);

    private static final ZoneId KST = ZoneId.of("Asia/Seoul");
    private static final DateTimeFormatter ID_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmmssSSS");
    /** 일련 — JVM 마다 임의 시작점(노드끼리 0부터 겹치지 않게). */
    private static final AtomicInteger SEQ = new AtomicInteger(new SecureRandom().nextInt(1000));

    private final SecPermDraftRepository drafts;
    private final PermApplyStore store;
    private final PermChangeValidator validator;
    private final PermDraftFingerprint fingerprint;
    private final ObjectProvider<PermGraphLoader> loaders;
    private final ObjectProvider<PermResolver> resolvers;
    private final ObjectProvider<ImpactCalculator> calculators;
    private final SecurityIdentity identity;
    private final ApplicationEventPublisher events;
    private final Clock clock;
    private final SysadminGuard sysadminGuard;
    /** 비슷함 판정. 기본 = core. 시험에서만 바꾼다. */
    BiFunction<PermGraph, List<PermChange>, List<RoleSimilarity.Check>> simCheck = RoleSimilarity::checkDraft;

    /** 적용 결과로 활성 SYSADMIN 보유자가 0명(perm-crudfix c5 c). */
    static final String LAST_SYSADMIN_MSG = "적용하면 사용 중인 시스템관리자가 0명이 됩니다. 초안은 그대로 남습니다";
    /** 본인 SYSADMIN 해제(perm-crudfix c5 c). */
    static final String SELF_LOCKOUT_MSG = "본인 계정의 시스템관리자 권한은 뺄 수 없습니다. 초안은 그대로 남습니다";

    @Autowired
    public PermApplyService(SecPermDraftRepository drafts, PermApplyStore store,
                            PermChangeValidator validator, PermDraftFingerprint fingerprint,
                            ObjectProvider<PermGraphLoader> loaders, ObjectProvider<PermResolver> resolvers,
                            ObjectProvider<ImpactCalculator> calculators, SecurityIdentity identity,
                            ApplicationEventPublisher events, SysadminGuard sysadminGuard) {
        this(drafts, store, validator, fingerprint, loaders, resolvers, calculators, identity, events, Clock.system(KST),
                sysadminGuard);
    }

    /** 시각을 고정하는 구성(시험용). */
    PermApplyService(SecPermDraftRepository drafts, PermApplyStore store,
                     PermChangeValidator validator, PermDraftFingerprint fingerprint,
                     ObjectProvider<PermGraphLoader> loaders, ObjectProvider<PermResolver> resolvers,
                     ObjectProvider<ImpactCalculator> calculators, SecurityIdentity identity,
                     ApplicationEventPublisher events, Clock clock, SysadminGuard sysadminGuard) {
        this.sysadminGuard = sysadminGuard;
        this.drafts = drafts;
        this.store = store;
        this.validator = validator;
        this.fingerprint = fingerprint;
        this.loaders = loaders;
        this.resolvers = resolvers;
        this.calculators = calculators;
        this.identity = identity;
        this.events = events;
        this.clock = clock;
    }

    /** 실제로 쓴 변경 한 줄(이력 줄). */
    record Applied(PermChange change, String opTp, String beforeVal, String afterVal) {
    }

    public List<Map<String, Object>> apply(CommPermBenchApplyRequest request) {
        CommPermBenchApplyRequest r = request != null ? request : new CommPermBenchApplyRequest();
        String owner = owner();
        boolean confirmLoss = "Y".equalsIgnoreCase(trimToEmpty(r.getConfirmLoss()));
        String memo = trimToNull(r.getMemo());

        // 1. 내 초안 행 잠금 → 읽기 (V-005)
        store.lockDraft(owner);
        SecPermDraft draft = drafts.findById(owner).orElse(null);
        List<PermChange> changes = draft == null ? List.of() : PermDraftService.parseChanges(draft.getDraftJson());
        if (changes.isEmpty()) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, VALIDATION + ": 적용할 초안이 없습니다.");
        }
        // 2. V-006 · 기준 지문 범위
        checkMemo(memo);
        Map<String, String> base = PermDraftFingerprint.fromJson(draft.getBaseFpJson());
        TreeSet<String> scopes = PermDraftFingerprint.scopeKeys(changes);
        List<String> unbased = new ArrayList<>();
        for (String k : scopes) {
            if (!base.containsKey(k)) {
                unbased.add(k);
            }
        }
        if (!unbased.isEmpty()) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, PermDraftService.DRAFT_CORRUPT
                    + ": 기준 지문에 없는 범위가 있습니다 (" + String.join(",", unbased) + "). 초안을 다시 저장하세요");
        }
        return run(owner, changes, base, memo, trimToNull(r.getSimReason()), confirmLoss, draft);
    }

    /**
     * 초안 없이 변경 목록을 바로 적용한다(팀 기본 권한 화면 saveTeamStd, 4단계 계약 §3.6 · 설계 Q-002).
     * 순서는 {@link #apply} 의 2-1 번부터 같다 — 다만 기준 지문이 없으므로 지문 비교(XV-002)를 하지 않는다(잠근 뒤 읽은 지금 상태가 기준).
     * 응답 = apply 와 같은 result 한 줄. 사유(memo) 필수 여부는 부르는 쪽이 정한다.
     */
    public List<Map<String, Object>> applyChanges(List<PermChange> changes, String memo, boolean confirmLoss) {
        return applyChanges(changes, memo, null, confirmLoss);
    }

    /**
     * {@link #applyChanges(List, String, boolean)} + 비슷함 사유(역할 관리 applyRoleClean, 5단계 S2 · A12).
     * simReason 은 작업대 apply 의 simReason 과 같다 — 비슷함 WARN · 예외가 있으면 5자 이상이어야 하고 메모 앞에 {@code [유사] …} 로 붙는다.
     * memo 와 simReason 이 같은 글이면 메모에 한 번만 쓴다.
     */
    public List<Map<String, Object>> applyChanges(List<PermChange> changes, String memo, String simReason, boolean confirmLoss) {
        String owner = owner();
        if (changes == null || changes.isEmpty()) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, VALIDATION + ": 적용할 변경이 없습니다.");
        }
        String m = trimToNull(memo);
        checkMemo(m);
        return run(owner, List.copyOf(changes), Map.of(), m, trimToNull(simReason), confirmLoss, null);
    }

    /**
     * 변경 목록 검사만(APPLY 모드, 잠금 없음) — 미리보기 전에 부른다(5단계 S2). 오류 = PERM_BAD_VALUE · NOT_FOUND · PERM_FORBIDDEN ·
     * PERM_EMPTY_BTN · PERM_NOT_IN_OBJ, BTN·POPUP 1,000자 초과 = PERM_BAD_VALUE.
     */
    public void checkChanges(List<PermChange> changes) {
        if (changes == null || changes.isEmpty()) {
            return;
        }
        validator.check(changes, PermChangeValidator.Mode.APPLY);
        checkLengths(changes);
    }

    /**
     * 초안 없이 변경 목록의 영향만 계산한다(저장 없음, saveTeamStd PREVIEW_YN=Y, 설계 Q-003). 검사 = APPLY 모드(잠금 없음).
     * limit = 영향 줄 최대 수(건수는 전체 기준).
     */
    public PermImpactCalculator.Result previewChanges(List<PermChange> changes, int limit) {
        if (changes == null || changes.isEmpty()) {
            return PermImpactCalculator.Result.empty();
        }
        checkChanges(changes);
        PermGraph before = require(loaders, "권한 그래프 로더(PermGraphLoader)").loadAll();
        return new PermImpactCalculator(require(resolvers, "권한 계산기(PermResolver)"),
                require(calculators, "영향 계산기(ImpactCalculator)")).compute(before, changes, limit);
    }

    private static void checkMemo(String memo) {
        if (memo != null && memo.length() > MEMO_MAX) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, VALIDATION + ": 메모는 1,000자 이하로 입력하세요.");
        }
    }

    /** 2-1 번부터 끝까지(초안 · 직접 적용 공용). base 가 비면 지문 비교를 건너뛴다. draft 가 null 이면 초안 삭제를 건너뛴다. */
    private List<Map<String, Object>> run(String owner, List<PermChange> changes, Map<String, String> base, String memo,
                                          String simReason, boolean confirmLoss, SecPermDraft draft) {
        TreeSet<String> scopes = PermDraftFingerprint.scopeKeys(changes);
        // 2-1. SYSADMIN 잠금 + 적용 전 보유자(c5 c). 범위 잠금보다 먼저 — 옛 화면 저장도 SYSADMIN 잠금을 쓰기 전에 먼저 잡으므로
        //      「SYSADMIN → 범위 행」 한 순서가 되어 교착하지 않는다.
        //      보유자를 줄일 수 있는 변경(mayReduceSysadmin)이 있거나, 범위 잠금이 SYSADMIN 역할 행을 잡을 때(GRP_ROLE … SYSADMIN)
        //      먼저 잠근다 — 뒤 경우를 빼면 「그룹 행 → SYSADMIN 행」 순서가 생겨 화면 저장과 교착한다(리뷰).
        //      넣기·퍼미션 값만 바꾸는 적용끼리는 줄 세우지 않는다.
        SysadminGuard.Check sysadminCheck = mayReduceSysadmin(changes, sysadminGuard.today()) || locksSysadminRole(changes)
                ? sysadminGuard.begin(BUSY) : null;

        // 3. 잠금 — 지문 범위 ∪ 잠금 전용 키, 한 TreeSet(종류·키 순)
        TreeSet<String> lockKeys = new TreeSet<>(base.keySet());
        lockKeys.addAll(scopes);
        lockKeys.addAll(lockOnlyKeys(changes));
        lockKeys.addAll(teamUserLockKeys(changes));
        store.lockScopes(lockKeys);

        // 4. 검사(잠근 상태 기준)
        validator.check(changes, PermChangeValidator.Mode.APPLY);
        checkLengths(changes);

        // 5. 지문 (XV-002) — 기준 지문 키만 비교
        List<String> conflicts = base.isEmpty() ? List.of()
                : PermDraftFingerprint.differing(base, fingerprint.compute(base.keySet()));
        if (!conflicts.isEmpty()) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, CONFLICT + ": " + String.join(",", conflicts));
        }

        // 6. 영향 다시 계산 (XV-001)
        PermGraph before = require(loaders, "권한 그래프 로더(PermGraphLoader)").loadAll();
        PermImpactCalculator.Result impact = new PermImpactCalculator(
                require(resolvers, "권한 계산기(PermResolver)"), require(calculators, "영향 계산기(ImpactCalculator)"))
                // limit 0: apply 는 건수(gain·lose)만 쓴다. 2-인자판은 영향 줄을 모두 만든다(SYSADMIN 을 1,000명 그룹에 주면 약 100만 줄)
                .compute(before, changes, 0);
        // 6-1. 비슷함 점검·예외(같은 그래프) → 메모 앞 [유사] … · [예외] …
        PermGraph planned = before.applyChanges(changes);
        List<RoleSimilarity.Check> checks = simCheck.apply(before, changes);
        rejectSame(checks);
        // 6-2. 합치기·나누기로 없앤 역할(같은 그래프, 대상 역할만) — 같은 역할 BLOCK 다음, 사유 요구 앞
        rejectRetire(RoleCleanPlan.checkRetire(before, planned, changes));
        memo = simMemo(checks, exceptions(planned, changes), simReason, memo);
        if (impact.loseUserCnt() > 0 && !confirmLoss) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, NEED_CONFIRM + ": " + impact.loseUserCnt());
        }

        // 7. 쓰기 → flush (제약 위반 = 잠그지 않는 옛 화면 저장과 겹침)
        List<Applied> applied;
        try {
            applied = write(changes);
            store.flush();
        } catch (DataIntegrityViolationException e) {
            throw conflictOnWrite(scopes, e);
        }
        List<PermChange> done = applied.stream().map(Applied::change).toList();
        PermGraph after = before.applyChanges(done);
        // 7-1. 적용 뒤 활성 SYSADMIN 보유자 0명·본인 해제 = 적용 전체 거절(롤백, 초안 남음)
        if (sysadminCheck != null) {
            sysadminCheck.verify(SysadminGuard.PERM_LAST_SYSADMIN, LAST_SYSADMIN_MSG,
                    SysadminGuard.PERM_SELF_LOCKOUT, SELF_LOCKOUT_MSG);
            // 7-2. 이중 방어 — SYSADMIN 그룹 소속에 종료일을 쓴 경우(검사가 막지만) 그 다음 날 0명도 거절
            sysadminGuard.verifyFutureEnd(sysadminEndDays(done, before, after), SysadminGuard.PERM_LAST_SYSADMIN);
        }

        // 8. 이력
        LocalDateTime now = LocalDateTime.now(clock.withZone(KST));
        String applyId = newApplyId(now);
        SecPermHis his = new SecPermHis();
        his.setApplyId(applyId);
        his.setApplyUserId(owner);
        his.setApplyAt(now);
        his.setChangeCnt(applied.size());
        his.setGainUserCnt(impact.gainUserCnt());
        his.setLoseUserCnt(impact.loseUserCnt());
        his.setApplyMemo(memo);
        List<SecPermHisDtl> rows = new ArrayList<>(applied.size());
        int seq = 0;
        for (Applied a : applied) {
            SecPermHisDtl d = new SecPermHisDtl();
            d.setApplyId(applyId);
            d.setSeqNo(++seq);
            d.setTargetTp(a.change().tp());
            d.setKey1(a.change().key1());
            d.setKey2(a.change().key2());
            d.setOpTp(a.opTp());
            d.setBeforeVal(a.beforeVal());
            d.setAfterVal(a.afterVal());
            rows.add(d);
        }
        try {
            store.insertHistory(his, rows);
        } catch (DataIntegrityViolationException e) {
            // APPLY_ID 가 다른 노드의 적용과 같은 밀리초·같은 일련으로 겹침
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, BUSY + ": 다른 적용과 겹쳤습니다. 다시 시도해 주세요");
        }

        // 9. 초안 삭제(초안 경로만)
        if (draft != null) {
            try {
                drafts.delete(draft);
                store.flush();
            } catch (DataIntegrityViolationException e) {
                throw conflictOnWrite(scopes, e);
            }
        }

        // 10. 커밋 뒤 이벤트 — 팀 변경(DEPT_GRP · USER_TEAM)만 있고 관련 역할이 없으면(빈 그룹) 권한이 바뀌지 않으므로 내지 않는다
        if (!applied.isEmpty()) {
            Set<String> roleIds = roleIdsOf(done, before, after);
            boolean teamOnly = done.stream().allMatch(c -> TEAM_TPS.contains(c.tp()));
            if (!roleIds.isEmpty() || !teamOnly) {
                publishAfterCommit(new RoleChangedEvent(roleIds));
            }
        }
        return List.of(new PermBenchResultRow(applyId, applied.size()).toRow());
    }

    /** 사유가 있어야 하는 예외 — 키 = 대상 ID(오류 문구), 값 = 메모 표기. 권한이 기존 그룹과 같은 새 그룹(폴더 2곳 역할 예외는 2026-12-01 없앰). */
    private Map<String, String> exceptions(PermGraph after, List<PermChange> changes) {
        Map<String, String> out = new LinkedHashMap<>();
        for (GroupSimilarity.Same s : PermImpactService.groupSame(after, changes)) {
            out.merge(s.groupId(), s.groupId() + "=" + s.sameGroupId(), (a, b) -> a + ", " + b);
        }
        return out;
    }

    /** 비슷함 BLOCK 이 하나라도 있으면 PERM_SIM_SAME. */
    private static void rejectSame(List<RoleSimilarity.Check> checks) {
        TreeSet<String> blocks = new TreeSet<>();
        for (RoleSimilarity.Check c : checks) {
            if (c.verdict() == RoleSimilarity.Verdict.BLOCK) {
                blocks.add(c.roleId() + "=" + orUnknown(PermImpactService.simRoleId(c)));
            }
        }
        if (!blocks.isEmpty()) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, SIM_SAME + ": " + String.join(",", blocks));
        }
    }

    /**
     * 없앤 역할 검사 결과로 거절한다(첫 대상). retireTp 가 없는 「사용 안 함」은 막지 않는다 — 잃는 사람 확인이 맡는다.
     * LOSS 는 confirmLoss=Y 로도 넘기지 못한다.
     */
    private static void rejectRetire(List<RoleCleanPlan.Retire> retired) {
        for (RoleCleanPlan.Retire t : retired) {
            if (t.retireTp() == null || t.failCd() == null) {
                continue;
            }
            String target = PermDraftFingerprint.ROLE + t.roleId();
            if ("LOSS".equals(t.failCd())) {
                throw new BusinessException(ErrorCode.BUSINESS_ERROR, SPLIT_LOSS + ": " + target);
            }
            String field = switch (t.failCd()) {
                case "GROUP_LEFT" -> "group";
                case "INTO_MISSING" -> "into";
                case "DATA_PERM" -> "dataPerm";
                default -> t.failCd();
            };
            throw new BusinessException(ErrorCode.INVALID_VALUE, BAD_VALUE + ": " + target + " " + field);
        }
    }

    /**
     * 비슷함 점검·예외로 거절하거나 메모를 만든다. BLOCK = PERM_SIM_SAME, WARN·예외인데 사유 5자 미만 = PERM_SIM_REASON,
     * 합친 메모 1,000자 초과 = VALIDATION_ERROR. 둘 다 없으면 메모 그대로(사유는 버린다).
     */
    static String simMemo(List<RoleSimilarity.Check> checks, Map<String, String> exceptions, String reason, String memo) {
        rejectSame(checks);
        Map<String, RoleSimilarity.Check> warns = new TreeMap<>();
        for (RoleSimilarity.Check c : checks) {
            if (c.verdict() == RoleSimilarity.Verdict.WARN) {
                warns.put(c.roleId(), c);
            }
        }
        if (warns.isEmpty() && exceptions.isEmpty()) {
            return memo;
        }
        if (reason == null || reason.codePointCount(0, reason.length()) < SIM_REASON_MIN) {
            Set<String> ids = new LinkedHashSet<>(warns.keySet());
            ids.addAll(exceptions.keySet());
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, SIM_REASON + ": " + String.join(",", ids));
        }
        List<String> parts = new ArrayList<>(warns.size());
        for (RoleSimilarity.Check c : warns.values()) {
            // PLUS = 판정을 낸 기준 역할·포함률, 그 밖 = best 쌍의 같음 비율
            boolean plus = "PLUS".equals(c.reasonCd()) && c.plus() != null;
            String sim = plus ? c.plus().baseRoleId() : PermImpactService.simRoleId(c);
            Double pct = plus ? Double.valueOf(c.plus().baseInRolePct())
                    : c.best() != null ? Double.valueOf(c.best().samePct()) : PermImpactService.containPct(c);
            parts.add(c.roleId() + "≈" + orUnknown(sim)
                    + (pct == null ? "" : " " + String.format(Locale.ROOT, "%.1f%%", pct)));
        }
        List<String> heads = new ArrayList<>(2);
        if (!parts.isEmpty()) {
            heads.add("[유사] " + String.join(", ", parts));
        }
        if (!exceptions.isEmpty()) {
            heads.add("[예외] " + String.join(", ", exceptions.values()));
        }
        // 메모가 사유와 같은 글이면(역할 관리 창 사유 하나, A12) 두 번 쓰지 않는다
        String out = String.join(" · ", heads) + " · 사유: " + reason
                + (memo == null || memo.equals(reason) ? "" : " · 메모: " + memo);
        if (out.length() > MEMO_MAX) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, VALIDATION + ": 유사 사유와 메모를 합쳐 1,000자 이하로 입력하세요.");
        }
        return out;
    }

    /**
     * SYSADMIN 보유자가 줄 수 있는 변경 — 사람↔그룹·그룹↔역할 연결 빼기, 소속에 종료일이나 미래 시작일 두기, SYSADMIN 역할의 USE_TP 바꾸기,
     * 그룹의 USE_TP 바꾸기(어느 그룹이 SYSADMIN 그룹인지 아직 모르므로 모든 그룹).
     * 검사 전(그룹이 SYSADMIN 그룹인지 알기 전)에 부르므로 넓게 잡는다. 날짜는 yyyy-MM-dd 글 비교(형식은 뒤의 검사가 거른다).
     */
    static boolean mayReduceSysadmin(List<PermChange> changes, LocalDate today) {
        for (PermChange c : changes) {
            boolean del = PermChange.DEL.equals(c.op());
            if (del && (PermChange.USER_GRP.equals(c.tp()) || PermChange.GRP_ROLE.equals(c.tp()))) {
                return true;
            }
            if (!del && PermChange.USER_GRP.equals(c.tp())) {
                String end = c.attr("endDate");
                String start = c.attr("startDate");
                if ((end != null && !end.isBlank()) || (start != null && start.compareTo(today.toString()) > 0)) {
                    return true;
                }
            }
            if (PermChange.ROLE.equals(c.tp()) && c.attr("useTp") != null && SysadminGuard.isSysadminRoleId(c.key1())) {
                return true;
            }
            if (PermChange.ROLEGROUP.equals(c.tp()) && c.attr("useTp") != null) {
                return true;
            }
        }
        return false;
    }

    /** 범위 잠금이 SYSADMIN 역할 행(role:SYSADMIN·role:ROLE_SYSADMIN)을 잡는가 — GRP_ROLE KEY2 · ROLE_OBJ·ROLE KEY1 · retire 의 intoRoleIds. */
    static boolean locksSysadminRole(List<PermChange> changes) {
        for (PermChange c : changes) {
            if (PermChange.GRP_ROLE.equals(c.tp()) && CommPermQueryRepository.isSysadmin(c.key2())) return true;
            if ((PermChange.ROLE_OBJ.equals(c.tp()) || PermChange.ROLE.equals(c.tp()))
                    && CommPermQueryRepository.isSysadmin(c.key1())) return true;
            if (PermChange.ROLE.equals(c.tp()) && c.attr("retireTp") != null
                    && PermChangeValidator.intoRoleIds(c).stream().anyMatch(CommPermQueryRepository::isSysadmin)) return true;
        }
        return false;
    }

    /** 이번에 SYSADMIN 그룹(적용 전 ∪ 적용 후에 SYSADMIN 역할이 든 그룹) 소속에 쓴 종료일들. */
    private static List<LocalDate> sysadminEndDays(List<PermChange> done, PermGraph before, PermGraph after) {
        List<LocalDate> out = new ArrayList<>();
        for (PermChange c : done) {
            if (!PermChange.USER_GRP.equals(c.tp()) || PermChange.DEL.equals(c.op())) {
                continue;
            }
            LocalDateTime end = day(c.attr("endDate"));
            if (end != null && (hasSysadmin(before, c.key2()) || hasSysadmin(after, c.key2()))) {
                out.add(end.toLocalDate());
            }
        }
        return out;
    }

    private static boolean hasSysadmin(PermGraph g, String groupId) {
        return g.groupRoles().getOrDefault(groupId, Set.of()).stream().anyMatch(SysadminGuard::isSysadminRoleId);
    }

    /** 잠금 전용 키 — USER_GRP group:KEY2, GRP_ROLE role:KEY2, ROLE UPD(retireTp) role:intoRoleIds, ROLE_OBJ ADD·UPD object:KEY2. */
    static Set<String> lockOnlyKeys(List<PermChange> changes) {
        Set<String> out = new TreeSet<>();
        for (PermChange c : changes) {
            switch (c.tp()) {
                case PermChange.USER_GRP -> out.add(PermDraftFingerprint.GROUP + c.key2());
                // 팀 표준에 넣을 그룹의 역할 · 사용 여부를 검사가 읽는다
                case PermChange.DEPT_GRP -> out.add(PermDraftFingerprint.GROUP + c.key2());
                case PermChange.GRP_ROLE -> out.add(PermDraftFingerprint.ROLE + c.key2());
                // 이미 대신 역할을 가진 그룹은 GRP_ROLE 줄이 없다 — 검사 중 그 역할 퍼미션이 바뀌지 않게 함께 잠근다
                case PermChange.ROLE -> {
                    if (c.attr("retireTp") != null) {
                        PermChangeValidator.intoRoleIds(c).forEach(r -> out.add(PermDraftFingerprint.ROLE + r));
                    }
                }
                case PermChange.ROLE_OBJ -> {
                    if (!PermChange.DEL.equals(c.op())) {
                        out.add(OBJECT + c.key2());
                    }
                }
                default -> { }
            }
        }
        return out;
    }

    /** USER_TEAM UPD 의 잠금 전용 키 {@code user:사람}(소속 줄의 USER_ID, 잠그기 전에 읽는다 — 줄의 사람은 바뀌지 않는다). 없는 줄은 건너뛴다(검사가 NOT_FOUND). */
    private Set<String> teamUserLockKeys(List<PermChange> changes) {
        Set<String> out = new TreeSet<>();
        for (PermChange c : changes) {
            if (PermChange.USER_TEAM.equals(c.tp())) {
                store.findUserTeam(c.key1()).ifPresent(t -> out.add(PermDraftFingerprint.USER + t.userId()));
            }
        }
        return out;
    }

    private static BusinessException conflictOnWrite(Set<String> scopes, DataIntegrityViolationException e) {
        log.warn("[commPermBench] apply 쓰기 제약 위반(다른 저장과 겹침): scopes={}, msg={}", scopes, e.getMessage());
        return new BusinessException(ErrorCode.BUSINESS_ERROR, CONFLICT + ": " + String.join(",", scopes));
    }

    // ────────────────────────────────────────────────────────────────
    // 쓰기
    // ────────────────────────────────────────────────────────────────

    List<Applied> write(List<PermChange> changes) {
        List<PermChange> ordered = new ArrayList<>(changes);
        ordered.sort(Comparator.comparingInt(c -> WRITE_ORDER.indexOf(c.tp()))); // 안정 정렬 — 같은 종류는 초안 순서
        List<Applied> out = new ArrayList<>();
        for (PermChange c : ordered) {
            switch (c.tp()) {
                case PermChange.ROLEGROUP -> writeRoleGroup(c, out);
                case PermChange.ROLE -> writeRole(c, out);
                case PermChange.DEPT_GRP -> writeDeptGroup(c, out);
                case PermChange.USER_TEAM -> writeUserTeam(c, out);
                case PermChange.USER_GRP -> writeUserGroup(c, out);
                case PermChange.GRP_ROLE -> writeGroupRole(c, out);
                case PermChange.ROLE_OBJ -> writeRoleObj(c, out);
                default -> throw new BusinessException(ErrorCode.INVALID_VALUE, BAD_VALUE + ": 알 수 없는 TP 입니다 (" + c.tp() + ")");
            }
        }
        return out;
    }

    private void writeRoleGroup(PermChange c, List<Applied> out) {
        String target = PermDraftFingerprint.GROUP + c.key1();
        if (PermChange.UPD.equals(c.op())) {
            PermApplyStore.GroupRow before = store.findRoleGroup(c.key1()).orElseThrow(() -> notFound(target));
            PermApplyStore.GroupRow after = before.patched(c.attrs());
            if (after.equals(before)) {
                return;
            }
            if (!store.updateRoleGroup(c.key1(), c.attrs())) {
                throw notFound(target);
            }
            out.add(new Applied(c, PermChange.UPD, groupVal(before), groupVal(after)));
            return;
        }
        String name = c.attr("roleGroupNm");
        String desc = emptyToNull(c.attr("roleGroupDesc"));
        store.insertRoleGroup(c.key1(), name, desc);
        flushNew(target);
        out.add(new Applied(c, PermChange.ADD, null, clip("NM=" + orEmpty(name) + "|DESC=" + orEmpty(desc))));
    }

    private void writeRole(PermChange c, List<Applied> out) {
        String target = PermDraftFingerprint.ROLE + c.key1();
        if (PermChange.ADD.equals(c.op())) {
            String kind = c.attr("roleKindTp") == null ? SecRole.KIND_BASE : c.attr("roleKindTp");
            PermApplyStore.RoleRow row = new PermApplyStore.RoleRow(c.attr("roleNm"), c.attr("roleDesc"), kind, "Y",
                    emptyToNull(c.attr("exceptRsn")));
            store.insertRole(c.key1(), row.roleNm(), row.roleDesc(), row.roleKindTp(), row.exceptRsn());
            flushNew(target);
            out.add(new Applied(c, PermChange.ADD, null, roleVal(row)));
            return;
        }
        PermApplyStore.RoleRow before = store.findRole(c.key1()).orElseThrow(() -> notFound(target));
        PermApplyStore.RoleRow after = before.patched(c.attrs());
        if (after.equals(before)) {
            return;
        }
        if (!store.updateRole(c.key1(), c.attrs())) {
            throw notFound(target);
        }
        String retireTp = c.attr("retireTp");
        String afterVal = retireTp == null ? roleVal(after)
                : clip(roleVal(after) + "|RETIRE=" + retireTp + ">" + String.join(",", PermChangeValidator.intoRoleIds(c)));
        out.add(new Applied(c, PermChange.UPD, roleVal(before), afterVal));
    }

    private void writeUserGroup(PermChange c, List<Applied> out) {
        String user = c.key1();
        String group = c.key2();
        if (PermChange.DEL.equals(c.op())) {
            if (store.deleteUserGroup(user, group)) {
                out.add(new Applied(c, PermChange.DEL, LINK_ON, LINK_OFF));
            }
            return;
        }
        String target = PermDraftFingerprint.USER + user + "," + PermDraftFingerprint.GROUP + group;
        Optional<UserGroupPeriod> row = store.findUserGroup(user, group);
        LocalDateTime end = day(c.attr("endDate"));
        String rsn = emptyToNull(c.attr("periodRsn"));
        if (PermChange.ADD.equals(c.op())) {
            LocalDateTime start = day(c.attr("startDate"));
            if (row.isEmpty()) {
                store.insertUserGroup(user, group, start, end, rsn);
                boolean permanent = start == null && end == null && rsn == null;
                out.add(new Applied(c, PermChange.ADD, LINK_OFF,
                        permanent ? LINK_ON : clip(LINK_ON + "|" + periodVal(start, end, rsn))));
                return;
            }
            UserGroupPeriod old = row.get();
            if (Objects.equals(old.start(), start) && Objects.equals(old.end(), end)) {
                return;
            }
            if (!store.overwriteUserGroupPeriod(user, group, start, end, rsn)) {
                throw notFound(target);
            }
            out.add(new Applied(c, PermChange.UPD, clip(periodVal(old.start(), old.end(), old.rsn())),
                    clip(periodVal(start, end, rsn))));
            return;
        }
        UserGroupPeriod old = row.orElseThrow(() -> notFound(target));
        if (Objects.equals(old.end(), end) && Objects.equals(old.rsn(), rsn)) {
            return;
        }
        if (!store.updateUserGroupPeriod(user, group, end, rsn)) {
            throw notFound(target);
        }
        out.add(new Applied(c, PermChange.UPD, clip(periodVal(old.start(), old.end(), old.rsn())),
                clip(periodVal(old.start(), end, rsn))));
    }

    /** DEPT_GRP ADD = 줄이 없을 때만 넣는다, DEL = 지운 행 수로 판정. 이력 값 N → Y · Y → N. */
    private void writeDeptGroup(PermChange c, List<Applied> out) {
        if (PermChange.ADD.equals(c.op()) && !store.deptGroupExists(c.key1(), c.key2())) {
            store.insertDeptGroup(c.key1(), c.key2());
            out.add(new Applied(c, PermChange.ADD, LINK_OFF, LINK_ON));
        } else if (PermChange.DEL.equals(c.op()) && store.deleteDeptGroup(c.key1(), c.key2())) {
            out.add(new Applied(c, PermChange.DEL, LINK_ON, LINK_OFF));
        }
    }

    /**
     * USER_TEAM UPD(「바로 끝내기」) = 종료일 · 사유({@code 바로 끝내기: } + periodRsn)만 바꾼다. 줄이 없으면 NOT_FOUND, 값이 같으면 no-op.
     * 이력 값 = {@code END=yyyy-MM-dd|RSN=…}(상시 = {@code END=}).
     */
    private void writeUserTeam(PermChange c, List<Applied> out) {
        String target = "team:" + c.key1();
        PermTeamLookup.TeamRow old = store.findUserTeam(c.key1()).orElseThrow(() -> notFound(target));
        LocalDateTime end = day(c.attr("endDate"));
        String rsn = clipTo(PermChangeValidator.TEAM_END_RSN_PREFIX + orEmpty(c.attr("periodRsn")), TEAM_RSN_MAX);
        if (Objects.equals(old.end(), end) && Objects.equals(old.rsn(), rsn)) {
            return;
        }
        if (!store.updateUserTeamEnd(c.key1(), end, rsn)) {
            throw notFound(target);
        }
        out.add(new Applied(c, PermChange.UPD, clip("END=" + dayText(old.end()) + "|RSN=" + orEmpty(old.rsn())),
                clip("END=" + dayText(end) + "|RSN=" + rsn)));
    }

    /** RSN 칸(300자) 안으로 자른다. */
    private static String clipTo(String v, int max) {
        return v.codePointCount(0, v.length()) <= max ? v : v.substring(0, v.offsetByCodePoints(0, max));
    }

    private void writeGroupRole(PermChange c, List<Applied> out) {
        if (PermChange.ADD.equals(c.op()) && !store.groupRoleExists(c.key1(), c.key2())) {
            store.insertGroupRole(c.key1(), c.key2());
            out.add(new Applied(c, PermChange.ADD, LINK_OFF, LINK_ON));
        } else if (PermChange.DEL.equals(c.op()) && store.deleteGroupRole(c.key1(), c.key2())) {
            out.add(new Applied(c, PermChange.DEL, LINK_ON, LINK_OFF));
        }
    }

    private void writeRoleObj(PermChange c, List<Applied> out) {
        if (PermChange.DEL.equals(c.op())) {
            store.deleteRolePerm(c.key1(), c.key2()).ifPresent(gone ->
                    out.add(new Applied(c, PermChange.DEL, permVal(gone), null)));
            return;
        }
        String btn = PermTokens.join(PermTokens.parse(c.btnPerm()));
        String popup = emptyToNull(PermTokens.join(PermTokens.parse(c.popupPerm())));
        // AI(D48) — attrs 없음 = 처음 값 BTN ∪ POPUP(PermGraph 영향 계산과 같은 규칙), 줄 밖 값은 버림, 빈 목록 = NULL
        String ai = PermAiRules.toDb(PermAiRules.resolve(c.attr(PermChange.ATTR_AI_PERM),
                PermTokens.parse(btn), PermTokens.parse(popup)));
        Optional<PermApplyStore.PermRow> row = store.findRolePerm(c.key1(), c.key2());
        if (row.isEmpty()) {
            store.insertRolePerm(c.key1(), c.key2(), btn, popup, ai);
            out.add(new Applied(c, PermChange.ADD, null, permVal(btn, popup, ai)));
        } else if (!sameTokens(row.get().btnPerm(), btn) || !sameTokens(row.get().popupPerm(), popup)
                || !sameTokens(row.get().aiPerm(), ai)) {
            store.updateRolePerm(c.key1(), c.key2(), btn, popup, ai);
            out.add(new Applied(c, PermChange.UPD, permVal(row.get()), permVal(btn, popup, ai)));
        }
    }

    /** 새 그룹·역할 행을 바로 DB 로 보낸다 — 연결 FK 보다 먼저 있어야 하고, 같은 ID 경쟁(PK 위반)을 그 키의 충돌로 알린다. */
    private void flushNew(String scopeKey) {
        try {
            store.flush();
        } catch (DataIntegrityViolationException e) {
            throw conflictOnWrite(Set.of(scopeKey), e);
        }
    }

    private static BusinessException notFound(String target) {
        return new BusinessException(ErrorCode.INVALID_VALUE,
                PermChangeValidator.NOT_FOUND + ": 변경 대상이 없습니다: " + target);
    }

    /** yyyy-MM-dd → 그날 0시. 없음·빈 글 = null(제한 없음). 형식은 검사({@link PermChangeValidator})가 이미 거른다. */
    private static LocalDateTime day(String value) {
        return value == null || value.isEmpty() ? null : LocalDate.parse(value).atStartOfDay();
    }

    private static String periodVal(LocalDateTime start, LocalDateTime end, String rsn) {
        return "START=" + dayText(start) + "|END=" + dayText(end) + "|RSN=" + orEmpty(rsn);
    }

    private static String dayText(LocalDateTime at) {
        return at == null ? "" : at.toLocalDate().toString();
    }

    private static String roleVal(PermApplyStore.RoleRow r) {
        return clip("NM=" + orEmpty(r.roleNm()) + "|DESC=" + orEmpty(r.roleDesc()) + "|KIND=" + orEmpty(r.roleKindTp())
                + "|USE=" + orEmpty(r.useTp()) + "|EXC=" + orEmpty(r.exceptRsn()));
    }

    /** ROLEGROUP UPD 이력 값 {@code NM=…|DESC=…|USE=Y}. ADD 는 {@code NM=…|DESC=…} 그대로 둔다(FE 가 읽는 모양). */
    private static String groupVal(PermApplyStore.GroupRow g) {
        return clip("NM=" + orEmpty(g.roleGroupNm()) + "|DESC=" + orEmpty(g.roleGroupDesc()) + "|USE=" + orEmpty(g.useTp()));
    }

    /**
     * ROLE_OBJ 이력 값 {@code BTN=a,b|POPUP=c|AI=a,c}. AI 칸은 늘 붙인다(빈 값 = AI 못 누름) — D48 전 이력({@code |AI=} 없음)과 구분된다.
     * 2,000자(코드 포인트)를 넘으면 자른다. 역할 관리 saveCmRoleMap 이력도 같은 형식(5단계 S1).
     */
    public static String permVal(String btn, String popup, String ai) {
        return clip("BTN=" + PermTokens.join(PermTokens.parse(btn)) + "|POPUP=" + PermTokens.join(PermTokens.parse(popup))
                + "|AI=" + PermTokens.join(PermTokens.parse(ai)));
    }

    private static String permVal(PermApplyStore.PermRow r) {
        return permVal(r.btnPerm(), r.popupPerm(), r.aiPerm());
    }

    /** 이력 값 칸(2,000자) 안으로 자른다. */
    public static String clip(String v) {
        if (v.codePointCount(0, v.length()) <= VAL_MAX) {
            return v;
        }
        return v.substring(0, v.offsetByCodePoints(0, VAL_MAX - 1)) + "…";
    }

    private static boolean sameTokens(String a, String b) {
        return new LinkedHashSet<>(PermTokens.parse(a)).equals(new LinkedHashSet<>(PermTokens.parse(b)));
    }

    /** BTN_PERM·POPUP_PERM 칸 길이(1,000자) — DB 오류 대신 코드로 거절한다. */
    private static void checkLengths(List<PermChange> changes) {
        for (PermChange c : changes) {
            if (!PermChange.ROLE_OBJ.equals(c.tp()) || PermChange.DEL.equals(c.op())) {
                continue;
            }
            List<String> btn = PermTokens.parse(c.btnPerm());
            List<String> popup = PermTokens.parse(c.popupPerm());
            if (PermTokens.join(btn).length() > PERM_MAX || PermTokens.join(popup).length() > PERM_MAX) {
                throw new BusinessException(ErrorCode.INVALID_VALUE,
                        BAD_VALUE + ": 버튼·팝업 값은 1,000자 이하여야 합니다 (" + c.key1() + "/" + c.key2() + ")");
            }
            if (PermTokens.join(PermAiRules.resolve(c.attr(PermChange.ATTR_AI_PERM), btn, popup)).length() > PERM_MAX) {
                throw new BusinessException(ErrorCode.INVALID_VALUE,
                        BAD_VALUE + ": AI 값은 1,000자 이하여야 합니다 (" + c.key1() + "/" + c.key2() + ")");
            }
        }
    }

    // ────────────────────────────────────────────────────────────────
    // 이벤트
    // ────────────────────────────────────────────────────────────────

    /** ROLE·ROLE_OBJ KEY1 ∪ GRP_ROLE KEY2 ∪ USER_GRP · DEPT_GRP 그룹·useTp 를 바꾼 ROLEGROUP 그룹의 역할(before ∪ after) ∪ USER_TEAM 줄 팀의 팀 표준 그룹 역할. */
    static Set<String> roleIdsOf(List<PermChange> done, PermGraph before, PermGraph after) {
        Set<String> out = new TreeSet<>();
        for (PermChange c : done) {
            switch (c.tp()) {
                case PermChange.ROLE, PermChange.ROLE_OBJ -> out.add(c.key1());
                case PermChange.GRP_ROLE -> out.add(c.key2());
                case PermChange.USER_GRP, PermChange.DEPT_GRP -> {
                    out.addAll(before.groupRoles().getOrDefault(c.key2(), Set.of()));
                    out.addAll(after.groupRoles().getOrDefault(c.key2(), Set.of()));
                }
                // 소속 줄의 팀 → 팀 표준 그룹 → 역할(적용 전 그래프의 살아 있는 줄 기준)
                case PermChange.USER_TEAM -> before.userTeams().values().forEach(links -> links.forEach(t -> {
                    if (c.key1().equals(t.userTeamId())) {
                        for (String g : before.deptGroups(t.deptCd())) {
                            out.addAll(before.groupRoles().getOrDefault(g, Set.of()));
                        }
                    }
                }));
                // 그룹 사용 여부가 바뀌면 그 그룹 역할을 받는 사람의 권한이 바뀐다(이름·설명만 바꾸면 권한 변화 없음)
                case PermChange.ROLEGROUP -> {
                    if (PermChange.UPD.equals(c.op()) && c.attr("useTp") != null) {
                        out.addAll(before.groupRoles().getOrDefault(c.key1(), Set.of()));
                        out.addAll(after.groupRoles().getOrDefault(c.key1(), Set.of()));
                    }
                }
                default -> { }
            }
        }
        return out;
    }

    /**
     * 동기화가 켜진 트랜잭션 안이면 커밋 뒤(afterCommit)에 발행한다. 트랜잭션이 아예 없으면(시험·직접 호출) 곧바로 발행한다.
     * 실제 트랜잭션은 있는데 동기화가 꺼져 있으면 커밋 시점을 알 수 없으므로 커밋 전에 발행하지 않고 경고만 남긴다
     * (UserPermCache·BFF 캐시는 TTL 로 반영된다).
     */
    private void publishAfterCommit(RoleChangedEvent event) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    events.publishEvent(event);
                }
            });
        } else if (TransactionSynchronizationManager.isActualTransactionActive()) {
            log.warn("[commPermBench] 트랜잭션 동기화가 꺼져 있어 RoleChangedEvent 를 발행하지 않습니다(커밋 전 발행 방지): roleIds={}",
                    event.getRoleIds());
        } else {
            events.publishEvent(event);
        }
    }

    // ────────────────────────────────────────────────────────────────
    // 도우미
    // ────────────────────────────────────────────────────────────────

    /** {@code PA} + yyyyMMddHHmmssSSS + 일련 3자리. 이미 있으면 다음 일련. */
    String newApplyId(LocalDateTime at) {
        return nextApplyId(at, store::applyIdExists);
    }

    /**
     * 이력 머리 APPLY_ID 를 만든다 — {@code PA} + KST yyyyMMddHHmmssSSS + 일련 3자리. exists 가 참이면 다음 일련.
     * 일련은 JVM 하나에 하나(작업대 적용 · 역할 관리 저장 이력이 같이 쓴다, 5단계 S1). 1,000번 모두 겹치면 {@code PERM_BUSY}.
     */
    public static String nextApplyId(LocalDateTime at, java.util.function.Predicate<String> exists) {
        String prefix = "PA" + ID_TIME.format(at);
        for (int i = 0; i < 1000; i++) {
            String id = prefix + String.format("%03d", Math.floorMod(SEQ.getAndIncrement(), 1000));
            if (!exists.test(id)) {
                return id;
            }
        }
        throw new BusinessException(ErrorCode.BUSINESS_ERROR, BUSY + ": 다른 적용과 겹쳤습니다. 다시 시도해 주세요");
    }

    private String owner() {
        String user = identity.currentUserId();
        if (user == null || user.isBlank()) {
            throw new BusinessException(ErrorCode.ACCESS_DENIED, PermDraftService.NO_USER + ": 로그인한 사용자를 알 수 없습니다");
        }
        return user;
    }

    private static <T> T require(ObjectProvider<T> p, String what) {
        T t = p.getIfAvailable();
        if (t == null) {
            throw new BusinessException(ErrorCode.SERVICE_EXECUTION_ERROR,
                    PermBenchGraphSource.NOT_READY + ": " + what + "가 아직 등록되지 않았습니다");
        }
        return t;
    }

    private static String orUnknown(String s) {
        return s == null ? "?" : s;
    }

    private static String trimToEmpty(String s) {
        return s == null ? "" : s.trim();
    }

    private static String trimToNull(String s) {
        String t = trimToEmpty(s);
        return t.isEmpty() ? null : t;
    }

    private static String orEmpty(String s) {
        return s == null ? "" : s;
    }

    private static String emptyToNull(String s) {
        return s == null || s.isEmpty() ? null : s;
    }
}
