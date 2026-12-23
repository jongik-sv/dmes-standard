package com.dongkuk.dmes.mdm.dma.lgcColMng.infer;

import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcCandRules;
import java.util.List;
import java.util.Map;

/**
 * 낱말 하나의 유추 입력(설계 §9.3). 읽기 트랜잭션에서 모으고, LLM 호출에는 이 값만 쓴다(연결을 쥐지 않는다).
 *
 * @param candId        용어 대상 ID
 * @param word          낱말
 * @param descriptions  걸린 설명(다듬은 설명, 없으면 원문) 최대 5개
 * @param columnNames   걸린 기존 컬럼명(약어 단서 원본) 최대 10개
 * @param abbrHints     설명 안 낱말 자리에 놓인 기존 컬럼명 조각(약어 단서, 자리 맞춤), 많이 나온 순 최대 5개
 * @param kure          KURE 후보 5개 {@code {termId, termName, abbr, score}}
 * @param sameAbbrTerms 사전에서 약어 단서와 같은 약어를 쓰는 용어 {@code {termId, termName, abbr, engName}}
 * @param refs          참고 사전 항목(같은 단어·유의어) {@code {srcName, word, engName, abbr, category, synonyms}} — 참고만
 * @param hint          담당자 힌트({@code TB_MDM_TERM_CAND.HINT}) — 비면 null. 모델 추측보다 앞서지만 자료다(지시 아님)
 * @param examples      걸린 예 {@code {description, columnName, tables[]}} — 설명·기존 컬럼명 쌍마다 사용 테이블 최대 3개, 예 최대 5개
 *                      (테이블 이름이 뜻의 단서다, 예 TB_M47_WK_INST_CCL)
 * @param pieces        엔진이 사전 최장 일치로 자른 조각 {@code {piece, known, termName?, abbr?}} — 낱말 안에 사전 용어가 들어 있을 때만
 *                      (2개 이상, 붙여 쓴 덩어리 나누기 단서). 없으면 빈 목록
 * @param abbrHintsUncertain 자리를 못 맞춘 남은 조각(자리 불확실, 다른 낱말 것일 수 있음) — {@code abbrHints} 가 비었을 때만. 없으면 빈 목록
 * @param compound      담당자가 조치를 합성어로 정했을 때 서버가 나눈 구성 용어. 정하지 않았으면 null, 못 나눴으면 빈 목록
 */
public record LgcInferInput(long candId, String word, List<String> descriptions, List<String> columnNames,
                            List<String> abbrHints, List<Map<String, Object>> kure, List<Map<String, Object>> sameAbbrTerms,
                            List<Map<String, Object>> refs, String hint, List<Map<String, Object>> examples,
                            List<Map<String, Object>> pieces, List<String> abbrHintsUncertain,
                            List<LgcCandRules.CompoundPart> compound) {

    public LgcInferInput {
        descriptions = descriptions == null ? List.of() : List.copyOf(descriptions);
        columnNames = columnNames == null ? List.of() : List.copyOf(columnNames);
        abbrHints = abbrHints == null ? List.of() : List.copyOf(abbrHints);
        kure = kure == null ? List.of() : List.copyOf(kure);
        sameAbbrTerms = sameAbbrTerms == null ? List.of() : List.copyOf(sameAbbrTerms);
        refs = refs == null ? List.of() : List.copyOf(refs);
        hint = hint == null || hint.isBlank() ? null : hint.strip();
        examples = examples == null ? List.of() : List.copyOf(examples);
        pieces = pieces == null ? List.of() : List.copyOf(pieces);
        abbrHintsUncertain = abbrHintsUncertain == null ? List.of() : List.copyOf(abbrHintsUncertain);
    }

    /** 조치를 정하지 않은 입력. */
    public LgcInferInput(long candId, String word, List<String> descriptions, List<String> columnNames, List<String> abbrHints,
                         List<Map<String, Object>> kure, List<Map<String, Object>> sameAbbrTerms, List<Map<String, Object>> refs,
                         String hint, List<Map<String, Object>> examples, List<Map<String, Object>> pieces, List<String> abbrHintsUncertain) {
        this(candId, word, descriptions, columnNames, abbrHints, kure, sameAbbrTerms, refs, hint, examples, pieces, abbrHintsUncertain, null);
    }

    /** 자리 불확실 조각 없는 입력. */
    public LgcInferInput(long candId, String word, List<String> descriptions, List<String> columnNames, List<String> abbrHints,
                         List<Map<String, Object>> kure, List<Map<String, Object>> sameAbbrTerms, List<Map<String, Object>> refs,
                         String hint, List<Map<String, Object>> examples, List<Map<String, Object>> pieces) {
        this(candId, word, descriptions, columnNames, abbrHints, kure, sameAbbrTerms, refs, hint, examples, pieces, null);
    }

    /** 조각 단서 없는 입력. */
    public LgcInferInput(long candId, String word, List<String> descriptions, List<String> columnNames, List<String> abbrHints,
                         List<Map<String, Object>> kure, List<Map<String, Object>> sameAbbrTerms, List<Map<String, Object>> refs,
                         String hint, List<Map<String, Object>> examples) {
        this(candId, word, descriptions, columnNames, abbrHints, kure, sameAbbrTerms, refs, hint, examples, null);
    }

    /** 걸린 예 없는 입력. */
    public LgcInferInput(long candId, String word, List<String> descriptions, List<String> columnNames, List<String> abbrHints,
                         List<Map<String, Object>> kure, List<Map<String, Object>> sameAbbrTerms, List<Map<String, Object>> refs,
                         String hint) {
        this(candId, word, descriptions, columnNames, abbrHints, kure, sameAbbrTerms, refs, hint, null);
    }

    /** 힌트 없는 입력. */
    public LgcInferInput(long candId, String word, List<String> descriptions, List<String> columnNames, List<String> abbrHints,
                         List<Map<String, Object>> kure, List<Map<String, Object>> sameAbbrTerms, List<Map<String, Object>> refs) {
        this(candId, word, descriptions, columnNames, abbrHints, kure, sameAbbrTerms, refs, null, null);
    }

    /** 낱말만 있는 입력(시험용). */
    public static LgcInferInput of(long candId, String word) {
        return new LgcInferInput(candId, word, null, null, null, null, null, null, null, null);
    }

    /** 이 입력에 힌트를 붙인 사본. */
    public LgcInferInput withHint(String h) {
        return new LgcInferInput(candId, word, descriptions, columnNames, abbrHints, kure, sameAbbrTerms, refs, h, examples, pieces,
                abbrHintsUncertain, compound);
    }

    /** 담당자가 조치를 합성어로 정한 사본. {@code parts} = 서버가 나눈 구성 용어(못 나눴으면 빈 목록). */
    public LgcInferInput withCompound(List<LgcCandRules.CompoundPart> parts) {
        return new LgcInferInput(candId, word, descriptions, columnNames, abbrHints, kure, sameAbbrTerms, refs, hint, examples, pieces,
                abbrHintsUncertain, parts == null ? List.of() : List.copyOf(parts));
    }
}
