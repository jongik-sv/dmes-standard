package com.dongkuk.dmes.mdm.entity;

import com.dongkuk.dmes.cactus.audit.CactusAuditEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import java.time.LocalDateTime;

/**
 * 이관 실행 기록 — {@code TB_MDM_MIG_RUN}(mdm V23).
 *
 * <p>테이블 대응 하나를 시험(또는 운영) 이관한 기록(설계 §5.3).
 *
 * <p>감사 칸은 {@link CactusAuditEntity} 가 채운다. ID 는 IDENTITY 로 매긴다(불변 규칙 10).
 */
@Entity
@Table(name = "TB_MDM_MIG_RUN")
public class MdmMigRun extends CactusAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "RUN_ID")
    private Long runId;

    @Column(name = "TBL_MAP_ID", nullable = false)
    private Long tblMapId;

    /** {@code TEST}·{@code PROD}. */
    @Column(name = "RUN_ENV", nullable = false)
    private String runEnv;

    /** {@code RUNNING}·{@code OK}·{@code FAIL}. */
    @Column(name = "RUN_STAT", nullable = false)
    private String runStat = "RUNNING";

    @Column(name = "READ_CNT")
    private Long readCnt;

    @Column(name = "WRITE_CNT")
    private Long writeCnt;

    @Column(name = "FAIL_CNT")
    private Long failCnt;

    /** 검증 결과(행 수 일치·키 중복·NULL 비교). */
    @Lob
    @Column(name = "CHECK_JSON")
    private String checkJson;

    @Lob
    @Column(name = "SQL_TEXT")
    private String sqlText;

    @Column(name = "START_DT")
    private LocalDateTime startDt;

    @Column(name = "END_DT")
    private LocalDateTime endDt;

    protected MdmMigRun() {
        // JPA 기본 생성자
    }

    public MdmMigRun(Long tblMapId, String runEnv) {
        this.tblMapId = tblMapId;
        this.runEnv = runEnv;
    }

    public Long getRunId() { return runId; }
    public Long getTblMapId() { return tblMapId; }
    public String getRunEnv() { return runEnv; }
    public String getRunStat() { return runStat; }
    public Long getReadCnt() { return readCnt; }
    public Long getWriteCnt() { return writeCnt; }
    public Long getFailCnt() { return failCnt; }
    public String getCheckJson() { return checkJson; }
    public String getSqlText() { return sqlText; }
    public LocalDateTime getStartDt() { return startDt; }
    public LocalDateTime getEndDt() { return endDt; }

    public void setTblMapId(Long v) { this.tblMapId = v; }
    public void setRunEnv(String v) { this.runEnv = v; }
    public void setRunStat(String v) { this.runStat = v; }
    public void setReadCnt(Long v) { this.readCnt = v; }
    public void setWriteCnt(Long v) { this.writeCnt = v; }
    public void setFailCnt(Long v) { this.failCnt = v; }
    public void setCheckJson(String v) { this.checkJson = v; }
    public void setSqlText(String v) { this.sqlText = v; }
    public void setStartDt(LocalDateTime v) { this.startDt = v; }
    public void setEndDt(LocalDateTime v) { this.endDt = v; }
}
