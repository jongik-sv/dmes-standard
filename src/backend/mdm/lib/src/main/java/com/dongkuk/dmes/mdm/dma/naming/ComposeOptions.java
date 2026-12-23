package com.dongkuk.dmes.mdm.dma.naming;

import com.dongkuk.dmes.mdm.common.naming.NamingRules;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 정방향 분해의 이관 전용 선택(기존 컬럼 이관 설계 §7.2). {@link #NONE} 은 두 선택을 모두 끈 값이고,
 * {@link ColumnNameComposer#forward(String)} 는 이 값으로 분해한다. 컬럼 관리·ERD 편집·용어 관리는 이 값만 쓴다.
 *
 * <p><b>큰 덩어리 먼저</b>({@code bigChunkFirst}): 띄어 쓴 덩어리마다 덩어리 전체를 사전·추가 낱말에서 먼저 찾는다.
 * 덩어리를 쪼갠 조각이 모두 사전 용어·추가 낱말·숫자이면 쪼갠다. 한 조각이라도 미등록이면 쪼개지 않고 덩어리 전체를
 * 미등록 토큰 하나로 둔다. 숫자만 있는 미등록 조각(「색상코드3」의 3)은 덮지 못한 조각으로 보지 않는다. 그 조각은 지금처럼
 * 미등록 토큰으로 남는다. <b>이관 분해({@link #migration})는 2026-12-21 부터 이 선택을 끈다</b> — 일부만 덮인 덩어리도 덮인 조각은
 * 용어로, 덮지 못한 조각만 미등록({@code ***})으로 자른다(「병합그룹일련번호」 → 병합(***)·그룹·일련·번호, 한 글자 묶기 I3b 는 그대로).
 * 선택 자체는 남겨 둔다(시험·다른 쓰임).
 *
 * <p><b>추가 낱말</b>({@code extraWords}): 등록 전 용어 대상(TB_MDM_TERM_CAND)의 낱말을 사전처럼 최장 일치에 넣는다.
 * <ul>
 *   <li>키는 찾을 말이다(대상 낱말, 유추·확인한 용어명). 생성할 때 {@link NamingRules#normalizeKey} 로 바꾼다.
 *       빈 키·null 값·숫자 자리({N})가 든 키는 버리고, 정규화 뒤 같은 키는 {@code candId} 가 작은 값을 남긴다.</li>
 *   <li>추가 낱말로 찾은 토큰은 상태가 {@link TokenStatus#CANDIDATE} 다. 등록 용어와 섞이지 않게
 *       {@code selected} 는 null, 후보 목록은 비어 있다. 논리명에는 입력한 말을 그대로 쓴다.</li>
 *   <li>물리명 조각은 {@link ExtraWord#engAbbr()}(대문자) 다. 약어가 없으면 {@code ***} 이고 자리 표시가 된다.</li>
 *   <li>같은 길이로 사전 용어와 추가 낱말이 함께 맞으면 사전 용어가 이긴다. 더 길게 맞는 쪽이 먼저다(최장 일치).</li>
 *   <li>띄어 쓴 덩어리를 잇는 합성어 찾기(D-172 결정 13)는 사전 용어만 쓴다.</li>
 * </ul>
 *
 * <p><b>영문 낱말 통째로</b>({@code latinWholeWord}, 2026-12-21): 영문자로만 된 덩어리는 쪼개서 맞추지 않는다. 덩어리 전체가 사전에
 * 있으면(약어·영문명·동의어) 그 용어, 없으면 미등록 하나로 둔다. 「Material」 을 「Ma(최대)」+「terial」 로, 「PLAN」 을 「PL」+「AN」 으로
 * 자르던 것을 막는다. 영문 낱말은 용어 대상으로 올라가 확인 뒤 용어의 동의어가 된다(설계 §7).
 *
 * <p><b>숫자 붙이기</b>({@code attachNumbers}, 2026-12-23): 용어 뒤 숫자·{N} 을 그 용어 토큰에 붙인다(「셀1」 → CEL1, 끝에 띄어 쓴 숫자는
 * 순번 「두께 1」 → THK_1). {@link #NONE} 만 켠다. 이관 분해는 숫자를 미등록 토큰으로 따로 둔다 — 근거 자리 맞춤이 숫자 토큰을 쓴다.
 */
public record ComposeOptions(boolean bigChunkFirst, Map<String, ExtraWord> extraWords, boolean latinWholeWord,
                             boolean attachNumbers) {

    /** 이관 전용 선택을 모두 끈 값 — 컬럼 관리·ERD 편집·용어 관리의 분해다. */
    public static final ComposeOptions NONE = new ComposeOptions(false, Map.of(), false, true);

    /** 숫자 붙이기를 끈 선택(이관 분해). */
    public ComposeOptions(boolean bigChunkFirst, Map<String, ExtraWord> extraWords, boolean latinWholeWord) {
        this(bigChunkFirst, extraWords, latinWholeWord, false);
    }

    /** 영문 낱말 통째로·숫자 붙이기는 끈 선택(앞 두 선택만). */
    public ComposeOptions(boolean bigChunkFirst, Map<String, ExtraWord> extraWords) {
        this(bigChunkFirst, extraWords, false);
    }

    /**
     * 기존 컬럼 이관 분해 — 영문 낱말 통째로를 켜고 추가 낱말을 넣는다. 큰 덩어리 먼저는 끈다(2026-12-21, 일부만 덮인 덩어리도 자른다 —
     * 「병합그룹일련번호」 를 통째로 *** 하나로 두지 않는다).
     */
    public static ComposeOptions migration(Map<String, ExtraWord> extraWords) {
        return new ComposeOptions(false, extraWords, true);
    }

    /** 추가 낱말 하나. candId 는 용어 대상 ID(호출하는 쪽이 결과를 대상에 잇는 데 쓴다), engAbbr 는 가안 약어(없으면 null). */
    public record ExtraWord(Long candId, String engAbbr) {
    }

    public ComposeOptions {
        Map<String, ExtraWord> normalized = new LinkedHashMap<>();
        if (extraWords != null) {
            extraWords.forEach((key, word) -> {
                String k = NamingRules.normalizeKey(key);
                if (k.isEmpty() || word == null || NamingRules.hasSlot(key)) {
                    return;
                }
                normalized.merge(k, word, ComposeOptions::smallerCandId);
            });
        }
        extraWords = Collections.unmodifiableMap(normalized);
    }

    /** 토큰을 찾은 추가 낱말. CANDIDATE 토큰이 아니거나 못 찾으면 null 이다. */
    public ExtraWord extraWordOf(NameToken token) {
        if (token == null || token.status() != TokenStatus.CANDIDATE) {
            return null;
        }
        return extraWords.get(NamingRules.normalizeKey(token.surface()));
    }

    /** 가장 긴 추가 낱말 키의 글자 수. */
    int maxExtraLength() {
        int max = 0;
        for (String key : extraWords.keySet()) {
            max = Math.max(max, key.length());
        }
        return max;
    }

    private static ExtraWord smallerCandId(ExtraWord a, ExtraWord b) {
        if (a.candId() == null) {
            return b;
        }
        if (b.candId() == null) {
            return a;
        }
        return a.candId() <= b.candId() ? a : b;
    }
}
