package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyLong;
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
import com.dongkuk.dmes.mdm.dma.columnMng.dto.ColumnMngSaveRequest;
import com.dongkuk.dmes.mdm.dma.columnMng.service.ColumnMngService;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColBatchRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColDictSearchRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColMapBatchRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColMapSaveRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColTargetRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColTargetSearchRequest;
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
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

/**
 * 기존 컬럼 관리 서비스 단위 시험 — 역할 가드, 다듬기·분해 배치의 단위 처리, 상세·관련 테이블 조립. SQL 은 가짜(Mockito)이고 실제 SQL 은
 * api 의 복제 PDB 시험({@code LgcColMngOraTest}·{@code LgcColMngOasisHttpTest})이 본다.
 */
class LgcColMngServiceTest {

    private LgcColReader reader;
    private LgcColWriter writer;
    private MdmTermRepository termRepository;
    private ColumnMngService columnMngService;
    private PlatformTransactionManager txManager;

    @BeforeEach
    void setUp() {
        reader = mock(LgcColReader.class);
        writer = mock(LgcColWriter.class);
        termRepository = mock(MdmTermRepository.class);
        columnMngService = mock(ColumnMngService.class);
        txManager = mock(PlatformTransactionManager.class);
        when(txManager.getTransaction(any())).thenAnswer(i -> new SimpleTransactionStatus());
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
        return new LgcColMngService(reader, writer, termRepository, guard, columnMngService, mock(LgcTokenSimilarity.class),
                collector(), txManager);
    }

    /** 용어 대상 모으기는 HTTP 시험(LgcTermCandOasisHttpTest)이 본다 — 여기서는 빈 결과만 돌려준다. */
    private static LgcCandCollector collector() {
        LgcCandCollector c = mock(LgcCandCollector.class);
        when(c.relink(org.mockito.ArgumentMatchers.anyList())).thenReturn(new LgcCandCollector.Collected(0, 0, 0));
        when(c.relinkCleanCmts(org.mockito.ArgumentMatchers.anyList())).thenReturn(new LgcCandCollector.Collected(0, 0, 0));
        return c;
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
                x -> x.release(new LgcColStateRequest()),
                x -> x.mapSave(new LgcColMapSaveRequest()),
                x -> x.mapCancel(new LgcColMapSaveRequest()),
                x -> x.mapSaveBatch(new LgcColMapBatchRequest()),
                x -> x.targetAdd(new LgcColTargetRequest()),
                x -> x.targetRemove(new LgcColTargetRequest()));
        for (Function<LgcColMngService, Object> w : writes) {
            BusinessException e = assertThrows(BusinessException.class, () -> w.apply(s));
            assertTrue(e.getMessage().startsWith(MdmErrorCode.STD_ADMIN_ROLE_REQUIRED.defaultMessage()), e.getMessage());
        }
        verifyNoInteractions(writer);
        verifyNoInteractions(columnMngService);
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
        assertEquals("EXISTS", LgcColMngService.dictStat("COIL_THK", Set.of("COIL_THK")));
        assertEquals("NEW", LgcColMngService.dictStat("COIL_WTH", Set.of("COIL_THK")));
        assertEquals("BLOCKED", LgcColMngService.dictStat("COIL_***", Set.of()));
        assertNull(LgcColMngService.dictStat(null, Set.of()));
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
    void 체크한_컬럼명이_오면_그_행만_다시_분해하고_분해할_수_없는_상태와_다듬기_전_행은_건너뛴다() {
        LgcCandCollector c = collector();
        when(c.resplit(anyList())).thenReturn(new LgcCandCollector.Resplit(2, 1, 1, 3));
        when(c.deleteOrphans()).thenReturn(4);
        when(writer.idsOfColumnNames(List.of("COIL_DEV"))).thenReturn(List.of(1L, 2L, 3L, 4L, 5L));
        when(writer.splitChecks(List.of(1L, 2L, 3L, 4L, 5L))).thenReturn(List.of(
                new LgcColWriter.SplitCheck(1L, "SPLIT", true),
                new LgcColWriter.SplitCheck(2L, "TERM_WAIT", true),
                new LgcColWriter.SplitCheck(3L, "HOLD", true),
                new LgcColWriter.SplitCheck(4L, "NAMED", true),
                new LgcColWriter.SplitCheck(5L, "NEW", false)));
        LgcColBatchRequest req = new LgcColBatchRequest();
        req.setColumnNames(List.of(" coil_dev "));

        Map<String, Object> out = serviceWith(c).split(req);

        verify(c).resplit(List.of(1L, 2L));
        verify(writer, never()).pendingSplitUnits(anyInt());
        verify(writer, never()).markSplitRestart();
        assertEquals(true, out.get("checked"));
        assertEquals(5, out.get("checkedRows"));
        assertEquals(2, out.get("processed"));
        assertEquals(1, out.get("termWaitRows"));
        assertEquals(1, out.get("splitRows"));
        assertEquals(3, out.get("newCands"));
        assertEquals(3, out.get("skippedRows"));
        assertEquals(Map.of("HOLD", 1, "NAMED", 1), out.get("skipped"));
        assertEquals(1, out.get("notCleaned"));
        assertEquals(4, out.get("orphansRemoved"));
        assertEquals(true, out.get("done"));
    }

