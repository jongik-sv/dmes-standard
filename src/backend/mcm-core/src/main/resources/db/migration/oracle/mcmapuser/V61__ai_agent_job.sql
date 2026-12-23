-- ============================================================
-- V61: AI 예약 업무 표 7개, 예약 작업 유형 AGENT
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
-- 설계: docs/superpowers/specs/2026-12-23-ai-scheduled-tasks-design.md §7
--
-- 배경:
--   사용자가 등록한 시각에 서버가 맞춤 레포트를 조회하고 보고서를 작성한다. 일정 판정은 예약 작업(TB_MCM_JOB_DEF)을 그대로 쓴다.
--   판정은 회차를 선점하는 트랜잭션에서 TB_MCM_AGENT_RUN 에 대기(WAIT) 행만 넣고, MCM 의 작업자가 꺼내 실행한다.
--   - TB_MCM_AGENT_JOB: 예약 상세. OWNER_USR_ID(등록자)의 권한으로 실행한다. C_USR_ID 는 감사 값이라 실행 주체로 쓰지 않는다.
--   - TB_MCM_AGENT_RECV: 결과를 받는 사용자.
--   - TB_MCM_AGENT_RUN: 실행과 대기. RUN_ID 는 TB_MCM_JOB_RUN 과 같다. BASE_DD(대상일)는 접수할 때 정하고 바꾸지 않는다.
--   - TB_MCM_AGENT_RESULT: 조회한 자료와 보고서. RUN_ID 가 PK 라 한 회차의 결과는 한 번만 저장된다.
--   - TB_MCM_AGENT_RESULT_USER: 결과를 받은 사용자와 읽은 시각.
--   - TB_MCM_AGENT_CFG: 전체 정지와 제한값.
--   - TB_MCM_AI_USAGE: AI 호출 기록(토큰·시간). 질문과 자료는 남기지 않는다.
--
-- 번호: V53~V60 은 기존 컬럼 이관 브랜치(legacy-column-migration)가 쓴다. 그 브랜치를 먼저 머지한다.
-- ============================================================

-- ── 예약 작업 유형에 AGENT 를 더한다(값만 늘어 기존 행은 위반하지 않는다) ──
declare
    n number;
begin
    select count(*) into n from USER_CONSTRAINTS C
     where C.TABLE_NAME = 'TB_MCM_JOB_DEF' and C.CONSTRAINT_NAME = 'CK_TB_MCM_JOB_DEF_KIND' and C.SEARCH_CONDITION_VC like '%''AGENT''%';
    if n = 0 then
        select count(*) into n from USER_CONSTRAINTS where TABLE_NAME = 'TB_MCM_JOB_DEF' and CONSTRAINT_NAME = 'CK_TB_MCM_JOB_DEF_KIND';
        if n > 0 then
            execute immediate 'alter table TB_MCM_JOB_DEF drop constraint CK_TB_MCM_JOB_DEF_KIND';
        end if;
        execute immediate 'alter table TB_MCM_JOB_DEF add constraint CK_TB_MCM_JOB_DEF_KIND check (JOB_KIND in (''CODE'',''BPMN'',''QUERY'',''COLLECT'',''AGENT''))';
    end if;
end;
/

create table TB_MCM_AGENT_JOB (
    JOB_ID varchar2(60 char) not null,
    OWNER_USR_ID varchar2(30 char) not null,
    RPT_ID varchar2(40 char) not null,
    REQ_TXT varchar2(500 char),
    VER number(19,0) default 0 not null,
    C_USR_ID varchar2(100 char), C_AT timestamp(6), C_SVC_ID varchar2(100 char), C_PGM_ID varchar2(100 char),
    U_USR_ID varchar2(100 char), U_AT timestamp(6), U_SVC_ID varchar2(100 char), U_PGM_ID varchar2(100 char),
    constraint PK_TB_MCM_AGENT_JOB primary key (JOB_ID)
);
create index IX_TB_MCM_AGENT_JOB_OWNER on TB_MCM_AGENT_JOB (OWNER_USR_ID);

