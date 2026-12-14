---
이름: 레이아웃 확정 — IT 담당자 안내
설명: 전문·헤더 DRAFT 확정 검사, 확정 순서, 거절 원인과 소스 위치를 설명합니다
찾는 말: [레이아웃 확정, 헤더 확정, 전문 확정, MDM010, MDM013, MDM014, MDM008, 동시 전환, SIMULTANEOUS, apply_from, 컬럼 속성 고정, CODE_PENDING, LayoutConfirmChecks]
---

# 레이아웃 확정 IT 담당자 안내

전문·헤더 DRAFT 버전을 검사하고 확정하는 화면의 규칙, 확정 순서, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 레이아웃 확정 · `mdm:dmb/layoutConfirm` · 메뉴 그룹 dmb |
| OASIS 서비스 | `/api/mdm/oasis/layoutConfirm/{action}` |
| 동작 | `search` · `view` · `validate`(저장 없음) · `confirm` |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dmb/layoutConfirm.bpmn` |
| 서비스 빈 | `layoutConfirmService` → `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dmb/layoutConfirm/service/LayoutConfirmService.java` |
| 검사 | `dmb/layout/confirm/LayoutConfirmChecks.java` · `LayoutConfirmCheck.java`(확정 엔진 검사 SPI) · `LayoutHeaderImpact.java`(헤더 영향도) |
| 확정 엔진 | `common/version/DefaultVersionStateService.java` `confirm` :81 |
| 주 테이블 | `TB_MDM_LAYOUT_VER`(상태·구간·분류·스냅샷) · `TB_MDM_LAYOUT_ITEM`(컬럼 속성 고정) · `TB_MDM_LAYOUT`(부모 INUSE) |
| 트랜잭션 | OASIS action 한 건. 서비스에 `@Transactional` 없음. 확정 엔진의 `TransactionTemplate` 은 이 트랜잭션에 합류 |
| 줄 번호 기준 | `d0f569e59` |

- 「소스」 줄의 줄 번호만 적은 것은 `LayoutConfirmService.java` 의 줄입니다.
- Java 경로의 `dmb/…`·`common/…` 은 `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/` 아래입니다.

## 업무 목적

- 전문 레이아웃과 헤더의 DRAFT 를 운영 버전(RELEASED)으로 확정하는 단일 창구입니다. 전문과 헤더가 같은 화면을 사용합니다.
- 판정 시각은 사용자가 입력한 적용 시작 일시(apply_from)입니다. 그 시각의 헤더 버전으로 합성해 검사합니다.
- 확정 취소는 이 화면에 없습니다. 정의 화면의 「확정취소」(action `delete`, target `CONFIRM`)가 담당합니다.

| 상황 | 작업 | 앞·뒤 화면 |
|---|---|---|
| 헤더 DRAFT 작성 끝 | 헤더 정의의 [확정]이 이 화면을 엽니다(서버 호출 없음) | [전문 헤더 정의](../headerMng/it.md) |
| 전문 DRAFT 작성 끝 | 전문 정의의 [확정]이 이 화면을 엽니다 | [전문 레이아웃 정의](../layoutMng/it.md) |
| 확정 뒤 되돌리기 | 적용 시각 전이면 정의 화면에서 확정취소 | 정의 화면 |

## 핵심 규칙

화면은 `canConfirmLayout`(`checks.ts` :18)으로 확정 버튼의 활성화 여부를 판정합니다.

```text
확정 단추 = 검사함 ∧ apply_from = 검사한 apply_from ∧ 오류 0
          ∧ (경고 0 ∨ 경고 확인) ∧ 소유자 = 나 ∧ 권한 confirm
