# D-162 구현 인계 — 마스터코드를 열거형 도메인처럼 쓰기

- 작성: 2026-12-02 맥 세션. 구현은 win30 또는 win144 에서 한다(사용자가 고른다). 두 PC 모두 `dev` 와 설계 폴더를 갖춰 두었다.
- 결정 정본: `docs/mdm/decisions.md` D-162. 검토 문서: https://claude.ai/artifact/BbqTjkinc3GaUZVwnBHDQw
- 설계 정본: `docs/mdm/design/basic/02-term-domain-column.md` 「마스터코드를 열거형 도메인처럼 쓰기 (D-162)」, 같은 파일 제약 관리·TB_MDM_COLUMN·TB_MDM_DOMAIN 끝 절, `04-master-code-deploy-full.md` 참조 방향·`code_len`.

## 1. 시작 조건

- 맥의 `jongik-sv/rule-calc-cond`(D-161, 룰 열 조건 계산식) 작업이 `origin/dev` 에 머지된 뒤 시작한다. 룰 화면·`RuleColumnsService` 를 같이 건드리므로 먼저 시작하면 충돌한다.
- 확인: `git fetch origin` 뒤 `git show origin/dev:docs/mdm/decisions.md` 에서 `## D-161` 이 한 줄 나오면 머지된 것이다(PowerShell `| Select-String '## D-161'`, cmd `| findstr "## D-161"`). 안 나오면 기다린다.
- `jongik-sv/grid-text-select-perf` 는 shared 그리드 성능 작업이다. D-162 와 겹치는 파일이 적다. 머지 여부와 상관없이 시작해도 된다.

## 2. 준비 상태

- `docs/mdm/design` 은 `.gitignore` 대상이다. 맥에서는 git 밖 폴더(`/Users/jji/project/mdm/docs/design`) 링크다. win30·win144 에는 2026-12-02 맥 사본을 그대로 복사해 두었다. 설계 문서를 고치면 끝날 때 맥으로 되돌려 보낸다(`scp` 로 `mac:/Users/jji/project/mdm/docs/design/...`). 맥 사본을 덮기 전에 맥 `design/basic/bak/` 에 날짜 붙은 사본을 둔다.
- 두 PC 모두 Oracle 컨테이너 `oracle-26ai-free`(1521, PDB L_MAIN)가 있고 `MDMAPUSER/dmes_password_123@localhost:1521/L_MAIN` 접속을 확인했다(win30 2026-12-02). 접속값은 코드 기본값이라 `DMES_ORA_*` 환경 변수 없이 된다. Flyway 마이그레이션·Oracle 시험을 그 PC 에서 돌린다. gradle 은 JDK 21.

## 3. 결정 요약 (D-162)

- 도메인과 마스터코드는 따로 둔다. 컬럼의 값 정의를 정할 때만 마스터코드를 열거형 도메인처럼 고른다.
- 컬럼의 마루 코드 참조 = 참조 칸 `REF_KIND = 'CODE'`, `REF_TARGET` = 마루 코드 ID, `REF_CATE_ID` = 카테고리(비우면 BASE). 마스터데이터 참조 `MASTER` 는 그대로다.
- 한 컬럼은 `DOMAIN_ID` 와 마루 코드 참조를 함께 갖지 않는다. 둘 다 필수 아님.
- 검증 = 코드 존재 유무 하나. 시스템이 `MASTER("<마루 코드>", "<카테고리>", value)` 를 만든다. 상속 없음, 좁히기 = 카테고리.
- 코드 컬럼 물리 타입 = 문자, 길이 = `TB_MDM_CODE.CODE_LEN`(새 칸, `LVL_CNT` 처럼 버전 밖 머리 값, 경미 수정). DDL·화면 입력 길이에만 쓴다.
- CODE 종류 도메인 폐지: `DOMAIN_KIND = 'CODE'`, `ck_md_domain_code`, 도메인의 `MARU_CODE_ID`·`CATE_ID`.
- **시험 단계라 깨져도 된다**(사용자 2026-12-02). 기존 CODE 도메인과 그것을 가리키던 컬럼·룰 변수 데이터 이관·호환은 하지 않는다. 지우고 정리한다.

