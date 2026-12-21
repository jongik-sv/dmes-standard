-- ============================================================
-- V51: 테이블 이름 「권한 작업대 적용 이력」 → 「권한 이력」
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경 (2026-12-16 사용자 결정):
--   TB_MCM_SEC_PERM_HIS·_DTL 은 V20 이 권한 작업대용으로 만들었지만, 지금은 권한을 바꾸는 저장이 모두 여기에 이력을 남긴다
--   (역할·역할 그룹·퍼미션·팀 기본 권한·사용자 관리, 사용자 권한 일괄 등록, 인사 연동, 만료 소속 정리).
--   이름에서 「권한 작업대 적용」을 뺀다. 물리 이름은 그대로다.
--   대상 구분·대상 키 주석은 V20 의 3종(옛 낱말 「직무」)에 머물러 있어 지금의 7종(V34 검사 제약)으로 맞춘다.
--
-- 스키마·데이터 변경 없음(주석만). 재실행해도 결과가 같다.
-- ============================================================

COMMENT ON TABLE TB_MCM_SEC_PERM_HIS IS '권한 이력';
COMMENT ON TABLE TB_MCM_SEC_PERM_HIS_DTL IS '권한 이력 상세';
COMMENT ON COLUMN TB_MCM_SEC_PERM_HIS_DTL.TARGET_TP IS '대상 구분(USER_GRP·GRP_ROLE·ROLE_OBJ·ROLE·ROLEGROUP·DEPT_GRP·USER_TEAM)';
COMMENT ON COLUMN TB_MCM_SEC_PERM_HIS_DTL.KEY1 IS '대상 키 1(사용자·역할 그룹·역할·부서·사용자 팀 소속)';
COMMENT ON COLUMN TB_MCM_SEC_PERM_HIS_DTL.KEY2 IS '대상 키 2(역할 그룹·역할·오브젝트·부서)';
