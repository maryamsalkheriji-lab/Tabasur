// Tabsur film judging in a real browser against a local Vite server, with Supabase (auth, REST, judge-login) and
// /api/submissions mocked in memory, so nothing reaches an external service. One event holds both tracks. Covers the
// judge's journey: one code → two track boxes → the works of a track with member names → watch the video first → six
// criteria with the five-level scale → finish; a work handed in as a Google Drive link; re-watching; a video the browser
// cannot play; the old per-track links; the landing page colours on a phone; the public results per track; and the admin
// side: works and likes grouped by track (the top of each track takes the full 20) and live results per track.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright-core')
const { TABSUR_CRITERIA, TABSUR_SCORE_LABELS, TABSUR_LEVELS } = await import('../../src/judging/lib.js')

const port = Number(process.env.JUDGE_TEST_PORT || 5179)
const base = `http://127.0.0.1:${port}`
const shots = process.env.JUDGE_SCREENSHOTS
if (shots) await mkdir(shots, { recursive: true })
const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: new URL('../../', import.meta.url).pathname, env: { ...process.env, VERCEL_ENV: '' }, stdio: ['ignore', 'pipe', 'pipe'] })
let viteLog = ''
vite.stdout.on('data', chunk => { viteLog += chunk }); vite.stderr.on('data', chunk => { viteLog += chunk })
for (const deadline = Date.now() + 60000; Date.now() < deadline;) {
  try { if ((await fetch(`${base}/judge`)).ok) break } catch { /* not yet */ }
  await new Promise(resolve => setTimeout(resolve, 400))
}
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE } : {}) })

const uuid = n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const jwt = payload => [Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'), Buffer.from(JSON.stringify(payload)).toString('base64url'), 'test-signature'].join('.')
const expiresAt = Math.floor(Date.now() / 1000) + 3600
const EVENT = { id: uuid(1), slug: 'tabsur', name: 'معسكر تَبصَّر', description: 'تحكيم أفلام الفرق المتأهلة في المسارين: الحضوري وعن بُعد.', judging_open: true, results_published: false, reveal_step: 0, winners_count: 3, tabsur_track: 'all', vote_weight: 20, created_at: '2026-11-30T10:00:00.000Z' }
const HACKATHON = { id: uuid(2), slug: 'ai-hackathon', name: 'هاكاثون', description: null, judging_open: false, results_published: false, reveal_step: 0, winners_count: 3, tabsur_track: null, vote_weight: 0, created_at: '2026-10-01T10:00:00.000Z' }
const JUDGE = { id: uuid(50), name: 'د. منى' }
const judgeToken = jwt({ role: 'authenticated', judge_id: JUDGE.id, event_id: EVENT.id, exp: expiresAt })
const adminUser = { id: uuid(60), email: 'judging-test@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: {}, app_metadata: {}, created_at: '2026-11-01T00:00:00.000Z' }
const adminToken = jwt({ sub: adminUser.id, exp: expiresAt, role: 'authenticated' })
const DRIVE_LINK = 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view?usp=sharing'
const criteria = TABSUR_CRITERIA.map((c, i) => ({ id: uuid(100 + i), event_id: EVENT.id, name: c.name, description: c.description, weight: c.weight, sort_order: i + 1 }))
const project = (n, team_name, title, track, team_size, category, extra = {}) => ({ id: uuid(200 + n), event_id: EVENT.id, team_id: uuid(300 + n), team_name, title, track, team_size, category, stage: 'complete', eligible: true, sort_order: n, description: null, demo_url: null, deck_path: null, ai_analysis: null, ...extra })
const MEMBERS = { [uuid(201)]: ['سارة محمد الحربي', 'Hadeel Mohammed', 'نورة سعد الجهني'], [uuid(202)]: ['ريم فهد القحطاني'], [uuid(203)]: ['محمد عبدالله الخيبري', 'عبدالله خالد العمري'], [uuid(204)]: ['تالة محمد الدويدري', 'منى أحمد'] }

function makeState() {
  return {
    // مساران في فعالية واحدة: عملان عن بُعد (أحدهما رابط Drive) وعمل حضوري، وعمل أُلغي تأهّله
    projects: [project(1, 'عدسة المدينة', 'أسواق المدينة', 'جودة الحياة', 3, 'online'), project(2, 'نبض الحرم', 'حكاية الطريق', 'الهوية والسردية', 1, 'online'), project(3, 'فريق أُلغي تأهّله', 'محاولة', 'جودة الحياة', 2, 'online', { eligible: false }), project(4, 'مدار', 'درب النخيل', 'الوجهة وتجربة الزائر', 2, 'inperson')],
    scores: [], votes: {}, videoRequests: [], videoMode: 'ok', posts: [], synced: 0,
  }
}

// فيديو WebM حقيقي صغير يسجّله المتصفح نفسه (Chromium في الاختبار لا يشغّل H.264)، حتى نتحقق من التشغيل داخل الصفحة
async function recordWebm() {
  const page = await browser.newPage()
  await page.goto(`${base}/judge`)
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 180
    const ctx = canvas.getContext('2d')
    const recorder = new MediaRecorder(canvas.captureStream(15), { mimeType: 'video/webm' })
    const chunks = []
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
    const done = new Promise(resolve => { recorder.onstop = resolve })
    recorder.start()
    for (let i = 0; i < 12; i += 1) { ctx.fillStyle = `hsl(${i * 30} 70% 45%)`; ctx.fillRect(0, 0, 320, 180); await new Promise(r => setTimeout(r, 60)) }
    recorder.stop(); await done
    return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()))
  })
  await page.close()
  assert.ok(bytes.length > 200, 'recorded a real WebM')
  return Buffer.from(bytes)
}

