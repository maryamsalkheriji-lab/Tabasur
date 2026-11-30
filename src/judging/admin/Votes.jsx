import { useCallback, useEffect, useMemo, useState } from 'react'
import { Spinner, ErrorBox, EmptyState, HelpBox, Icon, Alert } from '../components/ui'
import { jdError, voteWeightOf, votePoints, fmtScore, eventWords, categoriesOf, byCategory, CATEGORY_LABELS } from '../lib'

const MAX_VOTES = 100000000
const parseVotes = text => { const clean = String(text ?? '').trim().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,،\s]/g, ''); return clean === '' ? 0 : /^\d+$/.test(clean) ? Number(clean) : NaN }

/* تصويت الجمهور: الأدمن يكتب عدد إعجابات كل عمل، وقاعدة البيانات تضيف نقاط التصويت إلى حصة الحكّام.
 * الأعلى إعجابًا بين أعمال المسار (أو الفعالية إن كانت بلا مسارات) يأخذ النسبة كاملة والبقية بنسبة إعجاباتها إليه. الأرقام لا يراها المحكّمون ولا الزوار. */
export default function Votes({ supabase, event, toast }) {
  const weight = voteWeightOf(event)
  const words = eventWords(event)
  const [projects, setProjects] = useState([])
  const [saved, setSaved] = useState({})    // project_id → عدد محفوظ
  const [drafts, setDrafts] = useState({})  // project_id → نص الحقل
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const { data: list, error: err } = await supabase.from('jd_projects').select('*').eq('event_id', event.id).order('sort_order', { ascending: true })
      if (err) throw err
      const eligible = (list || []).filter(p => p.eligible !== false).sort((a, b) => byCategory(a, b) || (a.sort_order - b.sort_order))
      const votes = {}
      for (let offset = 0; offset < eligible.length; offset += 100) {
        const { data, error: voteErr } = await supabase.from('jd_project_votes').select('project_id,votes').in('project_id', eligible.slice(offset, offset + 100).map(p => p.id))
        if (voteErr) throw voteErr
        for (const row of data || []) votes[row.project_id] = Number(row.votes) || 0
      }
      setProjects(eligible); setSaved(votes); setDrafts({})
    } catch (err) { setError(jdError(err)) }
    finally { setLoading(false) }
  }, [supabase, event.id])
  useEffect(() => { load() }, [load])

  const valueOf = useCallback(id => (drafts[id] !== undefined ? parseVotes(drafts[id]) : saved[id] || 0), [drafts, saved])
  const changed = useMemo(() => projects.filter(p => drafts[p.id] !== undefined && parseVotes(drafts[p.id]) !== (saved[p.id] || 0)), [projects, drafts, saved])
  const invalid = projects.some(p => { const v = valueOf(p.id); return !Number.isFinite(v) || v > MAX_VOTES })
  const categories = categoriesOf(projects)
  const groups = categories.length > 1 ? categories.map(category => ({ category, list: projects.filter(p => p.category === category) })) : [{ category: null, list: projects }]
  const maxOf = list => Math.max(0, ...list.map(p => { const v = valueOf(p.id); return Number.isFinite(v) ? v : 0 }))
  const max = maxOf(projects)

  async function save() {
    if (!changed.length || invalid || busy) return
    setBusy(true)
    const rows = changed.map(p => ({ project_id: p.id, votes: parseVotes(drafts[p.id]), updated_at: new Date().toISOString() }))
    const { error: err } = await supabase.from('jd_project_votes').upsert(rows, { onConflict: 'project_id' })
    setBusy(false)
    if (err) { toast.err(jdError(err)); return }
    setSaved(current => ({ ...current, ...Object.fromEntries(rows.map(r => [r.project_id, r.votes])) }))
    setDrafts({})
    toast.ok(`حُفظت إعجابات ${rows.length} من ${words.items}`)
  }

  if (loading) return <Spinner label="جارٍ تحميل الإعجابات…" />
  if (error) return <ErrorBox onRetry={load}>{error}</ErrorBox>

  return (
    <div className="jd-stack" style={{ gap: 16 }} id="jd-votes">
      <HelpBox title={`تصويت الجمهور: ${weight}% من الدرجة النهائية`}>
        الدرجة النهائية من 100 = درجة الحكّام × {100 - weight}% + نقاط التصويت (من {weight}). اكتب أمام كل عمل عدد إعجاباته في حسابات التواصل ثم اضغط «حفظ الإعجابات».
        العمل الأعلى إعجابًا {categories.length > 1 ? 'في كل مسار' : 'في هذه الفعالية'} يأخذ {weight} نقطة كاملة، والبقية بنسبة إعجاباتها إليه{categories.length > 1 ? ' (كل مسار يُحسب وحده)' : ''}: إن كان الأعلى 400 إعجاب فله {weight}، وعمل له 100 إعجاب يأخذ {fmtScore(votePoints(100, 400, weight))}.
        الأرقام لا يراها المحكّمون ولا الزوار، ويمكن تعديلها في أي وقت قبل إعلان النتائج.
      </HelpBox>
      {projects.length === 0 ? (
        <EmptyState icon="chart" title={`لا توجد ${words.items.replace(/^ال/, '')} مؤهلة`} text="تظهر هنا الأعمال المؤهلة للتحكيم لإدخال إعجاباتها." />
      ) : (
        <>
          {max === 0 && <Alert kind="info">لم تُدخل إعجابات بعد: الدرجة الحالية لكل عمل هي حصة الحكّام فقط (من {100 - weight}).</Alert>}
          {groups.map(group => { const groupMax = maxOf(group.list); return (
          <div key={group.category || 'all'} className="jd-stack" style={{ gap: 10 }} id={group.category ? `jd-votes-${group.category}` : undefined}>
          {group.category && <div className="jd-cat-head"><h3>{CATEGORY_LABELS[group.category]}</h3><span>أعلى إعجابات المسار: {groupMax.toLocaleString('en-US')}</span></div>}
          <div className="jd-table-wrap">
            <table className="jd-table">
              <thead><tr><th className="w-num">#</th><th>الفريق</th><th>العمل</th><th style={{ width: 170 }}>عدد الإعجابات</th><th className="w-num">نقاط التصويت /{weight}</th></tr></thead>
              <tbody>
                {group.list.map((p, i) => {
                  const v = valueOf(p.id)
                  const bad = !Number.isFinite(v) || v > MAX_VOTES
                  const dirty = drafts[p.id] !== undefined && v !== (saved[p.id] || 0)
                  return (
                    <tr key={p.id}>
                      <td className="num">{i + 1}</td>
                      <td><b style={{ color: '#fff' }}>{p.team_name}</b></td>
                      <td>{p.title}</td>
                      <td>
                        <input className="jd-input jd-mono" type="text" inputMode="numeric" dir="ltr" aria-label={`إعجابات ${p.team_name}`} aria-invalid={bad}
                          style={bad ? { borderColor: 'var(--jd-red)' } : dirty ? { borderColor: 'var(--jd-accent-light)' } : undefined}
                          value={drafts[p.id] !== undefined ? drafts[p.id] : String(saved[p.id] || 0)} onChange={e => setDrafts(d => ({ ...d, [p.id]: e.target.value }))}
                          onFocus={e => e.target.select()} onKeyDown={e => { if (e.key === 'Enter') save() }} />
                      </td>
                      <td className="num"><b style={{ color: '#fff' }}>{bad ? '—' : fmtScore(votePoints(v, groupMax, weight))}</b></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          </div>
          ) })}
          {invalid && <Alert kind="error">عدد الإعجابات رقم صحيح من 0 فأكثر، بلا كسور أو حروف.</Alert>}
          <div className="jd-row jd-row-between">
            <p className="jd-muted jd-small">{changed.length ? `تعديلات غير محفوظة: ${changed.length}` : 'كل الأرقام محفوظة.'} النقاط المعروضة تتغيّر مع الكتابة، والدرجة النهائية تُحسب في «النتائج الحية» بعد الحفظ.</p>
            <button type="button" className="jd-btn jd-btn-primary" id="jd-save-votes" onClick={save} disabled={!changed.length || invalid || busy}><Icon name="check" size={15} />{busy ? 'جارٍ الحفظ…' : 'حفظ الإعجابات'}</button>
          </div>
        </>
      )}
    </div>
  )
}
