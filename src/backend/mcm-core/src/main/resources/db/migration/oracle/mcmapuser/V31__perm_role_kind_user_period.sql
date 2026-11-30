-- ============================================================
-- V31: 역할 종류·예외 사유, 사람-역할 그룹 소속 기간·사유, 권한 변경 이력 대상 넓히기
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
-- 계약: docs/perm-bench/role-copy-dedup/phase2-contract.md §3.4
--
-- 1) TB_MCM_SEC_ROLE
--    ROLE_KIND_TP 역할 종류. B 기본 · A 추가(D17). 기존 행은 B.
--    EXCEPT_RSN   예외 사유(D24).
-- 2) TB_MCM_SEC_USER_MAPPING 소속 기간(D26). 셋 다 비어 있으면 상시다. 데이터 이관 없음.
--    날짜 칸 타입: SQL 작성 규칙의 날짜 전용 VARCHAR2(8) 대신 timestamp(6) 을 쓴다(의도한 예외).
--    역할·역할 그룹 표의 START/END_ACTIVE_DATE 와 같게 하고, 기간 판정(UserGroupPeriod.active — 종료가 자정이면
--    그날 끝까지)을 그대로 쓰기 위해서다.
-- 3) 권한 변경 이력의 대상 종류에 ROLE·ROLEGROUP 을 더한다.
-- 4) 주석.
-- 5) 두 표의 칸 순서(엔티티 선언 순서)를 맞춘다.
--
-- 재실행: DDL 은 자동 커밋이다. 중간에 실패하면 남은 문장만 손으로 이어서 실행한다.

-- ── 1) 역할 종류·예외 사유 ──────────────────────────────────
alter table TB_MCM_SEC_ROLE add (
    ROLE_KIND_TP varchar2(1 char) default 'B' not null,
    EXCEPT_RSN varchar2(300 char)
);
alter table TB_MCM_SEC_ROLE add constraint CK_TB_MCM_SEC_ROLE_KIND check (ROLE_KIND_TP in ('B','A'));

-- ── 2) 소속 기간·사유 ───────────────────────────────────────
alter table TB_MCM_SEC_USER_MAPPING add (
    START_ACTIVE_DATE timestamp(6),
    END_ACTIVE_DATE timestamp(6),
    PERIOD_RSN varchar2(300 char)
);

-- ── 3) 이력 대상 종류 ───────────────────────────────────────
alter table TB_MCM_SEC_PERM_HIS_DTL drop constraint CK_TB_MCM_SEC_PERM_HIS_DTL_TP;
alter table TB_MCM_SEC_PERM_HIS_DTL add constraint CK_TB_MCM_SEC_PERM_HIS_DTL_TP
    check (TARGET_TP in ('USER_GRP','GRP_ROLE','ROLE_OBJ','ROLE','ROLEGROUP'));

-- ── 4) 주석 ─────────────────────────────────────────────────
COMMENT ON COLUMN TB_MCM_SEC_ROLE.ROLE_KIND_TP IS '역할 종류(B 기본, A 추가)';
COMMENT ON COLUMN TB_MCM_SEC_ROLE.EXCEPT_RSN IS '예외 사유';
COMMENT ON COLUMN TB_MCM_SEC_USER_MAPPING.START_ACTIVE_DATE IS '소속 시작일(비면 제한 없음)';
COMMENT ON COLUMN TB_MCM_SEC_USER_MAPPING.END_ACTIVE_DATE IS '소속 종료일(비면 상시)';
COMMENT ON COLUMN TB_MCM_SEC_USER_MAPPING.PERIOD_RSN IS '소속 기간 사유';

-- ── 5) 칸 순서 — PK, 엔티티 선언 순서, VER, 감사 ─────────────
alter table TB_MCM_SEC_ROLE modify (ROLE_NM invisible, ROLE_DESC invisible, PARENT_ROLE_ID invisible, USE_TP invisible, ROLE_KIND_TP invisible, EXCEPT_RSN invisible, START_ACTIVE_DATE invisible, END_ACTIVE_DATE invisible, VER invisible, C_USR_ID invisible, C_AT invisible, C_SVC_ID invisible, C_PGM_ID invisible, U_USR_ID invisible, U_AT invisible, U_SVC_ID invisible, U_PGM_ID invisible);
alter table TB_MCM_SEC_ROLE modify (ROLE_NM visible);
alter table TB_MCM_SEC_ROLE modify (ROLE_DESC visible);
alter table TB_MCM_SEC_ROLE modify (PARENT_ROLE_ID visible);
alter table TB_MCM_SEC_ROLE modify (USE_TP visible);
alter table TB_MCM_SEC_ROLE modify (ROLE_KIND_TP visible);
alter table TB_MCM_SEC_ROLE modify (EXCEPT_RSN visible);
alter table TB_MCM_SEC_ROLE modify (START_ACTIVE_DATE visible);
alter table TB_MCM_SEC_ROLE modify (END_ACTIVE_DATE visible);
alter table TB_MCM_SEC_ROLE modify (VER visible);
alter table TB_MCM_SEC_ROLE modify (C_USR_ID visible);
alter table TB_MCM_SEC_ROLE modify (C_AT visible);
alter table TB_MCM_SEC_ROLE modify (C_SVC_ID visible);
alter table TB_MCM_SEC_ROLE modify (C_PGM_ID visible);
alter table TB_MCM_SEC_ROLE modify (U_USR_ID visible);
alter table TB_MCM_SEC_ROLE modify (U_AT visible);
alter table TB_MCM_SEC_ROLE modify (U_SVC_ID visible);
alter table TB_MCM_SEC_ROLE modify (U_PGM_ID visible);

alter table TB_MCM_SEC_USER_MAPPING modify (START_ACTIVE_DATE invisible, END_ACTIVE_DATE invisible, PERIOD_RSN invisible, VER invisible, C_USR_ID invisible, C_AT invisible, C_SVC_ID invisible, C_PGM_ID invisible, U_USR_ID invisible, U_AT invisible, U_SVC_ID invisible, U_PGM_ID invisible);
alter table TB_MCM_SEC_USER_MAPPING modify (START_ACTIVE_DATE visible);
alter table TB_MCM_SEC_USER_MAPPING modify (END_ACTIVE_DATE visible);
alter table TB_MCM_SEC_USER_MAPPING modify (PERIOD_RSN visible);
alter table TB_MCM_SEC_USER_MAPPING modify (VER visible);
alter table TB_MCM_SEC_USER_MAPPING modify (C_USR_ID visible);
alter table TB_MCM_SEC_USER_MAPPING modify (C_AT visible);
alter table TB_MCM_SEC_USER_MAPPING modify (C_SVC_ID visible);
alter table TB_MCM_SEC_USER_MAPPING modify (C_PGM_ID visible);
alter table TB_MCM_SEC_USER_MAPPING modify (U_USR_ID visible);
alter table TB_MCM_SEC_USER_MAPPING modify (U_AT visible);
alter table TB_MCM_SEC_USER_MAPPING modify (U_SVC_ID visible);
alter table TB_MCM_SEC_USER_MAPPING modify (U_PGM_ID visible);
