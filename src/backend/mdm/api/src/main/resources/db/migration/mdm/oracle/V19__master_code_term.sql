-- ============================================================
-- V19: 「마루 코드」·「마루 데이터」 용어를 「마스터 코드」·「마스터 데이터」로 — 표·컬럼 주석, 컬럼 사전·도메인·용어 설명
-- ============================================================
--
-- 대상 스키마: MDMAPUSER   위치: mdm/oracle
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 번호: 다른 브랜치가 V18 을 함께 만들고 있어(2026-12-15) 이 파일은 V19 를 쓴다. V18 이 먼저 dev 에 머지되어야 한다.
--   V18 없이 V19 를 먼저 적용한 DB 는 나중의 V18 을 거절한다(outOfOrder 꺼짐).
--
-- 배경:
--   2026-12-15 사용자 요청 — 메뉴의 「마루 코드」 화면 이름과 화면 안 용어를 「마스터 코드」로 바꾼다.
--   화면 문구·서버 메시지는 소스에서 바꿨다. 이 파일은 DB 가 가진 글자를 바꾼다.
--   1) 표·컬럼 주석(V5·V14·V16 이 단 것. V14 가 지운 TB_MDM_DOMAIN.MARU_CODE_ID 는 빼고) — ERD 화면과 DB 도구에 보인다. 머지된 V 파일은 고치지 않고 여기서 다시 단다.
--   2) 컬럼 사전(TB_MDM_COLUMN) 논리명·라벨·설명·사용 메모, 도메인(TB_MDM_DOMAIN) 설명의 「마루 코드」.
--      예: 「마루 코드 아이디」(MARU_CD_ID) → 「마스터 코드 아이디」. 물리명·TERM_IDS 는 그대로 둔다(식별자는 바꾸지 않는다).
--      같은 논리명이 이미 있으면(UX_TB_MDM_COLUMN_NAME) 그 행은 논리명을 바꾸지 않는다.
--   3) 바꾼 컬럼·도메인의 캐시 무효화 기록(TB_MDM_META_REV, SAVE) — 업무 모듈 캐시가 옛 글자를 버리게 한다.
--   2026-12-15 사용자 결정(추가) — 「마루 데이터」도 「마스터 데이터」로 바꾼다(4절).
--   4) 마루 데이터 표·컬럼 주석(V5 가 단 것), 컬럼 사전 논리명·라벨·설명·사용 메모, 도메인 설명,
--      컬럼 시스템 매핑(TB_MDM_COLUMN_SYSTEM) 메모, 용어(TB_MDM_TERM) 정의의 「마루 데이터」.
--      예: 「마루 데이터 아이디」(MARU_DATA_ID) → 「마스터 데이터 아이디」. 물리명·TERM_IDS 는 그대로 둔다.
--      컬럼 시스템 매핑·용어는 캐시 대상 종류가 아니라 캐시 기록을 남기지 않는다.
--   그대로 두는 것: 용어 「마루」(TB_MDM_TERM) 정의(접두어 「마루」의 뜻을 「마루 코드·마루 데이터·마루 룰」 예로 설명한다),
--   「마루 MDM」, ERD 모델 버전(MODEL_JSON)에 이미 담긴 옛 주석.
--
-- 스키마 변경 없음(COMMENT·DML). 재실행: COMMENT 는 같은 값으로 다시 단다. UPDATE 는 바꿀 글자가 남은 행만 고르고,
--   캐시 기록은 이 파일이 고친 행(U_PGM_ID)마다 한 번만 넣는다.
-- ============================================================

