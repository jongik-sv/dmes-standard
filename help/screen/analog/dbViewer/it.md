---
이름: DB 뷰어 검사 규칙·설정·장애 대응
설명: DB 뷰어의 SQL 검사, 차단 표·칸, 설정과 장애 대응을 설명합니다
찾는 말: [DB 뷰어 설정, ANALOG_DB_URL, ANALOG_DB_ALLOWED_SCHEMAS, 허용되지 않은 스키마, 단일 테이블 조회만, DB 뷰어가 설정되지 않았습니다, DbViewerValidator, dbViewerAudit, ADR-0002]
---

# DB 뷰어 IT 담당자 안내

## 시스템 개요

- analog 서버가 읽기 전용 DB 계정으로 허용 스키마의 표 하나를 조회합니다.
- 사용자가 입력한 SQL 을 그대로 실행하지 않습니다.
- 서버가 SQL 을 검사·분해한 뒤 그 조각으로 SQL 을 다시 만듭니다.
- 화면은 m-analog 패키지에 있습니다. 포털은 얇은 래퍼로 화면을 엽니다.
- 설계 근거는 `docs/guide/adr/0002-analog-readonly-db-viewer.md` 입니다.

| 항목 | 내용 |
|---|---|
| 화면 | DB 뷰어 · `analog:anl/dbViewer` · 메뉴 로그 분석 > 로그 조회 |
| 화면 소스 | 래퍼 `src/frontend/m-analog/pages/anl/dbViewer.tsx` → 본체 `src/frontend/m-analog/src/anl/db-viewer/analog-db-viewer.tsx` |
| 요청 경로 | `/api/analog/rest/dbViewer/query/db/{tables·columns·query·lob}` (`db-viewer-api.ts` `BASE` :20) |
| 권한 키 | `analog/dbviewer/query` 하나. 허용 값 `query`. 이 키로 부를 수 있는 서버 경로는 `/db/tables`·`/db/columns`·`/db/query`·`/db/lob` 뿐입니다(`m-mcm/lib/http/rest-routes.ts`). 다른 화면의 권한으로는 이 경로를 부를 수 없습니다 |
| BE | `src/backend/analog/api/src/main/java/com/dongkuk/dmes/analog/web/DbViewerController.java` → `db/DbViewerService.java` |
| 검사 | `db/DbViewerValidator.java` |
| 줄 번호 기준 | `47cd17abc` |

## 업무 목적

- IT 담당자가 DB 도구 없이 화면에서 표 자료와 컬럼 정보를 확인합니다.
- 수정 기능은 없습니다. 현업에 배포할 조회는 맞춤 레포트 관리에서 만듭니다.

## 핵심 규칙

`DbViewerValidator.parseSelect` :94 가 검사합니다.

- 허용하는 형식은 `SELECT 컬럼들 FROM 스키마.표 [WHERE …]` 한 문장뿐입니다. 스키마는 생략할 수 없습니다.
- 거절: `;` 복문, 주석, 괄호(함수·서브쿼리), JOIN·UNION·GROUP BY·ORDER BY·ROWNUM·FETCH 등 금지 낱말(`FORBIDDEN` :38).
- 길이: SQL 4000자, WHERE 500자, 컬럼 100개.
- 이름에 `PASS`·`PWD`·`HASH`·`TOKEN`·`SECRET`·`PRIVATE` 가 포함된 컬럼은 거절합니다.
- `SELECT *` 이면 그 칸만 빼고 컬럼을 펼칩니다(`SENSITIVE_COLUMN` :45).
- 허용 목록에 있는 스키마만 조회할 수 있습니다. 기본값 `MCMAPUSER` · `MCM_SOURCE` · `MCM_BACKUP` · `MCAAPUSER` · `MDMAPUSER`(`DbViewerProperties` :17).
- 코드에 고정된 차단 표 4개(자격증명·감사·대화·메모)는 설정으로 해제할 수 없습니다(`BUILT_IN_DENIED_TABLES` :24).
- 설정 `denied-tables` 의 표는 이 4개에 추가됩니다.
- 처음에는 200건을 조회합니다. [더보기]는 5000건씩 30000건까지 조회합니다.
- 응답은 8MB, 칸 하나는 4000자에서 자릅니다.
- 쿼리 시간 상한은 10초입니다(`DbViewerDataConfig` :37).

## 조회 동작

| BE 경로 | 메서드 | 작업 |
|---|---|---|
| `GET /db/tables` | `tables` :46 → `listTables` :256 | 스키마의 표 목록(ALL_TABLES) |
| `GET /db/columns` | `columns` :52 → `listColumns` :270 | 컬럼·타입·PK·FK·주석 |
| `POST /db/query` | `query` :58 → `query` :285 · `queryMore` :296 · `queryStructured` :303 | 자유 SQL, 더보기, 구조화 조회 |
| `POST /db/lob` | `lob` :105 → `readLob` :611 | 행의 ROWID 로 LOB 한 칸만 다시 조회 |

