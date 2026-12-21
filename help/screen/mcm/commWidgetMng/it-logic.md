---
이름: 위젯 관리 — 화면 로직
설명: 위젯 정의·기본 배치·기본 탭의 저장 규칙과 처리 흐름, 소스 위치를 설명합니다
찾는 말: [위젯 정의 저장, WidgetDefSavedEvent, 기본 배치 저장, 기본 탭 채번, def-N, 위젯 삭제 거절, 쿼리 시험, previewQuery, CommWidgetMngService, WidgetDefConfigRules]
---

# 위젯 관리 화면 로직

위젯 관리 화면에서 서버가 검사하는 내용과 저장 순서를 소스 위치와 함께 설명합니다.
유형별 설정 칸, 등록 순서, 오류 문구는 [위젯 만드는 여러 가지 방법](it.md)을 참고하세요. 이 문서에서는 그 내용을 반복하지 않습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 위젯 관리 · `mcm:csa/commWidgetMng` · 메뉴 시스템관리(csa) |
| OASIS 서비스 | `/api/mcm/oasis/commWidgetMng/{action}` |
| 동작(정의) | `search` · `save` · `delete` · `previewQuery` |
| 동작(기본 배치) | `searchLayouts` · `loadLayout` · `saveLayout` · `deleteLayout` · `searchDepts` |
| 동작(기본 탭) | `loadDefaultTabs` · `saveDefaultTab` · `deleteDefaultTab` · `reorderDefaultTabs` |
| REST | `upload`(미디어 파일 업로드). OASIS 가 아닌 `WidgetMediaController` 가 처리합니다 |
| BPMN | `src/backend/mcm/api/src/main/resources/services/csa/commWidgetMng.bpmn` |
| 서비스 빈 | `commWidgetMngService` → `CommWidgetMngService.java`(정의) · `commWidgetLayoutService` → `CommWidgetLayoutService.java`(홈 배치) · `commWidgetDefaultTabService` → `CommWidgetDefaultTabService.java`(기본 탭) |
| 주 테이블 | `MCMAPUSER.TB_MCM_WIDGET_DEF` · `TB_MCM_WIDGET_DEFAULT_LAYOUT` · `TB_MCM_WIDGET_DEFAULT_TAB` · `TB_MCM_WIDGET_DEFAULT_TAB_ITEM`(저장) |
| 함께 조회하는 테이블 | `TB_MCM_SEC_USER_WIDGET`(사용자 수) · `TB_MCM_SEC_USER_WIDGET_TAB`(탭 번호 채번) · MDM 마스터코드 `DEPT`(부서) |
| 트랜잭션 | 서비스 빈 3개에는 `@Transactional` 이 없습니다. 정의 저장·삭제는 저장소를 한 번 호출합니다. 배치·탭 저장은 `WidgetLayoutWriter`·`WidgetDefaultTabWriter` 의 `@Transactional` 메서드가 한 트랜잭션으로 묶습니다 |
| 줄 번호 기준 | `d0f569e59`. 화면 `WidgetListTab.tsx` 줄 번호만 `f33407534` |

- 경로 줄임: 서버 `…/widget/` = `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/`. 화면 `…/commWidgetMng/` = `src/frontend/m-mcm/page-components/csa/commWidgetMng/`.

## 업무 목적

