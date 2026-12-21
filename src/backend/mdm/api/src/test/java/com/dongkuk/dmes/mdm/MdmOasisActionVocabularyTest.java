package com.dongkuk.dmes.mdm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.mdm.contract.screen.MdmScreenGroup;
import com.dongkuk.dmes.mdm.contract.security.MdmActions;
import com.dongkuk.dmes.mdm.contract.security.MdmPermissions;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.SAXException;

/**
 * 불변 규칙 I14 정적 검사 — {@code services/dma/unitMng.bpmn}·{@code termMng.bpmn}(TSK-04-02)과
 * {@code services/dme/ruleMng.bpmn}·{@code ruleEdit.bpmn}(TSK-08-02 I23)을 파싱해 {@code actionGateway} 에서 나가는 모든
 * {@code sequenceFlow} 의 {@code name}(액션 이름)이 {@link MdmActions} 16개 상수의 부분집합이고 권한 세트 안에 있는지 단언한다.
 *
 * <p>스프링 컨텍스트 없이 XML 파싱만 하는 순수 단위 테스트다(빠르다). {@code e2e} 스모크1 은
 * {@code search} 하나만 실행하므로 이것만으로는 {@code compare}/{@code execute} 오타를 못 잡는다 —
 * 이 정적 검사가 그 빈틈을 메운다.
 */
class MdmOasisActionVocabularyTest {

    private static final Set<String> ALLOWED_ACTIONS = Set.of(
            MdmActions.SEARCH, MdmActions.VIEW, MdmActions.EXPORT, MdmActions.COMPARE, MdmActions.SAVE,
            MdmActions.DELETE, MdmActions.REG, MdmActions.IMPORT, MdmActions.VALIDATE, MdmActions.EXECUTE,
            MdmActions.COPY, MdmActions.RESTORE, MdmActions.LOCK, MdmActions.UNLOCK, MdmActions.HANDOVER,
            MdmActions.CONFIRM);

    @Test
    void unitMng_bpmn_의_모든_액션이_16개_어휘_안에_있다() throws Exception {
        assertActionsWithinVocabulary(bpmnPath("unitMng.bpmn"));
    }

    @Test
    void termMng_bpmn_의_모든_액션이_16개_어휘_안에_있다() throws Exception {
        assertActionsWithinVocabulary(bpmnPath("termMng.bpmn"));
    }

    @Test
    void dme_ruleEdit_bpmn_의_모든_액션이_어휘와_편집_권한_세트_안에_있다() throws Exception {
        Path path = bpmnPath("dme", "ruleEdit.bpmn");
        assertActionsWithinVocabulary(path);
        assertTrue(new java.util.HashSet<>(MdmPermissions.EDIT_ACTIONS).containsAll(actionsFromGateway(path)), actionsFromGateway(path).toString());
    }

    @Test
    void dme_ruleMng_bpmn_의_모든_액션이_어휘와_편집_권한_세트_안에_있다() throws Exception {
        Path path = bpmnPath("dme", "ruleMng.bpmn");
        assertActionsWithinVocabulary(path);
        assertTrue(new java.util.HashSet<>(MdmPermissions.EDIT_ACTIONS).containsAll(actionsFromGateway(path)), actionsFromGateway(path).toString());
    }

    /** D-168 — 컬럼 사전의 새 도메인·새 마루 코드 팝업. 모든 액션이 어휘 안에 있고, confirm 은 새 마루 코드 팝업에만 있다. */
    @Test
    void D168_인라인_등록_팝업_bpmn_의_액션은_어휘_안에_있다() throws Exception {
        Path domain = bpmnPath("dma", "domainRegPop.bpmn");
        assertActionsWithinVocabulary(domain);
        assertEquals(Set.of("search", "reg"), actionsFromGateway(domain));
        Path code = bpmnPath("dmc", "codeRegPop.bpmn");
        assertActionsWithinVocabulary(code);
        assertEquals(Set.of("search", "reg", "confirm"), actionsFromGateway(code));
    }

