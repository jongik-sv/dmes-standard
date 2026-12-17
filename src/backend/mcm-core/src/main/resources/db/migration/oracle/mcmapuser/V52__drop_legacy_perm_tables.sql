-- ============================================================
-- V52: 옛 권한 표 3개 폐기 — TB_MCM_SEC_PERM · TB_MCM_SEC_ROLE_MAPPING · TB_MCM_SEC_USER_ROLL_HIS
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경 (사용자 결정 2026-12-17, 쓰지 않는 MCM 표 정리):
--   - TB_MCM_SEC_PERM(권한 묶음)·TB_MCM_SEC_ROLE_MAPPING(역할×오브젝트×묶음): 권한 판정은 2026-11-27 부터 TB_MCM_SEC_ROLE_PERM 으로 한다
--     (V20·V21). 두 표는 되돌림 설정(mcm.security.perm-model=legacy)용으로만 남아 있었다. 그 설정과 코드·기동 시드는 이 버전과 함께 지웠다.
--     값은 V21·V26 이 이미 옮겼다. 다시 옮기지 않는다.
--   - TB_MCM_SEC_USER_ROLL_HIS(사용자 역할 이력): 쓰기만 하고 읽는 곳이 없었다. 역할 그룹을 주고 뺀 이력은 공용 권한 이력
--     (TB_MCM_SEC_PERM_HIS·_DTL, V51)이 남긴다. 옛 행은 시험 자료라 옮기지 않는다(로컬 19행, 개발 서버 13행, 모두 admin 처리).
--   - 세 표에 걸린 FK·의존 객체·권한은 없다(로컬·개발 서버 L_MAIN, 2026-12-16 확인).
--
-- 하는 일(순서대로):
--   1) 역할 관리(commRoleMng)에서 없앤 동작 searchCmPerm·searchObjectLov 를 오브젝트 허용 값과 역할 권한(버튼·AI)에서 뺀다.
--      두 동작은 화면이 부르지 않았고, 앞의 것은 지우는 표를 읽었다. commPermMng 의 searchCmPerm 과는 상관없다.
--      뺀 뒤 버튼이 하나도 남지 않는 역할 권한 행은 지운다(버튼 없는 권한 행 금지, D14).
--   2) 표 3개를 PURGE 로 지운다(V43·V44 와 같은 이유 — 휴지통 객체가 Flyway clean 을 깨뜨리지 않게).
--
-- 되돌리기: 이 버전을 적용한 DB 에서는 옛 프로그램(세 표의 엔티티가 있는 버전)이 기동하지 않는다. 적용 전에 백업한다.
-- 멱등: 동작 이름·표가 이미 없으면 건너뛴다. 이미 적용된 V 파일은 수정하지 않는다.
-- ============================================================

-- ── 1. 없앤 동작 이름 빼기 ─────────────────────────────────────

UPDATE TB_MCM_SEC_OBJ
   SET BTN_PERM = TRIM(BOTH ',' FROM REPLACE(REPLACE(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchCmPerm,', ','), ',searchObjectLov,', ','))
     , VER = NVL(VER, 0) + 1
     , U_AT = SYSTIMESTAMP
     , U_USR_ID = 'FLYWAY'
     , U_PGM_ID = 'V52'
     , U_SVC_ID = 'V52'
 WHERE OBJECT_ID = 'commRoleMng'
   AND (INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchCmPerm,') > 0
        OR INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchObjectLov,') > 0);

DELETE FROM TB_MCM_SEC_ROLE_PERM
 WHERE OBJECT_ID = 'commRoleMng'
   AND REPLACE(BTN_PERM, ' ', '') IN ('searchCmPerm', 'searchObjectLov', 'searchCmPerm,searchObjectLov', 'searchObjectLov,searchCmPerm');

UPDATE TB_MCM_SEC_ROLE_PERM
   SET BTN_PERM = TRIM(BOTH ',' FROM REPLACE(REPLACE(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchCmPerm,', ','), ',searchObjectLov,', ','))
     , AI_PERM = TRIM(BOTH ',' FROM REPLACE(REPLACE(',' || REPLACE(AI_PERM, ' ', '') || ',', ',searchCmPerm,', ','), ',searchObjectLov,', ','))
     , VER = NVL(VER, 0) + 1
     , U_AT = SYSTIMESTAMP
     , U_USR_ID = 'FLYWAY'
     , U_PGM_ID = 'V52'
     , U_SVC_ID = 'V52'
 WHERE OBJECT_ID = 'commRoleMng'
   AND (INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchCmPerm,') > 0
        OR INSTR(',' || REPLACE(BTN_PERM, ' ', '') || ',', ',searchObjectLov,') > 0
        OR INSTR(',' || REPLACE(AI_PERM, ' ', '') || ',', ',searchCmPerm,') > 0
        OR INSTR(',' || REPLACE(AI_PERM, ' ', '') || ',', ',searchObjectLov,') > 0);

COMMIT;

-- ── 2. 표 지우기 ───────────────────────────────────────────────

declare
    function has_table(p_name varchar2) return boolean is
        c number;
    begin
        select count(*) into c from USER_TABLES where TABLE_NAME = p_name;
        return c > 0;
    end;
begin
    -- 표 이름은 글자 그대로 적는다(scripts/db-order 생성기가 동적 SQL 을 읽지 못한다).
    if has_table('TB_MCM_SEC_ROLE_MAPPING') then
        execute immediate 'drop table TB_MCM_SEC_ROLE_MAPPING purge';
    end if;
    if has_table('TB_MCM_SEC_PERM') then
        execute immediate 'drop table TB_MCM_SEC_PERM purge';
    end if;
    if has_table('TB_MCM_SEC_USER_ROLL_HIS') then
        execute immediate 'drop table TB_MCM_SEC_USER_ROLL_HIS purge';
    end if;
end;
/
