package com.dongkuk.dmes.mcm.ai.agent.doc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 검증된 조회의 행을 거르고 묶고 세는 규칙. DB 와 AI 를 쓰지 않는다. */
class DocPivotTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 23);
    private static final DocSource SOURCE = new DocSource("report/USE", "소모 실적", "", List.of(
            new DocSource.Param("fromDt", "소모일", "daterange", true, "monthStart", "toDt", "today", 366, Map.of()),
            new DocSource.Param("tp", "소모 구분", "multi", false, null, null, null, null, new LinkedHashMap<>(Map.of("D", "폐기소모")))), List.of(
            field("USE_DD", "소모일", false), field("TP", "소모 구분", false), field("ITEM", "품목", false), field("QTY", "소모 수량", true), field("UNT", "단위", false), field("AMT", "소모 금액", true)));

    private static DocSource.Field field(String key, String label, boolean sum) {
        return new DocSource.Field(key, label, null, sum);
    }

    private static final DocSources.Fetched DATA = new DocSources.Fetched(SOURCE, SOURCE.fields(), rows(
            "2026-11-03T00:00:00", "일반소모", "도료", 10, "KG", 100, "2026-11-03T08:30:00", "폐기소모", "도료", 5, "KG", 50, "2026-11-20T00:00:00", "일반소모", "필름", 300, "M", 600,
            "2026-12-01T00:00:00", "일반소모", "용제", 7, "KG", 40, "2026-12-02T00:00:00", "반품소모", "필름", null, "M", 10), "");

    private static List<Map<String, Object>> rows(Object... v) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (int i = 0; i < v.length; i += 6) {
            Map<String, Object> r = new HashMap<>();
            for (int k = 0; k < 6; k++) r.put(SOURCE.fields().get(k).key(), v[i + k] instanceof Integer n ? new BigDecimal(n) : v[i + k]);
            out.add(r);
        }
        return out;
    }

    private static DocData.Table run(String query) {
        String plan = "{\"title\":\"t\",\"queries\":[{\"id\":\"q\",\"source\":\"report/USE\"," + query.replace('\'', '"') + "}],\"pages\":[{\"title\":\"p\",\"blocks\":[{\"type\":\"table\",\"query\":\"q\"}]}]}";
        DocPlan parsed = DocPlan.parse(plan);
        assertThat(DocPlan.parse(parsed.toJson())).as("저장한 글을 다시 읽어도 같다").isEqualTo(parsed);
        return DocPivot.table(parsed.queries().get(0), DATA, TODAY);
    }

    /** 행마다 값을 이어 붙인 글 — 「일반소모/3/740」. */
    private static List<String> lines(String query) {
        return run(query).rows().stream().map(r -> String.join("/", r.values().stream().map(v -> v instanceof BigDecimal b ? b.stripTrailingZeros().toPlainString() : String.valueOf(v)).toList())).toList();
    }

    @Test
    @DisplayName("묶고 세고 비율을 낸다. 비율의 전체는 잘라 낸 행까지 더한 값이고, 나머지는 「그 외」 한 행으로 묶는다")
    void group() {
        assertThat(lines("'columns':[{'key':'N1','agg':'count'},{'key':'A1','agg':'sum','of':'AMT'},{'key':'I1','agg':'distinct','of':'ITEM'},{'key':'X1','agg':'max','of':'USE_DD','fmt':'date'}]"))
                .containsExactly("5/800/3/2026-12-02");
        String by = "'columns':[{'key':'TP'},{'key':'N1','agg':'count'},{'key':'A1','agg':'sum','of':'AMT'},{'key':'P1','agg':'share','of':'A1'},{'key':'C1','agg':'cumshare','of':'A1'}],'sort':{'by':'A1','dir':'desc'}";
        assertThat(lines(by)).containsExactly("일반소모/3/740/92.5/92.5", "폐기소모/1/50/6.25/98.75", "반품소모/1/10/1.25/100");
        assertThat(lines("'columns':[{'key':'QTY'},{'key':'N1','agg':'count'}],'sort':{'by':'N1'},'where':[{'col':'TP','value':'반품소모'}]")).as("값이 없는 구분").containsExactly("(미입력)/1");
        assertThatThrownBy(() -> run("'columns':[{'key':'TP'},{'key':'V1','agg':'avg','of':'AMT'},{'key':'P1','agg':'share','of':'V1'}]")).isInstanceOfSatisfying(DocPlan.Invalid.class, e -> assertThat(e.problems()).singleElement().asString().contains("count 나 sum"));
        assertThat(lines(by + ",'limit':1")).containsExactly("일반소모/3/740/92.5/92.5");
        assertThat(lines(by + ",'limit':1,'rest':true")).containsExactly("일반소모/3/740/92.5/92.5", "그 외/2/60/7.5/100");
    }

    @Test
    @DisplayName("한 열만 거른 수와 비율·차이. 나눌 값이 0 이면 비운다")
    void compare() {
        assertThat(lines("'columns':[{'key':'ITEM'},{'key':'N1','agg':'count'},{'key':'D1','agg':'count','where':[{'col':'TP','op':'eq','value':'폐기소모'}]},{'key':'R1','agg':'ratio','of':'D1','by':'N1'},"
                + "{'key':'G1','agg':'diff','of':'N1','by':'D1'},{'key':'Z1','agg':'ratio','of':'N1','by':'D1','fmt':'dec1'}],'sort':{'by':'ITEM'}"))
                .containsExactly("도료/2/1/50/1/2", "용제/1/0/0/1/null", "필름/2/0/0/2/null");
    }

    @Test
    @DisplayName("날짜는 날 단위로 견주고 상대 날짜는 오늘로 푼다. 시간으로 묶으면 시간 순이다")
    void dates() {
        assertThat(lines("'where':[{'col':'USE_DD','op':'gte','value':'prevMonthStart'},{'col':'USE_DD','op':'lte','value':'prevMonthEnd'}],'columns':[{'key':'D1','from':'USE_DD','unit':'day'},{'key':'N1','agg':'count'}]"))
                .containsExactly("2026-11-03/2", "2026-11-20/1");
        assertThat(lines("'where':[{'col':'USE_DD','op':'in','value':'20261103'}],'columns':[{'key':'USE_DD'},{'key':'AMT','fmt':'int'}]")).as("센 열이 없으면 행을 그대로 보인다")
                .containsExactly("2026-11-03/100", "2026-11-03 08:30/50");
        assertThat(lines("'columns':[{'key':'M1','from':'USE_DD','unit':'month'},{'key':'A1','agg':'sum','of':'AMT'}]")).containsExactly("2026-11/750", "2026-12/50");
        assertThat(lines("'columns':[{'key':'W1','from':'USE_DD','unit':'week'},{'key':'N1','agg':'count'}],'limit':1")).containsExactly("2026-11-02/2");
        assertThatThrownBy(() -> run("'columns':[{'key':'M1','from':'TP','unit':'month'},{'key':'N1','agg':'count'}]")).hasMessageContaining("날짜가 아닌 열");
    }

    @Test
    @DisplayName("거르기 — 여러 값, 빼기, 크기, 포함, 빈 값")
    void where() {
        for (Map.Entry<String, String> e : Map.of("{'col':'TP','op':'in','value':['폐기소모','반품소모']}", "2", "{'col':'TP','op':'ne','value':'일반소모'}", "2", "{'col':'AMT','op':'gt','value':50}", "2",
                "{'col':'ITEM','op':'contains','value':'름'}", "2", "{'col':'QTY','op':'empty'}", "1", "{'col':'QTY','op':'notEmpty'}", "4", "{'col':'TP','value':'없음'}", "0").entrySet())
            assertThat(lines("'where':[" + e.getKey() + "],'columns':[{'key':'N1','agg':'count'}]")).as(e.getKey()).containsExactly(e.getValue());
    }

    @Test
    @DisplayName("단위가 다른 수량은 더하지 않고 비우며, 한 차트에 함께 그리지 못하게 표시한다. 단위로 묶으면 더하고, 금액은 늘 더한다")
    void units() {
        DocData.Table all = run("'columns':[{'key':'Q1','agg':'sum','of':'QTY'},{'key':'A1','agg':'sum','of':'AMT'}]");
        assertThat(all.rows().get(0)).containsEntry("Q1", null).containsEntry("A1", new BigDecimal(800));
        assertThat(all.mixed()).containsExactly("Q1");
        DocData.Table item = run("'columns':[{'key':'ITEM'},{'key':'UNT'},{'key':'Q1','agg':'sum','of':'QTY'}],'sort':{'by':'ITEM'}");
        assertThat(item.rows()).extracting(r -> r.get("Q1")).containsExactly(new BigDecimal(15), new BigDecimal(7), new BigDecimal(300));
        assertThat(item.mixed()).containsExactly("Q1");
        assertThat(run("'where':[{'col':'UNT','value':'KG'}],'columns':[{'key':'ITEM'},{'key':'Q1','agg':'sum','of':'QTY'}]").mixed()).isEmpty();
        assertThat(DocPivot.totals(DATA)).as("화면의 합계 줄과 견줄 값").containsExactly("소모 금액 합계 800");
    }

    @Test
    @DisplayName("자료에 없는 열, 숫자가 아닌 열의 합, 너무 많은 행을 알린다. 자료가 없으면 합계는 0 이다")
    void limits() {
        assertThatThrownBy(() -> run("'columns':[{'key':'PRICE'}]")).hasMessageContaining("없는 열입니다: PRICE").hasMessageContaining("USE_DD, TP, ITEM");
        assertThatThrownBy(() -> run("'columns':[{'key':'S1','agg':'sum','of':'ITEM'}]")).hasMessageContaining("더할 수 없습니다");
        assertThat(lines("'where':[{'col':'TP','value':'없음'}],'columns':[{'key':'N1','agg':'count'},{'key':'A1','agg':'sum','of':'AMT'},{'key':'V1','agg':'avg','of':'AMT'}]")).containsExactly("0/0/null");
        List<Map<String, Object>> many = new ArrayList<>();
        for (int i = 0; i < 250; i++) many.add(Map.of("ITEM", "I" + i));
        DocPlan plan = DocPlan.parse("{\"title\":\"t\",\"queries\":[{\"id\":\"q\",\"source\":\"report/USE\",\"columns\":[{\"key\":\"ITEM\"}]}],\"pages\":[{\"title\":\"p\",\"blocks\":[{\"type\":\"table\",\"query\":\"q\"}]}]}");
        DocData.Table t = DocPivot.table(plan.queries().get(0), new DocSources.Fetched(SOURCE, SOURCE.fields(), many, ""), TODAY);
        assertThat(t.rows()).hasSize(DocPivot.MAX_ROWS);
        assertThat(t.truncated()).isTrue();
    }

    @Test
    @DisplayName("조회 조건 — 상대 날짜는 날짜로, 표시 이름은 값으로 바꾸고, 쓴 조건을 읽을 수 있게 적는다. 없는 조건은 거절한다")
    void params() {
        Map<String, Object> v = SOURCE.resolve(Map.of("fromDt", List.of("prevMonthStart", "prevMonthEnd"), "tp", List.of("폐기소모")), TODAY);
        assertThat(v).containsOnly(Map.entry("fromDt", "2026-11-01"), Map.entry("toDt", "2026-11-30"), Map.entry("tp", List.of("D")));
        assertThat(SOURCE.conditions(v, TODAY)).isEqualTo("소모일 2026-11-01~2026-11-30, 소모 구분 폐기소모");
        assertThat(SOURCE.conditions(Map.of(), TODAY)).isEqualTo("소모일 2026-12-01~2026-12-23, 소모 구분 전체");
        assertThatThrownBy(() -> SOURCE.resolve(Map.of("dept", List.of("1")), TODAY)).hasMessageContaining("없는 조회 조건입니다: dept").hasMessageContaining("fromDt, toDt, tp");
        assertThat(SOURCE.describe(SOURCE.fields(), DocPivot.kinds(DATA))).contains("source: report/USE", "fromDt, toDt | 소모일 | 기간(시작, 끝) | 필수 | 기본값 monthStart~today | 최대 366일", "D=폐기소모", "AMT | 소모 금액 | 숫자", "USE_DD | 소모일 | 날짜", "TP | 소모 구분 | 글자, 값 3가지")
                .doesNotContain("일반소모").doesNotContain("도료");
    }
}
