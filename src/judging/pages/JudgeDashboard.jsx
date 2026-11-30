import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useJudge } from './JudgeArea'
import { Badge, EmptyState, Icon, Progress } from '../components/ui'
import { STATUS_META, projectMeta, eventWords, isTabsurEvent, categoriesOf, CATEGORY_LABELS, memberNames, storageGet, storageSet } from '../lib'

export const trackKey = slug => `jd_judge_track:${slug}`

/* شاشة المحكّم: قائمة الأعمال وحالة كل عمل. إن كانت الفعالية بمسارين (تَبصَّر) يختار المحكّم المسار أولًا من مربّعَين،
 * ثم يرى أعمال ذلك المسار؛ الرمز والدخول واحد للمسارين. */
export default function JudgeDashboard() {
  const { session, event, criteria, projects, scores, statuses, doneCount, slug, reload } = useJudge()
  const navigate = useNavigate()
  const closed = !event.judging_open
  const words = eventWords(event)
  const tabsur = isTabsurEvent(event)
  const categories = categoriesOf(projects)
  const tracked = categories.length > 1
  const [track, setTrack] = useState(() => storageGet(trackKey(slug), null))
  const activeTrack = tracked && categories.includes(track) ? track : null
  useEffect(() => { storageSet(trackKey(slug), activeTrack) }, [slug, activeTrack])
  useEffect(() => { window.scrollTo({ top: 0 }) }, [activeTrack])
  /* التحكيم مغلق ولم يحفظ المحكّم أي درجة ولم تُنشر النتائج = لم يبدأ بعد (لا = انتهى) */
  const notStartedYet = closed && scores.length === 0 && !event.results_published

  if (notStartedYet) {
    return (
      <section className="jd-section">
        <div className="jd-thanks jd-thanks-wait jd-rise">
          <span className="jd-state-icon"><Icon name="clock" size={30} /></span>
          <h2>التحكيم لم يبدأ بعد</h2>
          <p>مرحبًا {session.judge?.name}، دخولك مسجّل لفعالية «{event.name}». ستظهر {words.items} هنا تلقائيًا عندما يفتح المنظّمون باب التقييم، ولا تحتاج إلى تحديث الصفحة.</p>
          <p className="jd-small jd-dim">عدد {words.items} بانتظار التقييم: {projects.length}.</p>
          <button type="button" className="jd-btn jd-btn-soft" onClick={() => reload(true)}><Icon name="refresh" size={16} />تحقّق الآن</button>
        </div>
      </section>
    )
  }

  if (closed) {
    return (
      <section className="jd-section">
        <div className="jd-thanks jd-rise">
          <span className="jd-state-icon"><Icon name="check" size={30} /></span>
          <h2>انتهى التحكيم، شكرًا لك</h2>
          <p>{session.judge?.name}، أُغلق باب التقييم لفعالية «{event.name}». تقييماتك محفوظة ولا يمكن تعديلها الآن.</p>
          <p className="jd-small jd-dim">أكملت تقييم {doneCount} من أصل {projects.length}.</p>
        </div>
      </section>
    )
  }

  const shown = activeTrack ? projects.filter(p => p.category === activeTrack) : projects
  const shownDone = shown.filter(p => statuses[p.id] === 'complete').length
  const allDone = projects.length > 0 && doneCount === projects.length
  const trackDone = activeTrack && shown.length > 0 && shownDone === shown.length

  return (
    <section style={{ paddingBottom: 48 }}>
      <div className="jd-judge-head jd-rise">
        <div>
          <p className="jd-kicker" style={{ fontSize: 11 }}>JUDGE PANEL</p>
          <h1>مرحبًا، {session.judge?.name}</h1>
          <div className="meta">{event.name}{activeTrack ? ` · ${CATEGORY_LABELS[activeTrack]}` : ''}</div>
        </div>
        <div style={{ minWidth: 'min(100%, 260px)' }}>
          <Progress done={activeTrack ? shownDone : doneCount} total={activeTrack ? shown.length : projects.length} label={`${words.items} المكتملة`} showPercent={false} />
        </div>
      </div>

      {allDone && (
        <div className="jd-alert jd-alert-ok jd-rise-2" style={{ marginBottom: 12 }}><Icon name="check" size={16} style={{ verticalAlign: '-3px', marginInlineEnd: 6 }} />أكملت تقييم {words.all}{tracked ? ' في المسارين' : ''}. يمكنك فتح أي {words.anItem} لمراجعة درجاتك ما دام التحكيم مفتوحًا.</div>
      )}
      {!allDone && trackDone && (
        <div className="jd-alert jd-alert-ok jd-rise-2" style={{ marginBottom: 12 }}><Icon name="check" size={16} style={{ verticalAlign: '-3px', marginInlineEnd: 6 }} />أكملت تقييم أعمال {CATEGORY_LABELS[activeTrack]}. بقي المسار الآخر: اضغط «المساران» للانتقال إليه.</div>
      )}
      {criteria.length === 0 && <div className="jd-alert jd-alert-warn" style={{ marginBottom: 12 }}>لم تُضَف معايير التقييم بعد — تواصل مع المنظّمين.</div>}

      {projects.length === 0 ? (
        <EmptyState icon="layers" title={tabsur ? 'لا توجد أعمال بعد' : 'لا توجد مشاريع بعد'} text={`سيضيف المنظّمون ${words.items} قبل بدء التحكيم، وستظهر هنا تلقائيًا.`} />
      ) : tracked && !activeTrack ? (
        <>
          <p className="jd-track-lead jd-rise-2">اختر المسار لتبدأ تقييم أعماله. تقيّم المسارين من هذه الصفحة برمزك نفسه، ولكل مسار ترتيبه وفائزوه.</p>
          <div className="jd-tracks" id="jd-tracks">
            {categories.map((category, i) => {
              const list = projects.filter(p => p.category === category)
              const done = list.filter(p => statuses[p.id] === 'complete').length
              const finished = list.length > 0 && done === list.length
              return (
                <button key={category} type="button" className={`jd-track ${finished ? 'is-done' : ''}`} id={`jd-track-${category}`} onClick={() => setTrack(category)} style={{ animation: `jdRise .6s cubic-bezier(.22,.7,.2,1) ${i * 0.08}s both` }}>
                  <span className="jd-track-icon"><Icon name={finished ? 'check' : category === 'inperson' ? 'users' : 'monitor'} size={26} /></span>
                  <b>{CATEGORY_LABELS[category]}</b>
                  <span className="jd-track-count">عدد {words.items}: {list.length}</span>
                  <Progress done={done} total={list.length} label="اكتمل تقييمه" showPercent={false} />
                  <span className="jd-track-go">{finished ? 'مراجعة التقييمات' : done ? 'متابعة التقييم' : 'بدء التقييم'}<Icon name="arrowLeft" size={16} /></span>
                </button>
              )
            })}
          </div>
        </>
      ) : (
        <>
          {activeTrack && (
            <div className="jd-row jd-row-between jd-track-bar">
              <button type="button" className="jd-link" id="jd-track-back" onClick={() => setTrack(null)}><Icon name="arrowRight" size={16} />المساران</button>
              <b>{CATEGORY_LABELS[activeTrack]}</b>
            </div>
          )}
          <div className="jd-plist">
            {shown.map((p, i) => {
              const st = statuses[p.id]
              const meta = STATUS_META[st]
              const scored = scores.filter(s => s.project_id === p.id).length
              const names = memberNames(p)
              return (
                <button key={p.id} type="button" className={`jd-pcard jd-pcard-min is-${st}`} onClick={() => navigate(`/judge/${slug}/judge/${p.id}`)} style={{ animation: `jdRise .6s cubic-bezier(.22,.7,.2,1) ${Math.min(i, 8) * 0.05}s both` }}>
                  <span className="jd-pnum">{st === 'complete' ? <Icon name="check" size={20} /> : String(i + 1).padStart(2, '0')}</span>
                  <span className="jd-pcard-body">
                    <b>{p.team_name}</b>
                    <span>{tabsur ? [p.title, projectMeta(p)].filter(Boolean).join(' · ') : projectMeta(p) || p.title}</span>
                    {names && <span className="jd-pcard-members">الأعضاء: {names}</span>}
                  </span>
                  <span className="jd-pcard-side">
                    <Badge cls={meta.cls}>{meta.label}{st === 'partial' && <span className="jd-mini-count">{scored}/{criteria.length}</span>}</Badge>
                    <span className="jd-pcard-go">{st === 'complete' ? 'مراجعة' : 'تقييم'}<Icon name="arrowLeft" size={15} /></span>
                  </span>
                </button>
              )
            })}
          </div>
        </>
      )}
    </section>
  )
}
