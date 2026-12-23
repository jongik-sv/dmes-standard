---
이름: 용어 관리 — IT 담당자 안내
설명: 용어 저장 규칙, 유사어 추천 계산, 임베딩 재인코딩과 소스 위치를 설명합니다
찾는 말: [용어 저장 규칙, 표기 의미 번호 중복, ENG_ABBR_DUP, 유사어 추천 점수, 임베딩, 재인코딩 배치, TermRecommendationCache, TermWriter, mdm.embedding.encoder, 합성어, PART_TERM_IDS, 구성 용어, impactConfirmed, COMPOUND_ABBR_CHANGED, COLUMNS_RENAMED, TermColumnCascade, 컬럼 이름 함께 변경, 자동 변경 불가, 후속 조치]
---

# 용어 관리 IT 담당자 안내

용어 관리 화면의 저장 규칙, 유사어 추천, 임베딩 재인코딩, 장애 대응을 소스 위치와 함께 설명합니다.
화면 사용법은 「사용 방법」 탭에 있습니다.

## 시스템 개요

| 항목 | 내용 |
|---|---|
| 화면 | 용어 관리 · `mdm:dma/termMng` · 메뉴 마루 MDM > 용어·도메인 |
| OASIS 서비스 | `/api/mdm/oasis/termMng/{action}` |
| 동작 | `search` · `save` · `delete` · `compare`(유사어 추천, method `recommend`) · `execute`(재인코딩 배치, method `reencodeBatch`) |
| BPMN | `src/backend/mdm/api/src/main/resources/services/dma/termMng.bpmn` |
| 서비스 빈 | `termMngService` → `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dma/termMng/service/TermMngService.java` |
| 쓰기 도우미 | `TermWriter`(저장·삭제·임베딩·캐시 갱신) · `TermRecommendationCache`(추천 메모리 캐시). 둘 다 `mdm/dma/support/` 에 있음 |
| 합성어 규칙 | `TermCompoundSupport`(구성 검사·약어 연쇄·합성어 영향 목록·구성 후보·삭제 거부) · `CompoundTermGraph`(구성 그래프). 둘 다 `termMng/service/` 에 있음(D-172) |
| 컬럼 이름 함께 변경 | `TermColumnCascade`(`dma/support/`, 대상 컬럼·겹침 검사·확인 목록·변경) · `ColumnRenamePlanner`(`dma/naming/`, 새 이름 계산) · 후속 조치 `ColumnPhysUsers`(`common/dictionary/`, 구현 `LayoutPhysUsers`·`ErdPhysUsers`)(D-174) |
| 주 테이블 | `TB_MDM_TERM`(쓰기, `EMBEDDING`·`EMBEDDING_MODEL` 포함) · `TB_MDM_COLUMN`(용어명·약어 변경 때 이름 쓰기) · `TB_MDM_META_REV`(바뀐 컬럼 기록) |
| 트랜잭션 | BPMN 1회 호출 = 트랜잭션 1개. 서비스·`TermWriter` 에 `@Transactional` 없음(:58 주석) |
| 줄 번호 기준 | `64f327bae` |

## 업무 목적

- 데이터 표준의 기반인 용어(표기·의미 번호·정의·영문명·영문 약어)를 관리합니다.
- 표기가 같아도 뜻이 다르면 의미 번호로 구분합니다.
- 등록할 때 비슷한 용어를 추천해 중복 등록을 줄입니다. 1차는 글자 비교, 2차는 임베딩 의미 비교입니다.
- 컬럼 사전의 「용어 인라인 등록」 팝업(`termRegPop`)도 같은 `TermWriter`·캐시를 사용합니다.

| 상황 | 처리 | 다음 화면 |
|---|---|---|
| 새 용어 | 표기 입력 → 추천 후보 확인 → 저장 | 컬럼 사전 |
| 합성어(고객사 = 고객 + 업체) | 「구성 용어」를 넣거나 「구성 후보」의 [이 구성 사용] → 저장. 약어는 자동 | 컬럼 사전 |
| 같은 뜻 용어 발견 | 새 용어면 후보의 [별칭으로 등록](입력한 표기를 그 용어의 별칭으로 저장), 기존 용어면 [동의어로 확정] | - |
| 임베딩 모델 교체·첫 구축 | [재인코딩 배치 실행] | - |

## 핵심 규칙

### 저장 규칙

`save` :248 에서 아래 규칙을 검사합니다.

