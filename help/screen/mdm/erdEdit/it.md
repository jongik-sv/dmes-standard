---
이름: ERD 설계 명령 처리·버전·실시간 채널
설명: ERD 명령 저장 규칙, 표준 판정, 버전 확정, 실시간 채널과 장애 대응을 설명합니다
찾는 말: [ERD 명령, commandsJson, baseRev, rev, 거절 코드, CONFLICT, NOT_EDITOR, NEEDS_CHOICE, BAD_COMMAND, 표준 판정, ErdStandardJudge, 확정 검사, ErdConfirmCheck, DB 가져오기, DB_DIFF, APPLY_DIFF, SSE, ErdEventHub, 작업 중 표시, MDM029, MDM013, MDM014]
---

# ERD 설계 IT 담당자 안내

ERD 설계 화면에서 모델을 수정하는 명령 처리, 표준 판정, 버전 확정, 실시간 채널을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | ERD 설계 · `mdm:dma/erdEdit` · 메뉴 용어·도메인(dma) |
| OASIS 서비스 | `/api/mdm/oasis/erdEdit/{action}` |
| 동작 | `search` · `view` · `compare` · `validate` · `reg` · `save` · `restore` · `execute` · `copy` · `delete` · `lock` · `unlock` · `handover` · `confirm` · `import` |
| 실시간 채널 | SSE `/api/mdm/rest/erdEdit/view/api/mdm/erd/stream/{modelId}` (권한 키 `mdm/erdEdit/view`) |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dma/erdEdit.bpmn` |
| 서비스 빈 | `erdEditService` → `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dma/erdEdit/service/ErdEditService.java` |
| 주 테이블(저장) | `TB_MDM_ERD_MODEL` · `TB_MDM_ERD_MODEL_VER` · `TB_MDM_ERD_CMD_LOG` · `TB_MDM_ERD_DIAGRAM` · `TB_MDM_ERD_DIAGRAM_NODE` · `TB_MDM_ERD_DIAGRAM_ROUTE` · `TB_MDM_ERD_EDITOR` · `TB_MDM_ERD_CLAIM` |
| 함께 조회하는 테이블 | 사전 `TB_MDM_TERM` · `TB_MDM_COLUMN` · `TB_MDM_COLUMN_SYSTEM` · `TB_MDM_DOMAIN`, Oracle `ALL_*` 뷰 |
| 트랜잭션 | BPMN 한 번 = 트랜잭션 한 번. 동작마다 서비스 단계 하나를 거친 뒤 바로 끝납니다. 서비스에 `@Transactional` 없음(`ErdEditService` :61-71 주석) |
| 줄 번호 기준 | `d0f569e59` |

- 이 문서에서 `…/erdEdit/` 는 `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dma/erdEdit/` 입니다.
- 화면 소스는 `src/frontend/m-mdm/pages/dma/erdEdit/` 입니다.

## 업무 목적

- 모듈 DB 스키마의 표·컬럼·키·관계를 모델(JSON 한 벌)로 관리하고 그림으로 설계합니다.
- 모듈 하나에 모델 하나입니다(`UX_TB_MDM_ERD_MODEL_MODULE`).
- 컬럼마다 컬럼 사전·용어 사전·도메인과 비교해 표준 상태를 계산합니다. 사전은 [컬럼 사전](../columnMng/user.md)·[용어 관리](../termMng/user.md)·[도메인 관리](../domainMng/user.md)가 관리합니다.
- 모델은 버전(DRAFT → RELEASED)으로 확정합니다. 다이어그램(그림 배치)은 버전 관리 대상이 아니므로 확정과 관계없이 수정합니다.
- 화면, Claude(MCP), CLI 가 같은 명령 입구(`save`)를 사용합니다. 요청 출처는 `source` 칸(UI·MCP·CLI)으로 구분합니다.

### 누가 언제 쓰나

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 새 모듈 모델 시작 | 모델 등록(`reg`) → DB 가져오기(`import` FROM_DB) | - |
| 표·컬럼 설계 | 캔버스·속성 칸에서 수정(`save`) | [컬럼 사전](../columnMng/user.md) |
| DB 가 바뀜 | 차이 확인(`compare` DB_DIFF) → 선택한 항목 반영(`import` APPLY_DIFF) | - |
| 설계 마감 | 확정 전 검사(`validate`) → 확정(`confirm`) | - |
| 다음 설계 | 새 버전(`copy`). 확정본에서 수정하면 화면이 MINOR 로 자동 생성 | - |

## 핵심 규칙

### 명령 처리 규칙

`ErdCommandService` 가 모든 쓰기를 처리합니다.

```text
처리 순서 = 입력 검사 → 모델 행 잠금(FOR UPDATE) → baseRev → DRAFT·편집자 → 표시 행 → 엔진(충돌·검증) → 쓰기 → 기록 → 커밋 뒤 발행
rev(모델)  = TB_MDM_ERD_MODEL.REV. 반영된 묶음마다 +1
충돌      = 요소 속성의 마지막 수정 rev > baseRev 이고 다른 세션이 고쳤음
```

- 한 묶음은 명령 1-200건입니다(`MAX_BATCH`). 모델 명령과 다이어그램 명령을 함께 보낼 수 있습니다.
- 거절은 업무 오류가 아닙니다. 성공 응답에 `applied=false` 와 `rejection` 을 담아 반환합니다. 아무것도 저장하지 않습니다.
- 거절 시 롤백은 JDBC savepoint 로 처리합니다. 그래서 BPMN 은 서비스 단계 하나를 거친 뒤 바로 끝나야 합니다(`Discard` :470).
- 클라이언트는 `restore`·`restoreDiagram` 을 직접 보낼 수 없습니다. 되돌리기는 `restore` 동작이 저장된 역명령으로 처리합니다.
- 새 표(`addTable`)에는 묶음 끝에서 감사 컬럼 8개(C_·U_ 의 USR_ID·AT·SVC_ID·PGM_ID)를 맨 끝에 추가합니다(`ErdAuditColumns`).
- 물리명 형식: `^[A-Z][A-Z0-9_$#]{0,127}$`(`engine/ErdIds.java`). 물리명이 같은 표, 같은 표 안에서 물리명이 같은 컬럼은 거절합니다.

### 표준 판정

`ErdStandardJudge.judge` 가 조회할 때마다 계산합니다. 결과는 저장하지 않습니다. 사전은 요청마다 새로 조회합니다(`ErdDictionaryLoader.load`, 캐시 없음).

```text
기본  = 컬럼 사전 물리명이면 OK, 별칭이면 ALIAS, 역분해에 *** 가 남으면 MISS, 아니면 NEW
DOMAIN = 도메인 타입(상속 체인으로 조립)과 컬럼 타입이 다름
TYPE   = 모델 안 같은 물리명 컬럼의 타입이 둘 이상
결과  = 셋 중 가장 나쁜 것 (OK < ALIAS < NEW < TYPE < DOMAIN < MISS)
```

- 위반 = TYPE·DOMAIN·MISS(`ErdColumnStatus.blocksConfirm`). 화면의 「타입 불일치」·「도메인 다름」·「사전 없음」입니다.

### 버전과 권한

- 모델 명령은 DRAFT 의 소유자나 공동 편집자만 저장할 수 있습니다. 소유자가 없는 DRAFT 는 공동 편집자도 저장할 수 없습니다(`isEditor` :512).
- 다이어그램 명령은 DRAFT 가 없어도 됩니다. 표시 중인 버전(DRAFT 우선, 없으면 최신 확정본)의 편집자만 저장할 수 있습니다.
- 확정·선점에는 역할 `MDM_STEWARD` 가 필요합니다(`VersionPreconditions.requireSteward`). 확정·DRAFT 삭제·해제는 DRAFT 소유자만 할 수 있습니다.
- 확정은 직전 RELEASED 와 비교해 이번에 추가하거나 변경한 컬럼의 위반만 거절합니다. 첫 버전과 감사 컬럼의 위반은 경고로 처리합니다.

## 처리 흐름

action `save` → `ErdEditService.save` :295 → `ErdCommandService.apply` :104 의 흐름입니다.

```mermaid
flowchart TD
  A["save 요청<br/>baseRev·commandsJson"] --> P1["P-01 입력 검사·명령 읽기<br/>1-200건, BAD_COMMAND"]
  P1 --> P2["P-02 모델 행 잠금<br/>baseRev 검사"]
  P2 --> P3["P-03 DRAFT·편집자 검사<br/>NOT_EDITOR"]
  P3 --> P4["P-04 표시 행 검사<br/>DRAFT 교체 감지"]
  P4 --> P5["P-05 엔진 적용<br/>충돌·규칙·감사 컬럼·무결성"]
  P5 --> P6["P-06 DRAFT JSON 쓰기<br/>다이어그램 행 쓰기"]
  P6 --> P7["P-07 rev+1·명령 기록"]
  P7 --> P8["P-08 커밋 뒤 발행<br/>SSE change"]
  P1 -. 거절 .-> X["applied=false·rejection<br/>savepoint 로 되돌림"]
  P2 -. 거절 .-> X
  P3 -. 거절 .-> X
  P4 -. 거절 .-> X
  P5 -. 거절 .-> X
  P6 -. 거절 .-> X
```

## 로직 상세

- 줄 번호는 `d0f569e59` 기준입니다.
- 「소스」 줄에 줄 번호만 있으면 `…/erdEdit/service/ErdCommandService.java` 의 줄입니다.

### 저장 검사 P-01-P-04

<details open>
<summary>**P-01** 입력 검사·명령 읽기</summary>

- **입력**: `modelId`·`baseRev`(필수)·`commandsJson`(JSON 배열 문자열)·`session`·`source`
- **처리**:
  1. `session` 이 없으면 `ui-<사용자>` 로 채웁니다. `source` 는 UI·MCP·CLI 중 하나입니다
  2. 사용자 1-50자, 세션 1-100자, 명령 1-200건인지 확인합니다
  3. 명령마다 `op` 로 모델 명령과 다이어그램 명령을 구분해 엄격하게 파싱합니다(`ErdStrictReader`)
- **출력**: 모델 명령 목록, 다이어그램 명령 목록, 클라이언트 묶음 정보
- **예외**: 형식 오류 → `BAD_COMMAND`(`서버가 모르는 명령입니다: …` 등). 건수·값 범위 → `INVALID`
- **소스**: `ErdEditService.save` :295 · `applyInternal` :149-199
</details>

<details>
<summary>**P-02** 모델 행 잠금·baseRev 검사</summary>

- **입력**: `baseRev`
- **처리**: 모델 명령이 있으면 잠금 전에 사전을 한 번 조회합니다. `SELECT REV … FOR UPDATE` 로 모델 행을 잠급니다. 같은 모델에 대한 저장은 여기서 순서대로 대기합니다
- **출력**: 현재 rev, 새 rev(= rev + 1)
- **예외**: `baseRev` 가 현재 rev 보다 크면 `INVALID` `baseRev 가 현재 rev(n)보다 큽니다`
- **소스**: :202-210 · `ErdModelStore.lockRev` :50
</details>

<details>
<summary>**P-03** DRAFT·편집자 검사</summary>

- **입력**: 사용자, DRAFT 행, 공동 편집자 명단
- **처리**: 모델 명령이면 DRAFT 가 있어야 하고 사용자가 편집자여야 합니다. 다이어그램 명령이면 표시 중인 버전의 편집자여야 합니다
- **출력**: 통과
- **예외**: `NOT_EDITOR` `DRAFT 가 없습니다` · `이 DRAFT 를 고칠 권한이 없습니다` · `이 모델의 다이어그램을 고칠 권한이 없습니다`. `ownerId` 에 소유자를 담습니다
- **소스**: :213-233 · `isEditor` :512 · `ErdCoEditors`
</details>

<details>
<summary>**P-04** 표시 행 검사</summary>

- **입력**: `baseRev`, 명령 기록
- **처리**: `baseRev` 와 현재 rev 사이에 DRAFT 삭제·새 DRAFT 표시 행(`DRAFT_DELETED`·`DRAFT_CREATED`)이 있으면 모델 JSON 이 통째로 바뀐 것으로 판정합니다
- **출력**: 통과
- **예외**: `INVALID` `baseRev(n) 뒤에 DRAFT 가 지워지거나 새로 만들어졌습니다`. 화면은 모델을 다시 조회해야 합니다
- **소스**: :238-246 · `ErdCommandLogStore.markerBetween` :102 · `ErdReloadMarker`
</details>

### 엔진·쓰기 P-05-P-07

<details>
<summary>**P-05** 엔진 적용</summary>

- **입력**: 표시 중인 버전의 모델 JSON 사본, 모델 명령, 사전
- **처리**:
  1. 명령을 차례로 적용합니다. 속성마다 마지막 수정 rev·세션을 기록하고 충돌 여부를 확인합니다(`Ctx.checkConflict`)
  2. `addColumn` 에 물리명이 없으면 논리명을 사전으로 분해해 물리명·추천 도메인을 채웁니다. 도메인이 있고 타입이 없으면 도메인 타입을 복사합니다
  3. 묶음 끝에서 새 표에 감사 컬럼을 추가하고(`appendAuditColumns` :90) 참조 무결성을 확인합니다(`ErdIntegrity`)
  4. 변경 목록, 역명령(`restore` 하나), 경고, 변경된 표 목록을 만듭니다
- **출력**: 새 모델, `changes`, 역명령
- **예외**: `CONFLICT`(다른 세션이 먼저 수정) · `NEEDS_CHOICE`(물리명 후보 여럿, `choices` 에 토막별 후보) · `INVALID`(규칙 위반, 끊어진 참조) · `NOT_FOUND`
- **소스**: `engine/ErdCommandEngine.java` `apply` :30 · `addColumn` :249 · `engine/ErdColumnFill.java` · `engine/ErdRelationOps.java`
</details>

<details>
<summary>**P-06** DRAFT JSON·다이어그램 행 쓰기</summary>

- **입력**: P-05 결과, DRAFT `ROW_VERSION`, 다이어그램 명령
- **처리**: `VersionWriteGuard.beginDraftWrite` 로 `ROW_VERSION` 을 비교해 올리고 `MODEL_JSON` 을 저장합니다. 다이어그램 명령과, 엔진이 삭제한 관계의 꺾임점 삭제를 다이어그램 행에 저장합니다
- **출력**: `TB_MDM_ERD_MODEL_VER.MODEL_JSON`, `TB_MDM_ERD_DIAGRAM*` 행. 다른 세션이 작업 중인 표를 변경했으면 `CLAIMED` 경고
- **예외**: OASIS 트랜잭션 안에서 가드가 실패하면 업무 오류(MDM001·MDM002·MDM003) 예외를 발생시킵니다. 다이어그램 규칙 위반은 `INVALID`·`CONFLICT` 로 거절합니다
- **소스**: :288-340 · `ErdModelStore.writeJson` · `ErdDiagramStore.apply` :80 · `claimedWarnings` :537
</details>

<details>
<summary>**P-07** rev 올림·명령 기록</summary>

- **입력**: 새 rev, 보낸 명령, 역명령, 변경 목록
- **처리**: `dryRun=true` 면 여기서 롤백하고 판정 결과만 반환합니다. 아니면 `REV` 를 새 rev 로 바꾸고 `TB_MDM_ERD_CMD_LOG` 에 한 행을 추가합니다
- **출력**: `applied=true`·`rev`·`rowVersion`·`changes`·`warnings`
- **예외**: 없음
- **소스**: :341-349 · `ErdCommandLogStore.insert` :31
</details>

### 발행 P-08

<details>
<summary>**P-08** 커밋 뒤 발행</summary>

- **입력**: 델타(rev·사용자·세션·출처·변경 목록)
- **처리**: 트랜잭션이 커밋된 뒤에만 `ErdEventHub.publish` 로 구독자 큐에 추가합니다. MCP·CLI 세션이면 접속자 목록의 변경된 표 정보를 갱신합니다
- **출력**: SSE `change` 이벤트
- **화면**: 묶음은 한 번에 하나만 보냅니다. 응답 rev 가 아래층 rev + 1 이 아니면 SSE 로 빠진 rev 가 채워질 때까지 기다립니다(`state/pending.ts`)
- **소스**: :350-363 · `stream/ErdEventHub.java` `publish` :211
</details>

### 가져오기·되돌리기 P-09-P-11

<details>
<summary>**P-09** 첫 가져오기(import FROM_DB)</summary>

- **입력**: `modelId`·`baseRev`·`kind=FROM_DB`. `dryRun` 은 받지 않습니다
- **처리**:
  1. 모델의 스키마를 `ALL_TABLES`·`ALL_TAB_COLUMNS`·`ALL_CONSTRAINTS`·`ALL_INDEXES` 로 조회합니다(행 데이터는 조회하지 않음)
  2. 관계를 추정합니다. 순서는 DB FK → 문서(DOC) → SQL 조인(SQL_JOIN) → 이름 규칙(NAME_RULE)
  3. 요소를 `restore` 하나와 다이어그램 「기본 / 전체」 명령 2건으로 만들어 P-01-P-08 을 거칩니다
- **출력**: 요약(표·컬럼·키·관계 수), 빠진 키·관계 경고 `IMPORT_SKIPPED`
- **예외**: 표 0개 → `스키마 … 에 가져올 표가 없습니다(스키마 이름과 읽기 권한을 확인하세요)`. 잠근 뒤 표가 있으면 `INVALID` `이미 표가 있습니다(n개)…`
- **소스**: `ErdEditService.importModel` :330 · `applyImport` :378 · `dbmeta/ErdDbMetaReader.java` · `infer/ErdRelationInferrer.java` · `importing/ErdImportBuilder.java`
</details>

<details>
<summary>**P-10** 다시 가져오기(import APPLY_DIFF)</summary>

- **입력**: `baseRev`, `itemsJson`(차이 항목 id 배열 문자열, 1-500개)
- **처리**: 스키마 메타·사전을 잠금 전에 조회합니다. 잠근 뒤 그 모델로 차이를 다시 계산하고, 선택한 id 가 모두 있는지 확인합니다. 모두 있으면 `restore` 하나로 반영합니다
- **출력**: 반영 요약
- **예외**: id 가 없거나 함께 선택해야 할 항목이 빠짐 → `INVALID` `차이 목록에 없거나 함께 골라야 할 항목이 빠진 항목 n개가 있습니다`. 표 없는 모델 → `먼저 import kind=FROM_DB 로 가져오세요`
- **소스**: `ErdEditService.applyDiff` :362 · `itemIds` :377 · `applyDiff` :392 · `importing/ErdDiffApplier.java`
</details>

<details>
<summary>**P-11** 되돌리기(restore)</summary>

- **입력**: 되돌릴 `rev`
- **처리**: 명령 기록에서 그 rev 의 역명령을 꺼내 새 묶음으로 보냅니다. 기준 rev 는 잠근 뒤의 현재 rev 입니다
- **출력**: 새 rev 의 반영 결과
- **예외**: 없는 rev · 빈 역명령 → `INVALID`. 이후 같은 속성을 수정한 변경이 있으면 `CONFLICT`. 그 rev 이후 DRAFT 교체가 있으면 `INVALID`
- **소스**: `ErdEditService.restore` :315 · `undoInternal` :434
</details>

### 버전 동작 P-12-P-14

<details>
<summary>**P-12** 새 버전(copy)</summary>

- **입력**: `modelId`, `verKind`(MAJOR·MINOR)
- **처리**: 모델 행을 잠그고 최신 RELEASED 의 JSON 을 그대로 복사해 새 DRAFT 를 만듭니다. 번호는 모든 버전의 최대값에서 올립니다. 만든 사람이 소유자입니다. 표시 행 `DRAFT_CREATED` 를 기록합니다
- **출력**: `ver`. 구독자는 `reload` 를 받습니다
- **예외**: 미적용 버전이 있으면 MDM006. RELEASED 가 없으면 MDM029
- **화면**: 확정본을 조회하다가 처음 수정하면 `copy MINOR` 를 먼저 호출합니다(`ErdViewer.tsx` `ensureDraft` :715)
- **소스**: `ErdEditService.copy` :454 · `ErdVersionService.newVersion` :116
</details>

<details>
<summary>**P-13** 확정(confirm)</summary>

- **입력**: `ver`·`rowVersion`·`applyFrom`(`yyyy-MM-dd HH:mm:ss`)·`warningsAcknowledged`
- **처리**:
  1. 역할 `MDM_STEWARD`, 소유자, `ROW_VERSION`, DRAFT 상태, 미적용 버전을 확인합니다
  2. 모델 행을 잠근 뒤 확정 검사(`ErdConfirmCheck.check` :83)를 실행합니다. 확정 대기 마스터 코드를 참조하는 컬럼(`CODE_PENDING`)은 첫 버전이어도 거절합니다
  3. 직전 RELEASED 의 `APPLY_TO` 를 닫고 이 버전을 RELEASED 로 바꿉니다
- **출력**: SSE `version`(CONFIRM)
- **예외**: MDM013(역할) · MDM003 · MDM001 · MDM008(적용 시작 순서) · MDM010(문제 있음) · MDM014(경고 미확인)
- **소스**: `ErdEditService.confirm` :496 · `common/version/DefaultVersionStateService.java` `confirm` :81 · `classify` :109
</details>

<details>
<summary>**P-14** DRAFT 삭제·모델 삭제(delete)</summary>

- **입력**: kind 없음 = DRAFT 삭제(`ver`·`rowVersion`). `kind=MODEL` = 모델 삭제
- **처리(DRAFT)**: 소유자·`ROW_VERSION` 을 확인하고, 그 버전의 공동 편집자 행을 삭제하고, 표시 행 `DRAFT_DELETED` 를 기록합니다. 다이어그램·명령 기록은 유지합니다
- **처리(모델)**: 모델 행을 잠근 뒤 CLAIM·EDITOR·CMD_LOG·DIAGRAM_ROUTE·DIAGRAM_NODE·DIAGRAM·MODEL_VER·MODEL 순서로 삭제합니다. 구독자에게 `reload` 를 보낸 뒤 스트림을 닫습니다
- **예외**: 확정 버전이 없는 모델의 첫 DRAFT → MDM009. 모델 삭제 조건(MDM003): `MDM_STD_ADMIN`·`SYSADMIN` 이 아니면 DRAFT 소유자여야 하고 RELEASED·REQUESTED·APPROVED 버전이 없어야 합니다. DRAFT 가 없으면 관리자만 삭제할 수 있습니다(MDM016)
- **소스**: `ErdEditService.delete` :464 · `ErdDraftDeletion.beforeDraftDelete` :47 · `ErdModelDeletion.delete` :83
</details>

## 조회 동작

| action · kind | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| `search` | `search` :121 | ERD_MODEL, MODEL_VER | 모델 목록. DRAFT 번호·소유자, 계산 상태(CREATED·INUSE·DEPRECATED), 최신 확정본 |
| `search` SCHEMAS | `search` :121 | `ALL_USERS` | 등록 창 스키마 후보(`ORACLE_MAINTAINED='N'`) |
| `view` | `viewOf` :147 | MODEL_VER, EDITOR, DIAGRAM* | 모델 전체(JSON·rev·버전·편집자·다이어그램·접속자). `sinceRev` 가 있으면 그 이후 델타 |
| `view` STATUS | `status` :210 | 사전 4표 | 컬럼별 표준 상태, 상태별 건수, 사용된 도메인 |
| `view` SET_VIEW | `setView` :174 | 메모리 | 보고 있는 다이어그램·선택한 표를 접속자에게 알림. SSE 구독 세션만 |
| `compare` | `compare` :186 | 사전 4표 | 논리명 ↔ 물리명 미리보기, 추천 도메인, 상태 |
| `compare` DB_DIFF | `dbDiff` :237 | `ALL_*` 뷰 | DB 와 표시 중인 버전의 차이 8종(TABLE·COLUMN 추가·삭제, COLUMN_CHANGED, COLUMN_ORDER, FK 추가·삭제) |
| `validate` | `validate` :274 | MODEL_VER, 사전 | 확정 검사를 잠금 없이 미리 실행 |

- `view` 의 `sinceRev` 델타는 500건 넘게 밀렸거나 중간에 표시 행이 있으면 `reload=true` 입니다(`ErdChangeFeed.changesSince` :37).
- 화면의 도메인 찾기는 `ruleEdit` `search`(target=DOMAIN)를 사용합니다(`panels/GridInputBar.tsx` :73-76).

## 쓰기 보조 동작

| action · kind | 메서드 | 작업 |
|---|---|---|
| `reg` | `reg` :281 | 모델과 1.000 DRAFT 생성. ID 50자·모듈 20자·스키마 128자(대문자로 변환)·이름 200자. 같은 ID·같은 모듈이면 MDM021 |
| `execute` ADD_EDITOR · REMOVE_EDITOR | `execute` :409 | 공동 편집자 추가·제외. DRAFT 소유자만 가능(`ErdVersionService` :147·:162) |
| `execute` CLAIM · RELEASE | `execute` :409 | 작업 중 표시. 수명 600초(`CLAIM_TTL_SECONDS` :403). 표 50자·세션 100자 |
| `lock` · `unlock` | :473 · :480 | DRAFT 선점·해제(`DefaultDraftOwnershipService`). 선점에는 `MDM_STEWARD` 필요, 다른 사람이 선점 중이면 MDM004 |
| `handover` | :487 | DRAFT 넘기기. 받는 사람이 담당자 역할이 아니면 MDM005. 화면에서는 사용하지 않음 |

- `lock`·`unlock`·`handover`·`confirm`·편집자 변경은 커밋 뒤 SSE `version` 을 보냅니다(`announce` :510).

## 데이터

### ERD 표

위치: `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle`

| 표 | 키 | 주요 칸(길이) | 사용처 |
|---|---|---|---|
| `TB_MDM_ERD_MODEL` | ERD_MODEL_ID(50) | MODULE_ID(20, 고유), SCHEMA_NAME(128), MODEL_NAME(200), STATUS, REV | 모델·rev. 저장마다 잠금 |
| `TB_MDM_ERD_MODEL_VER` | 모델 + VER(7,3) | STATUS(DRAFT·REQUESTED·APPROVED·RELEASED·CANCELLED), OWNER_ID(50), BASE_VER, APPLY_FROM·TO, MODEL_JSON(CLOB, JSON), ROW_VERSION | 버전과 모델 JSON |
| `TB_MDM_ERD_EDITOR` | 모델 + VER + USER_ID(50) | - | 공동 편집자 |
| `TB_MDM_ERD_CMD_LOG` | 모델 + REV | USER_ID(50), SESSION_NM(100), SOURCE(UI·MCP·CLI·SYSTEM), CMD·INVERSE·CHANGES_JSON | 변경 기록, 되돌리기, 재생 |
| `TB_MDM_ERD_DIAGRAM` | DIAGRAM_ID(50) | AREA_NAME(200), DIAGRAM_NAME(200), SORT_SEQ | 다이어그램(버전 관리 대상 아님) |
| `TB_MDM_ERD_DIAGRAM_NODE` | 다이어그램 + TABLE_UUID(50) | POS_X·Y, FOLD_MODE(NONE·KEYS·NAME), SIZE_W·H(V8) | 표 위치·크기·접기 |
| `TB_MDM_ERD_DIAGRAM_ROUTE` | 다이어그램 + REL_UUID | POINTS_JSON(꺾임점 50개까지), CHILD·PARENT_SIDE(L·R, V9) | 관계선 모양 |
| `TB_MDM_ERD_CLAIM` | 모델 + TABLE_UUID(50) | SESSION_NM(100), USER_ID(50), EXPIRES_AT | 작업 중 표시 |

- 길이 근거: `V6__erd_model.sql`(ERD 표 생성), `V7__erd_diagram_route.sql`, `V8__erd_diagram_node_size.sql`, `V9__erd_diagram_route_side.sql`, `V10__column_order.sql`(컬럼 순서), entity `…/mdm/entity/MdmErd*.java`.
- 표·컬럼·키·관계는 행이 아니라 `MODEL_JSON` 안의 요소입니다. id 는 `t-`·`c-`·`k-`·`r-` 형식입니다(`engine/ErdIds.java`).

### 함께 보는 테이블

- `TB_MDM_TERM`: 용어 사전. 논리명 ↔ 물리명 분해에 사용합니다
- `TB_MDM_COLUMN`·`TB_MDM_COLUMN_SYSTEM`: 컬럼 사전 물리명과 별칭. 상태 OK·ALIAS 판정
- `TB_MDM_DOMAIN`: 도메인 타입. 상속 체인으로 조립한 타입으로 DOMAIN 판정과 타입 복사

## 런타임

1. 화면은 모델을 `view` 로 조회한 뒤 SSE 를 `sinceRev=<읽은 rev>` 로 엽니다(`state/useErdStream.ts`).
2. 서버는 그 rev 이후 기록을 재생하고 이어서 실시간 이벤트를 보냅니다. 이벤트: `hello`·`change`·`reload`·`presence`·`claim`·`version`·`ping`(15초).
3. 연결이 끊기면 화면은 편집을 멈추고 1·2·4·8·15·30초 간격으로 그 시점의 rev 로 다시 연결합니다.
4. 구독자 큐가 256건을 넘으면 `reload` 하나를 보내고 스트림을 닫습니다. 화면은 모델을 다시 조회합니다.

- 구독·접속자 정보는 서버 메모리에 있습니다. 서버 1대를 전제로 합니다(`ErdEventHub` 클래스 주석). 여러 인스턴스로 운영하면 다른 인스턴스의 저장 이벤트를 받지 못합니다.
- 작업 중 표시는 테이블(`TB_MDM_ERD_CLAIM`)에 저장합니다. MCP·CLI 접속자 표시 수명은 600초입니다.
- 허브의 DB 조회는 동시에 1개만 실행합니다(`DB_READERS`). 소켓 쓰기 한 번이 10초를 넘으면 그 구독을 끊습니다.
- 권한: 화면 버튼은 `useUserButtonRbac` 의 허용 동작으로 활성화·비활성화합니다(`ErdViewer.tsx` :273-280). 편집 가능 판정은 `state/permissions.ts` `editRights` 가 서버와 같은 규칙으로 합니다.

## 처음 값과 배포

- 허용 동작 15개는 `scripts/perm/obj-perm.generated.json` 의 `erdEdit` 에 있습니다(BPMN 분기 이름).
- 관계 추정의 문서·SQL 근거는 `src/backend/mdm/api/src/main/resources/erd/hints/<모듈>.json` 입니다. `scripts/erd/erd-hints.mjs` 가 생성합니다. 파일이 없으면 그 근거만 빠지고, 형식이 틀리면 가져오기가 실패합니다(`infer/ErdHintsLoader.java`).
- Claude·CLI 연결은 `scripts/erd/erd-mcp.mjs`·`erd-cli.mjs` 입니다. 같은 `erdEdit` 동작을 `source=MCP`·`CLI` 로 호출합니다.
- 스키마 메타는 `ALL_*` 뷰로 조회합니다. 다른 스키마를 가져오려면 MDM 접속 계정에 그 스키마 조회 권한이 있어야 합니다.

## 장애 대응

### 고친 것이 안 보일 때 볼 순서

1. 위쪽 막대에 「읽기 전용」이 있는지 확인하세요. 누르면 이유가 표시됩니다.
2. 연결이 끊겼는지 확인하세요. 끊기면 화면이 변경을 보내지 않습니다(`LOST_TEXT`).
3. 알림 띠의 거절 코드를 확인하세요(아래 표).
4. `TB_MDM_ERD_CMD_LOG` 에 그 rev 가 있는지 확인하세요. 있으면 저장된 것이므로 SSE 문제입니다.
5. 여러 서버로 운영하는지 확인하세요. 허브는 서버 1대 기준입니다.

### 거절 코드

| 코드 | 원인 | 조치 |
|---|---|---|
| `CONFLICT` | 다른 세션이 같은 속성을 먼저 수정. 되돌리기가 다른 변경과 얽힘 | 최신 값을 조회한 뒤 다시 보냄 |
| `NOT_EDITOR` | DRAFT 없음, 소유자·공동 편집자 아님 | 새 버전, 선점, 공동 편집자 등록 |
| `NEEDS_CHOICE` | 논리명의 물리명 후보 여럿, 자식 표에 같은 이름 컬럼 | 토막 고르기 창·같은 이름 창에서 선택 |
| `INVALID` | 이름·키·관계 규칙, 끊어진 참조, baseRev 오류 | 메시지와 `hint` 에 따라 수정 |
| `BAD_COMMAND` | 명령 JSON 형식, 서버가 모르는 op | 서버가 화면보다 옛 버전이면 서버 재기동 |
| `NOT_FOUND` | 삭제된 요소 | 다시 조회 |

- 화면은 `message` 에 사용자용 `userHint` 를 붙여 표시합니다(`api.ts` `rejectionText`).

### 업무 오류

| 코드 | 문구 | 원인 |
|---|---|---|
| MDM029 | `ERD 모델이 없습니다` | 다른 사람이 모델을 삭제함. 화면은 시작 화면으로 이동. SSE 는 404 |
| MDM006 | `미적용 버전이 있어 새 버전을 만들 수 없습니다` | 미래 적용 확정본이 있음 |
| MDM013 | `담당자 역할이 있어야 할 수 있습니다` | 확정·선점에 `MDM_STEWARD` 없음 |
| MDM014 | `확정 검사 경고를 확인한 뒤 다시 확정하세요` | 경고 확인 칸 미체크 |
| MDM010 | `확정 검사를 통과하지 못했습니다` | 이번에 변경한 컬럼 위반, `CODE_PENDING` |
| MDM009 | `확정 버전이 없는 모델의 첫 DRAFT 는 지울 수 없습니다…` | 첫 DRAFT 삭제 |
| MDM001 | `다른 사용자가 수정했습니다. 다시 불러오세요` | `ROW_VERSION` 이 오래됨. 모델 삭제 중 작업 중 표시가 계속 들어올 때도 발생 |
| MDM021 | `이미 있는 모델 ID 입니다` 등 | 입력 오류 |

## 확인 필요

소스를 확인하며 찾은 불일치입니다. 수정하지 않고 기록만 합니다.

- **물리명 형식 문구**: 검사식은 `$`·`#` 도 허용합니다(`panels/TokenChoiceModal.tsx:16`, `canvas/erd-commands.ts:103`, 서버 `engine/ErdIds.java:8`). 문구는 「영문 대문자·숫자·_ 만」입니다(`panels/ColumnGrid.tsx:162`, 사용자 도움말 `user.md:168`·`user.md:703`).
- **넘기기 동작**: BPMN·허용 동작에 `handover` 가 있습니다(`erdEdit.bpmn:167`, `obj-perm.generated.json` `erdEdit`). 화면은 버튼을 비활성화하고(`panels/VersionBar.tsx:123`) `api.ts` 에 호출 함수가 없습니다.
- **확정·선점 역할**: 서버는 `MDM_STEWARD` 를 요구합니다(`DefaultVersionStateService.java:88`, `DefaultDraftOwnershipService.java:47`). 사용자 도움말 권한 표(`user.md:675-676`)와 화면 판정(`state/permissions.ts:53-61`)은 이 역할을 확인하지 않습니다. 역할이 없으면 버튼은 활성화되고 서버가 MDM013 으로 거절합니다.
- **모델 등록 길이**: 등록 창 입력에는 글자 수 제한이 없습니다(`panels/ModelRegisterModal.tsx:88`). 길이는 서버만 확인합니다(`ErdEditService.java:286-289`). 사용자 도움말에는 「50자까지」 등으로 적혀 있습니다(`user.md:268-271`).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dma/erdEdit/page.tsx` · `ErdViewer.tsx` | 화면 틀, 쓰기 줄(`apply`), 자동 DRAFT |
| 화면 | `…/erdEdit/api.ts` | OASIS 호출 전부 |
| 화면 | `…/erdEdit/state/` | 두 층 모델(`pending.ts`), SSE(`useErdStream.ts`), 권한(`permissions.ts`) |
| 화면 | `…/erdEdit/canvas/` · `panels/` | 캔버스 편집 명령, 속성·검토·버전 패널 |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dma/erdEdit.bpmn` | action 분기 |
| 서비스 | `…/erdEdit/service/ErdEditService.java` | 동작 입구, 입력 검사 |
| 서비스 | `…/erdEdit/service/ErdCommandService.java` | 명령 처리 순서, 잠금, 기록 |
| 서비스 | `…/erdEdit/engine/` | 명령 엔진(순수), 충돌·무결성·관계 규칙 |
| 서비스 | `…/erdEdit/service/ErdVersionService.java` · `ErdConfirmCheck.java` · `ErdDraftDeletion.java` · `ErdModelDeletion.java` | 모델·버전·확정 검사·삭제 |
| 서비스 | `…/erdEdit/service/ErdPhysUsers.java` | 용어 관리 저장 때 옛 물리명을 쓰는 최신 확정 ERD 조회(후속 조치 목록, D-174). ERD 모델은 바꾸지 않음 |
| 서비스 | `…/erdEdit/standard/` | 사전 적재, 표준 판정, 타입 대응 |
| 서비스 | `…/erdEdit/dbmeta/` · `infer/` · `importing/` | DB 메타, 관계 추정, 가져오기·차이 |
| 실시간 | `…/erdEdit/stream/ErdStreamController.java` · `ErdEventHub.java` | SSE 구독, 발행, 접속자, 작업 중 표시 |
| 공통 | `…/mdm/common/version/` | 확정·선점·DRAFT 삭제 공통 규칙 |
| 시험 | `src/backend/mdm/lib/src/test/java/com/dongkuk/dmes/mdm/dma/erdEdit/` · `src/frontend/m-mdm/tests/dma/erdEdit/` | 엔진·서비스·화면 시험 |
