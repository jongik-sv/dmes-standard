---
이름: 기존 컬럼 관리 — IT 담당자 안내
설명: 기존 컬럼 적재·다듬기·분해 규칙과 장애 대응, 소스 위치를 설명합니다
찾는 말: [lgcColMngService, TB_MDM_LGC_COL, TB_MDM_LGC_LOAD, PROC_STAT, CLEAN_CMT, SPLIT_JSON, LegacyDescCleaner, 원본에 없음, MDM016, MDM_STD_ADMIN, MDM_STEWARD, 맵핑, TB_MDM_COL_MAP_RULE, V23, V53, 적재 회차, LOADING, confirmedPeers, repCandId, DUP, 겹쳐도 등록]
---

# 기존 컬럼 관리 IT 담당자 안내

기존 컬럼 관리 화면 「기존 컬럼」 탭의 적재·다듬기·분해·보류 규칙과 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 기존 컬럼 관리 · `mdm:dma/lgcColMng` · 메뉴 마루 MDM > 용어·도메인 > 기존 컬럼 관리(컬럼 사전 다음) |
| OASIS 서비스 | `/api/mdm/oasis/lgcColMng/{action}` |
| 동작(BPMN 분기 11개) | 조회 `search`·`tables`·`view` / 쓰기 `upload`·`uploadType`·`clean`·`split`·`editClean`·`hold`·`exclude`·`release` |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dma/lgcColMng.bpmn` |
| 서비스 빈 | `lgcColMngService` → `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dma/lgcColMng/service/LgcColMngService.java` |
| 함께 사용하는 클래스 | `LgcColWriter`(JDBC 쓰기), `LgcColReader`(JDBC 읽기), `LgcColRules`·`LgcUploadRows`·`LgcSplitResult`(순수 규칙), `naming/legacy/LegacyDescCleaner`(다듬기), `naming/ColumnNameComposer`(분해) |
| 주 테이블(쓰기) | `TB_MDM_LGC_COL`(기존 컬럼 한 행) · `TB_MDM_LGC_LOAD`(적재 회차) |
| 함께 조회하는 테이블 | `TB_MDM_COLUMN`(물리명 있음 확인만) · `TB_MDM_TERM`(분해 사전) · `TB_MDM_TERM_REF`(참고사항) |
| 트랜잭션 | 동작 한 번 = 트랜잭션 한 번(OASIS). 서비스에 `@Transactional` 없음(붙이면 OASIS 파라미터 이름 바인딩이 깨짐). 적재 묶음 하나(화면 2,000행)·배치 호출 한 번(500종)이 각각 트랜잭션 하나 |
| LLM | 이 단계 동작은 LLM 을 호출하지 않음 |
| 줄 번호 기준 | `b7cdc998e` |

## 업무 목적

- 기존 MES·APS 와 DMES 자기 스키마의 컬럼 목록을 올리고, 설명을 용어로 분해해 새 컬럼 이름의 안을 만듭니다. 처리한 것과 처리하지 않은 것을 상태로 나눠 조회합니다.
- 맵핑과 컬럼 사전은 따로 둡니다.
  - 맵핑 테이블(`TB_MDM_COL_MAP_RULE` 등)은 기존 시스템 데이터 이관용입니다. 기존 → 사전 연결은 `TB_MDM_COL_MAP_RULE.COL_ID` 만 갖습니다(`V23__legacy_column_migration.sql` :13).
  - 컬럼 사전(`TB_MDM_COLUMN`)은 새 시스템 컬럼 생성용입니다. 옛 이름·원천 테이블·원천 시스템을 넣지 않습니다.
  - 이 서비스는 `TB_MDM_COLUMN` 에 저장하지 않습니다(`LgcColMngService` 클래스 주석 :46). 「사전」 배지를 위해 `PHYS_NAME` 존재만 조회합니다(`LgcColReader` `existingPhysNames` :302).
- 탭은 ①「기존 컬럼」·②「용어 대상·내용 유추」·③「등록 대상」입니다. 머리 단추는 탭 ① 에만 있습니다(`page.tsx` `legacyButtons`).
- 탭 ① 조회조건은 접힌 채 열립니다(`page.tsx` `searchOpen`, 저장하지 않음). 접어도 조회 영역을 내리지 않고 높이만 0 으로 두므로 자동 조회·조회 기본값·AI 도우미 조회가 그대로 동작합니다. 접힌 동안 값이 있는 조건을 단추 옆에 표시합니다(`helpers.ts` `filledConditions`, shared `SearchFold`).
- [경계 제안(LLM)](설명 경계 제안, 설계서 §7.1 5단계)은 서버 동작이 없어 늘 비활성이고 서버를 호출하지 않습니다(`page.tsx` :64). `inferStart`·`inferStatus`·`inferStop` 은 탭 ② 용어 대상 유추 전용이라 탭 ① 은 호출하지 않습니다.

### 누가 언제 쓰나

| 상황 | 하는 일 | 다음 화면 |
|---|---|---|
| 기존 시스템 컬럼 목록을 새로 받음 | 엑셀 올리기 → 타입 파일 올리기 → 다듬기 → 용어 대조 | — |
| 「용어 대기」가 남음 | 모르는 낱말을 용어로 등록 → 용어 대조 다시 실행 | 용어 관리 |
| 로그·백업·시험 테이블 | 관련 테이블에서 제외 | — |
| 다듬은 설명이 틀림 | 상세에서 수정 → 바로 다시 분해 | — |

## 핵심 규칙

### 처리 상태

```text
분해 상태     = 가안(PLACEHOLDER_YN = 'Y') → TERM_WAIT, 아니면 SPLIT
묶음 상태     = 같은 COLUMN_NAME 행 상태 중 STATE_ORDER 가 가장 앞인 값
STATE_ORDER   = HOLD < NEW < TERM_WAIT < SPLIT < NAMED < RULED < MIGRATED < EXCLUDED
상태 섞임     = 같은 COLUMN_NAME 행의 상태 종류 > 1
되돌리기 상태 = SPLIT_DONE_YN = 'Y' 이고 SPLIT_JSON 있음 → 분해 상태, 아니면 NEW
```

- 보류는 사람 판단이 필요해 가장 앞, 제외는 모든 행이 제외일 때만 묶음 상태가 됩니다(`LgcColRules` `STATE_ORDER` :27).
- 이번 단계 동작은 `NEW`·`TERM_WAIT`·`SPLIT`·`HOLD`·`EXCLUDED` 만 만듭니다. `NAMED`·`RULED`·`MIGRATED` 를 만드는 동작은 아직 없습니다.

### 배치 대상 표시

```text
다듬기 대상 = CLEAN_DONE_YN = 'N' AND CLEAN_EDITED_YN = 'N'
분해 대상   = SPLIT_DONE_YN = 'N' AND PROC_STAT IN (NEW, TERM_WAIT, SPLIT)
              AND (CLEAN_DONE_YN = 'Y' OR CLEAN_EDITED_YN = 'Y')
```

- 설명이 바뀌거나 다듬은 값이 바뀐 행은 `SPLIT_DONE_YN = 'N'` 이 되어 다음 분해 대상이 됩니다(`LgcColWriter` `CLEAN_PENDING`·`SPLIT_PENDING` :43-47).
- 이름 확정 이후 상태는 분해 배치가 건드리지 않습니다(`SPLITTABLE`).

### 값을 정하는 규칙

| 값 | 규칙 | 담당 |
|---|---|---|
| `SRC_SYS` | 올릴 때 입력한 이름(`srcSys`, 대문자·10자, `LgcColRules.srcSysName`). 비우면 이미 올라온 같은 OWNER 의 값, 없으면 OWNER 규칙(`LgcColMngService.ownerSystems`). 다른 시스템으로 올라온 OWNER 면 거절, `ETC` 행은 새 이름으로 변경. OWNER 규칙: OWNER 가 DMES 스키마 목록(`MCMAPUSER`·`MDMAPUSER` 등 7개) → `DMES`, `MES…` → `MES`, `APS…` → `APS`, 그 밖 → `ETC` | `LgcColRules` `srcSysOf` :48 |
| `TBL_GRP` | `TB_` 뒤 첫 조각(`TB_M47_WK_ACT` → `M47`), 아니면 첫 조각. 30자까지 | `tblGrpOf` :63 |
| `EXCL_CAND_YN` | 테이블명에 `LOG_`·`TMP_`·`_BAK`·`TEST`. 표시만 함 | `exclCand` :77 |
| 대표 설명 | `NVL(CLEAN_CMT, COMMENTS)` 의 최빈값, 동률이면 글자 순 앞 | `descKey` :553 · `mode` :559 |
| 사전(`dictStat`) | 대표 물리명에 `***` → `BLOCKED`, `TB_MDM_COLUMN.PHYS_NAME` 에 있음 → `EXISTS`, 그 밖 → `NEW`, 분해 전 → null | `dictStat` :112 |

- 목록의 「가안」 배지는 묶음의 어느 행이든 가안이면 붙고, 사전 배지는 대표 물리명만 봅니다. 둘이 다를 수 있습니다(`dictStat` 주석 :109-111).

## 처리 흐름

```mermaid
flowchart TD
  A[엑셀 올리기<br/>P-01-P-04] --> B[타입 파일 올리기<br/>P-05]
  B --> C[설명 다듬기 반복<br/>P-06]
  C --> D[용어 대조 반복<br/>P-07]
  D --> E{가안 있음?}
  E -- 예 --> F[TERM_WAIT<br/>용어 관리에서 등록]
  F --> D
  E -- 아니요 --> G[SPLIT]
  D --> H[다듬은 설명 수정<br/>P-08]
  H --> D
  G --> I[보류·제외·되돌리기<br/>P-09]
  F --> I
