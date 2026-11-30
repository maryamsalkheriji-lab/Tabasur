import { useCallback, useEffect, useState } from 'react'
import { callSubmissions } from '../../lib/submissions'
import { toSafeHttpUrl } from '../../lib/security'
import { Icon, Spinner } from './ui'

const MESSAGES = {
  UNAUTHORIZED: 'انتهت الجلسة — سجّل الدخول مجددًا لمشاهدة الفيديو.',
  VIDEO_NOT_FOUND: 'الفيديو غير متاح الآن. قد يكون التحكيم مغلقًا أو أن العمل لم يعد ضمن المتأهلين — تواصل مع المنظّمين.',
  STORAGE_NOT_CONFIGURED: 'خدمة الفيديو غير جاهزة الآن — حاول بعد قليل.',
  JUDGE_VIDEO_NOT_MIGRATED: 'خدمة الفيديو غير جاهزة الآن — تواصل مع المنظّمين.',
  RATE_LIMITED: 'طلبات كثيرة خلال وقت قصير — انتظر دقيقة ثم حاول.',
  NETWORK: 'تعذّر الاتصال بالخادم — تحقق من الشبكة ثم حاول.',
}

/* فيديو العمل للمحكّم (أو للأدمن): ملف مرفوع يُشغَّل داخل الصفحة برابط مؤقت من الخادم، أو رابط Google Drive يُفتح في نافذة جديدة.
 * getToken يعيد توكن الطالب (توكن المحكّم أو جلسة الأدمن)؛ الخادم وقاعدة البيانات يقرران الصلاحية. */
export default function VideoPanel({ projectId, getToken }) {
  const [state, setState] = useState({ status: 'loading' })
  const [broken, setBroken] = useState(false)

  const load = useCallback(async () => {
    setState({ status: 'loading' }); setBroken(false)
    try {
      const token = await getToken()
      const data = await callSubmissions('judge_video', { projectId }, { token })
      const url = toSafeHttpUrl(data.url)
      if (!url) throw Object.assign(new Error('VIDEO_NOT_FOUND'), { code: 'VIDEO_NOT_FOUND' })
      setState({ status: 'ready', kind: data.kind, url, downloadUrl: toSafeHttpUrl(data.downloadUrl), mimeType: data.mimeType || '' })
    } catch (err) {
      setState({ status: 'error', message: MESSAGES[err?.code] || 'تعذّر تحميل الفيديو — حاول مرة أخرى.' })
    }
  }, [projectId, getToken])
  useEffect(() => { load() }, [load])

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
        <a className="jd-btn jd-btn-primary" href={state.url} target="_blank" rel="noopener noreferrer"><Icon name="external" size={16} />فتح الفيديو في Google Drive</a>
      </div>
    )
  }
  return (
    <div className="jd-video-wrap">
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <video className="jd-video" controls playsInline preload="metadata" src={state.url} onError={() => setBroken(true)} />
      {broken && <p className="jd-video-note" role="alert">تعذّر تشغيل الفيديو داخل الصفحة (قد لا يدعم المتصفح صيغته). افتحه في نافذة جديدة أو نزّله.</p>}
      <div className="jd-row jd-video-links">
        <a className="jd-link jd-small" href={state.url} target="_blank" rel="noopener noreferrer"><Icon name="external" size={13} />فتح في نافذة جديدة</a>
        {state.downloadUrl && <a className="jd-link jd-small" href={state.downloadUrl} rel="noopener noreferrer"><Icon name="arrowLeft" size={13} style={{ transform: 'rotate(-90deg)' }} />تنزيل الفيديو</a>}
      </div>
    </div>
  )
}
