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
| S-001 | 원천 시스템 | 단추 묶음 | 전체 | 전체 + 지금 올라온 시스템(`search.srcSystems`). 올릴 때 이름을 입력하고, 비우면 OWNER 로 정한다(2026-12-22, V29 로 값 제한 제거) |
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

- 서버 쪽 쪽 나누기(한 쪽 [200]행), 정렬은 컬럼명 순(2026-12-23).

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
| D-005 | 참고사항 | 기본 접힘, 제목에 건수. 참고 사전(제미나이)에서 낱말·유의어가 같은 항목. 「참고 자료일 뿐 — 기준은 DMES」 |
| D-006 | 다음 할 일 | 상태에 맞는 한 줄(예: 「용어 대상 약품·량 등록 뒤 다시 분해」) |
| D-007 | 사전 맵핑 | 행마다 이은 사전 컬럼(`maps`). 분해 안(`suggest` 논리명·물리명·같은 물리명 사전 컬럼 ID·가안 여부)과 다르면 표시(`propDiff`). [사전 컬럼 찾기]·[맵핑]·[맵핑 해제] — §6.3 |
| D-008 | 낱말 의미 유사도 | 분해 낱말마다 KURE 점수: 고른 용어 점수, 그 용어를 뺀 상위 10개 후보(5줄 높이, 스크롤)(`tokenSim`). 인코더가 꺼져 있으면 점수 없이 낱말만 |

## 4. 탭 ② 용어 대상·내용 유추

### 4.1 목록 (A-CAND)

| ID | 컬럼 | 설명 |
|---|---|---|
| G-101 | 낱말 | 사람 힌트가 있으면 옆에 「힌트」 표지 |
| G-109 | 옛 약어 | 첫째 옛 약어 단서(`candSearch.abbrHint`), 툴팁에 종류·행 수(`abbrHintKind`·`abbrHintRows`). 예: 링 → `SLV`. 등록 약어와 같으면 `FIN ✓`, 남은 조각(자리 불확실)이면 `COT ?` (2026-12-22) |
| G-110 | 주변 말 | 낱말과 앞·뒤 토큰을 이은 설명 글 중 행이 가장 많은 것(`candSearch.wordContext`). 예: 링 → 내경링 (2026-12-22) |
| G-102 | 출처 | 한글·영문·숫자 섞임 |
| G-103 | 걸린 설명·행 | 설명 n종 · 행 n |
| G-104 | 상태 | 유추 전·유추됨·확인함·등록 끝·보류·반려·나눔 |
| G-105 | 조치 | 별칭·동의어·새 용어·합성어·용어 아님 |
| G-106 | 유추 결과 | 「용어명 / 약어」 한 줄 |
| G-107 | 신뢰도 | 상·중·하 |
| G-108 | 검사 | 약어 겹침·영문명 겹침·대표 용어 없음 표시 |

- 열 순서: 낱말 · 옛 약어 · 주변 말 · 출처 · 걸린 설명·행 · 상태 · 조치 · 유추 결과 · 신뢰도 · 검사.
- 상태 탭: 전체·유추 전·유추됨·확인함·등록 끝·보류·반려·나눔.
- 머리: 회차, 남은 한글 모르는 낱말, 분해 안 끝난 설명, [다시 분해(전체)].

### 4.2 상세 (A-CDETAIL)