    /** TSK-08-06 I17. */
    @Test
    void dme_ruleSetMng_bpmn_의_모든_액션이_어휘와_편집_권한_세트_안에_있다() throws Exception {
        Path path = bpmnPath("dme", "ruleSetMng.bpmn");
        assertActionsWithinVocabulary(path);
        assertEquals(Set.of("search", "reg"), actionsFromGateway(path));
        assertTrue(new java.util.HashSet<>(MdmPermissions.EDIT_ACTIONS).containsAll(actionsFromGateway(path)), actionsFromGateway(path).toString());
    }

    /** TSK-08-06 I17, 흐름도 2단계 P5(validate·execute), D-144 2단계(copy·lock·unlock·handover). */
    @Test
    void dme_ruleSetEdit_bpmn_의_모든_액션이_어휘와_편집_권한_세트_안에_있다() throws Exception {
        Path path = bpmnPath("dme", "ruleSetEdit.bpmn");
        assertActionsWithinVocabulary(path);
        assertEquals(Set.of("search", "view", "save", "delete", "restore", "validate", "execute", "copy", "lock", "unlock", "handover"),
                actionsFromGateway(path));
        assertTrue(new java.util.HashSet<>(MdmPermissions.EDIT_ACTIONS).containsAll(actionsFromGateway(path)), actionsFromGateway(path).toString());
    }

    /** spec 2026-10-02-mdm-meta-cache-design §3.4 — 메타 제공은 화면이 아니라 업무 모듈 캐시가 부르는 서비스다. action 은 기존 어휘(search·view)를 쓴다. */
    @Test
    void feed_metaFeed_bpmn_의_액션은_어휘_안의_search_view_save_다() throws Exception {
        Path path = bpmnPath("feed", "metaFeed.bpmn");
        assertActionsWithinVocabulary(path);
        assertEquals(Set.of("search", "view", "save"),actionsFromGateway(path));
    }

    /** 조업 계산기 ruleCalc — 읽기 전용 서비스(인증만, AUTH_ONLY)라 편집 권한 세트는 보지 않는다. action 은 기존 어휘(view·execute·search)를 쓴다. */
    @Test
    void dme_ruleCalc_bpmn_의_액션은_어휘_안의_view_execute_search_다() throws Exception {
        Path path = bpmnPath("dme", "ruleCalc.bpmn");
        assertActionsWithinVocabulary(path);
        assertEquals(Set.of("view", "execute", "search"), actionsFromGateway(path));
    }

    /** D-144 2단계 — 룰 세트 확정. confirm 은 CONFIRM 세트에만 있다(ruleConfirm 과 같다). */
    @Test
    void dme_ruleSetConfirm_bpmn_의_모든_액션이_어휘_안에_있다() throws Exception {
        Path path = bpmnPath("dme", "ruleSetConfirm.bpmn");
        assertActionsWithinVocabulary(path);
        assertEquals(Set.of("search", "view", "validate", "confirm"), actionsFromGateway(path));
    }

    /** ERD 설계 단계 1 — 15개 액션(단계 0 의 14개에 import 를 더했다). 모두 어휘 안에 있고, 확정(confirm)이 있어 확정 세트 안에서만 권한이 난다. */
    @Test
    void dma_erdEdit_bpmn_의_액션은_어휘_안의_15개다() throws Exception {
        Path path = bpmnPath("erdEdit.bpmn");
        assertActionsWithinVocabulary(path);
        assertEquals(Set.of("search", "view", "compare", "validate", "reg", "save", "restore", "execute", "copy", "delete",
                "lock", "unlock", "handover", "confirm", "import"), actionsFromGateway(path));
        assertTrue(new java.util.HashSet<>(MdmPermissions.CONFIRM_ACTIONS).containsAll(actionsFromGateway(path)), actionsFromGateway(path).toString());
    }