- 표기·의미 번호·정의는 필수입니다(V-001-V-003, I7).
- (표기, 의미 번호)가 같은 다른 용어가 있으면 거절합니다(I6). DB 유일 인덱스 `UX_TB_MDM_TERM_NAME_SENSE` 도 같은 조건입니다.
- 요청의 `baseRev`(조회 응답 `rev`, 화면에서 수정할 수 있는 값의 지문)가 지금 값의 지문과 다르거나 용어가 없으면 `MDM001` 로 거절합니다(`revOf`). `VER` 는 저장마다 증가하지 않아 비교에 사용하지 않습니다. `baseRev` 가 없으면 비교하지 않습니다.
- 영문 약어가 다른 용어와 같으면(대소문자 무시) 저장은 하고 경고 `ENG_ABBR_DUP` 만 반환합니다(I8).
- 동의어·별칭·사용 시스템은 쉼표 문자열로 받아 JSON 배열로 저장합니다.
- 새 용어이거나 표기·영문명 중 하나라도 바뀌면 임베딩을 다시 생성합니다(I12). 정의는 임베딩 입력이 아니므로 정의만 바뀌면 다시 생성하지 않습니다(D-171).
- 동의어·별칭이 다른 용어의 표기·동의어·별칭과 같으면(끝의 `(시스템)` 을 떼고 대소문자 무시) 저장은 하고 경고 `SYNONYM_CLASH` 와 문장 목록 `synonymWarnings`(최대 10줄 + 남은 건수)를 반환합니다(D-171 ④·D-173, `synonymClashWarnings` :467).
- 요청에 `aliasOf` 가 있으면 새 용어를 만들지 않고 그 용어의 별칭에 표기를 더합니다(D-171 ③·D-173, `addAlias` :422). 「별칭으로 등록 addAlias」 절을 참고하세요.
- 동의어(`SYNONYMS`) = 다른 시스템에서 같은 뜻으로 쓰는 말, 별칭(`ALIASES`) = MES 안에서 같은 단어를 다르게 부르는 말입니다(D-173, 2026-12-21). 기존 값은 mdm V22 가 한글이 든 말은 별칭, 아니면 동의어로 옮겼습니다.
- 구성 용어(`partIds`, 쉼표 구분 ID)가 오면 합성어로 저장하고 영문 약어는 구성 용어 약어를 `_` 로 이어 서버가 채웁니다(D-172). 「합성어」 절을 참고하세요.
- 수정하는 용어의 표기나 영문 약어가 바뀌면 그 용어(와 약어가 함께 바뀌는 합성어)를 쓰는 사전 컬럼의 논리명·물리명도 같은 트랜잭션에서 바꿉니다(D-174, D-172 결정 14 변경). 「컬럼 이름 함께 변경」 절을 참고하세요.

### 추천 점수

```text
1차(이름)  정확 일치 = 1.0
          부분 포함 = 0.7 + 0.2 × 짧은 쪽 길이 ÷ 긴 쪽 길이   (짧은 쪽 2자 이상일 때)
          그 밖     = 1 − 편집 거리 ÷ 긴 쪽 길이              (짧은 쪽 1자면 후보 아님)
          0.5 미만은 버림. 표기·동의어(괄호 뺌)·별칭·영문명 중 가장 높은 점수
2차(의미)  점수 = 입력 벡터 · 후보 벡터(내적)                  mdm.embedding.min-score 미만은 버림
```

- 단계별로 점수 내림차순, 같은 점수는 TERM_ID 순으로 상위 N건입니다. 기본 5, 범위 1-100.
- 1차는 표기가 2자 이상일 때만 계산합니다. 2차는 인코더가 켜져 있을 때만 계산합니다.
- 임베딩 입력 = `{표기} ({영문명})`, 영문명이 없으면 `{표기}`(`TermWriter.buildEncodingInput` :95, D-171). 저장 벡터와 2차 질의가 같은 형식입니다. 모델 ID 끝은 KURE-v1 `in2`, KURE-v3 `in2-query` 입니다. KURE-v3 는 인코더가 입력 앞에 `query: ` 를 붙입니다.
- 추천 캐시는 현재 모델 ID 의 벡터만 적재합니다. 다른 모델이나 옛 형식(`in1`)으로 만든 벡터는 재인코딩이 끝날 때까지 2차 추천에서 빠집니다.
- 화면 기준(`similar.ts`): 응답 `scoreGuide` 를 사용합니다(`ScoreGuide.java`, 없으면 KURE-v1 기준). 2차가 `termNear`(KURE-v1 0.80, KURE-v3 0.55) 미만인 행은 흐리게 표시합니다. 새 용어 저장 전에 추천을 다시 받아 1차 1.0(같은 표기·동의어·별칭·영문명) 또는 2차가 `termSame`(KURE-v1 0.85, KURE-v3 0.65) 이상이면 한 번 확인합니다. 추천 호출이 실패하면 묻지 않고 저장합니다.

## 로직 상세

- 「소스」 줄에 파일 이름 없이 줄 번호만 적은 경우는 `TermMngService.java` 의 줄입니다.

### 저장

<details open>
<summary>**P-01** 필수 값·중복 검사</summary>

