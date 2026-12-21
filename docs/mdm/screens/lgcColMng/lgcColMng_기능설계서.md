---
screenId: lgcColMng
asIsId: 해당 없음 (To-Be only 신규 화면)
moduleId: mdm
moduleGroup: dma
작성일: 2026-12-21
작성자: Agent
---

# mdm — 기존 컬럼 관리 기능설계서

> **인용 정본 예외 (columnMng 선례)**: As-Is 레거시 화면이 없는 신규 화면이다. 분석리포트 대신 각 표의 근거 칸에 요구사항 원천을 적는다.
> 원천 약칭: `설계 §n` = [기존 컬럼 이관 설계](../../../superpowers/specs/2026-12-21-legacy-column-migration-design.md) n절, `시안 n` = Design 캔버스 `6kfWSfUswYA58RxfqQAphD` n장(1 기존 컬럼, 2 용어 대상, 3 컬럼 사전 대응), `D-n` = `docs/mdm/decisions.md`.
> 설계 산출물은 이 문서 1종이다(분석리포트·디자인·BPMN설계서·정합체크는 As-Is 가 없어 만들지 않음).
>
> **Frontend 개발 연계 값** — mesModule `m-mdm` / moduleGroup `dma` / pageName·pageId·serviceId `lgcColMng` / 페이지 유형 `C`(탭 3개) / tsup entry key `pages/dma/lgcColMng/page`

## 1. 화면 개요

### 1.1 업무/설계 측면

| 항목 | 내용 | 근거 |
|---|---|---|
| 화면명 | 기존 컬럼 관리 | 시안 1 |
| 화면 식별자 | `lgcColMng` | 설계 §4 |
| 화면 목적 | 기존 MES·APS 컬럼 목록을 올리고, 설명을 용어로 분해해 모르는 낱말을 용어로 등록하고(LLM 유추·사람 확인), 새 시스템 컬럼 사전에 연결한다. 처리한 것·안 한 것을 상태로 조회한다 | 설계 §1 |
| 주요 사용자 | 표준 관리자(`MDM_STD_ADMIN`, 전부), 담당자(`MDM_STEWARD`, 조회·유추 확인 저장) | columnMng 역할 선례 |
| 접근 경로 | 포털 → 마루 MDM → 용어·도메인 → 기존 컬럼 관리 | 설계 §12.2 |
| 원칙 | 컬럼 사전에는 기존 컬럼 정보를 넣지 않는다. 기존 → 사전 연결은 맵핑 테이블(`TB_MDM_COL_MAP_RULE.COL_ID`)만 갖는다 | 설계 §2 |

### 1.2 Frontend 개발 연계 값

