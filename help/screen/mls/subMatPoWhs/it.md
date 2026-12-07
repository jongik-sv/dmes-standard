---
이름: PO기준 입고(샘플) — IT 담당자 안내
설명: 서버 호출 없이 PO 붙이기·분할 입고·저장 검사를 재현한 입고 샘플 화면을 설명합니다
찾는 말: [샘플 화면, mock data, m30-po-whs-rules, m30-po-whs-demo, M301002040, applyPo, calcRemain, validateWhsSave, 복사본, PO잔량, pickPoRowId, doubleClickRow, aiDoubleClick]
---

# PO기준 입고(샘플) IT 담당자 안내

서버 호출 없음(샘플). 배차 표본에 지어 붙인 PO·계량 정보로 현행 입고 규칙만 재현합니다. [저장]·[입고종료]는 확인 후 처리하지 않았다고 안내합니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | PO기준 입고 · `mls:lsi/subMatPoWhs` · 메뉴 부재료관리(lsi) |
| 현행 화면 | 현행 MES `M301002040`(+ 배차 선택 팝업 `M301002040pop01`)을 옮긴 샘플 |
| OASIS 서비스 | 없음. 서버 호출 없음(샘플) |
| BPMN · 서비스 빈 · 테이블 | 없음. 표본 `pages/lsi/_data/m30-po-whs-demo.ts` |
| 동작 | 화면 버튼 `search`(조회) · [배차 선택] · `save`(저장). 목록 버튼 [행 복사] · [복사본 삭제] (`aiTarget: "selected"`) · [입고종료] (`aiPress: "never"`) |
| 규칙 | `pages/lsi/_shared/m30-po-whs-rules.ts`(시험 `tests/m30-po-whs-rules.test.ts`) |
| 줄 번호 기준 | `39940f0b6` |

- 파일 이름 없이 줄 번호만 적은 경우는 `subMatPoWhs/page.tsx` 의 줄입니다.

## 업무 목적

- 반입이 끝난 배차를 골라, 줄마다 PO를 붙이고 입고수량·입고전기일·적재위치를 정해 입고하는 화면의 형태를 보여 줍니다.
- 앞 단계는 [상하차실적처리](../subMatLoadRslt/it.md), 입고 뒤 소모는 [소모보고](../subMatConsumeRpt/it.md) 입니다.

## 핵심 규칙

- PO 잔량: `잔량 = 원본 잔량 − 입고대상 줄 중 같은 PO 의 입고수량 합`(`m30-po-whs-rules.ts` `calcRemain` :32). 줄을 고칠 때마다 다시 계산합니다(`remain` :188).
- PO 선택 검사(`m30-po-whs-rules.ts` `validatePoPick` :39): 입고 가능 줄 → 무상입고 아님 → 부재료코드 같음 → 잔량 > 0.
- PO 붙이기(`m30-po-whs-rules.ts` `applyPo` :51): `잔량 ≥ 입고수량` 이면 그 줄에 PO 를 붙입니다. 아니면 원본 = 잔량, 바로 아래 복사본(「복」, PO 없음) = 나머지로 나누고 둘 다 체크, 강조를 복사본으로 옮깁니다(`handlePoPick` :220).
- 도금 기본 입고개수(`m30-po-whs-rules.ts` `DEFAULT_WHS_CNT` :12)는 PO 를 붙일 때 채웁니다.
- 복사본은 체크 해제를 막습니다(`handleRowSelect` :261). 원본은 삭제할 수 없고, 복사본을 삭제해도 원본 수량은 되돌리지 않습니다(`m30-po-whs-rules.ts` `removeCopy` :91 — 현행과 같음).
- 아연 `S1000006` 적재위치는 2-5CGL 만(`m30-po-whs-rules.ts` `validateWhsLoc` :98).
- 저장 검사(`m30-po-whs-rules.ts` `validateWhsSave` :106): 복사본 체크 → 체크한 입고 가능 줄마다 입고량·정수·입고전기일(YYYY-MM-DD)·적재위치·B동 번지·도금 개수·PO번호(입고유형 A)·수량=개수(지정 코드) → 체크 없음. 메시지 끝에 `[ n번째 행 ]`.

## 화면 동작

| 동작 | 메서드 | 처리 내용 |
|---|---|---|
| 화면 열기 | `pickOpen` :146 | 불러온 배차가 없으면 배차 선택 팝업을 엽니다 |
| [조회] | `handleSearch` :163 | 두 칸이 비면 팝업. 아니면 배차번호·계량요청번호 일치로 배차를 찾아 `load` |
| 배차 불러오기 | `load` :151 | 입고 가능 줄에 입고전기일 = `지금 − 7시간` 날짜. 첫 입고 가능 줄을 강조 |
| 팝업 선택 | `handlePick` :178 | 조회조건을 채우고 `load` |
| PO 더블클릭 | `handlePoPick` :220 | `validatePoPick` → `applyPo`. AI 도우미도 `screen.doubleClickRow("po", …)` 로 같은 처리 함수를 호출합니다 |
| [행 복사] / [복사본 삭제] | `handleCopy` :272 / `handleRemove` :284 | 강조된 줄 기준 |
| [입고종료] | `handleClose` :296 | 확인 후 `SAMPLE_ACTION_MESSAGE` |
| [저장] | `handleSave` :306 | `validateWhsSave` → `입고처리 하시겠습니까?` → 샘플 안내 |

