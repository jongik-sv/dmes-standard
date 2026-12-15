package com.dongkuk.dmes.cactus.dmom.receiver;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.common.ErrorCode;
import com.dongkuk.dmes.cactus.dmom.DmomException;
import com.dongkuk.dmes.cactus.security.filter.ClientKeyFilter;
import com.dongkuk.dmes.cactus.web.inbound.CactusRequestMappingHandlerMapping;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class DmomReceiveControllerTest {

    private final DmomReceiveDispatcher dispatcher = mock(DmomReceiveDispatcher.class);
    private final DmomReceiveController controller = new DmomReceiveController(dispatcher, List.of("SERAI", "CARAVANHUB"));

    @BeforeEach
    void caravanHub가_부른다() {
        callAs("SERAI", "ROLE_SYSTEM");
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private static void callAs(String user, String... authorities) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                user, null, Stream.of(authorities).map(SimpleGrantedAuthority::new).toList()));
    }

    private void assertDenied() {
        assertThatThrownBy(() -> controller.receive(req("TC1", "IF1", "a|")))
                .isInstanceOfSatisfying(BusinessException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.ACCESS_DENIED));
        verify(dispatcher, never()).dispatch(any());
    }

    @Test
    void receive_로그인한_일반사용자는_403() {
        callAs("admin", "ROLE_SYSADMIN");   // BFF 가 사용자 이름으로 보낸 요청
        assertDenied();
    }

    @Test
    void receive_이름만_맞고_SYSTEM이_아니면_403() {
        callAs("SERAI");
        assertDenied();
        callAs("SERAI", "ROLE_USER");
        assertDenied();
    }

    @Test
    void receive_SYSTEM이어도_허용_목록에_없으면_403() {
        callAs("system:mdm", "ROLE_SYSTEM");
        assertDenied();
    }

    @Test
    void receive_인증이_없으면_403() {
        SecurityContextHolder.clearContext();
        assertDenied();
    }

    @Test
    void receive_헤더로_들어온_caravan_hub_요청은_통과() throws Exception {
        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller)
                .setCustomHandlerMapping(CactusRequestMappingHandlerMapping::new)
                .addFilters(new ClientKeyFilter("secret-key", List.of("/auth/"))).build();
        SecurityContextHolder.clearContext();

        mvc.perform(post("/dmomApi/v1/receive").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"TRANSACTION_CODE\":\"TC1\",\"INTERFACE_ID\":\"IF1\",\"INTERFACE_MSG\":\"a|\"}")
                        .header("X-Client-Key", "secret-key")
                        .header("X-Authenticated-User", "CARAVANHUB").header("X-Authenticated-Role", "SYSTEM"))
                .andExpect(status().isOk());
        verify(dispatcher).dispatch(any());
    }

    private static DmomReceiveRequest req(String tc, String ifId, String msg) {
        return new DmomReceiveRequest(tc, ifId, msg, "IF_KAFKA", "k1");
    }

    @Test
    void receive_정상이면_SUCCESS_응답_및_디스패치() {
        doNothing().when(dispatcher).dispatch(any());

        DmomReceiveResponse res = controller.receive(req("TC1", "IF1", "a|b|"));

        assertThat(res.resultCode()).isEqualTo("SUCCESS");
        assertThat(res.transactionCode()).isEqualTo("TC1");
        assertThat(res.interfaceId()).isEqualTo("IF1");
        assertThat(res.errorMessage()).isNull();
        verify(dispatcher).dispatch(any());
    }

    @Test
    void receive_TC누락이면_REQUIRED_VALUE() {
        assertThatThrownBy(() -> controller.receive(req(" ", "IF1", "a|")))
                .isInstanceOf(BusinessException.class)
                .extracting(e -> ((BusinessException) e).getErrorCode())
                .isEqualTo(ErrorCode.REQUIRED_VALUE);
    }

    @Test
    void receive_IF누락이면_REQUIRED_VALUE() {
        assertThatThrownBy(() -> controller.receive(req("TC1", null, "a|")))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    void receive_MSG가_null이면_REQUIRED_VALUE() {
        assertThatThrownBy(() -> controller.receive(req("TC1", "IF1", null)))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    void receive_빈전문은_허용() {
        doNothing().when(dispatcher).dispatch(any());
        DmomReceiveResponse res = controller.receive(req("TC1", "IF1", ""));
        assertThat(res.resultCode()).isEqualTo("SUCCESS");
    }

    @Test
    void receive_디스패치_실패는_그대로_전파() {
        doThrow(new DmomException("수신 서비스 실패")).when(dispatcher).dispatch(any());

        assertThatThrownBy(() -> controller.receive(req("TC1", "IF1", "a|")))
                .isInstanceOf(DmomException.class);
    }
}
