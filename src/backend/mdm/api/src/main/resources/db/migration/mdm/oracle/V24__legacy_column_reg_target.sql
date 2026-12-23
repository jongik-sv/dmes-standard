-- ============================================================
-- V24: 기존 컬럼에 「컬럼 등록 대상」 표시 칸을 더한다
-- ============================================================
--
-- 대상 스키마: MDMAPUSER   위치: mdm/oracle
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경(2026-12-21 사용자 「컬럼 등록 대상으로 등록하고 대상을 보면서 한번에 작업」):
--   기존 컬럼 관리 탭 ①에서 고른 기존 컬럼을 「등록 대상」에 넣고, 탭 ③에서 대상만 보며 사전 컬럼 맵핑을 한꺼번에 한다.
--   설계 docs/superpowers/specs/2026-12-21-legacy-column-migration-design.md §10, 기능설계서 §5·§6.
--   - REG_TGT_YN: 등록 대상 여부(Y·N, 처음 값 N).
--   - REG_TGT_AT·REG_TGT_BY: 대상에 넣은 일시·사용자 아이디. 대상에서 빼면 비운다.
--   맵핑 자체는 TB_MDM_COL_MAP_RULE 에 남는다. 이 칸은 작업 목록 표시만 한다.
--
-- 컬럼 순서(flyway-migration-add §4-1): 세 칸은 엔티티(MdmLgcCol) 마지막 필드(MEMO 뒤)다. VER·감사 칸보다 앞에 둔다.
--   비-PK 컬럼 전부를 INVISIBLE → 규칙 순서로 VISIBLE 한다(V21 과 같은 방식).
--
-- 멱등성·반영 주의:
--   - 컬럼 추가는 DDL 이라 다시 돌리면 실패한다(Flyway 가 한 번만 돌린다).
--   - 문장은 줄 끝 세미콜론으로 끝낸다. 문자열 안에는 세미콜론을 넣지 않는다.
-- ============================================================

-- ── 1. 등록 대상 칸 ─────────────────────────────────────────

alter table TB_MDM_LGC_COL add (
    REG_TGT_YN             CHAR(1) DEFAULT 'N' NOT NULL,
    REG_TGT_AT             TIMESTAMP(6),
    REG_TGT_BY             VARCHAR2(100 CHAR),
    CONSTRAINT CK_TB_MDM_LGC_COL_REG_TGT CHECK (REG_TGT_YN IN ('Y','N'))
);
comment on column TB_MDM_LGC_COL.REG_TGT_YN is '컬럼 등록 대상 여부';
comment on column TB_MDM_LGC_COL.REG_TGT_AT is '등록 대상 지정 일시';
comment on column TB_MDM_LGC_COL.REG_TGT_BY is '등록 대상 지정 사용자 아이디';

-- 대상 목록(탭 ③)은 등록 대상 행만 COLUMN_NAME 으로 묶어 읽는다.
create index IX_TB_MDM_LGC_COL_REG_TGT on TB_MDM_LGC_COL (REG_TGT_YN, COLUMN_NAME);

-- ── 2. 컬럼 순서 ────────────────────────────────────────────

-- TB_MDM_LGC_COL: 앞에 남김 LGC_COL_ID
alter table TB_MDM_LGC_COL modify (LOAD_ID invisible, SRC_SYS invisible, OWNER invisible, TABLE_NAME invisible, COLUMN_NAME invisible, TBL_GRP invisible, EXCL_CAND_YN invisible, COMMENTS invisible, CLEAN_CMT invisible, CLEAN_RULES invisible, CLEAN_EDITED_YN invisible, CLEAN_DONE_YN invisible, DATA_TYPE invisible, DATA_LEN invisible, DATA_SCALE invisible, NULL_YN invisible, PK_SEQ invisible, TYPE_SRC invisible, PROC_STAT invisible, SPLIT_DONE_YN invisible, SPLIT_JSON invisible, PROP_LOGICAL invisible, PROP_PHYS invisible, PLACEHOLDER_YN invisible, EXCL_RSN invisible, MEMO invisible, REG_TGT_YN invisible, REG_TGT_AT invisible, REG_TGT_BY invisible, VER invisible, C_USR_ID invisible, C_AT invisible, C_SVC_ID invisible, C_PGM_ID invisible, U_USR_ID invisible, U_AT invisible, U_SVC_ID invisible, U_PGM_ID invisible);
alter table TB_MDM_LGC_COL modify (LOAD_ID visible);
alter table TB_MDM_LGC_COL modify (SRC_SYS visible);
alter table TB_MDM_LGC_COL modify (OWNER visible);
alter table TB_MDM_LGC_COL modify (TABLE_NAME visible);
alter table TB_MDM_LGC_COL modify (COLUMN_NAME visible);
alter table TB_MDM_LGC_COL modify (TBL_GRP visible);
alter table TB_MDM_LGC_COL modify (EXCL_CAND_YN visible);
alter table TB_MDM_LGC_COL modify (COMMENTS visible);
alter table TB_MDM_LGC_COL modify (CLEAN_CMT visible);
alter table TB_MDM_LGC_COL modify (CLEAN_RULES visible);
alter table TB_MDM_LGC_COL modify (CLEAN_EDITED_YN visible);
alter table TB_MDM_LGC_COL modify (CLEAN_DONE_YN visible);
alter table TB_MDM_LGC_COL modify (DATA_TYPE visible);
alter table TB_MDM_LGC_COL modify (DATA_LEN visible);
alter table TB_MDM_LGC_COL modify (DATA_SCALE visible);
alter table TB_MDM_LGC_COL modify (NULL_YN visible);
alter table TB_MDM_LGC_COL modify (PK_SEQ visible);
alter table TB_MDM_LGC_COL modify (TYPE_SRC visible);
alter table TB_MDM_LGC_COL modify (PROC_STAT visible);
alter table TB_MDM_LGC_COL modify (SPLIT_DONE_YN visible);
alter table TB_MDM_LGC_COL modify (SPLIT_JSON visible);
alter table TB_MDM_LGC_COL modify (PROP_LOGICAL visible);
alter table TB_MDM_LGC_COL modify (PROP_PHYS visible);
alter table TB_MDM_LGC_COL modify (PLACEHOLDER_YN visible);
alter table TB_MDM_LGC_COL modify (EXCL_RSN visible);
alter table TB_MDM_LGC_COL modify (MEMO visible);
alter table TB_MDM_LGC_COL modify (REG_TGT_YN visible);
alter table TB_MDM_LGC_COL modify (REG_TGT_AT visible);
alter table TB_MDM_LGC_COL modify (REG_TGT_BY visible);
alter table TB_MDM_LGC_COL modify (VER visible);
alter table TB_MDM_LGC_COL modify (C_USR_ID visible);
alter table TB_MDM_LGC_COL modify (C_AT visible);
alter table TB_MDM_LGC_COL modify (C_SVC_ID visible);
alter table TB_MDM_LGC_COL modify (C_PGM_ID visible);
alter table TB_MDM_LGC_COL modify (U_USR_ID visible);
alter table TB_MDM_LGC_COL modify (U_AT visible);
alter table TB_MDM_LGC_COL modify (U_SVC_ID visible);
alter table TB_MDM_LGC_COL modify (U_PGM_ID visible);
