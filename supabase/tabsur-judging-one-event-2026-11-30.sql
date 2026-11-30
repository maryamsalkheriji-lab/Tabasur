-- تحكيم تَبصَّر في فعالية واحدة بمسارين (30 نوفمبر 2026). يُشغَّل بعد tabsur-judging-2026-11-30.sql، وإعادة تشغيله آمنة.
--   • المحكّم يدخل برمز واحد ويجد مربّعَين: المسار الحضوري والمسار عن بُعد، ويقيّم أعمال كلٍّ منهما.
--   • الترتيب والفائزون الثلاثة وأعلى الإعجابات تُحسب لكل مسار على حدة (jd_projects.category).
--   • أسماء أعضاء الفريق تظهر للمحكّم وللأدمن فقط (jd_project_members)، ولا تُحفظ في جدول يراه الزوار.
--   • الفعاليتان السابقتان tabsur-inperson و tabsur-online تُدمجان في الفعالية «tabsur» دون فقد شيء:
--     المحكّمون ورموزهم وتقييماتهم والإعجابات تنتقل كما هي.
begin;

-- ---------------------------------------------------------------------
-- 1) مسار العمل التنافسي داخل الفعالية
-- ---------------------------------------------------------------------
alter table public.jd_projects add column if not exists category text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'jd_projects_category_check') then
    alter table public.jd_projects add constraint jd_projects_category_check check (category is null or category in ('inperson', 'online'));
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- 2) المتأهلون مع مسارهم: الفريق الذي فيه عضو حضوري واحد أو أكثر «حضوري»، وغيره «عن بُعد»
-- ---------------------------------------------------------------------
drop function if exists public.jd_tabsur_qualified(text);
create function public.jd_tabsur_qualified(p_track text)
 returns table(team_id uuid, code text, team_name text, title text, track_label text, team_size integer, category text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select t.id, t.code, t.name, coalesce(nullif(btrim(t.video_title), ''), t.name),
    case t.track when 'destination' then 'الوجهة وتجربة الزائر' when 'life' then 'جودة الحياة'
                 when 'investment' then 'الاستثمار والفرص' when 'identity' then 'الهوية والسردية' else t.track end,
    nullif(s.members, 0)::integer,
    case when s.inperson > 0 then 'inperson' else 'online' end
  from public.tb_teams t
  cross join lateral (
    select count(*) as members, count(*) filter (where m.in_person) as inperson
    from public.tb_admin_members m where m.team_id = t.id
  ) s
  where t.review_status = 'qualified' and t.video_file_id is not null and t.review_video = t.video_file_id
    and (p_track = 'all' or (p_track = 'inperson') = (s.inperson > 0));
$function$
;

create or replace function public.jd_sync_tabsur_projects(p_event_id uuid)
 returns table(added integer, enabled integer, disabled integer, total integer)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_track text; v_base integer; v_added integer; v_enabled integer; v_disabled integer; v_total integer;
begin
  select e.tabsur_track into v_track from public.jd_events e where e.id = p_event_id for update;
  if v_track is null then raise exception 'هذه الفعالية ليست من فعاليات تَبصَّر'; end if;
  select coalesce(max(p.sort_order), 0) into v_base from public.jd_projects p where p.event_id = p_event_id;

  insert into public.jd_projects (event_id, team_id, team_name, title, track, team_size, category, stage, eligible, sort_order)
  select p_event_id, q.team_id, q.team_name, q.title, q.track_label, q.team_size, q.category, 'complete'::public.jd_stage, true,
         v_base + (row_number() over (order by q.code))::integer
  from public.jd_tabsur_qualified(v_track) q
  where not exists (select 1 from public.jd_projects p where p.event_id = p_event_id and p.team_id = q.team_id);
  get diagnostics v_added = row_count;

  update public.jd_projects p
     set team_name = q.team_name, title = q.title, track = q.track_label, team_size = q.team_size, category = q.category
    from public.jd_tabsur_qualified(v_track) q
   where p.event_id = p_event_id and p.team_id = q.team_id
     and (p.team_name, p.title, p.track, p.team_size, p.category) is distinct from (q.team_name, q.title, q.track_label, q.team_size, q.category);

  -- المسار يتبع عضوية الفريق حتى للعمل الذي أُلغي تأهّله، فيبقى ظاهرًا للأدمن ضمن مساره
  update public.jd_projects p
     set category = case when s.inperson > 0 then 'inperson' else 'online' end
    from (select m.team_id, count(*) filter (where m.in_person) as inperson from public.tb_admin_members m group by m.team_id) s
   where p.event_id = p_event_id and p.team_id = s.team_id
     and p.category is distinct from (case when s.inperson > 0 then 'inperson' else 'online' end);

  update public.jd_projects p set eligible = true
   where p.event_id = p_event_id and p.team_id is not null and p.eligible is false
     and exists (select 1 from public.jd_tabsur_qualified(v_track) q where q.team_id = p.team_id);
  get diagnostics v_enabled = row_count;

  update public.jd_projects p set eligible = false
   where p.event_id = p_event_id and p.team_id is not null and p.eligible is not false
     and not exists (select 1 from public.jd_tabsur_qualified(v_track) q where q.team_id = p.team_id);
  get diagnostics v_disabled = row_count;

  select count(*)::integer into v_total from public.jd_projects p
   where p.event_id = p_event_id and p.team_id is not null and p.eligible is not false;
  return query select v_added, v_enabled, v_disabled, v_total;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 3) أسماء أعضاء الفرق لأعمال الفعالية: للمحكّم الساري في فعاليته أو للأدمن فقط
