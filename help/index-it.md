<!-- AUTO-GENERATED scripts/help/build-help.mjs — 직접 고치지 않는다. src-sha256=3b1ebb65d18f23637af2b206f9e4f7cd45c0885360a05dac65ae1a70992278f8 -->
# IT 담당자 도움말 목록

## 공통관리

- [AI 예약 — IT 담당자 안내](screen/mcm/aiAgentJob/it.md)
  AI 예약의 실행 흐름, 권한 판정, 설정, 장애 대응과 소스 위치를 설명합니다
  찾는 말: AI_DOC, DocAuthor, DocPlan, DocSources, DocPivot, DocPeriod, PLAN_JSON, 보고서 구성, 프롬프트, ONCE, 한 번만 실행, dispatchSample, AI_AGENT_ENABLED, aiAgentJob, AgentWorker, DONE_NOAI, BLOCKED, STOP_YN, make_schedule, 담당자 변경, changeOwner, 양식 고정, keepYn, CRON, 반복 예약으로 등록
- [AI 예약 — 소스·서비스·권한](screen/mcm/aiAgentJob/it.gen.md)
- [메뉴 관리 처리 흐름·저장 규칙](screen/mcm/commMenuMng/it.md)
  메뉴·메뉴 폴더 저장 규칙, 메뉴 ID 자동 부여, 장애 대응을 설명합니다
  찾는 말: 메뉴 저장 규칙, 메뉴 ID 자동 부여, 메뉴 순서, MENU_SEQ, 메뉴 폴더 삭제, 같은 폴더에 이 화면이 이미 있습니다, 모듈 폴더, FORM_URL 고정, MenuChangedEvent, MenuCatalog, 사이드바에 메뉴 안 보임
- [메뉴 관리 — 소스·서비스·권한](screen/mcm/commMenuMng/it.gen.md)
- [OBJECT 관리 처리 흐름·권한 계산](screen/mcm/commObjMng/it.md)
  OBJECT 저장 규칙, 허용 값과 권한 계산, 403 대응을 설명합니다
  찾는 말: 오브젝트 저장 규칙, 허용 값 계산, 권한 키, 403 원인, PERM_TOO_LONG, DUPLICATE_DATA, 오브젝트 삭제 거절, RoleChangedEvent, ObjPermCatalog, SYSTEM_CODE 권한 키
- [OBJECT 관리 — 소스·서비스·권한](screen/mcm/commObjMng/it.gen.md)
- [권한 작업대 처리 흐름·적용 검사](screen/mcm/commPermBench/it.md)
  초안 저장·적용 검사, 영향·비슷함 계산, 장애 대응을 설명합니다
  찾는 말: 초안 적용 순서, 기준 지문, PERM_CONFLICT, PERM_NEED_CONFIRM, PERM_SIM_SAME, PERM_SIM_REASON, PERM_SPLIT_LOSS, PERM_BUSY, PERM_DRAFT_CORRUPT, PERM_FORBIDDEN, RoleSimilarity, PermApplyService, 만료 소속 정리, AI_PERM, PermAiRules
- [권한 작업대 — 소스·서비스·권한](screen/mcm/commPermBench/it.gen.md)
- [PERMISSION 관리 처리 흐름·저장 규칙](screen/mcm/commPermMng/it.md)
  퍼미션 저장 검사, 허용 값 교집합, 거절 코드와 소스 위치를 설명합니다
  찾는 말: 퍼미션 저장 규칙, TB_MCM_SEC_ROLE_PERM, PERM_EMPTY_BTN, PERM_NOT_IN_OBJ, PERM_BAD_ROW, PERM_SYSADMIN, PERM_TEAM_STD_SENSITIVE, SYSADMIN_ONLY, 조회만 값, OBJ_READ_PERM, RoleChangedEvent, notifyPermChanged, AI_PERM, AI 권한, aiYn, canDoAiButton, 막힘 AI 권한, D48
- [PERMISSION 관리 — 소스·서비스·권한](screen/mcm/commPermMng/it.gen.md)
- [역할 그룹 관리 처리 흐름·저장 규칙](screen/mcm/commRoleGrpMng/it.md)
  역할 그룹 저장·삭제 규칙, 역할 추가·제외, 장애 대응을 설명합니다
  찾는 말: 역할 그룹 저장 규칙, 역할 그룹 삭제 안 됨, 0건 저장, PERM_DUP_ID, PERM_FORBIDDEN, PERM_TEAM_STD_SENSITIVE, LAST_SYSADMIN, SYSADMIN_ONLY, PERM_BUSY, RoleChangedEvent, SysadminGuard, cnt_skip
