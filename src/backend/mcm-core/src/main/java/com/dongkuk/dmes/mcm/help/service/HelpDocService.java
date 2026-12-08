package com.dongkuk.dmes.mcm.help.service;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.help.HelpProperties;
import com.dongkuk.dmes.mcm.help.dto.HelpDocRequest;
import com.dongkuk.dmes.mcm.help.find.HelpFinder;
import com.dongkuk.dmes.mcm.help.load.HelpStore;
import com.dongkuk.dmes.mcm.help.model.HelpAudience;
import com.dongkuk.dmes.mcm.help.model.HelpContact;
import com.dongkuk.dmes.mcm.help.model.HelpDocument;
import com.dongkuk.dmes.mcm.help.model.HelpFolder;
import com.dongkuk.dmes.mcm.help.model.HelpLibrary;
import com.dongkuk.dmes.mcm.help.model.HelpSection;
import com.dongkuk.dmes.mcm.help.model.HelpTarget;
import com.dongkuk.dmes.mcm.security.service.ScreenVisibility;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * 도움말 — OASIS {@code helpDoc}(설계 2026-12-04-help-docs §5·§6). action read = 사용자 문서, readIt = IT 문서.
 * <ul>
 *   <li>동작 권한은 {@code EndpointPermissionFilter} 가 본다. 여기서는 문서마다 그 화면을 볼 권한을 본다
 *       ({@link ScreenVisibility} — 내 메뉴와 같은 판정). 위젯은 보지 않고, 업무 흐름은 화면 하나 이상이면 된다.</li>
 *   <li>없는 문서와 볼 수 없는 문서에는 같은 답({@code found=false})을 준다. 오류가 아니다.</li>
 *   <li>로그에는 사용자·동작·kind·찾은 ref·건수만 남긴다. 찾는 말은 남기지 않는다.</li>
 * </ul>
 * 이 클래스에는 {@code @Transactional} 을 붙이지 않는다(BackEnd 표준 §6-B-1).
 */
@Service("helpDocService")
public class HelpDocService {

    private static final Logger log = LoggerFactory.getLogger(HelpDocService.class);

    static final int QUERY_MAX = 200;
    static final int FIND_MAX = 5;
    static final int CARD_MAX = 1000;
    /** 카드의 담당자 줄 몫(build-help CONTACT_LIMIT). */
    static final int CONTACT_MAX = 200;
    static final int SECTION_MAX = 2000;
    static final String NOT_FOUND_MESSAGE = "볼 수 있는 도움말에는 없습니다. IT 담당자에게 문의하세요.";

    private final HelpStore store;
    private final HelpProperties props;
    private final ScreenVisibility screenVisibility;
    private final SecurityIdentity securityIdentity;

    public HelpDocService(HelpStore store, HelpProperties props, ScreenVisibility screenVisibility, SecurityIdentity securityIdentity) {
        this.store = store;
        this.props = props;
        this.screenVisibility = screenVisibility;
        this.securityIdentity = securityIdentity;
    }

    /** 사용자 문서. */
    public Map<String, Object> read(HelpDocRequest request) {
        return handle("read", HelpAudience.USER, request);
    }

    /** IT 문서. */
    public Map<String, Object> readIt(HelpDocRequest request) {
        return handle("readIt", HelpAudience.IT, request);
    }

    private Map<String, Object> handle(String action, HelpAudience audience, HelpDocRequest request) {
        String userId = requireUser();
        String kind = request == null ? null : request.getKind();
        Map<String, Object> result = switch (kind == null ? "" : kind) {
            case "index" -> index(audience, userId);
            case "find" -> find(audience, userId, request.getQ());
            case "card" -> one(audience, userId, request.getRef(), this::card);
            case "section" -> one(audience, userId, request.getRef(), (a, t) -> section(t));
            case "doc" -> one(audience, userId, request.getRef(), this::doc);
            default -> throw new BusinessException(ErrorCode.INVALID_VALUE, "kind 가 올바르지 않습니다.");
        };
        log.info("[helpDoc] {} userId={} kind={} ref={} count={}", action, userId, kind, result.getOrDefault("ref", "-"), count(result));
        return result;
    }

