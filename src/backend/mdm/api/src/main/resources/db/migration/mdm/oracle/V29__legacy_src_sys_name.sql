-- ============================================================
-- V29: 기존 컬럼의 원천 시스템 이름을 정해진 네 값으로 묶지 않는다
-- ============================================================
--
-- 대상 스키마: MDMAPUSER   위치: mdm/oracle
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경(2026-12-22 사용자 결정):
--   - 지금까지 SRC_SYS 는 MES·APS·DMES·ETC 만 받았다. ERP·QMS 처럼 시스템을 더 올리면 모두 ETC 로 묶여 구분할 수 없었다.
--   - 엑셀을 올릴 때 사람이 시스템 이름을 적는다(LgcColRules.srcSysName — 대문자, 10자까지). 비우면 전처럼 OWNER 로 정한다.
--
-- 멱등성·반영 주의:
--   - 제약 삭제는 DDL 이라 다시 돌리면 실패한다(Flyway 가 한 번만 돌린다). 데이터는 바뀌지 않는다.
--   - 문장은 줄 끝 세미콜론으로 끝낸다.
-- ============================================================

alter table TB_MDM_LGC_COL drop constraint CK_TB_MDM_LGC_COL_SRC_SYS;

comment on column TB_MDM_LGC_COL.SRC_SYS is '원천 시스템(올릴 때 적은 이름, 비우면 OWNER 로 정함. MES·APS·DMES·ETC 등)';
