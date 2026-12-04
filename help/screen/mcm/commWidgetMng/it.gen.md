<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. -->
# 위젯 관리 소스·서비스·권한 (mcm:csa/commWidgetMng)

자동으로 찾은 것입니다. 빠진 것이 있을 수 있습니다.

## 화면 소스

- `src/frontend/m-mcm/page-components/csa/commWidgetMng`
- `src/frontend/m-mcm/lib/help/load-help-markdown.ts` (함께 쓰는 소스)
- `src/frontend/m-mcm/page-components/home/api.ts` (함께 쓰는 소스)
- `src/frontend/m-mcm/widget-types/_ext/api.ts` (함께 쓰는 소스)
- `src/frontend/m-mcm/widget-types/_query/api.ts` (함께 쓰는 소스)
- `src/frontend/m-mcm/widget-types/chat/chat-model.ts` (함께 쓰는 소스)
- `src/frontend/m-mcm/widget-types/memo/memo-model.ts` (함께 쓰는 소스)
- `src/frontend/m-mcm/widget-types/rule-calc/api.ts` (함께 쓰는 소스)
- `src/frontend/m-mcm/widgets/home/quickLinks/widget.tsx` (함께 쓰는 소스)

## OASIS 서비스

- `/api/mcm/oasis/commWidgetMng` — `delete`, `deleteDefaultTab`, `deleteLayout`, `loadDefaultTabs`, `loadLayout`, `previewQuery`, `reorderDefaultTabs`, `save`, `saveDefaultTab`, `saveLayout`, `search`, `searchDepts`, `searchLayouts`
- `/api/mcm/oasis/noticeBoard` — `search`
- `/api/mcm/oasis/secFavorite` — `search`
- `/api/mcm/oasis/secUser` — `myButtonEndpoints`
- `/api/mcm/oasis/widgetChat` — `history`, `reset`, `send`
- `/api/mcm/oasis/widgetData` — `run`
- `/api/mcm/oasis/widgetDef` — `list`
- `/api/mcm/oasis/widgetExt` — `exchange`, `options`, `weather`
- `/api/mcm/oasis/widgetMemo` — `load`, `save`
- `/api/mdm/oasis/ruleCalc` — `execute`, `search`, `view`

## BPMN

- `src/backend/mcm/api/src/main/resources/services/csa/commWidgetMng.bpmn`
- `src/backend/mcm/api/src/main/resources/services/lsh/noticeBoard.bpmn`
- `src/backend/mcm/api/src/main/resources/services/roleManagement/secFavorite.bpmn`
- `src/backend/mcm/api/src/main/resources/services/roleManagement/widgetChat.bpmn`
- `src/backend/mcm/api/src/main/resources/services/roleManagement/widgetData.bpmn`
- `src/backend/mcm/api/src/main/resources/services/roleManagement/widgetDef.bpmn`
- `src/backend/mcm/api/src/main/resources/services/roleManagement/widgetExt.bpmn`
- `src/backend/mcm/api/src/main/resources/services/roleManagement/widgetMemo.bpmn`
- `src/backend/mcm/api/src/main/resources/services/security/secUser.bpmn`
- `src/backend/mdm/api/src/main/resources/services/dme/ruleCalc.bpmn`

## Java 서비스

- `commWidgetDefaultTabService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/layout/service/CommWidgetDefaultTabService.java`
- `commWidgetLayoutService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/layout/service/CommWidgetLayoutService.java`
- `commWidgetMngService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/admin/service/CommWidgetMngService.java`
- `noticeBoardService` — `src/backend/mcm/lib/src/main/java/com/dongkuk/dmes/mcm/notice/noticeBoard/service/NoticeBoardService.java`
- `ruleCalcService` — `src/backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dme/ruleCalc/service/RuleCalcService.java`
- `secFavoriteService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/favorite/service/SecFavoriteService.java`
- `secUserService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/security/service/SecUserService.java`
- `widgetChatService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/chat/service/WidgetChatService.java`
- `widgetDataService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/data/WidgetDataService.java`
- `widgetDefService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/def/service/WidgetDefService.java`
- `widgetExtService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/ext/WidgetExtService.java`
- `widgetMemoService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/memo/service/WidgetMemoService.java`

## 테이블

- `TB_MCM_DEPT_INFO`
- `TB_MCM_JOB_COLLECT_DATA`
- `TB_MCM_JOB_DEF`
- `TB_MCM_NOTICE`
- `TB_MCM_SEC_DEPT_ROLEGROUP`
- `TB_MCM_SEC_MENU`
- `TB_MCM_SEC_MENU_FLD`
- `TB_MCM_SEC_OBJ`
- `TB_MCM_SEC_PERM`
- `TB_MCM_SEC_ROLE`
- `TB_MCM_SEC_ROLEGROUP`
- `TB_MCM_SEC_ROLEGROUP_MAPPING`
- `TB_MCM_SEC_ROLE_MAPPING`
- `TB_MCM_SEC_ROLE_PERM`
- `TB_MCM_SEC_USER`
- `TB_MCM_SEC_USER_FAVORITE`
- `TB_MCM_SEC_USER_FAVORITE_FOLD`
- `TB_MCM_SEC_USER_MAPPING`
- `TB_MCM_SEC_USER_PWD`
- `TB_MCM_SEC_USER_PWD_HIS`
- `TB_MCM_SEC_USER_TEAM`
- `TB_MCM_SEC_USER_WIDGET`
- `TB_MCM_SEC_USER_WIDGET_CHAT`
- `TB_MCM_SEC_USER_WIDGET_MEMO`
- `TB_MCM_SEC_USER_WIDGET_TAB`
- `TB_MCM_WIDGET_DEF`
- `TB_MCM_WIDGET_DEFAULT_LAYOUT`
- `TB_MCM_WIDGET_DEFAULT_TAB`
- `TB_MCM_WIDGET_DEFAULT_TAB_ITEM`
- `TB_MDM_COLUMN`
- `TB_MDM_DATA`
- `TB_MDM_DATA_ITEM`
- `TB_MDM_DOMAIN`
- `TB_MDM_RULE`
- `TB_MDM_RULE_SET`
- `TB_MDM_RULE_SET_VER`
- `TB_MDM_RULE_VAR`
- `TB_MDM_RULE_VER`

## 허용 동작

- 단추: `delete`, `deleteDefaultTab`, `deleteLayout`, `loadDefaultTabs`, `loadLayout`, `previewQuery`, `reorderDefaultTabs`, `save`, `saveDefaultTab`, `saveLayout`, `search`, `searchDepts`, `searchLayouts`, `upload`