-- ---------------------------------------------------------------------
create or replace function public.jd_project_members(p_event_id uuid)
 returns table(project_id uuid, members text[])
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select p.id, array(select m.full_name from public.tb_team_members m where m.team_id = p.team_id order by m.position nulls last, m.created_at)
  from public.jd_projects p
  join public.jd_events e on e.id = p.event_id
  where p.event_id = p_event_id and p.team_id is not null
    and (
      (coalesce(public.jd_is_admin(), false) and (auth.jwt() ->> 'judge_id') is null)
      or exists (
        select 1 from public.jd_judges j
        where j.id::text = auth.jwt() ->> 'judge_id' and j.event_id = e.id and e.id::text = auth.jwt() ->> 'event_id'
          and not coalesce(j.revoked, false) and (j.expires_at is null or j.expires_at > now())
      )
    );
$function$
;

-- ---------------------------------------------------------------------
-- 4) الدرجة النهائية والترتيب لكل مسار على حدة. نفس التوقيع؛ فعالية بلا مسارات (category فارغ) تُحسب كما كانت.
--    النهائية = درجة الحكّام من 100 × (100 − نسبة التصويت) ÷ 100 + (إعجابات العمل ÷ أعلى إعجابات في مساره) × نسبة التصويت.
-- ---------------------------------------------------------------------
create or replace function public.jd_calculated_results(p_slug text)
 returns table(project_id uuid, team_name text, title text, stage text, final_score numeric, judges_count bigint, per_criterion jsonb, rank bigint)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare v_event uuid; v_vote numeric;
begin
  if auth.jwt()->>'judge_id' is not null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select e.id, coalesce(e.vote_weight, 0) into v_event, v_vote from public.jd_events e
    where e.slug = p_slug and (coalesce(public.jd_is_admin(), false) or e.results_published);
  if v_event is null then raise exception 'results not published' using errcode = '42501'; end if;
  return query
  with complete_ballots as (
    select s.project_id, s.judge_id
    from public.jd_scores s
    join public.jd_projects p on p.id = s.project_id and p.event_id = v_event and p.eligible is not false
    join public.jd_criteria c on c.id = s.criterion_id and c.event_id = v_event
    join public.jd_judges j on j.id = s.judge_id and j.event_id = v_event
    group by s.project_id, s.judge_id
    having count(distinct s.criterion_id) = (select count(*) from public.jd_criteria where event_id = v_event)
  ), criterion_points as (
    select s.project_id, c.id, c.name, avg(s.score::numeric / 5 * c.weight) as points
    from public.jd_scores s
    join complete_ballots b on b.project_id = s.project_id and b.judge_id = s.judge_id
    join public.jd_criteria c on c.id = s.criterion_id and c.event_id = v_event
    group by s.project_id, c.id, c.name
  ), totals as (
    select cp.project_id, sum(cp.points) as total, jsonb_object_agg(cp.name, cp.points) as breakdown
    from criterion_points cp group by cp.project_id
  ), vote_max as (
    select coalesce(p.category, '') as cat, max(v.votes) as top
    from public.jd_project_votes v join public.jd_projects p on p.id = v.project_id
    where p.event_id = v_event and p.eligible is not false
    group by coalesce(p.category, '')
  ), blended as (
    select t.project_id, t.total, t.breakdown, coalesce(pp.category, '') as cat,
      t.total * (100 - v_vote) / 100
        + case when v_vote > 0 and coalesce(vm.top, 0) > 0 then coalesce(pv.votes, 0)::numeric / vm.top * v_vote else 0 end as final
    from totals t
    join public.jd_projects pp on pp.id = t.project_id
    left join public.jd_project_votes pv on pv.project_id = t.project_id
    left join vote_max vm on vm.cat = coalesce(pp.category, '')
  )
  select p.id, p.team_name, p.title, p.stage::text, b.final,
    (select count(*) from complete_ballots cb where cb.project_id = p.id), b.breakdown,
    row_number() over (partition by b.cat order by b.final desc, b.total desc,
      coalesce((b.breakdown->>'الاختبار وإثبات فاعلية المنتج')::numeric, 0) desc,
      coalesce((b.breakdown->>'اكتمال المنتج وعمله فعليًا')::numeric, 0) desc, p.sort_order, p.id)
  from blended b join public.jd_projects p on p.id = b.project_id
  order by b.cat, 8;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 5) الصلاحيات
