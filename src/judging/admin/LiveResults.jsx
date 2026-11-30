import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Spinner, ErrorBox, EmptyState, StageBadge, Icon, HelpBox, Alert } from '../components/ui'
import { jdError, fmtScore, downloadCSV, voteWeightOf, scoreBreakdown, isTabsurEvent, categoriesOf, CATEGORY_LABELS } from '../lib'
import { loadTeamReport, teamReportCSV } from '../reports'

/* الترتيب الحي: يُحسب في قاعدة البيانات (jd_results) ويظهر للأدمن حتى قبل النشر */
export default function LiveResults({ supabase, event }) {
  const [rows, setRows] = useState(null)
  const [criteria, setCriteria] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const report = await loadTeamReport(supabase, event)
      setRows(report.rows); setCriteria(report.criteria)
    } catch (err) { setError(jdError(err)); setRows([]) }
    finally { setLoading(false) }
  }, [supabase, event.slug, event.id])
  useEffect(() => { load() }, [load])

  const names = criteria.length ? criteria.map(c => c.name) : []
  const weightOf = (name) => Number(criteria.find(c => c.name === name)?.weight) || 0
  const voteWeight = voteWeightOf(event)
  const tabsur = isTabsurEvent(event)
  const scored = (rows || []).filter(r => r.final_score != null)
  const categories = categoriesOf(rows || [])
  // فعالية بمسارين: جدول لكل مسار، والترتيب والفائزون ونقاط التصويت داخل المسار
  const groups = categories.length > 1 ? categories.map(category => ({ category, list: rows.filter(r => r.category === category) })) : [{ category: null, list: rows || [] }]
  const noVotesYet = voteWeight > 0 && scored.length > 0 && scored.every(r => scoreBreakdown(r, event).votes < 0.005)

  return (
    <div className="jd-stack" style={{ gap: 16 }}>
      {voteWeight > 0 ? (
        <HelpBox title="كيف تُحسب الدرجة؟">
          الدرجة النهائية من 100 = درجة الحكّام × {100 - voteWeight}% + نقاط تصويت الجمهور (من {voteWeight}). درجة الحكّام من 100 هي متوسط التقييمات المكتملة: درجة المعيار (1–5) ÷ 5 × وزنه.
          نقاط التصويت: العمل الأعلى إعجابًا {categories.length > 1 ? 'في مساره' : 'في هذه الفعالية'} يأخذ {voteWeight} كاملة والبقية بنسبة إعجاباتها إليه، وتُدخل الأرقام من تبويب «تصويت الجمهور». أعمدة المعايير تعرض نقاط الحكّام من وزن كل معيار قبل تطبيق النسبة.
          كل ذلك يُحسب في قاعدة البيانات، ولا يظهر للمحكّمين، ويظهر للعامة بعد النشر فقط.
        </HelpBox>
      ) : (
        <HelpBox title="كيف تُحسب الدرجة؟">
          درجة المعيار = الدرجة (1–5) ÷ 5 × وزن المعيار، والنتيجة النهائية من 100 هي متوسط مجموع درجات المحكّمين — تُحسب في قاعدة البيانات. عند التعادل يُقدَّم الأعلى في «الاختبار وإثبات فاعلية المنتج» ثم «اكتمال المنتج وعمله فعليًا» (وفق وثيقة المعايير). لا تظهر النتائج في حسابات المحكّمين. تظهر للعامة بعد النشر فقط. تُحتسب التقييمات المكتملة فقط؛ كل خانة تعرض نقاط المعيار من وزنه.
        </HelpBox>
      )}
      {noVotesYet && <Alert kind="warn">لم تُدخل إعجابات الجمهور بعد: الدرجات المعروضة هي حصة الحكّام فقط (من {100 - voteWeight}). أدخلها من تبويب «تصويت الجمهور» قبل إعلان النتائج.</Alert>}
      <div className="jd-row jd-row-between">
        <p className="jd-muted jd-small">{event.results_published ? 'النتائج منشورة للعامة.' : 'غير منشورة بعد — يراها الأدمن فقط.'}</p>
        <div className="jd-row">
          <button type="button" className="jd-btn jd-btn-primary jd-btn-sm" disabled={loading || !!error || !rows?.length} onClick={() => downloadCSV(`team-results-${event.slug}.csv`, teamReportCSV(rows, criteria, event))}><Icon name="list" size={14} />تنزيل درجات الفرق</button>
          <Link to={`/judge/${event.slug}/results`} target="_blank" rel="noopener noreferrer" className="jd-btn jd-btn-ghost jd-btn-sm"><Icon name="external" size={14} />صفحة النتائج</Link>
          <button type="button" className="jd-btn jd-btn-soft jd-btn-sm" onClick={load} disabled={loading}><Icon name="refresh" size={14} />{loading ? '…' : 'تحديث'}</button>
        </div>
      </div>
      {rows === null || loading ? <Spinner label="جارٍ حساب الترتيب…" /> : error ? <ErrorBox onRetry={load}>{error}</ErrorBox> : rows.length === 0 ? (
        <EmptyState icon="chart" title="لا توجد نتائج بعد" text="تظهر النتائج بعد أن يسجّل المحكّمون نجومهم." />
      ) : (
        groups.map(group => (
          <div key={group.category || 'all'} className="jd-stack" style={{ gap: 10 }} id={group.category ? `jd-results-${group.category}` : undefined}>
            {group.category && <div className="jd-cat-head"><h3>{CATEGORY_LABELS[group.category]}</h3><span>عدد الأعمال: {group.list.length} · يُرتَّب وحده{voteWeight > 0 ? `، وأعلى إعجاباته يأخذ ${voteWeight} كاملة` : ''}</span></div>}
            <div className="jd-table-wrap">
              <table className="jd-table">
                <thead><tr><th className="w-num">#</th><th>الفريق</th><th>{tabsur ? 'العمل' : 'المشروع'}</th>{!tabsur && <th>المرحلة</th>}<th className="w-num">الدرجة /100</th>{voteWeight > 0 && <><th className="w-num">الحكّام /{100 - voteWeight}</th><th className="w-num">التصويت /{voteWeight}</th></>}<th className="w-num">محكّمون</th>{names.map(n => <th key={n} className="w-num" title={n}>{n} / {weightOf(n)}</th>)}</tr></thead>
                <tbody>
                  {group.list.map(r => (
                    <tr key={r.project_id}>
                      <td className="num"><b style={{ color: r.rank != null && Number(r.rank) <= (event.winners_count || 3) ? 'var(--jd-gold)' : '#fff' }}>{r.rank ?? '—'}</b></td>
                      <td style={{ minWidth: 130 }}><b style={{ color: '#fff' }}>{r.team_name}</b></td>
                      <td style={{ minWidth: 130 }}>{r.title}</td>
                      {!tabsur && <td><StageBadge stage={r.stage} /></td>}
                      <td className="num"><b style={{ color: '#fff' }}>{r.final_score == null ? '—' : fmtScore(r.final_score)}</b></td>
                      {voteWeight > 0 && (b => <><td className="num">{b.judgesShare == null ? '—' : fmtScore(b.judgesShare)}</td><td className="num">{b.votes == null ? '—' : fmtScore(b.votes)}</td></>)(scoreBreakdown(r, event))}
                      <td className="num">{r.judges_count}</td>
                      {names.map(n => <td key={n} className="num muted">{r.per_criterion?.[n] == null ? '—' : fmtScore(r.per_criterion[n])}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}
    </div>
  )
}
