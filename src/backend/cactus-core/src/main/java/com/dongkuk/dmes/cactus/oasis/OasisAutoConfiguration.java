package com.dongkuk.dmes.cactus.oasis;

import com.dongkuk.dmes.cactus.common.BusinessErrorTranslator;
import com.dongkuk.dmes.cactus.oasis.aop.OasisAopAnnotationChecker;
import com.dongkuk.dmes.cactus.oasis.loader.HttpServiceDocumentLoader;
import com.dongkuk.dmes.cactus.oasis.provider.CactusCachingServiceProvider;
import com.dongkuk.dmes.cactus.oasis.provider.CactusConcurrentCacheService;
import com.dongkuk.dmes.cactus.oasis.provider.DefaultTxInjectingServiceProvider;
import com.dongkuk.dmes.cactus.oasis.task.MyBatisSqlRunner;
import com.dongkuk.dmes.cactus.remote.RemoteOasisClient;
import com.dongkuk.dmes.cactus.tx.CactusTxProperties;
import com.dongkuk.oasis.context.SpringApplicationContext;
import com.dongkuk.oasis.executors.SqlRunner;
import com.dongkuk.oasis.factories.NonTransactionalServiceStarterFactory;
import com.dongkuk.oasis.provider.GenericServiceProvider;
import com.dongkuk.oasis.provider.ServiceProvider;
import com.dongkuk.oasis.provider.SimpleServiceProvider;
import com.dongkuk.oasis.service.ServiceStarter;
import com.dongkuk.oasis.transaction.SpringTransactionHandler;
import com.dongkuk.oasis.loader.ClassPathFileServiceLoader;
import com.dongkuk.oasis.unmarshal.camunda.CamundaBpmnServiceUnmarshaller;
import org.apache.ibatis.session.SqlSession;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.ApplicationContext;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.Arrays;

/**
 * OASIS 통합 자동 설정.
 *
 * <p>Phase 1 (2026-05-12) — film {@code OasisConfig} 의 분기 로직을 cactus 로 흡수.
 * 미결 #6/#7/#8 + R-11 결정 반영.
 *
 * <p>1.0.20-SNAPSHOT (2026-05-14) — {@code ServiceProvider} 명시 호출로 정정.
 * 이전 구현은 transactional + filesystem 분기에서 {@code setServiceDocumentDirectory(path)}
 * 만 호출 → oasis-core 5.1.0 의 디폴트 ServiceProvider({@code SimpleServiceProvider})
 * 가 사용되었으나 {@code servicePath} 디폴트값(이전: {@code "resources/services"}) 가
 * {@code ClassPathFileServiceLoader} 의 검색 패턴과 호환되지 않아 BPMN 매칭 0건 →
 * {@code ServiceNotFoundException} 발생. film 패턴을 따라 {@link SimpleServiceProvider}
 * 를 명시 등록 + {@link CachingServiceProvider} 로 감싸서 캐시 손실 방지.
 *
 * <p>변경 사항 (이전 NonTransactional 단일 모드 → 다음):
 * <ul>
 *   <li>{@code cactus.oasis.transactional} 분기: false → NonTransactional, true → Spring(JpaTxMgr)</li>
 *   <li>{@code cactus.oasis.service-loader-url} 명시 시 HTTP loader 사용 (transactional=true 필수)</li>
 *   <li>{@code cactus.oasis.service-path} 가 ClassPath prefix 로 사용 (디폴트 {@code "/services"})</li>
 *   <li>{@link MyBatisSqlRunner} 가 SqlSession 빈 존재 시 자동 등록</li>
 * </ul>
 *
 * <p>{@code MessageBuilder} 빈은 등록하지 않는다 — oasis-core 5.1.0 에 인터페이스 부재.
 */
@Configuration
@ConditionalOnClass(ServiceStarter.class)
@EnableConfigurationProperties({OasisProperties.class, CactusTxProperties.class})
public class OasisAutoConfiguration {

    private static final Logger log = LoggerFactory.getLogger(OasisAutoConfiguration.class);

    /**
     * BPMN 파일이름/serviceId 안 path 구분자 — film 컨벤션과 동일하게 {@code "^^"} 사용.
     * 호출 serviceId 가 {@code "group^^name"} 형태일 때 {@code group/name.bpmn} 으로 풀어서 매칭.
     */
    private static final String FILE_DESCRIPTION_DELIMITER = "^^";

