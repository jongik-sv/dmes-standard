package com.dongkuk.dmes.mcm.ai.agent.report;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * 보고서 양식(설계 2026-12-23-ai-scheduled-tasks §6.1). 양식이 등록된 맞춤 레포트만 예약할 수 있다.
 * 숫자는 {@link #facts} 가 계산하고 AI 는 문장만 쓴다.
 */
public interface AgentReport {

    /** 양식 ID(영문·숫자, 40자까지). */
    String id();

    String name();

    /** 보고서에 무엇이 나오는지 한 줄. 등록 창·확인 카드·AI 도우미가 그대로 보인다 — 이름만으로는 원하던 보고서인지 알 수 없다. */
    String description();

    /** 조회하는 맞춤 레포트의 QUERY_ID. */
    String queryId();

    /** 조회할 날짜. 첫 날짜가 대상일이고 결과의 표에는 대상일 자료만 넣는다. */
    default List<LocalDate> dates(LocalDate baseDate) {
        return List.of(baseDate, baseDate.minusDays(1));
    }

    /** 그 날짜를 조회하는 조건 값(이름 → 글자 또는 글자 목록). */
    Map<String, Object> params(LocalDate date);

    /** 대상일 자료가 마감됐는지. 아니면 뒤에 다시 확인한다. */
    default boolean ready(LocalDate baseDate, ReportRows rows) {
        return !rows.of(baseDate).isEmpty();
    }

    /** 보고서에 쓸 값. 키는 겹치지 않아야 한다. */
    List<Fact> facts(LocalDate baseDate, ReportRows rows);

    /** 보고서 맨 위에 크게 보일 값의 키. */
    List<String> headline();
}
