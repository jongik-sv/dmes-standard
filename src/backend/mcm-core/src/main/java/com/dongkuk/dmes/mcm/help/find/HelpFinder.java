package com.dongkuk.dmes.mcm.help.find;

import com.dongkuk.dmes.mcm.help.model.HelpDocument;
import com.dongkuk.dmes.mcm.help.model.HelpFolder;
import com.dongkuk.dmes.mcm.help.model.HelpSection;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.function.Function;

/** 글자로 찾기(설계 2026-12-04-help-docs §5.2) — 낱말마다 이름 5·찾는 말 4·낱말 3·시험 질문과 설명 2·절 제목 1. */
public final class HelpFinder {

    /** 절 제목 하나에 조사가 붙어 맞은 정도(약 0.33)까지 받는다. */
    static final double MIN_SCORE = 0.3;
    private static final double MIN_HIT = 0.25;

    /** 후보 하나 — 목록에 보일 문서와 함께 볼 문서들. */
    public record Candidate(HelpFolder folder, HelpDocument main, List<HelpDocument> docs) {}

    /** 절이 맞았을 때 그 절. */
    public record SectionHit(HelpDocument doc, HelpSection section) {}

    public record Result(Candidate candidate, SectionHit hit, double score) {}

    private HelpFinder() {}

    /** 점수가 높은 순서로 limit 개. 점수가 같으면 candidates 순서. */
    public static List<Result> find(String q, Collection<Candidate> candidates, boolean scoreQuestions, int limit) {
        List<String> terms = HelpTerms.of(q);
        if (terms.isEmpty()) return List.of();
        List<Result> out = new ArrayList<>();
        for (Candidate c : candidates) {
            Result r = score(terms, c, scoreQuestions);
            if (r.score() >= MIN_SCORE) out.add(r);
        }
        out.sort(Comparator.comparingDouble(Result::score).reversed());
        return out.size() > limit ? List.copyOf(out.subList(0, limit)) : List.copyOf(out);
    }

    private static Result score(List<String> terms, Candidate c, boolean scoreQuestions) {
        double score = 0;
        for (String term : terms) {
            score += 5 * best(term, c.docs(), d -> List.of(d.searchName()));
            score += 4 * best(term, c.docs(), HelpDocument::keywords);
            score += 3 * best(term, c.docs(), HelpDocument::terms);
            score += 2 * best(term, c.docs(), d -> List.of(d.searchDesc()));
            if (scoreQuestions) score += 2 * best(term, c.docs(), HelpDocument::questions);
            score += best(term, c.docs(), d -> d.sections().stream().map(HelpSection::title).toList());
        }
        return new Result(c, bestSection(terms, c.docs()), score);
    }

    private static double best(String term, List<HelpDocument> docs, Function<HelpDocument, List<String>> field) {
        double max = 0;
        for (HelpDocument d : docs) {
            for (String text : field.apply(d)) max = Math.max(max, HelpTerms.match(term, text));
        }
        return max;
    }

    private static SectionHit bestSection(List<String> terms, List<HelpDocument> docs) {
        SectionHit hit = null;
        double max = 0;
        for (HelpDocument d : docs) {
            for (HelpSection s : d.sections()) {
                double score = terms.stream().mapToDouble(t -> HelpTerms.match(t, s.title())).sum();
                if (score >= MIN_HIT && score > max) {
                    max = score;
                    hit = new SectionHit(d, s);
                }
            }
        }
        return hit;
    }
}