    // ── 목록·찾기 ───────────────────────────────────────────────────────

    /** 사용자는 폴더마다 user.md 하나, IT 는 문서마다 하나. */
    private Map<String, Object> index(HelpAudience audience, String userId) {
        List<Map<String, Object>> items = new ArrayList<>();
        for (HelpFolder folder : visibleFolders(userId)) {
            for (HelpDocument doc : listed(folder, audience)) {
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("ref", doc.ref());
                item.put("objectId", folder.objectId());
                item.put("pageId", folder.pageId());
                item.put("name", doc.name());
                item.put("desc", doc.desc());
                item.put("group", folder.group());
                item.put("type", folder.type().code());
                item.put("keywords", doc.keywords());
                items.add(item);
            }
        }
        return items(items, true);
    }

    private Map<String, Object> find(HelpAudience audience, String userId, String q) {
        if (q == null || q.isBlank()) throw new BusinessException(ErrorCode.REQUIRED_VALUE, "찾을 말이 없습니다.");
        if (q.length() > QUERY_MAX) throw new BusinessException(ErrorCode.INVALID_VALUE, "찾을 말이 너무 깁니다(" + QUERY_MAX + "자 이하).");
        List<HelpFinder.Candidate> candidates = new ArrayList<>();
        for (HelpFolder folder : visibleFolders(userId)) {
            for (HelpDocument doc : listed(folder, audience)) {
                // 사용자 문서는 같은 폴더의 user-* 를 함께 본다(목록에는 한 줄).
                candidates.add(new HelpFinder.Candidate(folder, doc,
                        audience == HelpAudience.USER ? folder.userDocs() : List.of(doc)));
            }
        }
        List<Map<String, Object>> items = new ArrayList<>();
        for (HelpFinder.Result r : HelpFinder.find(q, candidates, props.isScoreTestQuestions(), FIND_MAX)) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("ref", r.candidate().main().ref());
            item.put("pageId", r.candidate().folder().pageId());
            item.put("name", r.candidate().main().name());
            item.put("desc", r.candidate().main().desc());
            item.put("hit", r.hit() == null ? null : link(r.hit().doc().ref() + "#" + r.hit().section().slug(), r.hit().section().plainTitle()));
            items.add(item);
        }
        return items(items, !items.isEmpty());
    }

    private static List<HelpDocument> listed(HelpFolder folder, HelpAudience audience) {
        if (audience == HelpAudience.IT) return folder.itDocs();
        HelpDocument main = folder.main(HelpAudience.USER);
        return main == null ? List.of() : List.of(main);
    }

    // ── 하나 읽기 ───────────────────────────────────────────────────────

    @FunctionalInterface
    private interface View {
        Map<String, Object> of(HelpAudience audience, HelpTarget target);
    }

    private Map<String, Object> one(HelpAudience audience, String userId, String ref, View view) {
        HelpLibrary library = store.library();
        HelpTarget target = library.find(ref, audience);
        if (target == null || !visible(target.folder(), screenVisibility.scopeOf(userId))) return notFound();
        Map<String, Object> result = view.of(audience, target);
        return result == null ? notFound() : result;
    }

    /** 폴더의 카드. 생성 파일이 없으면 이름·설명·절 주소로 만든다. */
    private Map<String, Object> card(HelpAudience audience, HelpTarget target) {
        HelpFolder folder = target.folder();
        HelpDocument main = folder.main(audience);
        HelpDocument doc = main == null ? target.doc() : main;
        HelpDocument gen = folder.doc(HelpAudience.IT, "it.gen");
        String text = audience == HelpAudience.USER ? folder.userCard() : gen == null ? null : gen.body().strip();
        if (text == null || text.isBlank()) text = composeCard(folder.docs(audience));
        String more = audience == HelpAudience.IT && gen != null ? gen.ref() : doc.ref();
        Map<String, Object> m = head(doc.ref(), doc.name(), folder);
        // 사용자 카드(ai.gen.md)의 「담당자:」 줄은 CARD_MAX 밖이다(build-help CONTACT_LIMIT).
        m.put("text", HelpParts.clip(text, more, CARD_MAX + CONTACT_MAX));
        m.put("contacts", contacts(folder));
        return m;
    }

    private static String composeCard(List<HelpDocument> docs) {
        List<String> lines = new ArrayList<>();
        for (HelpDocument d : docs) {
            lines.add("# " + d.name());
            lines.add(d.desc());
            for (HelpSection s : d.sections()) lines.add("- " + s.plainTitle() + " → " + d.ref() + "#" + s.slug());
        }
        return String.join("\n", lines);
    }

    private static Map<String, Object> section(HelpTarget target) {
        HelpSection section = target.section();
        String ref = target.ref();
        List<String> parts = HelpParts.split(section == null ? target.doc().body().strip() : section.text(), ref, SECTION_MAX);
        int part = target.part();
        if (part > parts.size()) return null;
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("found", true);
        m.put("ref", part == 1 ? ref : ref + "~" + part);
        m.put("name", target.doc().name());
        m.put("title", section == null ? target.doc().name() : section.plainTitle());
        m.put("text", parts.get(part - 1));
        m.put("next", part < parts.size() ? ref + "~" + (part + 1) : null);
        return m;
    }

    private Map<String, Object> doc(HelpAudience audience, HelpTarget target) {
        HelpDocument doc = target.doc();
        Map<String, Object> m = head(doc.ref(), doc.name(), target.folder());
        m.put("text", doc.body());
        m.put("contacts", contacts(target.folder()));
        List<Map<String, Object>> docs = new ArrayList<>();
        for (HelpDocument d : target.folder().docs(audience)) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("ref", d.ref());
            row.put("name", d.name());
            docs.add(row);
        }
        m.put("docs", docs);
        List<Map<String, Object>> sections = new ArrayList<>();
        for (HelpSection s : doc.sections()) {
            Map<String, Object> row = link(doc.ref() + "#" + s.slug(), s.plainTitle());
            row.put("level", s.level());
            sections.add(row);
        }
        m.put("sections", sections);
        return m;
    }

    // ── 권한·모양 ───────────────────────────────────────────────────────

    private List<HelpFolder> visibleFolders(String userId) {
        ScreenVisibility.Scope scope = screenVisibility.scopeOf(userId);
        return store.library().folders().stream().filter(f -> visible(f, scope)).toList();
    }

    private static boolean visible(HelpFolder folder, ScreenVisibility.Scope scope) {
        return switch (folder.type()) {
            case SCREEN -> scope.includes(folder.objectId());
            case WIDGET -> true;
            case FLOW -> folder.flowScreens().stream().anyMatch(scope::includes);
        };
    }

    private String requireUser() {
        String userId = securityIdentity.currentUserId();
        if (userId == null || userId.isBlank()) {
            throw new BusinessException(ErrorCode.AUTH_FAILED, "인증 정보가 없습니다.");
        }
        return userId;
    }

    private static Map<String, Object> head(String ref, String name, HelpFolder folder) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("found", true);
        m.put("ref", ref);
        m.put("name", name);
        m.put("pageId", folder.pageId());
        return m;
    }

    /** 폴더의 담당자(화면 → 모듈 → 기본). 없으면 빈 목록 — 화면은 아무것도 보이지 않는다. */
    private List<Map<String, Object>> contacts(HelpFolder folder) {
        return store.library().contactsOf(folder).stream().map(HelpContact::toMap).toList();
    }

    private static Map<String, Object> link(String ref, String title) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ref", ref);
        m.put("title", title);
        return m;
    }

    private static Map<String, Object> items(List<Map<String, Object>> items, boolean found) {
        Map<String, Object> m = found ? new LinkedHashMap<>(Map.of("found", true)) : notFound();
        m.put("items", items);
        return m;
    }

    private static Map<String, Object> notFound() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("found", false);
        m.put("message", NOT_FOUND_MESSAGE);
        return m;
    }

    private static int count(Map<String, Object> result) {
        if (result.get("items") instanceof List<?> list) return list.size();
        return Boolean.TRUE.equals(result.get("found")) ? 1 : 0;
    }
}
