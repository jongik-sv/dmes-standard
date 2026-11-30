-- ============================================================
-- V30: 권한 작업대 역할 중복 방지 action 3개 허용 값 추가
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경 (역할 중복 방지 1단계, docs/perm-bench/role-copy-dedup/phase1-contract.md §2 R1 안 ②):
--   서버는 action 마다 권한키(module/oasis/objId/action)를 본다(EndpointPermissionFilter · UserPermCache,
--   역할 BTN_PERM ∩ 오브젝트 BTN_PERM). 권한 작업대(commPermBench)에 조회 action 3개가 생겼다.
--     searchObjRoles(이 화면을 가진 역할) · searchRoleSimilar(비슷한 역할 보고서) · searchRoleCompare(두 역할 비교)
--   기동 시더(fillObjPermIfNull)는 BTN_PERM 이 비었을 때만 쓰므로 이미 채운 DB 에는 이 파일이 넣는다.
--   1) 오브젝트 허용 값에 3 토큰을 뒤에 붙인다(없을 때만). BTN_PERM 이 NULL 이면 시더 몫이라 건드리지 않는다.
--   2) 작업대 직무 퍼미션 중 searchBench(기본 조회)를 가진 줄에 3 토큰을 붙인다(모두 조회 action).
--      SYSADMIN 은 퍼미션 행 없이 계산한다(D13) — 손대지 않는다.
--
-- 재실행: DML 만 있다. 이미 토큰이 있는 줄은 조건에서 빠진다.
-- ============================================================

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',searchObjRoles', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V30', U_SVC_ID = 'V30'
 WHERE OBJECT_ID = 'commPermBench'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchObjRoles,') = 0;

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',searchRoleSimilar', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V30', U_SVC_ID = 'V30'
 WHERE OBJECT_ID = 'commPermBench'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchRoleSimilar,') = 0;

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = BTN_PERM || ',searchRoleCompare', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V30', U_SVC_ID = 'V30'
 WHERE OBJECT_ID = 'commPermBench'
   AND BTN_PERM IS NOT NULL
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchRoleCompare,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',searchObjRoles', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V30', U_SVC_ID = 'V30'
 WHERE OBJECT_ID = 'commPermBench'
   AND UPPER(ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchBench,') > 0
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchObjRoles,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',searchRoleSimilar', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V30', U_SVC_ID = 'V30'
 WHERE OBJECT_ID = 'commPermBench'
   AND UPPER(ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchBench,') > 0
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchRoleSimilar,') = 0;

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = BTN_PERM || ',searchRoleCompare', VER = NVL(VER, 0) + 1, U_AT = SYSTIMESTAMP, U_USR_ID = 'FLYWAY', U_PGM_ID = 'V30', U_SVC_ID = 'V30'
 WHERE OBJECT_ID = 'commPermBench'
   AND UPPER(ROLE_ID) NOT IN ('SYSADMIN', 'ROLE_SYSADMIN')
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchBench,') > 0
   AND INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchRoleCompare,') = 0;

COMMIT;