    /**
     * OASIS ServiceStarter 빈.
     * R-11 검증 결과(2026-05-12 jar): {@code NonTransactionalServiceStarterFactory} 에는
     * {@code setServiceProvider} 가 없고 {@code setServiceDocumentDirectory(String)} 만 노출.
     * 따라서 URL 모드는 {@code transactional=true} 일 때만 사용 가능.
     */
    /**
     * OASIS ServiceStarter 빈.
     *
     * <p>1.0.21-SNAPSHOT (2026-05-15) — multi-tx 모드 도입 (옵션 δ).
     * <ul>
     *   <li>{@code cactus.tx.managers} 정의됨 → multi-tx 모드: 화이트리스트 = managers 의 모든 alias,
     *       {@link DefaultTxInjectingServiceProvider} 가 BPMN load 시 default TxMgr 자동 inject (R-multi-11 회피)</li>
     *   <li>미정의 → legacy 모드: 화이트리스트 = [{@code cactus.oasis.transaction-manager-name}] 단일 (1.0.20 동작)</li>
     * </ul>
     *
     * <p>{@link CactusCachingServiceProvider} 는 항상 적용 — oasis-core 의
     * {@code CachingServiceProvider} 가 {@code cache.cache()} 호출 누락으로 미동작 (R-multi-22) 이라
     * legacy 모드에도 cache 정상화 혜택. 캐시 저장소는 {@link CactusConcurrentCacheService}(적중 경로 락 없음,
     * 넣은 순서로 {@code cactus.oasis.cache.size} 상한 유지)이고, 같은 serviceId 동시 미스는 한 번만 로드한다.
     * oasis-core-api {@code SizeBaseCacheService} 는 적중 때도 전역 락 아래 O(n) 작업을 해 쓰지 않는다(리팩토링 항목 2).
     */
    @Bean
    @ConditionalOnMissingBean
    public ServiceStarter serviceStarter(OasisProperties props,
                                         CactusTxProperties txProps,
                                         ApplicationContext ctx) {
        String url = trimToNull(props.getServiceLoaderUrl());
        String path = props.getServicePath();
        int cacheSize = props.getCache().getSize();

        if (props.isTransactional()) {
            boolean isMultiTx = !txProps.getManagers().isEmpty();
            String[] tmNames = isMultiTx
                    ? txProps.getManagers().keySet().toArray(new String[0])
                    : new String[]{props.getTransactionManagerName()};

            ServiceProvider provider;
            if (url != null) {
                log.info("[Cactus Oasis] transactional + HTTP loader — {}", url);
                provider = new GenericServiceProvider(
                        new CamundaBpmnServiceUnmarshaller(),
                        new HttpServiceDocumentLoader(url, 10));
            } else {
                log.info("[Cactus Oasis] transactional + classpath loader — {}", path);
                provider = new SimpleServiceProvider(path, "bpmn", FILE_DESCRIPTION_DELIMITER);
            }

            if (isMultiTx) {
                provider = new DefaultTxInjectingServiceProvider(provider, txProps.getDefaultManager());
                log.info("[Cactus Oasis] multi-tx mode — managers={}, default={}",
                        Arrays.toString(tmNames), txProps.getDefaultManager());
            } else {
                log.info("[Cactus Oasis] legacy mode — single tx={}, cactus.tx.managers 마이그레이션 권장",
                        props.getTransactionManagerName());
            }
            // oasis SpringServiceStarterFactory 와 같은 그래프를 cactus 에서 직접 조립한다(refactor/framework-tx 3a).
            // 트랜잭션 핸들러는 커밋 실패를 삼키지 않고 스레드 상태를 반드시 정리하는 cactus 하위 클래스다(3b).
            SpringTransactionHandler txHandler =
                    new CactusSpringTransactionHandler(new SpringApplicationContext(ctx), tmNames);
            return new CactusServiceStarterFactory(
                    ctx,
                    new CactusCachingServiceProvider(provider, new CactusConcurrentCacheService<>(cacheSize)),
                    txHandler,
                    // 있으면 callActivity 의 module 속성으로 다른 BE 서비스를 부를 수 있다(ADR 0004)
                    ctx.getBeanProvider(RemoteOasisClient.class).getIfAvailable())
                    .generateServiceStarter();
        }

        // non-transactional
        if (url != null) {
            throw new IllegalStateException(
                    "cactus.oasis.service-loader-url 은 cactus.oasis.transactional=true 일 때만 사용 가능합니다. " +
                    "oasis-core 5.1.0 의 NonTransactionalServiceStarterFactory 는 setServiceProvider 미지원.");
        }
        log.info("[Cactus Oasis] non-transactional + classpath loader — {}", path);
        NonTransactionalServiceStarterFactory factory = new NonTransactionalServiceStarterFactory();
        factory.setServiceDocumentDirectory(path);
        factory.setFileDescriptionDelimiter(FILE_DESCRIPTION_DELIMITER);
        return factory.generateServiceStarter();
    }

