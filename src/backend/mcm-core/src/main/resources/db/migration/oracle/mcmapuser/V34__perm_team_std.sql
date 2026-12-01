-- ============================================================
-- V34: 사람-팀 소속, 팀 표준(팀 → 역할 그룹), 권한 변경 이력 대상 넓히기, 처음 MAIN 소속 행
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
-- 계약: docs/perm-bench/role-copy-dedup/phase4-contract.md §3.1 (D44 · D45 · D46 · D47)
--
-- 1) TB_MCM_SEC_USER_TEAM 새 표: 사람-팀 소속 기간. TEAM_TP = MAIN 주 팀 · SUB 보조 팀 · PREV 이전 팀(발령 뒤 유예).
--    받는 그룹 = 오늘 살아 있는 소속 행의 팀 표준 ∪ 살아 있는 개인 소속(USER_MAPPING). 휴직·퇴직(HR_ST)은 팀 경로에서 뺀다.
--    날짜 칸 타입: 날짜 전용 VARCHAR2(8) 대신 timestamp(6) — USER_MAPPING 소속 기간과 같은 판정(종료가 자정이면 그날 끝까지).
--    저장 규칙(쓰는 코드가 지킴, DB 제약 아님): 같은 사람 · 같은 팀 기간 겹침 금지, 기간 안 MAIN 1개 · SUB 3개까지,
--    같은 팀 MAIN · SUB 동시 금지.
-- 2) TB_MCM_SEC_DEPT_ROLEGROUP 새 표: 팀 표준. 기간 칸 없음(A2 — 빼면 바로 빠진다). 외래 키 없음(다른 권한 표와 같다).
--    행을 넣지 않는다 — 빈 표 = 지금과 같은 권한.
-- 3) 권한 변경 이력의 대상 종류에 DEPT_GRP · USER_TEAM 을 더한다(적용 엔진 E4 가 쓴다).
-- 4) 주석.
-- 5) 처음 MAIN 행: 부서 코드가 있고 사용 중이며 인사 상태가 비었거나 재직인 사람. 시작 = 적용일 0시(KST).
--
-- 재실행: DDL 은 자동 커밋이다. 중간에 실패하면 남은 문장만 손으로 이어서 실행한다.

-- ── 1) TB_MCM_SEC_USER_TEAM ─────────────────────────────────
create table TB_MCM_SEC_USER_TEAM (
    USER_TEAM_ID varchar2(40 char) not null,
    USER_ID varchar2(30 char) not null,
    DEPT_CD varchar2(10 char) not null,
    TEAM_TP varchar2(10 char) not null,
    START_ACTIVE_DATE timestamp(6) not null,
    END_ACTIVE_DATE timestamp(6),
    RSN varchar2(300 char),
    EVT_ID varchar2(40 char),
    VER number(19,0) default 0,
    C_USR_ID varchar2(100 char),
    C_AT timestamp(6),
    C_SVC_ID varchar2(100 char),
    C_PGM_ID varchar2(100 char),
    U_USR_ID varchar2(100 char),
    U_AT timestamp(6),
    U_SVC_ID varchar2(100 char),
    U_PGM_ID varchar2(100 char),
    constraint PK_TB_MCM_SEC_USER_TEAM primary key (USER_TEAM_ID),
    constraint CK_TB_MCM_SEC_USER_TEAM_TP check (TEAM_TP in ('MAIN','SUB','PREV')),
    constraint CK_TB_MCM_SEC_USER_TEAM_END check (TEAM_TP = 'MAIN' or END_ACTIVE_DATE is not null)
);
create unique index UX_TB_MCM_SEC_USER_TEAM_01 on TB_MCM_SEC_USER_TEAM (USER_ID, DEPT_CD, START_ACTIVE_DATE);
create index IX_TB_MCM_SEC_USER_TEAM_01 on TB_MCM_SEC_USER_TEAM (DEPT_CD);

-- ── 2) TB_MCM_SEC_DEPT_ROLEGROUP ────────────────────────────
create table TB_MCM_SEC_DEPT_ROLEGROUP (
    DEPT_CD varchar2(10 char) not null,
    ROLE_GROUP_ID varchar2(30 char) not null,
    VER number(19,0) default 0,
    C_USR_ID varchar2(100 char),
    C_AT timestamp(6),
    C_SVC_ID varchar2(100 char),
    C_PGM_ID varchar2(100 char),
    U_USR_ID varchar2(100 char),
    U_AT timestamp(6),
    U_SVC_ID varchar2(100 char),
    U_PGM_ID varchar2(100 char),
    constraint PK_TB_MCM_SEC_DEPT_ROLEGROUP primary key (DEPT_CD, ROLE_GROUP_ID)
);
create index IX_TB_MCM_SEC_DEPT_ROLEGROUP_01 on TB_MCM_SEC_DEPT_ROLEGROUP (ROLE_GROUP_ID);

