---
이름: 용어 관리 — IT 담당자 안내
설명: 용어 저장 규칙, 유사어 추천 계산, 임베딩 재인코딩과 소스 위치를 설명합니다
찾는 말: [용어 저장 규칙, 표기 의미 번호 중복, ENG_ABBR_DUP, 유사어 추천 점수, 임베딩, 재인코딩 배치, TermRecommendationCache, TermWriter, mdm.embedding.encoder]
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
| 주 테이블 | `TB_MDM_TERM`(쓰기, `EMBEDDING`·`EMBEDDING_MODEL` 포함) |
| 트랜잭션 | BPMN 1회 호출 = 트랜잭션 1개. 서비스·`TermWriter` 에 `@Transactional` 없음(:51 주석) |
| 줄 번호 기준 | `6b36e0cda` |

## 업무 목적

- 데이터 표준의 기반인 용어(표기·의미 번호·정의·영문명·영문 약어)를 관리합니다.
- 표기가 같아도 뜻이 다르면 의미 번호로 구분합니다.
- 등록할 때 비슷한 용어를 추천해 중복 등록을 줄입니다. 1차는 글자 비교, 2차는 임베딩 의미 비교입니다.
- 컬럼 사전의 「용어 인라인 등록」 팝업(`termRegPop`)도 같은 `TermWriter`·캐시를 사용합니다.

| 상황 | 처리 | 다음 화면 |
|---|---|---|
| 새 용어 | 표기 입력 → 추천 후보 확인 → 저장 | 컬럼 사전 |
| 같은 뜻 용어 발견 | 새 용어면 후보의 [동의어로 등록](입력한 표기를 그 용어의 동의어로 저장), 기존 용어면 [동의어로 확정] | - |
| 임베딩 모델 교체·첫 구축 | [재인코딩 배치 실행] | - |

## 핵심 규칙

### 저장 규칙

`save` :204 에서 아래 규칙을 검사합니다.

- 표기·의미 번호·정의는 필수입니다(V-001-V-003, I7).
- (표기, 의미 번호)가 같은 다른 용어가 있으면 거절합니다(I6). DB 유일 인덱스 `UX_TB_MDM_TERM_NAME_SENSE` 도 같은 조건입니다.
- 영문 약어가 다른 용어와 같으면(대소문자 무시) 저장은 하고 경고 `ENG_ABBR_DUP` 만 반환합니다(I8).
- 동의어·별칭·사용 시스템은 쉼표 문자열로 받아 JSON 배열로 저장합니다.
- 새 용어이거나 표기·영문명 중 하나라도 바뀌면 임베딩을 다시 생성합니다(I12). 정의는 임베딩 입력이 아니므로 정의만 바뀌면 다시 생성하지 않습니다(D-171).
- 동의어가 다른 용어의 표기·동의어와 같으면(끝의 `(시스템)` 을 떼고 대소문자 무시) 저장은 하고 경고 `SYNONYM_CLASH` 와 문장 목록 `synonymWarnings`(최대 10줄 + 남은 건수)를 반환합니다(D-171 ④, `synonymClashWarnings` :340).
- 요청에 `synonymOf` 가 있으면 새 용어를 만들지 않고 그 용어의 동의어에 표기를 더합니다(D-171 ③, `addSynonym` :300). 「동의어로 등록 addSynonym」 절을 참고하세요.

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
- 임베딩 입력 = `{표기} ({영문명})`, 영문명이 없으면 `{표기}`(`TermWriter.buildEncodingInput` :95, D-171). 저장 벡터와 2차 질의가 같은 형식입니다. 모델 ID 끝은 `in2` 입니다.
- 추천 캐시는 현재 모델 ID 의 벡터만 적재합니다. 옛 형식(`in1`) 벡터는 재인코딩 배치가 끝날 때까지 2차 추천에서 빠집니다.
- 화면 기준(`similar.ts`): 2차 0.80 미만 행은 흐리게 표시합니다. 새 용어 저장 전에 추천을 다시 받아 1차 1.0(같은 표기·동의어·별칭·영문명) 또는 2차 0.85 이상이 있으면 한 번 확인합니다. 추천 호출이 실패하면 묻지 않고 저장합니다.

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
- **소스**: `save` :204-245
</details>

<details>
<summary>**P-02** 길이 검사</summary>

- **입력**: P-01 을 통과한 값과 JSON 으로 변환한 동의어·별칭·사용 시스템
- **처리**: 영문 약어는 50자(코드 포인트), 나머지 칸은 UTF-8 4000바이트로 검사합니다
- **출력**: 없음(통과)
- **예외**: `영문 약어은(는) 50자 이하여야 합니다.` · `{칸}은(는) 4000바이트(한글 약 1,333자)를 넘을 수 없습니다.`
- **소스**: :247-261 · `maxChars` :643 · `maxBytes` :650 · `common/support/MdmTextLimits.java`
</details>

