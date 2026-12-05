---
name: help-doc
description: "화면 도움말(help/ 폴더의 user.md 사용자 문서, it.md IT 담당자 문서)을 새로 쓰거나 고칠 때 사용한다. 화면(page-components·pages)·BPMN·OASIS 서비스를 새로 만들거나 고친 작업의 마무리 단계에서는 요청이 없어도 반드시 쓴다. \"도움말 써줘\", \"헬프 문서\", \"IT 담당자 문서\", \"it.md\", \"user.md\", \"도움말 갱신\", \"화면 신규·수정 완료\" 가 신호다. 소스를 읽어 사실만 쓰고, build-help --check 통과까지 한다."
---

# 화면 도움말 쓰기 (help-doc)

정본 설계: [도움말 설계서](../../../docs/superpowers/specs/2026-12-04-help-docs-design.md) §4(폴더·머리 정보·생성 파일·절)·§4.5(접는 칸)·§9(검사).
이 스킬은 그 규칙을 지키며 문서를 쓰는 절차다. 규칙이 서로 다르면 설계서가 이긴다.

## 언제 쓰나

- 화면을 새로 만들었다 → `user.md`·`it.md` 를 새로 쓴다.
- 화면 소스·BPMN·서비스·쿼리·테이블을 고쳤다 → 바뀐 것에 걸린 절만 고친다. `it.md` 「소스」 줄 번호도 맞춘다.
- 사용자가 도움말만 따로 요청했다.
- 도움말을 고치지 않고 화면 작업을 끝내지 않는다. 끝 조건은 「도움말 갱신 + `node scripts/help/build-help.mjs --check` 통과」다.

## 1. 대상 정하기

1. 화면 키: `src/frontend/m-<모듈>/(page-components|pages)/<그룹>/<OBJECT_ID>/page.tsx` → pageId `<모듈>:<그룹>/<OBJECT_ID>` (예: `mcm:csa/commObjMng`).
2. 도움말 폴더: `help/screen/<모듈>/<OBJECT_ID>/`. 폴더 이름 = OBJECT_ID = OASIS 서비스 이름 = BPMN process id.
3. 팝업·화면 안 기능은 폴더를 따로 만들지 않는다. 그 기능을 여는 화면의 문서에 절로 쓴다.
4. 이미 있는 파일을 먼저 읽는다: `user.md`, `user-*.md`, `it.md`, `it-*.md`, 생성 파일 `it.gen.md`(소스·서비스·테이블 목록 — 출발점으로 쓴다).

## 2. 소스 읽기 — 추측 금지

읽을 것(있는 만큼):

| 층 | 위치 |
|---|---|
| 화면 | 화면 폴더 전부(`page.tsx`, 폼·그리드·`api.ts`·모델·팝업) |
| 서비스 흐름 | `src/backend/<모듈>/api/src/main/resources/services/**/<OBJECT_ID>.bpmn` (actionGateway 분기 = 동작 이름) |
| 서비스 | BPMN `camunda:class` 빈 → `*Service.java`, `query/*Query.java`, repository·entity |
| 데이터 | entity `@Column(length)`, Flyway `db/migration/oracle/<스키마>/V*.sql` |
| 권한 | `scripts/perm/obj-perm.generated.json`(허용 동작), 시더·Flyway 의 OBJECT 등록 |
| 시험 | `*ServiceTest.java`, 화면 `*.test.ts` — 규칙의 실제 동작 확인에 쓴다 |

- 문서에는 소스에서 확인한 것만 쓴다. 확인 못 한 것은 빼거나 「확인 필요」에 적는다.
- 단추·칸·메시지 이름은 소스 글자 그대로 쓴다(사용자 문서의 「…」·[…] 이름은 검사가 화면 소스와 대조한다).
- 소스끼리 어긋나면(예: 화면 입력 길이 ≠ DB 길이, 필수 표시인데 검사 없음) **고치지 않는다**. `it.md` 「확인 필요」에 파일:줄과 함께 적고 보고에 넣는다.

## 3. 문서 쓰기

- 사용자 문서: [references/user-md.md](references/user-md.md) 의 틀.
- IT 담당자 문서: [references/it-md.md](references/it-md.md) 의 BPA 틀. 자동 목록(`it.gen.md`)을 옮겨 적지 않는다. 업무 목적·규칙·로직을 설명하고 소스 위치를 붙인다.
- 문체: [사람용 작성 규칙](../../../docs/guide/Common/Korean-STE-Writing-Guide.md). 짧은 불릿, 회사 말투, 번역체 금지. 범위는 하이픈(`P-01-P-03`, `51-100자`) — [Local-Rules §41](../../../docs/guide/FrontEnd/Local-Rules.md).

