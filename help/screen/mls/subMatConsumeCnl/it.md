---
이름: 소모취소처리(샘플) — IT 담당자 안내
설명: 서버 호출 없이 소모실적 표본을 문서로 묶어 취소 검사를 재현한 샘플 화면을 설명합니다
찾는 말: [샘플 화면, mock data, m30-consume-cancel-rules, buildConsumeDocs, validateCancel, M302001090, 취소가능, 불량판정]
---

# 소모취소처리(샘플) IT 담당자 안내

서버 호출 없음(샘플). 소모실적 조회 표본을 소모문서 단위로 묶고, 현행 취소 검사만 적용합니다. [저장]은 확인 후 저장하지 않았다고 안내합니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 소모취소처리 · `mls:lsi/subMatConsumeCnl` · 메뉴 부재료관리(lsi) |
| 현행 화면 | 현행 MES `M302001090` 을 옮긴 샘플 |
| OASIS 서비스 | 없음. 서버 호출 없음(샘플) |
| BPMN · 서비스 빈 · 테이블 | 없음. 표본 `pages/lsi/_data/m30-consumption-demo.ts`(소모실적 조회와 같은 400행) |
| 동작 | 화면 버튼 `search`(조회) · `save`(저장). 버튼 권한 검사 없음(`objId` 미전달) |
| 규칙 | `pages/lsi/_shared/m30-consume-cancel-rules.ts`(시험 `tests/m30-consume-cancel-rules.test.ts`) |
| 줄 번호 기준 | `39940f0b6` |

- 파일 이름 없이 줄 번호만 적은 경우는 `subMatConsumeCnl/page.tsx` 의 줄입니다.

## 업무 목적

- 잘못 보고한 소모를 소모문서 단위로 취소하는 화면의 형태와 검사를 보여 줍니다.
- 위 목록 = 소모문서, 아래 목록 = 누른 문서의 소모실적 줄입니다.
- 소모 보고는 [소모보고](../subMatConsumeRpt/it.md), 실적 조회는 [소모실적 조회](../subMatConsumeInq/it.md) 화면입니다.

## 핵심 규칙

- 문서 묶기: 표본 줄의 `csmDocNo`(`문서번호 - 줄번호`)에서 앞부분으로 묶습니다. 원재료소모 줄은 뺍니다(현행 `CSM_TP != 'G'`) — `m30-consume-cancel-rules.ts` `buildConsumeDocs` :23.
- `취소가능(cnlPrsYn) = 모든 줄이 일반소모`. 아닌 문서는 체크할 수 없습니다(`isCancellable` :107, `isRowSelectable`).
- `불량판정(badJdgYn) = 불량판정·반출완료 줄이 하나라도 있음`. 체크는 되지만 저장 검사에서 거절합니다.
- 저장 검사 순서(`m30-consume-cancel-rules.ts` `validateCancel` :57): 체크 없음 → 불량판정 포함 → 취소 불가 포함.
- 줄의 「현재상태」: 불량 줄이면 불량판정 또는 반출완료, 아니면 재고 − 소모량 > 0 이면 입고완료, 그 외 소모완료.

## 화면 동작

| 동작 | 메서드 | 처리 내용 |
|---|---|---|
| [조회] | `handleSearch` :138 | 전기일 필수·순서 검사 후 조건 적용. 체크·누른 문서를 비움 |
| 문서 필터링 | `filterDocs` :111 | 문서 전기일 기간·처리자ID 포함, 그리고 줄 하나라도 적재위치·칼라코드·포장ID 조건을 만족 |
| 문서 누르기 | `handleMasterClick` :168 | 아래 목록에 그 문서의 줄 표시 |
| [저장] | `handleSave` :152 | `validateCancel` 통과 시 `입력된 정보를 저장하시겠습니까?` 확인 후 샘플 안내 |

## 데이터

- 표본 400행(`M30_CONSUMPTION_DEMO_ROWS`)에서 문서를 만듭니다. 처리 범위는 2026-09-01-2026-11-30 입니다.
- 처리자명은 처리자ID 끝 두 자리로 지은 `작업자NN` 입니다. 실제 이름이 아닙니다.
- 칼라코드는 규격의 `;` 다음 첫 조각입니다(`m30-consume-cancel-rules.ts` `colorFromSpec` :10).
- 조회 기본 기간은 2026-11-24-2026-11-30 입니다(`INITIAL_FILTERS` :46). 현행 기본값은 오늘 하루입니다.

## 장애 대응

| 증상 | 원인 | 조치 |
|---|---|---|
| 체크 칸이 비활성화됨 | `cnlPrsYn = "N"`(일반소모가 아닌 줄 포함) | 정상 |
| `불량판정 또는 반출완료한 품목은 소모취소가 불가능 합니다` | 체크한 문서에 불량 줄 포함 | 그 문서의 체크 해제 |
| 아래 목록이 비어 있음 | 위 목록에서 문서를 누르지 않음 | 문서 행 누르기 |

## 확인 필요

- **불량판정 판별**: 현행은 마스터 진도코드 E-K 로 판별합니다. 샘플은 판정사유·폐기대상·반출소모와 지정 표본 문서(`m30-consume-cancel-rules.ts` `SAMPLE_BAD_JUDGED_DOCS` :13)로 대신합니다.
- **처리자 조건**: 조회조건 이름은 「처리자」이지만 처리자ID(`csmPrsId`)만 검색합니다(`filterDocs` :115).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mls/pages/lsi/subMatConsumeCnl/page.tsx` | 조회·문서/상세 목록·저장 |
| 규칙 | `src/frontend/m-mls/pages/lsi/_shared/m30-consume-cancel-rules.ts` | 문서 묶기·취소 검사 |
| 표본 | `src/frontend/m-mls/pages/lsi/_data/m30-consumption-demo.ts` | 소모실적 400행 |
| 공통 | `src/frontend/m-mls/pages/lsi/_shared/m30-common.tsx` | `SAMPLE_SAVE_MESSAGE` :14 · `inDateRange` :97 |
| 시험 | `src/frontend/m-mls/tests/m30-consume-cancel-rules.test.ts` | 규칙 함수 시험 |
