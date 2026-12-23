-- ============================================================
-- V28: 용어 대상에 「옛 약어(사람)」 칸을 더한다
-- ============================================================
--
-- 대상 스키마: MDMAPUSER   위치: mdm/oracle
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경(2026-12-22 사용자 「용어대상에서 옛 약어를 모두 수정할 수 있게」):
--   옛 약어는 기존 컬럼명 조각을 설명 낱말 자리에 맞춰 계산한다(LgcCandClues). 잘못 잡힌 것을 사람이 바로잡는다.
--   - OLD_ABBR: 사람이 정한 옛 약어(대문자, 최대 60자). 있으면 목록 「옛 약어」와 유추 입력 약어 단서 첫째로 쓴다. 비면 NULL(계산 값).
--
-- 컬럼 순서(flyway-migration-add §4-1): OLD_ABBR 는 엔티티(MdmTermCand) 마지막 필드(MANUAL_YN 뒤)다. VER·감사 칸보다 앞에 둔다.
--   비-PK 컬럼 전부를 INVISIBLE → 규칙 순서로 VISIBLE 한다(V25·V26 과 같은 방식).
--
-- 멱등성·반영 주의:
--   - 컬럼 추가는 DDL 이라 다시 돌리면 실패한다(Flyway 가 한 번만 돌린다).
--   - 문장은 줄 끝 세미콜론으로 끝낸다. 문자열 안에는 세미콜론을 넣지 않는다.
-- ============================================================

-- ── 1. 옛 약어 칸 ───────────────────────────────────────────

alter table TB_MDM_TERM_CAND add (
    OLD_ABBR               VARCHAR2(60 CHAR)
);
comment on column TB_MDM_TERM_CAND.OLD_ABBR is '옛 약어(사람이 정함, 유추 입력 약어 단서 첫째)';

-- ── 2. 컬럼 순서 ────────────────────────────────────────────

-- TB_MDM_TERM_CAND: 앞에 남김 CAND_ID
alter table TB_MDM_TERM_CAND modify (WORD invisible, CAND_STAT invisible, PREV_STAT invisible, AI_JSON invisible, FIX_JSON invisible, TERM_ID invisible, INFER_ERR invisible, MEMO invisible, HINT invisible, MANUAL_YN invisible, OLD_ABBR invisible, VER invisible, C_USR_ID invisible, C_AT invisible, C_SVC_ID invisible, C_PGM_ID invisible, U_USR_ID invisible, U_AT invisible, U_SVC_ID invisible, U_PGM_ID invisible);
alter table TB_MDM_TERM_CAND modify (WORD visible);
alter table TB_MDM_TERM_CAND modify (CAND_STAT visible);
alter table TB_MDM_TERM_CAND modify (PREV_STAT visible);
alter table TB_MDM_TERM_CAND modify (AI_JSON visible);
alter table TB_MDM_TERM_CAND modify (FIX_JSON visible);
alter table TB_MDM_TERM_CAND modify (TERM_ID visible);
alter table TB_MDM_TERM_CAND modify (INFER_ERR visible);
alter table TB_MDM_TERM_CAND modify (MEMO visible);
alter table TB_MDM_TERM_CAND modify (HINT visible);
alter table TB_MDM_TERM_CAND modify (MANUAL_YN visible);
alter table TB_MDM_TERM_CAND modify (OLD_ABBR visible);
alter table TB_MDM_TERM_CAND modify (VER visible);
alter table TB_MDM_TERM_CAND modify (C_USR_ID visible);
alter table TB_MDM_TERM_CAND modify (C_AT visible);
alter table TB_MDM_TERM_CAND modify (C_SVC_ID visible);
alter table TB_MDM_TERM_CAND modify (C_PGM_ID visible);
alter table TB_MDM_TERM_CAND modify (U_USR_ID visible);
alter table TB_MDM_TERM_CAND modify (U_AT visible);
alter table TB_MDM_TERM_CAND modify (U_SVC_ID visible);
alter table TB_MDM_TERM_CAND modify (U_PGM_ID visible);
