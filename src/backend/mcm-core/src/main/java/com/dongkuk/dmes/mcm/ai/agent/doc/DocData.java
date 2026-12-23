package com.dongkuk.dmes.mcm.ai.agent.doc;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 구성의 조회 결과와, 글의 {@code {{조회.열}}}·{@code {{조회[행].열}}} 자리를 값으로 바꾸는 규칙. */
public final class DocData {

    /** 조회 하나의 결과. 행의 키는 구성의 열 key(대문자)다. @param mixed 단위(KG·M)가 여럿인 수량 열 */
    record Table(DocPlan.Query query, List<Map<String, Object>> rows, boolean truncated, Set<String> mixed) {
        Table(DocPlan.Query query, List<Map<String, Object>> rows, boolean truncated) {
            this(query, rows, truncated, Set.of());
        }
    }

    static final Pattern SLOT = Pattern.compile("\\{\\{\\s*([A-Za-z][A-Za-z0-9_]*)(?:\\[(\\d{1,3})])?\\.([A-Za-z0-9_]+)\\s*}}");
    /** 자리 바로 뒤의 조사. */
    private static final Pattern PARTICLE = Pattern.compile("(은|는|이|가|을|를|과|와|으로|로)(?=[\\s,.]|$)");
    /** 무엇을 하라고 권하는 글. */
    private static final Pattern ADVICE = Pattern.compile("순위|먼저|우선|권장|합니다\\.?$");
    /** 순위를 말하는 문장 — 가리킨 첫 행이 정말 그 열의 가장 큰(작은) 값인지 확인한다. */
    private static final Pattern MOST = Pattern.compile("(?:가장|제일)\\s*(?:많|큰|크|높|오래|길)|최다|최대|최고");
    private static final Pattern LEAST = Pattern.compile("(?:가장|제일)\\s*(?:적|작|낮|짧)|최소|최저");

    private static final int MAX_KINDS = 30;

    private final Map<String, Table> tables = new LinkedHashMap<>();
    private List<String> sources = List.of();

    /** 어떤 조회를 어떤 조건으로 불렀는지. 서버가 쓴다. */
    List<String> sources() {
        return sources;
    }

    void sources(List<String> lines) {
        sources = List.copyOf(lines);
    }

    void put(Table t) {
        tables.put(t.query().id(), t);
    }

    Table table(String id) {
        return tables.get(id);
    }

    Iterable<Table> all() {
        return tables.values();
    }

    /** 모든 조회가 0행인지. */
    public boolean isEmpty() {
        return tables.values().stream().allMatch(t -> t.rows().isEmpty());
    }

    /** 조회한 숫자가 하나도 빠짐없이 0 이거나 비었는가 — 조건에 맞는 자료가 없다는 뜻이다. 글자 열만 있는 행이 있으면 거짓. */
    public boolean allZero() {
        return tables.values().stream().filter(t -> !t.rows().isEmpty()).allMatch(t -> allZero(t.query().id(), t.query().columns().stream().map(DocPlan.Column::key).toList()));
    }

    /** 자리를 모두 값으로 바꾼 글. 값이 없거나 순위가 사실과 다르면 null — 그 문장은 보고서에서 뺀다. */
    String fill(String raw) {
        if (raw == null || problem(raw) != null) return null;
        Matcher m = SLOT.matcher(raw);
        StringBuilder sb = new StringBuilder();
        int from = 0;
        while (m.find()) {
            String shown = format(value(m), column(m).fmt());
            sb.append(raw, from, m.start()).append(shown);
            from = m.end();
            if (shown.endsWith("%")) while (from < raw.length() && raw.charAt(from) == '%') from++;
            Matcher p = PARTICLE.matcher(raw).region(from, raw.length());
            if (p.lookingAt()) {
                sb.append(particle(shown, p.group(1)));
                from = p.end();
            }
        }
        sb.append(raw, from, raw.length());
        return sb.toString().replaceAll("%\\s*%", "%");
    }

    /** 이 글을 쓸 수 없는 이유(AI 에게 돌려준다). 쓸 수 있으면 null. */
    String problem(String raw) {
        String bare = SLOT.matcher(raw).replaceAll("");
        if (bare.contains("{{") || bare.contains("}}")) return "자리 모양이 잘못되었습니다. {{조회.열}} 또는 {{조회[0].열}} 로 쓰세요";
        Matcher m = SLOT.matcher(raw);
        while (m.find()) {
            Table t = tables.get(m.group(1));
            if (t == null) return "없는 조회를 가리킵니다: " + m.group();
            if (column(m) == null) return "없는 열을 가리킵니다: " + m.group();
            if (m.group(2) == null && t.rows().size() > 1) return "행이 여러 개인 조회입니다: " + m.group() + ". 첫 행이면 [0] 을 붙이고, 합계면 한 행짜리 조회를 따로 만드세요";
            if (index(m) >= t.rows().size()) return "결과에 없는 행을 가리킵니다: " + m.group() + " (결과 " + t.rows().size() + "행)";
            if (value(m) == null) return "값이 비어 있는 자리입니다: " + m.group();
        }
        String wrong = otherRow(raw);
        return wrong != null ? wrong : rankProblem(raw);
    }

