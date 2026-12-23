package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import com.dongkuk.dmes.mdm.dma.naming.TermDictionary;
import com.dongkuk.dmes.mdm.dma.naming.TermEntry;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 용어 대상 단서(순수) — 옛 약어 단서·주변 말·설명 안 낱말 자리. LLM 유추 입력({@code infer/LgcInferJdbcStore.abbrHints})과 화면
 * ({@code candView}·{@code candSearch})이 같은 계산을 쓴다(2026-12-22).
 *
 * <ul>
 *   <li>옛 약어 단서 — 행마다 설명 분해 토큰과 기존 컬럼명 조각({@code _} 로 나눔)을 자리로 맞춰, 낱말 토큰 자리에 놓인 조각을 센다
 *       ({@link #clue}). 종류는 {@link HintKind} — 자리를 맞춘 조각({@code ALIGNED}), 낱말이 이미 용어라 그 약어와 같은 조각
 *       ({@code MATCHES_TERM}), 자리를 못 맞춘 남은 조각({@code LEFTOVER}). 예: 「코일내경링중량」 {@code COIL_SLV_WGT} → 링 = {@code SLV}
 *       (ALIGNED), 「Finish Coater …」 {@code FIN_COT_…} → FINISH = {@code FIN}(MATCHES_TERM), {@code COT} 는 Coater 자리라 FINISH 단서가
 *       아니다.</li>
 *   <li>주변 말 — 낱말 토큰과 바로 앞 또는 바로 뒤 토큰을 이은 설명 글(띄어쓰기는 설명 그대로). 행 수로 가장 많은 것. 예: 「링」 → 「내경링」.</li>
 * </ul>
 */
public final class LgcCandClues {

    /** 단서 최대 수. */
    public static final int MAX_HINTS = 5;
    /** 단서마다 예 기존 컬럼명 최대 수. */
    public static final int MAX_SAMPLES = 3;
    private static final ObjectMapper JSON = new ObjectMapper();
    /** 자리 맞춤 점수 — 고정점 하나. 고정점 수가 같으면 토큰 없는 틈에 조각이 남는 맞춤(-1)을 피한다. */
    private static final int ANCHOR_SCORE = 10;
    /** 닮은 고정점 점수 — 아는 토큰 약어와 조각이 글자 순서로 닮았다(예 SMPL ~ SAMPLE, THCK ~ THK). 같은 고정점보다 약하다. */
    private static final int LIKE_SCORE = 5;
    /** 낱말 토큰 고정점 덤 — 점수가 같으면 낱말이 제 조각(표기·등록 약어)에 맞는 묶음을 고른다(예 「Ton 당길이」 UNT_LTH_TON 의 TON). */
    private static final int WORD_BONUS = 1;

    private LgcCandClues() {
    }

    /** 옛 약어 단서 종류. */
    public enum HintKind {
        /** 설명 안 낱말 자리에 놓인 기존 컬럼명 조각. */
        ALIGNED,
        /** 낱말이 이미 용어(등록·사전)이고 그 자리 조각이 그 약어와 같다. */
        MATCHES_TERM,
        /** 자리를 못 맞춘 남은 조각 — 다른 낱말 것일 수 있다. */
        LEFTOVER,
        /** 사람이 정함 — 그 행을 직접 맞췄거나({@link LgcAlign}), 사람 옛 약어({@code OLD_ABBR})가 그 행 컬럼명에 있다. */
        MANUAL
    }

    /** 분해 토큰 하나 — 순번·표기·용어가 정해졌을 때의 약어(아니면 null)·숫자 토큰인가. */
    public record Tok(int seq, String surface, String knownAbbr, boolean numeric) {

        /** 숫자 표시 없는 토큰 — 표기가 숫자만이면 숫자 토큰. */
        public Tok(int seq, String surface, String knownAbbr) {
            this(seq, surface, knownAbbr, surface != null && !surface.isBlank() && digits(surface.trim()));
        }
    }

    /**
     * 단서 계산 한 행 — 기존 컬럼명·설명·낱말 토큰 순번(모르면 0)·분해 토큰·같은 (컬럼명, 설명, 직접 맞춤) 행 수·직접 맞춤(없거나 설명과
     * 어긋나면 null).
     */
    public record Row(String columnName, String desc, int wordSeq, List<Tok> tokens, int cnt, List<LgcAlign.Part> align) {

        public Row(String columnName, String desc, int wordSeq, List<Tok> tokens, int cnt) {
            this(columnName, desc, wordSeq, tokens, cnt, null);
        }

        public Row {
            align = LgcAlign.valid(align, desc, columnName);
            tokens = tokens == null ? List.of() : tokens;
            cnt = Math.max(cnt, 1);
        }
    }

    /** 옛 약어 단서 하나 — 약어, 행 수, 예 기존 컬럼명(최대 {@value #MAX_SAMPLES}), 종류. */
    public record AbbrHint(String abbr, int rows, List<String> samples, HintKind kind) {

        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("abbr", abbr);
            m.put("rows", rows);
            m.put("samples", samples);
            m.put("kind", kind.name());
            return m;
        }
    }

    /**
     * 한 행의 낱말 단서 — 종류(없으면 null)·약어(조각을 {@code _} 로 이은 것, LEFTOVER 면 null)·컬럼명 조각 자리(0부터, {@code _} 로 나눈 빈
     * 아닌 조각 순번)·남은 조각(LEFTOVER 일 때 그 글자).
     */
    public record RowClue(HintKind kind, String abbr, List<Integer> at, List<String> leftover) {

        static final RowClue NONE = new RowClue(null, null, List.of(), List.of());
    }

    // ── 분해 토큰 ───────────────────────────────────────────────────

    /** {@code SPLIT_JSON} 의 토큰. 없거나 깨졌으면 빈 목록. */
    public static List<Tok> tokensOf(String splitJson) {
        List<Tok> out = new ArrayList<>();
        if (splitJson == null || splitJson.isBlank()) {
            return out;
        }
        try {
            for (JsonNode t : JSON.readTree(splitJson).path("tokens")) {
                String abbr = t.hasNonNull("termId") && t.hasNonNull("abbr") ? t.get("abbr").asText() : null;
                String surface = t.hasNonNull("surface") ? t.get("surface").asText() : null;
                out.add(t.has("numeric") ? new Tok(t.path("seq").asInt(0), surface, abbr, t.path("numeric").asBoolean(false))
                        : new Tok(t.path("seq").asInt(0), surface, abbr));
            }
        } catch (Exception e) {
            return new ArrayList<>();
        }
        return out;
    }

    /** 용어가 정해진 토큰 약어(대문자, {@code _} 로 나눈 조각). */
    static List<String> knownAbbrs(List<Tok> tokens) {
        List<String> out = new ArrayList<>();
        for (Tok t : tokens) {
            if (t.knownAbbr() == null) {
                continue;
            }
            out.addAll(abbrParts(t.knownAbbr()));
        }
        return out;
    }

    // ── 옛 약어 단서 — 자리 맞춤 ──────────────────────────────────────

    /**
     * 남은 조각(옛 계산) — 컬럼명 조각(대문자)에서 아는 약어를 한 번씩 빼고, 숫자만인 조각을 뺀 나머지(나온 순서, 겹침 그대로). 자리를 못 맞출 때
     * (낱말 토큰을 못 찾을 때)만 쓴다.
     */
    public static List<String> leftoverParts(Row r) {
        List<String> out = new ArrayList<>();
        for (int i : leftoverAt(r)) {
            out.add(pieces(r.columnName()).get(i));
        }
        return out;
    }

    private static List<Integer> leftoverAt(Row r) {
        List<Integer> out = new ArrayList<>();
        List<String> known = knownAbbrs(r.tokens());
        List<String> ps = pieces(r.columnName());
        for (int i = 0; i < ps.size(); i++) {
            String part = ps.get(i);
            if (digits(part) || known.remove(part)) {
                continue;
            }
            out.add(i);
        }
        return out;
    }

    /**
     * 한 행의 낱말 단서 — 설명 분해 토큰과 컬럼명 조각을 자리로 맞춘다.
     *
     * <ol>
     *   <li>고정점 — 아는 토큰의 약어가 조각과 같으면(여러 조각 약어는 이어진 조각, 끝 조각은 숫자가 더 붙어도 됨: {@code CD2}~{@code CD}),
     *       모르는 토큰의 표기가 조각과 같으면(예 {@code TOP}·{@code L2}), 숫자 토큰이 숫자만인 조각과 같으면 고정점이다. 아는 토큰 약어와 조각이
     *       닮았으면({@link #alike}, 예 SMPL ~ SAMPLE) 약한 고정점이다(낱말 토큰은 빼고). 순서를 지키는 고정점 묶음 중 점수가 가장 큰 것을
     *       고른다({@link #bestChain}).</li>
     *   <li>낱말 토큰이 고정점이면 — 아는 토큰(분해가 아는 약어 또는 {@code wordAbbr})은 {@code MATCHES_TERM}, 표기로 맞은 모르는 토큰은
     *       {@code ALIGNED}.</li>
     *   <li>아니면 낱말이 든 틈(앞뒤 고정점 사이)의 토큰과 조각을 본다. 숫자 토큰은 빼고, 숫자만인 조각은 빼며, 조각 끝 숫자가 설명의 숫자 토큰과
     *       같으면 뗀다(예 {@code SPD1} → {@code SPD}). 낱말 토큰은 아는 약어가 있어도 모르는 토큰으로 센다.
     *     <ul>
     *       <li>틈에 아는 토큰이 없으면 — 모르는 토큰이 하나면 조각 전부가 그 토큰 것({@code TOP_HUE}), 모르는 토큰 수 = 조각 수면 차례로 하나씩.</li>
     *       <li>틈에 고정점이 못 된 아는 토큰이 있으면 — 조각이 하나이고 모르는 토큰이 하나면 그 토큰 것(예 「코일 내경 링 중량」
     *           {@code COIL_SLV_WGT}), 아는·모르는 토큰 수 = 조각 수면 차례로 하나씩(예 「출측 내경 링 코드」 {@code EXIT_SD_SLV_CD}).</li>
     *       <li>그 밖은 자리가 불확실하다 — 틈의 조각이 {@code LEFTOVER}.</li>
     *     </ul>
     *   </li>
     *   <li>낱말이 이어진 토큰 여럿으로 나뉘었으면 토큰마다 맞춰 잇는다({@link #runClue}).</li>
     *   <li>낱말 토큰을 못 찾으면 옛 계산({@link #leftoverParts})이 {@code LEFTOVER}.</li>
     * </ol>
     *
     * @param word     낱말
     * @param wordAbbr 낱말이 이미 용어일 때 그 약어(분해가 몰라도 이것으로 본다). 없으면 null
     */
    public static RowClue clue(Row r, String word, String wordAbbr) {
        return clue(r, word, wordAbbr, Map.of());
    }

    /**
     * {@link #clue(Row, String, String)} 에 사전 약어 주인({@link #abbrOwners})을 더한 것 — 틈이 컬럼명 끝까지일 때, 끝 조각이 다른 사전 용어의
     * 약어이고 그 용어가 설명에 없으면 설명이 빠뜨린 끝말(분류어) 조각으로 보고 낱말 자리에서 뺀다(예 「주간실행계획고정」 {@code EXE_CFM_YN} 의
     * {@code YN} = 여부 → 고정 단서 아님). 뺀 조각만 남으면 {@code LEFTOVER}.
     *
     * @param owners 약어(대문자) → 그 약어를 쓰는 사전 용어명. 없으면 빈 지도
     */
    public static RowClue clue(Row r, String word, String wordAbbr, Map<String, Set<String>> owners) {
        List<String> ps = pieces(r.columnName());
        if (ps.isEmpty()) {
            return RowClue.NONE;
        }
        if (r.align() != null) {
            return manualClue(ps, r, word);
        }
        List<Tok> toks = r.tokens();
        int wi = wordIndex(toks, r.wordSeq(), word);
        if (wi < 0) {
            int[] run = wordRun(toks, r.wordSeq(), word);
            return run != null ? runClue(r, ps, toks, run, owners) : leftoverClue(ps, leftoverAt(r));
        }
        return clueAt(ps, toks, wi, wordAbbr, word, owners);
    }

    /** 직접 맞춘 행 — 사람이 넣은 조각이 단서다. 「약어 없음」으로 두면 단서도 없다. */
    private static RowClue manualClue(List<String> ps, Row r, String word) {
        List<Integer> at = LgcAlign.atOf(r.align(), r.wordSeq(), word);
        if (at.isEmpty()) {
            return RowClue.NONE;
        }
        java.util.Set<String> nums = new java.util.HashSet<>();
        r.align().stream().map(p -> LgcAlign.key(p.surface())).filter(LgcCandClues::digits).map(LgcCandClues::stripZeros).forEach(nums::add);
        return new RowClue(HintKind.MANUAL, String.join("_", at.stream().map(i -> stripNumber(ps.get(i), nums)).toList()), at, List.of());
    }

    /** 맞추기 한 칸 — 낱말, 사전 약어(모르면 null), 컬럼명 조각 자리. */
    public record AlignPart(String surface, String abbr, List<Integer> at) {

        Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("surface", surface);
            m.put("abbr", abbr);
            m.put("at", at);
            return m;
        }
    }

    /**
     * 직접 맞추기 창의 처음 모습(2026-12-23) — 직접 맞춘 행은 그 값, 아니면 지금 분해 토큰으로 설명을 나누고 자리를 맞춘 조각({@code ALIGNED}·
     * {@code MATCHES_TERM})을 넣는다. 분해가 빠뜨린 글자(반려한 낱말 등)도 낱말 한 칸으로 넣어, 이으면 늘 설명과 같다. 조각 하나는 한 낱말에만 넣는다.
     */
    public static List<AlignPart> alignParts(Row r, Map<String, Set<String>> owners) {
        Map<String, String> abbrs = new java.util.HashMap<>();
        r.tokens().stream().filter(t -> t.knownAbbr() != null).forEach(t -> abbrs.putIfAbsent(LgcAlign.key(t.surface()), t.knownAbbr()));
        if (r.align() != null) {
            return r.align().stream().map(p -> new AlignPart(p.surface(), abbrs.get(LgcAlign.key(p.surface())), p.at())).toList();
        }
        String text = r.desc() == null ? "" : r.desc().replaceAll("\\s+", "");
        String upper = text.toUpperCase(Locale.ROOT);
        List<String> ps = pieces(r.columnName());
        Set<Integer> used = new java.util.HashSet<>();
        List<AlignPart> out = new ArrayList<>();
        int pos = 0;
        for (int i = 0; i < r.tokens().size(); i++) {
            Tok t = r.tokens().get(i);
            String k = LgcAlign.key(t.surface());
            int from = k.isEmpty() ? -1 : upper.indexOf(k, pos);
            if (from < 0) {
                continue;
            }
            if (from > pos) {
                out.add(new AlignPart(text.substring(pos, from), null, List.of()));
            }
            RowClue c = ps.isEmpty() ? RowClue.NONE : clueAt(ps, r.tokens(), i, null, t.surface(), owners);
            boolean placed = c.kind() == HintKind.ALIGNED || c.kind() == HintKind.MATCHES_TERM;
            List<Integer> at = placed ? c.at().stream().filter(used::add).toList() : List.of();
            out.add(new AlignPart(text.substring(from, from + k.length()), t.knownAbbr(), at));
            pos = from + k.length();
        }
        if (pos < text.length()) {
            out.add(new AlignPart(text.substring(pos), null, List.of()));
        }
        return out;
    }

    /**
     * 나눈 낱말 단서 — 낱말이 토큰 하나가 아니고 이어진 토큰 여럿(나누기로 「분위기압력」 → 「분위기|압력」)이면 토큰마다 자리를 맞춰 잇는다.
     * 모두 자리가 맞고 조각이 이어지면 {@code ALIGNED}(예 「전체분위기압력」 {@code ALL_ATM_PRS} → 분위기압력 = {@code ATM_PRS}). 하나라도
     * 못 맞추면 옛 계산의 {@code LEFTOVER}.
     */
    private static RowClue runClue(Row r, List<String> ps, List<Tok> toks, int[] run, Map<String, Set<String>> owners) {
        List<String> abbrs = new ArrayList<>();
        List<Integer> at = new ArrayList<>();
        for (int i = run[0]; i < run[0] + run[1]; i++) {
            RowClue c = clueAt(ps, toks, i, null, toks.get(i).surface(), owners);
            boolean placed = c.kind() == HintKind.ALIGNED || c.kind() == HintKind.MATCHES_TERM;
            if (!placed || c.at().isEmpty() || (!at.isEmpty() && c.at().get(0) != at.get(at.size() - 1) + 1)) {
                return leftoverClue(ps, leftoverAt(r));
            }
            abbrs.add(c.abbr());
            at.addAll(c.at());
        }
        return new RowClue(HintKind.ALIGNED, String.join("_", abbrs), at, List.of());
    }

    /** 이어진 토큰 둘 이상의 표기를 붙이면 낱말이 되는 자리 {시작, 토큰 수}. 낱말 자리(wordSeq)에서 시작하는 것을 먼저 본다. 없으면 null. */
    static int[] wordRun(List<Tok> tokens, int wordSeq, String word) {
        if (word == null || word.isBlank()) {
            return null;
        }
        String w = word.replace(" ", "").toUpperCase(Locale.ROOT);
        int[] first = null;
        for (int i = 0; i < tokens.size(); i++) {
            StringBuilder b = new StringBuilder();
            for (int j = i; j < tokens.size() && b.length() < w.length(); j++) {
                String s = tokens.get(j).surface();
                b.append(s == null ? "" : s.trim().toUpperCase(Locale.ROOT));
                if (j > i && b.toString().equals(w)) {
                    int[] run = {i, j - i + 1};
                    if (tokens.get(i).seq() == wordSeq) {
                        return run;
                    }
                    first = first == null ? run : first;
                }
            }
        }
        return first;
    }

    /** 토큰 {@code wi} 를 낱말로 보고 자리를 맞춘다({@link #clue} 의 본체). */
    private static RowClue clueAt(List<String> ps, List<Tok> toks, int wi, String wordAbbr, String word,
            Map<String, Set<String>> owners) {
        String wAbbr = toks.get(wi).knownAbbr() != null ? toks.get(wi).knownAbbr() : blankToNull(wordAbbr);

        // 고정점 후보 {토큰, 조각 시작, 조각 수, 점수}
        List<int[]> cands = new ArrayList<>();
        for (int i = 0; i < toks.size(); i++) {
            Tok t = toks.get(i);
            String s = t.surface() == null ? "" : t.surface().trim();
            if (s.isEmpty()) {
                continue;
            }
            String abbr = i == wi ? wAbbr : t.knownAbbr();
            for (int j = 0; j < ps.size(); j++) {
                int k = anchorLen(t, s, abbr, ps, j);
                if (k > 0) {
                    cands.add(new int[] {i, j, k, i == wi ? ANCHOR_SCORE + WORD_BONUS : ANCHOR_SCORE});
                } else if (i != wi && abbr != null && alike(abbr, ps.get(j))) {
                    cands.add(new int[] {i, j, 1, LIKE_SCORE});
                }
            }
        }
        List<int[]> chain = bestChain(cands, toks, ps);

        for (int[] a : chain) {
            if (a[0] == wi) {
                List<Integer> at = range(a[1], a[2]);
                String joined = String.join("_", ps.subList(a[1], a[1] + a[2]));
                return wAbbr != null ? new RowClue(HintKind.MATCHES_TERM, String.join("_", abbrParts(wAbbr)), at, List.of())
                        : new RowClue(HintKind.ALIGNED, joined, at, List.of());
            }
        }
        // 낱말이 든 틈
        int ti0 = -1;
        int pj0 = 0;
        int ti1 = toks.size();
        int pj1 = ps.size();
        for (int[] a : chain) {
            if (a[0] < wi) {
                ti0 = a[0];
                pj0 = a[1] + a[2];
            } else {
                ti1 = a[0];
                pj1 = a[1];
                break;
            }
        }
        List<Integer> unknown = new ArrayList<>();
        List<Integer> gapToks = new ArrayList<>();
        int knownCnt = 0;
        for (int i = ti0 + 1; i < ti1; i++) {
            Tok t = toks.get(i);
            String s = t.surface() == null ? "" : t.surface().trim();
            if (s.isEmpty() || t.numeric() || digits(s)) {
                continue;
            }
            gapToks.add(i);
            if (i != wi && t.knownAbbr() != null) {
                knownCnt++;
            } else {
                unknown.add(i);
            }
        }
        java.util.Set<String> nums = numericValues(toks);
        List<Integer> gapAt = new ArrayList<>();
        List<String> gapPs = new ArrayList<>();
        for (int j = pj0; j < pj1; j++) {
            String p = ps.get(j);
            if (digits(p)) {
                continue;
            }
            gapAt.add(j);
            gapPs.add(stripNumber(p, nums));
        }
        // 설명이 빠뜨린 끝말 — 틈이 컬럼명 끝까지면 끝 조각부터, 다른 사전 용어 약어이고 그 용어가 설명에 없는 조각을 뺀다
        List<Integer> elidedAt = new ArrayList<>();
        List<String> elided = new ArrayList<>();
        while (pj1 == ps.size() && !gapAt.isEmpty() && elided(gapPs.get(gapPs.size() - 1), word, toks, owners)) {
            elidedAt.add(0, gapAt.remove(gapAt.size() - 1));
            elided.add(0, gapPs.remove(gapPs.size() - 1));
        }
        if (gapAt.isEmpty()) {
            return elided.isEmpty() ? RowClue.NONE : new RowClue(HintKind.LEFTOVER, null, elidedAt, elided);
        }
        if (!unknown.contains(wi)) {
            return new RowClue(HintKind.LEFTOVER, null, gapAt, gapPs);
        }
        int mine;
        if (knownCnt == 0 && unknown.size() == 1) {
            return new RowClue(HintKind.ALIGNED, String.join("_", gapPs), gapAt, List.of());
        } else if (knownCnt == 0 && unknown.size() == gapAt.size()) {
            mine = unknown.indexOf(wi);
        } else if (knownCnt > 0 && unknown.size() == 1 && gapAt.size() == 1) {
            mine = 0;
        } else if (knownCnt > 0 && gapToks.size() == gapAt.size()) {
            mine = gapToks.indexOf(wi);
        } else {
            return new RowClue(HintKind.LEFTOVER, null, gapAt, gapPs);
        }
        return new RowClue(HintKind.ALIGNED, gapPs.get(mine), List.of(gapAt.get(mine)), List.of());
    }

    /**
     * 조각이 다른 사전 용어의 약어이고, 그 용어가 낱말도 아니고 설명 토큰에도 없는가. 낱말이 그 용어로 시작하거나 끝나면(예 「개수」 = 개 + 수,
     * {@code CNT} 주인 「수」) 낱말 자기 조각이라 빼지 않는다(2026-12-22 — 「입고개수」 {@code WHS_CNT} 에서 {@code CNT} 를 빼고 {@code WHS}
     * 를 개수 단서로 잡던 문제).
     */
    private static boolean elided(String piece, String word, List<Tok> toks, Map<String, Set<String>> owners) {
        Set<String> names = owners.get(piece.toUpperCase(Locale.ROOT));
        if (names == null || names.isEmpty()) {
            return false;
        }
        if (word != null) {
            String w = word.trim();
            for (String nm : names) {
                if (!nm.isBlank() && (w.equals(nm) || w.endsWith(nm) || w.startsWith(nm))) {
                    return false;
                }
            }
        }
        for (Tok t : toks) {
            String s = t.surface() == null ? "" : t.surface().trim();
            if (names.contains(s) || (t.knownAbbr() != null && abbrParts(t.knownAbbr()).contains(piece.toUpperCase(Locale.ROOT)))) {
                return false;
            }
        }
        return true;
    }

    /** 사전 약어 주인 — 조각 하나인 약어(대문자) → 그 약어를 쓰는 용어명. 사전이 없으면 빈 지도. */
    public static Map<String, Set<String>> abbrOwners(TermDictionary dict) {
        Map<String, Set<String>> out = new java.util.HashMap<>();
        if (dict == null) {
            return out;
        }
        for (TermEntry t : dict.all()) {
            if (t.engAbbr() == null || t.termName() == null || t.engAbbr().contains("_")) {
                continue;
            }
            out.computeIfAbsent(t.engAbbr().trim().toUpperCase(Locale.ROOT), k -> new LinkedHashSet<>()).add(t.termName().trim());
        }
        return out;
    }

    private static RowClue leftoverClue(List<String> ps, List<Integer> at) {
        if (at.isEmpty()) {
            return RowClue.NONE;
        }
        List<String> parts = new ArrayList<>();
        for (int i : at) {
            parts.add(ps.get(i));
        }
        return new RowClue(HintKind.LEFTOVER, null, at, parts);
    }

    /** 토큰 하나가 조각 {@code j} 부터 고정점이 되는 조각 수(아니면 0). */
    private static int anchorLen(Tok t, String surface, String abbr, List<String> ps, int j) {
        if (abbr != null) {
            List<String> parts = abbrParts(abbr);
            if (parts.isEmpty() || j + parts.size() > ps.size()) {
                return 0;
            }
            for (int x = 0; x < parts.size(); x++) {
                String p = ps.get(j + x);
                boolean last = x == parts.size() - 1;
                if (!p.equals(parts.get(x)) && !(last && withDigits(p, parts.get(x)))) {
                    return 0;
                }
            }
            return parts.size();
        }
        String u = surface.toUpperCase(Locale.ROOT);
        String p = ps.get(j);
        if (t.numeric() || digits(u)) {
            return digits(p) && digits(u) && stripZeros(p).equals(stripZeros(u)) ? 1 : 0;
        }
        return p.equals(u) ? 1 : 0;
    }

    /**
     * 순서를 지키는 고정점 묶음 — 고정점 점수(같음 {@value #ANCHOR_SCORE}, 낱말 토큰은 {@value #WORD_BONUS} 더, 닮음
     * {@value #LIKE_SCORE}) 합에서 토큰 없는 틈에 조각이 남는 틈 수를 뺀 점수가 가장 큰 것. 같으면 뒤 고정점을 고른다(한국어 설명은 끝말이
     * 컬럼명 끝 약어인 일이 많다 — 「종류구분」 TP 는 구분). 후보가 많지 않아(토큰·조각 수십 개) 두 겹 반복으로 푼다. 후보 칸 = {토큰, 조각 시작,
     * 조각 수, 점수}.
     */
    private static List<int[]> bestChain(List<int[]> cands, List<Tok> toks, List<String> ps) {
        int n = cands.size();
        cands.sort((a, b) -> a[0] != b[0] ? Integer.compare(a[0], b[0]) : Integer.compare(a[1], b[1]));
        int[] score = new int[n];
        int[] prev = new int[n];
        for (int a = 0; a < n; a++) {
            int[] ca = cands.get(a);
            score[a] = ca[3] - orphan(toks, ps, -1, 0, ca[0], ca[1]);
            prev[a] = -1;
            for (int b = 0; b < a; b++) {
                int[] cb = cands.get(b);
                if (cb[0] >= ca[0] || cb[1] + cb[2] > ca[1]) {
                    continue;
                }
                int s = score[b] + ca[3] - orphan(toks, ps, cb[0], cb[1] + cb[2], ca[0], ca[1]);
                if (s >= score[a]) {
                    score[a] = s;
                    prev[a] = b;
                }
            }
        }
        int best = -1;
        int bestScore = -orphan(toks, ps, -1, 0, toks.size(), ps.size());
        for (int a = 0; a < n; a++) {
            int[] ca = cands.get(a);
            int s = score[a] - orphan(toks, ps, ca[0], ca[1] + ca[2], toks.size(), ps.size());
            if (s > bestScore || (best >= 0 && s == bestScore)) {
                bestScore = s;
                best = a;
            }
        }
        List<int[]> out = new ArrayList<>();
        for (int a = best; a >= 0; a = prev[a]) {
            out.add(0, cands.get(a));
        }
        return out;
    }

    /** 틈 (토큰 ti0, ti1) · [조각 pj0, pj1) 에 숫자 아닌 조각이 있는데 숫자 아닌 토큰이 없으면 1. */
    private static int orphan(List<Tok> toks, List<String> ps, int ti0, int pj0, int ti1, int pj1) {
        boolean piece = false;
        for (int j = pj0; j < pj1 && !piece; j++) {
            piece = !digits(ps.get(j));
        }
        if (!piece) {
            return 0;
        }
        for (int i = ti0 + 1; i < ti1; i++) {
            Tok t = toks.get(i);
            String s = t.surface() == null ? "" : t.surface().trim();
            if (!s.isEmpty() && !t.numeric() && !digits(s)) {
                return 0;
            }
        }
        return 1;
    }

    /**
     * 옛 약어 단서 — 행마다 {@link #clue} 를 행 수로 센다. {@code ALIGNED}·{@code MATCHES_TERM} 을 한 무리로 행 수 많은 순이고, 둘 다 없을 때만
     * {@code LEFTOVER}(남은 조각 하나씩, 행 수 많은 순)를 싣는다. 같은 행 수면 먼저 나온 순, 최대 {@code max}개. 예 컬럼명은 먼저 나온 행 순.
     *
     * @param word     낱말
     * @param wordAbbr 낱말이 이미 용어일 때 그 약어. 없으면 null
     */
    public static List<AbbrHint> abbrHints(List<Row> rows, String word, String wordAbbr, int max) {
        return abbrHints(rows, word, wordAbbr, max, Map.of());
    }

    /** {@link #abbrHints(List, String, String, int)} 에 사전 약어 주인({@link #abbrOwners})을 더한 것 — 설명이 빠뜨린 끝말 조각을 낱말 단서에서 뺀다. */
    public static List<AbbrHint> abbrHints(List<Row> rows, String word, String wordAbbr, int max, Map<String, Set<String>> owners) {
        Map<String, Integer> count = new LinkedHashMap<>();
        Map<String, LinkedHashSet<String>> samples = new LinkedHashMap<>();
        for (Row r : rows) {
            RowClue c = clue(r, word, wordAbbr, owners);
            if (c.kind() == null) {
                continue;
            }
            List<String> abbrs = c.kind() == HintKind.LEFTOVER ? c.leftover() : List.of(c.abbr());
            for (String a : abbrs) {
                String key = c.kind().name() + ":" + a;
                count.merge(key, r.cnt(), Integer::sum);
                LinkedHashSet<String> s = samples.computeIfAbsent(key, k -> new LinkedHashSet<>());
                if (s.size() < MAX_SAMPLES) {
                    s.add(r.columnName().trim());
                }
            }
        }
        // 직접 맞춘 약어와 같은 자동 단서는 하나로 합친다
        for (String k : List.copyOf(count.keySet())) {
            String manual = HintKind.MANUAL.name() + k.substring(k.indexOf(':'));
            if (!k.equals(manual) && count.containsKey(manual)) {
                count.merge(manual, count.remove(k), Integer::sum);
            }
        }
        List<String> order = new ArrayList<>(count.keySet());
        boolean aligned = order.stream().anyMatch(k -> !k.startsWith(HintKind.LEFTOVER.name() + ":"));
        List<String> sorted = new ArrayList<>(order.stream().filter(k -> !aligned || !k.startsWith(HintKind.LEFTOVER.name() + ":")).toList());
        sorted.sort((a, b) -> {
            // 자리 맞춤(ALIGNED)과 등록 약어 일치(MATCHES_TERM)는 한 무리로 행 수 많은 순 — 예: Code 는 CD ✓(182행)가 NO(5행)보다 앞
            // 직접 맞춘 것이 맨 앞
            int c = Boolean.compare(kindOf(b) == HintKind.MANUAL, kindOf(a) == HintKind.MANUAL);
            if (c == 0) {
                c = Boolean.compare(kindOf(a) == HintKind.LEFTOVER, kindOf(b) == HintKind.LEFTOVER);
            }
            if (c == 0) {
                c = Integer.compare(count.get(b), count.get(a));
            }
            return c != 0 ? c : Integer.compare(order.indexOf(a), order.indexOf(b));
        });
        List<AbbrHint> out = new ArrayList<>();
        for (String k : sorted.size() > max ? sorted.subList(0, max) : sorted) {
            out.add(new AbbrHint(k.substring(k.indexOf(':') + 1), count.get(k), List.copyOf(samples.get(k)), kindOf(k)));
        }
        return out;
    }

    /** 사람이 정한 옛 약어가 놓인 조각 자리 — 이어진 조각. 컬럼명에 없으면 빈 목록. */
    static List<Integer> manualAt(String columnName, String manual) {
        if (manual == null || manual.isBlank()) {
            return List.of();
        }
        List<String> ps = pieces(columnName);
        List<String> want = abbrParts(manual);
        int at = want.isEmpty() ? -1 : java.util.Collections.indexOfSubList(ps, want);
        return at < 0 ? List.of() : range(at, want.size());
    }

    /**
     * 화면 단서에 사람이 정한 옛 약어를 얹는다(2026-12-23) — 첫째 단서가 되고(행 수 = 그 조각이 있는 행), 자리 불확실한 남은 조각은 뺀다. 유추
     * 입력({@code LgcInferJdbcStore.withManual})과 같은 규칙이다. 정하지 않았으면 그대로.
     */
    static List<AbbrHint> withManual(List<AbbrHint> hints, List<Row> rows, String manual) {
        if (manual == null || manual.isBlank()) {
            return hints;
        }
        int cnt = 0;
        LinkedHashSet<String> samples = new LinkedHashSet<>();
        for (Row r : rows) {
            if (!manualAt(r.columnName(), manual).isEmpty()) {
                cnt += r.cnt();
                if (samples.size() < MAX_SAMPLES) {
                    samples.add(r.columnName().trim());
                }
            }
        }
        List<AbbrHint> out = new ArrayList<>();
        out.add(new AbbrHint(manual, cnt, List.copyOf(samples), HintKind.MANUAL));
        hints.stream().filter(h -> h.kind() != HintKind.LEFTOVER && !h.abbr().equalsIgnoreCase(manual)).limit(MAX_HINTS - 1L).forEach(out::add);
        return out;
    }

    private static HintKind kindOf(String key) {
        return HintKind.valueOf(key.substring(0, key.indexOf(':')));
    }

    // ── 조각 도우미 ─────────────────────────────────────────────────

    /** 컬럼명 조각 — 대문자, {@code _} 로 나눈 빈 아닌 조각. */
    static List<String> pieces(String columnName) {
        List<String> out = new ArrayList<>();
        if (columnName == null) {
            return out;
        }
        for (String p : columnName.trim().toUpperCase(Locale.ROOT).split("_+")) {
            if (!p.isEmpty()) {
                out.add(p);
            }
        }
        return out;
    }

    private static List<String> abbrParts(String abbr) {
        List<String> out = new ArrayList<>();
        for (String a : abbr.trim().toUpperCase(Locale.ROOT).split("_+")) {
            if (!a.isEmpty()) {
                out.add(a);
            }
        }
        return out;
    }

    /**
     * 아는 약어와 조각이 닮았는가 — 한 단어 약어이고, 첫 글자가 같고, 짧은 쪽(2자 이상)이 긴 쪽의 글자 순서 안에 든다(예 SMPL ~ SAMPLE,
     * THCK ~ THK). 그 조각은 그 아는 토큰 자리로 본다.
     */
    private static boolean alike(String abbr, String piece) {
        String a = abbr.trim().toUpperCase(Locale.ROOT);
        if (a.contains("_") || a.length() < 2 || piece.length() < 2 || a.charAt(0) != piece.charAt(0) || digits(piece)) {
            return false;
        }
        String shortS = a.length() <= piece.length() ? a : piece;
        String longS = shortS == a ? piece : a;
        int x = 0;
        for (int y = 0; y < longS.length() && x < shortS.length(); y++) {
            if (longS.charAt(y) == shortS.charAt(x)) {
                x++;
            }
        }
        return x == shortS.length();
    }

    /** 조각이 {@code base} 뒤에 숫자만 붙은 것인가(예 CD2 ~ CD). */
    private static boolean withDigits(String piece, String base) {
        return piece.length() > base.length() && piece.startsWith(base) && digits(piece.substring(base.length()));
    }

    /** 설명의 숫자 토큰 값(앞 0 뗌). */
    private static java.util.Set<String> numericValues(List<Tok> toks) {
        java.util.Set<String> out = new java.util.HashSet<>();
        for (Tok t : toks) {
            String s = t.surface() == null ? "" : t.surface().trim();
            if (!s.isEmpty() && digits(s)) {
                out.add(stripZeros(s));
            }
        }
        return out;
    }

    /** 조각 끝 숫자가 설명의 숫자 토큰과 같으면 뗀다(앞에 영문이 남을 때만). 예 SPD1 + 「1」 → SPD. */
    private static String stripNumber(String piece, java.util.Set<String> nums) {
        int i = piece.length();
        while (i > 0 && Character.isDigit(piece.charAt(i - 1))) {
            i--;
        }
        if (i == piece.length() || i == 0 || !nums.contains(stripZeros(piece.substring(i)))) {
            return piece;
        }
        return piece.substring(0, i);
    }

    private static List<Integer> range(int from, int len) {
        List<Integer> out = new ArrayList<>(len);
        for (int i = from; i < from + len; i++) {
            out.add(i);
        }
        return out;
    }

    static boolean digits(String s) {
        return !s.isEmpty() && s.chars().allMatch(Character::isDigit);
    }

    private static String stripZeros(String s) {
        return s.replaceFirst("^0+(?=.)", "");
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    // ── 낱말 자리·주변 말 ─────────────────────────────────────────────

    /**
     * 낱말 토큰 위치 — 순번이 맞고 표기가 낱말로 시작하면 그 토큰, 아니면 표기가 낱말과 같은 첫 토큰(대소문자 무시). 없으면 -1.
     */
    static int wordIndex(List<Tok> tokens, int wordSeq, String word) {
        if (word == null || word.isBlank()) {
            return -1;
        }
        String w = word.trim().toUpperCase(Locale.ROOT);
        if (wordSeq > 0) {
            for (int i = 0; i < tokens.size(); i++) {
                Tok t = tokens.get(i);
                if (t.seq() == wordSeq && t.surface() != null && t.surface().trim().toUpperCase(Locale.ROOT).startsWith(w)) {
                    return i;
                }
            }
        }
        for (int i = 0; i < tokens.size(); i++) {
            String s = tokens.get(i).surface();
            if (s != null && s.trim().equalsIgnoreCase(w)) {
                return i;
            }
        }
        return -1;
    }

    /** 토큰마다 설명 안 자리 [시작, 끝) — 앞에서부터 차례로 찾는다. 못 찾은 토큰은 null(다음 토큰은 그 자리부터 다시 찾는다). */
    static int[][] spans(String desc, List<Tok> tokens) {
        int[][] out = new int[tokens.size()][];
        if (desc == null) {
            return out;
        }
        int cursor = 0;
        for (int i = 0; i < tokens.size(); i++) {
            String s = tokens.get(i).surface() == null ? "" : tokens.get(i).surface().trim();
            if (s.isEmpty()) {
                continue;
            }
            int at = indexOfIgnoreCase(desc, s, cursor);
            if (at >= 0) {
                out[i] = new int[] {at, at + s.length()};
                cursor = at + s.length();
            }
        }
        return out;
    }

    /** 설명 안 낱말 자리 [시작, 끝) — 분해 토큰 자리, 없으면 처음 나온 자리(대소문자 무시). 못 찾으면 null. */
    public static int[] wordSpan(String desc, List<Tok> tokens, int wordSeq, String word) {
        if (desc == null || word == null || word.isBlank()) {
            return null;
        }
        int i = wordIndex(tokens, wordSeq, word);
        if (i >= 0) {
            int[] s = spans(desc, tokens)[i];
            if (s != null) {
                return s;
            }
        }
        String w = word.trim();
        int at = indexOfIgnoreCase(desc, w, 0);
        return at < 0 ? null : new int[] {at, at + w.length()};
    }

    /**
     * 주변 말 — 행마다 낱말 토큰과 바로 앞·바로 뒤 토큰(숫자만인 토큰은 뺌)을 이은 설명 글에 행 수만큼 표를 주고, 가장 많은 것(같으면 먼저 나온
     * 것). 설명에서 자리를 못 찾으면 표기를 그대로 잇는다. 없으면 null.
     */
    public static String context(List<Row> rows, String word) {
        Map<String, Integer> votes = new LinkedHashMap<>();
        for (Row r : rows) {
            List<Tok> toks = r.tokens();
            int i = wordIndex(toks, r.wordSeq(), word);
            if (i < 0) {
                continue;
            }
            int[][] sp = spans(r.desc(), toks);
            for (int j : new int[] {i - 1, i + 1}) {
                if (j < 0 || j >= toks.size()) {
                    continue;
                }
                String sj = toks.get(j).surface() == null ? "" : toks.get(j).surface().trim();
                if (sj.isEmpty() || sj.chars().allMatch(Character::isDigit)) {
                    continue;
                }
                String text;
                if (sp[i] != null && sp[j] != null) {
                    text = r.desc().substring(Math.min(sp[i][0], sp[j][0]), Math.max(sp[i][1], sp[j][1])).trim();
                } else {
                    String si = toks.get(i).surface().trim();
                    text = j < i ? sj + si : si + sj;
                }
                votes.merge(text, r.cnt(), Integer::sum);
            }
        }
        String best = null;
        int bestN = 0;
        for (Map.Entry<String, Integer> e : votes.entrySet()) {
            if (e.getValue() > bestN) {
                best = e.getKey();
                bestN = e.getValue();
            }
        }
        return best;
    }

    private static int indexOfIgnoreCase(String text, String part, int from) {
        int n = part.length();
        for (int at = Math.max(from, 0); at + n <= text.length(); at++) {
            if (text.regionMatches(true, at, part, 0, n)) {
                return at;
            }
        }
        return -1;
    }
}