<details>
<summary>**P-03** 저장·임베딩·캐시 갱신</summary>

- **입력**: 값을 채운 entity, 재인코딩 여부
- **처리**:
  1. `saveAndFlush` 로 저장합니다. 뒤에 실행하는 네이티브 UPDATE 가 행을 찾을 수 있게 하기 위해서입니다
  2. 재인코딩 대상이면 `EMBEDDING` 을 먼저 비웁니다. 인코더가 켜져 있으면 벡터를 생성해 `EMBEDDING`·`EMBEDDING_MODEL` 에 저장합니다
  3. 커밋 후 추천 캐시에서 이 용어만 다시 조회합니다
- **출력**: `termId`·`warnings`·`synonymWarnings`. 화면이 약어 경고 「영문 약어 `X` 이 이미 다른 용어에서 쓰이고 있습니다.」와 동의어 겹침 문장을 표시하고 다시 조회합니다
- **예외**: 임베딩 갱신 행이 1건이 아니면 `IllegalStateException`(전체 롤백). 캐시 갱신에 실패하면 경고 로그만 기록하고 저장은 성공합니다
- **소스**: :263-292 · `TermWriter.save` :44 · `afterCommitOrNow` :111 · `runCacheUpdate` :138
</details>

### 동의어로 등록 addSynonym

<details>
<summary>**P-03b** [동의어로 등록]</summary>

- **입력**: `synonymOf`(대상 용어 ID), `termName`(더할 말). 권한은 `save` 와 같습니다
- **처리**:
  1. 빈 말, 쉼표가 든 말, 대상 용어 표기와 같은 말은 거절합니다
  2. 이미 그 용어의 동의어면 저장하지 않고 경고 `SYNONYM_EXISTS` 를 반환합니다
  3. 동의어 끝에 더하고 저장합니다. 한 트랜잭션 안에서 대상 용어를 읽고 더하므로 화면 값으로 덮어쓰지 않습니다. 동의어는 임베딩 입력이 아니므로 재인코딩하지 않습니다
  4. 다른 용어와 겹치면 `SYNONYM_CLASH`·`synonymWarnings` 를 함께 반환합니다
- **출력**: `termId`(대상 용어)·`warnings`·`synonymWarnings`. 화면은 알림 후 목록을 다시 조회하고 상세 칸을 비웁니다
- **예외**: `동의어로 더할 표기가 없습니다.` · `쉼표(,)가 든 말은 동의어로 더할 수 없습니다.` · `동의어를 더할 용어를 찾을 수 없습니다.`
- **소스**: `addSynonym` :300 · `synonymClashWarnings` :340 · 화면 `page.tsx`
</details>

### 삭제·재인코딩

<details>
<summary>**P-04** 삭제</summary>

- **입력**: `termId`
- **처리**: 행을 조회해 `TermWriter.delete` 로 삭제하고, 커밋 후 캐시에서 제거합니다
- **출력**: `cntMerge` = 1
- **예외**: `삭제할 용어가 없습니다.` · `삭제 대상 용어를 찾을 수 없습니다.` 컬럼이 이 용어를 사용하는지는 확인하지 않습니다(:402 주석, D13)
- **소스**: `delete` :396-409 · `TermWriter.delete` :67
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
- **소스**: `reencodeBatch` :572-596 · `TermWriter.reencode` :78 · `TermEmbeddingRepository.findStaleTermIds` :86 · 화면 `handleReencodeBatch` :254
</details>

## 조회 동작

| action | 메서드 | 조회 대상 | 처리 내용 |
|---|---|---|---|
| `search` | `search` :146 | TB_MDM_TERM | 조건이 없고 `limit` 이 있으면 TERM_ID 순으로 앞 `limit` 건과 전체 건수(`truncated`)를 반환. 그 외에는 `TermSearchPrefilter` 로 DB 에서 먼저 좁히고 Java 에서 최종 판정 |
| `compare` | `recommend` :420 | 추천 캐시(메모리) | 1차·2차 후보를 합쳐 `candidates`·`stage2Enabled` 로 반환합니다 |

- 검색어는 표기·영문 약어·동의어·별칭에서 대소문자 무시 부분 일치로 찾습니다. 사용 시스템은 원소별 대소문자 무시 일치, 맥락은 부분 일치입니다(:163-193).
- [조회] 는 `FIRST_SEARCH_LIMIT`(1000건) 상한을 적용합니다. [전체 보기] 는 상한 없이 호출합니다. 처음 진입할 때 자동 조회하지 않습니다.
- 표기·정의·영문명·추천 개수가 바뀌면 화면은 300ms 후 `compare` 를 호출하고 이전 요청은 취소합니다. 추천에 실패해도 화면에 알리지 않습니다(`TermDetailPane.tsx` :143-163).
- 2차 후보는 응답의 `stage2Enabled` 가 true 일 때만 그리드에 표시됩니다.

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
| `EMBEDDING` · `EMBEDDING_MODEL` | 없음 | BLOB · 100 CHAR | 2차 추천 벡터, 모델 ID |