- **입력**: 상세 폼 값. `termId` 는 수정할 때만 전달됩니다
- **처리**:
  1. 표기·정의의 공백을 정리한 뒤 비어 있는지 확인합니다. 의미 번호가 없으면 거절합니다
  2. `findByTermNameAndSenseNo` 로 같은 표기·의미 번호를 조회하고, 자기 자신이 아니면 거절합니다
  3. `findByEngAbbrIgnoreCase` 로 영문 약어 중복이 발견되면 경고만 모읍니다
- **출력**: `warnings` 목록
- **예외**: `저장할 값이 없습니다.` · `표기(한글)는 필수입니다.` · `의미 번호는 숫자여야 합니다.` · `정의는 필수입니다.` · `같은 표기·의미 번호의 용어가 이미 있습니다.`(DUPLICATE_DATA)
- **소스**: `save` :248-413
</details>

<details>
<summary>**P-01b** 합성어 검사</summary>

- **입력**: `partIds`(쉼표 구분 구성 용어 ID, 순서 있음), 영문 약어
- **처리**:
  1. 구성 용어가 있으면 `TermCompoundSupport.check` 로 2개 이상·있는 용어·자기 자신과 순환 아님·구성 용어 약어 있음·50자 이하를 확인하고, 첫 문제로 거절합니다
  2. 구성(순서 포함)이 같은 다른 합성어가 있으면 거절합니다(결정 17)
  3. 통과하면 영문 약어 = 구성 용어 약어(대문자)를 `_` 로 이은 값입니다. 요청의 `engAbbr` 는 사용하지 않습니다
  4. 구성 용어가 없는데 약어에 `_` 가 있으면 거절합니다(결정 11). 단, 옛 단일어 행이 약어를 그대로 두면 받습니다
- **출력**: 저장할 영문 약어
- **예외**: `구성 용어는 2개 이상이어야 합니다.` · `구성 용어를 찾을 수 없습니다(ID n).` · `자기 자신을 구성 용어로 넣을 수 없습니다.` · `「…」은(는) 이미 이 용어를 구성 용어로 사용합니다. 서로를 구성 용어로 넣을 수 없습니다.` · `구성 용어 「…」에 영문 약어가 없습니다.` · `구성이 같은 합성어 「…」(…)이(가) 이미 있습니다. 「…」은(는) 그 용어의 별칭으로 등록하세요.`(DUPLICATE_DATA) · `단일어 약어에는 _ 를 넣을 수 없습니다. …`
- **소스**: :278-305 · `TermCompoundSupport.check` :69 · `CompoundTermGraph.reaches` :93 · `sameParts` :163 · `parseCsv` :65
</details>

### 길이·영향 확인

<details>
<summary>**P-02** 길이 검사</summary>

- **입력**: P-01 을 통과한 값과 JSON 으로 변환한 동의어·별칭·사용 시스템
- **처리**: 영문 약어는 50자(코드 포인트), 나머지 칸은 UTF-8 4000바이트로 검사합니다
- **출력**: 없음(통과)
- **예외**: `영문 약어은(는) 50자 이하여야 합니다.` · `{칸}은(는) 4000바이트(한글 약 1,333자)를 넘을 수 없습니다.`
- **소스**: :317-338 · `maxChars` :778 · `maxBytes` :785 · `common/support/MdmTextLimits.java`
</details>

<details>
<summary>**P-02b** 용어 변경 영향 확인</summary>

- **입력**: 수정하는 용어의 옛·새 표기와 약어, `impactConfirmed`
- **처리**:
  1. 약어가 바뀌면(대소문자 무시) `CompoundTermGraph.dependentsInOrder` 로 이 용어를 바로 또는 다른 합성어를 거쳐 쓰는 합성어를 계산 순서대로 구하고 새 약어를 다시 잇습니다. 구성 용어 약어가 비거나 50자를 넘으면 거절합니다
  2. 표기나 약어가 바뀌면 P-02c 로 컬럼 새 이름을 계산합니다. 겹치거나 너무 긴 이름이 있으면 여기서 거절합니다
  3. `impactConfirmed` 가 아니고 함께 바뀌는 합성어·컬럼이나 자동 변경 불가 컬럼이 있으면 아무것도 저장하지 않고 `saved=false`·`impact` 를 반환합니다. 화면은 목록을 확인받은 뒤 `impactConfirmed=true` 로 다시 호출합니다(`page.tsx` `handleSave` :220, `askImpact` :118)
  4. 이 확인 창은 공통 확인(`useConfirm`)이 아니라 화면이 직접 띄우는 `MessageModal` 입니다. AI 도우미가 누른 [저장]도 사람이 목록을 확인해야 합니다
