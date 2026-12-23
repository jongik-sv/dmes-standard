package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import com.dongkuk.dmes.mdm.common.support.MdmJsonLists;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermDeleteRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSaveRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSaveResult;
import com.dongkuk.dmes.mdm.dma.termMng.service.TermMngService;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * 용어 관리 화면의 저장·삭제({@code termMng.bpmn}) 뒤 기존 컬럼을 맞춘다(2026-12-22) — 용어명·약어·별칭·동의어가 바뀌면 그 말이 든 기존 컬럼만 다시
 * 분해한다. 전에는 용어 관리에서 별칭을 넣어도 기존 컬럼은 [용어 대조 실행]을 누를 때까지 미등록({@code ***})으로 남았다.
 *
 * <p>용어 대상 등록({@code candRegister}·{@code candAliasQuick})은 {@link TermMngService} 를 바로 부르고 스스로 다시 분해하므로 여기를 지나지 않는다.
 */
@Service
public class LgcTermChangeService {

    private static final Logger log = LoggerFactory.getLogger(LgcTermChangeService.class);

    private final TermMngService termMng;
    private final MdmTermRepository termRepository;
    private final LgcTermCandStore store;
    private final LgcCandCollector collector;

    public LgcTermChangeService(TermMngService termMng, MdmTermRepository termRepository, LgcTermCandStore store, LgcCandCollector collector) {
        this.termMng = termMng;
        this.termRepository = termRepository;
        this.store = store;
        this.collector = collector;
    }

    /** {@link TermMngService#save} 와 같다. 저장됐으면 바뀐 말이 든 기존 컬럼을 같은 트랜잭션에서 다시 분해한다. */
    public TermSaveResult save(TermSaveRequest request) {
        Map<Long, Snap> before = snapshot();
        TermSaveResult result = termMng.save(request);
        if (result.isSaved()) {
            resplitChanged("save", before);
        }
        return result;
    }

    /** {@link TermMngService#delete} 와 같다. 지운 용어의 말이 든 기존 컬럼을 다시 분해한다. */
    public Map<String, Object> delete(TermDeleteRequest request) {
        Map<Long, Snap> before = snapshot();
        Map<String, Object> result = termMng.delete(request);
        resplitChanged("delete", before);
        return result;
    }

    /** 분해에 쓰이는 값 — 약어와 표기(용어명·별칭·동의어). */
    record Snap(String abbr, Set<String> words) {
    }

    /** 지금 용어 사전 — 엔티티는 저장 때 값이 바뀌므로 글로 떠 둔다. */
    private Map<Long, Snap> snapshot() {
        Map<Long, Snap> out = new HashMap<>();
        termRepository.findAll().forEach(t -> {
            Set<String> words = new LinkedHashSet<>();
            words.add(t.getTermName());
            words.addAll(MdmJsonLists.readStrings(t.getAliases(), "TB_MDM_TERM.ALIASES"));
            words.addAll(MdmJsonLists.readStrings(t.getSynonyms(), "TB_MDM_TERM.SYNONYMS"));
            out.put(t.getTermId(), new Snap(t.getEngAbbr(), words));
        });
        return out;
    }

    private void resplitChanged(String action, Map<Long, Snap> before) {
        Set<String> words = changedWords(before, snapshot());
        if (words.isEmpty()) {
            return;
        }
        Set<Long> rows = new LinkedHashSet<>();
        words.forEach(w -> rows.addAll(store.wordCutRowIds(w)));
        LgcCandCollector.Resplit r = collector.resplit(new ArrayList<>(rows));
        log.info("[lgcColMng] 용어 {} 뒤 다시 분해 — words={} rows={} termWait={} split={}", action, words, r.rows(), r.termWaitRows(), r.splitRows());
    }

    /** 바뀐 말 — 새로 생기거나 없어진 말. 약어가 바뀐 용어(약어가 따라 바뀐 합성어 포함)는 그 용어의 말 전부. */
    static Set<String> changedWords(Map<Long, Snap> before, Map<Long, Snap> after) {
        Set<Long> ids = new LinkedHashSet<>(before.keySet());
        ids.addAll(after.keySet());
        Set<String> out = new LinkedHashSet<>();
        for (Long id : ids) {
            Snap b = before.getOrDefault(id, new Snap(null, Set.of()));
            Snap a = after.getOrDefault(id, new Snap(null, Set.of()));
            boolean abbrChanged = !Objects.equals(b.abbr(), a.abbr());
            for (String w : b.words()) {
                if (abbrChanged || !a.words().contains(w)) {
                    out.add(w);
                }
            }
            for (String w : a.words()) {
                if (abbrChanged || !b.words().contains(w)) {
                    out.add(w);
                }
            }
        }
        out.removeIf(w -> w == null || w.isBlank());
        return out;
    }
}