- 근거: `V1__baseline.sql` :947, :1011(`src/backend/mdm/api/src/main/resources/db/migration/mdm/oracle/`), `entity/MdmTerm.java`.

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
| `mdm.recommend.stage1-top-n` · `stage2-top-n` | 단계별 추천 건수(1-100) | 5 |

- 범위를 벗어난 설정이 있으면 기동할 때 `IllegalStateException` 을 발생시켜 기동을 거절합니다(:113-130).
- 로컬 맥 `be-run.sh` 는 환경 변수가 없고 모델 파일(`model.onnx`·`tokenizer.json`)이 기본 폴더에 있으면 mdm 에만 `onnx` 를 켭니다. 끄려면 `MDM_EMBEDDING_ENCODER=none` 을 지정합니다. 운영 기본값은 꺼짐입니다. 자세한 내용은 `docs/mdm/term-embedding.md` 를 참고하세요.

## 장애 대응

| 증상 | 원인 | 조치 |
|---|---|---|
| 「같은 표기·의미 번호의 용어가 이미 있습니다.」 | I6 중복 | 의미 번호를 바꾸거나 기존 용어를 수정 |
| 2차 후보가 나오지 않음 | 인코더가 꺼져 있거나 임베딩이 없음 | `mdm.embedding.encoder` 확인, 재인코딩 배치 실행 |
| 삭제한 용어가 추천에 남음 | 삭제 후 캐시 갱신 실패(경고 로그 `[termWriter] 캐시 갱신 실패`) | 앱을 재기동해 전체 재적재 |
| 다른 서버에서 저장한 용어가 추천에 없음 | 인스턴스별 캐시 | 그 인스턴스 재기동 |
| 저장이 `EMBEDDING 갱신 대상 행이 없다` 로 실패 | 저장 후 임베딩 UPDATE 0건 | 서버 로그의 termId 로 행 확인 |

## 확인 필요

- **삭제 참조 검사 없음**: 컬럼(`TB_MDM_COLUMN.TERM_IDS`)이 사용하는 용어도 삭제합니다(`TermMngService.java:402` 주석, TSK-04-04 인계 사항).
- **필수 표시와 서버 검사**: 화면은 「의미 번호」가 숫자인지만 확인합니다(`page.tsx:170`). 소수도 통과해 서버 DTO(`Integer`)로 전달됩니다. 어떤 오류가 나는지는 실측하지 않았습니다.
- **배치 반복 멈춤 조건**: 화면은 `done` 을 받을 때까지 계속 호출합니다(`page.tsx:258-268`). 갱신이 계속 실패하는 행이 있으면 `processed` 가 0 인 상태로 반복할 수 있습니다(`TermMngService.java:581-592`).

## 소스 위치

| 층 | 경로 | 역할 |
|---|---|---|
| 화면 | `src/frontend/m-mdm/pages/dma/termMng/page.tsx` | 조회·저장·삭제·재인코딩 배치 |
| 화면 | `…/termMng/TermDetailPane.tsx` | 상세 폼, 추천 그리드, 동의어로 등록·확정 |
| 화면 | `…/termMng/similar.ts` | 흐림(0.80)·저장 전 확인(0.85) 기준, 저장 경고 문구 |
| 화면 | `…/termMng/api.ts` · `types.ts` | OASIS 호출, 폼 모델 |
| 서비스 | `src/backend/mdm/api/src/main/resources/services/dma/termMng.bpmn` | action 분기 |
| 서비스 | `…/mdm/dma/termMng/service/TermMngService.java` · `TermSearchPrefilter.java` | 조회·저장·추천·배치 |
| 공용 | `…/mdm/dma/support/TermWriter.java` · `TermRecommendationCache.java` | 쓰기 일원화, 추천 캐시 |
| 임베딩 | `…/mdm/common/embedding/` | 인코더(`Noop`·`OnnxKure`·`DeterministicHash`), 벡터 저장 |
| 모델 | `…/mdm/entity/MdmTerm.java` · `repository/MdmTermRepository.java` | 테이블 매핑 |
| 시험 | `src/backend/mdm/api/src/test/java/com/dongkuk/dmes/mdm/dma/termMng/TermMngServiceTest.java` · `src/frontend/m-mdm/tests/dma/termMng/` | 저장·추천 규칙, 화면 |
