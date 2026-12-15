package com.dongkuk.dmes.mcm.widget.ext.dto;

/** widgetExt meetingSummary 요청 — 또박또박 회의 ID. 문자열·숫자 모두 받으려고 Object 로 둔다(OASIS Gson 변환). */
public class WidgetExtMeetingRequest {

    private Object meetingId;

    public WidgetExtMeetingRequest() {}

    public Object getMeetingId() { return meetingId; }
    public void setMeetingId(Object meetingId) { this.meetingId = meetingId; }
}
