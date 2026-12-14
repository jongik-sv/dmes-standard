-- ============================================================
-- V17: 부서를 마루 코드 DEPT 로 옮긴다 (MCM TB_MCM_DEPT_INFO 대체)
-- ============================================================
--
-- 대상 스키마: MDMAPUSER   위치: mdm/oracle
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경(2026-12-14 사용자 결정, 마스터코드 2단계):
--   부서 원장은 MCM 표 MCMAPUSER.TB_MCM_DEPT_INFO 였다. 이제 MDM 마루 코드 DEPT 로 옮기고 지금은 MDM 에서 직접 관리한다
--   (나중에 ERP 수신 EXTERNAL 원천으로 바꿀 수 있다). MCM 은 포트 DeptLookup(mcm-core) → 어댑터 MdmDeptLookup(mcm/lib)으로 읽는다.
--   옛 표는 mcm-core mcmapuser V48 이 지운다.
--   옛 표의 행은 mcm DataInitializer(McmMenuSeeder.seedMcmDeptInfo)가 넣은 7건뿐이다(맥 L_MAIN 2026-12-14 확인).
--   DEPT_001 경영지원본부가 최상위이고 나머지 6건은 그 아래다.
--
-- 모양(V15 와 같다): 원천 MDM, 상태 INUSE, 버전 1.000 MAJOR RELEASED(적용 2026-01-01 ~ 9999-12-31), 카테고리 BASE(REGEX '.*' CODE),
--   항목 1.000 ~ 9999. V15 와 다른 점:
--   - CODE_LEN = 10(옛 DEPT_CD 길이). 사용자·팀·위젯 배치의 부서 칸 길이가 10 이다.
--   - ATTR01_NAME = '상위 부서', 항목 ATTR01 = 옛 UPPER_DEPT_CD. 최상위는 비운다.
--   - ALTER_NAME = 옛 DEPT_NM_EN.
--   - PROTECT_YN = 'Y'(mdm V16 이 더한 칸). 보호 코드는 MDM 화면에서 지우거나 폐기할 수 없고, 하나뿐인 확정 버전을 확정 취소할 수 없다.
--     고정 값(TB_MDM_CODE_FIXED)은 넣지 않는다 — 프로그램이 특정 부서 코드를 읽지 않는다.
--   - 옛 START/END_ACTIVE_DATE·USE_TP 는 옮기지 않는다. 유효 기간은 마스터코드 버전이 맡는다(옛 7건은 모두 USE_TP='Y').
--   SEQ 는 코드 순서(10, 20, …)다.
--   캐시 무효화 기록(TB_MDM_META_REV, CODE SAVE)을 한 행 남긴다. 업무 모듈 캐시가 V17 전에 「없는 코드」로 받아 둔 값을 버리게 한다.
--
-- 반영 순서: mdm V16(PROTECT_YN 칸) 다음이고, mcm-core mcmapuser V48(옛 표 삭제)보다 먼저다.
--   u12 의 옛 표에 DEPT_001 ~ DEPT_007 밖의 부서가 있으면 V48 이 멈춘다. 그 부서를 MDM 화면에서 DEPT 에 더한 뒤 그 행을 지우고 V48 을 다시 적용한다.
--
-- 멱등성:
--   - 코드 머리가 이미 있으면 그 코드의 어느 행도 넣지 않는다(사용자가 MDM 화면에서 고친 값을 되돌리지 않는다).
--   - 버전·카테고리·항목은 머리 → 버전 → 카테고리·항목 순서로 넣는다(외래 키). 저장 시각은 TIMESTAMP 고정값이다.
--   - 문장은 줄 끝 세미콜론으로 끝낸다. 문자열 안에는 세미콜론을 넣지 않는다.
-- ============================================================

-- ── 1. 코드 머리 ─────────────────────────────────────────────

