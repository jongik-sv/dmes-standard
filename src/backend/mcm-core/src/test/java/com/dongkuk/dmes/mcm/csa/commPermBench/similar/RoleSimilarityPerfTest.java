/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: RoleSimilarity 성능 측정(합성 PermGraph 1000 역할). 평소 실행에서는 건너뛴다 — 환경변수 PERF=true 또는 -Dperf=true 일 때만 돈다.
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.similar;

import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIf;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.function.Supplier;

/**
 * 실행: {@code PERF=true ./gradlew :mcm-core:test --tests '*RoleSimilarityPerfTest*'}.
 * (mcm-core 시험 JVM 은 시스템 속성을 넘기지 않아 환경변수도 받는다. 빌드 설정은 건드리지 않는다.)
 */
@Tag("perf")
@EnabledIf("perfOn")
class RoleSimilarityPerfTest {
    static final int ROLES = 1000, SCREENS = 400, COMMON = 3, WARM = 2, RUNS = 5;
    static final String[] BTNS = {"search", "save", "delete", "excel", "print"};

    static boolean perfOn() {
        return "true".equalsIgnoreCase(System.getProperty("perf")) || "true".equalsIgnoreCase(System.getenv("PERF"));
    }

    /** 고정 시드 합성 그래프. 화면 3개는 모든 역할이 가진다. 5~60 화면, 화면당 낱개 1~3개. */
    static PermGraph synthetic(long seed) {
        Random rnd = new Random(seed);
        Map<String, Map<String, RolePerm>> perms = new LinkedHashMap<>();
        for (int r = 0; r < ROLES; r++) {
            String role = String.format("R%04d", r);
            Map<String, RolePerm> m = new LinkedHashMap<>();
            for (int c = 0; c < COMMON; c++) {
                put(m, role, "C" + c, List.of("search"));
            }
            int n = 5 + rnd.nextInt(56);
            while (m.size() < n + COMMON) {
                String obj = "S" + rnd.nextInt(SCREENS);
                if (m.containsKey(obj)) {
                    continue;
                }
                List<String> b = new ArrayList<>();
                int k = 1 + rnd.nextInt(3);
                for (int i = 0; i < k; i++) {
                    String t = BTNS[rnd.nextInt(BTNS.length)];
                    if (!b.contains(t)) {
                        b.add(t);
                    }
                }
                put(m, role, obj, b);
            }
            perms.put(role, m);
        }
        return new PermGraph(Map.of(), Map.of(), Map.of(), Map.of(), Map.of(), perms, List.of());
    }

    private static void put(Map<String, RolePerm> m, String role, String obj, List<String> btn) {
        m.put(obj, new RolePerm(role, obj, btn, List.of(), "DP"));
    }

    static long medianMs(Supplier<Object> body) {
        for (int i = 0; i < WARM; i++) {
            body.get();
        }
        long[] t = new long[RUNS];
        for (int i = 0; i < RUNS; i++) {
            long s = System.nanoTime();
            body.get();
            t[i] = (System.nanoTime() - s) / 1_000_000;
        }
        Arrays.sort(t);
        return t[RUNS / 2];
    }

    @Test
    void measure() {
        PermGraph g = synthetic(20261130L);
        List<String> ids = new ArrayList<>(g.rolePerms().keySet());
        List<PermChange> draft = new ArrayList<>();
        for (int i = 0; i < 3; i++) {
            String id = "NEW" + i;
            for (var e : g.rolePerms().get(ids.get(i * 7)).entrySet().stream().limit(20).toList()) {
                draft.add(PermChange.roleObj(id, e.getKey(), PermChange.ADD,
                        String.join(",", e.getValue().btnPerm()), null));
            }
        }
        Map<String, Long> res = new LinkedHashMap<>();
        res.put("tokens(전체 1000)", medianMs(() -> {
            int n = 0;
            for (var m : g.rolePerms().values()) {
                n += RoleSimilarity.tokens(m).size();
            }
            return n;
        }));
        res.put("pairsAtLeast(90)", medianMs(() -> RoleSimilarity.pairsAtLeast(g, 90)));
        res.put("plusAll", medianMs(() -> RoleSimilarity.plusAll(g)));
        res.put("nearest x100", medianMs(() -> {
            int n = 0;
            for (int i = 0; i < 100; i++) {
                n += RoleSimilarity.nearest(g, ids.get(i * 9)).isPresent() ? 1 : 0;
            }
            return n;
        }));
        res.put("checkDraft(3 역할)", medianMs(() -> RoleSimilarity.checkDraft(g, draft)));
        extra(g, ids, draft, res);
        StringBuilder sb = new StringBuilder("\n[PERF] roles=" + ROLES + " screens=" + SCREENS + "\n");
        res.forEach((k, v) -> sb.append(String.format("[PERF] %-24s %7d ms%n", k, v)));
        System.out.println(sb);
    }

    /** 색인 재사용 줄(AFTER 에서 채운다). */
    void extra(PermGraph g, List<String> ids, List<PermChange> draft, Map<String, Long> res) {
        res.put("index(1회 생성)", medianMs(() -> RoleSimilarity.index(g)));
        RoleSimilarity.Index idx = RoleSimilarity.index(g);
        res.put("pairsAtLeast(90)+색인", medianMs(() -> RoleSimilarity.pairsAtLeast(g, idx, 90)));
        res.put("plusAll+색인", medianMs(() -> RoleSimilarity.plusAll(g, idx)));
        res.put("nearest x100+색인", medianMs(() -> {
            int n = 0;
            for (int i = 0; i < 100; i++) {
                n += RoleSimilarity.nearest(g, idx, ids.get(i * 9)).isPresent() ? 1 : 0;
            }
            return n;
        }));
    }
}