create table TB_MCM_AGENT_RECV (
    JOB_ID varchar2(60 char) not null,
    USER_ID varchar2(30 char) not null,
    VER number(19,0) default 0 not null,
    C_USR_ID varchar2(100 char), C_AT timestamp(6), C_SVC_ID varchar2(100 char), C_PGM_ID varchar2(100 char),
    U_USR_ID varchar2(100 char), U_AT timestamp(6), U_SVC_ID varchar2(100 char), U_PGM_ID varchar2(100 char),
    constraint PK_TB_MCM_AGENT_RECV primary key (JOB_ID, USER_ID)
);

create table TB_MCM_AGENT_RUN (
    RUN_ID varchar2(36 char) not null,
    JOB_ID varchar2(60 char) not null,
    JOB_NM varchar2(100 char) not null,
    OWNER_USR_ID varchar2(30 char) not null,
    RPT_ID varchar2(40 char) not null,
    SCHED_AT timestamp(0) not null,
    BASE_DD varchar2(8 char) not null,
    STATUS varchar2(10 char) not null,
    STEP_CD varchar2(10 char),
    HOLD_CNT number(3,0) default 0 not null,
    FAIL_CNT number(3,0) default 0 not null,
    ABORT_CNT number(3,0) default 0 not null,
    NEXT_TRY_AT timestamp(6) not null,
    LEASE_UNTIL timestamp(6),
    STARTED_AT timestamp(6),
    ENDED_AT timestamp(6),
    MSG varchar2(500 char),
    VER number(19,0) default 0 not null,
    C_USR_ID varchar2(100 char), C_AT timestamp(6), C_SVC_ID varchar2(100 char), C_PGM_ID varchar2(100 char),
    U_USR_ID varchar2(100 char), U_AT timestamp(6), U_SVC_ID varchar2(100 char), U_PGM_ID varchar2(100 char),
    constraint PK_TB_MCM_AGENT_RUN primary key (RUN_ID),
    constraint CK_TB_MCM_AGENT_RUN_ST check (STATUS in ('WAIT','RUN','DONE','DONE_NOAI','NO_DATA','BLOCKED','STOPPED','FAIL'))
);
create index IX_TB_MCM_AGENT_RUN_ST on TB_MCM_AGENT_RUN (STATUS, NEXT_TRY_AT);
create index IX_TB_MCM_AGENT_RUN_JOB on TB_MCM_AGENT_RUN (JOB_ID, SCHED_AT);
create index IX_TB_MCM_AGENT_RUN_AT on TB_MCM_AGENT_RUN (SCHED_AT);

create table TB_MCM_AGENT_RESULT (
    RUN_ID varchar2(36 char) not null,
    TITLE varchar2(200 char) not null,
    QUERY_ID varchar2(40 char) not null,
    COLS_JSON clob,
    ROWS_JSON clob not null,
    FACTS_JSON clob not null,
    REPORT_JSON clob not null,
    ROW_CNT number(10,0) not null,
    MODEL_NM varchar2(200 char),
    VER number(19,0) default 0 not null,
    C_USR_ID varchar2(100 char), C_AT timestamp(6), C_SVC_ID varchar2(100 char), C_PGM_ID varchar2(100 char),
    U_USR_ID varchar2(100 char), U_AT timestamp(6), U_SVC_ID varchar2(100 char), U_PGM_ID varchar2(100 char),
    constraint PK_TB_MCM_AGENT_RESULT primary key (RUN_ID)
);