- **출력**: `impact` = `compounds`(termId·termName·senseNo·oldAbbr·newAbbr) + P-02c 의 `columns`·`autoFail`·`followUps` 와 각 건수
- **예외**: `합성어 「…」의 구성 용어라 영문 약어를 비울 수 없습니다.` · `합성어 「…」의 약어 … 가 50자를 넘습니다.`
- **소스**: :355-381 · `TermCompoundSupport.cascade` :127 · `compoundRows` :168 · `CompoundTermGraph.dependentsInOrder` :127 · 화면 `compound.ts` `impactConfirmMessage` :215
</details>

### 컬럼 이름 함께 변경

<details>
<summary>**P-02c** 컬럼 새 이름 계산·겹침 검사(D-174)</summary>

- **입력**: 용어 ID → 새 표기·약어(저장하는 용어 + P-02b 의 합성어), 바뀌기 전 용어 사전
- **처리**:
  1. 그 용어 ID 가 `TERM_IDS` 에 든 컬럼을 `findUsingTermId`(`JSON_EXISTS`)로 조회합니다. 없으면 사전을 조회하지 않습니다
  2. 바뀌기 전 사전으로 지금 논리명을 분해하고, 조각마다 `TERM_IDS` 같은 자리의 용어를 후보에서 선택합니다. 컬럼을 만든 뒤 등록된 합성어로 잡힌 조각은 그 구성 용어가 `TERM_IDS` 의 이어진 칸과 같아야 합니다
  3. 분해가 맞지 않으면(컬럼을 만든 뒤 「공급업체」 같은 더 긴 단일어가 등록됨) `TERM_IDS` 용어마다 표기·별칭·동의어가 논리명 앞에서부터 차례로 맞는지 확인합니다. 논리명 글자를 남김없이 덮어야 합니다
  4. 고른 용어 약어를 이은 값이 저장된 물리명과 다르거나 두 방법 모두 맞지 않으면 바꾸지 않고 `autoFail`(까닭 포함)에 넣습니다
  5. 맞으면 바뀐 용어 자리만 바꿉니다. 물리명은 새 약어(대문자, 뒤에 붙은 숫자·`{N}` 은 그대로). 논리명은 그 조각 글자가 옛 표기와 같을 때만 새 표기로 바꾸고, 별칭·동의어로 입력한 말과 띄어쓰기는 유지합니다
  6. 새 물리명 50자 초과·형식 위반, 새 논리명 100자 초과, 바뀌는 컬럼끼리 같은 새 이름, 다른 컬럼 지금 이름과 같은 새 이름이 있으면 거절합니다
  7. 후속 조치: 물리명이 바뀌는 컬럼의 옛 물리명을 쓰는 확정 전문(RELEASED, LEGACY 제외)과 ERD 모델(최신 RELEASED)을 조회합니다. 저장하지 않습니다
- **출력**: `columns`(옛 `columnName·physName`, 새 `newColumnName·newPhysName`, 최대 200건)·`columnTotal`, `autoFail`(`reason`)·`autoFailTotal`, `followUps`(kind·targetName·vers·physNames)·`followUpTotal`
- **예외**: `용어를 바꾸면 이 용어를 쓰는 컬럼 이름이 겹치거나 너무 길어져 저장할 수 없습니다.` 뒤에 컬럼별 문제(최대 10줄 + 남은 건수, DUPLICATE_DATA)
- **소스**: `TermColumnCascade.plan` :89 · `assertNoClash` :120 · `impact` :199 · `ColumnRenamePlanner.plan` :97 · `byTokens` :128 · `align` :217
</details>

### 저장 실행

<details>
<summary>**P-03** 저장·임베딩·캐시 갱신</summary>

- **입력**: 값을 채운 entity, 재인코딩 여부
- **처리**:
  1. `saveAndFlush` 로 저장합니다. 뒤에 실행하는 네이티브 UPDATE 가 행을 찾을 수 있게 하기 위해서입니다
  2. 재인코딩 대상이면 `EMBEDDING` 을 먼저 비웁니다. 인코더가 켜져 있으면 벡터를 생성해 `EMBEDDING`·`EMBEDDING_MODEL` 에 저장합니다
  3. 커밋 후 추천 캐시에서 이 용어만 다시 조회합니다
  4. P-02b 에서 구한 합성어마다 새 약어를 넣어 저장합니다(재인코딩 없음). 하나라도 있으면 경고 `COMPOUND_ABBR_CHANGED` 를 더합니다
  5. P-02c 계산 결과로 컬럼 논리명·물리명을 수정하고, 컬럼마다 `MetaRevisionRecorder.column`(옛·새 물리명, 시스템 별칭)으로 기록합니다. 사전은 다시 조회하지 않습니다. 하나라도 바뀌면 경고 `COLUMNS_RENAMED` 를 더합니다