- [역할 그룹 관리 — 소스·서비스·권한](screen/mcm/commRoleGrpMng/it.gen.md)
- [역할 관리 처리 흐름·비슷함 검사·정리](screen/mcm/commRoleMng/it.md)
  역할·퍼미션 저장 규칙, 비슷한 역할 판정·정리, 장애 대응을 설명합니다
  찾는 말: 역할 저장 규칙, 퍼미션 저장 규칙, 비슷한 역할 판정, 역할 정리 상태, 권한 지문, PERM_SIM_SAME, PERM_SIM_REASON, ROLE_IN_USE, ROLE_DUP, PERM_NOT_IN_OBJ, PERM_EMPTY_BTN, PERM_CLEAN_NOT_TODO, applyRoleClean, RoleSimilarity, TB_MCM_SEC_ROLE_CLEAN
- [역할 관리 — 소스·서비스·권한](screen/mcm/commRoleMng/it.gen.md)
- [팀 기본 권한 처리 흐름·받는 그룹 계산](screen/mcm/commTeamStdMng/it.md)
  팀 표준 저장 규칙, 받는 그룹 계산, 인사 반영과 장애 대응을 설명합니다
  찾는 말: 팀 표준 저장, 받는 그룹 계산, 팀 소속, 이전 팀, 인사 제외, DEPT_GRP, TB_MCM_SEC_DEPT_ROLEGROUP, TB_MCM_SEC_USER_TEAM, PERM_TEAM_STD_SENSITIVE, PERM_NEED_CONFIRM, PERM_BUSY, VALIDATION_ERROR, NOMASTER, NOBASE
- [팀 기본 권한 — 소스·서비스·권한](screen/mcm/commTeamStdMng/it.gen.md)
- [사용자 관리 처리 흐름·계정 상태](screen/mcm/commUserMng/it.md)
  계정 저장·상태·퇴직·인계·인사 연동 규칙과 장애 대응을 설명합니다
  찾는 말: 계정 상태 계산, AccountState, 퇴직 처리 로직, 담당 데이터 인계, ERP 인사 연동, TB_MCM_SEC_HR_EVT, 임시 비밀번호, SELF_LOCKOUT, LAST_SYSADMIN, SYSADMIN_ONLY, HR_RETIRED, 0건 저장
- [사용자 관리 — 소스·서비스·권한](screen/mcm/commUserMng/it.gen.md)
- [사용자 권한 일괄 등록 처리 구조](screen/mcm/commUserRoleCopy/it.md)
  역할 그룹 복사의 서비스, 규칙, 테이블, 오류 원인을 설명합니다
  찾는 말: 역할 그룹 복사, RoleGroup 복사, commUserRoleCopyService, SaveRoleGroupCopy, MembershipGrants, TB_MCM_SEC_PERM_HIS, PermHistoryWriter, SYSADMIN_ONLY, RoleChangedEvent, cnt_save, 메뉴 사용 안 함, V36
- [사용자 권한 일괄 등록 — 소스·서비스·권한](screen/mcm/commUserRoleCopy/it.gen.md)
- [위젯 만드는 여러 가지 방법](screen/mcm/commWidgetMng/it.md)
  위젯 유형별 설정 칸과 등록 순서, 오류 문구를 설명합니다
- [업무 화면과 위젯 값 연결 안내](screen/mcm/commWidgetMng/it-link.md)
  값 채우기 설정과 화면·위젯의 값 연결 개발 방법을 설명합니다
- [위젯 관리 — 화면 로직](screen/mcm/commWidgetMng/it-logic.md)
  위젯 정의·기본 배치·기본 탭의 저장 규칙과 처리 흐름, 소스 위치를 설명합니다
  찾는 말: 위젯 정의 저장, WidgetDefSavedEvent, 기본 배치 저장, 기본 탭 채번, def-N, 위젯 삭제 거절, 쿼리 시험, previewQuery, CommWidgetMngService, WidgetDefConfigRules
