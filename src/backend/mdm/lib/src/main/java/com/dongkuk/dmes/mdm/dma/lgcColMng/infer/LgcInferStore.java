package com.dongkuk.dmes.mdm.dma.lgcColMng.infer;

import com.dongkuk.dmes.mdm.contract.common.AuditStamp;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 유추 실행기의 DB 창구(설계 §9.2). 트랜잭션은 부르는 쪽({@link LgcInferService})이 {@code TransactionTemplate} 으로 짧게 연다.
 * 쓰기는 유추 전·유추됨 행만 고친다 — 그사이 사람이 확인·등록·반려한 대상은 덮지 않는다.
 */
public interface LgcInferStore {

    /** 유추 전({@code CAND_STAT='NEW'}) 대상 전체, ID 순. */
    List<Long> newCandIds();

    /** 주어진 ID 중 유추할 수 있는(유추 전·유추됨) 대상, ID 순. */
    List<Long> inferableIds(Collection<Long> candIds);

    /** 유추 입력(§9.3). 지금 유추할 수 없는 대상은 빠진다. */
    List<LgcInferInput> loadInputs(List<Long> candIds);

    /** 사전에 있는 용어 ID. */
    Set<Long> existingTermIds(Collection<Long> termIds);

    /** 대문자 약어 → 그 약어를 쓰는 용어 ID(ID 순). 없는 약어는 빠진다. */
    Map<String, List<Long>> termIdsByAbbr(Collection<String> abbrs);

    /** 유추 값 저장 — {@code AI_JSON}, 유추 전 → 유추됨, {@code INFER_ERR} 비움. 고친 행 수. */
    int saveResult(long candId, String aiJson, AuditStamp stamp);

    /** 유추 실패 사유만 저장 — 상태는 그대로. 고친 행 수. */
    int saveError(long candId, String error, AuditStamp stamp);
}