- **출력**: `termId`·`warnings`·`synonymWarnings`·`saved`(true). 화면이 약어 경고 「영문 약어 `X` 이 이미 다른 용어에서 쓰이고 있습니다.」와 동의어 겹침 문장을 표시하고 다시 조회합니다
- **예외**: 임베딩 갱신 행이 1건이 아니면 `IllegalStateException`(전체 롤백). 캐시 갱신에 실패하면 경고 로그만 기록하고 저장은 성공합니다
- **소스**: :383-411 · `TermColumnCascade.apply` :238 · `TermWriter.save` :44 · `afterCommitOrNow` :111 · `runCacheUpdate` :138
</details>

### 별칭으로 등록 addAlias

<details>
<summary>**P-03b** [별칭으로 등록]</summary>

- **입력**: `aliasOf`(대상 용어 ID), `termName`(더할 말). 권한은 `save` 와 같습니다
- **처리**:
  1. 빈 말, 쉼표가 든 말, 대상 용어 표기와 같은 말은 거절합니다
  2. 이미 그 용어의 별칭이면 저장하지 않고 경고 `ALIAS_EXISTS` 를 반환합니다
  3. 별칭 끝에 더하고 저장합니다. 한 트랜잭션 안에서 대상 용어를 읽고 더하므로 화면 값으로 덮어쓰지 않습니다. 별칭은 임베딩 입력이 아니므로 재인코딩하지 않습니다
  4. 다른 용어와 겹치면 `SYNONYM_CLASH`·`synonymWarnings` 를 함께 반환합니다
- **출력**: `termId`(대상 용어)·`warnings`·`synonymWarnings`. 화면은 알림 후 목록을 다시 조회하고 상세 칸을 비웁니다
- **예외**: `별칭으로 더할 표기가 없습니다.` · `쉼표(,)가 든 말은 별칭으로 더할 수 없습니다.` · `별칭을 더할 용어를 찾을 수 없습니다.`
- **소스**: `addAlias` :422 · `synonymClashWarnings` :467 · 화면 `page.tsx` `handleRegisterAlias`
</details>

### 삭제·재인코딩

<details>
<summary>**P-04** 삭제</summary>

- **입력**: `termId`
- **처리**: 행을 조회하고, 합성어의 구성 용어면 거절합니다(D-172 결정 15). `TermWriter.delete` 로 삭제하고, 커밋 후 캐시에서 제거합니다
- **출력**: `cntMerge` = 1
- **예외**: `삭제할 용어가 없습니다.` · `삭제 대상 용어를 찾을 수 없습니다.` · `「…」은(는) 합성어 「…」의 구성 용어라 삭제할 수 없습니다. 합성어에서 먼저 빼세요.`(BUSINESS_ERROR, 합성어 이름은 5개까지 + 「외 n건」). 컬럼이 이 용어를 사용하는지는 확인하지 않습니다(:530 주석, D13)
- **소스**: `delete` :524-538 · `TermCompoundSupport.assertNotPart` :183 · `TermWriter.delete` :67
</details>

<details>
<summary>**P-05** 재인코딩 배치</summary>

- **입력**: `chunkSize`(화면은 500)
- **처리**:
  1. 인코더가 꺼져 있으면 바로 `enabled=false` 로 종료합니다
  2. `EMBEDDING_MODEL` 이 비어 있거나 현재 모델과 다른 TERM_ID 를 조회합니다
  3. 앞에서부터 `chunkSize` 건을 다시 인코딩합니다. 처리 도중 삭제된 행은 건너뜁니다
  4. 화면은 `done=true` 를 받을 때까지 반복 호출하고 「처리 n건, 남은 n건」을 표시합니다
- **출력**: `enabled`·`processed`·`remaining`·`done`
- **예외**: 인코더가 꺼져 있으면 화면에 「임베딩 인코더가 비활성 상태입니다.」 표시
- **소스**: `reencodeBatch` :706-730 · `TermWriter.reencode` :78 · `TermEmbeddingRepository.findStaleTermIds` :86 · 화면 `handleReencodeBatch` :312
</details>

### 기존 컬럼 다시 분해

- `termMng.bpmn` 의 `save`·`delete` 는 `LgcTermChangeService` 를 호출합니다. 이 서비스가 `TermMngService` 의 같은 메서드를 호출하고, 저장·삭제 전후 용어 사전을 비교합니다.
- 새로 생기거나 없어진 말(표기·별칭·동의어)이 든 기존 컬럼만 같은 트랜잭션에서 다시 분해합니다. 약어가 바뀐 용어(함께 바뀐 합성어 포함)는 그 용어의 말 전부가 대상입니다(`changedWords`).
- 대상 행: 다듬은 설명에 그 말이 있고 상태가 `NEW`·`TERM_WAIT`·`SPLIT` 인 행(`LgcTermCandStore.wordCutRowIds`).
- 용어 대상 등록(`candRegister`·`candAliasQuick`)은 `TermMngService` 를 직접 호출하고 스스로 다시 분해하므로 이 서비스를 거치지 않습니다.

