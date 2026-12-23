package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static com.dongkuk.dmes.mdm.common.support.MdmErrors.invalid;

import com.dongkuk.dmes.mdm.dma.naming.TermCandidate;
import com.dongkuk.dmes.mdm.dma.naming.TermDictionary;
import com.dongkuk.dmes.mdm.dma.naming.TermEntry;
import com.dongkuk.dmes.mdm.dma.naming.TokenStatus;
import com.dongkuk.dmes.mdm.dma.support.TermSurfaces;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 용어 대상(P2) 규칙 — 순수 함수(설계 §8, 기능설계서 §4·§8.2). 분해 결과에서 용어 대상 낱말 뽑기, 반려 낱말 빼기, 확정 값 다듬기,
 * 자동 검사(XV-101~107), 추천 합성어 계산, 참고 사전 머리 글자 맞추기.
 */
public final class LgcCandRules {

    public static final String NEW = "NEW";
    public static final String INFERRED = "INFERRED";
    public static final String CONFIRMED = "CONFIRMED";
    public static final String REGISTERED = "REGISTERED";
    public static final String HOLD = "HOLD";
    public static final String REJECTED = "REJECTED";
    /** 나눔 — 붙여 쓴 덩어리를 사람이 조각으로 나눴다(2026-12-21). 확정 값 {@code {action: SPLIT, parts}} 이 분해 규칙이 된다. */
    public static final String SPLIT = "SPLIT";
    /** 나눔 확정 값의 조치 표시(용어 조치 5종이 아니다). */
    public static final String SPLIT_ACTION = "SPLIT";
    /** 화면 상태 탭 순서. */
    public static final List<String> STATS = List.of(NEW, INFERRED, CONFIRMED, REGISTERED, HOLD, REJECTED, SPLIT);
    /** 아직 끝나지 않은 대상 — 분해를 다시 하면 걸린 컬럼 연결을 새로 만든다. */
    public static final List<String> OPEN = List.of(NEW, INFERRED, CONFIRMED, HOLD);

    public static final String ALIAS = "ALIAS";
    public static final String SYNONYM = "SYNONYM";
    public static final String NEW_TERM = "NEW_TERM";
    public static final String COMPOUND = "COMPOUND";
    public static final String NOT_TERM = "NOT_TERM";
    public static final List<String> ACTIONS = List.of(ALIAS, SYNONYM, NEW_TERM, COMPOUND, NOT_TERM);

    /** 확정 값에서 「사람 수정」을 비교하는 칸. */
    static final List<String> FIX_FIELDS = List.of("action", "termName", "engAbbr", "engName", "definition", "aliases", "synonyms",
            "repTermId", "partAbbrs", "parts");
    /** 확정 값 조치 — 용어 조치 5종 + 나누기(2026-12-21, LLM 이 붙여 쓴 덩어리를 자르자고 제안, 등록하면 나눔). */
    public static final List<String> FIX_ACTIONS = List.of(ALIAS, SYNONYM, NEW_TERM, COMPOUND, NOT_TERM, SPLIT_ACTION);
    /** 나누기 조치 검사 코드 — 조각 2개 미만·이은 글자가 낱말과 다름. */
    public static final String SPLIT_PARTS = "SPLIT_PARTS";
    /** 별칭·동의어 목록 상한 — 개수·한 말 글자 수(유추 값 검사와 같다). */
    public static final int SURFACES_MAX = 10;
    public static final int SURFACE_MAX = 100;
    private static final Pattern HANGUL = Pattern.compile("[\\uAC00-\\uD7A3\\u3131-\\u318E]");
    /** 낱말 칸 길이(TB_MDM_TERM_CAND.WORD VARCHAR2(200 CHAR)). */
    static final int WORD_MAX = 200;

    private static final Pattern ABBR = Pattern.compile("[A-Z0-9]+");
    private static final Pattern TRAILING_DIGITS = Pattern.compile("\\d+$");
    private static final Pattern PAREN = Pattern.compile("\\([^)]*\\)");

    private LgcCandRules() {
    }

    // ── 용어 대상 낱말 뽑기 ─────────────────────────────────────────

    /** 분해 결과에서 나온 용어 대상 낱말 하나 — 표기와 설명 안 첫 순번. */
    public record Word(String surface, int seq) {
    }

    /**
     * 정방향 분해({@code mode=FORWARD}) 토큰 중 모르는 낱말({@code UNKNOWN}, 숫자만인 낱말 뺌)을 순서대로. 대소문자만 다른 낱말은 하나로 본다
     * (첫 순번). 역분해(설명 없음 — 기존 물리명 조각)는 용어 대상이 아니다(설계 §7.2, 사람이 확정). 약어만 없는 등록 용어({@code NO_ABBR})는
     * 용어 관리에서 약어를 채울 일이라 넣지 않는다.
     */
    public static List<Word> candWords(Object split) {
        return candWords(split, List::of);
    }

    /**
     * {@link #candWords(Object)} 에 덩어리 나누기를 더한 것(2026-12-21) — 모르는 덩어리마다 {@code expand} 가 돌려준 낱말(덮지 못한 조각,
     * 없으면 덩어리 그대로)을 같은 순번으로 넣는다. 추가 낱말(사람이 넣은 열린 대상, {@code CANDIDATE})로 찾은 토큰도 그 낱말 그대로 넣는다
     * (2026-12-21, 낱말 바꾸기) — 다시 이을 때 그 대상의 연결이 지워진 채로 남지 않게 한다.
     */
    public static List<Word> candWords(Object split, java.util.function.Function<String, List<String>> expand) {
        if (!(split instanceof Map<?, ?> m) || !"FORWARD".equals(m.get("mode")) || !(m.get("tokens") instanceof List<?> tokens)) {
            return List.of();
        }
        Map<String, Word> out = new LinkedHashMap<>();
        int i = 0;
        for (Object o : tokens) {
            i++;
            if (!(o instanceof Map<?, ?> t) || Boolean.TRUE.equals(t.get("numeric"))) {
                continue;
            }
            String status = String.valueOf(t.get("status"));
            boolean candidate = TokenStatus.CANDIDATE.name().equals(status);
            if (!candidate && !TokenStatus.UNKNOWN.name().equals(status)) {
                continue;
            }
            String surface = wordOf(t.get("surface") == null ? null : t.get("surface").toString());
            if (surface == null) {
                continue;
            }
            int seq = t.get("seq") instanceof Number n ? n.intValue() : i;
            List<String> words = candidate ? List.of(surface) : expand.apply(surface);
            for (String w : words == null ? List.of(surface) : words) { // 빈 목록 = 다 덮임(숫자만 남음), 모을 낱말 없음
                String v = wordOf(w);
                if (v != null) {
                    out.putIfAbsent(v.toUpperCase(Locale.ROOT), new Word(v, seq));
                }
            }
        }
        return List.copyOf(out.values());
    }

    // ── 덩어리 나누기(2026-12-21) ──────────────────────────────────

    /** 숫자만인 조각 — 낱말이 아니다(사람이 「1은 생각 안 해도 된다」). */
    public static boolean digitsOnly(String part) {
        return part != null && !part.isBlank() && part.trim().chars().allMatch(ch -> ch >= '0' && ch <= '9');
    }

    /**
     * 사전 조각 → 용어 대상으로 모을 낱말. 덮인 조각이 하나도 없으면(숫자 빼고) 덩어리 그대로 하나다. 덮인 조각이 있으면 덮지 못한 숫자 아닌
     * 조각과 추가 낱말(사람이 넣은 열린 대상)로 덮인 조각이다 — 추가 낱말 조각은 그 대상에 잇는다(2026-12-21, 낱말 바꾸기).
     * 사전 조각만 덮였으면(숫자만 남음) 모을 낱말이 없다.
     */
    public static List<String> uncoveredWords(String chunk, List<com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.ChunkPiece> pieces) {
        if (pieces == null || pieces.stream().noneMatch(com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.ChunkPiece::covered)) {
            return List.of(stripEdgeDigits(chunk));
        }
        return pieces.stream().filter(p -> p.extra() || (!p.covered() && !p.digits()))
                .map(p -> p.extra() ? p.surface() : stripEdgeDigits(p.surface())).distinct().toList();
    }

    private static final java.util.regex.Pattern TRAIL_DIGITS = java.util.regex.Pattern.compile("^(.*?)\\d+$");
    private static final java.util.regex.Pattern LEAD_DIGITS = java.util.regex.Pattern.compile("^\\d+(.*)$");

    /**
     * 용어 대상 낱말 앞뒤의 숫자를 뗀다(2026-12-21, 「숫자는 생각 안 해도 된다」) — 「전면1」 → 「전면」, 「SET1」 → 「SET」.
     * 떼고 남은 글자가 2자 미만이면 그대로 둔다(「L2」 는 낱말이다).
     */
    static String stripEdgeDigits(String word) {
        if (word == null) {
            return null;
        }
        String w = word;
        java.util.regex.Matcher t = TRAIL_DIGITS.matcher(w);
        if (t.matches() && t.group(1).length() >= 2) {
            w = t.group(1);
        }
        java.util.regex.Matcher l = LEAD_DIGITS.matcher(w);
        if (l.matches() && l.group(1).length() >= 2) {
            w = l.group(1);
        }
        return w;
    }

