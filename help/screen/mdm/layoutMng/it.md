---
이름: 전문 레이아웃 — IT 담당자 안내
설명: 전문 저장 검사, 길이 계산, 버전 단추와 장애 대응을 설명합니다
찾는 말: [전문 저장 거부, LAYOUT_SAVE_REJECTED, L01, L09, L11, L12, L16, 시각 T, asOf, EAI 표준 헤더, 상수 재정의, 새 버전, 확정취소, MDM006, MDM013, LayoutDraftBuilder]
---

# 전문 레이아웃 IT 담당자 안내

전문 레이아웃 화면의 저장 검사, 길이 계산, 버전 단추, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 전문 레이아웃 · `mdm:dmb/layoutMng` · 메뉴 마루 MDM > dmb |
| OASIS 서비스 | `/api/mdm/oasis/layoutMng/{action}` |
| 동작 | `search` · `view` · `save` · `validate` · `execute` · `export` · `copy` · `delete` · `lock` · `unlock` · `handover` |
| 화면 단추 키 | `confirm`(확정 화면으로 이동, 서버 호출 없음. `scripts/perm/rest-supplement.json` 에서 옴) |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dmb/layoutMng.bpmn` |
| 서비스 빈 | `layoutMngService` → `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dmb/layoutMng/service/LayoutMngService.java` |
| 공통 부품 | `…/mdm/dmb/layout/`(검사·합성·쓰기), 버전 상태는 `…/mdm/common/version/` |
| 주 테이블(쓰기) | `TB_MDM_LAYOUT` · `TB_MDM_LAYOUT_VER` · `TB_MDM_LAYOUT_HEADER` · `TB_MDM_LAYOUT_CONST` · `TB_MDM_LAYOUT_ITEM` |
| 읽는 테이블 | `TB_MDM_EAI`, 컬럼 사전·도메인·단위 마스터 |
| 트랜잭션 | OASIS action 한 번 = 트랜잭션 한 번. `dmb` 패키지는 `@Transactional` 금지(`LayoutStaticGuardTest`) |
| 줄 번호 기준 | `d0f569e59` |

## 업무 목적

- 시스템끼리 주고받는 전문(MESSAGE)의 모양을 정합니다. 전문 = 쌓은 헤더 + 본문 항목입니다.
- 헤더(HEADER) 안 항목은 전문 헤더 정의 화면(`headerMng`)이 정합니다. 이 화면은 헤더를 통째로 쌓고, CONST 값만 전문별로 다시 정합니다.
- 본문 항목은 컬럼 사전 컬럼과 FILLER 로만 만듭니다. 타입·길이는 컬럼의 도메인에서 옵니다.
- 버전 확정은 레이아웃 확정 화면(`layoutConfirm`)이 합니다. 이 화면의 [확정]은 그 화면을 엽니다.
- 확정 버전의 합성 스냅샷이 메타 피드로 업무 모듈에 나갑니다.

| 상황 | 하는 일 | 다음 화면 |
|---|---|---|
| 새 인터페이스 | [신규] → 저장(v1.000 DRAFT) | 레이아웃 확정 |
| 확정 전문 변경 | [새 버전] → 고침 → 저장 | 레이아웃 확정 |
| 컬럼·도메인 변경 전 | 「영향 전문」 조회 | 도메인 관리 |

## 핵심 규칙

### 길이 계산

```text
본문 오프셋(저장) = 본문 시작 기준 상대값
헤더 길이       = Σ 쌓은 헤더의 「시각 T 에 적용 중인 RELEASED 버전」 OWN_LENGTH
총 길이         = 헤더 길이 + 본문 OWN_LENGTH
화면 오프셋     = 헤더 길이 + 저장 오프셋       -- 헤더 하나라도 확정 버전이 없으면 null("-")
```

- 시각 T(`asOf`)가 비면 지금입니다(`LayoutTimes.asOf`). 조회·검증·샘플·내보내기·저장 모두 T 로 헤더 버전을 고릅니다.
- 헤더 길이를 모르면 0 으로 더하지 않습니다(`composedView` :355, 화면 `placeMessage`).
- 헤더가 새로 확정되면 그 적용 시각부터 전문에 새 헤더가 쓰입니다. 전문 버전은 새로 생기지 않습니다.

### 저장 규칙

- 저장은 고른 DRAFT 를 덮어씁니다. 버전을 만들지 않습니다. 새 전문만 v1.000 MAJOR DRAFT 를 만듭니다.
- 쓰기 전에 모든 검사를 끝냅니다. 하나라도 걸리면 아무것도 쓰지 않습니다(`LayoutDraftBuilder.build`).
- 기존 전문은 내 DRAFT 에만 씁니다. 소유자·row_version·DRAFT 상태·다른 미적용 버전을 공통 가드가 봅니다.
- 한 버전의 헤더 구성·재정의·항목은 통째로 지우고 다시 넣습니다(`LayoutWriter.replaceVersionRows`).
- EAI 를 고르면 그 EAI 표준 헤더를 헤더 구성 1번에 끼웁니다. 표준 헤더 = T 에 RELEASED 인 헤더 버전 중 `EAI_CODE` 가 같은 것입니다. `TB_MDM_EAI.HEADER_LAYOUT_ID` 는 읽지 않습니다.

## 저장 흐름

action `save` → `save` :495 의 흐름입니다. P-01 은 화면, P-02-P-09 는 서버입니다.

```mermaid
flowchart TD
  A["[저장]"] --> P1["P-01 화면 사전 검사<br/>L02·L03"]
  P1 --> P2["P-02 기본 속성 L11"]
  P2 --> P3["P-03 헤더 구성 L09<br/>EAI 표준 헤더 끼움"]
  P3 --> P4["P-04 상수 재정의 L10"]
  P4 --> P5["P-05 본문 항목 L01-L08"]
  P5 --> P6["P-06 등록 거부 L12-L15"]
  P6 --> P7["P-07 길이·오프셋 계산"]
  P7 --> P8["P-08 버전 행<br/>새 전문 또는 내 DRAFT"]
  P8 --> P9["P-09 자식 행 교체·응답"]
  P2 -. 이슈 .-> X["전문 저장 거부: …<br/>아무것도 안 씀"]
  P3 -. 이슈 .-> X
  P4 -. 이슈 .-> X
  P5 -. 이슈 .-> X
  P6 -. 이슈 .-> X
  P8 -. MDM001·002·003·007 .-> Y["BusinessException<br/>트랜잭션 롤백"]
