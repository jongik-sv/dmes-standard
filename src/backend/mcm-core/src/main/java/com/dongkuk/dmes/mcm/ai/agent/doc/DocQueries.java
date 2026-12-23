package com.dongkuk.dmes.mcm.ai.agent.doc;

import com.dongkuk.dmes.mcm.job.def.CronSpec;
import java.time.LocalDate;

/** 구성의 조회 — 검증된 조회를 {@link DocSources} 로 부르고, 받은 행을 {@link DocPivot} 으로 묶는다. */
public class DocQueries {

    private final DocSources sources;

    public DocQueries(DocSources sources) {
        this.sources = sources;
    }

    DocSources sources() {
        return sources;
    }

    DocSources.Session open() {
        return sources.open(LocalDate.now(CronSpec.ZONE));
    }

    DocData.Table table(DocPlan.Query q, DocSources.Session session) {
        return DocPivot.table(q, session.fetch(q.source(), q.params()), session.today());
    }

    /** 예약 실행. 지금 사용자(담당자)에게 할당된 조회만 된다. */
    DocData run(DocPlan plan) {
        DocSources.Session session = open();
        DocData data = new DocData();
        for (DocPlan.Query q : plan.queries()) data.put(table(q, session));
        data.sources(session.lines());
        return data;
    }
}
