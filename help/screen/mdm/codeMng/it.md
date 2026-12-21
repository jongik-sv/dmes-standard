---
이름: 마스터 코드 관리 처리 흐름·버전 규칙
설명: 마스터 코드 등록, 헤더 저장, 버전 수명 주기와 삭제·폐기 규칙을 설명합니다
찾는 말: [마스터 코드 등록 규칙, 계층 칸 수 줄이기, 코드 삭제 거절, 폐기, 새 버전, 복원, 확정 취소, 선점, 해제, MDM006, MDM007, MDM011, MDM013, codeEdit 권한, CodeEditService]
---

# 마스터 코드 관리 IT 담당자 안내

마스터 코드 화면의 등록·헤더 저장·버전 관리 규칙과 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭을 참고하세요.

## 시스템 개요

- 마스터 코드의 헤더(이름·설명·계층 칸 수·모듈·추가 컬럼 라벨)와 버전 목록을 관리합니다. 코드값은 코드 편집 화면(`codeItemEdit`)이 담당합니다.
- 한 화면이 서비스 두 개를 호출합니다. 목록·등록은 `codeMng`, 오른쪽 상세의 모든 조회·저장은 `codeEdit` 입니다.
- 버전 상태 변경은 공통 버전 서비스가 처리합니다. 코드 쪽은 그 전에 담당자 가드를 추가로 적용합니다.

| 항목 | 내용 |
|---|---|
| 화면 | 마스터 코드 · `mdm:dmc/codeMng` |
| OASIS 서비스 | `/api/mdm/oasis/codeMng/{action}` · `/api/mdm/oasis/codeEdit/{action}` |
| 동작(codeMng) | `search` · `reg` |
| 동작(codeEdit) | `search`(→`searchCodes`) · `view` · `save`(→`saveHeader`) · `execute`(→`deprecate`) · `reg`(→`createVersion`) · `restore`(→`restoreVersion`) · `delete`(target 없음·CODE·CONFIRM) · `lock`(→`acquire`) · `unlock`(→`release`) · `handover` |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dmc/codeMng.bpmn` · `codeEdit.bpmn` |
| 서비스 빈 | `codeMngService` → `dmc/codeMng/service/CodeMngService.java` · `codeEditService` → `dmc/codeEdit/service/CodeEditService.java` |
| 하위 서비스 | `dmc/codeEdit/service/CodeVersionService.java`(새 버전·복원) · `common/mastercode/MasterCodeRegistrar.java`(등록) |
| 주 테이블 | `TB_MDM_CODE` · `TB_MDM_CODE_VER`(저장) |
| 함께 사용하는 테이블 | `TB_MDM_CODE_CATE`(BASE 생성·복원) · `TB_MDM_CODE_ITEM` · `TB_MDM_CODE_CATE_ITEM`(복원, 코드 삭제) · `TB_MDM_CODE_RECV`(삭제 거절 판단) |
| 트랜잭션 | `@Transactional` 없음. OASIS 프로세스가 action 단위로 트랜잭션을 시작합니다. 공통 서비스의 `TransactionTemplate` 은 그 트랜잭션에 합류합니다(`CodeEditService.java:65`, `CodeVersionService.java:53`) |
| 줄 번호 기준 | `d0f569e59` |

- 자바 경로 앞부분은 `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/` 입니다.

## 업무 목적

- 업무 화면 콤보·검증이 사용하는 코드 묶음(마스터 코드)을 MDM 원천으로 등록합니다. EXTERNAL 원천은 조회만 합니다.
- 코드마다 미적용 버전을 하나만 두고, 소유자만 수정할 수 있게 합니다.
- 버전 확정은 버전 확정 화면(`codeConfirm`)이, 코드값 편집은 코드 편집 화면이 담당합니다. 이 화면의 [확정]·[코드 편집]은 그 화면을 열기만 합니다.

### 버전 수명 주기(룰·코드 공통)

```text
새 버전(DRAFT, 만든 사람이 소유자) → 편집(소유자만) → 확정(RELEASED, APPLY_FROM 부터 적용)
                                     ↘ 삭제(소유자)        ↘ 확정 취소(APPLY_FROM 전, 소유자) → DRAFT