| ID | 항목 | 설명 |
|---|---|---|
| D-100 | 단추 줄 | 상세 머리 바로 아래, 본문이 스크롤돼도 위에 붙어 있다. [유추 다시]·[되돌리기]·[보류]·[반려(용어 아님)]·[나누기]·[낱말 바꾸기] … [유추 값 그대로 확인]·[확인 저장](주 단추, 오른쪽 끝). 나눔 대상은 [되돌리기]만 누를 수 있고 나눈 조각을 알림으로 보인다 |
| D-101 | 항목 표 | 조치·용어명·약어·영문명·정의·별칭(MES 안 다른 말)·동의어(다른 시스템 말)·대표 용어·구성 용어·나눌 조각(조치 「나누기」, 「a / b」 글) — 「LLM 유추」 칸(읽기)과 「확정 값」 칸(입력). 별칭·동의어 확정 칸은 칩 입력(`TokenChipInput`, 말마다 Enter·쉼표). 확정 칸을 고치면 「사람 수정」. 대표 용어 확정 칸은 KURE 후보가 먼저 보이고, 아래 「사전 찾기」 칸에 치면 0.3초 뒤 `termLookup` 결과(「발주 (PORD) · 사전」)를 선택지에 더한다 |
| D-107 | LLM 나누기 제안 | 유추 조치가 나누기(`SPLIT`)이고 등록 전이면 조각 칩(모델이 본 용어를 괄호로)과 [제안대로 나누기]. 누르면 나누기 창(B-111)이 제안 조각으로 열린다 |
| D-102 | KURE 후보 | 비슷한 용어 10개(5줄 높이, 스크롤): 용어명·약어·점수·찾은 근거, 행마다 [별칭으로 등록]. 점수가 기준(`kureGuide.wordNear` — KURE-v1 0.65, KURE-v3 0.45) 이상이면 진하게 |
| D-103 | 참고사항 | 참고 사전 항목. 약어는 「참고」 표시 |
| D-104 | 근거 | 첫 줄 「옛 약어 단서」 칩(「약어 · n행」, 행 많은 순 5개, 툴팁에 예 기존 컬럼명 3개, 없으면 「없음」)과 「주변 말」(`candView.abbrHints`·`wordContext`, 2026-12-22). 칩 모양은 종류(`kind`)마다 — 자리 맞춤은 보통, 등록 약어와 같음은 초록 「FIN ✓」, 남은 조각은 흐리게(앞말 「남은 조각(자리 불확실)」). 걸린 설명 예 표(설명 \| 기존 컬럼명 \| 사용 테이블, 5행 + [더 보기]) — 설명 안 낱말(`wordAt`, 없으면 처음 나온 자리)과 기존 컬럼명에서 그 행 낱말 자리 조각(`hintAt`)을 바탕색으로 강조하고, 자리 불확실(`hintKind` = `LEFTOVER`) 조각은 굵게. 사용 테이블은 원천 시스템 표지(MES·APS·DMES)와 테이블 이름 3개(소유자는 흐리게), 넘으면 「외 n」 — 전체 목록은 마우스오버. 자료는 `candView.sourceGroups`. 「LLM 근거」 줄과 신뢰도 표지(상·중·하), 「넣은 힌트」(그 유추에 넣은 `ai.hint`), 입력 항목 표지(비슷한 용어(임베딩)·llm-wiki 후보·약어 규칙·모델) |
| D-104a | 재분해·직접 맞추기 | 근거 머리 [재분해](이 낱말의 행만 다시 분해). 근거 표 「기존 컬럼명」 칸에 표지(자동 맞춤·자리 불확실·직접 맞춤 ✎)와 [직접 맞추기]. 누르면 행 아래에 편집 칸 — ① 설명 나누기(글자 사이 누르기) ② 약어 조각을 용어 칸에 넣기(끌어다 놓기, 또는 조각 누른 뒤 칸 누르기, Esc 취소) ③ 저장 범위(컬럼명·설명이 같은 행 모두 / 이 행만). [처음으로]·[자동으로 되돌리기]·[저장하고 유추 다시]·[맞춤 저장]. 등록 끝 용어도 가능(등록 약어는 그대로) (2026-12-23) |
| D-105 | 검사 결과 | §6.2 자동 검사. 걸린 검사는 「코드 + 문구」 목록 |
| D-106 | 힌트(유추에 넣음) | 사람 힌트 입력(2줄, 1,000자까지). [힌트 저장]·[힌트 넣고 유추 다시]. 확정 칸과 따로 「고치는 중」을 지켜, 유추가 끝나 상세를 다시 읽어도 치던 글을 지우지 않는다 |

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
| B-004 | ① | 경계 제안(LLM) | `boundaryStart`(진행은 `inferStatus`) | LLM |
| B-005 | ① | 용어 대조 실행 — 목록에서 체크한 컬럼명이 있으면 [용어 대조 실행 n] 으로 그 컬럼명의 행만 한 번에(`columnNames`, 건너뛴 행은 상태별로 알림), 없으면 확인 창 「체크한 행이 없습니다. 전체 n행을 다시 분해할까요?」(`dryRun` 의 `targetRows`) 뒤 전체 반복(2026-12-22) | `split` 반복 / `split {columnNames}` | 편집 |
| B-006 | ① | 보류 / 제외 / 되돌리기 | `hold`·`exclude`·`release` | 편집 |
| B-007 | ① | 엑셀 내려받기 | 지금 목록 | 조회 |
| B-008 | ① | 등록 대상 넣기 / 빼기 | `targetAdd`·`targetRemove` | 편집 |
| B-009 | ① | 사전 컬럼 찾기 | `dictSearch` | 조회 |
| B-010 | ① | [맵핑 등록](사전 컬럼 고르기, 또는 새 이름이 사전 컬럼과 같음 — 바로 맵핑) / [컬럼 등록 대상으로](새 이름 — 이름과 함께 담음, 이름이 없거나 `***` 면 `targetAdd` 로 이름 없이 담음) / 맵핑 해제(고른 행 또는 COLUMN_NAME 전체). 담은 뒤 MDM019 경고면 강제 연결을 묻고 `force` 로 다시 | `mapSave`·`targetAdd`·`mapCancel` | 편집 |
| B-011 | ① | 낱말 의미 유사도 보기 | `tokenSim` | 조회 |
| B-012 | 등록 대상 | 등록 대상 목록 / 여러 건 맵핑 저장 | `targetSearch` / `mapSaveBatch` | 조회 / 편집 |
| B-101 | ② | 선택 유추 / 유추 전 전체 | `inferStart` → `inferStatus` 2초 조회, [멈춤] `inferStop`. 단추 옆 「모델」 고르기(`inferStatus.models`, 기본 모델이 처음 값)의 `modelId` 를 같이 보낸다. 상세 [유추 다시]도 같은 모델. [선택 유추 실행]은 작은 창을 열어 힌트(선택)를 받는다 — 넣으면 `hint` 로 같이 보내 고른 낱말 모두에 저장한다(Enter = 실행, Shift+Enter = 줄바꿈) | LLM(진행 보기 `inferStatus` 는 조회) |
| B-102 | ② | 확인 저장 | `candSave` | 조회 이상(담당자도) |
| B-103 | ② | 유추 값 그대로 확인 | `candSave`(유추 값을 확정 값으로) | 〃 |
| B-104 | ② | 등록 / 확인함 일괄 등록 | `candRegister` | 편집 |
| B-105 | ② | 보류 / 반려 / 되돌리기 | `candHold`·`candReject`·`candRelease` | 편집 |
| B-115 | ② | 삭제(상세 D-100, 걸린 행 0·등록 끝·나눔 아님일 때만) / 선택 삭제 n(목록 머리, 체크한 대상) — 확인 창 「「낱말」 용어 대상을 지웁니다. 유추 값·확정 값도 지워집니다.」. 끝나면 지운 수와 건너뛴 대상·까닭을 알리고, 지운 대상이 상세에 떠 있으면 상세를 비운다 | `candDelete` | 편집 |
| B-106 | ② | 참고 사전 올리기 | `refUpload` | 편집 |
| B-107 | ② | 추천 찾기 / 합성어 직접 추가 | `compoundSuggest` / `compoundAdd` | 편집 |
| B-108 | ② | 용어 대상 모으기(이미 분해한 행) | `candCollect` 반복(`done` 까지) | 편집 |
| B-109 | ① | 용어 대상으로(고른 낱말) | `candAdd` | 편집 |
| B-114 | ① | LLM 띄어쓰기 제안(상세 「설명 고치기」) — 누르면 `retry` 로 넣고 1.5초마다 같은 글로 다시 묻는다(약 2분까지). 끝나면 제안 글과 [칸에 넣기], 실패면 까닭. 저장은 [고친 설명 저장](`editClean`) | `cleanSuggest` | 조회(담당자도) |
| B-111 | ② | 나누기(상세 D-100) — 창: 조각 입력(「/」, 처음 값 `candView.suggestParts`), 입력이 멈추면 조각마다 사전 있음(용어명·약어)·용어 대상·숫자(무시) 미리 보기, [나누기 저장] | `candSplit`(`dryRun` 미리 보기) | 확인 저장(담당자도) |
| B-112 | ② | 낱말 바꾸기(상세 D-100) — 창: 「바꿀 낱말」(처음 값 = 지금 낱말, 「/」 로 둘까지), 입력이 멈추면 덩어리마다 행 수·지금 → 바꾼 뒤 분해 미리 보기(모르는 조각은 「모름」)와 값 옮기기 안내(`carryNote`), [바꾸기]. 끝나면 새 대상(값을 옮겼으면 옮긴 대상)을 열고 안내를 알린다 | `candRename`(`dryRun` 미리 보기) | 확인 저장(담당자도) |
| B-113 | ①·② | 낱말로 자르기 — ① 단추 줄·② 위 단추 줄. 창: 「자를 낱말」(처음 값 = ① 검색어 「컬럼명·설명」이 한글이면 그 값, ② 목록 검색어), 입력이 멈추면 낱말이 든 행 수·사전 용어인지·설명별 지금 → 자른 뒤(최대 20) 미리 보기, [자르기 n행]. 끝나면 목록을 다시 읽는다 | `wordCut`(`dryRun` 미리 보기) | 확인 저장(담당자도) |
| B-110 | ② | 힌트 저장 / 힌트 넣고 유추 다시(상세 D-106) | `candHint` / `candHint` 뒤 그 낱말만 `inferStart` | 확인 저장(담당자도) / 유추 다시는 LLM |
| B-116 | ② | 재분해(상세 D-104a) / 재분해 n(목록 머리, 체크한 대상) | `split {candIds}` | 표준 관리자 |
| B-117 | ② | 맞춤 저장 / 저장하고 유추 다시 / 자동으로 되돌리기(D-104a) | `candHint {target:"align"}` / 뒤이어 그 낱말만 `inferStart` / `align` 빈 목록 | 확인 저장(담당자도) / 유추 다시는 LLM |
| GB-101 | ② | [별칭으로 등록] (KURE 행) | `candAliasQuick` — 확인 창 없음 | 편집 |
| GB-102 | ② | [등록 취소] | `candAliasCancel` | 편집 |
| B-201 | ③ | 사전에 있는 것 일괄 연결 / 새 컬럼 일괄 저장(컬럼 등록) | `mapSaveBatch` | 편집 |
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
| `clean` · `split` | 묶음 크기. `split` 은 `columnNames[]`·`lgcColIds[]`(체크 실행)·`dryRun`(수 세기)도 받는다 | processed·remaining·done. 체크 실행은 `checked`·`checkedRows`·`processed`(행 수)·`skippedRows`·`skipped{상태: 수}`·`notCleaned`·`orphansRemoved`, `dryRun` 은 `targetRows` | OASIS(묶음마다, LLM 없음) |
| `editClean` | 기존 컬럼 ID 목록, 다듬은 설명 | 다시 분해 결과 | OASIS |
| `hold` · `exclude` · `release` | ID 목록, 사유 | 바뀐 수 | OASIS |
| `candCollect` | `chunkSize`(기본 1,000, 최대 5,000), `restart` | `processed`·`linked`·`newCands`·`remaining`·`stuck`·`orphansRemoved`·`done` — §6.6 | OASIS(묶음마다) |
| `candAdd` | `words[]`, `lgcColIds[]`(없어도 됨) | `added`(새 대상 수)·`linked`(새 연결 수)·`candIds[]`(`words` 순) | OASIS |
| `candSearch` | `stat`, `keyword`, `page`, `pageSize`(기본 200, 최대 2,000 — 넘으면 `MDM021`. 화면은 「페이지당」 100·200·500·1,000·2,000 에서 고르고, 바꾸면 지금 조건으로 1쪽부터 다시 조회) | `rows[]`·`totalCount`·`counts`(`ALL`·상태별)·`progress`·`keywordInfo`(검색어가 있을 때 등록 판정) — §6.6 | OASIS(읽기) |
| `candView` | `candId` | `cand`·`ai`·`fix`·`sources[]`(최대 20)·`sourceGroups[]`(`columnName`·`comment`·`srcSys[]`·`tables[{owner, tableName}]`·`rowCnt`·`wordAt`·`hintAt[]`·`hintKind`, 행 많은 순 50묶음)·`abbrHints[]`(`abbr`·`rows`·`samples[]`·`kind`)·`wordContext`·`srcRowCnt`·`srcColCnt`·`srcDescCnt`·`kure[]`·`kureEnabled`·`refs[]`·`checks[]` — §6.6 | OASIS(읽기) |
| `candSave` | `candId`, `fix` 또는 `accept`=true | `candId`·`stat`(`CONFIRMED`)·`fix`·`checks[]` | OASIS — 역할 검사 없음(담당자도) |
| `candHint` | `candIds[]` 또는 `candId`, `hint`(비면 지움, 1,000자까지) | `changed`·`skipped`(등록 끝·반려라 뺀 수)·`hint`(다듬은 값) | OASIS — 역할 검사 없음(담당자도) |
| `candSplit` | `candId`, `parts[]`, `dryRun` | 미리 보기 `parts[]`(`part`·`kind` = `NUMBER`·`TERM`·`CAND`·`NEW`·`termId`·`termName`·`engAbbr`·`candId`·`candStat`). 저장이면 + `stat`(`SPLIT`)·`newCands`·`linked`·`resplit` | OASIS — 역할 검사 없음(담당자도) |
| `candRename` | `candId`, `newWords[]`(1~2개), `dryRun` | 미리 보기 `problem`(막는 까닭, 없으면 null)·`parts[]`(나누기 미리 보기와 같은 꼴)·`chunks[]`(`chunk`·`rows`·`before`·`after`·`afterUnknown`, 최대 30). 저장이면 `candId`·`word`·`newWords`·`created`·`linked`·`resplit`·`oldRemoved`·`oldLeft`·`candIds[]`·`carried`·`carriedTo`·`carriedFields[]`·`newKept`·`carryNote`. 미리 보기에도 `carry`·`carryTo`·`carryFields[]`·`newKept`·`oldLeft`·`oldRemove`·`carryNote` — §6.6 | OASIS — 역할 검사 없음(담당자도) |
| `wordCut` | `word`, `dryRun` | `word`·`term`(사전 용어인지)·`candId`(사전에 없을 때 대상 ID)·`rows`(낱말이 든 행 수)·`sample[]`(`cleanCmt`·`before`·`after`·`afterPhys`, 최대 20). 저장이면 + `created`·`resplit`·`newCands`·`orphansRemoved` — §6.6 | OASIS — 역할 검사 없음(담당자도) |
| `cleanSuggest` | `text`(1,000자까지), `modelId`(비면 기본 모델), `retry` | `status`(`RUNNING`·`DONE`·`FAILED`)·`text`(빈칸 정리)·`suggestion`·`error`·`model`·`modelId`. 같은 글·모델로 다시 부르면 진행·결과(메모리 30분), `retry` 면 실패를 버리고 다시 넣음. 제안에서 빈칸을 뺀 글이 원래 글과 다르면 `FAILED`. LLM 이 꺼져 있으면 `MDM021`(`LLM_DISABLED`) | OASIS(읽기) — LLM 호출은 전용 실행기(연결 없음) |
| `termLookup` | `keyword`, `limit`(기본 20, 최대 50) | `rows[]`(`termId`·`termName`·`engAbbr`·`engName`). 용어명·약어·영문명·별칭·동의어 부분 일치, 대소문자 무시, 같은 이름·약어 → 앞이 같은 것 → 짧은 이름 순. 검색어가 비면 빈 목록 | OASIS(읽기) |
| `candHold` · `candReject` · `candRelease` | `candIds[]`, `memo`(보류) | `changed`·`resplit`(반려·되돌리기)·`orphansRemoved`(되돌리기) | OASIS |
| `candDelete` | `candIds[]` | `deleted[]`(`candId`·`word`)·`skipped[]`(`candId`·`word`·`reason` 「걸린 행 n」·「등록 끝」·「나눔」·「없음」)·`deletedCount`·`skippedCount` — §7.2 | OASIS + 서버 역할 재검사(표준 관리자) |
| `candRegister` | `candIds[]` | `results[]`(`candId`·`ok`·`termId`·`message`·`code`·`warnings`·`resplit`·`stat`·`wordLeft`·`wordInTerm`)·`okCount`·`failCount` | 대상마다 따로(REQUIRES_NEW) |
| `candAliasQuick` | `candId`, `termId` | `candId`·`termId`·`warnings`·`synonymWarnings`·`resplit` | OASIS |
| `candAliasCancel` | `candId` | `candId`·`stat`(그 전 상태)·`warnings`·`resplit` | OASIS |
| `inferStart` · `boundaryStart` | `candIds[]` 또는 `all`, `modelId`(없으면 기본 모델), `hint`(`inferStart`, 고른 대상에만) | 작업 ID·`modelId`·`model`·`hinted`(힌트를 저장한 수) | OASIS(작업만 넣음, LLM 은 실행기 — 설계 §9.2). 힌트 저장은 줄에 넣기 전 따로 커밋 |
| `inferStatus` · `inferStop` | 없음 | `enabled`·`model`·`modelId`·`defaultModel`·`models[{id, label, model, isDefault}]`·`running`·`jobId`·`done`·`left`·`failed`·`skipped`·`current` | OASIS(메모리) |
| `refUpload` | `srcName`, `rows[]`(최대 5,000), `first`, `last` | `deleted`·`inserted`·`skipped`·`total`·`done` — §6.7 | OASIS(묶음마다) |
| `compoundSuggest` | `minRatio`(기본 0.7), `minRows`(기본 3) | `rows[]`(`word`·`abbrGroup`·`parts[]`·`hitRows`·`totalRows`·`existingTermId`·`candId`·`candStat`) | OASIS(읽기) |
| `compoundAdd` | `termName`, `abbrGroup`(예: `SHT_CNT`), `definition`(없어도 됨) | `termId`·`abbr`·`parts[]`·`removedAliasFrom[]`·`candId`·`resplit` | OASIS |
| `mapSearch` · `groupSame` · `domainDraft` · `numReplace` · `numCancel` | §5 | 결과 | OASIS |
| `dictSearch` | `keyword`, `limit`(기본 50, 최대 200) | `rows[]` 사전 컬럼(`colId`·`columnName`·`physName`·`domainId`·`domainName`·`dataType`·`length`·`scale`). 논리명·물리명 부분 일치, 대소문자 무시, 같은 물리명·논리명이 맨 앞 | OASIS |
| `mapSave` | `lgcColIds` 또는 `columnName`, `target` = `{colId}` 또는 `{logical, phys}`, `force` | 바로 맵핑: `colId`·`created`(false)·`mapped`. 담기(새 이름): `colId` null·`mapped` 0·`staged`(담은 행 수)·`regLogical`·`regPhys`·`warnings[]`(`code` MDM019·`message`·`dictColId`·`dictName`) — §6.3 | OASIS |
| `mapCancel` | `lgcColIds` 또는 `columnName` | `canceled` | OASIS |
| `targetAdd` · `targetRemove` | `columnNames`, `lgcColIds` | `added` / `removed` | OASIS |
| `targetSearch` | `keyword`, `mapStat`(`ALL`·`UNMAPPED`·`DRAFT`·`CONFIRMED`·`MIXED`), 쪽(기본 200) | 묶음 행·`totalCount`·`counts` — §6.4 | OASIS |
| `mapSaveBatch` | `items[]` = `{lgcColIds, target, force}` | `results[]`(`index`·`ok`·`colId`·`created`·`mapped`·`message`·`code`)·`okCount`·`failCount`. `code` 는 실패 항목의 오류 코드로 OASIS 응답 `meta.code` 와 같다(예: 같은 물리명·다른 논리명 `MDM019`, 미등록 낱말 `MDM017`). 성공 항목은 null | 항목마다 따로(앞 항목은 뒤 항목이 실패해도 남음) |
| `tokenSim` | `columnName`, `cleanCmt`(없으면 대표 설명) | `tokens[]`(`seq`·`surface`·`status`·`termId`·`termName`·`abbr`·`matchScore`·`candidates[]`·`candId`·`candStat`)·`encoderEnabled`·`model`. `candId`·`candStat` 은 그 낱말의 용어 대상(없으면 null) | OASIS(읽기) |