    /** 행이 여러 개인 조회의 한 칸을 가리키는가. */
    boolean manyRows(String raw) {
        Matcher m = SLOT.matcher(raw);
        while (m.find()) if (tables.containsKey(m.group(1)) && tables.get(m.group(1)).rows().size() > 1) return true;
        return false;
    }

    /** 값이 0 인 자리가 있는가 — 「0행을 먼저 처리」 처럼 어색한 문장이 되기 쉽다. */
    boolean hasZero(String raw) {
        if (problem(raw) != null) return false;
        Matcher m = SLOT.matcher(raw);
        while (m.find()) {
            BigDecimal v = column(m).numeric() ? number(value(m)) : null;
            if (v != null && v.signum() == 0) return true;
        }
        return false;
    }

    /** 「보류 {{by_state[0].CNT}}건」 인데 첫 행이 「용어 대기」 처럼, 글이 말하는 구분과 가리킨 행의 구분이 다른가. */
    private String otherRow(String raw) {
        for (String sentence : raw.split("(?<=[.!?다])\\s+")) {
            String bare = SLOT.matcher(sentence).replaceAll(" ");
            Matcher m = SLOT.matcher(sentence);
            while (m.find()) {
                Table t = tables.get(m.group(1));
                if (t.rows().size() < 2 || t.rows().size() > MAX_KINDS || !column(m).numeric()) continue;
                Map<String, Object> row = t.rows().get(index(m));
                for (DocPlan.Column c : t.query().columns()) {
                    String mine = c.numeric() || row.get(c.key()) == null ? null : String.valueOf(row.get(c.key()));
                    if (mine == null || bare.contains(mine)) continue;
                    // 가리킨 행의 이름을 자리로 함께 적었으면 다른 구분은 견주려고 쓴 것이다.
                    boolean shown = SLOT.matcher(sentence).results().anyMatch(r -> r.group(1).equals(t.query().id()) && c.key().equalsIgnoreCase(r.group(3)));
                    boolean other = !shown && t.rows().stream().map(r -> r.get(c.key())).anyMatch(v -> v != null && String.valueOf(v).length() >= 2 && bare.contains(String.valueOf(v)));
                    if (other) return m.group() + " 는 글에 적은 구분의 값이 아닙니다. 구분 하나의 수는 한 행짜리 조회의 열(예: HOLD_CNT)로 만들어 쓰세요";
                }
            }
        }
        return null;
    }

    private String rankProblem(String raw) {
        // 한 글에 문장이 여러 개면 순위 말과 같은 문장의 자리만 본다.
        for (String sentence : raw.split("(?<=[.!?다])\\s+")) {
            boolean most = MOST.matcher(sentence).find();
            boolean least = LEAST.matcher(sentence).find();
            if (most == least) continue;
            Matcher m = SLOT.matcher(sentence);
            String wrong = null;
            boolean ranked = false;
            while (m.find()) {
                if (index(m) != 0 || tables.get(m.group(1)).rows().size() < 2 || !column(m).numeric()) continue;
                BigDecimal v = number(value(m));
                if (v == null) continue;
                String key = column(m).key();
                List<BigDecimal> all = tables.get(m.group(1)).rows().stream().map(r -> number(r.get(key))).filter(java.util.Objects::nonNull).toList();
                boolean top = all.stream().allMatch(o -> most ? o.compareTo(v) <= 0 : o.compareTo(v) >= 0);
                boolean tie = top && all.stream().filter(o -> o.compareTo(v) == 0).count() > 1;
                if (tie && wrong == null) wrong = m.group(1) + " 의 " + key + " 에 첫 행과 같은 값이 또 있어 하나만 꼽을 수 없습니다. 값이 갈리는 다른 수치로 쓰거나 문장을 빼세요";
                else if (top) ranked = true;
                else if (wrong == null) wrong = m.group(1) + " 의 첫 행이 " + key + " 의 " + (most ? "최댓값" : "최솟값") + "이 아닙니다. sort 를 고치거나 문장을 고치세요";
            }
            if (!ranked && wrong != null) return wrong;
        }
        return null;
    }

    private static int index(Matcher m) {
        return m.group(2) == null ? 0 : Integer.parseInt(m.group(2));
    }

    private DocPlan.Column column(Matcher m) {
        return tables.get(m.group(1)).query().column(m.group(3));
    }

    private Object value(Matcher m) {
        return tables.get(m.group(1)).rows().get(index(m)).get(column(m).key());
    }

