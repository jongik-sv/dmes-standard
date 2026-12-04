package com.dongkuk.dmes.mcm.help.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.mcm.entity.SecObj;
import com.dongkuk.dmes.mcm.help.HelpProperties;
import com.dongkuk.dmes.mcm.help.load.HelpStore;
import com.dongkuk.dmes.mcm.menu.MenuCatalog;
import java.util.List;
import org.junit.jupiter.api.Test;

class HelpScreenCheckTest {

    private final MenuCatalog catalog = mock(MenuCatalog.class);
    private final HelpScreenCheck check = new HelpScreenCheck(new HelpStore(new HelpProperties()), catalog);

    private static SecObj obj(String id, String formUrl) {
        SecObj o = new SecObj();
        o.setObjectId(id);
        o.setFormUrl(formUrl);
        return o;
    }

    @Test
    void 없는_오브젝트와_다른_경로를_찾는다() {
        when(catalog.snapshot()).thenReturn(MenuCatalog.Snapshot.of(List.of(),
                List.of(obj("ruleEdit", "dme/ruleEdit"), obj("jobSchedMng", "csa/other"))));
        assertThat(check.problems()).containsExactly(
                "도움말의 화면과 FORM_URL 이 다릅니다 objectId=jobSchedMng 화면=mcm:csa/jobSchedMng formUrl=csa/other",
                "도움말 폴더의 OBJECT 가 없습니다 objectId=ruleMng",
                "업무 흐름의 화면이 OBJECT 에 없습니다 ref=flow:rule-make objectId=ruleMng");
    }

    @Test
    void DB_오류는_기동을_막지_않는다() {
        when(catalog.snapshot()).thenThrow(new IllegalStateException("db"));
        assertThatCode(check::onReady).doesNotThrowAnyException();
    }
}