## 조회 동작

| action | 메서드 | 조회 대상 | 처리 내용 |
|---|---|---|---|
| `search` | `search` :169 | TB_MDM_TERM | 조건이 없고 `limit` 이 있으면 TERM_ID 순으로 앞 `limit` 건과 전체 건수(`truncated`)를 반환. 그 외에는 `TermSearchPrefilter` 로 DB 에서 먼저 좁히고 Java 에서 최종 판정. 행마다 `homonym`(동음이의어 여부)과, 합성어면 `partIds`·`parts`(구성 용어 이름·의미 번호·약어)를 채웁니다(`fillParts` :192) |
| `compare` | `recommend` :549 | 추천 캐시(메모리) | 1차·2차 후보를 합쳐 `candidates`·`stage2Enabled` 로 반환합니다. `withCompound=true` 면 `compound`(구성 후보 `suggestions`·자동 약어 `derivedAbbr`·같은 구성 합성어 `sameCompound`·문제 `problems`)를 더합니다(`TermCompoundSupport.info` :215) |

- 검색어는 표기·영문 약어·동의어·별칭에서 대소문자 무시 부분 일치로 찾습니다. 사용 시스템은 원소별 대소문자 무시 일치, 맥락은 부분 일치입니다(:170-238).
- [조회] 는 `FIRST_SEARCH_LIMIT`(1000건) 상한을 적용합니다. [전체 보기] 는 상한 없이 호출합니다. 처음 진입할 때 자동 조회하지 않습니다.
- 표기·영문명·추천 개수가 바뀌면 화면은 300ms 후 `compare` 를 호출하고 이전 요청은 취소합니다. 정의는 추천 입력이 아니라 바뀌어도 호출하지 않습니다. 구성 확인이 필요하면 영문 약어·구성 용어가 바뀔 때도 호출합니다. 추천에 실패해도 화면에 알리지 않습니다(`TermDetailPane.tsx` :197-224).
- 2차 후보는 응답의 `stage2Enabled` 가 true 일 때만 그리드에 표시됩니다.
- 구성 후보: 표기를 정방향 분해(이름에서)하고 옛 약어를 역분해(약어에서)합니다. 자기 자신은 사전에서 뺍니다. 조각이 2개 이상이고 모두 사전에 있을 때만 후보이고, 두 결과가 같은 구성이면 출처 `BOTH` 하나로 합칩니다(결정 16). 동음이의어 조각은 `termId` 없이 `candidates` 로 줍니다(결정 18).
- `compound` 를 계산할 때 용어 전체를 조회합니다(`TermDictionaryLoader`). 화면은 구성 용어가 있거나, 영문 약어가 비었거나, 약어에 `_` 가 있을 때만 `withCompound` 를 보냅니다(`compound.ts` `wantsCompoundCheck`). 단일어 약어를 입력하는 동안은 구성 후보를 숨깁니다.

## 데이터

| 컬럼 | 화면 칸 | DB | 비고 |
|---|---|---|---|
| `TERM_ID` PK | 없음 | NUMBER(19) IDENTITY | |
| `TERM_NAME` | 표기 | VARCHAR2(4000 BYTE) | (표기, 의미 번호) 유일. 임베딩 입력 |
| `SENSE_NO` | 의미 번호 | NUMBER(10) | |
| `DEFINITION` | 정의 | VARCHAR2(4000 BYTE) | 서버 필수. 임베딩 입력 |
| `CONTEXT` | 맥락 | VARCHAR2(4000 BYTE) | 검색 조건 |
| `ENG_NAME` · `ENG_ABBR` | 영문명 · 영문 약어 | 4000 BYTE · 50 CHAR | 영문명은 임베딩 입력. 약어 중복은 경고 |
| `SYNONYMS` · `ALIASES` · `SYSTEMS` | 동의어 · 별칭 · 사용 시스템 | 각 4000 BYTE | JSON 배열 문자열 |
| `STD_BASIS` | 표준 결정 근거 | VARCHAR2(4000 BYTE) | |
| `PART_TERM_IDS` | 구성 용어 | VARCHAR2(4000 BYTE), IS JSON | 구성 용어 TERM_ID 의 JSON 숫자 배열(순서 있음, 예 `[12,34]`). NULL 이면 단일어. V20(D-172) |
| `EMBEDDING` · `EMBEDDING_MODEL` | 없음 | BLOB · 100 CHAR | 2차 추천 벡터, 모델 ID |

- 근거: `V1__baseline.sql` :947, :1011, `V20__term_part_ids.sql`(`src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle/`), `entity/MdmTerm.java`.

## 런타임