- `search` 조건에 `mapStat`(`ALL`·`UNMAPPED`·`DRAFT`·`CONFIRMED`·`MIXED`)이 있다. 행에는 묶음의 맵핑 상태 `mapStat` 을 싣는다 — 맵핑 없음 null, 사전 컬럼이 둘 이상이면 `MIXED`, 초안 규칙이 하나라도 있으면 `DRAFT`, 모두 확정이면 `CONFIRMED`.
- `view` 는 `regName`(`logical`·`phys`·`rowCnt`, 담은 사람 지정 이름 중 가장 많은 것, 없으면 null), `regTarget`(`Y`·`N`·`PART`, 목록 행과 같음)과 `candWords[]`(`word`·`candId`·`candStat`, 분해 낱말 중 용어 대상이 있는 것)를 싣는다.

### 6.3 사전 맵핑(`mapSave`·`mapCancel`)

- 맵핑 단위 = 기존 컬럼 행(`LGC_COL_ID`). 같은 COLUMN_NAME 의 행끼리 다른 사전 컬럼에 이을 수 있다. 목록·상세는 「여러 개」로 보인다.
- 대상 행: `lgcColIds` 를 주면 그 행. 비우면 `columnName` 의 행 중 제외·보류가 아닌 행. 해제는 `columnName` 의 맵핑된 행 전체.
- `target.colId`: 사람이 고른 사전 컬럼에 그대로 잇는다. 분해 결과·용어 대기 여부·이름이 같은지 보지 않는다(강제 연결).
- 낱말 구분(2026-12-21 사용자 「맵핑 등록하면 컬럼 등록 대상이 되어야」):
  - 맵핑 = 기존 컬럼 행 ↔ 사전 컬럼 연결(`TB_MDM_COL_MAP_RULE`).
  - 컬럼 등록 = 사전에 새 컬럼을 만드는 일(`columnMng` `save`). 탭 ③ [모두 등록]에서만 한다.
  - 등록 대상 = 컬럼 등록을 한 번에 하려고 담는 바구니(`REG_TGT_YN`).
