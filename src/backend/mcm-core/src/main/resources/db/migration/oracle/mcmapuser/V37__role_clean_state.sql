-- ============================================================
-- V37: 역할 정리 상태 표, 역할 관리 비슷함 · 정리 action 10개 허용 값 추가
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
-- 계약: docs/perm-bench/role-copy-dedup/phase5-contract.md §3.1 (D32 · D37, 가정 A6 · A7 · A8 · A9)
--
-- 1) TB_MCM_SEC_ROLE_CLEAN 새 표: 역할 정리 상태. 사람이 정한 상태만 저장한다.
--    KEEP = 「그대로 둠」(사유 필수, 그때 권한 지문 PERM_FP). 지금 지문과 다르면 다시 할 일이다.
--    DONE = 역할 관리 합치기 · 나누기 · 사용 안 함(applyRoleClean)으로 끈 역할.
--    TODO(할 일) · NONE 은 저장하지 않고 계산한다. 처음 행 없음(빈 표 = 모두 계산값).
--    TARGET_TP = 'ROLE' 만(그룹 정리는 나중, 그때 CK 를 넓힌다). TARGET_ID 는 TB_MCM_SEC_ROLE.ROLE_ID 논리 FK(외래 키 없음,
--    다른 권한 표와 같다). 쓰기 규칙(쓰는 코드가 지킴): KEEP 은 그 역할이 할 일일 때만, DONE 은 applyRoleClean 만 쓴다.
-- 2) 주석.
-- 3) 역할 관리(commRoleMng) action 10개 허용 값(V32 와 같은 방식, 이미 채운 DB 용).
--    읽기 8개: searchRoleCheck · searchRoleRank · searchRoleMap · checkRolePerms ·
--              searchRoleCompare · searchMergePlan · searchSplitPlan · searchRolePerm(작업대 조회 별칭)
--    쓰기 2개: saveCleanState · applyRoleClean
--    a) 오브젝트 허용 값에 10 토큰을 뒤에 붙인다(없을 때만). BTN_PERM 이 NULL 이면 기동 시더 몫이라 건드리지 않는다.
--    b) 역할 퍼미션: BTN_PERM 에 search 가 있는 줄 → 읽기 8개, save 가 있는 줄 → 쓰기 2개.
--       SYSADMIN 은 퍼미션 행 없이 계산한다(D13) — 손대지 않는다.
--
-- 재실행: DDL 은 자동 커밋이다. 중간에 실패하면 남은 문장만 손으로 이어서 실행한다. 3) 은 이미 토큰이 있는 줄이 조건에서 빠진다.
-- ============================================================

-- ── 1) TB_MCM_SEC_ROLE_CLEAN ────────────────────────────────
create table TB_MCM_SEC_ROLE_CLEAN (
    TARGET_TP varchar2(10 char) not null,
    TARGET_ID varchar2(30 char) not null,
    CLEAN_ST varchar2(10 char) not null,
    PERM_FP varchar2(64 char) not null,
    CLEAN_RSN varchar2(1000 char),
    APPLY_ID varchar2(22 char),
    PROC_USER_ID varchar2(30 char) not null,
    PROC_AT timestamp(6) not null,
    VER number(19,0) default 0,
    C_USR_ID varchar2(100 char),
    C_AT timestamp(6),
    C_SVC_ID varchar2(100 char),
    C_PGM_ID varchar2(100 char),
    U_USR_ID varchar2(100 char),
    U_AT timestamp(6),
    U_SVC_ID varchar2(100 char),
    U_PGM_ID varchar2(100 char),
    constraint PK_TB_MCM_SEC_ROLE_CLEAN primary key (TARGET_TP, TARGET_ID),
    constraint CK_TB_MCM_SEC_ROLE_CLEAN_TP check (TARGET_TP in ('ROLE')),
    constraint CK_TB_MCM_SEC_ROLE_CLEAN_ST check (CLEAN_ST in ('KEEP','DONE'))
);
create index IX_TB_MCM_SEC_ROLE_CLEAN_01 on TB_MCM_SEC_ROLE_CLEAN (PROC_AT);

-- ── 2) 주석 ─────────────────────────────────────────────────
COMMENT ON TABLE TB_MCM_SEC_ROLE_CLEAN IS '역할 정리 상태';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.TARGET_TP IS '대상 종류(ROLE 역할)';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.TARGET_ID IS '대상 아이디(역할 아이디)';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.CLEAN_ST IS '정리 상태(KEEP 그대로 둠, DONE 처리함)';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.PERM_FP IS '권한 지문(그때 역할 퍼미션 SHA-256 16진, 지금과 다르면 다시 할 일)';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.CLEAN_RSN IS '정리 사유(KEEP 필수)';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.APPLY_ID IS '권한 변경 이력 아이디(DONE)';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.PROC_USER_ID IS '처리자 아이디';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.PROC_AT IS '처리일시(KST)';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.VER IS '버전';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.C_USR_ID IS '생성자 아이디';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.C_AT IS '생성일시';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.C_SVC_ID IS '생성 서비스 아이디';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.C_PGM_ID IS '생성 프로그램 아이디';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.U_USR_ID IS '수정자 아이디';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.U_AT IS '수정일시';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.U_SVC_ID IS '수정 서비스 아이디';
COMMENT ON COLUMN TB_MCM_SEC_ROLE_CLEAN.U_PGM_ID IS '수정 프로그램 아이디';

-- ── 3a) 오브젝트 허용 값 ────────────────────────────────────

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',searchRoleCheck', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchRoleCheck,') = 0;

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',searchRoleRank', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchRoleRank,') = 0;

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',searchRoleMap', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchRoleMap,') = 0;

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',checkRolePerms', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',checkRolePerms,') = 0;

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',searchRoleCompare', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchRoleCompare,') = 0;

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',searchMergePlan', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchMergePlan,') = 0;

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',searchSplitPlan', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchSplitPlan,') = 0;

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',searchRolePerm', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchRolePerm,') = 0;

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',saveCleanState', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',saveCleanState,') = 0;

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',applyRoleClean', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',applyRoleClean,') = 0;

-- ── 3b) 역할 퍼미션 — search → 읽기 8개, save → 쓰기 2개 ──────

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',searchRoleCheck', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND UPPER(ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',search,') > 0
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchRoleCheck,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',searchRoleRank', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND UPPER(ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',search,') > 0
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchRoleRank,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',searchRoleMap', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND UPPER(ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',search,') > 0
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchRoleMap,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',checkRolePerms', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND UPPER(ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',search,') > 0
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',checkRolePerms,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',searchRoleCompare', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND UPPER(ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',search,') > 0
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchRoleCompare,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',searchMergePlan', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND UPPER(ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',search,') > 0
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchMergePlan,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',searchSplitPlan', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND UPPER(ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',search,') > 0
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchSplitPlan,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',searchRolePerm', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND UPPER(ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',search,') > 0
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchRolePerm,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',saveCleanState', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND UPPER(ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',save,') > 0
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',saveCleanState,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',applyRoleClean', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V37', U_SVC_ID = 'V37'
 WHERE OBJECT_ID = 'commRoleMng'
   AND UPPER(ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',save,') > 0
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',applyRoleClean,') = 0;

COMMIT;
