---
이름: 공지사항 관리 처리 흐름·저장 규칙
설명: 공지 저장 검증, 게시상태 전이, 게시 대상, 홈 노출 조건과 소스 위치를 설명합니다
찾는 말: [공지 저장 규칙, TB_MCM_NOTICE, TB_MCM_NOTICE_TARGET, 공지번호 채번, 게시상태 전이, 허용되지 않는 상태 전이, HTML 소독, NoticeHtmlSanitizer, noticeBoard, 홈 공지 안 보임, MdmValidator]
---

# 공지사항 관리 IT 담당자 안내

공지사항 관리 화면의 저장 검증, 게시상태 전이, 홈 노출 조건을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 공지사항 관리 · `mcm:lsh/noticeMgmt` · 메뉴 공지관리 |
| OASIS 서비스 | `/api/mcm/oasis/noticeMgmt/{action}` |
| 동작 | `search` · `save` · `changeStatus` · `delete`([삭제] 버튼 키. 서버 호출은 `save`) |
| 함께 호출하는 서비스 | `/api/mcm/oasis/commRoleMng/search`(대상 역할 선택 목록) |
| BPMN | `src/backend/mcm/api/src/main/resources/services/lsh/noticeMgmt.bpmn` |
| 서비스 빈 | `noticeMgmtService` → `src/backend/mcm/lib/src/main/java/com/dongkuk/dmes/mcm/notice/noticeMgmt/service/NoticeMgmtService.java` |
| 주 테이블 | `MCMAPUSER.TB_MCM_NOTICE`(저장) · `TB_MCM_NOTICE_TARGET`(저장, 게시 대상 역할) |
| 조회하는 쪽 | 홈 공지 위젯 `noticeBoard` 서비스(`…/notice/noticeBoard/service/NoticeBoardService.java`) |
| 트랜잭션 | BPMN 한 번 = 트랜잭션 한 번(`SpringTransactionHandler`). 서비스에 `@Transactional` 을 붙이면 OASIS 파라미터 바인딩이 깨집니다 |
| 줄 번호 기준 | `d0f569e59` |

## 업무 목적

- 홈 화면 공지를 작성·게시·게시중지합니다.
- 공지 조회(홈 위젯)는 `noticeBoard` 서비스가 담당합니다. 이 화면은 작성·저장을 담당합니다.
- 게시 대상 역할은 mcm 역할 ID 를 사용합니다. 역할 생성은 역할 관리 화면이 담당합니다.
- As-Is 레거시가 없는 신규 화면입니다. 설계 정본은 `docs/mcm/design/noticeMgmt/noticeMgmt_기능설계서.md` 입니다.

| 상황 | 처리 내용 | 다음 화면 |
|---|---|---|
| 점검·장애 안내 | 게시중 + 게시기간 + 상단 고정으로 저장 | - |
| 특정 역할에만 안내 | 게시 대상 ROLE + 대상 역할 | 역할 관리 |
| 안내 종료 | [게시중지] | - |

## 핵심 규칙

```text
홈 노출 = 게시상태 POSTED
        ∧ (시작일 없음 ∨ 시작일 ≤ 오늘) ∧ (종료일 없음 ∨ 종료일 ≥ 오늘)
        ∧ (대상 ALL ∨ (대상 ROLE ∧ 내 역할 ∈ 대상 역할))
홈 순서 = 상단 고정 → URGENT → 등록 시각 최신 → 공지번호 역순, 최대 50건
공지번호 = NT + yyyyMMdd + 같은 날 마지막 번호 + 1 (4자리)
```

