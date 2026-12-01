// هوية سير عمل GitHub Actions بلا أسرار (OIDC): خادم GitHub يوقّع توكنًا قصير العمر يثبت أن الطلب قادم من ملف سير العمل
// المحدّد، في هذا المستودع، على الفرع main. نتحقق من التوقيع بمفاتيح GitHub العامة ومن الادعاءات، فلا يُحفظ مفتاح Supabase
// في GitHub ولا يحتاج أحد إلى نسخه. من يستطيع الدفع إلى main يستطيع أصلًا نشر كود الخادم، فالثقة واحدة.
import { createPublicKey, verify } from 'node:crypto'

export const GITHUB_ISSUER = 'https://token.actions.githubusercontent.com'
export const PREVIEW_AUDIENCE = 'https://cubex.com.sa/previews'
export const PREVIEW_WORKFLOW = '.github/workflows/video-previews.yml'
const DEFAULT_REPOSITORY = 'maryamsalkheriji-lab/Tabasur'
const JWKS_TTL_MS = 10 * 60 * 1000
const CLOCK_SKEW_SECONDS = 60
let cached = { at: 0, keys: [] }

async function loadKeys(fetchImpl, now, force = false) {
  if (!force && cached.keys.length && now - cached.at < JWKS_TTL_MS) return cached.keys
  const response = await fetchImpl(`${GITHUB_ISSUER}/.well-known/jwks`)
  if (!response.ok) throw new Error(`JWKS HTTP ${response.status}`)
  const keys = (await response.json())?.keys
  if (!Array.isArray(keys) || !keys.length) throw new Error('JWKS empty')
  cached = { at: now, keys }
  return keys
}

const decode = part => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))

// يعيد { repository, runId, actor } إن كان التوكن صادرًا لسير عمل نسخ المشاهدة على main في مستودعنا، وإلا null.
export async function verifyWorkflowToken(token, { fetchImpl = fetch, now = Date.now, repository = (process.env.PREVIEW_WORKFLOW_REPOSITORY || DEFAULT_REPOSITORY), audience = PREVIEW_AUDIENCE } = {}) {
  const parts = String(token || '').split('.')
  if (parts.length !== 3 || parts.some(part => !part)) return null
  let header, claims
  try { header = decode(parts[0]); claims = decode(parts[1]) } catch { return null }
  if (header.alg !== 'RS256' || !header.kid) return null
  const nowMs = now()
  let jwk = (await loadKeys(fetchImpl, nowMs)).find(key => key.kid === header.kid)
  if (!jwk) jwk = (await loadKeys(fetchImpl, nowMs, true)).find(key => key.kid === header.kid) // مفاتيح GitHub تُدوَّر
  if (!jwk || jwk.kty !== 'RSA') return null
  let valid = false
  try { valid = verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url')) } catch { valid = false }
  if (!valid) return null
  const seconds = Math.floor(nowMs / 1000)
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  const repo = String(repository).toLowerCase()
  const workflowRef = String(claims.job_workflow_ref || claims.workflow_ref || '').toLowerCase()
  if (claims.iss !== GITHUB_ISSUER || !audiences.includes(audience)) return null
  if (typeof claims.exp !== 'number' || claims.exp < seconds - CLOCK_SKEW_SECONDS) return null
  if (typeof claims.nbf === 'number' && claims.nbf > seconds + CLOCK_SKEW_SECONDS) return null
  if (String(claims.repository || '').toLowerCase() !== repo || claims.ref !== 'refs/heads/main') return null
  if (workflowRef !== `${repo}/${PREVIEW_WORKFLOW}@refs/heads/main`) return null
  return { repository: claims.repository, runId: String(claims.run_id || ''), actor: String(claims.actor || '') }
}
