#!/usr/bin/env node
// نسخ المشاهدة الخفيفة لفيديوهات الفرق المتأهلة (تَبصَّر). يعمل على خادم سريع (GitHub Actions) لا على جهاز المنظّمة:
// ينزّل الفيديو الأصلي من حاوية Supabase الخاصة، ينتج نسختين H.264 تبدآن التشغيل فورًا (720p و480p، faststart)،
// ويرفعهما إلى الحاوية نفسها بالاسم المتفق عليه (previewPath)، فيقدّمهما الخادم للمحكّم بدل الأصل الثقيل.
// المتغيرات: SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY (سرّ)، و SHARD/SHARDS لتوزيع العمل، و ONLY=TB-015 لفريق واحد، و FORCE=true لإعادة الإنتاج.
// لا يطبع روابط ولا مفاتيح ولا أسماء: كود الفريق والأحجام فقط (سجلات المستودع العام مرئية للجميع).
import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { PREVIEW_VARIANTS, previewPath } from '../../server/submissions/keys.js'

const BASE = (process.env.SUPABASE_URL || '').trim().replace(/\/$/, '')
const KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
const BUCKET = (process.env.SUBMISSIONS_BUCKET || 'submissions').trim()
const SHARDS = Math.max(1, Number(process.env.SHARDS) || 1)
const SHARD = Math.min(SHARDS - 1, Math.max(0, Number(process.env.SHARD) || 0))
// تشغيل بالدفع (تغيّر tools/previews/RUN) يقرأ خياراته من الملف نفسه: only=TB-039 و force=true
const runFile = await readFile(new URL('./RUN', import.meta.url), 'utf8').catch(() => '')
const option = name => (new RegExp(`^${name}=(.*)$`, 'mi').exec(runFile)?.[1] || '').trim()
const ONLY = ((process.env.ONLY || '').trim() || option('only')).toUpperCase()
const FORCE = /^(1|true|yes)$/i.test((process.env.FORCE || '').trim() === 'true' ? 'true' : option('force'))
const HDR_TRANSFERS = new Set(['smpte2084', 'arib-std-b67'])
const mb = bytes => `${(Number(bytes) / 1048576).toFixed(0)} MB`
const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`
const encodePath = path => path.split('/').map(encodeURIComponent).join('/')
const fail = message => { console.error(`::error::${message}`); process.exitCode = 1 }

function api(path, init = {}) {
  return fetch(`${BASE}${path}`, { ...init, headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, ...(init.headers || {}) } })
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', err = ''
    child.stdout.on('data', chunk => { out += chunk })
    child.stderr.on('data', chunk => { err = (err + chunk).slice(-4000) })
    child.on('error', reject)
    child.on('close', code => (code === 0 ? resolve(out) : reject(new Error(`${command} exited with ${code}: ${err.split('\n').filter(Boolean).slice(-3).join(' | ')}`))))
  })
}

async function listTeams() {
  const response = await api('/rest/v1/tb_teams?select=id,code,video_file_id,video_size,review_status,review_video&video_file_id=not.is.null&video_web_link=is.null&order=code')
  if (!response.ok) throw new Error(`reading teams failed (HTTP ${response.status}); is the secret the service_role key?`)
  const teams = await response.json()
  if (ONLY) return SHARD === 0 ? teams.filter(team => team.code === ONLY) : [] // فريق واحد: جزء واحد يكفي
  // المتأهلون فقط (قرار «يتأهل» على الفيديو الحالي)، موزَّعون على الأجزاء بالحجم حتى تتقارب مدة كل جزء
  return teams.filter(team => team.review_status === 'qualified' && team.review_video === team.video_file_id)
    .sort((a, b) => Number(b.video_size) - Number(a.video_size))
    .filter((_, index) => index % SHARDS === SHARD)
    .sort((a, b) => Number(a.video_size) - Number(b.video_size))
}

async function exists(path) {
  const response = await api(`/storage/v1/object/info/${BUCKET}/${encodePath(path)}`)
  await response.arrayBuffer().catch(() => {})
  return response.ok
}

async function download(path, file) {
  const response = await api(`/storage/v1/object/authenticated/${BUCKET}/${encodePath(path)}`)
  if (!response.ok || !response.body) throw new Error(`download failed (HTTP ${response.status})`)
  await pipeline(Readable.fromWeb(response.body), createWriteStream(file))
}

async function upload(file, path) {
  const body = await readFile(file)
  const response = await api(`/storage/v1/object/${BUCKET}/${encodePath(path)}`, {
    method: 'POST', body, headers: { 'Content-Type': 'video/mp4', 'x-upsert': 'true', 'cache-control': 'max-age=3600' },
  })
  if (!response.ok) throw new Error(`upload failed (HTTP ${response.status}): ${(await response.text()).slice(0, 200)}`)
  return body.length
}

async function record(team, action, detail) {
  try {
    await api('/rest/v1/tb_upload_log', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ team_id: team.id, team_code: team.code, action, file_id: team.video_file_id, file_size: Number(team.video_size) || null, detail }) })
  } catch { /* السجل للمتابعة فقط */ }
}

async function probe(file) {
  const data = JSON.parse(await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,color_transfer:format=duration', '-of', 'json', file]))
  const stream = data.streams?.[0] || {}
  return { duration: Number(data.format?.duration) || 0, codec: stream.codec_name || '?', width: stream.width || 0, height: stream.height || 0, hdr: HDR_TRANSFERS.has(stream.color_transfer) }
}

// الضلع الأقصر لا يتجاوز الحد (أفقي أو عمودي)، بأبعاد زوجية، ودون تكبير ما هو أصغر. HDR يُحوَّل إلى ألوان عادية حتى لا تبهت الصورة.
function ffmpegArgs(input, outputs, tonemap) {
  const pre = tonemap ? 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,' : ''
  const scale = side => `scale=w='if(gt(iw,ih),-2,2*trunc(min(${side},iw)/2))':h='if(gt(iw,ih),2*trunc(min(${side},ih)/2),-2)':flags=lanczos`
  const graph = [`[0:v:0]${pre}split=${outputs.length}${outputs.map((_, i) => `[s${i}]`).join('')}`, ...outputs.map(({ variant }, i) => `[s${i}]${scale(variant.side)},format=yuv420p[v${i}]`)].join(';')
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-filter_complex', graph]
  outputs.forEach(({ variant, file }, i) => {
    args.push('-map', `[v${i}]`, '-map', '0:a:0?', '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-crf', String(variant.crf),
      '-maxrate', `${variant.maxrate}k`, '-bufsize', `${variant.maxrate * 2}k`, '-g', '60', '-fpsmax', '30',
      '-c:a', 'aac', '-b:a', `${variant.audio}k`, '-ac', '2', '-ar', '48000',
      '-movflags', '+faststart', '-map_metadata', '-1', '-map_chapters', '-1', '-sn', '-dn', file)
  })
  return args
}

async function makePreviews(team, dir) {
  const targets = PREVIEW_VARIANTS.map(variant => ({ variant, path: previewPath(team.video_file_id, variant.suffix), file: join(dir, `${team.code}${variant.suffix}`) }))
  if (!FORCE && (await Promise.all(targets.map(target => exists(target.path)))).every(Boolean)) { console.log(`${team.code}: previews already exist, skipped`); return 'skipped' }
  const started = Date.now()
  const input = join(dir, `${team.code}-original`)
  await download(team.video_file_id, input)
  const info = await probe(input)
  try {
    await run('ffmpeg', ffmpegArgs(input, targets, info.hdr))
  } catch (error) {
    if (!info.hdr) throw error
    console.log(`${team.code}: tone mapping failed, encoding without it`)
    await run('ffmpeg', ffmpegArgs(input, targets, false))
  }
  const sizes = {}
  for (const target of targets) {
    if (!(await stat(target.file)).size) throw new Error(`empty output for ${target.variant.key}`)
    sizes[target.variant.key] = await upload(target.file, target.path)
  }
  const seconds = Math.round((Date.now() - started) / 1000)
  console.log(`${team.code}: ${mb(team.video_size)} ${info.codec} ${info.width}x${info.height}${info.hdr ? ' HDR' : ''} ${clock(info.duration)} -> 720p ${mb(sizes.hd)}, 480p ${mb(sizes.light)} in ${seconds}s`)
  await record(team, 'preview_ready', { sizes, duration: Math.round(info.duration), source: { codec: info.codec, width: info.width, height: info.height, hdr: info.hdr }, seconds })
  return 'made'
}

if (!BASE || !KEY) {
  fail('SUPABASE_URL or the SUPABASE_SERVICE_ROLE_KEY secret is missing')
} else {
  const teams = await listTeams()
  console.log(`shard ${SHARD + 1}/${SHARDS}: ${teams.length} video(s)${ONLY ? ` (only ${ONLY})` : ''}${FORCE ? ' (forced)' : ''}`)
  if (ONLY && SHARD === 0 && !teams.length) fail(`no uploaded video found for ${ONLY}`)
  const counts = { made: 0, skipped: 0, failed: 0 }
  for (const team of teams) {
    const dir = await mkdtemp(join(tmpdir(), 'preview-'))
    try {
      counts[await makePreviews(team, dir)] += 1
    } catch (error) {
      counts.failed += 1
      fail(`${team.code}: ${String(error.message || error).slice(0, 300)}`)
      await record(team, 'preview_failed', { error: String(error.message || error).slice(0, 300) })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
  console.log(`done: ${counts.made} made, ${counts.skipped} skipped, ${counts.failed} failed`)
}
