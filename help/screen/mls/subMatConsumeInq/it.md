---
이름: 소모실적 조회(샘플) — IT 담당자 안내
설명: 백엔드 없이 표본 자료를 거르는 샘플 화면의 동작과 소스 위치를 설명합니다
찾는 말: [샘플 화면, mock data, m30-consumption-demo, M302001010, 판정사유 저장, 총 금액]
---

# 소모실적 조회(샘플) IT 담당자 안내

이 화면은 샘플입니다. 서버를 부르지 않고 화면 안에 넣은 표본 자료만 거릅니다. [저장]은 저장하지 않습니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 소모실적 조회 · `mls:lsi/subMatConsumeInq` · 메뉴 부재료관리(lsi) |
| 현행 화면 | 현행 MES `M302001010` 을 옮긴 샘플 |
| OASIS 서비스 | 없음. 백엔드 호출 없음 |
| BPMN · 서비스 빈 | 없음(`src/backend/mls` 에 이 화면 서비스가 없음) |
| 테이블 | 없음. 표본 자료 `pages/lsi/_data/m30-consumption-demo.ts` |
| 동작 | 화면 단추 `search`(조회) · `save`(저장). 서버 권한 검사 대상이 아님 |
| 줄 번호 기준 | `d0f569e59` |

- 줄 번호만 적은 것은 `page.tsx` 의 줄입니다. 다른 파일의 줄은 파일 이름을 함께 적습니다.

## 업무 목적

- 부재료 소모 실적(문서번호·소모량·폐기·판정 사유)을 보는 화면의 모양을 미리 보입니다.
- 「판정사유」·「A급잔량발생사유」 두 열만 고칠 수 있게 그려 저장 흐름의 모양을 보입니다. 실제로 저장하지 않습니다.
- AI 채팅창 시험(`AiPanelServiceTest.java` :130)이 이 화면 키를 예로 씁니다.

## 조회 동작

| 동작 | 메서드 | 읽는 곳 | 하는 일 |
|---|---|---|---|
| [조회] | `handleSearch` :218 | 화면 상태 | 처리일이 비면 `처리일을 입력하세요.`, 거꾸로면 `시작일이 종료일보다 늦을 수 없습니다.` 경고. 아니면 조건을 적용 |
| 목록 거르기 | `filterRows` :151 | `M30_CONSUMPTION_DEMO_ROWS`(400행) | 아래 조건을 모두 만족하는 행 |
| 합계 | `totals` :199 · `pinnedBottomRows` :207 | 거른 행 | 총 수량 = 소모량 합. 총 금액 = 행마다 단가 × 소모량을 더해 반올림. 맨 아래 고정 줄에 건수·소모량 합 |
| 셀 고침 | `handleCellChange` :238 | 화면 상태 | 고친 값을 `edits`(문서번호 키)에 담아 목록에 덮어 보입니다 |
| [저장] | `handleSave` :234 | 없음 | `샘플 화면이라 저장하지 않았습니다.` 알림만. `edits` 를 비우지 않습니다 |

거르기 조건입니다.

- 처리일: `inDateRange` 로 「소모전기일」(`csmPstDd`) 비교
- 품목구분·적재위치·소모구분: 콤보 코드를 이름으로 바꿔 같음 비교(`labelOf` :64)
- 포장ID·자재코드·칼라코드: `includesText` 들어 있음 비교(대소문자 무시)
- 처음 처리일은 표본 원 조회 기간 2026-11-23-2026-11-24 입니다(`M30_CONSUMPTION_TOTAL`).

## 데이터

- 400행 = 현행 표본 60행(`M30_CONSUMPTION_ROWS`) + 규칙으로 지어낸 340행(2026-09-01-2026-11-30)입니다(`m30-consumption-demo.ts` 맨 위 주석). 지어낸 행은 늘 같은 값입니다.
- 처음 기간(11-23-11-24)에는 그 기간 행만 보입니다. 9-11월 행을 보려면 처리일을 넓힙니다.
- 고칠 수 있는 열: `badJdgCmt`(판정사유)·`badRmnCmt`(A급잔량발생사유). 합계 줄은 고칠 수 없습니다(`notTotalRow` :69).
- `acceptScreenApply` 가 켜져 있어 AI 채팅창이 이 표에 값을 넣을 수 있습니다(:364).
- 소모구분 배지 색: 일반·원재료 = 정보, 폐기 = 위험, 반출·반품·조정 = 주의.

## 장애 대응

| 증상 | 원인 | 할 일 |
|---|---|---|
| `처리일을 입력하세요.` | 처리일 한쪽이 빔 | 두 날짜 모두 입력 |
| `시작일이 종료일보다 늦을 수 없습니다.` | 기간이 거꾸로임 | 날짜를 바로잡음 |
| 고친 사유가 저장 뒤 DB 에 없음 | 샘플이라 저장하지 않음 | 정상 |
| [저장]이 꺼져 있음 | 고친 셀이 없음(`edits` 빔, :281) | 사유 열을 고치면 켜짐 |

- 단추는 권한으로 막히지 않습니다. `PageLayout` 에 `objId` 를 넘기지 않습니다(`shared/src/layout/PageLayout.tsx` :117).

## 확인 필요

- **칼라코드 조건**: 칼라 칸이 아니라 「규격」(`smtlSpc`)에서 찾습니다(`page.tsx:163`). 실제 화면에서는 칼라 칸으로 바꿔야 합니다.
- **저장 뒤 고친 값**: [저장] 뒤에도 `edits` 가 남아 [저장]이 계속 켜져 있습니다(`handleSave` :234-236). 샘플이라 그대로 둡니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mls/pages/lsi/subMatConsumeInq/page.tsx` | 조회조건·목록·합계·셀 고침 |
| 표본 | `src/frontend/m-mls/pages/lsi/_data/m30-consumption-demo.ts` | 400행 만들기(`extraRow`) |
| 표본 | `src/frontend/m-mls/pages/lsi/_data/m30-mock-data.ts` | `M30_CONSUMPTION_ROWS` :7501 · `M30_CONSUMPTION_TOTAL` :10145 · `M30_CSM_TP_OPTIONS` :287 |
| 공통 | `src/frontend/m-mls/pages/lsi/_shared/m30-common.tsx` | `SAMPLE_SAVE_MESSAGE` :14 · `inDateRange` :97 |
| 시험 | `src/backend/mcm-core/src/test/java/com/dongkuk/dmes/mcm/ai/panel/service/AiPanelServiceTest.java` | AI 채팅창 시험의 화면 키 예 |
