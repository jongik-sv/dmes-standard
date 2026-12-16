package com.dongkuk.dmes.mcm.csa.commUserMng.service;

import com.dongkuk.dmes.mcm.csa.commUserMng.support.CommUserMngFixtures;
import com.dongkuk.dmes.mcm.csa.commUserMng.support.CommUserMngJpaTestConfig;
import com.dongkuk.dmes.mcm.csa.commUserMng.support.RoleChangedEventCollector;
import com.dongkuk.dmes.mcm.entity.SecUserPwd;
import com.dongkuk.dmes.mcm.repository.SecPermHisDtlRepository;
import com.dongkuk.dmes.mcm.repository.SecUserHisRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserPwdRepository;
import com.dongkuk.dmes.mcm.repository.SecUserRepository;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * {@link CommUserMngService} 특성 테스트 공통 기반 — Oracle 시험 PDB 의 실제 저장소 + 컴포넌트 스캔한 서비스 빈.
 *
 * <p>테스트는 공개 메서드 시그니처·반환 Map 의 키·값·순서·DB 에 남은 결과만 본다. private 구현과
 * 저장소 호출 횟수(예: 부서 findById, 매핑 deleteById, 행별 updateSsoPwd)는 다음 단계에서 바뀔 것이므로 보지 않는다.
 *
 * <p>서비스 호출 하나는 {@link #inTx(Supplier)} 로 트랜잭션 하나 안에서 돌린다(운영의 BPMN 프로세스 단위 트랜잭션과 같다).
 * 결과 확인은 저장소를 트랜잭션 밖에서 불러 새 영속성 컨텍스트로 다시 읽는다 — JPQL 벌크 UPDATE 가
 * 영속성 컨텍스트를 거치지 않으므로 같은 트랜잭션에서 읽으면 낡은 값이 보일 수 있다.
 */
@SpringJUnitConfig(CommUserMngJpaTestConfig.class)
abstract class CommUserMngJpaTestBase {

    /** 임시 비밀번호 — 설정 mcm.password.initial 의 기본값(2026-11-28 D9). 반환 INIT_PWD 와 저장 해시로 고정한다. */
    static final String DEFAULT_PASSWORD = "dmes0000";

    static final DateTimeFormatter YYYYMMDD = DateTimeFormatter.ofPattern("yyyyMMdd");

    /** 저장 해시 확인용. 같은 bcrypt 이면 salt 가 해시 안에 들어 있어 matches 로 확인된다. */
    static final BCryptPasswordEncoder BCRYPT = new BCryptPasswordEncoder();

    @Autowired CommUserMngService service;
    @Autowired CommUserMngFixtures fx;
    @Autowired RoleChangedEventCollector events;
    @Autowired TransactionTemplate tx;

    @Autowired SecUserRepository secUserRepository;
    @Autowired SecUserMappingRepository secUserMappingRepository;
    @Autowired SecUserPwdRepository secUserPwdRepository;
    @Autowired SecUserHisRepository secUserHisRepository;
    @Autowired SecPermHisDtlRepository secPermHisDtlRepository;

    @BeforeEach
    void setUpBase() {
        fx.clearAll();
        events.clear();
    }

    /** 서비스 호출 하나 = 트랜잭션 하나. */
    <T> T inTx(Supplier<T> call) {
        return tx.execute(status -> call.get());
    }

    /** 권한 이력의 사람 ↔ 그룹 줄 — "USER/ROLE_GROUP/OP_TP"(ADD · UPD · DEL). 값까지 보는 시험은 CommUserMngPermHistoryTest. */
    List<String> permHis() {
        return secPermHisDtlRepository.findAll().stream()
                .filter(d -> PermChange.USER_GRP.equals(d.getTargetTp()))
                .map(d -> d.getKey1() + "/" + d.getKey2() + "/" + d.getOpTp())
                .toList();
    }

    static Map<String, Object> row(Object... kv) {
        return CommUserMngFixtures.row(kv);
    }

    @SuppressWarnings("unchecked")
    static List<Map<String, Object>> grid(Map<String, Object> out, String key) {
        return (List<Map<String, Object>>) out.get(key);
    }

    /** LocalDate.now() 를 쓰는 코드는 시계를 주입할 수 없으므로 호출 전·후 날짜 중 하나면 맞다고 본다. */
    static void assertTodayBetween(LocalDate actual, LocalDate before, LocalDate after) {
        assertThat(actual).isBetween(before, after);
    }

    static String yyyymmdd(LocalDate d) {
        return d.format(YYYYMMDD);
    }

    /** 비밀번호 초기화가 건드리지 않아야 하는 컬럼의 기대값. LAST_PWD_CHNG_DATE 는 만료 판정(PasswordPolicyEvaluator#isExpired)의 기준이다. */
    static final LocalDateTime KEPT_LAST_PWD_CHNG = LocalDateTime.of(2026, 3, 1, 10, 20, 30);
    static final LocalDateTime KEPT_TEMP_PWD_EXP = LocalDateTime.of(2026, 4, 1, 8, 0, 0);

    /** SALT·LAST_PWD_CHNG_DATE·USER_ENC_TEMP_PWD·TEMP_PWD_EXPIRATION_DATE 까지 채운 비밀번호 행. */
    SecUserPwd pwdWithOtherColumns(String userId, String encPwd, String ssoPwd) {
        return fx.pwd(userId, encPwd, ssoPwd, "salt-" + userId, KEPT_LAST_PWD_CHNG, "tmp-" + userId, KEPT_TEMP_PWD_EXP);
    }

    /**
     * 임시 비밀번호 상태(2026-11-28 D9·D10) — 마지막 변경일 빈칸, 임시 만료일 = 초기화 그날 23:59:59 / 신규·재생성 7일 뒤 23:59:59.
     * SALT·USER_ENC_TEMP_PWD 는 그대로.
     */
    void assertTempPwdState(String userId, boolean newUser, boolean hadOtherColumns) {
        SecUserPwd p = secUserPwdRepository.findById(userId).orElseThrow();
        assertThat(p.getLastPwdChngDate()).isNull();
        java.time.LocalDate today = LocalDate.now(java.time.ZoneId.of("Asia/Seoul"));
        assertThat(p.getTempPwdExpirationDate())
                .isEqualTo((newUser ? today.plusDays(7) : today).atTime(23, 59, 59));
        if (hadOtherColumns) {
            assertThat(p.getSalt()).isEqualTo("salt-" + userId);
            assertThat(p.getUserEncTempPwd()).isEqualTo("tmp-" + userId);
        }
    }

    /** {@link #pwdWithOtherColumns} 로 넣은 네 컬럼이 그대로인지 — DB 에서 다시 읽어 확인한다. */
    void assertOtherPwdColumnsKept(String userId) {
        SecUserPwd p = secUserPwdRepository.findById(userId).orElseThrow();
        assertThat(p.getSalt()).isEqualTo("salt-" + userId);
        assertThat(p.getLastPwdChngDate()).isEqualTo(KEPT_LAST_PWD_CHNG);
        assertThat(p.getUserEncTempPwd()).isEqualTo("tmp-" + userId);
        assertThat(p.getTempPwdExpirationDate()).isEqualTo(KEPT_TEMP_PWD_EXP);
    }
}
