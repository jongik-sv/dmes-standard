-- ============================================================
-- V15: MCM 분류 코드 두 개를 마루 코드로 옮긴다 (WIDGET_CTG · USRQ_CTG)
-- ============================================================
--
-- 대상 스키마: MDMAPUSER   위치: mdm/oracle
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경(2026-12-04 TB_SEC 표 정리 2단계):
--   cactus 공통코드 표 MCMAPUSER.TB_SEC_CODE_GROUP·TB_SEC_CODE_ITEM 은 MDM 마루 코드와 겹친다. 내용을 마루 코드로 옮기고
--   콤보(/lov/master)와 맞춤 레포트·위젯 조건(codeGroup)이 MDM 캐시를 읽게 바꾼다. 옛 표는 다음 단계에서 지운다.
--   옛 표에 든 그룹은 이 두 개뿐이다(mcm DataInitializer 의 WidgetCategoryCodeSeeder·UserQueryCategoryCodeSeeder 가 넣은 값).
--   WIDGET_CTG 위젯 분류 6개, USRQ_CTG 공용 쿼리 분류 9개. 정렬(SEQ)은 옛 SORT_ORD 를 그대로 쓴다.
--
-- 모양: 원천 MDM, 상태 INUSE, 버전 1.000 MAJOR RELEASED(적용 2026-01-01 ~ 9999-12-31), 카테고리 BASE(REGEX '.*' CODE),
--   항목 1.000 ~ 9999. TB_MDM_CODE_SYSTEM 행은 넣지 않는다(읽는 코드가 없는 ADR-0002 D7 보류 표).
--   CODE_LEN(V14)은 넣지 않는다 — 비워 두면 길이 검사를 하지 않는다.
--   캐시 무효화 기록(TB_MDM_META_REV, CODE SAVE)을 코드마다 한 행 남긴다. 업무 모듈 캐시가 V15 전에 「없는 코드」로 받아 둔 값을 버리게 한다.
--
-- 반영 주의:
--   - u12 는 MDM V14 를 빼 둔 상태다. V15 는 V14 결정 뒤 순서대로 적용한다.
--   - u12 의 TB_SEC_CODE_GROUP 에 이 두 그룹 말고 다른 그룹이 있으면(옛 마스터코드 관리 화면으로 만든 것) 옛 표를 지우기 전에
--     그 그룹도 마루 코드로 옮겨야 한다. 옮기지 않으면 그 그룹의 콤보가 빈다.
--
-- 멱등성:
--   - 코드 머리가 이미 있으면 그 코드의 어느 행도 넣지 않는다(사용자가 MDM 화면에서 고친 값을 되돌리지 않는다).
--   - 버전·카테고리·항목은 머리 → 버전 → 카테고리·항목 순서로 넣는다(외래 키). 저장 시각은 TIMESTAMP 고정값이다.
--   - 문장은 줄 끝 세미콜론으로 끝낸다. 문자열 안에는 세미콜론을 넣지 않는다.
-- ============================================================

-- ── 1. 코드 머리 ─────────────────────────────────────────────

