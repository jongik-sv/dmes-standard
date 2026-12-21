package com.dongkuk.dmes.mdm.dma.naming;

import com.dongkuk.dmes.mdm.common.naming.NamingRules;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/**
 * 용어를 바꿀 때 그 용어를 쓰는 사전 컬럼의 새 이름 계산(D-174). 미리 보기(영향 확인)와 실제 변경이 이 계산 하나를 쓴다. 사전은 모두
 * 바뀌기 전 사전({@code oldDict})이다.
 *
 * <p>논리명 조각과 {@code TERM_IDS} 맞추기 — 앞의 방법이 맞지 않으면 다음 방법을 쓴다.
 * <ol>
 *   <li>분해 대조: 지금 논리명을 정방향 분해하고, 조각마다 후보 가운데 {@code TERM_IDS} 같은 자리 용어를 고른다(동음이의어도 이 ID 로
 *       정한다). 컬럼을 만든 뒤 합성어가 등록돼 조각 하나가 합성어로 잡히면, 그 합성어의 구성 용어가 {@code TERM_IDS} 의 이어진 칸과 같아야
 *       한다.</li>
 *   <li>용어 ID 대조: 컬럼을 만든 뒤 더 긴 단일어(예: 「공급업체」)가 등록되면 분해가 {@code TERM_IDS}(공급·업체)와 달라진다. 이때는
 *       {@code TERM_IDS} 용어마다 그 용어의 표기·별칭·동의어(숫자 틀 포함)가 논리명 앞에서부터 차례로 맞는지 확인한다. 논리명 글자를 남김없이
 *       덮어야 한다.</li>
 * </ol>
 * 어느 쪽이든 고른 용어 약어를 이은 값이 저장된 물리명과 같아야 한다. 맞지 않으면 바꾸지 않고 「자동 변경 불가」로 돌려준다(손으로 고친
 * 물리명 등).
 *
 * <p>맞으면 바뀐 용어 자리만 새 값으로 바꾼다.
 * <ul>
 *   <li>물리명: 새 약어(대문자). 숫자 틀 용어는 원래 숫자를 다시 채운다.</li>
 *   <li>논리명: 그 조각 글자가 옛 용어명과 같을 때만 새 용어명으로 바꾼다. 별칭·동의어로 입력한 말과 띄어쓰기·기호는 그대로 둔다(저장된
 *       논리명은 사람이 입력한 그대로라 「지시일자」처럼 붙여 쓴 것도 있다). 합성어 조각의 구성 용어 이름은 논리명에 없으므로 약어만 바꾼다.</li>
 * </ul>
 *
 * <p>Spring·DB 에 기대지 않는다. 길이·겹침 검사는 부르는 쪽이 한다.
 */
public final class ColumnRenamePlanner {

    /** 용어의 새 값 — 저장할 용어명·약어. 숫자 틀 용어면 {N} 이 든 틀 값이다. */
    public record NewTerm(String termName, String engAbbr) {
    }

    /** 계산 대상 컬럼 — 지금 논리명·물리명·{@code TERM_IDS}(토큰 순서). */
    public record ColumnRow(Long columnId, String columnName, String physName, List<Long> termIds) {
    }

    /** 결과 종류 — 이름이 바뀜, 그대로(바뀐 용어 자리가 이름에 영향 없음), 자동 변경 불가. */
    public enum Outcome {
        RENAMED,
        UNCHANGED,
        FAILED
    }

    /** 컬럼 하나의 계산 결과. {@code FAILED} 면 {@code reason} 만 있고 새 이름은 null 이다. */
    public record Result(ColumnRow column, Outcome outcome, String newColumnName, String newPhysName, String reason) {

        static Result failed(ColumnRow column, String reason) {
            return new Result(column, Outcome.FAILED, null, null, reason);
        }
    }

    /**
     * 논리명 [start, end) 한 조각과 그 조각이 덮는 {@code TERM_IDS} 칸 [from, to). {@code term} 은 한 칸과 바로 맞은 용어(숫자 틀이면 숫자를
     * 채운 사본, 합성어 펼침이면 null), {@code number} 는 숫자 틀 숫자.
     */
    private record Segment(int start, int end, int from, int to, TermEntry term, String number) {
    }

