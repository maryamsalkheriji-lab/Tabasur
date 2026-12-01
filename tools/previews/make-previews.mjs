#!/usr/bin/env node
// نسخ المشاهدة الخفيفة لفيديوهات الفرق المتأهلة (تَبصَّر). يعمل على خادم سريع (GitHub Actions) لا على جهاز المنظّمة:
// ينزّل الفيديو الأصلي من حاوية Supabase الخاصة، ينتج نسختين H.264 تبدآن التشغيل فورًا (720p و480p، faststart)،
// ويرفعهما إلى الحاوية نفسها، فيقدّمهما الخادم للمحكّم بدل الأصل الثقيل.
// بلا أسرار: يثبت هويته لموقعنا بتوكن OIDC من GitHub (server/submissions/workflow-auth.js)، والموقع يعطيه روابط مؤقتة
// (الإجراء preview_manifest): تنزيل الأصل، ورفع كل نسخة إلى مسارها فقط.
// الخيارات: SHARD/SHARDS لتوزيع العمل، ONLY=TB-015 لفريق واحد، FORCE=true لإعادة الإنتاج؛ وعند التشغيل بالدفع تُقرأ من tools/previews/RUN.
// لا يطبع روابط ولا أسماء: كود الفريق والأحجام فقط (سجلات المستودع العام مرئية للجميع).
import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const SITE = (process.env.SITE_URL || 'https://cubex.com.sa').trim().replace(/\/$/, '')
const AUDIENCE = 'https://cubex.com.sa/previews'
const SHARDS = Math.max(1, Number(process.env.SHARDS) || 1)
const SHARD = Math.min(SHARDS - 1, Math.max(0, Number(process.env.SHARD) || 0))
const runFile = await readFile(new URL('./RUN', import.meta.url), 'utf8').catch(() => '')
const option = name => (new RegExp(`^${name}=(.*)$`, 'mi').exec(runFile)?.[1] || '').trim()
const ONLY = ((process.env.ONLY || '').trim() || option('only')).toUpperCase()
const FORCE = /^(1|true|yes)$/i.test((process.env.FORCE || '').trim() === 'true' ? 'true' : option('force'))
const HDR_TRANSFERS = new Set(['smpte2084', 'arib-std-b67'])
const mb = bytes => `${(Number(bytes) / 1048576).toFixed(0)} MB`
const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`
const fail = message => { console.error(`::error::${message}`); process.exitCode = 1 }

// توكن هوية جديد لكل طلب: عمره دقائق
async function idToken() {
  const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL, bearer = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN
  if (!url || !bearer) throw new Error('no GitHub OIDC token available (the job needs "permissions: id-token: write")')
  const response = await fetch(`${url}&audience=${encodeURIComponent(AUDIENCE)}`, { headers: { Authorization: `Bearer ${bearer}` } })
  if (!response.ok) throw new Error(`OIDC token request failed (HTTP ${response.status})`)
  return (await response.json()).value
}

async function manifest(code = '') {
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(`${SITE}/api/submissions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await idToken()}` },
      body: JSON.stringify({ action: 'preview_manifest', ...(code ? { code } : {}) }),
    })
    const data = await response.json().catch(() => null)
    if (response.ok && data?.ok) return data
    if (attempt >= 3 || ![429, 500, 502, 503, 504].includes(response.status)) throw new Error(`the site refused the manifest (HTTP ${response.status} ${data?.code || ''})`)
    await new Promise(resolve => setTimeout(resolve, attempt * 20000))
  }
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

async function download(url, file) {
  const response = await fetch(url)
  if (!response.ok || !response.body) throw new Error(`download failed (HTTP ${response.status})`)
  await pipeline(Readable.fromWeb(response.body), createWriteStream(file))
}

async function upload(file, url, apikey) {
  const body = await readFile(file)
  const response = await fetch(url, { method: 'PUT', body, headers: { 'Content-Type': 'video/mp4', 'x-upsert': 'true', 'cache-control': 'max-age=3600', ...(apikey ? { apikey } : {}) } })
  if (!response.ok) throw new Error(`upload failed (HTTP ${response.status}): ${(await response.text()).slice(0, 160)}`)
  return body.length
}

async function probe(file) {
  const data = JSON.parse(await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,color_transfer:format=duration', '-of', 'json', file]))
  const stream = data.streams?.[0] || {}
  return { duration: Number(data.format?.duration) || 0, codec: stream.codec_name || '?', width: stream.width || 0, height: stream.height || 0, hdr: HDR_TRANSFERS.has(stream.color_transfer) }
}

// الضلع الأقصر لا يتجاوز الحد (أفقي أو عمودي)، بأبعاد زوجية، ودون تكبير ما هو أصغر. HDR يُحوَّل إلى ألوان عادية حتى لا تبهت الصورة.
export function ffmpegArgs(input, outputs, tonemap) {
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

async function makePreviews(code, dir) {
  const started = Date.now()
  const { teams: [team], apikey } = await manifest(code) // روابط حديثة لهذا الفريق وحده
  const targets = team.previews.filter(variant => FORCE || !variant.exists).map(variant => ({ variant, file: join(dir, `${code}${variant.suffix}`) }))
  if (!targets.length) { console.log(`${code}: previews already exist, skipped`); return 'skipped' }
  const input = join(dir, `${code}-original`)
  await download(team.downloadUrl, input)
  const info = await probe(input)
  try {
    await run('ffmpeg', ffmpegArgs(input, targets, info.hdr))
  } catch (error) {
    if (!info.hdr) throw error
    console.log(`${code}: tone mapping failed, encoding without it`)
    await run('ffmpeg', ffmpegArgs(input, targets, false))
  }
  // الترميز قد يطول: نطلب روابط رفع حديثة ثم نرفع
  const fresh = (await manifest(code)).teams[0].previews
  const sizes = []
  for (const target of targets) {
    if (!(await stat(target.file)).size) throw new Error(`empty output for ${target.variant.key}`)
    const uploadUrl = fresh.find(variant => variant.key === target.variant.key)?.uploadUrl
    if (!uploadUrl) throw new Error(`no upload link for ${target.variant.key}`)
    sizes.push(`${target.variant.side}p ${mb(await upload(target.file, uploadUrl, apikey))}`)
  }
  console.log(`${code}: ${mb(team.size)} ${info.codec} ${info.width}x${info.height}${info.hdr ? ' HDR' : ''} ${clock(info.duration)} -> ${sizes.join(', ')} in ${Math.round((Date.now() - started) / 1000)}s`)
  return 'made'
}

async function main() {
  const all = (await manifest()).teams
  // فريق واحد: جزء واحد يكفي. وإلا يوزَّع المتأهلون على الأجزاء بالحجم حتى تتقارب مدة كل جزء، والأصغر أولًا داخل الجزء.
  const mine = ONLY ? (SHARD === 0 ? [{ code: ONLY, size: 0, previews: [] }] : [])
    : all.sort((a, b) => b.size - a.size).filter((_, index) => index % SHARDS === SHARD).sort((a, b) => a.size - b.size)
  const todo = ONLY || FORCE ? mine : mine.filter(team => team.previews.some(variant => !variant.exists))
  console.log(`shard ${SHARD + 1}/${SHARDS}: ${todo.length} to make, ${mine.length - todo.length} already done${ONLY ? ` (only ${ONLY})` : ''}${FORCE ? ' (forced)' : ''}`)
  const counts = { made: 0, skipped: 0, failed: 0 }
  for (const team of todo) {
    const dir = await mkdtemp(join(tmpdir(), 'preview-'))
    try {
      counts[await makePreviews(team.code, dir)] += 1
    } catch (error) {
      counts.failed += 1
      fail(`${team.code}: ${String(error.message || error).slice(0, 300)}`)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
  console.log(`done: ${counts.made} made, ${counts.skipped} skipped, ${counts.failed} failed`)
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(error => fail(String(error.message || error).slice(0, 300)))