```

- 서버는 화면 판정과 별도로 모든 조건을 다시 확인합니다. 담당자 역할 `MDM_STEWARD`(`MdmRoles.STEWARD`)는 서버에서만 확인합니다.
- apply_from 은 직전 RELEASED 의 apply_from 보다 뒤여야 합니다. 최초 버전은 순서 검사를 하지 않습니다.
- apply_from 이 현재 시각 이전이면 부모 레이아웃을 INUSE 로 변경합니다. 미래 시각이면 그 시각까지 직전 버전이 계속 적용됩니다.
- 변경 분류 중 하나라도 동시 전환 종류이면 경고 `SIMULTANEOUS_SWITCH` 를 반환합니다. 이 경우 송신 측과 수신 측이 apply_from 시각에 함께 전환해야 합니다.

```text
동시 전환 = ITEM_LENGTH, ITEM_ORDER, HEADER_STACK, FORMAT, ITEM_INSERT, ITEM_REMOVED, TOTAL_LENGTH
순차 전환 = INITIAL, FILLER_SPLIT, CONST_VALUE, META
```

- 분류 소스: `dmb/layout/LayoutChangeClassifier.java` `Kind` :29 · `simultaneous()` :33.
- 헤더 버전의 EAI_CODE 가 바뀌면 META(순차)로 분류하고 요약 앞에 `EAI 표준 헤더 주장 A → B` 를 붙입니다(`LayoutConfirmChecks.classify` :170).

## 확정 흐름

action `confirm` 은 `confirm` :233 을 호출하며, 흐름은 아래와 같습니다. 한 단계라도 실패하면 확정 전체를 되돌립니다.

```mermaid
flowchart TD
  A["확정 요청<br/>layoutId·ver·rowVersion·applyFrom·경고 확인"] --> P1["P-01 트랜잭션 확인"]
  P1 --> P2["P-02 엔진 사전 조건<br/>담당자·소유자·row_version·DRAFT·미적용 하나·적용 순서"]
  P2 --> P3["P-03 확정 검사 SPI<br/>오류 MDM010, 경고 미확인 MDM014"]
  P3 --> P4["P-04 상태 바꾸기<br/>RELEASED·직전 닫기·부모 INUSE"]
  P4 --> P5["P-05 컬럼 속성 고정"]
  P5 --> P6["P-06 변경 분류·스냅샷 기록"]
  P2 -. 거절 .-> X["BusinessException<br/>트랜잭션 롤백"]
  P3 -. 거절 .-> X
  P6 -. 행 수가 1 아님 .-> X
