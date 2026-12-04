package com.dongkuk.dmes.mcm.help.load;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.core.io.support.ResourcePatternResolver;
import org.springframework.util.StringUtils;

/** 클래스패스 {@code help/}(war 의 WEB-INF/classes/help) — 배포된 글이라 다시 읽지 않는다. */
final class ClasspathHelpSource implements HelpSource {

    private static final Logger log = LoggerFactory.getLogger(ClasspathHelpSource.class);

    private final ResourcePatternResolver resolver = new PathMatchingResourcePatternResolver();

    @Override
    public Map<String, String> read() throws IOException {
        Map<String, String> out = new TreeMap<>();
        for (Resource r : resolver.getResources("classpath*:help/**/*.md")) {
            try {
                // 한글 폴더 이름은 주소에서 %XX 로 온다.
                String url = StringUtils.uriDecode(r.getURL().toString(), StandardCharsets.UTF_8);
                Matcher m = HelpPaths.DOC_URL.matcher(Normalizer.normalize(url, Normalizer.Form.NFC));
                if (m.matches()) out.putIfAbsent(m.group(1), r.getContentAsString(StandardCharsets.UTF_8));
            } catch (IOException | RuntimeException e) {
                log.warn("[helpDoc] 파일을 읽지 못해 뺍니다 file={} cause={}", r.getFilename(), e.toString());
            }
        }
        return out;
    }

    @Override
    public Object version() {
        return "classpath";
    }
}
