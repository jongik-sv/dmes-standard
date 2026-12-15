package com.dongkuk.dmes.mdm.common.mastercode;

import com.dongkuk.dmes.mdm.contract.common.MdmCheckIssue;
import com.dongkuk.dmes.mdm.entity.MdmColumn;
import com.dongkuk.dmes.mdm.repository.MdmColumnRepository;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.springframework.stereotype.Component;

/**
 * 확정 대기 마스터 코드를 가리키는 컬럼 사전 컬럼(D-168) — 레이아웃·ERD 확정이 막는 데 쓴다.
 *
 * <p>컬럼 화면 팝업으로 막 만든 마스터 코드는 RELEASED 버전이 없어도 컬럼에 연결된다({@link MasterCodeRefCheck#checkForColumn}). 그 컬럼은
 * 코드가 확정되기 전에는 밖으로 내보내지 않는다 — 메타 피드는 빼고({@code MetaFeedDictionary}), 전문·DDL 을 굳히는 확정은 이 검사로 막는다.
 * 판정은 읽을 때 한다(값을 저장하지 않는다). 코드가 확정되면 저절로 풀린다.
 */
@Component
public class PendingCodeColumns {

    /** 확정 검사 이슈 코드. */
    public static final String ISSUE_CODE = "CODE_PENDING";

    private final MdmColumnRepository columns;
    private final MasterCodeRefCheck codeRef;

    public PendingCodeColumns(MdmColumnRepository columns, MasterCodeRefCheck codeRef) {
        this.columns = columns;
        this.codeRef = codeRef;
    }

    /** 물리명(대소문자 무시) 중 확정 대기 코드를 가리키는 컬럼 사전 컬럼 — 물리명 순. 한 번에 두 문장(컬럼·코드 버전)으로 읽는다. */
    public List<MdmColumn> find(Collection<String> physNames) {
        List<String> names = physNames == null ? List.of() : physNames.stream()
                .filter(n -> n != null && !n.isBlank()).map(n -> n.trim().toUpperCase(Locale.ROOT)).distinct().toList();
        if (names.isEmpty()) {
            return List.of();
        }
        List<MdmColumn> codeColumns = new ArrayList<>();
        for (int from = 0; from < names.size(); from += 1000) {
            columns.findByPhysNameIn(names.subList(from, Math.min(names.size(), from + 1000))).stream()
                    .filter(c -> MasterCodeRefCheck.KIND.equals(c.getRefKind()) && c.getRefTarget() != null && !c.getRefTarget().isBlank())
                    .forEach(codeColumns::add);
        }
        Set<String> pending = codeRef.pendingCodes(codeColumns.stream().map(c -> c.getRefTarget().trim()).toList());
        return codeColumns.stream().filter(c -> pending.contains(c.getRefTarget().trim()))
                .sorted(Comparator.comparing(MdmColumn::getPhysName)).toList();
    }

    /** {@link #find} 를 확정 거부 이슈로 — 컬럼마다 한 건. {@code itemKey} = 물리명. */
    public List<MdmCheckIssue> issues(Collection<String> physNames) {
        return find(physNames).stream().map(c -> new MdmCheckIssue(ISSUE_CODE,
                "컬럼 " + c.getPhysName() + " 의 마스터 코드 " + c.getRefTarget().trim()
                        + " 가 확정 대기입니다 — 코드를 먼저 확정하세요", "column", c.getPhysName())).toList();
    }
}
