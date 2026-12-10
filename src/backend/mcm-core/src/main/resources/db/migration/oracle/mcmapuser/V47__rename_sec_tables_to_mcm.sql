-- ============================================================
-- V47: 남은 TB_SEC_ 표 4개를 TB_MCM_SEC_ 접두로 이름 변경
--      TB_SEC_LOGIN_LOG        → TB_MCM_SEC_LOGIN_LOG
--      TB_SEC_REVOKED_TOKEN    → TB_MCM_SEC_REVOKED_TOKEN
--      TB_SEC_SCREEN_USAGE_DAY → TB_MCM_SEC_SCREEN_USAGE_DAY
--      TB_SEC_SCREEN_USAGE_LOG → TB_MCM_SEC_SCREEN_USAGE_LOG
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경 (사용자 지시 2026-12-10):
--   MCM 이 가진 표는 TB_MCM_ 접두를 쓴다. cactus 시절 이름(TB_SEC_)이 남은 표 중 쓰는 4개를 MCM 이름으로 바꾼다.
--   (안 쓰던 TB_SEC_AUDIT_LOG·TB_SEC_KEY_STORE 는 V43 에서 지웠다. 다시 만들 때는 TB_MCM_SEC_ 이름으로 만든다.)
--   ALTER TABLE … RENAME 이라 행·색인·권한은 그대로 남는다. 제약·색인 이름도 같은 규칙으로 바꾼다.
--     PK_TB_SEC_LOGIN_LOG             → PK_TB_MCM_SEC_LOGIN_LOG          (제약·색인)
--     PK_TB_SEC_REVOKED_TOKEN         → PK_TB_MCM_SEC_REVOKED_TOKEN      (제약·색인)
--     PK_TB_SEC_SCREEN_USAGE_DAY      → PK_TB_MCM_SEC_SCREEN_USAGE_DAY   (제약·색인)
--     PK_TB_SEC_SCREEN_USAGE_LOG      → PK_TB_MCM_SEC_SCREEN_USAGE_LOG   (제약·색인)
--     UK_SEC_SCREEN_USAGE_LOG_SEG     → UK_MCM_SEC_SCREEN_USAGE_LOG_SEG  (제약·색인)
--     IX_SEC_SCREEN_USAGE_LOG_STARTED → IX_MCM_SEC_SCREEN_USAGE_LOG_STARTED
--     IX_SEC_SCREEN_USAGE_LOG_USER    → IX_MCM_SEC_SCREEN_USAGE_LOG_USER
--     IX_SEC_SCREEN_USAGE_LOG_PAGE    → IX_MCM_SEC_SCREEN_USAGE_LOG_PAGE
--   네 표를 가리키는 뷰·동의어·FK·다른 스키마 권한은 없다(맥 L_MAIN 2026-12-10 확인).
--
-- DB 에 저장된 SQL 도 함께 고친다(표 이름을 글자로 품고 있어 이름만 바꾸면 조회가 깨진다).
--   - TB_MCM_WIDGET_DEF.CONFIG_JSON·DESCRIPTION: 화면 사용 위젯 SQL(맥 L_MAIN 6행)
--   - TB_MCM_USRQ_DEF.SQL_TEXT: 견본 공용 쿼리 SAMPLE_SCREEN_USAGE(V15)
--   저장된 글자는 모두 대문자다. 'TB_SEC_SCREEN_USAGE_' 를 'TB_MCM_SEC_SCREEN_USAGE_' 로 바꾼다.
--   바뀐 뒤 글자에는 'TB_SEC_SCREEN_USAGE_' 가 들어 있지 않으므로 다시 실행해도 두 번 바뀌지 않는다.
--   로그인·토큰 표 이름을 품은 저장 SQL 은 없다(맥 L_MAIN 확인).
--   다른 스키마(MDMAPUSER 의 컬럼 설명·ERD 모델 JSON)는 그 스키마 주인 몫이라 여기서 고치지 않는다.
--
-- 멱등: 옛 이름이 있고 새 이름이 없을 때만 바꾼다(다시 실행해도 같은 결과). 이미 적용된 V1 은 수정하지 않는다.
-- ============================================================

