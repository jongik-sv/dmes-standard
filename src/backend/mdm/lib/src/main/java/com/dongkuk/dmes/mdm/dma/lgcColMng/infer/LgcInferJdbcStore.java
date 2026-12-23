package com.dongkuk.dmes.mdm.dma.lgcColMng.infer;

import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcTermCandStore;
import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcCandRules;
import com.dongkuk.dmes.mdm.common.support.MdmTemporalBinder;
import com.dongkuk.dmes.mdm.contract.common.AuditStamp;
import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcAlign;
import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcCandClues;
import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcTokenSimilarity;
import com.dongkuk.dmes.mdm.dma.naming.TermCandidate;
import com.dongkuk.dmes.mdm.dma.naming.TermDictionary;
import com.dongkuk.dmes.mdm.dma.support.TermDictionaryLoader;
import com.dongkuk.dmes.mdm.dma.support.TermSurfaces;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import java.sql.Types;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * {@link LgcInferStore} JDBC 구현. 걸린 설명·컬럼명은 {@code TB_MDM_TERM_CAND_SRC} 로 찾고, KURE 후보는 {@link LgcTokenSimilarity}
 * (기존 컬럼 화면 {@code tokenSim} 과 같은 계산)로 낸다. 쓰기 감사 칸은 실행기가 시작 때 잡은 사용자 값을 쓴다.
 */
@Repository
public class LgcInferJdbcStore implements LgcInferStore {

    static final int MAX_DESC = 5;
    static final int MAX_COLS = 10;
    static final int MAX_HINTS = 5;
    static final int MAX_SRC_ROWS = 30;
    static final int MAX_REFS = 5;
    static final int MAX_SAME_ABBR = 3;
    /** 유추 입력 걸린 예 수·예마다 사용 테이블 수 — 입력 크기를 묶는다. */
    static final int MAX_EXAMPLES = 5;
    static final int MAX_EXAMPLE_TABLES = 3;
    private static final int IN_CHUNK = 500;
    private static final String INFERABLE = "('NEW','INFERRED')";
    private static final String AUDIT_SET = "A.U_USR_ID = :uUsrId, A.U_AT = :uAt, A.U_SVC_ID = :uSvcId, A.U_PGM_ID = :uPgmId"
            + ", A.VER = NVL(A.VER, 0) + 1";

    private final NamedParameterJdbcTemplate jdbc;
    private final MdmTemporalBinder temporal;
    /** 유추 입력에 넣는 KURE 후보 수 — 화면(10개)과 따로 둔다. */
    static final int KURE_TOP = 5;

    private final LgcTokenSimilarity similarity;
    private final MdmTermRepository termRepository;
    private final LgcTermCandStore cands;

    public LgcInferJdbcStore(JdbcTemplate jdbc, MdmTemporalBinder temporal, LgcTokenSimilarity similarity,
                             MdmTermRepository termRepository, LgcTermCandStore cands) {
        this.jdbc = new NamedParameterJdbcTemplate(jdbc);
        this.temporal = temporal;
        this.similarity = similarity;
        this.termRepository = termRepository;
        this.cands = cands;
    }

    @Override
    public List<Long> newCandIds() {
        return jdbc.getJdbcTemplate().queryForList(
                "SELECT A.CAND_ID FROM TB_MDM_TERM_CAND A WHERE A.CAND_STAT = 'NEW' ORDER BY A.CAND_ID", Long.class);
    }

    @Override
    public List<Long> inferableIds(Collection<Long> candIds) {
        List<Long> out = new ArrayList<>();
        for (List<Long> chunk : chunks(distinct(candIds))) {
            out.addAll(jdbc.queryForList("SELECT A.CAND_ID FROM TB_MDM_TERM_CAND A WHERE A.CAND_ID IN (:ids)"
                    + " AND A.CAND_STAT IN " + INFERABLE, new MapSqlParameterSource("ids", chunk), Long.class));
        }
        out.sort(null);
        return out;
    }

