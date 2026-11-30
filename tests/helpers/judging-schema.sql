-- الحد الأدنى من مخطط منصة التحكيم كما هو في قاعدة الإنتاج (الجداول والدوال الأساسية)، للاختبارات المحلية على PGlite فقط.
-- يُشغَّل بعده supabase/judging-update-2026-10-14.sql ثم supabase/tabsur-judging-2026-11-30.sql (الملفان الحقيقيان).
create schema if not exists auth;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;

create type public.jd_stage as enum ('idea', 'prototype', 'mvp', 'complete');
create table public.jd_admins (user_id uuid primary key, created_at timestamptz default now());
create table public.jd_events (
  id uuid primary key default gen_random_uuid(), slug text not null unique check (slug ~ '^[a-z0-9-]+$'), name text not null, description text,
  judging_open boolean not null default false, results_published boolean not null default false,
  reveal_step integer not null default 0, winners_count integer not null default 3, created_at timestamptz default now()
);
create table public.jd_criteria (
  id uuid primary key default gen_random_uuid(), event_id uuid not null references public.jd_events(id) on delete cascade,
  name text not null, description text, weight numeric not null check (weight > 0 and weight <= 100), sort_order integer not null default 0
);
create table public.jd_projects (
  id uuid primary key default gen_random_uuid(), event_id uuid not null references public.jd_events(id) on delete cascade,
  team_name text not null, title text not null, description text, demo_url text, stage public.jd_stage not null default 'idea',
  eligible boolean not null default true, sort_order integer not null default 0, created_at timestamptz default now(),
  track text, team_size integer, deck_path text, ai_analysis jsonb, ai_stage public.jd_stage, analyzed_at timestamptz
);
create table public.jd_judges (
  id uuid primary key default gen_random_uuid(), event_id uuid not null references public.jd_events(id) on delete cascade,
  name text not null, code_hash text not null, expires_at timestamptz not null default (now() + interval '14 days'),
  revoked boolean not null default false, last_login_at timestamptz, created_at timestamptz default now()
);
create table public.jd_scores (
  id uuid primary key default gen_random_uuid(), judge_id uuid not null references public.jd_judges(id) on delete cascade,
  project_id uuid not null references public.jd_projects(id) on delete cascade, criterion_id uuid not null references public.jd_criteria(id) on delete cascade,
  score integer not null check (score >= 1 and score <= 5), note text, updated_at timestamptz default now(),
  unique (judge_id, project_id, criterion_id)
);

create or replace function public.jd_is_admin() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from jd_admins where user_id = auth.uid());
$$;
create or replace function public.jd_judge_id() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'judge_id', '')::uuid;
$$;
create or replace function public.jd_judge_event_id() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'event_id', '')::uuid;
$$;
create or replace function public.jd_touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger jd_scores_touch before update on public.jd_scores for each row execute function public.jd_touch_updated_at();
