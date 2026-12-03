import { Link } from 'react-router-dom'
import { useLanguage } from '../lib/language'
import BgParticles from '../components/BgParticles'
import LanguageToggle from '../components/LanguageToggle'
import { useRegisterAnimations } from '../lib/animations'
import styles from './Register.module.css'

// التسجيل في المعسكر مغلق منذ 2026-12-03 (حضوري وأونلاين). الصفحة تبقى على /register
// حتى لا تنكسر الروابط القديمة، وتعرض أن التسجيل مغلق بدل النموذج.
// قاعدة البيانات لا تقبل إضافات جديدة: supabase/registration-closed-2026-12-03.sql
export default function Register() {
  useRegisterAnimations()
  const { t, lang } = useLanguage()
  const r = t.register

  return (
    <div className={`${styles.page} ${styles.participantPage}`}>
      <BgParticles />
      <nav className={styles.nav}>
        <Link className={styles.brand} to="/tabsur">
          <span className={styles.brandMark}><img src="/assets/tabsur-mark.png" alt="" /></span>
          <span className={styles.brandWord}>
            <span className={styles.ar}>{r.brandBig}</span>
            <span className={styles.en}>{r.brandSmall}</span>
          </span>
        </Link>
        <div className={styles.navActions}>
          <LanguageToggle />
          <Link className={styles.navBack} to="/tabsur">
            <span>{r.back}</span>
            <span className={styles.arrow}>{lang === 'en' ? '←' : '→'}</span>
          </Link>
        </div>
      </nav>

      <div className="proportion-strip" aria-hidden="true" style={{ height:'6px' }}>
        <span className="g" /><span className="c" /><span className="m" />
      </div>

      <main className={`${styles.shell} ${styles.closedShell}`}>
        <section className={`${styles.card} ${styles.closedCard} fade-up`}>
          <div className={styles.success}>
            <div className={`${styles.successIcon} ${styles.closedIcon}`} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="11" width="16" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
            </div>
            <div className={styles.introEyebrow}>{r.eyebrow}</div>
            <h1 className={styles.successTitle}>{r.title}</h1>
            <p className={styles.successMsg}>{r.text}</p>
            <p className={styles.closedNote}>{r.registeredNote}</p>
            <div className={styles.successActions}>
              <Link className="btn btn-primary" to="/tabsur">
                <span>{r.home}</span>
                <span className="arrow">→</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        {r.footer}
      </footer>
    </div>
  )
}