    @Test
    void unitMng_는_search_save_delete_compare_4개_액션을_쓴다() throws Exception {
        Set<String> actions = actionsFromGateway(bpmnPath("unitMng.bpmn"));
        assertTrue(actions.containsAll(Set.of("search", "save", "delete", "compare")), actions.toString());
        assertFalse(actions.contains("execute"), "unitMng 는 execute 를 쓰지 않는다: " + actions);
    }

    @Test
    void termMng_는_search_save_delete_compare_execute_5개_액션을_쓴다() throws Exception {
        Set<String> actions = actionsFromGateway(bpmnPath("termMng.bpmn"));
        assertTrue(actions.containsAll(Set.of("search", "save", "delete", "compare", "execute")), actions.toString());
    }

    /**
     * TSK-08-02 I23 — mcm 시드({@code ObjPermCatalog}·{@code MdmMenuSeeder})는 mdm lib 을 의존하지 않아 action 을 문자열로 적는다. 오브젝트 허용 값
     * ({@code ObjPermCatalog}, gen-obj-perm 이 BPMN 에서 만든다)에 없는 action 은 SYSADMIN 도 403 이고, 역할별 동작 목록이 계약과 어긋나면 역할 사용자가 403 이다. 단위 테스트가 없는
     * 모듈이라 소스 문자열을 읽어 mdm 계약·BPMN 과 대조한다.
     */
    @Test
    void mcm_시드의_오브젝트_허용_값은_mdm_BPMN_의_모든_action_을_담고_editActions_는_계약과_같다() throws Exception {
        java.util.Map<String, Set<String>> allowed = allowedActions(Files.readString(OBJ_PERM_CATALOG_SOURCE));
        Set<String> missing = new LinkedHashSet<>();
        Set<String> scanned = new LinkedHashSet<>();
        try (var files = Files.walk(Path.of("src/main/resources/services"))) {
            for (Path bpmn : files.filter(f -> f.toString().endsWith(".bpmn")).toList()) {
                String objectId = bpmn.getFileName().toString().replace(".bpmn", "");
                for (String action : actionsFromGateway(bpmn)) {
                    if (!allowed.getOrDefault(objectId, Set.of()).contains(action)) missing.add(objectId + "/" + action);
                }
                scanned.add(bpmn.getParent().getFileName() + "/" + bpmn.getFileName());
            }
        }
        assertTrue(scanned.containsAll(Set.of("dme/ruleMng.bpmn", "dme/ruleEdit.bpmn", "dme/ruleSetMng.bpmn", "dme/ruleSetEdit.bpmn", "dme/ruleSetConfirm.bpmn")),
                "dme BPMN 이 스캔되지 않았다: " + scanned);
        assertEquals(Set.of(), missing, "mcm ObjPermCatalog 에 없는 mdm BPMN action — node scripts/perm/gen-obj-perm.mjs --write 로 다시 만든다");

        String seederSource = Files.readString(MDM_MENU_SEEDER_SOURCE);
        java.util.regex.Matcher read = java.util.regex.Pattern.compile("String readActions = \"([^\"]*)\";").matcher(seederSource);
        java.util.regex.Matcher edit = java.util.regex.Pattern.compile("String editActions = readActions \\+ \"([^\"]*)\";").matcher(seederSource);
        assertTrue(read.find() && edit.find(), "readActions·editActions 선언을 찾지 못했다: " + MDM_MENU_SEEDER_SOURCE.getFileName());
        assertEquals(String.join(",", MdmPermissions.READ_ACTIONS), read.group(1));
        assertEquals(String.join(",", MdmPermissions.EDIT_ACTIONS), read.group(1) + edit.group(1));
    }

