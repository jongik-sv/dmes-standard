-- ============================================================
-- V43: 쓰지 않는 코드 표 2개 폐기 — TB_SEC_CODE_CATEGORY · SAMPLE_MASTER_CODE
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경 (사용자 폐기 승인 2026-12-04):
--   마스터코드 원장은 MDM(TB_MDM_CODE*)이다. cactus 시절 공통코드 표(TB_SEC_CODE_*)는 MDM 과 겹친다.
--   이 버전은 그중 쓰는 곳이 없는 표만 지운다(그룹·항목 표는 아직 위젯·공용 쿼리 분류가 쓴다).
--   - TB_SEC_CODE_CATEGORY: 화면 없는 MasterCodeController 와 그룹 삭제 때 함께 지우는 코드만 읽었다. 둘 다 이 버전과 함께 지웠다.
--   - SAMPLE_MASTER_CODE: 예시 패키지(mcm-core sample, /api/mcm/sample-master-codes)만 썼다. 부르는 화면이 없어 함께 지웠다.
--   맥 L_MAIN 은 두 표 모두 0행, 이 표를 가리키는 FK·의존 객체·권한도 없다(2026-12-04 확인).
--   PURGE 로 지운다. 행이 0 일 때만 지우므로 휴지통에 남겨 되살릴 값이 없다. 또 SAMPLE_MASTER_CODE 는 IDENTITY 표라
--   휴지통에 남으면 시스템 시퀀스(ISEQ$$)가 함께 남아 Flyway clean(시험 스키마 초기화)이 ORA-32794 로 실패한다.
--   V42 번호는 다른 브랜치(새 도메인·새 마루 코드 팝업 권한, V42__mdm_inline_reg_popups)가 쓴다. 그 브랜치가 먼저 머지되어야 한다.
--
-- 데이터 보호: 행이 하나라도 있으면 지우지 않고 오류로 멈춘다(ORA-20043). 그 DB 는 행을 확인한 뒤 손으로 지운다.
-- 멱등: 표가 이미 없으면 건너뛴다(다시 실행해도 같은 결과). 이미 적용된 V1 은 수정하지 않는다.
-- ============================================================

declare
    n_cat number := 0;
    n_smp number := 0;
    has_cat number;
    has_smp number;
begin
    -- 두 표를 먼저 모두 검사한다: 한쪽에 행이 있으면 아무것도 지우지 않는다.
    select count(*) into has_cat from USER_TABLES where TABLE_NAME = 'TB_SEC_CODE_CATEGORY';
    select count(*) into has_smp from USER_TABLES where TABLE_NAME = 'SAMPLE_MASTER_CODE';
    if has_cat > 0 then
        execute immediate 'select count(*) from TB_SEC_CODE_CATEGORY' into n_cat;
    end if;
    if has_smp > 0 then
        execute immediate 'select count(*) from SAMPLE_MASTER_CODE' into n_smp;
    end if;
    if n_cat > 0 or n_smp > 0 then
        raise_application_error(-20043, 'TB_SEC_CODE_CATEGORY ' || n_cat || '행, SAMPLE_MASTER_CODE ' || n_smp
            || '행이 있어 지우지 않는다. 행을 확인한 뒤 손으로 지운다.');
    end if;
    if has_cat > 0 then
        execute immediate 'drop table TB_SEC_CODE_CATEGORY purge';
    end if;
    if has_smp > 0 then
        execute immediate 'drop table SAMPLE_MASTER_CODE purge';
    end if;
end;
/