    /**
     * 나누기 조각 목록 — 글자 목록, {@code [{word}]}·{@code [{part}]} 목록, 「a/b」 글 모두 받는다. 빈칸을 떼고 빈 조각은 뺀다(검사 없음).
     */
    public static List<String> partWords(Object raw) {
        List<String> out = new ArrayList<>();
        if (raw instanceof Collection<?> c) {
            for (Object o : c) {
                Object w = o instanceof Map<?, ?> m ? (m.get("word") != null ? m.get("word") : m.get("part")) : o;
                if (w != null) {
                    String x = w.toString().replaceAll("\\s+", "");
                    if (!x.isEmpty()) {
                        out.add(x);
                    }
                }
            }
        } else if (raw instanceof String s) {
            for (String x : s.split("/")) {
                String y = x.replaceAll("\\s+", "");
                if (!y.isEmpty()) {
                    out.add(y);
                }
            }
        }
        return out;
    }

    /** 조각을 이은 글자가 낱말과 같은지(빈칸·대소문자 무시, 2개 이상). */
    public static boolean partsJoin(String word, List<String> parts) {
        if (parts == null || parts.size() < 2) {
            return false;
        }
        String joined = String.join("", parts).replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
        String w = word == null ? "" : word.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
        return joined.equals(w);
    }

    /**
     * 나눈 조각 다듬기 — 앞뒤 빈칸을 떼고 빈 조각은 뺀다. 2개 이상이어야 하고, 빈칸을 빼고 이은 글자가 낱말과 같아야 한다(대소문자 무시).
     * 어긋나면 막는다(MDM021).
     */
    public static List<String> splitParts(String word, List<String> raw) {
        List<String> parts = raw == null ? List.of()
                : raw.stream().filter(Objects::nonNull).map(x -> x.replaceAll("\\s+", "")).filter(x -> !x.isEmpty()).toList();
        if (parts.size() < 2) {
            throw invalid("조각을 2개 이상 주세요");
        }
        String joined = String.join("", parts).toUpperCase(Locale.ROOT);
        String w = word == null ? "" : word.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
        if (!joined.equals(w)) {
            throw invalid("조각을 이은 글자가 낱말과 다릅니다: " + String.join("/", parts) + " ≠ " + word);
        }
        return parts;
    }

    /**
     * 낱말 바꾸기(2026-12-21, {@code candRename}) 새 낱말 다듬기·검사 — 「/」 로 나눈 말도 받고, 빈칸을 빼고, 대소문자만 다른 말은 하나로 본다.
     * 막는 경우(MDM021): 낱말이 없음, 지금 낱말과 같은 말, 숫자만인 말·숫자 자리({N}), {@value #WORD_MAX}자 넘음, 걸린 행 다듬은 설명에 없는 말,
     * 어느 말도 지금 낱말을 품거나 설명 안에서 지금 낱말과 겹치지 않음(「누」 → 누계량·누계 는 되고, 량 하나만은 안 됨).
     *
     * @param cleanCmts 걸린 행의 다듬은 설명
     */
    public static List<String> renameWords(String word, List<String> raw, Collection<String> cleanCmts) {
        Map<String, String> uniq = new LinkedHashMap<>();
        if (raw != null) {
            for (String r : raw) {
                for (String x : r == null ? new String[0] : r.split("/")) {
                    String w = x.replaceAll("\\s+", "");
                    if (!w.isEmpty()) {
                        uniq.putIfAbsent(w.toUpperCase(Locale.ROOT), w);
                    }
                }
            }
        }
        if (uniq.isEmpty()) {
            throw invalid("바꿀 낱말을 주세요");
        }
        String oldKey = word == null ? "" : word.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
        List<String> texts = cleanCmts == null ? List.of() : cleanCmts.stream().filter(Objects::nonNull)
                .map(c -> c.replaceAll("\\s+", "").toUpperCase(Locale.ROOT)).toList();
        boolean overlaps = false;
        for (Map.Entry<String, String> e : uniq.entrySet()) {
            String k = e.getKey();
            if (k.equals(oldKey)) {
                throw invalid("지금 낱말과 같은 말입니다. 바꿀 낱말을 적으세요: " + e.getValue());
            }
            if (digitsOnly(k) || com.dongkuk.dmes.mdm.common.naming.NamingRules.hasSlot(k)) {
                throw invalid("숫자만인 말·숫자 자리({N})는 낱말로 쓸 수 없습니다: " + e.getValue());
            }
            if (k.length() > WORD_MAX) {
                throw invalid("낱말은 " + WORD_MAX + "자까지입니다: " + e.getValue());
            }
            if (texts.stream().noneMatch(t -> t.contains(k))) {
                throw invalid("걸린 컬럼 설명에 없는 말입니다: " + e.getValue());
            }
            overlaps |= k.contains(oldKey) || texts.stream().anyMatch(t -> overlapsIn(t, k, oldKey));
        }
        if (!overlaps) {
            throw invalid("「" + word + "」 를 품거나 설명 안에서 「" + word + "」 와 겹치는 말이 하나는 있어야 합니다: "
                    + String.join("/", uniq.values()));
        }
        return List.copyOf(uniq.values());
    }

    // ── 용어 대상 삭제(2026-12-22) ─────────────────────────────────────

    /**
     * 용어 대상을 지우지 못하는 까닭 — 없으면 null(지울 수 있음). 등록 끝(용어 사전에 들어간 낱말, [등록 취소]로 되돌림)·나눔(분해 규칙,
     * [되돌리기]로 풂)은 막는다. 걸린 행(제외 행 뺌)이 있으면 막는다 — 지워도 다음 모으기·분해가 같은 낱말을 다시 만들고, 반려 낱말이면
     * 반려가 풀린다.
     *
     * @param activeLinks 걸린 기존 컬럼 행 수(제외 행 뺌, 목록 「걸린 행」과 같은 수)
     */
    public static String deleteBlock(String stat, int activeLinks) {
        if (REGISTERED.equals(stat)) {
            return "등록 끝";
        }
        if (SPLIT.equals(stat)) {
            return "나눔";
        }
        if (activeLinks > 0) {
            return "걸린 행 " + activeLinks;
        }
        return null;
    }

    // ── 낱말 바꾸기 값 옮기기(2026-12-22) ─────────────────────────────

    /** 값 옮기기를 하지 않는 까닭 — 옮길 값 없음·옮길 새 대상 없음(새 낱말이 모두 사전에 있음)·새 대상을 하나로 못 정함·나누기 값. */
    public static final String CARRY_NO_VALUES = "NO_VALUES";
    public static final String CARRY_NO_TARGET = "NO_TARGET";
    public static final String CARRY_AMBIGUOUS = "AMBIGUOUS";
    public static final String CARRY_SPLIT = "SPLIT";

    /**
     * 낱말 바꾸기의 값 옮기기 계획 — 옮길 새 낱말({@code target}), 옮길 값 이름({@code fields}: 유추 값·확정 값·힌트·메모), 옮기지 않는 까닭
     * ({@code skip}, 옮기면 null).
     */
    public record CarryPlan(String target, List<String> fields, String skip) {
        public boolean willCarry() {
            return skip == null;
        }
    }

    /**
     * 값 옮기기 계획(2026-12-22) — 옛 대상의 유추 값·확정 값·힌트·메모를 새 낱말 대상 하나로 옮긴다.
     * <ul>
     *   <li>새 대상은 사전에 없는 새 낱말({@code newCandWords}) 중 옛 낱말을 품은 말 하나, 없으면 새 낱말이 하나뿐일 때 그 말이다. 그 밖(둘 이상이
     *       옛 낱말을 품음, 품은 말 없이 여럿)은 정하지 못한다({@link #CARRY_AMBIGUOUS}). 새 낱말이 모두 사전에 있으면 {@link #CARRY_NO_TARGET}.</li>
     *   <li>유추 값·확정 값이 나누기 조치면 옮기지 않는다({@link #CARRY_SPLIT}) — 조각을 이은 글자가 새 낱말과 다르다.</li>
     * </ul>
     * 새 대상에 이미 유추 값·확정 값이 있는지는 쓰기({@code carryFrom})가 본다.
     */
    public static CarryPlan carryPlan(String oldWord, List<String> newCandWords, String aiJson, String fixJson, String hint, String memo,
                                      boolean splitValue) {
        List<String> fields = new ArrayList<>();
        if (aiJson != null && !aiJson.isBlank()) {
            fields.add("유추 값");
        }
        if (fixJson != null && !fixJson.isBlank()) {
            fields.add("확정 값");
        }
        if (hint != null && !hint.isBlank()) {
            fields.add("힌트");
        }
        if (memo != null && !memo.isBlank()) {
            fields.add("메모");
        }
        if (fields.isEmpty()) {
            return new CarryPlan(null, List.of(), CARRY_NO_VALUES);
        }
        List<String> words = newCandWords == null ? List.of() : newCandWords;
        if (words.isEmpty()) {
            return new CarryPlan(null, List.copyOf(fields), CARRY_NO_TARGET);
        }
        String oldKey = oldWord == null ? "" : oldWord.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
        List<String> holding = words.stream().filter(w -> !oldKey.isEmpty() && w.replaceAll("\\s+", "").toUpperCase(Locale.ROOT)
                .contains(oldKey)).toList();
        String target = holding.size() == 1 ? holding.get(0) : holding.isEmpty() && words.size() == 1 ? words.get(0) : null;
        if (target == null) {
            return new CarryPlan(null, List.copyOf(fields), CARRY_AMBIGUOUS);
        }
        if (splitValue) {
            return new CarryPlan(target, List.copyOf(fields), CARRY_SPLIT);
        }
        return new CarryPlan(target, List.copyOf(fields), null);
    }

