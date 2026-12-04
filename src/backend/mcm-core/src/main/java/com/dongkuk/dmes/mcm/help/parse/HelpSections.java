package com.dongkuk.dmes.mcm.help.parse;

import com.dongkuk.dmes.mcm.help.model.HelpSection;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * 절·절 주소 규칙 — {@code scripts/help/lib/sections.mjs} 와 같아야 한다(공통 시험 자료 {@code scripts/help/fixtures/sections.json}).
 */
public final class HelpSections {

    static final String OVERVIEW = "개요";
    private static final String EMPTY_SLUG = "절";

    private static final Pattern HEADING = Pattern.compile("(#{1,4})[ \\t]+(.+?)[ \\t]*#*[ \\t]*");
    private static final Pattern FENCE_OPEN = Pattern.compile("[ \\t]*(?:(`{3,})[^`]*|(~{3,}).*)");
    private static final Pattern FENCE_CLOSE = Pattern.compile("[ \\t]*(`{3,}|~{3,})[ \\t]*");
    private static final Pattern LINK = Pattern.compile("\\[([^\\]]*)\\]\\([^)]*\\)");
    private static final Pattern NOT_SLUG = Pattern.compile("[^\\p{L}\\p{N}" + HelpText.WS_CLASS + "\\-_]");

    private record Heading(int line, int level, String title) {}

    private HelpSections() {}

    /** 머리 정보를 뺀 글을 절로 나눈다. */
    public static List<HelpSection> parse(String body) {
        List<String> lines = List.of(body.split("\n", -1));
        List<Heading> heads = headings(lines);
        Slugs slugs = new Slugs();
        List<HelpSection> out = new ArrayList<>();
        String intro = intro(lines, heads);
        if (!intro.isEmpty()) out.add(new HelpSection(OVERVIEW, slugs.unique(OVERVIEW), 2, intro));
        for (int i = 0; i < heads.size(); i++) {
            Heading h = heads.get(i);
            if (h.level() < 2) continue;
            int end = lines.size();
            for (Heading next : heads.subList(i + 1, heads.size())) {
                if (next.level() <= h.level()) {
                    end = next.line();
                    break;
                }
            }
            out.add(new HelpSection(h.title(), slugs.unique(slugOf(h.title())), h.level(),
                    HelpText.trimEnd(String.join("\n", lines.subList(h.line(), end)))));
        }
        return List.copyOf(out);
    }

    /** 절 주소. 중복 번호는 붙이지 않는다. */
    static String slugOf(String title) {
        String s = Normalizer.normalize(LINK.matcher(title).replaceAll("$1"), Normalizer.Form.NFC).toLowerCase(Locale.ROOT);
        s = HelpText.trim(NOT_SLUG.matcher(s).replaceAll(""));
        s = HelpText.WHITESPACE.matcher(s).replaceAll("-").replaceAll("-+", "-").replaceAll("^-|-$", "");
        return s.isEmpty() ? EMPTY_SLUG : s;
    }

    /** 첫 레벨 2 이상 제목 앞의 글({@code #} 줄 제외). */
    private static String intro(List<String> lines, List<Heading> heads) {
        int end = heads.stream().filter(h -> h.level() >= 2).mapToInt(Heading::line).findFirst().orElse(lines.size());
        Set<Integer> titles = heads.stream().filter(h -> h.level() == 1).map(Heading::line).collect(Collectors.toSet());
        List<String> kept = new ArrayList<>();
        for (int i = 0; i < end; i++) {
            if (!titles.contains(i)) kept.add(lines.get(i));
        }
        return HelpText.trim(String.join("\n", kept));
    }

    private static List<Heading> headings(List<String> lines) {
        List<Heading> out = new ArrayList<>();
        String open = null;
        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);
            if (open != null) {
                Matcher close = FENCE_CLOSE.matcher(line);
                if (close.matches() && close.group(1).charAt(0) == open.charAt(0) && close.group(1).length() >= open.length()) {
                    open = null;
                }
                continue;
            }
            Matcher fence = FENCE_OPEN.matcher(line);
            if (fence.matches()) {
                open = fence.group(1) != null ? fence.group(1) : fence.group(2);
                continue;
            }
            Matcher m = HEADING.matcher(line);
            if (m.matches()) out.add(new Heading(i, m.group(1).length(), m.group(2)));
        }
        return out;
    }

    /** 문서 안에서 겹치지 않는 주소. */
    private static final class Slugs {
        private final Set<String> used = new HashSet<>();
        private final Map<String, Integer> counts = new HashMap<>();

        String unique(String base) {
            int n = counts.getOrDefault(base, 0) + 1;
            String slug = n == 1 ? base : base + "-" + n;
            while (used.contains(slug)) {
                n++;
                slug = base + "-" + n;
            }
            counts.put(base, n);
            used.add(slug);
            return slug;
        }
    }
}
