package com.dongkuk.dmes.mcm.help.parse;

import com.dongkuk.dmes.mcm.help.model.HelpAudience;
import com.dongkuk.dmes.mcm.help.model.HelpContact;
import com.dongkuk.dmes.mcm.help.model.HelpDocument;
import com.dongkuk.dmes.mcm.help.model.HelpSection;
import com.dongkuk.dmes.mcm.help.model.HelpType;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** md 글 하나를 문서로 읽는다. 잘못된 문서는 {@link IllegalArgumentException}. */
public final class HelpDocParser {

    /** 폴더 값까지 함께 읽은 결과. pageId·flowScreens·contacts 는 user.md 에만 있다. */
    public record Parsed(HelpDocument document, String pageId, List<String> flowScreens, List<HelpContact> contacts) {}

    /** 담당자 머리 정보 키(user.md). */
    public static final String CONTACT_KEY = "담당자";

    private static final String GENERATED_MARK = "<!-- AUTO-GENERATED";
    private static final Pattern H1 = Pattern.compile("(?m)^#[ \\t]+(.+?)[ \\t]*#*[ \\t]*$");

    private HelpDocParser() {}

    public static Parsed parse(HelpType type, String base, String doc, String raw) {
        boolean generated = "it.gen".equals(doc);
        HelpAudience audience = doc.startsWith("user") ? HelpAudience.USER : HelpAudience.IT;
        HelpFrontMatter front = HelpFrontMatter.parse(generated ? withoutMark(raw) : HelpText.normalize(raw));
        boolean user = "user".equals(doc);
        String pageId = user && type == HelpType.SCREEN ? front.required("화면") : null;
        List<String> flowScreens = user && type == HelpType.FLOW ? front.texts("화면들") : List.of();
        if (user && type == HelpType.FLOW && flowScreens.isEmpty()) throw new IllegalArgumentException("머리 정보 「화면들」이 없습니다");

        String body = front.body();
        List<HelpSection> sections = HelpSections.parse(body);
        String name = generated && front.text("이름") == null ? titleOf(body, base) : front.required("이름");
        String desc = generated && front.text("설명") == null ? "" : front.required("설명");
        String ref = user ? base : base + "/" + doc;
        return new Parsed(new HelpDocument(audience, doc, ref, name, desc, front.texts("찾는 말"), front.mapTexts("낱말"),
                front.column("시험 질문", "질문"), body, sections), pageId, flowScreens, user ? front.contacts(CONTACT_KEY) : List.of());
    }

    /** {@code help/contacts.md} → 키(「기본」·모듈) → 담당자. 빈 목록인 키는 뺀다. 잘못된 파일은 {@link IllegalArgumentException}. */
    public static Map<String, List<HelpContact>> contactBook(String raw) {
        HelpFrontMatter front = HelpFrontMatter.parse(HelpText.normalize(raw));
        Map<String, List<HelpContact>> out = new LinkedHashMap<>();
        for (String key : front.keys()) {
            List<HelpContact> list = front.contacts(key);
            if (!list.isEmpty()) out.put(key, list);
        }
        return out;
    }

    /** {@code ai.gen.md} 글(생성 표시 줄 제외). */
    public static String card(String raw) {
        return HelpText.trim(withoutMark(raw));
    }

    private static String withoutMark(String raw) {
        String text = HelpText.normalize(raw);
        if (!text.startsWith(GENERATED_MARK)) return text;
        int eol = text.indexOf('\n');
        return eol < 0 ? "" : text.substring(eol + 1);
    }

    private static String titleOf(String body, String base) {
        Matcher m = H1.matcher(body);
        return m.find() ? m.group(1) : base;
    }
}
