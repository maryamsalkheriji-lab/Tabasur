import { csvCell } from '../lib/security.js'
import { rankRows, STAGES, voteWeightOf, scoreBreakdown, byCategory, categoriesOf, CATEGORY_LABELS } from './lib.js'

// Fetch every page: Supabase caps each response, including large score exports.
export async function fetchAllRows(query) {
  const rows = []
  const pageSize = 500
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await query().range(offset, offset + pageSize - 1)
    if (error) throw error
    rows.push(...(data || []))
    if (!data || data.length < pageSize) return rows
  }
}

export async function loadTeamReport(supabase, event) {
  const [results, projects, criteria] = await Promise.all([
    fetchAllRows(() => supabase.rpc('jd_results', { p_slug: event.slug }).order('project_id')),
    // كل الأعمدة: العمود category (مسار العمل) يضيفه ملف SQL لاحق، وطلبه بالاسم قبل تشغيله يعطّل التقرير لكل الفعاليات
    fetchAllRows(() => supabase.from('jd_projects').select('*').eq('event_id', event.id).order('sort_order').order('id')),
    fetchAllRows(() => supabase.from('jd_criteria').select('id,name,weight,sort_order').eq('event_id', event.id).order('sort_order').order('id')),
  ])
  // الترتيب داخل كل مسار: الصفوف تأخذ مسار مشروعها قبل الترتيب
  const categoryOf = new Map(projects.map(p => [p.id, p.category || null]))
  const byId = new Map(rankRows(results.map(r => ({ ...r, category: categoryOf.get(r.project_id) || null }))).map(r => [r.project_id, r]))
  const rows = projects.map(p => ({
    ...p, project_id: p.id, rank: null, final_score: null, judges_count: 0, per_criterion: {}, ...byId.get(p.id),
  })).sort((a, b) => byCategory(a, b) || (a.rank ?? Infinity) - (b.rank ?? Infinity) || (a.sort_order - b.sort_order))
  return { rows, criteria }
}

// event اختياري: إن كان للفعالية نسبة تصويت جمهور تُضاف أعمدة درجة الحكّام وحصتهم ونقاط التصويت قبل الدرجة النهائية
export function teamReportCSV(rows, criteria, event = null) {
  const number = value => value == null || !Number.isFinite(Number(value)) ? '' : Number(Number(value).toFixed(2))
  const weight = voteWeightOf(event)
  const tracked = categoriesOf(rows).length > 0
  const header = [...(tracked ? ['المسار'] : []), 'الترتيب', 'الفريق', 'المشروع', 'المرحلة', 'مؤهل', 'عدد المحكّمين',
    ...criteria.map(c => `${c.name} (من ${c.weight})`),
    ...(weight > 0 ? ['درجة الحكّام (من 100)', `حصة الحكّام (من ${100 - weight})`, `نقاط التصويت (من ${weight})`] : []),
    'الدرجة النهائية (من 100)', 'حالة التقييم']
  return [header, ...rows.map(r => [...(tracked ? [CATEGORY_LABELS[r.category] || ''] : []), r.rank, r.team_name, r.title, STAGES[r.stage]?.label || r.stage,
    r.eligible === false ? 'لا' : 'نعم', r.judges_count,
    ...criteria.map(c => number(r.per_criterion?.[c.name])),
    ...(weight > 0 ? (b => [number(b.judges), number(b.judgesShare), number(b.votes)])(scoreBreakdown(r, event)) : []),
    number(r.final_score),
    r.final_score == null ? (r.eligible === false ? 'غير مؤهل' : 'لا يوجد تقييم مكتمل') : 'تقييم مكتمل',
  ])].map(row => row.map(csvCell).join(','))
}