-- ── 1) 표·컬럼 주석 ──────────────────────────────────────────
COMMENT ON TABLE TB_MDM_CODE IS '마스터 코드';
COMMENT ON TABLE TB_MDM_CODE_CATE IS '마스터 코드 카테고리';
COMMENT ON TABLE TB_MDM_CODE_CATE_ITEM IS '마스터 코드 카테고리 항목';
COMMENT ON TABLE TB_MDM_CODE_ITEM IS '마스터 코드 항목';
COMMENT ON TABLE TB_MDM_CODE_RECV IS '마스터 코드 수신';
COMMENT ON TABLE TB_MDM_CODE_SYSTEM IS '마스터 코드 배포 시스템';
COMMENT ON TABLE TB_MDM_CODE_VER IS '마스터 코드 버전';
COMMENT ON TABLE TB_MDM_CODE_FIXED IS '마스터 코드 고정 값';

COMMENT ON COLUMN TB_MDM_CODE.MARU_CODE_ID IS '마스터 코드 아이디';
COMMENT ON COLUMN TB_MDM_CODE.MARU_CODE_NAME IS '마스터 코드 이름';
COMMENT ON COLUMN TB_MDM_CODE_CATE.MARU_CODE_ID IS '마스터 코드 아이디';
COMMENT ON COLUMN TB_MDM_CODE_CATE_ITEM.MARU_CODE_ID IS '마스터 코드 아이디';
COMMENT ON COLUMN TB_MDM_CODE_ITEM.MARU_CODE_ID IS '마스터 코드 아이디';
COMMENT ON COLUMN TB_MDM_CODE_RECV.MARU_CODE_ID IS '마스터 코드 아이디';
COMMENT ON COLUMN TB_MDM_CODE_SYSTEM.MARU_CODE_ID IS '마스터 코드 아이디';
COMMENT ON COLUMN TB_MDM_CODE_VER.MARU_CODE_ID IS '마스터 코드 아이디';
COMMENT ON COLUMN TB_MDM_CODE_FIXED.MARU_CODE_ID IS '마스터 코드 아이디';
COMMENT ON COLUMN TB_MDM_RULE_VAR.REF_CODE_ID IS '참조 마스터 코드 아이디';

-- ── 2) 컬럼 사전·도메인 글자 ─────────────────────────────────
-- 논리명: 바꾼 이름이 이미 다른 행에 있으면 건너뛴다(유니크 인덱스).
UPDATE TB_MDM_COLUMN A
   SET A.COLUMN_NAME = REPLACE(A.COLUMN_NAME, '마루 코드', '마스터 코드'),
       A.U_USR_ID    = 'SYSTEM',
       A.U_AT        = SYSTIMESTAMP,
       A.U_SVC_ID    = 'flyway',
       A.U_PGM_ID    = 'V19__master_code_term'
 WHERE A.COLUMN_NAME LIKE '%마루 코드%'
   AND NOT EXISTS (SELECT 1
                     FROM TB_MDM_COLUMN B
                    WHERE B.COLUMN_NAME = REPLACE(A.COLUMN_NAME, '마루 코드', '마스터 코드'));

UPDATE TB_MDM_COLUMN
   SET LABEL_LONG  = REPLACE(LABEL_LONG, '마루 코드', '마스터 코드'),
       LABEL_MID   = REPLACE(LABEL_MID, '마루 코드', '마스터 코드'),
       LABEL_SHORT = REPLACE(LABEL_SHORT, '마루 코드', '마스터 코드'),
       DESCRIPTION = REPLACE(DESCRIPTION, '마루 코드', '마스터 코드'),
       USAGE_NOTE  = REPLACE(USAGE_NOTE, '마루 코드', '마스터 코드'),
       U_USR_ID    = 'SYSTEM',
       U_AT        = SYSTIMESTAMP,
       U_SVC_ID    = 'flyway',
       U_PGM_ID    = 'V19__master_code_term'
 WHERE LABEL_LONG LIKE '%마루 코드%'
    OR LABEL_MID LIKE '%마루 코드%'
    OR LABEL_SHORT LIKE '%마루 코드%'
    OR DESCRIPTION LIKE '%마루 코드%'
    OR USAGE_NOTE LIKE '%마루 코드%';

