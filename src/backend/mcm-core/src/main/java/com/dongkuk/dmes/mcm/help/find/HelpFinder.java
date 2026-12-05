package com.dongkuk.dmes.mcm.help.find;

import com.dongkuk.dmes.mcm.help.model.HelpDocument;
import com.dongkuk.dmes.mcm.help.model.HelpFolder;
import com.dongkuk.dmes.mcm.help.model.HelpSection;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.function.Function;

/** 글자로 찾기(설계 2026-12-04-help-docs §5.2) — 낱말마다 이름·화면 ID 5·찾는 말 4·낱말 3·시험 질문과 설명 2·절 제목 1, 흔한 낱말은 낮춘다. */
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
        List<Candidate> list = List.copyOf(candidates);
        double[][] scores = new double[terms.size()][];
        double[] weights = new double[terms.size()];
        for (int i = 0; i < weights.length; i++) {
            String term = terms.get(i);
            scores[i] = list.stream().mapToDouble(c -> score(term, c, scoreQuestions)).toArray();
            // 여러 문서에 걸리는 흔한 낱말(「화면」「기준」)은 덜 친다.
            long hits = Arrays.stream(scores[i]).filter(s -> s >= 1).count();
            weights[i] = 1 / (1 + Math.log(Math.max(1, hits)));
        }
        List<Result> out = new ArrayList<>();
        for (int c = 0; c < list.size(); c++) {
            double raw = 0;
            double weighted = 0;
            for (int i = 0; i < weights.length; i++) {
                raw += scores[i][c];
                weighted += weights[i] * scores[i][c];
            }
            if (raw >= MIN_SCORE) out.add(new Result(list.get(c), bestSection(terms, list.get(c).docs()), weighted));
        }
        out.sort(Comparator.comparingDouble(Result::score).reversed());
        return out.size() > limit ? List.copyOf(out.subList(0, limit)) : List.copyOf(out);
    }

    private static double score(String term, Candidate c, boolean scoreQuestions) {
        double score = 5 * Math.max(idMatch(term, c.folder()), best(term, c.docs(), d -> List.of(d.searchName())));
        score += 4 * best(term, c.docs(), HelpDocument::keywords);
        score += 3 * best(term, c.docs(), HelpDocument::terms);
        score += 2 * best(term, c.docs(), d -> List.of(d.searchDesc()));
        if (scoreQuestions) score += 2 * best(term, c.docs(), HelpDocument::questions);
        return score + best(term, c.docs(), d -> d.sections().stream().map(HelpSection::title).toList());
    }

    /** 화면 ID(OBJECT_ID·폴더 이름)에 들어 있으면 1. 영문 ID 라 두 글자 겹침은 보지 않는다(3글자 이상). */
    static double idMatch(String term, HelpFolder folder) {
        if (folder == null || term.length() < 3) return 0;
        for (String id : new String[] {folder.objectId(), folder.base()}) {
            if (id != null && HelpTerms.normalize(id).contains(term)) return 1;
        }
        return 0;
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