- `target.logical`·`phys`(탭 ① 새 이름):
  - 사전에 같은 물리명이 있고 논리명도 같으면 그 컬럼에 바로 잇는다. `force` = true 여도 그 컬럼에 바로 잇는다.
  - 그 밖에는 사전 컬럼을 만들지 않고 담는다: 이름을 사람 지정 이름(`REG_LOGICAL`·`REG_PHYS`, mdm V27)으로 남기고 `REG_TGT_YN` = Y. 이미 대상이면 넣은 일시·사번은 그대로. 담은 행의 초안 맵핑은 지우고 「이름 확정」을 되돌린다. 보류 행은 건너뛰고(모두 보류면 막음) 제외 행은 막는다.
  - 물리명은 같고 논리명이 다르면 담고 `warnings` 에 MDM019 를 싣는다(XV-204 는 탭 ③ 에서 막음).
  - 논리명 200자·물리명 50자(사전 컬럼 물리명 길이)를 넘거나 `***` 가 있으면 막는다. 모르는 낱말 검사(XV-201)는 탭 ③ 에서 한다.
- `mapSaveBatch`(탭 ③) 항목의 새 이름: 같은 물리명·같은 논리명이면 잇고, 논리명이 다르면 막는다(XV-204, `force` 면 잇는다). 사전에 없으면 컬럼 사전 저장으로 새로 만든다. 논리명 낱말이 모두 등록 용어여야 한다(XV-201). 도메인·타입은 비운다.
- 바로 맵핑한 결과: 행마다 맵핑 규칙(`TB_MDM_COL_MAP_RULE`)을 하나 둔다(초안 `DRAFT`). 이미 있으면 사전 컬럼만 바꾼다. 행 상태 → 「이름 확정」(보류 행은 보류 그대로). 사람 지정 이름은 비운다. 등록 대상 표시는 그대로 둔다(탭 ③ 은 맵핑 상태를 보인다).
- 확정된 맵핑 규칙(`CONFIRMED`), 「규칙 확정」·「이관 끝」 행은 바꾸지도 풀지도 않는다(XV-205). 제외 행은 잇지 않는다(XV-206).
- 해제: 초안 규칙을 지우고 「이름 확정」 행을 분해 결과 상태(용어 대기·분해 끝)로 되돌린다. 사전 컬럼은 지우지 않는다.
- 누가 맵핑했는지는 맵핑 규칙의 감사 칸(생성·수정 사번·일시)에 남는다. 강제 연결 여부 칸은 따로 두지 않는다 — 분해 안과 다른지는 상세 `propDiff` 로 본다.
- 다른 동작과의 관계:
  - 다시 분해(`split`·`editClean`): 「이름 확정」 이후 행은 상태·맵핑을 그대로 두고 분해 안(`PROP_*`·`SPLIT_JSON`)만 바꾼다.
  - 보류·제외: 맵핑을 그대로 둔다. 되돌리기(`release`)는 맵핑이 있으면 「이름 확정」, 확정 규칙이 있으면 「규칙 확정」으로 돌아간다.
  - 다시 올리기에서 「원본에 없음」으로 빠졌던 행이 다시 오면 맵핑이 있을 때 「이름 확정」으로 돌아온다.

### 6.4 등록 대상(`targetAdd`·`targetRemove`·`targetSearch`·`mapSaveBatch`)

- 사람이 고른 기존 컬럼을 「등록 대상」으로 모아 두고 한 화면에서 맵핑한다. `TB_MDM_LGC_COL.REG_TGT_YN`·`REG_TGT_AT`·`REG_TGT_BY`(mdm V24), 사람 지정 이름 `REG_LOGICAL`·`REG_PHYS`(mdm V27).
- 넣기는 제외·보류 행을 건너뛴다. 빼면 사람 지정 이름도 비운다. 맵핑은 남는다.
- 탭 ③ 새 이름 칸의 처음 값 = 사람 지정 이름(「사람 지정 이름」 배지), 없으면 가안. 같은 물리명 사전 컬럼(`dictColId`)도 이 이름으로 찾는다.
- 목록 단위 = (COLUMN_NAME, 다듬은 설명 — 없으면 원문). 상세의 설명 묶음과 같다.
- 목록 행: `key`·`columnName`·`cleanCmt`·`comments`·`rowCnt`·`tableCnt`·`lgcColIds`·`propLogical`·`propPhys`·`placeholder`·`unknownWords`(용어 대상 낱말, 숫자 뺌)·`dictColId`·`dictColName`·`dictStat`(같은 물리명 사전 컬럼의 ID·논리명·있음 여부)·`mapColId`·`mapColName`·`mapColPhys`·`mapStat`(없음·초안·확정·섞임)·`typeText`·`regLogical`·`regPhys`(묶음에서 가장 많은 사람 지정 이름)·`regCnt`(사람 지정 이름이 있는 행 수).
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

### 6.6 용어 대상(`cand*`)

