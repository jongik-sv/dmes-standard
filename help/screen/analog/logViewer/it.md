---
이름: 로그 뷰어 구성·설정·장애 대응
설명: 로그 뷰어의 요청 경로, 로그 파일 설정, 상한과 장애 대응을 설명합니다
찾는 말: [로그 뷰어 설정, analog-express, ANALOG_LOG_BASE_DIR, ANALOG_MODULES, 허용되지 않은 module, 로그 트리 분석 요청이 많습니다, 로그 동기화 실패, LogSearchController, analog 서버]
---

# 로그 뷰어 IT 담당자 안내

## 시스템 개요

- 별도 서버(analog)가 모듈 서버의 로그 파일을 읽어 반환합니다. DB 는 사용하지 않습니다.
- 화면은 m-analog 패키지에 있습니다. 포털은 얇은 래퍼로 이 화면을 엽니다.
- OASIS·BPMN 이 아닌 REST 경로를 사용합니다. 권한은 BFF 가 경로에서 키를 추출해 확인합니다.

| 항목 | 내용 |
|---|---|
| 화면 | 로그 뷰어 · `analog:anl/logViewer` · 메뉴 로그 분석 > 로그 조회 |
| 화면 소스 | 래퍼 `src/frontend/m-analog/pages/anl/logViewer.tsx` → 본체 `src/frontend/m-analog/src/anl/log-viewer/analog-log-viewer.tsx` |
| 요청 경로 | `/api/analog/rest/logViewer/search/{BE 경로}` (`log-viewer-api.ts` `BASE` :23) |
| 권한 키 | `analog/logviewer/search` 하나. 허용 값 `search`. 이 키로 부를 수 있는 서버 경로는 `/api/meta`·`/log/range/time`(`/tree`·`/download` 포함)·`/log/refresh` 뿐입니다(`m-mcm/lib/http/rest-routes.ts`) |
| BE | `src/backend/analog` · `api/src/main/java/com/dongkuk/dmes/analog/web/LogSearchController.java` |
| BE 인증 | `ClientKeyFilter` 는 BFF 가 붙인 `X-Client-Key` 헤더만 확인합니다 |
| 줄 번호 기준 | `47cd17abc` |

## 업무 목적

- 서버에 접속하지 않고 화면에서 기간·검색어로 로그를 조회합니다.
- 한 요청의 서비스 흐름과 SQL 을 트리로 확인하고, SQL 에 바인드 값을 채웁니다.
- 맞춤 레포트 실행 기록(`맞춤 레포트 실행 …`)처럼 서버 로그에만 기록하는 내용도 이 화면에서 확인합니다.

## 조회 동작

BFF 가 `/api/analog/rest/logViewer/search` 앞부분을 제거하고 analog BE 로 전달합니다.

| BE 경로 | 메서드 | 작업 |
|---|---|---|
| `/api/meta` | `MetaApiController.meta` :31 | 모듈 목록·클라이언트 유형·제목 |
| `/log/range/time` | `logRangeTimeApi` :278 | 기간·검색어로 로그 본문과 서비스 목록 |
| `/log/range/time/tree` | `logRangeTimeTree` :225 | 서비스 실행 트리(파싱). 동시 실행 상한 있음 |
| `/log/range/time/download` | `logRangeTimeDownload` :210 | 같은 조건의 로그를 텍스트 파일로 다운로드 |
| `/log/refresh` | `refreshLogOnServer` :160 | 외부 프로그램으로 실시간 로그를 가져옵니다 |

- 화면 쪽 호출: `fetchAnalogMeta` :70, `searchLogRangeTime` :75, `fetchLogRangeTimeTree` :88, `buildDownloadUrl` :97, `refreshRealtimeLog` :107(`log-viewer-api.ts`).
- 설정 목록에 있는 모듈 값만 경로에 사용할 수 있습니다(`validateModule` :457).
- 시작 시각이 종료 시각보다 늦으면 거절합니다(`logRangeTime` :293).

## 런타임

설정은 `src/backend/analog/api/src/main/resources/application.yml` 의 `analog-express.*` 에 있습니다. 값은 환경 변수로 변경합니다.