create table TB_MCM_AGENT_RESULT_USER (
    RUN_ID varchar2(36 char) not null,
    USER_ID varchar2(30 char) not null,
    READ_AT timestamp(6),
    VER number(19,0) default 0 not null,
    C_USR_ID varchar2(100 char), C_AT timestamp(6), C_SVC_ID varchar2(100 char), C_PGM_ID varchar2(100 char),
    U_USR_ID varchar2(100 char), U_AT timestamp(6), U_SVC_ID varchar2(100 char), U_PGM_ID varchar2(100 char),
    constraint PK_TB_MCM_AGENT_RESULT_USER primary key (RUN_ID, USER_ID)
);
create index IX_TB_MCM_AGENT_RUSER_USER on TB_MCM_AGENT_RESULT_USER (USER_ID, READ_AT);

create table TB_MCM_AGENT_CFG (
    CFG_KEY varchar2(40 char) not null,
    CFG_VAL varchar2(200 char) not null,
    VER number(19,0) default 0 not null,
    C_USR_ID varchar2(100 char), C_AT timestamp(6), C_SVC_ID varchar2(100 char), C_PGM_ID varchar2(100 char),
    U_USR_ID varchar2(100 char), U_AT timestamp(6), U_SVC_ID varchar2(100 char), U_PGM_ID varchar2(100 char),
    constraint PK_TB_MCM_AGENT_CFG primary key (CFG_KEY)
);

create table TB_MCM_AI_USAGE (
    USAGE_ID varchar2(36 char) not null,
    USED_AT timestamp(6) not null,
    USER_ID varchar2(30 char) not null,
    DEPT_CD varchar2(10 char),
    SRC_TP varchar2(10 char) not null,
    REF_ID varchar2(64 char),
    MODEL_NM varchar2(200 char),
    IN_TOK_CNT number(12,0),
    OUT_TOK_CNT number(12,0),
    ELAPSED_MS number(12,0) not null,
    OK_YN char(1 char) not null,
    C_USR_ID varchar2(100 char), C_AT timestamp(6), C_SVC_ID varchar2(100 char), C_PGM_ID varchar2(100 char),
    U_USR_ID varchar2(100 char), U_AT timestamp(6), U_SVC_ID varchar2(100 char), U_PGM_ID varchar2(100 char),
    constraint PK_TB_MCM_AI_USAGE primary key (USAGE_ID),
    constraint CK_TB_MCM_AI_USAGE_OK check (OK_YN in ('Y','N'))
);
create index IX_TB_MCM_AI_USAGE_AT on TB_MCM_AI_USAGE (USED_AT);

-- ── 처음 설정값 ────────────────────────────────────────────
INSERT INTO TB_MCM_AGENT_CFG
       (CFG_KEY, CFG_VAL, VER, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID)
SELECT K.CFG_KEY, K.CFG_VAL, 0, 'FLYWAY', SYSTIMESTAMP, 'V61', 'V61', 'FLYWAY', SYSTIMESTAMP, 'V61', 'V61'
FROM   (SELECT 'STOP_YN' CFG_KEY, 'N' CFG_VAL FROM DUAL
        UNION ALL
        SELECT 'MAX_JOB_PER_USER', '5' FROM DUAL
        UNION ALL
        SELECT 'KEEP_DAYS', '90' FROM DUAL) K
WHERE  NOT EXISTS (SELECT 1 FROM TB_MCM_AGENT_CFG C WHERE C.CFG_KEY = K.CFG_KEY);
COMMIT;