- 모으기:
  - `split`·`editClean` 과 등록 뒤 다시 분해가 그 행의 모르는 낱말을 용어 대상으로 넣고 행에 잇는다(`TB_MDM_TERM_CAND`·`TB_MDM_TERM_CAND_SRC`). 결과의 `newCands` 가 새 대상 수다.
  - 대상 낱말 = 정방향 분해의 `UNKNOWN` 토큰(숫자만인 낱말 뺌). 역분해(설명 없음)와 `NO_ABBR`(약어만 없는 등록 용어)는 넣지 않는다.
  - 붙여 쓴 모르는 덩어리는 사전 최장 일치로 다시 잘라 덮지 못한 조각만 모은다(숫자 무시). 덮인 조각이 없으면 덩어리 그대로다(설계 §8.4 「덩어리 나누기」).
  - 이관 분해는 덩어리를 조각으로 자른다(2026-12-21). 사전 낱말이 일부만 덮는 덩어리도 아는 조각은 용어로, 남은 조각만 모르는 낱말로 남긴다(병합그룹일련번호 → 병합|그룹|일련|번호, `***_GRP_SEQ_NO`). 컬럼 관리 화면은 그대로다.
  - 사람이 넣은 열린 대상(`MANUAL_YN = 'Y'`, 나누기·낱말 바꾸기·낱말로 자르기)은 이관 분해의 추가 낱말이다. 분해·다시 분해·모으기의 조각 자르기가 모두 쓴다. 약어는 `***` 이고 그 행은 용어 대기로 남는다. 자동으로 모은 대상은 쓰지 않는다.
  - 빈 대상 정리: `candCollect` 의 `done` 호출·`split` 마지막 묶음·나눔 되돌리기 뒤, 걸린 행이 없고 손대지 않은 유추 전 대상(`MANUAL_YN = 'N'`, 유추 값·확정 값·힌트·메모·유추 실패 없음)을 지운다(`orphansRemoved`).
  - `candCollect` 는 이미 분해한 행에 대해 같은 일을 한다. 대상 = 모르는 낱말이 있고 걸린 대상이 없는 행. `restart` 는 열린 대상의 연결을 지우고 다시 잇는다. 한 묶음에서 하나도 잇지 못하면 `stuck` 에 남은 수를 싣고 `done` = true 로 멈춘다.
- 목록 행(`candSearch`): `candId`·`word`·`stat`·`srcColCnt`·`srcRowCnt`·`srcDescCnt`·`aiTermName`·`aiAbbr`·`aiAction`·`aiConfidence`·`fixAction`·`fixTermName`·`fixAbbr`·`termId`·`inferErr`·`memo`·`hint`·`hasHint`·`checkCodes`(걸린 검사 코드, 등록 전 대상만)·`abbrHint`·`abbrHintRows`·`abbrHintKind`·`wordContext`(옛 약어·주변 말, 아래 「단서」). 걸린 행 많은 순.
- 컬럼 등록 판정(탭 ① 상세, 화면 계산, 2026-12-22): 등록되지 않은 낱말을 `view.candWords` 의 상태로 나눈다. 모두 `CONFIRMED` 이면 「용어 사전 등록만 남음」(안내 색, [용어 대상으로]·임베딩 추천 없음), 하나라도 아니면 「컬럼 등록 불가 — 미등록 낱말 n개」(확인함 낱말은 따로 한 줄). [용어 대상으로]는 열린 대상(`NEW`·`INFERRED`·`CONFIRMED`·`HOLD`)이 아닌 낱말만 올린다. 새 사전 컬럼은 용어 사전에 등록한 뒤에만 만든다(XV-201 그대로).
- 등록 용어 행(`candSearch.terms`, 2026-12-23): 검색어가 든 등록 용어를 `termLookup` 과 같은 조건으로 20건까지 함께 반환한다. 상태 조건이 없거나 `REGISTERED` 인 첫 쪽만이다. 화면은 `candId` = 용어 ID 의 음수인 수정 불가 행으로 목록 맨 위에 붙이고, 누르면 오른쪽에 용어 관리 상세와 같은 항목을 읽기 전용으로 표시한다(`TermReadPane.tsx`). 같은 이름의 용어로 등록 끝난 대상이 보이면 뺀다. `totalCount`·`counts` 에는 넣지 않는다.
- 등록 판정(`candSearch.keywordInfo`, 2026-12-22): 용어 대상은 사전에 없는 낱말만 모으므로 등록된 낱말(「시험」)을 찾으면 목록이 비어, 등록해야 하는지 알 수 없었다. 검색어가 없으면 null.
  - `word`, `verdict` = `TERM`(같은 용어명·약어·별칭·동의어가 사전에 있음, `terms[{termId, termName, abbr, sameBy, systems[]}]` 최대 5) → `CAND`(용어 대상에 있음, 상태 조건과 상관없음, `candId`·`candStat`) → `COVERED`(등록된 용어로 모두 잘림, `parts[]`) → `NEW`(등록해야 함, `parts[]`) 순으로 판정한다. 영문자만인 낱말은 쪼개지 않는다.
  - 화면은 목록 위 안내(`lgc-cand-keyword`)와 빈 목록 글로 보인다. `TERM` 은 [용어 관리에서 보기](등록 용어 행이 목록에 보이면 안내하지 않음, 2026-12-23), `COVERED`·`NEW` 는 [용어 대상에 넣기](`candAdd`). 찾은 낱말이나 비슷한 대상이 목록에 있으면 `CAND`·`NEW` 안내는 보이지 않는다.
- 진행(`progress`): `unknownLeft`(걸린 행이 있는 열린 대상 중 한글 낱말 수)·`openCands`(열린 대상 수)·`colsBlocked`(용어 대기 행 수)·`descsBlocked`(용어 대기 설명 종류 수).
- 상세(`candView`):
  - `sources[]` = `lgcColId`·`srcSys`·`owner`·`tableName`·`columnName`·`comments`·`cleanCmt`·`seq`.
  - `kure[]` = `termId`·`termName`·`abbr`·`score`(10개). 인코더가 꺼지면 빈 목록이고 `kureEnabled` = false.
  - `refs[]` = 참고 사전에서 단어가 같거나 유의어에 든 행(`via` = `WORD`·`SYNONYM`).
  - `checks[]` = `code`·`ok`·`level`(`BLOCK`·`WARN`)·`message`. 확정 값, 없으면 유추 값 기준(§8.2).
  - `ai`·`fix` = 유추 값·확정 값(JSON 을 푼 것). 대표 용어가 있으면 `repTermName`(「발주 (PORD)」)을 붙인다. `ai.hint` = 그 유추에 넣은 사람 힌트.
  - `cand.hint` = 지금 저장한 사람 힌트(다음 유추에 넣음).
  - `sourceGroups[]` 에 `parts[{surface, abbr, at[]}]`(직접 맞추기 처음 값)·`aligned`·`tables[].lgcColId`(2026-12-23). `candHint {candId, target:"align", lgcColIds[], align[{surface, at[]}], sameRows}` → `{changed, resplit, newCands, left}`, 저장 칸 `TB_MDM_LGC_COL.MANUAL_ALIGN`(V30). `inferStart` 는 유추 전 걸린 행을 다시 분해하고 행이 없어진 낱말을 `cleared` 로 준다.
  - `abbrHints[]` = 옛 약어 단서 `{abbr, rows, samples[], kind}`(5개, 예 기존 컬럼명 3개). `wordContext` = 주변 말.
  - `sourceGroups[].wordAt` = 설명 안 낱말 자리 `[시작, 끝)`(분해 토큰 자리, 없으면 처음 나온 자리, 못 찾으면 null). `hintAt[]` = 그 행 컬럼명에서 낱말 단서 조각 순번(`_` 로 나눈 빈 아닌 조각, 0부터), `hintKind` = 그 행 단서 종류.