    /** 표면형 일치 — 논리명 [start, end), 숫자 틀이면 숫자. */
    private record Match(int start, int end, String number) {
    }

    /** 합성어 펼침 깊이 상한 — 순환 데이터에서 멈춘다. */
    private static final int MAX_DEPTH = 8;

    private final ColumnNameComposer composer;
    private final Map<Long, TermEntry> byId = new HashMap<>();
    /** 용어 ID → 표기·별칭·동의어(긴 것 먼저). 용어 ID 대조에 쓴다. */
    private final Map<Long, List<String>> surfaces = new HashMap<>();

    public ColumnRenamePlanner(TermDictionary oldDict) {
        this.composer = new ColumnNameComposer(oldDict);
        for (TermEntry e : oldDict.all()) {
            if (e.termId() != null) {
                byId.put(e.termId(), e);
            }
        }
    }

    /** {@code changes}(용어 ID → 새 값)를 넣어 컬럼 하나의 새 이름을 계산한다. */
    public Result plan(ColumnRow column, Map<Long, NewTerm> changes) {
        List<Long> termIds = column.termIds() == null ? List.of() : column.termIds();
        String name = column.columnName() == null ? "" : column.columnName();
        String phys = column.physName() == null ? "" : column.physName();
        if (termIds.isEmpty()) {
            return Result.failed(column, "용어 ID(TERM_IDS)가 없습니다");
        }
        Object byTokens = byTokens(name, termIds);
        String firstReason = byTokens instanceof String reason ? reason : null;
        if (byTokens instanceof List<?> segments) {
            @SuppressWarnings("unchecked")
            List<Segment> list = (List<Segment>) segments;
            Object done = rename(column, name, phys, termIds, list, changes);
            if (done instanceof Result r) {
                return r;
            }
            firstReason = (String) done;
        }
        List<Segment> aligned = new ArrayList<>();
        if (align(name, 0, termIds, 0, aligned)) {
            Object done = rename(column, name, phys, termIds, aligned, changes);
            if (done instanceof Result r) {
                return r;
            }
        }
        return Result.failed(column, firstReason);
    }

    // ── 1. 분해 대조 ─────────────────────────────────────────────────────

    /** 분해 조각과 {@code TERM_IDS} 를 맞춘 조각 목록, 맞지 않으면 까닭(문자열). */
    private Object byTokens(String name, List<Long> termIds) {
        List<NameToken> tokens = composer.forward(name).tokens();
        int[][] spans = spans(name, tokens);
        if (spans == null) {
            return "논리명에서 분해 조각 위치를 찾지 못했습니다";
        }
        List<Segment> out = new ArrayList<>(tokens.size());
        int pos = 0;
        for (int i = 0; i < tokens.size(); i++) {
            NameToken token = tokens.get(i);
            if (pos >= termIds.size()) {
                return "논리명 분해 조각 수(" + tokens.size() + ")가 용어 ID 수(" + termIds.size() + ")보다 많습니다";
            }
            TermEntry hit = null;
            int end = -1;
            for (TermCandidate c : token.candidates()) {
                if (Objects.equals(c.term().termId(), termIds.get(pos))) {
                    hit = c.term();
                    end = pos + 1;
                    break;
                }
            }
            if (hit == null) {
                for (TermCandidate c : token.candidates()) {
                    end = matchParts(c.term().partIds(), termIds, pos, 0);
                    if (end > pos) {
                        break;
                    }
                }
            }
            if (end <= pos) {
                return (i + 1) + "번째 조각 「" + token.surface() + "」이(가) 용어 ID " + termIds.get(pos) + " 와 맞지 않습니다";
            }
            TermEntry template = hit == null ? null : byId.get(hit.termId());
            String number = template != null && template.numberTemplate() ? numberOf(template.termName(), hit.termName()) : null;
            out.add(new Segment(spans[i][0], spans[i][1], pos, end, hit, number));
            pos = end;
        }
        if (pos != termIds.size()) {
            return "논리명 분해 조각이 덮는 용어 ID 수(" + pos + ")와 용어 ID 수(" + termIds.size() + ")가 다릅니다";
        }
        return out;
    }

