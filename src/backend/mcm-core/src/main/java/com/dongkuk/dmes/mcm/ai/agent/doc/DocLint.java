package com.dongkuk.dmes.mcm.ai.agent.doc;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * AI 가 쓴 보고서 구성을 실제 조회 결과와 견주어 잘못 읽힐 곳을 찾는다(설계 2026-12-23-ai-scheduled-tasks §12.2).
 * AI 는 값을 모르고 문장을 쓰므로, 틀리기 쉬운 자리를 여기서 잡아 다시 쓰게 한다. 돌려주는 말에는 값을 적지 않는다.
 */
final class DocLint {

    private DocLint() {}

    /** 자료의 숫자로 읽히는 말 — 단위가 붙었거나 세 자리 이상. 「1위」「1개월」「1인당」은 아니다. */
    private static final Pattern DATA_NUMBER = Pattern.compile("\\d[\\d,]*(?:\\.\\d+)?\\s*(?:%|퍼센트|건|종|행|명|회(?!차)|원|톤|배|개(?![월년]))|\\d{3,}");
    private static final Pattern CODE = Pattern.compile("(?<![A-Za-z_])[A-Z]{2,}(?:_[A-Z0-9]+)+(?![A-Za-z])|\\([A-Z_]{4,}\\)|(?<![A-Za-z_])[A-Z]{5,}(?![A-Za-z_])");
    private static final Pattern TOTAL = Pattern.compile("전체|합계|총");
    /** 고치면 좋아지는 것. @param said 사용자가 쓴 말(그 안의 이름은 그대로 써도 된다) */
    static List<String> problems(DocPlan plan, DocData data, Set<String> saidNumbers, String said) {
        List<String> out = new ArrayList<>();
        Set<String> names = names(plan, data, said);
        for (DocPlan.Query q : plan.queries()) {
            DocData.Table t = data.table(q.id());
            if (t.truncated()) out.add(q.id() + ": 결과가 " + DocPivot.MAX_ROWS + "행을 넘어 뒤가 잘립니다. 묶어서 세거나 limit 로 상위만 고르세요");
            for (DocPlan.Column c : q.columns()) {
                if (t.mixed().contains(c.key()) && t.rows().stream().anyMatch(r -> r.get(c.key()) == null))
                    out.add(q.id() + "." + c.key() + ": 단위가 여러 가지인 수량을 더해 값이 비었습니다. 단위 열을 묶는 기준에 넣어 표로 보이거나, 금액·건수로 바꾸세요");
            }
        }
        String missing = topShare(plan, data);
        if (missing != null) out.add(missing);
        for (DocPlan.Page p : plan.pages()) {
            if (p.lead() != null) {
                String problem = sentence(p.lead(), plan, data, saidNumbers, names);
                if (problem == null && !DocData.SLOT.matcher(p.lead()).find()) problem = "값이 없는 설명입니다. 이 쪽의 결론을 {{자리}} 의 값과 함께 쓰세요";
                add(out, p.lead(), problem);
            }
            for (DocPlan.Block b : p.blocks()) out.addAll(block(plan, p, b, data, saidNumbers, names));
        }
        for (String note : plan.notes()) add(out, note, sentence(note, plan, data, saidNumbers, Set.of()));
        return out;
    }

    private static boolean hollow(DocPlan.Page p) {
        return p.blocks().stream().allMatch(b -> "text".equals(b.type()) && b.texts().stream().noneMatch(t -> DocData.SLOT.matcher(t).find()))
                && (p.lead() == null || !DocData.SLOT.matcher(p.lead()).find());
    }

