-- تحكيم أفلام معسكر تَبصَّر على منصة التحكيم (30 نوفمبر 2026). يُشغَّل مرة واحدة، وإعادة تشغيله آمنة.
--   • فعاليتان: المسار الحضوري والمسار عن بُعد، لكل منهما ترتيبه وفائزوه الثلاثة (كما في صفحة الجوائز).
--     الفريق الذي فيه عضو حضوري واحد أو أكثر يتنافس في المسار الحضوري.
--   • ستة معايير أوزانها 20، 20، 20، 15، 15، 10 (المجموع 100)، ولكل معيار خمس درجات.
--   • الدرجة النهائية = درجة الحكّام (من 100) × 80% + (إعجابات العمل ÷ أعلى إعجابات في المسار) × 20.
--   • الفيديو لا يُنسخ: المشروع في منصة التحكيم مربوط بالفريق، ويُقرأ فيديوه من تسليمات تَبصَّر وقت المشاهدة.
-- شُغّل على قاعدة الإنتاج يوم 30 نوفمبر 2026، ثم تبعه tabsur-judging-one-event-2026-11-30.sql الذي دمج المسارين في فعالية واحدة.
-- بعد تشغيل ملف الدمج لا يُعاد تشغيل هذا الملف (الحارس التالي يرفضه دون أي تغيير).
begin;

do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'jd_projects' and column_name = 'category') then
    raise exception 'هذا الملف شُغّل من قبل ثم دُمج المساران؛ الملف الحالي هو tabsur-judging-one-event-2026-11-30.sql';
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- 1) الفعالية: مسار تَبصَّر (inperson | online | all) ونسبة تصويت الجمهور من 100
-- ---------------------------------------------------------------------
alter table public.jd_events add column if not exists tabsur_track text;
alter table public.jd_events add column if not exists vote_weight numeric not null default 0;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'jd_events_tabsur_track_check') then
    alter table public.jd_events add constraint jd_events_tabsur_track_check check (tabsur_track is null or tabsur_track in ('inperson', 'online', 'all'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'jd_events_vote_weight_check') then
    alter table public.jd_events add constraint jd_events_vote_weight_check check (vote_weight >= 0 and vote_weight <= 50);
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- 2) المشروع مربوط بفريق تَبصَّر
-- ---------------------------------------------------------------------
alter table public.jd_projects add column if not exists team_id uuid references public.tb_teams(id) on delete set null;
create unique index if not exists jd_projects_event_team_key on public.jd_projects (event_id, team_id) where team_id is not null;

-- ---------------------------------------------------------------------
-- 3) إعجابات الجمهور لكل مشروع: للأدمن فقط (لا يراها المحكّمون ولا الزوار)
-- ---------------------------------------------------------------------
create table if not exists public.jd_project_votes (
  project_id uuid primary key references public.jd_projects(id) on delete cascade,
  votes      integer not null default 0 check (votes >= 0),
  updated_at timestamptz not null default now()
);
alter table public.jd_project_votes enable row level security;
drop policy if exists jd_project_votes_admin on public.jd_project_votes;
create policy jd_project_votes_admin on public.jd_project_votes for all to authenticated
  using (coalesce(public.jd_is_admin(), false) and (auth.jwt() ->> 'judge_id') is null)
  with check (coalesce(public.jd_is_admin(), false) and (auth.jwt() ->> 'judge_id') is null);
revoke all on table public.jd_project_votes from anon, authenticated;
grant select, insert, update, delete on table public.jd_project_votes to authenticated;

-- ---------------------------------------------------------------------
-- 4) معايير تَبصَّر الستة، و«استيراد المعايير القياسية» يختار مجموعة الفعالية
-- ---------------------------------------------------------------------
create or replace function public.jd_tabsur_criteria()
 returns table(name text, description text, weight numeric, sort_order integer)
 language sql
 immutable
 set search_path to 'public'
as $function$
  values
    ('الفكرة والإبداع', 'أصالة الفكرة، الابتكار، والطرح المختلف', 20::numeric, 1),
    ('السرد القصصي والرسالة', 'وضوح الحكاية، ترابط الأحداث، وقوة الرسالة', 20::numeric, 2),
    ('ارتباط العمل بالمدينة المنورة', 'إبراز هوية المدينة، تفاصيلها، مقوماتها أو تحوّلاتها', 20::numeric, 3),
    ('الجودة الفنية والإنتاجية', 'التصوير، المونتاج، الإخراج، الصوت، والتناسق البصري', 15::numeric, 4),
    ('الأثر والتأثير', 'قدرة العمل على جذب المشاهد، إثارة المشاعر، وترك انطباع', 15::numeric, 5),
    ('توظيف العناصر الإبداعية', 'الاستخدام الذكي للموسيقى، النصوص، المؤثرات، والتقنيات لخدمة القصة', 10::numeric, 6);
$function$
;

