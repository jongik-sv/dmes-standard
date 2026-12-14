-- ============================================================
-- V48: 부서 표 TB_MCM_DEPT_INFO 폐기 — 부서 원장은 MDM 마루 코드 DEPT
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경 (사용자 결정 2026-12-14, 마스터코드 2단계):
--   - 부서 원장을 MCM 표 TB_MCM_DEPT_INFO 에서 MDM 마루 코드 DEPT 로 옮겼다(mdm V17__dept_master_code — 옛 7건 DEPT_001 ~ DEPT_007,
--     상위 부서 = 항목 ATTR01, 영문 이름 = ALTER_NAME). 옛 시작·종료일·USE_TP 는 옮기지 않았다(유효 기간은 마스터코드 버전이 맡는다).
--   - MCM 은 포트 DeptLookup(mcm-core) → 어댑터 MdmDeptLookup(mcm/lib)으로 읽는다. 이 표를 읽고 쓰던 코드(엔티티 DeptInfo,
--     DeptInfoRepository, McmMenuSeeder.seedMcmDeptInfo 와 그 호출)는 이 버전과 함께 지웠다.
--   - 인사 연동(HR)이 넣는 사용자·소속 부서 코드는 DEPT 에 없어도 그대로 받는다(외래 키 없음). 화면은 이름 대신 코드를 보인다.
--   - 맥 L_MAIN 은 7건뿐이고, 이 표에 걸린 FK·의존 객체·권한은 없다(2026-12-14 확인).
--
-- 반영 순서: 이 파일보다 먼저 MDMAPUSER 에 mdm V16(보호 코드)·V17(DEPT)이 들어가 있어야 한다. 없으면 부서 이름이 코드로 보이고,
--   부서를 고르는 저장(사용자 관리·위젯 기본 배치·팀 표준)이 「부서 기준 정보에 없는 부서」로 거절된다.
--
-- 하는 일(순서대로):
--   1) 데이터 보호: TB_MCM_DEPT_INFO 에 DEPT_001 ~ DEPT_007 밖의 부서가 하나라도 있으면 아무것도 바꾸지 않고 오류로 멈춘다(ORA-20048).
--      그 부서를 MDM 마스터코드 화면에서 DEPT 에 더한 뒤 이 표의 그 행을 지우고 다시 적용한다. MDM 스키마는 읽지 않는다(스키마 사이 조회 없음).
--   2) 팀 잠금 표 TB_MCM_SEC_TEAM_LOCK 을 만든다. 권한 작업대·팀 기본 권한의 적용이 같은 팀의 팀 표준을 동시에 바꾸지 못하게 잠그는 행이다
--      (옛 잠금 행 = 이 표의 부서 행. 이유는 PermApplyRepository 클래스 주석). 지금 팀 표준이 있는 팀의 행을 미리 넣는다 — 없는 팀은
--      처음 적용할 때 앱이 넣는다.
--   3) 견본 공용 쿼리 SAMPLE_USER_FIND(V15)의 SQL 에서 이 표와의 조인과 부서 이름 열(DEPT_NM)을 뺀다. 부서 이름은 MDM 에 있어
--      MCM 공용 쿼리 SQL 로 읽을 수 없다. 출력 정의(COLUMNS_JSON)가 비어 있어 결과 열은 SQL 그대로 보인다(사용자 ID·이름·부서 코드·사용 여부).
--      사용자가 고친 SQL(이 표를 쓰지 않는 SQL)은 건드리지 않는다. 시험 UserQuerySamplesOraTest 가 「UPDATE TB_MCM_USRQ_DEF」로 시작하는 이 문장을 다시 실행한다.
--   4) TB_MCM_DEPT_INFO 를 PURGE 로 지운다(V43·V44 와 같은 이유 — 휴지통 객체가 Flyway clean 을 깨뜨리지 않게).
-- 멱등: 표가 이미 없으면 1)·4)를 건너뛴다. 이미 적용된 V 파일은 수정하지 않는다.
-- ============================================================

-- ── 1. 데이터 보호 ─────────────────────────────────────────────

declare
    n number;

    function has_table(p_name varchar2) return boolean is
        c number;
    begin
        select count(*) into c from USER_TABLES where TABLE_NAME = p_name;
        return c > 0;
    end;
begin
    -- 표 이름은 글자 그대로 적는다(scripts/db-order 생성기가 동적 SQL 을 읽지 못한다).
    if has_table('TB_MCM_DEPT_INFO') then
        execute immediate 'select count(*) from TB_MCM_DEPT_INFO where DEPT_CD not in '
            || '(''DEPT_001'', ''DEPT_002'', ''DEPT_003'', ''DEPT_004'', ''DEPT_005'', ''DEPT_006'', ''DEPT_007'')' into n;
        if n > 0 then
            raise_application_error(-20048, 'TB_MCM_DEPT_INFO 에 DEPT_001 ~ DEPT_007 밖의 부서 ' || n
                || '행이 있어 지우지 않는다. MDM 마스터코드 DEPT 에 그 부서를 더한 뒤 그 행을 지우고 다시 적용한다.');
        end if;
    end if;
end;
/

-- ── 2. 팀 잠금 표 ──────────────────────────────────────────────

create table TB_MCM_SEC_TEAM_LOCK (
    DEPT_CD varchar2(10 char) not null,
    constraint PK_TB_MCM_SEC_TEAM_LOCK primary key (DEPT_CD)
);

comment on table TB_MCM_SEC_TEAM_LOCK is '팀 잠금';
comment on column TB_MCM_SEC_TEAM_LOCK.DEPT_CD is '부서 코드';

insert into TB_MCM_SEC_TEAM_LOCK (DEPT_CD)
select distinct A.DEPT_CD
from   TB_MCM_SEC_DEPT_ROLEGROUP A
where  A.DEPT_CD is not null
and    not exists (select 1 from TB_MCM_SEC_TEAM_LOCK B where B.DEPT_CD = A.DEPT_CD);

-- ── 3. 견본 공용 쿼리 SAMPLE_USER_FIND ─────────────────────────

UPDATE TB_MCM_USRQ_DEF
SET    SQL_TEXT = to_clob('SELECT A.USER_ID
     , A.USER_NM
     , A.DEPT_CD
     , A.USE_TP
FROM   MCMAPUSER.TB_MCM_SEC_USER A
WHERE  (:userNm IS NULL OR UPPER(A.USER_NM) LIKE ''%'' || UPPER(:userNm) || ''%'')
AND    (:useTp IS NULL OR A.USE_TP = :useTp)
ORDER BY A.USER_ID')
     , U_AT     = systimestamp
     , U_USR_ID = 'FLYWAY'
     , U_PGM_ID = 'V48'
     , U_SVC_ID = 'V48'
     , VER      = VER + 1
WHERE  QUERY_ID = 'SAMPLE_USER_FIND'
AND    DBMS_LOB.INSTR(SQL_TEXT, 'TB_MCM_DEPT_INFO') > 0;

-- ── 4. 옛 부서 표 삭제 ─────────────────────────────────────────

declare
    c number;
begin
    select count(*) into c from USER_TABLES where TABLE_NAME = 'TB_MCM_DEPT_INFO';
    if c > 0 then
        execute immediate 'drop table TB_MCM_DEPT_INFO purge';
    end if;
end;
/
-- 운영(WildFly)은 Flyway 를 끄고 DBA 가 이 파일을 그대로 적용한다.
