-- ============================================================
-- V45: 역할 퍼미션에 AI 권한(AI_PERM) 열 추가 — AI 도우미가 누를 수 있는 버튼
-- ============================================================
--
-- 대상 스키마: MCMAPUSER   위치: oracle/mcmapuser
--
-- 배경 (사용자 결정 2026-12-07, D48 · 시안 perm-mng-screen.html #ai):
--   - 사람 버튼 권한(BTN_PERM·POPUP_PERM)과 따로, AI 도우미가 누를 버튼만 고른다.
--   - 값 = action 코드 쉼표 목록, 그 줄의 BTN_PERM ∪ POPUP_PERM 안에서만. NULL = AI 는 이 오브젝트 버튼을 못 누른다.
--   - 사용자 AI 권한 = ∪ 역할 (AI_PERM ∩ 그 줄의 효과 값). SYSADMIN 은 행이 없고 전부.
--   - 처음 값 = 버튼 권한 + 팝업 권한 복사 → 지금 AI 동작 그대로(결정 ②).
alter table TB_MCM_SEC_ROLE_PERM add (AI_PERM varchar2(1000 char));

update TB_MCM_SEC_ROLE_PERM
   set AI_PERM = case when POPUP_PERM is null then BTN_PERM else BTN_PERM || ',' || POPUP_PERM end;

COMMENT ON COLUMN TB_MCM_SEC_ROLE_PERM.AI_PERM IS 'AI 권한(AI 도우미가 누를 action 코드, 쉼표 구분, BTN_PERM∪POPUP_PERM 안)';
