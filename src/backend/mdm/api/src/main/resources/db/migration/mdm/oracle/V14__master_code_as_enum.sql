-- V14: 마스터코드를 열거형 도메인처럼 쓰기 (D-162)
-- 대상 스키마: MDM (위치 db/migration/mdm/oracle)
--
-- 배경: CODE 종류 도메인을 폐지한다. 컬럼·룰 변수가 마루 코드를 직접 참조한다.
--   · TB_MDM_CODE.CODE_LEN: 코드 값 길이(버전 밖 머리 값). 코드 컬럼 물리 타입 = 문자 + CODE_LEN.
--   · TB_MDM_COLUMN.REF_KIND: 'MASTER' 에 더해 'CODE' 허용. 코드 참조 = REF_TARGET(마루 코드 ID) + REF_CATE_ID(비우면 BASE).
--   · TB_MDM_RULE_VAR.REF_CODE_ID·REF_CATE_ID: 룰 변수 코드 참조. DOMAIN_ID·ALLOW_LIST 와 배타(서비스 규칙).
--   · TB_MDM_DOMAIN: DOMAIN_KIND 'CODE' 행·CK_TB_MDM_DOMAIN_CODE·MARU_CODE_ID·CATE_ID 제거.
--   기존 CODE 도메인과 그것을 가리키던 컬럼·룰 변수 = 이관 없이 정리(시험 단계, 호환 없음).
--   컬럼·룰 변수는 행을 지우지 않고 DOMAIN_ID 만 비운다.
-- 컬럼 순서: 엔티티 필드 순서로 TB_MDM_CODE·TB_MDM_RULE_VAR 를 재배치한다(flyway-migration-add §4-1).

-- 1. CODE 도메인을 가리키던 곳 정리
update TB_MDM_COLUMN set DOMAIN_ID = null
 where DOMAIN_ID in (select DOMAIN_ID from TB_MDM_DOMAIN where DOMAIN_KIND = 'CODE');
update TB_MDM_RULE_VAR set DOMAIN_ID = null
 where DOMAIN_ID in (select DOMAIN_ID from TB_MDM_DOMAIN where DOMAIN_KIND = 'CODE');
update TB_MDM_DOMAIN set PARENT_DOMAIN_ID = null
 where PARENT_DOMAIN_ID in (select DOMAIN_ID from TB_MDM_DOMAIN where DOMAIN_KIND = 'CODE');
delete from TB_MDM_DOMAIN where DOMAIN_KIND = 'CODE';

-- 2. 도메인: 제약·FK·열 제거
alter table TB_MDM_DOMAIN drop constraint CK_TB_MDM_DOMAIN_CODE;
alter table TB_MDM_DOMAIN drop constraint FK_TB_MDM_DOMAIN_CODE;
drop index IX_TB_MDM_DOMAIN_CODE;
alter table TB_MDM_DOMAIN drop (MARU_CODE_ID, CATE_ID);

-- 3. 마스터코드 머리: CODE_LEN
alter table TB_MDM_CODE add (CODE_LEN number(10));
comment on column TB_MDM_CODE.CODE_LEN is '코드 값 길이';

-- 4. 컬럼 참조 종류에 CODE 허용 (지금까지 CHECK 없음, MASTER 만 서비스가 허용)
alter table TB_MDM_COLUMN add constraint CK_TB_MDM_COLUMN_REF_KIND
    check (REF_KIND is null or REF_KIND in ('MASTER', 'CODE'));

-- 5. 룰 변수 코드 참조
alter table TB_MDM_RULE_VAR add (REF_CODE_ID varchar2(50 char), REF_CATE_ID varchar2(50 char));
comment on column TB_MDM_RULE_VAR.REF_CODE_ID is '참조 마루 코드 아이디';
comment on column TB_MDM_RULE_VAR.REF_CATE_ID is '참조 카테고리 아이디(비우면 BASE)';

