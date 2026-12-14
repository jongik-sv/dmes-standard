---
이름: MDM 캐시 관리 처리 흐름·캐시 동작
설명: 모듈 MDM 캐시의 상태 판정, 강제 기록·적재 흐름, 장애 대응을 설명합니다
찾는 말: [MDM 캐시, mdmMeta, metaFeed, 강제 기록, EVICT, RELOAD, TB_MDM_META_REV, appliedSeq, latestSeq, 최신 아님, 연결 안 됨, MDM027, MdmRevisionPoller, metaSignal, 캐시 수명]
---

# MDM 캐시 관리 IT 담당자 안내

MDM 캐시 관리 화면이 호출하는 두 갈래 서비스, 캐시 반영 방식, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

- 이 화면은 OASIS 서비스 하나가 아니라 두 갈래 서비스를 호출합니다.
  - 조회·신규: 업무 모듈마다 cactus REST `/api/{module}/mdmMeta/*`
  - 삭제·재등록: MDM OASIS `/api/mdm/oasis/metaFeed/save`(강제 기록)
- 이 화면 전용 테이블은 없습니다. 저장 대상은 MDM 변경 기록 `TB_MDM_META_REV` 하나입니다.

| 항목 | 내용 |
|---|---|
| 화면 | MDM 캐시 관리 · `mcm:csa/mdmCacheMng` · 메뉴 시스템관리(csa) |
| 대상 모듈 | `mcm` · `mls` · `mqc` · `mpp` · `mpn`(`MDM_CACHE_MODULES` types.ts:4). 값은 소문자 그대로 행 키·REST 경로에 사용합니다. 화면 표시 이름(「모듈」 열, 「캐시 항목 — 이름」 제목, 「캐시 등록 — 이름」 팝업 제목)은 MDM 마스터 코드 `MODULE` 이름입니다(대문자로 맞춰 찾음, 조회 실패 때 공통·물류·품질·생산·APS, `useModuleNames`) |
| 모듈 REST | `GET status` · `GET entries` · `GET entry` · `POST load` → `src/backend/cactus-core/src/main/java/com/dongkuk/dmes/cactus/mdm/MdmMetaController.java` |
| MDM OASIS | `/api/mdm/oasis/metaFeed/save` → BPMN `src/backend/mdm/api/src/main/resources/services/feed/metaFeed.bpmn` → `metaFeedService` `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/feed/metaFeed/service/MetaFeedService.java` |
| 버튼 키 | `search` · `save`([신규]) · `delete`([삭제]) · `reload`([재등록]). BPMN 동작이 아니라 화면 버튼 키입니다(`scripts/perm/rest-supplement.json`) |
| 쓰는 테이블 | `TB_MDM_META_REV`(MDM 스키마, 강제 기록 행 추가) |
| 줄 번호 기준 | `f33407534` |

## 업무 목적

- 업무 모듈은 MDM 의 컬럼·도메인·룰·룰 세트·마스터코드·전문을 메모리 캐시에 올려 사용합니다.
- MDM 에서 저장하면 변경 기록과 신호로 모듈 캐시가 자동으로 갱신됩니다. 이 화면은 그 과정이 어긋났을 때 사용하는 관리 도구입니다.
- 모듈별 반영 순번과 캐시 항목·값을 확인합니다. 필요하면 캐시를 강제로 삭제하거나 다시 적재합니다.
- 정보 자체의 수정은 MDM 화면(룰·코드·컬럼 사전)이 담당합니다.

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 업무 화면에 옛 룰·코드 | 「모듈 상태」 확인 → 항목 [재등록] | - |
| 모듈 상태 「최신 아님」 오래 지속 | 모듈 로그·MDM 연결 확인 | - |
| 배포 직후 자주 사용하는 항목 미리 적재 | [신규] | - |
| 값 자체가 틀림 | MDM 에서 정의 수정 | 룰·코드·컬럼 사전 |