-- 설명 칸은 VARCHAR2(4000 BYTE)라 한 번 바꿀 때마다 3바이트 늘어난다. 넘칠 수 있는 행은 건너뛴다.
UPDATE TB_MDM_DOMAIN
   SET DESCRIPTION = REPLACE(DESCRIPTION, '마루 코드', '마스터 코드'),
       U_USR_ID    = 'SYSTEM',
       U_AT        = SYSTIMESTAMP,
       U_SVC_ID    = 'flyway',
       U_PGM_ID    = 'V19__master_code_term'
 WHERE DESCRIPTION LIKE '%마루 코드%'
   AND LENGTHB(DESCRIPTION) <= 3900;

-- ── 4) 마루 데이터 → 마스터 데이터 ─────────────────────────────
COMMENT ON TABLE TB_MDM_DATA IS '마스터 데이터';
COMMENT ON TABLE TB_MDM_DATA_CATE IS '마스터 데이터 카테고리';
COMMENT ON TABLE TB_MDM_DATA_CATE_ITEM IS '마스터 데이터 카테고리 항목';
COMMENT ON TABLE TB_MDM_DATA_ITEM IS '마스터 데이터 항목';
COMMENT ON TABLE TB_MDM_DATA_RECV IS '마스터 데이터 수신';
COMMENT ON TABLE TB_MDM_DATA_RECV_ITEM IS '마스터 데이터 수신 항목';
COMMENT ON TABLE TB_MDM_DATA_SYSTEM IS '마스터 데이터 배포 시스템';

COMMENT ON COLUMN TB_MDM_DATA.MARU_DATA_ID IS '마스터 데이터 아이디';
COMMENT ON COLUMN TB_MDM_DATA.MARU_DATA_NAME IS '마스터 데이터 이름';
COMMENT ON COLUMN TB_MDM_DATA_CATE.MARU_DATA_ID IS '마스터 데이터 아이디';
COMMENT ON COLUMN TB_MDM_DATA_CATE_ITEM.MARU_DATA_ID IS '마스터 데이터 아이디';
COMMENT ON COLUMN TB_MDM_DATA_ITEM.MARU_DATA_ID IS '마스터 데이터 아이디';
COMMENT ON COLUMN TB_MDM_DATA_RECV.MARU_DATA_ID IS '마스터 데이터 아이디';
COMMENT ON COLUMN TB_MDM_DATA_SYSTEM.MARU_DATA_ID IS '마스터 데이터 아이디';

-- 논리명: 바꾼 이름이 이미 다른 행에 있으면 건너뛴다(유니크 인덱스).
UPDATE TB_MDM_COLUMN A
   SET A.COLUMN_NAME = REPLACE(A.COLUMN_NAME, '마루 데이터', '마스터 데이터'),
       A.U_USR_ID    = 'SYSTEM',
       A.U_AT        = SYSTIMESTAMP,
       A.U_SVC_ID    = 'flyway',
       A.U_PGM_ID    = 'V19__master_code_term'
 WHERE A.COLUMN_NAME LIKE '%마루 데이터%'
   AND NOT EXISTS (SELECT 1
                     FROM TB_MDM_COLUMN B
                    WHERE B.COLUMN_NAME = REPLACE(A.COLUMN_NAME, '마루 데이터', '마스터 데이터'));

UPDATE TB_MDM_COLUMN
   SET LABEL_LONG  = REPLACE(LABEL_LONG, '마루 데이터', '마스터 데이터'),
       LABEL_MID   = REPLACE(LABEL_MID, '마루 데이터', '마스터 데이터'),
       LABEL_SHORT = REPLACE(LABEL_SHORT, '마루 데이터', '마스터 데이터'),
       DESCRIPTION = REPLACE(DESCRIPTION, '마루 데이터', '마스터 데이터'),
       USAGE_NOTE  = REPLACE(USAGE_NOTE, '마루 데이터', '마스터 데이터'),
       U_USR_ID    = 'SYSTEM',
       U_AT        = SYSTIMESTAMP,
       U_SVC_ID    = 'flyway',
       U_PGM_ID    = 'V19__master_code_term'
 WHERE LABEL_LONG LIKE '%마루 데이터%'
    OR LABEL_MID LIKE '%마루 데이터%'
    OR LABEL_SHORT LIKE '%마루 데이터%'
    OR DESCRIPTION LIKE '%마루 데이터%'
    OR USAGE_NOTE LIKE '%마루 데이터%';