-- TB_MDM_CODE: 앞에 남김 MARU_CODE_ID
alter table TB_MDM_CODE modify (MARU_CODE_NAME invisible, STATUS invisible, SOURCE_KIND invisible, SOURCE_SYSTEM invisible, DESCRIPTION invisible, ATTR01_NAME invisible, ATTR02_NAME invisible, ATTR03_NAME invisible, ATTR04_NAME invisible, ATTR05_NAME invisible, ATTR06_NAME invisible, ATTR07_NAME invisible, ATTR08_NAME invisible, ATTR09_NAME invisible, ATTR10_NAME invisible, LVL_CNT invisible, CODE_LEN invisible, LAST_CHG_SEQ invisible, VER invisible, C_USR_ID invisible, C_AT invisible, C_SVC_ID invisible, C_PGM_ID invisible, U_USR_ID invisible, U_AT invisible, U_SVC_ID invisible, U_PGM_ID invisible);
alter table TB_MDM_CODE modify (MARU_CODE_NAME visible);
alter table TB_MDM_CODE modify (STATUS visible);
alter table TB_MDM_CODE modify (SOURCE_KIND visible);
alter table TB_MDM_CODE modify (SOURCE_SYSTEM visible);
alter table TB_MDM_CODE modify (DESCRIPTION visible);
alter table TB_MDM_CODE modify (ATTR01_NAME visible);
alter table TB_MDM_CODE modify (ATTR02_NAME visible);
alter table TB_MDM_CODE modify (ATTR03_NAME visible);
alter table TB_MDM_CODE modify (ATTR04_NAME visible);
alter table TB_MDM_CODE modify (ATTR05_NAME visible);
alter table TB_MDM_CODE modify (ATTR06_NAME visible);
alter table TB_MDM_CODE modify (ATTR07_NAME visible);
alter table TB_MDM_CODE modify (ATTR08_NAME visible);
alter table TB_MDM_CODE modify (ATTR09_NAME visible);
alter table TB_MDM_CODE modify (ATTR10_NAME visible);
alter table TB_MDM_CODE modify (LVL_CNT visible);
alter table TB_MDM_CODE modify (CODE_LEN visible);
alter table TB_MDM_CODE modify (LAST_CHG_SEQ visible);
alter table TB_MDM_CODE modify (VER visible);
alter table TB_MDM_CODE modify (C_USR_ID visible);
alter table TB_MDM_CODE modify (C_AT visible);
alter table TB_MDM_CODE modify (C_SVC_ID visible);
alter table TB_MDM_CODE modify (C_PGM_ID visible);
alter table TB_MDM_CODE modify (U_USR_ID visible);
alter table TB_MDM_CODE modify (U_AT visible);
alter table TB_MDM_CODE modify (U_SVC_ID visible);
alter table TB_MDM_CODE modify (U_PGM_ID visible);

-- TB_MDM_RULE_VAR: 앞에 남김 MARU_RULE_ID,VER,VAR_ID
alter table TB_MDM_RULE_VAR modify (VAR_KIND invisible, DISP_TYPE invisible, VAR_NAME invisible, VAR_AST invisible, DOMAIN_ID invisible, DATA_TYPE invisible, COLLECT_AGG invisible, PRIO_LIST invisible, ALLOW_LIST invisible, REF_CODE_ID invisible, REF_CATE_ID invisible, RES_GRP invisible, GRP_COND invisible, GRP_COND_AST invisible, SEQ invisible, LABEL invisible, DESCRIPTION invisible, AUD_VER invisible, C_USR_ID invisible, C_AT invisible, C_SVC_ID invisible, C_PGM_ID invisible, U_USR_ID invisible, U_AT invisible, U_SVC_ID invisible, U_PGM_ID invisible);
alter table TB_MDM_RULE_VAR modify (VAR_KIND visible);
alter table TB_MDM_RULE_VAR modify (DISP_TYPE visible);
alter table TB_MDM_RULE_VAR modify (VAR_NAME visible);
alter table TB_MDM_RULE_VAR modify (VAR_AST visible);
alter table TB_MDM_RULE_VAR modify (DOMAIN_ID visible);
alter table TB_MDM_RULE_VAR modify (DATA_TYPE visible);
alter table TB_MDM_RULE_VAR modify (COLLECT_AGG visible);
alter table TB_MDM_RULE_VAR modify (PRIO_LIST visible);
alter table TB_MDM_RULE_VAR modify (ALLOW_LIST visible);
alter table TB_MDM_RULE_VAR modify (REF_CODE_ID visible);
alter table TB_MDM_RULE_VAR modify (REF_CATE_ID visible);
alter table TB_MDM_RULE_VAR modify (RES_GRP visible);
alter table TB_MDM_RULE_VAR modify (GRP_COND visible);
alter table TB_MDM_RULE_VAR modify (GRP_COND_AST visible);
alter table TB_MDM_RULE_VAR modify (SEQ visible);
alter table TB_MDM_RULE_VAR modify (LABEL visible);
alter table TB_MDM_RULE_VAR modify (DESCRIPTION visible);
alter table TB_MDM_RULE_VAR modify (AUD_VER visible);
alter table TB_MDM_RULE_VAR modify (C_USR_ID visible);
alter table TB_MDM_RULE_VAR modify (C_AT visible);
alter table TB_MDM_RULE_VAR modify (C_SVC_ID visible);
alter table TB_MDM_RULE_VAR modify (C_PGM_ID visible);
alter table TB_MDM_RULE_VAR modify (U_USR_ID visible);
alter table TB_MDM_RULE_VAR modify (U_AT visible);
alter table TB_MDM_RULE_VAR modify (U_SVC_ID visible);
alter table TB_MDM_RULE_VAR modify (U_PGM_ID visible);