    /** design.md B1 (i)-1 — 기존 시험은 readActions·editActions 까지만 본다. confirmActions 까지 마저 본다. */
    @Test
    void mcm_시드의_confirmActions_는_MdmPermissions_CONFIRM_ACTIONS_와_같다() throws Exception {
        String source = Files.readString(MDM_MENU_SEEDER_SOURCE);
        java.util.regex.Matcher read = java.util.regex.Pattern.compile("String readActions = \"([^\"]*)\";").matcher(source);
        java.util.regex.Matcher edit = java.util.regex.Pattern.compile("String editActions = readActions \\+ \"([^\"]*)\";").matcher(source);
        java.util.regex.Matcher confirm = java.util.regex.Pattern.compile("String confirmActions = editActions \\+ \"([^\"]*)\";").matcher(source);
        assertTrue(read.find() && edit.find() && confirm.find(), "readActions·editActions·confirmActions 선언을 찾지 못했다");
        String editValue = read.group(1) + edit.group(1);
        String confirmValue = editValue + confirm.group(1);
        assertEquals(String.join(",", MdmPermissions.CONFIRM_ACTIONS), confirmValue);
    }

    @Test
    void layoutConfirm_메뉴가_dmb_아래_시드된다() throws Exception {
        String seed = Files.readString(MDM_MENU_SEEDER_SOURCE);
        assertTrue(seed.contains("insertMcmSecMenuIfAbsent(\"layoutConfirm\", \"003\", \"레이아웃 확정\", \"dmb\", \"layoutConfirm\")"));
        assertTrue(seed.contains("seedMdmObjectRbac(\"layoutConfirm\", \"dmb\")"));
    }

    /** erdEdit 의 잠금·확정은 담당자가 해야 한다 — 담당자에 CONFIRM 을 주는 dmb 매트릭스여야 한다(dma 는 READ 뿐). */
    @Test
    void erdEdit_권한은_담당자_CONFIRM_을_주는_dmb_매트릭스다() throws Exception {
        String seed = Files.readString(MDM_MENU_SEEDER_SOURCE);
        assertTrue(seed.contains("seedMdmObjectRbac(\"erdEdit\", \"dmb\")"));
        assertEquals("PERM_MDM_CONFIRM", MdmPermissions.MATRIX.get(MdmScreenGroup.valueOf("DMB")).get("MDM_STEWARD"));
    }

    /**
     * design.md B1 (i)-2 — {@code seedMdmObjectRbac} 의 {@code matrix} 리터럴(그룹 × 역할 → 동작 목록 변수)을 정규식으로 파싱해
     * {@link MdmPermissions#MATRIX} 5그룹 모두와 대조한다.
     */
    @Test
    void mcm_시드의_그룹_역할_매트릭스는_MdmPermissions_MATRIX_와_같다() throws Exception {
        String source = Files.readString(MDM_MENU_SEEDER_SOURCE);
        String marker = "java.util.Map<String, java.util.Map<String, String>> matrix = java.util.Map.of";
        int markerIdx = source.indexOf(marker);
        assertTrue(markerIdx >= 0, "seedMdmObjectRbac 의 matrix 선언을 찾지 못했다");
        int openParen = source.indexOf('(', markerIdx + marker.length());
        String matrixBody = extractBalancedParens(source, openParen);

        java.util.Map<String, java.util.Map<String, String>> parsed = new java.util.LinkedHashMap<>();
        java.util.regex.Matcher group = java.util.regex.Pattern.compile("\"([a-z]+)\",\\s*java\\.util\\.Map\\.of\\(").matcher(matrixBody);
        while (group.find()) {
            String inner = extractBalancedParens(matrixBody, group.end() - 1);
            java.util.Map<String, String> byRole = new java.util.LinkedHashMap<>();
            java.util.regex.Matcher kv = java.util.regex.Pattern.compile("\"([A-Z_]+)\",\\s*(read|edit|confirm)Actions").matcher(inner);
            while (kv.find()) {
                byRole.put(kv.group(1), "PERM_MDM_" + kv.group(2).toUpperCase());
            }
            parsed.put(group.group(1), byRole);
        }

        assertEquals(MdmScreenGroup.values().length, parsed.size(), "시드 matrix 의 그룹 수: " + parsed.keySet());
        for (MdmScreenGroup screenGroup : MdmScreenGroup.values()) {
            assertEquals(MdmPermissions.MATRIX.get(screenGroup), parsed.get(screenGroup.code()),
                    "그룹 " + screenGroup.code() + " 의 역할→권한 매핑이 다르다");
        }
    }