| 항목 | 값 |
|---|---|
| 주요 API path (UI→BFF) | `POST /api/mdm/oasis/lgcColMng/{action}` |
| 주요 API path (BFF→BE) | `POST /oasis/lgcColMng/{action}` |
| Frontend 파일 | `m-mdm/pages/dma/lgcColMng/page.tsx` (+ 탭별 `LegacyTab.tsx`·`CandTab.tsx`·`MapTab.tsx`) |
| BE 패키지 | `com.dongkuk.dmes.mdm.dma.lgcColMng.{dto,service}`, 엔티티·저장소는 공용 `com.dongkuk.dmes.mdm.{entity,repository}` |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dma/lgcColMng.bpmn` (actionGateway) |
| 메뉴 | 용어·도메인(`dma`) > 기존 컬럼 관리(`lgcColMng`), 컬럼 사전 다음 |
| 화면 골격 | `MdmPageLayout` — breadcrumb 「마루 MDM > 용어·도메인 > 기존 컬럼 관리」, 탭은 shared `Tabs` |

## 2. 화면 영역 정의

| 영역 ID | 영역 | 탭 | 내용 |
|---|---|---|---|
| A-HEAD | 머리 | 공통 | 적재 회차·파일명, 상태별 건수 막대(미처리·용어 대기·분해 끝·이름 확정·보류·제외) |
| A-FILTER | 조회조건 | 기존 컬럼 | 원천 시스템, 테이블 묶음, 테이블명, 컬럼명·설명, 분해 결과, 상태 탭 |
| A-LIST | 컬럼 목록 | 기존 컬럼 | COLUMN_NAME 하나에 한 행 |
| A-TBL | 관련 테이블 | 기존 컬럼 | 고른 컬럼을 쓰는 테이블 목록 |
| A-DETAIL | 컬럼 상세 | 기존 컬럼 | 설명·분해 칩·새 물리명·참고사항·다음 할 일 |
| A-CAND | 용어 대상 목록 | 용어 대상 | 낱말 한 행 |
| A-CDETAIL | 대상 상세 | 용어 대상 | LLM 유추 값 / 확정 값, KURE 후보, 참고사항, 근거 |
| A-COMP | 추천 합성어 | 용어 대상 | 합성어 추천 목록 |
| A-MAP | 대응 목록 | 컬럼 사전 대응 | 다듬은 설명 한 행 |
| A-NUM | 숫자 `{N}` 묶음 | 컬럼 사전 대응 | 같은 틀 컬럼 묶음 |

## 3. 탭 ① 기존 컬럼

### 3.1 조회조건 (A-FILTER)

| ID | 항목 | 형태 | 기본값 | 설명 |
|---|---|---|---|---|
| S-001 | 원천 시스템 | 단추 묶음 | 전체 | 전체·MES·APS·DMES(MCMAPUSER·MDMAPUSER 등 DMES 자기 스키마, 사전 이름으로 맞출 대상) |
| S-002 | 테이블 묶음 | 단추 묶음 | 전체 | 전체·M47·APS·M30·M20·LOG … (테이블명 앞 조각으로 묶음, 건수 많은 순) |
| S-003 | 테이블명 | TextBox | 빈값 | 이 테이블을 쓰는 컬럼만(부분 일치, 대소문자 무시) |
| S-004 | 컬럼명·설명 | TextBox | 빈값 | COLUMN_NAME·설명 원문·다듬은 설명 부분 일치 |
| S-005 | 분해 결과 | 단추 묶음 | 전체 | 전체·확정 용어만·검토 전 용어 포함·모르는 낱말 남음·설명 없음 |
| S-006 | 상태 탭 | 탭 | 전체 | §7.1 상태 + 「상태 섞임」 |
| S-007 | 등록 대상 | 단추 묶음 | 전체 | 전체·대상·대상 아님. 「대상」= 묶음 안에 등록 대상 행이 하나라도 있음(`regTarget` = `Y`·`N`) |

### 3.2 컬럼 목록 (A-LIST)

| ID | 컬럼 | 표시 | 설명 |
|---|---|---|---|
| G-001 | 상태 | 배지 | 테이블 중 가장 덜 된 상태. 섞였으면 「상태 섞임」 표시 |
| G-002 | COLUMN_NAME | 글 | |
| G-003 | 테이블 수 | 숫자 | 설명이 갈리면 옆에 「설명 n개」 |
| G-004 | 설명(용어별 띄움) | 글 | 분해 토큰 사이를 띄운 대표 설명(가장 많은 테이블의 다듬은 설명). 원문은 마우스 올림. 사전에 없는 낱말을 칠한다(`tokens`·`unknownWords`, §6.5) |
| G-005 | 타입(최빈) | 글 | 갈리면 「여러 개」 |
| G-006 | 새 물리명 | 글 | 가안이면 「가안」 배지, 갈리면 「여러 개(n)」 |
| G-007 | 사전 | 배지 | 있음·새로 만듦·등록 불가 |
| G-008 | 등록 대상 | 배지 | 대상·일부·(없음) — `regTarget` `Y`·`PART`·`N` |
| G-009 | 맵핑 | 글 | 이은 사전 컬럼(`mapColName`·`mapColPhys`). 행마다 다른 사전 컬럼이면 「여러 개」(`mapMulti`) |

- 서버 쪽 쪽 나누기(한 쪽 [200]행), 정렬은 테이블 수 많은 순.

### 3.3 관련 테이블 (A-TBL)

| ID | 컬럼 | 설명 |
|---|---|---|
| T-001 | OWNER | |
| T-002 | TABLE_NAME | |
| T-003 | 설명(원문) | |
| T-004 | 타입 | 길이까지 |
| T-005 | PK | PK 순서 |
| T-006 | 새 물리명 | 이 테이블 행의 새 물리명 |
| T-007 | 상태 | 이 행 상태 |
| T-008 | 확인 | 설명 다름·타입 다름·제외 후보 표시 |
| T-009 | 사전 컬럼 | 이 행이 이어진 사전 컬럼(`colName`·`colPhys`)과 맵핑 상태(`mapStat` 초안·확정) |

- 필터 단추: 전체·설명 다름·타입 다름·제외 대상.
- 설명·타입이 비었거나 빈칸뿐인 행은 「다름」으로 표시하지 않고 「설명 다름」·「타입 다름」 건수에도 넣지 않는다. 대표 값도 빈칸을 빼고 정한다.

### 3.4 상세 (A-DETAIL)

| ID | 항목 | 설명 |
|---|---|---|
| D-001 | 설명 원문(대표) | 갈리면 「설명 n개」 |
| D-002 | 다듬은 설명 | 고칠 수 있음(`editClean`). 고친 값은 「사람 수정」 표시, 다시 다듬어도 유지 |
| D-003 | 용어 분해 칩 | 등록 용어(파랑)·용어 대상(주황, 유추·확인 값)·유추 전(회색 `***`). 칩을 누르면 용어 대상 탭의 그 낱말로 이동 |
| D-004 | 새 물리명 | 가안 표시 |
| D-005 | 참고사항 | 참고 사전(제미나이)에서 낱말·유의어가 같은 항목. 「참고 자료일 뿐 — 기준은 DMES」 |
| D-006 | 다음 할 일 | 상태에 맞는 한 줄(예: 「용어 대상 약품·량 등록 뒤 다시 분해」) |
| D-007 | 사전 맵핑 | 행마다 이은 사전 컬럼(`maps`). 분해 안(`suggest` 논리명·물리명·같은 물리명 사전 컬럼 ID·가안 여부)과 다르면 표시(`propDiff`). [사전 컬럼 찾기]·[맵핑]·[맵핑 해제] — §6.3 |
| D-008 | 낱말 의미 유사도 | 분해 낱말마다 KURE 점수: 고른 용어 점수, 그 용어를 뺀 상위 5개 후보(`tokenSim`). 인코더가 꺼져 있으면 점수 없이 낱말만 |

## 4. 탭 ② 용어 대상·내용 유추

### 4.1 목록 (A-CAND)

| ID | 컬럼 | 설명 |
|---|---|---|
| G-101 | 낱말 | |
| G-102 | 출처 | 한글·영문·숫자 섞임 |
| G-103 | 걸린 설명·행 | 설명 n종 · 행 n |
| G-104 | 상태 | 유추 전·유추됨·확인함·등록 끝·보류·반려 |
| G-105 | 조치 | 별칭·동의어·새 용어·합성어·용어 아님 |
| G-106 | 유추 결과 | 「용어명 / 약어」 한 줄 |
| G-107 | 신뢰도 | 상·중·하 |
| G-108 | 검사 | 약어 겹침·영문명 겹침·대표 용어 없음 표시 |

- 상태 탭: 전체·유추 전·유추됨·확인함·등록 끝·보류·반려.
- 머리: 회차, 남은 한글 모르는 낱말, 분해 안 끝난 설명, [다시 분해(전체)].

### 4.2 상세 (A-CDETAIL)

| ID | 항목 | 설명 |
|---|---|---|
| D-101 | 항목 표 | 조치·용어명·약어·영문명·정의·대표 용어·구성 용어 — 「LLM 유추」 칸(읽기)과 「확정 값」 칸(입력). 확정 칸을 고치면 「사람 수정」 |
| D-102 | KURE 후보 | 비슷한 용어 5개: 용어명·약어·점수·찾은 근거, 행마다 [별칭으로 등록]. 점수 0.65 이상 진하게 |
| D-103 | 참고사항 | 참고 사전 항목. 약어는 「참고」 표시 |
| D-104 | 근거 | 걸린 설명 예·기존 컬럼명(유추 입력과 같음), LLM 근거 한 줄, 모델·유추 일시 |
| D-105 | 검사 결과 | §6.2 자동 검사 |

### 4.3 추천 합성어 (A-COMP)

| ID | 컬럼 | 설명 |
|---|---|---|
| G-201 | 낱말 | |
| G-202 | 지금 분해 | 지금 약어(예: 「수」 별칭 → CNT) |
| G-203 | 기존 컬럼명 묶음 | 약어 묶음과 비율(SHT_CNT — 120행 중 93행) |
| G-204 | 추천 합성어 | 구성 용어 + 약어 |
| G-205 | 등록하면 | 다시 분해할 설명 수 |

## 5. 탭 ③ 컬럼 사전 대응

### 5.1 대응 목록 (A-MAP)

| ID | 컬럼 | 설명 |
|---|---|---|
| G-301 | 설명(다듬은 값) | 대응 단위 |
| G-302 | 새 논리명 | |
| G-303 | 새 물리명 | 가안이면 「가안」 |
| G-304 | 사전 | 있음(같은 물리명)·새로 만듦·등록 불가 |
| G-305 | 기존 컬럼명(행 수) | 여럿이면 모두 |
| G-306 | 타입(최빈) | 동률·길이 확인·종류 섞임 표시 |
| G-307 | 도메인 | 찾은 도메인, 없으면 「초안 만듦」 |
| G-308 | 이름 | 기존 컬럼명과 같음·바뀜 |
| G-309 | 확인 | 등록 막은 까닭, 의심 표시 |

### 5.2 숫자 `{N}` 묶음 (A-NUM)

| ID | 컬럼 | 설명 |
|---|---|---|
| G-401 | 기존 컬럼(같은 틀) | COIL_ID1-5 (n개) |
| G-402 | 설명 예 | |
| G-403 | 숫자 자리 | 용어 뒤·가운데·끝 `_숫자`(배열)·용어 일부 |
| G-404 | 사전 컬럼(안) | `COIL_ID{N}` |
| G-405 | 결과 | 대체됨·안 함 |
| G-406 | (단추) | [대체]·[대체 취소] |

## 6. 버튼 및 동작

### 6.1 버튼

| ID | 탭 | 버튼 | 동작(action) | 권한 |
|---|---|---|---|---|
| B-001 | ① | 엑셀 올리기 | 브라우저에서 읽어 [2,000]행씩 `upload` | 편집 |
| B-002 | ① | 타입 파일 올리기 | `uploadType` | 편집 |
| B-003 | ① | 설명 다듬기 | `clean` 반복(`done` 까지) | 편집 |
| B-004 | ① | 경계 제안(LLM) | `boundaryStart`·`inferStatus` | LLM |
| B-005 | ① | 용어 대조 실행 | `split` 반복 | 편집 |
| B-006 | ① | 보류 / 제외 / 되돌리기 | `hold`·`exclude`·`release` | 편집 |
| B-007 | ① | 엑셀 내려받기 | 지금 목록 | 조회 |
| B-008 | ① | 등록 대상 넣기 / 빼기 | `targetAdd`·`targetRemove` | 편집 |
| B-009 | ① | 사전 컬럼 찾기 | `dictSearch` | 조회 |
| B-010 | ① | 맵핑 / 맵핑 해제(고른 행 또는 COLUMN_NAME 전체) | `mapSave`·`mapCancel` | 편집 |
| B-011 | ① | 낱말 의미 유사도 보기 | `tokenSim` | 조회 |
| B-012 | 등록 대상 | 등록 대상 목록 / 여러 건 맵핑 저장 | `targetSearch` / `mapSaveBatch` | 조회 / 편집 |
| B-101 | ② | 선택 유추 / 유추 전 전체 | `inferStart` → `inferStatus` 2초 조회, [멈춤] `inferStop` | LLM |
| B-102 | ② | 확인 저장 | `candSave` | 조회 이상(담당자도) |
| B-103 | ② | 유추 값 그대로 확인 | `candSave`(유추 값을 확정 값으로) | 〃 |
| B-104 | ② | 등록 / 확인함 일괄 등록 | `candRegister` | 편집 |
| B-105 | ② | 보류 / 반려 | `candHold`·`candReject` | 편집 |
| B-106 | ② | 참고 사전 올리기 | `refUpload` | 편집 |
| B-107 | ② | 추천 찾기 / 합성어 직접 추가 | `compoundSuggest` / `candSave`(조치 합성어) | 편집 |
| GB-101 | ② | [별칭으로 등록] (KURE 행) | `registerAlias` — 확인 창 없음 | 편집 |
| GB-102 | ② | [등록 취소] | `cancelAlias` | 편집 |
| B-201 | ③ | 사전에 있는 것 일괄 연결 / 새 컬럼 일괄 저장 | `mapSave` | 편집 |
| B-202 | ③ | 같은 뜻으로 묶기 | `groupSame` | 편집 |
| B-203 | ③ | 도메인 초안 등록 | `domainDraft` | 편집 |
| GB-201 | ③ | [대체] / [대체 취소] | `numReplace`·`numCancel` | 편집 |

- 권한 「편집」= 표준 관리자, 「LLM」= 표준 관리자(사용량 때문에 따로 둠), 「조회」= 담당자 포함.
- B-008 ~ B-012 의 자리(탭·상세·팝업)는 화면 시안에서 정한다. 동작·권한은 이 표와 같다.

### 6.2 서버 동작(action)

| action | 입력 | 출력 | 트랜잭션 |
|---|---|---|---|
| `search` | 조회조건, 쪽 | COLUMN_NAME 묶음 행, 전체 수, 상태별 수 | OASIS |
| `tables` | COLUMN_NAME, 필터 | 테이블 행 | OASIS |
| `view` | COLUMN_NAME | 상세(분해·참고사항·다음 할 일) | OASIS |
| `upload` | 회차 ID(첫 묶음은 없음), 파일명, 행 묶음, 마지막 여부 | 회차 ID, 새로·바뀜·없어진 수 | OASIS(묶음마다) |
| `uploadType` | 행 묶음 | 채운 행 수, 못 찾은 행 수 | OASIS |
| `clean` · `split` | 묶음 크기 | processed·remaining·done | OASIS(묶음마다, LLM 없음) |
| `editClean` | 기존 컬럼 ID 목록, 다듬은 설명 | 다시 분해 결과 | OASIS |
| `hold` · `exclude` · `release` | ID 목록, 사유 | 바뀐 수 | OASIS |
| `candSearch` · `candView` | 조건 / 대상 ID | 목록 / 상세(KURE 후보 포함) | OASIS |
| `registerAlias` · `cancelAlias` | 대상 ID, 용어 ID | 등록 결과, 다시 분해한 컬럼 수 | OASIS |
| `inferStart` · `boundaryStart` | 대상 ID 목록 또는 전체 | 작업 ID | OASIS(작업만 넣음, LLM 은 실행기 — 설계 §9.2) |
| `inferStatus` · `inferStop` | 작업 ID | 처리·남음·실패·지금 낱말·모델 | OASIS(메모리) |
| `candSave` · `candRegister` · `candHold` · `candReject` | 대상 ID, 확정 값 | 결과, 다시 분해 수 | OASIS |
| `refUpload` | 출처, 행 묶음 | 적재 수 | OASIS |
| `compoundSuggest` | 기준 비율 | 추천 행 | OASIS |
| `mapSearch` · `groupSame` · `domainDraft` · `numReplace` · `numCancel` | §5 | 결과 | OASIS |
| `dictSearch` | `keyword`, `limit`(기본 50, 최대 200) | `rows[]` 사전 컬럼(`colId`·`columnName`·`physName`·`domainId`·`domainName`·`dataType`·`length`·`scale`). 논리명·물리명 부분 일치, 대소문자 무시, 같은 물리명·논리명이 맨 앞 | OASIS |
| `mapSave` | `lgcColIds` 또는 `columnName`, `target` = `{colId}` 또는 `{logical, phys}`, `force` | `colId`·`created`·`mapped` | OASIS |
| `mapCancel` | `lgcColIds` 또는 `columnName` | `canceled` | OASIS |
| `targetAdd` · `targetRemove` | `columnNames`, `lgcColIds` | `added` / `removed` | OASIS |
| `targetSearch` | `keyword`, `mapStat`(`ALL`·`UNMAPPED`·`DRAFT`·`CONFIRMED`·`MIXED`), 쪽(기본 200) | 묶음 행·`totalCount`·`counts` — §6.4 | OASIS |
| `mapSaveBatch` | `items[]` = `{lgcColIds, target, force}` | `results[]`(`index`·`ok`·`colId`·`created`·`mapped`·`message`·`code`)·`okCount`·`failCount`. `code` 는 실패 항목의 오류 코드로 OASIS 응답 `meta.code` 와 같다(예: 같은 물리명·다른 논리명 `MDM019`, 미등록 낱말 `MDM017`). 성공 항목은 null | 항목마다 따로(앞 항목은 뒤 항목이 실패해도 남음) |
| `tokenSim` | `columnName`, `cleanCmt`(없으면 대표 설명) | `tokens[]`(`seq`·`surface`·`status`·`termId`·`termName`·`abbr`·`matchScore`·`candidates[]`)·`encoderEnabled`·`model` | OASIS(읽기) |

### 6.3 사전 맵핑(`mapSave`·`mapCancel`)

- 맵핑 단위 = 기존 컬럼 행(`LGC_COL_ID`). 같은 COLUMN_NAME 의 행끼리 다른 사전 컬럼에 이을 수 있다. 목록·상세는 「여러 개」로 보인다.
- 대상 행: `lgcColIds` 를 주면 그 행. 비우면 `columnName` 의 행 중 제외·보류가 아닌 행. 해제는 `columnName` 의 맵핑된 행 전체.
- `target.colId`: 사람이 고른 사전 컬럼에 그대로 잇는다. 분해 결과·용어 대기 여부·이름이 같은지 보지 않는다(강제 연결).
- `target.logical`·`phys`:
  - 사전에 같은 물리명이 있고 논리명도 같으면 그 컬럼에 잇는다.
  - 물리명은 같고 논리명이 다르면 막는다(XV-204). `force` = true 면 그 컬럼에 잇는다.
  - 사전에 없으면 컬럼 사전 저장(`columnMng` `save`)으로 새로 만든다. 논리명 낱말이 모두 등록 용어여야 한다(XV-201). 도메인·타입은 비운다.
- 결과: 행마다 맵핑 규칙(`TB_MDM_COL_MAP_RULE`)을 하나 둔다(초안 `DRAFT`). 이미 있으면 사전 컬럼만 바꾼다. 행 상태 → 「이름 확정」(보류 행은 보류 그대로).
- 확정된 맵핑 규칙(`CONFIRMED`), 「규칙 확정」·「이관 끝」 행은 바꾸지도 풀지도 않는다(XV-205). 제외 행은 잇지 않는다(XV-206).
- 해제: 초안 규칙을 지우고 「이름 확정」 행을 분해 결과 상태(용어 대기·분해 끝)로 되돌린다. 사전 컬럼은 지우지 않는다.
- 누가 맵핑했는지는 맵핑 규칙의 감사 칸(생성·수정 사번·일시)에 남는다. 강제 연결 여부 칸은 따로 두지 않는다 — 분해 안과 다른지는 상세 `propDiff` 로 본다.
- 다른 동작과의 관계:
  - 다시 분해(`split`·`editClean`): 「이름 확정」 이후 행은 상태·맵핑을 그대로 두고 분해 안(`PROP_*`·`SPLIT_JSON`)만 바꾼다.
  - 보류·제외: 맵핑을 그대로 둔다. 되돌리기(`release`)는 맵핑이 있으면 「이름 확정」, 확정 규칙이 있으면 「규칙 확정」으로 돌아간다.
  - 다시 올리기에서 「원본에 없음」으로 빠졌던 행이 다시 오면 맵핑이 있을 때 「이름 확정」으로 돌아온다.

### 6.4 등록 대상(`targetAdd`·`targetRemove`·`targetSearch`·`mapSaveBatch`)

- 사람이 고른 기존 컬럼을 「등록 대상」으로 모아 두고 한 화면에서 맵핑한다. `TB_MDM_LGC_COL.REG_TGT_YN`·`REG_TGT_AT`·`REG_TGT_BY`(mdm V24).
- 넣기는 제외·보류 행을 건너뛴다. 빼도 맵핑은 남는다.
- 목록 단위 = (COLUMN_NAME, 다듬은 설명 — 없으면 원문). 상세의 설명 묶음과 같다.
- 목록 행: `key`·`columnName`·`cleanCmt`·`comments`·`rowCnt`·`tableCnt`·`lgcColIds`·`propLogical`·`propPhys`·`placeholder`·`unknownWords`(용어 대상 낱말, 숫자 뺌)·`dictColId`·`dictColName`·`dictStat`(같은 물리명 사전 컬럼의 ID·논리명·있음 여부)·`mapColId`·`mapColName`·`mapColPhys`·`mapStat`(없음·초안·확정·섞임)·`typeText`.
- 여러 건 저장은 항목마다 트랜잭션을 따로 연다. 실패 항목은 `message` 로 알리고 나머지는 저장한다.
- 목록 행에 낱말 표시 `tokens` 도 싣는다(§6.5).

### 6.5 사전에 없는 낱말 표시(`search`·`targetSearch`)

2026-12-21 사용자: 「컬럼 사전에서 각 용어를 찾지 못하는 것은 표시해줘」.

- `search` 행·`targetSearch` 행에 `unknownWords`(사전에 없는 낱말, 숫자만인 낱말 뺌)와 `tokens` = `[{surface, status}]` 를 싣는다.
- 분해는 저장된 `SPLIT_JSON` 을 읽는다. 다시 분해하지 않는다. `search` 는 대표 다듬은 설명(`cleanCmt`)과 같은 행의 분해, `targetSearch` 는 그 묶음의 분해.
- `status`:

| 값 | 뜻 | 엔진 값 |
|---|---|---|
| `TERM` | 등록 용어 표기 | `MATCHED`·`SYNONYM` 중 근거 `NAME` |
| `ALIAS` | 등록 용어의 별칭 | 근거 `ALIAS` |
| `SYNONYM` | 등록 용어의 동의어 | 근거 `SYNONYM` |
| `CANDIDATE` | 용어 대상(등록 전) | `CANDIDATE` |
| `UNKNOWN` | 사전에 없음 | `UNKNOWN`·`NO_ABBR`, 고른 용어가 없는 `AMBIGUOUS` |
| `NUMBER` | 숫자만(용어가 필요 없음) | `numeric` = true |
## 7. 상태

### 7.1 기존 컬럼 상태(`PROC_STAT`)

미처리 `NEW` → 용어 대기 `TERM_WAIT` → 분해 끝 `SPLIT` → 이름 확정 `NAMED` → 규칙 확정 `RULED` → 이관 끝 `MIGRATED`. 옆 상태 보류 `HOLD`, 제외 `EXCLUDED`. 뜻은 설계 §6.

- `split` 결과로 `TERM_WAIT`·`SPLIT` 이 정해진다. 용어 등록 뒤 다시 분해하면 `TERM_WAIT` → `SPLIT`.
- 사람 맵핑(`mapSave`)은 용어 대기·분해 끝 행을 「이름 확정」으로 바꾼다. 해제하면 분해 결과 상태로 돌아간다(§6.3).
- `NAMED` 이후 행의 설명을 고쳐 다시 분해해도 상태와 맵핑은 그대로다. 분해 안만 바뀌고, 이은 사전 컬럼과 다르면 상세에 「분해 안과 다름」이 보인다.

### 7.2 용어 대상 상태(`CAND_STAT`)

유추 전 `NEW` → 유추됨 `INFERRED` → 확인함 `CONFIRMED` → 등록 끝 `REGISTERED`. 옆 상태 보류 `HOLD`, 반려 `REJECTED`.

- 다시 유추해도 확정 값이 있는 칸은 덮지 않는다.
- [별칭으로 등록]은 어느 상태에서든 바로 `REGISTERED`. [등록 취소]는 그 전 상태로.

### 7.3 역할별 버튼

| 역할 | 조회 | 확인 저장 | 편집 | LLM |
|---|---|---|---|---|
| `MDM_STD_ADMIN` | ○ | ○ | ○ | ○ |
| `MDM_STEWARD` | ○ | ○ | × | × |

## 8. 입력값 검증

### 8.1 올리기

| ID | 조건 | 메시지 |
|---|---|---|
| XV-001 | 머리 줄에 `OWNER`·`TABLE_NAME`·`COLUMN_NAME` 이 없음 | `엑셀 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME 이 있어야 합니다.` |
| XV-002 | 세 값 중 빈 값 | 그 행은 건너뛰고 건수로 알림 `빈 값이 있는 행 n개는 건너뛰었습니다.` |
| XV-003 | 같은 키 행이 파일 안에 두 번 | 뒤 행 사용, 건수 알림 |

### 8.2 용어 대상 자동 검사(저장은 막지 않음, 등록은 막음)

| ID | 검사 | 등록 |
|---|---|---|
| XV-101 | 약어가 사전의 다른 용어와 같음(대소문자 무시) | 경고 — termMng 규칙대로 저장은 됨 |
| XV-102 | 약어가 다른 용어 대상과 같음 | 경고 |
| XV-103 | 단일어 약어에 `_` | 막음(D-172 결정 11) |
| XV-104 | 조치 별칭·동의어인데 대표 용어 없음 | 막음 |
| XV-105 | 조치 합성어인데 구성 용어 중 미등록 | 막음 |
| XV-106 | 용어명 빈값(새 용어·합성어) | 막음 |

### 8.3 사전 대응

| ID | 조건 | 메시지 |
|---|---|---|
| XV-201 | 구성 낱말 중 용어 대상(미등록)이 있음 | `용어 대상 「…」이(가) 아직 등록되지 않았습니다.` — 저장 안 함 |
| XV-202 | 새 물리명이 50자 넘음 | columnMng 규칙 그대로 |
| XV-203 | 같은 뜻으로 묶기에서 다른 물리명끼리 묶음 | 하나를 고르게 함 |
| XV-204 | 새 이름의 물리명이 사전에 있는데 논리명이 다름(`force` 없음) | `물리명 X 은(는) 사전에 「Y」(으)로 있습니다. 그 컬럼에 그대로 이으려면 강제 연결을 고르세요.` (MDM019) |
| XV-205 | 확정된 맵핑 규칙이 있거나 규칙 확정·이관 끝 행 | `확정된 맵핑 …` — 바꾸지 않음 |
| XV-206 | 제외 행을 맵핑 | `제외한 기존 컬럼 …` — 바꾸지 않음 |

- XV-201 문구 뒤에 「용어를 먼저 등록하거나 사전에 있는 컬럼을 골라 이으세요.」를 붙인다. 사전에 있는 컬럼을 고르면(`target.colId`) 용어 대기 행도 이을 수 있다.
## 9. 메시지(알림)

| 상황 | 문구 |
|---|---|
| 올리기 끝 | `n행을 읽었습니다. 새로 n · 바뀜 n · 원본에 없음 n` |
| 분해 끝 | `설명 n종을 분해했습니다. 용어 대기 n행 · 분해 끝 n행 · 새 용어 대상 n개` |
| 별칭 등록 | `「…」을(를) 용어 「…」의 별칭으로 추가했습니다. 다시 분해한 컬럼 n개` |
| LLM 꺼짐 | `LLM 설정이 없어 유추할 수 없습니다. KURE 후보와 직접 입력으로 진행하세요.` |
| 유추 진행 | `유추 중 n / n (실패 n) — 모델 …` |

## 10. 미결(GAP)

| ID | 내용 | 처리 |
|---|---|---|
| GAP-001 | 큰 덩어리 먼저 분해를 컬럼 관리 화면에도 쓸지 | 사용자 결정 전까지 이 화면만 |
| GAP-002 | 유추 작업 실행기는 서버 한 대 기준 | 서버가 늘면 작업 행 잠금 |
| GAP-003 | 테이블 묶음 앞 조각 규칙(M47·APS …) | 적재 실측으로 확정 |
| GAP-004 | 탭 ③의 타입 동률·길이 단계 | 설계 §14 기본값 |
| GAP-005 | 강제 연결 표시 칸 | 맵핑 규칙에 칸이 없다(V23). 감사 칸과 `propDiff` 로 본다. 필요하면 새 V 로 칸 추가 |