- 단서(`LgcCandClues`, 2026-12-22): 유추 입력의 약어 단서와 같은 계산을 화면도 쓴다.
  - 옛 약어 단서 = 행마다 설명 분해 토큰과 기존 컬럼명 조각을 자리로 맞춰 낱말 토큰 자리에 놓인 조각(`LgcCandClues.clue`). 「컬럼명 조각 − 아는 약어」 로 남은 조각을 모두 단서로 보던 처음 계산은 다른 모르는 낱말의 조각까지 붙였다(예 FINISH 단서에 Coater 의 `COT`).
  - 종류 — `ALIGNED`(낱말 자리 조각), `MATCHES_TERM`(낱말이 이미 용어이고 그 자리 조각이 등록 약어와 같음, 예 FINISH → `FIN`), `LEFTOVER`(자리를 못 맞춘 남은 조각).
  - 고정점 — 아는 토큰 약어와 같은 조각(끝 숫자 허용 `CD2` ~ `CD`), 표기와 같은 조각(`TOP`·`L2`), 숫자 토큰과 같은 숫자 조각, 아는 약어와 글자 순서로 닮은 조각(약하게, `SMPL` ~ `SAMPLE`). 순서를 지키는 묶음 중 점수가 가장 큰 것, 같으면 뒤 고정점.
  - 낱말이 든 틈 — 숫자 토큰·숫자 조각은 빼고 조각 끝 숫자가 설명 숫자와 같으면 뗀다(`SPD1` → `SPD`). 아는 토큰이 없으면 모르는 토큰 1개 = 조각 전부(`TOP_HUE`), 모르는 토큰 수 = 조각 수면 하나씩. 아는 토큰이 있으면 모르는 토큰 1개·조각 1개 = 그 토큰(`COIL_SLV_WGT` → 링 `SLV`), 전체 토큰 수 = 조각 수면 하나씩. 그 밖은 `LEFTOVER`. 낱말 토큰을 못 찾으면 처음 계산이 `LEFTOVER`.
  - 순서 — `ALIGNED`·`MATCHES_TERM` 을 한 무리로 행 수 많은 순. 둘 다 없을 때만 `LEFTOVER`(화면 「남은 조각(자리 불확실)」, 목록 「?」).
  - 등록 약어 — 대상 `TERM_ID` 의 약어, 없으면 사전이 낱말을 푸는 용어의 약어. 저장된 분해가 등록 전 것이어도 쓴다.
  - LLM 유추 입력 — `ALIGNED`·`MATCHES_TERM` 은 `abbrHints`, `LEFTOVER` 는 `abbrHintsUncertain`(자리 불확실, 있을 때만). 시스템 지시가 둘을 구분해 설명한다.
  - 로컬 L_MAIN(2026-12-22, 걸린 행이 있는 대상 1,789개, 사전 314 용어로 등록 약어 계산): `ALIGNED` 있음 1,498개(84%), `MATCHES_TERM` 있음 2개(둘 다 있음 1개 — Code: `NO` 자리 맞춤 5행·`CD ✓` 182행), 남은 조각만 255개, 단서 없음 35개.
  - 한계: 틈의 모르는 낱말이 하나면 조각을 모두 잇는다. 설명에 없는 말의 조각도 붙는다(예 상호 → `LST_TRST_DMD_NM`, 스판 → `SPAN_NO`). 여러 조각 단서가 첫째인 대상 254개(대부분 합성어 약어, 예 중간재 → `SEM_PRD`).
  - 주변 말 = 낱말 토큰(걸린 행 `SEQ`, 0 이면 표기가 같은 첫 토큰)과 바로 앞·뒤 토큰(숫자만 뺌)을 이은 설명 글. 행 수로 가장 많은 것.
  - 대상마다 제외 행을 뺀 걸린 행을 (기존 컬럼명, 설명)으로 묶어 행 많은 순 200묶음까지 사용한다(`CLUE_GROUP_LIMIT`). 유추 입력은 걸린 행 앞 30행(`LGC_COL_ID` 순, 제외 행 포함)이라 행이 많은 낱말은 순서가 다를 수 있다.
  - 목록은 그 쪽 대상만 한 번에 읽는다(`LgcTermCandStore.clueRows`, 500개씩 `IN`). 분해 결과(CLOB)는 DB 가 `JSON_TABLE` 로 토큰 칸만 풀어 짧은 글로 준다.
- 사람 힌트(`candHint`, 2026-12-21):
  - 낱말을 아는 사람이 유추에 힌트를 준다(예: 「ANN 은 소둔(Annealing) 약어」, 「Coater 는 도금 라인의 코팅 설비」). `TB_MDM_TERM_CAND.HINT`(mdm V25).
  - 유추 입력에 「담당자 힌트」로 넣는다. LLM 은 힌트를 자기 추측보다 앞세우지만, 힌트도 자료다 — 출력 모양·역할을 바꾸라는 글은 따르지 않는다(설계 §9.3).
  - 앞뒤 빈칸을 떼고, 비면 지운다. 등록 전 대상만 바꾸고 상태는 그대로다.
  - `inferStart` 의 `fixAction`(합성어 `COMPOUND` 만, 2026-12-23)은 담당자가 정한 조치다. 서버가 사전·확인함 대상으로 낱말을 나눠 구성 용어를 정하고 LLM 은 영문명·정의를 채운다. 상세의 조치를 합성어로 바꾸고 [유추 다시]·[힌트 넣고 유추 다시]를 누르면 보낸다.
  - `inferStart` 의 `hint` 는 고른 대상에 같은 힌트를 저장하고 유추한다. 비면 낱말마다 저장한 힌트를 그대로 쓴다. 전체 실행(`all`)에는 넣을 수 없다(MDM021).
- 확정 값(`fix`): `action`(`ALIAS`·`SYNONYM`·`NEW_TERM`·`COMPOUND`·`NOT_TERM`·`SPLIT`)·`parts`(나누기 조각)·`termName`·`engAbbr`·`engName`·`definition`·`aliases`·`synonyms`·`repTermId`·`partAbbrs`·`senseNo`. 저장하면 유추 값과 다른 칸 이름이 `edited` 에 남는다.
  - `aliases`(별칭, MES 안 다른 말)·`synonyms`(동의어, 다른 시스템 말)는 말 목록이다. 목록·쉼표 글 모두 받는다. 10개·한 말 100자까지, `{N}` 이 든 말은 막는다(MDM021). 용어명과 같은 말·겹친 말·별칭에 있는 동의어는 뺀다. 용어 아님은 비운다.
  - `accept` 면 유추 값(`AI_JSON`)의 두 목록을 그대로 옮긴다. 「사람 수정」은 말 묶음이 다를 때만이다(순서·대소문자 무시).
  - `checks[]` 에 `ALIAS_CLASH`·`SYNONYM_CLASH`(경고)가 더해진다 — 사전의 다른 용어 표기·별칭·동의어와 같은 말. 대표 용어(별칭·동의어 조치)와 등록 끝 대상이 만든 용어는 뺀다.
- 덩어리 나누기(`candSplit`, 2026-12-21): 조각을 이은 글자가 낱말과 같아야 한다(빈칸·대소문자 무시, 2개 이상, 아니면 MDM021). 사전에 있는 조각은 그대로, 나머지는 대상으로 만들어(`MANUAL_YN = 'Y'`) 덩어리의 걸린 행에 잇는다. 덩어리는 나눔(`SPLIT`)·확정 값 `{action: SPLIT, parts, prevFix}` — 분해 규칙이 되어 걸린 행을 다시 분해한다. 등록 전 상태(유추 전·유추됨·확인함·보류)만 나눈다.
- 낱말 바꾸기(`candRename`, 2026-12-21): 잘못 잘린 낱말(「누」)을 바른 낱말(「누계량」, 「누계/량」 처럼 둘까지)로 바꾼다.
  - 새 낱말 검사(MDM021): 지금 낱말과 같음·숫자만·`{N}`·200자 넘음·걸린 설명 어디에도 없음·지금 낱말을 품거나 겹치는 말이 없음.
  - 사전 낱말은 건너뛴다. 사전에 없으면 사람이 넣은 대상(`MANUAL_YN = 'Y'`)으로 만든다. 반려·나눔·등록 끝인 대상의 말은 막는다.
  - 새 낱말이 든 걸린 행만 다시 분해하고 다시 잇는다(`resplit`·`linked`). 새 낱말이 없는 행은 옛 낱말에 남는다(`oldLeft`).
  - 값 옮기기(2026-12-22, 「용자」 → 사용자): 옛 대상의 유추 값·확정 값·힌트·메모·상태(유추됨·확인함·보류, 그 전 상태 포함)를 새 낱말 대상 하나로 통째로 옮긴다(`carried`·`carriedTo`·`carriedFields`).
    - 새 대상 = 사전에 없는 새 낱말 중 옛 낱말을 품은 말 하나. 없으면 새 낱말이 하나뿐일 때 그 말. 못 정하거나 새 낱말이 모두 사전에 있거나 값이 나누기 조치면 옮기지 않는다.
    - 새 대상에 유추 값·확정 값이 있으면 새 대상 값을 두고 옮기지 않는다(`newKept`). 칸마다 섞지 않는다. 힌트·메모는 옛 값이 있으면 옛 값.
    - 옛 대상에 걸린 행이 남으면(일부 바꾸기) 값을 복사하고 옛 대상은 그대로 둔다.
  - 옛 대상은 걸린 행이 없을 때 지운다(`oldRemoved`). 값을 옮겼으면 그대로 지우고, 옮기지 않았으면 손대지 않았을 때(자동·확정 값·힌트·메모 없음)만 지운다. 새 대상이 값을 둔 경우 옛 대상은 남는다.
  - 결과와 미리 보기에 안내 글 `carryNote`(「유추 값·확정 값을 새 낱말 「사용자」로 옮겼습니다. 옛 낱말 「용자」는 지웠습니다.」)를 싣는다. 화면은 미리 보기 창과 끝 알림에 보인다.
  - 미리 보기(`dryRun`)는 막는 까닭을 `problem` 으로 돌려주고 쓰지 않는다. 값 옮기기 판단(`carry`·`carryTo`·`newKept`·`oldLeft`·`oldRemove`·`carryNote`)도 같이 준다. 등록 전 상태만 바꾼다.
