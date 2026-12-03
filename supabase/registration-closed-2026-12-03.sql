-- =====================================================================
-- إغلاق التسجيل في معسكر تَبصَّر — 2026-12-03
-- ---------------------------------------------------------------------
-- الموقع لم يعد يعرض نموذج التسجيل، وهذا الملف يقفل الباب في قاعدة البيانات أيضًا:
-- لا أحد من الموقع (anon أو authenticated) يقدر يضيف صفًا في public.registrations.
-- القراءة للأدمن تبقى كما هي، والخادم يقرأ بمفتاح الخدمة (تسليم الفيديو والإحصاءات).
-- إيميل القبول لا يُرسل إلا لمن له صف جديد خلال 24 ساعة، فيتوقف تلقائيًا.
--
-- لإعادة فتح التسجيل لاحقًا: أعد تشغيل القسم 4 من supabase/security.sql
-- (السياسة "public can submit a registration") مع grant insert.
-- =====================================================================

begin;

drop policy if exists "public can submit a registration" on public.registrations;
revoke insert on table public.registrations from anon, authenticated;

commit;

-- تحقق: يجب ألا تظهر أي سياسة INSERT، وألا يظهر INSERT لـ anon أو authenticated
select policyname, cmd, roles from pg_policies
 where schemaname = 'public' and tablename = 'registrations';
select grantee, privilege_type from information_schema.role_table_grants
 where table_schema = 'public' and table_name = 'registrations'
   and grantee in ('anon', 'authenticated');
