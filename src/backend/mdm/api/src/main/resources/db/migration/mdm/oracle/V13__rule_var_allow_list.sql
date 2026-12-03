-- V13: 룰 열 허용 값 — TB_MDM_RULE_VAR 에 ALLOW_LIST 추가
-- 대상 스키마: MDM (위치 db/migration/mdm/oracle)
--
-- 배경: 도메인 없이 열마다 고를 값 목록을 정한다(2026-12-02 사용자 결정).
--   값 = 문자열 JSON 배열(예 ["냉연","도금","칼라"]), 비면 제한 없음. 모양은 PRIO_LIST 와 같다.
--   표 칸 값이 목록 밖이면 표 저장을 거부한다(서비스 규칙). 도메인과 함께 두지 않는다(서비스 규칙).
-- 컬럼 순서: 엔티티 MdmRuleVar 필드 순서(PRIO_LIST 뒤)로 표를 재배치한다(flyway-migration-add §4-1).

alter table TB_MDM_RULE_VAR add (ALLOW_LIST varchar2(4000 byte));

alter table TB_MDM_RULE_VAR add constraint CK_TB_MDM_RULE_VAR_ALLOW_LIST_JSON
    check (ALLOW_LIST is null or ALLOW_LIST is json strict);

comment on column TB_MDM_RULE_VAR.ALLOW_LIST is '허용 값 목록';

-- TB_MDM_RULE_VAR: 앞에 남김 MARU_RULE_ID,VER,VAR_ID
alter table TB_MDM_RULE_VAR modify (VAR_KIND invisible, DISP_TYPE invisible, VAR_NAME invisible, VAR_AST invisible, DOMAIN_ID invisible, DATA_TYPE invisible, COLLECT_AGG invisible, PRIO_LIST invisible, ALLOW_LIST invisible, RES_GRP invisible, GRP_COND invisible, GRP_COND_AST invisible, SEQ invisible, LABEL invisible, DESCRIPTION invisible, AUD_VER invisible, C_USR_ID invisible, C_AT invisible, C_SVC_ID invisible, C_PGM_ID invisible, U_USR_ID invisible, U_AT invisible, U_SVC_ID invisible, U_PGM_ID invisible);
alter table TB_MDM_RULE_VAR modify (VAR_KIND visible);
alter table TB_MDM_RULE_VAR modify (DISP_TYPE visible);
alter table TB_MDM_RULE_VAR modify (VAR_NAME visible);
alter table TB_MDM_RULE_VAR modify (VAR_AST visible);
alter table TB_MDM_RULE_VAR modify (DOMAIN_ID visible);
alter table TB_MDM_RULE_VAR modify (DATA_TYPE visible);
alter table TB_MDM_RULE_VAR modify (COLLECT_AGG visible);
alter table TB_MDM_RULE_VAR modify (PRIO_LIST visible);
alter table TB_MDM_RULE_VAR modify (ALLOW_LIST visible);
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
