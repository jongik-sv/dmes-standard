-- ============================================================
-- V43: 쓰지 않는 표 5개 폐기
--      TB_SEC_CODE_CATEGORY · SAMPLE_MASTER_CODE · SAMPLE_NOTICE · TB_SEC_KEY_STORE · TB_SEC_AUDIT_LOG
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경 (사용자 폐기 승인 2026-12-04):
--   - TB_SEC_CODE_CATEGORY: 마스터코드 원장은 MDM(TB_MDM_CODE*)이다. 이 표는 화면 없는 MasterCodeController 와
--     그룹 삭제 때 함께 지우는 코드만 읽었다. 둘 다 이 버전과 함께 지웠다
--     (그룹·항목 표 TB_SEC_CODE_GROUP·ITEM 은 아직 위젯·공용 쿼리 분류가 쓴다 — 다음 버전에서 MDM 으로 옮긴다).
--   - SAMPLE_MASTER_CODE · SAMPLE_NOTICE: 예시 코드(/api/mcm/sample-master-codes · /api/mcm/sample-notices)만 썼다.
--     부르는 화면이 없어 예시 코드도 함께 지웠다.
--   - TB_SEC_KEY_STORE: 엔티티·저장소만 있고 부르는 코드가 없었다. 함께 지웠다.
--   - TB_SEC_AUDIT_LOG: 쓰는 쪽(AuditLogger)을 부르는 곳이 없어 늘 0행이었고, 읽는 auditLog.bpmn 도 부르는 화면이 없었다. 함께 지웠다.
--   맥 L_MAIN 은 다섯 표 모두 0행, 이 표를 가리키는 FK·의존 객체·권한도 없다(2026-12-04 확인).
--   PURGE 로 지운다. 행이 0 일 때만 지우므로 휴지통에 남겨 되살릴 값이 없다. 또 SAMPLE_MASTER_CODE·SAMPLE_NOTICE 는
--   IDENTITY 표라 휴지통에 남으면 시스템 시퀀스(ISEQ$$)가 함께 남아 Flyway clean(시험 스키마 초기화)이 ORA-32794 로 실패한다.
--   V42 번호는 다른 브랜치(새 도메인·새 마루 코드 팝업 권한, V42__mdm_inline_reg_popups)가 쓴다. 그 브랜치가 먼저 머지되어야 한다.
--
-- 데이터 보호: 다섯 표를 먼저 모두 센다. 한 표에라도 행이 있으면 아무것도 지우지 않고 오류로 멈춘다(ORA-20043).
--   그 DB 는 행을 확인한 뒤 손으로 지운다.
-- 멱등: 표가 이미 없으면 건너뛴다(다시 실행해도 같은 결과). 이미 적용된 V1 은 수정하지 않는다.
-- ============================================================

declare
    msg varchar2(4000);

    function has_table(p_name varchar2) return boolean is
        c number;
    begin
        select count(*) into c from USER_TABLES where TABLE_NAME = p_name;
        return c > 0;
    end;

    procedure note_rows(p_name varchar2, p_rows number) is
    begin
        if p_rows > 0 then
            msg := msg || p_name || ' ' || p_rows || '행 ';
        end if;
    end;
begin
    -- 1) 다섯 표의 행 수를 먼저 모두 센다. 표 이름은 글자 그대로 적는다(scripts/db-order 생성기가 동적 SQL 을 읽지 못한다).
    declare
        n number;
    begin
        if has_table('TB_SEC_CODE_CATEGORY') then
            execute immediate 'select count(*) from TB_SEC_CODE_CATEGORY' into n;
            note_rows('TB_SEC_CODE_CATEGORY', n);
        end if;
        if has_table('SAMPLE_MASTER_CODE') then
            execute immediate 'select count(*) from SAMPLE_MASTER_CODE' into n;
            note_rows('SAMPLE_MASTER_CODE', n);
        end if;
        if has_table('SAMPLE_NOTICE') then
            execute immediate 'select count(*) from SAMPLE_NOTICE' into n;
            note_rows('SAMPLE_NOTICE', n);
        end if;
        if has_table('TB_SEC_KEY_STORE') then
            execute immediate 'select count(*) from TB_SEC_KEY_STORE' into n;
            note_rows('TB_SEC_KEY_STORE', n);
        end if;
        if has_table('TB_SEC_AUDIT_LOG') then
            execute immediate 'select count(*) from TB_SEC_AUDIT_LOG' into n;
            note_rows('TB_SEC_AUDIT_LOG', n);
        end if;
    end;
    if msg is not null then
        raise_application_error(-20043, msg || '이 있어 지우지 않는다. 행을 확인한 뒤 손으로 지운다.');
    end if;

    -- 2) 지운다.
    if has_table('TB_SEC_CODE_CATEGORY') then
        execute immediate 'drop table TB_SEC_CODE_CATEGORY purge';
    end if;
    if has_table('SAMPLE_MASTER_CODE') then
        execute immediate 'drop table SAMPLE_MASTER_CODE purge';
    end if;
    if has_table('SAMPLE_NOTICE') then
        execute immediate 'drop table SAMPLE_NOTICE purge';
    end if;
    if has_table('TB_SEC_KEY_STORE') then
        execute immediate 'drop table TB_SEC_KEY_STORE purge';
    end if;
    if has_table('TB_SEC_AUDIT_LOG') then
        execute immediate 'drop table TB_SEC_AUDIT_LOG purge';
    end if;
end;
/
