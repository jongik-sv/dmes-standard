-- 비슷한 역할 찾기: 화면(OBJECT)별 버튼·팝업 값을 낱개로 풀어 순서와 상관없이 비교한다
with base as (
  select p.role_id, p.object_id, 'B' kind, p.btn_perm v from MCMAPUSER.TB_MCM_SEC_ROLE_PERM p
  union all select p.role_id, p.object_id, 'P', p.popup_perm from MCMAPUSER.TB_MCM_SEC_ROLE_PERM p where p.popup_perm is not null
),
tok as (  -- (역할, 화면, 종류, 값 하나)
  select distinct b.role_id r, b.object_id||'|'||b.kind||'|'||trim(regexp_substr(b.v, '[^,]+', 1, lv.column_value)) k
  from base b, table(cast(multiset(select level from dual connect by level <= regexp_count(b.v, ',') + 1) as sys.odcinumberlist)) lv
  where trim(regexp_substr(b.v, '[^,]+', 1, lv.column_value)) is not null
  union  -- 값이 없는 줄(화면만 등록)도 항목 하나로 센다
  select role_id, object_id||'|-|' from MCMAPUSER.TB_MCM_SEC_ROLE_PERM
),
roles as (select role_id r from MCMAPUSER.TB_MCM_SEC_ROLE where use_tp = 'Y' and role_id <> 'SYSADMIN'),
t as (select tok.* from tok join roles on roles.r = tok.r),
n as (select r, count(*) c from t group by r),
o as (select distinct role_id r, object_id oid from MCMAPUSER.TB_MCM_SEC_ROLE_PERM),
no as (select r, count(*) c from o group by r),
x as (select a.r ra, b.r rb, count(*) common from t a join t b on a.k = b.k and a.r < b.r group by a.r, b.r),
xo as (select a.r ra, b.r rb, count(*) common from o a join o b on a.oid = b.oid and a.r < b.r group by a.r, b.r)
select x.ra, x.rb,
       round(x.common / (na.c + nb.c - x.common) * 100, 1) same_value_pct,
       round(xo.common / (ma.c + mb.c - xo.common) * 100, 1) same_screen_pct,
       round(x.common / least(na.c, nb.c) * 100, 1) contain_pct,  -- 포함 % = 겹침 ÷ 작은 역할(D15)
       na.c items_a, nb.c items_b, ma.c screens_a, mb.c screens_b
from x join n na on na.r = x.ra join n nb on nb.r = x.rb
       join xo on xo.ra = x.ra and xo.rb = x.rb
       join no ma on ma.r = x.ra join no mb on mb.r = x.rb
order by greatest(round(x.common / (na.c + nb.c - x.common) * 100, 1), round(x.common / least(na.c, nb.c) * 100, 1)) desc fetch first 50 rows only;
