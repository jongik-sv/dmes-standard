---
이름: 최근 회의 위젯 — IT 담당자 안내
설명: 또박또박 대리 호출, 설정, 시험판 한계와 사용자별 전환 할 일을 설명합니다
찾는 말: [widgetExt, meetings, meetingSummary, MeetingService, WIDGET_MEETING_TOKEN, 또박또박, 협업자]
---

# 최근 회의 위젯 — IT 담당자 안내

홈 위젯 `home.meeting` 이 또박또박 회의 API 를 mcm 서버를 거쳐 호출하는 구조와 운영 설정을 설명합니다.

## 시스템 개요

| 항목 | 값 |
|---|---|
| 위젯 | `home.meeting` (`widgets/home/meeting/`), 코드 위젯·한 칸만(`multiple: false`) |
| OASIS 서비스 | `POST /api/mcm/oasis/widgetExt/meetings`, `…/widgetExt/meetingSummary` |
| 권한 | 로그인만 확인(AUTH_ONLY). `widgetExt` 접두가 BFF `proxy.ts`·`EndpointPermissionFilter` 에 이미 열려 있습니다 |
| BPMN | `mcm/api/.../services/roleManagement/widgetExt.bpmn` 의 `meetings`·`meetingSummary` 분기 |
| 서비스 빈 | `widgetMeetingService` → mcm-core `widget/ext/MeetingService.java` |
| 외부 호출 | `MeetingHttp.java` — 또박또박 `GET /api/ext/v1/meetings`, `/meetings/{id}/summary` |
| DB | 사용하지 않습니다 |
| 기준 커밋 | 41232bba2 다음 작업 브랜치 `jongik-sv/meeting-widget` |

## 시험판 한계와 바꿀 방향

지금 판은 **①안(시험판)** 입니다. 서버 설정의 공용 토큰 하나로 정해 둔 프로젝트의 회의를 모든 로그인 사용자에게 똑같이 표시합니다.

원래 안은 **②안** 입니다. 사용자마다 자기 회의를 보고, 또박또박에서 그 회의의 **협업자로 등록된 사용자만** 그 회의를 봅니다. ②안으로 바꿀 때 할 일:

1. 공용 토큰과 프로젝트 고정(`project-id`)을 없앱니다.
2. 로그인 사용자를 또박또박 사용자와 맞추는 방법을 정합니다. 사용자별 토큰 등록, 또는 또박또박이 사번으로 협업자 회의를 반환하는 API 중 하나입니다.
3. `MeetingService` 의 목록·요약 캐시를 사용자별로 나눕니다(지금은 모두 같은 목록이라 하나만 유지합니다).
4. 요약 허용 판정을 「공용 목록에 있음」에서 「그 사용자가 협업자」로 바꿉니다.
5. 화면 저장소(`meeting-store.ts`)는 로그인 사용자가 바뀔 때 비우게 합니다.

같은 TODO 가 `MeetingService`·`WidgetExtProperties.Meeting`·`widget.meta.ts`·`widget.tsx`·`application.yml` 주석에 있습니다.

## 핵심 규칙

- 토큰은 서버에만 둡니다. 화면은 회의 번호만 보냅니다.
- 요약은 **현재 목록에 있는 회의만** 반환합니다. 다른 프로젝트나 개인 회의 번호를 보내면 `notFound` 를 반환하고 또박또박을 호출하지 않습니다(`findInList`).
- 요약의 근거 표시(`⟦t:…/s:…⟧`)는 삭제하고 표시합니다(`stripCitations`).
- 목록·요약은 `cache-sec`(기본 120초) 동안 메모리에 유지합니다. 또박또박 호출이 실패하면 직전 값에 `stale` 을 붙여 반환하고, 직전 값이 없으면 `unavailable` 을 반환합니다.
- 설정(주소·토큰·프로젝트)이 하나라도 비면 `disabled` 를 반환하고 외부 호출을 하지 않습니다.

## 조회 동작

| action | 메서드 | 하는 일 |
|---|---|---|
| `meetings` | `meetings` :99 | 프로젝트의 최근 회의 `limit` 건. 응답 `{list:[{id,title,status,createdAt}]}` |
| `meetingSummary` | `meetingSummary` :122 | 목록에 있는 회의의 요약 마크다운. 응답 `{id,title,summaryType,markdown}` + `empty`·`notFound` |

## 설정

`application.yml` 의 `dmes.widget.ext.meeting`. 값은 환경변수로 넣습니다.

| 환경변수 | 뜻 |
|---|---|
| `WIDGET_MEETING_BASE_URL` | 또박또박 주소(https) |
| `WIDGET_MEETING_TOKEN` | 또박또박 API 토큰. 로그에는 「설정됨」만 기록합니다 |
| `WIDGET_MEETING_PROJECT_ID` | 보여 줄 프로젝트 ID |
| `WIDGET_MEETING_CERT_SHA256` | 자체 서명 인증서의 SHA-256 지문. 값이 있으면 이 인증서만 신뢰하고 주소 이름 검사는 건너뜁니다 |
| `WIDGET_MEETING_LIMIT` | 목록 건수(기본 20, 최대 50) |

- 사내 또박또박 서버는 자체 서명 인증서를 사용합니다. 지문을 넣지 않으면 JVM 기본 검사에서 연결이 거절됩니다.
- 인증서를 바꾸면 지문도 같이 바꿔야 합니다.

## 장애 대응

| 증상 | 원인 | 할 일 |
|---|---|---|
| 「회의 서버 연결이 설정되지 않았습니다」 | 주소·토큰·프로젝트 중 빈 값 | 환경변수 확인 뒤 mcm 재기동 |
| 「회의 서버에 연결하지 못했습니다」 | 망·인증서·토큰 오류 | mcm 로그 `[widgetExt] 회의 목록을 받지 못했다` 의 HTTP 코드 확인. 401 = 토큰 만료·폐기, `SSLHandshakeException` = 지문 불일치 |
| 목록이 비어 있음 | 프로젝트에 회의가 없음 | `WIDGET_MEETING_PROJECT_ID` 확인 |

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 위젯 | `src/frontend/m-mcm/widgets/home/meeting/widget.tsx`·`MeetingCard.tsx` | 목록·요약 화면 |
| 위젯 상태 | `…/meeting/meeting-store.ts` (`reloadMeetings` :28, `loadSummary` :46) | 목록·요약 받기, 늦은 응답 버림 |
| 위젯 호출 | `…/meeting/api.ts` | OASIS 호출·응답 해석 |
| 서비스 | `src/backend/mcm-core/.../widget/ext/MeetingService.java` | 캐시·허용 판정·근거 표시 삭제 |
| 외부 호출 | `…/widget/ext/MeetingHttp.java` (`get` :48, 지문 확인 :100) | 토큰 헤더·인증서 지문 확인 |
| 설정 | `…/widget/ext/WidgetExtProperties.java` (`Meeting`) | 설정 값 |
| 시험 | `MeetingServiceTest.java`, `meeting-widget.test.ts` | 서비스·화면 시험 |