```

## 로직 상세

주 서비스: `LgcColMngService.java`. 쓰기 SQL 은 `LgcColWriter.java`.

### 적재

<details open>
<summary>**P-01** 머리 줄 검사·행 정리</summary>

- **입력**: 화면이 2,000행씩 보낸 `headers`·`rows`·`loadId`·`last`(`LegacyTab.tsx` `sendFile` :358)
- **처리**:
  1. 화면이 머리 줄을 먼저 검사합니다(`helpers.ts` `checkLegacyHeader` :47). 서버도 같은 문구로 다시 검사합니다.
  2. 한 번에 5,000행 초과면 거절합니다(`checkSize` :322).
  3. 키(`OWNER`·`TABLE_NAME`·`COLUMN_NAME`)를 대문자로 맞추고, 빈 키 행은 건너뜁니다(XV-002). 묶음 안 같은 키는 뒤 행을 사용합니다(XV-003).
- **출력**: 정리한 행, 읽은·건너뛴·중복 수
- **예외**: `엑셀 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME 이 있어야 합니다.`
- **소스**: `upload` :268 · `LgcUploadRows.java` `normalize` :56
</details>

<details>
<summary>**P-02** 적재 회차 열기</summary>

- **입력**: `loadId`(첫 묶음은 없음), `fileName`
- **처리**: 첫 묶음이면 `TB_MDM_LGC_LOAD` 행을 `LOADING` 으로 만듭니다. 아니면 같은 종류이고 끝나지 않은 회차인지 확인합니다.
- **출력**: 회차 ID(다음 묶음이 이어 보냄)
- **예외**: `적재 회차를 찾을 수 없습니다: n`, `다른 종류의 적재 회차입니다: n`, `이미 끝난 적재 회차입니다: n`
- **소스**: `LgcColWriter.java` `openLoad` :64
</details>

<details>
<summary>**P-03** 행 반영(새로·바뀜·그대로)</summary>

- **입력**: P-01 행, 기존 행(같은 TABLE_NAME 으로 조회)
- **처리**:
  1. 없으면 INSERT. `SRC_SYS`·`TBL_GRP`·`EXCL_CAND_YN` 을 이때 정합니다. 설명은 4,000바이트로 자릅니다.
  2. 설명이 다르거나 `원본에 없음` 제외 행이 다시 오면 UPDATE: 다듬기(사람 수정 행 제외)·분해를 다시 하게 표시, `NEW`·`TERM_WAIT`·`SPLIT` → `NEW`, `원본에 없음` 제외 → `NEW` 와 사유 삭제. 보류·담당자 제외 행은 상태 유지.
  3. 그대로면 `LOAD_ID` 만 바꿉니다(감사 칸 안 바꿈).
  4. 같은 회차 앞 묶음에서 이미 본 키는 `DUP_CNT` 로 셉니다.
- **출력**: 새로·바뀜·중복 수 → 회차 누계에 더함(`addLoadCounts` :80)
- **소스**: `LgcColWriter.java` `upsertColumns` :121
</details>

<details>
<summary>**P-04** 마지막 묶음 — 원본에 없는 행 제외</summary>

- **입력**: `last = true`
- **처리**: 이번 회차에 나온 OWNER 의 행 중 이번 회차에 없던 행을 `EXCLUDED`·`EXCL_RSN = '원본에 없음'` 으로 둡니다. 삭제하지 않습니다. 이번 파일에 없는 OWNER 는 건드리지 않습니다. 회차를 `DONE` 으로 끝냅니다.
- **출력**: `DEL_CNT`
- **소스**: `LgcColWriter.java` `excludeMissing` :204 · `finishLoad` :97
</details>

### 타입 파일

<details>
<summary>**P-05** 타입 채우기</summary>

- **입력**: 타입 파일 행, 화면에서 선택한 `typeSrc`(`WIKI`·`DB`·`MANUAL`, 비면 `DB`)
- **처리**:
  1. 필수 머리 `OWNER`·`TABLE_NAME`·`COLUMN_NAME`·`DATA_TYPE`. 행의 `TYPE_SRC` 칸이 있으면 그 값이 이깁니다.
  2. 기존 행이 없으면 `MISS_CNT` 만 셉니다.
  3. 기존 값이 `MANUAL` 이고 이번 값이 `MANUAL` 이 아니면 덮지 않습니다(`keptManual`).
  4. `DATA_TYPE` 괄호 안 길이·소수를 읽고, 없으면 `DATA_LENGTH`·`DATA_LEN`·`LENGTH`·`CHAR_LENGTH`, `DATA_PRECISION`·`PRECISION`, `DATA_SCALE`·`SCALE` 칸을 사용합니다. 날짜·LOB 는 길이를 버립니다. `NULLABLE`·`NULL_YN` → Y/N, `PK_SEQ`·`PK` → 순번.
- **출력**: 회차 `CHG_CNT` = 채운 행, `MISS_CNT` = 못 찾은 행
- **예외**: `타입 파일 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME, DATA_TYPE 이 있어야 합니다.`
- **소스**: `uploadType` :299 · `LgcColWriter.java` `fillTypes` :226 · `LgcColRules` `parseType`
</details>

### 다듬기·분해

<details>
<summary>**P-06** 설명 다듬기(`clean`)</summary>

- **입력**: `chunkSize`(화면 500, 최대 2,000). 화면은 `restart` 를 보내지 않습니다
- **처리**:
  1. 설명이 없는 대상 행은 다듬은 값을 비우고 끝냅니다(`cleanEmptyComments` :320).
  2. 대상 원문 설명 종류를 글자 순으로 `chunkSize` 개 가져와 `LegacyDescCleaner.clean` 으로 다듬습니다.
  3. 같은 원문의 대상 행 모두에 `CLEAN_CMT`·`CLEAN_RULES`(적용 규칙 JSON) 저장. 값이 바뀐 행은 분해 대상으로 표시합니다.
- **규칙 순서**: 깨진 글자 떼기 → 첫 줄만 남기기 → 괄호 떼기(숫자뿐이면 숫자 남김, 전체가 괄호면 괄호만 뗌) → 코드 목록 떼기 → 번호 바꾸기(`#1` → `번호1`) → 꼬리표 분리(`_L2`) → 빗금 약어 잇기·밑줄·낙타 표기·한영 경계·숫자 경계 띄우기 → 공백 정리·앞뒤 기호 떼기
- **출력**: `processed`·`rows`·`remaining`·`done`. 화면이 `done` 까지 반복합니다
- **소스**: `clean` :341 · `LegacyDescCleaner.java` `clean` :82 · `LgcColWriter.java` `applyCleaned` :364
</details>

<details>
<summary>**P-07** 용어 대조(`split`)</summary>

- **입력**: `chunkSize`, 화면 첫 호출만 `restart = true`
- **처리**:
  1. `restart` 면 `NEW`·`TERM_WAIT`·`SPLIT` 행 전체를 분해 대상으로 되돌립니다(`markSplitRestart` :389).
  2. 분해 단위 = 다듬은 설명 하나(설명이 없으면 COLUMN_NAME 하나). `chunkSize` 개를 가져옵니다.
  3. 호출마다 용어 사전을 읽어 `ColumnNameComposer` 를 만들고 `forward` 로 분해합니다. 설명이 없거나 토큰이 0개면 COLUMN_NAME 을 `reverse` 로 역분해한 가안입니다.
     - 옵션 `ComposeOptions.migration(extras)`: `bigChunkFirst` 끔(덩어리 조각 자르기, 2026-12-21), `latinWholeWord` 켬. 사전이 일부만 덮는 덩어리도 아는 조각을 용어로 둡니다(병합그룹일련번호 → `***_GRP_SEQ_NO`).
     - `extras` = 추가 낱말(`LgcTermCandStore.manualOpenWords`). 아래 「추가 낱말과 동음 반복 제거」 참고.
  4. 단위의 대상 행 모두에 `SPLIT_JSON`·`PROP_LOGICAL`·`PROP_PHYS`·`PLACEHOLDER_YN`·상태를 저장합니다.
- **출력**: `termWaitRows`·`splitRows`·`newCands`(늘 0)·`notCleaned`(다듬기 전이라 건너뛴 행)·`remaining`·`done`
- **소스**: `split` :374 · `compose` :415 · `LgcColWriter.java` `applySplit` :442 · `LgcSplitResult.java` `of` :34
</details>

### 체크한 행 용어 대조

2026-12-22 부터 `columnNames`·`lgcColIds` 가 오면 `splitChecked` 가 `resolveIds`(컬럼명의 행 전체)로 행을 모아 한 번에 끝냅니다.

- `LgcColWriter.splitChecks` 로 상태·다듬기 여부를 읽고, `NEW`·`TERM_WAIT`·`SPLIT` 이고 다듬은(또는 사람 수정) 행만 `LgcCandCollector.resplit` 합니다. 용어 대상 연결도 그 행만 다시 잇습니다.
- 나머지는 `skipped`(상태별 수)·`notCleaned` 로 셉니다. 끝에 `deleteOrphans` 를 부릅니다(전체 배치의 마지막 묶음과 같은 규칙).
- 출력 `checked`·`checkedRows`·`processed`(다시 분해한 행 수, 설명 종류 수 아님)·`termWaitRows`·`splitRows`·`newCands`·`skippedRows`·`skipped`·`notCleaned`·`orphansRemoved`·`remaining = 0`·`done = true`.
- 수 세기: `dryRun = true` 면 쓰지 않습니다. 체크가 없으면 `targetRows` = `NEW`·`TERM_WAIT`·`SPLIT` 행 수(`splittableRowCount`, 화면 확인 창), 체크가 있으면 다시 분해할 행 수와 `skipped`.
- 권한은 그대로 `split`(편집, 표준 관리자)입니다. 새 동작·퍼미션은 없습니다.

### 다듬은 설명 수정

<details>
<summary>**P-08** 다듬은 설명 수정·되돌리기(`editClean`)</summary>

- **입력**: 상세 대표 설명 묶음의 `lgcColIds`, `cleanCmt`, `revert`
- **처리**:
  1. 화면: 묶음 상태가 `NAMED`·`RULED`·`MIGRATED` 면 확인 창을 띄웁니다(`LegacyTab.tsx` `handleSaveClean` :612).
  2. `revert = false`: `CLEAN_CMT` 를 사람 값으로, `CLEAN_EDITED_YN = 'Y'`(다시 다듬어도 유지).
  3. `revert = true`: 사람 수정을 풀고 그 행의 원문을 바로 다시 다듬습니다.
  4. 고른 행을 바로 다시 분해합니다. `HOLD`·`EXCLUDED` 행은 분해 칸만 바꾸고 상태는 유지합니다.
- **출력**: `updated`·`termWaitRows`·`splitRows`·바뀐 행
- **예외**: 대상 없음 → `대상 기존 컬럼을 고르세요`
- **소스**: `editClean` :431 · `LgcColWriter.java` `setEditedClean` :505 · `revertEditedClean` :523 · `applySplitToRow` :568
</details>

### 추가 낱말과 동음 반복 제거