## 데이터

- 배차 5건(`m30-po-whs-demo.ts` `PLANS` :17): 계량 미완료 1건, 반입 전 줄·무상입고 줄이 있는 배차 1건을 섞었습니다.
- PO 는 부재료코드별로 지어 붙였습니다(`m30-po-whs-demo.ts` `PO_PLANS` :26). 분할 입고와 잔량 0 PO 를 보이도록 정했습니다.
- 기본 적재위치: 포장재(Steel) `P001`, 일부 화공약품 `X001`, 그 밖은 배차 공정의 위치(`m30-po-whs-demo.ts` `defaultWhsLoc` :51).
- 「PO정보조회」는 강조된 줄과 부재료코드·공급업체가 같은 PO 입니다(`pos` :195).
- 「PO정보조회」는 늘 PO 하나를 강조합니다(`m30-po-whs-rules.ts` `pickPoRowId` :25, `shownPoRowId` :207). 고른 PO 를 입고 줄(`targetId`)에 묶어, 줄을 바꾸면 첫 PO, 같은 줄에서 누른 PO 는 그대로입니다. 강조만 할 뿐 PO 를 붙이려면 더블클릭해야 합니다.

## AI 도우미 동작

- 「PO정보조회」 목록은 `onRowDoubleClick` 이 있고 `aiDoubleClick` 을 주지 않아(기본 `"allow"`) AI 화면 설명에 `canDoubleClick: true` 가 붙습니다.
- 배차 선택 팝업 목록은 `aiDoubleClick="never"`(`dispatch-pick-modal.tsx`)입니다. 더블클릭은 배차를 다시 불러와 입력 중인 입고 줄을 바꾸므로, AI 는 행을 누른 뒤 확인 카드가 뜨는 [선택] 단추로 고릅니다.
- AI 더블클릭(`screen.doubleClickRow`)은 행 누르기(`onRowClick` — PO 강조)를 먼저 호출하고, 다시 그려진 뒤 `handlePoPick` :220 을 호출합니다. 확인 카드는 없습니다.
- `handlePoPick` 은 강조된 입고 줄(`target`)에 PO 를 붙입니다. 그래서 AI 는 `screen.openRow("lines", …)` 로 줄을 먼저 고른 뒤 「PO정보조회」를 다시 조회합니다.
- 검사 실패 경고(`showMessage` warning)는 AI 가 더블클릭하는 동안 창 대신 알림으로 표시되고, 결과 `messages` 로 AI 에 전달됩니다.
- 예약한 칸 값이 남아 있으면 더블클릭을 거절합니다. 입고수량을 바꾼 뒤 PO 를 붙이려면 값 입력과 더블클릭을 다른 코드 실행으로 나눕니다.

## 장애 대응

| 증상 | 원인 | 조치 |
|---|---|---|
| PO 를 더블클릭해도 붙지 않음 | 선택 검사 실패 | 경고 문구로 확인 |
| [저장] 비활성화 | 배차를 불러오지 않음(:328) | 정상 |

## 확인 필요

- **쓰이지 않는 문구**: `입고대상 줄을 먼저 고르세요.`(`handlePoPick` :225)는 표시되지 않습니다. 줄이 없으면 `validatePoPick` 이 `입고가능한 상태가 아닙니다. …` 를 먼저 반환합니다.
- **입고전기일 칸**: 날짜 편집기 없는 글자 칸이라 저장 때만 형식을 검사합니다(`m30-po-whs-rules.ts` `validateWhsSave` :106).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mls/pages/lsi/subMatPoWhs/page.tsx` | 배차 불러오기·PO 붙이기·복사·저장 |
| 팝업 | `subMatPoWhs/dispatch-pick-modal.tsx` | 배차 선택(공급업체로 좁히기) |
| 규칙 | `src/frontend/m-mls/pages/lsi/_shared/m30-po-whs-rules.ts` | 잔량·PO 선택·분할·복사·저장 검사 |
| 표본 | `src/frontend/m-mls/pages/lsi/_data/m30-po-whs-demo.ts` | 배차 5건·입고 줄·계량·PO |
| 시험 | `src/frontend/m-mls/tests/m30-po-whs-rules.test.ts` | 규칙 함수 시험 |