```

## 로직 상세

- 줄 번호는 `d0f569e59` 기준입니다.
- 「소스」 줄에서 파일 없이 줄만 적은 것은 `LayoutMngService.java` 의 줄입니다. `빌더` 는 `…/dmb/layout/LayoutDraftBuilder.java` 입니다.
- P-02-P-06 의 이슈는 모두 모아 한 번에 거부합니다. 문구는 `전문 저장 거부: Lnn[seq] 문구; …` 입니다(`LayoutRejections.reject`).

### 저장 검사 P-01-P-02

<details open>
<summary>**P-01** 화면 사전 검사</summary>

- **입력**: 본문 항목 행(`placed.rows`)
- **처리**: 채움 방식별 칸 행렬(열림·닫힘·필수)로 닫힌 칸에 값, 필수 칸 빈 값, FILLER 길이 1 미만을 봅니다
- **출력**: 걸리면 서버를 부르지 않고 `전문 저장 거부: L02[n] …; L03[n] …` 창을 띄웁니다
- **예외**: 서버도 같은 검사(L02·L03)를 다시 합니다(P-05)
- **소스**: 화면 `page.tsx` `handleSave` :339 · `src/frontend/m-mdm/src/layout/fill-kind.ts` `precheck` :55
</details>

<details>
<summary>**P-02** 기본 속성 검사(L11)</summary>

- **입력**: `layoutId`·`layoutName`·`eaiCode`·`sndSystem`·`rcvSystem`·`ver`·`rowVersion`·`asOf`
- **처리**:
  1. `layoutId` 가 있으면 MESSAGE 전문인지 봅니다. 없으면 `전문 레이아웃이 없다: <id>`
  2. 전문 이름 빈 값 → `전문 이름이 비었다`. 4000바이트 초과 → `전문 이름은(는) 4000바이트(한글 약 1,333자)를 넘을 수 없다`
  3. 송신·수신 시스템이 시스템 목록에 없으면 `송신 시스템이 없다: …`·`수신 시스템이 없다: …`
  4. EAI 코드가 `TB_MDM_EAI` 에 없으면 `EAI 가 없다: …`
- **출력**: 이슈 목록
- **소스**: 빌더 `build` :80 · :90-104 · `LayoutRegistrationRules.basicLengthIssues` :42
</details>

### 헤더 구성 P-03-P-04

<details>
<summary>**P-03** 헤더 구성 검사(L09)·EAI 표준 헤더 끼움</summary>

- **입력**: grid `headers`(행 순서 = 쌓는 순서), P-02 의 EAI
- **처리**:
  1. EAI 표준 헤더가 구성에 없으면 맨 앞에 끼웁니다(T 에 RELEASED 인 표준 헤더가 있을 때만)
  2. 헤더마다 HEADER 레이아웃인지, 중복인지, T 에 확정 버전이 있는지 봅니다
- **출력**: 헤더 조각(헤더 ID·이름·버전·길이·항목). P-04·P-07 이 씁니다
- **예외**: `헤더 레이아웃이 아니다: <id>` · `같은 헤더를 두 번 쌓을 수 없다: <id>` · `헤더 <id> 에 시각 <T> 에 확정된 버전이 없다`
- **소스**: 빌더 :112-114 · :116-140 · `LayoutComposer.eaiHeaderAt` :99 · `headerAt` :108
</details>

<details>
<summary>**P-04** 상수 재정의 검사(L10)</summary>

- **입력**: grid `consts`(`HEADER_LAYOUT_ID`·`HEADER_SEQ`·`CONST_VALUE`). 화면은 「상수 편집」에서 값을 넣은 CONST 항목만 보냅니다(`overrideRows` :334)
- **처리**: 빈 값은 재정의 없음으로 건너뜁니다. 쌓인 헤더의 그 SEQ 항목이 CONST 인지 봅니다. 저장 키는 SEQ 가 아니라 그 항목의 물리명입니다
- **출력**: 재정의 행(같은 대상은 마지막 값)
- **예외**: `이 전문에 쌓이지 않은 헤더의 상수는 재정의할 수 없다: <id>` · `CONST 항목만 재정의할 수 있다: 헤더 <id> 항목 <seq>(<종류>)`. 값 검사(L12)는 P-06 에서 합니다
- **소스**: 빌더 :143-174 · :185-195
</details>

### 본문 검사·계산 P-05-P-07

<details>
<summary>**P-05** 본문 항목 검사(L01-L08)</summary>

- **입력**: grid `items`(행 순서 = SEQ), 컬럼 사전
- **처리**: 행마다 칸 행렬(L02·L03) → 사전(L01) → AUTO 종류(L04) → 단위 둘 다(L05) → 컬럼 중복(L06) → 숫자 표현·길이(L08·L07) 순으로 모두 모읍니다
- **예외(대표)**: `컬럼 사전에 없는 컬럼이다: …` · `AUTO 종류는 SEND_TIME·MSG_LENGTH·SEQ·LAYOUT_ID 중 하나다: …` · `전송 단위와 단위 항목은 둘 중 하나만 넣는다` · `같은 레이아웃에 같은 컬럼을 두 번 쓸 수 없다: …` · `도메인 길이도 컬럼 기본 길이도 없어 항목 길이를 정할 수 없다: …`
- **소스**: `…/dmb/layout/LayoutItemRules.java` `check` :25 · 칸 행렬 `LayoutFillKinds.java`
</details>

<details>
<summary>**P-06** 등록 거부 검사(L12-L15)</summary>

- **입력**: P-05 행, 단위 마스터, EAI 인코딩(없거나 모르는 이름이면 UTF-8)
- **처리**: CONST 값(본문 기본값·헤더 재정의)을 바이트 길이·50자·도메인 유효 식으로, 전송 단위를 차원으로, 숫자 표현 자리를 도메인 자리로, 단위 항목을 같은 전문 항목으로 봅니다
- **출력**: 이슈와 경고. 유효 식을 판정할 수 없으면 L12 경고만 남기고 저장은 막지 않습니다
- **예외(대표)**: `CONST 값 … 은 n바이트로 항목 길이 m 를 넘는다(…)` · `전송 단위의 차원이 기준 단위와 다르다: …` · `표현 자리 …는 …를 담지 못합니다` · `단위 항목이 같은 레이아웃의 다른 항목을 가리키지 않는다: …`
- **소스**: 빌더 :180-182 · `LayoutRegistrationRules.check` :70 · `checkOverrides` :101 · `charset` :266
</details>

<details>
<summary>**P-07** 길이·오프셋 계산</summary>

- **입력**: 이슈 없는 본문 행, 헤더 조각
- **처리**: 항목 길이 = FILLER 길이 → 숫자 표현 자리수 → 도메인 길이 순. 본문 오프셋은 본문 시작 기준으로 쌓습니다
- **출력**: `LayoutDraft`(본문 길이 = OWN_LENGTH, 항목 길이·오프셋, 헤더 ID 목록, 재정의)
- **예외**: MSG_LENGTH 자리 넘침(L16)은 여기서 보지 않습니다. 확정 때 봅니다(`LayoutConfirmChecks.java` :127)
- **소스**: 빌더 :199-204 · `LayoutOffsetCalculator.placeHeader`
</details>

### 저장 쓰기 P-08-P-09

<details>
<summary>**P-08** 버전 행 쓰기</summary>

- **입력**: P-07 초안, `ver`·`rowVersion`
- **처리**:
  1. 새 전문: `TB_MDM_LAYOUT` 1행(KIND=MESSAGE) + `TB_MDM_LAYOUT_VER` v1.000 MAJOR DRAFT(소유자 = 나). 담당자 역할을 요구하지 않습니다
  2. 기존 전문: `VersionWriteGuard.beginDraftWrite` 가 소유자(MDM003)·row_version(MDM001)·DRAFT(MDM002)·다른 미적용 버전(MDM007)을 봅니다. 통과하면 버전 행의 EAI·OWN_LENGTH 와 부모의 이름·송수신 시스템을 고칩니다
  3. 부모 칸이 바뀌었고 RELEASED 버전이 있으면 메타 변경을 기록합니다(`MetaRevisionRecorder.layouts`)
- **출력**: 버전 행, 새 row_version
- **소스**: :508-541
</details>

<details>
<summary>**P-09** 자식 행 교체·응답</summary>

- **입력**: 헤더 ID 목록, 재정의 행, 본문 항목
- **처리**: CONST → HEADER → ITEM 순으로 지우고 ITEM → HEADER → CONST 순으로 넣습니다. 테이블에 CASCADE 가 없습니다
- **출력**: `layoutId`·`ver`·`rowVersion`·`ownLength`·`headerLength`·`totalLength`·`asOf`
- **화면**: `저장했습니다.` 알림 → 목록 다시 조회 → 저장한 버전으로 다시 엽니다
- **소스**: :544-557 · `LayoutWriter.replaceVersionRows` :49 · 화면 `handleSave` :349-355
</details>

### 버전 단추 P-10-P-11

<details>
<summary>**P-10** 새 버전(copy)</summary>

- **입력**: `layoutId`·`verKind`(MAJOR·MINOR, 비면 MAJOR)
- **처리**:
  1. 폐기(DEPRECATED) 전문이면 `폐기한 레이아웃은 새 버전을 만들 수 없습니다`
  2. 미적용 버전(DRAFT·결재 중·미래 RELEASED)이 있으면 MDM006
  3. 원천 = RELEASED 중 가장 큰 버전. 버전은 있는데 RELEASED 가 없으면 `복사할 확정 버전이 없습니다 — 첫 DRAFT 를 확정하십시오`
  4. 번호 = 최대 버전에서 MAJOR 는 floor+1, MINOR 는 +0.001. 버전이 없으면 빈 1.000(MINOR 는 MDM021)
  5. 원천의 항목·헤더 구성·재정의를 그대로 복사합니다. 담당자 역할을 요구하지 않습니다
- **출력**: 새 DRAFT(소유자 = 나, row_version 0)
- **소스**: `LayoutVersionService.newVersion` :75 · `pickSource` :95 · `writeDraft` :108 · `LayoutWriter.copyVersionRows` :73
</details>

<details>
<summary>**P-11** DRAFT 삭제·확정취소(delete)</summary>

- **입력**: `layoutId`·`ver`·`rowVersion`·`target`(VERSION 기본, CONFIRM)
- **처리(VERSION)**: 소유자·row_version·DRAFT 를 보고 자식 행을 먼저 지운 후 버전 행을 지웁니다
- **처리(CONFIRM)**: 담당자 역할(MDM013)·소유자·RELEASED·적용 시각 전(MDM025)을 봅니다. DRAFT 로 되돌리고 직전 RELEASED 의 적용 끝을 다시 엽니다. 확정 고정값(타입·단위·소수)을 비웁니다
- **예외**: 그 밖의 target → `삭제 대상은 VERSION·CONFIRM 중 하나여야 합니다: …`
- **소스**: `LayoutVersionService.delete` :124 · `deleteDraft` :137 · `cancelConfirm` :144 · `common/version/DefaultVersionStateService.java` :132·:147 · `LayoutConfirmCancelGuard.java`
</details>

### 버전 단추 P-12-P-13

<details>
<summary>**P-12** 선점·해제·넘기기(lock·unlock·handover)</summary>

- **입력**: `layoutId`·`ver`·`rowVersion`, 넘기기는 `newOwnerId`
- **처리**: 선점은 담당자 역할(MDM013)과 빈 소유자(MDM004)를 봅니다. 해제·넘기기는 소유자만(MDM003). 넘겨받는 사람은 담당자여야 합니다(MDM005)
- **출력**: 새 row_version. 화면은 목록과 같은 버전을 다시 읽습니다(`runVersionAction` :440)
- **예외**: [넘기기]는 화면에서 꺼져 있습니다(`HANDOVER_AVAILABLE = false`). 받는 사람의 역할을 볼 수단이 없어 서버가 늘 MDM005 로 거부하기 때문입니다
- **소스**: `LayoutVersionService.lock` :151 · `unlock` :157 · `handover` :163 · `common/version/DefaultDraftOwnershipService.java` :45 · 화면 `src/shell/handover.ts`
</details>

<details>
<summary>**P-13** 확정(화면 이동)</summary>

- **입력**: 고른 버전(내 DRAFT 일 때만 켜짐), 단추 키 `confirm` 권한
- **처리**: 서버를 부르지 않고 `dmb/layoutConfirm` 을 `layoutId`·`ver` 로 엽니다. 저장하지 않은 고침은 넘어가지 않습니다
- **출력**: 없음. 확정 검사·적용 시각·담당자 역할은 레이아웃 확정 화면이 봅니다
- **소스**: 화면 `page.tsx` `onConfirm` :545 · `src/layout/version-rows.ts` `versionActionState` :30-41
</details>

### 검증·샘플·내보내기 P-14-P-16

<details>
<summary>**P-14** 등록 검증(validate)</summary>

- **입력**: 저장과 같은 모양(저장하지 않은 화면 값)
- **처리**: P-02-P-06 을 그대로 돌리고 이슈를 7행 표에 나눕니다(L01·L12·L13·L14·L02(FILLER 길이)·L05·L15). 표에 안 맞는 이슈는 `otherIssues` 입니다
- **출력**: `checks`·`otherIssues`·`passed`(이슈 0건). 경고는 `passed` 를 막지 않습니다. 쓰지 않습니다
- **소스**: `validate` :564 · `…/dmb/layout/LayoutCheckTable.java` `build` :42
</details>

<details>
<summary>**P-15** 샘플 전문(execute)</summary>

- **입력**: 저장과 같은 모양 + grid `samples`(`COLUMN_PHYS`·`VALUE`)
- **처리**: 고른 버전이 DRAFT 가 아니면 저장 행을 T 로 합성합니다. 새 전문·DRAFT 는 화면 값을 검사해 초안을 합성합니다. 스냅샷 인코딩으로 직렬화하고 같은 스냅샷으로 다시 파싱합니다
- **출력**: 구간 행(위치·구역·항목·값)·파싱 결과·항목별 오류. 검사 이슈가 있으면 `issues` 만 줍니다. 쓰지 않습니다
- **소스**: `execute` :585 · `LayoutSampleRenderer.render` :38
</details>

<details>
<summary>**P-16** 스냅샷 내보내기(export)</summary>

- **입력**: `layoutId`·`ver`(비면 T 에 적용 중 버전)·`asOf`
- **처리**: T 의 헤더 버전으로 합성한 스냅샷을 JSON 으로 줍니다. 엑셀은 화면이 이 JSON 으로 만듭니다
- **출력**: `snapshot`·`names`·`fileBase`(`layout-<id>-v<ver>-<T 숫자>`)
- **소스**: `export` :622 · 화면 `downloadJson` :402 · `downloadExcel` :407
</details>

## 조회 동작

| action | 메서드 | 읽는 곳 | 하는 일 |
|---|---|---|---|
| `search` | `search` :140 · `messageRows` :235 | LAYOUT·LAYOUT_VER·LAYOUT_HEADER·LAYOUT_ITEM·EAI | 전문 목록. 조건이 없고 `limit` 이 오면 앞쪽 1,000건만 읽고 `totalCount`·`truncated` 를 줍니다. 기준 버전 = 지금 적용 중 → DRAFT → 가장 큰 버전(`shown` :694) |
| `search` `optionsOnly` | `search` :161 | 시스템·EAI·헤더 | 화면 진입 때 콤보 값만 |
| `search` `target=HEADER` | `headerPicks` :199 | 헤더 버전·항목 | 지금 RELEASED 가 있는 헤더만. `withoutItems` 면 항목을 빼고 줍니다 |
| `search` `target=COLUMN` | `LayoutDictionary.search` :66 | 컬럼 사전 | 물리명·논리명·표시명 일부, 100건까지 |
| `search` `target=IMPACT` | `LayoutImpactFinder.search` :76 | 항목·컬럼·도메인 하위 트리 | 컬럼 물리명 또는 도메인 이름으로 쓰는 전문·헤더(현재·예정·작성 중 버전) |
| `view` | `view` :313 · `composedView` :355 | 버전·헤더 구성·재정의·항목 | 버전을 안 주면 내 DRAFT → 남의 DRAFT → 지금 적용 중 → 가장 큰 버전. 이행 전 버전(LEGACY)은 저장 스냅샷을 그대로 풉니다(`legacyView` :436) |

- `view` 의 `editable` = 고른 버전이 LEGACY 가 아니고 DRAFT 이고 소유자가 나(:340).
- 새 버전 단추 켜짐(`canNewMajor`·`canNewMinor`)은 `LayoutVersionService.flags` :174 가 정합니다.

## 데이터

### TB_MDM_LAYOUT_ITEM 컬럼(본문 항목)

| 컬럼 | 화면 칸 | DB 길이 | 쓰는 곳 |
|---|---|---|---|
| `LAYOUT_ID`·`VER`·`SEQ` PK | 순서 | 19 · 7,3 · 10 | 행 순서 = SEQ |
| `FILL_KIND` | 채움 방식 | 20 | DATA·CONST·AUTO·FILLER(CHECK) |
| `COLUMN_PHYS` | 컬럼 | 50 | 사전 대조(L01), 타입·길이 파생 |
| `TRANS_UNIT` · `UNIT_ITEM` | 전송 단위 · 단위 항목 | 20 · 50 | 둘 중 하나만(CHECK, L05) |
| `NUM_FORMAT` | 숫자 표현 | 50 | 항목 길이(계산) |
| `DEFAULT_VALUE` | 기본값 | 50 | CONST 값(L12) 또는 AUTO 종류 |
| `FILLER_LENGTH` | FILLER 길이 | 10 | 항목 길이(계산) |
| `OFFSET` · `LENGTH` | 오프셋·길이 | 10 · 10 | 본문 기준 상대값(계산) |
| `DATA_TYPE`·`UNIT_CODE`·`SCALE`·`PINNED_YN` | 없음 | 20·20·10·1 | 확정 때 고정값. DRAFT 는 비어 있음 |

### 함께 쓰는 테이블

| 테이블 | 핵심 칸(길이) | 내용 |
|---|---|---|
| `TB_MDM_LAYOUT` | `LAYOUT_NAME`(4000 BYTE) · `SND_SYSTEM`·`RCV_SYSTEM`(20) · `LAYOUT_KIND` · `STATUS` | 부모. 버전 무관 칸 |
| `TB_MDM_LAYOUT_VER` | `STATUS`·`OWNER_ID`(50)·`ROW_VERSION`·`APPLY_FROM`·`APPLY_TO`·`EAI_CODE`(20)·`OWN_LENGTH` | 버전·소유자·적용 구간 |
| `TB_MDM_LAYOUT_HEADER` | `SEQ`·`HEADER_LAYOUT_ID`(같은 버전 안 유일) | 쌓은 헤더 |
| `TB_MDM_LAYOUT_CONST` | `HEADER_COLUMN_PHYS`(50)·`CONST_VALUE`(50) | 헤더 CONST 재정의 |

- 길이 근거: `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle/V1__baseline.sql`(:515-640), entity `…/mdm/entity/MdmLayout*.java`.
- 화면 입력 칸에는 길이 제한이 없습니다. 이름 4000바이트·CONST 50자는 서버 검사(L11·L12)가 막습니다.

## 런타임

1. 진입 때 `optionsOnly` 로 콤보만 받습니다. 목록은 [조회]를 눌러야 읽습니다.
2. 전문을 누르면 `view` 를 부릅니다. 버전 콤보·시각 T 를 바꿔도 `view` 를 다시 부릅니다. 늦게 온 옛 응답은 버립니다(`viewSeq`).
3. 오프셋·총 길이는 화면이 고칠 때마다 다시 계산합니다(`layout-calc.ts` `placeMessage` :37). 저장값은 서버가 다시 계산합니다.
4. 단추 권한: [신규]·[저장]은 `save`, [검증 실행]은 `validate`, [렌더]는 `execute` 권한이 있어야 보입니다(`page.tsx` :97-99). 버전 단추는 `copy`·`delete`·`confirm`·`lock`·`unlock`·`handover` 로 봅니다.
5. 담당자 역할(선점·확정취소)은 로그인 사용자의 MDM 역할 ID 로 봅니다(`common/version/VersionPreconditions.java` :28).

## 장애 대응

### 저장이 거절될 때 볼 순서

1. 문구 머리가 `전문 저장 거부:` 이면 검사 이슈입니다. `Lnn[seq]` 의 코드와 행 번호를 보세요.
2. 같은 값으로 「등록 검증·샘플 전문」 탭의 [검증 실행]을 누르면 표로 나눠 보입니다.
3. `L09 … 확정된 버전이 없다` 면 시각 T 와 그 헤더의 확정 상태를 보세요.
4. MDM0xx 코드면 버전 상태 문제입니다. 아래 표를 보세요.

| 문구 | 원인 | 할 일 |
|---|---|---|
| `다른 사용자가 수정했습니다. 다시 불러오세요`(MDM001) | row_version 이 다름 | 전문을 다시 열고 고침 |
| `DRAFT 상태에서만 할 수 있습니다`(MDM002) | 확정 버전을 저장 | 새 버전을 만듦 |
| `DRAFT 소유자만 할 수 있습니다`(MDM003) | 남의 DRAFT | 소유자에게 해제 요청 |
| `미적용 버전이 있어 새 버전을 만들 수 없습니다`(MDM006) | DRAFT·적용 대기가 있음 | 그 버전을 쓰거나 지움 |
| `미적용 버전이 2개입니다. 하나를 삭제하세요`(MDM007) | 미적용 버전이 둘 | 하나를 지움 |
| `담당자 역할이 있어야 할 수 있습니다`(MDM013) | 선점·확정취소에 역할 없음 | MDM 담당자 역할 부여 |
| `이미 적용된 버전은 확정 취소할 수 없습니다`(MDM025) | 적용 시각이 지남 | 새 버전으로 고쳐 다시 확정 |
| `… 전문 길이 칸(…)이 총 길이 … 를 담지 못합니다`(L16) | 확정 검사에서만 남 | MSG_LENGTH 자리수를 늘림 |

### 총 길이가 「-」일 때

- 쌓은 헤더 중 하나가 시각 T 에 확정 버전이 없습니다(`HEADER_STATE = MISSING`).
- 헤더 상태를 전문 헤더 정의 화면에서 보세요. 미래 확정이면 T 를 그 뒤로 바꾸면 보입니다.

## 확인 필요

소스를 확인하며 찾은 어긋남입니다. 고치지 않고 적어 둡니다.

- **처음 여는 버전**: 사용자 도움말은 「내 작성 중 버전, 없으면 시각 T 에 적용 중인 버전」이라고 적었습니다(`user.md:400`). 서버는 시각 T 가 아니라 지금(`now`)으로 고르고, 남의 DRAFT 를 적용 중 버전보다 먼저 엽니다(`LayoutMngService.java:321`, `LayoutVersions.java:121-127`).
- **EAI 표준 헤더 시각**: 화면이 EAI 를 고를 때 넣는 표준 헤더는 지금 시각 기준입니다(`LayoutMngService.java:184`, `page.tsx:275-291`). 저장·검증은 시각 T 기준으로 표준 헤더를 끼웁니다(`LayoutDraftBuilder.java:112-114`). T 를 미래·과거로 두고 EAI 를 고르면 화면과 서버의 표준 헤더가 다를 수 있습니다. 실측하지 않았습니다.
- **헤더 추가 팝업 시각**: 팝업은 지금 RELEASED 인 헤더만 보입니다(`LayoutMngService.java:207`). 저장은 T 시점 확정 버전을 요구합니다(`LayoutDraftBuilder.java:130-135`). T 를 바꾼 상태에서는 팝업에서 고른 헤더가 L09 로 거부될 수 있습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dmb/layoutMng/page.tsx` | 조회·편집·저장·탭 셋·버전 단추 |
| 화면 | `…/layoutMng/api.ts` | action 호출, grid 셋 조립(`draftGrids` :80) |
| 화면 | `…/layoutMng/components/*` | 목록·기본 속성·헤더 구성·본문·상수 편집·검증·샘플·버전·영향 |
| 화면 공통 | `src/frontend/m-mdm/src/layout/` | 길이 계산, 칸 행렬, 항목 상세, 컬럼 검색, 버전 단추 호출(`version-api.ts`) |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dmb/layoutMng.bpmn` | action 분기 11개 |
| 서비스 | `…/mdm/dmb/layoutMng/service/LayoutMngService.java` | 진입 서비스 |
| 검사·합성 | `…/mdm/dmb/layout/LayoutDraftBuilder.java` · `LayoutItemRules.java` · `LayoutRegistrationRules.java` · `LayoutComposer.java` | 저장 검사, 시각 T 합성 |
| 쓰기·버전 | `…/mdm/dmb/layout/LayoutWriter.java` · `LayoutVersionService.java` · `…/mdm/common/version/*` | 자식 행 교체, 버전 상태 |
| 모델 | `…/mdm/entity/MdmLayout.java` · `MdmLayoutVer.java` · `MdmLayoutItem.java` · `MdmLayoutHeader.java` · `MdmLayoutConst.java` | 테이블 매핑 |
| 시험 | `src/backend/mdm/api/src/test/java/com/dongkuk/dmes/mdm/dmb/layoutMng/*SqliteTest.java` · `…/lib/src/test/…/dmb/layout/*Test.java` · `src/frontend/m-mdm/tests/layout/*.test.ts` | 저장·버전·샘플·계산 |