declare
    procedure rename_table(p_old varchar2, p_new varchar2) is
        n_old number;
        n_new number;
    begin
        select count(*) into n_old from USER_TABLES where TABLE_NAME = p_old;
        select count(*) into n_new from USER_TABLES where TABLE_NAME = p_new;
        if n_old > 0 and n_new = 0 then
            execute immediate 'alter table ' || p_old || ' rename to ' || p_new;
        end if;
    end;

    procedure rename_constraint(p_table varchar2, p_old varchar2, p_new varchar2) is
        n number;
    begin
        select count(*) into n from USER_CONSTRAINTS where TABLE_NAME = p_table and CONSTRAINT_NAME = p_old;
        if n > 0 then
            execute immediate 'alter table ' || p_table || ' rename constraint ' || p_old || ' to ' || p_new;
        end if;
    end;

    procedure rename_index(p_old varchar2, p_new varchar2) is
        n_old number;
        n_new number;
    begin
        select count(*) into n_old from USER_INDEXES where INDEX_NAME = p_old;
        select count(*) into n_new from USER_INDEXES where INDEX_NAME = p_new;
        if n_old > 0 and n_new = 0 then
            execute immediate 'alter index ' || p_old || ' rename to ' || p_new;
        end if;
    end;
begin
    rename_table('TB_SEC_LOGIN_LOG', 'TB_MCM_SEC_LOGIN_LOG');
    rename_table('TB_SEC_REVOKED_TOKEN', 'TB_MCM_SEC_REVOKED_TOKEN');
    rename_table('TB_SEC_SCREEN_USAGE_DAY', 'TB_MCM_SEC_SCREEN_USAGE_DAY');
    rename_table('TB_SEC_SCREEN_USAGE_LOG', 'TB_MCM_SEC_SCREEN_USAGE_LOG');

    rename_constraint('TB_MCM_SEC_LOGIN_LOG', 'PK_TB_SEC_LOGIN_LOG', 'PK_TB_MCM_SEC_LOGIN_LOG');
    rename_constraint('TB_MCM_SEC_REVOKED_TOKEN', 'PK_TB_SEC_REVOKED_TOKEN', 'PK_TB_MCM_SEC_REVOKED_TOKEN');
    rename_constraint('TB_MCM_SEC_SCREEN_USAGE_DAY', 'PK_TB_SEC_SCREEN_USAGE_DAY', 'PK_TB_MCM_SEC_SCREEN_USAGE_DAY');
    rename_constraint('TB_MCM_SEC_SCREEN_USAGE_LOG', 'PK_TB_SEC_SCREEN_USAGE_LOG', 'PK_TB_MCM_SEC_SCREEN_USAGE_LOG');
    rename_constraint('TB_MCM_SEC_SCREEN_USAGE_LOG', 'UK_SEC_SCREEN_USAGE_LOG_SEG', 'UK_MCM_SEC_SCREEN_USAGE_LOG_SEG');

    rename_index('PK_TB_SEC_LOGIN_LOG', 'PK_TB_MCM_SEC_LOGIN_LOG');
    rename_index('PK_TB_SEC_REVOKED_TOKEN', 'PK_TB_MCM_SEC_REVOKED_TOKEN');
    rename_index('PK_TB_SEC_SCREEN_USAGE_DAY', 'PK_TB_MCM_SEC_SCREEN_USAGE_DAY');
    rename_index('PK_TB_SEC_SCREEN_USAGE_LOG', 'PK_TB_MCM_SEC_SCREEN_USAGE_LOG');
    rename_index('UK_SEC_SCREEN_USAGE_LOG_SEG', 'UK_MCM_SEC_SCREEN_USAGE_LOG_SEG');
    rename_index('IX_SEC_SCREEN_USAGE_LOG_STARTED', 'IX_MCM_SEC_SCREEN_USAGE_LOG_STARTED');
    rename_index('IX_SEC_SCREEN_USAGE_LOG_USER', 'IX_MCM_SEC_SCREEN_USAGE_LOG_USER');
    rename_index('IX_SEC_SCREEN_USAGE_LOG_PAGE', 'IX_MCM_SEC_SCREEN_USAGE_LOG_PAGE');
end;
/

UPDATE TB_MCM_WIDGET_DEF
SET    CONFIG_JSON = REPLACE(CONFIG_JSON, 'TB_SEC_SCREEN_USAGE_', 'TB_MCM_SEC_SCREEN_USAGE_')
WHERE  DBMS_LOB.INSTR(CONFIG_JSON, 'TB_SEC_SCREEN_USAGE_') > 0;

UPDATE TB_MCM_WIDGET_DEF
SET    DESCRIPTION = REPLACE(DESCRIPTION, 'TB_SEC_SCREEN_USAGE_', 'TB_MCM_SEC_SCREEN_USAGE_')
WHERE  INSTR(DESCRIPTION, 'TB_SEC_SCREEN_USAGE_') > 0;

UPDATE TB_MCM_USRQ_DEF
SET    SQL_TEXT = REPLACE(SQL_TEXT, 'TB_SEC_SCREEN_USAGE_', 'TB_MCM_SEC_SCREEN_USAGE_')
WHERE  DBMS_LOB.INSTR(SQL_TEXT, 'TB_SEC_SCREEN_USAGE_') > 0;
