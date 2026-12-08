package com.dongkuk.dmes.mcm.help.parse;

import com.dongkuk.dmes.mcm.help.model.HelpContact;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.yaml.snakeyaml.DumperOptions;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;
import org.yaml.snakeyaml.error.YAMLException;
import org.yaml.snakeyaml.representer.Representer;
import org.yaml.snakeyaml.resolver.Resolver;

/** 머리 정보({@code ---} … {@code ---})와 본문. 값은 모두 글자로 읽는다(ON·날짜·숫자를 바꾸지 않는다). */
final class HelpFrontMatter {

    private static final Pattern FENCE = Pattern.compile("---[ \\t]*");

    private final Map<String, Object> values;
    private final String body;

    private HelpFrontMatter(Map<String, Object> values, String body) {
        this.values = values;
        this.body = body;
    }

    /** @throws IllegalArgumentException 닫히지 않았거나 YAML 이 잘못됨 */
    static HelpFrontMatter parse(String text) {
        List<String> lines = List.of(text.split("\n", -1));
        if (!FENCE.matcher(lines.get(0)).matches()) return new HelpFrontMatter(Map.of(), text);
        for (int i = 1; i < lines.size(); i++) {
            if (FENCE.matcher(lines.get(i)).matches()) {
                return new HelpFrontMatter(load(String.join("\n", lines.subList(1, i))),
                        String.join("\n", lines.subList(i + 1, lines.size())));
            }
        }
        throw new IllegalArgumentException("머리 정보가 닫히지 않았습니다");
    }

    String body() {
        return body;
    }

    /** 글자 값. 없거나 비면 null. 목록·맵이면 오류. */
    String text(String key) {
        Object v = values.get(key);
        if (v == null) return null;
        if (v instanceof Map || v instanceof Collection) throw new IllegalArgumentException("머리 정보 「" + key + "」는 글자여야 합니다");
        String s = v.toString().trim();
        return s.isEmpty() ? null : s;
    }

    String required(String key) {
        String s = text(key);
        if (s == null) throw new IllegalArgumentException("머리 정보 「" + key + "」가 없습니다");
        return s;
    }

    /** 글자 목록. 글자 하나도 받는다. */
    List<String> texts(String key) {
        Object v = values.get(key);
        if (v == null) return List.of();
        List<String> out = new ArrayList<>();
        for (Object o : v instanceof Collection<?> c ? c : List.of(v)) {
            if (o instanceof Map || o instanceof Collection) throw new IllegalArgumentException("머리 정보 「" + key + "」는 글자 목록이어야 합니다");
            if (o != null && !o.toString().isBlank()) out.add(o.toString().trim());
        }
        return List.copyOf(out);
    }

    /** 맵(낱말: 뜻)의 글자를 「낱말」「뜻」 순서로 편다. */
    List<String> mapTexts(String key) {
        Object v = values.get(key);
        if (v == null || "".equals(v)) return List.of();
        if (!(v instanceof Map<?, ?> map)) throw new IllegalArgumentException("머리 정보 「" + key + "」는 {낱말: 뜻} 이어야 합니다");
        List<String> out = new ArrayList<>();
        map.forEach((k, value) -> {
            out.add(String.valueOf(k));
            if (value != null && !value.toString().isBlank()) out.add(value.toString());
        });
        return List.copyOf(out);
    }

    /** 맵 목록에서 한 칸만 모은다(시험 질문의 「질문」). */
    List<String> column(String key, String field) {
        Object v = values.get(key);
        if (v == null || "".equals(v)) return List.of();
        if (!(v instanceof Collection<?> list)) throw new IllegalArgumentException("머리 정보 「" + key + "」는 목록이어야 합니다");
        List<String> out = new ArrayList<>();
        for (Object o : list) {
            if (!(o instanceof Map<?, ?> m)) throw new IllegalArgumentException("머리 정보 「" + key + "」의 줄은 {" + field + ": …} 이어야 합니다");
            if (m.get(field) != null) out.add(m.get(field).toString());
        }
        return List.copyOf(out);
    }

    /** 머리 정보의 키 전부(쓴 순서). */
    List<String> keys() {
        return List.copyOf(values.keySet());
    }

    /**
     * 담당자 목록 — {@code - {이름: …, 부서: …, 전화: "1001", 메일: …}}. 없거나 빈 목록이면 빈 목록(위 단계를 쓴다).
     * 이름·전화가 없는 줄은 뺀다(검사 build-help --check 가 막는 모양이다). 목록이 아니면 오류.
     */
    List<HelpContact> contacts(String key) {
        Object v = values.get(key);
        if (v == null || "".equals(v)) return List.of();
        if (!(v instanceof Collection<?> list)) throw new IllegalArgumentException("머리 정보 「" + key + "」는 담당자 목록이어야 합니다");
        List<HelpContact> out = new ArrayList<>();
        for (Object o : list) {
            if (!(o instanceof Map<?, ?> m)) throw new IllegalArgumentException("머리 정보 「" + key + "」의 줄은 {이름: …, 전화: …} 이어야 합니다");
            String name = cell(m, "이름");
            String phone = cell(m, "전화");
            if (name != null && phone != null) out.add(new HelpContact(name, cell(m, "부서"), phone, cell(m, "메일")));
        }
        return List.copyOf(out);
    }

    private static String cell(Map<?, ?> m, String field) {
        Object v = m.get(field);
        if (v == null || v instanceof Map || v instanceof Collection) return null;
        String s = v.toString().trim();
        return s.isEmpty() ? null : s;
    }

    private static Map<String, Object> load(String yaml) {
        LoaderOptions options = new LoaderOptions();
        options.setAllowDuplicateKeys(false);
        options.setMaxAliasesForCollections(0);
        Object root;
        try {
            DumperOptions dumper = new DumperOptions();
            root = new Yaml(new SafeConstructor(options), new Representer(dumper), dumper, options, new TextResolver()).load(yaml);
        } catch (YAMLException e) {
            throw new IllegalArgumentException("머리 정보를 읽지 못했습니다: " + firstLine(e.getMessage()), e);
        }
        if (root == null || "".equals(root)) return Map.of();
        if (!(root instanceof Map<?, ?> map)) throw new IllegalArgumentException("머리 정보가 「이름: 값」 모양이 아닙니다");
        Map<String, Object> out = new LinkedHashMap<>();
        map.forEach((k, v) -> out.put(String.valueOf(k), v));
        return out;
    }

    private static String firstLine(String s) {
        return s == null ? "" : s.lines().findFirst().orElse("");
    }

    /** 따옴표 없는 값을 참·거짓·숫자·날짜로 바꾸지 않는다. */
    private static final class TextResolver extends Resolver {
        @Override
        protected void addImplicitResolvers() {
            // 비워 둔다 — 모두 글자
        }
    }
}