- 줄 번호 앞은 `DbViewerController.java`, 뒤는 `DbViewerService.java` 입니다.
- 「컬럼 속성」의 MDM 이름은 DB 뷰어 BE 에서 받지 않습니다. 화면이 `/api/mcm/mdmMeta` 컬럼 사전에서 받습니다(`column-caption.ts`).
- 성공한 조회는 로거 `dbViewerAudit` 에 INFO 로 기록합니다(스키마·표·건수·시간·SQL).
- 검사에서 거절한 요청도 사용자 ID 와 거절 사유 코드를 기록합니다(`auditRejectedQuery` :172).

## 런타임

`src/backend/analog/api/src/main/resources/application.yml` 의 `analog.db.*` 입니다.

| 키 | 환경 변수 | 뜻 |
|---|---|---|
| `url` · `username` 등 접속 정보 | `ANALOG_DB_URL` · `ANALOG_DB_USERNAME` 등 | 비우면 뷰어가 비활성화되고 모든 요청이 503 |
| `allowed-schemas` | `ANALOG_DB_ALLOWED_SCHEMAS` | 허용 스키마. 늘릴 때는 DBA SELECT 권한 확인과 ADR 개정 |
| `denied-tables` | `ANALOG_DB_DENIED_TABLES` | 추가로 차단할 표 |
| `max-rows` · `max-rows-all` · `more-chunk` | - | 200 · 30000 · 5000 |
| `query-timeout-seconds` | - | 10 |

- 접속 계정은 SELECT 권한만 있는 계정을 사용합니다. 서버 검사는 보조 방어선입니다.

## 장애 대응

| 문구 | 원인 | 조치 |
|---|---|---|
| `DB 뷰어가 설정되지 않았습니다. …`(503) | `ANALOG_DB_URL` 이 비었음 | 접속 정보 설정 후 analog 재기동 |
| `허용되지 않은 스키마입니다: …` | 허용 목록 밖 | 정말 필요하면 설정과 ADR 개정 |
| `단일 테이블 조회만 지원합니다.` · `괄호(함수·서브쿼리)는 v1에서 지원하지 않습니다.` | 지원하지 않는 SQL 형식 | 표 하나 + WHERE 로 다시 작성 |
| `허용되지 않은 키워드가 포함되어 있습니다.` | 금지 낱말 | 정렬·집계는 사용할 수 없음 |
| `…에 민감 정보가 포함되어 조회할 수 없습니다.` | 민감 칸 이름 | 그 칸을 빼고 조회 |
| `조회할 수 없는 표입니다: …` | 차단 표 | 조회 불가 |
| `ROWID·기본키가 없는 대상이라 이어 볼 수 없습니다. WHERE 로 좁혀 주세요.` | 더보기 정렬 기준 없음 | WHERE 로 좁힘 |
| 403 | 역할에 `dbViewer.query` 없음. 포털과 analog 가 각각 확인합니다(analog 로그 `[permission-check] 403`) | 권한 작업대에서 부여. 부여한 뒤 최대 60초 안에 반영 |
| `권한을 확인할 수 없습니다. …`(503) | analog 가 mcm 에서 권한을 받지 못함 | mcm 기동 상태와 analog 의 `MCM_WAS_URL` 확인 |

## 확인 필요

- **화면의 스키마 목록이 고정**: 서버 허용 스키마는 환경 변수로 바뀝니다(`DbViewerProperties.java:17`, `application.yml` `ANALOG_DB_ALLOWED_SCHEMAS`).
  - 화면은 `db-viewer-api.ts:23` 의 5개 스키마로만 표 목록을 받습니다(`analog-db-viewer.tsx:231`).
  - 서버에 스키마를 추가해도 왼쪽 트리에 표시되지 않습니다.
  - :22 주석에는 「여기 목록은 표시 순서·라벨」이라고 적혀 있습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-analog/pages/anl/dbViewer.tsx` | 포털 진입 래퍼 |
| 화면 | `src/frontend/m-analog/src/anl/db-viewer/analog-db-viewer.tsx` | 표 트리·SQL 편집·결과·컬럼 속성 |
| 화면 | `…/db-viewer/db-viewer-api.ts` · `load-more.ts` · `lob-viewer-modal.tsx` · `column-caption.ts` | 호출, 더보기, LOB 보기, MDM 이름 |
| 등록 | `src/frontend/m-mcm/app/portal/module-config.ts` `ANALOG_STATIC_PAGES` | m-analog 화면 로드 |
| BE | `src/backend/analog/api/…/analog/web/DbViewerController.java` · `DbViewerExceptionHandler.java` | 경로, 오류 본문 |
| BE | `src/backend/analog/api/…/analog/db/DbViewerService.java` · `DbViewerValidator.java` · `DbViewerLobSupport.java` | 조회·검사·LOB |
| BE | `src/backend/analog/api/…/analog/db/DbViewerProperties.java` · `DbViewerDataConfig.java` | 설정, 접속 |
| 메뉴 | `src/backend/mcm/api/…/init/seed/ModuleMenuSeeder.java` `seedDbViewerMenu` | OBJECT(SYSTEM_CODE analog)·메뉴 |
| 시험 | `src/frontend/m-analog/tests/db-viewer/*.test.ts` | 더보기·LOB·컬럼 이름 |
