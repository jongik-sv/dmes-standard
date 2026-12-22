package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer;
import com.dongkuk.dmes.mdm.dma.naming.ComposeOptions;
import com.dongkuk.dmes.mdm.dma.support.TermDictionaryLoader;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;

/**
 * 분해 결과 → 용어 대상 자동 등록(설계 §8.1 ①)과 걸린 컬럼만 다시 분해(§8.1 ⑧). {@code split}·{@code editClean}·{@code candCollect}·
 * 용어 대상 등록·반려·되돌리기·[별칭으로 등록]·[등록 취소]·합성어 추가가 모두 이 한 곳을 지난다.
 *
 * <ul>
 *   <li>모으기: 행마다 저장된 {@code SPLIT_JSON} 에서 모르는 낱말({@link LgcCandRules#candWords})을 뽑아 대상이 없으면 만들고(유추 전) 걸린
 *       컬럼({@code TB_MDM_TERM_CAND_SRC})을 잇는다. 이미 있는 대상은 상태·값을 건드리지 않는다.
 *       붙여 쓴 모르는 덩어리(「수지구분전면1」)는 사전 최장 일치로 다시 잘라 덮지 못한 조각(「수지」)만 모은다. 덮인 조각이 없으면 덩어리
 *       그대로다. 숫자 조각은 무시한다. 분해 결과는 바꾸지 않는다(2026-12-21, {@link LgcCandRules#uncoveredWords}).</li>
 *   <li>다시 잇기: 그 행의 열린 대상 연결을 지우고 새로 잇는다. 등록 끝·반려 대상의 연결은 남긴다(되돌릴 때 다시 분해할 행).</li>
 *   <li>추가 낱말(2026-12-21, 낱말 바꾸기): 사람이 넣은 열린 대상({@link #manualWords})을 분해·덩어리 나누기의 최장 일치에 넣는다 — 「누」 를
 *       「누계량」 으로 바꾸면 「소모누계량」 이 소모|누계량 이 된다. 그 토큰({@code CANDIDATE})도 대상 낱말로 모아 잇는다.</li>
 *   <li>다시 분해: 지금 사전과 나눔 규칙으로 분해해 행에 쓴다({@link LgcColWriter#applySplitToRow} — 이름 확정 이후 행은 상태·맵핑을 그대로 두고 분해 안만
 *       바꾼다). 반려한 낱말은 분해 입력에서 뺀다. 그 뒤 다시 잇는다.</li>
 * </ul>
 * 트랜잭션은 부르는 쪽이 건다.
 */
@Component
public class LgcCandCollector {

    private final LgcTermCandStore store;
    private final LgcColWriter writer;
    private final MdmTermRepository termRepository;

    public LgcCandCollector(LgcTermCandStore store, LgcColWriter writer, MdmTermRepository termRepository) {
        this.store = store;
        this.writer = writer;
        this.termRepository = termRepository;
    }

    /** 모으기 결과 — 본 행·이은 연결·새 대상. */
    public record Collected(int rows, int linked, int newCands) {
    }

    /** 행들의 열린 대상 연결을 지우고 분해 결과로 다시 잇는다. */
    public Collected relink(List<Long> lgcColIds) {
        if (lgcColIds.isEmpty()) {
            return new Collected(0, 0, 0);
        }
        return relink(lgcColIds, null);
    }

    private Collected relink(List<Long> lgcColIds, ColumnNameComposer composer) {
        if (lgcColIds.isEmpty()) {
            return new Collected(0, 0, 0);
        }
        store.deleteOpenLinks(lgcColIds);
        return link(store.rowSplits(lgcColIds), composer);
    }

    /** 분해 배치 단위(다듬은 설명)의 행 모두를 다시 잇는다 — {@code split} 이 쓴다. */
    public Collected relinkCleanCmts(List<String> cleanCmts) {
        return cleanCmts.isEmpty() ? new Collected(0, 0, 0) : relink(store.idsOfCleanCmts(cleanCmts));
    }

    /** 분해 결과에서 낱말을 뽑아 대상을 만들고 잇는다(지우지 않는다). */
    public Collected link(List<LgcTermCandStore.RowSplit> rows) {
        return link(rows, null);
    }