-- ---------------------------------------------------------------------
revoke all on function public.jd_tabsur_qualified(text) from public, anon, authenticated;
revoke all on function public.jd_sync_tabsur_projects(uuid) from public, anon, authenticated;
revoke all on function public.jd_project_members(uuid) from public, anon;
grant execute on function public.jd_project_members(uuid) to authenticated;
revoke all on function public.jd_calculated_results(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6) دمج فعاليتَي المسارين في فعالية واحدة «tabsur» دون فقد شيء
--    الفعالية الحضورية تصبح هي الفعالية الجامعة (فيبقى محكّموها ورموزهم وتقييماتهم كما هي)،
--    ثم تنتقل إليها أعمال ومحكّمو وتقييمات الفعالية الأخرى، وتُحذف الأخرى وهي فارغة.
-- ---------------------------------------------------------------------
do $$
declare v_main uuid; v_other uuid; v_open boolean;
begin
  select id into v_main from public.jd_events where slug = 'tabsur';
  if v_main is null then
    select id into v_main from public.jd_events where slug = 'tabsur-inperson' for update;
    if v_main is not null then
      select coalesce(bool_or(judging_open), false) into v_open from public.jd_events where slug in ('tabsur-inperson', 'tabsur-online');
      update public.jd_events
         set slug = 'tabsur', name = 'معسكر تَبصَّر', description = 'تحكيم أفلام الفرق المتأهلة في المسارين: الحضوري وعن بُعد.',
             tabsur_track = 'all', vote_weight = 20, judging_open = v_open
       where id = v_main;
    else
      insert into public.jd_events (slug, name, description, winners_count, tabsur_track, vote_weight)
      values ('tabsur', 'معسكر تَبصَّر', 'تحكيم أفلام الفرق المتأهلة في المسارين: الحضوري وعن بُعد.', 3, 'all', 20)
      returning id into v_main;
    end if;
  end if;

  for v_other in select id from public.jd_events where slug in ('tabsur-inperson', 'tabsur-online') and id <> v_main loop
    perform 1 from public.jd_events where id = v_other for update;
    -- التقييمات تتبع معايير الفعالية الجامعة (المعايير نفسها بالاسم)
    update public.jd_scores s set criterion_id = c2.id
      from public.jd_criteria c1 join public.jd_criteria c2 on c2.event_id = v_main and c2.name = c1.name
     where s.criterion_id = c1.id and c1.event_id = v_other;
    update public.jd_projects set event_id = v_main where event_id = v_other;
    update public.jd_judges set event_id = v_main where event_id = v_other;
    if exists (select 1 from public.jd_scores s join public.jd_criteria c on c.id = s.criterion_id where c.event_id = v_other) then
      raise exception 'بقيت تقييمات على معايير الفعالية القديمة؛ أُلغي الدمج دون تغيير';
    end if;
    delete from public.jd_events where id = v_other;
  end loop;

  insert into public.jd_criteria (event_id, name, description, weight, sort_order)
  select v_main, c.name, c.description, c.weight, c.sort_order from public.jd_tabsur_criteria() c
  where not exists (select 1 from public.jd_criteria x where x.event_id = v_main);

  perform public.jd_sync_tabsur_projects(v_main);
end
$$;

notify pgrst, 'reload schema';
commit;
