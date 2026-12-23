package com.dongkuk.dmes.mcm.job.server;

import java.util.List;

/** 모듈 앱에 서비스가 있는지 묻는다. */
public interface JobServiceProbe {

    enum State { FOUND, NOT_FOUND, /** 모듈이 답하지 않아 모른다. 없는 것과 구분해 알린다. */ UNKNOWN }

    /** @param actions 서비스의 동작 이름. 비어 있으면 알 수 없다. */
    record Found(State state, List<String> actions) {}

    Found probe(String moduleCd, String serviceId);
}
