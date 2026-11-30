import { useCallback, useEffect, useRef, useState } from 'react'
import { callSubmissions } from '../../lib/submissions'
import { toSafeHttpUrl } from '../../lib/security'
import { formatBytes } from '../../lib/remote-camp'
import { Icon, Spinner } from './ui'

const MESSAGES = {
  UNAUTHORIZED: 'انتهت الجلسة — سجّل الدخول مجددًا لمشاهدة الفيديو.',
  VIDEO_NOT_FOUND: 'الفيديو غير متاح الآن. قد يكون التحكيم مغلقًا أو أن العمل لم يعد ضمن المتأهلين — تواصل مع المنظّمين.',
  STORAGE_NOT_CONFIGURED: 'خدمة الفيديو غير جاهزة الآن — حاول بعد قليل.',
  JUDGE_VIDEO_NOT_MIGRATED: 'خدمة الفيديو غير جاهزة الآن — تواصل مع المنظّمين.',
  RATE_LIMITED: 'طلبات كثيرة خلال وقت قصير — انتظر دقيقة ثم حاول.',
  NETWORK: 'تعذّر الاتصال بالخادم — تحقق من الشبكة ثم حاول.',
}
const QUALITY_LABELS = { hd: 'واضحة 720p', light: 'خفيفة 480p', original: 'الأصلية' }
const HEAVY_BYTES = 150 * 1024 * 1024
const STALL_MS = 5000

/* الجودة التي يبدأ بها المشغّل: نسخة المشاهدة الواضحة، أو الخفيفة إن أبلغ المتصفح عن اتصال ضعيف، أو الأصل إن لم تُنتَج النسخ بعد */
function pickQuality(sources) {
  if (!sources.hd && !sources.light) return 'original'
  const c = typeof navigator !== 'undefined' ? navigator.connection : null
  const slow = Boolean(c && (c.saveData || (typeof c.downlink === 'number' && c.downlink > 0 && c.downlink < 3.5) || ['slow-2g', '2g', '3g'].includes(c.effectiveType)))
  if (slow && sources.light) return 'light'
  return sources.hd ? 'hd' : 'light'
}

/* فيديو العمل للمحكّم (أو للأدمن). الملف المرفوع يُشغَّل داخل الصفحة برابط مؤقت من الخادم: نسخة مشاهدة خفيفة تفتح فورًا
 * (720p أو 480p)، والملف الأصلي بجودته الكاملة متاح عند الطلب لأنه قد يبلغ مئات الميغابايت. رابط Google Drive يُفتح في نافذة جديدة.
 * getToken يعيد توكن الطالب (توكن المحكّم أو جلسة الأدمن)؛ الخادم وقاعدة البيانات يقرران الصلاحية. */
