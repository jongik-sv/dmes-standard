package com.dongkuk.dmes.mcm.ai.agent.doc;

import com.dongkuk.dmes.mcm.common.code.MasterCodeLookup;
import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.userq.dto.UserQueryRequest;
import com.dongkuk.dmes.mcm.userq.service.UserQueryService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * 보고서 자료의 유일한 통로 — 지금 사용자에게 할당된 맞춤 레포트를, 사용자가 조회 화면에서 누른 것과 같은 서비스({@link UserQueryService#run})로 조회한다.
 * 할당·사용 여부·조회 조건 검사와 {@code :userId}·{@code :deptCd} 는 그 서비스가 본다. AI 가 쓴 조회문은 어디에서도 실행하지 않는다.
 */
public class DocSources {

    static final String REPORT = "report/";
    /** 한 번 구성하거나 실행할 때 실제로 조회하는 횟수. 맞춤 레포트 조회는 한 사람이 1분에 20번까지다. */
    static final int MAX_FETCH = 12;
    private static final Logger log = LoggerFactory.getLogger(DocSources.class);
    private static final ObjectMapper JSON = new ObjectMapper();

    /** 목록 한 줄. */
    record Head(String id, String name, String description) {}

    /** 조회한 자료. 행의 키는 대문자 열 이름이고, 코드 열은 이름으로 바꿔 두었다. @param conditions 실제로 쓴 조회 조건 */
    record Fetched(DocSource source, List<DocSource.Field> fields, List<Map<String, Object>> rows, String conditions) {}

    private final UserQueryService reports;
    private final MasterCodeLookup codes;

    /** @param codes 코드 열의 이름을 찾는 곳. 없으면 코드 값을 그대로 쓴다 */
    public DocSources(UserQueryService reports, MasterCodeLookup codes) {
        this.reports = reports;
        this.codes = codes;
    }

    /** 구성이 쓰는 맞춤 레포트 ID. 권한을 볼 때 쓴다. */
    public static Set<String> reportIds(DocPlan plan) {
        Set<String> out = new LinkedHashSet<>();
        for (DocPlan.Query q : plan.queries()) out.add(q.source().substring(REPORT.length()));
        return out;
    }

    /** 지금 사용자가 쓸 수 있는 조회. */
    @SuppressWarnings("unchecked")
    List<Head> mine() {
        List<Head> out = new ArrayList<>();
        for (Map<String, Object> r : (List<Map<String, Object>>) reports.myList(new UserQueryRequest()).get("rows")) {
            out.add(new Head(REPORT + r.get("queryId"), text(r.get("queryNm")), text(r.get("queryDesc"))));
        }
        return out;
    }

    /** 한 번의 구성·실행 동안 쓰는 자료 — 같은 조회를 같은 조건으로 다시 부르지 않는다. */
    Session open(LocalDate today) {
        return new Session(today);
    }

    final class Session {
        private final LocalDate today;
        private final Map<String, DocSource> sources = new HashMap<>();
        private final Map<String, Object> fetched = new LinkedHashMap<>();

        private Session(LocalDate today) {
            this.today = today;
        }

        LocalDate today() {
            return today;
        }

        DocSource source(String id) {
            return sources.computeIfAbsent(id, DocSources.this::load);
        }

        /** 이 조건으로 조회한 자료. 최대 행 수를 넘은 자료로는 합계를 낼 수 없으므로 거절한다. */
        Fetched fetch(String sourceId, Map<String, List<String>> given) {
            DocSource source = source(sourceId);
            Map<String, Object> values = source.resolve(given, today);
            String key = sourceId + values;
            Object seen = fetched.get(key);
            if (seen == null) {
                if (fetched.size() >= MAX_FETCH) throw DocPivot.invalid("조회 조건을 너무 여러 가지로 나눴습니다. 같은 조건으로 한 번 조회하고 where 로 나누세요");
                try {
                    seen = run(source, values);
                } catch (BusinessException e) {
                    seen = e;
                }
                fetched.put(key, seen);
            }
            if (seen instanceof BusinessException e) throw e;
            return (Fetched) seen;
        }

        /** 쓴 자료마다 한 줄 — 같은 조건으로 화면에서 조회해 건수와 합계를 견주어 볼 수 있게. */
        List<String> lines() {
            List<String> out = new ArrayList<>();
            for (Object o : fetched.values()) {
                if (!(o instanceof Fetched f)) continue;
                List<String> totals = DocPivot.totals(f);
                out.add("자료: 맞춤 레포트 「" + f.source().name() + "」 · 조회 조건 " + f.conditions() + " · " + String.format("%,d", f.rows().size()) + "행"
                        + (totals.isEmpty() ? "" : " · " + String.join(", ", totals)));
            }
            return out;
        }

        private Fetched run(DocSource source, Map<String, Object> values) {
            UserQueryRequest req = request(source.id());
            req.setParamsJson(json(values));
            Map<String, Object> out = reports.run(req);
            String conditions = source.conditions(values, today);
            if (Boolean.TRUE.equals(out.get("truncated"))) {
                throw DocPivot.invalid("「" + source.name() + "」 의 결과가 최대 " + out.get("maxRowCnt") + "행을 넘어 합계를 낼 수 없습니다(조건: " + conditions
                        + "). 조회 조건을 좁히거나 IT 담당자에게 최대 행 수를 늘려 달라고 요청하세요");
            }
            Set<String> columns = new LinkedHashSet<>();
            for (Object c : (Collection<?>) out.get("columns")) columns.add(DocSource.upper(String.valueOf(c)));
            List<DocSource.Field> fields = source.fieldsOf(columns);
            Map<String, Map<String, String>> names = new HashMap<>();
            for (DocSource.Field f : fields) if (f.codeGroup() != null && codes != null) names.put(f.key(), names(f.codeGroup()));
            List<Map<String, Object>> rows = new ArrayList<>();
            for (Object raw : (Collection<?>) out.get("rows")) {
                Map<String, Object> upper = new HashMap<>();
                ((Map<?, ?>) raw).forEach((k, v) -> upper.put(DocSource.upper(String.valueOf(k)), v));
                Map<String, Object> row = new LinkedHashMap<>();
                for (DocSource.Field f : fields) {
                    Object v = upper.get(f.key());
                    Map<String, String> name = names.get(f.key());
                    row.put(f.key(), name == null || v == null ? v : name.getOrDefault(String.valueOf(v), String.valueOf(v)));
                }
                rows.add(row);
            }
            return new Fetched(source, fields, rows, conditions);
        }
    }

    /** 이름을 못 받으면 멈춘다 — 이름으로 거른 조건이 0건이 되어 틀린 보고서가 나온다. */
    private Map<String, String> names(String group) {
        try {
            return codes.names(group);
        } catch (RuntimeException e) {
            log.warn("[aiAgent] 코드 이름 조회 실패 code={}", group, e);
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, "코드 이름을 조회하지 못했습니다. 잠시 뒤 다시 시도하세요");
        }
    }

    @SuppressWarnings("unchecked")
    private DocSource load(String id) {
        Map<String, Object> def = reports.getDef(request(id));
        List<DocSource.Param> params = new ArrayList<>();
        for (Map<String, Object> p : (List<Map<String, Object>>) def.get("params")) {
            Map<String, String> options = new LinkedHashMap<>();
            for (Map<String, Object> o : (List<Map<String, Object>>) p.get("options")) options.put(text(o.get("value")), o.get("label") == null ? text(o.get("value")) : text(o.get("label")));
            if (p.get("codeGroup") != null && codes != null) options.putAll(names(text(p.get("codeGroup"))));
            params.add(new DocSource.Param(text(p.get("name")), p.get("label") == null ? text(p.get("name")) : text(p.get("label")), text(p.get("type")), Boolean.TRUE.equals(p.get("required")),
                    (String) p.get("default"), (String) p.get("toName"), (String) p.get("toDefault"), (Integer) p.get("maxSpanDays"), options));
        }
        List<DocSource.Field> fields = new ArrayList<>();
        for (Map<String, Object> c : (List<Map<String, Object>>) def.get("columns")) {
            String field = text(c.get("field"));
            if (!field.isEmpty()) fields.add(new DocSource.Field(DocSource.upper(field), text(c.get("header")).isEmpty() ? field : text(c.get("header")), (String) c.get("codeGroup"), Boolean.TRUE.equals(c.get("sum"))));
        }
        return new DocSource(id, text(def.get("queryNm")), text(def.get("queryDesc")), params, fields);
    }

    private static UserQueryRequest request(String sourceId) {
        if (!sourceId.startsWith(REPORT)) throw DocPivot.invalid("쓸 수 없는 자료입니다: " + sourceId);
        UserQueryRequest r = new UserQueryRequest();
        r.setQueryId(sourceId.substring(REPORT.length()));
        return r;
    }

    private static String text(Object v) {
        return v == null ? "" : String.valueOf(v).replaceAll("\\s+", " ").strip();
    }

    private static String json(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("JSON 으로 바꾸지 못했습니다", e);
        }
    }
}
