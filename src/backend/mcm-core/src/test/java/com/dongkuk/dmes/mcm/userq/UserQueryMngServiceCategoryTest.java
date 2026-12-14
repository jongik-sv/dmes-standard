package com.dongkuk.dmes.mcm.userq;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.mcm.common.code.FakeMasterCodeLookup;
import com.dongkuk.dmes.mcm.common.code.MasterCodeCheck;
import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.userq.dto.UserQueryMngRequest;
import com.dongkuk.dmes.mcm.userq.entity.UserQueryDef;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryAssignRepository;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryDefRepository;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryStore;
import com.dongkuk.dmes.mcm.userq.service.UserQueryMngService;
import com.dongkuk.dmes.mcm.widget.query.WidgetQueryRunner;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/** {@link UserQueryMngService#save} 의 분류(categoryCd) 검사 — 마스터 코드 USRQ_CTG 항목만, 빈 값 통과, 확인할 수 없으면 거절. */
@ExtendWith(MockitoExtension.class)
class UserQueryMngServiceCategoryTest {

    @Mock UserQueryDefRepository defRepository;
    @Mock UserQueryAssignRepository assignRepository;
    @Mock UserQueryStore store;
    @Mock WidgetQueryRunner queryRunner;

    /** 저장 경로는 부서 저장소를 쓰지 않는다 — @InjectMocks 가 못 찾는 생성자 인자는 null 로 넘긴다. */
    @InjectMocks UserQueryMngService service;

    @BeforeEach
    void wireMasterCodes() {
        service.setMasterCodeLookup(new FakeMasterCodeLookup().with("USRQ_CTG", "PROD", "QUAL", "ETC"));
    }

    private static UserQueryMngRequest req(String categoryCd) {
        UserQueryMngRequest r = new UserQueryMngRequest();
        r.setQueryId("PRD_DAILY");
        r.setQueryNm("일일 생산");
        r.setModuleCd("MCM");
        r.setSqlText("SELECT 1 AS A FROM DUAL");
        r.setCategoryCd(categoryCd);
        return r;
    }

    private UserQueryDef saveAndCapture(UserQueryMngRequest r) {
        when(defRepository.findById("PRD_DAILY")).thenReturn(Optional.empty());
        when(defRepository.saveAndFlush(any(UserQueryDef.class))).thenAnswer(inv -> {
            UserQueryDef d = inv.getArgument(0);
            d.setVersion(0L); // 운영은 McmAuditListener 가 채운다
            return d;
        });
        service.save(r);
        ArgumentCaptor<UserQueryDef> captor = ArgumentCaptor.forClass(UserQueryDef.class);
        verify(defRepository).saveAndFlush(captor.capture());
        return captor.getValue();
    }

    private void assertRejected(UserQueryMngRequest r, String messagePart) {
        assertThatThrownBy(() -> service.save(r)).isInstanceOf(BusinessException.class).hasMessageContaining(messagePart);
        verify(defRepository, never()).saveAndFlush(any());
    }

    @Test
    @DisplayName("마스터 코드 항목인 분류는 저장된다")
    void validCategorySaves() {
        assertThat(saveAndCapture(req(" QUAL ")).getCategoryCd()).isEqualTo("QUAL");
    }

    @Test
    @DisplayName("빈 분류는 검사 없이 NULL 로 저장된다 — MDM 장애여도")
    void blankCategorySkipsCheck() {
        service.setMasterCodeLookup(new FakeMasterCodeLookup().down());
        assertThat(saveAndCapture(req(" ")).getCategoryCd()).isNull();
    }

    @Test
    @DisplayName("없는 분류는 거절한다")
    void unknownCategoryRejected() {
        assertRejected(req("PRD"), "쿼리 분류 코드가 올바르지 않습니다: PRD");
    }

    @Test
    @DisplayName("분류를 확인할 수 없으면(MDM 장애·포트 없음) 「없는 코드」가 아니라 「확인할 수 없음」으로 거절한다")
    void unavailableMasterCodesRejected() {
        service.setMasterCodeLookup(new FakeMasterCodeLookup().down());
        assertRejected(req("PROD"), MasterCodeCheck.MSG_UNAVAILABLE);
        service.setMasterCodeLookup(null);
        assertRejected(req("PROD"), MasterCodeCheck.MSG_UNAVAILABLE);
    }
}