    /** 값의 끝소리에 맞는 조사. AI 는 값을 모르고 조사를 쓴다. */
    static String particle(String before, String p) {
        if (before.isEmpty()) return p;
        char c = Character.toUpperCase(before.charAt(before.length() - 1));
        int tail;
        if (c >= '가' && c <= '힣') tail = (c - '가') % 28;
        else if (c >= '0' && c <= '9') tail = "013678".indexOf(c) < 0 ? 0 : c == '1' || c == '7' || c == '8' ? 8 : 1;
        else if (c >= 'A' && c <= 'Z') tail = "LMNR".indexOf(c) < 0 ? 0 : c == 'L' || c == 'R' ? 8 : 1;
        else if (c == '%') tail = 0;
        else return p;
        return switch (p) {
            case "은", "는" -> tail > 0 ? "은" : "는";
            case "이", "가" -> tail > 0 ? "이" : "가";
            case "을", "를" -> tail > 0 ? "을" : "를";
            case "과", "와" -> tail > 0 ? "과" : "와";
            default -> tail > 0 && tail != 8 ? "으로" : "로";
        };
    }

    static BigDecimal number(Object v) {
        if (v instanceof BigDecimal b) return b;
        if (v instanceof Number n) return new BigDecimal(n.toString());
        if (v instanceof String s) {
            try {
                return new BigDecimal(s.strip());
            } catch (NumberFormatException e) {
                return null;
            }
        }
        return null;
    }

    static String format(Object v, String fmt) {
        if (v == null) return "-";
        BigDecimal n = "text".equals(fmt) || "date".equals(fmt) ? null : number(v);
        if (n == null) return String.valueOf(v);
        return switch (fmt) {
            case "dec1" -> pattern("#,##0.0", n);
            case "dec2" -> pattern("#,##0.00", n);
            case "pct" -> pattern("#,##0.0", n) + "%";
            default -> pattern("#,##0", n);
        };
    }

    private static String pattern(String p, BigDecimal n) {
        DecimalFormat f = new DecimalFormat(p, DecimalFormatSymbols.getInstance(Locale.ROOT));
        f.setRoundingMode(RoundingMode.HALF_UP);
        return f.format(n);
    }

    /** 값이 0 인 것을 하라고 권하거나 「가장 많다」 고 하는가. */
    boolean adviseZero(String raw) {
        return (ADVICE.matcher(raw).find() || MOST.matcher(raw).find()) && hasZero(raw);
    }

    /** 고른 열의 숫자가 모두 0 인가. 숫자 열이 없거나 행이 없으면 거짓. */
    boolean allZero(String id, List<String> keys) {
        Table t = table(id);
        List<DocPlan.Column> numeric = t.query().columns().stream().filter(c -> c.numeric() && keys.contains(c.key())).toList();
        return !t.rows().isEmpty() && !numeric.isEmpty() && t.rows().stream().allMatch(r -> numeric.stream().map(c -> number(r.get(c.key()))).allMatch(v -> v == null || v.signum() == 0));
    }

    /** 추이로 그릴 만한가 — 서로 다른 시점이 셋 이상이고 겹치지 않는다. */
    boolean trend(String id, String x) {
        List<Map<String, Object>> rows = table(id).rows();
        return rows.size() >= 3 && rows.stream().map(r -> String.valueOf(r.get(x))).distinct().count() == rows.size();
    }

    /** 한 쪽의 글과 핵심 수치가 보이는 숫자. */
    List<BigDecimal> numbersIn(DocPlan.Page page) {
        List<String> raws = new ArrayList<>();
        if (page.lead() != null) raws.add(page.lead());
        for (DocPlan.Block b : page.blocks()) {
            raws.addAll(b.texts());
            b.kpis().forEach(k -> raws.add(k.value()));
        }
        List<BigDecimal> out = new ArrayList<>();
        for (String raw : raws) {
            if (problem(raw) != null) continue;
            for (Matcher m = SLOT.matcher(raw); m.find(); ) if (column(m).numeric()) out.add(number(value(m)));
        }
        return out;
    }

    /** 「MES 를 먼저 처리합니다」 처럼 구분 이름만 채우고 그 수는 쓰지 않은 권고인가 — 할 일이 없는 구분을 권해도 드러나지 않는다. */
    boolean adviseBlind(String raw) {
        if (!ADVICE.matcher(raw).find()) return false;
        boolean named = false;
        for (Matcher m = SLOT.matcher(raw); m.find(); ) {
            DocPlan.Column c = column(m);
            if (c == null) continue;
            if (c.numeric()) return false;
            named |= m.group(2) != null;
        }
        return named;
    }

    /** 값을 채운 문장. 채울 수 없거나 「0건을 먼저 처리합니다」 처럼 이번 값에 맞지 않는 권고면 null. */
    String fillFit(String raw) {
        return raw == null || adviseZero(raw) || adviseBlind(raw) ? null : fill(raw);
    }

    /** 채울 수 있는 문장만 남긴다. */
    List<String> fillAll(List<String> raws) {
        List<String> out = new ArrayList<>();
        for (String r : raws) {
            String s = fillFit(r);
            if (s != null) out.add(s);
        }
        return out;
    }
}