    private Collected link(List<LgcTermCandStore.RowSplit> rows, ColumnNameComposer given) {
        Map<Long, List<LgcCandRules.Word>> byRow = new HashMap<>();
        Set<String> words = new LinkedHashSet<>();
        // 덩어리 나누기용 사전·추가 낱말은 모르는 덩어리가 처음 나올 때 한 번 읽는다
        ColumnNameComposer[] composer = {given};
        ComposeOptions[] extras = {null};
        Map<String, List<String>> pieceCache = new HashMap<>();
        java.util.function.Function<String, List<String>> expand = chunk -> pieceCache.computeIfAbsent(chunk.toUpperCase(Locale.ROOT), k -> {
            if (composer[0] == null) {
                composer[0] = newComposer();
            }
            if (extras[0] == null) {
                extras[0] = new ComposeOptions(false, manualWords());
            }
            return LgcCandRules.uncoveredWords(chunk, composer[0].chunkPieces(chunk, extras[0]));
        });
        for (LgcTermCandStore.RowSplit r : rows) {
            List<LgcCandRules.Word> ws = LgcCandRules.candWords(LgcTermCandService.parseJson(r.splitJson()), expand);
            if (!ws.isEmpty()) {
                byRow.put(r.lgcColId(), ws);
                ws.forEach(w -> words.add(w.surface()));
            }
        }
        if (words.isEmpty()) {
            return new Collected(rows.size(), 0, 0);
        }
        LgcTermCandStore.Ensured ensured = store.ensureCands(words);
        List<LgcTermCandStore.Link> links = new ArrayList<>();
        byRow.forEach((rowId, ws) -> ws.forEach(w -> {
            Long candId = ensured.ids().get(LgcCandRules.wordOf(w.surface()).toUpperCase(Locale.ROOT));
            if (candId != null) {
                links.add(new LgcTermCandStore.Link(candId, rowId, w.seq()));
            }
        }));
        return new Collected(rows.size(), store.insertLinks(links), ensured.created());
    }

    /** 다시 분해한 결과 — 행 수·용어 대기·분해 끝·새 대상. */
    public record Resplit(int rows, int termWaitRows, int splitRows, int newCands) {
    }

    /**
     * 고른 행만 지금 사전으로 다시 분해하고 다시 잇는다(용어 등록·반려·되돌리기 뒤 — 설계 §8.1 ⑧). 같은 설명은 한 번만 분해한다.
     * 다듬기가 안 끝난 행(다듬은 설명이 없고 원문이 있는 행)도 지금 다듬은 값으로 분해한다 — 역분해 가안이 된다.
     */
    public Resplit resplit(List<Long> lgcColIds) {
        if (lgcColIds.isEmpty()) {
            return new Resplit(0, 0, 0, 0);
        }
        ColumnNameComposer composer = newComposer();
        List<String> drop = store.rejectedWords();
        Map<String, List<String>> splits = store.splitRules();
        Map<String, ComposeOptions.ExtraWord> extras = manualWords();
        Map<String, LgcSplitResult> cache = new HashMap<>();
        int termWait = 0;
        int split = 0;
        List<LgcColWriter.EditTarget> targets = writer.editTargets(lgcColIds);
        for (LgcColWriter.EditTarget t : targets) {
            LgcSplitResult r = cache.computeIfAbsent(t.splitKey(), k -> LgcColMngService.composeRow(composer, t, drop, splits, extras));
            writer.applySplitToRow(t.lgcColId(), r, LgcTermCandService.toJson(r.json()));
            if (r.placeholder()) {
                termWait++;
            } else {
                split++;
            }
        }
        Collected c = relink(targets.stream().map(LgcColWriter.EditTarget::lgcColId).toList(), composer);
        return new Resplit(targets.size(), termWait, split, c.newCands());
    }

    /**
     * 용어 대상의 근거 행(2026-12-23, [근거 다시 계산]) — 걸린 행과 다듬은 설명에 그 낱말이 든 행. 용어가 나중에 등록돼 옛 분해가 남은 행을 다시
     * 분해할 때 쓴다(「하부」 등록 전 「하부누유」 → 누유 근거가 BOTTOM).
     */
    public List<Long> evidenceRows(List<Long> candIds) {
        Set<Long> rows = new LinkedHashSet<>(store.splittableLinkedRowIds(candIds));
        candIds.forEach(id -> store.find(id).ifPresent(c -> rows.addAll(store.wordCutRowIds(c.word()))));
        return List.copyOf(rows);
    }

    /**
     * 유추 전 근거 새로 하기(2026-12-23) — 대상에 걸린 행을 지금 사전으로 다시 분해한다. 걸린 행이 있던 대상인데 다시 분해한 뒤 하나도 안 남으면
     * (낱말이 이미 등록 용어로 풀림) 그 대상 ID 를 돌려준다.
     */
    public List<Long> refreshLinked(List<Long> candIds) {
        List<Long> had = store.candsWithLinks(candIds);
        resplit(store.splittableLinkedRowIds(candIds));
        Set<Long> left = new java.util.HashSet<>(store.candsWithLinks(had));
        return had.stream().filter(id -> !left.contains(id)).toList();
    }

