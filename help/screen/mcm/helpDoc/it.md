---
이름: 도움말 화면 서버 동작·권한·배포
설명: 도움말 조회 서버 동작, 열람 가능 문서 판정, 배포와 장애 대응을 설명합니다
찾는 말: [도움말 서버, helpDoc read, readIt, 도움말이 안 보임, 볼 수 있는 도움말에는 없습니다, dmes.help.dir, HELP_DIR, HelpStore, HelpScreenCheck, verifyHelpDocs, 도움말 배포]
---

# 도움말 IT 담당자 안내

## 시스템 개요

- 저장소 최상위 `help/` 의 마크다운을 서버가 메모리에 적재해 두고 조회만 합니다. DB 에 도움말 본문은 없습니다.
- 동작 이름이 곧 권한입니다. `read` = 사용자 문서, `readIt` = IT 담당자 문서.
- 문서마다 해당 화면의 열람 권한을 다시 확인합니다. 판정 기준은 내 메뉴와 같습니다.
- 이 화면, 탭 줄 「이 화면 도움말」 버튼, AI 채팅창의 `help` 명령이 같은 서비스를 호출합니다.

| 항목 | 내용 |
|---|---|
| 화면 | 도움말 · `mcm:csa/helpDoc` · 메뉴 공통관리 > 시스템관리 |
| OASIS 서비스 | `/api/mcm/oasis/helpDoc/{action}` |
| 동작 | `read` · `readIt`. 요청 `kind` 로 다시 분기: `index` · `find` · `card` · `section` · `doc` |
| BPMN | `src/backend/mcm/api/src/main/resources/services/roleManagement/helpDoc.bpmn` |
| 서비스 빈 | `helpDocService` → `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/help/service/HelpDocService.java` |
| 문서 조회 | `mcm/help/load/HelpStore.java`(클래스패스 또는 `dmes.help.dir` 폴더) |
| 테이블 | 없음. 열람 가능 화면 판정에 권한 표를 조회(`ScreenVisibility`) |
| 트랜잭션 | 저장 없음. 서비스에 `@Transactional` 없음 |
| 줄 번호 기준 | `47cd17abc` |

## 업무 목적

- 화면 사용 방법(사용자 문서)과 유지보수 안내(IT 담당자 문서)를 한곳에서 찾을 수 있게 합니다.
- 권한 없는 화면의 문서는 목록, 찾기, 링크 어디에도 나오지 않습니다.
- 문서 수정은 이 화면에서 하지 않습니다. 저장소의 `help/` 를 수정해 배포합니다.

## 핵심 규칙

### 볼 수 있는 문서

`HelpDocService.visible` :219 이 결정합니다.

| 폴더 | 표시 조건 |
|---|---|
| `screen/<모듈>/<OBJECT_ID>` | `ScreenVisibility.scopeOf(본인)` 에 그 OBJECT 가 있음 |
| `widget/<유형>` | 모두에게 표시 |
| `flow/<업무>` | 흐름의 화면 중 하나 이상을 볼 수 있음 |

- 사용자는 항상 인증 정보에서 가져옵니다. 요청에는 사용자 항목이 없습니다.
- 없는 문서와 볼 수 없는 문서는 같은 응답을 반환합니다.
  - 응답: `found=false`, `볼 수 있는 도움말에는 없습니다. IT 담당자에게 문의하세요.`
  - 오류가 아닙니다.
- 사용자 목록은 폴더마다 `user.md` 하나입니다. 찾기는 같은 폴더의 `user-*.md` 도 함께 검색합니다.
- IT 목록은 화면마다 한 줄입니다. 대표 문서는 사람이 쓴 문서(`it.md` · `it-*.md`)이고, `it.gen.md` 는 연 뒤 탭으로 선택합니다(`indexRows` · `model.ts`). 찾기 결과는 문서마다 한 줄입니다.
- 찾기는 화면 ID(OBJECT_ID·폴더 이름)에 3글자 이상 포함되면 이름과 같은 점수를 부여합니다(`HelpFinder.idMatch`).

### 상한

| 항목 | 값 | 소스 |
|---|---|---|
| 찾는 말 길이 | 200자 | `QUERY_MAX` :40 |
| 찾기 결과 | 5건 | `FIND_MAX` :41 |
| 카드 글 | 1000자 | `CARD_MAX` :42 |
| 절 한 조각 | 2000자. 넘으면 `ref~2` 로 이어서 조회 | `SECTION_MAX` :43 |

