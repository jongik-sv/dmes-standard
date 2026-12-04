<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. -->
# 마루 코드 소스·서비스·권한 (mdm:dmc/codeMng)

자동으로 찾은 것입니다. 빠진 것이 있을 수 있습니다.

## 화면 소스

- `src/frontend/m-mdm/pages/dmc/codeMng`

## OASIS 서비스

- `/api/mdm/oasis/codeEdit` — `delete`, `execute`, `reg`, `restore`, `save`, `view`
- `/api/mdm/oasis/codeMng` — `reg`, `search`

## BPMN

- `src/backend/mdm/api/src/main/resources/services/dmc/codeEdit.bpmn`
- `src/backend/mdm/api/src/main/resources/services/dmc/codeMng.bpmn`

## Java 서비스

- `codeEditService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dmc/codeEdit/service/CodeEditService.java`
- `codeMngService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dmc/codeMng/service/CodeMngService.java`

## 테이블

- `TB_MDM_CODE`
- `TB_MDM_CODE_RECV`
- `TB_MDM_CODE_VER`
- `TB_MDM_DATA`

## 허용 동작

- 단추: `reg`, `search`
