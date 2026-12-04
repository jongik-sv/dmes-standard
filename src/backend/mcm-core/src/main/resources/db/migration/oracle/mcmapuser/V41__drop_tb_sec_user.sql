-- ============================================================
-- V41: 쓰지 않는 TB_SEC_USER 폐기
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경 (사용자 폐기 승인 2026-12-04):
--   TB_SEC_USER 는 cactus 프레임워크 기본 사용자 표다. 2026-06-01(Phase R7)에 사용자·비밀번호 원본을
--   TB_MCM_SEC_USER · TB_MCM_SEC_USER_PWD 로 옮기고 McmSecUserRepository(@Primary)가 cactus 기본 저장소를 대신한다.
--   로그인(cactus.auth.enabled)을 켠 앱은 mcm 하나라 이 표를 읽거나 쓰는 실행 경로가 없다.
--   이 표만 쓰던 옛 사용자 서비스(secUser.bpmn · SecUserService)도 이 버전과 함께 지웠다.
--   맥 L_MAIN 은 0행, 이 표를 가리키는 FK·의존 객체도 없다(2026-12-04 확인).
--   PURGE 없이 지운다(운영에서 실수였을 때 휴지통에서 되살릴 수 있게).
--
-- 데이터 보호: 행이 하나라도 있으면 지우지 않고 오류로 멈춘다(ORA-20041). 그 DB 는 행을 옮기거나 확인한 뒤 손으로 지운다.
-- 멱등: 표가 이미 없으면 건너뛴다(다시 실행해도 같은 결과). 이미 적용된 V1 은 수정하지 않는다.
-- ============================================================

declare
    n number;
begin
    select count(*) into n from USER_TABLES where TABLE_NAME = 'TB_SEC_USER';
    if n > 0 then
        execute immediate 'select count(*) from TB_SEC_USER' into n;
        if n > 0 then
            raise_application_error(-20041, 'TB_SEC_USER 에 ' || n || '행이 있어 지우지 않는다. 행을 확인한 뒤 손으로 지운다.');
        end if;
        execute immediate 'drop table TB_SEC_USER';
    end if;
end;
/