미적용 버전 = DRAFT·REQUESTED·APPROVED 또는 APPLY_FROM > 지금인 RELEASED. 코드마다 한 개만 둡니다.
```

- 코드 행·카테고리는 `FROM_VER`-`TO_VER` 선분으로 저장합니다. 새 버전은 행을 복사하지 않고, 열린 선분(`TO_VER` 9999)을 그대로 이어서 사용합니다.

| 상황 | 작업 | 다음 화면 |
|---|---|---|
| 새 코드 | [코드 등록] → v1.000 DRAFT + BASE 카테고리 | 코드 편집 |
| 확정한 코드 수정 | [새 버전] | 코드 편집 |
| 옛 확정 내용으로 되돌리기 | 새 버전에서 복원 원본 선택 | 코드 편집 |
| 확정 전에 잘못 만든 코드 | [삭제](확정 이력 없음) | - |
| 사용하지 않는 코드 | [폐기] | - |

## 핵심 규칙

### 누가 무엇을 하나

| 일 | 역할 | 소유자 | 추가 조건 | 담당 메서드 |
|---|---|---|---|---|
| 등록 | 담당자 | - | ID 가 코드·마스터 데이터 모두에 없음 | `CodeMngService.register` |
| 헤더 저장 | 담당자 | - | MDM 원천, 미적용 2개 미만, auditVer 같음 | `saveHeader` |
| 새 버전·복원 | 담당자 | - | MDM 원천, 폐기 아님, 미적용 0개 | `createVersion`·`restoreVersion` |
| DRAFT 삭제 | 담당자 | 소유자 | 마지막 DRAFT 를 컬럼이 참조하면 거절 | `deleteDraft` |
| 확정 취소 | 담당자 | 소유자 | RELEASED, APPLY_FROM > 지금 | `cancelConfirm` |
| 선점 | 담당자 | 비어 있어야 함 | 미적용 2개 미만 | `acquire` |
| 해제 | 확인 안 함 | 소유자 | 미적용 2개 미만 | `release` |
| 넘기기 | 담당자 | 소유자 | 받는 사람이 담당자, 미적용 2개 미만 | `handover` |
| 폐기 | 담당자 | - | 폐기 아님, 미적용 0개, auditVer 같음 | `deprecate` |
| 코드 삭제 | 담당자 | 남의 DRAFT 없음 | 확정 이력 없음, 참조 없음 | `deleteCode` |

- 담당자 = `MDM_STEWARD` 역할(`MdmStewardGuard`). 해제만 역할을 확인하지 않습니다. 역할을 잃은 소유자도 자기 잠금을 해제할 수 있게 하기 위해서입니다.
- 룰과 다른 점: 헤더 저장은 미적용 버전 소유자가 아니어도 담당자이면 됩니다. DRAFT 삭제·확정 취소·넘기기에는 담당자 가드가 추가됩니다.

### 버전 번호·복원

```text
major = floor(max) + 1,  minor = max + 0.001(소수부 999 면 불가)
max   = 상태와 무관하게 그 코드의 모든 버전(CANCELLED·DRAFT 포함) 최대값
복원 원본 = RELEASED 이고 새 번호보다 작은 버전
```

- 새 번호가 1.000 이면 같은 트랜잭션에서 BASE 카테고리를 만듭니다.

### 헤더 규칙

- ID: 1-50자, 영문 대문자로 시작, 대문자·숫자·`_` 만, 점·콤마·공백 금지. 마스터 데이터 ID 와도 중복되면 안 됩니다(`MDM011`).
- 이름 1-100자, 설명 4000바이트 이하, 추가 컬럼 라벨 10개 각 100자 이하.
- 계층 칸 수 0-5(DB CHECK 도 같음).
- 계층 칸 수를 줄일 때, 현재 적용 버전 이후 열린 코드 행의 뒤 칸에 값이 있으면 거절합니다.

## 처리 흐름

오른쪽 상세 저장(`codeEdit`)의 공통 흐름입니다.

```mermaid
flowchart TD
  A["쓰기 요청<br/>codeEdit/{action}"] --> P1["P-01 담당자·코드·원천 MDM"]
  P1 --> S{"action"}
  S -->|save| P2["P-02 헤더 저장"]
  S -->|reg·restore| P3["P-03 새 버전·복원"]
  S -->|delete·lock·unlock·handover| P4["P-04 DRAFT·소유권"]
  S -->|execute| P5["P-05 폐기"]
  S -->|delete CODE| P6["P-06 코드 삭제"]
  P2 --> R["buildView 로 상세를 다시 만들어 응답"]
  P3 --> R
  P4 --> R
  P5 --> R
  P1 -. 거절 .-> X["BusinessException<br/>OASIS 트랜잭션 롤백"]
