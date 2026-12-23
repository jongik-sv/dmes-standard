package com.dongkuk.dmes.mdm.dma.naming;

import com.dongkuk.dmes.mdm.common.naming.NamingRules;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 한국어 논리명 → 표준 물리명 분해({@link #forward})와 물리명 → 논리명 역분해({@link #reverse})
 * (TSK-04-04 design.md §6.5·§6.6, 원천 02-term-domain-column.md 「컬럼명 속성」).
 */
public final class ColumnNameComposer {

    private final TermDictionary dict;

    public ColumnNameComposer(TermDictionary dict) {
        this.dict = dict;
    }

    /**
     * 정방향 분해. 덩어리마다 왼쪽부터 최장 일치(불변 규칙 I2)로 자르고, 일치가 없으면 다음에 사전 표면형이
     * 시작되는 위치 직전까지를 미등록 토큰 하나로 묶는다(I3). 한 글자 미등록 조각은 붙은 한 글자 용어와 묶는다(I3b).
     * 따옴표("…"·'…'·「…」)로 묶은 구간은 나누지 않고 토큰 하나로 둔다(I3c) — 사람이 분해를 바로잡는 길이다.
     * 띄어 쓴 덩어리 여러 개가 통째로 합성어 하나와 맞으면 그 합성어 토큰 하나로 둔다(D-172 결정 13, 「작업자 사번」 → 작업자사번).
     * 용어 뒤 숫자·{N} 은 그 용어 토큰에 붙인다(2026-12-21 결정, {@link ComposeOptions#attachNumbers}) — 「셀1」 → CEL1, 「셀{N} 두께」·
     * 「셀 {N} 두께」 → CEL{N}_THK. 맨 끝에 띄어 쓴 숫자는 순번이라 밑줄로 잇는다 — 「두께 1」 → THK_1. 숫자가 든 용어(레벨2 = L2)가 먼저다.
     * 앞에 용어가 없는 숫자(「1번」의 1)와 숫자로 끝나는 약어 바로 뒤의 숫자(L2 + 1)는 미등록이다 — 물리명에서 자리를 알 수 없다.
     */
    public NameComposition forward(String input) {
        return forward(input, ComposeOptions.NONE);
    }

    /**
     * 이관 전용 선택을 켠 정방향 분해(기존 컬럼 이관 설계 §7.2). 선택의 뜻은 {@link ComposeOptions} 에 있다.
     * {@link ComposeOptions#NONE}(또는 null)이면 {@link #forward(String)} 와 결과가 같다.
     */
    public NameComposition forward(String input, ComposeOptions options) {
        Lookup lookup = Lookup.of(dict, options == null ? ComposeOptions.NONE : options);
        String normalized = NamingRules.normalizeLogicalName(input);
        List<NameToken> tokens = new ArrayList<>();
        List<Item> items = items(normalized, lookup);
        int c = 0;
        while (c < items.size()) {
            Item item = items.get(c);
            if (item.quoted()) {
                forcedToken(item.text(), tokens, lookup);
                c++;
                continue;
            }
            if (lookup.attachNumbers() && isNumber(item.text())) {
                attachNumber(tokens, item.text(), !item.glued() && c == items.size() - 1);
                c++;
                continue;
            }
            int end = c;
            while (end < items.size() && !items.get(end).quoted() && !(lookup.attachNumbers() && isNumber(items.get(end).text()))) {
                end++;
            }
            List<String> run = items.subList(c, end).stream().map(Item::text).toList();
            int span = compoundSpanAt(run, 0);
            if (span >= 2) {
                String surface = String.join(" ", run.subList(0, span));
                tokens.add(resolved(tokens.size() + 1, surface, dict.candidatesByKey(NamingRules.normalizeKey(surface))));
                c += span;
            } else {
                splitChunk(item.text(), tokens, lookup);
                c++;
            }
        }
        List<String> logical = new ArrayList<>(tokens.size());
        List<String> phys = new ArrayList<>(tokens.size());
        boolean placeholder = false;
        for (NameToken token : tokens) {
            logical.add(wordOf(token));
            phys.add(token.abbr());
            placeholder |= isPlaceholder(token.status())
                    || (token.status() == TokenStatus.CANDIDATE && NamingRules.PLACEHOLDER.equals(token.abbr()));
        }
        return new NameComposition(Direction.FORWARD, input, List.copyOf(tokens),
                String.join(" ", logical), String.join("_", phys), placeholder);
    }

    /**
     * 역분해. {@code _} 조각 여러 개로 된 약어까지 최장 일치하고 대소문자를 무시한다(불변 규칙 I8).
     * 약어 뒤 숫자·{N} 은 용어 뒤에 붙인다: CEL1 → 「셀1」, CEL{N} → 「셀{N}」. 끝의 숫자 조각은 순번이다: THK_1 → 「두께 1」.
     * 숫자가 든 약어(L2)가 먼저다.
     */
    public NameComposition reverse(String input) {
        return reverse(input, ComposeOptions.NONE);
    }

    /** {@link #reverse(String)} — 숫자 붙이기를 끄면({@link ComposeOptions#migration}) 약어에 붙은 숫자·끝 숫자 조각을 미등록으로 둔다. */
    public NameComposition reverse(String input, ComposeOptions options) {
        boolean attach = options == null || options.attachNumbers();
        String normalized = input == null ? "" : input.trim().toUpperCase(Locale.ROOT);
        List<NameToken> tokens = new ArrayList<>();
        for (Piece piece : pieces(NamingRules.physTokens(normalized), attach)) {
            int seq = tokens.size() + 1;
            if (piece.term() != null) {
                NameToken base = new NameToken(seq, piece.base(), TokenStatus.MATCHED, piece.term(), piece.base(),
                        List.of(new TermCandidate(piece.term(), MatchVia.NAME)));
                NameToken token = piece.number() == null ? base : withNumber(base, piece.number(), false);
                tokens.add(piece.index() == null ? token : withNumber(token, piece.index(), true));
            } else {
                tokens.add(new NameToken(seq, piece.base(), TokenStatus.UNKNOWN, null, piece.base(), List.of()));
            }
        }
        List<String> logical = new ArrayList<>(tokens.size());
        boolean placeholder = false;
        for (NameToken token : tokens) {
            if (token.status() == TokenStatus.UNKNOWN) {
                logical.add(NamingRules.PLACEHOLDER);
                placeholder = true;
            } else {
                logical.add(token.selected().termName());
            }
        }
        return new NameComposition(Direction.REVERSE, input, List.copyOf(tokens),
                String.join(" ", logical), normalized, placeholder);
    }

    /** 역분해 조각 — 약어(대문자, 숫자 뺌), 용어(못 찾으면 null), 약어에 붙은 숫자, 끝 순번 숫자. */
    private record Piece(String base, TermEntry term, String number, String index) {

        /** 물리명에서 이 조각이 차지한 글자({@code slot} 이면 붙은 숫자를 {N} 으로, 순번은 뺀다). */
        String text(boolean slot) {
            return number == null ? base : base + (slot ? NamingRules.NUMBER_SLOT : number);
        }
    }

    private List<Piece> pieces(List<String> parts, boolean attach) {
        List<Piece> out = new ArrayList<>();
        int i = 0;
        while (i < parts.size()) {
            Piece last = out.isEmpty() ? null : out.get(out.size() - 1);
            if (attach && i == parts.size() - 1 && last != null && last.term() != null && last.number() == null && isNumber(parts.get(i))) {
                out.set(out.size() - 1, new Piece(last.base(), last.term(), null, parts.get(i)));
                break;
            }
            Piece found = null;
            int used = 1;
            for (int n = Math.min(dict.maxAbbrParts(), parts.size() - i); n >= 1 && found == null; n--) {
                String joined = String.join("_", parts.subList(i, i + n));
                TermEntry term = dict.byAbbr(joined);
                String number = attach && term == null ? NamingRules.trailingNumber(joined) : null;
                if (term != null) {
                    found = new Piece(joined, term, null, null);
                } else if (number != null) {
                    String base = joined.substring(0, joined.length() - number.length());
                    term = base.isEmpty() || base.endsWith("_") || endsWithDigit(base) ? null : dict.byAbbr(base);
                    found = term == null ? null : new Piece(base, term, number, null);
                }
                used = n;
            }
            out.add(found == null ? new Piece(parts.get(i), null, null, null) : found);
            i += found == null ? 1 : used;
        }
        return out;
    }

    /**
     * 실제 물리명을 컬럼 사전에서 찾을 때 볼 이름 하나. 물리명의 숫자를 {N} 으로 바꾼 사전 물리명(대문자)과, 그 논리명의 {N} 에 차례로 넣을
     * 숫자, 논리명 끝에 붙일 순번(사전 이름에 순번 자리가 없을 때만, 아니면 null)이다.
     */
    public record PhysTemplate(String phys, List<String> numbers, String index) {
    }

    /**
     * 컬럼 사전에서 찾을 이름들 — 앞의 것이 먼저다. 물리명 그대로 → 끝 순번을 {N} 으로(COIL_ID_3 → COIL_ID_{N}) → 용어 뒤 숫자를 {N} 으로
     * (CEL1_THK → CEL{N}_THK) → 끝 순번을 뗀 이름(COIL_ID_3 → COIL_ID). 용어 뒤 숫자와 순번이 함께 있으면 두 가지를 조합한다.
     */
    public List<PhysTemplate> physTemplates(String phys) {
        String upper = phys == null ? "" : phys.trim().toUpperCase(Locale.ROOT);
        List<String> parts = NamingRules.physTokens(upper);
        String index = null;
        if (parts.size() > 1 && isNumber(parts.get(parts.size() - 1))) {
            index = parts.get(parts.size() - 1);
            parts = parts.subList(0, parts.size() - 1);
        }
        List<Piece> pieces = pieces(parts, true);
        List<String> numbers = pieces.stream().map(Piece::number).filter(java.util.Objects::nonNull).toList();
        String plain = String.join("_", parts);
        String slotted = pieces.stream().map(p -> p.text(true)).collect(java.util.stream.Collectors.joining("_"));
        Map<String, PhysTemplate> out = new java.util.LinkedHashMap<>();
        out.put(upper, new PhysTemplate(upper, List.of(), null));
        if (index != null) {
            List<String> withIndex = new ArrayList<>(numbers);
            withIndex.add(index);
            String tail = "_" + NamingRules.NUMBER_SLOT;
            out.putIfAbsent(plain + tail, new PhysTemplate(plain + tail, List.of(index), null));
            out.putIfAbsent(slotted + tail, new PhysTemplate(slotted + tail, List.copyOf(withIndex), null));
            out.putIfAbsent(plain, new PhysTemplate(plain, List.of(), index));
        }
        out.putIfAbsent(slotted, new PhysTemplate(slotted, numbers, index));
        return List.copyOf(out.values());
    }

    /** 컬럼 사전 논리명의 {N} 을 차례로 numbers 로 채우고, 순번이 있으면 끝에 띄어 붙인다. */
    public static String fillNumbers(String logical, List<String> numbers, String index) {
        StringBuilder out = new StringBuilder();
        String rest = logical == null ? "" : logical;
        for (String number : numbers) {
            int at = rest.indexOf(NamingRules.NUMBER_SLOT);
            if (at < 0) {
                break;
            }
            out.append(rest, 0, at).append(number);
            rest = rest.substring(at + NamingRules.NUMBER_SLOT.length());
        }
        out.append(rest);
        return index == null ? out.toString() : out + " " + index;
    }

    /** 덩어리 — 한글 음절·영숫자가 이어진 구간. 숫자 자리 {N} 은 글자처럼 덩어리 안에 둔다(그 밖의 글자는 구분자, 불변 규칙 I4). */
    public static List<String> chunks(String text) {
        List<String> out = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        int i = 0;
        while (i < text.length()) {
            if (text.startsWith(NamingRules.NUMBER_SLOT, i)) {
                cur.append(NamingRules.NUMBER_SLOT);
                i += NamingRules.NUMBER_SLOT.length();
                continue;
            }
            char ch = text.charAt(i);
            if ((ch >= '가' && ch <= '힣') || (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')) {
                cur.append(ch);
            } else if (!cur.isEmpty()) {
                out.add(cur.toString());
                cur.setLength(0);
            }
            i++;
        }
        if (!cur.isEmpty()) {
            out.add(cur.toString());
        }
        return out;
    }

    /** 글 전체가 숫자(아스키 숫자들 또는 {N})인지. */
    static boolean isNumber(String s) {
        return s != null && s.equals(NamingRules.trailingNumber(s));
    }

    private static boolean endsWithDigit(String s) {
        return !s.isEmpty() && s.charAt(s.length() - 1) >= '0' && s.charAt(s.length() - 1) <= '9';
    }

    /**
     * 분해할 조각 하나 — 따옴표로 묶은 구간 또는 띄어 쓴 덩어리. glued 는 앞 조각에 바로 붙은 숫자인지({@code 셀1} 의 1, {@code "근접"{N}} 의 {N}).
     */
    private record Item(String text, boolean quoted, boolean glued) {
    }

    /**
     * 입력을 조각으로 나눈다. 숫자 붙이기를 켜면 덩어리 끝의 숫자를 따로 뗀다 — 숫자를 뗀 말로 띄어 쓴 합성어(「작업자 사번1」)를 찾는다.
     * 따옴표 안 끝의 {N} 도 뗀다({N} 은 용어가 아니다). 따옴표 안의 보통 숫자는 묶은 그대로 둔다.
     */
    private List<Item> items(String normalized, Lookup lookup) {
        List<Item> out = new ArrayList<>();
        boolean afterQuote = false;
        for (Segment seg : segments(normalized)) {
            if (seg.quoted()) {
                String text = seg.text().trim();
                boolean slot = lookup.attachNumbers() && text.endsWith(NamingRules.NUMBER_SLOT) && !isNumber(text);
                out.add(new Item(slot ? text.substring(0, text.length() - NamingRules.NUMBER_SLOT.length()) : seg.text(), true, false));
                if (slot) {
                    out.add(new Item(NamingRules.NUMBER_SLOT, false, true));
                }
                afterQuote = !slot;
                continue;
            }
            boolean first = afterQuote && TermDictionary.numberAt(seg.text(), 0) != null;
            for (String chunk : chunks(seg.text())) {
                String number = lookup.attachNumbers() && !isNumber(chunk) ? attachedTail(chunk, lookup) : null;
                out.add(new Item(number == null ? chunk : chunk.substring(0, chunk.length() - number.length()), false, first));
                if (number != null) {
                    out.add(new Item(number, false, true));
                }
                first = false;
            }
            afterQuote = false;
        }
        return out;
    }

    /** 덩어리 끝에서 앞말에 붙일 숫자. 끝 숫자가 숫자 든 용어(레벨2)의 일부이거나 앞말에 붙일 수 없으면 null. */
    private String attachedTail(String chunk, Lookup lookup) {
        List<int[]> parts = segment(chunk.toUpperCase(Locale.ROOT), lookup);
        int[] last = parts.get(parts.size() - 1);
        return last[2] == NUMBER_PART ? chunk.substring(last[0]) : null;
    }

    /**
     * 마지막 토큰 뒤에 숫자를 붙인다. {@code index} 면 끝에 띄어 쓴 순번이다. 붙일 토큰이 없거나 이미 숫자가 있거나, 약어가 숫자로 끝나는데
     * 바로 붙여야 하면(L2 + 1 = L21 은 뜻이 달라진다) 숫자만 미등록 토큰으로 둔다.
     */
    private static void attachNumber(List<NameToken> tokens, String number, boolean index) {
        NameToken last = tokens.isEmpty() ? null : tokens.get(tokens.size() - 1);
        if (last == null || last.number() != null || (!index && endsWithDigit(last.abbr()))) {
            tokens.add(new NameToken(tokens.size() + 1, number, TokenStatus.UNKNOWN, null, NamingRules.PLACEHOLDER, List.of()));
            return;
        }
        tokens.set(tokens.size() - 1, withNumber(last, number, index));
    }

    /** 숫자를 붙인 토큰 — 고른 용어·후보도 숫자를 붙인 사본으로 바꾼다. */
    private static NameToken withNumber(NameToken token, String number, boolean index) {
        List<TermCandidate> candidates = new ArrayList<>(token.candidates().size());
        TermEntry selected = null;
        for (TermCandidate c : token.candidates()) {
            TermEntry term = c.term().withNumber(number, index);
            candidates.add(new TermCandidate(term, c.via()));
            if (c.term() == token.selected()) {
                selected = term;
            }
        }
        String abbr = NamingRules.PLACEHOLDER.equals(token.abbr()) ? token.abbr() : token.abbr() + (index ? "_" : "") + number;
        return new NameToken(token.seq(), token.surface() + (index ? " " : "") + number, token.status(), selected, abbr,
                List.copyOf(candidates), number);
    }

    /**
     * {@code start} 덩어리부터 덩어리 2개 이상을 통째로 이은 말이 합성어(구성 용어가 있는 용어)의 표면형과 맞으면 그 덩어리 수, 아니면 0
     * (D-172 결정 13). 가장 많이 잇는 쪽을 먼저 본다. 덩어리 안을 잘라 맞추지는 않는다 — 「고객 사번」은 고객사 + 번이 아니라 고객 + 사번이다.
     */
    private int compoundSpanAt(List<String> chunks, int start) {
        int best = 0;
        StringBuilder key = new StringBuilder();
        for (int end = start; end < chunks.size(); end++) {
            key.append(NamingRules.normalizeKey(chunks.get(end)));
            if (key.length() > dict.maxSurfaceLength()) {
                break;
            }
            if (end > start && dict.hasKey(key.toString())
                    && dict.candidatesByKey(key.toString()).stream().anyMatch(c -> c.term().compound())) {
                best = end - start + 1;
            }
        }
        return best;
    }

    /**
     * 논리명에 쓸 낱말(D-170). 고른 용어를 별칭으로 찾았으면 입력한 말 그대로 두고, 표기·동의어로 찾았으면 대표 용어
     * 이름을 쓴다(2026-12-21 — 별칭 = MES 안 같은 단어의 다른 말이라 MES 사람이 쓴 말을 남기고, 동의어 = 다른 시스템의 말이라
     * 대표 이름으로 바꾼다. 전에는 동의어·별칭 역할이 반대였다). 용어가 없으면(미등록) 입력한 말이다. 물리명은 어느 쪽이든 고른 용어의 약어다.
     * 띄어 쓴 덩어리를 이어 합성어로 찾은 토큰(표면형에 빈칸이 있다)은 입력한 말 그대로 둔다(D-172 결정 13).
     */
    public static String wordOf(NameToken token) {
        TermEntry selected = token.selected();
        String typed = token.surface();
        if (token.number() != null) {
            typed = typed.substring(0, typed.length() - token.number().length()).trim(); // 순번 앞 빈칸은 합성어의 빈칸이 아니다
        }
        if (selected == null || typed.indexOf(' ') >= 0) {
            return token.surface();
        }
        for (TermCandidate c : token.candidates()) {
            if (c.term() == selected) {
                return c.via() == MatchVia.ALIAS ? token.surface() : selected.termName();
            }
        }
        return selected.termName();
    }

    /** UNKNOWN·NO_ABBR 은 물리명에서 {@code ***} 자리다(불변 규칙 I1). */
    public static boolean isPlaceholder(TokenStatus status) {
        return status == TokenStatus.UNKNOWN || status == TokenStatus.NO_ABBR;
    }

    /** 따옴표 쌍 — 여는 글자와 닫는 글자. 닫는 글자가 없으면 여는 글자부터 보통 글자로 다룬다. */
    private static final String QUOTE_OPEN = "\"'「";
    private static final String QUOTE_CLOSE = "\"'」";

    /** 입력의 한 구간 — 따옴표 밖(보통)이거나 따옴표 안(묶음). 따옴표 글자는 넣지 않는다. */
    record Segment(String text, boolean quoted) {
    }

    /** 입력을 따옴표 밖·안 구간으로 나눈다(I3c). */
    static List<Segment> segments(String s) {
        List<Segment> out = new ArrayList<>();
        StringBuilder plain = new StringBuilder();
        int i = 0;
        while (i < s.length()) {
            int q = QUOTE_OPEN.indexOf(s.charAt(i));
            int close = q < 0 ? -1 : s.indexOf(QUOTE_CLOSE.charAt(q), i + 1);
            if (close < 0) {
                plain.append(s.charAt(i));
                i++;
                continue;
            }
            if (!plain.isEmpty()) {
                out.add(new Segment(plain.toString(), false));
                plain.setLength(0);
            }
            out.add(new Segment(s.substring(i + 1, close), true));
            i = close + 1;
        }
        if (!plain.isEmpty()) {
            out.add(new Segment(plain.toString(), false));
        }
        return out;
    }

    /** 따옴표로 묶은 구간 — 구분자를 빼고 통째로 사전을 찾는다. 사전에 없으면 추가 낱말, 그래도 없으면 미등록 토큰 하나, 비었으면 버린다. */
    private void forcedToken(String quoted, List<NameToken> tokens, Lookup lookup) {
        String surface = String.join("", chunks(quoted));
        if (surface.isEmpty()) {
            return;
        }
        String key = surface.toUpperCase(Locale.ROOT);
        if (dict.hasKey(key)) {
            tokens.add(resolved(tokens.size() + 1, surface, dict.candidatesByKey(key)));
        } else if (lookup.extras().containsKey(key)) {
            tokens.add(candidate(tokens.size() + 1, surface, lookup.extras().get(key)));
        } else {
            tokens.add(new NameToken(tokens.size() + 1, surface, TokenStatus.UNKNOWN, null,
                    NamingRules.PLACEHOLDER, List.of()));
        }
    }

    /** 영문자로만 된 덩어리. */
    private static final java.util.regex.Pattern LATIN_WORD = java.util.regex.Pattern.compile("[A-Za-z]+");

    /**
     * 붙여 쓴 덩어리 한 조각 — 표기, 사전(또는 추가 낱말)으로 덮였는지, 숫자만인지, 추가 낱말로 덮였는지.
     *
     * @param surface 덩어리 안 원래 표기
     * @param covered 사전 용어·추가 낱말로 맞춘 조각
     * @param digits  사전에 없는 숫자만 조각(낱말이 아님)
     * @param extra   추가 낱말(등록 전 용어 대상)로 맞춘 조각 — {@link #chunkPieces(String, ComposeOptions)} 만 채운다
     */
    public record ChunkPiece(String surface, boolean covered, boolean digits, boolean extra) {

        /** 추가 낱말 없이 자른 조각. */
        public ChunkPiece(String surface, boolean covered, boolean digits) {
            this(surface, covered, digits, false);
        }
    }

    /**
     * 붙여 쓴 덩어리를 사전 최장 일치로 자른 조각(2026-12-21, 덩어리 용어 대상 나누기). 큰 덩어리 먼저·추가 낱말 없이 자르고, 한 글자
     * 미등록 조각은 이웃과 묶는다(I3b). 영문자만인 덩어리는 쪼개지 않는다 — 통째로 하나(영문 낱말 통째로 규칙과 같음).
     * 분해 결과는 바꾸지 않는다 — 용어 대상 모으기·나누기 제안만 쓴다.
     */
    public List<ChunkPiece> chunkPieces(String chunk) {
        return chunkPieces(chunk, ComposeOptions.NONE);
    }

    /**
     * {@link #chunkPieces(String)} 에 추가 낱말을 더한 것(2026-12-21, 용어 대상 낱말 바꾸기). 추가 낱말도 사전처럼 최장 일치에 넣는다 —
     * 「소모누계량」 은 사전 {소모, 계량} 에 추가 낱말 누계량이 있으면 소모|누계량 이다(누계량 3글자가 같은 자리 미등록 「누」 보다 길다).
     * 추가 낱말로 맞춘 조각은 {@code covered}·{@code extra} 가 모두 참이다. 큰 덩어리 먼저 선택은 보지 않는다.
     */
    public List<ChunkPiece> chunkPieces(String chunk, ComposeOptions options) {
        if (chunk == null || chunk.isBlank()) {
            return List.of();
        }
        ComposeOptions opts = options == null ? ComposeOptions.NONE : options;
        String c = chunk.trim();
        String key = c.toUpperCase(Locale.ROOT);
        if (LATIN_WORD.matcher(c).matches()) {
            boolean extra = !dict.hasKey(key) && dict.byLatinWord(c) == null && opts.extraWords().containsKey(key);
            return List.of(new ChunkPiece(c, extra || dict.hasKey(key) || dict.byLatinWord(c) != null, false, extra));
        }
        Lookup lookup = new Lookup(opts.extraWords(), Math.max(dict.maxSurfaceLength(), opts.maxExtraLength()), false, false, false);
        List<ChunkPiece> out = new ArrayList<>();
        for (int[] p : mergeSingleCharUnknown(segment(key, lookup))) {
            out.add(new ChunkPiece(c.substring(p[0], p[1]), p[2] != 0, p[2] == 0 && digitsOnly(key, p[0], p[1]), p[2] == 3));
        }
        return out;
    }

    /** 조각 표시 — 앞 조각에 붙일 숫자(숫자 붙이기를 켰을 때만). */
    private static final int NUMBER_PART = 2;

    /** [시작, 끝, 사전 일치] 조각 — 최장 일치. 표시 0 = 미등록, 1 = 사전, 2 = 앞 조각에 붙일 숫자, 3 = 추가 낱말(이관 분해만). */
    private List<int[]> segment(String key, Lookup lookup) {
        List<int[]> parts = new ArrayList<>();
        int i = 0;
        while (i < key.length()) {
            int length = longestMatchAt(key, i, lookup);
            if (length > 0) {
                parts.add(new int[] {i, i + length, dict.hasKey(key.substring(i, i + length)) ? 1 : 3});
                i += length;
                continue;
            }
            int number = i == 0 ? 0 : attachableNumberAt(key, i, lookup);
            if (number > 0) {
                parts.add(new int[] {i, i + number, NUMBER_PART});
                i += number;
                continue;
            }
            int j = i + step(key, i);
            boolean digit = TermDictionary.numberAt(key, i) != null;
            while (j < key.length() && longestMatchAt(key, j, lookup) == 0 && (digit || attachableNumberAt(key, j, lookup) == 0)) {
                digit |= TermDictionary.numberAt(key, j) != null;
                j += step(key, j);
            }
            parts.add(new int[] {i, j, 0});
            i = j;
        }
        return parts;
    }

    /**
     * {@code at} 의 숫자를 앞 조각에 붙일 수 있으면 그 글자 수, 아니면 0. 숫자가 덩어리 끝이거나 바로 뒤에 사전 용어가 올 때만이다 —
     * 「코일1차」 의 1 은 차에 걸린 숫자일 수 있어 「1차」 를 미등록으로 둔다.
     */
    private int attachableNumberAt(String key, int at, Lookup lookup) {
        String number = lookup.attachNumbers() ? TermDictionary.numberAt(key, at) : null;
        if (number == null) {
            return 0;
        }
        int end = at + number.length();
        return end == key.length() || longestMatchAt(key, end, lookup) > 0 ? number.length() : 0;
    }

    private void splitChunk(String chunk, List<NameToken> tokens, Lookup lookup) {
        String key = chunk.toUpperCase(Locale.ROOT);
        // [시작, 끝, 사전 일치 1/0] 조각 — 먼저 최장 일치로 자른 뒤 한 글자 미등록 조각을 이웃과 묶는다.
        List<int[]> parts = segment(key, lookup);
        if (parts.isEmpty()) {
            return;
        }
        List<int[]> merged = mergeSingleCharUnknown(parts);
        boolean wholeHit = merged.size() == 1 && merged.get(0)[2] != 0;
        if (lookup.latinWholeWord() && !wholeHit && LATIN_WORD.matcher(chunk).matches()) {
            // 영문 낱말 통째로(이관 분해) — 영문자만 있는 덩어리가 이름·별칭·동의어로 통째로 맞지 않으면 약어·영문명을
            // 대소문자 무시로 찾는다(「Coil」 → COIL 코일, 2026-12-21). 그래도 없으면 쪼개지 않고 미등록 하나로 둔다.
            TermEntry latin = dict.byLatinWord(chunk);
            if (latin != null) {
                tokens.add(resolved(tokens.size() + 1, chunk, List.of(new TermCandidate(latin, MatchVia.SYNONYM))));
            } else {
                tokens.add(new NameToken(tokens.size() + 1, chunk, TokenStatus.UNKNOWN, null, NamingRules.PLACEHOLDER, List.of()));
            }
            return;
        }
        if (lookup.bigChunkFirst() && merged.size() > 1
                && merged.stream().anyMatch(p -> p[2] == 0 && !digitsOnly(key, p[0], p[1]))) {
            // 큰 덩어리 먼저(이관 분해) — 다 덮지 못하면 쪼개지 않고 덩어리 전체를 미등록 하나로 둔다.
            // 숫자만 있는 미등록 조각(「색상코드3」의 3)은 낱말이 아니라 덮지 못한 것으로 보지 않는다.
            tokens.add(new NameToken(tokens.size() + 1, chunk, TokenStatus.UNKNOWN, null, NamingRules.PLACEHOLDER, List.of()));
            return;
        }
        for (int[] p : merged) {
            if (p[2] == 3) {
                tokens.add(candidate(tokens.size() + 1, chunk.substring(p[0], p[1]),
                        lookup.extras().get(key.substring(p[0], p[1]))));
            } else if (p[2] == NUMBER_PART) {
                attachNumber(tokens, chunk.substring(p[0], p[1]), false);
            } else if (p[2] == 1) {
                tokens.add(resolved(tokens.size() + 1, chunk.substring(p[0], p[1]),
                        dict.candidatesByKey(key.substring(p[0], p[1]))));
            } else {
                tokens.add(new NameToken(tokens.size() + 1, chunk.substring(p[0], p[1]), TokenStatus.UNKNOWN, null,
                        NamingRules.PLACEHOLDER, List.of()));
            }
        }
    }

    /**
     * 한 글자 미등록 조각은 바로 붙은 한 글자 용어 조각과 묶어 미등록 하나로 둔다(불변 규칙 I3b).
     * 「근접」(사전에 근만 있음) 을 근·접 으로, 「편차」(차만 있음) 를 편·차 로 쪼개지 않는다 — 한 글자 미등록 조각은 거의 낱말이 아니다.
     * 두 글자 넘는 용어는 묶지 않는다(원재료·두께 같은 용어는 그대로 맞춘다).
     */
    static List<int[]> mergeSingleCharUnknown(List<int[]> parts) {
        List<int[]> out = new ArrayList<>(parts.size());
        for (int[] p : parts) {
            out.add(p.clone());
        }
        boolean changed = true;
        while (changed) {
            changed = false;
            for (int k = 0; k < out.size(); k++) {
                int[] p = out.get(k);
                if (p[2] != 0 || p[1] - p[0] != 1) {
                    continue;
                }
                if (k > 0 && out.get(k - 1)[2] != NUMBER_PART && out.get(k - 1)[1] - out.get(k - 1)[0] == 1) {
                    out.set(k - 1, new int[] {out.get(k - 1)[0], p[1], 0});
                    out.remove(k);
                    changed = true;
                    break;
                }
                if (k + 1 < out.size() && out.get(k + 1)[2] != NUMBER_PART && out.get(k + 1)[1] - out.get(k + 1)[0] == 1) {
                    out.set(k, new int[] {p[0], out.get(k + 1)[1], 0});
                    out.remove(k + 1);
                    changed = true;
                    break;
                }
            }
        }
        // 이어진 미등록 조각은 하나로 잇는다.
        List<int[]> joined = new ArrayList<>(out.size());
        for (int[] p : out) {
            int[] last = joined.isEmpty() ? null : joined.get(joined.size() - 1);
            if (last != null && last[2] == 0 && p[2] == 0 && last[1] == p[0]) {
                last[1] = p[1];
            } else {
                joined.add(p);
            }
        }
        return joined;
    }

    /** {@code key[from, to)} 가 숫자(아스키 숫자·{N})로만 되어 있는지. */
    private static boolean digitsOnly(String key, int from, int to) {
        String part = key.substring(from, to).replace(NamingRules.NUMBER_SLOT, "0");
        return !part.isEmpty() && part.chars().allMatch(ch -> ch >= '0' && ch <= '9');
    }

    /** 미등록 구간을 넓히는 걸음 — {N} 은 통째로 건너뛴다. */
    private static int step(String key, int at) {
        return key.startsWith(NamingRules.NUMBER_SLOT, at) ? NamingRules.NUMBER_SLOT.length() : 1;
    }

    private int longestMatchAt(String key, int start, Lookup lookup) {
        for (int length = Math.min(lookup.maxLength(), key.length() - start); length >= 1; length--) {
            String sub = key.substring(start, start + length);
            if (lookup.attachNumbers() && start + length < key.length() && endsWithDigit(sub) && Character.isDigit(key.charAt(start + length))) {
                continue; // 숫자 중간에서 자르지 않는다 — 「레벨23」 은 레벨2 + 3 이 아니다
            }
            if (dict.hasKey(sub) || lookup.extras().containsKey(sub)) {
                return length;
            }
        }
        return 0;
    }

    /** 한 번의 정방향 분해에 쓰는 찾기 범위 — 추가 낱말, 최장 일치 상한(사전·추가 낱말 중 긴 쪽), 큰 덩어리 먼저. */
    private record Lookup(Map<String, ComposeOptions.ExtraWord> extras, int maxLength, boolean bigChunkFirst,
                          boolean latinWholeWord, boolean attachNumbers) {

        static Lookup of(TermDictionary dict, ComposeOptions options) {
            return new Lookup(options.extraWords(), Math.max(dict.maxSurfaceLength(), options.maxExtraLength()),
                    options.bigChunkFirst(), options.latinWholeWord(), options.attachNumbers());
        }
    }

    /** 추가 낱말(등록 전 용어 대상)로 찾은 토큰. 등록 용어가 아니라 selected 는 null 이다. 약어가 없으면 {@code ***} 다. */
    private static NameToken candidate(int seq, String surface, ComposeOptions.ExtraWord word) {
        String abbr = word.engAbbr() == null || word.engAbbr().isBlank()
                ? NamingRules.PLACEHOLDER : word.engAbbr().trim().toUpperCase(Locale.ROOT);
        return new NameToken(seq, surface, TokenStatus.CANDIDATE, null, abbr, List.of());
    }

    private static NameToken resolved(int seq, String surface, List<TermCandidate> candidates) {
        TermCandidate first = candidates.get(0);
        TokenStatus status;
        if (candidates.size() > 1) {
            status = TokenStatus.AMBIGUOUS;
        } else {
            // 상태 SYNONYM = 「다른 말로 찾음」(논리명에 입력한 말을 남김). 2026-12-21 부터 별칭으로 찾은 경우다(화면 표시는 「별칭」).
            status = first.via() == MatchVia.ALIAS ? TokenStatus.SYNONYM : TokenStatus.MATCHED;
        }
        TermEntry selected = first.term();
        String abbr = selected.engAbbr();
        if (abbr == null || abbr.isBlank()) {
            status = TokenStatus.NO_ABBR;
            abbr = NamingRules.PLACEHOLDER;
        }
        return new NameToken(seq, surface, status, selected, abbr, candidates);
    }
}