COMMENT ON TABLE TB_MCM_AGENT_JOB IS 'AI 예약 상세(정의는 TB_MCM_JOB_DEF)';
COMMENT ON COLUMN TB_MCM_AGENT_JOB.JOB_ID IS '작업 ID';
COMMENT ON COLUMN TB_MCM_AGENT_JOB.OWNER_USR_ID IS '등록자 ID(이 사용자의 권한으로 실행)';
COMMENT ON COLUMN TB_MCM_AGENT_JOB.RPT_ID IS '보고서 양식 ID';
COMMENT ON COLUMN TB_MCM_AGENT_JOB.REQ_TXT IS '등록할 때 입력한 문장';
COMMENT ON TABLE TB_MCM_AGENT_RECV IS 'AI 예약 결과를 받는 사용자';
COMMENT ON COLUMN TB_MCM_AGENT_RECV.JOB_ID IS '작업 ID';
COMMENT ON COLUMN TB_MCM_AGENT_RECV.USER_ID IS '받는 사용자 ID';
COMMENT ON TABLE TB_MCM_AGENT_RUN IS 'AI 예약 실행·대기';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.RUN_ID IS '실행 ID(TB_MCM_JOB_RUN.RUN_ID 와 같음)';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.JOB_ID IS '작업 ID';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.JOB_NM IS '접수할 때의 작업 이름';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.OWNER_USR_ID IS '실행 주체인 등록자 ID';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.RPT_ID IS '보고서 양식 ID';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.SCHED_AT IS '회차 시각(놓친 회차는 마지막 회차)';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.BASE_DD IS '대상일(YYYYMMDD, 회차 시각의 전날)';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.STATUS IS '상태(WAIT 대기, RUN 실행 중, DONE 완료, DONE_NOAI 문장 없이 완료, NO_DATA 실적 없음, BLOCKED 권한 없음, STOPPED 정지, FAIL 실패)';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.STEP_CD IS '실행 단계(ACCESS, QUERY, WRITE, SAVE)';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.HOLD_CNT IS '마감 전이라 다시 확인한 횟수';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.FAIL_CNT IS '조회 오류로 다시 실행한 횟수';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.ABORT_CNT IS '실행 중 서버가 멈춘 횟수';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.NEXT_TRY_AT IS '다음 실행 가능 시각';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.LEASE_UNTIL IS '선점 만료 시각(지나면 중단된 실행)';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.STARTED_AT IS '처음 시작 시각';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.ENDED_AT IS '종료 시각';
COMMENT ON COLUMN TB_MCM_AGENT_RUN.MSG IS '안내 메시지';
COMMENT ON TABLE TB_MCM_AGENT_RESULT IS 'AI 예약 결과(조회 자료·보고서)';
COMMENT ON COLUMN TB_MCM_AGENT_RESULT.RUN_ID IS '실행 ID';
COMMENT ON COLUMN TB_MCM_AGENT_RESULT.TITLE IS '보고서 제목';
COMMENT ON COLUMN TB_MCM_AGENT_RESULT.QUERY_ID IS '맞춤 레포트 ID(열람 권한 확인용)';
COMMENT ON COLUMN TB_MCM_AGENT_RESULT.COLS_JSON IS '표 열 정의(JSON)';
COMMENT ON COLUMN TB_MCM_AGENT_RESULT.ROWS_JSON IS '대상일 조회 자료(JSON)';
COMMENT ON COLUMN TB_MCM_AGENT_RESULT.FACTS_JSON IS '프로그램이 계산한 숫자(JSON)';
COMMENT ON COLUMN TB_MCM_AGENT_RESULT.REPORT_JSON IS '보고서 문장(JSON)';
COMMENT ON COLUMN TB_MCM_AGENT_RESULT.ROW_CNT IS '자료 행 수';
COMMENT ON COLUMN TB_MCM_AGENT_RESULT.MODEL_NM IS '문장을 작성한 AI 모델(없으면 문장 없음)';
COMMENT ON TABLE TB_MCM_AGENT_RESULT_USER IS 'AI 예약 결과 열람';
COMMENT ON COLUMN TB_MCM_AGENT_RESULT_USER.RUN_ID IS '실행 ID';
COMMENT ON COLUMN TB_MCM_AGENT_RESULT_USER.USER_ID IS '받은 사용자 ID';
COMMENT ON COLUMN TB_MCM_AGENT_RESULT_USER.READ_AT IS '처음 읽은 시각';
COMMENT ON TABLE TB_MCM_AGENT_CFG IS 'AI 예약 공통 설정';
COMMENT ON COLUMN TB_MCM_AGENT_CFG.CFG_KEY IS '설정 키(STOP_YN 전체 정지, MAX_JOB_PER_USER 1인당 예약 수, KEEP_DAYS 결과 보관 일수)';
COMMENT ON COLUMN TB_MCM_AGENT_CFG.CFG_VAL IS '설정 값';
COMMENT ON TABLE TB_MCM_AI_USAGE IS 'AI 호출 사용량(질문·자료는 남기지 않음)';
COMMENT ON COLUMN TB_MCM_AI_USAGE.USAGE_ID IS '사용량 ID(UUID)';
COMMENT ON COLUMN TB_MCM_AI_USAGE.USED_AT IS '호출 시각';
COMMENT ON COLUMN TB_MCM_AI_USAGE.USER_ID IS '사용자 ID(예약은 등록자)';
COMMENT ON COLUMN TB_MCM_AI_USAGE.DEPT_CD IS '호출할 때의 부서 코드';
COMMENT ON COLUMN TB_MCM_AI_USAGE.SRC_TP IS '사용처(AGENT AI 예약)';
COMMENT ON COLUMN TB_MCM_AI_USAGE.REF_ID IS '사용처의 ID(실행 ID)';
COMMENT ON COLUMN TB_MCM_AI_USAGE.MODEL_NM IS 'AI 모델 이름';
COMMENT ON COLUMN TB_MCM_AI_USAGE.IN_TOK_CNT IS '입력 토큰 수(공급자가 주지 않으면 비움)';
COMMENT ON COLUMN TB_MCM_AI_USAGE.OUT_TOK_CNT IS '출력 토큰 수(공급자가 주지 않으면 비움)';
COMMENT ON COLUMN TB_MCM_AI_USAGE.ELAPSED_MS IS '걸린 시간(밀리초)';
COMMENT ON COLUMN TB_MCM_AI_USAGE.OK_YN IS '응답을 받았는지(Y/N)';