## 핵심 규칙

```text
상태 = 응답 실패 → 401 인증 실패 · 403 권한 없음 · 그 밖 연결 안 됨
     | 연속 실패 > 0      → 확인 실패
     | 적용 순번 < MDM 최신 순번 → 최신 아님
     | 그 밖              → 정상
MDM 최신 순번 = 응답한 모듈들이 마지막 확인 때 받은 latestSeq 의 최댓값
```

- 화면은 MDM 을 따로 호출하지 않고 모듈 응답만으로 최신 순번을 결정합니다(`stateOf` api.ts:112 · `fetchAllStatus` :122).
- 신규(`load`)는 BFF 가 연결한 모듈 인스턴스 하나에만 적재합니다. 이미 있으면 삭제한 뒤 다시 적재합니다.
- 삭제·재등록(강제 기록)은 `TB_MDM_META_REV` 에 행을 추가합니다. 모든 모듈의 모든 인스턴스가 다음 확인 때 이 행을 반영합니다.
- 룰·룰 세트·코드·전문은 정의 키 단위로 기록합니다. 본문 행(`X@1.000`)을 선택해도 정의 키 `X` 로 기록하므로 목차와 모든 버전 본문이 함께 처리됩니다(D-154, `groupByType` api.ts:329).
- 모듈 REST 의 status·entries·entry·load 와 강제 기록은 SYSADMIN 만 실행할 수 있습니다.

## 처리 흐름

[삭제]·[재등록]을 누르면 `runForce` page.tsx:372 이 아래 흐름으로 처리합니다.

```mermaid
flowchart TD
  A["항목 선택 → [삭제]/[재등록]"] --> P1["P-01 확인 창<br/>영향 범위 안내"]
  P1 --> P2["P-02 종류별 강제 기록<br/>metaFeed/save"]
  P2 -->|실패| E["부분 실패 안내<br/>남은 종류"]
  P2 --> P3["P-03 MDM 신호·모듈 확인<br/>EVICT 지움 · RELOAD 다시 받음"]
  P3 --> P4["P-04 화면 기다리기<br/>적용 순번 ≥ toSeq"]
  P4 --> R["표·상세 다시 조회"]
```

## 로직 상세

- 화면 파일은 `src/frontend/m-mcm/page-components/csa/mdmCacheMng/` 아래입니다.
- `MetaFeedService.java` 의 줄은 「MetaFeedService」, `MdmMetaController.java` 의 줄은 「Controller」로 적습니다.

### 강제 기록 P-01-P-02

<details open>
<summary>**P-01** 확인 창</summary>

- **입력**: 「캐시 항목」에서 체크한 행
- **처리**: 선택한 건수와 영향 범위(모든 모듈, 신호를 놓치면 최대 5분)를 표시합니다. 버전 대상이 섞여 있으면 목차와 모든 버전 본문이 함께 처리된다는 안내를 덧붙입니다
- **출력**: 확인하면 P-02
- **소스**: `confirmForce` page.tsx:433
</details>

<details>
<summary>**P-02** 종류별 강제 기록</summary>

- **입력**: 대상 종류별 정의 키 묶음, `kind`(EVICT·RELOAD)
- **처리**:
  1. 화면은 종류마다 차례로 `metaFeed/save` 를 호출합니다. 키는 `grids.keys.rows[{key}]` 로 보냅니다
  2. 서버는 SYSADMIN 이 아니면 `MDM027` 로 거절합니다(BFF 권한 `mdm/metafeed/save` 와 별도로 다시 확인)
  3. kind 는 EVICT·RELOAD 만, 키는 공백 제거·중복 제거(COLUMN 은 대문자), 500개까지, 키마다 100자까지
  4. `MetaRevisionRecorder.force` 가 키를 펼치지 않고 그대로 기록합니다