    private static List<String> block(DocPlan plan, DocPlan.Page p, DocPlan.Block b, DocData data, Set<String> saidNumbers, Set<String> names) {
        List<String> out = new ArrayList<>();
        switch (b.type()) {
            case "text" -> {
                for (String text : b.texts()) add(out, text, sentence(text, plan, data, saidNumbers, names));
                boolean last = p == plan.pages().get(plan.pages().size() - 1);
                if (last && b.texts().stream().noneMatch(t -> DocData.SLOT.matcher(t).find())) out.add("쪽 「" + p.title() + "」 의 글에 근거 수치가 없습니다. {{자리}} 의 값으로 이유를 대세요");
            }
            case "kpi" -> {
                for (DocPlan.Kpi k : b.kpis()) {
                    String problem = textProblem(k.value(), saidNumbers);
                    if (problem == null) problem = data.problem(k.value());
                    if (problem == null && TOTAL.matcher(k.label()).find() && data.manyRows(k.value())) problem = "여러 행 가운데 한 행의 값인데 전체라고 적었습니다. 합계를 내는 한 행짜리 조회를 따로 만드세요";
                    add(out, k.label() + " " + k.value(), problem);
                    if (k.note() != null) add(out, k.note(), blended(k.value() + " " + k.note(), plan) ? BLENDED : sentence(k.note(), plan, data, saidNumbers, names));
                }
                List<String> zeros = b.kpis().stream().filter(k -> data.hasZero(k.value())).map(DocPlan.Kpi::label).toList();
                if (zeros.size() >= 2) out.add("쪽 「" + p.title() + "」 의 핵심 수치 " + String.join(", ", zeros) + " 이(가) 0 입니다. 하나만 남기고 지금 가장 많이 남은 일을 보이는 수치로 바꾸세요");
            }
            case "chart" -> {
                DocData.Table t = data.table(b.query());
                List<String> flat = b.series().stream().filter(s -> t.rows().stream().allMatch(r -> zero(r.get(s)))).toList();
                if (b.series().stream().anyMatch(t.mixed()::contains)) out.add("차트 「" + b.title() + "」 에 단위가 다른 수량이 함께 있어 크기를 견줄 수 없습니다. 금액이나 건수로 바꾸거나, 단위 열을 넣은 표로 바꾸세요");
                if (t.rows().size() == 1) out.add("차트 「" + b.title() + "」 의 항목이 하나뿐입니다. 표나 핵심 수치로 바꾸세요");
                else if ("line".equals(b.chart()) && !data.trend(b.query(), b.x()))
                    out.add("추이 차트 「" + b.title() + "」 의 시점이 셋보다 적거나 겹칩니다. 시점별로 묶어도 셋이 안 되면 추이를 빼고 다른 비교로 바꾸세요");
                else if (!t.rows().isEmpty() && !flat.isEmpty())
                    out.add("차트 「" + b.title() + "」 의 " + String.join(", ", flat) + " 값이 모두 0 입니다. " + (flat.size() == b.series().size() ? "지금 차이가 나는 지표(단계별 건수·비율, 남은 양)로 바꾸세요" : "그 계열을 빼세요"));
            }
            case "table" -> {
                DocPlan.Query q = plan.query(b.query());
                if (q.where().isEmpty() && data.table(q.id()).rows().size() == 1 && q.columns().stream().anyMatch(c -> c.agg() == null) && q.columns().stream().anyMatch(c -> c.agg() != null))
                    out.add("표 「" + b.title() + "」 의 묶는 기준에 값이 하나뿐이라 나눠 볼 수 없습니다. 값이 여러 가지인 다른 열로 묶으세요");
                if (data.allZero(b.query(), b.columns())) out.add("표 「" + b.title() + "」 의 수치가 모두 0 입니다. 지금 차이가 나는 수치의 표로 바꾸거나 빼세요");
            }
            default -> { }
        }
        DocPlan.Query q = b.query() == null ? null : plan.query(b.query());
        if (List.of("pie", "doughnut").contains(String.valueOf(b.chart())) && q.limit() != null && !q.rest() && data.table(q.id()).rows().size() >= q.limit())
            out.add("구성비 차트 「" + b.title() + "」 에 빠진 구분이 있어 전체가 아닙니다. 조회에 \"rest\":true 를 넣어 나머지를 「그 외」 로 묶으세요");
        return out;
    }

