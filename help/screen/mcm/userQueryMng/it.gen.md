<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. -->
# 맞춤 레포트 관리 소스·서비스·권한 (mcm:cmq/userQueryMng)

자동으로 찾은 것입니다. 빠진 것이 있을 수 있습니다.

## 화면 소스

- `src/frontend/m-mcm/page-components/cmq/userQueryMng`
- `src/frontend/m-mcm/page-components/_userq/api.ts` (함께 쓰는 소스)
- `src/frontend/m-mcm/widget-types/_query/api.ts` (함께 쓰는 소스)

## OASIS 서비스

- `/api/mcm/oasis/commWidgetMng` — `previewQuery`
- `/api/mcm/oasis/userQueryMng` — `delete`, `get`, `previewQuery`, `save`, `saveAssign`, `search`, `searchAssign`, `searchDepts`, `searchUserList`, `validate`

## BPMN

- `src/backend/mcm/api/src/main/resources/services/cmq/userQueryMng.bpmn`
- `src/backend/mcm/api/src/main/resources/services/csa/commWidgetMng.bpmn`

## Java 서비스

- `commWidgetDefaultTabService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/layout/service/CommWidgetDefaultTabService.java`
- `commWidgetLayoutService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/layout/service/CommWidgetLayoutService.java`
- `commWidgetMngService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/widget/admin/service/CommWidgetMngService.java`
- `userQueryMngService` — `src/backend/mcm-core/src/main/java/com/dongkuk/dmes/mcm/userq/service/UserQueryMngService.java`

## 테이블

- `TB_MCM_DEPT_INFO`
- `TB_MCM_SEC_USER`
- `TB_MCM_SEC_USER_WIDGET`
- `TB_MCM_SEC_USER_WIDGET_TAB`
- `TB_MCM_USRQ_ASSIGN`
- `TB_MCM_USRQ_DEF`
- `TB_MCM_WIDGET_DEF`
- `TB_MCM_WIDGET_DEFAULT_LAYOUT`
- `TB_MCM_WIDGET_DEFAULT_TAB`
- `TB_MCM_WIDGET_DEFAULT_TAB_ITEM`

## 허용 동작

- 단추: `delete`, `get`, `previewQuery`, `save`, `saveAssign`, `search`, `searchAssign`, `searchDepts`, `searchUserList`, `validate`