- **출력**: `fromSeq` · `toSeq` · `count`
- **예외**: 한 종류가 실패하면 그 자리에서 멈춥니다. 앞 종류는 이미 기록된 상태입니다. 화면은 `…은(는) 반영했고, …부터 반영하지 못했습니다(남은 종류: …)` 를 표시합니다
- **소스**: `forceByType` api.ts:289 · `forceKeys` api.ts:261 · `save` MetaFeedService:139 · `TARGET_KEY_CHARS_MAX` :50 · `MAX_KEYS` :48
</details>

### 반영·기다리기 P-03-P-04

<details>
<summary>**P-03** 모듈 반영</summary>

- **입력**: `TB_MDM_META_REV` 새 행
- **처리**:
  1. 커밋 뒤 MDM 이 각 모듈에 `POST /internal/mdm/metaSignal` 신호를 보냅니다(최선 노력)
  2. 모듈 `MdmRevisionPoller` 가 확인을 예약하고 `changes(since)` 로 새 행을 조회합니다
  3. EVICT 는 키를 삭제합니다. RELOAD 는 삭제한 뒤 바로 다시 적재합니다. 버전 대상은 목차와 현재 시각의 최종 본문을 적재합니다
  4. 신호를 놓쳐도 정기 확인(`cactus.mdm.poll-interval`, 기본 5분)에서 반영합니다
- **출력**: 모듈 적용 순번(appliedSeq) 증가
- **소스**: `MetaRevisionRecorder.java` · `MdmMetaSignalController.java` · `MdmRevisionPoller.java` `requestPoll` :156
</details>

<details>
<summary>**P-04** 화면 기다리기</summary>

- **입력**: 모든 종류가 성공했고 `toSeq` 가 있을 때
- **처리**: 선택한 모듈의 적용 순번을 2.5초마다 조회합니다. `toSeq` 이상이면 항목을 다시 조회합니다. 재등록은 강제 기록한 키가 표에 다시 표시되어야 끝납니다
- **출력**: 표·상세 갱신
- **예외**: 25초 안에 반영되지 않으면 `아직 반영 전입니다. 잠시 뒤 [조회]로 다시 확인하세요.` 반영됐는데 키가 표시되지 않으면 `반영됐지만 일부 항목이 아직 목록에 없습니다…`. 모듈을 바꾸거나 [조회]·새 강제 실행을 하면 대기를 멈춥니다
- **비고**: 선택한 모듈 하나만 대기합니다. 다른 모듈·인스턴스의 반영 여부는 [조회]로 확인하세요
- **소스**: `runForceWait` forceWait.ts:34 · `decideForceWait` utils.ts:128 · `FORCE_WAIT_LIMIT_MS` utils.ts:81
</details>

### 신규 P-05

<details>
<summary>**P-05** 선택한 모듈에 미리 적재</summary>

- **입력**: 「캐시 등록」 팝업의 대상 종류와 키(쉼표·빈칸·줄바꿈으로 나눔, 중복 제거)
- **처리**: `POST /api/{module}/mdmMeta/load` 를 호출합니다. COLUMN 은 물리명으로 바꿉니다. 버전 대상의 정의 키는 묶음 전체를 삭제한 뒤 목차와 현재 시각 본문을 적재합니다. 본문 키는 그 본문만 적재합니다
- **출력**: `loaded` · `missing`(MDM 에 없음) · `unavailable`(받을 수 없음). 하나라도 있으면 `적재 n건, MDM 에 없음 n건(…), 받을 수 없음 n건(…)`
- **예외**: 모듈이 응답하지 않으면 `모듈을(를) 선택하세요.` 를 표시하고 팝업을 열지 않습니다
- **소스**: `RegisterModal.tsx` `handleSubmit` · `loadKeys` api.ts:256 · `load` Controller:262
</details>

## 조회 동작

