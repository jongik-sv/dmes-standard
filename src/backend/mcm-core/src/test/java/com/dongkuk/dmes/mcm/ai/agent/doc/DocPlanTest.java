package com.dongkuk.dmes.mcm.ai.agent.doc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.dongkuk.dmes.mcm.ai.agent.report.Fact;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 보고서 구성의 모양 검사, 고친 부분 합치기, 값 채우기, 문서 조립. DB 와 AI 를 쓰지 않는다. */
class DocPlanTest {

    static final String PLAN = """
            {"title":"진행현황","subtitle":"시스템별",
             "queries":[
               {"id":"total","title":"합계","source":"report/COLS","params":{"fromDt":"2026-11-01"},"columns":[{"key":"all_cnt","label":"전체","fmt":"int","agg":"count"},{"key":"DONE_PCT","label":"진행률","fmt":"pct","agg":"avg","of":"pct"}]},
               {"id":"by_sys","title":"시스템별","source":"report/COLS","columns":[{"key":"SYS_NM","label":"시스템","fmt":"text"},{"key":"COL_CNT","label":"건수","fmt":"int","agg":"count"}],"sort":{"by":"COL_CNT","dir":"desc"}}],
             "pages":[
               {"title":"요약","lead":"전체 {{total.ALL_CNT}}종 가운데 {{total.DONE_PCT}}가 끝났습니다.","blocks":[
                 {"type":"kpi","items":[{"label":"전체","value":"{{total.ALL_CNT}}","unit":"종"},{"label":"진행률","value":"{{total.DONE_PCT}}","unit":"%"}]},
                 {"type":"text","items":["가장 많은 곳은 {{by_sys[0].SYS_NM}}({{by_sys[0].COL_CNT}}종)입니다.","둘째는 {{by_sys[5].SYS_NM}}입니다."]}]},
               {"title":"시스템별","blocks":[
                 {"type":"chart","chart":"hbar","title":"건수","query":"by_sys","x":"SYS_NM","series":["COL_CNT"]},
                 {"type":"table","title":"표","query":"by_sys","maxRows":10}]}],
             "notes":["묶음으로 셉니다."]}
            """;

    static DocData data(int first, int second) {
        DocPlan plan = DocPlan.parse(PLAN);
        DocData d = new DocData();
        d.put(new DocData.Table(plan.query("total"), List.of(row("ALL_CNT", new BigDecimal(7954), "DONE_PCT", new BigDecimal("19.76"))), false));
        d.put(new DocData.Table(plan.query("by_sys"), List.of(row("SYS_NM", "MES", "COL_CNT", first), row("SYS_NM", "APS", "COL_CNT", second)), false));
        return d;
    }