- 낱말로 자르기(`wordCut`, 2026-12-21): 모든 다듬은 설명에서 낱말(「주문」)을 한 번에 잘라 낸다(주문량 → 주문|량, 주문환산폭 → 주문|환산|폭).
  - 낱말 검사(MDM021): 빈 값·숫자만·`{N}`·200자 넘음. 저장일 때 낱말이 든 행이 없으면 막는다.
  - 사전 용어(용어명·별칭·동의어, 영문자만이면 약어·영문명)면 대상을 만들지 않는다(`term` = true). 사전에 없으면 사람이 넣은 대상으로 만들거나 표시한다. 반려·나눔·등록 끝인 대상의 말은 막는다.
  - 대상 행 = 다듬은 설명에 낱말이 든 행(대소문자 무시) 중 미처리·용어 대기·분해 끝. 보류·제외·이름 확정 행은 바꾸지 않는다.
  - 대상 행을 모두 다시 분해·다시 잇는다. 남은 조각(량·환산)은 모르는 낱말로 모인다(`newCands`). 그 뒤 빈 대상 정리를 한다(`orphansRemoved`, 옛 덩어리 「주문량」).
  - 미리 보기(`dryRun`)는 행 수와 설명 미리 보기만 돌려준다(행 많은 설명 20개, 지금 → 자른 뒤 토큰·물리명).
- 등록(`candRegister`): 확인함 상태만. 막는 검사가 걸리면 그 대상만 실패한다.
  - 용어명이 낱말보다 길고 낱말을 품으면(재 → 재처리, 빈칸·대소문자 무시) 뜻이 여럿인 낱말로 본다. 새 용어·합성어 조치에만 쓴다.
    - 낱말을 별칭·동의어로 넣지 않는다.
    - 용어명(과 이번에 넣은 별칭·동의어)이 든 걸린 행만 다시 분해한다. 나머지 행은 낱말에 남는다(`wordLeft`).
    - 남은 행이 있으면 대상을 유추 전으로 되돌린다(확정 값·유추 값·힌트를 비움, `stat` = `NEW`). 메시지 「재처리 등록 — 「재」 는 남은 n행에 대상으로 남음」. 남은 행이 없으면 등록 끝.
    - 결과 행 `wordInTerm` 에 `WORD_IN_TERM` 경고 문구를 싣는다. 등록 결과 창 「내용」에 붙는다.

| 조치 | 용어 관리 경로 | 비고 |
|---|---|---|
| 별칭 `ALIAS` | `aliasOf` | 대표 용어에 낱말을 별칭으로. 확정 값의 다른 별칭·동의어도 하나씩 `aliasOf`·`synonymOf` |
| 동의어 `SYNONYM` | `synonymOf` | 대표 용어에 낱말을 동의어로. 다른 별칭·동의어는 별칭 조치와 같음 |
| 새 용어 `NEW_TERM` | `save` | 의미 번호 없으면 1. 확정 값 별칭·동의어를 같이 넣음. 낱말이 용어명과 다르면 낱말도 넣음 — 한글이 든 낱말은 별칭, 그 밖은 동의어. 한글 낱말이 용어명·확정 값 별칭·동의어의 일부(더 짧은 말)면 넣지 않고 결과 `wordFragment` 에 안내(조각 막기, 2026-12-22) |
| 합성어 `COMPOUND` | `save`(구성 용어) | 구성 용어는 구성 약어로 찾음. 정의가 비면 「구성 용어: A + B」. 별칭·동의어는 새 용어와 같음 |
| 나누기 `SPLIT` | 없음(`candSplit` 과 같음) | 조각을 이은 글자가 낱말과 같아야 함. 대상은 나눔, 조각은 용어 대상. 결과 `stat` = `SPLIT`·메시지 「나눔 — a / b」 |

- 등록 결과 행에 `aliases`·`synonyms`(이번에 넣은 말, 낱말 포함)가 더해진다. 결과 창 「내용」에 「별칭 …· 동의어 …」로 보인다.
- 별칭·동의어 조치의 다른 말은 낱말·대표 용어명과 같으면 건너뛴다. [등록 취소]는 낱말만 뺀다(다른 말은 남음).
| 용어 아님 `NOT_TERM` | 없음 | 반려 |

- 반려: 반려한 낱말은 분해 입력에서 빠진다(빈칸으로 나뉜 덩어리만, 대소문자 무시). 다듬은 설명은 그대로다. 걸린 행만 다시 분해한다.
- 되돌리기(`candRelease`): 보류·반려 대상을 그 전 상태로. 반려를 풀면 걸린 행을 다시 분해한다.
- [별칭으로 등록](`candAliasQuick`): 어느 상태에서든(등록 끝 빼고) 바로 등록 끝. 확정 값에 `{action: ALIAS, repTermId, quick: true}` 를 남긴다. 화면은 이 값으로 [등록 취소]를 보인다.
- [등록 취소](`candAliasCancel`): 조치가 별칭인 등록 끝 대상만. 용어 별칭에서 낱말을 빼고 그 전 상태로 돌린다. [별칭으로 등록]이 넣은 확정 값은 지운다.
- 합성어 직접 추가(`compoundAdd`): 약어 묶음 조각(2개 이상)이 모두 사전 약어여야 한다. 그 낱말이 다른 용어의 별칭이면 거기서 뺀다. 같은 낱말의 용어 대상은 등록 끝으로 둔다. 다듬은 설명에 그 낱말이 든 행과 대상에 걸린 행을 다시 분해한다.
- 다시 분해는 걸린 행만 한다. 「이름 확정」 이후 행은 분해 안만 바꾼다(§6.3).

### 6.7 참고 사전(`refUpload`)

- 참고 자료다. 분해·등록·약어 판단에 쓰지 않는다. 상세 「참고사항」에만 보인다.
- 출처(`srcName`)별로 바꿔 넣는다. 첫 묶음(`first`)이 그 출처 행을 지운다. 단어가 빈 행은 건너뛴다.
- 머리 글자 대응(`docs/냉연표준용어_제미나이.xlsx`, 시트 `MDM_Word_Dictionary`):

| 엑셀 머리 | 칸 | 비고 |
|---|---|---|
| 한글 단어명 | `WORD` | 필수 |
| 영문 풀네임 | `ENG_NAME` | |
| 표준 약어 | `ABBR` | 「참고」로만 보임 |
| 도메인(카테고리) | `CATEGORY` | |
| 분류어 여부 | `CLASS_WORD_YN` | `Y`·`N` 만, 그 밖은 비움 |
| 금지어 / 유의어 | `SYNONYMS` | 쉼표로 나눠 찾음, 괄호 주석은 뗌 |
| No | — | 읽지 않음 |

- `WORD`·`ENG_NAME`·`ABBR`·`CATEGORY`·`CLASS_WORD_YN`·`SYNONYMS` 머리 그대로도 받는다.
## 7. 상태

### 7.1 기존 컬럼 상태(`PROC_STAT`)

미처리 `NEW` → 용어 대기 `TERM_WAIT` → 분해 끝 `SPLIT` → 이름 확정 `NAMED` → 규칙 확정 `RULED` → 이관 끝 `MIGRATED`. 옆 상태 보류 `HOLD`, 제외 `EXCLUDED`. 뜻은 설계 §6.