## 4. 구현 범위 (D-162 후속 6항)

도메인 정의를 읽는 곳 조사(2026-12-02) 기준. 경로는 `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/` 아래.

1. **마이그레이션**(`flyway-migration-add` 스킬): `TB_MDM_CODE.CODE_LEN` 추가, `TB_MDM_COLUMN.REF_KIND` 에 CODE 허용, CODE 도메인 행 삭제, `DOMAIN_KIND` CODE·`ck_md_domain_code`·`MARU_CODE_ID`·`CATE_ID` 정리. 엔티티 `entity/MdmDomain`·`MdmColumn`·마스터코드 엔티티. 컬럼 순서 규칙 `scripts/db-order/column-order.json` 확인.
2. **컬럼 관리**(`dma/columnMng`, 화면 `m-mdm/pages/dma/columnMng`): 마루 코드·카테고리 고르기, 도메인과 배타, 저장 검사(마루 코드 있음 + 카테고리가 RELEASED 버전에서 유효).
3. **도메인 관리**(`dma/domainMng`, 화면 `m-mdm/pages/dma/domainMng`): CODE 종류 제거. `DomainRuleChecker`·`DomainDraft` 의 코드 참조 검사, D-057·D-159 구조 검사의 CODE 분기.
4. **룰**: `TB_MDM_RULE_VAR.DOMAIN_ID` 가 도메인을 직접 가리킨다(컬럼을 거치지 않음). 코드 변수가 마루 코드·카테고리를 어떻게 가리킬지 정한다(변수에 참조 칸을 둘지, 컬럼을 거칠지). 영향 파일: `common/rule/RuleCodeDomains`·`RuleVarTypeResolver`·`ResolvedVar`, `common/rule/check/ledger/CodeReferenceCheck`·`DomainRangeCheck`, `common/rule/definition/RuleDefinitionAssembler`, `dme/ruleEdit/service/RuleColumnsService`·`RuleViewService`(D-160 `codeOptions`·`codeCates`), `dme/ruleCalc/service/RuleCalcService`. 기존 코드 변수는 깨져도 된다. 정한 방식은 D-162 에 덧붙이거나 새 결정으로 남긴다.
5. **메타 피드·화면 공통**: `feed/metaFeed/service/MetaFeedPayloads`·`MetaFeedDictionary` 의 `codeRef` 출처를 유효 도메인 → 컬럼 참조 칸으로. 받는 쪽 `cactus-core/.../cactus/mdm/MdmColumnMeta`·`MdmDomainMeta`·`MdmValidator`, shared `mdm-meta/validate.ts`(`CODE` 검사)·`ColumnInfo` 툴팁. 실제 업무 검증 사용처는 mcm 공지사항(`NoticeMgmtService`, 화면 `lsh/noticeMgmt`) 하나다.
6. **레이아웃**(`dmb/layout`): `MdmLayoutItem` 고정 타입이 최상위 도메인 `DATA_TYPE` 이다. 코드 항목은 문자 + `CODE_LEN` 으로.
7. **문서**: 화면 기능설계서 `docs/mdm/screens/domainMng`·`columnMng`·`ruleEdit`, ERD 도구 쪽(`dma/erdEdit` `ErdDomainSpec`·`ErdColumnFill`)이 CODE 도메인을 가정하면 함께 고친다.

## 5. 작업 방식

- 저장소 규칙은 `RULE.md` 가 정본이다. 작업 분기 라우팅부터 따른다.
- 브랜치: `dev` 에서 `jongik-sv/d162-master-code-enum` 을 만든다. 끝나면 `dev` 에 머지하고 `origin dev` 로 push 한다. 주제 브랜치 강제 push 금지(rebase 했으면 옛 원격 브랜치를 지우고 새로 push).
- 커밋 때 `docs/idea.md` 변경이 있으면 항상 함께 커밋한다.
- 새 화면 부품이 도메인과 무관하면 `@dk-oasis/shared` 공통 컴포넌트로 등록한다(CLAUDE.md 공통 컴포넌트 행동강령).
- 사용자 답은 한국어로 한다.