    /**
     * design.md B1 (i)-3 — BPMN 31개(`find src/main/resources/services -iname "*.bpmn"`, D-144 2단계 ruleSetConfirm·3단계 layoutConfirm·메타 캐시 metaFeed·조업 계산기 ruleCalc·ERD 설계 erdEdit·D-168 팝업 domainRegPop·codeRegPop·기존 컬럼 관리 lgcColMng 포함) 중
     * metaFeed·ruleCalc 를 뺀 화면 목록과 mcm
     * {@code MdmMenuSeeder} 의 모든 {@code seedMdmObjectRbac(...)} 호출에서 뽑은 objectId 목록을 대조한다.
     * {@code mdmSample} 은 BPMN 없는 샘플 화면이라 예외로 둔다(원천이 원래 다르다).
     */
    @Test
    void mcm_시드가_BPMN_31개_화면을_모두_커버한다() throws Exception {
        String source = Files.readString(MDM_MENU_SEEDER_SOURCE);
        Set<String> bpmnScreens = new LinkedHashSet<>();
        try (var files = Files.walk(Path.of("src/main/resources/services"))) {
            for (Path bpmn : files.filter(f -> f.toString().endsWith(".bpmn")).toList()) {
                String name = bpmn.getFileName().toString();
                bpmnScreens.add(name.substring(0, name.length() - ".bpmn".length()));
            }
        }
        assertEquals(31, bpmnScreens.size(), "BPMN 수가 31개가 아니다(늘거나 줄었으면 이 상수를 갱신한다): " + bpmnScreens);
        // metaFeed(services/feed) 는 화면이 아니라 업무 모듈 캐시가 부르는 서비스다 — 그룹 RBAC(seedMdmObjectRbac)를 받지 않고
        // SYSADMIN 전용 OBJECT 로만 시드한다(Task 11 의 seedMdmCacheMenus). spec 2026-10-02-mdm-meta-cache-design §5.5·§9.
        bpmnScreens.remove("metaFeed");
        // ruleCalc(services/dme) 도 화면이 아니라 조업 계산기 위젯이 부르는 서비스다 — 그룹 RBAC 대신 view·execute 를 인증만(AUTH_ONLY)으로 등록한다.
        bpmnScreens.remove("ruleCalc");
        assertTrue(source.contains("insertMcmSecObjIfAbsent(\"ruleCalc\", "),
                "ruleCalc OBJECT(SYSTEM_CODE=mdm, AUTH_ONLY) 시드가 없다 — 위젯이 view·execute 를 부를 수 없다");
        assertTrue(source.contains("insertMcmSecObjIfAbsent(\"metaFeed\", "),
                "metaFeed OBJECT(SYSTEM_CODE=mdm, SYSADMIN 전용) 시드가 없다 — BFF 권한키 mdm/metafeed/save 가 없어 화면 삭제·재등록이 403 이다");

        // lgcColMng(services/dma) 는 동작(upload·clean·split …)이 공통 16개 밖이라 그룹 매트릭스(seedMdmObjectRbac) 대신
        // 역할마다 동작 목록을 바로 준다(seedMdmLgcColMngMenu, 기존 컬럼 이관 기능설계서 §7.3).
        bpmnScreens.remove("lgcColMng");
        assertTrue(source.contains("String objectId = \"lgcColMng\";")
                        && source.contains("ensureRolePerm(\"MDM_STD_ADMIN\", objectId,")
                        && source.contains("ensureRolePerm(\"MDM_STEWARD\", objectId,"),
                "lgcColMng OBJECT·역할 퍼미션(표준 관리자·담당자) 시드가 없다 — 기존 컬럼 관리 화면을 열 수 없다");

        Set<String> seeded = objectIdsFromSeedCalls(source);
        Set<String> missing = new LinkedHashSet<>(bpmnScreens);
        missing.removeAll(seeded);
        assertEquals(Set.of(), missing, "BPMN 에 있는데 mcm 시드 RBAC(seedMdmObjectRbac) 호출이 없는 화면: " + missing);

        Set<String> extra = new LinkedHashSet<>(seeded);
        extra.removeAll(bpmnScreens);
        extra.remove("mdmSample");
        assertEquals(Set.of(), extra, "시드에는 있는데 BPMN 에 없는 화면(원천이 다르면 의도된 것이니 design.md 를 확인한다): " + extra);
    }