- `extras` = 추가 낱말(`LgcTermCandStore.manualOpenWords`, 호출마다 한 번 읽음). ① 확인함 대상(2026-12-22) — `FIX_JSON` 약어: `NEW_TERM`·`COMPOUND` 는 `engAbbr`, `ALIAS`·`SYNONYM` 은 `repTermId` 용어 → `termName` 사전 용어 → 같은 이름 확인함 새 용어 `engAbbr` 순. ② 사람이 넣은 열린 대상(`MANUAL_YN = 'Y'`) — 약어 `***`. 토큰은 `CANDIDATE` 이고, `LgcSplitResult.of` 가 `CANDIDATE` 토큰이 있으면 약어가 있어도 `placeholder` 로 두어 행은 `TERM_WAIT` 입니다.
- 동음 반복 제거(2026-12-22, `LgcSplitResult.dedupPhys`): 정방향 물리명에서 바로 앞 토큰과 약어가 같으면 한 번만 씁니다(`***` 는 제외). 논리명·토큰은 그대로입니다.
- 다시 분해 시점 추가(2026-12-22): `candSave`(확정 저장), `candHold`(확인함을 보류), `candRelease`(보류 되돌리기). 대상에 걸린 행 + 다듬은 설명에 낱말이 든 행(`wordCutRowIds`).

## 쓰기 보조 동작

<details>
<summary>**P-09** 보류·제외·되돌리기</summary>

- **입력**: 관련 테이블에서 체크한 `lgcColId` 목록, `reason`(화면은 보류·제외에서 필수, `LegacyTab.tsx` `submitStat` :591)
- **처리**:
  1. `hold`: `PROC_STAT = 'HOLD'`, 사유가 있으면 `MEMO` 에 저장(1,000자로 자름).
  2. `exclude`: `PROC_STAT = 'EXCLUDED'`, `EXCL_RSN` = 사유(400자로 자름). 사유가 비면 `담당자 제외`.
  3. `release`: `HOLD`·`EXCLUDED` 행만 「되돌리기 상태」로, `EXCL_RSN` 삭제.
  4. IN 목록은 500개씩 나눠 실행합니다.
- **출력**: `changed`
- **소스**: `hold` :493 · `exclude` :500 · `release` :508 · `LgcColWriter.java` `hold` :598 · `exclude` :609 · `release` :620
</details>

## 「기존 컬럼」 탭 화면 규칙

화면이 정하는 규칙입니다. 서버 동작은 `targetAdd`·`targetRemove`·`tokenSim`·`mapSave`·`mapCancel`·`candAdd` 를 호출합니다.

| 규칙 | 내용 | 소스 |
|---|---|---|
| 상세 열기 | `tables`·`view`·`tokenSim` 을 `Promise.allSettled` 로 함께 호출. `tokenSim` 실패는 오류 창 없이 「낱말별 유사도를 불러오지 못했습니다」 한 줄 | `LegacyTab.tsx` `openDetail` :427 |
| 등록 판정 | 확정 맵핑 → 분해 없음 → 모르는 낱말이 모두 확인함(`view.candWords`, 용어 사전 등록만 남음) → 미등록 낱말 → 사전 대응 막힘 → 사전에 있음 → 새로 만듦 순. 설명 묶음이 갈리면 묶음 수, 지금 맵핑 요약을 덧붙임 | `LegacyJudge.ts` `registerJudgement` :260 |
| 임베딩 추천 | 모든 미등록 낱말의 1위 후보가 `scoreGuide.wordSame` 이상이고 약어가 있고, 물리명 `***` 수가 미등록 낱말 수와 같을 때만 새 이름을 채움 | `LegacyJudge.ts` `embeddingFill` :149 |
| 유사도 표시 | `scoreGuide.wordSame` 이상 진하게·「같은 뜻 후보」, `wordNear` 미만 흐리게, 상위 10개(5줄 높이, 스크롤). 기준은 서버가 지금 모델 값으로 응답에 싣고(KURE-v1 0.80·0.65, KURE-v3 0.65·0.45), 없으면 KURE-v1 기준 | `LegacyJudge.ts` `simTone` · `simRows`, `src/score-guide.ts`, `ScoreGuide.java` |
| 모르는 낱말 표시 | `search` 행 `tokens` 중 `UNKNOWN`·`CANDIDATE`(숫자 빼고). `tokens` 가 없으면 `unknownWords` 를 글에서 찾아 표시(긴 낱말 먼저). 색 `#a63c06`, 점선 `#e8590c` — 「등록 대상」 탭과 같음 | `LegacyJudge.ts` `listDescParts` :455 · `LegacyMarks.tsx` |
| 맵핑 대상 행 | 체크한 행 또는 컬럼명 전체에서 보류·제외 행을 뺌. 대상이 모두 확정 맵핑이면 [맵핑 등록] 비활성 | `helpers.ts` `mapTargetRows` :482 · `isMapLocked` :477 |
| 새 이름 담기 | [새 이름으로 등록]은 사전 컬럼을 만들지 않고 `mapSave {logical, phys}` 로 이름과 함께 담음(응답 `colId` null·`staged`). 이름이 사전 컬럼과 같으면 [맵핑 등록]으로 바로 맵핑. 이름이 없거나 `***` 면 `targetAdd` 로 이름 없이 담음 | `LegacyMapPart.tsx` `linkNow`·`stage` |
| 강제 맵핑 | 담은 응답 `warnings` 에 `MDM019` 가 있으면 강제 맵핑을 묻고 `force: true` 로 다시 호출(바로 맵핑). 거부 코드 `MDM019` 도 같게 처리 | `LegacyTab.tsx` `handleMapSave` · `helpers.ts` `isPhysConflict` |
| 다듬은 설명 처음 값 | 사람 수정이면 저장 값, 아니면 분해 낱말을 한 칸씩 띄운 글, 분해 전이면 다듬은 설명. 처음 값 그대로도 저장 가능 | `LegacyJudge.ts` `cleanDefault` :380 |
| 등록 대상 | 목록 체크(컬럼명)로 `targetAdd`·`targetRemove {columnNames}`, 맵핑 칸은 체크 행이면 `{lgcColIds}` | `LegacyTab.tsx` `handleTarget` :868 |
| 용어 대상 | 낱말과 고른 컬럼의 모든 설명 묶음 `lgcColIds` 로 `candAdd` | `LegacyTab.tsx` `handleCandAdd` :883 |

## 조회 동작

| action | 메서드 | 조회 테이블 | 하는 일 |
|---|---|---|---|
| `search` | `search` :79 · `LgcColReader.filter` :46 · `page` :145 | `TB_MDM_LGC_COL`·`TB_MDM_LGC_LOAD`·`TB_MDM_COLUMN` | COLUMN_NAME 묶음 한 쪽(기본 200, 최대 1,000, 컬럼명 순), 묶음 상태별 수, 행 상태별 수(둘 다 `TERM_WAIT_SAVED` = 용어 대기 중 물리명에 `***` 가 없는 「저장만」 수, `groupStateCounts`·`rowStateCounts`), 테이블 묶음 값, 종류별 마지막 회차 |
| `tables` | `tables` :128 · `rowsOf` :317 | `TB_MDM_LGC_COL` | COLUMN_NAME 의 테이블 행, 대표 설명·타입과 다른지, 필터 전 건수 |
| `view` | `view` :175 · `refsOf` :363 | `TB_MDM_LGC_COL`·`TB_MDM_TERM_REF`·`TB_MDM_COLUMN` | 설명별 묶음(행 많은 순), 대표 묶음, 참고 사전 최대 50건, 다음 할 일 |

