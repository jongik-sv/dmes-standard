---
이름: 재고현황(그룹별) 조회(샘플) — IT 담당자 안내
설명: 백엔드 없이 표본 자료를 필터링하는 샘플 화면의 동작과 소스 위치를 설명합니다
찾는 말: [샘플 화면, mock data, m30-mock-data, M303001010, 표본 자료, SampleNotice]
---

# 재고현황(그룹별) 조회(샘플) IT 담당자 안내

이 화면은 샘플입니다. 서버를 호출하지 않고 화면에 포함된 표본 자료만 필터링합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 재고현황(그룹별) 조회 · `mls:lsi/subMatStockGrpInq` · 메뉴 부재료관리(lsi) |
| 현행 화면 | 현행 MES `M303001010` 을 옮긴 샘플 |
| OASIS 서비스 | 없음. 백엔드 호출 없음 |
| BPMN · 서비스 빈 | 없음(`src/backend/mls` 에 이 화면 서비스가 없음) |
| 테이블 | 없음. 표본 자료 `pages/lsi/_data/m30-mock-data.ts` |
| 동작 | 화면 버튼 `search` 하나. 서버 권한 검사 대상이 아님 |
| 줄 번호 기준 | `d0f569e59` |

- 파일 이름 없이 줄 번호만 적은 것은 `page.tsx` 의 줄입니다. 다른 파일의 줄은 파일 이름을 함께 적습니다.

## 업무 목적

- 부재료(도료) 현재고를 위치·부재료코드·배치·LOT 로 묶어 조회하는 화면입니다. 그룹을 누르면 포장ID별 내역을 표시합니다. 이 화면은 그 모양을 미리 보여 주는 샘플입니다.
- 실제 재고 판단에는 사용하지 않습니다. 화면 위에 `SampleNotice` 안내가 항상 표시됩니다.
- 실제 화면으로 전환하려면 `filterGroups` 를 서버 조회로 바꾸고 OASIS 서비스·BPMN·OBJECT 등록을 새로 만들어야 합니다.

## 조회 동작

| 동작 | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| [조회] | `handleSearch` :153 | 화면 상태 | 조건이 모두 비어 있으면 `조회 조건을 하나 이상 입력하세요.` 경고를 표시합니다. 조건이 있으면 조건을 적용하고 선택한 그룹을 해제합니다 |
| 목록 필터링 | `filterGroups` :105 | `M30_STOCK_GROUP_ROWS`(41행) | 위치는 일치 비교. 품목이 `S31`(PCM도료)가 아니면 0건. 포장ID 는 그 그룹의 ID 행 중 하나라도 포함하면 통과. 칼라·LOT·공급업체코드는 포함 비교 |
| 그룹 선택 | `handleGroupClick` :165 | `M30_STOCK_ID_ROWS`(그룹 키 41개, 56행) | `groupKey` 로 아래 표 「ID별 현재고현황」을 채웁니다 |

- 포함 비교는 `includesText`(`_shared/m30-common.tsx` :90)가 담당합니다. 앞뒤 공백을 제거하고 대소문자를 구분하지 않습니다.
- 초기 조건은 품목 = `S31` 입니다(`INITIAL_FILTERS` :48). 그래서 처음부터 [조회]를 실행할 수 있습니다.
- 조건·적용 조건·선택한 그룹은 `useCarryState` 로 유지되어 탭을 옮겨도 그대로 남습니다.

## 데이터

- 표본은 PCM도료 조회 결과의 일부입니다(`m30-mock-data.ts` :3752 주석).
- 그룹 행 키는 `groupKey`, ID 행 키는 `smtlId` 입니다.
- 「불량판정」(`defQty`)이 0보다 크면 `cell-light-pink` 로 표시합니다(:62-65).
- 숨김 열: `smtlLoc`(위치코드)·`smtlSlpCd`(공급업체코드). 공급업체 조건은 이 숨김 코드와 비교합니다.
- 위치 콤보 42개(`m30-mock-data.ts` `M30_LOC_OPTIONS` :115, 마스터코드 SZ0000)와 품목 콤보 25개(`M30_KND_TP_OPTIONS` :11, 마스터코드 SZ0010)도 표본에 고정돼 있습니다.

## 장애 대응

| 증상 | 원인 | 조치 |
|---|---|---|
| `조회 조건을 하나 이상 입력하세요.` | 조건이 모두 비어 있음(`hasCondition` :102) | 조건을 하나 이상 입력 |
| 0건 | 품목이 PCM도료·전체가 아님, 또는 표본에 맞는 행 없음 | 품목을 PCM도료로 두고 조건을 줄임 |
| 숫자가 실제와 다름 | 표본 자료임 | 정상. 실제 화면 개발 전까지 바뀌지 않음 |

- [조회] 버튼은 권한 검사를 받지 않습니다. `PageLayout` 에 `objId` 를 넘기지 않으므로 버튼 권한 검사(`useUserButtonRbac`)가 동작하지 않습니다(`shared/src/layout/PageLayout.tsx` :117).

## 확인 필요

- **BOM 조건**: 입력 칸은 있지만 필터링에 사용하지 않습니다(`page.tsx:227-232` 칸, `filterGroups` :105-124 에 `cclBomNo` 없음). 사용자 도움말에도 「결과를 바꾸지 않습니다」로 적었습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mls/pages/lsi/subMatStockGrpInq/page.tsx` | 조회조건·두 표·필터링 |
| 표본 | `src/frontend/m-mls/pages/lsi/_data/m30-mock-data.ts` | `M30_STOCK_GROUP_ROWS` :3753 · `M30_STOCK_ID_ROWS` :4495 |
| 공통 | `src/frontend/m-mls/pages/lsi/_shared/m30-common.tsx` | `SampleNotice` :36 · `numberColumn` :49 · `includesText` :90 |
| 등록 | `src/frontend/m-mls/tsup.config.ts` · `src/frontend/m-mcm/lib/generated/page-registry.ts` | 빌드 진입점, 포털 화면 키 `lsi/subMatStockGrpInq` |
