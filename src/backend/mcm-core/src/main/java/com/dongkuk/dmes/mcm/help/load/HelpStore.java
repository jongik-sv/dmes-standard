package com.dongkuk.dmes.mcm.help.load;

import com.dongkuk.dmes.mcm.help.HelpProperties;
import com.dongkuk.dmes.mcm.help.model.HelpLibrary;
import java.io.IOException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * 도움말을 메모리에 둔다(설계 2026-12-04-help-docs §5.1) — 기동할 때 한 번 읽는다. 읽지 못해도 기동은 막지 않는다.
 * {@code dmes.help.dir} 이 있으면 그 폴더에서 읽고, 요청할 때 바뀐 파일이 있으면 다시 읽는다.
 */
@Component
public class HelpStore {

    private static final Logger log = LoggerFactory.getLogger(HelpStore.class);

    private record Loaded(HelpLibrary library, Object version) {}

    private final HelpSource source;
    private final boolean reload;
    private volatile Loaded loaded;

    public HelpStore(HelpProperties props) {
        this.reload = !props.getDir().isBlank();
        this.source = reload ? new DirectoryHelpSource(props.getDir()) : new ClasspathHelpSource();
        this.loaded = load(new Loaded(HelpLibrary.EMPTY, null));
    }

    public HelpLibrary library() {
        if (reload) reloadIfChanged();
        return loaded.library();
    }

    private synchronized void reloadIfChanged() {
        try {
            if (source.version().equals(loaded.version())) return;
        } catch (IOException | RuntimeException e) {
            log.warn("[helpDoc] 도움말 폴더를 보지 못했습니다 cause={}", e.toString());
            return;
        }
        loaded = load(loaded);
    }

    private Loaded load(Loaded fallback) {
        try {
            Object version = source.version();
            HelpLibrary library = HelpLibraryBuilder.build(source.read());
            log.info("[helpDoc] 도움말을 읽었습니다 folders={}", library.folders().size());
            return new Loaded(library, version);
        } catch (IOException | RuntimeException e) {
            log.warn("[helpDoc] 도움말을 읽지 못했습니다 cause={}", e.toString());
            return fallback;
        }
    }
}
