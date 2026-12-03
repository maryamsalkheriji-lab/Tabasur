-- =====================================================================
-- انتهى كل شيء في معسكر تَبصَّر — 2026-12-03
-- ---------------------------------------------------------------------
-- انتهى التسجيل (المشاركون والرعاة) وتسليم الفيديوهات، والمعسكر في مرحلة التقييم.
-- 1) تسجيل الرعاة: لا أحد من الموقع (anon أو authenticated) يضيف صفًا في
--    public.sponsor_registrations. قراءة الأدمن تبقى كما هي.
--    (تسجيل المشاركين أُغلق بالملف supabase/registration-closed-2026-12-03.sql)
-- 2) تسليم الفيديوهات: إعداد التسليم يصير «مغلق» (open = false)، إضافة إلى الموعد الذي انتهى.
--    الحد الأقصى للحجم والموعد يبقيان كما هما.
-- =====================================================================

begin;

drop policy if exists "public can submit a sponsor request" on public.sponsor_registrations;
revoke insert on table public.sponsor_registrations from anon, authenticated;

update public.tb_settings
   set value = jsonb_set(value, '{open}', 'false'::jsonb)
 where key = 'submissions';

commit;

-- تحقق: لا سياسة INSERT، ولا INSERT لـ anon أو authenticated، و open = false
select policyname, cmd, roles from pg_policies
 where schemaname = 'public' and tablename = 'sponsor_registrations';
select grantee, privilege_type from information_schema.role_table_grants
 where table_schema = 'public' and table_name = 'sponsor_registrations'
   and grantee in ('anon', 'authenticated');
select key, value from public.tb_settings where key = 'submissions';
