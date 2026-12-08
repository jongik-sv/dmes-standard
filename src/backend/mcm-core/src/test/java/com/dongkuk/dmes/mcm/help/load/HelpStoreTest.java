package com.dongkuk.dmes.mcm.help.load;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import com.dongkuk.dmes.mcm.help.HelpProperties;
import com.dongkuk.dmes.mcm.help.model.HelpAudience;
import com.dongkuk.dmes.mcm.help.model.HelpContact;
import com.dongkuk.dmes.mcm.help.model.HelpDocument;
import com.dongkuk.dmes.mcm.help.model.HelpFolder;
import com.dongkuk.dmes.mcm.help.model.HelpLibrary;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/** 읽기·주소 찾기 — 클래스패스는 {@code src/test/resources/help}. */
class HelpStoreTest {

    private static final HelpLibrary LIB = new HelpStore(new HelpProperties()).library();

    @Test
    void 클래스패스에서_읽고_잘못된_문서는_뺀다() {
        assertThat(LIB.folders()).extracting(HelpFolder::base)
                .containsExactly("jobSchedMng", "ruleEdit", "ruleMng", "widget:rule-calc", "flow:rule-make");
        HelpFolder job = LIB.folders().get(0);
        assertThat(job.itDocs()).extracting(HelpDocument::doc).containsExactly("it", "it-ops", "it.gen");
        assertThat(job.itDocs().get(2).name()).isEqualTo("예약 작업 관리 — 소스·서비스·권한");
        assertThat(job.itDocs().get(2).body()).doesNotContain("AUTO-GENERATED");
        assertThat(LIB.folders().get(1).userCard()).startsWith("# 룰 화면 (mdm:dme/ruleEdit)");
        assertThat(LIB.folders()).extracting(HelpFolder::group).containsExactly("공통관리", "마루 MDM", "마루 MDM", "위젯", "업무 흐름");
    }

