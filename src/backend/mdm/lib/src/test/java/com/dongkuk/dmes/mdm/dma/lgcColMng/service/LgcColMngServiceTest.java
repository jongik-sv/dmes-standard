package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.mdm.common.security.MdmCurrentUser;
import com.dongkuk.dmes.mdm.common.security.MdmStdAdminGuard;
import com.dongkuk.dmes.mdm.contract.common.MdmErrorCode;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColBatchRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColEditCleanRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColSearchRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColStateRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColTablesRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColUploadRequest;
import com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer;
import com.dongkuk.dmes.mdm.dma.naming.TermDictionary;
import com.dongkuk.dmes.mdm.dma.naming.TermEntry;
import com.dongkuk.dmes.mdm.entity.MdmTerm;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * 기존 컬럼 관리 서비스 단위 시험 — 역할 가드, 다듬기·분해 배치의 단위 처리, 상세·관련 테이블 조립. SQL 은 가짜(Mockito)이고 실제 SQL 은
 * api 의 복제 PDB 시험({@code LgcColMngOraTest}·{@code LgcColMngOasisHttpTest})이 본다.
 */
class LgcColMngServiceTest {

    private LgcColReader reader;
    private LgcColWriter writer;
    private MdmTermRepository termRepository;

    @BeforeEach
    void setUp() {
        reader = mock(LgcColReader.class);
        writer = mock(LgcColWriter.class);
        termRepository = mock(MdmTermRepository.class);
        when(termRepository.findAll()).thenReturn(List.of(term("코일", "COIL"), term("두께", "THK")));
    }

    private LgcColMngService service(String... roles) {
        MdmStdAdminGuard guard = new MdmStdAdminGuard(new MdmCurrentUser() {
            @Override
            public String userId() {
                return "u";
            }

            @Override
            public Set<String> roleIds() {
                return Set.of(roles);
            }
        });
        return new LgcColMngService(reader, writer, termRepository, guard);
    }

    private static MdmTerm term(String name, String abbr) {
        MdmTerm t = new MdmTerm(name, 1, name + " 정의");
        t.setEngAbbr(abbr);
        return t;
    }

    @Test
    void 담당자의_쓰기_동작은_MDM016_이고_아무것도_쓰지_않는다() {
        LgcColMngService s = service("MDM_STEWARD");
        List<Function<LgcColMngService, Object>> writes = List.of(
                x -> x.upload(new LgcColUploadRequest()),
                x -> x.uploadType(new LgcColUploadRequest()),
                x -> x.clean(new LgcColBatchRequest()),
                x -> x.split(new LgcColBatchRequest()),
                x -> x.editClean(new LgcColEditCleanRequest()),
                x -> x.hold(new LgcColStateRequest()),
                x -> x.exclude(new LgcColStateRequest()),
                x -> x.release(new LgcColStateRequest()));
        for (Function<LgcColMngService, Object> w : writes) {
            BusinessException e = assertThrows(BusinessException.class, () -> w.apply(s));
            assertTrue(e.getMessage().startsWith(MdmErrorCode.STD_ADMIN_ROLE_REQUIRED.defaultMessage()), e.getMessage());
        }
        verifyNoInteractions(writer);
    }

    @Test
    void 담당자도_조회는_한다() {
        when(reader.page(any(), any(), anyInt(), anyInt())).thenReturn(new ArrayList<>());
        when(reader.groupStateCounts(any())).thenReturn(Map.of("ALL", 0));
        Map<String, Object> out = service("MDM_STEWARD").search(new LgcColSearchRequest());
        assertEquals(0, out.get("totalCount"));
        assertEquals(200, out.get("pageSize"));
        assertEquals(1, out.get("page"));
    }

    @Test
    void 상태_조건이_틀리면_막는다() {
        LgcColSearchRequest req = new LgcColSearchRequest();
        req.setProcStat("WHAT");
        assertThrows(BusinessException.class, () -> service().search(req));
    }

    @Test
    void 쪽_크기는_1000_까지이고_쪽은_오프셋이_된다() {
        when(reader.page(any(), any(), anyInt(), anyInt())).thenReturn(new ArrayList<>());
        when(reader.groupStateCounts(any())).thenReturn(Map.of("ALL", 0, "MIXED", 7));
        LgcColSearchRequest req = new LgcColSearchRequest();
        req.setPage(3);
        req.setPageSize(5000);
        req.setProcStat("mixed");
        Map<String, Object> out = service().search(req);
        verify(reader).page(any(), eq("MIXED"), eq(2000), eq(1000));
        assertEquals(7, out.get("totalCount"));
    }

