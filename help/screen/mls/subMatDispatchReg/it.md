---
이름: 배차등록(일반)(샘플) — IT 담당자 안내
설명: 서버 호출 없이 배차 임시저장 검사를 재현한 배차등록 샘플 화면을 설명합니다
찾는 말: [샘플 화면, mock data, m30-dispatch-reg-rules, m30-dispatch-reg-demo, M301001020, validateDispatch, validateAlcTotal, byteLength, RFID, 배차총량]
---

# 배차등록(일반)(샘플) IT 담당자 안내

서버 호출 없음(샘플). 배차정보 조회 표본에서 뽑은 업체별 부재료·PR로 현행 배차 검사만 재현합니다. [임시저장]은 확인 후 저장하지 않았다고 안내합니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 배차등록(일반) · `mls:lsi/subMatDispatchReg` · 메뉴 부재료관리(lsi) |
| 현행 화면 | 현행 MES `M301001020`(+ 부재료 선택 pop01 · 수량 합계 pop02)을 옮긴 샘플 |
| OASIS 서비스 | 없음. 서버 호출 없음(샘플) |
| BPMN · 서비스 빈 · 테이블 | 없음. 표본 `pages/lsi/_data/m30-dispatch-reg-demo.ts` |
| 동작 | 화면 버튼 `search`(조회) · [초기화] (`btn_reset`) · `save`([임시저장]). 목록 버튼 [품목 추가] · [품목 복사] · [품목 삭제] (`aiTarget: "selected"`) · [수량 합계] |
| 규칙 | `pages/lsi/_shared/m30-dispatch-reg-rules.ts`(시험 `tests/m30-dispatch-reg-rules.test.ts`) |
| 줄 번호 기준 | `39940f0b6` |

- 파일 이름 없이 줄 번호만 적은 경우는 `subMatDispatchReg/page.tsx` 의 줄입니다.

## 업무 목적

- 공급업체를 고르고 차량·운전자 공통 정보와 배차 상세 부재료를 입력해 배차를 임시저장하는 화면의 형태와 검사를 보여 줍니다.
- 등록한 배차의 조회는 [배차정보 조회](../subMatDispatchInq/it.md), 다음 단계는 [상하차실적처리](../subMatLoadRslt/it.md) 입니다.
- 현행의 대체입고 탭(대체반입 표본 없음), 반출 배차(pop03), 등록한 배차 수정은 뺐습니다.

## 핵심 규칙

규칙 함수는 모두 `m30-dispatch-reg-rules.ts` 에 있습니다.

- 칸 편집(`editableOf` :21): 포장ID = 직접입고, LOT번호 = LOT 사용, 유통경로 = PR 줄 + 계량 + 내수 고정 아님, 공제물·파렛트 유형 = 계량, 개수 = 계량 + 이동단위 P 아님.
- 새 줄(`newLine` :30): 무상입고는 입고유형 B·비고 무상샘플·Test대상 Y. PR 줄 FRH·S41·S48 은 공정 FCL. PR 유통경로가 내수면 고정.
- 칸 수정(`onLineEdit` :74): 아연 `S1000006` 공정은 2-5CGL 만. 이동단위 P 는 유형을 고르면 개수 1. 포장ID 는 대문자.
- 복사(`copyDispatchLine` :68): 대체량 > 0 이면 거절. 포장ID 를 비웁니다.
- 임시저장 검사 순서(`validateDispatch` :183): 공급업체 → `validateCommon` :86 → 줄마다 `validateLine` :99(실패 줄을 선택) → 줄 없음 → `validateRfid` :114 → `validateFlowAndDup` :124 → `validateAlcTotal` :144 → `validateSmtlIds` :170.
- 차량번호 길이: 한글 2바이트로 세어 20 이하(`byteLength` :18).
- 배차총량: PR 별 `누적 = 이번 배차수량 합 + 기배차량`. 도료류(S31-S35·S37) `누적 > 발주량`, 그 밖 KG `> 발주량 × 1.05`, KG 아님 `> 발주량 × 1.2` 이면 거절.
- RFID: 계량 줄이 하나라도 있을 때만 검사. 4자리 숫자, 사용 중 카드 거절.
- 중복: 이동단위 Q 줄의 9개 칸(부재료코드·포장ID·LOT·PR·공정·유통경로·공제물·파렛트·입고유형) 조합.