BEGIN
    FOR T IN (SELECT COLUMN_VALUE NM FROM TABLE(SYS.ODCIVARCHAR2LIST('TB_MCM_AGENT_JOB', 'TB_MCM_AGENT_RECV', 'TB_MCM_AGENT_RUN',
              'TB_MCM_AGENT_RESULT', 'TB_MCM_AGENT_RESULT_USER', 'TB_MCM_AGENT_CFG', 'TB_MCM_AI_USAGE'))) LOOP
        IF T.NM <> 'TB_MCM_AI_USAGE' THEN
            EXECUTE IMMEDIATE 'COMMENT ON COLUMN ' || T.NM || '.VER IS ''버전''';
        END IF;
        EXECUTE IMMEDIATE 'COMMENT ON COLUMN ' || T.NM || '.C_USR_ID IS ''생성자 ID''';
        EXECUTE IMMEDIATE 'COMMENT ON COLUMN ' || T.NM || '.C_AT IS ''생성일시''';
        EXECUTE IMMEDIATE 'COMMENT ON COLUMN ' || T.NM || '.C_SVC_ID IS ''생성 서비스 ID''';
        EXECUTE IMMEDIATE 'COMMENT ON COLUMN ' || T.NM || '.C_PGM_ID IS ''생성 프로그램 ID''';
        EXECUTE IMMEDIATE 'COMMENT ON COLUMN ' || T.NM || '.U_USR_ID IS ''수정자 ID''';
        EXECUTE IMMEDIATE 'COMMENT ON COLUMN ' || T.NM || '.U_AT IS ''수정일시''';
        EXECUTE IMMEDIATE 'COMMENT ON COLUMN ' || T.NM || '.U_SVC_ID IS ''수정 서비스 ID''';
        EXECUTE IMMEDIATE 'COMMENT ON COLUMN ' || T.NM || '.U_PGM_ID IS ''수정 프로그램 ID''';
    END LOOP;
END;
/