    /**
     * 값 옮기기 안내 글(2026-12-22) — 미리 보기({@code done = false}, 「…옮기고 지웁니다」)와 결과({@code done = true}, 「…옮겼습니다」)에 같이 쓴다.
     *
     * @param carried 새 대상에 값을 썼다(쓴다)
     * @param newKept 새 대상에 이미 유추 값·확정 값이 있어 그 값을 뒀다(둔다)
     * @param oldRemoved 옛 대상을 지웠다(지운다)
     * @param oldLeft 옛 대상에 남은(남을) 행 수
     */
    public static String carryNote(String oldWord, CarryPlan plan, boolean carried, boolean newKept, boolean oldRemoved, int oldLeft,
                                   boolean done) {
        String old = "「" + oldWord + "」";
        String fields = plan == null ? "" : String.join("·", plan.fields());
        String fieldsObj = fields + josa(fields, "을", "를");
        String fieldsTop = fields + josa(fields, "은", "는");
        String target = plan == null || plan.target() == null ? "" : "「" + plan.target() + "」";
        String oldTop = old + josa(oldWord, "은", "는");
        List<String> out = new ArrayList<>();
        if (carried) {
            if (oldLeft > 0) {
                out.add(fieldsObj + " 새 낱말 " + target + "에 " + (done ? "복사했습니다." : "복사합니다."));
            } else {
                String ro = plan.target() != null && endsWithBatchimNotRieul(plan.target()) ? "으로" : "로";
                out.add(fieldsObj + " 새 낱말 " + target + ro + " " + (done ? "옮겼습니다." : "옮깁니다."));
            }
        } else if (newKept) {
            out.add("새 낱말 " + target + "에 이미 유추 값·확정 값이 있어 그 값을 " + (done ? "뒀습니다" : "둡니다") + ". 옛 낱말 " + old + "의 "
                    + fieldsTop + " 옮기지 " + (done ? "않았습니다." : "않습니다."));
        } else if (plan != null && plan.skip() != null && !CARRY_NO_VALUES.equals(plan.skip())) {
            String why = switch (plan.skip()) {
                case CARRY_NO_TARGET -> "새 낱말이 모두 사전에 있어";
                case CARRY_AMBIGUOUS -> "옮길 새 낱말을 하나로 정하지 못해";
                default -> "나누기 값이라";
            };
            out.add(why + " 옛 낱말 " + old + "의 " + fieldsTop + " 옮기지 " + (done ? "않았습니다." : "않습니다."));
        }
        if (oldRemoved) {
            out.add("옛 낱말 " + oldTop + " " + (done ? "지웠습니다." : "지웁니다."));
        } else if (oldLeft > 0) {
            out.add(oldTop + " 남은 " + oldLeft + "행에 그대로 " + (done ? "뒀습니다." : "둡니다."));
        } else if (plan != null && !CARRY_NO_VALUES.equals(plan.skip()) || carried) {
            out.add("옛 낱말 " + oldTop + " " + (done ? "남겼습니다" : "남깁니다") + ". 필요 없으면 반려하세요.");
        }
        return String.join(" ", out);
    }

    /** 앞말 끝 글자에 받침이 있으면 {@code withBatchim}, 없으면(한글 아닌 글자 포함) {@code without}. */
    static String josa(String word, String withBatchim, String without) {
        if (word == null || word.isEmpty()) {
            return without;
        }
        char c = word.charAt(word.length() - 1);
        return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 != 0 ? withBatchim : without;
    }

    /** 끝 글자에 ㄹ 아닌 받침이 있는지 — 「으로」·「로」 고르기. */
    static boolean endsWithBatchimNotRieul(String word) {
        char c = word.charAt(word.length() - 1);
        if (c < 0xAC00 || c > 0xD7A3) {
            return false;
        }
        int jong = (c - 0xAC00) % 28;
        return jong != 0 && jong != 8;
    }

    /** {@code text} 안에서 {@code a} 가 나온 자리와 {@code b} 가 나온 자리가 한 글자라도 겹치는지. */
    static boolean overlapsIn(String text, String a, String b) {
        if (a.isEmpty() || b.isEmpty()) {
            return false;
        }
        for (int i = text.indexOf(a); i >= 0; i = text.indexOf(a, i + 1)) {
            for (int j = text.indexOf(b); j >= 0; j = text.indexOf(b, j + 1)) {
                if (i < j + b.length() && j < i + a.length()) {
                    return true;
                }
            }
        }
        return false;
    }

    /**
     * 나눔 규칙을 분해 입력에 쓴다 — 빈칸으로 나뉜 덩어리가 나눈 낱말과 같으면(대소문자 무시) 조각을 빈칸으로 잇는다. 숫자만 조각은 앞 조각에
     * 붙인다(「전면1」 — 숫자 처리를 그대로 둔다). 다듬은 설명({@code CLEAN_CMT})은 바꾸지 않고 분해에만 쓴다.
     *
     * @param rules 대문자 낱말 → 조각
     */
    public static String applySplits(String text, Map<String, List<String>> rules) {
        if (text == null || rules == null || rules.isEmpty()) {
            return text;
        }
        String[] chunks = text.trim().split("\\s+");
        StringBuilder out = new StringBuilder();
        for (String c : chunks) {
            List<String> parts = rules.get(c.toUpperCase(Locale.ROOT));
            if (!out.isEmpty()) {
                out.append(' ');
            }
            out.append(parts == null ? c : joinParts(parts));
        }
        return out.toString();
    }

    /** 조각을 빈칸으로 잇는다 — 숫자만 조각은 앞 조각에 붙인다. */
    static String joinParts(List<String> parts) {
        StringBuilder b = new StringBuilder();
        for (String p : parts) {
            if (!b.isEmpty() && !digitsOnly(p)) {
                b.append(' ');
            }
            b.append(p);
        }
        return b.toString();
    }

    /** 낱말 칸에 넣을 값 — 앞뒤 빈칸을 지우고 200자로 자른다. 비면 null. */
    public static String wordOf(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String w = raw.trim();
        return w.length() > WORD_MAX ? w.substring(0, WORD_MAX) : w;
    }

    /**
     * 반려한 낱말(용어 아님, 조치 {@code NOT_TERM})을 분해 입력에서 뺀다(설계 §8.1 ⑦). 앞뒤가 빈칸·처음·끝인 덩어리만 뺀다(대소문자 무시) —
     * 큰 덩어리 먼저 분해는 띄어 쓴 덩어리 전체를 낱말 하나로 올리므로 반려 낱말도 그 덩어리다. 낱말 안쪽 글자는 건드리지 않는다.
     * 다듬은 설명({@code CLEAN_CMT})은 그대로 두고 분해에만 쓴다. 다 빠지면 null.
     */
    public static String dropWords(String text, Collection<String> words) {
        if (text == null || words == null || words.isEmpty()) {
            return text;
        }
        String out = text;
        for (String w : words) {
            if (w == null || w.isBlank()) {
                continue;
            }
            out = Pattern.compile("(?<=^|\\s)" + Pattern.quote(w.trim()) + "(?=\\s|$)", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE)
                    .matcher(out).replaceAll("");
        }
        out = out.replaceAll("\\s+", " ").trim();
        return out.isEmpty() ? null : out;
    }

    // ── 확정 값 ─────────────────────────────────────────────────────

