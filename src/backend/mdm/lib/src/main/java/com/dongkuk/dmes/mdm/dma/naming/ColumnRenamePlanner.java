package com.dongkuk.dmes.mdm.dma.naming;

import com.dongkuk.dmes.mdm.common.naming.NamingRules;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/**
 * 용어를 바꿀 때 그 용어를 쓰는 사전 컬럼의 새 이름 계산(D-174). 미리 보기(영향 확인)와 실제 변경이 이 계산 하나를 쓴다.
 *
 * <p>순서
 * <ol>
 *   <li>바뀌기 전 사전({@code oldDict})으로 지금 논리명을 분해한다.</li>
 *   <li>위치마다 후보 가운데 {@code TERM_IDS} 의 같은 자리 용어 ID 와 같은 후보를 고른다(동음이의어도 이 ID 로 정한다). 컬럼을 만든 뒤
 *       합성어가 등록돼 조각 하나가 합성어로 잡히면, 그 합성어의 구성 용어가 {@code TERM_IDS} 의 이어진 칸들과 같아야 한다.</li>
 *   <li>고른 후보의 약어를 이은 값이 저장된 물리명과 같아야 한다. 조각 수·용어 ID·물리명 가운데 하나라도 맞지 않으면 바꾸지 않고
 *       「자동 변경 불가」로 돌려준다(손으로 고친 물리명 등).</li>
 *   <li>맞으면 바뀐 용어 자리만 새 값으로 바꾼다.
 *     <ul>
 *       <li>물리명: 새 약어(대문자). 숫자 틀 용어는 원래 숫자를 다시 채운다.</li>
 *       <li>논리명: 저장된 논리명 안 그 조각 글자가 옛 용어명과 같을 때만 새 용어명으로 바꾼다. 별칭·동의어로 입력한 말과 띄어쓰기·기호는
 *           그대로 둔다(저장된 논리명은 사람이 입력한 그대로라 「지시일자」처럼 붙여 쓴 것도 있다).</li>
 *     </ul>
 *   </li>
 * </ol>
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

    /** 합성어 펼침 깊이 상한 — 순환 데이터에서 멈춘다. */
    private static final int MAX_DEPTH = 8;

    private final ColumnNameComposer composer;
    private final Map<Long, TermEntry> byId = new HashMap<>();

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
        List<NameToken> tokens = composer.forward(name).tokens();
        int[][] spans = spans(name, tokens);
        if (spans == null) {
            return Result.failed(column, "논리명에서 분해 조각 위치를 찾지 못했습니다");
        }

        // 위치마다 고른 용어. 조각 하나가 TERM_IDS 여러 칸을 덮을 수 있다 — 컬럼을 만든 뒤 합성어가 등록되면(「공급업체」) 지금 사전은 합성어
        // 하나로 분해하지만 TERM_IDS 는 구성 용어(공급·업체)를 그대로 가리킨다. 이때는 합성어의 구성 용어가 그 칸들과 같아야 한다.
        List<int[]> slices = new ArrayList<>(tokens.size()); // [TERM_IDS 시작, 끝)
        List<TermEntry> direct = new ArrayList<>(tokens.size()); // 한 칸과 바로 맞으면 그 후보(숫자 틀이면 숫자를 채운 사본), 아니면 null
        int pos = 0;
        for (int i = 0; i < tokens.size(); i++) {
            NameToken token = tokens.get(i);
            if (pos >= termIds.size()) {
                return Result.failed(column, "논리명 분해 조각 수(" + tokens.size() + ")가 용어 ID 수(" + termIds.size() + ")보다 많습니다");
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
                return Result.failed(column, (i + 1) + "번째 조각 「" + token.surface() + "」이(가) 용어 ID " + termIds.get(pos)
                        + " 와 맞지 않습니다");
            }
            slices.add(new int[] {pos, end});
            direct.add(hit);
            pos = end;
        }
        if (pos != termIds.size()) {
            return Result.failed(column, "논리명 분해 조각이 덮는 용어 ID 수(" + pos + ")와 용어 ID 수(" + termIds.size() + ")가 다릅니다");
        }

        List<String> oldAbbrs = new ArrayList<>(termIds.size());
        for (int i = 0; i < tokens.size(); i++) {
            for (int k = slices.get(i)[0]; k < slices.get(i)[1]; k++) {
                TermEntry term = direct.get(i) != null ? direct.get(i) : byId.get(termIds.get(k));
                String abbr = term == null ? null : upper(term.engAbbr());
                if (abbr == null) {
                    return Result.failed(column, (i + 1) + "번째 조각 「" + tokens.get(i).surface() + "」의 용어에 약어가 없습니다");
                }
                oldAbbrs.add(abbr);
            }
        }
        String oldPhys = String.join("_", oldAbbrs);
        if (!oldPhys.equals(phys)) {
            return Result.failed(column, "물리명이 용어 약어로 다시 만든 값(" + oldPhys + ")과 다릅니다");
        }

        StringBuilder newName = new StringBuilder();
        List<String> newAbbrs = new ArrayList<>(termIds.size());
        int cursor = 0;
        for (int i = 0; i < tokens.size(); i++) {
            String span = name.substring(spans[i][0], spans[i][1]);
            newName.append(name, cursor, spans[i][0]);
            cursor = spans[i][1];
            TermEntry hit = direct.get(i);
            if (hit == null) {
                // 합성어 조각 — 구성 용어 칸마다 약어만 바꾼다. 논리명의 합성어 이름은 구성 용어 이름과 따로라 그대로 둔다.
                for (int k = slices.get(i)[0]; k < slices.get(i)[1]; k++) {
                    NewTerm change = changes.get(termIds.get(k));
                    String abbr = change == null ? oldAbbrs.get(k) : upper(change.engAbbr());
                    if (abbr == null) {
                        return Result.failed(column, "용어 ID " + termIds.get(k) + " 의 새 약어가 비어 물리명을 만들 수 없습니다");
                    }
                    newAbbrs.add(abbr);
                }
                newName.append(span);
                continue;
            }
            int k = slices.get(i)[0];
            NewTerm change = changes.get(hit.termId());
            if (change == null) {
                newName.append(span);
                newAbbrs.add(oldAbbrs.get(k));
                continue;
            }
            TermEntry template = byId.get(hit.termId());
            String number = template != null && template.numberTemplate() ? numberOf(template.termName(), hit.termName()) : null;
            String abbr = upper(fill(change.engAbbr(), number));
            if (abbr == null) {
                return Result.failed(column, "용어 「" + hit.termName() + "」의 새 약어가 비어 물리명을 만들 수 없습니다");
            }
            newAbbrs.add(abbr);
            String oldTermName = template == null ? hit.termName() : template.termName();
            boolean nameChanged = change.termName() != null && !change.termName().equals(oldTermName);
            if (nameChanged && NamingRules.normalizeKey(span).equals(NamingRules.normalizeKey(hit.termName()))) {
                newName.append(fill(change.termName(), number));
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
            String surface = tokens.get(t).surface();
            int s = 0;
            int start = -1;
            int end = -1;
            while (s < surface.length()) {
                if (!isWordAt(surface, s)) {
                    s++;
                    continue;
                }
                while (at < name.length() && !isWordAt(name, at)) {
                    at++; // 조각 앞·안의 구분자
                }
                if (at >= name.length()) {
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
            if (start < 0) {
                return null;
            }
            out[t] = new int[] {start, end};
        }
        return out;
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
