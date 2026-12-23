package com.dongkuk.dmes.mcm.ai.agent.doc;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;

/**
 * 요청한 대상과 고른 자료가 같은 것인지 확인한다. AI 는 맞는 자료가 없으면 비슷한 자료로 보고서를 만들고 요청한 제목을 붙이려 한다
 * (출하 실적을 소모 자료로 만든 일이 있었다). AI 의 판정만 믿지 않고, 대상의 낱말이 요청과 자료 정의에 실제로 적혀 있는지 서버가 본다.
 */
final class DocFit {

    private DocFit() {}

    /** 대상이 될 수 없는 말. */
    private static final Set<String> GENERIC = Set.of("보고서", "레포트", "리포트", "현황", "진행현황", "진행", "실적", "자료", "데이터", "정보", "내역", "목록", "이력", "관리", "조회", "분석", "집계", "통계",
            "결과", "전체", "화면", "건수", "금액", "수량", "추이", "비교", "순위", "상태", "지난달", "이번달", "월간", "주간", "일일", "엑셀", "ppt");

    /** 요청한 대상 하나와 그것을 다루는 자료. */
    record Subject(String word, List<String> sources) {}

    /**
     * @param judged AI 의 판정 {@code {"subjects":[{"word","sources"}]}} @param said 사용자가 쓴 말 @param known 쓸 수 있는 자료
     * @return 요청에 실제로 있는 대상만. 자료가 없으면 {@code sources} 가 빈다. 대상을 읽지 못했으면 빈 목록
     */
    static List<Subject> subjects(JsonNode judged, String said, Collection<DocSources.Head> known, DocSources.Session session) {
        Map<String, Subject> out = new LinkedHashMap<>();
        String request = tight(said);
        for (JsonNode s : judged == null ? List.<JsonNode>of() : judged.path("subjects")) {
            String word = s.path("word").asText("").strip();
            List<String> tokens = tokens(word);
            if (tokens.isEmpty() || !request.contains(tight(word))) continue;
            Set<String> claimed = new LinkedHashSet<>();
            for (JsonNode id : s.path("sources")) claimed.add(id.asText(""));
            List<String> found = new ArrayList<>();
            for (DocSources.Head h : known) {
                // 이름에 대상이 그대로 있으면 AI 가 놓쳤어도 맞는 자료다.
                if (covers(h.name(), tokens) || claimed.contains(h.id()) && covers(text(session.source(h.id())), tokens)) found.add(h.id());
            }
            out.putIfAbsent(tight(word), new Subject(word, found));
        }
        return List.copyOf(out.values());
    }

    private static boolean covers(String text, List<String> tokens) {
        String t = tight(text);
        return tokens.stream().allMatch(t::contains);
    }

    private static String text(DocSource s) {
        return String.join(" ", Stream.of(Stream.of(s.name(), s.description()), s.params().stream().flatMap(p -> Stream.concat(Stream.of(p.label()), p.options().values().stream())),
                s.fields().stream().map(DocSource.Field::label)).flatMap(x -> x).toList());
    }

    /** 대상의 낱말 — 「폐기소모 현황」 은 「폐기소모」 만 남긴다. */
    private static List<String> tokens(String word) {
        List<String> out = new ArrayList<>();
        for (String w : word.split("[\\s·,/()「」\\[\\]]+")) {
            String t = tight(w);
            for (boolean cut = true; cut; ) {
                cut = false;
                for (String g : GENERIC) {
                    if (!t.equals(g) && t.length() - g.length() >= 2 && t.endsWith(g)) {
                        t = t.substring(0, t.length() - g.length());
                        cut = true;
                    }
                }
            }
            if (t.length() >= 2 && !GENERIC.contains(t)) out.add(t);
        }
        return out;
    }

    /** 요청에 조회 조건의 값(「폐기소모」)을 짚었는데 어느 조회도 그 값으로 거르지 않는 곳. */
    static List<String> unfiltered(DocPlan plan, DocSources.Session session, String said) {
        String request = tight(said);
        List<String> out = new ArrayList<>();
        for (String id : new LinkedHashSet<>(plan.queries().stream().map(DocPlan.Query::source).toList())) {
            Set<String> used = new LinkedHashSet<>();
            for (DocPlan.Query q : plan.queries()) {
                if (!q.source().equals(id)) continue;
                q.params().values().forEach(used::addAll);
                Stream.concat(q.where().stream(), q.columns().stream().flatMap(c -> c.where().stream())).forEach(w -> used.addAll(w.values()));
            }
            for (DocSource.Param p : session.source(id).params()) {
                List<Map.Entry<String, String>> hit = p.options().entrySet().stream().filter(o -> tight(o.getValue()).length() >= 2 && request.contains(tight(o.getValue()))).toList();
                for (Map.Entry<String, String> o : hit) {
                    boolean inside = hit.stream().anyMatch(x -> x != o && tight(x.getValue()).contains(tight(o.getValue())));
                    if (!inside && !used.contains(o.getKey()) && !used.contains(o.getValue())) {
                        out.add("요청에 「" + o.getValue() + "」 이(가) 있는데 그 값으로 거르는 조회가 없습니다. params 의 " + p.name() + " 에 \"" + o.getKey() + "\" 을(를) 넣으세요");
                    }
                }
            }
        }
        return out;
    }

    private static String tight(String s) {
        return s == null ? "" : s.replaceAll("[\\s·()「」\\[\\]_-]+", "").toLowerCase(Locale.ROOT);
    }
}