- [위젯 관리 — 소스·서비스·권한](screen/mcm/commWidgetMng/it.gen.md)
- [도움말 화면 서버 동작·권한·배포](screen/mcm/helpDoc/it.md)
  도움말 조회 서버 동작, 열람 가능 문서 판정, 배포와 장애 대응을 설명합니다
  찾는 말: 도움말 서버, helpDoc read, readIt, 도움말이 안 보임, 볼 수 있는 도움말에는 없습니다, dmes.help.dir, HELP_DIR, HelpStore, HelpScreenCheck, verifyHelpDocs, 도움말 배포
- [도움말 — 소스·서비스·권한](screen/mcm/helpDoc/it.gen.md)
- [예약 작업 처리기·BPMN 만들기](screen/mcm/jobSchedMng/it.md)
  예약 작업이 실행할 처리기와 BPMN 서비스를 만드는 방법을 설명합니다
- [예약 작업 관리 — 화면 로직](screen/mcm/jobSchedMng/it-logic.md)
  예약 작업 저장·사용 변경·삭제·지금 실행의 서버 규칙과 소스 위치를 설명합니다
  찾는 말: 작업 저장 규칙, VER 충돌, 다른 사용자가 먼저 고쳤습니다, 지금 실행 접수, claimManual, NEXT_RUN_AT 재계산, 코드 작업 제약, JobSchedMngService, JobDefStore, 수집 값 쪽 나누기
- [예약 작업 관리 — 소스·서비스·권한](screen/mcm/jobSchedMng/it.gen.md)
- [MDM 캐시 관리 처리 흐름·캐시 동작](screen/mcm/mdmCacheMng/it.md)
  모듈 MDM 캐시의 상태 판정, 강제 기록·적재 흐름, 장애 대응을 설명합니다
  찾는 말: MDM 캐시, mdmMeta, metaFeed, 강제 기록, EVICT, RELOAD, TB_MDM_META_REV, appliedSeq, latestSeq, 최신 아님, 연결 안 됨, MDM027, MdmRevisionPoller, metaSignal, 캐시 수명
- [MDM 캐시 관리 — 소스·서비스·권한](screen/mcm/mdmCacheMng/it.gen.md)
- [공지사항 관리 처리 흐름·저장 규칙](screen/mcm/noticeMgmt/it.md)
  공지 저장 검증, 게시상태 전이, 게시 대상, 홈 노출 조건과 소스 위치를 설명합니다
  찾는 말: 공지 저장 규칙, TB_MCM_NOTICE, TB_MCM_NOTICE_TARGET, 공지번호 채번, 게시상태 전이, 허용되지 않는 상태 전이, HTML 소독, NoticeHtmlSanitizer, noticeBoard, 홈 공지 안 보임, MdmValidator
- [공지사항 관리 — 소스·서비스·권한](screen/mcm/noticeMgmt/it.gen.md)
- [화면 사용 통계 집계 방식·조회 동작](screen/mcm/screenUsageStat/it.md)
  사용 기록 수집, 일별 집계, 탭별 조회 규칙과 소스 위치를 설명합니다
  찾는 말: 화면 사용 기록, TB_MCM_SEC_SCREEN_USAGE_LOG, TB_MCM_SEC_SCREEN_USAGE_DAY, 일별 집계, screenUsageRollup, screenUsage/record, 미사용 화면 판정, 이용 이력 31일, 10000건, 열람 계산
- [화면 사용 통계 — 소스·서비스·권한](screen/mcm/screenUsageStat/it.gen.md)
- [조회 기본값 샘플 구성·저장 경로](screen/mcm/searchDefaultsSample/it.md)
  조회 기본값 샘플 화면의 구성, 저장 서비스와 테이블, 장애 대응을 설명합니다
  찾는 말: 조회 기본값 저장, secSrchDflt, savePage, resetPage, TB_MCM_SEC_USER_SRCH_DFLT, 조회 기본값 샘플 메뉴, search-dflt
- [조회 기본값 샘플 — 소스·서비스·권한](screen/mcm/searchDefaultsSample/it.gen.md)
- [맞춤 레포트 조회 실행 규칙·장애 대응](screen/mcm/userQuery/it.md)
  레포트 실행 때의 할당 확인, 호출 상한, 실행 기록과 장애 대응을 설명합니다
  찾는 말: 맞춤 레포트 실행, 쿼리를 찾을 수 없습니다, 잠시 후 다시 조회하세요, 쿼리 정의에 오류가 있습니다, 조회하지 못했습니다, 맞춤 레포트 실행 기록, 호출 상한, IDOR, UserQueryService
