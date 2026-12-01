// تحكيم أفلام تَبصَّر على منصة التحكيم: ملف SQL الحقيقي (supabase/tabsur-judging-2026-11-30.sql) فوق مخطط التحكيم
// وتسليمات تَبصَّر على PGlite. يغطي: نقل المتأهلين إلى فعاليتَي المسارين، المعايير الستة، صلاحية مشاهدة الفيديو،
// الإجراء judge_video، ومعادلة 80% للحكّام + 20% لتصويت الجمهور.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHandler } from '../server/submissions/handler.js'
import { previewPath, PREVIEW_VARIANTS } from '../server/submissions/keys.js'
import { createHarness, video } from './helpers/submissions-harness.mjs'

const { fake, storage, call, uploadBytes, teamReadyForVideo, freshDatabase } = await createHarness()
const sqlFile = name => readFile(new URL(name, import.meta.url), 'utf8')
const ADMIN_ID = '00000000-0000-0000-0000-0000000000aa'
const DRIVE_LINK = 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view?usp=sharing'

test('tabsur judging: qualified teams land in the right track event, judges watch the video and score six criteria, and the final score is 80% judges + 20% public votes', async () => {
  const repo = await freshDatabase()
  const db = repo.db
  const rows = async (sql, params = []) => (await db.query(sql, params)).rows
  const as = claims => db.query("select set_config('request.jwt.claims', $1, false)", [claims ? JSON.stringify(claims) : ''])
  const admin = { token: 'admin-token' }
  // توكنات وهمية: الخادم يسأل قاعدة البيانات بتوكن الطالب، وهنا نضع ادعاءاته مباشرة ثم ننادي الدالة الحقيقية
  const tokens = new Map([['admin-token', { sub: ADMIN_ID, role: 'authenticated' }]])
  const resolveJudgeVideo = async (token, projectId) => {
    await as(tokens.get(token) || { role: 'anon' })
    const [row] = await rows('select * from public.jd_project_video($1)', [projectId])
    await as(null)
    return row ? { kind: row.kind, path: row.path, link: row.link, fileName: row.file_name, mime: row.mime, title: row.title } : null
  }
  const handler = createHandler({ repo, storage: storage(), verifyAdmin: async token => (token === 'admin-token' ? { id: ADMIN_ID, email: 'admin@example.com' } : null), resolveJudgeVideo,
    verifyWorkflow: async token => (token === 'workflow-token' ? { repository: 'owner/repo', runId: '7', actor: 'runner' } : null) })

  // ─── تسليمات تَبصَّر: حضوري، مختلط، عن بُعد (ملف)، عن بُعد (رابط Drive)، وفريق غير متأهل ───
  async function teamWithVideo(name, track, mobiles, title) {
    const card = await teamReadyForVideo(handler, name, track, mobiles)
    const start = await call(handler, { action: 'start', team: { mode: 'existing', code: card.code, mobile: mobiles[0] }, video: video({ title }) })
    assert.equal(start.status, 200, JSON.stringify(start.body))
    await uploadBytes(start.body.upload)
    assert.equal((await call(handler, { action: 'complete', code: card.code, uploadId: start.body.upload.uploadId })).status, 200)
    return card.code
  }
  await teamWithVideo('فريق الحضوري', 'destination', ['0501111111'], 'أسواق المدينة')      // سارة: حضورية
  await teamWithVideo('فريق المختلط', 'identity', ['0503333333', '0502222222'], 'حكاية الطريق') // نورة حضورية + عبدالله عن بُعد
  await teamWithVideo('فريق عن بعد', 'life', ['0504444444'], 'نبض الحي')
  const linked = await teamReadyForVideo(handler, 'فريق الرابط', 'investment', ['+201001234567'])
  assert.equal((await call(handler, { action: 'submit_link', code: linked.code, mobile: '+201001234567', title: 'فرص المدينة', link: DRIVE_LINK })).status, 200)
  await teamWithVideo('فريق لم يتأهل', 'life', ['0505555555'], 'محاولة')
  const teams = Object.fromEntries((await call(handler, { action: 'admin_overview' }, admin)).body.teams.map(team => [team.name, team]))
  for (const name of ['فريق الحضوري', 'فريق المختلط', 'فريق عن بعد', 'فريق الرابط']) {
    assert.equal((await call(handler, { action: 'admin_review', teamId: teams[name].id, status: 'qualified' }, admin)).status, 200)
  }
  assert.equal((await call(handler, { action: 'admin_review', teamId: teams['فريق لم يتأهل'].id, status: 'rejected' }, admin)).status, 200)

  // ─── مخطط التحكيم ثم الملفان الحقيقيان؛ ملف تَبصَّر يُنشئ الفعاليتين ومعاييرهما وينقل المتأهلين ───
  await db.exec(await sqlFile('./helpers/judging-schema.sql'))
  await db.exec(await sqlFile('../supabase/judging-update-2026-10-14.sql'))
  await db.query('insert into public.jd_admins (user_id) values ($1)', [ADMIN_ID])
  const standard = (await rows("insert into public.jd_events (slug, name) values ('hackathon', 'هاكاثون') returning id"))[0].id
  await db.exec(await sqlFile('../supabase/tabsur-judging-2026-11-30.sql'))
  await db.exec(await sqlFile('../supabase/tabsur-judging-2026-11-30.sql')) // إعادة التشغيل آمنة: لا تكرار

  const events = Object.fromEntries((await rows('select * from public.jd_events')).map(event => [event.slug, event]))
  assert.deepEqual([events['tabsur-inperson'].tabsur_track, events['tabsur-online'].tabsur_track, events.hackathon.tabsur_track], ['inperson', 'online', null])
  assert.deepEqual([Number(events['tabsur-inperson'].vote_weight), Number(events['tabsur-online'].vote_weight), Number(events.hackathon.vote_weight)], [20, 20, 0])
  const projectsOf = async slug => rows('select p.*, t.name as tb_name from public.jd_projects p left join public.tb_teams t on t.id = p.team_id where p.event_id = $1 order by p.sort_order', [events[slug].id])
  const inperson = await projectsOf('tabsur-inperson'), online = await projectsOf('tabsur-online')
  // الفريق المختلط (فيه عضو حضوري) يتنافس في الحضوري؛ غير المتأهل لا يُنقل
  assert.deepEqual(inperson.map(p => [p.team_name, p.title, p.track, p.team_size, p.stage, p.eligible]), [
    ['فريق الحضوري', 'أسواق المدينة', 'الوجهة وتجربة الزائر', 1, 'complete', true],
    ['فريق المختلط', 'حكاية الطريق', 'الهوية والسردية', 2, 'complete', true],
  ])
  assert.deepEqual(online.map(p => [p.team_name, p.title, p.track, p.team_size]), [['فريق عن بعد', 'نبض الحي', 'جودة الحياة', 1], ['فريق الرابط', 'فرص المدينة', 'الاستثمار والفرص', 1]])
  assert.deepEqual(online.map(p => p.sort_order), [1, 2])
  assert.equal((await rows('select count(*)::int as n from public.jd_projects where event_id = $1', [standard]))[0].n, 0)

  // المعايير الستة بأوزانها، نفسها في الفعاليتين
  for (const slug of ['tabsur-inperson', 'tabsur-online']) {
    assert.deepEqual((await rows('select name, weight::int as weight, description from public.jd_criteria where event_id = $1 order by sort_order', [events[slug].id])).map(c => [c.name, c.weight, c.description]), [
      ['الفكرة والإبداع', 20, 'أصالة الفكرة، الابتكار، والطرح المختلف'],
      ['السرد القصصي والرسالة', 20, 'وضوح الحكاية، ترابط الأحداث، وقوة الرسالة'],
      ['ارتباط العمل بالمدينة المنورة', 20, 'إبراز هوية المدينة، تفاصيلها، مقوماتها أو تحوّلاتها'],
      ['الجودة الفنية والإنتاجية', 15, 'التصوير، المونتاج، الإخراج، الصوت، والتناسق البصري'],
      ['الأثر والتأثير', 15, 'قدرة العمل على جذب المشاهد، إثارة المشاعر، وترك انطباع'],
      ['توظيف العناصر الإبداعية', 10, 'الاستخدام الذكي للموسيقى، النصوص، المؤثرات، والتقنيات لخدمة القصة'],
    ])
  }

  // ─── «تحديث من المتأهلين»: للأدمن فقط، والأهلية تتبع قرار التأهّل، ولا شيء يُحذف ───
  const sync = async slug => (await rows('select * from public.jd_import_tabsur_qualified($1)', [events[slug].id]))[0]
  await as({ role: 'authenticated' })
  await assert.rejects(sync('tabsur-online'), /not allowed/)
  await as({ sub: ADMIN_ID, role: 'authenticated' })
  assert.deepEqual(await sync('tabsur-online'), { added: 0, enabled: 0, disabled: 0, total: 2 })
  await assert.rejects(rows('select * from public.jd_import_tabsur_qualified($1)', [standard]), /ليست من فعاليات/)
  await as(null)
  await call(handler, { action: 'admin_review', teamId: teams['فريق عن بعد'].id, status: 'pending' }, admin)
  await call(handler, { action: 'admin_review', teamId: teams['فريق لم يتأهل'].id, status: 'qualified' }, admin)
  await call(handler, { action: 'rename_team', code: teams['فريق الرابط'].code, mobile: '+201001234567', name: 'فريق الرابط المعدّل' })
  await as({ sub: ADMIN_ID, role: 'authenticated' })
  assert.deepEqual(await sync('tabsur-online'), { added: 1, enabled: 0, disabled: 1, total: 2 })
  assert.deepEqual((await projectsOf('tabsur-online')).map(p => [p.team_name, p.eligible]), [['فريق عن بعد', false], ['فريق الرابط المعدّل', true], ['فريق لم يتأهل', true]])
  await as(null)
  await call(handler, { action: 'admin_review', teamId: teams['فريق عن بعد'].id, status: 'qualified' }, admin)
  await call(handler, { action: 'admin_review', teamId: teams['فريق لم يتأهل'].id, status: 'rejected' }, admin)
  await as({ sub: ADMIN_ID, role: 'authenticated' })
  assert.deepEqual(await sync('tabsur-online'), { added: 0, enabled: 1, disabled: 1, total: 2 })
  assert.deepEqual(await sync('tabsur-inperson'), { added: 0, enabled: 0, disabled: 0, total: 2 })
  await as(null)

  // ─── مشاهدة الفيديو: محكّم سارٍ في فعاليته والتحكيم مفتوح، أو الأدمن ───
  const onlineId = events['tabsur-online'].id
  const [fileProject, linkProject, rejectedProject] = await projectsOf('tabsur-online')
  const judge = async (eventId, name, extra = '') => (await rows(`insert into public.jd_judges (event_id, name, code_hash${extra ? ', revoked, expires_at' : ''}) values ($1, $2, 'x'${extra}) returning id`, [eventId, name]))[0].id
  const j1 = await judge(onlineId, 'محكّم 1'), j2 = await judge(onlineId, 'محكّم 2'), j3 = await judge(onlineId, 'محكّم 3')
  const other = await judge(events['tabsur-inperson'].id, 'محكّم الحضوري')
  const revoked = await judge(onlineId, 'ملغى', ", true, now() + interval '1 day'"), expired = await judge(onlineId, 'منتهٍ', ", false, now() - interval '1 minute'")
  tokens.set('j1', { judge_id: j1, event_id: onlineId, role: 'authenticated' })
  tokens.set('other', { judge_id: other, event_id: events['tabsur-inperson'].id, role: 'authenticated' })
  tokens.set('forged', { judge_id: other, event_id: onlineId, role: 'authenticated' }) // محكّم فعالية أخرى يدّعي هذه الفعالية
  tokens.set('revoked', { judge_id: revoked, event_id: onlineId, role: 'authenticated' })
  tokens.set('expired', { judge_id: expired, event_id: onlineId, role: 'authenticated' })
  const watch = (token, projectId) => call(handler, { action: 'judge_video', projectId }, token ? { token } : {})

  assert.equal((await watch(null, fileProject.id)).status, 401)
  assert.equal((await watch('j1', 'not-a-uuid')).body.code, 'INVALID_REQUEST')
  assert.deepEqual([(await watch('j1', fileProject.id)).status, (await watch('j1', fileProject.id)).body.code], [404, 'VIDEO_NOT_FOUND'], 'no video before judging opens')
  await db.query('update public.jd_events set judging_open = true where id = $1', [onlineId])
  const file = await watch('j1', fileProject.id)
  assert.equal(file.status, 200, JSON.stringify(file.body))
  assert.deepEqual([file.body.kind, file.body.title, file.body.mimeType, file.body.expiresIn], ['file', 'نبض الحي', 'video/mp4', 6 * 60 * 60])
  const stored = fake.videos().find(v => v.key.startsWith('submissions/life/'))
  assert.ok(file.body.url.includes(stored.key.replace('submissions/', '')) && /token=/.test(file.body.url), file.body.url)
  assert.ok(/download=/.test(file.body.downloadUrl))
  assert.equal((await fetch(file.body.url)).status, 200, 'the signed link serves the video')
  // قبل إنتاج نسخ المشاهدة: الأصل فقط مع حجمه؛ وبعد وجودها في الحاوية تُقدَّم روابطها (720 و480) والأصل يبقى متاحًا
  assert.deepEqual([file.body.previews, file.body.size], [{}, video().size])
  const originalPath = stored.key.replace('submissions/', '')
  assert.equal(previewPath(originalPath, '-720.mp4'), `previews/${originalPath.replace(/\.mp4$/, '')}-720.mp4`)
  assert.equal(previewPath('life/TB-001/TB-001-abc.MOV', '-480.mp4'), 'previews/life/TB-001/TB-001-abc-480.mp4')
  for (const [suffix, bytes] of [['-720.mp4', 5000], ['-480.mp4', 2000]]) await fake.put(`submissions/${previewPath(originalPath, suffix)}`, Buffer.alloc(bytes, 3), 'video/mp4')
  const withPreviews = (await watch('j1', fileProject.id)).body
  assert.deepEqual([withPreviews.previews.hd.size, withPreviews.previews.hd.height, withPreviews.previews.light.size, withPreviews.previews.light.height], [5000, 720, 2000, 480])
  assert.ok(withPreviews.previews.hd.url.includes('-720.mp4') && withPreviews.previews.light.url.includes('-480.mp4'))
  assert.equal(withPreviews.url.split('?')[0], file.body.url.split('?')[0], 'the original stays available next to the light copies')
  assert.equal((await fetch(withPreviews.previews.light.url)).status, 200)

  // ─── سير عمل نسخ المشاهدة (GitHub Actions): قائمة المتأهلين، ثم روابط مؤقتة لفريق واحد، بلا أي مفتاح ───
  const workflow = { token: 'workflow-token' }
  assert.equal((await call(handler, { action: 'preview_manifest' })).status, 401)
  assert.deepEqual([(await call(handler, { action: 'preview_manifest' }, { token: 'j1' })).status, (await call(handler, { action: 'preview_manifest' }, admin)).status], [403, 403], 'neither a judge nor the admin session is a workflow')
  const listed = await call(handler, { action: 'preview_manifest' }, workflow)
  assert.equal(listed.status, 200, JSON.stringify(listed.body))
  // المتأهلون أصحاب الملفات المرفوعة فقط: لا رابط Drive ولا الفريق غير المتأهل. القائمة بلا روابط.
  assert.deepEqual(listed.body.teams.map(t => [t.code, t.size, ...t.previews.map(p => [p.key, p.side, p.exists])]).sort(), [
    ['TB-001', video().size, ['hd', 720, false], ['light', 480, false]], ['TB-002', video().size, ['hd', 720, false], ['light', 480, false]], ['TB-003', video().size, ['hd', 720, true], ['light', 480, true]]])
  assert.ok(!JSON.stringify(listed.body).includes('token='), 'the list carries no links')
  assert.equal((await call(handler, { action: 'preview_manifest', code: 'nope' }, workflow)).body.code, 'INVALID_CODE')
  assert.equal((await call(handler, { action: 'preview_manifest', code: 'TB-004' }, workflow)).body.code, 'VIDEO_NOT_FOUND', 'a Drive link has nothing to convert')
  const one = (await call(handler, { action: 'preview_manifest', code: 'tb-001' }, workflow)).body
  assert.deepEqual([one.teams.length, one.teams[0].code, one.teams[0].previews.map(p => p.exists)], [1, 'TB-001', [false, false]])
  assert.equal((await fetch(one.teams[0].downloadUrl)).status, 200, 'the original downloads through its temporary link')
  for (const variant of one.teams[0].previews) {
    assert.ok(variant.uploadUrl.includes(`/object/upload/sign/submissions/previews/destination/TB-001/`) && variant.uploadUrl.includes(variant.suffix), variant.uploadUrl)
    const put = await fetch(variant.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'x-upsert': 'true' }, body: Buffer.alloc(variant.side * 10, 4) })
    assert.equal(put.status, 200, await put.text())
  }
  assert.deepEqual((await call(handler, { action: 'preview_manifest', code: 'TB-001' }, workflow)).body.teams[0].previews.map(p => [p.exists, p.size]), [[true, 7200], [true, 4800]])
  assert.deepEqual(Object.keys((await watch('admin-token', inperson[0].id)).body.previews).sort(), ['hd', 'light'], 'what the workflow uploaded is what the judge is offered')
  assert.equal((await rows("select count(*)::int as n from public.tb_upload_log where action = 'preview_requested' and team_code = 'TB-001'"))[0].n, 2, 'each request for links is logged')
  assert.deepEqual((await watch('j1', linkProject.id)).body, { ok: true, kind: 'link', url: DRIVE_LINK, title: 'فرص المدينة' })
  for (const token of ['other', 'forged', 'revoked', 'expired', 'unknown']) assert.equal((await watch(token, fileProject.id)).status, 404, token)
  assert.equal((await watch('j1', inperson[0].id)).status, 404, 'a judge cannot open a video of the other track')
  assert.equal((await watch('j1', rejectedProject.id)).status, 404, 'a team that is no longer qualified is hidden from judges')
  assert.equal((await watch('admin-token', rejectedProject.id)).status, 200, 'the admin can always preview')
  assert.equal((await watch('admin-token', inperson[0].id)).body.kind, 'file')

  // ─── الدرجات: الحكّام من 100 × 80% + (الإعجابات ÷ الأعلى) × 20 ───
  const criteria = await rows('select id, name, weight from public.jd_criteria where event_id = $1 order by sort_order', [onlineId])
  const score = async (judgeId, projectId, values) => {
    for (let i = 0; i < values.length; i += 1) await db.query('insert into public.jd_scores (judge_id, project_id, criterion_id, score) values ($1, $2, $3, $4)', [judgeId, projectId, criteria[i].id, values[i]])
  }
  await score(j1, fileProject.id, [5, 5, 5, 5, 5, 5])   // 100
  await score(j2, fileProject.id, [3, 3, 3, 3, 3, 3])   // 60  → متوسط الحكّام 80
  await score(j3, fileProject.id, [1, 1, 1, 1, 1])      // تقييم ناقص (5 من 6): لا يُحتسب
  await score(j1, linkProject.id, [5, 4, 5, 4, 5, 4])   // 20+16+20+12+15+8 = 91
  await score(j2, linkProject.id, [5, 4, 5, 4, 5, 4])
  await score(j1, rejectedProject.id, [5, 5, 5, 5, 5, 5]) // غير مؤهل: لا يدخل الترتيب
  const results = async slug => Object.fromEntries((await rows('select * from public.jd_results($1)', [slug])).map(r => [r.team_name, { final: Number(Number(r.final_score).toFixed(4)), rank: r.rank, judges: r.judges_count, sum: Number(Object.values(r.per_criterion).reduce((a, b) => a + Number(b), 0).toFixed(4)) }]))

  await as({ role: 'anon' })
  await assert.rejects(results('tabsur-online'), /results not published/)
  await as(tokens.get('j1'))
  await assert.rejects(results('tabsur-online'), /not allowed/)
  await as({ sub: ADMIN_ID, role: 'authenticated' })
  // قبل إدخال أي إعجابات: الدرجة هي حصة الحكّام فقط (من 80)
  assert.deepEqual(await results('tabsur-online'), { 'فريق الرابط المعدّل': { final: 72.8, rank: 1, judges: 2, sum: 91 }, 'فريق عن بعد': { final: 64, rank: 2, judges: 2, sum: 80 } })
  const vote = (projectId, votes) => db.query('insert into public.jd_project_votes (project_id, votes) values ($1, $2) on conflict (project_id) do update set votes = excluded.votes', [projectId, votes])
  await vote(fileProject.id, 300); await vote(linkProject.id, 100); await vote(rejectedProject.id, 9000) // إعجابات غير المؤهل لا تدخل في «الأعلى»
  // عن بعد: 80×0.8 + 300/300×20 = 84 · الرابط: 91×0.8 + 100/300×20 = 72.8 + 6.6667 = 79.4667
  assert.deepEqual(await results('tabsur-online'), { 'فريق عن بعد': { final: 84, rank: 1, judges: 2, sum: 80 }, 'فريق الرابط المعدّل': { final: 79.4667, rank: 2, judges: 2, sum: 91 } })
  await vote(fileProject.id, 0); await vote(linkProject.id, 0)
  assert.equal((await results('tabsur-online'))['فريق عن بعد'].final, 64, 'all-zero votes add nothing and do not divide by zero')
  await vote(fileProject.id, 50); await vote(linkProject.id, 50)
  // تعادل في الإعجابات: كلاهما يأخذ العشرين كاملة، والترتيب لدرجة الحكّام
  assert.deepEqual(Object.entries(await results('tabsur-online')).map(([name, r]) => [name, r.final, r.rank]), [['فريق الرابط المعدّل', 92.8, 1], ['فريق عن بعد', 84, 2]])
  await as({ role: 'anon' })
  await db.query('update public.jd_events set results_published = true where id = $1', [onlineId])
  assert.equal((await results('tabsur-online'))['فريق عن بعد'].final, 84, 'the public sees the blended score once published')

  // ─── فعالية بلا تصويت تُحسب كما كانت: الإعجابات لا تغيّر شيئًا ───
  await as({ sub: ADMIN_ID, role: 'authenticated' })
  await db.query('select public.jd_apply_standard_criteria($1)', [standard])
  const [hackProject] = await rows("insert into public.jd_projects (event_id, team_name, title) values ($1, 'فريق تقني', 'منتج') returning id", [standard])
  const hackJudge = await judge(standard, 'محكّم تقني')
  const hackCriteria = await rows('select id from public.jd_criteria where event_id = $1 order by sort_order', [standard])
  assert.equal(hackCriteria.length, 7, 'a standard event still gets the seven hackathon criteria')
  for (const c of hackCriteria) await db.query('insert into public.jd_scores (judge_id, project_id, criterion_id, score) values ($1, $2, $3, 4)', [hackJudge, hackProject.id, c.id])
  await vote(hackProject.id, 777)
  assert.deepEqual(await results('hackathon'), { 'فريق تقني': { final: 80, rank: 1, judges: 1, sum: 80 } })
  // «استيراد المعايير القياسية» في فعالية تَبصَّر يعيد معايير تَبصَّر لا معايير الهاكاثون
  await db.query('select public.jd_apply_standard_criteria($1, true)', [events['tabsur-inperson'].id])
  assert.deepEqual((await rows('select name from public.jd_criteria where event_id = $1 order by sort_order', [events['tabsur-inperson'].id])).map(c => c.name)[0], 'الفكرة والإبداع')
  await as(null)

  // ═══════════ الدمج: فعالية واحدة بمسارين (tabsur-judging-one-event-2026-11-30.sql) ═══════════
  // قبل الدمج: للحضوري محكّم وتقييمات أيضًا، حتى نتحقق أن شيئًا لا يضيع من الفعاليتين
  const inpersonId = events['tabsur-inperson'].id
  const inpersonCriteria = await rows('select id from public.jd_criteria where event_id = $1 order by sort_order', [inpersonId])
  for (const [projectId, value] of [[inperson[0].id, 4], [inperson[1].id, 5]]) {
    for (const c of inpersonCriteria) await db.query('insert into public.jd_scores (judge_id, project_id, criterion_id, score) values ($1, $2, $3, $4)', [other, projectId, c.id, value])
  }
  await db.query('update public.jd_events set results_published = false where id = $1', [onlineId])
  const before = { scores: (await rows('select count(*)::int as n from public.jd_scores'))[0].n, judges: (await rows('select count(*)::int as n from public.jd_judges'))[0].n, votes: (await rows('select count(*)::int as n from public.jd_project_votes'))[0].n }

  await db.exec(await sqlFile('../supabase/tabsur-judging-one-event-2026-11-30.sql'))
  await db.exec(await sqlFile('../supabase/tabsur-judging-one-event-2026-11-30.sql')) // إعادة التشغيل آمنة
  await assert.rejects(db.exec(await sqlFile('../supabase/tabsur-judging-2026-11-30.sql')), /شُغّل من قبل/, 'the first file refuses to run again after the merge')
  await db.exec('rollback').catch(() => {})

  const merged = Object.fromEntries((await rows('select * from public.jd_events')).map(event => [event.slug, event]))
  assert.deepEqual(Object.keys(merged).sort(), ['hackathon', 'tabsur'])
  const main = merged.tabsur
  // الفعالية الحضورية نفسها صارت الجامعة: رموز محكّميها وجلساتهم تبقى صالحة، والتحكيم المفتوح يبقى مفتوحًا
  assert.deepEqual([main.id, main.tabsur_track, Number(main.vote_weight), main.judging_open, main.name], [inpersonId, 'all', 20, true, 'معسكر تَبصَّر'])
  const after = { scores: (await rows('select count(*)::int as n from public.jd_scores'))[0].n, judges: (await rows('select count(*)::int as n from public.jd_judges'))[0].n, votes: (await rows('select count(*)::int as n from public.jd_project_votes where project_id in (select id from public.jd_projects)'))[0].n }
  assert.deepEqual(after, before, 'no score, judge or like count is lost by the merge')
  assert.equal((await rows('select count(*)::int as n from public.jd_judges where event_id <> $1 and event_id <> $2', [main.id, standard]))[0].n, 0)
  assert.equal((await rows('select count(*)::int as n from public.jd_scores s join public.jd_criteria c on c.id = s.criterion_id where c.event_id not in ($1, $2)', [main.id, standard]))[0].n, 0)
  assert.equal((await rows('select count(*)::int as n from public.jd_criteria where event_id = $1', [main.id]))[0].n, 6)
  const works = await rows('select team_name, category, eligible from public.jd_projects where event_id = $1 order by category, sort_order', [main.id])
  assert.deepEqual(works.map(p => [p.team_name, p.category, p.eligible]), [
    ['فريق الحضوري', 'inperson', true], ['فريق المختلط', 'inperson', true],
    ['فريق عن بعد', 'online', true], ['فريق الرابط المعدّل', 'online', true], ['فريق لم يتأهل', 'online', false],
  ])

  // الترتيب والإعجابات لكل مسار على حدة: إعجابات الحضوري الكبيرة لا تغيّر نقاط عن بُعد
  await as({ sub: ADMIN_ID, role: 'authenticated' })
  await vote(inperson[0].id, 250); await vote(inperson[1].id, 1000)
  // الحضوري: 80×0.8 + 250/1000×20 = 69 · المختلط: 100×0.8 + 20 = 100 — عن بُعد كما كان: 92.8 و 84 (الأعلى فيه 50)
  assert.deepEqual(await results('tabsur'), {
    'فريق المختلط': { final: 100, rank: 1, judges: 1, sum: 100 }, 'فريق الحضوري': { final: 69, rank: 2, judges: 1, sum: 80 },
    'فريق الرابط المعدّل': { final: 92.8, rank: 1, judges: 2, sum: 91 }, 'فريق عن بعد': { final: 84, rank: 2, judges: 2, sum: 80 },
  })
  assert.deepEqual(await results('hackathon'), { 'فريق تقني': { final: 80, rank: 1, judges: 1, sum: 80 } }, 'an event without tracks is ranked as one list, as before')
  // «تحديث من المتأهلين» يحفظ المسار، وفريق جديد متأهل يدخل مساره
  assert.deepEqual((await rows('select * from public.jd_import_tabsur_qualified($1)', [main.id]))[0], { added: 0, enabled: 0, disabled: 0, total: 4 })
  await as(null)
  await call(handler, { action: 'admin_review', teamId: teams['فريق لم يتأهل'].id, status: 'qualified' }, admin)
  await as({ sub: ADMIN_ID, role: 'authenticated' })
  assert.deepEqual((await rows('select * from public.jd_import_tabsur_qualified($1)', [main.id]))[0], { added: 0, enabled: 1, disabled: 0, total: 5 })

  // أسماء الأعضاء: للأدمن وللمحكّم الساري في الفعالية فقط
  const membersAs = async claims => { await as(claims); const list = await rows('select p.team_name, m.members from public.jd_project_members($1) m join public.jd_projects p on p.id = m.project_id order by p.team_name', [main.id]); await as(null); return Object.fromEntries(list.map(r => [r.team_name, r.members])) }
  const names = await membersAs({ sub: ADMIN_ID, role: 'authenticated' })
  assert.deepEqual(names['فريق المختلط'], ['نورة سعد الجهني', 'عبدالله خالد العمري'])
  assert.deepEqual(names['فريق الرابط المعدّل'], ['Hadeel Mohammed'])
  assert.equal(Object.keys(names).length, 5)
  assert.deepEqual(await membersAs({ judge_id: j1, event_id: main.id, role: 'authenticated' }), names, 'a valid judge of the event sees the same names')
  for (const claims of [{ role: 'anon' }, { role: 'authenticated' }, { judge_id: j1, event_id: onlineId, role: 'authenticated' }, { judge_id: revoked, event_id: main.id, role: 'authenticated' }, { judge_id: hackJudge, event_id: standard, role: 'authenticated' }]) {
    assert.deepEqual(await membersAs(claims), {}, JSON.stringify(claims))
  }
  // محكّم واحد يشاهد أعمال المسارين بعد الدمج (بتوكن جديد يحمل الفعالية الجامعة)
  tokens.set('j1', { judge_id: j1, event_id: main.id, role: 'authenticated' })
  assert.equal((await watch('j1', inperson[0].id)).body.kind, 'file')
  assert.equal((await watch('j1', linkProject.id)).body.kind, 'link')
  await as(null)
})
