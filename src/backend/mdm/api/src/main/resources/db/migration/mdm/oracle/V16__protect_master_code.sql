-- ============================================================
-- V16: 보호 코드와 고정 값 (마루 코드를 지우거나 끝내지 못하게 한다)
-- ============================================================
--
-- 대상 스키마: MDMAPUSER   위치: mdm/oracle
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경(2026-12-14 사용자 결정):
--   프로그램이 읽는 중요한 마루 코드는 화면에서 삭제·폐기되거나 쓸 버전이 없어지면 안 된다(업무 모듈의 MdmMasterCodes.list 가
--   빈 목록을 돌려 콤보·저장 검사가 멈춘다). 그래서 두 가지를 둔다.
--   1) TB_MDM_CODE.PROTECT_YN — 'Y' 면 보호 코드다. 삭제, 폐기, 하나뿐인 확정 버전의 확정 취소를 서버가 거부한다.
--      이 값은 Flyway 파일로만 바꾼다. 화면에는 바꾸는 곳이 없고 엔티티도 updatable = false 다.
--   2) TB_MDM_CODE_FIXED — 프로그램이 값 자체를 읽는 코드 값(고정 값). 새 버전에서 이름을 바꾸거나 다른 값을 더할 수는 있지만
--      고정 값을 빼지는 못한다(코드 편집 저장·되돌리기에서 거부, 확정 검사 9항에서 한 번 더 거부).
--
-- 고정 값을 TB_MDM_CODE_ITEM 의 칸이 아니라 따로 둔 이유:
--   코드 행은 버전 구간 [FROM_VER, TO_VER) 행이다. 값을 고치면(CHANGED) 옛 행을 닫고 새 FROM_VER 로 새 행을 연다
--   (MasterCodeItemSegmentOps.applyItems). 행 칸에 표시를 두면 모든 구간 연산·복원·DRAFT 삭제 복구가 그 칸을 옮겨 적어야 하고,
--   하나라도 빠지면 표시가 조용히 사라진다. 고정 값은 버전과 무관한 (마루 코드, 코드 값) 사실이라 버전 밖 표가 맞다.
--   이 표도 Flyway 파일로만 쓴다(화면·서비스에 쓰는 곳 없음).
--
-- 이번에 보호하는 코드(V15 가 옮긴 MCM 분류 코드):
--   WIDGET_CTG — 화면 코드에 등록된 위젯 메타(m-mcm/widgets/*/widget.meta.ts 의 category)가 COMMON·PROD·QUAL·LOGI 를 쓴다.
--   USRQ_CTG   — MCM 견본 쿼리 시드(mcm-core V15__user_query_samples)가 SAMPLE 을 쓴다.
--   공지 분류(URGENT 등)·Y/N·I/O·모듈 코드는 아직 마루 코드(TB_MDM_CODE)에 없다. 옮길 때 그 파일에서 보호·고정 값을 함께 넣는다.
--
-- 컬럼 순서(flyway-migration-add §4-1): PROTECT_YN 은 엔티티(MdmCode) 마지막 필드(CODE_LEN 뒤)다. LAST_CHG_SEQ(매핑 안 함)는
--   V14 처럼 엔티티 필드 뒤에 둔다. 비-PK 컬럼 전부를 INVISIBLE → 규칙 순서로 VISIBLE 한다.
--
-- 멱등성·반영 주의:
--   - 코드가 없는 DB 에서도 실패하지 않게 UPDATE 는 ID 로 걸러 쓰고, 고정 값은 그 코드·값이 있을 때만 넣는다.
--   - 문장은 줄 끝 세미콜론으로 끝낸다. 문자열 안에는 세미콜론을 넣지 않는다.
-- ============================================================

-- ── 1. 보호 표시 칸 ─────────────────────────────────────────

alter table TB_MDM_CODE add (PROTECT_YN varchar2(1 char) default 'N' not null);
alter table TB_MDM_CODE add constraint CK_TB_MDM_CODE_PROTECT_YN check (PROTECT_YN in ('Y', 'N'));
comment on column TB_MDM_CODE.PROTECT_YN is '보호 여부';

-- TB_MDM_CODE: 앞에 남김 MARU_CODE_ID
alter table TB_MDM_CODE modify (MARU_CODE_NAME invisible, STATUS invisible, SOURCE_KIND invisible, SOURCE_SYSTEM invisible, DESCRIPTION invisible, ATTR01_NAME invisible, ATTR02_NAME invisible, ATTR03_NAME invisible, ATTR04_NAME invisible, ATTR05_NAME invisible, ATTR06_NAME invisible, ATTR07_NAME invisible, ATTR08_NAME invisible, ATTR09_NAME invisible, ATTR10_NAME invisible, LVL_CNT invisible, CODE_LEN invisible, PROTECT_YN invisible, LAST_CHG_SEQ invisible, VER invisible, C_USR_ID invisible, C_AT invisible, C_SVC_ID invisible, C_PGM_ID invisible, U_USR_ID invisible, U_AT invisible, U_SVC_ID invisible, U_PGM_ID invisible);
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

-- ── 2. 고정 값 표 ──────────────────────────────────────────

CREATE TABLE TB_MDM_CODE_FIXED (
    MARU_CODE_ID           VARCHAR2(50 CHAR) NOT NULL,
    CODE                   VARCHAR2(50 CHAR) NOT NULL,
    DESCRIPTION            VARCHAR2(4000 BYTE),
    VER                    NUMBER(19),
    C_USR_ID               VARCHAR2(100 CHAR),
    C_AT                   TIMESTAMP(6),
    C_SVC_ID               VARCHAR2(100 CHAR),
    C_PGM_ID               VARCHAR2(100 CHAR),
    U_USR_ID               VARCHAR2(100 CHAR),
    U_AT                   TIMESTAMP(6),
    U_SVC_ID               VARCHAR2(100 CHAR),
    U_PGM_ID               VARCHAR2(100 CHAR),
    CONSTRAINT PK_TB_MDM_CODE_FIXED PRIMARY KEY (MARU_CODE_ID, CODE)
);
ALTER TABLE TB_MDM_CODE_FIXED ADD CONSTRAINT FK_TB_MDM_CODE_FIXED_CODE FOREIGN KEY (MARU_CODE_ID) REFERENCES TB_MDM_CODE (MARU_CODE_ID);

COMMENT ON TABLE TB_MDM_CODE_FIXED IS '마루 코드 고정 값';
COMMENT ON COLUMN TB_MDM_CODE_FIXED.MARU_CODE_ID IS '마루 코드 아이디';
COMMENT ON COLUMN TB_MDM_CODE_FIXED.CODE IS '코드';
COMMENT ON COLUMN TB_MDM_CODE_FIXED.DESCRIPTION IS '설명';
COMMENT ON COLUMN TB_MDM_CODE_FIXED.VER IS '버전';
COMMENT ON COLUMN TB_MDM_CODE_FIXED.C_USR_ID IS '생성자 아이디';
COMMENT ON COLUMN TB_MDM_CODE_FIXED.C_AT IS '생성일시';
COMMENT ON COLUMN TB_MDM_CODE_FIXED.C_SVC_ID IS '생성 서비스 아이디';
COMMENT ON COLUMN TB_MDM_CODE_FIXED.C_PGM_ID IS '생성 프로그램 아이디';
COMMENT ON COLUMN TB_MDM_CODE_FIXED.U_USR_ID IS '수정자 아이디';
COMMENT ON COLUMN TB_MDM_CODE_FIXED.U_AT IS '수정일시';
COMMENT ON COLUMN TB_MDM_CODE_FIXED.U_SVC_ID IS '수정 서비스 아이디';
COMMENT ON COLUMN TB_MDM_CODE_FIXED.U_PGM_ID IS '수정 프로그램 아이디';

-- ── 3. 보호 코드 지정 ───────────────────────────────────────

UPDATE TB_MDM_CODE
SET    PROTECT_YN = 'Y'
     , U_USR_ID   = 'SYSTEM'
     , U_AT       = TIMESTAMP '2026-12-14 00:00:00'
     , U_SVC_ID   = 'flyway'
     , U_PGM_ID   = 'V16__protect_master_code'
WHERE  MARU_CODE_ID IN ('WIDGET_CTG', 'USRQ_CTG');

-- ── 4. 고정 값 (코드와 그 값이 있을 때만) ─────────────────────────

INSERT INTO TB_MDM_CODE_FIXED
     ( MARU_CODE_ID, CODE, DESCRIPTION
     , VER
     , C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID
     )
SELECT S.MARU_CODE_ID, S.CODE, S.DESCRIPTION
     , 0
     , 'SYSTEM', TIMESTAMP '2026-12-14 00:00:00', 'flyway', 'V16__protect_master_code'
     , 'SYSTEM', TIMESTAMP '2026-12-14 00:00:00', 'flyway', 'V16__protect_master_code'
FROM   (SELECT 'WIDGET_CTG' AS MARU_CODE_ID, 'COMMON' AS CODE, '화면 코드 위젯 메타(공지·알림 등)가 쓴다' AS DESCRIPTION FROM DUAL
        UNION ALL SELECT 'WIDGET_CTG', 'PROD', '화면 코드 위젯 메타가 쓴다'   FROM DUAL
        UNION ALL SELECT 'WIDGET_CTG', 'QUAL', '화면 코드 위젯 메타가 쓴다'   FROM DUAL
        UNION ALL SELECT 'WIDGET_CTG', 'LOGI', '화면 코드 위젯 메타가 쓴다'   FROM DUAL
        UNION ALL SELECT 'USRQ_CTG',   'SAMPLE', 'MCM 견본 쿼리 시드가 쓴다' FROM DUAL) S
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

-- ── 5. 캐시 무효화 기록 ─────────────────────────────────────────
-- 보호·고정 값은 업무 모듈 캐시 내용(코드 목록)을 바꾸지 않는다. 기록을 남기지 않는다.
