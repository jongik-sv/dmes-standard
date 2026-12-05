---
이름: 조회 기본값 샘플 구성·저장 경로
설명: 조회 기본값 샘플 화면의 구성, 저장 서비스와 테이블, 장애 대응을 설명합니다
찾는 말: [조회 기본값 저장, secSrchDflt, savePage, resetPage, TB_MCM_SEC_USER_SRCH_DFLT, 조회 기본값 샘플 메뉴, search-dflt]
---

# 조회 기본값 샘플 IT 담당자 안내

## 시스템 개요

- 조회 조건 기본값 공통 기능(`@dk-oasis/shared` `SearchArea`)을 눈과 e2e 로 확인하는 개발 샘플 화면입니다.
- 화면 자체의 업무 서비스는 없습니다. [조회]는 서버를 부르지 않고 화면 아래 「조회 기록」에 그때 값을 쌓습니다.
- 서버에 쓰는 것은 내 조회 기본값뿐입니다. 공통 서비스 `secSrchDflt` 가 저장합니다.

| 항목 | 내용 |
|---|---|
| 화면 | 조회 기본값 샘플 · `mcm:csa/searchDefaultsSample` · 메뉴 공통관리 > 시스템관리(local 전용) |
| 화면 서비스 | 없음. 허용 값 `search` 는 [조회] 단추 표시용 |
| 저장 서비스 | `/api/mcm/oasis/secSrchDflt/{search·savePage·resetPage}` — 본인 데이터라 로그인만 봄(AUTH_ONLY) |
| BPMN | `src/backend/mcm/api/src/main/resources/services/roleManagement/secSrchDflt.bpmn` |
| 서비스 빈 | `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/searchdefaults/service/SecSrchDfltService.java` |
| 테이블 | `MCMAPUSER.TB_MCM_SEC_USER_SRCH_DFLT`(키 USER_ID·FIELD_KEY·PAGE_ID) |
| 줄 번호 기준 | `47cd17abc` |

## 업무 목적

- 공통 기능을 고친 뒤 칸 형식마다 기본값이 맞게 들어가는지 한 화면에서 봅니다.
- 영역마다 시험하는 것이 다릅니다.

| 영역 | 시험하는 것 | 소스 |
|---|---|---|
| 영역 A | 글자·선택·라디오·날짜·기간·묶은 칸·키 없는 칸·대상 아닌 칸, 자동 조회, [초기화] | `page.tsx` :217 |
| 영역 B | `defaultsScope="tab2"`. A 와 같은 칸 이름이 섞이지 않는지 | :262 |
| 영역 C | `defaults={false}`. 기본값을 넣지 않는지 | :270 |
| 규칙 편집 | 설정 창으로 못 만드는 규칙을 JSON 으로 서버에 저장 | `saveServer` :163 · `resetServer` :177 |

- 예시 규칙은 `sample-rules.ts` 에 있습니다. `SAMPLE_RULES` 는 형식마다 한 번씩, `SAMPLE_EDGE_RULES` 는 넣으면 안 되는 경우(선택지에 없는 값, 시작이 끝보다 늦은 기간)입니다.

## 조회 동작

| 동작 | 소스 | 하는 일 |
|---|---|---|
| [조회]·Enter·자동 조회 | `searchA` :202 · 기록 :120 | 그때 조건 값을 「조회 기록」 맨 위에 더함. 30건까지 |
| [서버 저장] | `saveServer` :163 → `secSrchDflt/savePage` | 이 화면 규칙을 통째로 바꿈. 다시 열면 적용 |
| [내 기본값 초기화] | `resetServer` :177 → `secSrchDflt/resetPage` | 이 화면 규칙을 지움 |

- 서버 저장 규칙은 `SecSrchDfltService.savePage` :79 가 지킵니다. 화면당 50칸, 같은 칸 키 두 번 금지입니다.
- 화면이 보이는 오류 글은 `store.ts` 가 만듭니다. 응답의 `meta.success=false` 면 서버 문구, HTTP 오류면 `조회 기본값 <action> 실패 (상태 코드)` 입니다(:86, :160).
- 브라우저는 서버 값의 사본을 localStorage `dmes:search-dflt:v1:{userId}` 에 둡니다(`shared/src/layout/search-defaults/store.ts`). 이미 연 화면에는 다시 넣지 않고 다음에 여는 화면부터 씁니다.

## 처음 값과 배포

- 메뉴는 local 프로필에서만 넣습니다(`DataInitializer` → `ModuleMenuSeeder.seedSearchDefaultsSampleMenu`). 개발계·운영 메뉴에는 없습니다.
- 허용 값 `search` 는 `ObjPermCatalog` 와 `V21__perm_model_backfill.sql` · `V26__screen_btn_perm_narrow.sql` 에 있습니다.

## 장애 대응

| 문구 | 원인 | 할 일 |
|---|---|---|
| `JSON 오류: …` | 규칙 편집 글이 JSON 이 아님 | 글 고치기 |
| `서버 저장 실패: <서버 문구>` | 서버가 거절함. 예: `조회 기본값은 화면당 50칸까지 정할 수 있습니다.` · `같은 화면의 기본값을 동시에 저장하고 있습니다. …` | 칸 줄이기, 또는 잠시 뒤 다시 저장 |
| `서버 저장 실패: 조회 기본값 savePage 실패 (n)` | HTTP 오류(n = 상태 코드). 서버 문구는 화면에 안 옴 | 서버 로그 확인 |
| 저장했는데 값이 안 들어감 | 이미 열린 영역 | [영역 다시 열기] 또는 탭을 다시 엶 |

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/csa/searchDefaultsSample/page.tsx` | 영역 A·B·C, 규칙 편집, 기록 |
| 화면 | `…/searchDefaultsSample/sample-rules.ts` | 예시 규칙 |
| 공통 | `src/frontend/shared/src/layout/search-defaults/` | 규칙 계산·저장소·설정 창 |
| 서비스 | `…/mcm/searchdefaults/service/SecSrchDfltService.java` · `SecSrchDfltWriter.java` | 조회·저장·지우기 |
| 시드 | `src/backend/mcm/api/src/main/java/com/dongkuk/dmes/mcm/init/seed/ModuleMenuSeeder.java` | local 메뉴 |
| 시험 | `src/frontend/shared/tests/unit/search-defaults-area.unit.test.ts` · `SecSrchDfltServiceJpaTest.java` | 기본값 넣기, 저장 |
