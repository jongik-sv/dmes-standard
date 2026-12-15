-- ============================================================
-- V18: MCM 화면 상수 코드 6개를 마루 코드로 옮기고 모두 보호한다
-- ============================================================
--
-- 대상 스키마: MDMAPUSER   위치: mdm/oracle
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경(2026-12-15 사용자 결정, 마스터코드 3·4단계):
--   MCM 화면과 서버가 상수로 들고 있던 코드를 모두 마루 코드로 옮기고, 옮긴 코드는 모두 보호 코드(PROTECT_YN='Y')로 둔다.
--   보호 코드는 MDM 화면에서 지우거나 폐기할 수 없고, 하나뿐인 확정 버전을 확정 취소할 수 없다(mdm V16). 이름 바꾸기·값 더하기는 된다.
--   프로그램이 값 자체를 읽는 코드 값은 고정 값(TB_MDM_CODE_FIXED)으로 넣는다 — 새 버전에서 빼지 못한다.
--
--   코드            이름            CODE_LEN  값(고정 값은 *)                                          읽는 곳
--   IN_OUT_EMP_TP   내부/외부 구분   1         I* 내부, O* 외부                                          사용자 관리(TB_MCM_SEC_USER.IN_OUT_EMP_TP 1자). O = 수동 관리 계정
--   RETIRE_RSN      퇴직 사유        20        RESIGN 퇴사, CONTRACT_END 계약 종료, TRANSFER 타 법인 전출, ETC* 기타   사용자 관리 퇴직 처리
--   SUSPEND_RSN     비활성 사유      20        BIZ_TRIP 장기 출장, SEC_CHECK 보안 점검, VENDOR_REQ 업체 요청, ETC* 기타 사용자 관리 비활성화
--   NOTICE_CTG      공지 분류        10        NORMAL* 일반, MAINT 점검, URGENT* 긴급                    공지사항 관리·홈 공지(TB_MCM_NOTICE.NOTICE_CATEGORY 10자)
--   USE_YN          사용 여부        1         Y* 사용, N* 미사용                                        여러 표의 USE_YN·USE_TP(1자)
--   MODULE          모듈             10        MCM* 공통, MDM* 기준정보, MPP* 생산, MLS* 물류, MQC* 품질, MPN* APS  맞춤 레포트·예약 작업(MODULE_CD 10자)
--
--   고정 값을 고른 까닭:
--   - IN_OUT_EMP_TP I·O — 사용자 관리의 「관리」 칸(ERP 인사/수동 관리)과 인사 연동이 I·O 로 나눈다.
--   - RETIRE_RSN·SUSPEND_RSN ETC — 화면이 「기타」를 고르면 사유 입력 칸을 열고 입력 글자를 사유로 쓴다.
--     나머지 사유는 화면이 갈래를 나누지 않는다. 서버는 사유 이름 글자를 이력에 남긴다(코드 값은 저장하지 않는다).
--   - NOTICE_CTG NORMAL — 서버 저장 기본값(NoticeMgmtService·Notice 엔티티), 화면 기본값이다.
--     NOTICE_CTG URGENT — 홈 공지 정렬(NoticeRepository), 관리자 잠금 알림 공지(SysadminLockAlert), 홈 긴급 띠가 읽는다.
--     MAINT 는 배지 색만 나누므로 고정하지 않는다(보호 코드라 코드 자체는 지울 수 없다).
--   - USE_YN Y·N, MODULE 6개 — 프로그램이 값마다 갈래를 나눈다.
--   사유 두 코드의 CODE_LEN 은 코드 값을 담는 DB 칸이 없어(이름 글자를 이력에 남긴다) 가장 긴 값(12자)보다 넉넉한 20 으로 둔다.
--   NOTICE_CTG 의 ATTR01(배지 색)은 shared 배지 색 이름 neutral·warning·danger 다.
--
-- 모양(V17 과 같다): 원천 MDM, 상태 INUSE, 버전 1.000 MAJOR RELEASED(적용 2026-01-01 ~ 9999-12-31), 카테고리 BASE(REGEX '.*' CODE),
--   항목 1.000 ~ 9999, SEQ 는 10, 20, …. 캐시 무효화 기록(TB_MDM_META_REV, CODE SAVE)을 이 파일이 만든 코드마다 한 행 남긴다.
--
-- 멱등성·반영 주의:
--   - 코드 머리가 이미 있으면 그 코드의 버전·카테고리·항목은 넣지 않는다(사용자가 MDM 화면에서 만든 값을 되돌리지 않는다).
--     그런 코드도 보호는 한다 — 3절의 UPDATE 가 ID 로 PROTECT_YN 을 'Y' 로 바꾼다.
--   - 고정 값은 지금 확정(RELEASED) 버전에 살아 있는 값만 넣는다(V16 과 같은 조건). 손으로 만든 코드에 그 값이 없으면 넣지 않는다.
--   - 버전·카테고리·항목은 머리 → 버전 → 카테고리·항목 순서로 넣는다(외래 키). 저장 시각은 TIMESTAMP 고정값이다.
--   - 문장은 줄 끝 세미콜론으로 끝낸다. 문자열 안에는 세미콜론을 넣지 않는다.
-- ============================================================

