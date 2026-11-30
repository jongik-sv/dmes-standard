-- ============================================================
-- V33: 역할·역할 그룹 ID 대소문자 무시 유일 인덱스
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경 (역할 중복 방지 3단계):
--   두 적용이 동시에 대소문자만 다른 새 ID 를 만들면 둘 다 성공할 수 있다(새 ID 중복 검사는 커밋 전 상대 행을 못 본다).
--   PK 는 대소문자를 가리므로 함수 유니크 인덱스로 DB 가 막는다. 위반 = ORA-00001.
--
-- 적용 전 확인(DBA): 아래 두 조회가 모두 0줄이어야 한다. 줄이 있으면 CREATE UNIQUE INDEX 가 ORA-01452 로 실패한다.
--   SELECT UPPER(ROLE_ID) AS ROLE_ID_UP, COUNT(*) AS CNT FROM TB_MCM_SEC_ROLE GROUP BY UPPER(ROLE_ID) HAVING COUNT(*) > 1;
--   SELECT UPPER(ROLE_GROUP_ID) AS ROLE_GROUP_ID_UP, COUNT(*) AS CNT FROM TB_MCM_SEC_ROLEGROUP GROUP BY UPPER(ROLE_GROUP_ID) HAVING COUNT(*) > 1;
--
-- 재실행: 인덱스 2개를 차례로 만든다. 두 번째만 실패했으면 중복을 정리한 뒤 두 번째 문장만 다시 돌린다.
-- ============================================================

CREATE UNIQUE INDEX UX_TB_MCM_SEC_ROLE_UP_ID ON TB_MCM_SEC_ROLE (UPPER(ROLE_ID));

CREATE UNIQUE INDEX UX_TB_MCM_SEC_ROLEGROUP_UP_ID ON TB_MCM_SEC_ROLEGROUP (UPPER(ROLE_GROUP_ID));
