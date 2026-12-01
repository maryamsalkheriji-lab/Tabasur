// هوية سير عمل GitHub Actions (OIDC): توكن موقّع بمفتاح RSA محلي ومجموعة مفاتيح وهمية بدل مفاتيح GitHub.
import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { verifyWorkflowToken, GITHUB_ISSUER, PREVIEW_AUDIENCE } from '../server/submissions/workflow-auth.js'

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const other = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'key-1', alg: 'RS256', use: 'sig' }
const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const NOW = Date.parse('2026-12-01T00:00:00Z')
const REPO = 'maryamsalkheriji-lab/Tabasur'
const claims = (overrides = {}) => ({
  iss: GITHUB_ISSUER, aud: PREVIEW_AUDIENCE, exp: NOW / 1000 + 300, nbf: NOW / 1000 - 10, iat: NOW / 1000,
  repository: REPO, ref: 'refs/heads/main', run_id: '42', actor: 'someone', event_name: 'push',
  workflow_ref: `${REPO}/.github/workflows/video-previews.yml@refs/heads/main`, job_workflow_ref: `${REPO}/.github/workflows/video-previews.yml@refs/heads/main`,
  ...overrides,
})
function token(payload, { key = privateKey, header = { alg: 'RS256', typ: 'JWT', kid: 'key-1' } } = {}) {
  const head = `${b64(header)}.${b64(payload)}`
  return `${head}.${sign('RSA-SHA256', Buffer.from(head), key).toString('base64url')}`
}
let fetched = 0
const fetchImpl = async url => { fetched += 1; assert.equal(url, `${GITHUB_ISSUER}/.well-known/jwks`); return { ok: true, json: async () => ({ keys: [jwk] }) } }
const check = (value, options = {}) => verifyWorkflowToken(value, { fetchImpl, now: () => NOW, ...options })

test('a GitHub OIDC token is accepted only for the previews workflow on main of this repository', async () => {
  assert.deepEqual(await check(token(claims())), { repository: REPO, runId: '42', actor: 'someone' })
  assert.deepEqual(await check(token(claims({ repository: 'MaryamSalkheriji-Lab/tabasur', aud: [PREVIEW_AUDIENCE] }))), { repository: 'MaryamSalkheriji-Lab/tabasur', runId: '42', actor: 'someone' })
  const refused = {
    'a fork': { repository: 'attacker/Tabasur', workflow_ref: 'attacker/Tabasur/.github/workflows/video-previews.yml@refs/heads/main', job_workflow_ref: 'attacker/Tabasur/.github/workflows/video-previews.yml@refs/heads/main' },
    'another branch': { ref: 'refs/heads/feature', workflow_ref: `${REPO}/.github/workflows/video-previews.yml@refs/heads/feature`, job_workflow_ref: `${REPO}/.github/workflows/video-previews.yml@refs/heads/feature` },
    'a pull request ref': { ref: 'refs/pull/7/merge' },
    'another workflow file': { workflow_ref: `${REPO}/.github/workflows/other.yml@refs/heads/main`, job_workflow_ref: `${REPO}/.github/workflows/other.yml@refs/heads/main` },
    'a reusable workflow from elsewhere': { job_workflow_ref: 'attacker/tools/.github/workflows/video-previews.yml@refs/heads/main' },
    'another audience': { aud: 'https://github.com/maryamsalkheriji-lab' },
    'another issuer': { iss: 'https://example.com' },
    'expired': { exp: NOW / 1000 - 600 },
    'not yet valid': { nbf: NOW / 1000 + 600 },
  }
  for (const [label, overrides] of Object.entries(refused)) assert.equal(await check(token(claims(overrides))), null, label)
  assert.equal(await check(token(claims(), { key: other.privateKey })), null, 'signed by another key')
  assert.equal(await check(token(claims(), { header: { alg: 'RS256', typ: 'JWT', kid: 'unknown' } })), null, 'unknown key id')
  assert.equal(await check(`${b64({ alg: 'none', kid: 'key-1' })}.${b64(claims())}.`), null, 'unsigned token')
  assert.equal(await check(token(claims(), { header: { alg: 'HS256', typ: 'JWT', kid: 'key-1' } })), null, 'wrong algorithm')
  const [head, body, signature] = token(claims()).split('.')
  assert.equal(await check(`${head}.${b64(claims({ repository: REPO, actor: 'tampered' }))}.${signature}`), null, 'tampered payload')
  for (const junk of ['', 'abc', 'a.b', null, `${head}.${body}`]) assert.equal(await check(junk), null)
  assert.ok(fetched <= 3, `GitHub keys are cached between calls (fetched ${fetched} times)`)
  assert.deepEqual(await check(token(claims({ repository: 'someone/else', workflow_ref: 'someone/else/.github/workflows/video-previews.yml@refs/heads/main', job_workflow_ref: 'someone/else/.github/workflows/video-previews.yml@refs/heads/main' })), { repository: 'someone/else' }), { repository: 'someone/else', runId: '42', actor: 'someone' }, 'the repository is configurable')
})