    /**
     * 합성어 구성 용어 {@code parts} 가 {@code termIds} 의 {@code pos} 칸부터 차례로 맞으면 끝 칸(다음 위치), 아니면 -1. 구성 용어가 그 칸과 바로
     * 같지 않으면 그 구성 용어가 다시 합성어인지 펼쳐 본다(깊이 제한으로 순환을 막는다).
     */
    private int matchParts(List<Long> parts, List<Long> termIds, int pos, int depth) {
        if (parts == null || parts.isEmpty() || depth > MAX_DEPTH) {
            return -1;
        }
        int at = pos;
        for (Long part : parts) {
            if (at < termIds.size() && Objects.equals(part, termIds.get(at))) {
                at++;
                continue;
            }
            TermEntry sub = byId.get(part);
            int end = sub == null ? -1 : matchParts(sub.partIds(), termIds, at, depth + 1);
            if (end <= at) {
                return -1;
            }
            at = end;
        }
        return at;
    }

    /**
     * 분해 조각마다 논리명 안의 [시작, 끝) 위치. 조각 글자(한글·영숫자·{N})를 차례로 맞추며, 그 사이의 구분자(빈칸·기호·따옴표)는 건너뛴다 —
     * 띄어 쓴 합성어(「작업자 사번」)·이어 붙인 숫자 덩어리(「속성 01」)·따옴표 묶음도 한 조각으로 잡힌다. 영문은 대소문자를 무시한다.
     * 못 맞추면 null.
     */
    static int[][] spans(String name, List<NameToken> tokens) {
        int[][] out = new int[tokens.size()][];
        int at = 0;
        for (int t = 0; t < tokens.size(); t++) {
            Match m = matchLiteral(name, at, tokens.get(t).surface());
            if (m == null) {
                return null;
            }
            out[t] = new int[] {m.start(), m.end()};
            at = m.end();
        }
        return out;
    }

    // ── 2. 용어 ID 대조 ───────────────────────────────────────────────────

    /** {@code TERM_IDS} 의 {@code k} 칸부터 논리명 {@code pos} 이후를 남김없이 덮는지(되짚기). 맞으면 {@code out} 에 조각을 채운다. */
    private boolean align(String name, int pos, List<Long> termIds, int k, List<Segment> out) {
        if (k == termIds.size()) {
            return nextWord(name, pos) < 0;
        }
        TermEntry entry = byId.get(termIds.get(k));
        if (entry == null) {
            return false;
        }
        for (String surface : surfacesOf(entry)) {
            Match m = entry.numberTemplate() ? matchTemplate(name, pos, surface) : matchLiteral(name, pos, surface);
            if (m == null) {
                continue;
            }
            TermEntry filled = m.number() == null ? entry : entry.withNumber(m.number());
            out.add(new Segment(m.start(), m.end(), k, k + 1, filled, m.number()));
            if (align(name, m.end(), termIds, k + 1, out)) {
                return true;
            }
            out.remove(out.size() - 1);
        }
        return false;
    }

    /** 용어의 표기·별칭·동의어(끝의 (시스템) 뗌), 긴 것 먼저. 숫자 틀 용어는 {N} 이 든 것만. */
    private List<String> surfacesOf(TermEntry e) {
        return surfaces.computeIfAbsent(e.termId(), id -> {
            Map<String, String> byKey = new LinkedHashMap<>();
            List<String> all = new ArrayList<>();
            all.add(e.termName());
            all.addAll(TermDictionary.parseSurfaces(e.aliasesJson()));
            all.addAll(TermDictionary.parseSurfaces(e.synonymsJson()));
            for (String s : all) {
                if (s == null || e.numberTemplate() != NamingRules.hasSlot(s)) {
                    continue;
                }
                String key = NamingRules.normalizeKey(s);
                if (!key.isEmpty()) {
                    byKey.putIfAbsent(key, s);
                }
            }
            List<String> out = new ArrayList<>(byKey.values());
            out.sort(Comparator.comparingInt((String s) -> NamingRules.normalizeKey(s).length()).reversed());
            return List.copyOf(out);
        });
    }