```

## 로직 상세

### 확정 앞단 P-01-P-03

<details open>
<summary>**P-01** 트랜잭션 확인·요청 읽기</summary>

- **입력**: `layoutId` · `ver` · `rowVersion` · `applyFrom`(`yyyy-MM-dd HH:mm:ss`) · `warningsAcknowledged`
- **처리**: 트랜잭션이 없으면 즉시 거절합니다. 엔진이 별도로 커밋하면 분류·스냅샷이 없는 RELEASED 행이 남기 때문입니다
- **예외**: `레이아웃 ID 는 필수입니다.` · `레이아웃을 찾을 수 없습니다: <ID>` · `적용 시작 일시를 입력하세요` · `적용 시작 일시는 yyyy-MM-dd HH:mm:ss 형식이어야 합니다: …` · `적용 시작 일시는 9999-12-31 00:00:00 보다 앞이어야 합니다`
- **소스**: `requireActionTransaction` :315 · `load` :303 · `common/version/VersionRules.java` `parseApplyFrom` :39
</details>

<details>
<summary>**P-02** 확정 엔진 사전 조건(순서대로)</summary>

- **처리**:
  1. 담당자 역할 `MDM_STEWARD` 없음 → `MDM013` `담당자 역할이 있어야 할 수 있습니다`
  2. 버전 행 없음 → `MDM001` `다른 사용자가 수정했습니다. 다시 불러오세요`
  3. 소유자가 아님 → `MDM003` `DRAFT 소유자만 할 수 있습니다`
  4. row_version 다름 → `MDM001`
  5. DRAFT 가 아님 → `MDM002` `DRAFT 상태에서만 할 수 있습니다`
  6. 미적용 버전 2개 이상 → `MDM007` `미적용 버전이 2개입니다. 하나를 삭제하세요`
  7. 직전 RELEASED 보다 apply_from 이 앞섬 → `MDM008` `적용 시작 일시는 직전 확정 버전의 적용 시작 일시보다 뒤여야 합니다`
- **소스**: `DefaultVersionStateService.confirm` :81-99 · `common/version/VersionPreconditions.java` `requireSteward` :28
</details>

<details>
<summary>**P-03** 확정 검사 SPI</summary>

- **입력**: 대상 버전과 apply_from
- **처리**: `LayoutConfirmCheck.check` 가 `LayoutConfirmChecks.report` 를 호출합니다. [검사] 버튼의 action `validate` 와 같은 판정입니다(아래 「검사 동작」)
- **예외**: 오류 1건 이상 → `MDM010` `확정 검사를 통과하지 못했습니다`. 경고가 있는데 확인 값을 보내지 않음 → `MDM014` `확정 검사 경고를 확인한 뒤 다시 확정하세요`
- **소스**: `DefaultVersionStateService.confirm` :101-110 · `dmb/layout/confirm/LayoutConfirmCheck.java`
</details>

### 확정 쓰기 P-04-P-06

<details>
<summary>**P-04** 상태 바꾸기·직전 버전 닫기</summary>

- **처리**:
  1. CAS 로 상태를 DRAFT 에서 RELEASED 로 바꾸고 apply_from·apply_to 를 저장합니다. 0행이면 `MDM001`
  2. 직전 RELEASED 가 있으면 그 apply_to 를 이번 apply_from 으로 닫습니다
  3. apply_from 이 현재 시각 이전이면 부모 `TB_MDM_LAYOUT.STATUS` 를 INUSE 로 변경합니다
  4. 메타 이력을 기록합니다
- **출력**: 새 row_version(기존 + 1 단계) · 닫은 직전 버전
- **소스**: `DefaultVersionStateService.confirm` :112-125
</details>

<details>
<summary>**P-05** 컬럼 속성 고정</summary>

- **입력**: 이 버전 항목 행 전부
- **처리**: 영속 컨텍스트를 비운 뒤 항목마다 확정 시점의 컬럼 사전 값(타입·단위·소수)을 저장하고 `PINNED_YN = 'Y'` 로 표시합니다. 이후 합성에서는 사전이 바뀌어도 이 값을 사용합니다
- **출력**: `TB_MDM_LAYOUT_ITEM` 의 `DATA_TYPE` · `UNIT_CODE` · `SCALE` · `PINNED_YN`
- **예외**: 확정 취소 때는 표시와 값을 비웁니다. DRAFT 저장·새 버전 복사는 고정하지 않습니다
- **소스**: :250-254 · `dmb/layout/LayoutColumnPins.java` `pin` :39
</details>

<details>
<summary>**P-06** 변경 분류·본문 스냅샷 기록</summary>

- **처리**: 직전 RELEASED 와 비교해 분류합니다. 전문은 두 버전을 같은 apply_from 시각의 헤더로 합성해 비교합니다. 헤더는 헤더 자체만 비교합니다. 직전 버전이 없으면 INITIAL 입니다
- **출력**: `TB_MDM_LAYOUT_VER` 의 `SWITCH_MODE` · `CHANGE_KINDS` · `CHANGE_SUMMARY`(4000 바이트에 맞춰 줄임) · `SNAPSHOT_JSON`. 응답에는 줄이지 않은 요약을 반환합니다
- **예외**: 갱신 행이 1이 아니면 `IllegalStateException` 으로 확정을 되돌립니다
- **소스**: :255-264 · `LayoutConfirmChecks.classify` :160 · `bodySnapshotJson` :190 · `dmb/layout/LayoutVersionStore.java` `recordConfirm` :87
</details>

## 검사 동작

action `validate`(`validate` :185)는 저장하지 않습니다. DRAFT 가 아니면 `MDM002` 로 거절합니다.

| 종류 | 검사(`LayoutConfirmChecks.report` :99) |
|---|---|
| 헤더 | 항목 검사 L01-L08 · 등록 거부 L12-L15(인코딩 = 이 버전의 EAI, 없으면 UTF-8) · 사용 전문 영향도 · EAI 표준 헤더 전환 |
| 전문 | 저장된 구성 그대로 등록 검사(L01-L15, 헤더 해석 L09, 재정의 L10) · 오류가 없으면 합성 총 길이가 MSG_LENGTH 칸에 들어가는지(L16) |
| 공통 | 항목 컬럼이 확정 대기 마스터 코드를 참조하면 오류 `CODE_PENDING` · 오류가 없으면 변경 분류, 동시 전환이면 경고 `SIMULTANEOUS_SWITCH` |

- 레이아웃 거부로 합성·분류가 실패해도 화면 전체를 실패로 처리하지 않습니다. 실패 내용을 오류 행으로 바꿔 결과에 포함합니다.
- 헤더 영향도(`LayoutHeaderImpact.evaluate` :90)는 이 헤더를 사용하는 전문 버전(현재·미래·DRAFT)마다 「지금 헤더」와 「이 DRAFT」로 합성해 총 길이를 비교합니다.
  - 새로 발생한 L16·L12 는 오류로 판정합니다. 이전에도 있던 문제는 `이미 있던 문제(이 헤더 확정 전에도 같음) — ` 를 붙여 경고로 낮춥니다.
  - 경고 코드: `ORPHAN_OVERRIDE`(재정의 대상이 새 헤더에 없음) · `HEADER_UNRESOLVED`(그 시각에 합성 불가) · `EAI_STANDARD_HEADER_SWITCH`(EAI 표준 헤더가 바뀜).
- 응답: `checks`(severity ERROR·WARNING) · `applyFromCheck` · `change` · `simultaneous` · `futureApplyFrom` · `impact` · `eais`.

## 조회 동작

| action | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| `search` | `search` :103 | `TB_MDM_LAYOUT_VER`(STATUS = DRAFT) × `TB_MDM_LAYOUT` | 확정 대기 목록. 종류·이름·ID 순. 검색어가 없고 `limit` 이 있으면 앞쪽만 조회하고 COUNT 로 전체 건수를 구함 |
| `view` | `view` :146 | 같은 두 테이블 | 대상 버전(ver 가 비면 그 레이아웃의 DRAFT)과 직전 RELEASED. `firstVersion` = 직전 없음 |

- 검색어가 이름에 포함되거나 레이아웃 ID 와 일치하는 행을 조회합니다(:119).
- 화면 진입: 정의 화면이 `openMdmPage("dmb/layoutConfirm", {layoutId, ver})` 로 대상을 넘기면 이 화면이 그 대상을 바로 엽니다(`page.tsx` :143).

## 데이터

| 컬럼(TB_MDM_LAYOUT_VER) | DB | 이 화면에서 |
|---|---|---|
| `STATUS` | 20자, DRAFT·REQUESTED·APPROVED·RELEASED·CANCELLED | DRAFT → RELEASED |
| `APPLY_FROM` · `APPLY_TO` | timestamp(6). DRAFT 가 아니면 둘 다 필수(CHECK) | 확정 구간. 직전 버전 APPLY_TO 를 닫음 |
| `OWNER_ID` | 50자 | 소유자만 확정 |
| `ROW_VERSION` | number(19) | 동시 수정 검사(CAS) |
| `SWITCH_MODE` | SEQUENTIAL·SIMULTANEOUS | 분류 결과 |
| `CHANGE_KINDS` · `CHANGE_SUMMARY` | 200자 · 4000 바이트 | 분류 결과 |
| `SNAPSHOT_JSON` | CLOB, JSON | 본문 스냅샷(헤더는 ID 만) |

- 길이 근거: `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle/V1__baseline.sql`(TB_MDM_LAYOUT_VER 생성).

## 장애 대응

### 확정이 안 될 때 볼 순서

1. [확정]이 비활성화되어 있으면 같은 일시로 [검사]했는지, 오류가 0건인지, 경고 확인을 선택했는지, 본인이 소유자인지 확인하세요.
2. 일시를 바꾸면 `적용 시작 일시가 바뀌었습니다 — …` 가 표시됩니다. 다시 [검사]하세요.
3. [확정]을 누른 뒤 `MDM013` 이 나오면 그 사용자에게 `MDM_STEWARD` 역할이 없습니다. 화면은 이 역할을 확인하지 않습니다.
4. [검사]가 비활성화되어 있으면 `layoutConfirm` 의 `validate` 권한이 없습니다.

### 거절 문구

| 문구 | 원인 | 조치 |
|---|---|---|
| `MDM010` 확정 검사를 통과하지 못했습니다 | 검사 오류 | 정의 화면에서 DRAFT 를 수정 |
| `MDM014` 확정 검사 경고를 확인한 뒤 … | 경고 미확인 | 「경고를 확인했습니다」를 선택 |
| `MDM008` 적용 시작 일시는 직전 … 뒤여야 합니다 | apply_from 순서 | 더 뒤 시각으로 |
| `MDM001` 다른 사용자가 수정했습니다 | row_version 어긋남 | 목록에서 다시 선택 |
| `MDM007` 미적용 버전이 2개입니다 | DRAFT 와 미래 확정이 함께 있음 | 하나를 삭제하거나 확정취소 |
| `CODE_PENDING` 컬럼 … 마스터 코드 … 확정 대기입니다 | 참조 마스터 코드가 미확정 | 코드를 먼저 확정 |

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dmb/layoutConfirm/page.tsx` | 목록·확정 폼·검사 결과·영향받는 전문 |
| 화면 | `…/layoutConfirm/checks.ts` · `api.ts` | 확정 버튼 판정, 호출 |
| 서비스 | `…/services/dmb/layoutConfirm.bpmn` · `LayoutConfirmService.java` | action 분기, 확정 |
| 검사 | `dmb/layout/confirm/LayoutConfirmChecks.java` · `LayoutHeaderImpact.java` | 검사·분류·영향도 |
| 엔진 | `common/version/DefaultVersionStateService.java` · `VersionPreconditions.java` | 공통 확정 규칙 |
| 고정 | `dmb/layout/LayoutColumnPins.java` | 컬럼 속성 고정 |
| 시험 | `src/backend/mdm/lib/src/test/java/com/dongkuk/dmes/mdm/dmb/layoutConfirm/LayoutConfirmSqliteTest.java` · `LayoutConfirmPinSqliteTest.java` | 확정·고정 |
