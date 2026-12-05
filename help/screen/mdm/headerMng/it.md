---
이름: 전문 헤더 정의 — IT 담당자 안내
설명: 헤더 DRAFT 저장 규칙, EAI 잠금, 버전 단추와 거절 원인, 소스 위치를 설명합니다
찾는 말: [헤더 저장 거부, LAYOUT_SAVE_REJECTED, L11, EAI 인코딩 잠금, 헤더 길이, 상대 오프셋, MDM003, MDM004, MDM006, MDM013, MDM028, 넘기기 준비 중, HeaderMngService]
---

# 전문 헤더 정의 IT 담당자 안내

전문 헤더의 DRAFT 저장 규칙, EAI 처리, 버전 버튼, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 전문 헤더 정의 · `mdm:dmb/headerMng` · 메뉴 그룹 dmb |
| OASIS 서비스 | `/api/mdm/oasis/headerMng/{action}` · 항목 상세의 컬럼 정보 팝오버는 `/api/mdm/oasis/columnMng/view` |
| 동작 | `search` · `view` · `save` · `copy`(새 버전) · `delete`(DRAFT 삭제·확정취소) · `lock` · `unlock` · `handover` |
| 화면 버튼 키 | `confirm` — BPMN 에 없음. 확정 화면만 엶(`scripts/perm/rest-supplement.json` :39-41) |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dmb/headerMng.bpmn` |
| 서비스 빈 | `headerMngService` → `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dmb/headerMng/service/HeaderMngService.java` |
| 버전 처리 | `dmb/layout/LayoutVersionService.java`(전문 정의와 공용) |
| 주 테이블 | `TB_MDM_LAYOUT`(LAYOUT_KIND = HEADER) · `TB_MDM_LAYOUT_VER` · `TB_MDM_LAYOUT_ITEM` · `TB_MDM_EAI`(저장) |
| 함께 조회하는 테이블 | `TB_MDM_LAYOUT_HEADER`(헤더를 쌓은 전문), 컬럼 사전·도메인 |
| 트랜잭션 | OASIS action 한 건. 서비스에 `@Transactional` 없음(붙이면 OASIS 파라미터 바인딩이 깨짐, 클래스 주석 :75). 저장 전에 모든 검사를 마침 |
| 줄 번호 기준 | `d0f569e59` |

- 「소스」 줄에 줄 번호만 있으면 `HeaderMngService.java` 의 줄입니다.
- Java 경로의 `dmb/…`·`common/…` 은 `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/` 아래입니다.

## 업무 목적

- 여러 전문이 앞부분에 쌓아 사용하는 공통 헤더(항목 묶음)를 정의합니다. 전문 정의 화면에서는 헤더를 선택해 쌓기만 합니다.
- 헤더의 인코딩·패딩은 EAI 에 정의합니다. 헤더 버전에 EAI 코드를 지정하면, 그 버전이 RELEASED 인 동안 해당 EAI 의 표준 헤더가 됩니다.
- 저장은 내 DRAFT 에만 반영합니다. 사용 전문은 다시 계산하지 않습니다. 헤더 변경은 확정 apply_from 부터 전문 합성에 반영됩니다.
- 확정은 [레이아웃 확정](../layoutConfirm/it.md) 화면에서 합니다.

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 새 헤더 | [신규] → 이름·EAI·항목 → [저장] → v1.000 DRAFT | 레이아웃 확정 |
| 확정된 헤더 수정 | 새 버전(major·minor) → 수정 → [저장] | 레이아웃 확정 |
| 다른 사람의 DRAFT 를 인수 | 소유자가 해제한 뒤 [선점] | - |

## 핵심 규칙

### 길이 계산

```text
항목 길이 = FILLER → FILLER_LENGTH(1 이상)
         | 숫자 표현 형식 있음 → 그 표현 자리수
         | 그 밖 → 컬럼 도메인의 유효 길이