async function open(width, state, path) {
  const page = await browser.newPage({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' })
  await page.bringToFront()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error' && !/status of 4\d\d|net::ERR_FAILED|WebSocket|DEMUXER|PIPELINE|MEDIA_ELEMENT/.test(message.text())) errors.push(message.text()) })
  await page.route('**/*', route => {
    const request = route.request(), url = new URL(request.url())
    const fulfill = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'content-range': '0-0/*' }, body: JSON.stringify(data) })
    const single = () => /vnd\.pgrst\.object/.test(request.headers().accept || '')
    const eqOf = key => (url.searchParams.get(key) || '').replace(/^eq\./, '')
    if (url.pathname === '/__supabase/functions/v1/judge-login') {
      const body = request.postDataJSON()
      return body.code === 'ABCD-EFGH' && body.slug === EVENT.slug ? fulfill({ token: judgeToken, judge: JUDGE, event_id: EVENT.id }) : fulfill({ error: 'invalid_code' }, 401)
    }
    if (url.hostname.endsWith('.supabase.co')) {
      if (url.pathname === '/auth/v1/token') return fulfill({ access_token: adminToken, refresh_token: 'test-only-refresh', expires_in: 3600, expires_at: expiresAt, token_type: 'bearer', user: adminUser })
      if (url.pathname === '/auth/v1/user') return fulfill(adminUser)
      const table = url.pathname.replace('/rest/v1/', '')
      const isAdmin = request.headers().authorization === `Bearer ${adminToken}`
      if (request.method() === 'GET') {
        if (table === 'jd_events') { const list = [EVENT, HACKATHON].filter(e => (!eqOf('slug') || e.slug === eqOf('slug')) && (!eqOf('id') || e.id === eqOf('id'))); return fulfill(single() ? list[0] || null : list) }
        if (table === 'jd_admins') return fulfill(single() ? { user_id: adminUser.id } : [{ user_id: adminUser.id }])
        if (table === 'jd_criteria') return fulfill(eqOf('event_id') === EVENT.id ? criteria.map(c => (isAdmin ? c : { ...c, weight: undefined })) : [])
        if (table === 'jd_projects') {
          // قبل تشغيل ملف SQL لا يوجد العمود team_id: قاعدة البيانات ترفض الطلب الذي يسمّيه
          if (state.beforeMigration && /team_id|category/.test(url.searchParams.get('select') || '')) return fulfill({ code: '42703', message: 'column jd_projects.team_id does not exist', details: null, hint: null }, 400)
          return fulfill(eqOf('event_id') === EVENT.id ? state.projects.map(p => (state.beforeMigration ? { ...p, team_id: undefined, category: undefined } : p)) : [])
        }
        if (table === 'jd_scores') return fulfill(state.scores)
        if (table === 'jd_project_votes') return fulfill(isAdmin ? Object.entries(state.votes).map(([project_id, votes]) => ({ project_id, votes })) : [])
        if (table === 'jd_judges' || table === 'jd_rsvps') return fulfill([])
        return fulfill([])
      }
      if (request.method() === 'POST') {
        const body = request.postDataJSON()
        state.posts.push({ table, body })
        if (table === 'jd_scores') {
          const saved = { id: uuid(900 + state.scores.length), updated_at: new Date().toISOString(), ...body }
          state.scores = [...state.scores.filter(s => !(s.project_id === body.project_id && s.criterion_id === body.criterion_id)), saved]
          return fulfill(saved, 201)
        }
        if (table === 'jd_project_votes') { for (const row of body) state.votes[row.project_id] = row.votes; return fulfill(null, 201) }
        if (table === 'rpc/jd_import_tabsur_qualified') { state.synced += 1; return fulfill([{ added: 0, enabled: 0, disabled: 0, total: 3 }]) }
        if (table === 'rpc/jd_project_members') {
          if (state.beforeMigration) return fulfill({ code: 'PGRST202', message: 'Could not find the function public.jd_project_members' }, 404)
          state.memberRequests = (state.memberRequests || 0) + 1
          return fulfill(state.projects.map(p => ({ project_id: p.id, members: MEMBERS[p.id] })))
        }
        if (table === 'rpc/jd_results') {
          // كما تحسبها قاعدة البيانات: الحكّام من 100 × 80% + (الإعجابات ÷ أعلى إعجابات المسار) × 20، والترتيب داخل المسار
          const eligible = state.projects.filter(p => p.eligible)
          const maxOf = category => Math.max(0, ...eligible.filter(p => p.category === category).map(p => state.votes[p.id] || 0))
          const judges = { [state.projects[0].id]: 80, [state.projects[1].id]: 91, [state.projects[3].id]: 70 }
          const rows = eligible.map(p => {
            const per_criterion = Object.fromEntries(criteria.map(c => [c.name, c.weight * judges[p.id] / 100]))
            const max = maxOf(p.category)
            return { project_id: p.id, category: p.category, team_name: p.team_name, title: p.title, stage: 'complete', judges_count: 2, per_criterion, final_score: judges[p.id] * 0.8 + (max ? (state.votes[p.id] || 0) / max * 20 : 0) }
          })
          for (const category of ['inperson', 'online']) rows.filter(r => r.category === category).sort((a, b) => b.final_score - a.final_score).forEach((r, i) => { r.rank = i + 1 })
          return fulfill(rows.map(({ category, ...row }) => row))
        }
      }
      return route.abort()
    }
    if (url.pathname === '/api/submissions') {
      const body = request.postDataJSON()
      state.videoRequests.push({ ...body, authorization: request.headers().authorization })
      if (body.action !== 'judge_video') return fulfill({ ok: false, code: 'UNKNOWN_ACTION' }, 400)
      if (![`Bearer ${judgeToken}`, `Bearer ${adminToken}`].includes(request.headers().authorization)) return fulfill({ ok: false, code: 'UNAUTHORIZED' }, 401)
      if (state.videoMode === 'missing') return fulfill({ ok: false, code: 'VIDEO_NOT_FOUND' }, 404)
      if (body.projectId === state.projects[1].id) return fulfill({ ok: true, kind: 'link', url: DRIVE_LINK, title: 'حكاية الطريق' })
      // الوضع العادي: نسختا مشاهدة خفيفتان بجانب الأصل الكبير. «original»: لم تُنتَج النسخ بعد. «broken»: ملف لا يشغّله المتصفح.
      const file = state.videoMode === 'broken' ? '/__mock-video-broken.webm' : '/__mock-video.webm'
      const previews = state.videoMode === 'ok' ? { hd: { url: `${base}/__mock-video.webm?q=720`, size: 58 * 1048576, height: 720 }, light: { url: `${base}/__mock-video.webm?q=480`, size: 22 * 1048576, height: 480 } } : {}
      return fulfill({ ok: true, kind: 'file', url: `${base}${file}?original`, downloadUrl: `${base}${file}?download=1`, mimeType: 'video/webm', expiresIn: 21600, title: 'أسواق المدينة', size: 889 * 1048576, previews })
    }
    if (url.pathname === '/__mock-video.webm') return route.fulfill({ status: 200, contentType: 'video/webm', headers: { 'accept-ranges': 'bytes' }, body: state.webm })
    if (url.pathname === '/__mock-video-broken.webm') return route.fulfill({ status: 200, contentType: 'video/webm', body: Buffer.from('this is not a video') })
    if (!['GET', 'HEAD'].includes(request.method())) return route.abort()
    if (![new URL(base).hostname, 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname)) return route.abort()
    return route.continue()
  })
  await page.goto(`${base}${path}`)
  return { page, errors }
}
const noOverflow = async (page, label) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `horizontal overflow: ${label}`)
const text = locator => locator.innerText()

