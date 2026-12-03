package com.dongkuk.dmes.mdm.common.metarev;

import com.dongkuk.dmes.mdm.common.dictionary.DomainImpactQueries;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeRemoval;
import com.dongkuk.dmes.mdm.common.support.MdmTemporalBinder;
import com.dongkuk.dmes.mdm.contract.common.AuditStamp;
import com.dongkuk.dmes.mdm.contract.common.MdmNativeAuditSupport;
import jakarta.persistence.EntityManager;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.hibernate.query.NativeQuery;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * MDM 메타 변경 기록기(spec docs/superpowers/specs/2026-10-02-mdm-meta-cache-design.md §3.2). 원장 쓰기 서비스가 쓰기 직후
 * "무엇이 바뀌었는지"만 넘기면, 업무 모듈 캐시 키로 펼쳐 {@code TB_MDM_META_REV} 에 쌓는다.
 *
 * <p>트랜잭션: {@link TransactionTemplate}(REQUIRED) 로 감싸 호출자 트랜잭션(OASIS action·서비스 TransactionTemplate)에 합류한다 —
 * 원장이 롤백되면 기록도 롤백된다. 호출자 트랜잭션이 없으면(서비스 직접 호출 시험) 스스로 연다. {@code @Transactional} 은 쓰지 않는다.
 *
 * <p>쓰기는 {@code INSERT … SELECT … FROM DUAL UNION ALL …} 네이티브 INSERT 한 문장이다({@link #CHUNK} 행씩). 키 수와 무관하게 SQL 문이
 * 하나라 서비스의 SQL 문 수 가드가 키 수만큼 늘지 않는다(Ruling R1). 여러 행 {@code VALUES (…), (…)} 는 Oracle 23 부터라 운영 Oracle 이
 * 23 미만이어도 되는 이 문법을 쓴다. 순번 {@code REV_SEQ} 는 IDENTITY 가 행마다 채운다.
 *
 * <p>변경 신호(ADR-0007 D2 개정, 2026-10-12): 행을 하나라도 넣으면 {@link MetaChangeSignaler#afterCommit()} 으로 그 트랜잭션이 커밋된 뒤 업무
 * 모듈에 확인 신호를 보내게 한다. 모든 기록(원장 SAVE·강제 EVICT·RELOAD)이 {@link #insert} 를 지나므로 여기 한 곳이다. 신호는 최선 노력이라
 * 기록·원장 트랜잭션에 영향을 주지 않는다. 신호기 빈이 없으면(시험 슬라이스) 건너뛴다.
 */
@Component
public class MetaRevisionRecorder {

    static final int CHUNK = 200;
    private static final String INSERT_HEAD = "INSERT INTO TB_MDM_META_REV (TARGET_TYPE, TARGET_KEY, CHANGE_KIND, "
            + "C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID, VER) ";

    private final EntityManager entityManager;
    private final DomainImpactQueries domainQueries;
    private final MasterCodeRemoval codeRemoval;
    private final MdmNativeAuditSupport audit;
    private final MdmTemporalBinder temporal;
    private final TransactionTemplate tx;
    private final List<LayoutColumnUsers> layoutUsers;
    private final ObjectProvider<MetaChangeSignaler> signaler;

    public MetaRevisionRecorder(EntityManager entityManager, DomainImpactQueries domainQueries, MasterCodeRemoval codeRemoval,
                                MdmNativeAuditSupport audit, MdmTemporalBinder temporal, PlatformTransactionManager transactionManager,
                                List<LayoutColumnUsers> layoutUsers, ObjectProvider<MetaChangeSignaler> signaler) {
        this.entityManager = entityManager;
        this.signaler = signaler;
        this.layoutUsers = List.copyOf(layoutUsers);
        this.domainQueries = domainQueries;
        this.codeRemoval = codeRemoval;
        this.audit = audit;
        this.temporal = temporal;
        this.tx = new TransactionTemplate(transactionManager);
    }

    /** 강제 기록이 더한 순번 범위. */
    public record MetaRevisionRange(long fromSeq, long toSeq, int count) {
    }

    /** 컬럼 저장 — {@link #column(String, String, boolean)} 의 레이아웃 펼침을 켠 쪽(의심스러우면 거는 쪽, spec §3.3). */
    public void column(String oldPhysName, String newPhysName) {
        column(oldPhysName, newPhysName, true);
    }

    /**
     * 컬럼 저장 — 두 물리명 모두(같으면 하나). 신규는 {@code oldPhysName} 이 null. {@code layoutFeedMayChange} 면 두 물리명을 쓰는 RELEASED
     * 전문(헤더면 쌓은 전문까지)을 LAYOUT 키로 더한다(검토 I1). D-151 뒤로 확정한 버전은 항목의 타입·단위·소수를 고정해 사전과 무관하므로
     * 이 펼침은 값이 바뀌지 않는 키까지 거는 무해한 캐시 무효화다(고정 표시가 없는 RELEASED — 확정 경로를 거치지 않은 고정 데이터 — 만 지금
     * 사전을 읽는다). 물리명이 바뀌면 옛 이름을 쓰는 항목이 사전을 잃으므로 옛 이름도 찾는다. 펼침 조회와 기록은 한 트랜잭션(호출자
     * 합류)에서 한 문장으로 남긴다.
     */
    public void column(String oldPhysName, String newPhysName, boolean layoutFeedMayChange) {
        column(oldPhysName, newPhysName, layoutFeedMayChange, List.of());
    }

    /**
     * {@link #column(String, String, boolean)} 에 그 컬럼의 시스템 별칭({@code TB_MDM_COLUMN_SYSTEM.PHYS_NAME}, 모든 시스템)을 COLUMN 키(대문자)로
     * 더한다 — 업무 모듈 캐시는 별칭 이름으로도 키를 둔다(spec 2026-10-03-mdm-column-system-alias-design L5·L6). 별칭이 바뀌는 저장이면 부르는 쪽이
     * 바뀌기 전·뒤 별칭을 모두 넘긴다. 별칭은 전문 펼침에 쓰지 않는다(전문 항목은 표준 물리명을 가리킨다).
     */
    public void column(String oldPhysName, String newPhysName, boolean layoutFeedMayChange, Collection<String> systemAliases) {
        tx.executeWithoutResult(status -> {
            Set<Key> keys = new LinkedHashSet<>();
            add(keys, MetaTargetType.COLUMN, oldPhysName);
            add(keys, MetaTargetType.COLUMN, newPhysName);
            if (systemAliases != null) {
                for (String alias : systemAliases) {
                    add(keys, MetaTargetType.COLUMN, alias);
                }
            }
            if (layoutFeedMayChange) {
                addLayoutsUsing(keys, physNames(oldPhysName, newPhysName));
            }
            insert(keys, MetaChangeKind.SAVE);
        });
    }

    /** 도메인 저장 — {@link #domain(Long, boolean)} 의 레이아웃 펼침을 켠 쪽. */
    public void domain(Long domainId) {
        domain(domainId, true);
    }

    /**
     * 도메인 저장 — 그 도메인 + 하위 도메인 전부 + 그 도메인들을 참조하는 컬럼 전부. {@code layoutFeedMayChange} 면 그 컬럼들을 쓰는 RELEASED
     * 전문까지 LAYOUT 키로 더한다(검토 I1 — 유효 타입·단위·소수가 하위로 상속된다. D-151 뒤로 확정한 버전은 이 변경과 무관해 무해한 캐시
     * 무효화로 남긴다).
     */
    public void domain(Long domainId, boolean layoutFeedMayChange) {
        tx.executeWithoutResult(status -> {
            Set<Key> keys = new LinkedHashSet<>();
            Set<String> phys = new LinkedHashSet<>();
            Set<Long> columnIds = new LinkedHashSet<>();
            expandDomain(domainId, keys, phys, columnIds);
            addSystemAliases(keys, columnIds);
            if (layoutFeedMayChange) {
                addLayoutsUsing(keys, phys);
            }
            insert(keys, MetaChangeKind.SAVE);
        });
    }

    public void rule(String ruleId) {
        Set<Key> keys = new LinkedHashSet<>();
        add(keys, MetaTargetType.RULE, ruleId);
        write(keys, MetaChangeKind.SAVE);
    }

    public void ruleSet(String setId) {
        Set<Key> keys = new LinkedHashSet<>();
        add(keys, MetaTargetType.RULE_SET, setId);
        write(keys, MetaChangeKind.SAVE);
    }

    /** 마스터코드 — 그 코드 + 그 코드를 {@code REF_KIND='CODE'} 로 직접 참조하는 컬럼(D-162)과 그 시스템 별칭. */
    public void code(String maruCodeId) {
        tx.executeWithoutResult(status -> {
            Set<Key> keys = new LinkedHashSet<>();
            add(keys, MetaTargetType.CODE, maruCodeId);
            Set<Long> columnIds = new LinkedHashSet<>();
            if (maruCodeId != null && !maruCodeId.isBlank()) {
                for (Object[] col : codeRemoval.referencingColumns(maruCodeId)) {
                    add(keys, MetaTargetType.COLUMN, (String) col[1]);
                    columnIds.add(((Number) col[0]).longValue());
                }
            }
            addSystemAliases(keys, columnIds);
            insert(keys, MetaChangeKind.SAVE);
        });
    }

    public void layouts(Collection<Long> layoutIds) {
        Set<Key> keys = new LinkedHashSet<>();
        for (Long id : layoutIds) {
            add(keys, MetaTargetType.LAYOUT, id == null ? null : String.valueOf(id));
        }
        write(keys, MetaChangeKind.SAVE);
    }

    /** 화면 삭제·재등록(spec §3.4 force) — 펼치지 않는다. */
    public MetaRevisionRange force(MetaTargetType type, Collection<String> keys, MetaChangeKind kind) {
        return tx.execute(status -> {
            Set<Key> set = new LinkedHashSet<>();
            for (String k : keys) {
                add(set, type, k);
            }
            int written = insert(set, kind);
            Number max = (Number) entityManager.createNativeQuery("SELECT MAX(REV_SEQ) FROM TB_MDM_META_REV").getSingleResult();
            long to = max == null ? 0L : max.longValue();
            return new MetaRevisionRange(written == 0 ? to : to - written + 1, to, written);
        });
    }

    /**
     * {@code phys} 에 참조 컬럼 물리명을 저장된 글자 그대로 모은다(COLUMN 키는 대문자로 바뀌므로 키에서 다시 뽑지 않는다). {@code columnIds} 에는
     * 참조 컬럼 ID 를 모은다 — 부르는 쪽이 펼침을 다 마친 뒤 {@link #addSystemAliases} 로 별칭을 한 번에 더한다(도메인마다 읽지 않게).
     */
    private void expandDomain(Long domainId, Set<Key> keys, Set<String> phys, Set<Long> columnIds) {
        if (domainId == null) {
            return;
        }
        add(keys, MetaTargetType.DOMAIN, String.valueOf(domainId));
        for (DomainImpactQueries.SubtreeRow r : domainQueries.subtree(domainId)) {
            add(keys, MetaTargetType.DOMAIN, String.valueOf(r.domainId()));
            add(keys, MetaTargetType.COLUMN, r.physName());
            if (r.physName() != null && !r.physName().isBlank()) {
                phys.add(r.physName());
            }
            if (r.columnId() != null) {
                columnIds.add(r.columnId());
            }
        }
    }

    /** 펼친 컬럼들의 시스템 별칭(모든 시스템)을 COLUMN 키로 — spec 2026-10-03-mdm-column-system-alias-design L6. 호출자 트랜잭션 안에서만. */
    private void addSystemAliases(Set<Key> keys, Collection<Long> columnIds) {
        if (columnIds.isEmpty()) {
            return;
        }
        for (String alias : domainQueries.systemAliases(columnIds)) {
            add(keys, MetaTargetType.COLUMN, alias);
        }
    }

    /** 이 물리명들을 쓰는 RELEASED 전문(헤더면 쌓은 전문까지)을 LAYOUT 키로 — {@link LayoutColumnUsers}. 호출자 트랜잭션 안에서만. */
    private void addLayoutsUsing(Set<Key> keys, Collection<String> phys) {
        if (phys.isEmpty()) {
            return;
        }
        for (LayoutColumnUsers users : layoutUsers) {
            for (Long id : users.layoutIdsUsing(phys)) {
                add(keys, MetaTargetType.LAYOUT, id == null ? null : String.valueOf(id));
            }
        }
    }

    private static Set<String> physNames(String... names) {
        Set<String> out = new LinkedHashSet<>();
        for (String n : names) {
            if (n != null && !n.isBlank()) {
                out.add(n.trim());
            }
        }
        return out;
    }

    private static void add(Set<Key> keys, MetaTargetType type, String key) {
        if (key == null || key.isBlank()) {
            return;
        }
        String k = key.trim();
        keys.add(new Key(type, type == MetaTargetType.COLUMN ? k.toUpperCase(Locale.ROOT) : k));
    }

    private void write(Set<Key> keys, MetaChangeKind kind) {
        if (keys.isEmpty()) {
            return;
        }
        tx.executeWithoutResult(status -> insert(keys, kind));
    }

    /** 호출자 트랜잭션 안에서만 부른다. 돌려주는 값은 넣은 행 수. */
    private int insert(Collection<Key> keys, MetaChangeKind kind) {
        if (keys.isEmpty()) {
            return 0;
        }
        AuditStamp stamp = audit.currentStamp();
        Object at = temporal.toDb(stamp.at());
        List<Key> all = List.copyOf(keys);
        int written = 0;
        for (int from = 0; from < all.size(); from += CHUNK) {
            List<Key> chunk = all.subList(from, Math.min(all.size(), from + CHUNK));
            StringBuilder sql = new StringBuilder(INSERT_HEAD);
            for (int i = 0; i < chunk.size(); i++) {
                sql.append(i == 0 ? "" : " UNION ALL ").append("SELECT :t").append(i).append(", :k").append(i)
                        .append(", :kind, :usr, :at, :svc, :pgm, :usr, :at, :svc, :pgm, 0 FROM DUAL");
            }
            NativeQuery<?> q = entityManager.createNativeQuery(sql.toString()).unwrap(NativeQuery.class);
            for (int i = 0; i < chunk.size(); i++) {
                q.setParameter("t" + i, chunk.get(i).type().name());
                q.setParameter("k" + i, chunk.get(i).key());
            }
            q.setParameter("kind", kind.name());
            q.setParameter("usr", stamp.userId(), String.class);
            q.setParameter("svc", stamp.serviceId(), String.class);
            q.setParameter("pgm", stamp.programId(), String.class);
            q.setParameter("at", at);
            written += q.executeUpdate();
        }
        if (written > 0) {
            signaler.ifAvailable(MetaChangeSignaler::afterCommit);
        }
        return written;
    }

    private record Key(MetaTargetType type, String key) {
    }
}