    private static Map<String, Object> row(Object... kv) {
        Map<String, Object> m = new HashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    @Test
    @DisplayName("구성을 읽어 열 key 를 대문자로 맞추고, 저장한 글을 다시 읽어도 같다. 표의 열을 적지 않으면 모두 보인다")
    void parse() {
        DocPlan plan = DocPlan.parse(PLAN);
        assertThat(plan.query("total").columns().get(0).key()).isEqualTo("ALL_CNT");
        assertThat(plan.pages().get(1).blocks().get(1).columns()).containsExactly("SYS_NM", "COL_CNT");
        assertThat(DocPlan.parse(plan.toJson())).isEqualTo(plan);
        assertThat(plan.outline()).containsExactly("요약: 핵심 수치, 설명", "시스템별: 막대 차트, 표");
    }

    @Test
    @DisplayName("틀린 곳을 한 번에 모두 알린다")
    void problems() {
        String broken = PLAN.replace("\"query\":\"by_sys\",\"x\"", "\"query\":\"none\",\"x\"").replace("\"type\":\"table\"", "\"type\":\"map\"").replace("\"fmt\":\"pct\"", "\"fmt\":\"%\"");
        assertThatThrownBy(() -> DocPlan.parse(broken)).isInstanceOfSatisfying(DocPlan.Invalid.class, e -> assertThat(e.problems()).hasSize(3)
                .anySatisfy(p -> assertThat(p).contains("없는 조회")).anySatisfy(p -> assertThat(p).contains("블록 종류")).anySatisfy(p -> assertThat(p).contains("fmt")));
        String wrong = PLAN.replace("\"agg\":\"avg\",\"of\":\"pct\"", "\"agg\":\"share\",\"of\":\"NONE\"").replace("\"source\":\"report/COLS\",\"columns\"", "\"sql\":\"SELECT 1 FROM DUAL\",\"columns\"").replace("\"by\":\"COL_CNT\"", "\"by\":\"X\"");
        assertThatThrownBy(() -> DocPlan.parse(wrong)).as("조회문은 받지 않는다").isInstanceOfSatisfying(DocPlan.Invalid.class, e -> assertThat(e.problems()).hasSize(4)
                .anySatisfy(p -> assertThat(p).contains("센 열의 key")).anySatisfy(p -> assertThat(p).contains("조회문(sql)을 쓸 수 없습니다")).anySatisfy(p -> assertThat(p).contains("source 가 없거나"))
                .anySatisfy(p -> assertThat(p).contains("sort.by")));
        for (String bad : new String[]{null, "", "[]", "안녕", "{}"}) assertThatThrownBy(() -> DocPlan.parse(bad)).isInstanceOf(DocPlan.Invalid.class);
    }

    @Test
    @DisplayName("고친 조회만 오면 그 조회만 바꾸고 나머지는 둔다")
    void merge() {
        String merged = DocPlan.merge(PLAN, "{\"queries\":[{\"id\":\"total\",\"title\":\"합계\",\"source\":\"report/OTHER\","
                + "\"columns\":[{\"key\":\"ALL_CNT\",\"agg\":\"count\"},{\"key\":\"DONE_PCT\",\"agg\":\"share\",\"of\":\"ALL_CNT\"}]}]}");
        DocPlan plan = DocPlan.parse(merged);
        assertThat(plan.query("total").source()).isEqualTo("report/OTHER");
        assertThat(plan.query("total").columns()).extracting(DocPlan.Column::fmt).containsExactly("int", "pct");
        assertThat(DocPlan.parse(PLAN).fixedDates()).containsExactly("2026-11-01");
        assertThat(plan.queries()).hasSize(2);
        assertThat(plan.pages()).hasSize(2);
    }

    @Test
    @DisplayName("값은 형식에 맞춰 채우고, 채울 수 없는 문장과 사실과 다른 순위 문장은 뺀다")
    void fill() {
        DocData d = data(6287, 1464);
        assertThat(d.fill("전체 {{total.ALL_CNT}}종, {{ total.done_pct }}%")).isEqualTo("전체 7,954종, 19.8%");
        assertThat(d.fill("{{by_sys[2].COL_CNT}}")).isNull();
        assertThat(d.fill("{{none.X}}")).isNull();
        assertThat(d.fill("{{total.ALL_CNT} 종")).isNull();
        String most = "가장 많은 곳은 {{by_sys[0].SYS_NM}}({{by_sys[0].COL_CNT}}종)입니다.";
        assertThat(d.fill(most)).isEqualTo("가장 많은 곳은 MES(6,287종)입니다.");
        assertThat(data(9, 1464).fill(most)).isNull();
        assertThat(data(9, 1464).problem(most)).contains("최댓값이 아닙니다");
        assertThat(data(9, 1464).fill("가장 적은 곳은 {{by_sys[0].SYS_NM}}({{by_sys[0].COL_CNT}}종)입니다.")).isNotNull();
    }

    @Test
    @SuppressWarnings("unchecked")
    @DisplayName("문서에는 값이 채워진 글과 자료가 들어가고, 해석이 있으면 둘째 쪽으로 붙는다")
    void build() {
        DocPlan plan = DocPlan.parse(PLAN);
        Map<String, Object> doc = DocBuilder.build(plan, data(6287, 1464), "2026-12-23 22:00", "관리자", List.of("해석 문장입니다."));
        List<Map<String, Object>> pages = (List<Map<String, Object>>) doc.get("pages");
        assertThat(pages).extracting(p -> p.get("title")).containsExactly("요약", "이번 결과 해석", "시스템별");
        assertThat(pages.get(0)).containsEntry("lead", "전체 7,954종 가운데 19.8%가 끝났습니다.");
        List<Map<String, Object>> blocks = (List<Map<String, Object>>) pages.get(0).get("blocks");
        assertThat((List<Map<String, Object>>) blocks.get(0).get("items")).satisfiesExactly(
                k -> assertThat(k).containsEntry("text", "7,954").containsEntry("unit", "종"), k -> assertThat(k).containsEntry("text", "19.8%").doesNotContainKey("unit"));
        assertThat((List<String>) blocks.get(1).get("items")).containsExactly("가장 많은 곳은 MES(6,287종)입니다.");
        assertThat((List<Object>) doc.get("datasets")).hasSize(2);
        assertThat(((List<Map<String, Object>>) doc.get("datasets")).get(0).get("columns")).as("세는 방법은 문서에 싣지 않는다")
                .isEqualTo(List.of(Map.of("key", "ALL_CNT", "label", "전체", "fmt", "int"), Map.of("key", "DONE_PCT", "label", "진행률", "fmt", "pct")));
        DocData sourced = data(6287, 1464);
        sourced.sources(List.of("자료: 맞춤 레포트 「컬럼」"));
        assertThat((List<String>) DocBuilder.build(plan, sourced, "x", "x", List.of()).get("notes")).as("쓴 자료는 서버가 맨 앞에 적는다").containsExactly("자료: 맞춤 레포트 「컬럼」", "묶음으로 셉니다.");
        assertThat((List<String>) DocBuilder.build(DocPlan.parse(PLAN.replace("묶음으로 셉니다.", "묶음으로 셉니다. 기간은 2026-11-01~2026-11-30입니다.")), data(6287, 1464), "x", "x", List.of()).get("notes")).as("AI 가 적은 기간은 뺀다").containsExactly("묶음으로 셉니다.");
        assertThat(DocBuilder.facts(plan, data(1, 1))).containsExactly(new Fact("kpi1", "전체", "7,954종"), new Fact("kpi2", "진행률", "19.8%"));
    }

    @Test
    @DisplayName("글에 자료의 숫자나 코드를 직접 쓰면 알리고 뺀다. 순번·기간·사용자가 말한 숫자는 둔다")
    void texts() {
        assertThat(DocLint.textProblem("최근 1개월 동안 1위 부서와 1인당 횟수입니다.", Set.of())).isNull();
        assertThat(DocLint.textProblem("전체 7,954종입니다.", Set.of())).contains("숫자");
        assertThat(DocLint.textProblem("상위 10개 부서입니다.", Set.of("10"))).isNull();
        assertThat(DocLint.textProblem("상태가 TERM_WAIT 인 컬럼입니다.", Set.of())).contains("코드");
        assertThat(DocLint.textProblem("분해 전(NEW)은 먼저 합니다. 완료(SPLIT)", Set.of())).contains("코드");
        assertThat(DocLint.textProblem("완료율은 RULED·MIGRATED 기준입니다.", Set.of())).contains("코드");
        assertThat(DocLint.textProblem("DMES 와 HTML, PPT 이야기입니다.", Set.of())).isNull();
        DocPlan plan = DocPlan.parse(PLAN.replace("묶음으로 셉니다.", "TB_MDM_SYSTEM 기준입니다.").replace("둘째는", "99건이고 둘째는"));
        DocPlan clean = DocLint.clean(plan, null, Set.of(), "");
        assertThat(clean.notes()).isEmpty();
        assertThat(clean.pages().get(0).blocks().get(1).texts()).hasSize(1);
    }

    @Test
    @DisplayName("코드 울타리·앞뒤 말·겹친 괄호가 붙은 JSON 도 읽는다")
    void object() {
        assertThat(DocAuthor.object("답입니다\n```json\n{\"a\":1}\n```").path("a").asInt()).isEqualTo(1);
        assertThat(DocAuthor.object("{{\"a\":1}").path("a").asInt()).isEqualTo(1);
        assertThat(DocAuthor.object("없음")).isNull();
    }

    @Test
    @DisplayName("쪽을 고칠 때 고친 쪽만 와도 나머지 쪽은 남고, 쓰지 않게 된 조회는 버린다")
    void mergePages() {
        DocPlan one = DocPlan.parse(DocPlan.merge(PLAN, "{\"pages\":[{\"title\":\"시스템별\",\"blocks\":[{\"type\":\"text\",\"items\":[\"{{total.ALL_CNT}}종입니다.\"]}]}]}"));
        assertThat(one.pages()).extracting(DocPlan.Page::title).containsExactly("요약", "시스템별");
        assertThat(one.pages().get(1).blocks()).singleElement().satisfies(b -> assertThat(b.type()).isEqualTo("text"));
        String extra = "{\"queries\":[{\"id\":\"old\",\"title\":\"안 씀\",\"source\":\"report/COLS\",\"columns\":[{\"key\":\"N1\",\"agg\":\"count\"}]}]}";
        assertThat(DocPlan.parse(DocPlan.merge(PLAN, extra)).queries()).extracting(DocPlan.Query::id).containsExactly("total", "by_sys");
    }

    @Test
    @DisplayName("조사는 값의 끝소리에 맞춘다")
    void particles() {
        assertThat(data(1, 1).fill("{{by_sys[0].SYS_NM}}은 {{total.ALL_CNT}}이 되고 {{by_sys[1].SYS_NM}}으로 갑니다.")).isEqualTo("MES는 7,954가 되고 APS로 갑니다.");
        assertThat(DocData.particle("서울", "으로")).isEqualTo("로");
        assertThat(DocData.particle("4.8%", "으로")).isEqualTo("로");
        assertThat(DocData.particle("4.8%", "을")).isEqualTo("를");
        assertThat(DocData.particle("생산팀", "가")).isEqualTo("이");
        assertThat(DocData.particle("ERP(신)", "을")).isEqualTo("을");
    }

    @Test
    @DisplayName("여러 행 조회의 첫 값을 전체라고 쓰거나, 다른 구분의 값을 쓰거나, 같은 값인데 하나만 꼽거나, 0건을 하라고 권하면 막는다")
    void wrongRow() {
        DocData d = data(6287, 1464);
        assertThat(d.problem("{{by_sys.COL_CNT}}")).contains("행이 여러 개");
        assertThat(d.problem("APS 는 {{by_sys[0].COL_CNT}}종입니다.")).contains("글에 적은 구분의 값이 아닙니다");
        assertThat(d.problem("APS 다음은 {{by_sys[0].SYS_NM}}({{by_sys[0].COL_CNT}}종)입니다.")).isNull();
        assertThat(data(5, 5).problem("가장 많은 곳은 {{by_sys[0].SYS_NM}}({{by_sys[0].COL_CNT}}종)입니다.")).contains("같은 값");
        assertThat(data(0, 5).fillFit("먼저 {{by_sys[0].COL_CNT}}종을 처리합니다.")).isNull();
        assertThat(d.fillFit("{{by_sys[0].SYS_NM}} 의 남은 일을 먼저 처리합니다.")).isNull();
        assertThat(d.fillFit("{{by_sys[0].SYS_NM}} 의 {{by_sys[0].COL_CNT}}종을 먼저 처리합니다.")).isEqualTo("MES 의 6,287종을 먼저 처리합니다.");
        assertThat(data(0, 5).fillFit("남은 것은 {{by_sys[0].COL_CNT}}종입니다.")).isEqualTo("남은 것은 0종입니다.");
    }

    private static List<String> lint(String plan, DocData data, String said) {
        return DocLint.problems(DocPlan.parse(plan), data, Set.of(), said);
    }

    @Test
    @DisplayName("점검 — 단위가 섞인 차트, 모두 0 인 차트, 빠진 구분이 있는 구성비, 직접 쓴 이름, 값 없는 요점을 찾아낸다")
    void lint() {
        String good = PLAN.replace("{\"title\":\"시스템별\",\"blocks\"", "{\"title\":\"시스템별\",\"lead\":\"{{by_sys[0].SYS_NM}} 이 {{by_sys[0].COL_CNT}}종입니다.\",\"blocks\"").replace(",\"둘째는 {{by_sys[5].SYS_NM}}입니다.\"", "");
        assertThat(lint(good, data(6287, 1464), "")).isEmpty();
        assertThat(lint(good, data(0, 0), "")).anySatisfy(p -> assertThat(p).contains("값이 모두 0"));
        String pie = good.replace("\"chart\":\"hbar\"", "\"chart\":\"doughnut\"");
        assertThat(lint(pie, data(6287, 1464), "")).isEmpty();
        assertThat(lint(pie.replace("\"sort\":", "\"limit\":2,\"sort\":"), data(6287, 1464), "")).singleElement().asString().contains("전체가 아닙니다");
        assertThat(lint(pie.replace("\"sort\":", "\"limit\":2,\"rest\":true,\"sort\":"), data(6287, 1464), "")).isEmpty();
        DocData mixed = data(6287, 1464);
        mixed.put(new DocData.Table(DocPlan.parse(good).query("by_sys"), mixed.table("by_sys").rows(), false, Set.of("COL_CNT")));
        assertThat(lint(good, mixed, "")).singleElement().asString().contains("단위가 다른 수량이 함께 있어");
        assertThat(DocBuilder.build(DocPlan.parse(good), mixed, "x", "x", List.of()).toString()).as("단위가 섞인 차트는 그리지 않는다").doesNotContain("type=chart").contains("type=table");
        String named = good.replace("가장 많은 곳은", "APS 와 달리 가장 많은 곳은");
        assertThat(lint(named, data(6287, 1464), "")).anySatisfy(p -> assertThat(p).contains("이름을 직접 썼습니다"));
        assertThat(lint(named, data(6287, 1464), "APS 와 비교해줘")).isEmpty();
        String hollow = good.replace("\"pages\":[", "\"pages\":[{\"title\":\"시사점\",\"blocks\":[{\"type\":\"text\",\"items\":[\"표를 함께 봅니다.\"]}]},");
        assertThat(DocLint.clean(DocPlan.parse(hollow), data(6287, 1464), Set.of(), "").pages()).as("숫자 없는 글만 있는 쪽은 뺀다").extracting(DocPlan.Page::title).containsExactly("요약", "시스템별");
        assertThat(DocLint.clean(DocPlan.parse(named), data(6287, 1464), Set.of(), "").pages().get(0).blocks()).extracting(DocPlan.Block::type).containsExactly("kpi");
        assertThat(lint(good.replace("{{by_sys[0].SYS_NM}} 이 {{by_sys[0].COL_CNT}}종입니다.", "시스템별로 살펴봅니다."), data(6287, 1464), "")).singleElement().asString().contains("값이 없는 설명");
        assertThat(lint(good.replace("\"value\":\"{{total.ALL_CNT}}\"", "\"value\":\"{{by_sys[0].COL_CNT}}\""), data(6287, 1464), "")).singleElement().asString().contains("전체라고 적었습니다");
    }

    @Test
    @DisplayName("묶는 기준이 다른 두 조회의 행을 한 문장에 섞으면 알리고 뺀다. 이름에 붙은 단위와 값이 든 참고 문장도 뺀다")
    void blended() {
        String wrong = "1순위: {{by_sys[0].SYS_NM}}의 {{by_type[0].TYPE_NM}} 내역을 먼저 확인합니다. 해당 구분 건수는 {{by_type[0].TYPE_CNT}}건입니다.";
        String right = "전체 {{total.ALL_CNT}}종 가운데 {{by_sys[0].SYS_NM}}이 {{by_sys[0].COL_CNT}}종입니다.";
        String json = PLAN.replace("\"둘째는 {{by_sys[5].SYS_NM}}입니다.\"", "\"" + wrong + "\",\"" + right + "\"")
                .replace("\"queries\":[", "\"queries\":[{\"id\":\"by_type\",\"title\":\"구분별\",\"source\":\"report/COLS\",\"columns\":[{\"key\":\"TYPE_NM\",\"label\":\"구분\",\"fmt\":\"text\"},{\"key\":\"TYPE_CNT\",\"label\":\"건수\",\"fmt\":\"int\",\"agg\":\"count\"}]},")
                .replace("{\"label\":\"진행률\"", "{\"label\":\"최다 구분\",\"value\":\"{{by_type[0].TYPE_NM}}\",\"unit\":\"원\",\"note\":\"{{by_sys[0].SYS_NM}}\"},{\"label\":\"진행률\"")
                .replace("묶음으로 셉니다.", "샘플 자료로 만든 보고서입니다. 행이 {{total.ALL_CNT}}건이므로 값이 비어 있을 수 있습니다.");
        DocPlan plan = DocPlan.parse(json);
        DocData d = data(6287, 1464);
        d.put(new DocData.Table(plan.query("by_type"), List.of(row("TYPE_NM", "일반", "TYPE_CNT", 113), row("TYPE_NM", "폐기", "TYPE_CNT", 21)), false));
        assertThat(DocLint.problems(plan, d, Set.of(), "")).filteredOn(p -> p.contains("묶는 기준이 다른")).hasSize(2).anySatisfy(p -> assertThat(p).startsWith("「1순위"));
        DocPlan clean = DocLint.clean(plan, d, Set.of(), "");
        assertThat(clean.pages().get(0).blocks().get(1).texts()).contains(right).doesNotContain(wrong);
        assertThat(clean.pages().get(0).blocks().get(0).kpis().get(1)).isEqualTo(new DocPlan.Kpi("최다 구분", "{{by_type[0].TYPE_NM}}", null, null));
        assertThat(clean.pages().get(0).blocks().get(0).kpis().get(0).unit()).isEqualTo("종");
        assertThat(clean.notes()).containsExactly("샘플 자료로 만든 보고서입니다.");
    }

    @Test
    @SuppressWarnings("unchecked")
    @DisplayName("자료가 없는 차트는 문서에서 뺀다")
    void emptyChart() {
        DocData d = data(1, 1);
        d.put(new DocData.Table(DocPlan.parse(PLAN).query("by_sys"), List.of(), false));
        List<Map<String, Object>> pages = (List<Map<String, Object>>) DocBuilder.build(DocPlan.parse(PLAN), d, "x", "x", List.of()).get("pages");
        assertThat((List<Map<String, Object>>) pages.get(1).get("blocks")).extracting(b -> b.get("type")).containsExactly("table");
    }

    @Test
    @DisplayName("점검 — 가장 큰 구분이 첫 쪽에 없거나, 0 만 있는 표와 점이 모자란 추이를 찾는다")
    @SuppressWarnings("unchecked")
    void lintShape() {
        String base = PLAN.replace("{\"title\":\"시스템별\",\"blocks\"", "{\"title\":\"시스템별\",\"lead\":\"{{by_sys[0].SYS_NM}} 이 {{by_sys[0].COL_CNT}}종입니다.\",\"blocks\"").replace(",\"둘째는 {{by_sys[5].SYS_NM}}입니다.\"", "");
        String hidden = base.replace("가장 많은 곳은 {{by_sys[0].SYS_NM}}({{by_sys[0].COL_CNT}}종)입니다.", "진행률은 {{total.DONE_PCT}}입니다.");
        assertThat(lint(hidden, data(6000, 1954), "")).singleElement().asString().contains("첫 쪽에 없습니다");
        assertThat(lint(hidden, data(6287, 1464), "")).isEmpty();
        assertThat(lint(base.replace("\"chart\":\"hbar\"", "\"chart\":\"line\""), data(6287, 1464), "")).singleElement().asString().contains("시점이 셋보다");
        assertThat(lint(base, data(0, 0), "")).anySatisfy(p -> assertThat(p).contains("표 「표」 의 수치가 모두 0"));
        assertThat(data(0, 5).fillFit("{{by_sys[0].COL_CNT}}종으로 가장 많은 처리 대상입니다.")).isNull();
        Map<String, Object> doc = DocBuilder.build(DocPlan.parse(base), data(0, 0), "x", "x", List.of());
        assertThat((List<Map<String, Object>>) doc.get("pages")).extracting(p -> p.get("title")).contains("요약");
        assertThat(doc.toString()).doesNotContain("type=chart").doesNotContain("type=table");
    }
}