- [맞춤 레포트 조회 — 소스·서비스·권한](screen/mcm/userQuery/it.gen.md)
- [맞춤 레포트 관리 처리 흐름·검사 규칙](screen/mcm/userQueryMng/it.md)
  레포트 정의 저장 검사, SQL 검사, 할당 저장과 장애 대응을 설명합니다
  찾는 말: 맞춤 레포트 저장 규칙, SQL 검사, SqlGuard, 쓸 수 없는 낱말, 바인드 변수, 할당 저장, 다른 사람이 먼저 고쳤습니다, 이미 등록된 쿼리 ID, 출력 정의 mask, USRQ_CTG, TB_MCM_USRQ_DEF, TB_MCM_USRQ_ASSIGN, WidgetQueryRunner
- [맞춤 레포트 관리 — 소스·서비스·권한](screen/mcm/userQueryMng/it.gen.md)

## 마루 MDM

- [마스터 코드 버전 확정 처리 흐름·검사 규칙](screen/mdm/codeConfirm/it.md)
  마스터 코드 DRAFT 확정 검사 11행, 확정 트랜잭션, 거절 대응을 설명합니다
  찾는 말: 코드 확정 검사, 확정 거부, MDM008, MDM010, MDM014, HAS_CHANGES, 바뀐 행이 없습니다, 카테고리 해석, 보류, 공통 검사, MasterCodeConfirmChecks
- [버전 확정 — 소스·서비스·권한](screen/mdm/codeConfirm/it.gen.md)
- [코드 편집 처리 흐름·저장 검사](screen/mdm/codeItemEdit/it.md)
  마스터 코드 한 버전의 코드 행·카테고리 저장 규칙과 경미 수정을 설명합니다
  찾는 말: 코드 저장 거부, MDM022, MDM023, MDM012, 경미 수정, 코드 되돌리기, 선분, FROM_VER, TO_VER, 계층 칸, LVL_GAP, ATTR_WITHOUT_LABEL, 카테고리 소속, REGEX 카테고리, codeCateEdit, CodeItemEditService
- [코드 편집 — 소스·서비스·권한](screen/mdm/codeItemEdit/it.gen.md)
- [마스터 코드 관리 처리 흐름·버전 규칙](screen/mdm/codeMng/it.md)
  마스터 코드 등록, 헤더 저장, 버전 수명 주기와 삭제·폐기 규칙을 설명합니다
  찾는 말: 마스터 코드 등록 규칙, 계층 칸 수 줄이기, 코드 삭제 거절, 폐기, 새 버전, 복원, 확정 취소, 선점, 해제, MDM006, MDM007, MDM011, MDM013, codeEdit 권한, CodeEditService
- [마스터 코드 — 소스·서비스·권한](screen/mdm/codeMng/it.gen.md)
- [컬럼 사전 처리 흐름·저장 규칙](screen/mdm/columnMng/it.md)
  컬럼 저장 규칙, 분해·팝업 처리, 장애 대응과 소스 위치를 설명합니다
  찾는 말: 컬럼 저장 규칙, 컬럼 분해, compare, MDM016, MDM017, MDM018, MDM019, MDM020, 표준 관리자, MDM_STD_ADMIN, 시스템 별칭, TB_MDM_COLUMN_SYSTEM, 확정 대기, termRegPop, domainRegPop, codeRegPop, TB_MDM_META_REV, TERM_IDS, 용어 변경 컬럼 이름, D-174
- [컬럼 사전 — 소스·서비스·권한](screen/mdm/columnMng/it.gen.md)
- [항목 편집 — IT 담당자 안내](screen/mdm/dataItemMng/it.md)
  항목 선분 저장 규칙, 카테고리·CSV·이력 처리와 장애 대응을 설명합니다
  찾는 말: 선분 저장, row_version, ROW_VERSION_CONFLICT, 닫힌 키, CHK3, CHK5-1, 계층 대조, CSV 20열, dryRun, BASE 카테고리, RESERVED_CATEGORY, REGEX 카테고리, TABLE 소속, truncated, DataItemSaveCore, dataCateEdit, dataHistory, dataCsvUploadPop