1. 추천 캐시는 앱 기동이 끝날 때(`ApplicationReadyEvent`) 전체를 조회합니다(`TermRecommendationCache.reloadAll` :66).
2. 커밋 후 캐시를 갱신합니다. 저장·재인코딩은 그 용어만 다시 조회하고, 삭제는 그 용어를 제거합니다.
3. 캐시는 인스턴스별로 따로 유지됩니다. 다른 인스턴스에서 저장한 용어는 그 인스턴스를 재기동할 때까지 추천에 표시되지 않습니다.
4. SQL 로 직접 수정한 용어도 재기동해야 추천에 반영됩니다.

| 설정 키 | 뜻 | 기본 |
|---|---|---|
| `mdm.embedding.encoder` | `none`(끔)·`onnx`·`fake`(시험용). 환경 변수 `MDM_EMBEDDING_ENCODER` | `none` |
| `mdm.embedding.model-dir` | onnx 모델 폴더. 환경 변수 `MDM_EMBEDDING_MODEL_DIR` | 없음 |
| `mdm.embedding.min-score` | 2차 최소 유사도(-1-1) | -1 |
| `mdm.embedding.threads` | 인코딩 한 건이 사용하는 CPU 스레드 수 | 1 |
| `mdm.embedding.reencode-on-start` | 기동 직후 다른 모델로 만든 용어 벡터를 다시 계산(`TermReencodeOnStart`). 같은 DB 를 사용하는 서버들이 서로 다른 모델이면 켜지 않음 | false |
| `mdm.recommend.stage1-top-n` · `stage2-top-n` | 단계별 추천 건수(1-100) | 5 |

- 범위를 벗어난 설정이 있으면 기동할 때 `IllegalStateException` 을 발생시켜 기동을 거절합니다(:127-155).
- 로컬 맥 `be-run.sh` 는 환경 변수가 없고 모델 파일(`model.onnx`·`tokenizer.json`)이 기본 폴더에 있으면 mdm 에만 `onnx` 를 켭니다. 모델은 `BE_KURE=v1`(기본)·`v3`·`none`(끔)으로 선택합니다. 모델을 바꿔 켜면 용어 벡터를 뒤에서 다시 계산합니다. 운영 기본값은 꺼짐입니다. 자세한 내용은 `docs/mdm/term-embedding.md` 를 참고하세요.

## 장애 대응

| 증상 | 원인 | 조치 |
|---|---|---|
| 「같은 표기·의미 번호의 용어가 이미 있습니다.」 | I6 중복 | 의미 번호를 바꾸거나 기존 용어를 수정 |
| 「조회한 뒤 이 용어가 변경되거나 삭제되었습니다. …」 | 조회 후 다른 화면·사용자가 같은 용어를 저장·삭제(`MDM001`) | 다시 조회한 뒤 수정 |
| 2차 후보가 나오지 않음 | 인코더가 꺼져 있거나 임베딩이 없음 | `mdm.embedding.encoder` 확인, 재인코딩 배치 실행 |
| 삭제한 용어가 추천에 남음 | 삭제 후 캐시 갱신 실패(경고 로그 `[termWriter] 캐시 갱신 실패`) | 앱을 재기동해 전체 재적재 |
| 다른 서버에서 저장한 용어가 추천에 없음 | 인스턴스별 캐시 | 그 인스턴스 재기동 |
| 약어를 바꿨는데 합성어 약어가 그대로 | 영향 확인에서 취소했거나, 구성 용어가 `PART_TERM_IDS` 에 없음 | 합성어 행의 `PART_TERM_IDS` 확인 후 다시 저장 |
| 용어를 바꿨는데 컬럼 이름이 그대로 | 확인 창의 「자동 변경 불가」 컬럼(손으로 고친 물리명, 지금 사전 분해와 `TERM_IDS` 불일치) | 컬럼 사전에서 그 컬럼을 다시 분해해 저장 |
| 「…컬럼 이름이 겹치거나 너무 길어져 저장할 수 없습니다.」 | 새 컬럼 이름이 다른 컬럼과 같거나 50자(물리명)·100자(논리명) 초과 | 문구의 컬럼을 컬럼 사전에서 먼저 정리하거나 약어를 바꿈 |
| 저장 뒤 전문·ERD 가 옛 물리명을 사용 | 확정본은 자동으로 바꾸지 않음(후속 조치) | 확인 창의 「후속 조치」 대상을 새 버전·DDL 로 반영 |
| 구성 용어를 삭제할 수 없음 | 합성어가 그 용어를 사용(결정 15) | 합성어의 구성 용어에서 빼고 저장한 뒤 삭제 |
| 저장이 `EMBEDDING 갱신 대상 행이 없다` 로 실패 | 저장 후 임베딩 UPDATE 0건 | 서버 로그의 termId 로 행 확인 |

## 확인 필요

