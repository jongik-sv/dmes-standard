---
이름: 화면 사용 통계 집계 방식·조회 동작
설명: 사용 기록 수집, 일별 집계, 탭별 조회 규칙과 소스 위치를 설명합니다
찾는 말: [화면 사용 기록, TB_MCM_SEC_SCREEN_USAGE_LOG, TB_MCM_SEC_SCREEN_USAGE_DAY, 일별 집계, screenUsageRollup, screenUsage/record, 미사용 화면 판정, 이용 이력 31일, 10000건, 열람 계산]
---

# 화면 사용 통계 IT 담당자 안내

화면 사용 통계가 사용하는 기록의 수집·집계 방식과 탭별 조회 규칙을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 조회 전용 화면입니다. 이 화면이 저장하는 테이블은 없습니다.
- 기록은 포털이 모든 사용자에게서 수집하고(`screenUsage/record`), 예약 작업이 매일 일별로 집계합니다.

| 항목 | 내용 |
|---|---|
| 화면 | 화면 사용 통계 · `mcm:csa/screenUsageStat` · 메뉴 시스템관리(csa) |
| OASIS 서비스 | `/api/mcm/oasis/screenUsageStat/{action}` |
| 동작 | `overview` · `byScreen` · `byDept` · `byUser` · `unused` · `history`(탭마다 하나). 화면 버튼 키 `search`([조회]) · `export`([엑셀], 서버 호출 없음) |
| BPMN | `src/backend/mcm/api/src/main/resources/services/csa/screenUsageStat.bpmn` |
| 서비스 빈 | `screenUsageStatService` → `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/screenusage/service/ScreenUsageStatService.java`(퍼사드, 탭별 `ScreenUsage*Query` 에 위임) |
| 조회 테이블 | `TB_MCM_SEC_SCREEN_USAGE_DAY`(일별 집계) · `TB_MCM_SEC_SCREEN_USAGE_LOG`(원본 구간) · 이름용 `TB_MCM_SEC_USER` · MDM 마스터코드 `DEPT`(부서 이름, 없으면 코드) · 메뉴용 `TB_MCM_SEC_MENU` · `TB_MCM_SEC_MENU_FLD` · `TB_MCM_SEC_OBJ` |
| 줄 번호 기준 | `d0f569e59` |

## 업무 목적

- 어느 화면을 누가 얼마나 사용하는지 확인합니다. 사용하지 않는 화면을 찾아 메뉴 정리의 근거로 사용합니다.
- 메뉴 숨김·이동은 메뉴 관리가, 시스템 오류는 로그 보기가 담당합니다.

| 탭 | action | 쓰는 때 |
|---|---|---|
| 개요 | `overview` | 합계, 일별 추이, 많이 연 화면 10개, 미사용 화면 수 |
| 화면별 | `byScreen` | 화면별 열람·이용자·이용 시간 |
| 부서별 | `byDept` | 부서별 합계. 아래 표는 `byScreen` 에 `deptCd` 를 추가해 호출합니다 |
| 사용자별 | `byUser` | 사용자별 합계 |
| 미사용 화면 | `unused` | 최근 N일 기록이 없는 화면 |
| 이용 이력 | `history` | 원본 구간을 한 줄씩 표시 |

## 핵심 규칙

```text
열람 수(OPEN_CNT) = START_KIND 가 OPEN 인 구간 수   (RESUME·SWITCH 는 세지 않음, SEG_CNT 에만 듦)
이용 시간 = DURATION_MS 합
평균 이용 시간 = 이용 시간 / 열람 수   (열람 0 이면 null)
조회 합계 = DAY 표 [시작일, min(종료일, DAY 최대 일자)] + 원본 [DAY 최대 일자 + 1, 종료일]
미사용 = 표시 메뉴(MENU_VIEW_YN=Y ∧ USE_TP=Y) 중 마지막 이용일 < 오늘 − (N − 1)
```