- `split` 결과로 `TERM_WAIT`·`SPLIT` 이 정해진다. 용어 등록 뒤 다시 분해하면 `TERM_WAIT` → `SPLIT`.
- 바로 맵핑(`mapSave` 사전 컬럼 고르기·`mapSaveBatch`)은 용어 대기·분해 끝 행을 「이름 확정」으로 바꾼다. 새 이름으로 담기(`mapSave` 새 이름)는 이름 확정이 아니다(초안 맵핑을 풀고 분해 결과 상태로). 해제하면 분해 결과 상태로 돌아간다(§6.3).
- `NAMED` 이후 행의 설명을 고쳐 다시 분해해도 상태와 맵핑은 그대로다. 분해 안만 바뀌고, 이은 사전 컬럼과 다르면 상세에 「분해 안과 다름」이 보인다.

### 7.2 용어 대상 상태(`CAND_STAT`)

유추 전 `NEW` → 유추됨 `INFERRED` → 확인함 `CONFIRMED` → 등록 끝 `REGISTERED`. 옆 상태 보류 `HOLD`, 반려 `REJECTED`, 나눔 `SPLIT`.

- 다시 유추해도 확정 값이 있는 칸은 덮지 않는다.
- 확정 값을 저장한 대상의 별칭·동의어 칸은 비어 있어도 확정 값이다(유추 값으로 다시 채우지 않음). 별칭·동의어 칸이 없는 옛 확정 값은 유추 값으로 채운다.
- 확인 저장(`candSave`)은 등록 전 상태(유추 전·유추됨·확인함·보류)에서 확인함으로. 등록 끝·반려는 먼저 되돌린다.
- 보류는 등록 전 상태에서. 반려는 등록 끝이 아닌 상태에서(나눔 빼고). 되돌리기는 보류·반려·나눔을 그 전 상태로.
- 낱말 바꾸기(`candRename`)는 등록 전 상태에서. 옛 대상은 지우거나(빈 대상) 그대로 둔다.
- 삭제(`candDelete`, 2026-12-22)는 걸린 행(제외 행 뺌)이 0 이고 등록 끝·나눔이 아닐 때만. 제외 행에 걸린 연결도 지운다. 유추 값·확정 값·힌트·메모도 사라진다. 걸린 행이 있으면 지워도 다음 모으기·분해가 같은 낱말을 다시 만들기 때문에 막는다.
- 등록에서 용어명이 낱말을 품는 긴 말이고 낱말이 남은 행에 걸려 있으면 등록 끝이 아니라 유추 전으로 돌아간다(§6.6).
- 나누기(`candSplit`)는 등록 전 상태에서 나눔으로. 나눔은 되돌리기 전까지 유추·확인 저장·힌트·보류·반려·[별칭으로 등록] 대상이 아니다.
- [별칭으로 등록]은 어느 상태에서든(등록 끝 빼고) 바로 `REGISTERED`. [등록 취소]는 그 전 상태로.

### 7.3 역할별 버튼

| 역할 | 조회 | 확인 저장 | 편집 | LLM |
|---|---|---|---|---|
| `MDM_STD_ADMIN` | ○ | ○ | ○ | ○ |
| `MDM_STEWARD` | ○ | ○ | × | × |

- 조회: `search`·`tables`·`view`·`candSearch`·`candView`·`mapSearch`·`dictSearch`·`tokenSim`·`targetSearch`·`inferStatus`·`termLookup`·`cleanSuggest`.
- 확인 저장: `candSave`·`candHint`·`candSplit`·`candRename`·`wordCut`.
- 편집: `upload`·`uploadType`·`clean`·`split`·`editClean`·`hold`·`exclude`·`release`·`targetAdd`·`targetRemove`·`candRegister`·`candHold`·`candReject`·`candRelease`·`candCollect`·`candAdd`·`refUpload`·`compoundSuggest`·`compoundAdd`·`candAliasQuick`·`candAliasCancel`·`mapSave`·`mapSaveBatch`·`mapCancel`·`groupSame`·`domainDraft`·`numReplace`·`numCancel`·`candDelete`.
- LLM: `boundaryStart`·`inferStart`·`inferStop`.
- 권한 값은 `MdmMenuSeeder`(새 DB)와 mcm V53·V54·V55·V56·V57(이미 채운 DB)가 넣는다. V55 는 `registerAlias`·`cancelAlias` 를 `candAliasQuick`·`candAliasCancel` 로 바꾸고 `inferStatus` 를 조회로 옮겼다. V56 은 `candHint`(확인 저장)·`termLookup`(조회)을, V57 은 `candSplit`(확인 저장)을, V58 은 `candRename`·`wordCut`(확인 저장)을, V59 는 `cleanSuggest`(조회)를, V60 은 `candDelete`(편집)를 더한다.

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
| XV-105 | 조치 합성어인데 구성 용어가 사전에도 확인함 대상에도 없음 | 막음(확인함이면 통과, 등록은 구성 용어부터) |
| XV-106 | 용어명 빈값(새 용어·합성어) | 막음 |
| XV-107 | 새 용어인데 정의 없음(용어 관리 필수 칸) | 막음 |
| XV-108 | 영문명이 사전의 다른 용어와 같음 | 경고 |
| XV-109 | 별칭이 사전의 다른 용어 표기·별칭·동의어와 같음 | 경고 — termMng 규칙대로 저장은 됨 |
| XV-110 | 동의어가 사전의 다른 용어 표기·별칭·동의어와 같음 | 경고 |
| XV-112 | 조치 나누기인데 조각 2개 미만·이은 글자가 낱말과 다름 | 막음(`SPLIT_PARTS`) |
| XV-111 | 새 용어·합성어의 용어명이 낱말보다 길고 낱말을 품음(재 → 재처리) | 경고 — 「낱말 「재」 와 용어명 「재처리」 가 다릅니다. 등록하면 「재처리」 가 든 행만 바뀌고, 「재」 는 나머지 행에 남습니다.」 |

- 검사 코드: XV-101 `ABBR_DICT`, XV-102 `ABBR_CAND`, XV-103 `ABBR_RULE`, XV-104 `REP_TERM`, XV-105 `PARTS`, XV-106 `TERM_NAME`, XV-107 `DEFINITION`, XV-108 `ENG_NAME`, XV-109 `ALIAS_CLASH`, XV-110 `SYNONYM_CLASH`, XV-111 `WORD_IN_TERM`, XV-112 `SPLIT_PARTS`, 조치 없음 `ACTION`(막음).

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
| GAP-001 | 이관 분해의 덩어리 조각 자르기(2026-12-21, 큰 덩어리 먼저를 바꿈)를 컬럼 관리 화면에도 쓸지 | 사용자 결정 전까지 이 화면만. 배포 뒤 다시 분해해야 이미 분해한 행에 반영된다 |
| GAP-002 | 유추 작업 실행기는 서버 한 대 기준 | 서버가 늘면 작업 행 잠금 |
| GAP-003 | 테이블 묶음 앞 조각 규칙(M47·APS …) | 적재 실측으로 확정 |
| GAP-004 | 탭 ③의 타입 동률·길이 단계 | 설계 §14 기본값 |
| GAP-006 | 분해는 자동으로 모은 대상 낱말을 임시 용어로 쓰지 않는다. 사람이 넣은 열린 대상만 `***` 로 쓴다 | 그 행은 용어 대기로 남는다. 용어 등록 뒤 다시 분해 |
| GAP-007 | 반려 낱말 빼기는 빈칸으로 나뉜 덩어리만 | 낱말 안쪽 글자는 그대로. 필요하면 다듬기 규칙으로 |
| GAP-008 | 고른 유추 모델은 화면 상태에만 둔다 | 사용자별 저장 공통 도우미가 없다. 탭을 다시 열면 기본 모델 |
| GAP-005 | 강제 연결 표시 칸 | 맵핑 규칙에 칸이 없다(V23). 감사 칸과 `propDiff` 로 본다. 필요하면 새 V 로 칸 추가 |