- [항목 편집 — 소스·서비스·권한](screen/mdm/dataItemMng/it.gen.md)
- [마스터 데이터 — IT 담당자 안내](screen/mdm/dataMng/it.md)
  마스터 데이터 등록·헤더 저장·폐기 규칙, 잠금과 충돌 대응, 소스 위치를 설명합니다
  찾는 말: 마스터 데이터 등록 규칙, 마루 데이터, MDM011, MDM001, ROW_VERSION_CONFLICT, 이름 공간 충돌, 계층 칸 수 줄이기, 키 패턴 정규식, BASE 카테고리, dataEdit, 폐기된 마스터 데이터, auditVer
- [마스터 데이터 — 소스·서비스·권한](screen/mdm/dataMng/it.gen.md)
- [도메인 관리 — IT 담당자 안내](screen/mdm/domainMng/it.md)
  도메인 저장 검사, 상속 규칙, 하위 재검사, 삭제 이관과 소스 위치를 설명합니다
  찾는 말: 도메인 저장 거부, MDM015, ROW_VERSION_CONFLICT, R06, S01, S02, W01, 부모 연결 제거, 하위 재검사, 도메인 삭제, structure-change-allowed, DomainRuleChecker
- [도메인 관리 — 소스·서비스·권한](screen/mdm/domainMng/it.gen.md)
- [ERD 설계 명령 처리·버전·실시간 채널](screen/mdm/erdEdit/it.md)
  ERD 명령 저장 규칙, 표준 판정, 버전 확정, 실시간 채널과 장애 대응을 설명합니다
  찾는 말: ERD 명령, commandsJson, baseRev, rev, 거절 코드, CONFLICT, NOT_EDITOR, NEEDS_CHOICE, BAD_COMMAND, 표준 판정, ErdStandardJudge, 확정 검사, ErdConfirmCheck, DB 가져오기, DB_DIFF, APPLY_DIFF, SSE, ErdEventHub, 작업 중 표시, MDM029, MDM013, MDM014
- [ERD 설계 — 소스·서비스·권한](screen/mdm/erdEdit/it.gen.md)
- [전문 헤더 정의 — IT 담당자 안내](screen/mdm/headerMng/it.md)
  헤더 DRAFT 저장 규칙, EAI 잠금, 버전 단추와 거절 원인, 소스 위치를 설명합니다
  찾는 말: 헤더 저장 거부, LAYOUT_SAVE_REJECTED, L11, EAI 인코딩 잠금, 헤더 길이, 상대 오프셋, MDM003, MDM004, MDM006, MDM013, MDM028, 넘기기 준비 중, HeaderMngService
- [전문 헤더 정의 — 소스·서비스·권한](screen/mdm/headerMng/it.gen.md)
- [레이아웃 확정 — IT 담당자 안내](screen/mdm/layoutConfirm/it.md)
  전문·헤더 DRAFT 확정 검사, 확정 순서, 거절 원인과 소스 위치를 설명합니다
  찾는 말: 레이아웃 확정, 헤더 확정, 전문 확정, MDM010, MDM013, MDM014, MDM008, 동시 전환, SIMULTANEOUS, apply_from, 컬럼 속성 고정, CODE_PENDING, LayoutConfirmChecks
- [레이아웃 확정 — 소스·서비스·권한](screen/mdm/layoutConfirm/it.gen.md)
- [전문 레이아웃 — IT 담당자 안내](screen/mdm/layoutMng/it.md)
  전문 저장 검사, 길이 계산, 버전 단추와 장애 대응을 설명합니다
  찾는 말: 전문 저장 거부, LAYOUT_SAVE_REJECTED, L01, L09, L11, L12, L16, 시각 T, asOf, EAI 표준 헤더, 상수 재정의, 새 버전, 확정취소, MDM006, MDM013, LayoutDraftBuilder
- [전문 레이아웃 — 소스·서비스·권한](screen/mdm/layoutMng/it.gen.md)
- [기존 컬럼 관리 — IT 담당자 안내](screen/mdm/lgcColMng/it.md)
  기존 컬럼 적재·다듬기·분해 규칙과 장애 대응, 소스 위치를 설명합니다
  찾는 말: lgcColMngService, TB_MDM_LGC_COL, TB_MDM_LGC_LOAD, PROC_STAT, CLEAN_CMT, SPLIT_JSON, LegacyDescCleaner, 원본에 없음, MDM016, MDM_STD_ADMIN, MDM_STEWARD, 맵핑, TB_MDM_COL_MAP_RULE, V23, V53, 적재 회차, LOADING, confirmedPeers, repCandId, DUP, 겹쳐도 등록