create or replace function public.jd_apply_standard_criteria(p_event_id uuid, p_replace_scores boolean default false)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_tabsur boolean;
begin
  perform public.jd_require_admin();
  select tabsur_track is not null into v_tabsur from public.jd_events where id = p_event_id for update;
  if not found then raise exception 'event not found'; end if;
  if exists (select 1 from public.jd_events where id = p_event_id and (judging_open or results_published)) then
    raise exception 'أغلق التحكيم وألغِ نشر النتائج قبل استبدال المعايير';
  end if;
  if exists (select 1 from public.jd_scores s join public.jd_criteria c on c.id = s.criterion_id where c.event_id = p_event_id)
     and p_replace_scores is not true then
    raise exception 'توجد تقييمات محفوظة؛ يلزم تأكيد استبدالها من لوحة الأدمن';
  end if;
  delete from public.jd_scores where criterion_id in (select id from public.jd_criteria where event_id = p_event_id);
  delete from public.jd_criteria where event_id = p_event_id;
  if v_tabsur then
    insert into public.jd_criteria(event_id, name, description, weight, sort_order)
      select p_event_id, name, description, weight, sort_order from public.jd_tabsur_criteria();
  else
    insert into public.jd_criteria(event_id, name, description, weight, sort_order)
      select p_event_id, name, description, weight, sort_order from public.jd_standard_criteria();
  end if;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 5) المتأهلون من تسليمات تَبصَّر ومزامنتهم مع مشاريع الفعالية
-- ---------------------------------------------------------------------
-- الفرق المتأهلة (قرار «يتأهل» على الفيديو الحالي) في مسار معيّن. داخلية: لا تُستدعى من المتصفح.
create or replace function public.jd_tabsur_qualified(p_track text)
 returns table(team_id uuid, code text, team_name text, title text, track_label text, team_size integer)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select t.id, t.code, t.name, coalesce(nullif(btrim(t.video_title), ''), t.name),
    case t.track when 'destination' then 'الوجهة وتجربة الزائر' when 'life' then 'جودة الحياة'
                 when 'investment' then 'الاستثمار والفرص' when 'identity' then 'الهوية والسردية' else t.track end,
    nullif(s.members, 0)::integer
  from public.tb_teams t
  cross join lateral (
    select count(*) as members, count(*) filter (where m.in_person) as inperson
    from public.tb_admin_members m where m.team_id = t.id
  ) s
  where t.review_status = 'qualified' and t.video_file_id is not null and t.review_video = t.video_file_id
    and (p_track = 'all' or (p_track = 'inperson') = (s.inperson > 0));
$function$
;

-- تجعل مشاريع الفعالية مطابقة للمتأهلين: تضيف الجديد، وتحدّث الاسم والعنوان، والأهلية تتبع قرار التأهّل.
-- لا تحذف مشروعًا ولا تقييمًا. داخلية: تُستدعى من jd_import_tabsur_qualified بعد التحقق من الأدمن.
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

  insert into public.jd_projects (event_id, team_id, team_name, title, track, team_size, stage, eligible, sort_order)
  select p_event_id, q.team_id, q.team_name, q.title, q.track_label, q.team_size, 'complete'::public.jd_stage, true,
         v_base + (row_number() over (order by q.code))::integer
  from public.jd_tabsur_qualified(v_track) q
  where not exists (select 1 from public.jd_projects p where p.event_id = p_event_id and p.team_id = q.team_id);
  get diagnostics v_added = row_count;

  update public.jd_projects p
     set team_name = q.team_name, title = q.title, track = q.track_label, team_size = q.team_size
    from public.jd_tabsur_qualified(v_track) q
   where p.event_id = p_event_id and p.team_id = q.team_id
     and (p.team_name, p.title, p.track, p.team_size) is distinct from (q.team_name, q.title, q.track_label, q.team_size);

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

-- زر «تحديث من المتأهلين» في لوحة أدمن التحكيم
create or replace function public.jd_import_tabsur_qualified(p_event_id uuid)
 returns table(added integer, enabled integer, disabled integer, total integer)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  perform public.jd_require_admin();
  return query select * from public.jd_sync_tabsur_projects(p_event_id);
end;
$function$
;