    @Test
    void 사전_칸은_있음_새로_등록불가로_나뉜다() {
        assertEquals("EXISTS", LgcColMngService.dictStat("COIL_THK", false, Set.of("COIL_THK")));
        assertEquals("NEW", LgcColMngService.dictStat("COIL_WTH", false, Set.of("COIL_THK")));
        assertEquals("BLOCKED", LgcColMngService.dictStat("COIL_***", true, Set.of()));
        assertNull(LgcColMngService.dictStat(null, false, Set.of()));
    }

    @Test
    void 다듬기는_원문_종류마다_다듬은_값을_쓰고_빈_결과는_설명_없음이다() {
        when(writer.pendingComments(500)).thenReturn(List.of("  코일 두께 ", "   "));
        when(writer.applyCleaned(anyList())).thenReturn(5);
        when(writer.pendingCommentCount()).thenReturn(0);
        LgcColBatchRequest req = new LgcColBatchRequest();
        req.setRestart(true);

        Map<String, Object> out = service("MDM_STD_ADMIN").clean(req);

        verify(writer).markCleanRestart();
        verify(writer).cleanEmptyComments();
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<LgcColWriter.Cleaned>> cap = ArgumentCaptor.forClass(List.class);
        verify(writer).applyCleaned(cap.capture());
        assertEquals("코일 두께", cap.getValue().get(0).cleaned());
        assertNull(cap.getValue().get(1).cleaned());
        assertEquals(2, out.get("processed"));
        assertEquals(5, out.get("rows"));
        assertEquals(true, out.get("done"));
    }

    @Test
    void 배치_크기는_기본_500_최대_2000() {
        when(writer.pendingSplitUnits(anyInt())).thenReturn(List.of());
        LgcColBatchRequest req = new LgcColBatchRequest();
        req.setChunkSize(99999);
        service("MDM_STD_ADMIN").split(req);
        verify(writer).pendingSplitUnits(2000);
        verify(writer, never()).markSplitRestart();
        verify(termRepository, never()).findAll(); // 남은 단위가 없으면 사전도 읽지 않는다
    }

    @Test
    void 분해는_설명_종류마다_결과를_쓰고_가안이면_용어_대기다() {
        when(writer.pendingSplitUnits(500)).thenReturn(List.of(
                new LgcColWriter.SplitUnit("코일 두께", null),
                new LgcColWriter.SplitUnit(null, "COIL_THK"),
                new LgcColWriter.SplitUnit("코일 편차", null)));
        when(writer.applySplit(anyList())).thenReturn(new int[] {3, 1, 2});
        when(writer.pendingSplitUnitCount()).thenReturn(4);
        when(writer.notCleanedForSplit()).thenReturn(9);

        Map<String, Object> out = service("MDM_STD_ADMIN").split(new LgcColBatchRequest());

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<LgcColWriter.SplitApplied>> cap = ArgumentCaptor.forClass(List.class);
        verify(writer).applySplit(cap.capture());
        List<LgcColWriter.SplitApplied> applied = cap.getValue();
        assertEquals("COIL_THK", applied.get(0).result().phys());
        assertEquals("SPLIT", applied.get(0).result().state());
        assertEquals("REVERSE", applied.get(1).result().json().get("mode"));
        assertEquals("코일 두께", applied.get(1).result().logical());
        assertTrue(applied.get(2).result().placeholder());
        assertEquals("TERM_WAIT", applied.get(2).result().state());
        assertTrue(applied.get(2).json().contains("\"status\":\"UNKNOWN\""), applied.get(2).json());
        assertEquals(3, out.get("processed"));
        assertEquals(2, out.get("termWaitRows"));
        assertEquals(4, out.get("splitRows"));
        assertEquals(0, out.get("newCands"));
        assertEquals(4, out.get("remaining"));
        assertEquals(9, out.get("notCleaned"));
        assertEquals(false, out.get("done"));
    }

    @Test
    void 설명이_비거나_토큰이_없으면_기존_컬럼명을_역분해한다() {
        ColumnNameComposer composer = new ColumnNameComposer(TermDictionary.of(List.of(
                new TermEntry(1L, "코일", 1, "d", null, null, "COIL", null, null),
                new TermEntry(2L, "두께", 1, "d", null, null, "THK", null, null))));
        assertEquals("REVERSE", LgcColMngService.compose(composer, " ", "COIL_THK").json().get("mode"));
        assertEquals("REVERSE", LgcColMngService.compose(composer, null, "COIL_THK").json().get("mode"));
        assertEquals("FORWARD", LgcColMngService.compose(composer, "코일두께", "X").json().get("mode"));
    }

