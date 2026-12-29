import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import http from 'node:http'
import https from 'node:https'

// Requires a locally built image, Docker, and OpenSSL. All resources are disposable.
const suffix = randomUUID()
const network = 'sib-qa-net-' + suffix
const pg = 'sib-qa-pg-' + suffix
const app = 'sib-qa-app-' + suffix
const proxy = 'sib-qa-nginx-' + suffix
const directory = mkdtempSync(join(tmpdir(), 'sib-qa-cert-'))
const key = join(directory, 'privkey.pem')
const cert = join(directory, 'fullchain.pem')
const password = randomBytes(24).toString('hex')
const secret = randomBytes(32).toString('hex')
const docker = (args, options = {}) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], ...options }).trim()
const cleanup = (args) => { try { docker(args) } catch {} }
const delay = ms => new Promise(done => setTimeout(done, ms))

function request(secure, port, path, body) {
  return new Promise((resolve, reject) => {
    const req = (secure ? https : http).request({
      hostname: '127.0.0.1', port, path, method: body ? 'POST' : 'GET',
      servername: 'sib-trade55.ru', rejectUnauthorized: false, timeout: 20000,
      headers: { Host: 'sib-trade55.ru', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    }, res => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', chunk => { text += chunk })
      res.on('end', () => resolve({ status: res.statusCode, text }))
    })
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error('Request timed out')))
    req.end(body)
  })
}

try {
  const openssl = process.env.OPENSSL || (process.platform === 'win32' ? 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe' : 'openssl')
  execFileSync(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=sib-trade55.ru'], { stdio: 'pipe' })
  docker(['network', 'create', network])
  docker(['run', '--rm', '-d', '--name', pg, '--network', network, '--network-alias', 'postgres',
    '-e', 'POSTGRES_DB=qa', '-e', 'POSTGRES_USER=qa', '-e', 'POSTGRES_PASSWORD=' + password, 'postgres:17-alpine'])
  let ready = false
  for (let i = 0; i < 60; i++) {
    try { docker(['exec', pg, 'pg_isready', '-U', 'qa', '-d', 'qa']); ready = true; break } catch {}
    await delay(1000)
  }
  assert.ok(ready, 'PostgreSQL did not start')
  const seed = JSON.stringify({ products: [], categories: [{ id: 'pg-test', name: 'Тест', slug: 'pg-test', description: '', order: 0 }], brands: [] })
  docker(['exec', '-i', pg, 'psql', '-U', 'qa', '-d', 'qa', '-v', 'ON_ERROR_STOP=1'], {
    input: "CREATE TABLE catalog_state (id text PRIMARY KEY, payload jsonb NOT NULL);\nINSERT INTO catalog_state VALUES ('main', '" + seed + "');\n",
  })
  docker(['run', '--rm', '-d', '--name', app, '--network', network, '--network-alias', 'app',
    '-e', 'PGHOST=postgres', '-e', 'PGPORT=5432', '-e', 'PGDATABASE=qa', '-e', 'PGUSER=qa',
    '-e', 'PGPASSWORD=' + password, '-e', 'AUTH_SESSION_SECRET=' + secret,
    '-e', 'CATALOG_DATA_DIR=/app/data', '-e', 'ORDERS_DATA_DIR=/app/data',
    '-e', 'TELEGRAM_BOT_TOKEN=', '-e', 'TELEGRAM_CHAT_ID=',
    process.env.QA_IMAGE || 'sib-trade-local-qa:verified-final-20261228'])
  docker(['run', '--rm', '-d', '--name', proxy, '--network', network,
    '-p', '127.0.0.1::80', '-p', '127.0.0.1::443',
    '--mount', 'type=bind,source=' + resolve('nginx/default.conf') + ',target=/etc/nginx/nginx.conf,readonly',
    '--mount', 'type=bind,source=' + directory + ',target=/etc/letsencrypt/live/sib-trade55.ru,readonly', 'nginx:1.27-alpine'])
  const tlsPort = Number(docker(['port', proxy, '443/tcp']).split(':').at(-1))
  const httpPort = Number(docker(['port', proxy, '80/tcp']).split(':').at(-1))
  let shop
  for (let i = 0; i < 120; i++) {
    try { shop = await request(true, tlsPort, '/shop'); if (shop.status === 200) break } catch {}
    await delay(1000)
  }
  assert.equal(shop?.status, 200)
  assert.match(shop.text, /<h1[ >]/)
  assert.equal((await request(false, httpPort, '/shop')).status, 301)
  assert.equal((await request(true, tlsPort, '/nginx-health')).status, 200)
  assert.equal((await request(true, tlsPort, '/api/admin/overview')).status, 401)
  const contact = JSON.stringify({ name: 'QA', subject: 'Проверка', message: 'Тестовая заявка через Telegram', preferredContact: 'telegram', telegram: '@local_qa_test' })
  assert.equal((await request(true, tlsPort, '/api/contact', contact)).status, 201)
  const probe = "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync('/app/data/catalog.sqlite',{readOnly:true});const c=JSON.parse(d.prepare(\"SELECT payload FROM app_state WHERE key='catalog'\").get().payload);if(!c.categories.some(x=>x.id==='pg-test'))process.exit(1);d.close()"
  docker(['exec', app, 'node', '-e', "eval(Buffer.from('" + Buffer.from(probe).toString('base64') + "','base64').toString())"])
  console.log('PASS isolated PostgreSQL migration, Nginx HTTP/TLS, storefront, admin protection and Telegram contact')
} finally {
  for (const name of [proxy, app, pg]) cleanup(['stop', name])
  cleanup(['network', 'rm', network])
  for (const path of [key, cert]) { try { unlinkSync(path) } catch {} }
  try { rmdirSync(directory) } catch {}
}