-- ---------------------------------------------------------------------
-- 6) فيديو المشروع: للمحكّم الساري في فعاليته والتحكيم مفتوح، أو للأدمن. يعيد مسار الملف أو رابط Drive،
--    والسيرفر (/api/submissions، الإجراء judge_video) هو الذي يوقّع رابط المشاهدة من الحاوية الخاصة.
-- ---------------------------------------------------------------------
create or replace function public.jd_project_video(p_project_id uuid)
 returns table(kind text, path text, link text, file_name text, mime text, title text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select case when t.video_web_link is not null then 'link' else 'file' end,
         case when t.video_web_link is null then t.video_file_id end,
         t.video_web_link, t.video_name, t.video_mime, t.video_title
  from public.jd_projects p
  join public.jd_events e on e.id = p.event_id
  join public.tb_teams t on t.id = p.team_id
  where p.id = p_project_id and t.video_file_id is not null
    and (
      (coalesce(public.jd_is_admin(), false) and (auth.jwt() ->> 'judge_id') is null)
      or (p.eligible is not false and e.judging_open and exists (
            select 1 from public.jd_judges j
            where j.id::text = auth.jwt() ->> 'judge_id' and j.event_id = e.id and e.id::text = auth.jwt() ->> 'event_id'
              and not coalesce(j.revoked, false) and (j.expires_at is null or j.expires_at > now())
          ))
    );
$function$
;

-- ---------------------------------------------------------------------
-- 7) الدرجة النهائية مع تصويت الجمهور. نفس التوقيع السابق، فتبقى jd_results كما هي.
--    درجة الحكّام من 100 (متوسط التقييمات المكتملة) × (100 − نسبة التصويت) ÷ 100
--    + (إعجابات المشروع ÷ أعلى إعجابات بين مشاريع الفعالية المؤهلة) × نسبة التصويت.
--    فعالية بلا تصويت (vote_weight = 0) تُحسب كما كانت تمامًا.
-- ---------------------------------------------------------------------
create or replace function public.jd_calculated_results(p_slug text)
 returns table(project_id uuid, team_name text, title text, stage text, final_score numeric, judges_count bigint, per_criterion jsonb, rank bigint)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare v_event uuid; v_vote numeric; v_max numeric;
begin
  if auth.jwt()->>'judge_id' is not null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select e.id, coalesce(e.vote_weight, 0) into v_event, v_vote from public.jd_events e
    where e.slug = p_slug and (coalesce(public.jd_is_admin(), false) or e.results_published);
  if v_event is null then raise exception 'results not published' using errcode = '42501'; end if;
  select max(v.votes) into v_max
    from public.jd_project_votes v join public.jd_projects p on p.id = v.project_id
   where p.event_id = v_event and p.eligible is not false;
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
  ), blended as (
    select t.project_id, t.total, t.breakdown,
      t.total * (100 - v_vote) / 100
        + case when v_vote > 0 and coalesce(v_max, 0) > 0 then coalesce(pv.votes, 0)::numeric / v_max * v_vote else 0 end as final
    from totals t left join public.jd_project_votes pv on pv.project_id = t.project_id
  )
  select p.id, p.team_name, p.title, p.stage::text, b.final,
    (select count(*) from complete_ballots cb where cb.project_id = p.id), b.breakdown,
    row_number() over (order by b.final desc, b.total desc,
      coalesce((b.breakdown->>'الاختبار وإثبات فاعلية المنتج')::numeric, 0) desc,
      coalesce((b.breakdown->>'اكتمال المنتج وعمله فعليًا')::numeric, 0) desc, p.sort_order, p.id)
  from blended b join public.jd_projects p on p.id = b.project_id
  order by 8;
end;
$function$
;

-- ---------------------------------------------------------------------
-- 8) الصلاحيات
-- ---------------------------------------------------------------------
revoke all on function public.jd_tabsur_criteria() from public, anon;
revoke all on function public.jd_apply_standard_criteria(uuid, boolean) from public, anon;
grant execute on function public.jd_apply_standard_criteria(uuid, boolean) to authenticated;
revoke all on function public.jd_tabsur_qualified(text) from public, anon, authenticated;
revoke all on function public.jd_sync_tabsur_projects(uuid) from public, anon, authenticated;
revoke all on function public.jd_import_tabsur_qualified(uuid) from public, anon;
grant execute on function public.jd_import_tabsur_qualified(uuid) to authenticated;
revoke all on function public.jd_project_video(uuid) from public, anon;
grant execute on function public.jd_project_video(uuid) to authenticated;
revoke all on function public.jd_calculated_results(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 9) فعاليتا تَبصَّر ومعاييرهما ومشاريع المتأهلين
-- ---------------------------------------------------------------------
insert into public.jd_events (slug, name, description, winners_count, tabsur_track, vote_weight)
values
  ('tabsur-inperson', 'معسكر تَبصَّر · المسار الحضوري', 'تحكيم أفلام الفرق المتأهلة في المسار الحضوري.', 3, 'inperson', 20),
  ('tabsur-online', 'معسكر تَبصَّر · المسار عن بُعد', 'تحكيم أفلام الفرق المتأهلة في المسار عن بُعد.', 3, 'online', 20)
on conflict (slug) do nothing;

insert into public.jd_criteria (event_id, name, description, weight, sort_order)
select e.id, c.name, c.description, c.weight, c.sort_order
from public.jd_events e cross join public.jd_tabsur_criteria() c
where e.tabsur_track is not null
  and not exists (select 1 from public.jd_criteria x where x.event_id = e.id);

do $$
declare v record;
begin
  for v in select id from public.jd_events where tabsur_track is not null loop
    perform public.jd_sync_tabsur_projects(v.id);
  end loop;
end
$$;

notify pgrst, 'reload schema';
commit;
