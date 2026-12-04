package com.dongkuk.dmes.mcm.help.load;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.text.Normalizer;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** 폴더({@code dmes.help.dir}) — 로컬 개발용. 바뀐 파일이 있으면 다시 읽는다. */
final class DirectoryHelpSource implements HelpSource {

    private static final Logger log = LoggerFactory.getLogger(DirectoryHelpSource.class);
    private static final int DEPTH = 4;

    private final String dir;

    DirectoryHelpSource(String dir) {
        this.dir = dir;
    }

    @Override
    public Map<String, String> read() throws IOException {
        Path root = root();
        Map<String, String> out = new TreeMap<>();
        for (Path p : files(root)) {
            try {
                out.put(relative(root, p), Files.readString(p));
            } catch (IOException e) {
                log.warn("[helpDoc] 파일을 읽지 못해 뺍니다 file={} cause={}", relative(root, p), e.toString());
            }
        }
        return out;
    }

    @Override
    public Object version() throws IOException {
        Path root = root();
        Map<String, String> stamps = new TreeMap<>();
        for (Path p : files(root)) stamps.put(relative(root, p), Files.getLastModifiedTime(p) + "/" + Files.size(p));
        return stamps;
    }

    /** 쓸 때 푼다 — 설정값이 경로로 맞지 않아도 기동을 막지 않는다. */
    private Path root() {
        return Path.of(dir).toAbsolutePath().normalize();
    }

    private static List<Path> files(Path root) throws IOException {
        try (Stream<Path> walk = Files.walk(root, DEPTH)) {
            return walk.filter(p -> Files.isRegularFile(p, LinkOption.NOFOLLOW_LINKS))
                    .filter(p -> HelpPaths.DOC.matcher(relative(root, p)).matches()).toList();
        }
    }

    private static String relative(Path root, Path p) {
        return Normalizer.normalize(root.relativize(p).toString().replace('\\', '/'), Normalizer.Form.NFC);
    }
}