INSERT INTO TB_MDM_CODE
     ( MARU_CODE_ID, MARU_CODE_NAME, STATUS, SOURCE_KIND, SOURCE_SYSTEM, DESCRIPTION
     , LVL_CNT, LAST_CHG_SEQ, VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT S.MARU_CODE_ID, S.MARU_CODE_NAME, 'INUSE', 'MDM', NULL, S.DESCRIPTION
     , 0, 0, 0
     , 'SYSTEM', TIMESTAMP '2026-12-05 00:00:00', 'flyway', 'V15__mcm_category_codes'
     , 'SYSTEM', TIMESTAMP '2026-12-05 00:00:00', 'flyway', 'V15__mcm_category_codes'
FROM   (SELECT 'WIDGET_CTG' AS MARU_CODE_ID, '위젯 분류' AS MARU_CODE_NAME, '위젯 서랍·위젯 관리의 위젯 분류' AS DESCRIPTION FROM DUAL
        UNION ALL
        SELECT 'USRQ_CTG', '공용 쿼리 분류', '공용 쿼리 정의·사용자 조회의 쿼리 분류' FROM DUAL) S
WHERE  NOT EXISTS (SELECT 1 FROM TB_MDM_CODE A WHERE A.MARU_CODE_ID = S.MARU_CODE_ID);

-- ── 2. 버전 1.000 (머리를 이 파일이 넣은 코드만) ──────────────────

INSERT INTO TB_MDM_CODE_VER
     ( MARU_CODE_ID, VER, VER_KIND, STATUS, APPLY_FROM, APPLY_TO, DESCRIPTION, EMERGENCY_YN, RELEASED_AT
     , AUD_VER, ROW_VERSION
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT A.MARU_CODE_ID, 1, 'MAJOR', 'RELEASED', TIMESTAMP '2026-01-01 00:00:00', TIMESTAMP '9999-12-31 00:00:00'
     , 'MCM 공통코드 표(TB_SEC_CODE_ITEM)에서 옮김', 'N', TIMESTAMP '2026-12-05 00:00:00'
     , 0, 0
     , 'SYSTEM', TIMESTAMP '2026-12-05 00:00:00', 'flyway', 'V15__mcm_category_codes'
     , 'SYSTEM', TIMESTAMP '2026-12-05 00:00:00', 'flyway', 'V15__mcm_category_codes'
FROM   TB_MDM_CODE A
WHERE  A.MARU_CODE_ID IN ('WIDGET_CTG', 'USRQ_CTG')
AND    A.C_PGM_ID = 'V15__mcm_category_codes'
AND    NOT EXISTS (SELECT 1 FROM TB_MDM_CODE_VER B WHERE B.MARU_CODE_ID = A.MARU_CODE_ID);

-- ── 3. 카테고리 BASE ─────────────────────────────────────────

INSERT INTO TB_MDM_CODE_CATE
     ( MARU_CODE_ID, CATE_ID, FROM_VER, TO_VER, CATE_NAME, DEF_KIND, DEF_EXPR, DEF_TARGET
     , VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT A.MARU_CODE_ID, 'BASE', 1, 9999, '전체', 'REGEX', '.*', 'CODE'
     , 0
     , 'SYSTEM', TIMESTAMP '2026-12-05 00:00:00', 'flyway', 'V15__mcm_category_codes'
     , 'SYSTEM', TIMESTAMP '2026-12-05 00:00:00', 'flyway', 'V15__mcm_category_codes'
FROM   TB_MDM_CODE A
WHERE  A.MARU_CODE_ID IN ('WIDGET_CTG', 'USRQ_CTG')
AND    A.C_PGM_ID = 'V15__mcm_category_codes'
AND    NOT EXISTS (SELECT 1 FROM TB_MDM_CODE_CATE B WHERE B.MARU_CODE_ID = A.MARU_CODE_ID);

-- ── 4. 항목 ──────────────────────────────────────────────────

INSERT INTO TB_MDM_CODE_ITEM
     ( MARU_CODE_ID, CODE, FROM_VER, TO_VER, NAME, SEQ, DESCRIPTION
     , VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT S.MARU_CODE_ID, S.CODE, 1, 9999, S.NAME, S.SEQ, S.DESCRIPTION
     , 0
     , 'SYSTEM', TIMESTAMP '2026-12-05 00:00:00', 'flyway', 'V15__mcm_category_codes'
     , 'SYSTEM', TIMESTAMP '2026-12-05 00:00:00', 'flyway', 'V15__mcm_category_codes'
FROM   (SELECT 'WIDGET_CTG' AS MARU_CODE_ID, 'COMMON' AS CODE, '공통' AS NAME, 10 AS SEQ, '공통(공지·알림·바로 가기)' AS DESCRIPTION FROM DUAL
        UNION ALL SELECT 'WIDGET_CTG', 'PROD',   '생산',       20, '생산(작업·설비·실적)'   FROM DUAL
        UNION ALL SELECT 'WIDGET_CTG', 'QUAL',   '품질',       30, '품질(불량·검사)'        FROM DUAL
        UNION ALL SELECT 'WIDGET_CTG', 'LOGI',   '물류',       40, '물류(출하·재고)'        FROM DUAL
        UNION ALL SELECT 'WIDGET_CTG', 'TOOL',   '도구',       50, '도구(계산기·메모·단위)' FROM DUAL
        UNION ALL SELECT 'WIDGET_CTG', 'INFO',   '외부 정보',  60, '외부 정보(날씨·환율)'   FROM DUAL
        UNION ALL SELECT 'USRQ_CTG',   'PROD',   '생산',       10, '생산'                   FROM DUAL
        UNION ALL SELECT 'USRQ_CTG',   'QUAL',   '품질',       20, '품질'                   FROM DUAL
        UNION ALL SELECT 'USRQ_CTG',   'LOGI',   '물류·출하',  30, '물류·출하'              FROM DUAL
        UNION ALL SELECT 'USRQ_CTG',   'EQP',    '설비',       40, '설비'                   FROM DUAL
        UNION ALL SELECT 'USRQ_CTG',   'MATL',   '자재',       50, '자재'                   FROM DUAL
        UNION ALL SELECT 'USRQ_CTG',   'COMMON', '공통',       60, '공통'                   FROM DUAL
        UNION ALL SELECT 'USRQ_CTG',   'SYS',    '시스템 관리', 70, '시스템 관리'           FROM DUAL
        UNION ALL SELECT 'USRQ_CTG',   'SAMPLE', '견본',       80, '견본'                   FROM DUAL
        UNION ALL SELECT 'USRQ_CTG',   'ETC',    '기타',       90, '기타'                   FROM DUAL) S
WHERE  EXISTS (SELECT 1 FROM TB_MDM_CODE A WHERE A.MARU_CODE_ID = S.MARU_CODE_ID AND A.C_PGM_ID = 'V15__mcm_category_codes')
AND    NOT EXISTS (SELECT 1 FROM TB_MDM_CODE_ITEM B WHERE B.MARU_CODE_ID = S.MARU_CODE_ID AND B.CODE = S.CODE);

-- ── 5. 캐시 무효화 기록 ─────────────────────────────────────────

INSERT INTO TB_MDM_META_REV
     ( TARGET_TYPE, TARGET_KEY, CHANGE_KIND
     , VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT 'CODE', A.MARU_CODE_ID, 'SAVE'
     , 0
     , 'SYSTEM', TIMESTAMP '2026-12-05 00:00:00', 'flyway', 'V15__mcm_category_codes'
     , 'SYSTEM', TIMESTAMP '2026-12-05 00:00:00', 'flyway', 'V15__mcm_category_codes'
FROM   TB_MDM_CODE A
WHERE  A.MARU_CODE_ID IN ('WIDGET_CTG', 'USRQ_CTG')
AND    A.C_PGM_ID = 'V15__mcm_category_codes'
AND    NOT EXISTS (SELECT 1 FROM TB_MDM_META_REV B WHERE B.TARGET_TYPE = 'CODE' AND B.TARGET_KEY = A.MARU_CODE_ID AND B.C_PGM_ID = 'V15__mcm_category_codes');