    /** {@code Map.of(} 처럼 여는 괄호부터 짝이 맞는 닫는 괄호까지(양끝 제외) 잘라낸다. */
    private static String extractBalancedParens(String source, int openParenIdx) {
        int depth = 0;
        for (int i = openParenIdx; i < source.length(); i++) {
            char c = source.charAt(i);
            if (c == '(') {
                depth++;
            } else if (c == ')') {
                depth--;
                if (depth == 0) {
                    return source.substring(openParenIdx + 1, i);
                }
            }
        }
        throw new IllegalStateException("괄호 짝을 찾지 못했다: " + openParenIdx);
    }

    /** 여는 중괄호부터 짝이 맞는 닫는 중괄호까지(양끝 포함) 잘라낸다. */
    private static String extractBracedBlock(String source, int openBraceIdx) {
        int depth = 0;
        for (int i = openBraceIdx; i < source.length(); i++) {
            char c = source.charAt(i);
            if (c == '{') {
                depth++;
            } else if (c == '}') {
                depth--;
                if (depth == 0) {
                    return source.substring(openBraceIdx, i + 1);
                }
            }
        }
        throw new IllegalStateException("중괄호 짝을 찾지 못했다: " + openBraceIdx);
    }

    /**
     * mcm {@code MdmMenuSeeder} 의 {@code seedMdmObjectRbac(...)} 호출에서 objectId 를 모두 뽑는다(design.md B1 (i)-3,
     * 세 모양). ① 리터럴 {@code seedMdmObjectRbac("codeConfirm", "dmc")} ② 배열 루프 {@code for (String objectId : new
     * String[]{"a","b"}) { ...; seedMdmObjectRbac(objectId, "dma"); }} ③ 2차원 배열 루프 {@code String[][] screens =
     * {{"a",...}, ...}; for (String[] screen : screens) { String objectId = screen[0]; ...; seedMdmObjectRbac(objectId,
     * "dme"); }}.
     */
    private static Set<String> objectIdsFromSeedCalls(String source) {
        Set<String> ids = new LinkedHashSet<>();

        java.util.regex.Matcher literal = java.util.regex.Pattern.compile(
                "seedMdmObjectRbac\\(\"([a-zA-Z]+)\",\\s*\"[a-z]+\"\\)").matcher(source);
        while (literal.find()) {
            ids.add(literal.group(1));
        }

        java.util.regex.Matcher arrayLoop = java.util.regex.Pattern.compile(
                "for \\(String objectId : new String\\[\\]\\{([^}]*)\\}\\)\\s*(\\{)").matcher(source);
        while (arrayLoop.find()) {
            String block = extractBracedBlock(source, arrayLoop.start(2));
            if (block.contains("seedMdmObjectRbac(objectId,")) {
                java.util.regex.Matcher items = java.util.regex.Pattern.compile("\"([a-zA-Z]+)\"").matcher(arrayLoop.group(1));
                while (items.find()) {
                    ids.add(items.group(1));
                }
            }
        }

        java.util.regex.Matcher arr2dDecl = java.util.regex.Pattern.compile("String\\[\\]\\[\\] (\\w+) = (\\{)").matcher(source);
        while (arr2dDecl.find()) {
            String varName = arr2dDecl.group(1);
            String arrLiteral = extractBracedBlock(source, arr2dDecl.start(2));
            if (source.contains("for (String[] screen : " + varName + ")")) {
                java.util.regex.Matcher rowMatcher = java.util.regex.Pattern.compile("\\{\\s*\"([a-zA-Z]+)\"").matcher(arrLiteral);
                while (rowMatcher.find()) {
                    ids.add(rowMatcher.group(1));
                }
            }
        }
        return ids;
    }