오프셋(i) = 앞 항목 길이의 합   -- 헤더 안 상대값, 0 부터
헤더 길이 = 항목 길이의 합      -- TB_MDM_LAYOUT_VER.OWN_LENGTH
```

- 화면은 편집할 때마다 다시 계산해 표시합니다(`@/layout/layout-calc` `placeHeader`). 저장 값은 서버가 다시 계산합니다.
- 소스: `dmb/layout/LayoutOffsetCalculator.java` `itemLength` :30 · `placeHeader` :46.

### 저장 규칙

- 저장은 선택한 DRAFT(`ver`)를 `rowVersion` 기준으로 덮어씁니다. 버전을 생성하지 않습니다. 새 헤더일 때만 v1.000 MAJOR DRAFT(소유자 = 나)를 생성합니다.
- 검사에서 하나라도 거부되면 아무것도 저장하지 않습니다. 문구는 `헤더 저장 거부: L코드[순번] 문구; …` 입니다.
- 바이트 길이 계산에 사용할 인코딩: 요청 값 → 이 버전에 지정된 EAI → 선택한 EAI → 없으면 UTF-8(`encoding` :436).
- 저장한 버전의 항목은 전체를 교체합니다. 이 헤더를 쌓은 전문은 변경하지 않습니다.

### EAI 규칙

- EAI 는 버전 관리 대상이 아닙니다. 저장하면 `TB_MDM_EAI` 행에 바로 저장합니다.
  - 없는 코드면 새 EAI 를 생성합니다. EAI 이름·인코딩은 필수입니다.
  - 있는 코드면 이름·인코딩·패딩 중 요청에 포함된 값만 수정합니다.
- 해당 EAI 를 사용하는 전문이 하나라도 있으면 인코딩·패딩을 변경할 수 없습니다(L11). 변경하면 운영 직렬화가 즉시 바뀌기 때문입니다.
- 표준 헤더 연결은 헤더 버전 행의 `EAI_CODE` 에만 저장합니다. EAI 의 표준 헤더는 그 시각에 RELEASED 인 헤더 버전으로 해석합니다(`LayoutVersions.eaiHeadersAt`).

## 저장 흐름

action `save` → `save` :302 의 흐름입니다.

```mermaid
flowchart TD
  A["저장 요청<br/>헤더 값 + 항목 행"] --> F["화면 선검사<br/>L02·L03"]
  F --> P1["P-01 대상·버전 읽기"]
  P1 --> P2["P-02 기본 속성·EAI 검사<br/>L11"]
  P2 --> P3["P-03 항목 검사<br/>L01-L08, L12-L15"]
  P3 --> P4["P-04 길이·오프셋 계산"]
  P4 --> P5["P-05 DRAFT 쓰기 가드<br/>MDM001·002·003·007"]
  P5 --> P6["P-06 쓰기<br/>부모·EAI·버전 행·항목"]
  P2 -. 거절 .-> X["헤더 저장 거부<br/>쓰기 없음"]
  P3 -. 거절 .-> X
  P5 -. 거절 .-> Y["BusinessException<br/>트랜잭션 롤백"]
