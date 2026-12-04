package com.dongkuk.dmes.mcm.help;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

/** 도움말 설정. 이름이 {@code *AutoConfiguration} 이 아니어야 mcm api 컴포넌트 스캔에 잡힌다. */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(HelpProperties.class)
public class HelpConfig {
}
