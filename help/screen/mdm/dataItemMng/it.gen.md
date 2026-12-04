<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. -->
# 항목 편집 소스·서비스·권한 (mdm:dmd/dataItemMng)

자동으로 찾은 것입니다. 빠진 것이 있을 수 있습니다.

## 화면 소스

- `src/frontend/m-mdm/pages/dmd/dataItemMng`
- `src/frontend/m-mdm/pages/dmd/dataCsvUploadPop/api.ts` (함께 쓰는 소스)

## OASIS 서비스

- `/api/mdm/oasis/dataCateEdit` — `compare`, `delete`, `reg`, `restore`, `save`, `search`, `view`
- `/api/mdm/oasis/dataCsvUploadPop` — `save`, `validate`
- `/api/mdm/oasis/dataHistory` — `search`
- `/api/mdm/oasis/dataItemMng` — `delete`, `reg`, `restore`, `save`, `search`, `view`

## BPMN

- `src/backend/mdm/api/src/main/resources/services/dmd/dataCateEdit.bpmn`
- `src/backend/mdm/api/src/main/resources/services/dmd/dataCsvUploadPop.bpmn`
- `src/backend/mdm/api/src/main/resources/services/dmd/dataHistory.bpmn`
- `src/backend/mdm/api/src/main/resources/services/dmd/dataItemMng.bpmn`

## Java 서비스

- `dataCateEditService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dmd/dataCateEdit/service/DataCateEditService.java`
- `dataCsvUploadPopService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dmd/dataCsvUploadPop/service/DataCsvUploadPopService.java`
- `dataHistoryService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dmd/dataHistory/service/DataHistoryService.java`
- `dataItemMngService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dmd/dataItemMng/service/DataItemMngService.java`

## 테이블

- `TB_MDM_DATA`
- `TB_MDM_DATA_CATE_ITEM`
- `TB_MDM_DATA_ITEM`

## 허용 동작

- 단추: `delete`, `reg`, `restore`, `save`, `search`, `view`
