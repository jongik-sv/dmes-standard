---
이름: 조회 기본값 샘플 구성·저장 경로
설명: 조회 기본값 샘플 화면의 구성, 저장 서비스와 테이블, 장애 대응을 설명합니다
찾는 말: [조회 기본값 저장, secSrchDflt, savePage, resetPage, TB_MCM_SEC_USER_SRCH_DFLT, 조회 기본값 샘플 메뉴, search-dflt]
---

# 조회 기본값 샘플 IT 담당자 안내

## 시스템 개요

- 조회 조건 기본값 공통 기능(`@dk-oasis/shared` `SearchArea`)을 육안과 e2e 로 확인하는 개발 샘플 화면입니다.
- 화면 자체의 업무 서비스는 없습니다. [조회]는 서버를 호출하지 않고, 조회 시점의 값을 화면 아래 「조회 기록」에 누적합니다.
- 서버에 저장하는 데이터는 내 조회 기본값뿐이며, 공통 서비스 `secSrchDflt` 가 저장합니다.

| 항목 | 내용 |
|---|---|
| 화면 | 조회 기본값 샘플 · `mcm:csa/searchDefaultsSample` · 메뉴 공통관리 > 시스템관리(local 전용) |
| 화면 서비스 | 없음. 허용 값 `search` 는 [조회] 버튼 표시용 |
| 저장 서비스 | `/api/mcm/oasis/secSrchDflt/{search·savePage·resetPage}` — 본인 데이터라 로그인 여부만 확인(AUTH_ONLY) |
| BPMN | `src/backend/mcm/api/src/main/resources/services/roleManagement/secSrchDflt.bpmn` |
| 서비스 빈 | `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/searchdefaults/service/SecSrchDfltService.java` |
| 테이블 | `MCMAPUSER.TB_MCM_SEC_USER_SRCH_DFLT`(키 USER_ID·FIELD_KEY·PAGE_ID) |
| 줄 번호 기준 | `47cd17abc` |

## 업무 목적

- 공통 기능을 수정한 뒤, 칸 형식별로 기본값이 올바르게 입력되는지 한 화면에서 확인합니다.
- 영역별 시험 항목은 다음과 같습니다.

| 영역 | 시험하는 것 | 소스 |
|---|---|---|
| 영역 A | 글자·선택·라디오·날짜·기간·묶은 칸·키 없는 칸·대상 아닌 칸, 자동 조회, [초기화] | `page.tsx` :217 |
| 영역 B | `defaultsScope="tab2"`. A 와 같은 칸 이름끼리 섞이지 않는지 | :262 |
| 영역 C | `defaults={false}`. 기본값을 입력하지 않는지 | :270 |
| 규칙 편집 | 설정 창에서 만들 수 없는 규칙을 JSON 으로 서버에 저장 | `saveServer` :163 · `resetServer` :177 |

- 예시 규칙은 `sample-rules.ts` 에 있습니다. `SAMPLE_RULES` 는 형식별 예시 1건씩, `SAMPLE_EDGE_RULES` 는 기본값을 입력하면 안 되는 경우(선택지에 없는 값, 시작이 끝보다 늦은 기간)입니다.

## 조회 동작

| 동작 | 소스 | 작업 |
|---|---|---|
| [조회]·Enter·자동 조회 | `searchA` :202 · 기록 :120 | 조회 시점의 조건 값을 「조회 기록」 맨 위에 추가. 최대 30건 |
| [서버 저장] | `saveServer` :163 → `secSrchDflt/savePage` | 이 화면 규칙 전체를 교체. 다시 열면 적용 |
| [내 기본값 초기화] | `resetServer` :177 → `secSrchDflt/resetPage` | 이 화면 규칙을 삭제 |

- 서버 저장 규칙은 `SecSrchDfltService.savePage` :79 에서 검사합니다. 화면당 최대 50칸이며, 같은 칸 키는 중복할 수 없습니다.
- 화면에 표시하는 오류 문구는 `store.ts` 에서 만듭니다. 응답이 `meta.success=false` 이면 서버 문구를, HTTP 오류이면 `조회 기본값 <action> 실패 (상태 코드)` 를 표시합니다(:86, :160).
- 브라우저는 서버 값의 사본을 localStorage `dmes:search-dflt:v1:{userId}` 에 저장합니다(`shared/src/layout/search-defaults/store.ts`). 이미 열린 화면에는 다시 적용하지 않고, 다음에 여는 화면부터 적용합니다.

## 처음 값과 배포

- 메뉴는 local 프로필에서만 등록합니다(`DataInitializer` → `ModuleMenuSeeder.seedSearchDefaultsSampleMenu`). 개발계·운영 메뉴에는 없습니다.
- 허용 값 `search` 는 `ObjPermCatalog` 와 `V21__perm_model_backfill.sql` · `V26__screen_btn_perm_narrow.sql` 에 있습니다.

## 장애 대응

| 문구 | 원인 | 조치 |
|---|---|---|
| `JSON 오류: …` | 규칙 편집 내용이 JSON 형식이 아님 | JSON 수정 |
| `서버 저장 실패: <서버 문구>` | 서버가 거절함. 예: `조회 기본값은 화면당 50칸까지 정할 수 있습니다.` · `같은 화면의 기본값을 동시에 저장하고 있습니다. …` | 칸 줄이기, 또는 잠시 뒤 다시 저장 |
| `서버 저장 실패: 조회 기본값 savePage 실패 (n)` | HTTP 오류(n = 상태 코드). 서버 문구는 화면에 표시되지 않음 | 서버 로그 확인 |
| 저장했는데 값이 입력되지 않음 | 이미 열린 영역에는 적용되지 않음 | [영역 다시 열기] 또는 탭 다시 열기 |

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/csa/searchDefaultsSample/page.tsx` | 영역 A·B·C, 규칙 편집, 기록 |
| 화면 | `…/searchDefaultsSample/sample-rules.ts` | 예시 규칙 |
| 공통 | `src/frontend/shared/src/layout/search-defaults/` | 규칙 계산·저장소·설정 창 |
| 서비스 | `…/mcm/searchdefaults/service/SecSrchDfltService.java` · `SecSrchDfltWriter.java` | 조회·저장·삭제 |
| 시드 | `src/backend/mcm/api/src/main/java/com/dongkuk/dmes/mcm/init/seed/ModuleMenuSeeder.java` | local 메뉴 |
| 시험 | `src/frontend/shared/tests/unit/search-defaults-area.unit.test.ts` · `SecSrchDfltServiceJpaTest.java` | 기본값 입력, 저장 |