try {
  assert.ok(viteLog.includes('ready') || viteLog.includes('Local'), `vite did not start:\n${viteLog}`)
  const webm = await recordWebm()

  // ─── 1) رحلة المحكّم كاملة (سطح مكتب) ───
  {
    const state = { ...makeState(), webm }
    // رابط المسار القديم يفتح الفعالية الواحدة ويحتفظ بالرمز
    const { page, errors } = await open(1280, state, '/judge/tabsur-inperson?code=ABCD-EFGH')
    await page.waitForURL(`${base}/judge/tabsur?code=ABCD-EFGH`)
    await page.locator('#judge-code').fill('abcdefgh')
    await page.getByRole('button', { name: 'دخول' }).click()
    // رمز واحد، ومربّعان: المسار الحضوري والمسار عن بُعد
    await page.locator('#jd-tracks').waitFor()
    const home = await text(page.locator('main, #root').first())
    assert.match(home, /مرحبًا، د\. منى/)
    assert.ok(!/مشاريع|المشاريع/.test(home), 'a film event speaks of works, not projects')
    assert.equal(await page.locator('.jd-track').count(), 2)
    assert.match(await text(page.locator('#jd-track-inperson')), /المسار الحضوري[\s\S]*عدد الأعمال: 1[\s\S]*بدء التقييم/)
    assert.match(await text(page.locator('#jd-track-online')), /المسار عن بُعد[\s\S]*عدد الأعمال: 2[\s\S]*بدء التقييم/)
    assert.equal(await page.locator('.jd-plist').count(), 0, 'works appear after a track is chosen')
    if (shots) await page.screenshot({ path: `${shots}/judge-tracks-1280.png`, fullPage: true })
    await page.locator('#jd-track-inperson').click()
    await page.locator('.jd-plist').waitFor()
    assert.deepEqual(await page.locator('.jd-plist .jd-pcard b').allInnerTexts(), ['مدار'])
    assert.match(await text(page.locator('.jd-plist .jd-pcard').first()), /درب النخيل · المسار: الوجهة وتجربة الزائر · عضوان[\s\S]*الأعضاء: تالة محمد الدويدري، منى أحمد/)
    await page.locator('#jd-track-back').click()
    await page.locator('#jd-tracks').waitFor()
    await page.locator('#jd-track-online').click()
    await page.locator('.jd-plist').waitFor()
    const list = await text(page.locator('main, #root').first())
    assert.match(list, /معسكر تَبصَّر · المسار عن بُعد/)
    assert.match(list, /الأعمال المكتملة/)
    const cards = page.locator('.jd-plist .jd-pcard')
    assert.equal(await cards.count(), 2, 'only the works of this track; a team that is no longer qualified is not listed')
    assert.match(await text(cards.nth(0)), /عدسة المدينة[\s\S]*أسواق المدينة · المسار: جودة الحياة · 3 أعضاء[\s\S]*الأعضاء: سارة محمد الحربي، Hadeel Mohammed، نورة سعد الجهني/)
    assert.ok(!/%|20|15|وزن/.test(await text(page.locator('.jd-plist'))), 'no weights on the judge list')
    if (shots) await page.screenshot({ path: `${shots}/judge-list-1280.png`, fullPage: true })

    // المشاهدة أولًا
    await cards.nth(0).click()
    await page.locator('#jd-watch').waitFor()
    const watch = await text(page.locator('#jd-watch'))
    assert.match(watch, /الخطوة 1 من 2 · المشاهدة/)
    assert.match(watch, /أسواق المدينة[\s\S]*عدسة المدينة · المسار: جودة الحياة · 3 أعضاء[\s\S]*الأعضاء: سارة محمد الحربي، Hadeel Mohammed، نورة سعد الجهني/)
    assert.match(watch, /لا يُحكم على طول العمل أو نوعه/)
    assert.deepEqual(await page.locator('.jd-watch-criteria li').allInnerTexts(), TABSUR_CRITERIA.map(c => c.name))
    assert.equal(await page.locator('.jd-question').count(), 0, 'criteria come after the video')
    const player = page.locator('video.jd-video')
    await player.waitFor()
    // يبدأ بنسخة المشاهدة الخفيفة لا بالأصل الكبير، مع اختيار الجودة
    assert.equal(await player.getAttribute('src'), `${base}/__mock-video.webm?q=720`)
    assert.equal(await player.getAttribute('preload'), 'auto')
    await page.waitForFunction(() => document.querySelector('video.jd-video').readyState >= 1, null, { timeout: 15000 })
    assert.equal(await page.locator('.jd-video-note').count(), 0, 'the video loaded, no fallback note')
    assert.deepEqual(await page.locator('.jd-quality-btn').allInnerTexts(), ['واضحة 720p', 'خفيفة 480p', 'الأصلية (٨٨٩ ميغابايت)'])
    assert.equal(await page.locator('.jd-quality-btn.is-on').innerText(), 'واضحة 720p')
    await page.getByRole('button', { name: 'خفيفة 480p' }).click()
    assert.equal(await player.getAttribute('src'), `${base}/__mock-video.webm?q=480`)
    await page.getByRole('button', { name: /^الأصلية/ }).click()
    assert.deepEqual([await player.getAttribute('src'), await player.getAttribute('preload')], [`${base}/__mock-video.webm?original`, 'metadata'])
    assert.match(await text(page.locator('.jd-video-note')), /الملف الأصلي كبير/)
    assert.equal(await page.getByRole('link', { name: 'تنزيل الملف الأصلي' }).getAttribute('href'), `${base}/__mock-video.webm?download=1`)
    await page.getByRole('button', { name: 'واضحة 720p' }).click()
    assert.deepEqual(state.videoRequests.at(-1), { action: 'judge_video', projectId: state.projects[0].id, authorization: `Bearer ${judgeToken}` })
    await noOverflow(page, 'watch 1280')
    if (shots) await page.screenshot({ path: `${shots}/judge-watch-1280.png`, fullPage: true })

    // ثم المعايير الستة، معيار في كل شاشة، بالمقياس الخماسي
    await page.locator('#jd-start-scoring').click()
    const picks = [5, 4, 5, 3, 4, 2]
    for (let i = 0; i < criteria.length; i += 1) {
      const card = page.locator('.jd-question')
      await card.locator('h1', { hasText: criteria[i].name }).waitFor()
      const body = await text(card)
      assert.match(body, new RegExp(`المعيار ${i + 1} من 6`))
      assert.ok(body.includes(criteria[i].description), 'the criterion description is shown')
      if (i === 0) assert.match(body, /اختر المستوى الذي يصف هذا العمل/)
      assert.ok(!/%/.test(body) && !new RegExp(`\\b${criteria[i].weight}\\b`).test(body.replace(/من 6/, '')), 'no weight on the criterion screen')
      const levels = card.locator('.jd-lvl')
      assert.equal(await levels.count(), 5)
      for (let v = 1; v <= 5; v += 1) {
        const level = await text(levels.nth(v - 1))
        assert.ok(level.includes(`${v} · ${TABSUR_SCORE_LABELS[v]}`) && level.includes(TABSUR_LEVELS[v]), `level ${v} label and description: ${level}`)
      }
      if (i === 0 && shots) await page.screenshot({ path: `${shots}/judge-criterion-1280.png`, fullPage: true })
      await levels.nth(picks[i] - 1).click()
      await page.locator('.jd-save-state.ok').waitFor()
      assert.equal(await levels.nth(picks[i] - 1).getAttribute('aria-checked'), 'true')
      await page.getByRole('button', { name: i === criteria.length - 1 ? 'إنهاء التقييم' : 'التالي' }).click()
    }
    await page.locator('.jd-complete').waitFor()
    assert.match(await text(page.locator('.jd-complete')), /اكتمل تقييمك لفريق «عدسة المدينة»/)
    assert.deepEqual(state.scores.map(s => [s.judge_id, s.project_id, s.criterion_id, s.score]), criteria.map((c, i) => [JUDGE.id, state.projects[0].id, c.id, picks[i]]))
    await page.getByRole('link', { name: /العودة إلى الأعمال الآن/ }).click()
    await page.locator('.jd-plist').waitFor()
    assert.equal(await cards.count(), 2, 'back in the same track after finishing a work')
    assert.match(await text(cards.nth(0)), /مكتمل[\s\S]*مراجعة/)

    // عمل مسلَّم برابط Google Drive: زر يفتحه في نافذة جديدة
    await cards.nth(1).click()
    await page.locator('#jd-watch').waitFor()
    const drive = page.getByRole('link', { name: /فتح الفيديو في Google Drive/ })
    await drive.waitFor()
    assert.deepEqual([await drive.getAttribute('href'), await drive.getAttribute('target'), await drive.getAttribute('rel')], [DRIVE_LINK, '_blank', 'noopener noreferrer'])
    assert.equal(await page.locator('video').count(), 0)
    if (shots) await page.screenshot({ path: `${shots}/judge-watch-drive-1280.png`, fullPage: true })

    // العودة إلى عمل مقيَّم تبدأ من المعايير، وإعادة المشاهدة متاحة
    await page.goto(`${base}/judge/${EVENT.slug}/judge/${state.projects[0].id}`)
    await page.locator('.jd-question').waitFor()
    assert.match(await text(page.locator('.jd-stepper')), /الخطوة 2 من 2 · 6\/6 معايير/)
    assert.match(await text(page.locator('.jd-project-head')), /الأعضاء: سارة محمد الحربي، Hadeel Mohammed، نورة سعد الجهني/)
    state.videoMode = 'broken'
    await page.locator('#jd-rewatch').click()
    await page.locator('#jd-watch').waitFor()
    assert.match(await text(page.locator('#jd-start-scoring')), /متابعة التقييم/)
    await page.locator('.jd-video-note[role="alert"]').waitFor({ timeout: 15000 })
    assert.match(await text(page.locator('.jd-video-note[role="alert"]')), /تعذّر تشغيل الفيديو داخل الصفحة/)
    assert.equal(await page.getByRole('link', { name: 'تنزيل الملف الأصلي' }).getAttribute('href'), `${base}/__mock-video-broken.webm?download=1`)
    // قبل إنتاج نسخ المشاهدة: يشتغل الأصل مع تنبيه بحجمه، بلا أزرار جودة
    state.videoMode = 'original'
    await page.reload()
    await page.locator('#jd-rewatch').click()
    await page.locator('video.jd-video').waitFor()
    assert.equal(await page.locator('video.jd-video').getAttribute('src'), `${base}/__mock-video.webm?original`)
    assert.equal(await page.locator('.jd-quality').count(), 0)
    assert.match(await text(page.locator('.jd-video-note')), /هذا الملف الأصلي كبير \(٨٨٩ ميغابايت\)[\s\S]*قيد التجهيز/)
    // فيديو غير متاح: رسالة واضحة وزر إعادة المحاولة
    state.videoMode = 'missing'
    await page.reload()
    await page.locator('#jd-rewatch').click()
    await page.locator('.jd-video-msg[role="alert"]').waitFor()
    assert.match(await text(page.locator('.jd-video-msg')), /الفيديو غير متاح الآن/)
    state.videoMode = 'ok'
    await page.getByRole('button', { name: 'إعادة المحاولة' }).click()
    await page.locator('video.jd-video').waitFor()
    // بعد إكمال مسار: المربّع يعرض التقدّم، ورسالة تذكّر بالمسار الآخر
    await page.goto(`${base}/judge/${EVENT.slug}/judge`)
    await page.locator('#jd-track-back').click()
    assert.match(await text(page.locator('#jd-track-online')), /اكتمل تقييمه\s*1 من 2[\s\S]*متابعة التقييم/)
    assert.deepEqual(errors, [], errors.join('\n'))
    await page.close()
    console.log('PASS judge: one code, two track boxes, works with member names, video first, six criteria with the five-level scale saved, Drive link, re-watch, unplayable and missing video, old track link')
  }

  // ─── 2) المحكّم على الجوال: لا تمرير أفقي ───
  {
    const state = { ...makeState(), webm }
    const { page, errors } = await open(390, state, `/judge/${EVENT.slug}`)
    await page.locator('#judge-code').fill('ABCD-EFGH')
    await page.getByRole('button', { name: 'دخول' }).click()
    await page.locator('#jd-tracks').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await noOverflow(page, 'tracks 390')
    const boxes = await page.locator('.jd-track').evaluateAll(list => list.map(el => el.getBoundingClientRect()).map(r => [Math.round(r.left), Math.round(r.width)]))
    assert.ok(boxes[0][0] === boxes[1][0] && boxes[0][1] > 300, `the two boxes stack full-width on a phone: ${JSON.stringify(boxes)}`)
    if (shots) await page.screenshot({ path: `${shots}/judge-tracks-390.png`, fullPage: true })
    await page.locator('#jd-track-online').click()
    await page.locator('.jd-plist').waitFor()
    await noOverflow(page, 'list 390')
    if (shots) await page.screenshot({ path: `${shots}/judge-list-390.png`, fullPage: true })
    await page.locator('.jd-plist .jd-pcard').first().click()
    await page.locator('video.jd-video').waitFor()
    await noOverflow(page, 'watch 390')
    if (shots) await page.screenshot({ path: `${shots}/judge-watch-390.png`, fullPage: true })
    await page.locator('#jd-start-scoring').click()
    await page.locator('.jd-question').waitFor()
    await noOverflow(page, 'criterion 390')
    if (shots) await page.screenshot({ path: `${shots}/judge-criterion-390.png`, fullPage: true })
    assert.deepEqual(errors, [], errors.join('\n'))
    await page.close()
    console.log('PASS judge on a phone: track boxes, list, watch and criterion screens without horizontal overflow')
  }

  // ─── 2ب) قبل تشغيل ملف SQL (لا عمود team_id): لوحة المحكّم تعمل كما كانت، بلا شاشة فيديو ───
  {
    const state = { ...makeState(), webm, beforeMigration: true }
    const { page, errors } = await open(1280, state, `/judge/${EVENT.slug}`)
    await page.locator('#judge-code').fill('ABCD-EFGH')
    await page.getByRole('button', { name: 'دخول' }).click()
    await page.locator('.jd-plist').waitFor()
    assert.equal(await page.locator('#jd-tracks').count(), 0, 'no track boxes without the category column')
    assert.equal(await page.locator('.jd-plist .jd-pcard').count(), 3)
    assert.equal(await page.locator('.jd-pcard-members').count(), 0)
    await page.locator('.jd-plist .jd-pcard').first().click()
    await page.locator('.jd-question').waitFor()
    assert.equal(await page.locator('#jd-watch').count(), 0)
    assert.equal(await page.locator('#jd-rewatch').count(), 0)
    assert.equal(state.videoRequests.length, 0)
    assert.deepEqual(errors, [], errors.join('\n'))
    await page.close()
    console.log('PASS before the SQL file runs: the judge panel still loads and scores, without the video step')
  }

  // ─── 3) لوحة أدمن التحكيم: الأعمال، تصويت الجمهور، والنتائج الحية ───
  {
    const state = { ...makeState(), webm }
    const { page, errors } = await open(1280, state, '/judge/admin')
    await page.addInitScript(([key, id]) => { try { localStorage.setItem(key, id) } catch { /* ignore */ } }, ['jd_admin_event', EVENT.id])
    await page.locator('input[type="email"]').fill(adminUser.email)
    await page.locator('input[type="password"]').fill('test-only-not-a-real-password')
    await page.getByRole('button', { name: 'دخول', exact: true }).click()
    await page.locator('#jd-event-select').waitFor()
    await page.locator('#jd-event-select').selectOption(EVENT.id)
    const tab = name => page.getByRole('tab', { name, exact: true })
    await tab('الأعمال').waitFor()
    assert.equal(await tab('تصويت الجمهور').count(), 1)
    assert.match(await text(page.locator('.jd-grid')), /المساران: الحضوري وعن بُعد[\s\S]*تصويت الجمهور 20%/)
    // معايير الفعالية هي معايير تَبصَّر
    assert.match(await text(page.locator('.jd-panel', { hasText: 'معايير التقييم' })), /الأوزان: 20، 20، 20، 15، 15، 10[\s\S]*80% من النهائية[\s\S]*معايير تَبصَّر مفعّلة/)

    await tab('الأعمال').click()
    await page.locator('#jd-sync-qualified').waitFor()
    assert.equal(await page.locator('article.jd-card').count(), 4)
    assert.match(await text(page.locator('#jd-works-inperson')), /المسار الحضوري[\s\S]*عدد الأعمال: 1 · المؤهل منها 1[\s\S]*مدار[\s\S]*الأعضاء: تالة محمد الدويدري، منى أحمد/)
    assert.match(await text(page.locator('#jd-works-online')), /المسار عن بُعد[\s\S]*عدد الأعمال: 3 · المؤهل منها 2/)
    assert.match(await text(page.locator('#jd-works-online article.jd-card').nth(2)), /أُلغي تأهّله[\s\S]*مخفي عن المحكّمين/)
    assert.equal(await page.getByRole('button', { name: 'تعديل' }).count(), 0, 'works follow the Tabsur admin; no manual edit')
    await page.locator('#jd-sync-qualified').click()
    await page.getByText('المتأهلون في التحكيم الآن: 3').waitFor()
    assert.equal(state.synced, 1)
    await page.evaluate(() => { window.__opened = []; window.open = (...args) => { window.__opened.push(args); return null } })
    await page.locator('#jd-works-online article.jd-card').first().getByRole('button', { name: 'مشاهدة الفيديو' }).click()
    await page.waitForFunction(() => window.__opened.length === 1)
    assert.deepEqual(await page.evaluate(() => window.__opened[0]), [`${base}/__mock-video.webm?q=720`, '_blank', 'noopener,noreferrer'], 'the admin opens the light copy too')
    assert.equal(state.videoRequests.at(-1).authorization, `Bearer ${adminToken}`)
    if (shots) await page.screenshot({ path: `${shots}/admin-works-1280.png`, fullPage: true })

    // تصويت الجمهور: الأعلى يأخذ 20 والبقية بنسبتها
    await tab('تصويت الجمهور').click()
    await page.locator('#jd-votes table').first().waitFor()
    assert.equal(await page.locator('#jd-votes tbody tr').count(), 3, 'only works still in the judging')
    assert.match(await text(page.locator('#jd-votes')), /لم تُدخل إعجابات بعد/)
    const likes = n => page.locator('#jd-votes-online tbody tr').nth(n).locator('input')
    const points = n => text(page.locator('#jd-votes-online tbody tr').nth(n).locator('td').last())
    const inpersonLikes = page.locator('#jd-votes-inperson tbody tr input'), inpersonPoints = () => text(page.locator('#jd-votes-inperson tbody tr td').last())
    await likes(0).fill('٤٠٠'); await likes(1).fill('100')
    assert.deepEqual([await points(0), await points(1)], ['20.0', '5.0'])
    // كل مسار يُحسب وحده: الأعلى في الحضوري يأخذ 20 كاملة ولو كانت إعجاباته أقل من أعمال المسار الآخر
    await inpersonLikes.fill('30')
    assert.deepEqual([await inpersonPoints(), await points(0), await points(1)], ['20.0', '20.0', '5.0'])
    assert.match(await text(page.locator('#jd-votes-inperson')), /أعلى إعجابات المسار: 30/)
    await likes(1).fill('12.5')
    assert.equal(await page.locator('#jd-save-votes').isDisabled(), true, 'a fraction is refused')
    await likes(1).fill('100')
    if (shots) await page.screenshot({ path: `${shots}/admin-votes-1280.png`, fullPage: true })
    await page.locator('#jd-save-votes').click()
    await page.getByText('كل الأرقام محفوظة.').waitFor()
    assert.deepEqual(state.votes, { [state.projects[3].id]: 30, [state.projects[0].id]: 400, [state.projects[1].id]: 100 })

    // النتائج الحية: النهائية = حصة الحكّام (من 80) + التصويت (من 20)
    await tab('النتائج الحية').click()
    await page.locator('#jd-results-online .jd-table tbody tr').first().waitFor()
    const head = await page.locator('#jd-results-online .jd-table thead th').allInnerTexts()
    assert.deepEqual(head.slice(0, 7), ['#', 'الفريق', 'العمل', 'الدرجة /100', 'الحكّام /80', 'التصويت /20', 'محكّمون'])
    const cells = (category, n) => page.locator(`#jd-results-${category} .jd-table tbody tr`).nth(n).locator('td').allInnerTexts()
    // كل مسار يبدأ من المركز الأول
    assert.deepEqual((await cells('inperson', 0)).slice(0, 7), ['1', 'مدار', 'درب النخيل', '76.0', '56.0', '20.0', '2'])              // 70×0.8 + 30/30×20
    assert.deepEqual((await cells('online', 0)).slice(0, 7), ['1', 'عدسة المدينة', 'أسواق المدينة', '84.0', '64.0', '20.0', '2'])   // 80×0.8 + 400/400×20
    assert.deepEqual((await cells('online', 1)).slice(0, 7), ['2', 'نبض الحرم', 'حكاية الطريق', '77.8', '72.8', '5.0', '2'])          // 91×0.8 + 100/400×20
    assert.match(await text(page.locator('#jd-results-online .jd-table tbody tr').nth(2)), /فريق أُلغي تأهّله[\s\S]*—/)
    assert.equal(await page.locator('.jd-cat-head h3').allInnerTexts().then(list => list.join('|')), 'المسار الحضوري|المسار عن بُعد')
    assert.equal(await page.getByText('لم تُدخل إعجابات الجمهور بعد').count(), 0)
    await noOverflow(page, 'live results 1280')
    if (shots) await page.screenshot({ path: `${shots}/admin-live-1280.png`, fullPage: true })

    // فعالية بلا تصويت: لا تبويب تصويت، والتبويب يعود «المشاريع»
    await page.locator('#jd-event-select').selectOption(HACKATHON.id)
    await tab('المشاريع').waitFor()
    assert.equal(await tab('تصويت الجمهور').count(), 0)
    assert.deepEqual(errors, [], errors.join('\n'))
    await page.close()
    console.log('PASS admin: works and likes grouped by track, video preview, the top of each track takes 20 (400 → 20, 100 → 5, 30 → 20), live results ranked per track')
  }

  // ─── 4) صفحة النتائج العامة: اختيار المسار ثم فائزوه الثلاثة ───
  {
    const state = { ...makeState(), webm }
    state.votes = { [state.projects[0].id]: 400, [state.projects[1].id]: 100, [state.projects[3].id]: 30 }
    EVENT.results_published = true
    try {
      const { page, errors } = await open(1280, state, `/judge/${EVENT.slug}/results`)
      await page.locator('#jd-results-tracks').waitFor()
      assert.match(await text(page.locator('#jd-results-track-inperson')), /المسار الحضوري[\s\S]*عدد الأعمال في الترتيب: 1/)
      assert.match(await text(page.locator('#jd-results-track-online')), /المسار عن بُعد[\s\S]*عدد الأعمال في الترتيب: 2/)
      if (shots) await page.screenshot({ path: `${shots}/results-tracks-1280.png`, fullPage: true })
      await page.locator('#jd-results-track-online').click()
      await page.waitForURL(/track=online/)
      await page.locator('.jd-stage').waitFor()
      assert.match(await text(page.locator('.jd-stage-top')), /معسكر تَبصَّر · المسار عن بُعد/)
      await page.getByRole('button', { name: 'تخطّي إلى الترتيب' }).click()
      await page.locator('.jd-stage-final-wrap').waitFor()
      const board = await text(page.locator('.jd-stage'))
      assert.ok(board.includes('عدسة المدينة') && board.includes('نبض الحرم') && !board.includes('مدار'), 'only the works of the chosen track are ranked')
      await page.locator('#jd-change-track').click()
      await page.locator('#jd-results-track-inperson').click()
      await page.getByRole('button', { name: 'تخطّي إلى الترتيب' }).click()
      await page.locator('.jd-stage-final-wrap').waitFor()
      const other = await text(page.locator('.jd-stage'))
      assert.ok(other.includes('مدار') && !other.includes('عدسة المدينة'))
      assert.deepEqual(errors, [], errors.join('\n'))
      await page.close()
    } finally { EVENT.results_published = false }
    console.log('PASS public results: track chooser, each track reveals only its own works')
  }

  // ─── 5) الصفحة الرئيسية على الجوال: نص زر «دخول المحكّمين» أبيض واضح على خلفيته في كل البطاقات ───
  {
    const state = { ...makeState(), webm }
    const { page, errors } = await open(390, state, '/judge')
    await page.locator('#events .jd-card').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    const luminance = rgb => { const [r, g, b] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
    const buttons = await page.locator('#events .jd-card a.jd-btn').evaluateAll(list => list.map(el => { const s = getComputedStyle(el); return { text: el.innerText.trim(), color: s.color, background: s.backgroundColor } }))
    assert.equal(buttons.length, 2)
    // كان النص يرث رمادي البطاقة فوق البنفسجي (تباين 1.1 تقريبًا)؛ الأبيض على بنفسجي العلامة 4.4
    for (const button of buttons) assert.ok(contrast(button.color, button.background) >= 4, `button text must stand out from its background: ${JSON.stringify(button)}`)
    const foot = await page.locator('#events .jd-card-foot > span').first().evaluate(el => getComputedStyle(el).color)
    assert.ok(contrast(foot, 'rgb(14, 8, 24)') >= 4.5, `small text on the card is readable: ${foot}`)
    await noOverflow(page, 'landing 390')
    if (shots) await page.locator('#events').screenshot({ path: `${shots}/landing-events-390.png` })
    assert.deepEqual(errors, [], errors.join('\n'))
    await page.close()
    console.log('PASS landing on a phone: judge-entry buttons and small text have readable contrast')
  }
} finally {
  await browser.close()
  vite.kill('SIGTERM')
}
