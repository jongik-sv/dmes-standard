package com.dongkuk.dmes.mcm.help.parse;

import com.dongkuk.dmes.mcm.help.model.HelpAudience;
import com.dongkuk.dmes.mcm.help.model.HelpDocument;
import com.dongkuk.dmes.mcm.help.model.HelpSection;
import com.dongkuk.dmes.mcm.help.model.HelpType;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** md 글 하나를 문서로 읽는다. 잘못된 문서는 {@link IllegalArgumentException}. */
public final class HelpDocParser {

    /** 폴더 값까지 함께 읽은 결과. pageId·flowScreens 는 user.md 에만 있다. */
    public record Parsed(HelpDocument document, String pageId, List<String> flowScreens) {}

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
                front.column("시험 질문", "질문"), body, sections), pageId, flowScreens);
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