    /** 이 앱의 OASIS 서비스와 동작 이름 조회 — {@link #serviceStarter} 와 같은 위치를 읽는다. */
    @Bean
    @ConditionalOnMissingBean
    public OasisServiceCatalog oasisServiceCatalog(OasisProperties props) {
        String url = trimToNull(props.getServiceLoaderUrl());
        return new OasisServiceCatalog(url != null ? new HttpServiceDocumentLoader(url, 10)
                : new ClassPathFileServiceLoader(props.getServicePath(), "bpmn", FILE_DESCRIPTION_DELIMITER));
    }

    /** CactusRequest → OASIS 입력 변환기 빈 생성 */
    @Bean
    public CactusRequestConverter oasisRequestConverter() {
        return new CactusRequestConverter();
    }

    /**
     * OASIS 결과 → CactusResponse 변환기 빈 생성.
     * 호스트가 등록한 {@link BusinessErrorTranslator} 빈을 순서({@code @Order}·{@code Ordered})대로 넘긴다 — 없으면 cactus 형만
     * 알아보는 예전 변환기와 같다(2026-10-16, BE 리팩토링 2회차 F2).
     */
    @Bean
    public CactusResponseConverter oasisResponseConverter(ObjectProvider<BusinessErrorTranslator> businessErrorTranslators) {
        return new CactusResponseConverter(businessErrorTranslators.orderedStream().toList());
    }

    /** OASIS 서비스 실행기 빈 생성 */
    @Bean
    public OasisServiceExecutor oasisServiceExecutor(
            ServiceStarter serviceStarter,
            ApplicationContext springApplicationContext,
            CactusRequestConverter requestConverter,
            CactusResponseConverter responseConverter,
            @Value("${cactus.remote.max-call-depth:3}") int maxCallDepth) {
        return new OasisServiceExecutor(
                serviceStarter, springApplicationContext,
                requestConverter, responseConverter, maxCallDepth);
    }

    /**
     * BPMN 이 부르는 빈의 프록시 의존 어노테이션 검사기 ({@code cactus.oasis.aop-check}, 기본 warn).
     * classpath 로더 모드는 기동 시 {@code service-path} 아래 BPMN 을 스캔해 검사하고, HTTP 로더 모드는
     * 기동 시 BPMN 목록이 없어 검사할 수 없다는 안내만 한 번 남긴다.
     */
    @Bean
    @ConditionalOnMissingBean
    public OasisAopAnnotationChecker oasisAopAnnotationChecker(OasisProperties props, ApplicationContext ctx) {
        boolean classpathLoader = trimToNull(props.getServiceLoaderUrl()) == null;
        return new OasisAopAnnotationChecker(ctx, props.getAopCheck(), props.getServicePath(),
                classpathLoader, props.isTransactional());
    }

    /**
     * MyBatis 기반 SqlRunner. SqlSession 빈이 있을 때만 등록.
     * 미결 #4 결정: 단일 DS 환경에서 자동 트랜잭션 동기화.
     */
    @Bean
    @ConditionalOnBean(SqlSession.class)
    @ConditionalOnMissingBean(SqlRunner.class)
    public SqlRunner sqlRunner(SqlSession sqlSession) {
        return new MyBatisSqlRunner(sqlSession);
    }

    private static String trimToNull(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }
}