## 조회 동작

`read`·`readIt` 둘 다 `handle` :68 에서 `kind` 로 분기합니다.

| kind | 메서드 | 사용처 | 작업 |
|---|---|---|---|
| `index` | `index` :86 | 왼쪽 목록, 탭 줄 버튼 | 볼 수 있는 문서 목록(ref·이름·설명·묶음·찾는 말) |
| `find` | `find` :105 · `find/HelpFinder.java` | 찾기 칸, AI `help find` | 낱말마다 이름 5·찾는 말 4·낱말 3·시험 질문과 설명 2·절 제목 1 점수로 5건, 일치한 절 링크 |
| `card` | `card` :151 | AI `help card` | 사용자는 `ai.gen.md`, IT 는 `it.gen.md` 요약. 없으면 절 목록으로 생성 |
| `section` | `section` :174 | AI `help read` | 절 하나. 2000자 넘으면 조각과 `next` |
| `doc` | `doc` :190 | 오른쪽 문서 보기, 도움말 팝업 | 본문 전체, 같은 폴더 문서 탭, 목차 |

- 모르는 kind → `kind 가 올바르지 않습니다.` 빈 찾는 말 → `찾을 말이 없습니다.`
- 호출마다 INFO 로그 한 줄: `[helpDoc] <action> userId=… kind=… ref=… count=…`. 찾는 말은 기록하지 않습니다.
- 화면은 입력이 300ms 멈추면 검색합니다(`page.tsx` `FIND_DELAY_MS` :37).
- 화면은 `read`·`readIt` 버튼 권한으로 「사용자」·「IT 담당자」 선택을 숨깁니다(`lib/help/help-doc.ts` `useHelpAccess` :105). 실제 차단은 서버가 합니다.
- 받은 문서는 브라우저 메모리(모듈 변수 `docCache`)에 사용자·종류·ref 별로 캐시합니다(`lib/help/help-doc.ts` `loadHelpDoc` :86). 새로 배포한 글은 브라우저를 새로 고쳐야 표시됩니다.

## 런타임

1. 기동 시 `HelpStore` 가 문서를 한 번 읽어 옵니다(`HelpStore` :25).
   - `dmes.help.dir`(환경 변수 `HELP_DIR`)이 비어 있으면 war 안의 클래스패스 `help/` 를 읽어 오고, 다시 읽지 않습니다.
   - 값이 있으면 그 폴더를 읽어 옵니다. 요청마다 파일 시각·크기를 확인하고, 바뀌었으면 다시 읽어 옵니다(`reloadIfChanged` :36). 로컬 개발용입니다.
2. 읽어 오는 파일은 `screen/<모듈>/<OBJECT_ID>/`, `widget/<유형>/`, `flow/<업무>/` 아래 `user*.md` · `it*.md` · `ai.gen.md` · `it.gen.md` 입니다(`load/HelpPaths.java`).
3. 읽기에 실패해도 기동은 중단하지 않습니다. 경고 로그를 남기고 이전 목록(처음이면 빈 목록)을 사용합니다.
4. 기동이 끝나면 `HelpScreenCheck.onReady` :35 가 폴더 이름과 머리 정보 「화면」을 OBJECT 의 FORM_URL 과 대조하고, 경고 로그만 남깁니다.
5. `dmes.help.score-test-questions`(기본 true)는 찾기 점수에 머리 정보 「시험 질문」을 포함할지 결정합니다.

## 처음 값과 배포

- 빌드: `src/backend/mcm/api/help-docs.gradle` 의 `verifyHelpDocs` 가 생성 파일 첫 줄 해시와 원문을 대조합니다. 다르거나 `user*.md` 가 하나도 없으면 빌드를 중단합니다.
- 조치 방법: `node scripts/help/build-help.mjs` 로 생성 파일을 다시 만들고 원문과 함께 커밋합니다.
- 권한·메뉴:
  - 새 DB 는 기동 시더가 OBJECT·메뉴·SYSADMIN 매핑을 추가합니다(`McmMenuSeeder.seedHelpDocMenu` :464).
  - OBJECT 를 새로 추가한 경우에만, 메뉴 화면 퍼미션이 있는 역할에 `helpDoc.read` 를 부여합니다(`grantHelpDocRead` :492).
  - 데이터가 이미 있는 DB 는 `V40__help_doc_screen.sql` 이 같은 행을 추가합니다.
  - `readIt` 은 처음에는 어떤 역할에도 배정하지 않습니다. 권한 작업대에서 IT 담당자 역할에 부여합니다.

