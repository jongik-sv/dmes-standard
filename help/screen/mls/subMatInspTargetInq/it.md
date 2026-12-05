---
이름: 수입검사대상 조회(샘플) — IT 담당자 안내
설명: 백엔드 없이 표본 자료를 필터링하는 샘플 화면의 동작과 소스 위치입니다
찾는 말: [샘플 화면, mock data, m30-mock-data, M301004020, 검사LOT판정, 성적서출력]
---

# 수입검사대상 조회(샘플) IT 담당자 안내

이 화면은 샘플입니다. 서버를 호출하지 않고 화면에 포함된 표본 자료만 필터링합니다. 저장·판정·출력 기능은 없습니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 수입검사대상 조회 · `mls:lsi/subMatInspTargetInq` · 메뉴 부재료관리(lsi) |
| 현행 화면 | 현행 MES `M301004020` 을 옮긴 샘플 |
| OASIS 서비스 | 없음. 백엔드 호출 없음 |
| BPMN · 서비스 빈 | 없음(`src/backend/mls` 에 이 화면 서비스가 없음) |
| 테이블 | 없음. 표본 자료 `pages/lsi/_data/m30-mock-data.ts` |
| 동작 | 화면 버튼 `search`(조회) · `save`(검사LOT판정) · `print`(성적서출력). 서버 권한 검사 대상이 아님 |
| 줄 번호 기준 | `d0f569e59` |

- 줄 번호만 적은 것은 `page.tsx` 의 줄입니다. 다른 파일의 줄은 파일 이름을 함께 적습니다.

## 업무 목적

- 입고한 부재료의 수입검사 진행 상태(검사 전·판정 전·판정 완료)와 합부 결과를 조회하는 화면의 형태를 미리 확인하기 위한 샘플입니다.
- 실제 업무 판단에는 사용하지 않습니다. 화면 상단에 `SampleNotice` 안내가 항상 표시됩니다.
- [검사LOT판정]·[성적서출력]은 `샘플 화면입니다. 이 버튼은 실제로 처리하지 않습니다.` 알림만 표시합니다(`notImplemented` :188).

## 조회 동작

| 동작 | 메서드 | 조회 대상 | 처리 내용 |
|---|---|---|---|
| [조회] | `handleSearch` :176 | 화면 상태 | 시작일 > 종료일이면 `시작일이 종료일보다 늦을 수 없습니다.` 경고. 그렇지 않으면 조건을 적용하고 행 선택을 해제합니다 |
| 목록 필터링 | `filterRows` :138 | `M30_INSPECTION_ROWS`(60행) | 아래 조건을 모두 만족하는 행만 남김 |
| 행 클릭 | `handleRowClick` :193 | 화면 상태 | 선택한 행(`rowId`)을 표시하고 [성적서출력]을 활성화합니다 |

필터링 조건은 다음과 같습니다.

- 검색조건(`matchesSearchTp` :129): 검사대상 = 검사일자 없음, 판정대상 = 검사일자 있고 판정 `Y` 아님, 판정완료 = 판정 `Y`
- 판정결과: 합부 이름(`smtlInsRltNm`)과 일치
- 검사품목: 콤보 코드를 이름으로 변환해 `smtlKndTpNm` 과 비교
- 의뢰일자: `inDateRange`(`_shared/m30-common.tsx` :97). 날짜 앞 10자로 비교
- 공급처·검사LOT·규격·칼라코드: `includesText`(`_shared/m30-common.tsx` :90) 로 부분 일치 비교(대소문자 무시)
- 의뢰일자 초기값은 2026-11-01-2026-11-24 입니다(`INITIAL_FILTERS` :50).

## 데이터

- 표본은 의뢰일 2026-11-01-2026-11-24 조회 결과의 일부입니다(`m30-mock-data.ts` :5868 주석).
- 합부가 `불합격` 인 행은 `ag-row-error` 행 색입니다(`rejectedRowClass` :125). 합부 배지 색은 합격·불합격·특채로 구분합니다.
- 숨김 열: 검사의뢰순번·판정건수·공급업체코드.

## 장애 대응

| 증상 | 원인 | 조치 |
|---|---|---|
| `시작일이 종료일보다 늦을 수 없습니다.` | 기간의 앞뒤가 바뀜 | 날짜를 수정 |
| 「판정대상」이 0건 | 표본에 검사 후 판정 전인 행이 없을 수 있음 | 정상. 표본 한계 |
| [검사LOT판정]을 눌러도 변화 없음 | 샘플 버튼 | 정상. 실제 처리 없음 |

- 버튼은 권한 제어를 받지 않습니다. `PageLayout` 에 `objId` 를 전달하지 않습니다(`shared/src/layout/PageLayout.tsx` :117).

## 확인 필요

- **칼라코드 조건**: 칼라 칸이 아니라 「규격」(`smtlSpc`)에서 검색합니다(`page.tsx:149`). 사용자 도움말도 현재 동작대로 작성했습니다. 실제 화면에서는 칼라 칸으로 변경해야 합니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mls/pages/lsi/subMatInspTargetInq/page.tsx` | 조회조건·목록·필터링 |
| 표본 | `src/frontend/m-mls/pages/lsi/_data/m30-mock-data.ts` | `M30_INSPECTION_ROWS` :5869 · `M30_KND_TP_OPTIONS` :11 |
| 공통 | `src/frontend/m-mls/pages/lsi/_shared/m30-common.tsx` | `SAMPLE_ACTION_MESSAGE` :10 · `SampleNotice` :36 · `ToneBadge` :72 |
| 등록 | `src/frontend/m-mls/tsup.config.ts` · `src/frontend/m-mcm/lib/generated/page-registry.ts` | 빌드 진입점, 포털 화면 키 |
