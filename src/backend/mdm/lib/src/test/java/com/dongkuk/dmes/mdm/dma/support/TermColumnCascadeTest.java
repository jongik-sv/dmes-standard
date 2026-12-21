package com.dongkuk.dmes.mdm.dma.support;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.mdm.common.metarev.MetaRevisionRecorder;
import com.dongkuk.dmes.mdm.common.support.MdmJsonLists;
import com.dongkuk.dmes.mdm.dma.naming.ColumnRenamePlanner.NewTerm;
import com.dongkuk.dmes.mdm.dma.naming.TermDictionary;
import com.dongkuk.dmes.mdm.dma.naming.TermEntry;
import com.dongkuk.dmes.mdm.entity.MdmColumn;
import com.dongkuk.dmes.mdm.repository.MdmColumnRepository;
import com.dongkuk.dmes.mdm.repository.MdmColumnSystemRepository;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

/** D-174 — 컬럼 이름 함께 바꾸기의 겹침 검사(바뀌는 컬럼끼리)와 사전 지연 읽기. */
class TermColumnCascadeTest {

    private final Map<Long, MdmColumn> columns = new LinkedHashMap<>();
    private MdmColumnRepository repo;
    private MetaRevisionRecorder recorder;
    private TermColumnCascade cascade;

    private static final TermDictionary DICT = TermDictionary.of(List.of(
            new TermEntry(1L, "작업", 1, null, null, null, "WK", null, null),
            new TermEntry(7L, "작업", 2, null, null, null, "JOB", null, "[\"직무\"]"),
            new TermEntry(6L, "번호", 1, null, null, null, "NO", null, null)));

    @BeforeEach
    void setUp() {
        repo = mock(MdmColumnRepository.class);
        when(repo.findUsingTermId(anyLong())).thenAnswer(inv -> columns.values().stream()
                .filter(c -> MdmJsonLists.readLongs(c.getTermIds()).contains(inv.getArgument(0, Long.class))).toList());
        when(repo.findByPhysNameIn(any())).thenAnswer(inv -> {
            Collection<String> names = inv.getArgument(0);
            return columns.values().stream().filter(c -> names.contains(c.getPhysName())).toList();
        });
        when(repo.findByColumnNameIn(any())).thenAnswer(inv -> {
            Collection<String> names = inv.getArgument(0);
            return columns.values().stream().filter(c -> names.contains(c.getColumnName())).toList();
        });
        recorder = mock(MetaRevisionRecorder.class);
        cascade = new TermColumnCascade(repo, mock(MdmColumnSystemRepository.class), recorder, null);
    }

    private void column(long id, String name, String phys, String termIds) {
        MdmColumn c = new MdmColumn(name, phys, null);
        ReflectionTestUtils.setField(c, "columnId", id);
        c.setTermIds(termIds);
        columns.put(id, c);
    }

    @Test
    void 바뀌는_컬럼끼리_새_물리명이_같아지면_막는다() {
        column(1L, "작업 번호", "WK_NO", "[1,6]");
        column(2L, "직무 번호", "JOB_NO", "[7,6]");
        Map<Long, NewTerm> changes = Map.of(1L, new NewTerm("작업", "TSK"), 7L, new NewTerm("작업", "TSK"));
        BusinessException e = assertThrows(BusinessException.class, () -> cascade.plan(changes, () -> DICT));
        assertTrue(e.getMessage().contains("「작업 번호」(WK_NO)·「직무 번호」(JOB_NO) 새 물리명이 TSK_NO (으)로 같아집니다"), e.getMessage());
        verify(recorder, never()).column(any(), any(), org.mockito.ArgumentMatchers.anyBoolean(), any());
    }

    @Test
    void 쓰는_컬럼이_없으면_사전을_읽지_않는다() {
        AtomicInteger loads = new AtomicInteger();
        TermColumnCascade.Plan plan = cascade.plan(Map.of(1L, new NewTerm("작업", "TSK")), () -> {
            loads.incrementAndGet();
            return DICT;
        });
        assertTrue(plan.isEmpty());
        assertEquals(0, loads.get());
        Map<String, Object> impact = cascade.impact(plan);
        assertEquals(0, impact.get("columnTotal"));
        assertEquals(List.of(), impact.get("followUps"));
    }
}