    @Override
    public List<LgcInferInput> loadInputs(List<Long> candIds) {
        List<Long> ids = distinct(candIds);
        if (ids.isEmpty()) {
            return List.of();
        }
        Map<Long, String> words = new LinkedHashMap<>();
        Map<Long, String> personHints = new HashMap<>();
        for (List<Long> chunk : chunks(ids)) {
            jdbc.query("SELECT A.CAND_ID, A.WORD, A.HINT FROM TB_MDM_TERM_CAND A WHERE A.CAND_ID IN (:ids) AND A.CAND_STAT IN " + INFERABLE
                    + " ORDER BY A.CAND_ID", new MapSqlParameterSource("ids", chunk), rs -> {
                        words.put(rs.getLong("CAND_ID"), rs.getString("WORD"));
                        personHints.put(rs.getLong("CAND_ID"), rs.getString("HINT"));
                    });
        }
        if (words.isEmpty()) {
            return List.of();
        }
        Map<Long, List<SrcRow>> sources = sources(words.keySet());

        // KURE 후보 — 낱말마다 상위 5개(인코더가 꺼져 있으면 빈 목록)
        List<Map<String, Object>> tokens = new ArrayList<>();
        int seq = 0;
        for (String w : words.values()) {
            Map<String, Object> t = new LinkedHashMap<>();
            t.put("seq", ++seq);
            t.put("surface", w);
            tokens.add(t);
        }
        Map<String, List<Map<String, Object>>> kure = new HashMap<>();
        Object scored = similarity.score(tokens, KURE_TOP).get("tokens");
        if (scored instanceof List<?> list) {
            for (Object o : list) {
                if (o instanceof Map<?, ?> m && m.get("surface") != null && m.get("candidates") instanceof List<?> cands) {
                    List<Map<String, Object>> out = new ArrayList<>();
                    for (Object c : cands) {
                        if (c instanceof Map<?, ?> cm) {
                            Map<String, Object> k = new LinkedHashMap<>();
                            k.put("termId", cm.get("termId"));
                            k.put("termName", cm.get("termName"));
                            k.put("abbr", cm.get("abbr"));
                            k.put("score", cm.get("score") instanceof Number n ? Math.round(n.doubleValue() * 1000) / 1000.0 : null);
                            out.add(k);
                        }
                    }
                    kure.put(m.get("surface").toString(), out);
                }
            }
        }

        TermDictionary pieceDict = TermDictionaryLoader.load(termRepository);
        Map<Long, Hints> hints = new HashMap<>();
        Set<String> allHints = new LinkedHashSet<>();
        Map<String, Set<String>> owners = LgcCandClues.abbrOwners(pieceDict);
        Map<Long, String> manualAbbrs = manualAbbrs(words.keySet());
        for (Map.Entry<Long, String> e : words.entrySet()) {
            Hints h = withManual(abbrHints(sources.getOrDefault(e.getKey(), List.of()), e.getValue(), wordAbbr(pieceDict, e.getValue()), owners),
                    manualAbbrs.get(e.getKey()));
            hints.put(e.getKey(), h);
            allHints.addAll(h.sure());
        }
        Map<String, List<Map<String, Object>>> sameAbbr = termsByAbbr(allHints);

        var composer = new com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer(pieceDict);
        List<LgcInferInput> out = new ArrayList<>(words.size());
        for (Map.Entry<Long, String> e : words.entrySet()) {
            List<SrcRow> rows = sources.getOrDefault(e.getKey(), List.of());
            LinkedHashSet<String> desc = new LinkedHashSet<>();
            LinkedHashSet<String> cols = new LinkedHashSet<>();
            for (SrcRow r : rows) {
                if (r.desc() != null && !r.desc().isBlank() && desc.size() < MAX_DESC) {
                    desc.add(r.desc().trim());
                }
                if (r.columnName() != null && cols.size() < MAX_COLS) {
                    cols.add(r.columnName());
                }
            }
            Hints h = hints.get(e.getKey());
            List<Map<String, Object>> same = new ArrayList<>();
            for (String a : h.sure()) {
                same.addAll(sameAbbr.getOrDefault(a, List.of()));
            }
            out.add(new LgcInferInput(e.getKey(), e.getValue(), List.copyOf(desc), List.copyOf(cols), h.sure(),
                    kure.getOrDefault(e.getValue(), List.of()), same, refs(e.getValue()), personHints.get(e.getKey()), examples(rows),
                    pieces(composer, pieceDict, e.getValue()), h.uncertain()));
        }
        return out;
    }