    @Test
    void 체크가_없는_미리_세기는_분해할_수_있는_전체_행_수만_준다() {
        when(writer.splittableRowCount()).thenReturn(19214);
        LgcColBatchRequest req = new LgcColBatchRequest();
        req.setDryRun(true);
        Map<String, Object> out = service("MDM_STD_ADMIN").split(req);
        assertEquals(Map.of("targetRows", 19214), out);
        verify(writer, never()).pendingSplitUnits(anyInt());
        verify(writer, never()).markSplitRestart();
    }

    private LgcColMngService serviceWith(LgcCandCollector c) {
        MdmStdAdminGuard guard = new MdmStdAdminGuard(new MdmCurrentUser() {
            @Override
            public String userId() {
                return "u";
            }

            @Override
            public Set<String> roleIds() {
                return Set.of("MDM_STD_ADMIN");
            }
        });
        return new LgcColMngService(reader, writer, termRepository, guard, columnMngService, mock(LgcTokenSimilarity.class), c, txManager);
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

    // ── 관련 테이블 — 빈 설명·타입은 표시 없음(2026-12-21 사용자) ─────

    @Test
    void 설명이나_타입이_비면_다름_표시를_하지_않는다() {
        when(reader.rowsOf("COIL_THK", false)).thenReturn(new ArrayList<>(List.of(
                row(1, "코일 두께", "NUMBER(10,2)", false),
                row(2, "코일 두께", "NUMBER(10,2)", false),
                row(3, null, null, false),
                row(4, "  ", " ", false))));
        LgcColTablesRequest req = new LgcColTablesRequest();
        req.setColumnName("COIL_THK");

        Map<String, Object> out = service("MDM_STEWARD").tables(req);

        assertEquals(Map.of("ALL", 4, "DESC_DIFF", 0, "TYPE_DIFF", 0, "EXCL_CAND", 0), out.get("counts"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) out.get("rows");
        assertTrue(rows.stream().noneMatch(r -> Boolean.TRUE.equals(r.get("descDiff")) || Boolean.TRUE.equals(r.get("typeDiff"))));
        assertFalse(LgcColMngService.diffFrom(null, "a"));
        assertFalse(LgcColMngService.diffFrom("  ", "a"));
        assertTrue(LgcColMngService.diffFrom("b", "a"));
        assertNull(LgcColMngService.mode(List.of(" ", "")), "빈칸만 있으면 대표 값이 없다");
    }

    // ── 사전 맵핑 ───────────────────────────────────────────────────

    private static LgcColWriter.MapRow mapRow(long id, String stat, boolean mapped, boolean confirmed) {
        return new LgcColWriter.MapRow(id, "COIL_THK", stat, mapped, confirmed);
    }

    private static LgcColMapSaveRequest mapReq(List<Long> ids, Map<String, Object> target, Boolean force) {
        LgcColMapSaveRequest r = new LgcColMapSaveRequest();
        r.setLgcColIds(ids);
        r.setTarget(target);
        r.setForce(force);
        return r;
    }

    private static Map<String, Object> dict(long id, String name, String phys) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("colId", id);
        m.put("columnName", name);
        m.put("physName", phys);
        return m;
    }

    @Test
    void 사전에_있는_컬럼은_용어_대기_행도_강제로_잇고_이름_확정으로_둔다() {
        when(writer.mapRows(List.of(5L, 6L))).thenReturn(List.of(mapRow(5, "TERM_WAIT", false, false), mapRow(6, "NAMED", true, false)));
        when(reader.dictColumns(List.of(77L))).thenReturn(Map.of(77L, dict(77, "모코일 ID", "MOTHER_COIL_ID")));

        Map<String, Object> out = service("MDM_STD_ADMIN").mapSave(mapReq(List.of(5L, 6L), Map.of("colId", 77), null));

        verify(writer).upsertMapRules(List.of(5L, 6L), 77L);
        verify(writer).markNamed(List.of(5L, 6L));
        verify(columnMngService, never()).save(any(), any(), any());
        assertEquals(77L, out.get("colId"));
        assertEquals(false, out.get("created"));
        assertEquals(2, out.get("mapped"));
    }

    @Test
    void 탭1_새_이름은_컬럼을_만들지_않고_사람_지정_이름으로_등록_대상에_담는다() {
        when(writer.mapRows(List.of(5L))).thenReturn(List.of(mapRow(5, "NAMED", true, false)));
        when(reader.dictColIdByPhys("COIL_THK")).thenReturn(null);
        when(writer.deleteDraftMapRules(List.of(5L))).thenReturn(1);
        when(writer.saveRegName(List.of(5L), "코일 두께", "COIL_THK")).thenReturn(1);

        Map<String, Object> out = service("MDM_STD_ADMIN").mapSave(
                mapReq(List.of(5L), Map.of("logical", " 코일  두께 ", "phys", " coil_thk "), null));

        verify(columnMngService, never()).save(any(), any(), any());
        verify(writer, never()).upsertMapRules(anyList(), anyLong());
        verify(writer, never()).markNamed(anyList());
        verify(writer).unmarkNamed(List.of(5L));
        verify(writer).saveRegName(List.of(5L), "코일 두께", "COIL_THK");
        assertNull(out.get("colId"));
        assertEquals(1, out.get("staged"));
        assertEquals(List.of(), out.get("warnings"));
    }

    @Test
    void 탭1_담기는_보류_행을_건너뛰고_그_행의_맵핑도_그대로_둔다() {
        when(writer.mapRows(List.of(5L, 6L))).thenReturn(List.of(mapRow(5, "HOLD", true, false), mapRow(6, "SPLIT", false, false)));
        when(reader.dictColIdByPhys("COIL_NO")).thenReturn(null);
        when(writer.saveRegName(List.of(6L), "코일 번호", "COIL_NO")).thenReturn(1);
        LgcColMngService s = service("MDM_STD_ADMIN");

        Map<String, Object> out = s.mapSave(mapReq(List.of(5L, 6L), Map.of("logical", "코일 번호", "phys", "COIL_NO"), null));

        verify(writer).deleteDraftMapRules(List.of(6L));
        verify(writer).saveRegName(List.of(6L), "코일 번호", "COIL_NO");
        assertEquals(1, out.get("staged"));

        when(writer.mapRows(List.of(5L))).thenReturn(List.of(mapRow(5, "HOLD", true, false)));
        BusinessException e = assertThrows(BusinessException.class,
                () -> s.mapSave(mapReq(List.of(5L), Map.of("logical", "코일 번호", "phys", "COIL_NO"), null)));
        assertTrue(e.getMessage().contains("보류"), e.getMessage());
        verify(writer, never()).deleteDraftMapRules(List.of(5L));
    }

    @Test
    void 탭3_등록은_사전에_없는_이름을_컬럼_사전_저장으로_만들고_잇고_사람_지정_이름을_비운다() {
        when(writer.mapRows(List.of(5L))).thenReturn(List.of(mapRow(5, "SPLIT", false, false)));
        when(reader.dictColIdByPhys("COIL_THK")).thenReturn(null);
        when(columnMngService.save(any(), anyList(), anyList())).thenReturn(Map.of("columnId", 99L));

        Map<String, Object> out = service("MDM_STD_ADMIN").mapNow(
                mapReq(List.of(5L), Map.of("logical", " 코일  두께 ", "phys", " coil_thk "), null));

        ArgumentCaptor<ColumnMngSaveRequest> cap = ArgumentCaptor.forClass(ColumnMngSaveRequest.class);
        verify(columnMngService).save(cap.capture(), eq(List.of()), eq(List.of()));
        assertEquals("코일 두께", cap.getValue().getColumnName());
        assertEquals("COIL_THK", cap.getValue().getPhysName());
        assertNull(cap.getValue().getDomainId(), "도메인·타입은 비운다");
        verify(writer).upsertMapRules(List.of(5L), 99L);
        verify(writer).clearRegName(List.of(5L));
        assertEquals(true, out.get("created"));
    }

    @Test
    void 새_컬럼은_모르는_낱말이_있으면_XV201_로_막고_아무것도_쓰지_않는다() {
        when(writer.mapRows(List.of(5L))).thenReturn(List.of(mapRow(5, "TERM_WAIT", false, false)));
        when(reader.dictColIdByPhys(any())).thenReturn(null);
        LgcColMngService s = service("MDM_STD_ADMIN");

        BusinessException e = assertThrows(BusinessException.class,
                () -> s.mapNow(mapReq(List.of(5L), Map.of("logical", "코일 편차", "phys", "COIL_DEV"), null)));
        assertTrue(e.getMessage().contains("용어 대상 「편차」이(가) 아직 등록되지 않았습니다."), e.getMessage());

        BusinessException star = assertThrows(BusinessException.class,
                () -> s.mapNow(mapReq(List.of(5L), Map.of("logical", "코일 두께", "phys", "COIL_***"), null)));
        assertTrue(star.getMessage().contains("아직 등록되지 않았습니다"), star.getMessage());
        BusinessException staged = assertThrows(BusinessException.class,
                () -> s.mapSave(mapReq(List.of(5L), Map.of("logical", "코일 두께", "phys", "COIL_***"), null)));
        assertTrue(staged.getMessage().contains("미등록 낱말"), staged.getMessage());
        verify(writer, never()).saveRegName(anyList(), any(), any());
        verify(columnMngService, never()).save(any(), any(), any());
        verify(writer, never()).upsertMapRules(anyList(), anyLong());
    }

    @Test
    void 같은_물리명이_논리명만_다르면_탭1_은_담고_경고_탭3_은_막고_force_면_그_컬럼에_잇는다() {
        when(writer.mapRows(List.of(5L))).thenReturn(List.of(mapRow(5, "SPLIT", false, false)));
        when(reader.dictColIdByPhys("COIL_THK")).thenReturn(40L);
        when(reader.dictColumns(List.of(40L))).thenReturn(Map.of(40L, dict(40, "코일두께값", "COIL_THK")));
        LgcColMngService s = service("MDM_STD_ADMIN");
        Map<String, Object> target = Map.of("logical", "코일 두께", "phys", "COIL_THK");

        BusinessException e = assertThrows(BusinessException.class, () -> s.mapNow(mapReq(List.of(5L), target, false)));
        assertTrue(e.getMessage().startsWith(MdmErrorCode.COLUMN_DUPLICATED.defaultMessage()), e.getMessage());
        verify(writer, never()).upsertMapRules(anyList(), anyLong());

        Map<String, Object> warned = s.mapSave(mapReq(List.of(5L), target, false));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> warnings = (List<Map<String, Object>>) warned.get("warnings");
        assertEquals("MDM019", warnings.get(0).get("code"));
        assertEquals(40L, warnings.get(0).get("dictColId"));
        verify(writer).saveRegName(List.of(5L), "코일 두께", "COIL_THK");
        verify(writer, never()).upsertMapRules(anyList(), anyLong());

        Map<String, Object> out = s.mapSave(mapReq(List.of(5L), target, true));
        verify(writer).upsertMapRules(List.of(5L), 40L);
        assertEquals(false, out.get("created"));
    }

    @Test
    void 확정된_맵핑_규칙_확정_제외_행은_바꾸지_않는다() {
        LgcColMngService s = service("MDM_STD_ADMIN");
        Map<String, Object> target = Map.of("colId", 77);
        when(writer.mapRows(List.of(1L))).thenReturn(List.of(mapRow(1, "NAMED", true, true)));
        when(writer.mapRows(List.of(2L))).thenReturn(List.of(mapRow(2, "RULED", true, false)));
        when(writer.mapRows(List.of(3L))).thenReturn(List.of(mapRow(3, "EXCLUDED", false, false)));

        assertTrue(assertThrows(BusinessException.class, () -> s.mapSave(mapReq(List.of(1L), target, null)))
                .getMessage().contains("확정된 맵핑"));
        assertThrows(BusinessException.class, () -> s.mapSave(mapReq(List.of(2L), target, null)));
        assertTrue(assertThrows(BusinessException.class, () -> s.mapSave(mapReq(List.of(3L), target, null)))
                .getMessage().contains("제외한 기존 컬럼"));
        assertThrows(BusinessException.class, () -> s.mapSave(mapReq(List.of(9L), target, null)), "없는 행");
        verify(writer, never()).upsertMapRules(anyList(), anyLong());
    }

    @Test
    void COLUMN_NAME_으로_고르면_제외_보류를_뺀_행이다() {
        when(writer.mapCandidateIds("COIL_THK")).thenReturn(List.of(5L, 6L));
        when(writer.mapRows(List.of(5L, 6L))).thenReturn(List.of(mapRow(5, "SPLIT", false, false), mapRow(6, "SPLIT", false, false)));
        when(reader.dictColumns(List.of(77L))).thenReturn(Map.of(77L, dict(77, "코일 두께", "COIL_THK")));
        LgcColMapSaveRequest req = mapReq(null, Map.of("colId", "77"), null);
        req.setColumnName("coil_thk");

        assertEquals(2, service("MDM_STD_ADMIN").mapSave(req).get("mapped"));
        verify(writer).upsertMapRules(List.of(5L, 6L), 77L);
    }

    @Test
    void 맵핑_해제는_초안을_지우고_상태를_되돌리며_확정이면_막는다() {
        when(writer.mappedIds("COIL_THK")).thenReturn(List.of(5L, 6L));
        when(writer.mapRows(List.of(5L, 6L))).thenReturn(List.of(mapRow(5, "NAMED", true, false), mapRow(6, "HOLD", true, false)));
        when(writer.deleteDraftMapRules(List.of(5L, 6L))).thenReturn(2);
        LgcColMapSaveRequest req = new LgcColMapSaveRequest();
        req.setColumnName("COIL_THK");
        LgcColMngService s = service("MDM_STD_ADMIN");

        assertEquals(2, s.mapCancel(req).get("canceled"));
        verify(writer).unmarkNamed(List.of(5L, 6L));
        verify(columnMngService, never()).save(any(), any(), any());

        when(writer.mapRows(List.of(7L))).thenReturn(List.of(mapRow(7, "NAMED", true, true)));
        assertThrows(BusinessException.class, () -> s.mapCancel(mapReq(List.of(7L), null, null)));
        verify(writer, never()).deleteDraftMapRules(List.of(7L));
    }

    @Test
    void 맵핑_여러_건은_항목마다_트랜잭션을_따로_열고_실패만_알린다() {
        when(writer.mapRows(List.of(5L))).thenReturn(List.of(mapRow(5, "SPLIT", false, false)));
        when(writer.mapRows(List.of(6L))).thenReturn(List.of(mapRow(6, "SPLIT", false, true)));
        when(reader.dictColumns(List.of(77L))).thenReturn(Map.of(77L, dict(77, "코일 두께", "COIL_THK")));
        LgcColMapBatchRequest req = new LgcColMapBatchRequest();
        req.setItems(List.of(
                Map.of("lgcColIds", List.of(5), "target", Map.of("colId", 77)),
                Map.of("lgcColIds", List.of(6), "target", Map.of("colId", 77)),
                Map.of("target", Map.of("colId", 77))));

        Map<String, Object> out = service("MDM_STD_ADMIN").mapSaveBatch(req);

        assertEquals(1, out.get("okCount"));
        assertEquals(2, out.get("failCount"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> results = (List<Map<String, Object>>) out.get("results");
        assertEquals(true, results.get(0).get("ok"));
        assertEquals(77L, results.get(0).get("colId"));
        assertEquals(false, results.get(1).get("ok"));
        assertTrue(((String) results.get(1).get("message")).contains("확정된 맵핑"), results.toString());
        assertEquals(false, results.get(2).get("ok"));
        verify(txManager, org.mockito.Mockito.times(2)).getTransaction(any()); // 셋째는 항목 검사에서 걸려 트랜잭션을 열지 않는다
        verify(txManager).rollback(any());
        verify(writer).upsertMapRules(List.of(5L), 77L);
    }

    @Test
    void 사전_찾기는_담당자도_하고_건수는_기본_50_최대_200() {
        when(reader.dictSearch(any(), anyInt())).thenReturn(List.of());
        LgcColDictSearchRequest req = new LgcColDictSearchRequest();
        req.setKeyword(" coil ");
        service("MDM_STEWARD").dictSearch(req);
        verify(reader).dictSearch("coil", 50);
        req.setLimit(9999);
        service("MDM_STEWARD").dictSearch(req);
        verify(reader).dictSearch("coil", 200);
    }

    // ── 등록 대상 ───────────────────────────────────────────────────

    @Test
    void 등록_대상_넣기_빼기는_ID_와_COLUMN_NAME_을_합친다() {
        when(writer.idsOfColumnNames(List.of("COIL_THK"))).thenReturn(List.of(5L, 6L));
        when(writer.targetAdd(List.of(1L, 5L, 6L))).thenReturn(3);
        when(writer.targetRemove(List.of(1L))).thenReturn(1);
        LgcColTargetRequest req = new LgcColTargetRequest();
        req.setLgcColIds(List.of(1L));
        req.setColumnNames(List.of("coil_thk"));
        LgcColMngService s = service("MDM_STD_ADMIN");

        assertEquals(3, s.targetAdd(req).get("added"));
        req.setColumnNames(null);
        assertEquals(1, s.targetRemove(req).get("removed"));
    }

    @Test
    void 등록_대상_목록은_묶음마다_행_ID_모르는_낱말_같은_물리명_사전을_싣는다() {
        Map<String, Object> g = new LinkedHashMap<>();
        g.put("key", LgcColReader.targetKey("COIL_DEV", "코일 편차"));
        g.put("columnName", "COIL_DEV");
        g.put("propPhys", "COIL_***");
        g.put("mapColId", null);
        Map<String, Object> g2 = new LinkedHashMap<>();
        g2.put("key", LgcColReader.targetKey("COIL_THK", null));
        g2.put("columnName", "COIL_THK");
        g2.put("propPhys", "COIL_THK");
        g2.put("mapColId", 77L);
        when(reader.targetPage(any(), any(), anyInt(), anyInt())).thenReturn(new ArrayList<>(List.of(g, g2)));
        when(reader.targetRows(List.of("COIL_DEV", "COIL_THK"))).thenReturn(List.of(
                new LgcColReader.TargetRow(5L, LgcColReader.targetKey("COIL_DEV", "코일 편차"),
                        "{\"tokens\":[{\"surface\":\"코일\",\"status\":\"MATCHED\"},{\"surface\":\"편차\",\"status\":\"UNKNOWN\"},"
                                + "{\"surface\":\"2\",\"status\":\"UNKNOWN\",\"numeric\":true}]}"),
                new LgcColReader.TargetRow(6L, LgcColReader.targetKey("COIL_DEV", "코일 편차"), null),
                new LgcColReader.TargetRow(7L, LgcColReader.targetKey("COIL_THK", null), null)));
        when(reader.dictColIdsByPhys(List.of("COIL_THK"))).thenReturn(Map.of("COIL_THK", 40L));
        when(reader.dictColumns(List.of(77L))).thenReturn(Map.of(77L, dict(77, "코일 두께", "COIL_THK")));
        when(reader.targetCounts(any())).thenReturn(Map.of("ALL", 2, "UNMAPPED", 1, "DRAFT", 1, "CONFIRMED", 0, "MIXED", 0));
        LgcColTargetSearchRequest req = new LgcColTargetSearchRequest();
        req.setMapStat("all");

        Map<String, Object> out = service("MDM_STEWARD").targetSearch(req);

        assertEquals(2, out.get("totalCount"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) out.get("rows");
        assertEquals(List.of(5L, 6L), rows.get(0).get("lgcColIds"));
        assertEquals(List.of("편차"), rows.get(0).get("unknownWords"));
        assertEquals(List.of("TERM", "UNKNOWN", "NUMBER"),
                ((List<Map<String, Object>>) rows.get(0).get("tokens")).stream().map(m -> m.get("status")).toList());
        assertNull(rows.get(0).get("dictColId"));
        assertEquals("BLOCKED", rows.get(0).get("dictStat"));
        assertEquals(List.of(7L), rows.get(1).get("lgcColIds"));
        assertEquals(40L, rows.get(1).get("dictColId"));
        assertEquals("EXISTS", rows.get(1).get("dictStat"));
        assertEquals("코일 두께", rows.get(1).get("mapColName"));

        req.setMapStat("WHAT");
        assertThrows(BusinessException.class, () -> service("MDM_STEWARD").targetSearch(req));
    }

    @Test
    void 되돌릴_때_맵핑이_있으면_이름_확정이다() {
        assertEquals("NAMED", LgcColRules.releasedState(true, false, true, true, true));
        assertEquals("RULED", LgcColRules.releasedState(true, true, true, true, false));
        assertEquals("TERM_WAIT", LgcColRules.releasedState(false, false, true, true, true));
        assertEquals("NEW", LgcColRules.releasedState(false, false, false, false, false));
    }

    // ── 사전에 없는 낱말 표시(search·targetSearch) ─────────────────────

    private static final String SPLIT_DEV = "{\"tokens\":["
            + "{\"surface\":\"코일\",\"status\":\"MATCHED\",\"via\":\"NAME\",\"termId\":1,\"numeric\":false},"
            + "{\"surface\":\"편차\",\"status\":\"UNKNOWN\",\"termId\":null,\"numeric\":false},"
            + "{\"surface\":\"권\",\"status\":\"SYNONYM\",\"via\":\"ALIAS\",\"termId\":1,\"numeric\":false},"
            + "{\"surface\":\"MES코일\",\"status\":\"MATCHED\",\"via\":\"SYNONYM\",\"termId\":1,\"numeric\":false},"
            + "{\"surface\":\"약품\",\"status\":\"CANDIDATE\",\"termId\":null,\"candId\":9,\"numeric\":false},"
            + "{\"surface\":\"량\",\"status\":\"NO_ABBR\",\"termId\":4,\"numeric\":false},"
            + "{\"surface\":\"2\",\"status\":\"UNKNOWN\",\"termId\":null,\"numeric\":true}]}";

    @Test
    void 낱말_표시는_용어_별칭_동의어_용어_대상_없음_숫자로_나뉜다() throws Exception {
        Object split = new com.fasterxml.jackson.databind.ObjectMapper().readValue(SPLIT_DEV, Map.class);
        List<Map<String, Object>> marks = LgcColMngService.tokenMarks(split);
        assertEquals(List.of("TERM", "UNKNOWN", "ALIAS", "SYNONYM", "CANDIDATE", "UNKNOWN", "NUMBER"),
                marks.stream().map(m -> m.get("status")).toList());
        assertEquals("편차", marks.get(1).get("surface"));
        assertEquals(List.of("편차", "량"), LgcColMngService.unknownWords(split));
        assertTrue(LgcColMngService.tokenMarks(null).isEmpty());
    }

    @Test
    void 목록_행은_대표_설명의_저장된_분해에서_사전에_없는_낱말을_싣는다() {
        Map<String, Object> g = new LinkedHashMap<>();
        g.put("columnName", "COIL_DEV");
        g.put("cleanCmt", "코일 편차");
        g.put("propPhys", "COIL_***");
        g.put("mapColId", null);
        Map<String, Object> g2 = new LinkedHashMap<>();
        g2.put("columnName", "NO_SPLIT");
        g2.put("cleanCmt", null);
        g2.put("propPhys", null);
        g2.put("mapColId", null);
        when(reader.page(any(), any(), anyInt(), anyInt())).thenReturn(new ArrayList<>(List.of(g, g2)));
        when(reader.groupStateCounts(any())).thenReturn(Map.of("ALL", 2));
        when(reader.repSplits(List.of("COIL_DEV", "NO_SPLIT"))).thenReturn(List.of(
                new LgcColReader.RepSplit("COIL_DEV", "코일 폭", "{\"tokens\":[{\"surface\":\"폭\",\"status\":\"MATCHED\",\"termId\":3}]}"),
                new LgcColReader.RepSplit("COIL_DEV", "코일 편차", SPLIT_DEV)));

        Map<String, Object> out = service("MDM_STEWARD").search(new LgcColSearchRequest());

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) out.get("rows");
        assertEquals(List.of("편차", "량"), rows.get(0).get("unknownWords"), "대표 다듬은 설명과 같은 분해를 고른다");
        assertEquals(7, ((List<?>) rows.get(0).get("tokens")).size());
        assertEquals(List.of(), rows.get(1).get("unknownWords"));
        assertEquals(List.of(), rows.get(1).get("tokens"));
        verify(reader).repSplits(List.of("COIL_DEV", "NO_SPLIT"));
        assertEquals(SPLIT_DEV, LgcColMngService.repSplitJson(List.of(new LgcColReader.RepSplit("X", "a", SPLIT_DEV)), "다른 설명"),
                "대표가 안 맞으면 첫 분해");
    }
}
