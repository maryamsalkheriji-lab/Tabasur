import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase, isSupabaseActive, formatSupabaseError } from '../lib/supabase'
import { useAdminSession, translateAuthError } from '../lib/adminAuth'
import { toSafeHttpUrl, csvCell } from '../lib/security'
import { paginationItems } from '../lib/pagination'
import SubmissionsTab from './admin/SubmissionsTab'
import styles from './Admin.module.css'

/* ─── Helpers ─── */
const SPECIALTY_LABELS = {
  photo:'مصوّر فوتوغرافي', video:'مصوّر فيديو', content:'صانع محتوى',
  graphic:'مصمّم جرافيك', motion:'موشن ديزاينر', ai:'متخصّص AI',
  editor:'مونتير', other:'أخرى'
}
const AI_LABELS  = { yes:'نعم', sometimes:'أحياناً', no:'لا' }
const AI_COLORS  = { yes:'var(--green-600)', sometimes:'var(--gold-500)', no:'var(--coral-500)' }
const EXP_LABELS = { '0-1':'< سنة','1-3':'1–3','3-5':'3–5','5-10':'5–10','10+':'+10' }

function fmtDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('ar-SA', { year:'numeric', month:'short', day:'numeric' })
}

function exportCSV(rows) {
  const headers = ['#','الاسم','البريد','الجوال','المدينة','التخصص','الخبرة','أدوات AI','رابط الأعمال','رابط الحساب','الملاحظات','تاريخ التسجيل']
  const esc = csvCell
  const lines = [
    headers.join(','),
    ...rows.map((r,i) => [
      i+1, esc(r.full_name), esc(r.email), esc(r.mobile), esc(r.city||''),
      esc(SPECIALTY_LABELS[r.specialty]||r.specialty),
      esc(EXP_LABELS[r.experience]||r.experience||''),
      esc(AI_LABELS[r.ai_experience]||r.ai_experience||''),
      esc(r.portfolio||''), esc(r.social_account||''), esc(r.notes||''), esc(fmtDate(r.created_at)),
    ].join(','))
  ]
  const blob = new Blob(['\uFEFF'+lines.join('\n')], {type:'text/csv;charset=utf-8'})
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `tabasur-registrations-${new Date().toISOString().slice(0,10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

function exportSponsorsCSV(rows) {
  const headers = ['#','اسم الجهة','اسم المسؤول','البريد','رقم المسؤول','تاريخ التسجيل']
  const esc = csvCell
  const lines = [
    headers.join(','),
    ...rows.map((r,i) => [
      i+1,
      esc(r.organization_name),
      esc(r.contact_name),
      esc(r.contact_email),
      esc(r.contact_mobile),
      esc(fmtDate(r.created_at)),
    ].join(','))
  ]
  const blob = new Blob(['\uFEFF'+lines.join('\n')], {type:'text/csv;charset=utf-8'})
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `tabasur-sponsors-${new Date().toISOString().slice(0,10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

/* ─── Stat Card ─── */
function StatCard({ label, value, sub, accent, icon }) {
  return (
    <div className={styles.statCard} style={{'--accent': accent}}>
      <div className={styles.statIcon}>{icon}</div>
      <div className={styles.statBody}>
        <div className={styles.statValue}>{value}</div>
        <div className={styles.statLabel}>{label}</div>
        {sub && <div className={styles.statSub}>{sub}</div>}
      </div>
    </div>
  )
}

/* ─── Bar chart ─── */
function BarChart({ data, colorVar }) {
  const max = Math.max(...data.map(d => d.v), 1)
  return (
    <div className={styles.barChart}>
      {data.map((d,i) => (
        <div key={i} className={styles.barItem}>
          <div className={styles.barLabelRow}>
            <span className={styles.barLabel}>{d.k}</span>
            <span className={styles.barCount}>{d.v}</span>
          </div>
          <div className={styles.barTrack}>
            <div className={styles.barFill} style={{width:`${(d.v/max)*100}%`, background: colorVar||'var(--green-500)'}} />
          </div>
        </div>
      ))}
    </div>
  )
}

/* ─── Donut chart ─── */
function DonutChart({ slices }) {
  const total = slices.reduce((s,d) => s+d.v, 0) || 1
  const r = 42, cx = 60, cy = 60, stroke = 16
  const circ = 2 * Math.PI * r
  let offset = 0
  return (
    <svg width={140} height={140} viewBox="0 0 120 120">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--bg-alt)" strokeWidth={stroke}/>
      {slices.map((s,i) => {
        const dash = (s.v/total)*circ
        const el = (
          <circle key={i} cx={cx} cy={cy} r={r} fill="none"
            stroke={s.color} strokeWidth={stroke}
            strokeDasharray={`${dash} ${circ-dash}`}
            strokeDashoffset={-offset}
            style={{transform:'rotate(-90deg)',transformOrigin:'60px 60px'}}
          />
        )
        offset += dash
        return el
      })}
      <text x={cx} y={cy-4} textAnchor="middle" fontSize="18" fontWeight="800" fill="var(--ink-900)">{total}</text>
      <text x={cx} y={cy+14} textAnchor="middle" fontSize="9" fill="var(--ink-500)">مسجّل</text>
    </svg>
  )
}

/* ─── No Supabase notice ─── */
function NoSupabaseNotice() {
  return (
    <div className={styles.noSupabase}>
      <div className={styles.noSupabaseIcon}>
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M4 7h16M4 12h16M4 17h10"/>
          <circle cx="19" cy="17" r="3" fill="var(--coral-100)" stroke="var(--coral-500)"/>
          <path d="M19 15.5v1.5M19 18.5v.5" stroke="var(--coral-600)" strokeWidth="1.8" strokeLinecap="round"/>
        </svg>
      </div>
      <h3>Supabase غير مربوط</h3>
      <p>لعرض بيانات المسجّلين، أضف بيانات Supabase في ملف <code>.env</code></p>
      <div className={styles.envBox}>
        <code>VITE_SUPABASE_URL=https://xxxx.supabase.co</code>
        <code>VITE_SUPABASE_ANON_KEY=eyJhbGc...</code>
      </div>
      <p className={styles.noSupabaseSub}>
        ثم شغّل ملف <code>supabase/security.sql</code> لتفعيل صلاحيات الأدمن
      </p>
    </div>
  )
}

const PER_PAGE = 10
// الدخول عن طريق Supabase Auth (src/lib/adminAuth.js): كلمة المرور تُفحص في السيرفر، وما تنكتب في كود الموقع.
// نفس الجلسة تُستخدم في لوحة أدمن التحكيم (/judge/admin).

export default function Admin() {
  const auth = useAdminSession({ recoveryPath: '/admin' })
  const authorized = auth.status === 'signed_in'
  const loggingIn = useRef(false)
  const [email, setEmail] = useState(auth.adminEmail)
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newPassword2, setNewPassword2] = useState('')
  const [authError, setAuthError] = useState('')
  const [authInfo, setAuthInfo] = useState('')
  const [activeTab, setActiveTab] = useState(() => {
    try { const tab = new URLSearchParams(window.location.search).get('tab'); return ['submissions', 'qualified', 'consents'].includes(tab) ? tab : 'participants' } catch { return 'participants' }
  })
  const [submissionStats, setSubmissionStats] = useState(null)
  const [rows, setRows]         = useState([])
  const [loading, setLoading]   = useState(true)
  const [error, setError]       = useState('')
  const [sponsorRows, setSponsorRows] = useState([])
  const [sponsorLoading, setSponsorLoading] = useState(true)
  const [sponsorError, setSponsorError] = useState('')
  const [sponsorSearch, setSponsorSearch] = useState('')
  const [search, setSearch]     = useState('')
  const [filterSpec, setFilterSpec] = useState('')
  const [filterAI, setFilterAI] = useState('')
  const [sortKey, setSortKey]   = useState('created_at')
  const [sortDir, setSortDir]   = useState('desc')
  const [selected, setSelected] = useState(null)
  const [page, setPage]         = useState(1)

  const loadParticipants = useCallback(async () => {
    setLoading(true)
    setError('')
    if (!isSupabaseActive) {
      setLoading(false)
      return
    }
    try {
      const { data, error: err } = await supabase
        .from('registrations')
        .select('*')
        .order('created_at', { ascending: false })
      if (err) setError(formatSupabaseError(err))
      else setRows(data || [])
    } catch (err) {
      setError(formatSupabaseError(err))
    }
    setLoading(false)
  }, [])

  const loadSponsors = useCallback(async () => {
    setSponsorLoading(true)
    setSponsorError('')
    if (!isSupabaseActive) {
      setSponsorLoading(false)
      return
    }
    try {
      const { data, error: err } = await supabase
        .from('sponsor_registrations')
        .select('*')
        .order('created_at', { ascending: false })
      if (err) setSponsorError(formatSupabaseError(err))
      else setSponsorRows(data || [])
    } catch (err) {
      setSponsorError(formatSupabaseError(err))
    }
    setSponsorLoading(false)
  }, [])

  const load = useCallback(() => {
    loadParticipants()
    loadSponsors()
  }, [loadParticipants, loadSponsors])

  useEffect(() => {
    if (authorized) load()
  }, [authorized, load])

  async function handleLogin(e) {
    e.preventDefault()
    if (loggingIn.current) return
    if (!auth.isActive) {
      setAuthError('الدخول غير متاح حاليًا — متغيرات VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY غير مضبوطة')
      return
    }
    if (!email.trim()) { setAuthError('الرجاء كتابة البريد الإلكتروني'); return }
    if (!password) { setAuthError('الرجاء كتابة كلمة المرور'); return }
    loggingIn.current = true
    setAuthError('')
    setAuthInfo('')
    try {
      await auth.signIn(email, password)
      setPassword('')
    } catch (err) {
      setAuthError(translateAuthError(err))
    } finally {
      loggingIn.current = false
    }
  }

  async function handleForgot() {
    if (loggingIn.current) return
    if (!email.trim()) { setAuthError('اكتب بريدك الإلكتروني أولًا ثم اضغط «نسيت كلمة المرور»'); return }
    loggingIn.current = true
    setAuthError('')
    setAuthInfo('')
    try {
      await auth.resetPassword(email)
      setAuthInfo('إذا كان هذا البريد مسجّلًا كأدمن فستصلك رسالة فيها رابط لتعيين كلمة مرور جديدة. افتح الرابط من نفس المتصفح.')
    } catch (err) {
      setAuthError(translateAuthError(err))
    } finally {
      loggingIn.current = false
    }
  }

  async function handleSetPassword(e) {
    e.preventDefault()
    if (loggingIn.current) return
    if (newPassword.length < 8) { setAuthError('كلمة المرور يجب أن تكون 8 أحرف على الأقل'); return }
    if (newPassword !== newPassword2) { setAuthError('كلمتا المرور غير متطابقتين'); return }
    loggingIn.current = true
    setAuthError('')
    try {
      await auth.updatePassword(newPassword)
      setNewPassword('')
      setNewPassword2('')
      setAuthInfo('')
    } catch (err) {
      setAuthError(translateAuthError(err))
    } finally {
      loggingIn.current = false
    }
  }

  const logout = useCallback(async () => {
    setPassword('')
    setRows([])
    setSponsorRows([])
    setSelected(null)
    await auth.signOut()
  }, [auth])

  // السيرفر رفض الجلسة (انتهت، أو سُجّل الخروج من نافذة أخرى): نعرض نموذج الدخول مع سبب واضح
  const sessionExpired = useCallback(async () => {
    await logout()
    setAuthError('انتهت جلسة الدخول. سجّلي الدخول من جديد.')
  }, [logout])

  /* Filter + sort */
  const filtered = rows
    .filter(r => {
      const q = search.toLowerCase()
      const matchQ  = !q || [r.full_name, r.email, r.city].some(v => v?.toLowerCase().includes(q))
      const matchSp = !filterSpec || r.specialty === filterSpec
      const matchAI = !filterAI   || r.ai_experience === filterAI
      return matchQ && matchSp && matchAI
    })
    .sort((a,b) => {
      let va = a[sortKey]??'', vb = b[sortKey]??''
      if (sortKey === 'created_at') { va = new Date(va); vb = new Date(vb) }
      return sortDir === 'asc' ? (va<vb?-1:va>vb?1:0) : (va>vb?-1:va<vb?1:0)
    })

  const filteredSponsors = sponsorRows.filter(r => {
    const q = sponsorSearch.toLowerCase()
    return !q || [r.organization_name, r.contact_name, r.contact_email, r.contact_mobile]
      .some(v => v?.toLowerCase().includes(q))
  })

  const totalPages = Math.ceil(filtered.length / PER_PAGE)
  const currentPage = Math.min(page, Math.max(1, totalPages))
  const paged = filtered.slice((currentPage-1)*PER_PAGE, currentPage*PER_PAGE)

  useEffect(() => {
    setPage(previous => Math.min(previous, Math.max(1, totalPages)))
  }, [totalPages])

  function toggleSort(k) {
    if (sortKey === k) setSortDir(d => d==='asc'?'desc':'asc')
    else { setSortKey(k); setSortDir('asc') }
    setPage(1)
  }

  /* Stats */
  const total   = rows.length
  const mdCount = rows.filter(r => r.city?.includes('المدينة')).length
  const aiYes   = rows.filter(r => r.ai_experience === 'yes').length
  const topSpec = Object.entries(
    rows.reduce((a,r) => { a[r.specialty]=(a[r.specialty]||0)+1; return a }, {})
  ).sort((a,b)=>b[1]-a[1])[0]

  const specDist = Object.entries(
    rows.reduce((a,r) => { a[r.specialty]=(a[r.specialty]||0)+1; return a }, {})
  ).map(([k,v])=>({k:SPECIALTY_LABELS[k]||k,v})).sort((a,b)=>b.v-a.v)

  const aiDist = [
    { k:'نعم',    v: rows.filter(r=>r.ai_experience==='yes').length,       color:'var(--green-500)' },
    { k:'أحياناً', v: rows.filter(r=>r.ai_experience==='sometimes').length, color:'var(--gold-500)'  },
    { k:'لا',     v: rows.filter(r=>r.ai_experience==='no').length,        color:'var(--coral-500)' },
  ]

  const cityDist = Object.entries(
    rows.reduce((a,r) => { const c=r.city||'غير محدد'; a[c]=(a[c]||0)+1; return a }, {})
  ).map(([k,v])=>({k,v})).sort((a,b)=>b.v-a.v).slice(0,6)

  const last14 = Array.from({length:14},(_,i)=>{
    const d = new Date(); d.setDate(d.getDate()-13+i)
    const key = d.toISOString().slice(0,10)
    return { k:d.toLocaleDateString('ar',{month:'short',day:'numeric'}), v:rows.filter(r=>r.created_at?.slice(0,10)===key).length }
  })
  const maxDay = Math.max(...last14.map(d=>d.v), 1)

  const SortArrow = ({k}) => (
    <span className={styles.sortIcon} style={{opacity:sortKey===k?1:0.3}}>
      {sortKey===k ? (sortDir==='asc'?'↑':'↓') : '↕'}
    </span>
  )

  if (auth.status === 'recovery') {
    return (
      <div className={styles.authPage}>
        <form className={styles.authCard} onSubmit={handleSetPassword}>
          <div className={styles.authMark}>
            <img src="/assets/tabsur-mark.png" alt="" />
          </div>
          <span className={styles.authEyebrow}>RESET PASSWORD</span>
          <h1>تعيين كلمة مرور جديدة</h1>
          <p>{auth.user?.email ? `الحساب: ${auth.user.email}` : 'اكتب كلمة المرور الجديدة لحساب الأدمن.'}</p>
          <div className={styles.authField}>
            <label htmlFor="admin-new-password">كلمة المرور الجديدة</label>
            <input
              id="admin-new-password"
              className={styles.authInput}
              type="password"
              value={newPassword}
              onChange={e => { setNewPassword(e.target.value); setAuthError('') }}
              placeholder="8 أحرف على الأقل"
              autoComplete="new-password"
              autoFocus
            />
          </div>
          <div className={styles.authField}>
            <label htmlFor="admin-new-password2">تأكيد كلمة المرور</label>
            <input
              id="admin-new-password2"
              className={styles.authInput}
              type="password"
              value={newPassword2}
              onChange={e => { setNewPassword2(e.target.value); setAuthError('') }}
              placeholder="أعد كتابتها"
              autoComplete="new-password"
            />
          </div>
          {authError && <div className={styles.authError}>{authError}</div>}
          <button className={styles.authButton} type="submit">حفظ والدخول</button>
          <button type="button" className={styles.authLink} onClick={logout}>إلغاء</button>
        </form>
      </div>
    )
  }

  if (!authorized) {
    const checking = auth.status === 'loading'
    return (
      <div className={styles.authPage}>
        <form className={styles.authCard} onSubmit={handleLogin}>
          <div className={styles.authMark}>
            <img src="/assets/tabsur-mark.png" alt="" />
          </div>
          <span className={styles.authEyebrow}>ADMIN ACCESS</span>
          <h1>لوحة إدارة تَبصَّر</h1>
          <p>ادخل ببريد حساب الأدمن وكلمة المرور (Supabase Auth) للوصول إلى بيانات المشاركين والرعاة.</p>
          <div className={styles.authField}>
            <label htmlFor="admin-email">البريد الإلكتروني</label>
            <input
              id="admin-email"
              className={styles.authInput}
              type="email"
              dir="ltr"
              value={email}
              onChange={e => { setEmail(e.target.value); setAuthError('') }}
              placeholder="admin@example.com"
              autoComplete="username"
              disabled={checking}
            />
          </div>
          <div className={styles.authField}>
            <label htmlFor="admin-password">كلمة المرور</label>
            <input
              id="admin-password"
              className={styles.authInput}
              type="password"
              value={password}
              onChange={e => { setPassword(e.target.value); setAuthError('') }}
              placeholder="كلمة المرور"
              autoComplete="current-password"
              autoFocus
              disabled={checking}
            />
          </div>
          {auth.status === 'unavailable' && (
            <div className={styles.authError}>إعدادات Supabase غير مكتملة — أضف VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY ثم أعد النشر.</div>
          )}
          {authError && <div className={styles.authError}>{authError}</div>}
          {authInfo && <div className={styles.authInfo}>{authInfo}</div>}
          <button className={styles.authButton} type="submit" disabled={checking}>{checking ? 'جارٍ التحقق من الجلسة…' : 'دخول اللوحة'}</button>
          <button type="button" className={styles.authLink} onClick={handleForgot} disabled={checking}>نسيت كلمة المرور؟</button>
          <p className={styles.authHint}>الحساب يُنشأ من لوحة Supabase: Authentication → Users → Add user. نفس الحساب يفتح لوحة أدمن التحكيم.</p>
        </form>
      </div>
    )
  }

  return (
    <div className={styles.page}>

      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerBrand}>
          <div className={styles.headerMark}>
            <img src="/assets/tabsur-mark.png" alt="" />
          </div>
          <div>
            <div className={styles.headerTitle}>لوحة إدارة تَبصَّر</div>
            <div className={styles.headerSub}>{{ participants: 'PARTICIPANTS', sponsors: 'SPONSORS', submissions: 'SUBMISSIONS', qualified: 'QUALIFIED', consents: 'DECLARATIONS' }[activeTab]} · ADMIN DASHBOARD</div>
          </div>
        </div>
        <div className={styles.headerActions}>
          <button className={styles.refreshBtn} onClick={load} disabled={loading}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>
            </svg>
            تحديث
          </button>
          {!['submissions', 'qualified', 'consents'].includes(activeTab) && <button
            className={styles.exportBtn}
            onClick={() => activeTab === 'participants' ? exportCSV(filtered) : exportSponsorsCSV(filteredSponsors)}
            disabled={!isSupabaseActive || (activeTab === 'participants' ? filtered.length===0 : filteredSponsors.length===0)}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
            تصدير Excel
          </button>}
          <button className={styles.logoutBtn} onClick={logout}>خروج</button>
        </div>
      </header>

      <div className={styles.strip}>
        <span className={styles.g}/><span className={styles.c}/><span className={styles.m}/>
      </div>

      <div className={styles.adminLayout}>
        <aside className={styles.sidebar}>
          <button
            className={`${styles.sideItem} ${activeTab === 'participants' ? styles.sideItemActive : ''}`}
            onClick={() => setActiveTab('participants')}
          >
            <span className={styles.sideIcon}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/>
              </svg>
            </span>
            <span>المشاركين</span>
            <strong>{rows.length}</strong>
          </button>
          <button
            className={`${styles.sideItem} ${activeTab === 'sponsors' ? styles.sideItemActive : ''}`}
            onClick={() => setActiveTab('sponsors')}
          >
            <span className={styles.sideIcon}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M4 18h16M6 18V9l6-4 6 4v9"/><path d="M9 18v-6h6v6"/>
              </svg>
            </span>
            <span>الرعاة</span>
            <strong>{sponsorRows.length}</strong>
          </button>
          <button
            className={`${styles.sideItem} ${activeTab === 'submissions' ? styles.sideItemActive : ''}`}
            onClick={() => setActiveTab('submissions')}
            id="tab-submissions"
          >
            <span className={styles.sideIcon}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>
              </svg>
            </span>
            <span>التسليمات</span>
            <strong>{submissionStats ? submissionStats.teams : '—'}</strong>
          </button>
          <button
            className={`${styles.sideItem} ${activeTab === 'qualified' ? styles.sideItemActive : ''}`}
            onClick={() => setActiveTab('qualified')}
            id="tab-qualified"
          >
            <span className={styles.sideIcon}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>
              </svg>
            </span>
            <span>المتأهلون</span>
            <strong>{submissionStats ? submissionStats.qualified : '—'}</strong>
          </button>
          <button
            className={`${styles.sideItem} ${activeTab === 'consents' ? styles.sideItemActive : ''}`}
            onClick={() => setActiveTab('consents')}
            id="tab-consents"
          >
            <span className={styles.sideIcon}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>
              </svg>
            </span>
            <span>الإقرارات</span>
            <strong>{submissionStats ? submissionStats.consentFiles : '—'}</strong>
          </button>
        </aside>

        {/* Body */}
        <main className={styles.body}>

        {/* Supabase غير مربوط */}
        {!isSupabaseActive && <NoSupabaseNotice />}

        {/* خطأ في التحميل */}
        {error && (
          <div className={styles.errorBanner}>
            <strong>خطأ في تحميل البيانات:</strong> {error}
          </div>
        )}

        {/* Stats */}
        {isSupabaseActive && activeTab === 'participants' && (
          <>
            <div className={styles.statsRow}>
              <StatCard label="إجمالي المسجّلين" value={loading ? '...' : total}
                sub={total > 0 ? `من ${cityDist.length} مدينة` : 'لا يوجد مسجّلين بعد'}
                accent="var(--green-600)"
                icon={<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg>}
              />
              <StatCard label="من المدينة المنورة" value={loading ? '...' : mdCount}
                sub={total ? `${Math.round(mdCount/total*100)}% من الإجمالي` : ''}
                accent="var(--mauve-600)"
                icon={<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/><circle cx="12" cy="9" r="2.5"/></svg>}
              />
              <StatCard label="يستخدمون أدوات AI" value={loading ? '...' : aiYes}
                sub={total ? `${Math.round(aiYes/total*100)}% من المسجّلين` : ''}
                accent="var(--coral-500)"
                icon={<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="3"/><path d="M12 1v3M12 20v3M4.22 4.22l2.12 2.12M17.66 17.66l2.12 2.12M1 12h3M20 12h3M4.22 19.78l2.12-2.12M17.66 6.34l2.12-2.12"/></svg>}
              />
              <StatCard label="أعلى تخصّص" value={loading ? '...' : (topSpec ? SPECIALTY_LABELS[topSpec[0]]||topSpec[0] : '—')}
                sub={topSpec ? `${topSpec[1]} مسجّل` : ''}
                accent="var(--gold-500)"
                icon={<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>}
              />
            </div>

            {total > 0 && (
              <div className={styles.chartsRow}>
                <div className={styles.chartCard}>
                  <span className={styles.chartEyebrow}>التخصصات</span>
                  <BarChart data={specDist} colorVar="var(--green-500)" />
                </div>
                <div className={`${styles.chartCard} ${styles.chartCardCenter}`}>
                  <span className={styles.chartEyebrow}>خبرة AI</span>
                  <DonutChart slices={aiDist} />
                  <div className={styles.donutLegend}>
                    {aiDist.map(s => (
                      <div key={s.k} className={styles.legendItem}>
                        <span className={styles.legendDot} style={{background:s.color}}/>
                        <span>{s.k}</span>
                        <strong>{s.v}</strong>
                      </div>
                    ))}
                  </div>
                </div>
                <div className={styles.chartCard}>
                  <span className={styles.chartEyebrow}>المدن</span>
                  <BarChart data={cityDist} colorVar="var(--mauve-500)" />
                </div>
                <div className={`${styles.chartCard} ${styles.chartCardWide}`}>
                  <span className={styles.chartEyebrow}>التسجيلات — آخر 14 يوماً</span>
                  <div className={styles.timeline}>
                    {last14.map((d,i) => (
                      <div key={i} className={styles.timelineCol}>
                        <div className={styles.timelineBar}>
                          <div className={styles.timelineFill}
                            style={{height:`${(d.v/maxDay)*100}%`, background:d.v?'var(--green-500)':'var(--ink-200)'}}/>
                        </div>
                        <span className={styles.timelineLabel}>{d.k}</span>
                        {d.v > 0 && <span className={styles.timelineCount}>{d.v}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Filters + Table */}
            <div className={styles.tableCard}>
              <div className={styles.tableHead}>
                <div className={styles.tableTitle}>
                  <span className={styles.chartEyebrow}>سجلات التسجيل</span>
                  <span className={styles.tableCount}>{filtered.length} نتيجة</span>
                </div>
                <div className={styles.filters}>
                  <div className={styles.searchWrap}>
                    <svg className={styles.searchIcon} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
                    </svg>
                    <input className={styles.searchInput}
                      placeholder="ابحث بالاسم أو البريد أو المدينة..."
                      value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
                    />
                  </div>
                  <select className={styles.filterSelect} value={filterSpec} onChange={e => { setFilterSpec(e.target.value); setPage(1) }}>
                    <option value="">كل التخصصات</option>
                    {Object.entries(SPECIALTY_LABELS).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  <select className={styles.filterSelect} value={filterAI} onChange={e => { setFilterAI(e.target.value); setPage(1) }}>
                    <option value="">كل إجابات AI</option>
                    <option value="yes">نعم</option>
                    <option value="sometimes">أحياناً</option>
                    <option value="no">لا</option>
                  </select>
                </div>
              </div>

              {loading ? (
                <div className={styles.loadingState}>
                  <div className={styles.spinner}/>
                  <span>جاري تحميل البيانات...</span>
                </div>
              ) : rows.length === 0 ? (
                <div className={styles.emptyState}>
                  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" style={{color:'var(--ink-300)'}}>
                    <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/>
                    <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/>
                  </svg>
                  <span>لا يوجد مسجّلون بعد</span>
                  <p>ستظهر بيانات المسجّلين هنا فور إرسالهم النموذج</p>
                </div>
              ) : filtered.length === 0 ? (
                <div className={styles.emptyState}>
                  <span>لا توجد نتائج مطابقة</span>
                </div>
              ) : (
                <>
                  <div className={styles.tableWrap}>
                    <table className={`${styles.table} ${styles.cardTable}`}>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th onClick={()=>toggleSort('full_name')} className={styles.sortable}>الاسم <SortArrow k="full_name"/></th>
                          <th>البريد</th>
                          <th>الجوال</th>
                          <th onClick={()=>toggleSort('city')} className={styles.sortable}>المدينة <SortArrow k="city"/></th>
                          <th onClick={()=>toggleSort('specialty')} className={styles.sortable}>التخصّص <SortArrow k="specialty"/></th>
                          <th>الخبرة</th>
                          <th>أدوات AI</th>
                          <th onClick={()=>toggleSort('created_at')} className={styles.sortable}>تاريخ التسجيل <SortArrow k="created_at"/></th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {paged.map((r,i) => (
                          <tr key={r.id} className={selected?.id===r.id ? styles.rowSelected : ''}>
                            <td className={styles.num}>{(currentPage-1)*PER_PAGE+i+1}</td>
                            <td className={styles.cellName}>
                              <div className={styles.nameCell}>
                                <div className={styles.avatar} style={{background:`hsl(${((r.full_name||'').charCodeAt(0)*7)%360},45%,65%)`}}>
                                  {(r.full_name||'؟')[0]}
                                </div>
                                <span className={styles.nameText}>{r.full_name}</span>
                              </div>
                            </td>
                            <td className={styles.mono} data-label="البريد">{r.email}</td>
                            <td className={styles.mono} data-label="الجوال"><span dir="ltr">{r.mobile}</span></td>
                            <td data-label="المدينة">{r.city||'—'}</td>
                            <td data-label="التخصّص"><span className={styles.specBadge}>{SPECIALTY_LABELS[r.specialty]||r.specialty}</span></td>
                            <td data-label="الخبرة">{EXP_LABELS[r.experience]||'—'}</td>
                            <td data-label="أدوات AI">
                              <span className={styles.aiBadge} style={{color:AI_COLORS[r.ai_experience]||'var(--ink-500)',borderColor:AI_COLORS[r.ai_experience]||'var(--ink-200)'}}>
                                {AI_LABELS[r.ai_experience]||'—'}
                              </span>
                            </td>
                            <td className={styles.dateCell} data-label="تاريخ التسجيل">{fmtDate(r.created_at)}</td>
                            <td className={styles.cellAction}>
                              <button className={styles.detailBtn} onClick={()=>setSelected(selected?.id===r.id?null:r)}>
                                {selected?.id===r.id ? '✕' : 'تفاصيل'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {totalPages > 1 && (
                    <nav className={styles.pagination} aria-label="صفحات المسجّلين" dir="rtl">
                      <div className={styles.paginationControls}>
                        <div className={styles.pageActions}>
                          <button type="button" aria-label="الصفحة الأولى" disabled={currentPage===1} onClick={()=>setPage(1)}>الأولى</button>
                          <button type="button" aria-label="الصفحة السابقة" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>السابق</button>
                        </div>
                        <div className={styles.pageNumbers}>
                          {paginationItems(currentPage, totalPages).map(item => typeof item === 'number' ? (
                            <button type="button" key={item} aria-label={`الصفحة ${item}`} aria-current={currentPage===item ? 'page' : undefined}
                              className={currentPage===item ? styles.pageActive : ''} onClick={()=>setPage(item)}>{item}</button>
                          ) : <span key={item} className={styles.pageGap} aria-hidden="true">…</span>)}
                        </div>
                        <div className={styles.pageActions}>
                          <button type="button" aria-label="الصفحة التالية" disabled={currentPage===totalPages} onClick={()=>setPage(currentPage+1)}>التالي</button>
                          <button type="button" aria-label="الصفحة الأخيرة" disabled={currentPage===totalPages} onClick={()=>setPage(totalPages)}>الأخيرة</button>
                        </div>
                      </div>
                      <div className={styles.paginationMeta}>
                        <span role="status">الصفحة {currentPage} من {totalPages}</span>
                        <label className={styles.pageJump} htmlFor="admin-page-jump">انتقل إلى صفحة
                          <select id="admin-page-jump" value={currentPage} onChange={event=>setPage(Number(event.target.value))}>
                            {Array.from({ length:totalPages }, (_, i)=><option key={i+1} value={i+1}>{i+1}</option>)}
                          </select>
                        </label>
                      </div>
                    </nav>
                  )}
                </>
              )}
            </div>

            {/* Detail panel */}
            {selected && (
              <div className={styles.detailPanel}>
                <div className={styles.detailHead}>
                  <div className={styles.avatar} style={{width:52,height:52,fontSize:22,flexShrink:0,background:`hsl(${((selected.full_name||'').charCodeAt(0)*7)%360},45%,65%)`}}>
                    {(selected.full_name||'؟')[0]}
                  </div>
                  <div>
                    <div className={styles.detailName}>{selected.full_name}</div>
                    <div className={styles.detailSub}>{SPECIALTY_LABELS[selected.specialty]||selected.specialty} · {selected.city||'—'}</div>
                  </div>
                  <button className={styles.closeBtn} onClick={()=>setSelected(null)}>✕</button>
                </div>
                <div className={styles.detailGrid}>
                  {[
                    {l:'البريد الإلكتروني', v:selected.email},
                    {l:'رقم الجوال',        v:<span dir="ltr">{selected.mobile}</span>},
                    {l:'المدينة',            v:selected.city||'—'},
                    {l:'التخصص',            v:SPECIALTY_LABELS[selected.specialty]||selected.specialty},
                    {l:'سنوات الخبرة',      v:EXP_LABELS[selected.experience]||'—'},
                    {l:'أدوات AI',          v:AI_LABELS[selected.ai_experience]||'—'},
                    {l:'تاريخ التسجيل',     v:fmtDate(selected.created_at)},
                  ].map(({l,v}) => (
                    <div key={l} className={styles.detailRow}>
                      <span className={styles.detailLabel}>{l}</span>
                      <span className={styles.detailValue}>{v}</span>
                    </div>
                  ))}
                  {selected.portfolio && (
                    <div className={styles.detailRow}>
                      <span className={styles.detailLabel}>رابط الأعمال</span>
                      {toSafeHttpUrl(selected.portfolio)
                        ? <a href={toSafeHttpUrl(selected.portfolio)} target="_blank" rel="noopener noreferrer" className={styles.detailLink}>{selected.portfolio}</a>
                        : <span className={styles.detailValue}>{selected.portfolio}</span>}
                    </div>
                  )}
                  {selected.social_account && (
                    <div className={styles.detailRow}>
                      <span className={styles.detailLabel}>رابط الحساب</span>
                      {toSafeHttpUrl(selected.social_account)
                        ? <a href={toSafeHttpUrl(selected.social_account)} target="_blank" rel="noopener noreferrer" className={styles.detailLink}>{selected.social_account}</a>
                        : <span className={styles.detailValue}>{selected.social_account}</span>}
                    </div>
                  )}
                  {selected.notes && (
                    <div className={`${styles.detailRow} ${styles.detailRowFull}`}>
                      <span className={styles.detailLabel}>دافع الانضمام</span>
                      <span className={styles.detailValue}>{selected.notes}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {isSupabaseActive && activeTab === 'sponsors' && (
          <>
            {sponsorError && (
              <div className={styles.errorBanner}>
                <strong>خطأ في تحميل الرعاة:</strong> {sponsorError}
              </div>
            )}

            <div className={styles.statsRow}>
              <StatCard label="طلبات الرعاية" value={sponsorLoading ? '...' : sponsorRows.length}
                sub={sponsorRows.length ? 'جهات مسجلة' : 'لا توجد طلبات بعد'}
                accent="var(--green-600)"
                icon={<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 18h16M6 18V9l6-4 6 4v9"/><path d="M9 18v-6h6v6"/></svg>}
              />
              <StatCard label="آخر طلب" value={sponsorLoading ? '...' : (sponsorRows[0] ? fmtDate(sponsorRows[0].created_at) : '—')}
                sub={sponsorRows[0]?.organization_name || ''}
                accent="var(--mauve-600)"
                icon={<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>}
              />
            </div>

            <div className={styles.tableCard}>
              <div className={styles.tableHead}>
                <div className={styles.tableTitle}>
                  <span className={styles.chartEyebrow}>سجلات الرعاة</span>
                  <span className={styles.tableCount}>{filteredSponsors.length} نتيجة</span>
                </div>
                <div className={styles.filters}>
                  <div className={styles.searchWrap}>
                    <svg className={styles.searchIcon} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
                    </svg>
                    <input className={styles.searchInput}
                      placeholder="ابحث باسم الجهة أو المسؤول أو البريد..."
                      value={sponsorSearch}
                      onChange={e => setSponsorSearch(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {sponsorLoading ? (
                <div className={styles.loadingState}>
                  <div className={styles.spinner}/>
                  <span>جاري تحميل بيانات الرعاة...</span>
                </div>
              ) : sponsorRows.length === 0 ? (
                <div className={styles.emptyState}>
                  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" style={{color:'var(--ink-300)'}}>
                    <path d="M4 18h16M6 18V9l6-4 6 4v9"/><path d="M9 18v-6h6v6"/>
                  </svg>
                  <span>لا توجد طلبات رعاية بعد</span>
                  <p>ستظهر طلبات الرعاة هنا بعد إرسال نموذج تسجيل الرعاة</p>
                </div>
              ) : filteredSponsors.length === 0 ? (
                <div className={styles.emptyState}>
                  <span>لا توجد نتائج مطابقة</span>
                </div>
              ) : (
                <div className={styles.tableWrap}>
                  <table className={`${styles.table} ${styles.cardTable}`}>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>اسم الجهة</th>
                        <th>اسم المسؤول</th>
                        <th>البريد</th>
                        <th>رقم المسؤول</th>
                        <th>تاريخ التسجيل</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSponsors.map((r,i) => (
                        <tr key={r.id || `${r.contact_email}-${i}`}>
                          <td className={styles.num}>{i+1}</td>
                          <td className={styles.cellName}>
                            <div className={styles.nameCell}>
                              <div className={styles.avatar} style={{background:'var(--green-600)'}}>
                                {(r.organization_name||'؟')[0]}
                              </div>
                              <span className={styles.nameText}>{r.organization_name}</span>
                            </div>
                          </td>
                          <td data-label="اسم المسؤول">{r.contact_name}</td>
                          <td className={styles.mono} data-label="البريد">{r.contact_email}</td>
                          <td className={styles.mono} data-label="رقم المسؤول"><span dir="ltr">{r.contact_mobile}</span></td>
                          <td className={styles.dateCell} data-label="تاريخ التسجيل">{fmtDate(r.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
        {isSupabaseActive && ['submissions', 'qualified', 'consents'].includes(activeTab) && (
          <SubmissionsTab token={auth.session?.access_token || ''} onLoaded={setSubmissionStats} onSessionExpired={sessionExpired} view={activeTab === 'submissions' ? 'all' : activeTab} />
        )}
        </main>
      </div>

      <footer className={styles.footer}>
        لوحة الإدارة · تَبصَّر {new Date().getFullYear()} · للاستخدام الداخلي فقط
      </footer>
    </div>
  )
}
