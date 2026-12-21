-- ============================================================
-- V21: 마스터 코드에 사용 모듈 칸을 더한다
-- ============================================================
--
-- 대상 스키마: MDMAPUSER   위치: mdm/oracle
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경(2026-12-15 사용자 결정):
--   마스터 코드 목록을 모듈로 묶어 조회하려고 사용 모듈을 적는다. 참조용 값이라 권한·저장 검사·삭제 판정에 사용하지 않는다.
--   모듈이 여러 개면 한 칸에 콤마로 잇는다(예: MCM,MPP). 따로 표를 두지 않는다(사용자 결정 — 정규화하지 않음).
--   값은 마스터 코드 MODULE 의 코드(MCM·MDM·MPP·MLS·MQC·MPN)다. 빈 값 = 지정 안 함.
--
-- 컬럼 순서(flyway-migration-add §4-1): MODULE_CDS 는 엔티티(MdmCode) 마지막 필드(PROTECT_YN 뒤)다. VER·감사 칸보다 앞에 둔다.
--   비-PK 컬럼 전부를 INVISIBLE → 규칙 순서로 VISIBLE 한다(V16 과 같은 방식).
--
-- 처음 값: V15·V17·V18 이 옮긴 MCM 코드 9개는 MCM 으로 적는다. 나머지는 화면에서 지정한다.
-- 멱등성·반영 주의:
--   - UPDATE 는 ID 와 빈 값으로 걸러 쓴다(코드가 없는 DB 에서도 실패하지 않는다).
--   - 업무 모듈 캐시 내용(코드 목록)을 바꾸지 않으므로 캐시 무효화 기록은 남기지 않는다.
--   - 문장은 줄 끝 세미콜론으로 끝낸다. 문자열 안에는 세미콜론을 넣지 않는다.
-- ============================================================

-- ── 1. 사용 모듈 칸 ─────────────────────────────────────────

alter table TB_MDM_CODE add (MODULE_CDS varchar2(100 char));
comment on column TB_MDM_CODE.MODULE_CDS is '사용 모듈 코드 목록';

-- TB_MDM_CODE: 앞에 남김 MARU_CODE_ID
alter table TB_MDM_CODE modify (MARU_CODE_NAME invisible, STATUS invisible, SOURCE_KIND invisible, SOURCE_SYSTEM invisible, DESCRIPTION invisible, ATTR01_NAME invisible, ATTR02_NAME invisible, ATTR03_NAME invisible, ATTR04_NAME invisible, ATTR05_NAME invisible, ATTR06_NAME invisible, ATTR07_NAME invisible, ATTR08_NAME invisible, ATTR09_NAME invisible, ATTR10_NAME invisible, LVL_CNT invisible, CODE_LEN invisible, PROTECT_YN invisible, MODULE_CDS invisible, LAST_CHG_SEQ invisible, VER invisible, C_USR_ID invisible, C_AT invisible, C_SVC_ID invisible, C_PGM_ID invisible, U_USR_ID invisible, U_AT invisible, U_SVC_ID invisible, U_PGM_ID invisible);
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
alter table TB_MDM_CODE modify (PROTECT_YN visible);
alter table TB_MDM_CODE modify (MODULE_CDS visible);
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

-- ── 2. MCM 이 사용하는 코드 9개 ───────────────────────────────

UPDATE TB_MDM_CODE
SET    MODULE_CDS = 'MCM'
     , U_USR_ID   = 'SYSTEM'
     , U_AT       = TIMESTAMP '2026-12-15 00:00:00'
     , U_SVC_ID   = 'flyway'
     , U_PGM_ID   = 'V21__master_code_modules'
WHERE  MARU_CODE_ID IN ('DEPT', 'IN_OUT_EMP_TP', 'MODULE', 'NOTICE_CTG', 'RETIRE_RSN', 'SUSPEND_RSN', 'USE_YN', 'USRQ_CTG', 'WIDGET_CTG')
AND    MODULE_CDS IS NULL;