INSERT INTO TB_MDM_CODE
     ( MARU_CODE_ID, MARU_CODE_NAME, STATUS, SOURCE_KIND, SOURCE_SYSTEM, DESCRIPTION, ATTR01_NAME
     , LVL_CNT, CODE_LEN, PROTECT_YN, LAST_CHG_SEQ, VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT 'DEPT', '부서', 'INUSE', 'MDM', NULL, '사용자 소속 부서(팀). 사용자 관리·팀 표준·위젯 기본 배치·공용 쿼리 담당 부서가 쓴다', '상위 부서'
     , 0, 10, 'Y', 0, 0
     , 'SYSTEM', TIMESTAMP '2026-12-14 00:00:00', 'flyway', 'V17__dept_master_code'
     , 'SYSTEM', TIMESTAMP '2026-12-14 00:00:00', 'flyway', 'V17__dept_master_code'
FROM   DUAL
WHERE  NOT EXISTS (SELECT 1 FROM TB_MDM_CODE A WHERE A.MARU_CODE_ID = 'DEPT');

-- ── 2. 버전 1.000 (머리를 이 파일이 넣은 코드만) ──────────────────

INSERT INTO TB_MDM_CODE_VER
     ( MARU_CODE_ID, VER, VER_KIND, STATUS, APPLY_FROM, APPLY_TO, DESCRIPTION, EMERGENCY_YN, RELEASED_AT
     , AUD_VER, ROW_VERSION
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT A.MARU_CODE_ID, 1, 'MAJOR', 'RELEASED', TIMESTAMP '2026-01-01 00:00:00', TIMESTAMP '9999-12-31 00:00:00'
     , 'MCM 부서 표(TB_MCM_DEPT_INFO)에서 옮김', 'N', TIMESTAMP '2026-12-14 00:00:00'
     , 0, 0
     , 'SYSTEM', TIMESTAMP '2026-12-14 00:00:00', 'flyway', 'V17__dept_master_code'
     , 'SYSTEM', TIMESTAMP '2026-12-14 00:00:00', 'flyway', 'V17__dept_master_code'
FROM   TB_MDM_CODE A
WHERE  A.MARU_CODE_ID = 'DEPT'
AND    A.C_PGM_ID = 'V17__dept_master_code'
AND    NOT EXISTS (SELECT 1 FROM TB_MDM_CODE_VER B WHERE B.MARU_CODE_ID = A.MARU_CODE_ID);

-- ── 3. 카테고리 BASE ─────────────────────────────────────────

INSERT INTO TB_MDM_CODE_CATE
     ( MARU_CODE_ID, CATE_ID, FROM_VER, TO_VER, CATE_NAME, DEF_KIND, DEF_EXPR, DEF_TARGET
     , VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT A.MARU_CODE_ID, 'BASE', 1, 9999, '전체', 'REGEX', '.*', 'CODE'
     , 0
     , 'SYSTEM', TIMESTAMP '2026-12-14 00:00:00', 'flyway', 'V17__dept_master_code'
     , 'SYSTEM', TIMESTAMP '2026-12-14 00:00:00', 'flyway', 'V17__dept_master_code'
FROM   TB_MDM_CODE A
WHERE  A.MARU_CODE_ID = 'DEPT'
AND    A.C_PGM_ID = 'V17__dept_master_code'
AND    NOT EXISTS (SELECT 1 FROM TB_MDM_CODE_CATE B WHERE B.MARU_CODE_ID = A.MARU_CODE_ID);

-- ── 4. 항목 (옛 TB_MCM_DEPT_INFO 7건) ───────────────────────────

INSERT INTO TB_MDM_CODE_ITEM
     ( MARU_CODE_ID, CODE, FROM_VER, TO_VER, NAME, ALTER_NAME, SEQ, ATTR01
     , VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT 'DEPT', S.CODE, 1, 9999, S.NAME, S.ALTER_NAME, S.SEQ, S.ATTR01
     , 0
     , 'SYSTEM', TIMESTAMP '2026-12-14 00:00:00', 'flyway', 'V17__dept_master_code'
     , 'SYSTEM', TIMESTAMP '2026-12-14 00:00:00', 'flyway', 'V17__dept_master_code'
FROM   (SELECT 'DEPT_001' AS CODE, '경영지원본부' AS NAME, 'Management Support HQ' AS ALTER_NAME, 10 AS SEQ, CAST(NULL AS VARCHAR2(10)) AS ATTR01 FROM DUAL
        UNION ALL SELECT 'DEPT_002', '정보기술팀', 'IT Team',              20, 'DEPT_001' FROM DUAL
        UNION ALL SELECT 'DEPT_003', '생산관리팀', 'Production Mgmt Team', 30, 'DEPT_001' FROM DUAL
        UNION ALL SELECT 'DEPT_004', '인사팀',     'HR Team',              40, 'DEPT_001' FROM DUAL
        UNION ALL SELECT 'DEPT_005', '재무팀',     'Finance Team',         50, 'DEPT_001' FROM DUAL
        UNION ALL SELECT 'DEPT_006', '영업1팀',    'Sales Team 1',         60, 'DEPT_001' FROM DUAL
        UNION ALL SELECT 'DEPT_007', '품질관리팀', 'Quality Mgmt Team',    70, 'DEPT_001' FROM DUAL) S
WHERE  EXISTS (SELECT 1 FROM TB_MDM_CODE A WHERE A.MARU_CODE_ID = 'DEPT' AND A.C_PGM_ID = 'V17__dept_master_code')
AND    NOT EXISTS (SELECT 1 FROM TB_MDM_CODE_ITEM B WHERE B.MARU_CODE_ID = 'DEPT' AND B.CODE = S.CODE);

-- ── 5. 캐시 무효화 기록 ─────────────────────────────────────────

INSERT INTO TB_MDM_META_REV
     ( TARGET_TYPE, TARGET_KEY, CHANGE_KIND
     , VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT 'CODE', A.MARU_CODE_ID, 'SAVE'
     , 0
     , 'SYSTEM', TIMESTAMP '2026-12-14 00:00:00', 'flyway', 'V17__dept_master_code'
     , 'SYSTEM', TIMESTAMP '2026-12-14 00:00:00', 'flyway', 'V17__dept_master_code'
FROM   TB_MDM_CODE A
WHERE  A.MARU_CODE_ID = 'DEPT'
AND    A.C_PGM_ID = 'V17__dept_master_code'
AND    NOT EXISTS (SELECT 1 FROM TB_MDM_META_REV B WHERE B.TARGET_TYPE = 'CODE' AND B.TARGET_KEY = A.MARU_CODE_ID AND B.C_PGM_ID = 'V17__dept_master_code');