-- ── 3) 이력 대상 종류 ───────────────────────────────────────
alter table TB_MCM_SEC_PERM_HIS_DTL drop constraint CK_TB_MCM_SEC_PERM_HIS_DTL_TP;
alter table TB_MCM_SEC_PERM_HIS_DTL add constraint CK_TB_MCM_SEC_PERM_HIS_DTL_TP
    check (TARGET_TP in ('USER_GRP','GRP_ROLE','ROLE_OBJ','ROLE','ROLEGROUP','DEPT_GRP','USER_TEAM'));

-- ── 4) 주석 ─────────────────────────────────────────────────
COMMENT ON TABLE TB_MCM_SEC_USER_TEAM IS '사용자 팀 소속';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.USER_TEAM_ID IS '팀 소속 아이디(UT + 30자)';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.USER_ID IS '사용자 아이디';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.DEPT_CD IS '부서 코드(팀)';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.TEAM_TP IS '소속 구분(MAIN 주 팀, SUB 보조 팀, PREV 이전 팀)';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.START_ACTIVE_DATE IS '소속 시작일';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.END_ACTIVE_DATE IS '소속 종료일(MAIN 은 비면 상시, 자정이면 그날 끝까지)';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.RSN IS '사유';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.EVT_ID IS '만든 인사 정보 아이디';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.VER IS '버전';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.C_USR_ID IS '생성자 아이디';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.C_AT IS '생성일시';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.C_SVC_ID IS '생성 서비스 아이디';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.C_PGM_ID IS '생성 프로그램 아이디';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.U_USR_ID IS '수정자 아이디';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.U_AT IS '수정일시';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.U_SVC_ID IS '수정 서비스 아이디';
COMMENT ON COLUMN TB_MCM_SEC_USER_TEAM.U_PGM_ID IS '수정 프로그램 아이디';

COMMENT ON TABLE TB_MCM_SEC_DEPT_ROLEGROUP IS '팀 표준 역할 그룹';
COMMENT ON COLUMN TB_MCM_SEC_DEPT_ROLEGROUP.DEPT_CD IS '부서 코드(팀)';
COMMENT ON COLUMN TB_MCM_SEC_DEPT_ROLEGROUP.ROLE_GROUP_ID IS '역할 그룹 아이디';
COMMENT ON COLUMN TB_MCM_SEC_DEPT_ROLEGROUP.VER IS '버전';
COMMENT ON COLUMN TB_MCM_SEC_DEPT_ROLEGROUP.C_USR_ID IS '생성자 아이디';
COMMENT ON COLUMN TB_MCM_SEC_DEPT_ROLEGROUP.C_AT IS '생성일시';
COMMENT ON COLUMN TB_MCM_SEC_DEPT_ROLEGROUP.C_SVC_ID IS '생성 서비스 아이디';
COMMENT ON COLUMN TB_MCM_SEC_DEPT_ROLEGROUP.C_PGM_ID IS '생성 프로그램 아이디';
COMMENT ON COLUMN TB_MCM_SEC_DEPT_ROLEGROUP.U_USR_ID IS '수정자 아이디';
COMMENT ON COLUMN TB_MCM_SEC_DEPT_ROLEGROUP.U_AT IS '수정일시';
COMMENT ON COLUMN TB_MCM_SEC_DEPT_ROLEGROUP.U_SVC_ID IS '수정 서비스 아이디';
COMMENT ON COLUMN TB_MCM_SEC_DEPT_ROLEGROUP.U_PGM_ID IS '수정 프로그램 아이디';

-- ── 5) 처음 MAIN 행(A1 · A6) ────────────────────────────────
-- 시작 = 적용일 0시(KST, A7). 세션 시간대와 상관없이 같은 날이 되게 KST 로 바꿔 자른다.
INSERT INTO TB_MCM_SEC_USER_TEAM (USER_TEAM_ID, USER_ID, DEPT_CD, TEAM_TP, START_ACTIVE_DATE, RSN, C_USR_ID, C_AT, C_PGM_ID)
SELECT 'UT' || SUBSTR(RAWTOHEX(SYS_GUID()), 1, 30)
     , USER_ID
     , DEPT_CD
     , 'MAIN'
     , CAST(TRUNC(SYSTIMESTAMP AT TIME ZONE 'Asia/Seoul') AS TIMESTAMP)
     , '처음 반영(V34)'
     , 'FLYWAY'
     , CAST(SYSTIMESTAMP AT TIME ZONE 'Asia/Seoul' AS TIMESTAMP)
     , 'V34'
  FROM TB_MCM_SEC_USER
 WHERE DEPT_CD IS NOT NULL
   AND USE_TP = 'Y'
   AND (HR_ST IS NULL OR HR_ST = 'ACTIVE');