- 두 구간이 겹치지 않으므로 이중 집계가 없습니다. 오늘 기록과 02:00 집계 전의 어제 기록도 원본에서 합산합니다(`split` ScreenUsageStatSupport.java:134).
- 자정을 넘긴 구간은 시작 일자에 집계합니다. 부서가 없으면 `-`(화면 `(부서 없음)`)입니다(`ScreenUsageAggregator`).
- 부서는 기록 시점의 부서 스냅숏입니다. 부서를 옮겨도 이전 기록은 바뀌지 않습니다.
- 사용자별 탭의 부서는 기간 안 마지막 이용일의 부서입니다. 그날 부서가 둘 이상이면 원본에서 가장 늦게 시작한 구간의 부서로 정합니다(`lastSegmentDept` ScreenUsageByUserQuery.java:68).
- 부서·사용자·화면 조건은 완전 일치로 비교합니다. 화면 ID 는 내 메뉴 `componentPath` 와 같은 규칙(OBJECT `FORM_URL`, 없으면 `PARENT_MENU_ID/OBJECT_ID`)으로 만듭니다(`ScreenMenuCatalog.load`).
- 메뉴에 없는 화면은 `(메뉴 없음)` 으로 표시합니다.

## 처리 흐름

```mermaid
flowchart LR
  A["포털 화면 사용<br/>usage-sender"] -->|screenUsage/record| L["TB_MCM_SEC_SCREEN_USAGE_LOG<br/>원본 1년 보관"]
  L -->|매일 02:00<br/>mcm.screenUsageRollup| D["TB_MCM_SEC_SCREEN_USAGE_DAY<br/>일자·화면·사용자·부서"]
  D --> S["screenUsageStat<br/>탭 조회"]
  L -->|미집계 일자·이력| S
```

## 조회 동작

| action | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| `overview` | `ScreenUsageOverviewQuery.overview` :43 | DAY, LOG, 메뉴 | 합계·이용자 수(사용자 집합), 일별 추이(기록 없는 날은 0), 많이 연 화면, 미사용 수(`unusedDays`) |
| `byScreen` | `ScreenUsageByScreenQuery.byScreen` :27 | DAY, LOG, 메뉴 | 화면별 합계 |
| `byDept` | `ScreenUsageByDeptQuery.byDept` :28 | DAY, LOG, 부서 | 부서별 합계와 최다 이용 화면(열람 → 시간 → 화면 ID 순) |
| `byUser` | `ScreenUsageByUserQuery.byUser` :38 | DAY, LOG, 사용자 | 사용자별 합계 |
| `unused` | `ScreenUsageUnusedQuery.unused` :25 | 메뉴, DAY, LOG | 기간 조건은 무시합니다. 정렬 = 메뉴 경로 → 화면 ID |
| `history` | `ScreenUsageHistoryQuery.history` :49 | LOG | 최신순 최대 10,000행. 시작·종료일 포함 31일까지 |

- 모든 action 에서 `fromDt`·`toDt`(yyyyMMdd)는 필수입니다. 값이 없거나 앞뒤가 바뀌면 거절합니다(`Range.of` ScreenUsageStatSupport.java:262).
- [조회]를 누르면 화면은 현재 탭만 호출합니다. 탭을 바꾸면 마지막 [조회] 조건으로 그 탭을 호출합니다. 조건이 같으면 다시 호출하지 않습니다(`statQueryKey` api.ts:113).
- 화면 검사: 시작·종료일 필수, 시작일 ≤ 종료일, 미사용 기준 1-3650(개요·미사용 탭만), 이용 이력 31일(`checkFilters` format.ts:105 · `checkHistoryPeriod` :121).
- [엑셀]은 화면에 표시된 행만 내보냅니다. 서버를 호출하지 않습니다.

## 데이터

### TB_MCM_SEC_SCREEN_USAGE_LOG(원본)

| 컬럼 | DB 길이 | 사용처 |
|---|---|---|
| `USAGE_ID` PK | 36 | |
| `USER_ID` · `DEPT_CD` | 50 · 10 | 사용자, 기록 시점의 부서 스냅숏 |
| `PAGE_ID` | 200 | 화면 ID |
| `START_KIND` | 10 | OPEN·RESUME(옛 SWITCH). OPEN 만 열람(계산) |
| `STARTED_AT` · `ENDED_AT` · `DURATION_MS` | timestamp · number | 집계 일자, 이용 시간(계산) |
| `CLIENT_SEG_ID` | 36 | 사용자별 중복 제거 |
| `CLIENT_IP` · `RECEIVED_AT` | 45 · timestamp | 이력 탭 IP |

### TB_MCM_SEC_SCREEN_USAGE_DAY(일별 집계)

- 키: `USAGE_DT`(char 8) · `PAGE_ID` · `USER_ID` · `DEPT_CD`(부서 없음 `-`).
- 값: `OPEN_CNT` · `SEG_CNT` · `DURATION_MS`.
- 길이 근거: `V1__baseline.sql`, `screenusage/entity/ScreenUsageLog.java` · `ScreenUsageDay.java`.