    /** mcm 시드 소스 폴더. 시험이 읽는 파일은 아래 상수에 이름으로 적는다(폴더 전체를 훑지 않는다). */
    private static final Path MCM_INIT = Path.of("../../mcm/api/src/main/java/com/dongkuk/dmes/mcm/init");

    /** 오브젝트 허용 값 {@code BTN.put("objectId", "a,b")}·{@code POPUP.put(…)} 이 있는 파일(생성물). */
    private static final Path OBJ_PERM_CATALOG_SOURCE = MCM_INIT.resolve("seed/ObjPermCatalog.java");

    /**
     * MdmMenuSeeder 가 있는 파일 — {@code readActions}·{@code editActions}·{@code confirmActions}·{@code matrix} 선언,
     * 세 모양의 {@code seedMdmObjectRbac(...)} 호출, metaFeed OBJECT·layoutConfirm 메뉴 시드를 여기서 찾는다.
     */
    private static final Path MDM_MENU_SEEDER_SOURCE = MCM_INIT.resolve("seed/MdmMenuSeeder.java");

    private static java.util.Map<String, Set<String>> allowedActions(String catalogSource) {
        java.util.Map<String, Set<String>> out = new java.util.HashMap<>();
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("(?:BTN|POPUP)\\.put\\(\"([^\"]+)\", \"([^\"]*)\"\\)").matcher(catalogSource);
        while (m.find()) {
            out.computeIfAbsent(m.group(1), k -> new LinkedHashSet<>()).addAll(List.of(m.group(2).split(",")));
        }
        return out;
    }

    private void assertActionsWithinVocabulary(Path bpmnFile) throws Exception {
        Set<String> actions = actionsFromGateway(bpmnFile);
        assertFalse(actions.isEmpty(), bpmnFile + " 에서 액션을 하나도 찾지 못했다 — 파싱 로직을 확인하라.");
        assertTrue(ALLOWED_ACTIONS.containsAll(actions),
                bpmnFile + " 의 액션이 MdmActions 16개 어휘 밖이다: " + actions);
    }

    /** {@code actionGateway} 에서 나가는(sourceRef=actionGateway) sequenceFlow 들의 name 집합. */
    private Set<String> actionsFromGateway(Path bpmnFile) throws IOException, ParserConfigurationException, SAXException {
        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        factory.setNamespaceAware(true); // getElementsByTagNameNS 가 매치하려면 필수.
        Document doc = factory.newDocumentBuilder().parse(bpmnFile.toFile());
        Set<String> actions = new LinkedHashSet<>();
        NodeList flows = doc.getElementsByTagNameNS("*", "sequenceFlow");
        for (int i = 0; i < flows.getLength(); i++) {
            Element flow = (Element) flows.item(i);
            if ("actionGateway".equals(flow.getAttribute("sourceRef"))) {
                String name = flow.getAttribute("name");
                if (name != null && !name.isBlank()) {
                    actions.add(name);
                }
            }
        }
        return actions;
    }

    private Path bpmnPath(String fileName) {
        return bpmnPath("dma", fileName);
    }

    private Path bpmnPath(String group, String fileName) {
        Path path = Path.of("src/main/resources/services", group, fileName);
        assertTrue(Files.isRegularFile(path), path.toAbsolutePath() + " 가 없다");
        return path;
    }
}