- 위젯은 코드 위젯과 정의 위젯 두 가지입니다. 차이는 [it.md 1.1](it.md#11-코드-위젯과-정의-위젯)을 참고하세요.
- 이 화면은 두 가지 기능을 담당합니다.
  - 위젯 정의: 정의 위젯을 등록하고, 코드 위젯의 값을 덮어씁니다. 두 종류 모두 `TB_MCM_WIDGET_DEF` 테이블 하나에 저장합니다(`SRC_TP` C·D).
  - 기본 배치: 전사(`*`)·부서별로 사용자 홈에 항상 표시되는 고정 탭을 정합니다. 사용자 화면 동작은 [it.md 6](it.md#6-고정-탭전사부서-기본-배치)을 참고하세요.
- 사용자 홈은 이 화면이 아닌 OASIS `widgetDef/list`(로그인만 확인)로 정의를 조회합니다. 이 응답에서는 SQL 같은 서버 전용 키를 제거합니다.

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 새 정의 위젯 | 유형을 선택해 저장. 서버가 ID 를 채번 | 「기본 배치」 탭 또는 사용자 홈 |
| 코드 위젯 값 변경 | 변경할 칸만 채워 저장(덮어쓰기 행) | - |
| 위젯 폐기 | 사용자 0명이면 삭제, 아니면 사용 중지 | - |
| 전사·부서 홈 | 「기본 배치」 탭에서 보드 편집 | - |

## 핵심 규칙

### 정의 저장 규칙

- 저장하면 행의 모든 칸을 요청 값으로 바꿉니다. 빈 칸은 NULL 이 됩니다(`save` :171-191).
  - 따라서 화면은 `search` 가 한 번 성공하기 전에는 편집과 저장을 허용하지 않습니다(`canSaveForm` 의 `loaded`).
  - 덮어쓴 칸을 모두 비운 코드 위젯도 화면에서 저장을 허용하지 않습니다(`isBlankCodeOverride`). 서버는 거절하지 않습니다.
- 정의 위젯 ID 는 서버가 채번합니다. 형식은 `def.` + 소문자 1자 + 소문자·숫자 7자입니다. 중복되면 10번까지 다시 채번합니다.
- 코드 위젯 덮어쓰기 행은 ID 가 `그룹.이름` 형식이어야 하고 `def.` 로 시작하면 안 됩니다.
- 코드 위젯 행은 정의 위젯으로 변경할 수 없습니다.
- 저장·삭제 뒤 `WidgetDefSavedEvent` 를 발행합니다. 이 이벤트로 쿼리 결과 캐시와 환율 허용 목록 캐시를 비웁니다.

### 삭제 규칙

- 정의 위젯(D)은 사용자 수가 0일 때만 삭제합니다. 사용자 수는 `TB_MCM_SEC_USER_WIDGET` 에서 그 위젯을 배치한 서로 다른 USER_ID 의 수입니다.
- 코드 위젯(C) 행 삭제는 「코드 값으로 되돌리기」입니다. 사용자 수는 확인하지 않습니다.

### 기본 배치·기본 탭 규칙

```text
기본 탭 ID = "def-" + (max N of TB_MCM_WIDGET_DEFAULT_TAB.TAB_ID ∪ TB_MCM_SEC_USER_WIDGET_TAB 의 def-N) + 1
```

- 사용자 행 번호까지 피하는 이유: 삭제한 탭 번호를 다시 사용하면, 사용자에게 남아 있는 이전 재정의 행이 새 탭에 다시 적용됩니다.
- 두 관리자가 같은 번호를 채번하면 `UK_MCM_WIDGET_DEFAULT_TAB_ID` 제약으로 나중 저장이 거절됩니다.
- 「홈」 배치와 기본 탭은 모두 「통째로 교체」 방식입니다. 위젯 행을 삭제하고 다시 추가합니다.
- 기본 탭을 삭제해도 사용자 재정의 행은 유지합니다. 사용자 화면에서만 숨겨집니다.
- 위젯 자리 검사: `instId` 1-40자(영문·숫자·`_`·`-`), `x ≥ 0`, `y ≥ 0`, `w ≥ 1`, `h ≥ 1`, `x + w ≤ 24`, 한 요청 안 `instId` 중복 금지, 최대 30개.

## 저장 흐름

action `save` 는 `CommWidgetMngService.save` :129 에서 아래 순서로 처리합니다.

- P-01-P-03 은 저장 전 검사입니다. 하나라도 걸리면 아무것도 저장하지 않습니다.
- P-04 에서 행 하나를 저장하고, P-05 에서 이벤트를 발행합니다.

```mermaid
flowchart TD
  A["화면 [저장]<br/>validateDefForm 통과"] --> P1["P-01 공통 칸 검사<br/>srcTp·이름·크기·새로 고침·Y/N"]
  P1 --> S{"srcTp"}
  S -->|D 정의| P2["P-02 유형 ID·유형 설정 검사<br/>WidgetDefConfigRules.check"]
  P2 --> P3D["P-03 ID 결정<br/>새 행이면 def.xxxxxxxx 채번"]
  S -->|C 코드| P3C["P-03 코드 ID 형식 검사<br/>행 없으면 새로"]
  P3D --> P4["P-04 TB_MCM_WIDGET_DEF 저장<br/>모든 칸을 요청 값으로"]
  P3C --> P4
  P4 --> P5["P-05 WidgetDefSavedEvent<br/>쿼리·환율 캐시 비움"]
  P5 --> R["응답 def → 화면이 다시 조회"]
  P1 -. 거절 .-> X["BusinessException<br/>쓰지 않음"]
  P2 -. 거절 .-> X
  P3D -. 거절 .-> X
  P3C -. 거절 .-> X
```

## 로직 상세

- 줄 번호는 `d0f569e59` 기준입니다.
- 「소스」 줄에 파일 이름 없이 줄 번호만 적은 것은 `…/widget/admin/service/CommWidgetMngService.java` 의 줄입니다.

### 정의 저장 P-01-P-03

<details open>
<summary>**P-01** 공통 칸 검사</summary>

- **입력**: `WidgetDefSaveRequest` 의 srcTp·title·subtitle·description·linkPageId·크기 6칸·refreshSec·multipleYn·categoryCd·privateYn·placeTp·useYn
- **처리**:
  1. srcTp 는 C·D 만 허용합니다
  2. 이름은 정의 위젯에서만 필수이며 50자까지입니다. 부제 100자, 설명 400자, pageId 200자, 분류 20자
  3. 크기는 1 이상, 같은 축 최소 ≤ 기본 ≤ 최대, 기본·최소 폭 24칸 이하
  4. 새로 고침은 600-86400초 또는 비움. Y/N 칸과 배치(W·B·A·비움)를 확인합니다
- **출력**: 정리한 값(빈 문자열·`"null"` → NULL)
- **예외**: `INVALID_VALUE`·`REQUIRED_VALUE`. 문구 목록은 [it.md 9.1](it.md#91-저장할-때)
- **소스**: `save` :117-141 · `checkSizes` :245 · `text` :270 · `placeTp` :288 · 화면 판 `validateDefForm` `…/commWidgetMng/form-model.ts:338`
</details>

<details>
<summary>**P-02** 유형 ID·유형 설정 검사(정의 위젯만)</summary>

- **입력**: typeId, configJson(비면 `{}`), dataSrc
- **처리**:
  1. typeId 는 소문자·숫자·하이픈, 40자 이하
  2. configJson 은 UTF-8 200KB 이하이고, 뒤에 불필요한 문자가 없는 JSON 객체
  3. `query-*`: dataSrc 는 `mcm` 만. `sql` 필수, SQL 검사기와 입력 조건(params) 검사. 선언했지만 SQL 에서 사용하지 않는 조건은 거절
  4. `web`·`links`·`media`: 주소가 http(s) 절대 주소인지, 미디어는 `media:{32자리 16진}` 도 허용
  5. `memo`: scope·format·content 20,000자. `html`: allowScript 는 불리언. `collect` 는 항상 거절
  6. 그 밖의 유형은 JSON 객체인지만 확인합니다
- **출력**: 저장할 DATA_SRC(쿼리 유형만 값이 있고, 그 밖은 NULL)
- **예외**: 서버는 유형 목록을 관리하지 않습니다. 위 유형 외에는 화면 유형 편집기의 검사에 의존합니다
- **소스**: :148-154 · `…/widget/admin/service/WidgetDefConfigRules.java` `check` :40 · `checkQuery` :126 · `requireDataSrc` :143
</details>

<details>
<summary>**P-03** ID 결정</summary>

- **입력**: widgetId, srcTp
- **처리**:
  1. 정의 위젯, ID 없음 → `newDefinitionId` 로 채번(`existsById` 로 중복 확인, 10번까지)
  2. 정의 위젯, ID 있음 → 행을 조회하고, 그 행이 C 이면 거절
  3. 코드 위젯 → ID 형식 `^[a-z][a-zA-Z0-9]*\.[a-zA-Z][a-zA-Z0-9]*$`, 100자 이하, `def.` 로 시작하지 않음. 행이 없으면 새로 생성합니다
- **출력**: 저장할 entity
- **예외**: `위젯 정의를 찾을 수 없습니다` · `코드 위젯을 정의 위젯으로 바꿀 수 없습니다: …` · `코드 위젯 ID 형식이 올바르지 않습니다: …` · 채번 실패 `위젯 ID 를 만들지 못했습니다. 다시 저장해 주세요.`(`DUPLICATE_DATA`)
- **소스**: :155-169 · `newDefinitionId` :234
</details>

### 정의 저장 P-04-P-05

<details>
<summary>**P-04** TB_MCM_WIDGET_DEF 저장</summary>

- **입력**: P-01-P-03 결과
- **처리**: 모든 칸을 요청 값으로 바꿉니다. useYn 이 비어 있으면 Y 입니다. 코드 위젯은 TYPE_ID·DATA_SRC·CONFIG_JSON 이 NULL 입니다
- **출력**: upsert 1행. 감사 칸(C_·U_·VER)은 `McmAuditEntity` 에서 채웁니다
- **화면**: 성공하면 받은 ID 를 먼저 폼에 반영하고 다시 조회합니다. 다시 조회가 실패해도 [저장] 으로 행이 하나 더 생기지 않게 하기 위해서입니다
- **소스**: :171-192 · 화면 `handleSave` `…/commWidgetMng/WidgetListTab.tsx:431`
</details>

<details>
<summary>**P-05** 캐시 비우기 이벤트</summary>

- **입력**: 저장·삭제한 widgetId
- **처리**: `WidgetDefSavedEvent` 를 발행합니다. 같은 서버 안의 `@EventListener` 두 곳이 이벤트를 수신합니다
  1. `WidgetQueryExecutor.onDefSaved`: 그 정의의 쿼리 결과 캐시를 모두 삭제합니다
  2. `ExchangeAllowList.onDefSaved`: 환율 허용 목록 캐시를 비웁니다
- **화면**: `notifyWidgetDefsChanged` 가 같은 브라우저 창의 홈 화면에 변경을 알립니다. 홈은 `widgetDef/list` 를 다시 조회합니다
- **주의**: 다른 서버 인스턴스에는 알리지 않으므로 캐시 수명이 지나야 반영됩니다([런타임](#런타임))
- **소스**: :193 · `…/widget/def/WidgetDefSavedEvent.java` · `…/widget/query/WidgetQueryExecutor.java:349` · `…/widget/ext/ExchangeAllowList.java:79` · `src/frontend/m-mcm/lib/widget-defs-events.ts:8`
</details>

### 삭제·쿼리 시험·파일 올리기 P-06-P-08

<details>
<summary>**P-06** 삭제·코드 값으로 되돌리기</summary>

- **입력**: widgetId
- **처리**:
  1. 행을 조회합니다. 없으면 거절
  2. 정의 위젯이면 `WidgetUsageRepository.countUsers` 로 사용자 수를 집계합니다. 1 이상이면 거절
  3. 행을 삭제하고 P-05 이벤트를 발행합니다
- **출력**: `deleted`(widgetId)
- **화면**: [삭제] 는 정의 위젯이면 사용자 수가 0일 때, 코드 위젯이면 덮어쓴 행이 있을 때만 활성화됩니다
- **예외**: `위젯 ID 가 없습니다.` · `위젯 정의를 찾을 수 없습니다` · `사용 중인 위젯은 지울 수 없습니다. 사용 중지하세요`
- **소스**: `delete` :204 · `…/widget/admin/repository/WidgetUsageRepository.java:21` · 화면 `handleDelete` `WidgetListTab.tsx:457` · `deleteEnabled` :494
</details>

<details>
<summary>**P-07** 쿼리 시험(previewQuery)</summary>

- **입력**: dataSrc, sql, paramsJson(조회 조건 정의)
- **처리**: dataSrc 를 `mcm` 으로 한정하고 `WidgetQueryRunner.preview` 를 호출합니다. 조건마다 기본값을 값으로 사용하고, 결과 캐시는 사용하지 않습니다. 행은 50개까지입니다
- **출력**: `columns` · `rows` · `truncated`
- **예외**: DB 오류는 `쿼리 오류: ` 뒤에 DB 메시지를 붙여 반환합니다. SQL 규칙은 [it.md 3.3](it.md#33-sql-규칙)
- **소스**: `previewQuery` :219 · `PREVIEW_MAX_ROWS` :35 · `WidgetQueryExecutor.preview` :207 · 호출 `src/frontend/m-mcm/widget-types/_query/api.ts:16`
</details>

<details>
<summary>**P-08** 미디어 파일 올리기(upload)</summary>

- **입력**: multipart `file`
- **처리**: BFF 전용 라우트가 인증·권한(`upload` 토큰)을 확인하고 BE `POST /api/mcm/commWidgetMng/upload` 로 전달합니다. 저장소가 형식(머리 바이트)과 크기(그림 10MB, 동영상 100MB)를 확인합니다
- **출력**: `fileId` · `origNm` · `contentType` · `size`. 설정에는 `media:{fileId}` 로 저장됩니다
- **비고**: 파일은 `dmes.widget.media-dir` 설정 폴더에, 파일 정보는 `TB_MCM_WIDGET_MEDIA` 에 저장합니다. 위젯을 삭제해도 파일은 삭제하지 않습니다
- **소스**: `…/widget/media/WidgetMediaController.java` `upload` :50 · `WidgetMediaStorage.java` `save` :62 · `MediaFormat.java`
</details>

### 기본 배치 P-09-P-10

- 「소스」 줄에 파일 이름 없이 줄 번호만 적은 것은 `…/widget/layout/service/CommWidgetLayoutService.java` 의 줄입니다.

<details>
<summary>**P-09** 「홈」 배치 저장(saveLayout)</summary>

- **입력**: layoutKey(`*` 또는 부서 코드), `grids.widgets.rows`
- **처리**:
  1. layoutKey 필수, 30자 이하. `*` 가 아니면 MDM 마스터코드 `DEPT` 에 있어야 합니다(`requireDeptKey`). 없으면 `부서 기준 정보(MDM 마스터코드 DEPT)에 없는 부서입니다: …`, MDM 을 조회할 수 없으면 `부서 기준 정보(MDM 마스터코드 DEPT)를 읽을 수 없습니다. …`
  2. 위젯 0개는 거절, 30개 초과도 거절
  3. 행마다 `toItem` 으로 자리·크기·잠금을 검사하고 instId 중복을 확인합니다
  4. `WidgetLayoutWriter.replace` 가 한 트랜잭션에서 그 키의 행을 삭제하고 다시 추가합니다
- **출력**: `layoutKey` · `count`
- **예외**: `없는 부서입니다: …` · `위젯이 하나도 없는 기본 배치는 저장할 수 없습니다. 지우려면 기본 배치 지우기를 쓰세요` · `위젯은 기본 배치당 30개까지 놓을 수 있습니다.` · `같은 위젯 인스턴스 ID 가 두 번 있습니다: …` · `위젯 자리·크기가 격자(24칸) 밖입니다: …`
- **비고**: widgetId 가 실제 위젯인지는 확인하지 않고 길이만 확인합니다
- **소스**: `saveLayout` :124 · `toItem` :231 · `requireLayoutKey` :195 · `WidgetLayoutWriter.java` `replace` :30 · 화면 `layout-store.ts` `saveTab` :75
</details>

<details>
<summary>**P-10** 기본 배치 지우기(deleteLayout)</summary>

- **입력**: layoutKey
- **처리**: `WidgetDefaultTabWriter.deleteKey` 가 한 트랜잭션에서 그 키의 「홈」 배치, 기본 탭 위젯, 기본 탭을 모두 삭제합니다. 부서가 없어진 뒤 남은 배치도 삭제할 수 있도록 부서 존재 여부는 확인하지 않습니다
- **출력**: `layoutKey`. 없으면 아무것도 하지 않습니다
- **화면**: 확인 문구에 삭제 뒤 적용될 배치와 함께 삭제될 기본 탭 수를 표시합니다
- **소스**: `deleteLayout` :157 · `WidgetDefaultTabWriter.java` `deleteKey` :96 · 화면 `LayoutTab.tsx` `handleDelete` :286 · `layout-model.ts` `deleteConfirmMessage` :165
</details>

### 기본 탭 P-11-P-13

- 「소스」 줄에 파일 이름 없이 줄 번호만 적은 것은 `…/widget/layout/service/CommWidgetDefaultTabService.java` 의 줄입니다.

<details>
<summary>**P-11** 기본 탭 저장(saveDefaultTab)</summary>

- **입력**: layoutKey, tabId(새 탭이면 없음), tabNm, tabSeq, `grids.widgets.rows`
- **처리**:
  1. 키·부서 검사는 P-09 와 같습니다. 탭 이름 필수, 20자 이하
  2. tabId 가 그 키에 없으면 새 탭입니다. 키마다 5개를 넘으면 거절
  3. 같은 키 안에서 이름이 중복되면 거절. 위젯은 30개까지이고, 빈 목록도 저장합니다
  4. 순서는 요청 값(1 이상) → 기존 순서 → 끝 번호 순으로 정합니다
  5. `WidgetDefaultTabWriter.save` 는 새 탭이면 `def-N` 을 채번합니다. 탭 행을 upsert 한 뒤 위젯 행을 삭제하고 다시 추가합니다
- **출력**: `layoutKey` · `tabId`(저장한 `def-N`) · `count`
- **화면**: 작업 공간 탭 ID(`tab-N`)와 서버 ID(`def-N`)를 짝지어 관리합니다. 다음 저장·삭제에서 같은 `def-N` 을 사용합니다
- **소스**: `saveDefaultTab` :75 · `WidgetDefaultTabWriter.java` `save` :47 · `nextTabId` :102 · 화면 `layout-store.ts` `saveTab` :75
</details>

<details>
<summary>**P-12** 기본 탭 지우기(deleteDefaultTab)</summary>

- **입력**: layoutKey, tabId(`def-` + 1-6자리 숫자)
- **처리**: 그 탭의 위젯 행과 탭 행을 삭제합니다. 사용자 재정의 행은 유지합니다
- **출력**: `deleted`(탭이 있었으면 true)
- **화면**: 한 번도 저장하지 않은 새 탭은 서버를 호출하지 않습니다
- **예외**: `기본 탭 ID 형식이 올바르지 않습니다.`
- **소스**: `deleteDefaultTab` :124 · `WidgetDefaultTabWriter.java` `delete` :76 · `layout/service/WidgetDefaultTabs.java` `TAB_ID` · 화면 `layout-store.ts` `deleteTab` :85
</details>

<details>
<summary>**P-13** 기본 탭 순서 바꾸기(reorderDefaultTabs)</summary>

- **입력**: layoutKey, `grids.tabs.rows` 의 tabId 순서
- **처리**: 그 키에 있는 탭만 1부터 번호를 매깁니다. 없는 탭·중복 탭은 건너뜁니다. 「홈」 은 화면에서 제외하고 전송합니다
- **출력**: `count`(번호를 매긴 탭 수)
- **소스**: `reorderDefaultTabs` :139 · `WidgetDefaultTabWriter.java` `reorder` :85 · 화면 `layout-store.ts` `reorderTabs` :95
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| `search` | `CommWidgetMngService.search` :89 | WIDGET_DEF, SEC_USER_WIDGET | widgetId 가 있으면 그 행 하나(설정 포함). 없으면 전체 행 + 위젯별 사용자 수(`usage`). 화면 목록은 `includeConfig=false` 로 설정 칸을 조회하지 않습니다 |
| `searchLayouts` | `CommWidgetLayoutService.searchLayouts` :66 | DEFAULT_LAYOUT, DEFAULT_TAB, MDM `DEPT` | 배치나 기본 탭이 있는 키 목록. 전사 먼저, 그다음 부서 이름 순 |
| `loadLayout` | `loadLayout` :106 | DEFAULT_LAYOUT | 그 키의 「홈」 배치. `effective=Y` 이면 상위 부서 → 전사 순으로 대신 찾습니다. 화면은 항상 `N` 을 전송합니다 |
| `searchDepts` | `searchDepts` :168 | MDM `DEPT` | 마스터코드 지금 버전의 부서 중 코드·이름이 입력 글자로 시작하는 부서, 마스터코드 순서로 50건까지 |
| `loadDefaultTabs` | `CommWidgetDefaultTabService.loadDefaultTabs` :49 | DEFAULT_TAB, DEFAULT_TAB_ITEM | 그 키의 기본 탭과 위젯. 상위 부서 대체는 하지 않습니다 |

- 화면 목록은 코드 등록부(`WIDGET_REGISTRY`)와 DB 행을 합쳐 구성합니다(`buildAdminRows` `form-model.ts:56`). 정의 위젯은 행을 선택하면 `search`(widgetId)로 설정을 조회한 뒤에 폼을 엽니다(`openRowForm` `WidgetListTab.tsx:286`).

## 데이터

### TB_MCM_WIDGET_DEF 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 서버 검사 |
|---|---|---|---|
| `WIDGET_ID` PK | ID | 100 | C 는 형식 검사, D 는 서버 채번 |
| `SRC_TP` | 구분 | 1 | C·D |
| `TYPE_ID` | 유형 | 40 | D 만, 형식 검사 |
| `TITLE` · `SUBTITLE` · `DESCRIPTION` | 이름 · 부제 · 설명 | 100 · 100 · 400 | 50 · 100 · 400 |
| `DEF_W`·`DEF_H`·`MIN_W`·`MIN_H`·`MAX_W`·`MAX_H` | 크기 | number | 1 이상, 순서, 폭 24 |
| `REFRESH_SEC` | 새로 고침(초) | number | 600-86400 |
| `LINK_PAGE_ID` | 화면 열기 pageId | 200 | 200 |
| `MULTIPLE_YN` · `PRIVATE_YN` · `USE_YN` | 여러 번 놓기 · 비공개 · 사용 여부 | 1 | Y/N. USE_YN 이 비면 Y |
| `CATEGORY_CD` | 분류(코드 그룹 WIDGET_CTG) | 20 | 길이만 |
| `PLACE_TP` | 배치 | 1 | W·B·A·NULL |
| `DATA_SRC` | 실행 모듈 | 20 | 쿼리 유형만 `mcm`(화면 이름 「공통」) |
| `CONFIG_JSON` | 유형 설정 | clob | 200KB, 유형별 모양 |

- 길이 근거: `V1__baseline.sql` :675(테이블 생성) · `…/widget/def/entity/WidgetDef.java`.

### 기본 배치 테이블

| 테이블 | PK | 내용 |
|---|---|---|
| `TB_MCM_WIDGET_DEFAULT_LAYOUT` | LAYOUT_KEY(30) · INST_ID(40) | 키별 「홈」 배치 위젯. WIDGET_ID·POS_X·POS_Y·SIZE_W·SIZE_H·LOCK_YN |
| `TB_MCM_WIDGET_DEFAULT_TAB` | LAYOUT_KEY · TAB_ID(30) | 기본 탭. TAB_NM(60)·TAB_SEQ. TAB_ID 는 전역 유일(`UK_MCM_WIDGET_DEFAULT_TAB_ID`) |
| `TB_MCM_WIDGET_DEFAULT_TAB_ITEM` | LAYOUT_KEY · TAB_ID · INST_ID | 기본 탭 위젯. 칸은 「홈」 배치와 같음 |

- LAYOUT_KEY 는 `*`(전사) 또는 부서 코드입니다.
- 위치: `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser/V1__baseline.sql` :709-767.

## 런타임

1. 화면이 `/api/mcm/oasis/commWidgetMng/{action}` 을 호출합니다. 메뉴 권한(버튼 허용 값)이 없으면 거절합니다.
2. 화면 [저장]·[삭제] 는 `save`·`delete` 버튼 권한이 있을 때만 활성화됩니다(`canSave`·`canDelete` `WidgetListTab.tsx:207`).
3. 사용자 홈은 `widgetDef/list` 로 정의와 전사 「홈」 배치를 조회합니다. 쿼리 `sql`, 챗봇 `systemPrompt`·`dataQueryDefIds` 는 제거한 뒤 응답합니다(`…/widget/def/service/WidgetDefMaps.java` :22-23).
   - 포털 위젯 등록부와 홈 화면이 포털을 열 때 함께 조회합니다. 진행 중인 요청은 함께 사용하고, 성공 결과는 2초 동안 다시 사용합니다. 실패 결과는 남기지 않습니다. 변경 알림(`notifyWidgetDefsChanged`)을 받으면 남은 결과를 버립니다(`src/frontend/m-mcm/page-components/home/widget-defs.ts`).
4. 쿼리 위젯 실행 결과 캐시는 30초입니다. 전체 1000개, 정의 하나당 50개까지입니다(`WidgetQueryExecutor.java` :94-98).
5. 환율 허용 목록 캐시는 60초입니다(`ExchangeAllowList.java` :41).

- 캐시는 서버 인스턴스마다 따로 관리합니다. 저장 이벤트는 같은 인스턴스의 캐시만 비웁니다. 다른 인스턴스는 위 수명이 지나야 반영됩니다.
- DB 를 SQL 로 직접 수정하면 이벤트가 발생하지 않습니다. 이때도 캐시 수명이 지나야 반영됩니다.

## 처음 값과 배포

- 메뉴·OBJECT 는 `ModuleMenuSeeder.java` 가 등록합니다(`src/backend/mcm/api/src/main/java/com/dongkuk/dmes/mcm/init/seed/`).
- 허용 값의 처음 값은 생성 파일 `ObjPermCatalog.java` 에 있습니다(= BPMN 분기 이름 ∪ `scripts/perm/rest-supplement.json`). 기동 시더는 칸이 비어 있을 때만 채웁니다(`fillObjPermIfNull`).
- `upload` 는 BPMN 에 없는 REST 동작이므로 보충 파일에서 가져옵니다. action 을 추가하면 `node scripts/perm/gen-obj-perm.mjs --write` 로 다시 생성합니다.
- 위젯 유형은 화면 코드(`src/frontend/m-mcm/widget-types/`)에 있습니다. 서버는 유형 목록을 관리하지 않습니다. 유형을 삭제하면 그 유형의 정의는 「알 수 없는 유형」이 되며, 삭제만 할 수 있습니다.

## 장애 대응

- 화면 문구별 원인은 [it.md 9 문제 해결](it.md#9-문제-해결)을 참고하세요.
- 아래는 it.md 에 없는 서버 문구입니다.

| 문구 | 원인 | 조치 |
|---|---|---|
| `위젯 ID 를 만들지 못했습니다. 다시 저장해 주세요.` | 채번 10번이 모두 중복 | 다시 저장 |
| `위젯이 하나도 없는 기본 배치는 저장할 수 없습니다. …` | 「홈」 배치를 빈 채로 저장 | [기본 배치 지우기] 사용 |
| `같은 위젯 인스턴스 ID 가 두 번 있습니다: …` | 요청 안 instId 중복(화면 이상 또는 API 직접 호출) | 화면 새로 고침 뒤 다시 편집 |
| `위젯 자리·크기가 격자(24칸) 밖입니다: …` | x + w 가 24 초과, 음수 자리 | 보드에서 위젯 위치 조정 |
| `「자동 수집」 유형은 저장하지 않는다 …` | 이전 collect 유형 저장 | 예약 작업 관리의 COLLECT 작업으로 이전 |

### 반영이 안 될 때 볼 순서

1. 저장 응답이 성공인지 확인합니다. 실패이면 문구로 위 표와 it.md 9 를 찾습니다.
2. 쿼리 위젯 결과가 이전 값이면 30초 캐시를 의심합니다. 인스턴스가 여러 개이면 인스턴스마다 따로 만료됩니다.
3. 사용자 홈 서랍에 새 위젯이 안 보이면 사용 여부, 비공개, 배치(PLACE_TP)를 확인합니다. 다른 창에서 연 홈은 다시 열어야 합니다.
4. 기본 탭이 사용자에게 안 보이면 그 사용자의 부서가 배치 키 또는 그 하위 부서인지 확인합니다.

## 확인 필요

소스를 확인하면서 찾은 불일치입니다. 수정하지 않고 기록만 합니다.

- **기본 배치에 놓인 정의 위젯 삭제**: 삭제 검사는 `TB_MCM_SEC_USER_WIDGET` 의 사용자 수만 집계합니다(`CommWidgetMngService.java:221`, `WidgetUsageRepository.java:20-21`). `TB_MCM_WIDGET_DEFAULT_LAYOUT`·`TB_MCM_WIDGET_DEFAULT_TAB_ITEM` 에만 배치된 정의 위젯은 삭제됩니다. 기본 배치 저장도 widgetId 가 있는지 확인하지 않습니다(`CommWidgetLayoutService.java:229`). 삭제 뒤 고정 탭에 어떻게 표시되는지는 실측하지 않았습니다.
- **빈 코드 위젯 덮어쓰기 행**: 화면은 칸을 모두 비운 코드 위젯 저장을 허용하지 않습니다(`form-model.ts:417-439`). 서버는 거절하지 않으므로 API 로 호출하면 덮어쓰기 칸이 모두 NULL 인(사용 Y) C 행이 생깁니다(`CommWidgetMngService.java:176-182`).
- **코드에서 사라진 위젯의 덮어쓰기 행**: 관리 목록은 코드 등록부에 있는 위젯만 C 행과 합칩니다(`form-model.ts:67-88`). 코드에서 삭제한 위젯의 C 행은 목록에 보이지 않으므로 화면에서 삭제할 수 없습니다.
- **쓰지 않는 코드**: `WidgetLayoutWriter.delete`(`WidgetLayoutWriter.java:49`)를 호출하는 곳이 없습니다. `deleteLayout` 은 `WidgetDefaultTabWriter.deleteKey` 를 사용합니다(`CommWidgetLayoutService.java:158`). `loadLayout` 의 `effective=Y` 대체 경로(`CommWidgetLayoutService.java:109-116`)도 화면에서 호출하지 않습니다(`LayoutTab.tsx:112`, `layout-store.ts:64` 모두 `N`).
- **길이 한도 차이(서버가 더 좁음)**: 이름은 서버·화면 50자, DB 100자입니다(`CommWidgetMngService.java:40`, `V1__baseline.sql:679`). 기본 탭 이름은 서버 20자, DB 60자입니다(`CommWidgetDefaultTabService.java:30`, `V1__baseline.sql:733`). 현재는 문제가 없지만, DB 에 직접 입력한 값은 화면에서 다시 저장할 때 거절됩니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `…/commWidgetMng/page.tsx` | 탭 두 개, 탭 이동 때 저장하지 않은 변경 확인 |
| 화면 | `…/commWidgetMng/WidgetListTab.tsx` · `WidgetDetailForm.tsx` · `WidgetPreview.tsx` | 위젯 목록·상세·미리보기, 저장·삭제·복사 |
| 화면 | `…/commWidgetMng/form-model.ts` · `api.ts` · `types.ts` | 폼 변환·화면 검사·[저장] 활성 조건, 호출 |
| 화면 | `…/commWidgetMng/LayoutTab.tsx` · `layout-store.ts` · `layout-api.ts` · `layout-model.ts` | 기본 배치 보드, 탭 ID 짝짓기, 호출 |
| 화면 | `src/frontend/m-mcm/widget-types/` | 유형별 편집기·렌더러, 쿼리 시험 호출 |
| 서비스 | `src/backend/mcm/api/src/main/resources/services/csa/commWidgetMng.bpmn` | action 분기 13개 |
| 서비스 | `…/widget/admin/service/CommWidgetMngService.java` · `WidgetDefConfigRules.java` | 정의 저장·삭제·쿼리 시험, 유형 설정 검사 |
| 서비스 | `…/widget/layout/service/CommWidgetLayoutService.java` · `CommWidgetDefaultTabService.java` | 홈 배치·기본 탭 action |
| 서비스 | `…/widget/layout/service/WidgetLayoutWriter.java` · `WidgetDefaultTabWriter.java` | 저장 트랜잭션 경계, 탭 채번 |
| 서비스 | `…/widget/media/WidgetMediaController.java` · `WidgetMediaStorage.java` | 미디어 업로드·다운로드 |
| 서비스 | `…/widget/def/service/WidgetDefService.java` · `WidgetDefMaps.java` | 사용자용 `widgetDef/list`, 서버 전용 키 제거 |
| 모델 | `…/widget/def/entity/WidgetDef.java` · `…/widget/layout/entity/*` | 테이블 매핑 |
| 시험 | `src/backend/mcm-core/src/test/java/com/dongkuk/dmes/mcm/widget/admin/CommWidgetMngServiceTest.java` · `…/widget/layout/CommWidgetLayoutTest.java` · `CommWidgetDefaultTabTest.java` | 저장·삭제·배치·탭 규칙 |
| 시험 | `…/commWidgetMng/form-model.test.ts` · `layout-store.test.ts` · `layout-api.test.ts` | 화면 검사·탭 ID 짝짓기 |
