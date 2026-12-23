package com.dongkuk.dmes.mcm.ai.agent.dto;

/**
 * aiAgentJob 요청 params(설계 2026-12-23-ai-scheduled-tasks §8). 등록자 칸은 없다 — 서비스가 인증된 사용자에서만 얻는다.
 * crontab 식을 받는 칸도 없다 — 반복 종류(repeatTp: ONCE·DAILY·WEEKDAY·WEEKLY·MONTHLY)·요일(days: 「1,3」, 1=월 … 7=일)·일자(dayOfMonth)·
 * 한 번 실행할 날짜(runDate: 「2026-12-24」)·시각(time: 「07:00」)만 받는다.
 * {@code receiversJson} 은 받는 사용자 ID 의 JSON 배열 글자다.
 */
public class AiAgentJobRequest {

    private String jobId;
    private String jobNm;
    private String rptId;
    private String repeatTp;
    private String days;
    private Integer dayOfMonth;
    private String runDate;
    private String time;
    private String receiversJson;
    private String reqTxt;
    private Long ver;
    private String useYn;
    private String runId;
    private String unreadYn;
    private String keyword;
    private String status;
    private String stopYn;
    private Integer limit;

    public String getJobId() { return jobId; }
    public void setJobId(String jobId) { this.jobId = jobId; }
    public String getJobNm() { return jobNm; }
    public void setJobNm(String jobNm) { this.jobNm = jobNm; }
    public String getRptId() { return rptId; }
    public void setRptId(String rptId) { this.rptId = rptId; }
    public String getRepeatTp() { return repeatTp; }
    public void setRepeatTp(String repeatTp) { this.repeatTp = repeatTp; }
    public String getDays() { return days; }
    public void setDays(String days) { this.days = days; }
    public Integer getDayOfMonth() { return dayOfMonth; }
    public void setDayOfMonth(Integer dayOfMonth) { this.dayOfMonth = dayOfMonth; }
    public String getRunDate() { return runDate; }
    public void setRunDate(String runDate) { this.runDate = runDate; }
    public String getTime() { return time; }
    public void setTime(String time) { this.time = time; }
    public String getReceiversJson() { return receiversJson; }
    public void setReceiversJson(String receiversJson) { this.receiversJson = receiversJson; }
    public String getReqTxt() { return reqTxt; }
    public void setReqTxt(String reqTxt) { this.reqTxt = reqTxt; }
    public Long getVer() { return ver; }
    public void setVer(Long ver) { this.ver = ver; }
    public String getUseYn() { return useYn; }
    public void setUseYn(String useYn) { this.useYn = useYn; }
    public String getRunId() { return runId; }
    public void setRunId(String runId) { this.runId = runId; }
    public String getUnreadYn() { return unreadYn; }
    public void setUnreadYn(String unreadYn) { this.unreadYn = unreadYn; }
    public String getKeyword() { return keyword; }
    public void setKeyword(String keyword) { this.keyword = keyword; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getStopYn() { return stopYn; }
    public void setStopYn(String stopYn) { this.stopYn = stopYn; }
    public Integer getLimit() { return limit; }
    public void setLimit(Integer limit) { this.limit = limit; }
}