- 원천 시스템·테이블 묶음은 행 조건, 테이블명·검색어·분해 결과는 「그런 행이 하나라도 있는 COLUMN_NAME」 조건입니다(`filter` 주석 :42-45).
- 검색어는 `%`·`_`·`\` 를 글자 그대로 찾도록 막고 대문자로 비교합니다(`LgcColRules` `likeUpper`).
- 다음 할 일 문구는 묶음 상태로 정합니다(`nextAction` :247).
- [엑셀 내려받기]는 서버 동작이 없습니다. 받아 둔 지금 쪽 행만 내립니다(`LegacyTab.tsx` `exportList` :540).

## 데이터

### TB_MDM_LGC_COL 주요 컬럼

| 컬럼 | 화면 | DB 길이 | 저장하는 곳 |
|---|---|---|---|
| `OWNER`·`TABLE_NAME`·`COLUMN_NAME` | OWNER·TABLE_NAME·COLUMN_NAME | 각 128자, 셋이 유일 키 | P-03 |
| `SRC_SYS`·`TBL_GRP`·`EXCL_CAND_YN` | 원천 시스템·테이블 묶음·제외 후보 | 10자·30자·1자 | P-03(INSERT 때만) |
| `COMMENTS` | 설명 원문 | 4,000바이트 | P-03 |
| `CLEAN_CMT`·`CLEAN_RULES` | 다듬은 설명·적용 규칙 | 각 4,000바이트 | P-06·P-08 |
| `CLEAN_EDITED_YN`·`CLEAN_DONE_YN` | 「사람 수정」·다듬기 대상 표시 | 1자 | P-06·P-08 |
| `DATA_TYPE`·`DATA_LEN`·`DATA_SCALE`·`NULL_YN`·`PK_SEQ`·`TYPE_SRC` | 타입·PK | 30자·숫자·숫자·1자·숫자·10자 | P-05 |
| `PROC_STAT` | 상태 | 20자, CHECK 8값 | P-03·P-07·P-08·P-09 |
| `SPLIT_DONE_YN`·`SPLIT_JSON` | 분해 대상 표시·용어 분해 칩 | 1자·CLOB(JSON) | P-07·P-08 |
| `PROP_LOGICAL`·`PROP_PHYS`·`PLACEHOLDER_YN` | 새 논리명·새 물리명·가안 | 4,000바이트·400자·1자 | P-07·P-08 |
| `EXCL_RSN`·`MEMO` | 제외 사유·보류 사유 | 400자·1,000자 | P-04·P-09 |

### 함께 보는 테이블

| 테이블 | 이번 단계 사용 |
|---|---|
| `TB_MDM_LGC_LOAD` | 적재 회차. `LOAD_KIND`(`COLUMN`·`TYPE`), `LOAD_STAT`(`LOADING`·`DONE`), 건수 누계. 머리 줄 회차 표시 |
| `TB_MDM_TERM_REF` | 참고사항 조회만. 적재 동작은 아직 없음 |
| `TB_MDM_TERM_CAND`·`TB_MDM_TERM_CAND_SRC` | 탭 ② 용어 대상과 걸린 기존 컬럼. `HINT`(mdm V25) = 사람 힌트, `MANUAL_YN`(mdm V26) = 사람이 넣은 대상, `CAND_STAT = 'SPLIT'`(mdm V26) = 나눔 |
| `TB_MDM_LGC_COL` 등록 대상 칸 | `REG_TGT_YN`·`REG_TGT_AT`·`REG_TGT_BY`(mdm V24), 사람 지정 이름 `REG_LOGICAL`·`REG_PHYS`(mdm V27). 사람 지정 이름은 바로 맵핑하거나 대상에서 빼면 비움 |
| `TB_MDM_TBL_MAP`·`TB_MDM_COL_MAP_RULE`·`TB_MDM_MIG_RUN` | 사용하지 않음(맵핑·이관 단계) |

## 런타임

1. 화면 → BFF(`/api/mdm/oasis/lgcColMng/{action}`) → OASIS BPMN → `lgcColMngService`. 캐시는 없습니다.
2. 엑셀은 브라우저가 읽습니다(shared `importExcel`). 서버는 xlsx 를 읽지 않습니다.
3. 다듬기·분해는 화면이 `done` 까지 반복 호출합니다. `done` 이 아닌데 처리 0건이면 화면이 오류로 멈춥니다(`helpers.ts` `runUntilDone` :212).
4. [멈춤]은 다음 호출 전에 멈춥니다. 이미 끝난 호출은 커밋되어 있습니다.
5. 다듬기는 화면이 `restart` 를 보내지 않아 이미 다듬은 행을 다시 다듬지 않습니다. 다듬기 규칙을 바꾼 뒤 전체를 다시 다듬으려면 `clean` 을 `restart = true` 로 호출해야 합니다(`markCleanRestart` :311). 화면에는 이 단추가 없습니다.
6. 분해는 화면 첫 호출이 늘 `restart = true` 라 누를 때마다 `NEW`·`TERM_WAIT`·`SPLIT` 전체를 다시 분해합니다. 용어 사전은 호출마다 다시 읽습니다.
7. 다듬기·분해에는 동시 실행을 막는 잠금이 없습니다. 여러 사람이 동시에 실행하지 않도록 운영으로 맞춥니다.

## 용어 대상 유추 LLM 설정

탭 ② 내용 유추는 mdm 이 LLM 을 직접 호출합니다(`common/llm/MdmLlmConfig`). 값은 서버 환경 변수로 넣습니다. 키 값은 저장소에 넣지 않습니다.

| 설정(`mdm.llm.*`) | 환경 변수 | 내용 |
|---|---|---|
| `enabled` · `base-url` · `model` · `api-key` | `MDM_LLM_ENABLED` · `MDM_LLM_BASE_URL` · `MDM_LLM_MODEL` · `MDM_LLM_API_KEY` | 기본 모델. 없으면 `AI_PANEL_*` 값을 사용 |
| `timeout-sec` · `max-tokens` · `batch-size` | `MDM_LLM_TIMEOUT_SEC` · `MDM_LLM_MAX_TOKENS` · `MDM_LLM_BATCH_SIZE` | 모든 모델에 같이 적용 |
| `concurrency` | `MDM_LLM_CONCURRENCY` | 동시에 호출하는 묶음 수. 기본 1, 최대 20. 호출 제한·과부하(HTTP 429·503·529)는 3초·10초·30초 뒤 다시 호출하고, 그래도 안 되면 실패로 기록합니다(`LgcInferService` `complete`) |
| `thinking-param` · `thinking-style` | `MDM_LLM_THINKING_PARAM` · `MDM_LLM_THINKING_STYLE` | 생각 끔 칸. 없으면 `AI_PANEL_*` |
| `model-choices` | `MDM_LLM_MODEL_CHOICES` | 화면에서 고를 다른 모델 이름, 쉼표 목록. 기본 모델과 같은 주소·키로 호출 |
| `profiles[n].id` · `label` · `base-url` · `model` · `api-key` · `thinking-param` · `thinking-style` | `MDM_LLM_PROFILES_0_ID` · `MDM_LLM_PROFILES_0_LABEL` · `MDM_LLM_PROFILES_0_BASE_URL` · `MDM_LLM_PROFILES_0_MODEL` · `MDM_LLM_PROFILES_0_API_KEY` · `MDM_LLM_PROFILES_0_THINKING_PARAM` · `MDM_LLM_PROFILES_0_THINKING_STYLE` | 다른 주소의 모델(예: 사내 모델). 두 번째는 `_1_`. 생각 칸이 비면 기본 값 |

- 화면 「모델」 목록 순서는 기본 모델, `model-choices`, `profiles` 입니다. 기본 모델과 같은 이름, 겹친 ID 는 뺍니다. `id`·`base-url`·`model` 이 빈 `profiles` 항목은 건너뜁니다.
- 모델 ID 는 기본 모델·`model-choices` 는 모델 이름, `profiles` 는 `id` 입니다.
- `model-choices` 는 기본 `base-url` 로 호출합니다. 그 주소가 받지 않는 모델 이름을 넣으면 유추가 실패합니다(`INFER_ERR`).
- 화면에는 ID, 이름, 모델 이름만 보냅니다. 주소와 키는 보내지 않습니다(`MdmLlmModels.Choice`).
- 모델마다 호출 부품은 처음 고를 때 만들고 다시 사용합니다. 설정을 바꾸면 mdm 을 다시 켜야 합니다.
- 목록에 없는 모델 ID 로 `inferStart` 를 호출하면 `MDM021`, 상세 코드 `LLM_MODEL_UNKNOWN` 입니다.
- 실제로 호출한 모델은 `TB_MDM_TERM_CAND.AI_JSON` 의 `model` 에 남습니다.

## 용어 대상 목록 한 쪽 행 수

- `candSearch.pageSize` 는 기본 200, 최대 2,000 입니다. 넘으면 `MDM021` 입니다(`LgcTermCandService.MAX_PAGE_SIZE`).
- 화면은 공용 `Pagination` 의 「페이지당」(`CAND_PAGE_SIZE_OPTIONS` = 100·200·500·1000·2000)으로 고릅니다. 고른 값은 화면 안에서만 기억하고, 바꾸면 지금 조건으로 1쪽부터 다시 조회합니다(`CandTab.tsx` `onPageSizeChange`).

## 용어 대상 사람 힌트·사전 찾기

| 동작 | 입력 | 출력 | 규칙 |
|---|---|---|---|
| `candHint` | `candIds[]` 또는 `candId`, `hint` | `changed`·`skipped`·`hint` | 앞뒤 빈칸을 떼고, 비면 지웁니다. 1,000자 넘으면 `MDM021`. `CAND_STAT` 가 `NEW`·`INFERRED`·`CONFIRMED`·`HOLD` 인 행만 바꾸고 상태는 그대로입니다(`LgcTermCandStore.saveHint`) |
| `inferStart` | 기존 입력 + `hint` | 기존 출력 + `hinted` | `hint` 가 있으면 고른 대상 중 `NEW`·`INFERRED` 행에 저장한 후 줄에 넣습니다. `all` 과 같이 주면 `MDM021`. 비면 저장한 힌트를 그대로 사용합니다 |
| `termLookup` | `keyword`, `limit`(기본 20, 최대 50) | `rows[]`(`termId`·`termName`·`engAbbr`·`engName`) | `TB_MDM_TERM` 의 용어명·약어·영문명·별칭·동의어를 대소문자 무시 부분 일치로 찾습니다. `%`·`_` 는 글자 그대로입니다. 검색어가 비면 빈 목록 |

- `inferStart` 의 힌트 저장은 따로 커밋합니다(`LgcInferService` `hintTx`, `REQUIRES_NEW`). 유추 실행기 스레드는 동작 트랜잭션의 커밋 전 값을 읽지 못하기 때문입니다.
- 유추 입력 JSON 에 `hint` 칸이 들어갑니다(있을 때만, `LgcInferPrompt.user`). 시스템 지시는 힌트를 다른 근거보다 앞세우되, 자료로만 다루고 출력 모양·역할을 바꾸는 글은 따르지 않게 합니다.
- 그 유추에 넣은 힌트는 `AI_JSON.hint` 에 남습니다. 지금 저장한 힌트는 `candView.cand.hint` 입니다. 둘이 다르면 힌트를 고친 후 다시 유추하지 않은 것입니다.
- `candView.sourceGroups` = 근거 표 묶음(기존 컬럼명·설명마다 `tables[{owner, tableName}]`·`srcSys[]`·`rowCnt`, 제외 행 뺌, 걸린 행 2,000개까지 읽어 기존 컬럼명 순 200묶음까지, 넘으면 행 많은 묶음만, `LgcTermCandStore.sourceGroups`). 묶음마다 `wordAt`(설명 안 낱말 자리)·`hintAt`(그 행 낱말 단서 조각 순번, `_` 로 나눈 빈 아닌 조각 0부터)·`hintKind`를 붙입니다(`LgcTermCandService.withClues`).

## 옛 약어 단서·주변 말

| 값 | 어디 | 계산(`LgcCandClues`) |
|---|---|---|
| `abbrHints[]` `{abbr, rows, samples[], kind}` | `candView` | 행마다 낱말 자리 조각(`LgcCandClues.clue`, 아래 자리 맞춤)을 행 수로 셉니다. `ALIGNED`·`MATCHES_TERM` 을 한 무리로 행 수 많은 순(같으면 먼저 나온 순) 5개, 예 기존 컬럼명 3개. 둘 다 없을 때만 `LEFTOVER` |
| `abbrHint`·`abbrHintRows`·`abbrHintKind` | `candSearch` 행 | 위 단서 첫째와 행 수·종류. 화면은 `MATCHES_TERM` 에 ✓, `LEFTOVER` 에 ? 를 붙입니다 |
| `sourceGroups[].hintAt`·`hintKind` | `candView` | 그 행 낱말 단서 조각 순번과 종류. 화면 근거 표가 이 자리만 강조합니다 |
| `wordContext` | `candSearch` 행·`candView` | 낱말 토큰과 바로 앞·뒤 토큰(숫자만 뺌)을 이은 설명 글 중 행 수가 가장 많은 것. 낱말 토큰은 `TB_MDM_TERM_CAND_SRC.SEQ`, 0 이면 표기가 같은 첫 토큰 |
| `sourceGroups[].wordAt` | `candView` | 설명 안 낱말 자리 `[시작, 끝)`. 분해 토큰 표기를 설명에서 앞부터 차례로 찾은 자리, 없으면 처음 나온 자리(대소문자 무시) |

- 단서 종류(`LgcCandClues.HintKind`): `ALIGNED` = 낱말 자리에 맞춘 조각, `MATCHES_TERM` = 낱말이 이미 용어이고 그 자리 조각이 그 약어와 같음, `LEFTOVER` = 자리를 못 맞춘 남은 조각.
- LLM 유추 입력도 같은 함수를 호출합니다(`LgcInferJdbcStore.abbrHints` → `LgcCandClues.abbrHints`). `ALIGNED`·`MATCHES_TERM` 은 `abbrHints`, `LEFTOVER` 는 `abbrHintsUncertain`(있을 때만)에 넣습니다. 시스템 지시가 `abbrHintsUncertain` 은 다른 낱말 약어일 수 있어 `examples` 로 자리를 확인한 뒤에만 쓰라고 합니다. `sameAbbrTerms` 는 `abbrHints` 로만 찾습니다. 유추 입력의 낱말 토큰은 `TB_MDM_TERM_CAND_SRC.SEQ` 로 찾습니다.
- 화면 쪽 입력: 대상마다 제외 행을 뺀 걸린 행을 (기존 컬럼명, 설명)으로 묶어 행 많은 순 200묶음까지(`LgcTermCandService.CLUE_GROUP_LIMIT`). 유추 입력은 걸린 행 앞 30행(`LGC_COL_ID` 순, 제외 행 포함)이라 행이 많은 낱말은 단서 순서가 다를 수 있습니다.
- `candSearch` 는 그 쪽 대상만 500개씩 한 번에 조회합니다(`LgcTermCandStore.clueRows`). `SPLIT_JSON`(CLOB)은 `JSON_TABLE`·`LISTAGG` 로 토큰 칸만 풀어 짧은 글로 받습니다. 로컬 L_MAIN(대상 1,790개, 묶음 1만 1천여 개) 전체 계산 SQL 이 0.2초 안팎입니다(2026-12-22).
- 유추 입력에 `examples`(설명·컬럼명 쌍마다 사용 테이블 `tables` 3개까지, 예 5개까지, `LgcInferJdbcStore.examples`)가 들어갑니다.
- `candView` 의 `ai`·`fix` 에 대표 용어가 있으면 `repTermName`(「발주 (PORD)」)을 붙입니다. 화면은 KURE 밖에서 고른 대표 용어를 이 이름으로 보입니다.
- 화면 「사전 찾기」는 입력 0.3초 후 `termLookup` 을 호출합니다(`CandDetail.tsx`, `TERM_LOOKUP_DEBOUNCE_MS`). 용어 관리 `termMng.search` 는 OBJECT 권한이 달라 쓰지 않습니다.

## 옛 약어 단서 자리 맞춤

`LgcCandClues.clue`(2026-12-22)가 행마다 낱말 자리 조각을 찾습니다.

1. 고정점 — 아는 토큰(`SPLIT_JSON` 의 `termId` 있음)의 약어가 조각과 같으면(여러 조각 약어는 이어진 조각, 끝 조각은 숫자가 더 붙어도 됨: `CD2` ~ `CD`), 모르는 토큰 표기가 조각과 같으면(`TOP`·`L2`), 숫자 토큰이 숫자만인 조각과 같으면 고정점입니다. 아는 약어와 조각이 글자 순서로 닮으면(첫 글자 같음, 짧은 쪽이 긴 쪽 글자 순서 안에 듦: `SMPL` ~ `SAMPLE`, `THCK` ~ `THK`) 약한 고정점입니다.
2. 순서를 지키는 고정점 묶음 중 점수(같음 10, 낱말 토큰 +1, 닮음 5, 토큰 없는 틈에 조각이 남으면 틈마다 -1)가 가장 큰 것을 고릅니다. 같으면 뒤 고정점을 고릅니다(「종류구분」 의 `TP` 는 구분).
3. 낱말 토큰이 고정점이면 아는 토큰(분해가 아는 약어 또는 등록 약어)은 `MATCHES_TERM`, 표기로 맞은 모르는 토큰은 `ALIGNED` 입니다.
4. 아니면 낱말이 든 틈의 토큰·조각을 봅니다. 숫자 토큰과 숫자만인 조각은 빼고, 조각 끝 숫자가 설명의 숫자 토큰과 같으면 뗍니다(`SPD1` → `SPD`). 틈에 아는 토큰이 없으면: 모르는 토큰 1개 → 조각 전부를 `_` 로 이어 한 단서(`TOP_HUE`), 모르는 토큰 수 = 조각 수 → 차례로 하나씩. 아는 토큰이 있으면: 모르는 토큰 1개·조각 1개 → 그 토큰(`COIL_SLV_WGT`), 전체 토큰 수 = 조각 수 → 차례로 하나씩. 그 밖은 `LEFTOVER`.
   - 틈이 컬럼명 끝까지면 먼저 끝 조각부터 빼는 조각이 있습니다. 다른 사전 용어의 약어이고, 그 용어가 설명 토큰에 없고 낱말 자신도 아닌 조각입니다(`LgcCandClues.abbrOwners`·`elided`). 설명이 끝말(분류어)을 빠뜨린 것으로 봅니다. 예: 「주간실행계획고정」 `EXE_CFM_YN` → `YN`(여부)·`CFM`(확정)을 빼서 고정 단서가 아닙니다. 뺀 조각만 남으면 그 조각이 `LEFTOVER` 입니다.
5. 낱말이 이어진 토큰 여럿으로 나뉘었으면(나눈 대상, 「분위기압력」 → 분위기·압력) 토큰마다 1-4로 맞춰 잇습니다(`runClue`). 모두 맞고 조각이 이어지면 `ALIGNED`(「전체분위기압력」 `ALL_ATM_PRS` → `ATM_PRS`), 하나라도 못 맞추면 6.
6. 낱말 토큰을 못 찾으면 옛 계산(아는 약어를 한 번씩 뺀 남은 조각, `leftoverParts`)이 `LEFTOVER` 입니다.

- 등록 약어(`wordAbbr`): `candView` 는 대상 `TERM_ID` 의 약어, 없으면 사전이 낱말을 푸는 용어(표면형, 영문 낱말은 약어·영문명)의 약어. `candSearch` 는 대상 `termId` 로 사전에서 찾고, 없으면 같은 방법입니다. 저장된 분해가 등록 전 것이어도 `MATCHES_TERM` 을 알 수 있습니다.
- `clueRows` 토큰 글에 `numeric` 칸을 넣습니다(`JSON_TABLE ... NUM VARCHAR2(5) PATH '$.numeric'`, 토큰마다 `seq US surface US 아는약어 US numeric`).

## 붙여 쓴 낱말 나누기

| 동작·시점 | 하는 일 |
|---|---|
| 모으기(`LgcCandCollector.link`) | `SPLIT_JSON` 의 `UNKNOWN` 덩어리를 `ColumnNameComposer.chunkPieces` 로 다시 자릅니다(사전 최장 일치, 추가 낱말 = 사람이 넣은 열린 대상, 한 글자 묶기 I3b, 영문자만은 통째로). 덮지 못한 숫자 아닌 조각만 대상으로 모읍니다. 덮인 조각이 없으면 덩어리 그대로입니다(`LgcCandRules.uncoveredWords`). `SPLIT_JSON` 은 바꾸지 않습니다 |
| 빈 대상 정리(`LgcTermCandStore.deleteOrphans`) | `candCollect` 의 `done` 호출, `split` 의 마지막 묶음, 나눔 되돌리기 뒤. 걸린 행이 없고 `NEW`·`MANUAL_YN = 'N'`·`AI_JSON`·`FIX_JSON`·`HINT`·`MEMO`·`INFER_ERR` 가 모두 빈 대상만 지웁니다. 결과 `orphansRemoved` |
| `candSplit` | `{candId, parts[], dryRun}`. 이은 글자 ≠ 낱말(빈칸·대소문자 무시)이거나 조각 1개면 `MDM021`. 등록 전 상태(`NEW`·`INFERRED`·`CONFIRMED`·`HOLD`)만. 덩어리 → `SPLIT`·`FIX_JSON = {action: SPLIT, parts, prevFix, at}`. 사전에 없는 조각은 대상을 만들고 `MANUAL_YN = 'Y'`, 덩어리에 걸린 행에 잇습니다. 걸린 행을 다시 분해합니다 |
| 분해 규칙(`LgcCandRules.applySplits`) | `split`·`editClean`·다시 분해가 `SPLIT` 대상의 `parts` 로 빈칸 덩어리를 조각으로 바꾼 뒤(숫자 조각은 앞 조각에 붙임) 반려 낱말을 뺍니다. 메모리에서만 바꾸고 `CLEAN_CMT` 는 그대로입니다 |
| `candRelease`(나눔) | `FIX_JSON` 을 `prevFix` 로, 상태를 그 전 상태로 돌리고 걸린 행을 다시 분해한 뒤 빈 대상을 정리합니다 |

- `SPLIT` 은 열린 상태(`OPEN_IN`)가 아닙니다. 다시 이을 때 연결을 지우지 않고, 유추·확인 저장·힌트·보류·반려·[별칭으로 등록] 대상이 아닙니다.
- `candView.suggestParts` = 제안 조각(나눔이면 나눈 조각). `dryRun` 은 조각마다 `kind`(`NUMBER`·`TERM`·`CAND`·`NEW`)를 돌려줍니다.
- `candSplit` 은 확인 저장 권한이라 담당자도 부릅니다. 걸린 행을 다시 분해하므로 기존 컬럼 행을 씁니다. 되돌리기 `candRelease` 는 편집(표준 관리자)입니다.

## 확인함 대상 = 등록 전 용어

`LgcTermCandStore.confirmedPeers`(2026-12-22)는 확인함 대상의 확정 값을 `LgcCandRules.Peer` 로 읽습니다. 확인함 대상을 등록한 용어처럼 다룹니다.

- KURE: `candView.kure` 에 `LgcTokenSimilarity.scorePeers` 결과를 섞어 점수 순 10개(`KURE_TOP`, 화면은 5줄 높이). LLM 유추 입력은 5개(`LgcInferJdbcStore.KURE_TOP`). 대표가 될 대상만(`Peer.repCapable` = 새 용어·합성어 + 용어명), 입력은 `TermWriter.buildEncodingInput(용어명, 영문명)`. 벡터는 입력 글로 메모리에 둡니다(5,000 넘으면 비움). 행은 `termId` = null, `candId`·`provisional`·`word`. 기존 컬럼 탭 `tokenSim`·LLM 유추 입력에는 넣지 않습니다(유추 값 `repTermId` 가 대상을 가리킬 수 없음).
- 대표: 확정 값 `repCandId`(별칭·동의어, `repTermId` 가 없을 때만, `normalizeFix`). `candAliasQuick {candId, repCandId}` 는 사전을 바꾸지 않고 `{action: ALIAS, termName, repCandId, quick}` 로 `saveFix`(확인함)한 뒤 `wordRows` 를 다시 분해합니다. `candAliasCancel` 은 확인함·`quick`·`repCandId` 면 `clearFixToOpen`(유추 값 있으면 유추됨, 없으면 유추 전).
- 분해: `manualOpenWords` 가 `repCandId` 를 그 대상 확정 약어로(등록 끝이면 그 용어 약어, `repCandAbbr`) 풉니다. `wordRows` 는 대표로 둔 대상(`dependents`)의 행도 더합니다. 저장·보류·되돌리기·반려가 함께 다시 분해합니다.
- `candView` 의 `fix.repCandName`(「소둔 (ANN)」)·`repCandStat`.
- 참고 사전(`TB_MDM_TERM_REF`) 단어도 KURE 로 비교하되 KURE 비슷한 용어와 섞지 않습니다. `candView.refKure`(`refKure`, 점수 상위 10개 `{refId, srcName, category, termName, engName, abbr, score}`)로 따로 돌려주고 화면은 「참고 용어집」 표(5행 높이, 스크롤)에 그립니다. 글자가 같은 항목 목록(`candView.refs`, `refsMatching` — 단어·유의어·약어)은 서버에 남아 있지만 화면은 그리지 않습니다.
- 행 끝 [채우기]는 화면만 바꿉니다(서버 호출 없음, `CandHelpers.refFillDraft`). 단어 → 용어명, 약어(대문자) → 약어, 영문명 → 영문명. 조치가 `NEW_TERM`·`COMPOUND` 가 아니면 `NEW_TERM`. 잠김(등록 끝·나눔·작업 중)이나 `save` 권한 없음이면 비활성. 저장은 [확인 저장].
- 유니업 용어집(`TermsInfoList`) 머리 글자: `Standard word` → 단어, `Full name` → 영문명(「Required」 는 버림), `Identifier` → 약어, `System` → 구분(`CATEGORY`). `LgcCandRules.REF_HEADERS`. 벡터는 `LgcTokenSimilarity.scoreRefs` 가 입력 글로 메모리에 두고, 없는 단어는 데몬 스레드 하나(`lgc-ref-kure-warm`)가 뒤에서 채웁니다. 그동안은 준비된 단어만 비교하고 `refKureReady`·`refKureTotal` 로 알립니다. 서버를 다시 켜면 다시 채웁니다(1,500단어 기준 몇십 초).

### 등록 순서·겹침 검사

- `candRegister` 는 별칭·동의어를 뒤로 보냅니다(`registerOrder`). 대표 용어는 `repTermIdOf` 로 정합니다: `repTermId` → `repCandId`(또는 용어명이 같은 확인함 대상)의 `TERM_ID`(등록 끝 아니면 `MDM021` 「대표 대상 … 먼저 등록하세요」) → 용어명이 같은 사전 용어.
- 검사(`LgcCandRules.checks(…, peers)`, 경고)에 겹침 표시 `dup` = true 를 붙인 것: `NAME_DUP`(용어명·의미 번호 = 사전 또는 확인함 대상), `ABBR_DICT`(약어 = 사전), `ABBR_PEER`(약어 = 확인함 새 용어·합성어). 자기 자신·자기 용어(`ownTermId`)는 뺍니다.
- `ABBR_CAND`(열린 대상 유추·확정 약어)는 상대가 확인함이면 `ABBR_PEER` 로 넘기고 `dup` 이 아닙니다. `ENG_NAME`·`ALIAS_CLASH`·`SYNONYM_CLASH` 도 확인함 대상과 비교합니다(경고만).
- `registerOne` 은 `dupBlocked` 면 `DupBlocked` 를 던지고 결과 행 `code` = `DUP`. 요청 `force` = true 면 넘깁니다. 화면 결과 창 [겹쳐도 등록 n건]이 `DUP` 행만 `force` 로 다시 부릅니다.
- 저장은 겹쳐도 됩니다(`candSave` 의 `checks` 경고). 사전 저장(`TermMngService.save`)도 이름·의미 번호 중복은 막고(I6) 약어 중복은 경고(I8)입니다.

## 낱말 바꾸기·낱말로 자르기·긴 용어명 등록

| 동작 | 하는 일 |
|---|---|
| `candRename` | `{candId, newWords[], dryRun}`. 검사는 `LgcCandRules.renameWords`(「/」 로 나눔, 지금 낱말과 같음·숫자만·`{N}`·200자 넘음·걸린 설명에 없음·지금 낱말을 품거나 겹치는 말 없음 → `MDM021`). 사전 낱말은 건너뛰고, 나머지는 `ensureCands` + `MANUAL_YN = 'Y'`. `LgcCandCollector.moveToWords` 가 새 낱말이 든 걸린 행만 다시 분해·다시 잇습니다. 옛 대상 처리·값 옮기기는 아래 「낱말 바꾸기 값 옮기기」를 보세요. 결과 `created`·`linked`·`resplit`·`oldRemoved`·`oldLeft`·`candIds`. `dryRun` 은 쓰지 않고 `problem`·`parts`·`chunks`(최대 30) |
| `wordCut` | `{word, dryRun}`. 빈칸을 뗀 낱말, 빈 값·숫자만·`{N}`·200자 넘음 → `MDM021`. 사전 용어면(`TermDictionary.candidates`, 영문자만이면 `byLatinWord`) 대상을 만들지 않습니다(`term` = true). 아니면 `ensureCands` + `MANUAL_YN = 'Y'`. 대상 행 = `INSTR(UPPER(CLEAN_CMT), UPPER(word)) > 0` 이고 `PROC_STAT IN ('NEW','TERM_WAIT','SPLIT')`(`LgcTermCandStore.wordCutRowIds`). `collector.resplit` 뒤 `deleteOrphans`. 결과 `rows`·`resplit`·`newCands`·`orphansRemoved`·`created`·`candId`·`sample`(설명 20개, `before`·`after` 토큰·`afterPhys`) |
| `candRegister`(긴 용어명) | 새 용어·합성어이고 용어명이 낱말보다 길며 낱말을 품으면(`LgcCandRules.wordInLongerTerm`, 빈칸·대소문자 무시) 낱말을 별칭·동의어로 넣지 않습니다. `moveToWords(용어명 + 넣은 별칭·동의어)` 로 그 행만 다시 분해합니다. 남은 행이 있으면 `resetToNew`(`PREV_STAT` 남김, `CAND_STAT = NEW`, `FIX_JSON`·`AI_JSON`·`HINT`·`INFER_ERR`·`TERM_ID` 비움), 없으면 `REGISTERED`. 결과 행 `stat`·`wordLeft`·`wordInTerm` |

- 검사 `WORD_IN_TERM`(경고)은 `candSave`·`candView`·`candSearch` 의 `checkCodes` 에 붙습니다.
- 유추 프롬프트(`LgcInferPrompt`)에 「뜻이 여럿인 낱말」 안내가 있습니다. 긴 말을 용어명으로 내지 말고 `reason` 에 「낱말 바꾸기 제안: 재 → 재처리」를 쓰게 합니다.
- 두 동작 모두 확인 저장 권한이라 담당자도 부릅니다(서버 역할 검사 없음). 기존 컬럼 행을 다시 분해합니다.
- 덩어리 조각 자르기는 배포 뒤 [용어 대조 실행]으로 `split` `restart` 를 한 번 돌려야 이미 분해한 행에 반영됩니다.

### 낱말 찾기

- `candSearch {keyword}`(`LgcTermCandStore.where`, 2026-12-22): `WORD`, `AI_JSON`·`FIX_JSON` 의 `termName`·`engAbbr`·`engName`, `OLD_ABBR` 를 대문자 LIKE.
- 등록 판정(`candSearch.keywordInfo`, `LgcTermCandService.keywordInfo`, 2026-12-22): 찾은 낱말을 새로 등록해야 하는지 함께 반환합니다. `TERM`(`LgcTermCandStore.sameTerms`: 용어명·약어·별칭·동의어가 같음) → `CAND`(`findByWord`) → `COVERED`(사전 최장 일치로 모두 잘림) → `NEW` 순서입니다. 검색어가 없으면 null 입니다.
- 등록 용어 행(`candSearch.terms`, 2026-12-23): 검색어가 든 등록 용어를 `termLookup` 과 같은 조건으로 20건까지 함께 반환합니다. 상태 조건이 없거나 `REGISTERED` 인 첫 쪽만입니다. 용어 관리 상세와 같은 항목을 함께 싣습니다(`withTermDetail`). 화면은 `candId` = 용어 ID 의 음수인 수정 불가 행으로 목록 맨 위에 붙이고(`CandHelpers.ts` `termListRows`), 누르면 읽기 전용 상세를 표시합니다(`TermReadPane.tsx`). 같은 이름의 용어로 등록 끝난 대상이 보이면 뺍니다. `totalCount`·`counts` 에는 넣지 않습니다.
- 찾기 글이 `[A-Z0-9]{1,30}`(대소문자 무시)이면 목록 「옛 약어」 계산 값도 찾습니다. `store.hintCands` 가 걸린 기존 컬럼명에 그 조각이 있는 대상을 모으고, `LgcTermCandService.hintMatched` 가 옛 약어 첫째를 계산해 그 조각이 든 대상만 남깁니다. 조각 전체가 같아야 합니다(`WH` 는 `WHS` 에 안 맞음). 사람 옛 약어가 있으면 그 값만 비교합니다.

### KURE 같은 말·구분·링크

- `candView.kure` 는 `LgcTermCandService.withSame` 이 `store.sameTerms(word)`(용어명·약어 같음, 별칭·동의어 JSON 배열에 `"낱말"` 그대로) 를 맨 위에 둡니다. 점수 상위에 있으면 그 행을 올리고, 없으면 점수 없이 넣습니다. `sameBy` = NAME·ABBR·ALIAS·SYNONYM, `reason` = 같은 용어명·같은 약어·별칭·동의어.
- 화면 「구분」: `provisional` 또는 `termId` 없음 = 등록 대상, 그 밖 = 등록. 등록 용어명은 `openMdmPage("dma/termMng", {keyword, termId})`. 용어 관리(`termMng/page.tsx`)는 `useMdmPageParams` 로 받아 그 검색어로 조회하고 그 용어를 고릅니다.

### 옛 약어 직접 정하기

- `candHint {candIds, target: "oldAbbr", oldAbbr}`(`LgcTermCandService.candHint`·`oldAbbrOf`, 2026-12-22). 권한은 힌트와 같습니다. 대문자로 바꾸고 `[A-Z0-9_]{1,60}` 밖이면 `MDM021`. 빈 값은 지웁니다.
- 저장: `TB_MDM_TERM_CAND.OLD_ABBR`(mdm V28), `LgcTermCandStore.saveOldAbbr` — 등록 전(OPEN) 상태만.
- 목록(`candSearch`): `OLD_ABBR` 가 있으면 `abbrHint` = 그 값, `abbrHintKind` = `MANUAL`, `abbrHintRows` = null. 상세(`candView.cand.oldAbbr`).
- 유추 입력(`LgcInferJdbcStore.withManual`): 사람 약어를 `abbrHints` 첫째에 두고 `abbrHintsUncertain` 은 비웁니다.
- 낱말 바꾸기 값 옮기기(`carryFrom`)도 `OLD_ABBR` 를 옮깁니다(옛 값 우선).
- 끝말 조각 빼기(`LgcCandClues.elided`)는 낱말이 주인 용어명으로 시작·끝나면 빼지 않습니다(「개수」 ⊃ 「수」 → `CNT` 유지).

### 재분해·직접 맞추기

- 재분해: `split {candIds}`(2026-12-23, 표준 관리자). 대상에 걸린 행(`LgcCandCollector.evidenceRows`)만 지금 용어 사전으로 다시 분해합니다. 이 호출은 빈 대상을 정리하지 않습니다(보던 대상 유지).
- 조치를 정한 유추: `inferStart` 의 `fixAction` 은 `COMPOUND` 만 허용합니다(`all` 과 함께 주면 `MDM021`). 서버가 `LgcCandRules.compoundParts` 로 낱말을 사전 용어·확인함 대상으로 나누고, LLM 답은 `LgcInferCheck.forceCompound` 로 합성어로 바꿉니다. `AI_JSON.fixAction` 에 기록합니다.
- 확인함 구성 용어: 검사 `PARTS` 를 통과합니다. `candRegister` 는 새 용어 → 합성어 → 별칭·동의어 순서로 등록합니다(`registerOrder`).
- 유추 전 재분해: `inferStart` 는 대상에 걸린 행을 먼저 다시 분해합니다(`LgcTermCandService.inferStart`). 걸린 행이 없어진 낱말은 줄에 넣지 않고 `cleared` 로 반환합니다.
- 직접 맞추기 저장: `candHint {candId, target: "align", lgcColIds[], align: [{surface, at[]}], sameRows}`. 응답 `{changed, resplit, newCands, left}`. 권한은 힌트와 같습니다(담당자 가능).
- `at` = 기존 컬럼명을 `_` 로 나눈 빈 아닌 조각 순번(0부터). `align` 이 빈 목록이면 직접 맞춤을 삭제합니다. `sameRows` 면 컬럼명·다듬은 설명이 같은 행 모두에 저장합니다.
- 검사(`LgcAlign.problem`, `MDM021`): 낱말을 이은 글 ≠ 다듬은 설명(빈칸 제외), 없는 조각 순번, 두 낱말에 겹친 조각, 4,000바이트 초과.
- 저장 위치: `TB_MDM_LGC_COL.MANUAL_ALIGN`(mdm V30, JSON `[{"s":"무늬","at":[0]}]`). 다듬은 설명이 바뀌어 이은 글이 달라지면 값은 남지만 사용하지 않습니다.
- 분해: 직접 맞춘 행은 나눈 낱말마다 따로 용어를 대조하고 결과를 잇습니다(`LgcColMngService.composeRow`, `LgcSplitResult.join`). 같은 설명이라도 맞춤이 다르면 따로 분해합니다.
- 단서: 직접 맞춘 행은 자리 맞춤을 계산하지 않고 저장한 조각을 사용합니다(`LgcCandClues.manualClue`, 종류 `MANUAL`). `candView.abbrHints`·유추 약어 단서에서 맨 앞입니다. 대상에 저장한 `OLD_ABBR` 가 있으면 그 값이 더 앞입니다.
- 화면 처음 값: `candView.sourceGroups[].parts`(`LgcCandClues.alignParts`)·`aligned`·`tables[].lgcColId`. 화면 부품은 `CandAlign.tsx`, 나누기·잇기·넣기 규칙은 `CandHelpers.ts` 의 `align*` 함수입니다.

### 합치기 취소

- `wordCut {word, undo: true, dryRun}`(`LgcTermCandService.wordUncut`, 2026-12-22). 권한은 `wordCut` 과 같습니다(확인 저장, 담당자도).
- 대상이 없거나 `MANUAL_YN = 'N'`(분해가 모은 낱말)이면 `MDM021`. 상태가 `EDITABLE`(유추 전·유추됨·확인함·보류) 밖이면 `MDM021`. 단 나눔(`SPLIT`)은 허용합니다(2026-12-22).
- 나눔이면: 미리 보기·실행 모두 `splitRules()` 에서 이 낱말 규칙을 뺍니다. 실행 때 `restoreFixOfSplit`(prevFix) → `restorePrev`(SPLIT → 이전 상태)를 먼저 하고, 끝에 나눔 조각 대상 중 `NEW`·`FIX_JSON` 없음·걸린 행 0 인 것을 `deleteCand` 합니다.
- 미리 보기는 `collector.manualWords()` 에서 낱말을 뺀 분해를 `sample.after` 로 보입니다.
- 실행: `unmarkManual` → 낱말이 든 행(`wordCutRowIds`) + 걸린 행(`linkedRowIds`) 다시 분해 → `deleteOrphans` → 걸린 행이 없으면 `deleteCand`. 결과 `resplit`·`newCands`·`orphansRemoved`·`removed`.
- `candView.cand.manual` 이 true 일 때만 화면에 [합치기 취소]가 보입니다.

### 낱말 바꾸기 값 옮기기

2026-12-22 부터 `candRename` 이 옛 대상 값을 새 낱말 대상으로 옮깁니다(「용자」 → 사용자).

- `LgcCandRules.carryPlan` 이 옮길 새 대상을 정합니다. 사전에 없는 새 낱말 중 옛 낱말을 품은 말 하나, 없으면 하나뿐인 새 낱말입니다.
- 옮기지 않는 까닭: 값 없음 `NO_VALUES`, 새 낱말이 모두 사전에 있음 `NO_TARGET`, 하나로 못 정함 `AMBIGUOUS`, 유추 값·확정 값이 나누기 조치 `SPLIT`.
- `LgcTermCandStore.carryFrom` 이 한 UPDATE 로 `AI_JSON`·`FIX_JSON`·`HINT`·`MEMO`(옛 값 우선, 없으면 새 값)·`CAND_STAT`·`PREV_STAT`(옛 상태가 INFERRED·CONFIRMED·HOLD 일 때)를 씁니다.
- 새 대상에 `AI_JSON`·`FIX_JSON` 이 있거나 열린 상태가 아니면 0행이고 `newKept` = true 입니다. 옛 값은 옛 대상에 남습니다.
- 옛 대상에 걸린 행이 0 이면: 옮겼을 때 `deleteCarried`(열린 상태·걸린 행 없음), 아니면 `deleteIfUntouched`(열린 상태·`MANUAL_YN = 'N'`·`FIX_JSON`·`HINT`·`MEMO` 없음). 다른 대상 삭제처럼 감사 기록 없는 DELETE 입니다.
- 걸린 행이 남으면(일부 바꾸기) `carryFrom` 이 복사만 하고 옛 대상은 그대로 둡니다.
- 결과에 `carried`·`carriedTo`·`carriedFields`·`newKept`·`carryNote`(`LgcCandRules.carryNote`)를 더합니다.
- `dryRun` 에 `carry`·`carryTo`·`carryFields`·`newKept`·`oldLeft`(`LgcCandCollector.rowsWithWords` 로 셈)·`oldRemove`·`carryNote` 를 더합니다.
- 조각 막기: `LgcCandRules.registerLists` 는 한글 낱말이 용어명·확정 값 별칭·동의어의 일부면 넣지 않고 `SurfaceLists.warnings` 에 안내를 둡니다. `candRegister` 결과 행 `wordFragment` 로 나갑니다. 영문 낱말(ANN 처럼 옛 약어)은 그대로 넣습니다.

## 용어 대상 삭제

- `candDelete {candIds[]}` → `{deleted[{candId, word}], skipped[{candId, word, reason}], deletedCount, skippedCount}`(`LgcTermCandService.candDelete`). 표준 관리자만(`requireStdAdmin`, mcm V60).
- 판정은 `LgcCandRules.deleteBlock(stat, activeLinks)`: `REGISTERED` → 「등록 끝」, `SPLIT` → 「나눔」, 걸린 행 > 0 → 「걸린 행 n」. 없는 대상은 「없음」.
- 걸린 행은 `LgcTermCandStore.activeLinkCount` 로 셉니다. 제외(`EXCLUDED`) 행은 빼므로 목록 `srcRowCnt` 와 같습니다.
- `LgcTermCandStore.deleteCand` 가 제외 행에 걸린 `TB_MDM_TERM_CAND_SRC` 를 먼저 지우고 `TB_MDM_TERM_CAND` 를 지웁니다. 두 DELETE 모두 같은 조건을 다시 걸어, 그 사이 상태가 바뀌면 0행이고 「지우지 못함(상태가 바뀜)」으로 건너뜁니다.
- 대상을 가리키는 표는 `TB_MDM_TERM_CAND_SRC`(FK) 하나입니다. 빈 대상 정리(`deleteOrphans`)처럼 감사 기록 없는 DELETE 입니다.
- 화면: 상세 [삭제]는 `canDeleteCand`(걸린 행 0·등록 끝·나눔 아님)일 때만 누를 수 있습니다. 목록 [선택 삭제 n]은 체크한 대상을 모두 보내고 서버 판정을 따릅니다.

## LLM 나누기 제안

- 유추 입력에 `pieces`(사전 최장 일치 조각)를 싣습니다. 사전 용어 조각이 있을 때만입니다(`LgcInferJdbcStore.pieces`).
- 답 `parts` 는 조각 경계만 씁니다. 이은 글자 ≠ 낱말이면 비우고 `SPLIT_MISMATCH`(`LgcInferCheck.split`). `AI_JSON.parts`(글자)·`partNotes`(모델이 본 용어, 참고).
- `candView.suggestParts` 는 유추 조각을 먼저 씁니다.
- 확정 값 `{action: SPLIT, parts}` 는 `candSave` 가 이은 글자를 검사합니다. `candRegister` 는 `candSplit` 과 같은 `doSplit` 을 부릅니다(결과 `stat` = `SPLIT`). 검사 `SPLIT_PARTS`(BLOCK).

## 설명 띄어쓰기 제안

- `cleanSuggest {text, modelId?, retry?}` → `{status, text, suggestion, error, model, modelId}`(`LgcCleanSuggestService`).
- 동작은 사전 단서만 읽고 작업을 넣은 뒤 돌아옵니다. LLM 호출은 전용 실행기 스레드(`mdm-lgc-clean-suggest`, 2개)에서 하므로 DB 연결을 쥐지 않습니다.
- 결과는 메모리에 30분(500개) 둡니다. 서버를 다시 켜면 사라집니다. 같은 글·모델로 다시 부르면 진행·결과, `retry` 면 실패를 버리고 다시 넣습니다.
- 제안에서 빈칸을 뺀 글 ≠ 원래 글이면 `FAILED`. LLM 설정이 없으면 `MDM021`(`LLM_DISABLED`).
- 권한은 조회(mcm V59). 저장(`editClean`)은 편집입니다.

## 처음 값과 권한

| 파일 | 하는 일 |
|---|---|
| mdm Flyway `V23__legacy_column_migration.sql` | 테이블 8개(이번 단계는 `LGC_LOAD`·`LGC_COL` 사용) |
| mcm-core Flyway `V53__mdm_legacy_column_screen.sql` | OBJECT `lgcColMng`, 메뉴 leaf(컬럼 사전 다음), 역할 퍼미션 2줄. 이미 채운 DB 용 |
| `MdmMenuSeeder` `seedMdmLgcColMngMenu` | 새 DB 기동 시 같은 값을 넣음 |
| `ObjPermCatalog` · `scripts/perm/obj-perm.generated.json` · `scripts/perm/rest-supplement.json` | 버튼 권한 목록(지금 49개) |
| mdm Flyway `V25__term_cand_hint.sql` | `TB_MDM_TERM_CAND.HINT` 추가 |
| mcm-core Flyway `V56__mdm_legacy_column_hint_lookup.sql` | `candHint`(확인 저장, 담당자도)·`termLookup`(조회)을 OBJECT 와 역할 퍼미션에 더합니다. 관리자가 고친 값이면 `candSave` 가 있는 역할에 `candHint`, `candSearch` 가 있는 역할에 `termLookup` 을 뒤에 붙입니다 |
| mdm Flyway `V26__term_cand_split.sql` | `CAND_STAT` CHECK 에 `SPLIT` 추가, `MANUAL_YN VARCHAR2(1) DEFAULT 'N'` 추가 |
| mdm Flyway `V27__legacy_column_reg_name.sql` | `TB_MDM_LGC_COL.REG_LOGICAL VARCHAR2(200 CHAR)`·`REG_PHYS VARCHAR2(50 CHAR)` 추가, 컬럼 순서 재배치 |
| mcm-core Flyway `V57__mdm_legacy_column_cand_split.sql` | `candSplit`(확인 저장, 담당자도)을 OBJECT 와 역할 퍼미션에 더합니다. 관리자가 고친 값이면 `candSave` 가 있는 역할에 붙입니다 |
| mcm-core Flyway `V59__mdm_legacy_column_clean_suggest.sql` | `cleanSuggest`(조회, 담당자도)를 OBJECT(카탈로그 48개)와 역할 퍼미션에 더합니다. 관리자가 고친 값이면 `candSearch` 가 있는 역할에 붙입니다 |
| mcm-core Flyway `V58__mdm_legacy_column_cand_rename.sql` | `candRename`·`wordCut`(확인 저장, 담당자도)을 OBJECT(카탈로그 47개)와 역할 퍼미션에 더합니다. 관리자가 고친 값이면 `candSave` 가 있는 역할에 붙입니다 |
| mcm-core Flyway `V60__mdm_legacy_column_cand_delete.sql` | `candDelete`(편집, 표준 관리자)를 OBJECT(카탈로그 49개)와 역할 퍼미션에 더합니다. 관리자가 고친 값이면 `candReject` 가 있는 역할에 붙입니다 |

| 역할 | 이 탭에서 할 수 있는 일 |
|---|---|
| 표준 관리자 `MDM_STD_ADMIN` | 전부 |
| 담당자 `MDM_STEWARD` | `search`·`tables`·`view`(조회만) |

- 쓰기 8개 동작은 OBJECT 권한과 별도로 서버가 표준 관리자 역할을 다시 확인합니다(`MdmStdAdminGuard.requireStdAdmin`).
- V53 은 역할의 `lgcColMng` 퍼미션 행이 없을 때만 넣어, 관리자가 고친 값을 덮지 않습니다.
- 버튼 권한 31개 중 BPMN 분기가 있는 것은 11개입니다. 나머지 20개(`cand*`·`map*`·`infer*`·`boundaryStart` 등)는 역할에 부여되어 있지만 서버 분기가 없습니다.

## 장애 대응

### 볼 순서

1. 쓰기 단추가 비활성 → 사용자 역할의 `lgcColMng` 버튼 권한 확인.
2. 단추는 되는데 거절 → 서버 표준 관리자 역할(`MDM016`) 확인.
3. 올리기 중간에 멈춤 → 앞 묶음은 이미 커밋되었고 그 회차는 `LOADING` 으로 남습니다. 다시 올리면 새 회차가 만들어집니다. 남은 `LOADING` 회차는 자동 정리하지 않습니다.
4. 숫자가 맞지 않음 → `TB_MDM_LGC_LOAD` 의 마지막 회차 건수와 `PROC_STAT` 별 행 수 비교.
5. 분해 결과가 예상과 다름 → 상세 「용어 분해」 칩과 `SPLIT_JSON` 의 `status`·`via` 확인, 용어 사전 확인 뒤 [용어 대조 실행].

### 거절 문구

| 문구 | 원인 | 할 일 |
|---|---|---|
| `표준 관리자 역할이 있어야 할 수 있습니다`(`MDM016`) | 쓰기 동작에 표준 관리자 역할 없음 | 역할 부여 |
| `엑셀 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME 이 있어야 합니다.` | 필수 머리 없음 | 파일 수정 |
| `한 번에 5000행까지 올릴 수 있습니다: n` | 화면 밖에서 큰 묶음 호출 | 묶음 크기 줄이기 |
| `적재 회차를 찾을 수 없습니다: n` · `이미 끝난 적재 회차입니다: n` | 잘못된 `loadId` 로 이어 보냄 | 처음부터 다시 올리기 |
| `상태 조건이 올바르지 않습니다: …` · `필터는 ALL·DESC_DIFF·TYPE_DIFF·EXCL_CAND 중 하나입니다: …` | 화면 밖 호출의 잘못된 값 | 값 확인 |
| `대상 기존 컬럼을 고르세요` | `ids`·`columnNames` 가 비어 있음 | 행을 체크한 뒤 실행 |
| `COLUMN_NAME 을 주세요` | `tables`·`view` 에 컬럼명 없음 | 화면 밖 호출 확인 |
| `서버가 더 처리하지 않습니다(…)` | 처리 0건인데 `done` 아님 | 다시 실행. 계속되면 대상 조건(`CLEAN_PENDING`·`SPLIT_PENDING`)과 데이터 확인 |

## 확인 필요

- 「분해 결과」 `검토 전 용어 포함`(`WITH_CAND`)은 `SPLIT_JSON` 토큰의 `candId != null` 로 거릅니다(`LgcColReader.java` `filter` :73). 이번 단계는 `candId` 를 늘 null 로 저장하므로(`LgcSplitResult.java` :46) 결과가 늘 0건입니다.
- 보류·제외는 현재 상태를 확인하지 않습니다(`LgcColWriter.java` `hold` :598, `exclude` :609). 맵핑 단계 뒤에는 `NAMED` 행도 보류·제외할 수 있고, 되돌리면 `SPLIT`·`TERM_WAIT` 로 돌아갑니다(`release` :620). 맵핑 연결과의 관계는 정해지지 않았습니다.
- 확인 창 문구 `이미 이름이 확정된 컬럼입니다. 다시 분해하면 연결이 풀립니다.`(`LegacyTab.tsx` :635)와 달리 `applySplitToRow`(`LgcColWriter.java` :568)는 `PROC_STAT` 만 바꾸고 `TB_MDM_COL_MAP_RULE` 은 건드리지 않습니다.
- 버튼 권한 31개 중 20개는 BPMN 분기가 없습니다(`V53__mdm_legacy_column_screen.sql` :32-34, `lgcColMng.bpmn` :21-37).
- 설계서 §7.2 의 「큰 덩어리 먼저」·「용어 대상도 최장 일치」·용어 대상 자동 등록은 아직 구현되지 않았습니다. `split` 은 `ColumnNameComposer.forward` 를 그대로 호출하고 `newCands` 는 0 입니다(`LgcColMngService.java` `split` :374-411).

- 「기존 컬럼」 탭 「맵핑」 조회조건(`mapStat`)은 `search` 요청 DTO(`LgcColSearchRequest`)에 없어 서버가 무시합니다. 목록 「맵핑」 칸의 가안·확정은 `search` 행에 맵핑 상태가 없어 묶음 상태(`RULED`·`MIGRATED` → 확정)로 추정합니다.
- `candAdd`(용어 대상으로)는 화면만 호출하고, 이 커밋 시점에는 BPMN 분기와 버튼 권한 목록(`scripts/perm/obj-perm.generated.json`)에 없습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dma/lgcColMng/page.tsx` | 탭·위 단추·머리 줄. 탭 ②·③ 단추는 비활성 |
| 화면 | `…/lgcColMng/LegacyTab.tsx` | 탭 ① 조회조건·목록·관련 테이블·올리기·배치 반복·보류 창 |
| 화면 | `…/lgcColMng/LegacyDetail.tsx` | 상세·다듬은 설명 수정·분해 칩 |
| 화면 | `…/lgcColMng/CandTab.tsx` · `MapTab.tsx` | 탭 ②·③ 배치만 |
| 화면 | `…/lgcColMng/api.ts` · `helpers.ts` · `types.ts` | 호출, 머리 검사·반복 호출·문구, 상태 이름 |
| 서비스 흐름 | `src/backend/mdm/api/src/main/resources/services/dma/lgcColMng.bpmn` | action 분기 11개 |
| 서비스 | `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dma/lgcColMng/service/LgcColMngService.java` | 동작 진입 |
| 서비스 | `…/lgcColMng/service/LgcColWriter.java` · `LgcColReader.java` | JDBC 쓰기·읽기 |
| 규칙 | `…/lgcColMng/service/LgcColRules.java` · `LgcUploadRows.java` · `LgcSplitResult.java` | 상태 순서·원천 시스템·타입 읽기, 행 정리, 분해 JSON |
| 규칙 | `…/dma/naming/legacy/LegacyDescCleaner.java` | 설명 다듬기 |
| 요청 | `…/lgcColMng/dto/LgcCol*Request.java` | 동작별 입력 |
| 데이터 | `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle/V23__legacy_column_migration.sql` | 테이블 8개 |
| 권한 | `src/backend/mcm-core/src/main/resources/db/migration/oracle/mcmapuser/V53__mdm_legacy_column_screen.sql` · `MdmMenuSeeder.java` · `ObjPermCatalog.java` | OBJECT·메뉴·역할 퍼미션 |
| 시험 | `…/lgcColMng/service/LgcColMngServiceTest.java` · `LgcColRulesTest.java` · `LgcUploadRowsTest.java` · `LegacyDescCleanerTest.java` · `LgcColMngOasisHttpTest.java` | 서버 규칙 |
| 시험 | `src/frontend/m-mdm/tests/dma/lgcColMng/*.test.ts` | 화면 도우미·호출·화면 |
