package com.dongkuk.dmes.mcm.help.model;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 읽어 둔 도움말 전부(불변). 주소는 여기 담긴 이름으로만 찾는다 — 파일 경로로 바꾸지 않는다. */
public final class HelpLibrary {

    public static final HelpLibrary EMPTY = new HelpLibrary(List.of());
    /** {@code help/contacts.md} 의 전체 기본 키. */
    public static final String DEFAULT_CONTACT_KEY = "기본";

    private static final int REF_MAX = 300;

    private final List<HelpFolder> folders;
    /** base 또는 pageId → 폴더. */
    private final Map<String, HelpFolder> byKey;
    /** {@code help/contacts.md} — 「기본」·모듈 이름 → 담당자. */
    private final Map<String, List<HelpContact>> contactBook;

    public HelpLibrary(List<HelpFolder> folders) {
        this(folders, Map.of());
    }

    public HelpLibrary(List<HelpFolder> folders, Map<String, List<HelpContact>> contactBook) {
        this.folders = List.copyOf(folders);
        this.contactBook = Map.copyOf(contactBook);
        Map<String, HelpFolder> keys = new LinkedHashMap<>();
        for (HelpFolder f : folders) keys.putIfAbsent(f.base(), f);
        for (HelpFolder f : folders) {
            if (f.pageId() == null) continue;
            keys.putIfAbsent(f.pageId(), f);
            // 모듈을 뺀 주소(lsi/xxx)도 받는다.
            keys.putIfAbsent(f.pageId().substring(f.pageId().indexOf(':') + 1), f);
        }
        this.byKey = Collections.unmodifiableMap(keys);
    }

    public List<HelpFolder> folders() {
        return folders;
    }

    /**
     * 폴더의 담당자 — 화면 user.md 「담당자」 → contacts.md 의 모듈 → 「기본」(build-help 의 lib/contacts.mjs 와 같은 순서).
     * 위젯·업무 흐름은 모듈이 없어 user.md → 기본. 없으면 빈 목록.
     */
    public List<HelpContact> contactsOf(HelpFolder folder) {
        if (!folder.contacts().isEmpty()) return folder.contacts();
        if (folder.type() == HelpType.SCREEN && folder.module() != null) {
            List<HelpContact> mod = contactBook.get(folder.module());
            if (mod != null && !mod.isEmpty()) return mod;
        }
        return contactBook.getOrDefault(DEFAULT_CONTACT_KEY, List.of());
    }

    /** 주소를 찾는다. 없거나 모양이 틀리면 null. 글자를 풀거나(%2F) 경로로 정리하지 않는다. */
    public HelpTarget find(String ref, HelpAudience audience) {
        if (ref == null || ref.length() > REF_MAX) return null;
        HelpRef parsed = HelpRef.parse(ref);
        if (parsed == null) return null;
        HelpFolder folder = byKey.get(parsed.path());
        HelpDocument doc = folder == null ? null : folder.main(audience);
        if (folder == null) {
            int slash = parsed.path().lastIndexOf('/');
            if (slash < 0) return null;
            folder = byKey.get(parsed.path().substring(0, slash));
            if (folder == null) return null;
            doc = folder.doc(audience, parsed.path().substring(slash + 1));
        }
        if (doc == null) return null;
        HelpSection section = parsed.slug() == null ? null : doc.section(parsed.slug());
        if (parsed.slug() != null && section == null) return null;
        return new HelpTarget(folder, doc, section, parsed.part());
    }
}
