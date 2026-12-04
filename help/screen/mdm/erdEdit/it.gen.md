<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. -->
# ERD 설계 소스·서비스·권한 (mdm:dma/erdEdit)

자동으로 찾은 것입니다. 빠진 것이 있을 수 있습니다.

## 화면 소스

- `src/frontend/m-mdm/pages/dma/erdEdit`

## OASIS 서비스

- `/api/mdm/oasis/erdEdit` — `compare`, `confirm`, `copy`, `delete`, `execute`, `import`, `lock`, `reg`, `restore`, `save`, `search`, `unlock`, `validate`, `view`
- `/api/mdm/oasis/ruleEdit` — `search`

## BPMN

- `src/backend/mdm/api/src/main/resources/services/dma/erdEdit.bpmn`
- `src/backend/mdm/api/src/main/resources/services/dme/ruleEdit.bpmn`

## Java 서비스

- `erdEditService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dma/erdEdit/service/ErdEditService.java`
- `ruleEditService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dme/ruleEdit/service/RuleEditService.java`

## 테이블

- `TB_MDM_COLUMN`
- `TB_MDM_COLUMN_SYSTEM`
- `TB_MDM_DOMAIN`
- `TB_MDM_ERD_CLAIM`
- `TB_MDM_ERD_CMD_LOG`
- `TB_MDM_ERD_DIAGRAM`
- `TB_MDM_ERD_DIAGRAM_NODE`
- `TB_MDM_ERD_DIAGRAM_ROUTE`
- `TB_MDM_ERD_EDITOR`
- `TB_MDM_ERD_MODEL`
- `TB_MDM_ERD_MODEL_VER`
- `TB_MDM_RULE`
- `TB_MDM_RULE_ROW`
- `TB_MDM_RULE_TEST_CASE`
- `TB_MDM_RULE_VAR`
- `TB_MDM_RULE_VER`
- `TB_MDM_TERM`

## 허용 동작

- 단추: `compare`, `confirm`, `copy`, `delete`, `execute`, `handover`, `import`, `lock`, `reg`, `restore`, `save`, `search`, `unlock`, `validate`, `view`
