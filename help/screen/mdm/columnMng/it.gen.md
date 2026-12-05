<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. -->
# 컬럼 사전 소스·서비스·권한 (mdm:dma/columnMng)

자동으로 찾은 것입니다. 빠진 것이 있을 수 있습니다.

## 화면 소스

- `src/frontend/m-mdm/pages/dma/columnMng`
- `src/frontend/m-mdm/pages/dma/domainRegPop/api.ts` (함께 쓰는 소스)
- `src/frontend/m-mdm/pages/dma/termRegPop/api.ts` (함께 쓰는 소스)
- `src/frontend/m-mdm/pages/dmc/codeRegPop/api.ts` (함께 쓰는 소스)

## OASIS 서비스

- `/api/mdm/oasis/codeRegPop` — `search`
- `/api/mdm/oasis/columnMng` — `compare`, `save`, `search`, `view`
- `/api/mdm/oasis/domainRegPop` — `reg`, `search`
- `/api/mdm/oasis/ruleEdit` — `search`
- `/api/mdm/oasis/termRegPop` — `reg`, `search`

## BPMN

- `src/backend/mdm/api/src/main/resources/services/dma/columnMng.bpmn`
- `src/backend/mdm/api/src/main/resources/services/dma/domainRegPop.bpmn`
- `src/backend/mdm/api/src/main/resources/services/dma/termRegPop.bpmn`
- `src/backend/mdm/api/src/main/resources/services/dmc/codeRegPop.bpmn`
- `src/backend/mdm/api/src/main/resources/services/dme/ruleEdit.bpmn`

## Java 서비스

- `codeRegPopService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dmc/codeRegPop/service/CodeRegPopService.java`
- `columnMngService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dma/columnMng/service/ColumnMngService.java`
- `domainRegPopService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dma/domainRegPop/service/DomainRegPopService.java`
- `ruleEditService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dme/ruleEdit/service/RuleEditService.java`
- `termRegPopService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dma/termRegPop/service/TermRegPopService.java`

## 테이블

- `TB_MDM_COLUMN`
- `TB_MDM_COLUMN_SYSTEM`
- `TB_MDM_DOMAIN`
- `TB_MDM_RULE`
- `TB_MDM_RULE_ROW`
- `TB_MDM_RULE_TEST_CASE`
- `TB_MDM_RULE_VAR`
- `TB_MDM_RULE_VER`
- `TB_MDM_SYSTEM`
- `TB_MDM_TERM`

## 허용 동작

- 단추: `compare`, `save`, `search`, `view`