- 홈 조건·순서: `NoticeRepository.findBoard` · `findBoardSummary`. 50건 상한: `NoticeBoardService.MAX_ROWS`.
- 게시상태 전이(`changeStatus`): 작성중 → 게시중, 게시중 → 게시중지, 게시중지 → 게시중. 같은 상태로의 변경은 그대로 통과합니다.
- 게시중인 공지는 삭제할 수 없습니다. 서버가 DB 값을 다시 조회해 판정합니다.
- 본문 형식이 HTML 이면 서버가 소독한 뒤 저장합니다(jsoup `Safelist.relaxed()`, 링크는 http·https·mailto 만). `NoticeHtmlSanitizer`.
- 분류 허용 값은 MDM 마스터코드 `NOTICE_CTG`(mdm V18, 보호 코드)가 정합니다. NORMAL(저장 기본값)·URGENT(홈 순서·관리자 잠금 알림 공지)는 고정 값이라 빠지지 않습니다. MDM 에서 더한 분류도 저장할 수 있습니다.
- 화면의 분류 선택지·이름은 `NOTICE_CTG` 에서 조회합니다(`useNoticeCategories`). 조회에 실패하면 일반·점검·긴급 기본 이름을 표시합니다. 배지 색은 마스터 코드 「배지 색」 속성(`NOTICE_CTG` ATTR01, 값 neutral·warning·danger)을 따릅니다(`noticeCategoryTone` · `useNoticeCategories` 의 `toneOf`, 홈 공지 카드도 같음). 콤보 조회 `/lov/master/NOTICE_CTG` 응답의 `attrs.ATTR01` 을 사용합니다. 값을 받지 못했거나 세 값이 아니면 코드 기본 색(NORMAL 회색·MAINT 주황·URGENT 빨강, 그 밖의 코드는 회색)을 사용합니다.
- 분류·형식·고정·대상 칸이 요청에 없으면 저장된 값을 유지합니다. 칸은 있으나 값이 비어 있으면 기본값(NORMAL·TEXT·N·ALL)을 사용합니다.
- 저장 검증은 모든 행을 검사한 뒤 오류를 모아 한 번에 예외를 발생시킵니다. 오류가 하나라도 있으면 전체를 롤백합니다.

## 처리 흐름

action `save` → `save` :214 입니다. P-01 은 화면, P-02-P-05 는 서버입니다.

```mermaid
flowchart TD
  A["[저장]"] --> P1["P-01 화면 검사<br/>필수·길이·기간·대상·MDM"]
  P1 --> P2["P-02 MDM 저장 검증<br/>TITLE"]
  P2 --> P3["P-03 행 검증<br/>V-001-V-010 · XV-001-XV-002"]
  P3 --> S{"rowStatus"}
  S -->|C| P4["P-04 채번·저장·대상 맞추기"]
  S -->|U| P4
  S -->|D| P5["P-05 삭제<br/>게시중이면 거절"]
  P4 --> R["오류 모음 확인"]
  P5 --> R
  R -->|없음| O["cntMerge · savedIds · 요약 목록"]
  R -. 있음 .-> X["BusinessException<br/>errors 상세 · 전체 롤백"]
```

## 로직 상세

- 「소스」 줄의 줄 번호만 적은 것은 `NoticeMgmtService.java` 의 줄입니다.
- 화면 파일은 `src/frontend/m-mcm/page-components/lsh/noticeMgmt/` 아래입니다.

### 저장 P-01-P-04

<details open>
<summary>**P-01** 화면 검사</summary>

- **입력**: 상세 폼 한 건. 저장은 항상 한 행입니다
- **처리**: 제목 필수·200자, 게시상태 필수, 본문 200,000자, ROLE 이면 역할 1개 이상, 시작일 ≤ 종료일, 게시중이면 기간 시작·종료 필수. 이어서 MDM 컬럼 사전으로 `TITLE` 을 검사합니다
- **출력**: `grids.master.rows` 한 행. 제목은 앞뒤 공백을 제거합니다. 신규 `inserted`, 수정 `updated`
- **예외**: 첫 번째 오류를 경고 창으로 표시하고 중단합니다
- **소스**: `handleSave` page.tsx:355 · `validateNotice` notice-logic.ts:146 · `formToSaveRow` notice-logic.ts:97
</details>

<details>
<summary>**P-02** MDM 저장 검증</summary>

- **입력**: C·U 행. D·미변경 행은 자리만 유지하고 건너뜁니다
- **처리**: `MdmValidator.check` 로 `TITLE` 만 검사합니다. MDM 규칙이 DB 보다 느슨한 칸만 대상에 포함하는 규칙입니다
- **출력**: 값 오류 목록(P-03 오류와 합침). 같은 칸에 P-03 오류가 있으면 MDM 오류는 제외합니다
- **예외**: 검증 불가(MDM_UNAVAILABLE 등)는 즉시 예외를 발생시킵니다. `cactus.mdm.enabled=false` 면 이 단계를 생략합니다
- **소스**: `mdmValueErrors` :294 · `withoutShadowedMdmErrors` :331 · `MDM_COLUMNS` :105
</details>