-- 아래 세 칸은 VARCHAR2(4000 BYTE)라 한 번 바꿀 때마다 3바이트 늘어난다. 넘칠 수 있는 행은 건너뛴다.
UPDATE TB_MDM_DOMAIN
   SET DESCRIPTION = REPLACE(DESCRIPTION, '마루 데이터', '마스터 데이터'),
       U_USR_ID    = 'SYSTEM',
       U_AT        = SYSTIMESTAMP,
       U_SVC_ID    = 'flyway',
       U_PGM_ID    = 'V19__master_code_term'
 WHERE DESCRIPTION LIKE '%마루 데이터%'
   AND LENGTHB(DESCRIPTION) <= 3900;

UPDATE TB_MDM_COLUMN_SYSTEM
   SET NOTE     = REPLACE(NOTE, '마루 데이터', '마스터 데이터'),
       U_USR_ID = 'SYSTEM',
       U_AT     = SYSTIMESTAMP,
       U_SVC_ID = 'flyway',
       U_PGM_ID = 'V19__master_code_term'
 WHERE NOTE LIKE '%마루 데이터%'
   AND LENGTHB(NOTE) <= 3900;

-- 용어 「마루」의 정의는 접두어 자체를 설명하므로 그대로 둔다.
UPDATE TB_MDM_TERM
   SET DEFINITION = REPLACE(DEFINITION, '마루 데이터', '마스터 데이터'),
       U_USR_ID   = 'SYSTEM',
       U_AT       = SYSTIMESTAMP,
       U_SVC_ID   = 'flyway',
       U_PGM_ID   = 'V19__master_code_term'
 WHERE DEFINITION LIKE '%마루 데이터%'
   AND TERM_NAME <> '마루'
   AND LENGTHB(DEFINITION) <= 3900;

-- ── 3) 캐시 무효화 기록 ──────────────────────────────────────
INSERT INTO TB_MDM_META_REV
     ( TARGET_TYPE, TARGET_KEY, CHANGE_KIND
     , VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT 'COLUMN', UPPER(A.PHYS_NAME), 'SAVE'
     , 0
     , 'SYSTEM', SYSTIMESTAMP, 'flyway', 'V19__master_code_term'
     , 'SYSTEM', SYSTIMESTAMP, 'flyway', 'V19__master_code_term'
FROM   TB_MDM_COLUMN A
WHERE  A.U_PGM_ID = 'V19__master_code_term'
AND    NOT EXISTS (SELECT 1
                     FROM TB_MDM_META_REV B
                    WHERE B.TARGET_TYPE = 'COLUMN'
                      AND B.TARGET_KEY = UPPER(A.PHYS_NAME)
                      AND B.C_PGM_ID = 'V19__master_code_term');

INSERT INTO TB_MDM_META_REV
     ( TARGET_TYPE, TARGET_KEY, CHANGE_KIND
     , VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT 'DOMAIN', TO_CHAR(A.DOMAIN_ID), 'SAVE'
     , 0
     , 'SYSTEM', SYSTIMESTAMP, 'flyway', 'V19__master_code_term'
     , 'SYSTEM', SYSTIMESTAMP, 'flyway', 'V19__master_code_term'
FROM   TB_MDM_DOMAIN A
WHERE  A.U_PGM_ID = 'V19__master_code_term'
AND    NOT EXISTS (SELECT 1
                     FROM TB_MDM_META_REV B
                    WHERE B.TARGET_TYPE = 'DOMAIN'
                      AND B.TARGET_KEY = TO_CHAR(A.DOMAIN_ID)
                      AND B.C_PGM_ID = 'V19__master_code_term');