| 호출 | 소스 | 작업 |
|---|---|---|
| `GET /api/{m}/mdmMeta/status` | `status` Controller:141 | 적용·최신 순번, 마지막 성공, 연속 실패, 종류별 항목 수·추정 크기, 힙, 수명 설정. 화면은 다섯 모듈을 함께 호출합니다 |
| `GET …/entries` | `entries` Controller:184 | 종류·키 부분 일치로 필터링하고 key·bytes·hits 로 정렬한 뒤 페이지를 나눕니다. 화면은 0쪽 200건만, 서버 상한 500 |
| `GET …/entry` | `entry` Controller:232 | 항목 하나의 캐시 값 전체. `peek` 이므로 조회 수·수명을 바꾸지 않고 MDM 에서 다시 받지 않습니다. 없으면 404 `MDM_ENTRY_NOT_CACHED` |

- 상세 응답에는 컬럼 `bizExpr.text`·룰 정의 전체가 포함됩니다. SYSADMIN 상세 보기에만 허용한 예외입니다(컨트롤러 주석, 2026-10-02).
- 화면의 GET 은 `getJson` 을 사용하므로 401 을 받아도 로그인 화면으로 이동하지 않습니다. 신규·삭제·재등록은 `apiRequest` 를 사용하므로 401 이면 로그인 화면으로 이동합니다.

## 데이터

### 캐시 항목(모듈 메모리)

| 칸 | 화면 열 | 뜻 |
|---|---|---|
| `type` · `key` | 대상 · 키 | COLUMN·DOMAIN·RULE·RULE_SET·CODE·LAYOUT. 버전 본문은 `정의키@ver` |
| `part` · `current` | 구분 | 값·목차·본문(최종)·본문(옛) |
| `absent` | 값 | MDM 에 없음을 기록해 둔 항목 |
| `loadedAt` · `lastAccessAt` · `hits` | 적재 시각 · 마지막 조회 · 조회 수 | |
| `remainingSeconds` | 남은 수명(초) | 적재 + `max-age` 와 마지막 조회 + 유휴 수명 중 이른 쪽. 옛·예약 본문의 유휴 수명은 `old-version-max-idle`(`MdmMetaCache.expiresAt` :612) |
| `bytes` | 추정 크기 | UTF-8 JSON 길이. 실제 힙은 더 큽니다 |

수명 설정(`cactus.mdm.*`, `MdmClientProperties.java` 기본값): `max-entries` 20,000 · `max-age` 24시간 · `max-idle` 60분 · `old-version-max-idle` 10분 · `poll-interval` 5분.

### TB_MDM_META_REV

| 컬럼 | DB 길이 | 사용처 |
|---|---|---|
| `REV_SEQ` PK | IDENTITY | 순번. 모듈 적용 순번과 비교 |
| `TARGET_TYPE` | 20 | 대상 종류 |
| `TARGET_KEY` | 100 | 키. 강제 기록이 100자를 넘으면 거절 |
| `CHANGE_KIND` | 10 | SAVE(MDM 저장)·EVICT·RELOAD |

- 근거: `src/backend/mdm/…/entity/MdmMetaRev.java`.

## 런타임

1. 호출 경로는 화면 → 포털 BFF → 모듈 WAS 입니다. `/api/{m}/mdmMeta/*` 는 BFF·mcm 필터에서 로그인 여부만 확인합니다(AUTH_ONLY, `proxy.ts` `authOnlyPatterns` · `EndpointPermissionFilter` `mdmmeta/`).
2. 실제 권한은 `MdmMetaController.isSysadmin` :305 이 확인합니다. 인증 문맥이 있으면 그 권한, 없을 때만 `X-Authenticated-Role` 헤더로 판정합니다. 모듈 이름이 다르면 404 입니다.
3. `metaFeed/save` 는 BFF 권한 키 `mdm/metafeed/save` 를 거칩니다. 시더가 OBJECT `metaFeed`(SYSTEM_CODE mdm)를 등록합니다(`MdmMenuSeeder.seedMdmCacheMenus`). 허용 값 `save,search,view` 는 `ObjPermCatalog.java` 에 정의돼 있습니다. SYSADMIN 에게는 허용 값 전부가 부여됩니다.
4. 캐시는 인스턴스마다 따로 관리됩니다. 「인스턴스」 열에는 응답한 인스턴스 하나만 표시됩니다.
5. 폴링이 계속 실패해도 캐시를 비우지 않습니다. 이전 값으로 계속 동작하고 「연속 실패」만 증가합니다.