<details>
<summary>**P-03** 행 검증</summary>

- **입력**: C·U 행
- **처리**: 제목 필수·200자, 본문 200,000자, 게시상태 DRAFT·POSTED·STOPPED, 형식·고정 코드, 분류 `NOTICE_CTG`(새 행·바꾼 행만), 대상 ALL·ROLE, 역할 ID `^[A-Z0-9_]{1,100}$`, ROLE 인데 대상 없음, 시작일 > 종료일, 게시중인데 기간 없음
- **출력**: 행·칸 단위 `ErrorDetail`(grid `master`). 화면은 해당 입력 칸에 오류를 표시합니다
- **예외**: 역할의 실제 존재 여부는 확인하지 않습니다. 형식만 검사합니다. MDM 을 조회할 수 없으면 분류를 확인할 행은 저장하지 않습니다
- **소스**: `validateRow` :413 · `noticeCategories` :809 · `validateTargets` :653 · `parseRoles` :743
</details>

<details>
<summary>**P-04** 추가·수정 저장</summary>

- **입력**: 오류가 아직 없는 C·U 행
- **처리**:
  1. C 는 공지번호를 채번합니다. U 는 `findById` 로 조회하고, 없으면 `수정 대상 공지가 없습니다`
  2. 행 값을 엔티티에 복사합니다. 게시상태가 비어 있으면 DRAFT 입니다. HTML 이면 본문을 소독합니다
  3. 대상이 ALL 이면 대상 행을 모두 삭제합니다. ROLE 이면 빠진 역할만 삭제하고 새 역할만 추가합니다
- **출력**: `TB_MCM_NOTICE` upsert, `TB_MCM_NOTICE_TARGET` 동기화. 응답 `cntMerge` · `savedIds` · 전체 요약 목록(본문 없음)
- **비고**: 채번은 같은 날 마지막 번호 + 1 입니다. 여러 인스턴스에서 동시에 저장하면 번호가 중복될 수 있습니다(코드 주석)
- **소스**: `insertRow` :462 · `updateRow` :470 · `applyRow` :506 · `nextNoticeId` :538 · `syncTargets` :700
</details>

### 삭제·게시중지 P-05-P-06

<details>
<summary>**P-05** 삭제</summary>

- **입력**: [삭제] 확인 뒤 `save` 에 `rowStatus=deleted` 한 행
- **처리**: DB 를 다시 조회해 게시중이면 거절합니다. 그렇지 않으면 대상 행을 먼저 삭제한 뒤 공지를 삭제합니다. 이미 없으면 오류 없이 넘어갑니다
- **출력**: 응답 후 화면이 현재 조건으로 다시 조회합니다
- **예외**: `게시중인 공지는 삭제할 수 없습니다. 게시중지 후 삭제하세요.` 화면은 게시중이면 버튼을 비활성화합니다
- **소스**: `deleteRow` :481 · `handleDelete` page.tsx:408 · api.ts `deleteNotice`
</details>

<details>
<summary>**P-06** 게시중지</summary>

- **입력**: action `changeStatus`, `noticeId` · `noticeStatus=STOPPED`
- **처리**: 화면은 수정한 값이 있으면 허용하지 않습니다. 서버는 DB 의 현재 상태를 다시 조회해 전이를 판정합니다. 게시중으로 변경할 때는 기간 시작·종료가 모두 있어야 합니다
- **출력**: 상태만 변경합니다. 응답 후 같은 공지를 다시 엽니다
- **예외**: `허용되지 않는 상태 전이입니다. (현재 → 대상)` · `대상 공지를 찾을 수 없습니다.` · `게시상태 값이 올바르지 않습니다.`
- **소스**: `changeStatus` :359 · `isTransitionAllowed` :395 · `handleStop` page.tsx:442
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 처리 내용 |
|---|---|---|---|
| `search`(목록) | `search` :143 | NOTICE, NOTICE_TARGET | 본문 없이 요약만 조회합니다(`includeContent=false`). 공지번호 역순 |
| `search`(상세) | `search` :143 | NOTICE, NOTICE_TARGET | `noticeId` 가 있으면 그 한 건을 본문과 함께 조회. 행을 선택할 때 호출합니다 |
| `commRoleMng/search` | 역할 관리 서비스 | SEC_ROLE | 사용 중(`cboUSETP=Y`) 역할 목록. 실패해도 화면은 역할 ID 로 표시합니다 |

