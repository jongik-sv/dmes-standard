---
이름: 소모보고(샘플) — IT 담당자 안내
설명: 서버 호출 없이 소모 검사 규칙만 재현한 샘플 화면의 동작과 소스 위치를 설명합니다
찾는 말: [샘플 화면, mock data, m30-consume-rules, m30-consume-report-demo, M302001050, validateCheckedRow, findEarlierStock, 특채판정, QR 소모]
---

# 소모보고(샘플) IT 담당자 안내

서버 호출 없음(샘플). 화면에 포함된 표본 재고에 현행 검사 규칙만 적용하고, [저장]·[특채판정]·QR [저장]은 확인 후 저장하지 않았다고 안내합니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 소모보고 · `mls:lsi/subMatConsumeRpt` · 메뉴 부재료관리(lsi) |
| 현행 화면 | 현행 MES `M302001050`(+ QR 팝업 `M302001050pop01`)을 옮긴 샘플 |
| OASIS 서비스 | 없음. 서버 호출 없음(샘플) |
| BPMN · 서비스 빈 · 테이블 | 없음. 표본 `pages/lsi/_data/m30-consume-report-demo.ts` |
| 동작 | 화면 버튼 `search`(조회) · `save`(저장) · [바코드 소모] · [특채판정]. `PageLayout` 에 `objId` 를 전달하지 않아 버튼 권한 검사를 하지 않음 |
| 검사 규칙 | `pages/lsi/_shared/m30-consume-rules.ts`(순수 함수, 시험 `tests/m30-consume-rules.test.ts`) |
| 줄 번호 기준 | `39940f0b6` |

- 파일 이름 없이 줄 번호만 적은 경우는 `subMatConsumeRpt/page.tsx` 의 줄입니다.

## 업무 목적

- 적재위치·품목으로 소모 대상 재고를 조회하고, 행마다 소모처리량을 입력해 소모를 보고하는 화면의 형태와 검사 흐름을 보여 줍니다.
- 현행 검사(라인 제한, 창고 소모 불가, 선입선출, 수입검사 불합격, 도금 제품구분)의 조건과 문구를 그대로 옮겼습니다.
- 보고한 소모의 조회는 [소모실적 조회](../subMatConsumeInq/it.md), 취소는 [소모취소처리](../subMatConsumeCnl/it.md) 화면입니다.

## 핵심 규칙

- 체크 검사: 행을 체크할 때 `validateCheckedRow`(`m30-consume-rules.ts` :55)를 실행하고, 통과한 행만 체크로 남깁니다(`handleRowSelect` :242). 체크한 행은 `locked = "Y"` 로 편집을 잠급니다(`unlocked` :93).
- 저장 검사: `validateCheckedRow` + `validateBeforeSave`(`m30-consume-rules.ts` :81, 포장재 코스트센터·수입검사 불합격)를 다시 실행합니다(`confirmSave` :261).
- 도금 소모처리량: `소모처리량 = 소모개수 × 평균중량`(`handleCellChange` :224). 평균중량이 없으면 `도금부재료의 평균중량이 없습니다` 경고.
- 선입선출 1단계: 도장 라인(`FIFO_LOCS`)·Primer·Thinner 제외 품목에서 같은 위치·칼라·다른 LOT·현재고 > 0·입고일이 더 이른 재고를 찾습니다(`m30-consume-rules.ts` `findEarlierStock` :94). 조회 조건 밖 재고도 확인합니다(`allRows` :179).
- 선입선출 2단계: 직전 소모에서 잔량을 남긴 행(`prevRemain = "Y"`)은 사유 5자 이상을 받습니다(`m30-consume-rules.ts` `needsRemainReason` :113 · `remain-reason-modal.tsx`).
- QR 소모: `소모량 = 재고량 + 드럼 공차 − 측정량`, `잔량 = 재고량 − 소모량`(`m30-consume-rules.ts` `drumConsumption` :134). 포장ID 는 QR 14-21번째 글자, 비면 앞 8자(`m30-consume-rules.ts` `packageIdFromQr` :119).
- 특채판정: 강조된 행(`selectedId`)이 대상이고, `insRlt = "2"` 이면 화면 상태에서만 `"3"` 으로 바꿉니다(`handleInsJudg` :331).

## 화면 동작

