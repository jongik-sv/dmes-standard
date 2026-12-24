package com.dongkuk.dmes.mcm.ai.agent.dto;

/**
 * aiAgentJob 요청 params(설계 2026-12-23-ai-scheduled-tasks §8). 담당자 칸은 없다 — 서비스가 인증된 사용자에서만 얻는다.
 * 일정은 반복 종류(repeatTp: ONCE·DAILY·WEEKDAY·WEEKLY·MONTHLY·CRON)·요일(days: 「1,3」, 1=월 … 7=일)·일자(dayOfMonth)·
 * 한 번 실행할 날짜(runDate: 「2026-12-24」)·시각(time: 「07:00」)이고, crontab 식(cronExpr)은 CRON 일 때만 쓴다.
 * {@code receiversJson} 은 받는 사용자 ID 의 JSON 배열 글자다.
 */
public class AiAgentJobRequest {

    private String jobId;
    private String jobNm;
    private String keepYn;
    private String ownerUsrId;
    private String rptId;
    private String repeatTp;
    private String days;
    private Integer dayOfMonth;
    private String runDate;
    private String time;
    private String cronExpr;
    private String receiversJson;
    private String reqTxt;
    /** AI 가 구성하는 보고서(rptId=AI_DOC)의 기본 프롬프트·추가 프롬프트·구성(JSON 글자). pageId 는 draft 때 열려 있던 화면. */
    private String promptTxt;
    private String addPromptTxt;
    private String planJson;
    private String pageId;
    private Long ver;
    private String useYn;
    private String runId;
    private String unreadYn;
    /** Y 면 읽지 않은 결과와 읽은 지 1시간이 안 된 결과만(포털 알림·홈 위젯). */
    private String recentYn;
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
    public String getCronExpr() { return cronExpr; }
    public void setCronExpr(String cronExpr) { this.cronExpr = cronExpr; }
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
    public String getPromptTxt() { return promptTxt; }
    public void setPromptTxt(String promptTxt) { this.promptTxt = promptTxt; }
    public String getAddPromptTxt() { return addPromptTxt; }
    public void setAddPromptTxt(String addPromptTxt) { this.addPromptTxt = addPromptTxt; }
    public String getPlanJson() { return planJson; }
    public void setPlanJson(String planJson) { this.planJson = planJson; }
    public String getPageId() { return pageId; }
    public void setPageId(String pageId) { this.pageId = pageId; }
    public String getKeepYn() { return keepYn; }
    public void setKeepYn(String keepYn) { this.keepYn = keepYn; }
    public String getOwnerUsrId() { return ownerUsrId; }
    public void setOwnerUsrId(String ownerUsrId) { this.ownerUsrId = ownerUsrId; }
    public Long getVer() { return ver; }
    public void setVer(Long ver) { this.ver = ver; }
    public String getUseYn() { return useYn; }
    public void setUseYn(String useYn) { this.useYn = useYn; }
    public String getRunId() { return runId; }
    public void setRunId(String runId) { this.runId = runId; }
    public String getUnreadYn() { return unreadYn; }
    public void setUnreadYn(String unreadYn) { this.unreadYn = unreadYn; }
    public String getRecentYn() { return recentYn; }
    public void setRecentYn(String recentYn) { this.recentYn = recentYn; }
    public String getKeyword() { return keyword; }
    public void setKeyword(String keyword) { this.keyword = keyword; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getStopYn() { return stopYn; }
    public void setStopYn(String stopYn) { this.stopYn = stopYn; }
    public Integer getLimit() { return limit; }
    public void setLimit(Integer limit) { this.limit = limit; }
}