- [기존 컬럼 관리 — 소스·서비스·권한](screen/mdm/lgcColMng/it.gen.md)
- [MDM 샘플 — IT 담당자 안내](screen/mdm/mdmSample/it.md)
  MDM 모듈 화면 적재 확인용 샘플의 구성, 등록, 장애 대응을 설명합니다
  찾는 말: mdmSample, MDM 샘플, 스캐폴드, MdmPageLayout, VersionStatusBadge, DraftLockBadge, MdmMenuSeeder
- [MDM 샘플 — 소스·서비스·권한](screen/mdm/mdmSample/it.gen.md)
- [룰 버전 확정 처리 흐름·검사 규칙](screen/mdm/ruleConfirm/it.md)
  룰 DRAFT 확정 검사 5행, 확정 트랜잭션, 거절 대응과 소스 위치를 설명합니다
  찾는 말: 룰 확정 검사, 확정 거부, MDM008, MDM010, MDM014, CONTRACT_CHANGED, RESULT_VAR_RELEASED, 적용 순서, 직전 RELEASED, VersionStateService confirm, RuleConfirmChecks
- [버전 확정 — 소스·서비스·권한](screen/mdm/ruleConfirm/it.gen.md)
- [룰 편집 처리 흐름·저장 검사](screen/mdm/ruleEdit/it.md)
  의사결정표·열 설정·테스트 케이스 저장 규칙과 값 테스트를 설명합니다
  찾는 말: 의사결정표 저장 거부, 열 설정 저장, 적중 정책, 기본 행, 테스트 케이스, 값 테스트, MDM021, MDM001, part TABLE, part COLUMNS, part CASE, RuleTableService, RuleColumnsService
- [룰 화면 — 소스·서비스·권한](screen/mdm/ruleEdit/it.gen.md)
- [룰 관리 처리 흐름·버전 규칙](screen/mdm/ruleMng/it.md)
  룰 등록, 헤더 저장, 버전 수명 주기와 선점 규칙, 거절 대응을 설명합니다
  찾는 말: 룰 등록 규칙, 새 버전 규칙, 선점, 해제, 확정 취소, 룰 폐기, MDM003, MDM004, MDM006, MDM013, MDM025, auditVer, RuleVersionService, RuleHeaderService
- [룰 — 소스·서비스·권한](screen/mdm/ruleMng/it.gen.md)
- [룰 세트 확정 처리 흐름·검사 규칙](screen/mdm/ruleSetConfirm/it.md)
  세트 버전 확정 검사 5항목, 확정 트랜잭션, 오류 대응과 소스 위치를 설명합니다
  찾는 말: 세트 확정 검사, FLOW_STRUCTURE, RULES_RELEASED, TEST_CASES, APPLY_FROM, MDM008, MDM010, MDM014, MDM007, 직전 RELEASED 닫기, 확정 경고 확인, 흐름 diff, RuleSetConfirmChecks
- [룰 세트 확정 — 소스·서비스·권한](screen/mdm/ruleSetConfirm/it.gen.md)
- [룰 세트 편집 처리 흐름·저장 규칙](screen/mdm/ruleSetEdit/it.md)
  세트 흐름 저장 규칙, 버전 조작, 디버그 실행, 장애 대응과 소스 위치를 설명합니다
  찾는 말: 세트 흐름 저장 규칙, FLOW_JSON, CALL_SET_IDS, 세트 저장 검사, MDM024, MDM001, MDM002, MDM003, MDM004, MDM006, MDM009, MDM013, MDM021, MDM025, MDM026, 세트 폐기 거부, CALLER_BROKEN, 자동 저장, 디버그 실행, RuleSetEditService
- [룰 세트 편집 — 소스·서비스·권한](screen/mdm/ruleSetEdit/it.gen.md)
- [룰 세트 조회·등록 처리 흐름](screen/mdm/ruleSetMng/it.md)
  룰 세트 목록 계산 칸, 등록 규칙, 오류 대응과 소스 위치를 설명합니다
  찾는 말: 룰 세트 등록 규칙, 세트 검사 계산, 표시 버전, 계산 상태, CREATED INUSE, RuleSetMngService, RuleSetIdRules, DUPLICATE_DATA, MDM013, 결과 변수 검색