    @ParameterizedTest
    @CsvSource({
            "ruleEdit,USER,ruleEdit", "ruleEdit/user,USER,ruleEdit", "mdm:dme/ruleEdit,USER,ruleEdit",
            "ruleEdit/user-operator,USER,ruleEdit/user-operator", "mdm:dme/ruleEdit/user-operator#정규식,USER,ruleEdit/user-operator#정규식",
            "ruleEdit#여러-값,USER,ruleEdit#여러-값", "ruleEdit#개요~1,USER,ruleEdit#개요", "ruleEdit~1,USER,ruleEdit",
            "jobSchedMng,IT,jobSchedMng/it", "jobSchedMng/it-ops,IT,jobSchedMng/it-ops", "mcm:csa/jobSchedMng/it.gen,IT,jobSchedMng/it.gen",
            "widget:rule-calc#값-연결,USER,widget:rule-calc#값-연결", "flow:rule-make,USER,flow:rule-make"})
    void 주소를_찾는다(String ref, HelpAudience audience, String canonical) {
        assertThat(LIB.find(ref, audience)).isNotNull().extracting(t -> t.ref()).isEqualTo(canonical);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "", " ", "#", "~2", "없는화면", "ruleEdit/", "/ruleEdit", "ruleEdit/../jobSchedMng/it", "../screen/mdm/ruleEdit/user", "ruleEdit/..",
            "/etc/passwd", "screen/mdm/ruleEdit/user.md", "ruleEdit/user.md", "ruleEdit%2Fuser", "ruleEdit%2f..%2fjobSchedMng", "%2e%2e/ruleEdit",
            "file:///etc/passwd", "ruleEdit\\user", "ruleEdit/ai.gen", "ruleEdit/it", "jobSchedMng/it", "jobSchedMng/it.gen", "ruleEdit#없는-절",
            "ruleEdit#a#b", "ruleEdit~0", "ruleEdit~-1", "ruleEdit~99999", "ruleEdit#저장~x", "widget:없음", "RULEEDIT", "index", "index.md"})
    void 없는_주소와_경로_모양은_없다(String ref) {
        assertThat(LIB.find(ref, HelpAudience.USER)).isNull();
    }

    @Test
    void 사용자_문서는_IT_로_찾을_수_없다() {
        assertThat(LIB.find("ruleEdit", HelpAudience.IT)).isNull();
        assertThat(LIB.find("ruleEdit/user-operator", HelpAudience.IT)).isNull();
        assertThat(LIB.find("jobSchedMng/user", HelpAudience.IT)).isNull();
        assertThat(LIB.find(null, HelpAudience.IT)).isNull();
        assertThat(LIB.find("a".repeat(301), HelpAudience.IT)).isNull();
    }

    @Test
    void IT_대표_문서는_it_이_없으면_it_gen() {
        HelpLibrary lib = HelpLibraryBuilder.build(Map.of("screen/mcm/a/it.gen.md", "<!-- AUTO-GENERATED x -->\n# 가 소스\n## 테이블\n"));
        assertThat(lib.find("a", HelpAudience.IT).ref()).isEqualTo("a/it.gen");
        assertThat(lib.find("a", HelpAudience.IT).doc().name()).isEqualTo("가 소스");
    }

    @Test
    void 담당자_원문을_읽고_잘못되면_담당자만_뺀다() {
        String md = "---\n화면: m:x\n이름: 가\n설명: 나\n---\n";
        HelpLibrary lib = HelpLibraryBuilder.build(Map.of("screen/mcm/a/user.md", md, "screen/mls/b/user.md", md,
                "contacts.md", "---\n기본:\n  - {이름: 기본(샘플), 전화: \"1001\"}\nmls:\n  - {이름: 물류(샘플), 전화: \"3001\"}\n---\n"));
        assertThat(lib.contactsOf(lib.find("a", HelpAudience.USER).folder())).extracting(HelpContact::name).containsExactly("기본(샘플)");
        assertThat(lib.contactsOf(lib.find("b", HelpAudience.USER).folder())).extracting(HelpContact::phone).containsExactly("3001");

        HelpLibrary broken = HelpLibraryBuilder.build(Map.of("screen/mcm/a/user.md", md, "contacts.md", "---\n기본: [가\n---\n"));
        assertThat(broken.folders()).hasSize(1);
        assertThat(broken.contactsOf(broken.folders().get(0))).isEmpty();
    }

    @Test
    void 폴더_설정이면_담당자_원문도_읽는다(@TempDir Path dir) throws IOException {
        Path user = dir.resolve("screen/mcm/a/user.md");
        Files.createDirectories(user.getParent());
        Files.writeString(user, "---\n화면: m:x\n이름: 가\n설명: 나\n---\n");
        Files.writeString(dir.resolve("contacts.md"), "---\nmcm:\n  - {이름: 공통(샘플), 전화: \"1002\"}\n---\n");
        HelpLibrary lib = store(dir.toString()).library();
        assertThat(lib.contactsOf(lib.folders().get(0))).extracting(HelpContact::name).containsExactly("공통(샘플)");
    }

    @Test
    void 자리가_틀린_파일과_같은_이름의_폴더는_뺀다() {
        String md = "---\n화면: m:x\n이름: 가\n설명: 나\n---\n";
        HelpLibrary lib = HelpLibraryBuilder.build(Map.of("screen/mcm/a/user.md", md, "screen/mdm/a/user.md", md,
                "index.md", "x", "screen/a/user.md", md, "screen/mcm/a/b/user.md", md, "screen/mcm/a/user.x.md", md, "etc/a/user.md", md));
        assertThat(lib.folders()).hasSize(1);
        assertThat(lib.folders().get(0).module()).isEqualTo("mcm");
    }

    @Test
    void 폴더_설정이면_바뀐_파일을_다시_읽는다(@TempDir Path dir) throws IOException {
        Path file = dir.resolve("screen/mcm/a/user.md");
        Files.createDirectories(file.getParent());
        write(file, "처음", 1000);
        HelpStore store = store(dir.toString());
        assertThat(name(store, "a")).isEqualTo("처음");
        HelpLibrary before = store.library();
        assertThat(store.library()).as("바뀌지 않으면 그대로").isSameAs(before);

        write(file, "다음", 2000);
        assertThat(name(store, "a")).isEqualTo("다음");
        Path added = dir.resolve("screen/mcm/b/user.md");
        Files.createDirectories(added.getParent());
        write(added, "새것", 3000);
        assertThat(name(store, "b")).isEqualTo("새것");
        Files.delete(file);
        assertThat(store.library().find("a", HelpAudience.USER)).isNull();
    }

    @Test
    void 없거나_잘못된_폴더여도_기동은_된다(@TempDir Path dir) {
        assertThatCode(() -> assertThat(store(dir.resolve("없음").toString()).library().folders()).isEmpty()).doesNotThrowAnyException();
        assertThatCode(() -> assertThat(store("a\0b").library().folders()).isEmpty()).doesNotThrowAnyException();
    }

    private static HelpStore store(String dir) {
        HelpProperties props = new HelpProperties();
        props.setDir(dir);
        return new HelpStore(props);
    }

    private static String name(HelpStore store, String ref) {
        return store.library().find(ref, HelpAudience.USER).doc().name();
    }

    private static void write(Path file, String name, long mtime) throws IOException {
        Files.writeString(file, String.join("\n", List.of("---", "화면: mcm:csa/a", "이름: " + name, "설명: 나", "---", "## 다", "")));
        Files.setLastModifiedTime(file, FileTime.fromMillis(mtime));
    }
}