```

## 로직 상세

### 저장 검사 P-01-P-03

<details open>
<summary>**P-01** 대상·버전 읽기</summary>

- **입력**: `layoutId` · `ver` · `rowVersion` · `layoutName` · `eaiCode` · `eaiName` · `encoding` · `padRule`, grid `items`(행 순서 = SEQ)
- **처리**: `layoutId` 가 없으면 등록(ver 1.000). 있으면 HEADER 종류인지 확인하고 `ver`·`rowVersion` 을 필수로 받습니다
- **예외**: 없거나 HEADER 가 아님 → `헤더 저장 거부: L11 … 헤더 레이아웃이 없다: <ID>`
- **화면**: 서버 호출 전에 채움 종류별 열림·필수 칸을 검사합니다(`@/layout/fill-kind` `precheck` :55). 서버와 같은 L02·L03 문구를 사용합니다
- **소스**: :303-310 · `header` :455 · 화면 `page.tsx` `handleSave` :203
</details>

<details>
<summary>**P-02** 기본 속성·EAI 검사(L11)</summary>

- **처리**:
  1. 이름이 비어 있으면 `헤더 이름이 비었다`
  2. 칸 길이: 이름·EAI 이름·패딩 4000 바이트, EAI 코드·인코딩 20자
  3. 새 EAI 코드인데 이름·인코딩이 없으면 `새 EAI 에는 이름과 인코딩이 필요하다: <코드>`
  4. 기존 EAI 의 인코딩·패딩을 변경할 때 그 EAI 를 사용하는 전문이 있으면 `EAI <코드> 를 쓰는 전문이 있어 인코딩·패딩을 바꿀 수 없다 — …`
- **소스**: :312-331 · `dmb/layout/LayoutRegistrationRules.java` `basicLengthIssues` :42
</details>

<details>
<summary>**P-03** 항목 검사(L01-L08, L12-L15)</summary>

- **처리**: 컬럼 사전·도메인을 요청당 한 번 조회해 아래 항목을 검사합니다
  - L01 사전에 없는 컬럼 · L02 닫힌 칸에 값 · L03 필수 칸 빔 · L04 AUTO 종류 · L05 전송 단위와 단위 항목 함께 · L06 같은 컬럼 두 번 · L07 길이 파생 불가 · L08 숫자 표현 형식
  - L12 CONST 기본값이 도메인 유효 식 위반(기본값 칸 50자 포함) · L13 전송 단위 · L14 숫자 표현 자리 · L15 단위 항목 대상
- **예외**: P-02·P-03 지적 사항을 모아 한 번에 `헤더 저장 거부: …`. 상세 첫 행 코드 `LAYOUT_SAVE_REJECTED`, 뒤 행마다 순번·칸·L코드
- **소스**: :333-341 · `dmb/layout/LayoutItemRules.java` `check` :25 · `LayoutRegistrationRules.check` :70 · `LayoutRejections.reject` :27
</details>

### 저장 P-04-P-06

<details>
<summary>**P-04** 길이·상대 오프셋 계산</summary>

- **입력**: P-03 을 통과한 항목과 사전 길이
- **처리**: 항목 길이를 계산하고 0 부터 차례로 오프셋을 부여합니다
- **출력**: 항목별 `OFFSET`·`LENGTH`, 헤더 길이(`OWN_LENGTH`). 응답 `ownLength`·`totalLength` 는 같은 값입니다
- **소스**: :343-344 · `LayoutOffsetCalculator.placeHeader` :46
</details>

<details>
<summary>**P-05** DRAFT 쓰기 가드</summary>

- **입력**: 기존 헤더일 때만. `ver`·`rowVersion`·나
- **처리**: 소유자(`MDM003`) → row_version(`MDM001`) → DRAFT(`MDM002`) → 미적용 버전 하나(`MDM007`)를 차례로 확인합니다
- **출력**: 새 row_version
- **소스**: :346-350 · `common/version/DefaultVersionWriteGuard.java` `beginDraftWrite`
</details>

<details>
<summary>**P-06** 부모·EAI·버전 행·항목 쓰기</summary>

- **처리**:
  1. 부모 `TB_MDM_LAYOUT`: 새 헤더는 HEADER·CREATED 로 생성하고, 기존 헤더는 이름만 수정합니다
  2. 이름이 바뀌었고 RELEASED 버전이 있으면 이 헤더를 쌓은 전문까지 메타 이력을 기록합니다(DRAFT 내용 저장은 기록하지 않음)
  3. EAI 코드가 있으면 `TB_MDM_EAI` 에 저장합니다(「EAI 규칙」)
  4. 버전 행에 `EAI_CODE`·`OWN_LENGTH` 를 저장합니다
  5. 그 버전의 항목을 삭제하고 새로 추가합니다
- **출력**: `layoutId` · `ver` · `rowVersion` · `ownLength` · `totalLength`. 화면은 다시 조회한 뒤 그 버전을 엽니다
- **소스**: 부모 :352-363 · EAI :365-382 · 버전 행 :384-388 · 항목 :390
</details>

### 버전 버튼 P-07-P-09

버전 버튼 처리는 `HeaderMngService` 가 `LayoutVersionService` 에 위임합니다(:405-427). 화면 호출은 `src/frontend/m-mdm/src/layout/version-api.ts` 입니다.

<details>
<summary>**P-07** 새 버전(copy)</summary>

- **입력**: `layoutId` · `verKind`(MAJOR·MINOR, 비어 있으면 MAJOR)
- **처리**: 원천 = RELEASED 중 가장 큰 버전. 그 항목·EAI·길이를 복사하고 `BASE_VER` 를 기록합니다. 버전이 하나도 없으면 빈 v1.000 MAJOR DRAFT 를 생성합니다
- **예외**: 폐기 → `폐기한 레이아웃은 새 버전을 만들 수 없습니다` · 결재 중·미적용 버전 있음 → `MDM006` `미적용 버전이 있어 새 버전을 만들 수 없습니다` · RELEASED 없음 → `복사할 확정 버전이 없습니다 — 첫 DRAFT 를 확정하십시오`
- **화면**: 버튼 활성화 여부는 서버 `flags`(canNewMajor·canNewMinor)를 그대로 따릅니다
- **소스**: `LayoutVersionService.newVersion` :75 · `writeDraft` :108 · `flags` :174
</details>

<details>
<summary>**P-08** DRAFT 삭제·확정취소(delete)</summary>

- **입력**: `target` = `VERSION`(기본, DRAFT 삭제) 또는 `CONFIRM`(확정취소)
- **처리(VERSION)**: 소유자·DRAFT·row_version 을 확인하고 DRAFT 와 하위 항목을 삭제합니다
- **처리(CONFIRM)**: 담당자·소유자·row_version 을 확인합니다. 적용 전 RELEASED 를 DRAFT 로 되돌리고 직전 버전 구간을 다시 엽니다. 컬럼 속성 고정도 해제합니다
- **예외**: 그 밖의 target → `삭제 대상은 VERSION·CONFIRM 중 하나여야 합니다: …` · 이미 적용됨 → `MDM025` · 취소하면 이 헤더를 쌓은 전문 버전을 합성할 수 없음 → `MDM028` `이 헤더를 쌓은 전문 버전을 합성할 수 없게 되어 확정 취소할 수 없습니다`
- **소스**: `LayoutVersionService.delete` :124 · `common/version/DefaultVersionStateService.java` `cancelConfirm` :147 · `dmb/layout/LayoutConfirmCancelGuard.java` `afterConfirmCancel` :74
</details>

<details>
<summary>**P-09** 선점·해제·넘기기</summary>

- **처리**: 선점(lock)은 소유자 없는 DRAFT 의 소유권을 가져옵니다. 해제(unlock)·넘기기(handover)는 소유자만 할 수 있습니다. 모두 새 row_version 을 반환합니다
- **예외**: 선점 — 담당자 역할 없음 `MDM013`, 이미 소유자 있음 `MDM004` · 해제·넘기기 — 소유자 아님 `MDM003` · 넘기기 — 받는 사람이 담당자 아님 `MDM005`
- **화면**: [넘기기]는 항상 비활성화 상태이고 「넘기기(준비 중)」로 표시됩니다(`HANDOVER_AVAILABLE = false`)
- **소스**: `LayoutVersionService.lock` :151 · `unlock` :157 · `handover` :163 · `src/frontend/m-mdm/src/shell/handover.ts` :9
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| `search` | `search` :124 | LAYOUT(HEADER)·LAYOUT_VER·LAYOUT_ITEM·LAYOUT_HEADER·EAI | 헤더 목록. 목록 버전 = 현재 적용 중, 없으면 DRAFT. 항목 수·길이·사용 전문 수·상태를 함께 반환 |
| `search` `optionsOnly` | 같음 :134 | EAI | 화면 진입 시 EAI 콤보 값만. 목록은 비움 |
| `search` `target=COLUMN` | 같음 :126 | 컬럼 사전 | 「컬럼 사전 검색」 팝업 |
| `view` | `view` :209 | 위와 같음 | 선택한 버전(비어 있으면 서버가 결정)의 상세·항목·버전 이력·사용 전문·단위. `editable` = 내 DRAFT |
| `columnMng/view` | `ColumnMngService.view` | 컬럼 사전 | 항목 상세의 컬럼 정보 팝오버(`src/frontend/m-mdm/src/column-info/api.ts` :70) |

- 사용 전문 = 이 헤더를 쌓은 전문 버전 중 현재 적용 중·적용 예정·작성 중인 버전(`usingMessages` :193, `usedBy` :249). 이행 전 스냅샷은 제외합니다.
- 사용 전문의 총 길이는 현재 확정된 헤더 버전으로 합성한 값입니다. 쌓인 헤더에 현재 확정 버전이 없으면 비웁니다(:280-283).
- 검색어가 없고 `limit` 이 있으면 앞부분만 조회하고 `totalCount`·`truncated` 를 반환합니다. 첫 진입 시에는 자동 조회하지 않습니다(`page.tsx` :123-137).

## 데이터

| 테이블·컬럼 | 화면 칸 | DB | 사용처 |
|---|---|---|---|
| `TB_MDM_LAYOUT.LAYOUT_NAME` | 헤더 이름 | 4000 바이트 | 버전 무관 부모 칸 |
| `TB_MDM_LAYOUT.STATUS` | - | CREATED·INUSE·DEPRECATED | DEPRECATED 면 새 버전 불가 |
| `TB_MDM_LAYOUT_VER.EAI_CODE` | EAI 코드 | 20자 | 표준 헤더 해석(계산) |
| `TB_MDM_LAYOUT_VER.OWN_LENGTH` | 헤더 길이 | number(10) | 전문 합성 길이(계산) |
| `TB_MDM_EAI.EAI_NAME` · `ENCODING` · `PAD_RULE` | EAI 이름 · 인코딩 · 패딩 규칙 | 4000 바이트 · 20자 · 4000 바이트 | 전문 직렬화 |
| `TB_MDM_LAYOUT_ITEM` | 헤더 항목 | `COLUMN_PHYS` 50자, `DEFAULT_VALUE` 50자, `OFFSET`·`LENGTH` | 버전별 항목 |

- 화면 인코딩 콤보는 `EUC-KR`·`UTF-8` 두 개입니다(`HeaderForm.tsx` :18). EAI 코드는 대문자로 변환해 입력하고 20자로 제한합니다(:38, :79).
- `TB_MDM_EAI.HEADER_LAYOUT_ID` 칸은 있지만 이 서비스는 조회하지 않습니다(:132 주석). 표준 헤더는 헤더 버전 행으로 해석합니다.
- 길이 근거: `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle/V1__baseline.sql`(TB_MDM_EAI·LAYOUT·LAYOUT_ITEM·LAYOUT_VER 생성).

## 장애 대응

### 버튼이 안 보이거나 꺼질 때

1. [신규]·[저장]이 아예 없으면 `headerMng` 의 `save` 권한이 없습니다. 비활성화가 아니라 버튼을 표시하지 않습니다(`page.tsx` :250).
2. [저장]이 비활성화되어 있으면 선택한 버전이 내 DRAFT 가 아닙니다. 새 버전을 만들거나 선점하세요.
3. [확정]은 내 DRAFT 일 때만 활성화되고, 누르면 확정 화면을 엽니다. 실제 확정에는 `layoutConfirm` 의 권한과 `MDM_STEWARD` 역할이 필요합니다. 화면은 이 역할을 확인하지 않으므로, 소유자라도 확정 시 `MDM013` 이 발생할 수 있습니다.
4. [선점]에도 `MDM_STEWARD` 역할이 필요합니다.

### 거절 문구

| 문구 | 원인 | 조치 |
|---|---|---|
| `헤더 저장 거부: L11 … 인코딩·패딩을 바꿀 수 없다` | 그 EAI 를 사용하는 전문이 있음 | 인코딩을 그대로 두거나 새 EAI 코드를 사용 |
| `헤더 저장 거부: L11 … 새 EAI 에는 이름과 인코딩이 필요하다` | 새 EAI 코드 | EAI 이름·인코딩 입력 |
| `헤더 저장 거부: L01 …` · `L07 …` | 컬럼이 사전에 없거나 도메인 길이 없음 | 컬럼 사전·도메인 확인 |
| `MDM001` 다른 사용자가 수정했습니다 | row_version 어긋남 | 헤더를 다시 열기 |
| `MDM003` DRAFT 소유자만 할 수 있습니다 | 다른 사람의 DRAFT | 소유자에게 해제 요청 → 선점 |
| `MDM006` 미적용 버전이 있어 … | DRAFT·미래 확정이 있음 | 그 버전을 수정하거나 삭제 |
| `MDM028` 이 헤더를 쌓은 전문 버전을 … | 확정취소 시 전문 합성이 깨짐 | 전문 쪽 구간을 먼저 정리 |

## 확인 필요

- **EAI 이름은 바로 바뀝니다**: 인코딩·패딩은 사용하는 전문이 있으면 거절합니다(:326-331). EAI 이름은 거절하지 않고 DRAFT 저장 시 공유 EAI 행에 바로 저장합니다(:372-374). 새 EAI 도 확정 전 DRAFT 저장 시 생성됩니다(:369-371). 클래스 주석(:71-73)의 「공유 EAI 행으로 운영·남의 편집을 바꾸지 않게」와 맞는지 확인이 필요합니다.
- **넘기기 버튼**: BPMN·권한·서비스에는 `handover` 가 있지만 화면 버튼은 항상 비활성화되어 있습니다(`src/frontend/m-mdm/src/shell/handover.ts:9`, 「넘기기(준비 중)」).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dmb/headerMng/page.tsx` | 목록·상세·버전 버튼·저장 |
| 화면 | `…/headerMng/components/HeaderForm.tsx` · `HeaderItemGrid.tsx` · `HeaderUsagePanel.tsx` · `HeaderList.tsx` | 상세 폼·항목·사용 전문·목록 |
| 화면 | `…/headerMng/api.ts` · `fieldLabels.ts` | 호출, 오류 칸 이름 |
| 공용 화면 | `src/frontend/m-mdm/src/layout/*` | 항목 상세·컬럼 검색 팝업·길이 계산·선검사·버전 호출 |
| 서비스 | `…/services/dmb/headerMng.bpmn` · `HeaderMngService.java` | action 분기, 조회·저장 |
| 서비스 | `dmb/layout/LayoutVersionService.java` · `LayoutItemRules.java` · `LayoutRegistrationRules.java` · `LayoutOffsetCalculator.java` | 버전 버튼, 검사, 길이 |
| 모델 | `…/mdm/entity/MdmLayout.java` · `MdmLayoutVer.java` · `MdmLayoutItem.java` · `MdmEai.java` | 테이블 매핑 |
| 시험 | `src/backend/mdm/lib/src/test/java/com/dongkuk/dmes/mdm/dmb/headerMng/HeaderMngServiceSqliteTest.java` · `HeaderMngQueryCountTest.java` | 저장 규칙·조회 수 |