    // ── 공통 ─────────────────────────────────────────────────────────────

    /** 맞춘 조각으로 물리명을 확인하고 새 이름을 만든다. 물리명이 맞지 않거나 새 약어가 비면 까닭(문자열). */
    private Object rename(ColumnRow column, String name, String phys, List<Long> termIds, List<Segment> segments,
                          Map<Long, NewTerm> changes) {
        List<String> oldAbbrs = new ArrayList<>(termIds.size());
        for (Segment seg : segments) {
            for (int k = seg.from(); k < seg.to(); k++) {
                TermEntry term = seg.term() != null ? seg.term() : byId.get(termIds.get(k));
                String abbr = term == null ? null : upper(term.engAbbr());
                if (abbr == null) {
                    return "「" + name.substring(seg.start(), seg.end()) + "」의 용어에 약어가 없습니다";
                }
                oldAbbrs.add(abbr);
            }
        }
        String oldPhys = String.join("_", oldAbbrs);
        if (!oldPhys.equals(phys)) {
            return "물리명이 용어 약어로 다시 만든 값(" + oldPhys + ")과 다릅니다";
        }

        StringBuilder newName = new StringBuilder();
        List<String> newAbbrs = new ArrayList<>(termIds.size());
        int cursor = 0;
        for (Segment seg : segments) {
            String span = name.substring(seg.start(), seg.end());
            newName.append(name, cursor, seg.start());
            cursor = seg.end();
            TermEntry hit = seg.term();
            if (hit == null) {
                // 합성어 조각 — 구성 용어 칸마다 약어만 바꾼다. 논리명의 합성어 이름은 구성 용어 이름과 따로라 그대로 둔다.
                for (int k = seg.from(); k < seg.to(); k++) {
                    NewTerm change = changes.get(termIds.get(k));
                    String abbr = change == null ? oldAbbrs.get(k) : upper(change.engAbbr());
                    if (abbr == null) {
                        return "용어 ID " + termIds.get(k) + " 의 새 약어가 비어 물리명을 만들 수 없습니다";
                    }
                    newAbbrs.add(abbr);
                }
                newName.append(span);
                continue;
            }
            NewTerm change = changes.get(hit.termId());
            if (change == null) {
                newName.append(span);
                newAbbrs.add(oldAbbrs.get(seg.from()));
                continue;
            }
            String abbr = upper(fill(change.engAbbr(), seg.number()));
            if (abbr == null) {
                return "용어 「" + hit.termName() + "」의 새 약어가 비어 물리명을 만들 수 없습니다";
            }
            newAbbrs.add(abbr);
            TermEntry template = byId.get(hit.termId());
            String oldTermName = template == null ? hit.termName() : template.termName();
            boolean nameChanged = change.termName() != null && !change.termName().equals(oldTermName);
            if (nameChanged && NamingRules.normalizeKey(span).equals(NamingRules.normalizeKey(hit.termName()))) {
                newName.append(fill(change.termName(), seg.number()));
            } else {
                newName.append(span);
            }
        }
        newName.append(name.substring(cursor));
        String nextName = newName.toString();
        String nextPhys = String.join("_", newAbbrs);
        if (nextName.equals(name) && nextPhys.equals(phys)) {
            return new Result(column, Outcome.UNCHANGED, name, phys, null);
        }
        return new Result(column, Outcome.RENAMED, nextName, nextPhys, null);
    }