```

## 로직 상세

- 줄 번호는 `d0f569e59` 기준입니다. 「소스」에 줄 번호만 있으면 `CodeEditService.java` 의 줄입니다.

### 등록·헤더 P-00-P-02

<details open>
<summary>**P-00** 마스터 코드 등록(codeMng reg)</summary>

- **입력**: ID·이름·설명·계층 칸 수(비우면 0)·모듈(콤마로 연결, 비우면 NULL)
- **처리**: 담당자 가드 → ID·이름·설명 형식 → 계층 칸 수 0-5 → 원천은 비우거나 MDM → 모듈 정리(`MasterCodeModules.normalize`) → 코드·마스터 데이터 ID 중복 확인 → `TB_MDM_CODE`(CREATED) + `TB_MDM_CODE_VER`(1.000 MAJOR DRAFT, 소유자 = 요청 사용자) + BASE 카테고리를 한 action 에서 저장합니다
- **출력**: ID·ver·rowVersion·ownerId
- **예외**: `마스터 코드 ID 는 영문 대문자로 시작하고 …` · `이름은 1~100자여야 합니다` · `계층 칸 수는 0~5 이어야 합니다` · `마스터 코드·마스터 데이터에 같은 ID 가 있습니다`(MDM011) · MDM013
- **소스**: `CodeMngService.register` :106 · `MasterCodeRegistrar.register` :55 · `common/support/MaruHeaderRules.java` `requireValidId` :51
</details>

<details>
<summary>**P-01** 쓰기 공통 머리</summary>

- **입력**: `maruCodeId`
- **처리**: 담당자 가드 → 코드 조회 → 원천 MDM 확인. 해제(`release`)는 이 머리를 사용하지 않고 미적용 2개 여부만 확인합니다
- **예외**: MDM013 · `마스터 코드가 없습니다` · `원천이 MDM 이 아닌 마스터 코드는 이 화면에서 고칠 수 없습니다`
- **소스**: `requireWritable` :485 · `releaseTarget` :435
</details>

<details>
<summary>**P-02** 헤더 저장(codeEdit save)</summary>

- **입력**: 이름·설명·계층 칸 수·모듈·라벨 10개·`auditVer`. 모듈이 null 이면 현재 값 유지, 빈 글자면 삭제
- **처리**: 미적용 2개 이상이면 거절 → auditVer 비교 → 형식 검사 → 계층 칸 수를 줄이면 사용 중인 칸 최대값 확인 → 모듈 정리 → 엔티티 저장 → 계산 상태가 INUSE 면 저장값도 INUSE → 메타 캐시 기록
- **예외**: `MDM007` · `MDM001`(auditVer) · `LVL<n> 에 값이 있는 코드가 있어 계층 칸 수를 <m> 로 줄일 수 없습니다` · `라벨 attrNN 은 100자 이내여야 합니다` · `모듈 코드는 영문 대문자·숫자·_ 1~10자여야 합니다: …`
- **소스**: `saveHeader` :147 · `MaruHeaderRules.labels` :110 · `requireAuditVer` :133 · `CodeVersionService.markInUseIfApplied` :162
</details>

### 버전 P-03-P-04

<details>
<summary>**P-03** 새 버전·복원(codeEdit reg·restore)</summary>

- **입력**: `verKind`(MAJOR·MINOR), 복원은 `sourceVer`
- **처리**:
  1. 폐기 아님 → 버전 종류 해석
  2. 공통 훅 한 트랜잭션: 미적용 가드(MDM006) → 번호 → 버전 행 저장(1.000 이면 BASE 생성) → 적용된 RELEASED 가 있으면 코드 INUSE 승격
  3. 복원: 버전 행 저장 전에 원본이 RELEASED 이고 새 번호보다 작은지 확인합니다. 저장 뒤 원본 선분으로 채웁니다(`RESTORED_FROM` 기록)
- **예외**: `폐기된 마스터 코드는 새 버전을 만들 수 없습니다` · `미적용 버전이 있어 새 버전을 만들 수 없습니다`(MDM006) · `복원 원본은 확정(RELEASED)된 버전이어야 합니다` · `minor 를 더 올릴 수 없습니다. major 를 올리십시오`
- **소스**: `createVersion` :228 · `restoreVersion` :236 · `CodeVersionService.create` :85 · `restore` :97 · `writeRestored` :113 · `insertDraft` :125
</details>

<details>
<summary>**P-04** DRAFT 삭제·확정 취소·선점·해제·넘기기</summary>

- **입력**: ver·rowVersion(없으면 MDM001), 넘기기는 `newOwnerId`
- **처리**:
  1. 삭제(target 없음): 담당자 → 마지막 DRAFT 를 컬럼이 참조하면 거절 → 공통 삭제(소유자·row_version·DRAFT, 삭제 훅)
  2. 확정 취소(target CONFIRM): 담당자 → 공통 취소(소유자·RELEASED·미래 적용, 직전 구간 다시 열기)
  3. 선점·넘기기: 담당자 → 미적용 2개 미만 → 공통 소유권 서비스. 해제는 담당자 가드 없이 미적용 2개 미만만
- **예외**: MDM003 · MDM004 · MDM005 · MDM007 · `MDM025` 이미 적용된 버전 · `확정 대기 코드를 컬럼이 가리키고 있어 마지막 작성 중 버전을 지울 수 없습니다(…)`
- **소스**: `delete` :254 · `cancelConfirm` :274 · `deleteDraft` :372 · `requireNotLastPendingRef` :385 · `acquire` :400 · `release` :415 · `handover` :422 · `DefaultVersionStateService` `deleteDraft` :132 · `cancelConfirm` :147
</details>

### 폐기·삭제 P-05-P-06

<details>
<summary>**P-05** 폐기(codeEdit execute)</summary>

- **입력**: `maruCodeId`·`auditVer`
- **처리**: 이미 폐기면 거절 → 미적용 2개면 MDM007, 1개면 거절 → auditVer 비교 → `STATUS = DEPRECATED` → 메타 캐시 기록
- **예외**: `이미 폐기된 마스터 코드입니다` · `미적용 버전이 있어 폐기할 수 없습니다`
- **비고**: 버전·코드 행·카테고리는 삭제하지 않습니다. 과거 기준일 판정은 계속 동작합니다
- **보호 코드**: `PROTECT_YN = 'Y'` 이면 맨 먼저 `보호 코드라 폐기할 수 없습니다`(MDM009)로 거절합니다. 화면의 `flags.canDeprecate` 도 false 입니다
- **소스**: `deprecate` :200
</details>

<details>
<summary>**P-06** 마스터 코드 삭제(codeEdit delete, target CODE)</summary>

- **입력**: `maruCodeId`·`auditVer`
- **처리**:
  0. 보호 코드(`PROTECT_YN = 'Y'`)면 `보호 코드라 삭제할 수 없습니다`(MDM009)로 거절합니다
  1. 확정 이력 없음 = RELEASED·CANCELLED 버전이 없고 `RELEASED_AT` 이 남은 버전도 없음. 확정 취소한 DRAFT 도 이력으로 간주합니다
  2. 남의 DRAFT 없음 → auditVer → 컬럼·룰 변수 참조 없음 → 수신 이력(`TB_MDM_CODE_RECV`) 없음 → MASTER 식 참조 없음
  3. 모두 통과하면 자식 표 → `TB_MDM_CODE` 순으로 삭제하고 메타 캐시를 기록합니다
- **출력**: `{deleted: "CODE", maruCodeId}`
- **예외**: `확정(RELEASED)된 적이 있는 마스터 코드는 삭제할 수 없습니다. 폐기하세요` · `… 을(를) <사용자> 이(가) 편집 중이라 삭제할 수 없습니다` · `이 마스터 코드를 참조하는 컬럼·룰 변수가 있어 …` · `수신 이력(TB_MDM_CODE_RECV)이 있는 …` · `… MASTER 식으로 참조하는 곳이 있어 …`(앞 5건만 표시)
- **소스**: `deleteCode` :290 · `neverReleased` :344 · `common/mastercode/MasterCodeRemoval.java`(자식 표에 `TB_MDM_CODE_FIXED` 포함)
</details>

## 조회 동작

| 서비스·action | 메서드 | 조회 대상 | 작업 |
|---|---|---|---|
| `codeMng` `search` | `CodeMngService.search` :61 | CODE·CODE_VER | ID·이름 부분 일치. 계산 상태로 「상태」, `PROTECT_YN` 으로 「보호 여부」, `MODULE_CDS` 로 「모듈」 조건을 거릅니다. 현재 적용 버전·미적용 버전·미적용 수 |
| `codeEdit` `view` | `view` :135 · `buildView` :502 | CODE·CODE_VER | 헤더, 버전 목록, 복원 원본 목록(RELEASED), `flags` |
| `codeEdit` `search` | `searchCodes` :116 | CODE | 코드 선택 목록 |

- `flags`: `editable` = MDM 원천 && 담당자. `canNewMajor`·`canNewMinor` = 미적용 0개 && 폐기 아님 && MDM. `cancelConfirmable` = RELEASED && 미래 적용 && 소유자 = 나 && 미적용 1개.
- 화면 버튼: `buttons.ts` `versionButtons` :46 + `canDoButton(rbac, "codeEdit", action)`(`page.tsx` :454). 등록만 `canDoButton(rbac, "codeMng", "reg")` :451.

## 데이터

### TB_MDM_CODE 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 사용처 |
|---|---|---|---|
| `MARU_CODE_ID` PK | 마스터 코드 ID | 50 | 등록 때만. 화면 maxLength 50 |
| `MARU_CODE_NAME` | 이름 | 4000바이트 | 서버·화면 100자 |
| `STATUS` | 상태 | 20 | CREATED·INUSE·DEPRECATED(계산) |
| `SOURCE_KIND`·`SOURCE_SYSTEM` | 원천 | 20 · 20 | MDM 이면 시스템 NULL(CHECK) |
| `DESCRIPTION` | 설명 | 4000바이트 | 서버 4000바이트 검사 |
| `ATTR01_NAME`-`ATTR10_NAME` | 추가 컬럼 라벨 | 4000바이트 | 서버·화면 100자. 라벨 없는 칸에 값 금지(코드 편집) |
| `LVL_CNT` | 계층 칸 수 | NUMBER(10), CHECK 0-5 | 코드 행 LVL1-LVL5 사용 범위(계산) |
| `CODE_LEN` | - | NUMBER(10) | 코드 값 길이(V14 추가). 등록 화면은 전송하지 않음 |
| `PROTECT_YN` | 「보호」 배지 | 1, CHECK Y·N, 기본 N | 보호 코드(V16). 엔티티는 `updatable = false` — Flyway 파일로만 바꿈 |
| `MODULE_CDS` | 모듈 | 100 | 사용 모듈 코드(V21). 여러 개면 콤마로 연결(예: `MCM,MPP`). 목록 조회용 참조 값이며 권한·삭제 검사에 사용하지 않음 |
| `VER` | - | NUMBER(19) | 감사 카운터 = 헤더 낙관적 잠금(auditVer) |

- 모듈 값은 마스터 코드 `MODULE` 의 코드입니다. 서버는 글자 모양과 길이만 검사하고, `MODULE` 에 있는 코드인지는 확인하지 않습니다.
- 「모듈」 조건은 코드 전체로 비교합니다(`MasterCodeModules.contains`). V21 은 MCM 이 사용하는 코드 9개에 `MCM` 을 지정합니다.
- `TB_MDM_CODE_VER` 은 룰 버전 표와 같은 구조이고, `RESTORED_FROM`(복원 원본)이 추가로 있습니다.
- `TB_MDM_CODE_FIXED`(V16): 고정 값. PK `(MARU_CODE_ID, CODE)`, FK → `TB_MDM_CODE`. 코드 행(`TB_MDM_CODE_ITEM`)은 바뀔 때마다 구간 행이 닫히고 새로 열리므로 행 칸이 아닌 자식 표에 둡니다. V16 이 `WIDGET_CTG`(COMMON·PROD·QUAL·LOGI)·`USRQ_CTG`(SAMPLE)를 보호 코드로 지정합니다.
- 근거: `V1__baseline.sql`(TB_MDM_CODE, TB_MDM_CODE_VER), `V14__master_code_as_enum.sql`(CODE_LEN), `V16__protect_master_code.sql`(PROTECT_YN, TB_MDM_CODE_FIXED), `V21__master_code_modules.sql`(MODULE_CDS), `entity/MdmCode.java`. Flyway 위치는 `src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle`.

## 장애 대응

### 버튼이 눌리지 않을 때

1. 오른쪽 상세 버튼은 `codeEdit` OBJECT 의 허용 값·퍼미션으로 판정합니다. `codeMng` 퍼미션만 있으면 등록·조회만 할 수 있습니다.
2. `MDM_STEWARD` 역할이 있는지 확인하세요(`flags.editable`).
3. 원천이 MDM 인지 확인하세요.
4. 미적용 버전이 2개이면 DRAFT 삭제만 할 수 있습니다.
5. 보호 코드(`flags.protectedCode`)는 [삭제]·[폐기]를 그리지 않고, 확정 버전이 하나뿐이면 그 버전의 `cancelConfirmable` 이 false 입니다.

### 거절 문구

| 문구 | 원인 | 조치 |
|---|---|---|
| `마스터 코드·마스터 데이터에 같은 ID 가 있습니다` | 마스터 데이터에 같은 ID | 다른 ID |
| `미적용 버전이 있어 새 버전을 만들 수 없습니다` | 미적용 버전 있음 | 이어서 수정하거나 확정·삭제 |
| `미적용 버전이 2개입니다. 하나를 삭제하세요` | 데이터 이상(미적용 둘) | DRAFT 하나 삭제 |
| `LVL<n> 에 값이 있는 코드가 있어 …` | 계층 칸 줄이기 | 코드 행 뒤 칸을 먼저 비움 |
| `확정(RELEASED)된 적이 있는 …` | 확정 이력 있음 | 폐기 |
| `확정 대기 코드를 컬럼이 가리키고 있어 …` | 컬럼이 이 코드를 연결 | 컬럼의 코드 연결을 먼저 변경 |
| `다른 사용자가 수정했습니다. 다시 불러오세요` | auditVer·row_version 어긋남 | 다시 조회 |
| `… 보호 코드라 삭제할 수 없습니다` · `… 폐기할 수 없습니다` | 보호 코드(MDM009) | 보호를 풀려면 새 Flyway 파일로 `PROTECT_YN` 을 바꿈 |
| `… 보호 코드라 하나뿐인 확정 버전은 확정 취소할 수 없습니다 …` | 취소하면 적용할 확정 버전이 없어짐(`MasterCodeConfirmCancelGuard` :35) | 새 버전으로 수정 |

## 확인 필요

- **넘기기 동작**: 서버(`CodeEditService.java:422`)와 허용 값에 `handover` 가 있습니다. 그러나 공통 버튼 줄이 `HANDOVER_AVAILABLE = false` 로 항상 비활성화합니다(`src/frontend/m-mdm/src/shell/handover.ts:9`, `VersionActionBar.tsx:132`). 현재는 사용하지 않는 동작입니다.
- **허용 값과 BPMN**: `codeEdit` 허용 값에 `confirm` 이 있지만 `codeEdit.bpmn` 에는 `confirm` 분기가 없습니다. 화면은 이 값을 [확정] 이동 버튼의 권한 키로만 사용합니다(`CodeDetail.tsx:303`). 서버 호출이 없는 버튼 전용 권한입니다.
- **헤더 저장 권한 차이**: 룰 헤더 저장은 미적용 버전 소유자만 할 수 있습니다(`RuleHeaderService.java:137`). 코드 헤더 저장은 담당자이면 누구나 할 수 있습니다(`CodeEditService.java:147`). 의도한 차이인지는 문서에 없습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dmc/codeMng/page.tsx` | 목록·상세·버튼 연결 |
| 화면 | `…/codeMng/CodeDetail.tsx` · `buttons.ts` | ① 헤더·② 라벨·③ 버전, 버튼 판정 |
| 화면 | `…/codeMng/CodeRegisterForm.tsx` · `NewVersionModal.tsx` · `HandoverModal.tsx` · `modules.ts` | 등록, 새 버전·복원, 넘기기, 모듈 선택지·이름 |
| 화면 | `…/codeMng/api.ts` · `edit-api.ts` | `codeMng`·`codeEdit` 호출 |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dmc/codeMng.bpmn` · `codeEdit.bpmn` | action 분기 |
| 서비스 | `…/mdm/dmc/codeMng/service/CodeMngService.java` · `dmc/codeEdit/service/CodeEditService.java` · `CodeVersionService.java` | 목록·등록, 상세 쓰기, 새 버전 |
| 공통 | `…/mdm/common/mastercode/MasterCodeRegistrar.java` · `MasterCodeRemoval.java` · `MasterCodeVersionSegments.java` · `MasterCodeModules.java` | 등록, 삭제 참조, BASE·복원 선분, 모듈 값 정리·비교 |
| 버전 공통 | `…/mdm/common/version/DefaultVersionStateService.java` · `DefaultDraftOwnershipService.java` · `VersionRules.java` | 상태 전이, 소유권, 번호 |
| 모델 | `…/mdm/entity/MdmCode.java` · `MdmCodeVer.java` | 테이블 매핑 |
| 시험 | `src/backend/mdm/api/src/test/java/…/dmc/codeEdit/CodeEditHeaderSqliteTest.java` · `CodeEditVersionSqliteTest.java` · `CodeEditDeleteCodeSqliteTest.java` | 헤더·버전·삭제 규칙 |
