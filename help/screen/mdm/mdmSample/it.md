---
이름: MDM 샘플 — IT 담당자 안내
설명: MDM 모듈 화면 적재 확인용 샘플의 구성, 등록, 장애 대응을 설명합니다
찾는 말: [mdmSample, MDM 샘플, 스캐폴드, MdmPageLayout, VersionStatusBadge, DraftLockBadge, MdmMenuSeeder]
---

# MDM 샘플 IT 담당자 안내

MDM 모듈 화면이 포털에 올라오는지 확인하려고 만든 빈 화면입니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | MDM 샘플 · `mdm:dma/mdmSample` · 메뉴 마루 MDM > 용어·도메인 |
| OASIS 서비스 | 없음. 서버를 호출하지 않습니다 |
| BPMN | 없음 |
| 테이블 | 없음(화면이 조회·저장하는 테이블 없음) |
| 등록 | OBJECT·메뉴·역할 매핑은 MCM 시더 `MdmMenuSeeder` 가 등록합니다 |
| 허용 값 | 버튼 권한 `search`(서비스는 없음) |
| 줄 번호 기준 | `d0f569e59` |

## 업무 목적

- 실제 업무 화면이 아닙니다. 「포털에서 mdm 모듈 화면이 열리는지」만 증명합니다.
- MDM 화면이 공통으로 사용하는 셸을 미리 확인합니다.
  - `MdmPageLayout`: 제목줄·breadcrumb(`마루 MDM > 용어·도메인 > MDM 샘플`)·화면 ID 표시
  - `VersionStatusBadge`: 버전 상태 배지 6개
  - `DraftLockBadge`: 작성 중 버전의 잠금 배지 3개
- 그리드·조회조건·API 호출이 없습니다(`page.tsx` :8-9 주석).
- 화면 ID·OBJECT_ID·컴포넌트 경로는 모두 `mdmSample` 로 같아야 합니다(`page.tsx` :10).

## 조회 동작

- 서버를 호출하지 않습니다. action 표가 없습니다.
- 배지는 화면 소스의 고정 값으로 표시합니다. DB 를 조회하지 않습니다.

| 배지 | 표시 규칙 | 소스 |
|---|---|---|
| 상태 배지 | `RELEASED` 이고 적용 시작일 > 지금 이면 「적용 대기」, 아니면 「확정」. 나머지 상태는 고정 글자 | `viewOf` :39 · `src/frontend/m-mdm/src/shell/VersionStatusBadge.tsx` |
| 상태 배지 시각 | `T` 가 없는 서버 형식(`yyyy-MM-dd HH:mm:ss`)은 KST(+09:00)로 해석합니다 | `parseApplyFrom` :32 |
| 잠금 배지 | `DRAFT` 에서만 표시합니다. 소유자 없음 = 「선점 가능」, 소유자 = 나 → 「편집 중(나)」, 다른 사람 → 「잠김 · {ownerId} 편집 중」 | `DraftLockBadge` :15 · `src/frontend/m-mdm/src/shell/DraftLockBadge.tsx` |

- 샘플은 잠금 배지 소유자로 고정 문자열을 전달합니다(`page.tsx` :56-58). 실제 사용자 ID 가 아닙니다.

## 처음 값과 배포

- `MdmMenuSeeder.seedMdmMenus` 가 기동 시 없는 행만 추가합니다.

| 대상 | 내용 | 소스 |
|---|---|---|
| OBJECT | `mdmSample`, SYSTEM_CODE `mdm` | `MdmMenuSeeder.java` :86 |
| 메뉴 leaf | 폴더 `dma`, 순서 `001`, 이름 「MDM 샘플」 | :92 |
| 역할 매핑 | SYSADMIN × PERM_ALL | :97 |
| 그룹 역할 | `seedMdmObjectRbac("mdmSample", "dma")` | :108 |
| 허용 값 | `BTN.put("mdmSample", "search")` | `ObjPermCatalog.java` :58 |

- 이전 그룹으로 시드한 DB 는 `migrateMdmSampleGroupToDma` 가 시드 전에 이관합니다.
- 화면 번들 진입점은 `src/frontend/m-mdm/tsup.config.ts` :46 과 `package.json` :29 에 있습니다.

## 장애 대응

| 증상 | 확인할 곳 |
|---|---|
| 메뉴에 「MDM 샘플」이 없음 | `TB_MCM_SEC_MENU` 에 `mdmSample` 행이 있는지, 사용자 역할이 `dma` 그룹 역할을 부여받았는지 |
| 메뉴는 있는데 화면이 안 열림 | MDM 화면 번들이 빌드됐는지(`tsup.config.ts`), OBJECT 의 SYSTEM_CODE 가 `mdm` 인지 |
| 배지 색·글자가 다름 | 공통 셸(`src/frontend/m-mdm/src/shell/`)이 변경된 경우입니다. 다른 MDM 화면도 함께 바뀝니다 |

## 확인 필요

- **허용 값과 서비스**: 허용 값에 `search` 가 있습니다(`ObjPermCatalog.java:58`, `scripts/perm/obj-perm.generated.json:415-419`). 이 화면은 BPMN 이 없고 서버를 호출하지 않습니다. 시험에서는 이 화면을 예외로 처리합니다(`MdmOasisActionVocabularyTest.java:238`, :268).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dma/mdmSample/page.tsx` | 안내 글, 배지 미리보기 |
| 공통 셸 | `src/frontend/m-mdm/src/shell/MdmPageLayout.tsx` | MDM 화면 골격, breadcrumb, objId |
| 공통 셸 | `src/frontend/m-mdm/src/shell/VersionStatusBadge.tsx` · `DraftLockBadge.tsx` | 상태·잠금 배지 |
| 등록 | `src/backend/mcm/api/src/main/java/com/dongkuk/dmes/mcm/init/seed/MdmMenuSeeder.java` | OBJECT·메뉴·역할 시드 |
| 시험 | `src/frontend/m-mdm/tests/shell/mdm-page-layout.test.ts` | 공통 골격의 화면 ID 표시 |