    /**
     * 화면 확정 값(또는 유추 값)을 저장 모양으로 — 조치는 대문자 5종 중 하나, 약어·구성 약어는 대문자, 대표 용어 ID 는 숫자, 빈 글자는 null.
     * 구성 약어는 목록·{@code A_B}·쉼표 글 모두 받는다. 조치가 없거나 모르는 값이면 막는다.
     *
     * <p>별칭({@code aliases}, MES 안 다른 말)·동의어({@code synonyms}, 다른 시스템 말)는 글자 목록이다. 목록·쉼표 글 모두 받고 다듬는다.
     * 용어명과 같은 말·겹친 말은 빼고, 동의어 중 별칭에 있는 말도 뺀다. {@value #SURFACES_MAX}개 넘거나 {@value #SURFACE_MAX}자 넘는 말, {@code {N}} 이 든
     * 말은 막는다. 용어 아님은 두 목록을 비운다.
     */
    public static Map<String, Object> normalizeFix(Map<String, Object> raw) {
        if (raw == null) {
            throw invalid("확정 값이 없습니다");
        }
        String action = upper(str(raw.get("action")));
        if (action == null || !FIX_ACTIONS.contains(action)) {
            throw invalid("조치는 ALIAS·SYNONYM·NEW_TERM·COMPOUND·NOT_TERM·SPLIT 중 하나입니다: " + action);
        }
        Map<String, Object> fix = new LinkedHashMap<>();
        fix.put("action", action);
        if (SPLIT_ACTION.equals(action)) {
            // 나누기 — 조각만 둔다(이은 글자 검사는 낱말을 아는 곳에서, splitParts). 용어 칸은 비운다
            fix.put("termName", null);
            fix.put("engAbbr", null);
            fix.put("engName", null);
            fix.put("definition", null);
            fix.put("aliases", List.of());
            fix.put("synonyms", List.of());
            fix.put("repTermId", null);
            fix.put("repCandId", null);
            fix.put("partAbbrs", List.of());
            fix.put("parts", partWords(raw.get("parts")));
            return fix;
        }
        fix.put("termName", str(raw.get("termName")));
        fix.put("engAbbr", upper(str(raw.get("engAbbr"))));
        fix.put("engName", str(raw.get("engName")));
        fix.put("definition", str(raw.get("definition")));
        String termName = (String) fix.get("termName");
        List<String> aliases = NOT_TERM.equals(action) ? List.of() : checkedWords(raw.get("aliases"), "별칭", termName, List.of());
        List<String> synonyms = NOT_TERM.equals(action) ? List.of() : checkedWords(raw.get("synonyms"), "동의어", termName, aliases);
        fix.put("aliases", aliases);
        fix.put("synonyms", synonyms);
        fix.put("repTermId", toLong(raw.get("repTermId")));
        // 대표가 확인함 대상(등록 전, 2026-12-22) — 대표 용어가 없을 때만 둔다. 등록 때 대표 대상이 먼저 등록돼 그 용어로 바뀐다
        boolean repAction = ALIAS.equals(action) || SYNONYM.equals(action);
        fix.put("repCandId", repAction && fix.get("repTermId") == null ? toLong(raw.get("repCandId")) : null);
        fix.put("partAbbrs", partAbbrs(raw.get("partAbbrs")));
        Object sense = raw.get("senseNo");
        if (sense != null && !String.valueOf(sense).isBlank()) {
            Long s = toLong(sense);
            fix.put("senseNo", s == null ? null : s.intValue());
        }
        return fix;
    }

    /** 유추 값과 다른 칸 — 「사람 수정」 표시. 유추 값이 없으면 값이 있는 칸 모두. */
    public static List<String> editedFields(Map<String, Object> fix, Map<String, Object> ai) {
        List<String> out = new ArrayList<>();
        for (String f : FIX_FIELDS) {
            Object v = fix.get(f);
            Object a = ai == null ? null : ai.get(f);
            if ("parts".equals(f)) {
                List<String> fv = partWords(v);
                List<String> av = partWords(a);
                if (fv.isEmpty() && av.isEmpty()) {
                    continue;
                }
                if (!fv.equals(av)) {
                    out.add(f);
                }
                continue;
            }
            if ("partAbbrs".equals(f)) {
                a = partAbbrs(a);
                if (((List<?>) v).isEmpty() && ((List<?>) a).isEmpty()) {
                    continue;
                }
            } else if ("aliases".equals(f) || "synonyms".equals(f)) {
                // 순서·대소문자·끝 괄호는 같은 값으로 본다 — 말 묶음이 같은지만 본다
                Set<String> fv = keySet(wordItems(v));
                Set<String> av = keySet(wordItems(a));
                if (!fv.equals(av)) {
                    out.add(f);
                }
                continue;
            } else if ("repTermId".equals(f)) {
                a = toLong(a);
            } else if (a != null) {
                a = str(a.toString());
                if ("engAbbr".equals(f) || "action".equals(f)) {
                    a = upper((String) a);
                }
            }
            if (!Objects.equals(v, a)) {
                out.add(f);
            }
        }
        return out;
    }

    /** 별칭·동의어 원소 — 목록·쉼표 글을 다듬어 나눈다(검사 없음). 빈 조각 뺌. */
    public static List<String> wordItems(Object v) {
        List<String> raw = new ArrayList<>();
        if (v instanceof Collection<?> c) {
            c.forEach(o -> raw.add(o == null ? null : o.toString()));
        } else if (v != null) {
            raw.add(v.toString());
        }
        List<String> out = new ArrayList<>();
        for (String s : raw) {
            if (s == null) {
                continue;
            }
            for (String p : s.split("[,，]")) {
                String t = str(p);
                if (t != null) {
                    out.add(t);
                }
            }
        }
        return out;
    }

    /** 확정 값 별칭·동의어 — 다듬고, 용어명·앞 목록({@code exclude})과 같은 말·겹친 말을 빼고, 상한을 넘거나 {N} 이 들면 막는다. */
    static List<String> checkedWords(Object v, String label, String termName, List<String> exclude) {
        Set<String> skip = keySet(exclude);
        if (termName != null) {
            skip.add(TermSurfaces.key(termName));
        }
        Set<String> seen = new LinkedHashSet<>();
        List<String> out = new ArrayList<>();
        for (String w : wordItems(v)) {
            if (w.length() > SURFACE_MAX) {
                throw invalid(label + "은(는) 한 말에 " + SURFACE_MAX + "자까지입니다: " + w.substring(0, 20) + "…");
            }
            if (w.contains("{")) {
                throw invalid(label + "에는 {N} 이 든 말을 넣을 수 없습니다: " + w);
            }
            String k = TermSurfaces.key(w);
            if (k.isEmpty() || skip.contains(k) || !seen.add(k)) {
                continue;
            }
            out.add(w);
        }
        if (out.size() > SURFACES_MAX) {
            throw invalid(label + "은(는) " + SURFACES_MAX + "개까지 넣을 수 있습니다: " + out.size() + "개");
        }
        return out;
    }

    /** 비교 열쇠({@link TermSurfaces#key}) 묶음. */
    static Set<String> keySet(Collection<String> words) {
        Set<String> out = new LinkedHashSet<>();
        if (words != null) {
            words.forEach(w -> {
                String k = TermSurfaces.key(w);
                if (!k.isEmpty()) {
                    out.add(k);
                }
            });
        }
        return out;
    }

    /** 한글(완성형·자모)이 든 말인지 — 등록 때 낱말을 별칭(한글)·동의어(그 밖) 중 어디에 넣을지 정한다. */
    public static boolean hasHangul(String word) {
        return word != null && HANGUL.matcher(word).find();
    }

    /** 새 용어·합성어 등록 때 넣을 별칭·동의어와 안내({@code warnings}, 낱말을 넣지 않은 까닭). */
    public record SurfaceLists(List<String> aliases, List<String> synonyms, List<String> warnings) {
        public SurfaceLists(List<String> aliases, List<String> synonyms) {
            this(aliases, synonyms, List.of());
        }
    }

    /**
     * 새 용어·합성어 등록의 별칭·동의어(설계 §8.4) — 확정 값 목록에 낱말을 합친다. 낱말이 용어명과 다르고 쉼표가 없고 두 목록에 아직 없으면,
     * 한글이 든 말이면 별칭 앞에, 아니면(영문·옛 시스템 말) 동의어 앞에 넣는다. 용어명과 같은 말·겹친 말을 빼고, 동의어 중 별칭에 있는 말도
     * 뺀다. {@code word} 가 null 이면(합성어 직접 추가) 목록만 다듬는다.
     *
     * <p>조각 막기(2026-12-22): 한글이 든 낱말이 용어명이나 사람이 넣은 별칭·동의어의 일부(더 짧은 말)면 넣지 않고 {@code warnings} 에 까닭을
     * 적는다 — 「사용자」 를 사/용자 로 잘못 잘라 생긴 「용자」 를 별칭으로 남기지 않는다. 영문 낱말은 그대로 넣는다(ANN 처럼 긴 영문명의 앞
     * 글자인 옛 약어가 많다).
     */
    public static SurfaceLists registerLists(String word, String termName, List<String> aliases, List<String> synonyms) {
        Set<String> nameKey = keySet(termName == null ? List.of() : List.of(termName));
        List<String> a = new ArrayList<>(aliases == null ? List.of() : aliases);
        List<String> s = new ArrayList<>(synonyms == null ? List.of() : synonyms);
        List<String> warnings = new ArrayList<>();
        String w = word == null ? null : word.trim();
        if (w != null && !w.isEmpty() && !w.contains(",")) {
            String k = TermSurfaces.key(w);
            boolean known = nameKey.contains(k) || keySet(a).contains(k) || keySet(s).contains(k);
            if (!known) {
                String host = hasHangul(w) ? fragmentHost(k, termName, a, s) : null;
                if (host != null) {
                    warnings.add(fragmentMessage(w, host, termName != null && TermSurfaces.key(termName).equals(TermSurfaces.key(host))
                            ? "용어명" : keySet(a).contains(TermSurfaces.key(host)) ? "별칭" : "동의어"));
                } else if (hasHangul(w)) {
                    a.add(0, w);
                } else {
                    s.add(0, w);
                }
            }
        }
        List<String> outA = dedupe(a, nameKey);
        Set<String> skipS = new LinkedHashSet<>(nameKey);
        skipS.addAll(keySet(outA));
        return new SurfaceLists(outA, dedupe(s, skipS), List.copyOf(warnings));
    }

