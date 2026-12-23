<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. -->
# 기존 컬럼 관리 소스·서비스·권한 (mdm:dma/lgcColMng)

자동으로 찾은 것입니다. 빠진 것이 있을 수 있습니다.

## 화면 소스

- `src/frontend/m-mdm/pages/dma/lgcColMng`
- `src/frontend/m-mdm/src/column-info/api.ts` (함께 쓰는 소스)

## OASIS 서비스

- `/api/mdm/oasis/columnMng` — `view`
- `/api/mdm/oasis/lgcColMng` — `candAdd`, `candAliasCancel`, `candAliasQuick`, `candCollect`, `candDelete`, `candHint`, `candHold`, `candRegister`, `candReject`, `candRelease`, `candRename`, `candSave`, `candSearch`, `candSplit`, `candView`, `clean`, `cleanSuggest`, `compoundAdd`, `compoundSuggest`, `dictSearch`, `editClean`, `inferStart`, `inferStatus`, `inferStop`, `mapCancel`, `mapSave`, `mapSaveBatch`, `refUpload`, `search`, `split`, `tables`, `targetAdd`, `targetRemove`, `targetSearch`, `termLookup`, `tokenSim`, `upload`, `uploadType`, `view`, `wordCut`

## BPMN

- `src/backend/mdm/api/src/main/resources/services/dma/lgcColMng.bpmn`

## Java 서비스

- `lgcCleanSuggestService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dma/lgcColMng/infer/LgcCleanSuggestService.java`
- `lgcColMngService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dma/lgcColMng/service/LgcColMngService.java`
- `lgcTermCandService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dma/lgcColMng/service/LgcTermCandService.java`

## 테이블

- `TB_M47_WK_INST_CCL`
- `TB_MDM_COLUMN`
- `TB_MDM_COL_MAP_RULE`
- `TB_MDM_DOMAIN`
- `TB_MDM_LGC_COL`
- `TB_MDM_LGC_LOAD`
- `TB_MDM_TERM`
- `TB_MDM_TERM_CAND`
- `TB_MDM_TERM_CAND_SRC`
- `TB_MDM_TERM_REF`

## 허용 동작

- 단추: `boundaryStart`, `candAdd`, `candAliasCancel`, `candAliasQuick`, `candCollect`, `candDelete`, `candHint`, `candHold`, `candRegister`, `candReject`, `candRelease`, `candRename`, `candSave`, `candSearch`, `candSplit`, `candView`, `clean`, `cleanSuggest`, `compoundAdd`, `compoundSuggest`, `dictSearch`, `domainDraft`, `editClean`, `exclude`, `groupSame`, `hold`, `inferStart`, `inferStatus`, `inferStop`, `mapCancel`, `mapSave`, `mapSaveBatch`, `mapSearch`, `numCancel`, `numReplace`, `refUpload`, `release`, `search`, `split`, `tables`, `targetAdd`, `targetRemove`, `targetSearch`, `termLookup`, `tokenSim`, `upload`, `uploadType`, `view`, `wordCut`