| 동작 | 메서드 | 처리 내용 |
|---|---|---|
| [조회] | `handleSearch` :206 | 적재위치·품목 필수 검사 후 조건 적용. `edits`·체크·강조 행을 비움. 표본이 없으면 `SAMPLE_COMBOS` :160 안내 |
| 목록 필터링 | `filterRows` :147 | 적재위치·품목 일치, 포장ID·자재코드·칼라코드 포함, 재고없음제외면 현재고 > 0 |
| 열 구성 | `columnsFor` :101 | 품목 묶음(도금·라미나·필름·기본)과 생산필름 여부로 열을 바꾸고 캐시 |
| [저장] | `handleSave` :290 | 체크 행 없으면 `대상을 선택하세요.` → 선입선출 1단계 확인 → `askRemainReason` :281 → `confirmSave` :261 |
| [바코드 소모] | `qr-consume-modal.tsx` | 표본 전체에서 포장ID 조회, `m30-consume-rules.ts` `validateQrSave` :140 후 확인 |
| [저장] 비활성화 | `saveDisabled` :204 | 조회한 적재위치가 `SAVE_DISABLED_LOCS`(입·출측·창고)일 때 |

## 데이터

- 표본 28행 = 일반 24행 + 도금 4행(`m30-consume-report-demo.ts`). 규격·업체·자재코드는 조회 표본에서 가져오고 포장ID·LOT·수량·입고일은 지어낸 값입니다(파일 맨 위 주석).
- 행마다 검사 하나가 걸리도록 골랐습니다. 예: N9015 칼라 2건(선입선출), `NPKBA016`(불합격), `DKLBB038`(직전 잔량, `m30-consume-report-demo.ts` `PREV_REMAIN_IDS` :79), B동(창고 소모 불가), A동(저장 비활성화).
- `M30_FILM_PRD_KINDS`(`m30-consume-report-demo.ts` :76) = 필름용 도료·부재료 필름. 현행은 부재료 기준 테이블의 생산품목 여부입니다.
- 소모전기일 기본값은 `지금 − 7시간` 날짜입니다(`shiftToday` :75).
- 상태는 `useCarryState` 로 탭을 옮겨도 유지됩니다.

## 장애 대응

| 증상 | 원인 | 조치 |
|---|---|---|
| 체크 칸이 체크되지 않음 | `validateCheckedRow` 실패 | 경고 문구로 조건 확인(`m30-consume-rules.ts` :55-78) |
| [저장]이 비활성화됨 | `SAVE_DISABLED_LOCS` 적재위치로 조회 | 정상. 라인 적재위치로 조회 |
| 특채판정 결과가 사라짐 | [조회]가 `edits` 를 비움 | 정상(샘플) |
| QR 팝업에서 포장ID 를 못 찾음 | 표본에 없는 포장ID | 표본 포장ID 사용. 예시 `0000000000000KBLA6387` |

## 확인 필요

- **특채판정 대상 문구**: `INS_CHECK_KINDS` 에 보호필름(S36)이 포함되지만(`m30-consume-rules.ts` :20), 경고 문구는 `특채판정 대상 품목이 아닙니다.(PCM도료/Ink/Clear)` 입니다(:338).
- **소모전기일 형식**: 날짜 형식 검사 없이 문자열 비교(`str(row.pstDd) > today`)만 합니다(`m30-consume-rules.ts` :68). 형식이 틀린 값은 통과할 수 있습니다.
- **특채판정 대상 행**: 체크한 행이 아니라 강조된 행입니다(:332). 현행과 같은지는 확인하지 않았습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mls/pages/lsi/subMatConsumeRpt/page.tsx` | 조회·열 구성·체크 검사·저장 흐름·특채판정 |
| 팝업 | `subMatConsumeRpt/qr-consume-modal.tsx` | QR코드 소모처리 |
| 팝업 | `subMatConsumeRpt/remain-reason-modal.tsx` | 잔량 사유(5자 이상) |
| 규칙 | `src/frontend/m-mls/pages/lsi/_shared/m30-consume-rules.ts` | 체크·저장·선입선출·QR 검사 |
| 표본 | `src/frontend/m-mls/pages/lsi/_data/m30-consume-report-demo.ts` | 소모 대상 재고 28행 |
| 공통 | `src/frontend/m-mls/pages/lsi/_shared/m30-common.tsx` | `SAMPLE_SAVE_MESSAGE` :14 · `includesText` :90 |
| 시험 | `src/frontend/m-mls/tests/m30-consume-rules.test.ts` | 규칙 함수 시험 |
