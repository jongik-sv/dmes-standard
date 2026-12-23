-- ============================================================
-- V26: 용어 대상 「나눔」 상태와 「사람이 넣음」 표시
-- ============================================================
--
-- 대상 스키마: MDMAPUSER   위치: mdm/oracle
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경(2026-12-21, 붙여 쓴 덩어리 용어 대상 나누기):
--   「수지구분전면1」·「탈지약품보급량」처럼 붙여 쓴 덩어리가 통째로 용어 대상 하나가 된다.
--   - 자동: 모을 때 덩어리를 사전 최장 일치로 다시 잘라 덮지 못한 조각만 모은다(분해 결과는 그대로).
--   - 사람: [나누기](candSplit)로 조각을 정한다. 덩어리 대상은 나눔(SPLIT)이 되고 확정 값의 parts 가 분해 규칙이 된다.
--   - 자동으로 모은 뒤 걸린 행이 없는 옛 덩어리 대상은 지운다(빈 대상 정리). 사람이 넣은 대상은 지우지 않게 표시한다.
--   설계 docs/superpowers/specs/2026-12-21-legacy-column-migration-design.md §5.2·§8, 기능설계서 §6.6·§7.2.
--   - CAND_STAT CHECK 에 'SPLIT' 을 더한다(제약은 지우고 다시 만든다).
--   - MANUAL_YN: 사람이 넣은 대상(Y — [용어 대상으로]·[나누기] 조각·나눈 덩어리). 기본 N.
--
-- 컬럼 순서(flyway-migration-add §4-1): MANUAL_YN 은 엔티티(MdmTermCand) 마지막 필드(HINT 뒤)다. VER·감사 칸보다 앞에 둔다.
--   비-PK 컬럼 전부를 INVISIBLE → 규칙 순서로 VISIBLE 한다(V25 와 같은 방식).
--
-- 멱등성·반영 주의:
--   - 컬럼 추가·제약 변경은 DDL 이라 다시 돌리면 실패한다(Flyway 가 한 번만 돌린다).
--   - 문장은 줄 끝 세미콜론으로 끝낸다. 문자열 안에는 세미콜론을 넣지 않는다.
-- ============================================================

-- ── 1. 나눔 상태 ────────────────────────────────────────────

alter table TB_MDM_TERM_CAND drop constraint CK_TB_MDM_TERM_CAND_STAT;
alter table TB_MDM_TERM_CAND add constraint CK_TB_MDM_TERM_CAND_STAT
    check (CAND_STAT in ('NEW','INFERRED','CONFIRMED','REGISTERED','HOLD','REJECTED','SPLIT'));
comment on column TB_MDM_TERM_CAND.CAND_STAT is '대상 상태(NEW, INFERRED, CONFIRMED, REGISTERED, HOLD, REJECTED, SPLIT)';

-- ── 2. 사람이 넣음 표시 ─────────────────────────────────────

alter table TB_MDM_TERM_CAND add (
    MANUAL_YN              VARCHAR2(1 CHAR) DEFAULT 'N' NOT NULL
);
alter table TB_MDM_TERM_CAND add constraint CK_TB_MDM_TERM_CAND_MANUAL check (MANUAL_YN in ('Y','N'));
comment on column TB_MDM_TERM_CAND.MANUAL_YN is '사람이 넣은 대상 여부(Y면 빈 대상 정리에서 지우지 않음)';

-- ── 3. 컬럼 순서 ────────────────────────────────────────────

-- TB_MDM_TERM_CAND: 앞에 남김 CAND_ID
alter table TB_MDM_TERM_CAND modify (WORD invisible, CAND_STAT invisible, PREV_STAT invisible, AI_JSON invisible, FIX_JSON invisible, TERM_ID invisible, INFER_ERR invisible, MEMO invisible, HINT invisible, MANUAL_YN invisible, VER invisible, C_USR_ID invisible, C_AT invisible, C_SVC_ID invisible, C_PGM_ID invisible, U_USR_ID invisible, U_AT invisible, U_SVC_ID invisible, U_PGM_ID invisible);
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
alter table TB_MDM_TERM_CAND modify (VER visible);
alter table TB_MDM_TERM_CAND modify (C_USR_ID visible);
alter table TB_MDM_TERM_CAND modify (C_AT visible);
alter table TB_MDM_TERM_CAND modify (C_SVC_ID visible);
alter table TB_MDM_TERM_CAND modify (C_PGM_ID visible);
alter table TB_MDM_TERM_CAND modify (U_USR_ID visible);
alter table TB_MDM_TERM_CAND modify (U_AT visible);
alter table TB_MDM_TERM_CAND modify (U_SVC_ID visible);
alter table TB_MDM_TERM_CAND modify (U_PGM_ID visible);