-- ── 1. 코드 머리 ─────────────────────────────────────────────

INSERT INTO TB_MDM_CODE
     ( MARU_CODE_ID, MARU_CODE_NAME, STATUS, SOURCE_KIND, SOURCE_SYSTEM, DESCRIPTION, ATTR01_NAME
     , LVL_CNT, CODE_LEN, PROTECT_YN, LAST_CHG_SEQ, VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT S.MARU_CODE_ID, S.MARU_CODE_NAME, 'INUSE', 'MDM', NULL, S.DESCRIPTION, S.ATTR01_NAME
     , 0, S.CODE_LEN, 'Y', 0, 0
     , 'SYSTEM', TIMESTAMP '2026-12-15 00:00:00', 'flyway', 'V18__mcm_codes_to_master_code'
     , 'SYSTEM', TIMESTAMP '2026-12-15 00:00:00', 'flyway', 'V18__mcm_codes_to_master_code'
FROM   (SELECT 'IN_OUT_EMP_TP' AS MARU_CODE_ID, '내부/외부 구분' AS MARU_CODE_NAME
             , '사용자 내부/외부 구분. 사용자 관리가 쓴다. 외부(O)는 수동 관리 계정이다' AS DESCRIPTION
             , CAST(NULL AS VARCHAR2(100)) AS ATTR01_NAME, 1 AS CODE_LEN FROM DUAL
        UNION ALL SELECT 'RETIRE_RSN', '퇴직 사유', '사용자 관리 퇴직 처리의 사유. 이름 글자를 사용자 이력에 남긴다. 기타는 직접 입력', NULL, 20 FROM DUAL
        UNION ALL SELECT 'SUSPEND_RSN', '비활성 사유', '사용자 관리 비활성화의 사유. 이름 글자를 사용자 이력에 남긴다. 기타는 직접 입력', NULL, 20 FROM DUAL
        UNION ALL SELECT 'NOTICE_CTG', '공지 분류', '공지사항 관리·홈 공지의 분류. 배지 색은 ATTR01(neutral·warning·danger)', '배지 색', 10 FROM DUAL
        UNION ALL SELECT 'USE_YN', '사용 여부', '사용 여부 Y·N', NULL, 1 FROM DUAL
        UNION ALL SELECT 'MODULE', '모듈', '업무 모듈. 맞춤 레포트·예약 작업의 모듈 코드', NULL, 10 FROM DUAL) S
WHERE  NOT EXISTS (SELECT 1 FROM TB_MDM_CODE A WHERE A.MARU_CODE_ID = S.MARU_CODE_ID);

-- ── 2. 버전 1.000 · 카테고리 BASE (머리를 이 파일이 넣은 코드만) ──────

INSERT INTO TB_MDM_CODE_VER
     ( MARU_CODE_ID, VER, VER_KIND, STATUS, APPLY_FROM, APPLY_TO, DESCRIPTION, EMERGENCY_YN, RELEASED_AT
     , AUD_VER, ROW_VERSION
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT A.MARU_CODE_ID, 1, 'MAJOR', 'RELEASED', TIMESTAMP '2026-01-01 00:00:00', TIMESTAMP '9999-12-31 00:00:00'
     , 'MCM 화면 상수에서 옮김', 'N', TIMESTAMP '2026-12-15 00:00:00'
     , 0, 0
     , 'SYSTEM', TIMESTAMP '2026-12-15 00:00:00', 'flyway', 'V18__mcm_codes_to_master_code'
     , 'SYSTEM', TIMESTAMP '2026-12-15 00:00:00', 'flyway', 'V18__mcm_codes_to_master_code'
FROM   TB_MDM_CODE A
WHERE  A.MARU_CODE_ID IN ('IN_OUT_EMP_TP', 'RETIRE_RSN', 'SUSPEND_RSN', 'NOTICE_CTG', 'USE_YN', 'MODULE')
AND    A.C_PGM_ID = 'V18__mcm_codes_to_master_code'
AND    NOT EXISTS (SELECT 1 FROM TB_MDM_CODE_VER B WHERE B.MARU_CODE_ID = A.MARU_CODE_ID);

INSERT INTO TB_MDM_CODE_CATE
     ( MARU_CODE_ID, CATE_ID, FROM_VER, TO_VER, CATE_NAME, DEF_KIND, DEF_EXPR, DEF_TARGET
     , VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT A.MARU_CODE_ID, 'BASE', 1, 9999, '전체', 'REGEX', '.*', 'CODE'
     , 0
     , 'SYSTEM', TIMESTAMP '2026-12-15 00:00:00', 'flyway', 'V18__mcm_codes_to_master_code'
     , 'SYSTEM', TIMESTAMP '2026-12-15 00:00:00', 'flyway', 'V18__mcm_codes_to_master_code'
FROM   TB_MDM_CODE A
WHERE  A.MARU_CODE_ID IN ('IN_OUT_EMP_TP', 'RETIRE_RSN', 'SUSPEND_RSN', 'NOTICE_CTG', 'USE_YN', 'MODULE')
AND    A.C_PGM_ID = 'V18__mcm_codes_to_master_code'
AND    NOT EXISTS (SELECT 1 FROM TB_MDM_CODE_CATE B WHERE B.MARU_CODE_ID = A.MARU_CODE_ID);

-- ── 3. 항목 ─────────────────────────────────────────────────

INSERT INTO TB_MDM_CODE_ITEM
     ( MARU_CODE_ID, CODE, FROM_VER, TO_VER, NAME, SEQ, ATTR01
     , VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT S.MARU_CODE_ID, S.CODE, 1, 9999, S.NAME, S.SEQ, S.ATTR01
     , 0
     , 'SYSTEM', TIMESTAMP '2026-12-15 00:00:00', 'flyway', 'V18__mcm_codes_to_master_code'
     , 'SYSTEM', TIMESTAMP '2026-12-15 00:00:00', 'flyway', 'V18__mcm_codes_to_master_code'
FROM   (SELECT 'NOTICE_CTG' AS MARU_CODE_ID, 'NORMAL' AS CODE, '일반' AS NAME, 10 AS SEQ, CAST('neutral' AS VARCHAR2(100)) AS ATTR01 FROM DUAL
        UNION ALL SELECT 'NOTICE_CTG',    'MAINT',        '점검',         20, 'warning' FROM DUAL
        UNION ALL SELECT 'NOTICE_CTG',    'URGENT',       '긴급',         30, 'danger'  FROM DUAL
        UNION ALL SELECT 'IN_OUT_EMP_TP', 'I',            '내부',         10, NULL FROM DUAL
        UNION ALL SELECT 'IN_OUT_EMP_TP', 'O',            '외부',         20, NULL FROM DUAL
        UNION ALL SELECT 'RETIRE_RSN',    'RESIGN',       '퇴사',         10, NULL FROM DUAL
        UNION ALL SELECT 'RETIRE_RSN',    'CONTRACT_END', '계약 종료',    20, NULL FROM DUAL
        UNION ALL SELECT 'RETIRE_RSN',    'TRANSFER',     '타 법인 전출', 30, NULL FROM DUAL
        UNION ALL SELECT 'RETIRE_RSN',    'ETC',          '기타',         40, NULL FROM DUAL
        UNION ALL SELECT 'SUSPEND_RSN',   'BIZ_TRIP',     '장기 출장',    10, NULL FROM DUAL
        UNION ALL SELECT 'SUSPEND_RSN',   'SEC_CHECK',    '보안 점검',    20, NULL FROM DUAL
        UNION ALL SELECT 'SUSPEND_RSN',   'VENDOR_REQ',   '업체 요청',    30, NULL FROM DUAL
        UNION ALL SELECT 'SUSPEND_RSN',   'ETC',          '기타',         40, NULL FROM DUAL
        UNION ALL SELECT 'USE_YN',        'Y',            '사용',         10, NULL FROM DUAL
        UNION ALL SELECT 'USE_YN',        'N',            '미사용',       20, NULL FROM DUAL
        UNION ALL SELECT 'MODULE',        'MCM',          '공통',         10, NULL FROM DUAL
        UNION ALL SELECT 'MODULE',        'MDM',          '기준정보',     20, NULL FROM DUAL
        UNION ALL SELECT 'MODULE',        'MPP',          '생산',         30, NULL FROM DUAL
        UNION ALL SELECT 'MODULE',        'MLS',          '물류',         40, NULL FROM DUAL
        UNION ALL SELECT 'MODULE',        'MQC',          '품질',         50, NULL FROM DUAL
        UNION ALL SELECT 'MODULE',        'MPN',          'APS',          60, NULL FROM DUAL) S
WHERE  EXISTS (SELECT 1 FROM TB_MDM_CODE A WHERE A.MARU_CODE_ID = S.MARU_CODE_ID AND A.C_PGM_ID = 'V18__mcm_codes_to_master_code')
AND    NOT EXISTS (SELECT 1 FROM TB_MDM_CODE_ITEM B WHERE B.MARU_CODE_ID = S.MARU_CODE_ID AND B.CODE = S.CODE);

-- ── 4. 보호 코드 지정 (이미 있던 코드 머리도) ───────────────────────

UPDATE TB_MDM_CODE
SET    PROTECT_YN = 'Y'
     , U_USR_ID   = 'SYSTEM'
     , U_AT       = TIMESTAMP '2026-12-15 00:00:00'
     , U_SVC_ID   = 'flyway'
     , U_PGM_ID   = 'V18__mcm_codes_to_master_code'
WHERE  MARU_CODE_ID IN ('IN_OUT_EMP_TP', 'RETIRE_RSN', 'SUSPEND_RSN', 'NOTICE_CTG', 'USE_YN', 'MODULE')
AND    PROTECT_YN = 'N';

-- ── 5. 고정 값 (코드와 그 값이 있을 때만) ─────────────────────────

INSERT INTO TB_MDM_CODE_FIXED
     ( MARU_CODE_ID, CODE, DESCRIPTION
     , VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT S.MARU_CODE_ID, S.CODE, S.DESCRIPTION
     , 0
     , 'SYSTEM', TIMESTAMP '2026-12-15 00:00:00', 'flyway', 'V18__mcm_codes_to_master_code'
     , 'SYSTEM', TIMESTAMP '2026-12-15 00:00:00', 'flyway', 'V18__mcm_codes_to_master_code'
FROM   (SELECT 'IN_OUT_EMP_TP' AS MARU_CODE_ID, 'I' AS CODE, '사용자 관리가 내부 계정(ERP 인사 연동)으로 나눈다' AS DESCRIPTION FROM DUAL
        UNION ALL SELECT 'IN_OUT_EMP_TP', 'O',      '사용자 관리가 수동 관리 계정으로 나눈다' FROM DUAL
        UNION ALL SELECT 'RETIRE_RSN',    'ETC',    '퇴직 처리 화면이 사유 직접 입력 칸을 연다' FROM DUAL
        UNION ALL SELECT 'SUSPEND_RSN',   'ETC',    '비활성화 화면이 사유 직접 입력 칸을 연다' FROM DUAL
        UNION ALL SELECT 'NOTICE_CTG',    'NORMAL', '공지 저장 기본값' FROM DUAL
        UNION ALL SELECT 'NOTICE_CTG',    'URGENT', '홈 공지 정렬·긴급 띠·관리자 잠금 알림 공지가 쓴다' FROM DUAL
        UNION ALL SELECT 'USE_YN',        'Y',      '프로그램이 값을 읽는다' FROM DUAL
        UNION ALL SELECT 'USE_YN',        'N',      '프로그램이 값을 읽는다' FROM DUAL
        UNION ALL SELECT 'MODULE',        'MCM',    '맞춤 레포트 기본 모듈·예약 작업이 쓴다' FROM DUAL
        UNION ALL SELECT 'MODULE',        'MDM',    '맞춤 레포트·예약 작업이 쓴다' FROM DUAL
        UNION ALL SELECT 'MODULE',        'MPP',    '맞춤 레포트·예약 작업이 쓴다' FROM DUAL
        UNION ALL SELECT 'MODULE',        'MLS',    '맞춤 레포트·예약 작업이 쓴다' FROM DUAL
        UNION ALL SELECT 'MODULE',        'MQC',    '맞춤 레포트·예약 작업이 쓴다' FROM DUAL
        UNION ALL SELECT 'MODULE',        'MPN',    '맞춤 레포트·예약 작업이 쓴다' FROM DUAL) S
-- 지금 확정(RELEASED) 버전에 살아 있는 값만 고정한다. 이미 빠진 값을 고정하면 확정 검사 9 가 그 코드의 다음 확정을 모두 막는다
WHERE  EXISTS (SELECT 1
               FROM   TB_MDM_CODE_ITEM B
                    , (SELECT V.MARU_CODE_ID, MAX(V.VER) AS VER
                       FROM   TB_MDM_CODE_VER V
                       WHERE  V.STATUS = 'RELEASED'
                       GROUP  BY V.MARU_CODE_ID) R
               WHERE  B.MARU_CODE_ID = S.MARU_CODE_ID
               AND    B.CODE         = S.CODE
               AND    R.MARU_CODE_ID = B.MARU_CODE_ID
               AND    B.FROM_VER    <= R.VER
               AND    B.TO_VER       > R.VER)
AND    NOT EXISTS (SELECT 1 FROM TB_MDM_CODE_FIXED C WHERE C.MARU_CODE_ID = S.MARU_CODE_ID AND C.CODE = S.CODE);

-- ── 6. 캐시 무효화 기록 (이 파일이 만든 코드만) ─────────────────────

INSERT INTO TB_MDM_META_REV
     ( TARGET_TYPE, TARGET_KEY, CHANGE_KIND
     , VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT 'CODE', A.MARU_CODE_ID, 'SAVE'
     , 0
     , 'SYSTEM', TIMESTAMP '2026-12-15 00:00:00', 'flyway', 'V18__mcm_codes_to_master_code'
     , 'SYSTEM', TIMESTAMP '2026-12-15 00:00:00', 'flyway', 'V18__mcm_codes_to_master_code'
FROM   TB_MDM_CODE A
WHERE  A.MARU_CODE_ID IN ('IN_OUT_EMP_TP', 'RETIRE_RSN', 'SUSPEND_RSN', 'NOTICE_CTG', 'USE_YN', 'MODULE')
AND    A.C_PGM_ID = 'V18__mcm_codes_to_master_code'
AND    NOT EXISTS (SELECT 1 FROM TB_MDM_META_REV B WHERE B.TARGET_TYPE = 'CODE' AND B.TARGET_KEY = A.MARU_CODE_ID AND B.C_PGM_ID = 'V18__mcm_codes_to_master_code');
