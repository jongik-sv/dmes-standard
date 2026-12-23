-- ============================================================
-- V30: 기존 컬럼에 「직접 맞춤」 칸을 더한다
-- ============================================================
--
-- 대상 스키마: MDMAPUSER   위치: mdm/oracle
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경(2026-12-23 사용자 「재분해를 지원하고 그래도 안되면 사람이 직접 각 용어별 약어를 분리할 수 있는 기능」):
--   설명의 낱말과 기존 컬럼명 조각은 프로그램이 자리를 맞춘다(LgcCandClues). 못 맞춘 행은 사람이 정한다(LgcAlign).
--   - MANUAL_ALIGN: 사람이 나눈 낱말과 낱말별 컬럼명 조각 순번 [{"s":"무늬","at":[0]}]. NULL 이면 자동.
--     분해·옛 약어 단서·유추 입력이 이 값을 먼저 쓴다. 낱말을 이은 글이 다듬은 설명과 다르면 쓰지 않는다.
--
-- 컬럼 순서(flyway-migration-add §4-1): MANUAL_ALIGN 은 엔티티(MdmLgcCol) 마지막 필드(REG_PHYS 뒤)다. VER·감사 칸보다 앞에 둔다.
--   비-PK 컬럼 전부를 INVISIBLE → 규칙 순서로 VISIBLE 한다(V26·V28 과 같은 방식).
--
-- 멱등성·반영 주의:
--   - 컬럼 추가는 DDL 이라 다시 돌리면 실패한다(Flyway 가 한 번만 돌린다).
--   - 문장은 줄 끝 세미콜론으로 끝낸다. 문자열 안에는 세미콜론을 넣지 않는다.
-- ============================================================

-- ── 1. 직접 맞춤 칸 ─────────────────────────────────────────

alter table TB_MDM_LGC_COL add (
    MANUAL_ALIGN           VARCHAR2(4000 BYTE)
);
alter table TB_MDM_LGC_COL add constraint CK_TB_MDM_LGC_COL_ALIGN check (MANUAL_ALIGN is null or MANUAL_ALIGN is json strict);
comment on column TB_MDM_LGC_COL.MANUAL_ALIGN is '직접 맞춤(사람이 나눈 설명 낱말과 낱말별 컬럼명 조각 순번, 없으면 자동)';

-- ── 2. 컬럼 순서 ────────────────────────────────────────────

-- TB_MDM_LGC_COL: 앞에 남김 LGC_COL_ID
alter table TB_MDM_LGC_COL modify (LOAD_ID invisible, SRC_SYS invisible, OWNER invisible, TABLE_NAME invisible, COLUMN_NAME invisible, TBL_GRP invisible, EXCL_CAND_YN invisible, COMMENTS invisible, CLEAN_CMT invisible, CLEAN_RULES invisible, CLEAN_EDITED_YN invisible, CLEAN_DONE_YN invisible, DATA_TYPE invisible, DATA_LEN invisible, DATA_SCALE invisible, NULL_YN invisible, PK_SEQ invisible, TYPE_SRC invisible, PROC_STAT invisible, SPLIT_DONE_YN invisible, SPLIT_JSON invisible, PROP_LOGICAL invisible, PROP_PHYS invisible, PLACEHOLDER_YN invisible, EXCL_RSN invisible, MEMO invisible, REG_TGT_YN invisible, REG_TGT_AT invisible, REG_TGT_BY invisible, REG_LOGICAL invisible, REG_PHYS invisible, MANUAL_ALIGN invisible, VER invisible, C_USR_ID invisible, C_AT invisible, C_SVC_ID invisible, C_PGM_ID invisible, U_USR_ID invisible, U_AT invisible, U_SVC_ID invisible, U_PGM_ID invisible);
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
alter table TB_MDM_LGC_COL modify (MANUAL_ALIGN visible);
alter table TB_MDM_LGC_COL modify (VER visible);
alter table TB_MDM_LGC_COL modify (C_USR_ID visible);
alter table TB_MDM_LGC_COL modify (C_AT visible);
alter table TB_MDM_LGC_COL modify (C_SVC_ID visible);
alter table TB_MDM_LGC_COL modify (C_PGM_ID visible);
alter table TB_MDM_LGC_COL modify (U_USR_ID visible);
alter table TB_MDM_LGC_COL modify (U_AT visible);
alter table TB_MDM_LGC_COL modify (U_SVC_ID visible);
alter table TB_MDM_LGC_COL modify (U_PGM_ID visible);