## 장애 대응

### 도움말이 안 보일 때 볼 순서

1. 해당 화면이 내 메뉴에 있는지 확인하세요. 메뉴에 없으면 도움말도 나오지 않습니다.
2. 역할에 `helpDoc.read`(IT 문서면 `readIt`)가 부여됐는지 권한 작업대에서 확인하세요. 없으면 403 이 나거나 「도움말을 볼 권한이 없습니다」가 표시됩니다.
3. 폴더 이름이 OBJECT_ID 와 같은지 확인하세요. 서버 기동 로그의 `[helpDoc] 도움말 폴더의 OBJECT 가 없습니다` · `FORM_URL 이 다릅니다` 경고를 찾으세요.
4. 기동 로그 `[helpDoc] 도움말을 읽었습니다 folders=n` 의 n 이 0 이면 war 에 `help/` 가 누락되었습니다.
5. 머리 정보가 잘못된 문서는 그 문서만 제외됩니다. `node scripts/help/build-help.mjs --check` 로 확인하세요.

| 문구 | 원인 | 조치 |
|---|---|---|
| `볼 수 있는 도움말에는 없습니다. IT 담당자에게 문의하세요.` | 문서 없음 또는 화면 권한 없음 | 위 순서 1-3 |
| `도움말을 볼 권한이 없습니다. IT 담당자에게 문의하세요.` | read·readIt 둘 다 없음(화면 판정) | 역할에 `helpDoc.read` 부여 |
| `찾을 말이 너무 깁니다(200자 이하).` | 찾는 말 200자 초과 | 줄여서 찾기 |
| `인증 정보가 없습니다.` | 로그인 정보 없음 | 다시 로그인 |

## 확인 필요

소스 확인 중 발견한 불일치입니다. 수정하지 않고 기록만 합니다.

- **문서 파일 이름 규칙**: 서버는 `it-` · `user-` 뒤에 `/`·`.` 을 제외한 모든 글자를 허용합니다(`HelpPaths.java:9`). 빌드 검사와 생성기는 영문 소문자·숫자·`-` 로 된 이름만 원문으로 인정합니다(`help-docs.gradle:24-25`, `scripts/help/lib/tree.mjs:48`). 예를 들어 `it-Logic.md` 는 서버에는 표시되지만 해시 검사에서는 제외됩니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/csa/helpDoc/page.tsx` | 권한별 문서 종류 선택, 목록·찾기·문서 선택 |
| 화면 | `…/helpDoc/HelpListPane.tsx` · `HelpDocView.tsx` · `model.ts` | 목록, 문서 보기, 묶음·줄 모델 |
| 화면 | `src/frontend/m-mcm/lib/help/help-doc.ts` · `use-tab-help.tsx` | 호출·캐시·권한, 탭 줄 버튼 |
| 화면 | `src/frontend/m-mcm/lib/ai-panel/help-cli.ts` | AI 채팅창 `help` 명령 |
| 서비스 | `…/mcm/help/service/HelpDocService.java` | kind 분기, 볼 수 있는 문서 판정 |
| 서비스 | `…/mcm/help/load/*` · `parse/*` · `find/*` | 문서 읽기·머리 정보·절 나누기·찾기 |
| 서비스 | `…/mcm/help/service/HelpScreenCheck.java` | 기동 뒤 OBJECT 대조 |
| 권한 | `…/mcm/security/service/ScreenVisibility.java` | 내 메뉴와 같은 화면 판정 |
| 배포 | `src/backend/mcm/api/help-docs.gradle` · `scripts/help/build-help.mjs` | 클래스패스 포함, 생성·검사 |
| 시험 | `mcm-core/src/test/…/security/endpoint/EndpointPermissionFilterAuthOnlyTest.java` · `page.test.ts` · `model.test.ts` | 권한(403), 화면 규칙 |
