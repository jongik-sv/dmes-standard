-- ============================================================
-- V22: 용어의 동의어·별칭 칸을 뜻에 맞게 나눠 옮긴다
-- ============================================================
--
-- 대상 스키마: MDMAPUSER   위치: mdm/oracle
-- 이 파일은 그 스키마 주인으로 접속해 실행된다(앱 Flyway 또는 pdb.mjs template-schema, 운영은 DBA).
--
-- 배경(2026-12-21 사용자 결정):
--   별칭(ALIASES)  = MES 안에서 같은 단어를 다르게 부르는 말(예: 일자 ← 날짜, 입도 ← 사포).
--   동의어(SYNONYMS) = 다른 시스템에서 같은 뜻으로 쓰는 말(예: 속도 ← VEL·VELOCITY).
--   지금 값은 반대로 들어가 있다 — 동의어 칸에 한글 다른 말, 별칭 칸에 영문 꼴.
--   그래서 한글이 든 말은 별칭으로, 한글이 없는 말은 동의어로 모은다(사용자 지시: 「동의어 칸 한글 말은 별칭으로 옮기고 VEL 류는 동의어로」).
--
-- 규칙:
--   - 새 별칭  = 지금 별칭 중 한글 든 말 + 지금 동의어 중 한글 든 말 (이 순서).
--   - 새 동의어 = 지금 동의어 중 한글 없는 말 + 지금 별칭 중 한글 없는 말 (이 순서).
--   - 같은 칸 안 같은 말(대소문자 무시)은 처음 것 하나만 남긴다. 비면 NULL.
--   - 분해 엔진은 두 칸을 모두 표면형으로 찾는다(TermDictionary, 불변 규칙 I5) — 물리명은 바뀌지 않는다.
--   - 같은 배포에서 엔진의 두 칸 역할도 바꾼다(D-170 의 뜻 유지): 별칭으로 찾은 말은 논리명에 입력한 말 그대로,
--     동의어로 찾은 말은 대표 용어 이름. 후보 순서는 NAME < ALIAS < SYNONYM(I6). 그래서 옛 동의어 칸의 한글 말
--     (구분 ← 유형, 수 ← 건수 등)은 논리명도 전과 같다.
--   - 논리명이 바뀌는 말(L_MAIN 12-21 기준 8개): 옛 별칭 칸의 한글 말(항구 ← 항·포트)은 이제 입력한 말을 남기고,
--     옛 동의어 칸의 한글 없는 말(아이디 ← ID, 리드타임 ← LT, 레벨2·3 ← L2·Level2·L3·Level3)은 대표 이름으로 바뀐다.
--   - 동의어·별칭은 임베딩 입력이 아니므로 다시 인코딩하지 않는다.
--
-- 멱등성·반영 주의:
--   - 다시 돌려도 결과가 같다(이미 나뉜 값은 제자리에 남는다).
--   - 한 UPDATE 의 SET 식은 바뀌기 전 값을 읽는다(Oracle 문장 단위 읽기 일관성).
--   - 업무 모듈 캐시 내용을 바꾸지 않으므로 캐시 무효화 기록은 남기지 않는다. MDM 용어 캐시는 재기동 때 다시 읽는다.
--   - 문장은 줄 끝 세미콜론으로 끝낸다. 문자열 안에는 세미콜론을 넣지 않는다.
-- ============================================================

update TB_MDM_TERM t
   set ALIASES = (
         select json_arrayagg(w.val order by w.src, w.ord returning varchar2(4000))
           from (
                 select x.val, x.src, x.ord,
                        row_number() over (partition by upper(x.val) order by x.src, x.ord) as rn
                   from (
                         select a.val, 1 as src, a.ord
                           from json_table(t.ALIASES, '$[*]' columns (ord for ordinality, val varchar2(400) path '$')) a
                          where regexp_like(a.val, '[가-힣]')
                         union all
                         select s.val, 2 as src, s.ord
                           from json_table(t.SYNONYMS, '$[*]' columns (ord for ordinality, val varchar2(400) path '$')) s
                          where regexp_like(s.val, '[가-힣]')
                        ) x
                  where trim(x.val) is not null
                ) w
          where w.rn = 1),
       SYNONYMS = (
         select json_arrayagg(w.val order by w.src, w.ord returning varchar2(4000))
           from (
                 select x.val, x.src, x.ord,
                        row_number() over (partition by upper(x.val) order by x.src, x.ord) as rn
                   from (
                         select s.val, 1 as src, s.ord
                           from json_table(t.SYNONYMS, '$[*]' columns (ord for ordinality, val varchar2(400) path '$')) s
                          where not regexp_like(s.val, '[가-힣]')
                         union all
                         select a.val, 2 as src, a.ord
                           from json_table(t.ALIASES, '$[*]' columns (ord for ordinality, val varchar2(400) path '$')) a
                          where not regexp_like(a.val, '[가-힣]')
                        ) x
                  where trim(x.val) is not null
                ) w
          where w.rn = 1)
 where t.SYNONYMS is not null
    or t.ALIASES is not null;