    /**
     * 논리명 {@code from} 이후 첫 조각 글자부터 {@code surface} 의 조각 글자를 차례로 맞춘다(사이 구분자는 건너뛰고 영문 대소문자 무시).
     * {@code surface} 의 {N} 은 논리명의 {N} 과만 맞는다. 못 맞추면 null.
     */
    private static Match matchLiteral(String name, int from, String surface) {
        int at = from;
        int s = 0;
        int start = -1;
        int end = -1;
        while (s < surface.length()) {
            if (!isWordAt(surface, s)) {
                s++;
                continue;
            }
            at = nextWord(name, at);
            if (at < 0) {
                return null;
            }
            int step = surface.startsWith(NamingRules.NUMBER_SLOT, s) ? NamingRules.NUMBER_SLOT.length() : 1;
            if (step > 1 ? !name.startsWith(NamingRules.NUMBER_SLOT, at)
                    : Character.toUpperCase(surface.charAt(s)) != Character.toUpperCase(name.charAt(at))) {
                return null;
            }
            if (start < 0) {
                start = at;
            }
            s += step;
            at += step;
            end = at;
        }
        return start < 0 ? null : new Match(start, end, null);
    }

    /** 숫자 틀 표면형({N} 하나) — 앞말, 숫자(아스키 숫자 1개 이상 또는 {N}), 뒷말 순으로 맞춘다. 못 맞추면 null. */
    private static Match matchTemplate(String name, int from, String surface) {
        int slot = surface.indexOf(NamingRules.NUMBER_SLOT);
        String prefix = surface.substring(0, slot);
        String suffix = surface.substring(slot + NamingRules.NUMBER_SLOT.length());
        int start;
        int at;
        if (NamingRules.normalizeKey(prefix).isEmpty()) {
            start = nextWord(name, from);
            at = start;
        } else {
            Match head = matchLiteral(name, from, prefix);
            if (head == null) {
                return null;
            }
            start = head.start();
            at = head.end();
        }
        if (start < 0) {
            return null;
        }
        String number;
        if (name.startsWith(NamingRules.NUMBER_SLOT, at)) {
            number = NamingRules.NUMBER_SLOT;
        } else {
            int end = at;
            while (end < name.length() && name.charAt(end) >= '0' && name.charAt(end) <= '9') {
                end++;
            }
            if (end == at) {
                return null;
            }
            number = name.substring(at, end);
        }
        at += number.length();
        if (NamingRules.normalizeKey(suffix).isEmpty()) {
            return new Match(start, at, number);
        }
        Match tail = matchLiteral(name, at, suffix);
        return tail == null || tail.start() != at ? null : new Match(start, tail.end(), number);
    }

    /** {@code from} 이후 첫 조각 글자 위치, 없으면 -1. */
    private static int nextWord(String s, int from) {
        for (int i = from; i < s.length(); i++) {
            if (isWordAt(s, i)) {
                return i;
            }
        }
        return -1;
    }

    /** {@code i} 자리가 조각 글자(한글 음절·영숫자) 또는 숫자 자리 {N} 의 시작인지. */
    private static boolean isWordAt(String s, int i) {
        if (s.startsWith(NamingRules.NUMBER_SLOT, i)) {
            return true;
        }
        char ch = s.charAt(i);
        return (ch >= '가' && ch <= '힣') || (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');
    }

    /** 숫자 틀 표기({@code 레벨{N}})와 숫자를 채운 표기({@code 레벨2})에서 숫자({@code 2}). 모양이 맞지 않으면 null. */
    static String numberOf(String template, String filled) {
        int at = template == null ? -1 : template.indexOf(NamingRules.NUMBER_SLOT);
        if (at < 0 || filled == null) {
            return null;
        }
        String prefix = template.substring(0, at);
        String suffix = template.substring(at + NamingRules.NUMBER_SLOT.length());
        if (filled.length() < prefix.length() + suffix.length() || !filled.startsWith(prefix) || !filled.endsWith(suffix)) {
            return null;
        }
        return filled.substring(prefix.length(), filled.length() - suffix.length());
    }

    private static String fill(String value, String number) {
        return value == null || number == null ? value : value.replace(NamingRules.NUMBER_SLOT, number);
    }

    private static String upper(String abbr) {
        if (abbr == null || abbr.isBlank()) {
            return null;
        }
        return abbr.trim().toUpperCase(Locale.ROOT);
    }
}