## 런타임

1. 포털이 화면 사용 구간을 모아 `screenUsage/record` 로 전송합니다(`shared/src/portal-shell/usage-sender.ts`). 이 서비스는 로그인 여부만 확인합니다(AUTH_ONLY, `proxy.ts` · `EndpointPermissionFilter`).
2. 서버는 사용자·부서·IP 를 인증 정보로 채웁니다. 요청당 100건까지 받습니다. 다음 구간은 버립니다(`ScreenUsageService.record` :79).
   - 1초 미만 또는 24시간 초과
   - 30일 넘게 지난 구간
   - 5분 넘게 미래인 구간
3. 예약 작업 `mcm.screenUsageRollup`(매일 02:00, `JobServerConfig.java`)이 DAY 최대 일자 2일 전부터 어제까지를 일자 단위로 삭제하고 다시 추가합니다. 이어서 365일 지난 원본을 삭제합니다(`ScreenUsageRollup.rollup` :58).
4. 집계는 일자 단위로 멱등입니다. 서버 여러 대가 동시에 실행하면 늦은 쪽이 PK 위반 경고를 기록하고 멈춥니다. 정상 동작입니다(코드 주석).

## 장애 대응

| 증상 | 볼 곳 |
|---|---|
| 오늘·어제 숫자가 0 | `record` 가 들어오는지 LOG 의 `RECEIVED_AT` 을 확인하세요 |
| 며칠 전부터 집계가 멈춤 | 예약 작업 `mcm.screenUsageRollup` 실행 이력을 확인하세요. 집계가 멈춰도 조회는 미집계 일자를 원본에서 합산하므로 숫자는 맞습니다. 원본 구간이 길어질 뿐입니다 |
| 1년 넘은 이력이 없음 | 원본은 365일 뒤 삭제합니다. 이력 탭은 원본만 조회합니다 |
| 미사용 화면에 없어야 할 화면이 나옴 | 화면 ID 규칙(FORM_URL)과 LOG 의 `PAGE_ID` 가 같은지 확인하세요 |
| 탭 조회가 403 | 아래 권한 |

- 권한: [조회] 버튼 키는 `search` 지만 실제 서버 호출은 탭 action 입니다. 탭을 사용하려면 퍼미션에 그 탭 action 도 있어야 합니다(`scripts/perm/rest-supplement.json`).
- 서버 거절 문구: `fromDt 는 필수입니다.` · `조회 시작일(fromDt)이 종료일(toDt)보다 늦습니다.` · `이용 이력은 시작·종료일 포함 31일까지 조회할 수 있습니다.`

## 확인 필요

소스를 확인하며 찾은 불일치입니다. 수정하지 않고 기록만 합니다.

- **미사용 기준 일수 범위**: 화면은 1-3650 정수만 받습니다(`format.ts:96-102`). 서버는 값이 비었거나 0 이하면 별도 오류 없이 90 으로 바꾸고, 상한은 확인하지 않습니다(`ScreenUsageStatSupport.java:102-105`).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/csa/screenUsageStat/page.tsx` | 조회조건·탭·엑셀 |
| 화면 | `…/screenUsageStat/api.ts` · `format.ts` · `types.ts` | 호출, 검사, 기본값(30일 전-오늘) |
| 화면 | `…/screenUsageStat/tabs/*` | 탭별 조회·열·엑셀 대상 |
| 서비스 | `src/backend/mcm/api/src/main/resources/services/csa/screenUsageStat.bpmn` | action 분기 |
| 서비스 | `src/backend/mcm-core/…/screenusage/service/ScreenUsageStatService.java` · `ScreenUsage*Query.java` | 탭 조회 |
| 서비스 | `…/screenusage/service/ScreenUsageStatSupport.java` · `ScreenUsageAggregator.java` · `ScreenMenuCatalog.java` | 구간 나누기, 합산, 메뉴·미사용 판정 |
| 수집·집계 | `…/screenusage/service/ScreenUsageService.java` · `ScreenUsageRollup.java` · `…/job/server/JobServerConfig.java` | 기록 수신, 일별 집계·보관 |
| 시험 | `mcm-core/src/test/…/screenusage/**` (`ScreenUsageStatServiceTest` · `*QueryJpaTest` · `ScreenUsageAggregatorTest`) | 조회·집계 규칙 |