- 제목은 대소문자 구분 없이 부분 일치로 찾습니다. 게시기간은 입력한 기간과 겹치는 공지를 찾습니다. 기간이 빈 공지도 조회됩니다.
- 분류·형식 조건이 허용 코드가 아니면 0건 대신 `… 값이 올바르지 않습니다` 오류를 냅니다(`searchCategory` :826 · `searchCode` :844). 분류 조건은 MDM 을 조회할 수 없으면 확인하지 않고 그대로 찾습니다.
- 조건이 하나도 없으면 1,000건까지만 조회합니다(`FIRST_SEARCH_LIMIT` types.ts:19). 결과가 잘리면 [전체 보기]로 상한 없이 다시 조회합니다.
- 조회 SQL: `src/backend/mcm/lib/…/notice/repository/NoticeRepository.java` `searchByFilter` · `searchSummaryByFilter`.

## 데이터

### TB_MCM_NOTICE 컬럼

| 컬럼 | 화면 칸 | DB 길이 | 사용처 |
|---|---|---|---|
| `NOTICE_ID` PK | 공지번호 | 30 | 서버 채번 |
| `TITLE` | 제목 | 200, NOT NULL | 화면·서버 200자 검사 |
| `CONTENT` | 본문 | CLOB | 서버 200,000자 검사. LIKE·문자열 함수 금지(엔티티 주석) |
| `CONTENT_FORMAT` | 본문 형식 | 10 | TEXT·MD·HTML. HTML 이면 소독 |
| `NOTICE_CATEGORY` | 분류 | 10 | MDM 마스터코드 `NOTICE_CTG`(기본 NORMAL·MAINT·URGENT). URGENT 는 홈 순서에 사용(계산) |
| `PIN_YN` | 상단 고정 | 1 | Y 면 홈 맨 위(계산) |
| `TARGET_SCOPE` | 게시 대상 | 10 | ALL·ROLE(계산) |
| `NOTICE_STATUS` | 게시상태 | 10 | DRAFT·POSTED·STOPPED(계산) |
| `POST_START_DT` · `POST_END_DT` | 게시기간 | date | 홈 노출 기간(계산) |

- `TB_MCM_NOTICE_TARGET`: PK(NOTICE_ID·ROLE_ID), ROLE_ID 100자. FK 는 없습니다.
- 코드 값은 코드 마스터가 아니라 `NoticeCodes.java` 상수입니다. 화면 `types.ts` 와 일치해야 합니다.
- 길이 근거: `V1__baseline.sql`(두 표 생성), `entity/Notice.java` · `NoticeTarget.java`.

## 장애 대응

### 홈에 공지가 안 보일 때

1. 게시상태가 게시중(POSTED)인지 확인하세요.
2. 오늘이 게시기간 안인지 확인하세요.
3. 게시 대상이 ROLE 이면 조회하는 사용자의 역할이 대상 역할에 포함되는지 확인하세요. 로그인 역할은 `ROLE_` 접두어를 제거하고 대문자로 변환해 비교합니다(`NoticeBoardService.currentRoleIds`).
4. 홈은 50건까지 표시합니다. 고정·긴급 공지가 많으면 순서가 밀려 표시되지 않을 수 있습니다.

### 거절 문구

