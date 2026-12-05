<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. -->
# 위젯 관리 소스·서비스·권한 (mcm:csa/commWidgetMng)

자동으로 찾은 것입니다. 빠진 것이 있을 수 있습니다.

## 화면 소스

- `src/frontend/m-mcm/page-components/csa/commWidgetMng`

## OASIS 서비스

- `/api/mcm/oasis/commWidgetMng` — `delete`, `deleteDefaultTab`, `deleteLayout`, `loadDefaultTabs`, `loadLayout`, `reorderDefaultTabs`, `save`, `saveDefaultTab`, `saveLayout`, `search`, `searchDepts`, `searchLayouts`
- `/api/mcm/oasis/widgetDef` — `list`

## BPMN

- `src/backend/mcm/api/src/main/resources/services/csa/commWidgetMng.bpmn`
- `src/backend/mcm/api/src/main/resources/services/roleManagement/widgetDef.bpmn`

## Java 서비스

- `commWidgetDefaultTabService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/layout/service/CommWidgetDefaultTabService.java`
- `commWidgetLayoutService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/layout/service/CommWidgetLayoutService.java`
- `commWidgetMngService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/admin/service/CommWidgetMngService.java`
- `widgetDefService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/def/service/WidgetDefService.java`

## 테이블

- `TB_MCM_DEPT_INFO`
- `TB_MCM_SEC_USER_WIDGET`
- `TB_MCM_SEC_USER_WIDGET_TAB`
- `TB_MCM_WIDGET_DEF`
- `TB_MCM_WIDGET_DEFAULT_LAYOUT`
- `TB_MCM_WIDGET_DEFAULT_TAB`
- `TB_MCM_WIDGET_DEFAULT_TAB_ITEM`

## 허용 동작

- 단추: `delete`, `deleteDefaultTab`, `deleteLayout`, `loadDefaultTabs`, `loadLayout`, `previewQuery`, `reorderDefaultTabs`, `save`, `saveDefaultTab`, `saveLayout`, `search`, `searchDepts`, `searchLayouts`, `upload`
