package com.dongkuk.dmes.mcm.help.find;

import static org.assertj.core.api.Assertions.assertThat;

import com.dongkuk.dmes.mcm.help.HelpProperties;
import com.dongkuk.dmes.mcm.help.load.HelpStore;
import com.dongkuk.dmes.mcm.help.model.HelpAudience;
import com.dongkuk.dmes.mcm.help.model.HelpDocument;
import com.dongkuk.dmes.mcm.help.model.HelpFolder;
import com.dongkuk.dmes.mcm.help.model.HelpLibrary;
import com.dongkuk.dmes.mcm.help.model.HelpType;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class HelpFinderTest {

    private static final HelpLibrary LIB = new HelpStore(new HelpProperties()).library();

    private static List<HelpFinder.Candidate> users() {
        List<HelpFinder.Candidate> out = new ArrayList<>();
        for (HelpFolder f : LIB.folders()) out.add(new HelpFinder.Candidate(f, f.main(HelpAudience.USER), f.userDocs()));
        return out;
    }

    private static List<HelpFinder.Result> find(String q) {
        return HelpFinder.find(q, users(), true, 5);
    }

    @ParameterizedTest
    @CsvSource({"의사결정표,ruleEdit", "여러값,ruleEdit", "여러 값을 넣으려면 어떻게 하나요?,ruleEdit", "스케줄을 보려면,jobSchedMng",
            "룰 등록,ruleMng", "룰을 등록하려면,ruleMng", "무관,ruleEdit", "예약작업,jobSchedMng", "정규식은,ruleEdit", "계산 위젯,widget:rule-calc"})
    void 맞는_문서가_먼저_나온다(String q, String base) {
        assertThat(find(q)).isNotEmpty();
        assertThat(find(q).get(0).candidate().folder().base()).isEqualTo(base);
    }

    @ParameterizedTest
    @CsvSource({"ruleMng,ruleMng", "rulemng,ruleMng", "jobSchedMng,jobSchedMng", "schedmng,jobSchedMng"})
    void 화면_ID_로도_찾는다(String q, String base) {
        assertThat(find(q)).isNotEmpty();
        assertThat(find(q).get(0).candidate().folder().base()).isEqualTo(base);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   ", "?!", "점심 뭐 먹지", "서울에서 부산까지", "날씨 알려주세요", "어떻게 하나요", "ㅁㄴㅇㄹ", "hello world"})
    void 관계없는_말은_아무것도_없다(String q) {
        assertThat(find(q)).isEmpty();
    }

    @Test
    void 절_제목이_맞으면_그_절을_준다() {
        HelpFinder.SectionHit hit = find("정규식").get(0).hit();
        assertThat(hit.doc().ref()).isEqualTo("ruleEdit/user-operator");
        assertThat(hit.section().slug()).isEqualTo("정규식");
        assertThat(find("의사결정표").get(0).hit()).isNull();
    }

    @Test
    void 점수는_맞은_자리마다_더한다() {
        // 배치 = 찾는 말 4, 예약 = 이름 5
        assertThat(find("배치").get(0).score()).isEqualTo(4);
        assertThat(find("예약").get(0).score()).isEqualTo(5);
        assertThat(find("무관").get(0).score()).isEqualTo(3);
        assertThat(find("정해진").get(0).score()).isEqualTo(2);
    }

    @Test
    void 시험_질문_점수를_뺄_수_있다() {
        assertThat(HelpFinder.find("모두 해당인가요", users(), true, 5)).isNotEmpty();
        assertThat(HelpFinder.find("모두 해당인가요", users(), false, 5)).isEmpty();
    }

    @Test
    void 다섯_개까지만() {
        List<HelpFinder.Candidate> many = new ArrayList<>();
        for (int i = 0; i < 9; i++) {
            HelpDocument d = new HelpDocument(HelpAudience.USER, "user", "s" + i, "공통 화면", "", List.of(), List.of(), List.of(), "", List.of());
            many.add(new HelpFinder.Candidate(new HelpFolder(HelpType.SCREEN, "mcm", "s" + i, "s" + i, null, List.of(), null,
                    List.of(d), List.of()), d, List.of(d)));
        }
        assertThat(HelpFinder.find("공통", many, true, 5)).extracting(r -> r.candidate().main().ref())
                .containsExactly("s0", "s1", "s2", "s3", "s4");
    }

    @Test
    void 조사가_붙은_낱말은_절반_점수() {
        assertThat(HelpTerms.match("연산자는", "연산자 한눈에 보기")).isEqualTo(2 / 3.0 / 2);
        assertThat(HelpTerms.match("룰을", "룰 화면")).isEqualTo(0.5);
        assertThat(HelpTerms.match("룰", "룰 화면")).isEqualTo(1);
        assertThat(HelpTerms.match("값", "여러값")).isZero();
        assertThat(HelpTerms.match("서울에서", "화면에서 고칩니다")).isZero();
    }
}