## 장애 대응

### 상태별 볼 곳

| 상태 | 원인 | 조치 |
|---|---|---|
| 연결 안 됨 | 모듈 WAS 가 중지됐거나 BFF 가 연결하지 못함(네트워크·5xx·404) | 모듈 기동·BFF 연결 확인 |
| 인증 실패 | 모듈이 BFF 요청을 인증하지 못함(401) | 모듈 cactus 보안 설정·`X-Client-Key` 확인 |
| 권한 없음 | SYSADMIN 아님(403 `시스템 관리자만 할 수 있습니다`) | SYSADMIN 으로 접속 |
| 확인 실패 | 모듈이 MDM 변경 확인에 연속으로 실패 | 모듈 로그(첫 실패만 WARN), `cactus.mdm.base-url`, MDM 기동 확인 |
| 최신 아님 | 신호를 놓쳤거나 확인 중 | 5분 기다리거나 [조회]. 계속되면 확인 실패와 같은 방법으로 확인 |

### 거절 문구

| 문구 | 원인 |
|---|---|
| `MDM027` · `시스템 관리자만 할 수 있습니다` | SYSADMIN 이 아닌 사용자가 강제 기록을 실행 |
| `변경 종류(kind)는 EVICT·RELOAD 중 하나여야 합니다` | 화면 밖 호출 |
| `키는 100자를 넘을 수 없습니다` · `키는 한 번에 500개까지 받습니다` | 키 길이·개수 초과 |
| `MDM 응답에 결과가 없습니다(metaFeed/save).` | 응답에 `data.result` 없음. MDM 로그 확인 |

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/csa/mdmCacheMng/page.tsx` | 모듈 상태·항목·상세·강제 기록 |
| 화면 | `…/mdmCacheMng/api.ts` · `forceWait.ts` · `utils.ts` · `types.ts` | 호출, 상태 판정, 반영 기다리기 |
| 화면 | `…/mdmCacheMng/RegisterModal.tsx` | 「캐시 등록」 팝업 |
| 모듈 | `src/backend/cactus-core/src/main/java/com/dongkuk/dmes/cactus/mdm/MdmMetaController.java` | status·entries·entry·load, SYSADMIN 판정 |
| 모듈 | `…/cactus/mdm/MdmMetaCache.java` · `MdmRevisionPoller.java` · `MdmMetaSignalController.java` · `MdmClientProperties.java` | 캐시, 변경 확인, 신호, 설정 |
| MDM | `src/backend/mdm/api/src/main/resources/services/feed/metaFeed.bpmn` · `MetaFeedService.java` | 강제 기록(save), 변경 목록(search), 정의 묶음(view) |
| MDM | `src/backend/mdm/lib/…/common/metarev/MetaRevisionRecorder.java` | 변경 기록, 커밋 뒤 신호 |
| 권한 | `src/frontend/m-mcm/proxy.ts` · `mcm-core/…/security/endpoint/EndpointPermissionFilter.java` · `mcm/api/…/init/seed/MdmMenuSeeder.java` | AUTH_ONLY, OBJECT 시드 |
| 시험 | `cactus-core/src/test/…/cactus/mdm/MdmMetaControllerTest.java` · `src/frontend/m-mcm/tests/csa/mdmCacheMng/*.test.ts` · `mdm/api/src/test/…/feed/MetaFeedOasisHttpTest.java` | 컨트롤러, 화면 판정, MDM 호출 |