export default function VideoPanel({ projectId, getToken }) {
  const [state, setState] = useState({ status: 'loading' })
  const [quality, setQuality] = useState('original')
  const [broken, setBroken] = useState(false)
  const [stalled, setStalled] = useState(false)
  const videoRef = useRef(null)
  const resumeRef = useRef(null)   // { time, playing } عند تبديل الجودة: نكمل من الموضع نفسه
  const stallTimer = useRef(null)

  const load = useCallback(async () => {
    setState({ status: 'loading' }); setBroken(false); setStalled(false)
    try {
      const token = await getToken()
      const data = await callSubmissions('judge_video', { projectId }, { token })
      const url = toSafeHttpUrl(data.url)
      if (!url) throw Object.assign(new Error('VIDEO_NOT_FOUND'), { code: 'VIDEO_NOT_FOUND' })
      const sources = { hd: toSafeHttpUrl(data.previews?.hd?.url), light: toSafeHttpUrl(data.previews?.light?.url), original: url }
      setQuality(pickQuality(sources))
      setState({ status: 'ready', kind: data.kind, sources, downloadUrl: toSafeHttpUrl(data.downloadUrl), size: Number(data.size) || 0 })
    } catch (err) {
      setState({ status: 'error', message: MESSAGES[err?.code] || 'تعذّر تحميل الفيديو — حاول مرة أخرى.' })
    }
  }, [projectId, getToken])
  useEffect(() => { load() }, [load])
  useEffect(() => () => clearTimeout(stallTimer.current), [])

  function switchQuality(next) {
    if (next === quality) return
    const video = videoRef.current
    resumeRef.current = video ? { time: video.currentTime || 0, playing: !video.paused } : null
    clearTimeout(stallTimer.current)
    setBroken(false); setStalled(false); setQuality(next)
  }
  function onLoadedMetadata() {
    const resume = resumeRef.current
    const video = videoRef.current
    if (!resume || !video) return
    resumeRef.current = null
    try { if (resume.time > 0) video.currentTime = resume.time } catch { /* يبدأ من الأول */ }
    if (resume.playing) video.play().catch(() => {})
  }
  // توقّف طويل أثناء التحميل = الاتصال أضعف من الجودة المختارة: نقترح الأخف
  function onWaiting() { clearTimeout(stallTimer.current); stallTimer.current = setTimeout(() => setStalled(true), STALL_MS) }
  function onFlowing() { clearTimeout(stallTimer.current); setStalled(false) }

  if (state.status === 'loading') return <div className="jd-video-box"><Spinner label="جارٍ تجهيز الفيديو…" plain /></div>
  if (state.status === 'error') {
    return (
      <div className="jd-video-box jd-video-msg" role="alert">
        <p>{state.message}</p>
        <button type="button" className="jd-btn jd-btn-soft jd-btn-sm" onClick={load}><Icon name="refresh" size={14} />إعادة المحاولة</button>
      </div>
    )
  }
  if (state.kind === 'link') {
    return (
      <div className="jd-video-box jd-video-msg">
        <span className="jd-state-icon"><Icon name="link" size={26} /></span>
        <p>سلّم الفريق هذا العمل برابط Google Drive. يفتح الفيديو في نافذة جديدة، ثم عُد إلى هذه الصفحة للتقييم.</p>
        <a className="jd-btn jd-btn-primary" href={state.sources.original} target="_blank" rel="noopener noreferrer"><Icon name="external" size={16} />فتح الفيديو في Google Drive</a>
      </div>
    )
  }

  const { sources, size } = state
  const hasPreviews = Boolean(sources.hd || sources.light)
  const options = ['hd', 'light', 'original'].filter(key => sources[key])
  const lighter = quality === 'original' ? (sources.hd ? 'hd' : sources.light ? 'light' : null) : quality === 'hd' && sources.light ? 'light' : null
  return (
    <div className="jd-video-wrap">
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <video ref={videoRef} className="jd-video" controls playsInline preload={quality === 'original' ? 'metadata' : 'auto'} src={sources[quality]} data-quality={quality}
        onError={() => setBroken(true)} onLoadedMetadata={onLoadedMetadata} onWaiting={onWaiting} onPlaying={onFlowing} onCanPlay={onFlowing} onPause={onFlowing} />
      {hasPreviews && (
        <div className="jd-quality" role="group" aria-label="جودة المشاهدة">
          <span>الجودة</span>
          {options.map(key => (
            <button key={key} type="button" className={`jd-quality-btn ${quality === key ? 'is-on' : ''}`} aria-pressed={quality === key} onClick={() => switchQuality(key)}>
              {QUALITY_LABELS[key]}{key === 'original' && size > 0 ? ` (${formatBytes(size, 'ar')})` : ''}
            </button>
          ))}
        </div>
      )}
      {stalled && lighter && (
        <p className="jd-video-note" role="status">الفيديو يتقطّع على اتصالك الحالي. <button type="button" className="jd-link" onClick={() => switchQuality(lighter)}>التبديل إلى «{QUALITY_LABELS[lighter]}»</button></p>
      )}
      {!hasPreviews && size > HEAVY_BYTES && <p className="jd-video-note">هذا الملف الأصلي كبير ({formatBytes(size, 'ar')})، وقد يتأخر تشغيله على اتصال ضعيف. نسخة المشاهدة الخفيفة قيد التجهيز.</p>}
      {hasPreviews && quality === 'original' && <p className="jd-video-note">الملف الأصلي كبير وقد يتأخر تشغيله. نسختا المشاهدة مضغوطتان لتفتحا فورًا.</p>}
      {broken && <p className="jd-video-note" role="alert">تعذّر تشغيل الفيديو داخل الصفحة (قد لا يدعم المتصفح صيغته). {lighter ? 'اختر جودة أخرى، أو ' : ''}افتحه في نافذة جديدة أو نزّله.</p>}
      <div className="jd-row jd-video-links">
        <a className="jd-link jd-small" href={sources[quality]} target="_blank" rel="noopener noreferrer"><Icon name="external" size={13} />فتح في نافذة جديدة</a>
        {state.downloadUrl && <a className="jd-link jd-small" href={state.downloadUrl} rel="noopener noreferrer"><Icon name="arrowLeft" size={13} style={{ transform: 'rotate(-90deg)' }} />تنزيل الملف الأصلي</a>}
      </div>
    </div>
  )
}