    /**
     * 나누기 단서(2026-12-21) — 낱말을 사전 최장 일치로 자른 조각. 조각이 2개 이상이고 사전 용어 조각이 하나라도 있을 때만 싣는다
     * ({@code {piece, known, termName?, abbr?}}). 숫자 조각은 {@code known} = false·{@code number} = true.
     */
    static List<Map<String, Object>> pieces(com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer composer, TermDictionary dict, String word) {
        List<com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.ChunkPiece> ps = composer.chunkPieces(word);
        if (ps.size() < 2 || ps.stream().noneMatch(com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.ChunkPiece::covered)) {
            return List.of();
        }
        List<Map<String, Object>> out = new ArrayList<>(ps.size());
        for (var p : ps) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("piece", p.surface());
            m.put("known", p.covered());
            if (p.digits()) {
                m.put("number", true);
            } else if (p.covered()) {
                List<TermCandidate> hits = dict.candidates(p.surface());
                var t = !hits.isEmpty() ? hits.get(0).term() : p.surface().matches("[A-Za-z]+") ? dict.byLatinWord(p.surface()) : null;
                if (t != null) {
                    m.put("termName", t.termName());
                    m.put("abbr", t.engAbbr());
                }
            }
            out.add(m);
        }
        return out;
    }

    /** 걸린 기존 컬럼 — 대상마다 앞 {@value #MAX_SRC_ROWS}행. */
    private Map<Long, List<SrcRow>> sources(Collection<Long> candIds) {
        Map<Long, List<SrcRow>> out = new HashMap<>();
        for (List<Long> chunk : chunks(new ArrayList<>(candIds))) {
            jdbc.query("""
                    SELECT B.CAND_ID, B.SEQ, B.COLUMN_NAME, B.DESC_TEXT, B.SPLIT_JSON, B.TABLE_NAME, B.MANUAL_ALIGN
                    FROM  (SELECT S.CAND_ID, S.SEQ, C.COLUMN_NAME, NVL(C.CLEAN_CMT, C.COMMENTS) DESC_TEXT, C.SPLIT_JSON, C.TABLE_NAME, C.MANUAL_ALIGN
                                , ROW_NUMBER() OVER (PARTITION BY S.CAND_ID ORDER BY C.LGC_COL_ID) RN
                           FROM   TB_MDM_TERM_CAND_SRC S
                           JOIN   TB_MDM_LGC_COL C ON C.LGC_COL_ID = S.LGC_COL_ID
                           WHERE  S.CAND_ID IN (:ids)) B
                    WHERE  B.RN <= :maxRows
                    ORDER BY B.CAND_ID, B.RN""",
                    new MapSqlParameterSource("ids", chunk).addValue("maxRows", MAX_SRC_ROWS),
                    rs -> {
                        out.computeIfAbsent(rs.getLong("CAND_ID"), k -> new ArrayList<>())
                                .add(new SrcRow(rs.getString("COLUMN_NAME"), rs.getString("DESC_TEXT"), rs.getString("SPLIT_JSON"),
                                        rs.getString("TABLE_NAME"), rs.getInt("SEQ"), LgcAlign.parse(rs.getString("MANUAL_ALIGN"))));
                    });
        }
        return out;
    }

    /** 걸린 기존 컬럼 한 행 — 낱말 토큰 순번({@code TB_MDM_TERM_CAND_SRC.SEQ}, 모르면 0), 직접 맞춤(없으면 null). */
    record SrcRow(String columnName, String desc, String splitJson, String tableName, int wordSeq, List<LgcAlign.Part> align) {

        SrcRow(String columnName, String desc, String splitJson, String tableName, int wordSeq) {
            this(columnName, desc, splitJson, tableName, wordSeq, null);
        }

        SrcRow(String columnName, String desc, String splitJson) {
            this(columnName, desc, splitJson, null, 0);
        }

        SrcRow(String columnName, String desc, String splitJson, String tableName) {
            this(columnName, desc, splitJson, tableName, 0);
        }
    }

    /** 약어 단서 — 자리를 맞춘 것({@code sure}: ALIGNED·MATCHES_TERM)과 자리 불확실한 남은 조각({@code uncertain}: LEFTOVER). */
    record Hints(List<String> sure, List<String> uncertain) {
    }

    /** 사람이 정한 옛 약어가 있으면 약어 단서 첫째로 두고 자리 불확실 조각은 뺀다(2026-12-22). */
    static Hints withManual(Hints h, String manual) {
        if (manual == null || manual.isBlank()) {
            return h;
        }
        List<String> sure = new ArrayList<>();
        sure.add(manual);
        h.sure().stream().filter(a -> !a.equalsIgnoreCase(manual)).limit(MAX_HINTS - 1L).forEach(sure::add);
        return new Hints(sure, List.of());
    }

    /** 사람이 정한 옛 약어 — 대상 ID → 약어(있는 것만). */
    private Map<Long, String> manualAbbrs(Collection<Long> candIds) {
        Map<Long, String> out = new HashMap<>();
        if (candIds.isEmpty()) {
            return out;
        }
        for (List<Long> chunk : partition(List.copyOf(candIds), 900)) {
            jdbc.query("SELECT A.CAND_ID, A.OLD_ABBR FROM TB_MDM_TERM_CAND A WHERE A.CAND_ID IN (:ids) AND A.OLD_ABBR IS NOT NULL",
                    new MapSqlParameterSource("ids", chunk), rs -> {
                        out.put(rs.getLong(1), rs.getString(2));
                    });
        }
        return out;
    }

    private static <T> List<List<T>> partition(List<T> all, int size) {
        List<List<T>> out = new ArrayList<>();
        for (int i = 0; i < all.size(); i += size) {
            out.add(all.subList(i, Math.min(all.size(), i + size)));
        }
        return out;
    }

    /**
     * 걸린 예(순수) — 설명·기존 컬럼명 쌍마다 사용 테이블 이름(겹침 뺌) 최대 {@value #MAX_EXAMPLE_TABLES}개, 예 최대 {@value #MAX_EXAMPLES}개
     * (읽은 순서). 테이블이 더 있으면 {@code moreTables} 에 남은 수를 둔다.
     */
    static List<Map<String, Object>> examples(List<SrcRow> rows) {
        Map<String, Map<String, Object>> byKey = new LinkedHashMap<>();
        Map<String, LinkedHashSet<String>> tables = new HashMap<>();
        for (SrcRow r : rows) {
            String desc = r.desc() == null ? "" : r.desc().trim();
            String col = r.columnName() == null ? "" : r.columnName().trim();
            if (desc.isEmpty() && col.isEmpty()) {
                continue;
            }
            String key = desc + "\u0000" + col;
            if (!byKey.containsKey(key)) {
                if (byKey.size() >= MAX_EXAMPLES) {
                    continue;
                }
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("description", desc.isEmpty() ? null : desc);
                m.put("columnName", col.isEmpty() ? null : col);
                byKey.put(key, m);
            }
            if (r.tableName() != null && !r.tableName().isBlank()) {
                tables.computeIfAbsent(key, k -> new LinkedHashSet<>()).add(r.tableName().trim());
            }
        }
        List<Map<String, Object>> out = new ArrayList<>(byKey.size());
        byKey.forEach((key, m) -> {
            List<String> t = new ArrayList<>(tables.getOrDefault(key, new LinkedHashSet<>()));
            m.put("tables", t.size() > MAX_EXAMPLE_TABLES ? List.copyOf(t.subList(0, MAX_EXAMPLE_TABLES)) : List.copyOf(t));
            if (t.size() > MAX_EXAMPLE_TABLES) {
                m.put("moreTables", t.size() - MAX_EXAMPLE_TABLES);
            }
            out.add(m);
        });
        return out;
    }

    /**
     * 약어 단서(순수) — 설명 안 낱말 자리에 놓인 기존 컬럼명 조각(자리 맞춤). 예: 「수요가코드」 {@code DMD_CD}, 코드 = {@code CD} →
     * 수요가 = {@code DMD}. 자리를 맞춘 단서가 하나도 없을 때만 자리 불확실한 남은 조각을 {@code uncertain} 에 싣는다. 행 수 많은 순 최대
     * {@value #MAX_HINTS}개. 계산은 화면(용어 대상 「옛 약어」)과 같은 {@link LgcCandClues#abbrHints} 다.
     *
     * @param wordAbbr 낱말이 이미 사전 용어면 그 약어(없으면 null)
     */
    static Hints abbrHints(List<SrcRow> rows, String word, String wordAbbr) {
        return abbrHints(rows, word, wordAbbr, Map.of());
    }

    /** {@link #abbrHints(List, String, String)} 에 사전 약어 주인({@link LgcCandClues#abbrOwners})을 더한 것 — 설명이 빠뜨린 끝말 조각을 뺀다. */
    static Hints abbrHints(List<SrcRow> rows, String word, String wordAbbr, Map<String, Set<String>> owners) {
        List<LgcCandClues.Row> in = new ArrayList<>(rows.size());
        for (SrcRow r : rows) {
            in.add(new LgcCandClues.Row(r.columnName(), r.desc(), r.wordSeq(), LgcCandClues.tokensOf(r.splitJson()), 1, r.align()));
        }
        List<String> sure = new ArrayList<>();
        List<String> uncertain = new ArrayList<>();
        for (LgcCandClues.AbbrHint h : LgcCandClues.abbrHints(in, word, wordAbbr, MAX_HINTS, owners)) {
            (h.kind() == LgcCandClues.HintKind.LEFTOVER ? uncertain : sure).add(h.abbr());
        }
        return new Hints(List.copyOf(sure), List.copyOf(uncertain));
    }

    /** 낱말이 이미 사전 용어면 그 약어(표면형, 영문 낱말은 약어·영문명). 아니면 null. */
    static String wordAbbr(TermDictionary dict, String word) {
        if (dict == null || word == null || word.isBlank()) {
            return null;
        }
        String w = word.trim();
        List<TermCandidate> hits = dict.candidates(w);
        var t = !hits.isEmpty() ? hits.get(0).term() : w.matches("[A-Za-z]+") ? dict.byLatinWord(w) : null;
        return t == null ? null : t.engAbbr();
    }

    private Map<String, List<Map<String, Object>>> termsByAbbr(Collection<String> abbrs) {
        Map<String, List<Map<String, Object>>> out = new HashMap<>();
        for (List<String> chunk : chunks(new ArrayList<>(abbrs))) {
            jdbc.query("SELECT A.TERM_ID, A.TERM_NAME, A.ENG_ABBR, A.ENG_NAME FROM TB_MDM_TERM A"
                    + " WHERE UPPER(A.ENG_ABBR) IN (:abbrs) ORDER BY A.TERM_ID", new MapSqlParameterSource("abbrs", chunk), rs -> {
                String key = rs.getString("ENG_ABBR").toUpperCase(Locale.ROOT);
                List<Map<String, Object>> list = out.computeIfAbsent(key, k -> new ArrayList<>());
                if (list.size() < MAX_SAME_ABBR) {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("termId", rs.getLong("TERM_ID"));
                    m.put("termName", rs.getString("TERM_NAME"));
                    m.put("abbr", rs.getString("ENG_ABBR"));
                    m.put("engName", rs.getString("ENG_NAME"));
                    list.add(m);
                }
            });
        }
        return out;
    }

    /** 참고 사전 — 같은 단어이거나 유의어에 그 낱말이 든 항목. 참고만(설계 §2). */
    private List<Map<String, Object>> refs(String word) {
        return jdbc.query("""
                SELECT A.SRC_NAME, A.WORD, A.ENG_NAME, A.ABBR, A.CATEGORY, A.SYNONYMS
                FROM   TB_MDM_TERM_REF A
                WHERE  A.WORD = :w OR INSTR(A.SYNONYMS, :w) > 0
                ORDER BY CASE WHEN A.WORD = :w THEN 0 ELSE 1 END, A.REF_ID
                FETCH FIRST %d ROWS ONLY""".formatted(MAX_REFS), new MapSqlParameterSource("w", word), (rs, i) -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("srcName", rs.getString("SRC_NAME"));
            m.put("word", rs.getString("WORD"));
            m.put("engName", rs.getString("ENG_NAME"));
            m.put("abbr", rs.getString("ABBR"));
            m.put("category", rs.getString("CATEGORY"));
            m.put("synonyms", rs.getString("SYNONYMS"));
            return m;
        });
    }

    @Override
    public List<LgcCandRules.CompoundPart> compoundParts(String word) {
        return LgcCandRules.compoundParts(word, TermDictionaryLoader.load(termRepository), cands.confirmedPeers());
    }

    @Override
    public Map<String, String> peersByAbbr(Collection<String> abbrs) {
        Map<String, String> out = new HashMap<>();
        for (LgcCandRules.Peer p : cands.confirmedPeers()) {
            if (p.repCapable() && p.engAbbr() != null && abbrs.contains(p.engAbbr().toUpperCase(Locale.ROOT))) {
                out.putIfAbsent(p.engAbbr().toUpperCase(Locale.ROOT), p.label());
            }
        }
        return out;
    }

    @Override
    public Set<Long> existingTermIds(Collection<Long> termIds) {
        Set<Long> out = new LinkedHashSet<>();
        for (List<Long> chunk : chunks(distinct(termIds))) {
            out.addAll(jdbc.queryForList("SELECT A.TERM_ID FROM TB_MDM_TERM A WHERE A.TERM_ID IN (:ids)",
                    new MapSqlParameterSource("ids", chunk), Long.class));
        }
        return out;
    }

    @Override
    public Map<String, List<Long>> termIdsByAbbr(Collection<String> abbrs) {
        Map<String, List<Long>> out = new TreeMap<>();
        List<String> list = abbrs == null ? List.of() : abbrs.stream().filter(a -> a != null && !a.isBlank())
                .map(a -> a.trim().toUpperCase(Locale.ROOT)).distinct().toList();
        for (List<String> chunk : chunks(list)) {
            jdbc.query("SELECT A.TERM_ID, UPPER(A.ENG_ABBR) ABBR FROM TB_MDM_TERM A WHERE UPPER(A.ENG_ABBR) IN (:abbrs)"
                    + " ORDER BY A.TERM_ID", new MapSqlParameterSource("abbrs", chunk),
                    rs -> { out.computeIfAbsent(rs.getString("ABBR"), k -> new ArrayList<>()).add(rs.getLong("TERM_ID")); });
        }
        return out;
    }

    @Override
    public Map<String, List<LgcInferCheck.SurfaceHit>> termsBySurface(Collection<String> words) {
        Map<String, List<LgcInferCheck.SurfaceHit>> out = new HashMap<>();
        if (words == null || words.isEmpty()) {
            return out;
        }
        // 분해와 같은 색인(표기·별칭·동의어) — 묶음마다 한 번 읽는다(I26 캐시 없음)
        TermDictionary dict = TermDictionaryLoader.load(termRepository);
        for (String w : words) {
            String key = TermSurfaces.key(w);
            if (key.isEmpty() || out.containsKey(key)) {
                continue;
            }
            List<LgcInferCheck.SurfaceHit> hits = new ArrayList<>();
            for (TermCandidate c : dict.candidates(TermSurfaces.strip(w))) {
                hits.add(new LgcInferCheck.SurfaceHit(c.term().termId(), c.term().termName(), c.via().name()));
            }
            if (!hits.isEmpty()) {
                out.put(key, hits);
            }
        }
        return out;
    }

    @Override
    public int saveHints(Collection<Long> candIds, String hint, AuditStamp stamp) {
        int n = 0;
        for (List<Long> chunk : chunks(distinct(candIds))) {
            n += jdbc.update("""
                    UPDATE TB_MDM_TERM_CAND A
                    SET    A.HINT = :hint
                         , %s
                    WHERE  A.CAND_ID IN (:ids)
                    AND    A.CAND_STAT IN %s""".formatted(AUDIT_SET, INFERABLE),
                    audit(new MapSqlParameterSource("ids", chunk).addValue("hint", hint, Types.VARCHAR), stamp));
        }
        return n;
    }

    @Override
    public int saveResult(long candId, String aiJson, AuditStamp stamp) {
        return jdbc.update("""
                UPDATE TB_MDM_TERM_CAND A
                SET    A.AI_JSON = :json
                     , A.CAND_STAT = CASE WHEN A.CAND_STAT = 'NEW' THEN 'INFERRED' ELSE A.CAND_STAT END
                     , A.INFER_ERR = NULL
                     , %s
                WHERE  A.CAND_ID = :id
                AND    A.CAND_STAT IN %s""".formatted(AUDIT_SET, INFERABLE),
                audit(new MapSqlParameterSource("id", candId).addValue("json", aiJson, Types.CLOB), stamp));
    }

    @Override
    public int saveError(long candId, String error, AuditStamp stamp) {
        return jdbc.update("""
                UPDATE TB_MDM_TERM_CAND A
                SET    A.INFER_ERR = :err
                     , %s
                WHERE  A.CAND_ID = :id
                AND    A.CAND_STAT IN %s""".formatted(AUDIT_SET, INFERABLE),
                audit(new MapSqlParameterSource("id", candId).addValue("err", error, Types.VARCHAR), stamp));
    }

    private MapSqlParameterSource audit(MapSqlParameterSource p, AuditStamp stamp) {
        return p.addValue("uUsrId", stamp.userId(), Types.VARCHAR)
                .addValue("uAt", temporal.toDb(stamp.at()))
                .addValue("uSvcId", stamp.serviceId(), Types.VARCHAR)
                .addValue("uPgmId", stamp.programId(), Types.VARCHAR);
    }

    private static List<Long> distinct(Collection<Long> ids) {
        return ids == null ? List.of() : ids.stream().filter(java.util.Objects::nonNull).distinct().toList();
    }

    private static <T> List<List<T>> chunks(List<T> list) {
        List<List<T>> out = new ArrayList<>();
        for (int i = 0; i < list.size(); i += IN_CHUNK) {
            out.add(list.subList(i, Math.min(list.size(), i + IN_CHUNK)));
        }
        return out;
    }
}