    @Test
    void 숫자만_있는_토큰은_numeric_표시다() {
        ColumnNameComposer composer = new ColumnNameComposer(TermDictionary.of(List.of(
                new TermEntry(1L, "코일", 1, "d", null, null, "COIL", null, null))));
        LgcSplitResult r = LgcColMngService.compose(composer, "코일 123", "X");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> tokens = (List<Map<String, Object>>) r.json().get("tokens");
        assertTrue(tokens.stream().anyMatch(t -> Boolean.TRUE.equals(t.get("numeric"))), tokens.toString());
        assertTrue(tokens.stream().anyMatch(t -> Boolean.FALSE.equals(t.get("numeric"))), tokens.toString());
    }

    @Test
    void 사람_수정은_대상이_없으면_막고_있으면_저장_뒤_행마다_다시_분해한다() {
        LgcColMngService s = service("MDM_STD_ADMIN");
        assertThrows(BusinessException.class, () -> s.editClean(new LgcColEditCleanRequest()));

        when(writer.idsOfColumnNames(List.of("COIL_THK"))).thenReturn(List.of(11L, 12L));
        when(writer.setEditedClean(List.of(11L, 12L), "코일 두께")).thenReturn(2);
        when(writer.editTargets(List.of(11L, 12L))).thenReturn(List.of(
                new LgcColWriter.EditTarget(11L, "코일 두께", "COIL_THK", "SPLIT"),
                new LgcColWriter.EditTarget(12L, "코일 두께", "COIL_THK", "HOLD")));
        LgcColEditCleanRequest req = new LgcColEditCleanRequest();
        req.setColumnNames(List.of(" coil_thk "));
        req.setCleanCmt(" 코일 두께 ");

        Map<String, Object> out = s.editClean(req);

        verify(writer).applySplitToRow(eq(11L), any(), any());
        verify(writer).applySplitToRow(eq(12L), any(), any());
        assertEquals(2, out.get("updated"));
        assertEquals(2, out.get("splitRows"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) out.get("rows");
        assertEquals("COIL_THK", rows.get(0).get("propPhys"));
    }

    @Test
    void 제외_사유가_비면_담당자_제외다() {
        when(writer.exclude(List.of(1L), "담당자 제외")).thenReturn(1);
        LgcColStateRequest req = new LgcColStateRequest();
        req.setIds(List.of(1L));
        assertEquals(1, service("MDM_STD_ADMIN").exclude(req).get("changed"));
    }

    @Test
    void 관련_테이블은_대표와_다른_설명_타입을_표시하고_필터로_거른다() {
        when(reader.rowsOf("COIL_THK", false)).thenReturn(new ArrayList<>(List.of(
                row(1, "코일 두께", "NUMBER(10,2)", false),
                row(2, "코일 두께", "NUMBER(10,2)", false),
                row(3, "두께", "NUMBER(8)", true))));
        LgcColTablesRequest req = new LgcColTablesRequest();
        req.setColumnName("coil_thk");
        req.setFilter("DESC_DIFF");

        Map<String, Object> out = service("MDM_STEWARD").tables(req);

        assertEquals("코일 두께", out.get("repDesc"));
        assertEquals("NUMBER(10,2)", out.get("repType"));
        assertEquals(Map.of("ALL", 3, "DESC_DIFF", 1, "TYPE_DIFF", 1, "EXCL_CAND", 1), out.get("counts"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) out.get("rows");
        assertEquals(1, rows.size());
        assertEquals(3L, rows.get(0).get("lgcColId"));
    }

    private static Map<String, Object> row(long id, String clean, String type, boolean exclCand) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("lgcColId", id);
        m.put("cleanCmt", clean);
        m.put("comments", clean);
        m.put("typeText", type);
        m.put("exclCand", exclCand);
        return m;
    }

    @Test
    void 대표값은_가장_많은_값이고_같으면_글자_순_앞이다() {
        assertEquals("b", LgcColMngService.mode(java.util.Arrays.asList("b", "a", "b", null)));
        assertEquals("a", LgcColMngService.mode(List.of("b", "a")));
        assertNull(LgcColMngService.mode(java.util.Arrays.asList(null, null)));
        assertEquals("HOLD", LgcColMngService.leastDone(List.of("SPLIT", "HOLD", "NEW")));
        assertFalse(LgcColMngService.nextAction("TERM_WAIT", List.of("약품")).isEmpty());
    }
}
