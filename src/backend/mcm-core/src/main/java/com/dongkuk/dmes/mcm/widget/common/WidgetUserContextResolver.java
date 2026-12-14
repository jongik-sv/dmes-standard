package com.dongkuk.dmes.mcm.widget.common;

import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.dept.DeptLookup;
import com.dongkuk.dmes.mcm.dept.Depts;
import com.dongkuk.dmes.mcm.entity.SecUser;
import com.dongkuk.dmes.mcm.repository.SecUserRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Component;

/**
 * 현재 사용자 정보 조회 — 위젯 기본 배치(부서 → 상위 부서 → 전사), 쿼리 시스템 변수(:userId·:deptCd), 챗봇 문맥(이름·부서)이 함께 쓴다.
 * 사용자는 늘 {@link SecurityIdentity} 에서 얻는다. 미인증이면 {@link IllegalStateException}(SecurityIdentity 규약).
 */
@Component
public class WidgetUserContextResolver {

    /** 상위 부서 탐색 상한 — 잘못된 데이터(순환·너무 깊은 트리)에서도 끝나게. */
    static final int MAX_DEPT_DEPTH = Depts.MAX_DEPTH;

    private final SecurityIdentity securityIdentity;
    private final SecUserRepository userRepository;
    private final DeptLookup deptLookup;

    public WidgetUserContextResolver(SecurityIdentity securityIdentity,
                                     SecUserRepository userRepository,
                                     DeptLookup deptLookup) {
        this.securityIdentity = securityIdentity;
        this.userRepository = userRepository;
        this.deptLookup = deptLookup;
    }

    /**
     * 부서 이름·상위 부서는 MDM 마루 코드 DEPT 에서 읽는다(2026-12-14). MDM 을 읽을 수 없거나 DEPT 에 없는 부서면 이름은 null,
     * 상위 부서 목록은 자기 부서 하나다 — 홈 위젯·챗봇 문맥은 막지 않는다.
     */
    public WidgetUserContext current() {
        String userId = securityIdentity.requireUserId();
        Optional<SecUser> user = userRepository.findById(userId);
        String userNm = user.map(SecUser::getUserNm).filter(s -> !s.isBlank()).orElse(userId);
        String deptCd = user.map(SecUser::getDeptCd).filter(s -> !s.isBlank()).orElse(null);
        Depts depts = deptCd == null ? Depts.EMPTY : deptLookup.snapshotOrEmpty();
        List<String> chain = depts.chain(deptCd);
        String deptNm = depts.nameOrNull(deptCd);
        return new WidgetUserContext(userId, userNm, deptCd, deptNm, chain);
    }

    /** deptCd 부터 상위 부서(DEPT 항목 ATTR01)를 따라 올라간 목록(자기 자신 포함). 순환·상한에서 멈춘다. MDM 장애면 자기 자신만. */
    public List<String> deptChain(String deptCd) {
        if (deptCd == null || deptCd.isBlank()) return new ArrayList<>();
        return new ArrayList<>(deptLookup.snapshotOrEmpty().chain(deptCd));
    }
}