| 키 | 환경 변수 | 뜻 |
|---|---|---|
| `modules` | `ANALOG_MODULES` | 조회 대상 모듈 목록(화면 「모듈」 콤보) |
| `client_types` | `ANALOG_CLIENT_TYPES` | 클라이언트 유형 |
| `log_base_dir` | `ANALOG_LOG_BASE_DIR` | 로그 폴더. `{MODULE}` 자리에 모듈 이름 |
| `file_search_limit_megabyte` | - | 한 번에 조회하는 파일 크기 상한 |
| `tree_parse_pool_size` | - | 트리 파싱 동시 실행 상한(기본 8) |
| `ftp_client` | - | 실시간 로그 가져오기 프로그램 경로. 없으면 안내 문구만 반환 |

- 압축(gz) 로그는 해제 캐시 폴더에 압축을 풀어 조회합니다. 캐시 폴더는 `unzip_cache_dir` 이고, 비워 두면 로그 폴더 아래 `.analog-unzip-cache` 를 사용합니다.

## 장애 대응

| 문구 | 원인 | 조치 |
|---|---|---|
| `허용되지 않은 module 입니다: …` | 모듈이 `ANALOG_MODULES` 에 없음 | 설정에 모듈 추가 후 재기동 |
| `조회 시작 시각이 종료 시각보다 늦습니다.` | 시작·종료 시각이 뒤바뀜 | 기간 수정 |
| `로그 트리 분석 요청이 많습니다. 잠시 뒤 다시 시도하세요.` | 트리 파싱 동시 실행 상한 초과(503) | 잠시 뒤 재시도. 자주 발생하면 `tree_parse_pool_size` 검토 |
| `ftp 프로그램이 정의 되지 않았습니다. …` | `ftp_client` 미설정 | 실시간 가져오기를 사용하면 설정 |
| `동기화 실패 : …` · `… — 로그 동기화 실패` | 가져오기 프로그램 실패 | analog 서버 로그 확인 |
| 403 | 역할에 `logViewer.search` 없음. 포털과 analog 가 각각 확인합니다(analog 로그 `[permission-check] 403`) | 권한 작업대에서 부여. 부여한 뒤 최대 60초 안에 반영 |
| `권한을 확인할 수 없습니다. …`(503) | analog 가 mcm 에서 권한을 받지 못함 | mcm 기동 상태와 analog 의 `MCM_WAS_URL` 확인 |
| 결과가 비어 있음 | 로그 폴더 경로·파일 이름 형식이 설정과 다름 | `log_base_dir`·`log_file_name_format` 확인 |

## 확인 필요

- **화면 등록이 두 곳**: 포털은 `src/frontend/m-mcm/app/portal/module-config.ts:78` `ANALOG_STATIC_PAGES` 로 이 화면을 엽니다. `src/frontend/m-mcm/page-components/anl/logViewer/page.tsx` 에도 같은 화면을 다시 내보내는 파일이 있습니다(주석 「PAGE_REGISTRY(glob) 등록용」). DB 뷰어에는 이런 파일이 없습니다. 현재 이 파일을 사용하는 곳이 있는지는 실측하지 않았습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-analog/pages/anl/logViewer.tsx` | 포털 진입 래퍼 |
| 화면 | `src/frontend/m-analog/src/anl/log-viewer/analog-log-viewer.tsx` | 워크스페이스·조회 조건·문서 탭 |
| 화면 | `…/log-viewer/log-viewer-api.ts` · `tree-model.ts` · `sql-bind.ts` | 호출, 트리, 바인드 채우기 |
| 등록 | `src/frontend/m-mcm/app/portal/module-config.ts` | m-analog 화면 등록 |
| BE | `src/backend/analog/api/…/analog/web/LogSearchController.java` · `MetaApiController.java` | 로그 조회·트리·내려받기·메타 |
| BE | `src/backend/analog/api/…/analog/config/AnalogSearchExecutors.java` | 검색·트리 스레드 풀, 동시 실행 상한 |
| BE | `src/backend/analog/api/…/analog/security/ClientKeyFilter.java` | BFF 키 확인 |
| 메뉴 | `src/backend/mcm/api/…/init/seed/ModuleMenuSeeder.java` `seedAnalogMenus` | OBJECT(SYSTEM_CODE analog)·메뉴 |
| 시험 | `src/frontend/m-analog/tests/log-viewer/tree-model.test.ts` | 트리 모델 |