    /** 낱말 열쇠 {@code k} 를 품은 더 긴 말 — 용어명, 별칭, 동의어 순으로 처음 찾은 말. 없으면 null. */
    private static String fragmentHost(String k, String termName, List<String> aliases, List<String> synonyms) {
        List<String> all = new ArrayList<>();
        if (termName != null) {
            all.add(termName);
        }
        all.addAll(aliases);
        all.addAll(synonyms);
        for (String x : all) {
            String xk = x == null ? "" : TermSurfaces.key(x);
            if (xk.length() > k.length() && xk.contains(k)) {
                return x.trim();
            }
        }
        return null;
    }

    /** 조각 막기 안내 — 「낱말 「용자」는 용어명 「사용자」 일부라 별칭에 넣지 않았습니다」. */
    static String fragmentMessage(String word, String host, String where) {
        return "낱말 「" + word + "」" + josa(word, "은", "는") + " " + where + " 「" + host + "」 일부라 별칭에 넣지 않았습니다.";
    }

    private static List<String> dedupe(List<String> words, Set<String> skip) {
        Set<String> seen = new LinkedHashSet<>(skip);
        List<String> out = new ArrayList<>();
        for (String w : words) {
            String k = TermSurfaces.key(w);
            if (!k.isEmpty() && seen.add(k)) {
                out.add(w.trim());
            }
        }
        return out;
    }

    /** 구성 약어 — 목록·{@code A_B}·쉼표 글. 대문자, 빈 조각 뺌. */
    public static List<String> partAbbrs(Object v) {
        List<String> raw = new ArrayList<>();
        if (v instanceof Collection<?> c) {
            c.forEach(o -> raw.add(o == null ? null : o.toString()));
        } else if (v != null) {
            raw.add(v.toString());
        }
        List<String> out = new ArrayList<>();
        for (String s : raw) {
            if (s == null) {
                continue;
            }
            for (String p : s.split("[,_\\s]+")) {
                String u = upper(str(p));
                if (u != null) {
                    out.add(u);
                }
            }
        }
        return out;
    }

    // ── 자동 검사(XV-101~107) ────────────────────────────────────────

    /**
     * 확인함 대상 하나(등록 전 용어, 2026-12-22) — 등록과 같이 다룬다: 겹침 검사의 상대, KURE 비슷한 용어, 별칭·동의어의 대표. 조치는 새 용어·
     * 합성어만 대표가 된다({@link #repCapable}).
     */
    public record Peer(long candId, String word, String action, String termName, int senseNo, String engAbbr, String engName,
                       List<String> aliases, List<String> synonyms) {

        public Peer {
            aliases = aliases == null ? List.of() : aliases;
            synonyms = synonyms == null ? List.of() : synonyms;
        }

        /** 대표가 될 수 있는가 — 새 용어·합성어이고 용어명이 있다. */
        public boolean repCapable() {
            return (NEW_TERM.equals(action) || COMPOUND.equals(action)) && termName != null && !termName.isBlank();
        }

        /** 「용어명 (약어)」. */
        public String label() {
            return engAbbr == null || engAbbr.isBlank() ? termName : termName + " (" + engAbbr + ")";
        }
    }

    /** 확인함 대상 확정 값 → {@link Peer}. 확정 값이 깨졌거나 조치가 없으면 null. */
    public static Peer peerOf(long candId, String word, Map<String, Object> fix) {
        if (fix == null || fix.get("action") == null) {
            return null;
        }
        Object sense = fix.get("senseNo");
        Long s = sense == null ? null : toLong(sense);
        String action = upper(str(fix.get("action")));
        String abbr = upper(str(fix.get("engAbbr")));
        if (COMPOUND.equals(action) && abbr == null) {
            List<String> parts = partAbbrs(fix.get("partAbbrs"));
            abbr = parts.isEmpty() ? null : String.join("_", parts);
        }
        return new Peer(candId, word, action, str(fix.get("termName")), s == null ? 1 : s.intValue(), abbr, str(fix.get("engName")),
                wordItems(fix.get("aliases")), wordItems(fix.get("synonyms")));
    }

    /** 겹침 검사 표시 — 이 칸이 참인 검사가 걸리면 등록이 「겹침」으로 멈춘다({@link #dupBlocked}, 사람이 [겹쳐도 등록] 으로 넘길 수 있다). */
    public static final String DUP = "dup";

    private static Map<String, Object> dupCheck(String code, boolean ok, String message) {
        Map<String, Object> m = check(code, ok, "WARN", message);
        m.put(DUP, true);
        return m;
    }

    /** 겹침 검사(약어·용어명)가 하나라도 걸렸는지 — 등록 때 [겹쳐도 등록] 없이는 멈춘다. */
    public static boolean dupBlocked(List<Map<String, Object>> checks) {
        return checks.stream().anyMatch(c -> Boolean.TRUE.equals(c.get(DUP)) && !Boolean.TRUE.equals(c.get("ok")));
    }

    /** 걸린 겹침 검사의 문장. */
    public static String dupMessage(List<Map<String, Object>> checks) {
        return "겹침 — " + String.join(" ", checks.stream().filter(c -> Boolean.TRUE.equals(c.get(DUP)) && !Boolean.TRUE.equals(c.get("ok")))
                .map(c -> (String) c.get("message")).toList());
    }