- **삭제 참조 검사 없음**: 컬럼(`TB_MDM_COLUMN.TERM_IDS`)이 사용하는 용어도 삭제합니다(`TermMngService.java:530` 주석, TSK-04-04 인계 사항). 합성어의 구성 용어만 거절합니다(D-172).
- **필수 표시와 서버 검사**: 화면은 「의미 번호」가 숫자인지만 확인합니다(`page.tsx:212`). 소수도 통과해 서버 DTO(`Integer`)로 전달됩니다. 어떤 오류가 나는지는 실측하지 않았습니다.
- **배치 반복 멈춤 조건**: 화면은 `done` 을 받을 때까지 계속 호출합니다(`page.tsx:318-326`). 갱신이 계속 실패하는 행이 있으면 `processed` 가 0 인 상태로 반복할 수 있습니다(`TermMngService.java:716-726`).
- **옛 단일어 `_` 약어**: 결정 11 은 새 용어와 약어를 바꿀 때만 거절합니다. 옛 사전에서 올린 단일어(예: `EMP_ID`)는 약어를 그대로 두면 저장됩니다(:297 주석). 개편 용어집을 다시 올린 뒤 이 예외를 없앨지 정해야 합니다.
- **컬럼 논리명 길이**: D-174 ③ 은 「50자를 넘으면 막는다」입니다. 물리명(`PHYS_NAME` 50 CHAR)은 50자, 논리명은 컬럼 사전 저장과 같은 100자(`NamingRules.COLUMN_NAME_MAX`)로 검사합니다(`TermColumnCascade.assertNoClash` :120).
- **실데이터 검사**: 2026-12-21 로컬 사전(컬럼 6,841건, 용어 1,450건, mdm V22 전)에서 6,841건 모두 물리명이 맞습니다. 분해 대조만으로는 388건이 맞지 않았습니다(컬럼을 만든 뒤 「공급업체」·「확정자」 같은 더 긴 단일어 등록). 용어 ID 대조로 모두 맞췄습니다.
- **많이 쓰는 용어**: 「코드」는 컬럼 607건이 사용합니다. 약어를 바꾸면 저장 한 번에 컬럼 수정과 메타 기록(전문 사용처 조회 포함)을 컬럼마다 실행합니다.
- **번호 겹침**: `V20__term_part_ids.sql` 과 다른 브랜치(`master-code-module`)의 커밋 전 `V20__master_code_modules.sql` 이 같은 번호입니다. 늦게 dev 에 머지하는 쪽이 V21 로 바꿉니다.

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dma/termMng/page.tsx` | 조회·저장·삭제·재인코딩 배치 |
| 화면 | `…/termMng/TermDetailPane.tsx` | 상세 폼, 추천 그리드, 별칭으로 등록·동의어로 확정 |
| 화면 | `…/termMng/similar.ts` | 흐림(`termNear`)·저장 전 확인(`termSame`) 판정, 저장 경고 문구 |
| 화면 | `…/termMng/api.ts` · `types.ts` | OASIS 호출, 폼 모델 |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dma/termMng.bpmn` | action 분기 |
| 서비스 | `…/mdm/dma/termMng/service/TermMngService.java` · `TermSearchPrefilter.java` | 조회·저장·추천·배치 |
| 서비스 | `…/termMng/service/TermCompoundSupport.java` · `CompoundTermGraph.java` | 합성어 규칙·구성 그래프(D-172) |
| 공용 | `…/mdm/dma/support/TermWriter.java` · `TermRecommendationCache.java` | 쓰기 일원화, 추천 캐시 |
| 공용 | `…/mdm/dma/support/TermColumnCascade.java` · `…/dma/naming/ColumnRenamePlanner.java` | 용어 변경 때 컬럼 이름 함께 변경(D-174) |
| 공용 | `…/mdm/common/dictionary/ColumnPhysUsers.java` · `…/dmb/layout/LayoutPhysUsers.java` · `…/dma/erdEdit/service/ErdPhysUsers.java` | 후속 조치(옛 물리명을 쓰는 확정 전문·ERD) |
| 임베딩 | `…/mdm/common/embedding/` | 인코더(`Noop`·`OnnxKure`(KURE-v1·v3)·`DeterministicHash`), 점수 기준(`ScoreGuide`), 벡터 저장 |
| 모델 | `…/mdm/entity/MdmTerm.java` · `repository/MdmTermRepository.java` | 테이블 매핑 |
| 시험 | `src/backend/mdm/api/src/test/java/com/dongkuk/dmes/mdm/dma/termMng/TermMngServiceTest.java` · `src/frontend/m-mdm/tests/dma/termMng/` | 저장·추천 규칙, 화면 |
| 시험 | `…/lib/src/test/…/dma/termMng/service/TermMngCompoundTest.java` · `…/dma/naming/ColumnRenamePlannerTest.java` · `…/dma/support/TermColumnCascadeTest.java` · `…/api/src/test/…/dma/termMng/TermMngCompoundOasisHttpTest.java` | 합성어·컬럼 이름 함께 변경 |