    /**
     * 분해 토큰 목록에 용어 대상 ID·상태({@code candId}·{@code candStat})를 붙인다 — 그 낱말의 대상이 없으면 둘 다 null. 숫자만인 낱말은 보지 않는다.
     */
    public void markCands(List<Map<String, Object>> tokens) {
        List<String> words = tokens.stream().filter(t -> !Boolean.TRUE.equals(t.get("numeric")))
                .map(t -> t.get("surface") == null ? null : t.get("surface").toString()).filter(java.util.Objects::nonNull).toList();
        Map<String, Map<String, Object>> cands = words.isEmpty() ? Map.of() : store.candsOfWords(words);
        for (Map<String, Object> t : tokens) {
            Object surface = t.get("surface");
            Map<String, Object> c = surface == null ? null : cands.get(surface.toString().trim().toUpperCase(Locale.ROOT));
            t.put("candId", c == null ? null : c.get("candId"));
            t.put("candStat", c == null ? null : c.get("candStat"));
        }
    }

    /** 지금 용어 사전으로 분해기를 만든다(요청마다 새로 읽음, I26). */
    public ColumnNameComposer newComposer() {
        return new ColumnNameComposer(TermDictionaryLoader.load(termRepository));
    }

    /** 분해 추가 낱말 — 사람이 넣은 열린 대상 낱말(약어 없음, {@link LgcTermCandStore#manualOpenWords}). 부를 때마다 새로 읽는다. */
    public Map<String, ComposeOptions.ExtraWord> manualWords() {
        return store.manualOpenWords();
    }

    /** 낱말 옮기기 결과 — 옮긴 행(다시 분해한 행), 옛 대상에 남은 연결 수. */
    public record Moved(List<Long> rows, Resplit resplit, int oldLeft) {
    }

    /**
     * 옛 대상의 걸린 행 중 다듬은 설명에 새 낱말이 든 행만 다시 분해한다(2026-12-21) — 낱말 바꾸기({@code candRename})와 긴 용어명 등록
     * (「재」 → 재처리, {@code candRegister})이 같이 쓴다. 새 낱말은 부르기 전에 사전(등록) 또는 추가 낱말(사람이 넣은 열린 대상)에 있어야
     * 최장 일치가 그 낱말을 잡는다. 다시 이을 때 옛 대상 연결은 그 행에서 빠지고, 새 낱말이 든 행만 옮겨진다. 나머지 행은 옛 대상에 남는다.
     * 대소문자·빈칸은 무시하고 찾는다.
     */
    public Moved moveToWords(long oldCandId, List<String> newWords) {
        List<Long> rows = rowsWithWords(store.linkedRows(oldCandId), newWords);
        Resplit r = resplit(rows);
        return new Moved(rows, r, store.linkCount(oldCandId));
    }

    /**
     * 걸린 행 중 다듬은 설명에 새 낱말 하나라도 든 행 ID — {@link #moveToWords} 가 옮길 행. 낱말 바꾸기 미리 보기가 남을 행 수를 셀 때도 쓴다.
     * 빈칸·대소문자 무시.
     */
    static List<Long> rowsWithWords(List<LgcTermCandStore.LinkedRow> linked, List<String> newWords) {
        List<String> keys = newWords.stream().map(LgcCandCollector::matchKey).filter(k -> !k.isEmpty()).toList();
        return linked.stream().filter(r -> r.cleanCmt() != null && keys.stream().anyMatch(matchKey(r.cleanCmt())::contains))
                .map(LgcTermCandStore.LinkedRow::lgcColId).toList();
    }

    /** 찾기 열쇠 — 빈칸을 빼고 대문자. */
    static String matchKey(String s) {
        return s == null ? "" : s.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
    }

    /** 나눔 규칙 — 분해 입력에서 덩어리를 조각으로 바꾼다. */
    public Map<String, List<String>> splitRules() {
        return store.splitRules();
    }

    /** 빈 대상 정리(덩어리를 조각으로 모은 뒤 남은 대상) — 지운 수. */
    public int deleteOrphans() {
        return store.deleteOrphans();
    }

    /** 반려한 낱말 — 분해 입력에서 뺀다. */
    public List<String> rejectedWords() {
        return store.rejectedWords();
    }
}
