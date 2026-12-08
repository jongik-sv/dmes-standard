package com.dongkuk.dmes.mcm.help.load;

import com.dongkuk.dmes.mcm.help.model.HelpAudience;
import com.dongkuk.dmes.mcm.help.model.HelpContact;
import com.dongkuk.dmes.mcm.help.model.HelpDocument;
import com.dongkuk.dmes.mcm.help.model.HelpFolder;
import com.dongkuk.dmes.mcm.help.model.HelpLibrary;
import com.dongkuk.dmes.mcm.help.model.HelpType;
import com.dongkuk.dmes.mcm.help.parse.HelpDocParser;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** 파일들 → {@link HelpLibrary}. 잘못된 문서는 그 문서만 빼고 경고를 남긴다. */
final class HelpLibraryBuilder {

    private static final Logger log = LoggerFactory.getLogger(HelpLibraryBuilder.class);

    /** 목록 순서 — 화면(공통관리·마루 MDM·물류·나머지), 위젯, 업무 흐름. */
    private static final List<String> MODULE_ORDER = List.of("mcm", "mdm", "mls");
    private static final Comparator<HelpFolder> ORDER = Comparator.comparing(HelpFolder::type)
            .thenComparingInt(f -> f.module() == null || !MODULE_ORDER.contains(f.module()) ? MODULE_ORDER.size() : MODULE_ORDER.indexOf(f.module()))
            .thenComparing(f -> f.module() == null ? "" : f.module())
            .thenComparing(HelpFolder::base);
    /** user(it) 먼저, user-*(it-*) 는 이름 순, it.gen 은 끝. */
    private static final Comparator<HelpDocument> DOC_ORDER =
            Comparator.comparing(HelpDocument::generated).thenComparing(HelpDocument::doc);

    private HelpLibraryBuilder() {}

    static HelpLibrary build(Map<String, String> files) {
        Map<String, List<HelpContact>> contactBook = Map.of();
        String contacts = files.get(HelpPaths.CONTACTS);
        if (contacts != null) {
            try {
                contactBook = HelpDocParser.contactBook(contacts);
            } catch (RuntimeException e) {
                log.warn("[helpDoc] 담당자 파일이 잘못되어 뺍니다 file={} cause={}", HelpPaths.CONTACTS, e.getMessage());
            }
        }
        Map<String, Draft> drafts = new LinkedHashMap<>();
        new TreeMap<>(files).forEach((path, raw) -> {
            Matcher m = HelpPaths.DOC.matcher(path);
            if (!m.matches()) return;
            drafts.computeIfAbsent(path.substring(0, path.lastIndexOf('/')), k -> Draft.of(m)).add(path, m.group(5), raw);
        });
        Map<String, HelpFolder> byBase = new LinkedHashMap<>();
        drafts.forEach((path, draft) -> {
            if (byBase.putIfAbsent(draft.base, draft.toFolder()) != null) {
                log.warn("[helpDoc] 같은 이름의 폴더가 있어 뺍니다 folder={}", path);
            }
        });
        List<HelpFolder> folders = byBase.values().stream()
                .filter(f -> !f.userDocs().isEmpty() || !f.itDocs().isEmpty()).sorted(ORDER).toList();
        return new HelpLibrary(folders, contactBook);
    }

    /** 만드는 중인 폴더. */
    private static final class Draft {
        private final HelpType type;
        private final String module;
        private final String id;
        private final String base;
        private final List<HelpDocument> userDocs = new ArrayList<>();
        private final List<HelpDocument> itDocs = new ArrayList<>();
        private String pageId;
        private List<String> flowScreens = List.of();
        private String card;
        private List<HelpContact> contacts = List.of();

        private Draft(HelpType type, String module, String id) {
            this.type = type;
            this.module = module;
            this.id = id;
            this.base = type == HelpType.SCREEN ? id : type.code() + ":" + id;
        }

        static Draft of(Matcher m) {
            if (m.group(2) != null) return new Draft(HelpType.SCREEN, m.group(1), m.group(2));
            return m.group(3) != null ? new Draft(HelpType.WIDGET, null, m.group(3)) : new Draft(HelpType.FLOW, null, m.group(4));
        }

        void add(String path, String doc, String raw) {
            try {
                if ("ai.gen".equals(doc)) {
                    card = HelpDocParser.card(raw);
                    return;
                }
                HelpDocParser.Parsed parsed = HelpDocParser.parse(type, base, doc, raw);
                (parsed.document().audience() == HelpAudience.USER ? userDocs : itDocs).add(parsed.document());
                if (parsed.pageId() != null) pageId = parsed.pageId();
                if (!parsed.flowScreens().isEmpty()) flowScreens = parsed.flowScreens();
                if (!parsed.contacts().isEmpty()) contacts = parsed.contacts();
            } catch (RuntimeException e) {
                log.warn("[helpDoc] 문서가 잘못되어 뺍니다 file={} cause={}", path, e.getMessage());
            }
        }

        HelpFolder toFolder() {
            userDocs.sort(DOC_ORDER);
            userDocs.stream().filter(d -> "user".equals(d.doc())).findFirst()
                    .ifPresent(user -> itDocs.replaceAll(d -> d.generated() ? d.generatedFor(user.name()) : d));
            itDocs.sort(DOC_ORDER);
            return new HelpFolder(type, module, base, type == HelpType.SCREEN ? id : null, pageId, flowScreens, card,
                    List.copyOf(userDocs), List.copyOf(itDocs), contacts);
        }
    }
}
