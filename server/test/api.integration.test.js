import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'node:http'

process.env.VERCEL = '1'
process.env.SUPABASE_URL = ''
process.env.SUPABASE_SERVICE_ROLE_KEY = ''

const { default: handler } = await import('../../api/index.js')
const server = createServer((request, response) => handler(request, response))
let origin

before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
})

async function api(path, options = {}) {
  const [pathname, query = ''] = path.split('?')
  const requestPath = `/api/index?__drinkflow_path=${encodeURIComponent(pathname)}${query ? `&${query}` : ''}`
  const response = await fetch(`${origin}${requestPath}`, options)
  return { status: response.status, body: await response.json() }
}

test('unconfigured Supabase reports setup status and denies all protected API access', async () => {
  const health = await api('/api/health')
  assert.equal(health.status, 503)
  assert.equal(health.body.dataMode, 'unconfigured')

  for (const path of ['/api/products', '/api/orders', '/api/stores', '/api/admin/users']) {
    const response = await api(path)
    assert.equal(response.status, 503, `${path} must fail closed without Supabase configuration`)
    assert.match(response.body.error, /Supabase is not configured/)
  }

  const attemptedFakeSession = await api('/api/orders', {
    headers: { Authorization: 'Bearer fake-demo-token' },
  })
  assert.equal(attemptedFakeSession.status, 503)
})
