package com.dongkuk.dmes.mcm.ai.agent.doc;

import com.dongkuk.dmes.mcm.ai.agent.report.Fact;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/** 구성 + 조회 결과 → 화면·엑셀·PPT 가 함께 쓰는 문서 JSON(shared {@code report-doc} 의 ReportDoc 과 같은 모양). */
final class DocBuilder {

    private static final int MAX_FACTS = 12;
    /** 조회한 기간은 서버가 실제 조건으로 적는다. AI 가 따로 적은 날짜는 실제와 다를 수 있어 뺀다. */
    private static final Pattern DATED = Pattern.compile("\\d{4}\\s*[-./년]\\s*\\d{1,2}");

    private DocBuilder() {}

    /** @param analysis 실행할 때 사내 모델이 쓴 해석. 없으면 빈 목록 */
    static Map<String, Object> build(DocPlan plan, DocData data, String asOf, String author, List<String> analysis) {
        Map<String, Object> doc = new LinkedHashMap<>();
        doc.put("title", plan.title());
        if (plan.subtitle() != null) doc.put("subtitle", plan.subtitle());
        doc.put("asOf", asOf);
        doc.put("author", author);
        List<Map<String, Object>> datasets = new ArrayList<>();
        for (DocData.Table t : data.all()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", t.query().id());
            m.put("title", t.query().title());
            m.put("columns", t.query().columns().stream().map(c -> Map.of("key", c.key(), "label", c.label(), "fmt", c.fmt())).toList());
            m.put("rows", t.rows());
            m.put("truncated", t.truncated());
            datasets.add(m);
        }
        doc.put("datasets", datasets);
        List<Map<String, Object>> pages = new ArrayList<>();
        for (DocPlan.Page p : plan.pages()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("title", p.title());
            String lead = data.fillFit(p.lead());
            if (lead != null) m.put("lead", lead);
            List<Map<String, Object>> blocks = new ArrayList<>();
            for (DocPlan.Block b : p.blocks()) {
                Map<String, Object> block = block(b, data);
                if (block != null) blocks.add(block);
            }
            if (blocks.isEmpty() && lead == null) continue;
            m.put("blocks", blocks);
            pages.add(m);
        }
        if (!analysis.isEmpty()) {
            Map<String, Object> text = new LinkedHashMap<>();
            text.put("type", "text");
            text.put("items", analysis);
            pages.add(Math.min(1, pages.size()), new LinkedHashMap<>(Map.of("title", "이번 결과 해석", "blocks", List.of(text))));
        }
        doc.put("pages", pages);
        List<String> notes = new ArrayList<>(data.sources());
        for (String note : data.fillAll(plan.notes())) {
            String kept = String.join(" ", Stream.of(note.split("(?<=[.])\\s+")).filter(s -> !DATED.matcher(s).find()).toList());
            if (!kept.isBlank()) notes.add(kept);
        }
        doc.put("notes", notes);
        return doc;
    }

    private static Map<String, Object> block(DocPlan.Block b, DocData data) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", b.type());
        switch (b.type()) {
            case "text" -> {
                List<String> items = data.fillAll(b.texts());
                if (items.isEmpty()) return null;
                m.put("items", items);
            }
            case "kpi" -> {
                List<Map<String, Object>> items = new ArrayList<>();
                for (DocPlan.Kpi k : b.kpis()) {
                    Map<String, Object> i = new LinkedHashMap<>();
                    String text = data.fill(k.value());
                    i.put("label", k.label());
                    i.put("text", text == null ? "-" : text);
                    if (k.unit() != null && !(text != null && text.endsWith(k.unit()))) i.put("unit", k.unit());
                    String note = k.note() == null ? null : data.fill(k.note());
                    if (note != null) i.put("note", note);
                    items.add(i);
                }
                m.put("items", items);
            }
            default -> {
                m.put("title", b.title());
                m.put("dataset", b.query());
                if ("chart".equals(b.type())) {
                    // 자료가 없거나 모두 0 인 차트는 빈 축만 남고, 시점이 둘뿐인 추이와 단위(KG·M)가 섞인 막대는 뜻이 없다. 0행인 표는 「없음」 이 뜻이 있어 그대로 둔다.
                    if (data.table(b.query()).rows().isEmpty() || b.series().stream().anyMatch(data.table(b.query()).mixed()::contains) || data.allZero(b.query(), b.series()) || "line".equals(b.chart()) && !data.trend(b.query(), b.x())) return null;
                    m.put("chart", b.chart());
                    m.put("x", b.x());
                    m.put("series", b.series());
                } else if (data.allZero(b.query(), b.columns())) return null;
                else m.put("columns", b.columns());
                if (b.maxRows() != null) m.put("maxRows", b.maxRows());
            }
        }
        return m;
    }

    /** 해석을 쓸 모델에게 줄 값 — 핵심 수치만. */
    static List<Fact> facts(DocPlan plan, DocData data) {
        List<Fact> out = new ArrayList<>();
        for (DocPlan.Page p : plan.pages()) {
            for (DocPlan.Block b : p.blocks()) {
                for (DocPlan.Kpi k : b.kpis()) {
                    String text = data.fill(k.value());
                    if (text == null || out.size() >= MAX_FACTS) continue;
                    String unit = k.unit() == null || text.endsWith(k.unit()) ? "" : k.unit();
                    out.add(new Fact("kpi" + (out.size() + 1), k.label(), text + unit));
                }
            }
        }
        return out;
    }
}