    /** 전체를 나눈 조회에서 절반 가까이를 차지하는 구분이 첫 쪽의 수치에 없는가 — 가장 큰 덩어리를 빼고 요약하면 읽는 사람이 잘못 안다. */
    private static String topShare(DocPlan plan, DocData data) {
        DocPlan.Page first = plan.pages().get(0);
        List<BigDecimal> shown = data.numbersIn(first);
        for (DocPlan.Query q : plan.queries()) {
            DocData.Table t = data.table(q.id());
            if (t.rows().size() < 2 || t.rows().size() > 10) continue;
            for (DocPlan.Column c : q.columns()) {
                if (!"int".equals(c.fmt())) continue;
                List<BigDecimal> values = t.rows().stream().map(r -> DocData.number(r.get(c.key()))).filter(v -> v != null).toList();
                BigDecimal sum = values.stream().reduce(BigDecimal.ZERO, BigDecimal::add);
                BigDecimal top = values.stream().max(BigDecimal::compareTo).orElse(BigDecimal.ZERO);
                if (sum.signum() <= 0 || totals(plan, data).stream().noneMatch(v -> v.compareTo(sum) == 0) || top.multiply(BigDecimal.valueOf(5)).compareTo(sum.multiply(BigDecimal.valueOf(2))) < 0) continue;
                if (shown.stream().noneMatch(v -> v.compareTo(top) == 0))
                    return "「" + q.title() + "」 에서 " + c.label() + " 이(가) 가장 큰 구분이 첫 쪽에 없습니다. 그 구분의 이름과 수를 첫 쪽의 핵심 수치나 문장에 넣으세요";
            }
        }
        return null;
    }

    /** 한 행짜리 조회의 전체 수치. */
    private static List<BigDecimal> totals(DocPlan plan, DocData data) {
        List<BigDecimal> out = new ArrayList<>();
        for (DocPlan.Query q : plan.queries()) {
            DocData.Table t = data.table(q.id());
            if (t.rows().size() != 1) continue;
            for (DocPlan.Column c : q.columns()) {
                BigDecimal v = "int".equals(c.fmt()) ? DocData.number(t.rows().get(0).get(c.key())) : null;
                if (v != null) out.add(v);
            }
        }
        return out;
    }

    /** 문장 하나의 문제. 없으면 null. */
    private static String sentence(String text, DocPlan plan, DocData data, Set<String> saidNumbers, Set<String> names) {
        String problem = textProblem(text, saidNumbers);
        if (problem == null) problem = data.problem(text);
        if (problem != null) return problem;
        if (blended(text, plan)) return BLENDED;
        if (named(text, names)) return "자료에 있는 이름을 직접 썼습니다. 값이 바뀌면 틀린 글이 됩니다. 정렬한 조회의 {{자리}} 로 쓰세요";
        if (data.adviseBlind(text)) return "구분 이름만 대고 하라고 권합니다. 그 구분에 남은 수를 {{자리}} 로 함께 쓰세요. 남은 수가 0 이면 권하지 마세요";
        return data.adviseZero(text) ? "값이 0 인 것을 하라고 권합니다. 값이 있는 수치로 바꾸거나 그 부분을 빼세요" : null;
    }

    private static final String BLENDED = "묶는 기준이 다른 두 조회의 행을 한 문장에 섞었습니다. 한쪽의 이름에 다른 쪽의 수가 붙어 틀린 글이 됩니다. 문장을 항목 둘로 나누거나, 두 기준으로 함께 묶은 조회를 만드세요";

    /** 업체별 조회의 이름에 구분별 조회의 건수를 붙이면 자리마다 값은 맞아도 글은 거짓이다. 묶는 기준이 없는 전체 수치는 함께 써도 된다. */
    private static boolean blended(String text, DocPlan plan) {
        Set<String> bases = new LinkedHashSet<>();
        for (Matcher m = DocData.SLOT.matcher(text); m.find(); ) {
            DocPlan.Query q = plan.query(m.group(1));
            if (q == null) continue;
            List<String> by = q.columns().stream().filter(c -> c.agg() == null).map(c -> (c.from() == null ? c.key() : c.from()) + ":" + c.unit()).sorted().toList();
            if (!by.isEmpty()) bases.add(q.source() + by);
        }
        return bases.size() > 1;
    }

    /** 값이 이름(글자 열)인 핵심 수치 — 단위를 붙이면 「일반소모원」 이 된다. */
    private static boolean wordy(String value, DocPlan plan) {
        for (Matcher m = DocData.SLOT.matcher(value); m.find(); ) {
            DocPlan.Query q = plan.query(m.group(1));
            String key = m.group(3);
            if (q != null && q.columns().stream().anyMatch(c -> c.key().equalsIgnoreCase(key) && !c.numeric())) return true;
        }
        return false;
    }

    /** 건수와 조건은 서버가 참고 쪽에 적는다. AI 가 값을 넣어 쓴 참고 문장은 되풀이이거나 뜻이 없어 뺀다. */
    private static String plainNote(String note) {
        return String.join(" ", Stream.of(note.split("(?<=[.])\\s+")).filter(s -> !DocData.SLOT.matcher(s).find()).toList());
    }

