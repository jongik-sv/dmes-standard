-- ============================================================
-- V27: 기존 컬럼에 「사람 지정 이름」(등록 대상의 새 컬럼 이름 초안) 칸을 더한다
-- ============================================================
--
-- 대상 스키마: MDMAPUSER   위치: mdm/oracle
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경(2026-12-21 사용자 「맵핑 등록하면 컬럼 등록 대상이 되어야 하는데」):
--   탭 ① [맵핑 등록]에서 새 논리명·물리명을 주면 사전 컬럼을 바로 만들지 않는다. 사람이 고른 이름을 이 칸에 남기고
--   등록 대상(REG_TGT_YN = Y)에 담는다. 탭 ③ [모두 등록](mapSaveBatch)이 이 이름으로 사전 컬럼을 만들고 맵핑한다.
--   - REG_LOGICAL: 사람 지정 논리명. 길이는 탭 ① 입력 칸과 같은 200자.
--   - REG_PHYS: 사람 지정 물리명. 사전 컬럼 물리명(TB_MDM_COLUMN.PHYS_NAME VARCHAR2(50 CHAR))과 같은 길이.
--   바로 맵핑(있는 사전 컬럼에 연결·탭 ③ 등록)하거나 대상에서 빼면 둘 다 비운다.
--
-- 컬럼 순서(flyway-migration-add §4-1): 두 칸은 엔티티(MdmLgcCol) 마지막 필드(REG_TGT_BY 뒤)다. VER·감사 칸보다 앞에 둔다.
--   비-PK 컬럼 전부를 INVISIBLE → 규칙 순서로 VISIBLE 한다(V24 와 같은 방식).
--
-- 멱등성·반영 주의:
--   - 컬럼 추가는 DDL 이라 다시 돌리면 실패한다(Flyway 가 한 번만 돌린다).
--   - 문장은 줄 끝 세미콜론으로 끝낸다. 문자열 안에는 세미콜론을 넣지 않는다.
-- ============================================================

-- ── 1. 사람 지정 이름 칸 ─────────────────────────────────────

alter table TB_MDM_LGC_COL add (
    REG_LOGICAL            VARCHAR2(200 CHAR),
    REG_PHYS               VARCHAR2(50 CHAR)
);
comment on column TB_MDM_LGC_COL.REG_LOGICAL is '등록 대상 사람 지정 논리명';
comment on column TB_MDM_LGC_COL.REG_PHYS is '등록 대상 사람 지정 물리명';

-- ── 2. 컬럼 순서 ────────────────────────────────────────────

-- TB_MDM_LGC_COL: 앞에 남김 LGC_COL_ID
alter table TB_MDM_LGC_COL modify (LOAD_ID invisible, SRC_SYS invisible, OWNER invisible, TABLE_NAME invisible, COLUMN_NAME invisible, TBL_GRP invisible, EXCL_CAND_YN invisible, COMMENTS invisible, CLEAN_CMT invisible, CLEAN_RULES invisible, CLEAN_EDITED_YN invisible, CLEAN_DONE_YN invisible, DATA_TYPE invisible, DATA_LEN invisible, DATA_SCALE invisible, NULL_YN invisible, PK_SEQ invisible, TYPE_SRC invisible, PROC_STAT invisible, SPLIT_DONE_YN invisible, SPLIT_JSON invisible, PROP_LOGICAL invisible, PROP_PHYS invisible, PLACEHOLDER_YN invisible, EXCL_RSN invisible, MEMO invisible, REG_TGT_YN invisible, REG_TGT_AT invisible, REG_TGT_BY invisible, REG_LOGICAL invisible, REG_PHYS invisible, VER invisible, C_USR_ID invisible, C_AT invisible, C_SVC_ID invisible, C_PGM_ID invisible, U_USR_ID invisible, U_AT invisible, U_SVC_ID invisible, U_PGM_ID invisible);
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
alter table TB_MDM_LGC_COL modify (REG_LOGICAL visible);
alter table TB_MDM_LGC_COL modify (REG_PHYS visible);
alter table TB_MDM_LGC_COL modify (VER visible);
alter table TB_MDM_LGC_COL modify (C_USR_ID visible);
alter table TB_MDM_LGC_COL modify (C_AT visible);
alter table TB_MDM_LGC_COL modify (C_SVC_ID visible);
alter table TB_MDM_LGC_COL modify (C_PGM_ID visible);
alter table TB_MDM_LGC_COL modify (U_USR_ID visible);
alter table TB_MDM_LGC_COL modify (U_AT visible);
alter table TB_MDM_LGC_COL modify (U_SVC_ID visible);
alter table TB_MDM_LGC_COL modify (U_PGM_ID visible);