## 화면 동작

| 동작 | 메서드 | 처리 내용 |
|---|---|---|
| [조회] | `handleSearch` :222 | 공급업체 필수. 줄이 있으면 다른 업체로 바꾸지 못함 |
| [초기화] | `handleReset` :241 | 확인 후 공통 정보·줄·공급업체를 비움 |
| [품목 추가] | `handleAdd` :265 · `handlePick` :276 | 팝업에서 고른 후보로 `newLine` 을 맨 위에 추가 |
| [품목 복사] / [품목 삭제] | `handleCopy` :286 / `handleRemove` :304 | 선택된 줄 기준. 삭제는 확인 없음 |
| 칸 수정 | `handleCellChange` :310 | `onLineEdit` 결과 반영, 오류면 경고 후 반영 안 함 |
| [임시저장] | `handleSave` :336 | `validateDispatch` → `저장하시겠습니까?` → 샘플 안내 |
| [수량 합계] | `m30-dispatch-reg-rules.ts` `summarize` :208 | 규격·공제물·파렛트 유형별 합계 팝업 |

## 데이터

- 공급업체 = 상세가 있는 배차의 업체(`m30-dispatch-reg-demo.ts` `M30_REG_SUPPLIERS` :25).
- 부재료 속성(계량·직접입고·LOT 사용·이동단위)은 품목 구분으로 정했습니다. 보호필름은 계량 안 함, 도료류는 직접입고·LOT 사용, 화공약품은 이동단위 P.
- 이미 있는 포장ID = 배차정보 조회 표본의 포장ID(`m30-dispatch-reg-demo.ts` `M30_REG_EXISTING_IDS` :106).
- 사용 중 RFID = 입문 예정일 2026-11-24 이후 배차의 RFID(`m30-dispatch-reg-demo.ts` `M30_REG_RFID_IN_USE` :114).

## 장애 대응

| 증상 | 원인 | 조치 |
|---|---|---|
| [품목 추가] 비활성화 | 공급업체를 [조회]로 정하지 않음 | 정상 |
| 팝업에 「이 공급업체의 후보가 없습니다.」 | 그 업체·검색 구분의 표본 없음 | 다른 검색 구분 사용 |
| 칸을 수정할 수 없음 | `editableOf` 조건 불충족 | 정상 |

## 확인 필요

- **[초기화]와 조회조건 초기화**: `id: "btn_reset"` 이라 `PageLayout` 이 `onClick` 바로 뒤에 `emitSearchReset` 을 보냅니다(`shared/src/layout/PageLayout.tsx` :141-147). 이 화면의 `onClick` 은 확인 창만 띄우므로, 확인 창에서 [취소]해도 조회조건이 사용자 기본값으로 바뀔 수 있습니다. `PageLayout` 주석은 이런 화면에 `resetsSearch: false` 를 권합니다(:57-62).
- **초과허용량 문구**: 도료류에서 사용빈도 A·B 는 `초과허용량을 (n)초과하였습니다.` 를 내지만, 비교 기준은 다른 도료류와 같은 발주량입니다(`m30-dispatch-reg-rules.ts` `validateAlcTotal` :155-158).
- **RFID 문구**: 규칙 문구의 ` <br> ` 을 화면에서 공백으로 바꿔 표시합니다(:344).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mls/pages/lsi/subMatDispatchReg/page.tsx` | 공급업체·공통 정보·상세 줄·임시저장 |
| 팝업 | `subMatDispatchReg/item-pick-modal.tsx` | 부재료 선택(자재코드·PR번호·무상입고) |
| 규칙 | `src/frontend/m-mls/pages/lsi/_shared/m30-dispatch-reg-rules.ts` | 편집 조건·새 줄·검사·합계 |
| 표본 | `src/frontend/m-mls/pages/lsi/_data/m30-dispatch-reg-demo.ts` | 업체별 부재료·PR·기존 포장ID·사용 중 RFID |
| 시험 | `src/frontend/m-mls/tests/m30-dispatch-reg-rules.test.ts` | 규칙 함수 시험 |