### 공통 형식 규칙(검사가 막는 것)

| 규칙 | 검사 |
|---|---|
| 머리 정보 `--- … ---` 에 `이름`·`설명`(60자 이하). 알려진 키만: 화면, 화면들, 이름, 설명, 찾는 말, 다음 화면, 아닌 때, 낱말, 시험 질문 | 실패 |
| `#` 제목은 문서에 하나. `#` 과 첫 `##` 사이 글은 1-2줄 안내만(서버가 「개요」 절로 셈). 그래서 `## 개요` 라는 제목은 쓰지 않는다(주소가 `개요-2` 로 밀림). IT 문서 첫 절 이름은 「시스템 개요」 | 경고 |
| 절(가장 깊은 `##`-`####` 제목부터 다음 제목까지) 2,000자 이하. 넘으면 `###` 로 나눈다 | 실패 |
| 링크는 `help/` 안의 있는 파일·절만. 사용자 문서는 IT 문서를 링크하지 않는다 | 실패·경고 |
| 비밀번호·키·`jdbc:`·IP·내부 `http` 주소 금지(공개 저장소). 실명·사번도 쓰지 않는다 | 실패 |
| 접는 칸: 태그는 줄에 홀로, 속성은 `open` 만, `<summary>` 는 한 줄, 칸 안에 `#` 제목 금지(굵은 글로) | 실패 |
| 다른 HTML 은 쓰지 않는다(글자 그대로 보인다) | — |
| 단추 이름 바로 뒤에 괄호를 붙이지 않는다: `[저장](`page.tsx:10`)` 은 링크로 읽혀 「빈 링크」 실패. `[저장] (`page.tsx:10`)` 처럼 띄운다 | 실패 |
| 「키는」·「비밀번호는」 뒤에 값처럼 보이는 글을 두지 않는다(비밀 값 검사가 잡는다). 설정은 「설정 이름 `…`」으로 쓴다 | 실패 |

## 4. 고친 화면이면 — 바뀐 곳만

1. `git diff --stat <기준>..HEAD -- <화면 폴더> <BPMN> <서비스 패키지>` 로 바뀐 파일을 본다. 기준은 작업 브랜치의 분기점(`git merge-base origin/dev HEAD`).
2. 바뀐 것에 걸린 절만 고친다: 단추·칸 → user.md 화면 구성·작업 순서, 동작 추가 → it.md 개요 동작·조회 동작·P단계, 검증·메시지 → 장애 대응, 컬럼 → 데이터.
3. `it.md` 의 「소스」 줄 번호를 다시 맞춘다: `grep -n '<메서드명>' <파일>`. 개요의 기준 커밋도 바꾼다.
4. `node scripts/help/build-help.mjs --check --changed <기준>` 가 이 화면에 「도움말을 고치지 않았습니다」 경고를 내지 않아야 한다.

## 5. 생성·검사

```bash
node scripts/help/build-help.mjs            # index*.md·ai.gen.md·it.gen.md 다시 만듦
node scripts/help/build-help.mjs --check    # 실패 0 이어야 함(경고는 읽고 내 문서 것은 고친다)
node --test scripts/help/                   # 생성기를 고쳤을 때
```

- 생성 파일(`*.gen.md`, `index*.md`)은 손으로 고치지 않는다. 원문을 고치고 다시 만든다.
- 생성 파일도 원문과 같은 커밋에 넣는다(어긋나면 `--check` 실패).
- 화면에서 보려면 [MarkdownDocViewer](../mantine-aggrid-ui/references/components/markdown-editor.md) 규칙을 따른다(목차 = `##`·`###`, 표·mermaid·접는 칸 그림).

## 6. 보고

- 쓴 파일, 절 목록, 「확인 필요」 항목(파일:줄), `--check` 결과(실패·내 문서 경고 수).

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| `it.gen.md` 목록을 it.md 에 그대로 옮긴다 | it.md 는 업무·규칙·로직 설명. 목록은 생성 파일이 맡는다 |
| 소스를 안 읽고 비슷한 화면 문서를 본떠 쓴다 | 이름·메시지·길이는 이 화면 소스에서 확인한다 |
| 길이 불일치를 발견하고 화면 코드를 고친다 | 고치지 않는다. 「확인 필요」에 적고 보고한다 |
| P단계 안에 `### 입력` 제목을 쓴다 | 칸 안은 `**입력**:` 굵은 글. 제목은 절을 끊는다 |
| 줄 번호만 적고 메서드 이름을 빼서 금방 낡는다 | `메서드명` :줄 로 함께 적는다 |
| 절 하나에 P단계를 다 넣어 2,000자를 넘긴다 | `### 저장`, `### 삭제` 처럼 나누고 칸을 나눠 담는다 |
