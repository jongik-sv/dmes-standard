---
이름: 상하차실적처리(샘플) — IT 담당자 안내
설명: 서버 호출 없이 하차위치·번지·입문 검사를 재현한 상하차 샘플 화면을 설명합니다
찾는 말: [샘플 화면, mock data, m30-load-rules, m30-load-demo, M301002020, isProcMismatch, validateAddress, serverCheckError, 하차위치]
---

# 상하차실적처리(샘플) IT 담당자 안내

서버 호출 없음(샘플). 배차정보 조회 표본을 상하차 전 상태로 바꾼 자료에 현행 검사만 적용합니다. [저장]은 확인 후 저장하지 않았다고 안내합니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 상하차실적처리 · `mls:lsi/subMatLoadRslt` · 메뉴 부재료관리(lsi) |
| 현행 화면 | 현행 MES `M301002020` 을 옮긴 샘플 |
| OASIS 서비스 | 없음. 서버 호출 없음(샘플) |
| BPMN · 서비스 빈 · 테이블 | 없음. 표본 `pages/lsi/_data/m30-load-demo.ts` |
| 동작 | 화면 버튼 `search`(조회) · `save`(저장). 버튼 권한 검사 없음(`objId` 미전달) |
| 규칙 | `pages/lsi/_shared/m30-load-rules.ts`(시험 `tests/m30-load-rules.test.ts`) |
| 줄 번호 기준 | `39940f0b6` |

- 파일 이름 없이 줄 번호만 적은 경우는 `subMatLoadRslt/page.tsx` 의 줄입니다.

## 업무 목적

- 확정한 배차(위) → 품목(가운데) → 포장ID(아래)를 차례로 골라, 포장ID마다 하(상)차위치·번지를 정하고 상하차 실적을 처리하는 화면의 형태를 보여 줍니다.
- 앞 단계는 [배차등록(일반)](../subMatDispatchReg/it.md), 다음 단계는 [PO기준 입고](../subMatPoWhs/it.md) 입니다.

## 핵심 규칙

- 체크 가능: `isLoadable`(`m30-load-rules.ts` :23) = 진행 상태가 `A·E·G·J` 이고 상하차 완료가 아님.
- 위치 수정 가능: `isLocEditable`(`m30-load-rules.ts` :28) = 체크 가능 + 반입(`cicoTp = "I"`). 번지는 위치가 `B001` 일 때만(:138).
- 위치를 바꾸면 처음 위치(`smtlLocOrg`)와 다를 때 체크, 같으면 체크 해제(`handleCellChange` :260).
- 공정 불일치: 반입 + 도료류(S3*)·화공약품(S62)·FCL 필름(FRH·S41·S48) + `위치 코드 앞 2자 ≠ 공정 위치 코드 앞 2자`(`m30-load-rules.ts` `isProcMismatch` :33). 확인 창에서 [확인]이면 체크, [취소]면 위치를 `fallbackLoc`(`m30-load-rules.ts` :18, FCL 은 `FL00`, 그 외 빈 값)로 바꾸고 체크 해제.
- 번지: 빈 값 또는 `^[A-H][1-4]$`(`m30-load-rules.ts` `validateAddress` :38). 올바르면 체크, 틀리면 경고 후 비움.
- 체크 해제 시 그 행의 위치·번지 수정 값을 버립니다(`handleRowSelect` :244).
- 저장 화면 검사(`m30-load-rules.ts` `validateLoadSave` :47): 상세 없음 → 체크한 반입 행의 번지·위치 → 체크 없음.
- 서버 검사 흉내(`m30-load-rules.ts` `serverCheckError` :60): 확인 후 실행. 처리 불가 상태, 도료류(S31-S37) 배차가 입문 전이면 오류.

## 화면 동작

| 동작 | 메서드 | 처리 내용 |
|---|---|---|
| [조회] | `handleSearch` :210 | 조건 적용. 배차·품목 선택, 수정 값, 체크를 비움 |
| 배차 필터링 | `masters` :163 | 배차번호 포함, 차량번호 일치, 공급업체 코드 포함 |
| 배차 누르기 | `handleMasterClick` :218 | 품목 선택·수정 값·체크를 비움 |
| 품목 누르기 | `handleItemClick` :228 | 수정 값·체크를 비움. 품목상세 = 그 품목의 포장ID |
| 품목 목록 | `items` :176 | 포장ID 상세를 품목별로 배차수량·대체수량 합산 |
| [저장] | `handleSave` :296 | `validateLoadSave` → `저장하시겠습니까?` 확인 → `serverCheckError` → 샘플 안내 |

## 데이터

- 배차 6건(`m30-load-demo.ts` `PLANS` :25). 반입 5건·반출 1건, 입문 전 1건, 일부 상하차 완료 1건, 처리 불가 줄 1건을 섞었습니다.
- 반입 행의 처음 위치는 배차 공정의 위치, 반출 행은 `A001` 입니다.
- 진행 상태 표시: `A` 입고대기, `B` 상하차완료, `C` 입고완료(`PRG_NAME` :89).
- 차량·업체·품목·수량은 배차정보 조회 표본 그대로입니다.

## 장애 대응

| 증상 | 원인 | 조치 |
|---|---|---|
| [저장]이 비활성화됨 | 품목을 누르지 않음(`selectedKnd` 없음, :327) | 정상 |
| 위치를 바꿔도 체크되지 않음 | 처음 위치와 같음 또는 공정 확인에서 [취소] | 정상 |
| `[포장ID]은(는) 입문이 완료되지 않았습니다` | 도료류 배차가 입문 전(`meaStarted` 없음) | 정상(표본 1건) |

## 확인 필요

- **공급업체 조건**: 조회조건 이름은 「공급업체」이지만 업체코드(`smtlSlpCd`)만 검색합니다(:169). 목록에는 업체 이름이 표시됩니다.
- **공정 확인 [취소]**: 처음 위치로 되돌리지 않고 빈 값(FCL 은 `FL00`)으로 바꿉니다(:288). 주석상 현행과 같은 동작입니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mls/pages/lsi/subMatLoadRslt/page.tsx` | 3단 목록·위치/번지 수정·저장 |
| 규칙 | `src/frontend/m-mls/pages/lsi/_shared/m30-load-rules.ts` | 체크·위치·번지·저장·서버 검사 |
| 표본 | `src/frontend/m-mls/pages/lsi/_data/m30-load-demo.ts` | 배차 6건과 포장ID 상세 |
| 시험 | `src/frontend/m-mls/tests/m30-load-rules.test.ts` | 규칙 함수 시험 |
