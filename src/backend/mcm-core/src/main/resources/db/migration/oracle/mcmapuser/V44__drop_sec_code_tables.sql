-- ============================================================
-- V44: 옛 마스터 코드 표 폐기 — TB_SEC_CODE_ITEM · TB_SEC_CODE_GROUP
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경 (사용자 결정 2026-12-04·12-05, TB_SEC 표 정리 2b):
--   - 마스터 코드 원장은 MDM 마루 코드(TB_MDM_CODE*)다. 이 표에 남은 두 그룹은 mdm Flyway V15(V15__mcm_category_codes)가
--     마루 코드로 옮겼다 — WIDGET_CTG(위젯 분류) 6건·USRQ_CTG(공용 쿼리 분류) 9건, 순서는 옛 SORT_ORD.
--   - 콤보(/lov/master)와 맞춤 레포트·위젯 조건(codeGroup)은 이미 MDM 마루 코드를 읽는다(cactus MdmMasterCodeProvider,
--     mcm MdmQueryCodeLookup). 이 표를 읽고 쓰던 코드(cactus mastercode 패키지·기본 제공자·디코더, mcm 시더 2개)는 이 버전과 함께 지웠다.
--   - 맥 L_MAIN 은 두 그룹만 있고, 두 표에 걸린 FK·의존 객체·권한은 없다(2026-12-05 확인).
--
-- 반영 순서: 이 파일보다 먼저 MDMAPUSER 에 mdm V15 가 들어가 있어야 한다(없으면 두 분류 콤보가 비고 조건 저장이 거절된다).
--
-- 데이터 보호: WIDGET_CTG·USRQ_CTG 말고 다른 그룹(옛 마스터코드 화면으로 만든 것)의 그룹·항목 행이 하나라도 있으면
--   아무것도 지우지 않고 오류로 멈춘다(ORA-20044). 그 그룹을 MDM 마루 코드로 옮긴 뒤 그 행을 지우고 다시 적용한다.
--   두 그룹의 행은 V15 에 같은 값이 있으므로 그대로 지운다.
-- PURGE 로 지운다(V43 과 같은 이유 — 휴지통 객체가 Flyway clean 을 깨뜨리지 않게).
-- 멱등: 표가 이미 없으면 건너뛴다(다시 실행해도 같은 결과). 이미 적용된 V 파일은 수정하지 않는다.
-- ============================================================

declare
    msg varchar2(4000);
    n   number;

    function has_table(p_name varchar2) return boolean is
        c number;
    begin
        select count(*) into c from USER_TABLES where TABLE_NAME = p_name;
        return c > 0;
    end;
begin
    -- 1) 옮기지 않은 그룹이 있는지 먼저 본다. 표 이름은 글자 그대로 적는다(scripts/db-order 생성기가 동적 SQL 을 읽지 못한다).
    if has_table('TB_SEC_CODE_GROUP') then
        execute immediate 'select count(*) from TB_SEC_CODE_GROUP where GROUP_CD not in (''WIDGET_CTG'', ''USRQ_CTG'')' into n;
        if n > 0 then
            msg := msg || 'TB_SEC_CODE_GROUP 다른 그룹 ' || n || '행 ';
        end if;
    end if;
    if has_table('TB_SEC_CODE_ITEM') then
        execute immediate 'select count(*) from TB_SEC_CODE_ITEM where GROUP_CD not in (''WIDGET_CTG'', ''USRQ_CTG'')' into n;
        if n > 0 then
            msg := msg || 'TB_SEC_CODE_ITEM 다른 그룹 ' || n || '행 ';
        end if;
    end if;
    if msg is not null then
        raise_application_error(-20044, msg || '이 있어 지우지 않는다. MDM 마루 코드로 옮긴 뒤 그 행을 지우고 다시 적용한다.');
    end if;

    -- 2) 지운다.
    if has_table('TB_SEC_CODE_ITEM') then
        execute immediate 'drop table TB_SEC_CODE_ITEM purge';
    end if;
    if has_table('TB_SEC_CODE_GROUP') then
        execute immediate 'drop table TB_SEC_CODE_GROUP purge';
    end if;
end;
/