- [룰 세트 — 소스·서비스·권한](screen/mdm/ruleSetMng/it.gen.md)
- [용어 관리 — IT 담당자 안내](screen/mdm/termMng/it.md)
  용어 저장 규칙, 유사어 추천 계산, 임베딩 재인코딩과 소스 위치를 설명합니다
  찾는 말: 용어 저장 규칙, 표기 의미 번호 중복, ENG_ABBR_DUP, 유사어 추천 점수, 임베딩, 재인코딩 배치, TermRecommendationCache, TermWriter, mdm.embedding.encoder, 합성어, PART_TERM_IDS, 구성 용어, impactConfirmed, COMPOUND_ABBR_CHANGED, COLUMNS_RENAMED, TermColumnCascade, 컬럼 이름 함께 변경, 자동 변경 불가, 후속 조치
- [용어 관리 — 소스·서비스·권한](screen/mdm/termMng/it.gen.md)
- [단위 마스터 — IT 담당자 안내](screen/mdm/unitMng/it.md)
  단위 저장·삭제 규칙, 환산 계산식, 거절 문구와 소스 위치를 설명합니다
  찾는 말: 단위 저장 규칙, 기준 단위 일관성, 환산 계산식, 단위 삭제 거절, MdmUnitReferenceSpi, UnitForbiddenCodes, NUMBER(18, 9), convertPreview
- [단위 마스터 — 소스·서비스·권한](screen/mdm/unitMng/it.gen.md)

## 물류

- [소모취소처리(샘플) — IT 담당자 안내](screen/mls/subMatConsumeCnl/it.md)
  서버 호출 없이 소모실적 표본을 문서로 묶어 취소 검사를 재현한 샘플 화면을 설명합니다
  찾는 말: 샘플 화면, mock data, m30-consume-cancel-rules, buildConsumeDocs, validateCancel, M302001090, 취소가능, 불량판정
- [소모취소처리(샘플) — 소스·서비스·권한](screen/mls/subMatConsumeCnl/it.gen.md)
- [소모실적 조회(샘플) — IT 담당자 안내](screen/mls/subMatConsumeInq/it.md)
  백엔드 없이 표본 자료를 필터링하는 샘플 화면의 동작과 소스 위치를 설명합니다
  찾는 말: 샘플 화면, mock data, m30-consumption-demo, M302001010, 판정사유 저장, 총 금액
- [소모실적 조회(샘플) — 소스·서비스·권한](screen/mls/subMatConsumeInq/it.gen.md)
- [소모보고(샘플) — IT 담당자 안내](screen/mls/subMatConsumeRpt/it.md)
  서버 호출 없이 소모 검사 규칙만 재현한 샘플 화면의 동작과 소스 위치를 설명합니다
  찾는 말: 샘플 화면, mock data, m30-consume-rules, m30-consume-report-demo, M302001050, validateCheckedRow, findEarlierStock, 특채판정, QR 소모
- [소모보고(샘플) — 소스·서비스·권한](screen/mls/subMatConsumeRpt/it.gen.md)
- [배차정보 조회(샘플) — IT 담당자 안내](screen/mls/subMatDispatchInq/it.md)
  백엔드 없이 표본 자료를 필터링하는 샘플 화면의 동작과 소스 위치를 설명합니다
  찾는 말: 샘플 화면, mock data, m30-mock-data, M301001010, 배차취소, 배차 상세 없음
- [배차정보 조회(샘플) — 소스·서비스·권한](screen/mls/subMatDispatchInq/it.gen.md)
- [배차등록(일반)(샘플) — IT 담당자 안내](screen/mls/subMatDispatchReg/it.md)
  서버 호출 없이 배차 임시저장 검사를 재현한 배차등록 샘플 화면을 설명합니다
  찾는 말: 샘플 화면, mock data, m30-dispatch-reg-rules, m30-dispatch-reg-demo, M301001020, validateDispatch, validateAlcTotal, byteLength, RFID, 배차총량