| 문구 | 원인 | 조치 |
|---|---|---|
| `입력값을 확인해주세요.` + 칸 오류 | P-02·P-03 검증 실패 | 칸 오류에 맞게 수정 |
| `게시중인 공지는 삭제할 수 없습니다…` | 게시중 삭제 | 게시중지 뒤 삭제 |
| `허용되지 않는 상태 전이입니다.` | 다른 사용자가 상태를 변경함 | 다시 조회 |
| `마스터 코드를 확인할 수 없어 저장하지 않았습니다. 잠시 뒤 다시 시도하세요` | 분류를 확인할 행이 있는데 MDM 마스터코드 `NOTICE_CTG` 를 조회하지 못함 | MDM 서버·캐시 상태 확인 뒤 다시 저장 |
| `수정 대상 공지가 없습니다` | 다른 사용자가 삭제함 | 다시 조회 |
| `역할 목록을 불러오지 못했습니다` | `commRoleMng/search` 실패. 그 메뉴의 search 퍼미션이 없으면 403 | 역할에 `commRoleMng` search 퍼미션 확인 |
| `이 작업을 할 권한이 없습니다.` | 403 | 아래 권한 확인 |

### 권한

- [삭제] 버튼 키는 `delete` 지만 서버 호출은 `save` 입니다. 삭제하려면 퍼미션에 두 키가 모두 있어야 합니다(`scripts/perm/rest-supplement.json`).
- [게시중지] 버튼 키는 `changestatus`(소문자 비교)이고 서버 action 은 `changeStatus` 입니다.

## 확인 필요

소스 확인 중 발견한 불일치입니다. 수정하지 않고 기록만 합니다.

- **저장으로 상태 전이 우회**: 상세 폼의 게시상태 선택 목록은 세 값을 모두 제공합니다(`page.tsx:753`, `types.ts:150`). `save` 는 전이 규칙을 검사하지 않고 값을 그대로 저장합니다(`NoticeMgmtService.java:508-509`). 그래서 게시중 → 작성중, 작성중 → 게시중지 변경이 저장으로 가능합니다. 전이 규칙(`isTransitionAllowed` :395)은 `changeStatus` 에만 적용됩니다.
- **대상 역할 존재 검사 주석**: 코드 주석에는 역할이 「다른 DB 라 확인할 수 없다」고 기록되어 있습니다(`NoticeMgmtService.java:91`). mcm 으로 이관한 뒤 `TB_MCM_NOTICE_TARGET` 과 `TB_MCM_SEC_ROLE` 은 같은 MCMAPUSER 스키마에 있습니다. 현재는 존재하지 않는 역할 ID 도 저장됩니다.
- **게시상태 대소문자**: 다른 코드 칸은 대문자로 변환해 검사하지만, 게시상태만 그대로 비교합니다(`NoticeMgmtService.java:432`). 화면은 대문자만 전송하므로 현재는 문제가 없습니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mcm/page-components/lsh/noticeMgmt/page.tsx` | 조회조건·목록·상세·저장·삭제·게시중지 |
| 화면 | `…/noticeMgmt/notice-logic.ts` · `types.ts` | 검증, 폼 변환, 코드 상수 |
| 화면 | `…/noticeMgmt/NoticeBodyEditor.tsx` · `NoticeHomePreview.tsx` | 본문 편집, 홈 미리보기 |
| 화면 | `…/noticeMgmt/api.ts` | 호출, 역할 목록 |
| 서비스 | `src/backend/mcm/api/src/main/resources/services/lsh/noticeMgmt.bpmn` | action 분기 |
| 서비스 | `src/backend/mcm/lib/…/notice/noticeMgmt/service/NoticeMgmtService.java` | 조회·저장·상태 변경 |
| 서비스 | `…/notice/common/NoticeCodes.java` · `NoticeHtmlSanitizer.java` | 코드 값, HTML 소독 |
| 서비스 | `…/notice/noticeBoard/service/NoticeBoardService.java` | 홈 공지 조회(50건) |
| 모델 | `…/notice/entity/Notice.java` · `NoticeTarget.java` · `repository/NoticeRepository.java` | 매핑, 조회·홈 SQL |
| 시험 | `src/backend/mcm/api/src/test/…/notice/noticeMgmt/NoticeMgmtServiceTest.java` · `NoticeMgmtMdmSaveTest.java` | 저장·전이·MDM 규칙 |
| 시험 | `src/frontend/m-mcm/tests/lsh/noticeMgmt/*.test.ts` | 검증·호출·화면 |