    private static boolean named(String text, Set<String> names) {
        String bare = DocData.SLOT.matcher(text).replaceAll("");
        return names.stream().anyMatch(n -> Pattern.compile("(?<![A-Za-z0-9])" + Pattern.quote(n) + "(?![A-Za-z0-9])").matcher(bare).find());
    }

    /** 자료의 묶음 이름(시스템 이름처럼 영문으로 된 것). 사용자가 직접 말한 이름은 뺀다. */
    private static Set<String> names(DocPlan plan, DocData data, String said) {
        Set<String> out = new LinkedHashSet<>();
        for (DocPlan.Query q : plan.queries()) {
            for (DocPlan.Column c : q.columns()) {
                if (c.numeric()) continue;
                List<String> values = values(data.table(q.id()), c);
                if (values.size() <= 30) values.stream().filter(v -> v.matches("[A-Za-z][A-Za-z0-9_-]+") && !said.contains(v)).forEach(out::add);
            }
        }
        return out;
    }

    /** 값과 상관없이 글 자체가 규칙을 어겼는지. */
    static String textProblem(String raw, Set<String> saidNumbers) {
        String bare = DocData.SLOT.matcher(raw).replaceAll("");
        Matcher n = DATA_NUMBER.matcher(bare);
        while (n.find()) if (!saidNumbers.contains(digits(n.group()))) return "숫자를 직접 썼습니다. {{자리}} 로 쓰세요";
        return CODE.matcher(bare).find() ? "코드 값이나 테이블·컬럼의 영어 이름이 있습니다. 한국어로 쓰세요" : null;
    }

    /** 규칙을 어긴 글을 뺀다. 순위가 틀린 문장처럼 값에 달린 것은 문서를 만들 때 빠진다. */
    static DocPlan clean(DocPlan plan, DocData data, Set<String> saidNumbers, String said) {
        Set<String> names = data == null ? Set.of() : names(plan, data, said);
        Predicate<String> ok = s -> s != null && textProblem(s, saidNumbers) == null && !named(s, names) && !blended(s, plan);
        List<DocPlan.Page> pages = new ArrayList<>();
        for (DocPlan.Page p : plan.pages()) {
            List<DocPlan.Block> blocks = new ArrayList<>();
            for (DocPlan.Block b : p.blocks()) {
                List<String> texts = b.texts().stream().filter(ok).toList();
                if ("text".equals(b.type()) && texts.isEmpty()) continue;
                List<DocPlan.Kpi> kpis = b.kpis().stream().filter(k -> ok.test(k.value()))
                        .map(k -> new DocPlan.Kpi(k.label(), k.value(), wordy(k.value(), plan) ? null : k.unit(), ok.test(k.note()) && !blended(k.value() + " " + k.note(), plan) ? k.note() : null)).toList();
                if ("kpi".equals(b.type()) && kpis.isEmpty()) continue;
                blocks.add(new DocPlan.Block(b.type(), b.title(), texts, kpis, b.chart(), b.query(), b.x(), b.series(), b.columns(), b.maxRows()));
            }
            if (!blocks.isEmpty()) pages.add(new DocPlan.Page(p.title(), ok.test(p.lead()) ? p.lead() : null, List.copyOf(blocks)));
        }
        // 숫자 없는 글만 남은 쪽은 읽을 것이 없다. 모두 그런 쪽이면 그대로 둔다.
        List<DocPlan.Page> kept = pages.stream().filter(p -> !hollow(p)).toList();
        return new DocPlan(plan.title(), plan.subtitle(), plan.queries(), kept.isEmpty() ? List.copyOf(pages) : kept, plan.notes().stream().map(DocLint::plainNote).filter(n -> !n.isBlank()).filter(ok).toList());
    }

    private static List<String> values(DocData.Table t, DocPlan.Column c) {
        return t.rows().stream().map(r -> r.get(c.key())).filter(v -> v != null).map(String::valueOf).distinct().toList();
    }

    private static void add(List<String> out, String text, String problem) {
        if (problem != null) out.add("「" + (text.length() <= 60 ? text : text.substring(0, 60) + "…") + "」 " + problem);
    }

    private static boolean zero(Object v) {
        return v == null || v instanceof Number n && n.doubleValue() == 0;
    }

    static String digits(String s) {
        return s.replaceAll("[^\\d]", "");
    }
}