    /** 검사 결과 하나 — {@code level} 은 {@code WARN}(저장·등록 됨) 또는 {@code BLOCK}(등록 막음). */
    public static Map<String, Object> check(String code, boolean ok, String level, String message) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", code);
        m.put("ok", ok);
        m.put("level", level);
        m.put("message", message);
        return m;
    }

    /**
     * 대상 값(확정 값, 없으면 유추 값)의 자동 검사(설계 §8.1 ⑤, 기능설계서 §8.2). 조치에 맞는 검사만 낸다.
     *
     * @param v         확정 값 모양({@link #normalizeFix}) — null 이면 「조치 없음」 하나
     * @param dict      지금 용어 사전
     * @param candAbbrs 다른 열린 대상의 약어(대문자) → 대상 ID
     * @param selfId    이 대상 ID(약어 겹침에서 뺀다)
     */
    public static List<Map<String, Object>> checks(Map<String, Object> v, TermDictionary dict, Map<String, Long> candAbbrs, Long selfId) {
        return checks(v, dict, candAbbrs, selfId, null);
    }

    /**
     * {@link #checks(Map, TermDictionary, Map, Long)} 에 별칭·동의어 겹침에서 뺄 용어({@code ownTermId}, 등록 끝 대상이 만든 용어)를 더한 것.
     * 별칭·동의어 겹침({@code ALIAS_CLASH}·{@code SYNONYM_CLASH}, 경고)은 사전의 다른 용어 표기·별칭·동의어와 같은 말이다. 대표 용어(별칭·동의어
     * 조치)와 {@code ownTermId} 는 뺀다. 목록이 비면 내지 않는다.
     */
    public static List<Map<String, Object>> checks(Map<String, Object> v, TermDictionary dict, Map<String, Long> candAbbrs, Long selfId,
                                                   Long ownTermId) {
        return checks(v, dict, candAbbrs, selfId, ownTermId, List.of());
    }

    /**
     * {@link #checks(Map, TermDictionary, Map, Long, Long)} 에 확인함 대상({@code peers}, 등록 전 용어)을 더한 것(2026-12-22) — 확인함 대상을
     * 등록한 용어처럼 본다.
     * <ul>
     *   <li>대표: 별칭·동의어의 대표가 확인함 대상({@code repCandId})이거나, 대표 용어 ID 없이 용어명만 있으면 사전·확인함 대상에서 이름으로 찾는다.</li>
     *   <li>겹침(경고, {@link #DUP}): 약어가 사전 용어({@code ABBR_DICT})·확인함 대상({@code ABBR_PEER})과 같다, 용어명·의미 번호가 사전 용어·
     *       확인함 대상과 같다({@code NAME_DUP}). 등록은 이 겹침에서 멈춘다.</li>
     *   <li>영문명·별칭·동의어 겹침(경고)도 확인함 대상과 비교한다.</li>
     * </ul>
     */
    public static List<Map<String, Object>> checks(Map<String, Object> v, TermDictionary dict, Map<String, Long> candAbbrs, Long selfId,
                                                   Long ownTermId, List<Peer> peers) {
        List<Peer> others = peers == null ? List.of() : peers.stream().filter(p -> selfId == null || p.candId() != selfId).toList();
        java.util.Set<Long> peerIds = new java.util.HashSet<>();
        others.forEach(p -> peerIds.add(p.candId()));
        List<Map<String, Object>> out = new ArrayList<>();
        String action = v == null ? null : (String) v.get("action");
        if (action == null) {
            out.add(check("ACTION", false, "BLOCK", "조치가 없습니다. 유추하거나 확정 값을 넣으세요."));
            return out;
        }
        Map<Long, TermEntry> byId = new HashMap<>();
        dict.all().forEach(t -> byId.put(t.termId(), t));
        String termName = (String) v.get("termName");
        String abbr = (String) v.get("engAbbr");
        String engName = (String) v.get("engName");
        if (SPLIT_ACTION.equals(action)) {
            List<String> parts = partWords(v.get("parts"));
            boolean ok = parts.size() >= 2;
            out.add(check(SPLIT_PARTS, ok, "BLOCK", ok ? "나눌 조각 " + String.join(" / ", parts) : "나눌 조각이 2개 이상이어야 합니다."));
            return out;
        }
        switch (action) {
            case ALIAS, SYNONYM -> {
                Long rep = (Long) v.get("repTermId");
                Long repCand = toLong(v.get("repCandId"));
                TermEntry t = rep == null ? null : byId.get(rep);
                Peer pr = rep != null ? null : repPeer(repCand, termName, others);
                // 대표 대상이 먼저 등록돼 확인함이 아니면 용어명(대표 이름)으로 사전에서 찾는다. 보류·반려된 대표는 사전에 없어 막힌다
                if (rep == null && pr == null && termName != null) {
                    t = dict.all().stream().filter(e -> termName.equals(e.termName())).findFirst().orElse(null);
                }
                boolean ok = t != null || pr != null;
                out.add(check("REP_TERM", ok, "BLOCK", t != null ? "대표 용어 「" + t.termName() + "」"
                        : pr != null ? "대표 「" + pr.label() + "」(확인함, 등록 전) — 등록할 때 대표를 먼저 등록합니다."
                        : repCand != null ? "대표 대상 " + repCand + " 이(가) 확인함 새 용어·합성어가 아닙니다."
                        : rep == null ? "대표 용어가 없습니다." : "대표 용어 " + rep + " 이(가) 사전에 없습니다."));
            }
            case NEW_TERM, COMPOUND -> {
                boolean named = termName != null && !termName.isBlank();
                out.add(check("TERM_NAME", named, "BLOCK", named ? "용어명 「" + termName + "」" : "용어명이 없습니다."));
                String def = (String) v.get("definition");
                if (NEW_TERM.equals(action)) {
                    boolean defined = def != null && !def.isBlank();
                    out.add(check("DEFINITION", defined, "BLOCK", defined ? "정의 있음" : "정의가 없습니다(용어 관리 필수 칸)."));
                    String rule = abbrRuleProblem(abbr);
                    out.add(check("ABBR_RULE", rule == null, "BLOCK", rule == null ? "약어 " + abbr : rule));
                } else {
                    @SuppressWarnings("unchecked")
                    List<String> parts = (List<String>) v.getOrDefault("partAbbrs", List.of());
                    List<String> pending = new ArrayList<>();
                    List<String> missing = new ArrayList<>();
                    for (String p : parts) {
                        if (dict.byAbbr(p) != null) {
                            continue;
                        }
                        Peer peer = others.stream().filter(o -> o.repCapable() && p.equalsIgnoreCase(o.engAbbr())).findFirst().orElse(null);
                        if (peer == null) {
                            missing.add(p);
                        } else {
                            pending.add("「" + peer.label() + "」");
                        }
                    }
                    boolean ok = parts.size() >= 2 && missing.isEmpty();
                    out.add(check("PARTS", ok, "BLOCK", parts.size() < 2 ? "구성 약어가 2개 이상이어야 합니다."
                            : ok && !pending.isEmpty() ? "구성 용어 " + String.join("·", pending) + " 확인함(등록 전) — 함께 등록하거나 먼저 등록하세요."
                            : ok ? "구성 용어 모두 등록됨" : "사전에 없는 구성 약어: " + String.join("·", missing)));
                    abbr = parts.isEmpty() ? null : String.join("_", parts);
                }
                if (termName != null && !termName.isBlank()) {
                    Object sv = v.get("senseNo");
                    Long sl = sv == null ? null : toLong(sv);
                    int sense = sl == null ? 1 : sl.intValue();
                    String tn = termName.trim();
                    TermEntry sameName = dict.all().stream()
                            .filter(e -> tn.equals(e.termName()) && e.senseNo() == sense && !java.util.Objects.equals(e.termId(), ownTermId))
                            .findFirst().orElse(null);
                    Peer peerName = others.stream().filter(p -> tn.equals(p.termName()) && p.senseNo() == sense && p.repCapable())
                            .findFirst().orElse(null);
                    out.add(dupCheck("NAME_DUP", sameName == null && peerName == null, sameName != null
                            ? "용어명 「" + tn + "」(의미 " + sense + ")이(가) 사전에 있습니다."
                            : peerName != null ? "용어명 「" + tn + "」(의미 " + sense + ")이(가) 확인함 대상 「" + peerName.word() + "」와 같습니다."
                            : "같은 용어명·의미 번호 없음"));
                }
                if (abbr != null) {
                    String ab = abbr.toUpperCase(Locale.ROOT);
                    TermEntry same = dict.byAbbr(abbr);
                    if (same != null && java.util.Objects.equals(same.termId(), ownTermId)) {
                        same = null;
                    }
                    out.add(dupCheck("ABBR_DICT", same == null, same == null ? "사전에 같은 약어 없음"
                            : "약어 " + abbr + " 이(가) 용어 「" + same.termName() + "」와 같습니다."));
                    Peer peerAbbr = others.stream().filter(p -> p.repCapable() && ab.equalsIgnoreCase(p.engAbbr())).findFirst().orElse(null);
                    out.add(dupCheck("ABBR_PEER", peerAbbr == null, peerAbbr == null ? "확인함 대상과 약어 겹침 없음"
                            : "약어 " + abbr + " 이(가) 확인함 대상 「" + peerAbbr.word() + "」(" + peerAbbr.label() + ")와 같습니다."));
                    Long other = candAbbrs == null ? null : candAbbrs.get(ab);
                    boolean candOk = other == null || other.equals(selfId) || peerIds.contains(other);
                    out.add(check("ABBR_CAND", candOk, "WARN", candOk ? "다른 용어 대상과 약어 겹침 없음"
                            : "약어 " + abbr + " 이(가) 다른 용어 대상(" + other + ")과 같습니다."));
                }
                if (engName != null && !engName.isBlank()) {
                    TermEntry same = dict.all().stream()
                            .filter(t -> t.engName() != null && t.engName().trim().equalsIgnoreCase(engName.trim())
                                    && !java.util.Objects.equals(t.termId(), ownTermId))
                            .findFirst().orElse(null);
                    Peer peerEng = others.stream().filter(p -> p.repCapable() && p.engName() != null
                            && p.engName().trim().equalsIgnoreCase(engName.trim())).findFirst().orElse(null);
                    out.add(check("ENG_NAME", same == null && peerEng == null, "WARN", same != null
                            ? "영문명 " + engName + " 이(가) 용어 「" + same.termName() + "」와 같습니다."
                            : peerEng != null ? "영문명 " + engName + " 이(가) 확인함 대상 「" + peerEng.word() + "」와 같습니다."
                            : "사전에 같은 영문명 없음"));
                }
            }
            default -> {
                // NOT_TERM — 검사 없음
            }
        }
        if (!NOT_TERM.equals(action)) {
            Long rep = ALIAS.equals(action) || SYNONYM.equals(action) ? (Long) v.get("repTermId") : null;
            Peer repP = rep == null && (ALIAS.equals(action) || SYNONYM.equals(action)) ? repPeer(toLong(v.get("repCandId")), termName, others) : null;
            List<Peer> clashPeers = repP == null ? others : others.stream().filter(p -> p.candId() != repP.candId()).toList();
            clashCheck(out, "ALIAS_CLASH", "별칭", v.get("aliases"), dict, rep, ownTermId, clashPeers);
            clashCheck(out, "SYNONYM_CLASH", "동의어", v.get("synonyms"), dict, rep, ownTermId, clashPeers);
        }
        return out;
    }

    /**
     * {@link #checks(Map, TermDictionary, Map, Long, Long)} 에 낱말·용어명 검사({@code WORD_IN_TERM}, 경고)를 더한 것(2026-12-21) — 새 용어·
     * 합성어의 용어명이 낱말을 품은 더 긴 말이면(「재」 → 재처리) 등록이 낱말 바꾸기처럼 된다는 것을 알린다.
     */
    public static List<Map<String, Object>> checks(String word, Map<String, Object> v, TermDictionary dict, Map<String, Long> candAbbrs,
                                                   Long selfId, Long ownTermId) {
        return checks(word, v, dict, candAbbrs, selfId, ownTermId, List.of());
    }

    /** {@link #checks(String, Map, TermDictionary, Map, Long, Long)} 에 확인함 대상({@code peers})을 더한 것. */
    public static List<Map<String, Object>> checks(String word, Map<String, Object> v, TermDictionary dict, Map<String, Long> candAbbrs,
                                                   Long selfId, Long ownTermId, List<Peer> peers) {
        List<Map<String, Object>> out = checks(v, dict, candAbbrs, selfId, ownTermId, peers);
        String action = v == null ? null : (String) v.get("action");
        if (SPLIT_ACTION.equals(action)) {
            List<String> parts = partWords(v.get("parts"));
            if (parts.size() >= 2 && !partsJoin(word, parts)) {
                out.removeIf(c -> SPLIT_PARTS.equals(c.get("code")));
                out.add(check(SPLIT_PARTS, false, "BLOCK", "조각을 이은 글자가 낱말과 다릅니다: " + String.join("/", parts) + " ≠ " + word));
            }
            return out;
        }
        String termName = v == null ? null : (String) v.get("termName");
        if ((NEW_TERM.equals(action) || COMPOUND.equals(action)) && wordInLongerTerm(word, termName)) {
            out.add(check(WORD_IN_TERM, false, "WARN", wordInTermMessage(word, termName)));
        }
        return out;
    }

    /** 낱말·용어명 검사 코드 — 용어명이 낱말을 품은 더 긴 말. */
    public static final String WORD_IN_TERM = "WORD_IN_TERM";

    /**
     * 용어명이 낱말을 품은 더 긴 말인지(빈칸·대소문자 무시) — 「재」 와 「재처리」. 그런 등록은 낱말을 별칭으로 넣지 않고 용어명이 든 행만 옮긴다
     * ({@code candRegister}).
     */
    public static boolean wordInLongerTerm(String word, String termName) {
        String w = word == null ? "" : word.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
        String t = termName == null ? "" : termName.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
        return !w.isEmpty() && t.length() > w.length() && t.contains(w);
    }

    static String wordInTermMessage(String word, String termName) {
        return "낱말 「" + word + "」 와 용어명 「" + termName + "」 가 다릅니다. 등록하면 「" + termName + "」 가 든 행만 바뀌고, 「" + word
                + "」 는 나머지 행에 남습니다.";
    }

    /** 별칭·동의어의 대표가 될 확인함 대상 — {@code repCandId} 의 대상, 없으면 용어명이 같은 대상(새 용어·합성어). 없으면 null. */
    static Peer repPeer(Long repCandId, String termName, List<Peer> peers) {
        if (repCandId != null) {
            return peers.stream().filter(p -> p.candId() == repCandId && p.repCapable()).findFirst().orElse(null);
        }
        if (termName == null || termName.isBlank()) {
            return null;
        }
        return peers.stream().filter(p -> p.repCapable() && termName.trim().equals(p.termName())).findFirst().orElse(null);
    }

    private static void clashCheck(List<Map<String, Object>> out, String code, String label, Object words, TermDictionary dict, Long rep,
                                   Long own, List<Peer> peers) {
        List<String> list = wordItems(words);
        if (list.isEmpty()) {
            return;
        }
        List<String> found = new ArrayList<>();
        for (String w : list) {
            for (TermCandidate c : dict.candidates(TermSurfaces.strip(w))) {
                Long id = c.term().termId();
                if (id == null || id.equals(rep) || id.equals(own)) {
                    continue;
                }
                String via = switch (c.via()) {
                    case NAME -> "표기";
                    case ALIAS -> "별칭";
                    case SYNONYM -> "동의어";
                };
                found.add("「" + w + "」 → 용어 「" + c.term().termName() + "」 " + via);
            }
            String sw = TermSurfaces.strip(w);
            for (Peer p : peers) {
                if (!p.repCapable()) {
                    continue;
                }
                String via = sw.equals(p.termName()) ? "표기" : p.aliases().contains(sw) ? "별칭" : p.synonyms().contains(sw) ? "동의어" : null;
                if (via != null) {
                    found.add("「" + w + "」 → 확인함 대상 「" + p.termName() + "」 " + via);
                }
            }
        }
        out.add(check(code, found.isEmpty(), "WARN", found.isEmpty() ? label + " 겹침 없음"
                : label + "이(가) 사전의 다른 용어와 겹칩니다: " + String.join(", ", found)));
    }

    /** 단일어 약어 규칙(XV-103, D-172 결정 11) — 비지 않고 대문자·숫자만, {@code _} 없음. 맞으면 null. */
    static String abbrRuleProblem(String abbr) {
        if (abbr == null || abbr.isBlank()) {
            return "약어가 없습니다.";
        }
        if (abbr.contains("_")) {
            return "단일어 약어에는 _ 를 넣을 수 없습니다. 여러 말을 이은 약어는 조치를 합성어로 고르세요.";
        }
        if (!ABBR.matcher(abbr).matches()) {
            return "약어는 영문 대문자·숫자만 씁니다: " + abbr;
        }
        return null;
    }

    /** 막는 검사가 하나라도 걸렸는지. */
    public static boolean blocked(List<Map<String, Object>> checks) {
        return checks.stream().anyMatch(c -> "BLOCK".equals(c.get("level")) && !Boolean.TRUE.equals(c.get("ok")));
    }

    /** 걸린 검사의 문장. */
    public static String failMessage(List<Map<String, Object>> checks) {
        return String.join(" ", checks.stream().filter(c -> "BLOCK".equals(c.get("level")) && !Boolean.TRUE.equals(c.get("ok")))
                .map(c -> (String) c.get("message")).toList());
    }

    /**
     * 합성어 구성 조각 하나 — 낱말 조각과 그 조각의 용어. {@code registered} 가 false 면 확인함 대상(등록 전). {@code homonyms} 는 그 조각에 맞는
     * 사전 용어가 여럿일 때 고르지 않은 용어명이다.
     */
    public record CompoundPart(String piece, String termName, String abbr, boolean registered, List<String> homonyms) {
    }

    /**
     * 조치를 합성어로 정한 낱말의 구성 용어(2026-12-23) — 낱말 전체를 사전 용어·확인함 대상(표기·별칭·동의어)만으로 나눈다. 조각이 2개 이상이고
     * 빈틈이 없어야 한다. 여러 길이면 조각이 적은 길, 같으면 앞 조각이 긴 길이다. 못 나누면 빈 목록. 예: 결정법 → 결정(DCS) + 법(방법 MTH).
     */
    public static List<CompoundPart> compoundParts(String word, TermDictionary dict, List<Peer> peers) {
        String w = word == null ? "" : word.replaceAll("\\s+", "");
        int n = w.length();
        if (n < 2 || n > 100) {
            return List.of();
        }
        List<List<CompoundPart>> best = new ArrayList<>(java.util.Collections.nCopies(n + 1, null));
        best.set(n, List.of());
        for (int i = n - 1; i >= 0; i--) {
            for (int j = n; j > i; j--) {
                List<CompoundPart> rest = best.get(j);
                if (rest == null || (i == 0 && j == n) || (best.get(i) != null && best.get(i).size() <= rest.size() + 1)) {
                    continue;
                }
                CompoundPart p = compoundPart(w.substring(i, j), dict, peers);
                if (p != null) {
                    List<CompoundPart> path = new ArrayList<>(rest.size() + 1);
                    path.add(p);
                    path.addAll(rest);
                    best.set(i, path);
                }
            }
        }
        return best.get(0) == null ? List.of() : List.copyOf(best.get(0));
    }

    /** 조각 → 용어. 사전이 먼저, 없으면 확인함 새 용어·합성어, 없으면 확인함 별칭·동의어의 대표. 약어가 없는 용어는 쓰지 않는다. */
    private static CompoundPart compoundPart(String piece, TermDictionary dict, List<Peer> peers) {
        List<TermEntry> hits = new ArrayList<>(dict.candidates(piece).stream().map(TermCandidate::term).toList());
        if (hits.isEmpty() && piece.matches("[A-Za-z]+") && dict.byLatinWord(piece) != null) {
            hits.add(dict.byLatinWord(piece));
        }
        hits.removeIf(t -> t.engAbbr() == null || t.engAbbr().isBlank());
        if (!hits.isEmpty()) {
            TermEntry t = hits.get(0);
            List<String> others = hits.stream().filter(h -> !java.util.Objects.equals(h.termId(), t.termId()))
                    .map(h -> h.termName() + " (" + h.engAbbr() + ")").distinct().toList();
            return new CompoundPart(piece, t.termName(), upper(t.engAbbr()), true, others);
        }
        String key = TermSurfaces.key(piece);
        for (Peer p : peers) {
            if (p.repCapable() && p.engAbbr() != null && java.util.stream.Stream.concat(java.util.stream.Stream.of(p.word(), p.termName()),
                    java.util.stream.Stream.concat(p.aliases().stream(), p.synonyms().stream())).anyMatch(s -> key.equals(TermSurfaces.key(s)))) {
                return new CompoundPart(piece, p.termName(), upper(p.engAbbr()), false, List.of());
            }
        }
        return null;
    }

    // ── 추천 합성어(설계 §8.2) ───────────────────────────────────────

    /** 열린 용어 대상 낱말이 걸린 기존 컬럼 한 행 — 낱말·COLUMN_NAME·그 행의 분해 결과. */
    public record SrcRow(String word, String columnName, Object split) {
    }

    /**
     * 추천 합성어 — 낱말이 걸린 기존 컬럼마다 COLUMN_NAME 에서 다른 낱말의 약어 조각을 빼고 남은 조각 묶음을 낱말의 약어 묶음으로 본다.
     * 묶음이 2조각 이상이고 조각이 모두 사전 용어 약어인 행만 센다(조각 끝 숫자는 뗀다). 다른 모르는 낱말이 있는 행은 누구 조각인지
     * 몰라 세지 않는다(전체 행에는 든다). 가장 많은 묶음이 전체의 {@code minRatio} 이상이고 전체가 {@code minRows} 이상이면 추천한다.
     * 걸린 행 많은 순.
     */
    public static List<Map<String, Object>> compoundSuggest(List<SrcRow> rows, TermDictionary dict, double minRatio, int minRows) {
        Map<String, String> wordByKey = new LinkedHashMap<>();
        Map<String, Integer> totals = new HashMap<>();
        Map<String, Map<String, Integer>> groups = new HashMap<>();
        for (SrcRow r : rows) {
            if (r.word() == null || r.columnName() == null) {
                continue;
            }
            String key = r.word().toUpperCase(Locale.ROOT);
            wordByKey.putIfAbsent(key, r.word());
            totals.merge(key, 1, Integer::sum);
            String group = abbrGroupOf(r.word(), r.columnName(), r.split(), dict);
            if (group != null) {
                groups.computeIfAbsent(key, k -> new HashMap<>()).merge(group, 1, Integer::sum);
            }
        }
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map.Entry<String, Map<String, Integer>> e : groups.entrySet()) {
            int total = totals.get(e.getKey());
            Map.Entry<String, Integer> best = e.getValue().entrySet().stream()
                    .min((a, b) -> b.getValue() - a.getValue() != 0 ? b.getValue() - a.getValue() : a.getKey().compareTo(b.getKey()))
                    .orElse(null);
            if (best == null || total < minRows || best.getValue() < minRatio * total) {
                continue;
            }
            List<Map<String, Object>> parts = new ArrayList<>();
            for (String p : best.getKey().split("_")) {
                TermEntry t = dict.byAbbr(p);
                Map<String, Object> pm = new LinkedHashMap<>();
                pm.put("termId", t.termId());
                pm.put("termName", t.termName());
                pm.put("abbr", t.engAbbr());
                parts.add(pm);
            }
            TermEntry existing = dict.byAbbr(best.getKey());
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("word", wordByKey.get(e.getKey()));
            m.put("abbrGroup", best.getKey());
            m.put("parts", parts);
            m.put("hitRows", best.getValue());
            m.put("totalRows", total);
            m.put("existingTermId", existing == null ? null : existing.termId());
            m.put("existingTermName", existing == null ? null : existing.termName());
            out.add(m);
        }
        out.sort((a, b) -> (Integer) b.get("hitRows") - (Integer) a.get("hitRows") != 0
                ? (Integer) b.get("hitRows") - (Integer) a.get("hitRows")
                : ((String) a.get("word")).compareTo((String) b.get("word")));
        return out;
    }

    /** 한 행에서 낱말의 약어 묶음 — 정할 수 없으면 null. */
    static String abbrGroupOf(String word, String columnName, Object split, TermDictionary dict) {
        if (!(split instanceof Map<?, ?> m) || !(m.get("tokens") instanceof List<?> tokens)) {
            return null;
        }
        List<String> pieces = new ArrayList<>();
        for (String p : columnName.toUpperCase(Locale.ROOT).split("_")) {
            String s = TRAILING_DIGITS.matcher(p).replaceAll("");
            if (!s.isEmpty()) {
                pieces.add(s);
            }
        }
        boolean found = false;
        for (Object o : tokens) {
            if (!(o instanceof Map<?, ?> t) || Boolean.TRUE.equals(t.get("numeric"))) {
                continue;
            }
            String surface = t.get("surface") == null ? null : t.get("surface").toString().trim();
            if (surface != null && surface.equalsIgnoreCase(word)) {
                found = true;
                continue;
            }
            String abbr = t.get("abbr") == null ? null : t.get("abbr").toString();
            if (abbr == null || abbr.isBlank() || abbr.contains("*")) {
                return null; // 다른 모르는 낱말 — 조각 주인을 모른다
            }
            List<String> ap = new ArrayList<>();
            for (String p : abbr.toUpperCase(Locale.ROOT).split("_")) {
                String s = TRAILING_DIGITS.matcher(p).replaceAll("");
                if (!s.isEmpty()) {
                    ap.add(s);
                }
            }
            int at = indexOf(pieces, ap);
            if (at >= 0) {
                pieces.subList(at, at + ap.size()).clear();
            }
        }
        if (!found || pieces.size() < 2) {
            return null;
        }
        for (String p : pieces) {
            if (dict.byAbbr(p) == null) {
                return null;
            }
        }
        return String.join("_", pieces);
    }

    private static int indexOf(List<String> list, List<String> sub) {
        if (sub.isEmpty()) {
            return -1;
        }
        for (int i = 0; i + sub.size() <= list.size(); i++) {
            if (list.subList(i, i + sub.size()).equals(sub)) {
                return i;
            }
        }
        return -1;
    }

    // ── 참고 사전 ───────────────────────────────────────────────────

    /** 참고 사전 머리 글자 → 칸. 「냉연 표준 단어 사전(제미나이)」 시트 MDM_Word_Dictionary 의 머리 글자를 받는다(기능설계서 §4.4). */
    static final Map<String, String> REF_HEADERS = Map.ofEntries(
            Map.entry("WORD", "WORD"), Map.entry("한글 단어명", "WORD"), Map.entry("단어", "WORD"),
            // 유니업 용어집(TermsInfoList, 2026-12-22): 구분 = System(MES·ERP), 약어 = Identifier
            Map.entry("Standard word", "WORD"), Map.entry("Full name", "ENG_NAME"), Map.entry("Identifier", "ABBR"),
            Map.entry("System", "CATEGORY"), Map.entry("구분", "CATEGORY"),
            Map.entry("ENG_NAME", "ENG_NAME"), Map.entry("영문 풀네임", "ENG_NAME"), Map.entry("영문명", "ENG_NAME"),
            Map.entry("ABBR", "ABBR"), Map.entry("표준 약어", "ABBR"), Map.entry("약어", "ABBR"),
            Map.entry("CATEGORY", "CATEGORY"), Map.entry("도메인(카테고리)", "CATEGORY"), Map.entry("분류", "CATEGORY"),
            Map.entry("CLASS_WORD_YN", "CLASS_WORD_YN"), Map.entry("분류어 여부", "CLASS_WORD_YN"),
            Map.entry("SYNONYMS", "SYNONYMS"), Map.entry("금지어 / 유의어", "SYNONYMS"), Map.entry("유의어", "SYNONYMS"));

    /** 참고 사전 행 하나 → 칸 값. 단어가 비면 null(건너뜀). 분류어 여부는 Y·N 만, 나머지 값은 null. */
    public static Map<String, String> refRow(Map<String, Object> raw) {
        if (raw == null) {
            return null;
        }
        Map<String, String> out = new HashMap<>();
        raw.forEach((k, v) -> {
            String col = k == null ? null : REF_HEADERS.get(k.trim());
            if (col != null && v != null && !out.containsKey(col)) {
                String s = str(v.toString());
                if (s != null) {
                    out.put(col, s);
                }
            }
        });
        if (out.get("WORD") == null) {
            return null;
        }
        // 유니업 ERP 행은 영문명 자리에 「Required」 만 있다 — 영문명이 아니다
        if ("Required".equalsIgnoreCase(out.get("ENG_NAME"))) {
            out.remove("ENG_NAME");
        }
        String yn = upper(out.get("CLASS_WORD_YN"));
        out.put("CLASS_WORD_YN", "Y".equals(yn) || "N".equals(yn) ? yn : null);
        return out;
    }

    /** 참고 사전 유의어 글 → 낱말 목록(쉼표·전각 쉼표로 나누고 괄호 주석을 뗀다). */
    public static List<String> refSynonyms(String synonyms) {
        if (synonyms == null) {
            return List.of();
        }
        Set<String> out = new LinkedHashSet<>();
        for (String s : synonyms.split("[,，]")) {
            String w = PAREN.matcher(s).replaceAll("").trim();
            if (!w.isEmpty()) {
                out.add(w);
            }
        }
        return List.copyOf(out);
    }

    // ── 공통 ─────────────────────────────────────────────────────────

    static String str(Object v) {
        if (v == null) {
            return null;
        }
        String s = v.toString().trim();
        return s.isEmpty() ? null : s;
    }

    static String upper(String s) {
        return s == null ? null : s.toUpperCase(Locale.ROOT);
    }

    static Long toLong(Object v) {
        if (v == null) {
            return null;
        }
        if (v instanceof Number n) {
            return n.longValue();
        }
        String s = v.toString().trim();
        if (s.isEmpty()) {
            return null;
        }
        Matcher m = Pattern.compile("-?\\d+").matcher(s);
        if (!m.matches()) {
            throw invalid("숫자가 아닙니다: " + s);
        }
        return Long.valueOf(s);
    }

    /** 숫자 목록(JSON 이 Integer 로 줄 수도 있다) → Long 목록. null·중복 뺌. */
    public static List<Long> longs(Collection<?> values) {
        if (values == null) {
            return List.of();
        }
        Set<Long> out = new LinkedHashSet<>();
        for (Object o : values) {
            Long l = toLong(o);
            if (l != null) {
                out.add(l);
            }
        }
        return List.copyOf(out);
    }
}