- [배차등록(일반)(샘플) — 소스·서비스·권한](screen/mls/subMatDispatchReg/it.gen.md)
- [수입검사대상 조회(샘플) — IT 담당자 안내](screen/mls/subMatInspTargetInq/it.md)
  백엔드 없이 표본 자료를 필터링하는 샘플 화면의 동작과 소스 위치입니다
  찾는 말: 샘플 화면, mock data, m30-mock-data, M301004020, 검사LOT판정, 성적서출력
- [수입검사대상 조회(샘플) — 소스·서비스·권한](screen/mls/subMatInspTargetInq/it.gen.md)
- [상하차실적처리(샘플) — IT 담당자 안내](screen/mls/subMatLoadRslt/it.md)
  서버 호출 없이 하차위치·번지·입문 검사를 재현한 상하차 샘플 화면을 설명합니다
  찾는 말: 샘플 화면, mock data, m30-load-rules, m30-load-demo, M301002020, isProcMismatch, validateAddress, serverCheckError, 하차위치
- [상하차실적처리(샘플) — 소스·서비스·권한](screen/mls/subMatLoadRslt/it.gen.md)
- [PO기준 입고(샘플) — IT 담당자 안내](screen/mls/subMatPoWhs/it.md)
  서버 호출 없이 PO 붙이기·분할 입고·저장 검사를 재현한 입고 샘플 화면을 설명합니다
  찾는 말: 샘플 화면, mock data, m30-po-whs-rules, m30-po-whs-demo, M301002040, applyPo, calcRemain, validateWhsSave, 복사본, PO잔량, pickPoRowId, doubleClickRow, aiDoubleClick
- [PO기준 입고(샘플) — 소스·서비스·권한](screen/mls/subMatPoWhs/it.gen.md)
- [재고현황(그룹별) 조회(샘플) — IT 담당자 안내](screen/mls/subMatStockGrpInq/it.md)
  백엔드 없이 표본 자료를 필터링하는 샘플 화면의 동작과 소스 위치를 설명합니다
  찾는 말: 샘플 화면, mock data, m30-mock-data, M303001010, 표본 자료, SampleNotice
- [재고현황(그룹별) 조회(샘플) — 소스·서비스·권한](screen/mls/subMatStockGrpInq/it.gen.md)

## 품질

- [사진 관리 — IT 담당자 안내](screen/mqc/photoMng/it.md)
  미디어 관리 서버(MMS)와의 연결, 권한, 저장 규칙, 장애 대응입니다
  찾는 말: MMS, 미디어 관리 서버, MMS_WAS_URL, MMS_CLIENT_KEY, 사진 업로드, 413, 용도 등록, 불량 유형 태그, image-gallery, ImageGroupList
- [사진 관리 — 소스·서비스·권한](screen/mqc/photoMng/it.gen.md)

## analog

- [DB 뷰어 검사 규칙·설정·장애 대응](screen/analog/dbViewer/it.md)
  DB 뷰어의 SQL 검사, 차단 표·칸, 설정과 장애 대응을 설명합니다
  찾는 말: DB 뷰어 설정, ANALOG_DB_URL, ANALOG_DB_ALLOWED_SCHEMAS, 허용되지 않은 스키마, 단일 테이블 조회만, DB 뷰어가 설정되지 않았습니다, DbViewerValidator, dbViewerAudit, ADR-0002
- [DB 뷰어 — 소스·서비스·권한](screen/analog/dbViewer/it.gen.md)
- [로그 뷰어 구성·설정·장애 대응](screen/analog/logViewer/it.md)
  로그 뷰어의 요청 경로, 로그 파일 설정, 상한과 장애 대응을 설명합니다
  찾는 말: 로그 뷰어 설정, analog-express, ANALOG_LOG_BASE_DIR, ANALOG_MODULES, 허용되지 않은 module, 로그 트리 분석 요청이 많습니다, 로그 동기화 실패, LogSearchController, analog 서버
- [로그 뷰어 — 소스·서비스·권한](screen/analog/logViewer/it.gen.md)

## 위젯

- [최근 회의 위젯 — IT 담당자 안내](widget/meeting/it.md)
  또박또박 대리 호출, 설정, 시험판 한계와 사용자별 전환 할 일을 설명합니다
  찾는 말: widgetExt, meetings, meetingSummary, MeetingService, WIDGET_MEETING_TOKEN, 또박또박, 협업자
